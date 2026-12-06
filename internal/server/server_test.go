package server

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"pidash/internal/config"
	"pidash/internal/manager"
	"pidash/internal/system"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	cfg := config.Default()
	mgr, err := manager.New(cfg, true)
	if err != nil {
		t.Fatalf("manager.New: %v", err)
	}
	t.Cleanup(mgr.Close)

	sys := system.NewCollector(cfg.Disks, true)
	srv, err := New(cfg, mgr, sys, true)
	if err != nil {
		t.Fatalf("server.New: %v", err)
	}
	ts := httptest.NewServer(srv.Handler())
	t.Cleanup(ts.Close)
	return ts
}

func TestOverviewAndStaticUI(t *testing.T) {
	ts := newTestServer(t)

	// Static index.html
	res, err := http.Get(ts.URL + "/")
	if err != nil {
		t.Fatalf("GET /: %v", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /, got %d", res.StatusCode)
	}

	// Overview JSON
	ovRes, err := http.Get(ts.URL + "/api/overview")
	if err != nil {
		t.Fatalf("GET /api/overview: %v", err)
	}
	defer ovRes.Body.Close()
	if ovRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /api/overview, got %d", ovRes.StatusCode)
	}
	var payload struct {
		Title    string                  `json:"title"`
		Mock     bool                    `json:"mock"`
		Services []manager.ServiceStatus `json:"services"`
	}
	if err := json.NewDecoder(ovRes.Body).Decode(&payload); err != nil {
		t.Fatalf("decode overview: %v", err)
	}
	if !payload.Mock || len(payload.Services) < 6 {
		t.Fatalf("unexpected overview payload: %+v", payload)
	}
}

func TestServiceActionsAndLogs(t *testing.T) {
	ts := newTestServer(t)

	// Stop jellyfin
	resp, err := http.Post(ts.URL+"/api/services/jellyfin/stop", "application/json", nil)
	if err != nil {
		t.Fatalf("POST stop: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on stop, got %d", resp.StatusCode)
	}

	var actionResp struct {
		OK      bool                  `json:"ok"`
		Service manager.ServiceStatus `json:"service"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&actionResp); err != nil {
		t.Fatalf("decode stop response: %v", err)
	}
	if !actionResp.OK || actionResp.Service.State != "stopped" {
		t.Fatalf("expected stopped state, got %+v", actionResp)
	}

	// Unknown service -> 404
	nfRes, err := http.Post(ts.URL+"/api/services/nonexistent/start", "application/json", nil)
	if err != nil {
		t.Fatalf("POST nonexistent: %v", err)
	}
	defer nfRes.Body.Close()
	if nfRes.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown service, got %d", nfRes.StatusCode)
	}

	// Fetch logs
	logRes, err := http.Get(ts.URL + "/api/services/jellyfin/logs?lines=50")
	if err != nil {
		t.Fatalf("GET logs: %v", err)
	}
	defer logRes.Body.Close()
	if logRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on logs, got %d", logRes.StatusCode)
	}
	var logPayload struct {
		ID    string   `json:"id"`
		Lines []string `json:"lines"`
	}
	if err := json.NewDecoder(logRes.Body).Decode(&logPayload); err != nil {
		t.Fatalf("decode logs: %v", err)
	}
	if logPayload.ID != "jellyfin" || len(logPayload.Lines) == 0 {
		t.Fatalf("expected jellyfin log lines, got %+v", logPayload)
	}
}

func TestSSELogStream(t *testing.T) {
	ts := newTestServer(t)

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ts.URL+"/api/services/qbittorrent/logs/stream?lines=10", nil)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("GET stream: %v", err)
	}
	defer res.Body.Close()

	if ct := res.Header.Get("Content-Type"); !strings.Contains(ct, "text/event-stream") {
		t.Fatalf("expected text/event-stream content-type, got %q", ct)
	}

	sc := bufio.NewScanner(res.Body)
	gotLogEvent := false
	for sc.Scan() {
		if strings.HasPrefix(sc.Text(), "event: log") {
			gotLogEvent = true
			break
		}
	}
	if !gotLogEvent {
		t.Fatalf("expected at least one SSE log event")
	}
}
