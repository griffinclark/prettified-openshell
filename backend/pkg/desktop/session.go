// Package desktop is what the server adds when the Mac app starts it (ADR
// 0006): a way in for the app's own window and for nothing else, a private
// line to the app for alerts, and the gateway the openshell CLI uses.
package desktop

import (
	"crypto/rand"
	"crypto/subtle"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

const (
	// OpenPath is where the window starts, with a code to trade for its cookie.
	OpenPath   = "/desktop/open"
	cookieName = "openshell_desktop"
)

// Session lets in the app's own window. Any program on the machine can reach a
// loopback port; only the one that started the server is given a code.
type Session struct {
	codes  map[string]bool
	secret string
	mu     sync.Mutex
}

// NewSession makes a session with a secret of its own.
func NewSession() *Session {
	return &Session{secret: rand.Text(), codes: map[string]bool{}}
}

// NewCode is a code that opens one window, once.
func (s *Session) NewCode() string {
	code := rand.Text()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.codes[code] = true
	return code
}

func (s *Session) spend(code string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	good := s.codes[code]
	delete(s.codes, code)
	return good
}

// Handler refuses every request that does not carry the window's cookie.
func (s *Session) Handler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == OpenPath {
			s.open(w, r)
			return
		}
		cookie, err := r.Cookie(cookieName)
		if err != nil || subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(s.secret)) != 1 {
			http.Error(w, "This server belongs to the Prettified Openshell app. Open the app instead.", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Session) open(w http.ResponseWriter, r *http.Request) {
	if !s.spend(r.URL.Query().Get("code")) {
		http.Error(w, "This link was already used. Open the app again.", http.StatusUnauthorized)
		return
	}
	// Not marked Secure: the window reaches the server over plain HTTP on this
	// machine's loopback, and nowhere else.
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // G124: see above
		Name: cookieName, Value: s.secret, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode,
	})
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	http.Redirect(w, r, ownPage(r.URL.Query().Get("next")), http.StatusSeeOther)
}

// ownPage is target if it is a page of this server, else the first page.
func ownPage(target string) string {
	parsed, err := url.Parse(target)
	if err != nil || parsed.IsAbs() || parsed.Host != "" ||
		!strings.HasPrefix(target, "/") || strings.HasPrefix(target, "//") || strings.Contains(target, `\`) {
		return "/"
	}
	return target
}
