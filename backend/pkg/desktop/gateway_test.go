package desktop

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func configDir(t *testing.T, active string, metadata map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	write := func(path, content string) {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if active != "" {
		write(filepath.Join(dir, "active_gateway"), active+"\n")
	}
	for name, content := range metadata {
		write(filepath.Join(dir, "gateways", name, "metadata.json"), content)
	}
	return dir
}

func TestCLIGateway(t *testing.T) {
	const plain = `{"name":"lab","gateway_endpoint":"http://127.0.0.1:8090","auth_mode":"plaintext"}`
	const mtls = `{"name":"secure","gateway_endpoint":"https://gw.example.com:17670","auth_mode":"mtls"}`

	dir := configDir(t, "lab", map[string]string{"lab": plain, "secure": mtls})
	got, err := CLIGateway(dir, "")
	if err != nil || got != (Gateway{Name: "lab", URL: "http://127.0.0.1:8090"}) {
		t.Errorf("active gateway = %+v, %v", got, err)
	}

	got, err = CLIGateway(dir, "secure")
	certs := filepath.Join(dir, "gateways", "secure", "mtls")
	want := Gateway{
		Name: "secure", URL: "https://gw.example.com:17670",
		CACert: filepath.Join(certs, "ca.crt"), ClientCert: filepath.Join(certs, "tls.crt"), ClientKey: filepath.Join(certs, "tls.key"),
		HasNeighbor: true,
	}
	if err != nil || got != want {
		t.Errorf("named gateway =\n%+v, %v\nwant\n%+v", got, err, want)
	}
}

func TestCLIGateway_SaysWhatIsMissing(t *testing.T) {
	for _, tc := range []struct{ name, active, metadata, want string }{
		{"no gateway chosen", "", "", "no gateway is chosen"},
		{"no such gateway", "gone", "", `no gateway called "gone"`},
		{"broken file", "lab", "{", "could not be read"},
		{"a gateway with sign-in", "lab", `{"gateway_endpoint":"https://x","auth_mode":"oidc"}`, "signs people in"},
		{"a name that is a path", "../../etc", "", "not a gateway name"},
	} {
		metadata := map[string]string{}
		if tc.metadata != "" {
			metadata["lab"] = tc.metadata
		}
		_, err := CLIGateway(configDir(t, tc.active, metadata), "")
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: error = %v, want it to say %q", tc.name, err, tc.want)
		}
	}
}

func TestPlace(t *testing.T) {
	here := "This computer"
	if runtime.GOOS == "darwin" {
		here = "This Mac"
	}
	for url, want := range map[string]string{
		"http://127.0.0.1:8090": here, "https://localhost:17670": here, "http://[::1]:1": here,
		"https://gw.example.com": "team",
	} {
		if got := (Gateway{Name: "team", URL: url}).Place(); got != want {
			t.Errorf("Place of %s = %q, want %q", url, got, want)
		}
	}
	if got := (Gateway{URL: "https://gw.example.com:443"}).Place(); got != "gw.example.com" {
		t.Errorf("Place without a name = %q", got)
	}
}

// Two gateways on one Mac are two places: "This Mac" alone would not say which
// one an agent is on.
func TestPlace_TellsLocalGatewaysApart(t *testing.T) {
	const local = `{"gateway_endpoint":"http://127.0.0.1:8090","auth_mode":"plaintext"}`
	const local2 = `{"gateway_endpoint":"https://localhost:17670","auth_mode":"oidc"}`
	const away = `{"gateway_endpoint":"https://gw.example.com","auth_mode":"plaintext"}`
	here := Gateway{URL: "http://127.0.0.1:1"}.Place()
	for _, tc := range []struct {
		name, want string
		others     map[string]string
	}{
		{"alone", here, nil},
		{"beside a remote one", here, map[string]string{"away": away}},
		{"beside a broken one", here, map[string]string{"broken": "{"}},
		{"beside a local one", here + " (lab)", map[string]string{"second": local2, "away": away}},
	} {
		metadata := map[string]string{"lab": local}
		for name, content := range tc.others {
			metadata[name] = content
		}
		gateway, err := CLIGateway(configDir(t, "lab", metadata), "")
		if err != nil {
			t.Fatal(err)
		}
		if got := gateway.Place(); got != tc.want {
			t.Errorf("%s: place = %q, want %q", tc.name, got, tc.want)
		}
	}
}

// The BFF's default address has no scheme, and it takes others like it.
func TestPlace_OfAnAddressWithoutAScheme(t *testing.T) {
	here := Gateway{URL: "http://localhost:50051"}.Place()
	for address, want := range map[string]string{
		"localhost:50051": here,
		"127.0.0.1:8090":  here,
		"[::1]:8090":      here,
		"lab.test:50051":  "lab.test",
		"lab.test":        "lab.test",
	} {
		if got := (Gateway{URL: address}).Place(); got != want {
			t.Errorf("Place() of %q = %q, want %q", address, got, want)
		}
	}
}
