package desktop

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
}

func get(h http.Handler, target string, cookies ...*http.Cookie) *http.Response {
	req := httptest.NewRequest(http.MethodGet, target, http.NoBody)
	for _, cookie := range cookies {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Result()
}

func TestSession_OnlyTheWindowGetsIn(t *testing.T) {
	session := NewSession()
	h := session.Handler(okHandler())

	for _, target := range []string{"/", "/api/v1/auth/config", "/api/v1/workspaces", OpenPath, OpenPath + "?code=", OpenPath + "?code=wrong"} {
		if got := get(h, target).StatusCode; got != http.StatusUnauthorized {
			t.Errorf("%s without the cookie = %d, want 401", target, got)
		}
	}

	opened := get(h, OpenPath+"?code="+url.QueryEscape(session.NewCode()))
	if opened.StatusCode != http.StatusSeeOther || opened.Header.Get("Location") != "/" {
		t.Fatalf("open = %d to %q, want 303 to /", opened.StatusCode, opened.Header.Get("Location"))
	}
	cookies := opened.Cookies()
	if len(cookies) != 1 {
		t.Fatalf("%d cookies, want 1", len(cookies))
	}
	cookie := cookies[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/" || cookie.MaxAge != 0 || cookie.Domain != "" {
		t.Errorf("cookie = %+v", cookie)
	}
	if got := get(h, "/api/v1/workspaces", cookie).StatusCode; got != http.StatusNoContent {
		t.Errorf("with the cookie = %d, want 204", got)
	}

	forged := *cookie
	forged.Value = "x" + forged.Value[1:]
	if got := get(h, "/", &forged).StatusCode; got != http.StatusUnauthorized {
		t.Errorf("with a forged cookie = %d, want 401", got)
	}
	if got := get(NewSession().Handler(okHandler()), "/", cookie).StatusCode; got != http.StatusUnauthorized {
		t.Errorf("with another start's cookie = %d, want 401", got)
	}
}

func TestSession_ACodeWorksOnce(t *testing.T) {
	session := NewSession()
	h := session.Handler(okHandler())
	first, second := session.NewCode(), session.NewCode()
	if get(h, OpenPath+"?code="+first).StatusCode != http.StatusSeeOther {
		t.Error("the first use was refused")
	}
	if get(h, OpenPath+"?code="+first).StatusCode != http.StatusUnauthorized {
		t.Error("the second use was accepted")
	}
	if get(h, OpenPath+"?code="+second).StatusCode != http.StatusSeeOther {
		t.Error("another code was refused")
	}
}

// The path to open is chosen by the app, but arrives in a URL.
func TestSession_OpensOnlyItsOwnPages(t *testing.T) {
	session := NewSession()
	h := session.Handler(okHandler())
	for next, want := range map[string]string{
		"/agents/default/fix-login?request=c1": "/agents/default/fix-login?request=c1",
		"https://evil.example/":                "/",
		"//evil.example/":                      "/",
		`/\evil.example`:                       "/",
		"javascript:alert(1)":                  "/",
		"":                                     "/",
	} {
		got := get(h, OpenPath+"?code="+session.NewCode()+"&next="+url.QueryEscape(next)).Header.Get("Location")
		if got != want {
			t.Errorf("next=%q leads to %q, want %q", next, got, want)
		}
	}
}
