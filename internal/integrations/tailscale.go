package integrations

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"sort"
	"strings"
	"time"

	"pidash/internal/config"
)

const (
	defaultTailscaleSocket = "/var/run/tailscale/tailscaled.sock"
	maxTailscaleJSONBytes  = 4 * 1024 * 1024
)

func resolveTailscaleAPIKey(svc config.ServiceConfig) string {
	raw := ""
	if svc.Integration != nil {
		raw = strings.TrimSpace(svc.Integration.APIKey)
	}
	if strings.HasPrefix(raw, "$") && len(raw) > 1 {
		envName := strings.Trim(strings.TrimPrefix(raw, "$"), "{}")
		return strings.TrimSpace(os.Getenv(envName))
	}
	return raw
}

func fetchTailscale(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	// If an API key is configured, query the Tailscale Cloud API v2.
	if apiKey := resolveTailscaleAPIKey(svc); apiKey != "" {
		return fetchTailscaleCloudAPI(ctx, svc, apiKey)
	}

	// Otherwise try local tailscaled Unix socket first (fast, zero subprocesses on Linux/Pi).
	sockPath := defaultTailscaleSocket
	if svc.Integration != nil && strings.HasPrefix(svc.Integration.URL, "unix://") {
		sockPath = strings.TrimPrefix(svc.Integration.URL, "unix://")
	}
	if data, err := fetchTailscaleLocalSocket(ctx, sockPath); err == nil {
		return data, nil
	}

	// Fall back to `tailscale status --json` CLI (works on macOS, custom sockets, Windows).
	data, err := fetchTailscaleCLI(ctx)
	if err != nil {
		return nil, fmt.Errorf("Tailscale unavailable (%v) — install Tailscale on this host or add a Tailscale API key in Edit → Integration", err)
	}
	return data, nil
}

