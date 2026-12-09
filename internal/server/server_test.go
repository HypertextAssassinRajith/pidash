package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pidash/internal/config"
	"pidash/internal/manager"
	"pidash/internal/system"
)

func newTestServer(t *testing.T) (*httptest.Server, string) {
	t.Helper()
	cfg := config.Default()
	cfgPath := filepath.Join(t.TempDir(), "config.json")
	if err := config.Save(cfgPath, cfg); err != nil {
		t.Fatalf("config.Save: %v", err)
	}
	mgr, err := manager.New(cfg, true)
	if err != nil {
		t.Fatalf("manager.New: %v", err)
	}
	t.Cleanup(mgr.Close)

	sys := system.NewCollector(cfg.Disks, true)
	srv, err := New(cfg, cfgPath, mgr, sys, true)
	if err != nil {
		t.Fatalf("server.New: %v", err)
	}
	ts := httptest.NewServer(srv.Handler())
	t.Cleanup(ts.Close)
	return ts, cfgPath
}

func TestOverviewAndStaticUI(t *testing.T) {
	ts, _ := newTestServer(t)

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
	ts, _ := newTestServer(t)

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
	ts, _ := newTestServer(t)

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

func TestConfigAndServiceCRUD(t *testing.T) {
	ts, cfgPath := newTestServer(t)

	// GET /api/config
	res, err := http.Get(ts.URL + "/api/config")
	if err != nil {
		t.Fatalf("GET /api/config: %v", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /api/config, got %d", res.StatusCode)
	}
	var cfgResp struct {
		Config    config.Config `json:"config"`
		Persisted bool          `json:"persisted"`
	}
	if err := json.NewDecoder(res.Body).Decode(&cfgResp); err != nil {
		t.Fatalf("decode /api/config: %v", err)
	}
	if !cfgResp.Persisted || len(cfgResp.Config.Services) < 6 {
		t.Fatalf("unexpected /api/config payload: %+v", cfgResp)
	}

	// POST /api/services (add redis)
	newSvc := config.ServiceConfig{
		ID:       "redis",
		Name:     "Redis",
		Category: "Database",
		Icon:     "redis",
		Type:     "systemd",
		Unit:     "redis-server.service",
		Port:     6379,
	}
	body, _ := json.Marshal(newSvc)
	createRes, err := http.Post(ts.URL+"/api/services", "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatalf("POST /api/services: %v", err)
	}
	defer createRes.Body.Close()
	if createRes.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 on create service, got %d", createRes.StatusCode)
	}

	// PUT /api/services/redis (update icon & name)
	newSvc.Name = "Redis Cache"
	newSvc.Icon = "database"
	putBody, _ := json.Marshal(newSvc)
	putReq, _ := http.NewRequest(http.MethodPut, ts.URL+"/api/services/redis", bytes.NewReader(putBody))
	putReq.Header.Set("Content-Type", "application/json")
	putRes, err := http.DefaultClient.Do(putReq)
	if err != nil {
		t.Fatalf("PUT /api/services/redis: %v", err)
	}
	defer putRes.Body.Close()
	if putRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on update service, got %d", putRes.StatusCode)
	}

	// Verify persisted to disk
	savedCfg, err := config.Load(cfgPath)
	if err != nil {
		t.Fatalf("config.Load after PUT: %v", err)
	}
	foundRedis := false
	for _, s := range savedCfg.Services {
		if s.ID == "redis" && s.Name == "Redis Cache" && s.Icon == "database" {
			foundRedis = true
		}
	}
	if !foundRedis {
		t.Fatalf("expected updated redis service to be persisted in %s", cfgPath)
	}

	// PUT /api/config (invalid config returns 400)
	badReq, _ := http.NewRequest(http.MethodPut, ts.URL+"/api/config", strings.NewReader(`{"title":"Broken","services":[]}`))
	badReq.Header.Set("Content-Type", "application/json")
	badRes, err := http.DefaultClient.Do(badReq)
	if err != nil {
		t.Fatalf("PUT invalid /api/config: %v", err)
	}
	defer badRes.Body.Close()
	if badRes.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid config, got %d", badRes.StatusCode)
	}

	// DELETE /api/services/redis
	delReq, _ := http.NewRequest(http.MethodDelete, ts.URL+"/api/services/redis", nil)
	delRes, err := http.DefaultClient.Do(delReq)
	if err != nil {
		t.Fatalf("DELETE /api/services/redis: %v", err)
	}
	defer delRes.Body.Close()
	if delRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on delete service, got %d", delRes.StatusCode)
	}

	// GET /api/system/units
	unitsRes, err := http.Get(ts.URL + "/api/system/units")
	if err != nil {
		t.Fatalf("GET /api/system/units: %v", err)
	}
	defer unitsRes.Body.Close()
	if unitsRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /api/system/units, got %d", unitsRes.StatusCode)
	}

	// PUT /api/dashboard (save drag-and-drop widget layout with width & height)
	dashBody := `{"widgets":[{"id":"w1","type":"clock","tab":"home","cols":4,"rows":2},{"id":"w2","type":"service_switches","tab":"home","cols":8,"rows":3}]}`
	dashReq, _ := http.NewRequest(http.MethodPut, ts.URL+"/api/dashboard", strings.NewReader(dashBody))
	dashReq.Header.Set("Content-Type", "application/json")
	dashRes, err := http.DefaultClient.Do(dashReq)
	if err != nil {
		t.Fatalf("PUT /api/dashboard: %v", err)
	}
	defer dashRes.Body.Close()
	if dashRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on PUT /api/dashboard, got %d", dashRes.StatusCode)
	}

	// GET /api/integrations/qbittorrent?kind=qbittorrent
	intRes, err := http.Get(ts.URL + "/api/integrations/qbittorrent?kind=qbittorrent")
	if err != nil {
		t.Fatalf("GET /api/integrations/qbittorrent: %v", err)
	}
	defer intRes.Body.Close()
	if intRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /api/integrations/qbittorrent, got %d", intRes.StatusCode)
	}
	var intPayload struct {
		OK   bool           `json:"ok"`
		Kind string         `json:"kind"`
		Data map[string]any `json:"data"`
	}
	if err := json.NewDecoder(intRes.Body).Decode(&intPayload); err != nil {
		t.Fatalf("decode integration: %v", err)
	}
	if !intPayload.OK || intPayload.Kind != "qbittorrent" || intPayload.Data == nil {
		t.Fatalf("unexpected integration payload: %+v", intPayload)
	}

	// GET /api/integrations/auto?kind=plex
	plexRes, err := http.Get(ts.URL + "/api/integrations/auto?kind=plex")
	if err != nil {
		t.Fatalf("GET plex integration: %v", err)
	}
	defer plexRes.Body.Close()
	if plexRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on plex integration, got %d", plexRes.StatusCode)
	}
	var plexPayload struct {
		OK   bool           `json:"ok"`
		Kind string         `json:"kind"`
		Data map[string]any `json:"data"`
	}
	if err := json.NewDecoder(plexRes.Body).Decode(&plexPayload); err != nil {
		t.Fatalf("decode plex integration: %v", err)
	}
	if !plexPayload.OK || plexPayload.Kind != "plex" || plexPayload.Data["streams"] == nil || plexPayload.Data["libraries"] == nil || plexPayload.Data["recently_added"] == nil {
		t.Fatalf("unexpected plex integration payload: %+v", plexPayload)
	}

	// POST /api/integrations/auto/plex/scan?section=1
	scanRes, err := http.Post(ts.URL+"/api/integrations/auto/plex/scan?section=1", "application/json", nil)
	if err != nil {
		t.Fatalf("POST plex scan: %v", err)
	}
	defer scanRes.Body.Close()
	if scanRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on plex scan, got %d", scanRes.StatusCode)
	}

	// Invalid section key -> 400
	badScan, err := http.Post(ts.URL+"/api/integrations/auto/plex/scan?section=bad", "application/json", nil)
	if err != nil {
		t.Fatalf("POST invalid plex scan: %v", err)
	}
	defer badScan.Body.Close()
	if badScan.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid plex scan section, got %d", badScan.StatusCode)
	}

	// GET /api/integrations/auto/plex/thumb (valid & traversal rejected)
	thumbRes, err := http.Get(ts.URL + "/api/integrations/auto/plex/thumb?path=/library/mock/dune&w=200&h=300")
	if err != nil {
		t.Fatalf("GET plex thumb: %v", err)
	}
	defer thumbRes.Body.Close()
	if thumbRes.StatusCode != http.StatusOK || !strings.Contains(thumbRes.Header.Get("Content-Type"), "image/") {
		t.Fatalf("expected 200 image on plex thumb, got status=%d ct=%q", thumbRes.StatusCode, thumbRes.Header.Get("Content-Type"))
	}

	badThumb, err := http.Get(ts.URL + "/api/integrations/auto/plex/thumb?path=/etc/passwd")
	if err != nil {
		t.Fatalf("GET bad plex thumb: %v", err)
	}
	defer badThumb.Body.Close()
	if badThumb.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid plex thumb path, got %d", badThumb.StatusCode)
	}

	// GET /api/system/storage/tree
	treeRes, err := http.Get(ts.URL + "/api/system/storage/tree?path=/&depth=2")
	if err != nil {
		t.Fatalf("GET storage tree: %v", err)
	}
	defer treeRes.Body.Close()
	if treeRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on storage tree, got %d", treeRes.StatusCode)
	}
	var treePayload system.DiskTreeResult
	if err := json.NewDecoder(treeRes.Body).Decode(&treePayload); err != nil {
		t.Fatalf("decode storage tree: %v", err)
	}
	if treePayload.Root == nil || len(treePayload.Root.Children) == 0 || treePayload.Root.SizeBytes == 0 {
		t.Fatalf("unexpected storage tree payload: %+v", treePayload)
	}

	// GET /api/integrations/auto?kind=tailscale
	tsRes, err := http.Get(ts.URL + "/api/integrations/auto?kind=tailscale")
	if err != nil {
		t.Fatalf("GET tailscale integration: %v", err)
	}
	defer tsRes.Body.Close()
	if tsRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on tailscale integration, got %d", tsRes.StatusCode)
	}
	var tsPayload struct {
		OK   bool           `json:"ok"`
		Kind string         `json:"kind"`
		Data map[string]any `json:"data"`
	}
	if err := json.NewDecoder(tsRes.Body).Decode(&tsPayload); err != nil {
		t.Fatalf("decode tailscale integration: %v", err)
	}
	if !tsPayload.OK || tsPayload.Kind != "tailscale" || tsPayload.Data["peers"] == nil || tsPayload.Data["self"] == nil {
		t.Fatalf("unexpected tailscale payload: %+v", tsPayload)
	}

	// GET /api/system/hotspot
	hsRes, err := http.Get(ts.URL + "/api/system/hotspot")
	if err != nil {
		t.Fatalf("GET hotspot: %v", err)
	}
	defer hsRes.Body.Close()
	if hsRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on hotspot, got %d", hsRes.StatusCode)
	}
	var hsPayload system.HotspotStatus
	if err := json.NewDecoder(hsRes.Body).Decode(&hsPayload); err != nil {
		t.Fatalf("decode hotspot: %v", err)
	}
	if !hsPayload.Active || len(hsPayload.Clients) == 0 || hsPayload.TotalDownBps <= 0 {
		t.Fatalf("unexpected hotspot payload: %+v", hsPayload)
	}

	// Invalid iface -> 400
	badHS, err := http.Get(ts.URL + "/api/system/hotspot?iface=--evil")
	if err != nil {
		t.Fatalf("GET bad hotspot iface: %v", err)
	}
	defer badHS.Body.Close()
	if badHS.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid hotspot iface, got %d", badHS.StatusCode)
	}

	// Historical range (7d) & invalid custom range -> 400
	hs7d, err := http.Get(ts.URL + "/api/system/hotspot?range=7d")
	if err != nil {
		t.Fatalf("GET hotspot 7d: %v", err)
	}
	defer hs7d.Body.Close()
	if hs7d.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on hotspot 7d, got %d", hs7d.StatusCode)
	}
	var hs7Payload system.HotspotStatus
	if err := json.NewDecoder(hs7d.Body).Decode(&hs7Payload); err != nil {
		t.Fatalf("decode hotspot 7d: %v", err)
	}
	if hs7Payload.Range != "7d" || hs7Payload.PeriodDownBytes == 0 || hs7Payload.PeriodUpBytes == 0 {
		t.Fatalf("unexpected 7d hotspot payload: %+v", hs7Payload)
	}

	badRange, err := http.Get(ts.URL + "/api/system/hotspot?range=custom&from=2026-12-10&to=2026-12-01")
	if err != nil {
		t.Fatalf("GET bad hotspot range: %v", err)
	}
	defer badRange.Body.Close()
	if badRange.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid custom hotspot range, got %d", badRange.StatusCode)
	}

	// GET /api/integrations/auto?kind=filebrowser & search
	fbRes, err := http.Get(ts.URL + "/api/integrations/auto?kind=filebrowser")
	if err != nil {
		t.Fatalf("GET filebrowser integration: %v", err)
	}
	defer fbRes.Body.Close()
	if fbRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on filebrowser integration, got %d", fbRes.StatusCode)
	}
	var fbPayload struct {
		OK   bool           `json:"ok"`
		Kind string         `json:"kind"`
		Data map[string]any `json:"data"`
	}
	if err := json.NewDecoder(fbRes.Body).Decode(&fbPayload); err != nil {
		t.Fatalf("decode filebrowser integration: %v", err)
	}
	if !fbPayload.OK || fbPayload.Kind != "filebrowser" || fbPayload.Data["sources"] == nil || fbPayload.Data["shares"] == nil {
		t.Fatalf("unexpected filebrowser payload: %+v", fbPayload)
	}

	fbSearch, err := http.Get(ts.URL + "/api/integrations/auto/filebrowser/search?q=backup")
	if err != nil {
		t.Fatalf("GET filebrowser search: %v", err)
	}
	defer fbSearch.Body.Close()
	if fbSearch.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on filebrowser search, got %d", fbSearch.StatusCode)
	}
}
