package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ai-openshell/sdk-go/openshell/v1/fake"

	"github.com/ai-openshell/console/backend/pkg/auth"
	"github.com/ai-openshell/console/backend/pkg/models"
)

func guardedApp(t *testing.T, disabled bool, hosts ...string) http.Handler {
	t.Helper()
	app := NewApp(fake.NewClient(), nil, auth.New(auth.Config{Disabled: disabled}), "", models.AuthConfigResponse{})
	app.SetAllowedHosts(hosts)
	return app.Routes()
}

// With sign-in off, whatever reaches the server acts with the user's own
// access to the gateway. A web page the user happens to have open must not be
// able to do that.
func TestLocalGuard(t *testing.T) {
	const approveAll = "/api/v1/workspaces/default/sandboxes/none/drafts/approve-all"
	const terminal = "/api/v1/workspaces/default/sandboxes/none/terminal"
	upgrade := map[string]string{
		"Connection": "Upgrade", "Upgrade": "websocket",
		"Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
	}

	for _, tc := range []struct { //nolint:govet // fieldalignment: readability over padding
		name    string
		method  string
		path    string
		host    string
		headers map[string]string
		hosts   []string
		blocked bool
	}{
		{name: "own page may write", method: "POST", path: approveAll, host: "localhost:3000", headers: map[string]string{"Origin": "http://localhost:3000"}},
		{name: "IPv4 loopback may write", method: "POST", path: approveAll, host: "127.0.0.1:8081", headers: map[string]string{"Origin": "http://127.0.0.1:8081"}},
		{name: "IPv6 loopback may write", method: "POST", path: approveAll, host: "[::1]:8081", headers: map[string]string{"Origin": "http://[::1]:8081"}},
		{name: "a client that is not a browser may write", method: "POST", path: approveAll, host: "localhost:8081"},
		{name: "another site may not write", method: "POST", path: approveAll, host: "localhost:8081", headers: map[string]string{"Origin": "https://evil.example"}, blocked: true},
		{name: "another local port may not write", method: "POST", path: approveAll, host: "localhost:8081", headers: map[string]string{"Origin": "http://localhost:9999"}, blocked: true},
		{name: "a page without an origin may not write", method: "POST", path: approveAll, host: "localhost:8081", headers: map[string]string{"Origin": "null"}, blocked: true},
		{name: "a rebound name may not read", method: "GET", path: "/api/v1/workspaces", host: "evil.example:8081", blocked: true},
		{name: "a rebound name may not open a terminal", method: "GET", path: terminal, host: "evil.example:8081", headers: merge(upgrade, "Origin", "http://evil.example:8081"), blocked: true},
		{name: "a name that only starts like localhost is refused", method: "GET", path: "/api/v1/healthz", host: "localhost.evil.example", blocked: true},
		{name: "a configured name is served", method: "GET", path: "/api/v1/workspaces", host: "console.lan:8081", hosts: []string{"Console.lan"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader("{}"))
			req.Host = tc.host
			for k, v := range tc.headers {
				req.Header.Set(k, v)
			}
			rec := httptest.NewRecorder()
			guardedApp(t, true, tc.hosts...).ServeHTTP(rec, req)
			if got := rec.Code == http.StatusForbidden; got != tc.blocked {
				t.Errorf("status %d, blocked = %v, want %v (%s)", rec.Code, got, tc.blocked, rec.Body.String())
			}
		})
	}
}

// Behind an auth proxy the name is the proxy's business and every request
// needs a token, so the guard does not run.
func TestLocalGuard_OnlyWithSignInOff(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/healthz", http.NoBody)
	req.Host = "console.example.com"
	rec := httptest.NewRecorder()
	guardedApp(t, false).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("status = %d, want 200", rec.Code)
	}
}

func merge(base map[string]string, key, value string) map[string]string {
	out := map[string]string{key: value}
	for k, v := range base {
		out[k] = v
	}
	return out
}

// newLocalRequest is a request as this machine's own browser sends it. The
// default of httptest is example.com, which the guard refuses.
func newLocalRequest(method, target string, body io.Reader) *http.Request {
	req := httptest.NewRequest(method, target, body)
	req.Host = "localhost"
	return req
}
