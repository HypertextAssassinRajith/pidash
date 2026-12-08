package integrations

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pidash/internal/config"
)

func TestTailscaleLocalSocketAndDecode(t *testing.T) {
	// Keep Unix socket path short (<104 bytes on macOS).
	dir, err := os.MkdirTemp("", "ts-*")
	if err != nil {
		t.Fatalf("mkdirtemp: %v", err)
	}
	if len(dir) > 70 {
		_ = os.RemoveAll(dir)
		dir, err = os.MkdirTemp("/tmp", "ts-*")
		if err != nil {
			t.Fatalf("mkdirtemp /tmp: %v", err)
		}
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })

	sockPath := filepath.Join(dir, "ts.sock")
	ln, err := net.Listen("unix", sockPath)
	if err != nil {
		t.Fatalf("listen unix: %v", err)
	}
	defer ln.Close()

	srv := &http.Server{
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/localapi/v0/status" {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"Version":        "1.78.1-t12345",
				"BackendState":   "Running",
				"MagicDNSSuffix": "tail999.ts.net",
				"CurrentTailnet": map[string]any{
					"Name":            "home.ts",
					"MagicDNSSuffix":  "tail999.ts.net",
					"MagicDNSEnabled": true,
				},
				"Health": []string{},
				"Self": map[string]any{
					"ID":             "self1",
					"HostName":       "raspberrypi",
					"DNSName":        "raspberrypi.tail999.ts.net.",
					"OS":             "linux",
					"TailscaleIPs":   []string{"100.64.0.1", "fd7a::1"},
					"Online":         true,
					"Relay":          "sin",
					"ExitNodeOption": true,
					"PrimaryRoutes":  []string{"192.168.1.0/24"},
				},
				"Peer": map[string]any{
					"k1": map[string]any{
						"ID":           "p1",
						"HostName":     "laptop",
						"DNSName":      "laptop.tail999.ts.net.",
						"OS":           "macOS",
						"TailscaleIPs": []string{"100.64.0.2"},
						"Online":       true,
						"Active":       true,
						"CurAddr":      "192.168.1.44:41641",
						"Relay":        "sin",
						"RxBytes":      500000,
						"TxBytes":      200000,
						"LastSeen":     time.Now().Format(time.RFC3339),
					},
					"k2": map[string]any{
						"ID":           "p2",
						"HostName":     "old-phone",
						"DNSName":      "old-phone.tail999.ts.net.",
						"OS":           "android",
						"TailscaleIPs": []string{"100.64.0.3"},
						"Online":       false,
						"Active":       false,
						"LastSeen":     time.Now().Add(-3 * time.Hour).Format(time.RFC3339),
					},
				},
			})
		}),
	}
	go func() { _ = srv.Serve(ln) }()
	defer srv.Close()

	svc := config.ServiceConfig{
		ID:   "tailscale",
		Name: "Tailscale",
		Type: "systemd",
		Unit: "tailscaled.service",
		Integration: &config.IntegrationConfig{
			Kind: "tailscale",
			URL:  "unix://" + sockPath,
		},
	}
	if InferKind(svc) != "tailscale" {
		t.Fatalf("expected inferred kind tailscale")
	}

	client := NewClient(false)
	res := client.Fetch(context.Background(), svc, "tailscale")
	if !res.OK || res.Error != "" {
		t.Fatalf("expected OK tailscale result, got ok=%v err=%q", res.OK, res.Error)
	}
	if res.Data["backend_state"] != "Running" || res.Data["version"] != "1.78.1" {
		t.Fatalf("unexpected tailscale metadata: %+v", res.Data)
	}
	self, _ := res.Data["self"].(map[string]any)
	if self["ip"] != "100.64.0.1" || self["subnet_router"] != true {
		t.Fatalf("unexpected self node: %+v", self)
	}
	summary, _ := res.Data["summary"].(map[string]any)
	if summary["total_peers"] != 2 || summary["online_peers"] != 1 || summary["direct_peers"] != 1 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	peers, _ := res.Data["peers"].([]map[string]any)
	if len(peers) != 2 || peers[0]["hostname"] != "laptop" {
		t.Fatalf("expected active peer first, got %+v", peers)
	}
}

func TestTailscaleCloudAPIAndMock(t *testing.T) {
	fakeAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, ok := r.BasicAuth()
		if !ok || user != "tskey-api-test-123" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if !strings.HasSuffix(r.URL.Path, "/api/v2/tailnet/my-tailnet/devices") {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"devices": []map[string]any{
				{
					"id":        "dev1",
					"hostname":  "pi-server",
					"name":      "pi-server.tail.ts.net",
					"os":        "linux",
					"addresses": []string{"100.80.1.1"},
					"lastSeen":  time.Now().Format(time.RFC3339),
				},
				{
					"id":        "dev2",
					"hostname":  "offline-box",
					"name":      "offline-box.tail.ts.net",
					"os":        "windows",
					"addresses": []string{"100.80.1.2"},
					"lastSeen":  time.Now().Add(-2 * time.Hour).Format(time.RFC3339),
				},
			},
		})
	}))
	defer fakeAPI.Close()

	t.Setenv("TEST_TS_API_KEY", "tskey-api-test-123")
	svc := config.ServiceConfig{
		ID:   "tailscale",
		Name: "Tailscale",
		Integration: &config.IntegrationConfig{
			Kind:     "tailscale",
			URL:      fakeAPI.URL,
			Username: "my-tailnet",
			APIKey:   "$TEST_TS_API_KEY",
		},
	}

	client := NewClient(false)
	res := client.Fetch(context.Background(), svc, "tailscale")
	if !res.OK || res.Data["source"] != "cloud_api" {
		t.Fatalf("expected cloud_api result, got %+v", res)
	}
	summary, _ := res.Data["summary"].(map[string]any)
	if summary["total_peers"] != 2 || summary["online_peers"] != 1 {
		t.Fatalf("unexpected cloud summary: %+v", summary)
	}

	// Mock mode
	mockClient := NewClient(true)
	mockRes := mockClient.Fetch(context.Background(), config.ServiceConfig{ID: "tailscale"}, "tailscale")
	if !mockRes.OK || !mockRes.Mock || mockRes.Data == nil {
		t.Fatalf("unexpected mock tailscale result: %+v", mockRes)
	}
}
