package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ai-openshell/sdk-go/openshell/v1/fake"

	"github.com/ai-openshell/console/backend/pkg/auth"
	"github.com/ai-openshell/console/backend/pkg/desktop"
	"github.com/ai-openshell/console/backend/pkg/handlers"
	"github.com/ai-openshell/console/backend/pkg/models"
)

func features(t *testing.T, h http.Handler, cookies ...*http.Cookie) models.FeatureFlags {
	t.Helper()
	req := newLocalRequest(http.MethodGet, "/api/v1/auth/config", http.NoBody)
	for _, cookie := range cookies {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var config models.AuthConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &config); err != nil {
		t.Fatalf("%d %s: %v", rec.Code, rec.Body.String(), err)
	}
	return config.Features
}

func statusOf(h http.Handler, path string, cookies ...*http.Cookie) int {
	req := newLocalRequest(http.MethodGet, path, http.NoBody)
	for _, cookie := range cookies {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code
}

// Following the gateway takes an identity while no request is open, which a
// server behind an auth proxy does not have.
func TestLiveUpdates_OnlyWithSignInOff(t *testing.T) {
	for _, disabled := range []bool{true, false} {
		app := NewApp(fake.NewClient(), nil, auth.New(auth.Config{Disabled: disabled}), "", models.AuthConfigResponse{})
		h := app.Routes()
		if got := features(t, h).LiveUpdates; got != disabled {
			t.Errorf("sign-in off = %v: liveUpdates = %v", disabled, got)
		}
		if !disabled {
			req := newLocalRequest(http.MethodGet, "/api/v1/events", http.NoBody)
			req.Header.Set("Authorization", "Bearer t")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusNotFound {
				t.Errorf("events behind a proxy = %d, want 404", rec.Code)
			}
		}
	}
}

func TestDesktopMode(t *testing.T) {
	plain := NewApp(fake.NewClient(), nil, auth.New(auth.Config{Disabled: true}), "", models.AuthConfigResponse{})
	if got := features(t, plain.Routes()).Desktop; got {
		t.Error("the desktop feature is on without the app")
	}
	if got := statusOf(plain.Routes(), "/api/v1/local-shell"); got != http.StatusNotFound {
		t.Errorf("the local shell without the app = %d, want 404", got)
	}

	session := desktop.NewSession()
	app := NewApp(fake.NewClient(), nil, auth.New(auth.Config{Disabled: true}), "", models.AuthConfigResponse{})
	app.SetDesktop(session, handlers.NewLocalShellHandler(""))
	h := app.Routes()
	for _, path := range []string{"/", "/api/v1/healthz", "/api/v1/auth/config", "/api/v1/local-shell", "/api/v1/events"} {
		if got := statusOf(h, path); got != http.StatusUnauthorized {
			t.Errorf("%s without the cookie = %d, want 401", path, got)
		}
	}

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, newLocalRequest(http.MethodGet, desktop.OpenPath+"?code="+session.NewCode(), http.NoBody))
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("open = %d with %d cookies", rec.Code, len(cookies))
	}
	if !features(t, h, cookies...).Desktop {
		t.Error("the desktop feature is off in the app")
	}
	if got := statusOf(h, "/api/v1/local-shell", cookies...); got != http.StatusOK {
		t.Errorf("the local shell in the app = %d, want 200", got)
	}

	// The cookie does not lift the guard on other sites.
	req := newLocalRequest(http.MethodPost, "/api/v1/workspaces", strings.NewReader("{}"))
	req.AddCookie(cookies[0])
	req.Header.Set("Origin", "https://evil.example")
	cross := httptest.NewRecorder()
	h.ServeHTTP(cross, req)
	if cross.Code != http.StatusForbidden {
		t.Errorf("a write from another site with the cookie = %d, want 403", cross.Code)
	}
}