func fetchTailscaleLocalSocket(ctx context.Context, sockPath string) (map[string]any, error) {
	if _, err := os.Stat(sockPath); err != nil {
		return nil, err
	}
	dialer := &net.Dialer{Timeout: 2 * time.Second}
	hc := &http.Client{
		Timeout: 3 * time.Second,
		Transport: &http.Transport{
			DialContext: func(dctx context.Context, _, _ string) (net.Conn, error) {
				return dialer.DialContext(dctx, "unix", sockPath)
			},
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://local-tailscaled.sock/localapi/v0/status", nil)
	if err != nil {
		return nil, err
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("localapi HTTP %d", resp.StatusCode)
	}
	return decodeTailscaleLocalStatus(io.LimitReader(resp.Body, maxTailscaleJSONBytes), "local_socket")
}

func fetchTailscaleCLI(ctx context.Context) (map[string]any, error) {
	bin, err := exec.LookPath("tailscale")
	if err != nil {
		return nil, fmt.Errorf("tailscale CLI not found")
	}
	cmd := exec.CommandContext(ctx, bin, "status", "--json")
	var out bytes.Buffer
	cmd.Stdout = &out
	var errBuf bytes.Buffer
	cmd.Stderr = &errBuf
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(errBuf.String())
		if msg != "" {
			return nil, fmt.Errorf("%s", msg)
		}
		return nil, err
	}
	return decodeTailscaleLocalStatus(bytes.NewReader(out.Bytes()), "local_cli")
}

type tsLocalPeer struct {
	ID             string    `json:"ID"`
	HostName       string    `json:"HostName"`
	DNSName        string    `json:"DNSName"`
	OS             string    `json:"OS"`
	TailscaleIPs   []string  `json:"TailscaleIPs"`
	Online         bool      `json:"Online"`
	Active         bool      `json:"Active"`
	CurAddr        string    `json:"CurAddr"`
	Relay          string    `json:"Relay"`
	RxBytes        int64     `json:"RxBytes"`
	TxBytes        int64     `json:"TxBytes"`
	LastSeen       time.Time `json:"LastSeen"`
	ExitNode       bool      `json:"ExitNode"`
	ExitNodeOption bool      `json:"ExitNodeOption"`
	Expired        bool      `json:"Expired"`
	Tags           []string  `json:"Tags"`
	PrimaryRoutes  []string  `json:"PrimaryRoutes"`
}

type tsLocalStatus struct {
	Version        string `json:"Version"`
	BackendState   string `json:"BackendState"`
	MagicDNSSuffix string `json:"MagicDNSSuffix"`
	CurrentTailnet *struct {
		Name            string `json:"Name"`
		MagicDNSSuffix  string `json:"MagicDNSSuffix"`
		MagicDNSEnabled bool   `json:"MagicDNSEnabled"`
	} `json:"CurrentTailnet"`
	Health         []string                `json:"Health"`
	Self           *tsLocalPeer            `json:"Self"`
	Peer           map[string]*tsLocalPeer `json:"Peer"`
	ExitNodeStatus *struct {
		ID           string   `json:"ID"`
		Online       bool     `json:"Online"`
		TailscaleIPs []string `json:"TailscaleIPs"`
	} `json:"ExitNodeStatus"`
}

func decodeTailscaleLocalStatus(r io.Reader, source string) (map[string]any, error) {
	var raw tsLocalStatus
	if err := json.NewDecoder(r).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode tailscale status: %w", err)
	}

	tailnetName := ""
	magicSuffix := strings.TrimSuffix(raw.MagicDNSSuffix, ".")
	magicEnabled := magicSuffix != ""
	if raw.CurrentTailnet != nil {
		tailnetName = raw.CurrentTailnet.Name
		if raw.CurrentTailnet.MagicDNSSuffix != "" {
			magicSuffix = strings.TrimSuffix(raw.CurrentTailnet.MagicDNSSuffix, ".")
		}
		magicEnabled = raw.CurrentTailnet.MagicDNSEnabled
	}

	selfMap := map[string]any{}
	if raw.Self != nil {
		selfDNS := strings.TrimSuffix(raw.Self.DNSName, ".")
		selfMap = map[string]any{
			"name":             tailscaleDisplayName(selfDNS, raw.Self.HostName, magicSuffix),
			"hostname":         raw.Self.HostName,
			"dns_name":         selfDNS,
			"ip":               firstIPv4(raw.Self.TailscaleIPs),
			"ips":              raw.Self.TailscaleIPs,
			"os":               raw.Self.OS,
			"online":           raw.Self.Online,
			"relay":            strings.ToUpper(raw.Self.Relay),
			"exit_node_option": raw.Self.ExitNodeOption,
			"subnet_router":    len(raw.Self.PrimaryRoutes) > 0,
			"routes":           raw.Self.PrimaryRoutes,
			"rx_bytes":         raw.Self.RxBytes,
			"tx_bytes":         raw.Self.TxBytes,
		}
	}

	peers := make([]map[string]any, 0, len(raw.Peer))
	onlineCount := 0
	activeCount := 0
	directCount := 0
	var totalRx, totalTx int64

	for _, p := range raw.Peer {
		if p == nil {
			continue
		}
		if p.Online {
			onlineCount++
		}
		if p.Active {
			activeCount++
		}
		direct := p.CurAddr != ""
		if direct && p.Online {
			directCount++
		}
		totalRx += p.RxBytes
		totalTx += p.TxBytes

		var lastSeenUnix int64
		if !p.LastSeen.IsZero() && p.LastSeen.Year() > 1970 {
			lastSeenUnix = p.LastSeen.Unix()
		}

		peerDNS := strings.TrimSuffix(p.DNSName, ".")
		peers = append(peers, map[string]any{
			"id":               p.ID,
			"name":             tailscaleDisplayName(peerDNS, p.HostName, magicSuffix),
			"hostname":         p.HostName,
			"dns_name":         peerDNS,
			"os":               p.OS,
			"ip":               firstIPv4(p.TailscaleIPs),
			"online":           p.Online,
			"active":           p.Active,
			"direct":           direct,
			"relay":            strings.ToUpper(p.Relay),
			"rx_bytes":         p.RxBytes,
			"tx_bytes":         p.TxBytes,
			"last_seen":        lastSeenUnix,
			"exit_node":        p.ExitNode,
			"exit_node_option": p.ExitNodeOption,
			"expired":          p.Expired,
			"tags":             p.Tags,
		})
	}

	sortTailscalePeers(peers)

	exitNodeActive := ""
	if raw.ExitNodeStatus != nil && raw.ExitNodeStatus.ID != "" {
		exitNodeActive = firstIPv4(raw.ExitNodeStatus.TailscaleIPs)
		for _, p := range peers {
			if p["id"] == raw.ExitNodeStatus.ID {
				if n, ok := p["name"].(string); ok && n != "" {
					exitNodeActive = n
				} else if h, ok := p["hostname"].(string); ok && h != "" {
					exitNodeActive = h
				}
				break
			}
		}
	}

	health := raw.Health
	if health == nil {
		health = []string{}
	}

	return map[string]any{
		"source":            source,
		"backend_state":     raw.BackendState,
		"version":           trimTailscaleVersion(raw.Version),
		"tailnet":           tailnetName,
		"magic_dns_suffix":  magicSuffix,
		"magic_dns_enabled": magicEnabled,
		"exit_node_active":  exitNodeActive,
		"health":            health,
		"self":              selfMap,
		"peers":             peers,
		"summary": map[string]any{
			"total_peers":    len(peers),
			"online_peers":   onlineCount,
			"active_peers":   activeCount,
			"direct_peers":   directCount,
			"total_rx_bytes": totalRx,
			"total_tx_bytes": totalTx,
		},
	}, nil
}

