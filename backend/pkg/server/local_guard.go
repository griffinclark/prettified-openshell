package server

import (
	"net"
	"net/http"
	"strings"

	"github.com/ai-openshell/console/backend/pkg/apiutils"
)

// localGuard protects a dashboard that runs with sign-in off (ADR 0006). Such
// a server acts with its owner's access to the gateway for whoever reaches it,
// and a web page open in the owner's browser can reach 127.0.0.1. Two checks
// close that:
//
//   - The Host must be a name of this machine, or one the operator configured.
//     A page whose own name was pointed at 127.0.0.1 (DNS rebinding) is
//     same-origin to the browser, and its Host is the only thing that gives it
//     away.
//   - A request that changes something must not come from another origin.
//
// Behind an auth proxy neither applies: every request needs a token there, and
// the proxy decides which names it serves.
func localGuard(allowedHosts []string) func(http.Handler) http.Handler {
	allowed := map[string]bool{"localhost": true, "127.0.0.1": true, "::1": true}
	for _, host := range allowedHosts {
		if host = strings.ToLower(strings.TrimSpace(host)); host != "" {
			allowed[host] = true
		}
	}
	crossOrigin := http.NewCrossOriginProtection()

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !allowed[hostName(r.Host)] {
				apiutils.WriteError(w, http.StatusForbidden, apiutils.PermissionDenied,
					"this dashboard does not answer to that host name; add it to ALLOWED_HOSTS if it is yours")
				return
			}
			if err := crossOrigin.Check(r); err != nil {
				apiutils.WriteError(w, http.StatusForbidden, apiutils.PermissionDenied,
					"a request from another site was refused")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// hostName is the name part of a Host header, lowercase and without a port or
// the brackets of an IPv6 address.
func hostName(hostport string) string {
	host := hostport
	if name, _, err := net.SplitHostPort(hostport); err == nil {
		host = name
	}
	return strings.ToLower(strings.Trim(host, "[]"))
}
