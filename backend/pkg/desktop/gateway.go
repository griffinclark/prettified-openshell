package desktop

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

// Gateway is one the openshell CLI knows.
type Gateway struct {
	Name       string
	URL        string
	CACert     string
	ClientCert string
	ClientKey  string
	// HasNeighbor says that the CLI knows another gateway on this machine.
	HasNeighbor bool
}

// ConfigDir is the openshell CLI's directory.
func ConfigDir() (string, error) {
	if base := os.Getenv("XDG_CONFIG_HOME"); base != "" {
		return filepath.Join(base, "openshell"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", errors.New("this user has no home directory")
	}
	return filepath.Join(home, ".config", "openshell"), nil
}

var gatewayName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)

// CLIGateway is the gateway called name in the CLI's directory, or without a
// name the one `openshell gateway select` chose.
func CLIGateway(dir, name string) (Gateway, error) {
	if name == "" {
		active, err := os.ReadFile(filepath.Join(dir, "active_gateway")) //nolint:gosec // G304: the CLI's own file
		if err != nil {
			return Gateway{}, errors.New("no gateway is chosen; run openshell gateway select in a terminal")
		}
		name = strings.TrimSpace(string(active))
	}
	if !gatewayName.MatchString(name) {
		return Gateway{}, fmt.Errorf("%q is not a gateway name", name)
	}
	home := filepath.Join(dir, "gateways", name)
	content, err := os.ReadFile(filepath.Join(home, "metadata.json")) //nolint:gosec // G304: name is checked above
	if err != nil {
		return Gateway{}, fmt.Errorf("the openshell CLI knows no gateway called %q", name)
	}
	var metadata struct {
		AuthMode *string `json:"auth_mode"`
		Endpoint string  `json:"gateway_endpoint"`
	}
	if json.Unmarshal(content, &metadata) != nil || metadata.Endpoint == "" {
		return Gateway{}, fmt.Errorf("the settings of the gateway %q could not be read", name)
	}
	gateway := Gateway{Name: name, URL: metadata.Endpoint, HasNeighbor: hasLocalGatewayBeside(dir, name)}
	switch {
	case metadata.AuthMode == nil, *metadata.AuthMode == "mtls":
		certs := filepath.Join(home, "mtls")
		gateway.CACert = filepath.Join(certs, "ca.crt")
		gateway.ClientCert = filepath.Join(certs, "tls.crt")
		gateway.ClientKey = filepath.Join(certs, "tls.key")
	case *metadata.AuthMode == "plaintext":
	default:
		return Gateway{}, fmt.Errorf("the gateway %q signs people in, which this app cannot do yet", name)
	}
	return gateway, nil
}

// hasLocalGatewayBeside says whether the CLI knows a gateway on this machine
// other than the one called name. One it cannot read does not count.
func hasLocalGatewayBeside(dir, name string) bool {
	files, _ := filepath.Glob(filepath.Join(dir, "gateways", "*", "metadata.json")) //nolint:errcheck // the pattern is fixed
	for _, file := range files {
		if filepath.Base(filepath.Dir(file)) == name {
			continue
		}
		content, err := os.ReadFile(file) //nolint:gosec // G304: the CLI's own file
		if err != nil {
			continue
		}
		var metadata struct {
			Endpoint string `json:"gateway_endpoint"`
		}
		if json.Unmarshal(content, &metadata) == nil && isLocal(hostOf(metadata.Endpoint)) {
			return true
		}
	}
	return false
}

func hostOf(endpoint string) string {
	if !strings.Contains(endpoint, "://") {
		endpoint = "//" + endpoint
	}
	if parsed, err := url.Parse(endpoint); err == nil {
		return parsed.Hostname()
	}
	return ""
}

func isLocal(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || ip != nil && ip.IsLoopback()
}

// Place is what to call where this gateway's agents run.
func (g Gateway) Place() string {
	host := hostOf(g.URL)
	if isLocal(host) {
		here := "This computer"
		if runtime.GOOS == "darwin" {
			here = "This Mac"
		}
		if g.HasNeighbor {
			return here + " (" + g.Name + ")"
		}
		return here
	}
	if g.Name != "" {
		return g.Name
	}
	return host
}
