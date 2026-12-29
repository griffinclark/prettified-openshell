package main

import (
	"context"
	"encoding/json"
	"log"
	"log/slog"
	"net"
	"net/url"
	"os"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/ai-openshell/console/backend/pkg/desktop"
	"github.com/ai-openshell/console/backend/pkg/handlers"
	"github.com/ai-openshell/console/backend/pkg/server"
)

// desktopPort is where the Mac app's server listens. What the window remembers
// (its workspace, the height of the dock) belongs to an address, so the address
// stays the same from one start to the next.
const desktopPort = "17680"

// listenLocal listens on the preferred port of this machine's loopback, or on a
// free one if another program has it.
func listenLocal(preferred string) (net.Listener, error) {
	if listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", preferred)); err == nil {
		return listener, nil
	}
	return net.Listen("tcp", "127.0.0.1:0")
}

// desktopApp is the server as the Mac app starts it (ADR 0006): on this machine
// only, for the app's window only, and for as long as the app runs.
type desktopApp struct {
	session *desktop.Session
	shell   *handlers.LocalShellHandler
	gateway desktop.Gateway
}

// newDesktopApp uses the gateway at gatewayURL, or without one the gateway of
// the openshell CLI.
func newDesktopApp(gatewayURL, gatewayName string) (*desktopApp, error) {
	gateway := desktop.Gateway{Name: gatewayName, URL: gatewayURL}
	if gatewayURL == "" {
		dir, err := desktop.ConfigDir()
		if err != nil {
			return nil, err
		}
		if gateway, err = desktop.CLIGateway(dir, gatewayName); err != nil {
			return nil, err
		}
	}
	// Standard output is the line to the app. The access log goes there unless
	// it is told otherwise.
	middleware.DefaultLogger = middleware.RequestLogger(&middleware.DefaultLogFormatter{
		Logger: log.New(os.Stderr, "", log.LstdFlags), NoColor: true,
	})
	return &desktopApp{
		session: desktop.NewSession(),
		shell:   handlers.NewLocalShellHandler(gateway.Name),
		gateway: gateway,
	}, nil
}

// serve talks to the Mac app until it ends.
func (d *desktopApp) serve(ctx context.Context, app *server.App, policy openshell.PolicyInterface, addr net.Addr, place string) error {
	defer d.shell.Stop()
	bridge := &desktop.Bridge{
		In: os.Stdin, Out: os.Stdout,
		Feed: app.Live(), Denier: policy, Shell: d.shell, Place: place,
		Open: func() string {
			open := url.URL{
				Scheme: "http", Host: addr.String(), Path: desktop.OpenPath,
				RawQuery: url.Values{"code": {d.session.NewCode()}}.Encode(),
			}
			return open.String()
		},
	}
	return bridge.Run(ctx)
}

// failDesktop tells the Mac app why the server cannot start, and ends.
func failDesktop(err error) {
	slog.Error("the server cannot start", "error", err)
	if line, marshalErr := json.Marshal(map[string]string{"type": "failed", "message": err.Error()}); marshalErr == nil {
		_, _ = os.Stdout.Write(append(line, '\n'))
	}
	os.Exit(1)
}