func fetchTailscaleCloudAPI(ctx context.Context, svc config.ServiceConfig, apiKey string) (map[string]any, error) {
	base := "https://api.tailscale.com"
	if svc.Integration != nil && svc.Integration.URL != "" && !strings.HasPrefix(svc.Integration.URL, "unix://") {
		base = strings.TrimRight(svc.Integration.URL, "/")
	}
	tailnet := "-"
	if svc.Integration != nil && strings.TrimSpace(svc.Integration.Username) != "" {
		tailnet = strings.TrimSpace(svc.Integration.Username)
	}

	endpoint := fmt.Sprintf("%s/api/v2/tailnet/%s/devices", base, url.PathEscape(tailnet))
	hc := &http.Client{Timeout: 4 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(apiKey, "")
	req.Header.Set("Accept", "application/json")

	resp, err := hc.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Tailscale API: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return nil, fmt.Errorf("Tailscale API unauthorized (check API key)")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("Tailscale API HTTP %d", resp.StatusCode)
	}

	var raw struct {
		Devices []struct {
			ID            string   `json:"id"`
			Hostname      string   `json:"hostname"`
			Name          string   `json:"name"`
			OS            string   `json:"os"`
			ClientVersion string   `json:"clientVersion"`
			Addresses     []string `json:"addresses"`
			LastSeen      string   `json:"lastSeen"`
			Authorized    bool     `json:"authorized"`
			KeyExpiryDis  bool     `json:"keyExpiryDisabled"`
			Tags          []string `json:"tags"`
		} `json:"devices"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxTailscaleJSONBytes)).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode Tailscale API devices: %w", err)
	}

	now := time.Now()
	peers := make([]map[string]any, 0, len(raw.Devices))
	onlineCount := 0
	for _, d := range raw.Devices {
		var lastSeenUnix int64
		online := false
		if d.LastSeen != "" {
			if ts, err := time.Parse(time.RFC3339, d.LastSeen); err == nil {
				lastSeenUnix = ts.Unix()
				// Tailscale API considers devices seen within ~5 minutes as recently online.
				online = now.Sub(ts) <= 5*time.Minute
			}
		}
		if online {
			onlineCount++
		}
		peerDNS := strings.TrimSuffix(d.Name, ".")
		peers = append(peers, map[string]any{
			"id":        d.ID,
			"name":      tailscaleDisplayName(peerDNS, d.Hostname, ""),
			"hostname":  d.Hostname,
			"dns_name":  peerDNS,
			"os":        d.OS,
			"ip":        firstIPv4(d.Addresses),
			"online":    online,
			"active":    false,
			"direct":    false,
			"last_seen": lastSeenUnix,
			"tags":      d.Tags,
		})
	}
	sortTailscalePeers(peers)

	return map[string]any{
		"source":            "cloud_api",
		"backend_state":     "Running",
		"tailnet":           tailnet,
		"magic_dns_enabled": true,
		"health":            []string{},
		"self":              map[string]any{},
		"peers":             peers,
		"summary": map[string]any{
			"total_peers":  len(peers),
			"online_peers": onlineCount,
			"active_peers": 0,
			"direct_peers": 0,
		},
	}, nil
}

func sortTailscalePeers(peers []map[string]any) {
	peerSortKey := func(p map[string]any) string {
		if n, ok := p["name"].(string); ok && n != "" {
			return strings.ToLower(n)
		}
		if h, ok := p["hostname"].(string); ok && h != "" {
			return strings.ToLower(h)
		}
		if d, ok := p["dns_name"].(string); ok && d != "" {
			return strings.ToLower(d)
		}
		return ""
	}
	sort.Slice(peers, func(i, j int) bool {
		ai, _ := peers[i]["active"].(bool)
		aj, _ := peers[j]["active"].(bool)
		if ai != aj {
			return ai
		}
		oi, _ := peers[i]["online"].(bool)
		oj, _ := peers[j]["online"].(bool)
		if oi != oj {
			return oi
		}
		return peerSortKey(peers[i]) < peerSortKey(peers[j])
	})
}

// sanitizeDNSLabel approximates Tailscale's MagicDNS hostname sanitization so we
// can tell whether DNSName is simply derived from HostName or was renamed in the
// Tailscale Admin Console.
func sanitizeDNSLabel(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	b.Grow(len(s))
	lastDash := true
	for _, r := range s {
		if r == '\'' || r == '\u2019' {
			continue
		}
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			b.WriteByte('-')
			lastDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

// tailscaleShortDNSName extracts the Tailscale machine name from a MagicDNS FQDN.
func tailscaleShortDNSName(dnsName, magicSuffix string) string {
	dns := strings.TrimSpace(strings.TrimSuffix(dnsName, "."))
	if dns == "" {
		return ""
	}
	suffix := strings.TrimSpace(strings.TrimSuffix(magicSuffix, "."))
	if suffix != "" {
		dotSuffix := "." + strings.ToLower(suffix)
		if strings.HasSuffix(strings.ToLower(dns), dotSuffix) {
			if trimmed := strings.TrimSpace(dns[:len(dns)-len(dotSuffix)]); trimmed != "" {
				return trimmed
			}
		}
	}
	if first, _, ok := strings.Cut(dns, "."); ok && first != "" {
		return first
	}
	return dns
}

// tailscaleDisplayName chooses the best display name for a Tailscale node.
// It prefers the Tailscale machine name from DNSName (e.g. custom names set in
// the Tailscale Admin Console instead of raw cloud hostnames like instance-... or
// ip-172-...), while preserving HostName casing when DNSName is just its slug.
func tailscaleDisplayName(dnsName, hostname, magicSuffix string) string {
	shortDNS := tailscaleShortDNSName(dnsName, magicSuffix)
	host := strings.TrimSpace(hostname)
	if shortDNS == "" {
		return host
	}
	if host != "" && sanitizeDNSLabel(host) == strings.ToLower(shortDNS) {
		return host
	}
	return shortDNS
}

func firstIPv4(ips []string) string {
	for _, ip := range ips {
		if strings.Contains(ip, ".") {
			return ip
		}
	}
	if len(ips) > 0 {
		return ips[0]
	}
	return ""
}

func trimTailscaleVersion(v string) string {
	v = strings.TrimSpace(v)
	if idx := strings.IndexByte(v, '-'); idx > 0 {
		return v[:idx]
	}
	return v
}

func mockTailscaleData() map[string]any {
	now := time.Now().Unix()
	peers := []map[string]any{
		{
			"id":               "ts-peer-1",
			"name":             "macbook-pro",
			"hostname":         "macbook-pro",
			"dns_name":         "macbook-pro.tail9a4b2.ts.net",
			"os":               "macOS",
			"ip":               "100.84.12.14",
			"online":           true,
			"active":           true,
			"direct":           true,
			"relay":            "SIN",
			"rx_bytes":         int64(842000000),
			"tx_bytes":         int64(196000000),
			"last_seen":        now,
			"exit_node":        false,
			"exit_node_option": false,
		},
		{
			"id":               "ts-peer-2",
			"name":             "iphone-16",
			"hostname":         "localhost",
			"dns_name":         "iphone-16.tail9a4b2.ts.net",
			"os":               "iOS",
			"ip":               "100.84.12.22",
			"online":           true,
			"active":           true,
			"direct":           false,
			"relay":            "SIN",
			"rx_bytes":         int64(214000000),
			"tx_bytes":         int64(48000000),
			"last_seen":        now - 12,
			"exit_node":        false,
			"exit_node_option": false,
		},
		{
			"id":               "ts-peer-3",
			"name":             "apple-tv",
			"hostname":         "apple-tv",
			"dns_name":         "apple-tv.tail9a4b2.ts.net",
			"os":               "tvOS",
			"ip":               "100.84.12.31",
			"online":           true,
			"active":           false,
			"direct":           true,
			"relay":            "SIN",
			"rx_bytes":         int64(1420000000),
			"tx_bytes":         int64(64000000),
			"last_seen":        now - 90,
			"exit_node":        false,
			"exit_node_option": true,
		},
		{
			"id":               "ts-peer-4",
			"name":             "homelab-nas",
			"hostname":         "ip-172-26-13-232",
			"dns_name":         "homelab-nas.tail9a4b2.ts.net",
			"os":               "linux",
			"ip":               "100.84.12.40",
			"online":           true,
			"active":           false,
			"direct":           true,
			"relay":            "SIN",
			"rx_bytes":         int64(312000000),
			"tx_bytes":         int64(510000000),
			"last_seen":        now - 180,
			"exit_node":        false,
			"exit_node_option": true,
		},
		{
			"id":               "ts-peer-5",
			"name":             "pixel-tablet",
			"hostname":         "pixel-tablet",
			"dns_name":         "pixel-tablet.tail9a4b2.ts.net",
			"os":               "android",
			"ip":               "100.84.12.55",
			"online":           false,
			"active":           false,
			"direct":           false,
			"relay":            "SIN",
			"rx_bytes":         int64(0),
			"tx_bytes":         int64(0),
			"last_seen":        now - 6*3600,
			"exit_node":        false,
			"exit_node_option": false,
		},
	}

	return map[string]any{
		"source":            "local_socket",
		"backend_state":     "Running",
		"version":           "1.78.1",
		"tailnet":           "home.tailnet",
		"magic_dns_suffix":  "tail9a4b2.ts.net",
		"magic_dns_enabled": true,
		"exit_node_active":  "",
		"health":            []string{},
		"self": map[string]any{
			"name":             "raspberrypi",
			"hostname":         "raspberrypi",
			"dns_name":         "raspberrypi.tail9a4b2.ts.net",
			"ip":               "100.84.12.5",
			"ips":              []string{"100.84.12.5", "fd7a:115c:a1e0::5"},
			"os":               "linux",
			"online":           true,
			"relay":            "SIN",
			"exit_node_option": true,
			"subnet_router":    true,
			"routes":           []string{"192.168.1.0/24"},
			"rx_bytes":         int64(2788000000),
			"tx_bytes":         int64(818000000),
		},
		"peers": peers,
		"summary": map[string]any{
			"total_peers":    len(peers),
			"online_peers":   4,
			"active_peers":   2,
			"direct_peers":   3,
			"total_rx_bytes": int64(2788000000),
			"total_tx_bytes": int64(818000000),
		},
	}
}
