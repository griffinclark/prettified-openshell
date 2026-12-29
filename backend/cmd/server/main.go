// The Prettified Openshell BFF: serves the REST API for the React frontend and
// (optionally) the built static assets, talking to the OpenShell gateway over
// gRPC with per-request bearer token forwarding.
//
// The BFF is a token relay (ADR 0002): authentication is owned by the auth
// proxy in front of it (oauth2-proxy, which the Helm chart runs as a sidecar).
// The proxy injects the user's bearer token as an HTTP header. The BFF reads
// that header — or an explicit Authorization: Bearer from API clients — and
// forwards the token to the gateway, which validates it against its own OIDC
// JWKS. The BFF never runs OIDC flows, never holds sessions, and never
// validates tokens.
package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"github.com/ai-openshell/console/backend/pkg/auth"
	"github.com/ai-openshell/console/backend/pkg/desktop"
	"github.com/ai-openshell/console/backend/pkg/models"
	_ "github.com/ai-openshell/console/backend/pkg/reconnect"
	"github.com/ai-openshell/console/backend/pkg/server"
)

const (
	defaultPort       = "8080"
	defaultGatewayURL = "localhost:50051"
)

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func main() {
	var (
		port              = flag.String("port", envOr("PORT", defaultPort), "listen port (env PORT)")
		healthcheck       = flag.Bool("healthcheck", false, "check the local BFF health endpoint and exit")
		listenAddress     = flag.String("listen-address", envOr("LISTEN_ADDRESS", ""), "listen address (env LISTEN_ADDRESS)")
		gatewayURL        = flag.String("gateway-url", envOr("OPENSHELL_GATEWAY_URL", defaultGatewayURL), "OpenShell gateway gRPC endpoint (env OPENSHELL_GATEWAY_URL)")
		gatewayCACert     = flag.String("gateway-ca-cert", envOr("GATEWAY_CA_CERT", ""), "path to CA cert for gateway TLS (env GATEWAY_CA_CERT)")
		gatewayClientCert = flag.String("gateway-client-cert", envOr("GATEWAY_CLIENT_CERT", ""), "path to client certificate for gateway mTLS (env GATEWAY_CLIENT_CERT)")
		gatewayClientKey  = flag.String("gateway-client-key", envOr("GATEWAY_CLIENT_KEY", ""), "path to client key for gateway mTLS (env GATEWAY_CLIENT_KEY)")
		tlsCert           = flag.String("tls-cert", envOr("TLS_CERT_FILE", ""), "path to server cert for inbound HTTPS (env TLS_CERT_FILE)")
		tlsKey            = flag.String("tls-key", envOr("TLS_KEY_FILE", ""), "path to server key for inbound HTTPS (env TLS_KEY_FILE)")
		staticDir         = flag.String("static-dir", envOr("STATIC_DIR", ""), "frontend static assets directory (env STATIC_DIR)")
		authDisabled      = flag.Bool("auth-disabled", envOr("AUTH_DISABLED", "false") == "true", "skip auth — dev only (env AUTH_DISABLED)")
		tokenHeader       = flag.String("auth-token-header", envOr("AUTH_TOKEN_HEADER", "x-forwarded-access-token"), "header injected by auth proxy containing the bearer token (env AUTH_TOKEN_HEADER)")
		userHeader        = flag.String("auth-user-header", envOr("AUTH_USER_HEADER", "x-auth-request-user"), "header injected by auth proxy containing the username (env AUTH_USER_HEADER)")
		adminRole         = flag.String("admin-role", envOr("ADMIN_ROLE", "admin"), "role name that grants platform admin access (env ADMIN_ROLE)")
		userRole          = flag.String("user-role", envOr("USER_ROLE", "user"), "role name that grants standard user access (env USER_ROLE)")
		releaseLine       = flag.String("gateway-release-line", envOr("GATEWAY_RELEASE_LINE", models.BuiltInGatewayReleaseLine), "gateway release line this build is for, major.minor; the default is compiled in, override it only for tests and local development (env GATEWAY_RELEASE_LINE)")
		logoutURL         = flag.String("logout-url", envOr("LOGOUT_URL", "/oauth2/sign_out?rd=/oauth2/sign_in"), "auth proxy sign-out URL to redirect to on logout (env LOGOUT_URL)")
		defaultImage      = flag.String("default-sandbox-image", envOr("DEFAULT_SANDBOX_IMAGE", ""), "image the Create sandbox form offers as the default and sends; empty leaves the choice to the gateway, whose default no API names (env DEFAULT_SANDBOX_IMAGE)")
		defaultImageAbout = flag.String("default-sandbox-image-description", envOr("DEFAULT_SANDBOX_IMAGE_DESCRIPTION", ""), "one line about what the default sandbox image holds, shown beside it (env DEFAULT_SANDBOX_IMAGE_DESCRIPTION)")
		allowedHosts      = flag.String("allowed-hosts", envOr("ALLOWED_HOSTS", ""), "comma-separated host names, beside localhost, that a dashboard with sign-in off answers to (env ALLOWED_HOSTS)")
		desktopMode       = flag.Bool("desktop", false, "run as the Mac app's own server: on this machine, for the app's window only, until standard input closes")
		gatewayName       = flag.String("gateway-name", envOr("OPENSHELL_GATEWAY", ""), "with -desktop: the openshell CLI's gateway to use instead of its active one (env OPENSHELL_GATEWAY)")
		placeName         = flag.String("place", envOr("PLACE_NAME", ""), "what to call the place where agents run; the default is This Mac for a gateway on this machine, else its name (env PLACE_NAME)")
	)
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stderr, nil))
	slog.SetDefault(logger)

	if *healthcheck {
		if err := server.CheckHealth(*port); err != nil {
			slog.Error("BFF healthcheck failed", "error", err)
			os.Exit(1)
		}
		return
	}

	var desk *desktopApp
	if *desktopMode {
		if *gatewayURL == defaultGatewayURL {
			*gatewayURL = ""
		}
		var err error
		if desk, err = newDesktopApp(*gatewayURL, *gatewayName); err != nil {
			failDesktop(err)
		}
		*gatewayURL = desk.gateway.URL
		if desk.gateway.CACert != "" {
			*gatewayCACert, *gatewayClientCert, *gatewayClientKey = desk.gateway.CACert, desk.gateway.ClientCert, desk.gateway.ClientKey
		}
		*listenAddress, *port, *authDisabled = "127.0.0.1", desktopPort, true
		*tlsCert, *tlsKey = "", ""
	}

	if *placeName == "" && *authDisabled {
		gateway := desktop.Gateway{URL: *gatewayURL}
		if desk != nil {
			gateway = desk.gateway
		}
		*placeName = gateway.Place()
	}

	warnGatewayConfig(*gatewayURL, *gatewayCACert, *authDisabled)
	if err := validateInboundTLS(*tlsCert, *tlsKey); err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}

	authMiddleware := auth.New(auth.Config{
		Disabled:    *authDisabled,
		TokenHeader: *tokenHeader,
		UserHeader:  *userHeader,
	})

	authCfg := models.AuthConfigResponse{
		AuthDisabled:        *authDisabled,
		AdminRole:           *adminRole,
		UserRole:            *userRole,
		LogoutURL:           *logoutURL,
		Place:               *placeName,
		DefaultSandboxImage: models.NewDefaultSandboxImage(*defaultImage, *defaultImageAbout),
		Features: models.FeatureFlags{
			Terminal:          envOr("FEATURE_TERMINAL", "true") == "true",
			FileTransfer:      envOr("FEATURE_FILE_TRANSFER", "true") == "true",
			Settings:          envOr("FEATURE_SETTINGS", "true") == "true",
			GlobalPolicy:      envOr("FEATURE_GLOBAL_POLICY", "true") == "true",
			CredentialRefresh: envOr("FEATURE_CREDENTIAL_REFRESH", "true") == "true",
			Services:          envOr("FEATURE_SERVICES", "true") == "true",
			DraftPolicy:       envOr("FEATURE_DRAFT_POLICY", "true") == "true",
		},
	}

	clients, err := newGatewayClients(*gatewayURL, *gatewayCACert, *gatewayClientCert, *gatewayClientKey)
	if err != nil {
		if desk != nil {
			failDesktop(errors.New("the gateway's address or certificates are not usable"))
		}
		exitOnError("gateway client setup failed", err)
	}
	defer clients.Close()

	line := gatewayReleaseLine(*releaseLine)

	app := server.NewApp(clients.sdk, clients.raw, authMiddleware, *staticDir, authCfg)
	app.SetGatewayReleaseLine(line)
	app.SetProviderCredentialKeys(clients.raw)
	app.SetProviderProfiles(clients.raw)
	app.SetAllowedHosts(strings.Split(*allowedHosts, ","))
	if desk != nil {
		app.SetDesktop(desk.session, desk.shell)
	}

	addr := net.JoinHostPort(*listenAddress, *port)
	var listener net.Listener
	if desk != nil {
		listener, err = listenLocal(*port)
	} else {
		listener, err = net.Listen("tcp", addr)
	}
	if err != nil {
		exitOnError("cannot listen", err)
	}
	slog.Info("console BFF listening",
		"addr", listener.Addr().String(),
		"scheme", inboundScheme(*tlsCert, *tlsKey),
		"gateway", *gatewayURL,
		"static", *staticDir,
		"authDisabled", *authDisabled,
		"gatewayReleaseLine", line.String(),
	)

	requestCtx, cancelRequests := context.WithCancel(context.Background())
	defer cancelRequests()

	inbound := newInboundServer(addr, app.Routes())
	inbound.BaseContext = func(net.Listener) context.Context {
		return requestCtx
	}
	errCh := make(chan error, 1)
	go func() {
		errCh <- serveInbound(inbound, listener, *tlsCert, *tlsKey)
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	// The Mac app ends the server by closing its end of the pipe, which also
	// happens if it crashes.
	appEnded := make(chan error, 1)
	if desk != nil {
		go func() {
			appEnded <- desk.serve(requestCtx, app, clients.sdk.Policy(), listener.Addr(), *placeName)
		}()
	}

	select {
	case err := <-errCh:
		if err != nil {
			exitOnError("server exited", err)
		}
		return
	case err := <-appEnded:
		slog.Info("shutting down BFF with the app", "error", err)
		cancelRequests()
	case sig := <-sigCh:
		signal.Stop(sigCh)
		slog.Info("shutting down BFF", "signal", sig.String())
		cancelRequests()
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), serverShutdownTimeout)
	defer cancel()
	if err := inbound.Shutdown(shutdownCtx); err != nil {
		exitOnError("server shutdown failed", err)
	}

	if err := <-errCh; err != nil && err != http.ErrServerClosed {
		exitOnError("server exited", err)
	}
}
