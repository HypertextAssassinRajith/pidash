package server

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"strconv"
	"sync"
	"time"

	"pidash/internal/config"
	"pidash/internal/integrations"
	"pidash/internal/manager"
	"pidash/internal/system"
)

//go:embed web/*
var webFiles embed.FS

const (
	maxConfigBodyBytes = 2 << 20 // 2 MiB
	svcStateCacheTTL   = 4 * time.Second
)

type cachedSvcState struct {
	state string
	at    time.Time
}

// Server serves the PiDash REST API, SSE log streams, and embedded web UI.
type Server struct {
	cfgMu      sync.RWMutex
	cfg        *config.Config
	configPath string
	bootListen string
	mgr        *manager.Manager
	sys        *system.Collector
	integ      *integrations.Client
	mock       bool
	svcStateMu sync.Mutex
	svcStates  map[string]cachedSvcState
	handler    http.Handler
}

// New constructs a configured HTTP Server handler.
func New(cfg *config.Config, configPath string, mgr *manager.Manager, sys *system.Collector, mock bool) (*Server, error) {
	s := &Server{
		cfg:        cfg.Clone(),
		configPath: configPath,
		bootListen: cfg.Listen,
		mgr:        mgr,
		sys:        sys,
		integ:      integrations.NewClient(mock),
		mock:       mock,
		svcStates:  make(map[string]cachedSvcState),
	}

	webSub, err := fs.Sub(webFiles, "web")
	if err != nil {
		return nil, fmt.Errorf("embed web fs: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/overview", s.handleOverview)
	mux.HandleFunc("GET /api/system", s.handleSystem)
	mux.HandleFunc("GET /api/system/storage/tree", s.handleStorageTree)
	mux.HandleFunc("GET /api/system/hotspot", s.handleHotspot)
	mux.HandleFunc("GET /api/system/logs", s.handleSystemLogs)
	mux.HandleFunc("GET /api/system/logs/stream", s.handleSystemLogsStream)
	mux.HandleFunc("GET /api/system/units", s.handleSystemUnits)
	mux.HandleFunc("GET /api/config", s.handleGetConfig)
	mux.HandleFunc("PUT /api/config", s.handlePutConfig)
	mux.HandleFunc("PUT /api/dashboard", s.handlePutDashboard)
	mux.HandleFunc("GET /api/integrations/{id}", s.handleIntegration)
	mux.HandleFunc("POST /api/integrations/{id}/plex/scan", s.handlePlexScan)
	mux.HandleFunc("GET /api/integrations/{id}/plex/thumb", s.handlePlexThumb)
	mux.HandleFunc("GET /api/integrations/{id}/filebrowser/search", s.handleFileBrowserSearch)
	mux.HandleFunc("GET /api/services", s.handleServices)
	mux.HandleFunc("POST /api/services", s.handleCreateService)
	mux.HandleFunc("PUT /api/services/{id}", s.handleUpdateService)
	mux.HandleFunc("DELETE /api/services/{id}", s.handleDeleteService)
	mux.HandleFunc("POST /api/services/{id}/start", s.handleServiceAction("start"))
	mux.HandleFunc("POST /api/services/{id}/stop", s.handleServiceAction("stop"))
	mux.HandleFunc("POST /api/services/{id}/restart", s.handleServiceAction("restart"))
	mux.HandleFunc("GET /api/services/{id}/logs", s.handleServiceLogs)
	mux.HandleFunc("GET /api/services/{id}/logs/stream", s.handleServiceLogsStream)
	mux.Handle("GET /", http.FileServer(http.FS(webSub)))

	s.handler = s.withHeaders(mux)
	return s, nil
}

// Handler returns the root http.Handler.
func (s *Server) Handler() http.Handler {
	return s.handler
}

func (s *Server) withHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleOverview(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	s.cfgMu.RLock()
	title := s.cfg.Title
	var dash *config.DashboardConfig
	if s.cfg.Dashboard != nil {
		cp := &config.DashboardConfig{
			Widgets: append([]config.WidgetConfig(nil), s.cfg.Dashboard.Widgets...),
		}
		dash = cp
	}
	s.cfgMu.RUnlock()

	services := s.mgr.ListStatus(ctx)
	s.recordServiceStates(services)

	writeJSON(w, http.StatusOK, map[string]any{
		"title":     title,
		"mock":      s.mock,
		"system":    s.sys.Collect(),
		"services":  services,
		"dashboard": dash,
	})
}

func (s *Server) recordServiceStates(statuses []manager.ServiceStatus) {
	now := time.Now()
	s.svcStateMu.Lock()
	for _, st := range statuses {
		s.svcStates[st.ID] = cachedSvcState{state: st.State, at: now}
	}
	s.svcStateMu.Unlock()
}

func (s *Server) recordSingleServiceState(id, state string) {
	s.svcStateMu.Lock()
	s.svcStates[id] = cachedSvcState{state: state, at: time.Now()}
	s.svcStateMu.Unlock()
}

func (s *Server) clearServiceStates() {
	s.svcStateMu.Lock()
	s.svcStates = make(map[string]cachedSvcState)
	s.svcStateMu.Unlock()
}

func (s *Server) cachedServiceState(id string) (string, bool) {
	s.svcStateMu.Lock()
	entry, ok := s.svcStates[id]
	s.svcStateMu.Unlock()
	if !ok || time.Since(entry.at) > svcStateCacheTTL {
		return "", false
	}
	return entry.state, true
}

func (s *Server) handleGetConfig(w http.ResponseWriter, _ *http.Request) {
	s.cfgMu.RLock()
	snap := s.cfg.Clone()
	s.cfgMu.RUnlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"config":           snap,
		"config_path":      s.configPath,
		"persisted":        s.configPath != "",
		"restart_required": snap.Listen != s.bootListen,
	})
}

func (s *Server) handlePutConfig(w http.ResponseWriter, r *http.Request) {
	var newCfg config.Config
	if err := decodeJSONBody(w, r, &newCfg); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	s.cfgMu.Lock()
	applied, err := s.applyConfigLocked(&newCfg)
	s.cfgMu.Unlock()
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errValidation) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":               true,
		"persisted":        s.configPath != "",
		"config_path":      s.configPath,
		"restart_required": applied.Listen != s.bootListen,
		"config":           applied,
	})
}

func (s *Server) handleCreateService(w http.ResponseWriter, r *http.Request) {
	var svc config.ServiceConfig
	if err := decodeJSONBody(w, r, &svc); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	s.cfgMu.Lock()
	next := s.cfg.Clone()
	next.Services = append(next.Services, svc)
	applied, err := s.applyConfigLocked(next)
	s.cfgMu.Unlock()
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errValidation) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err.Error())
		return
	}

	created := applied.Services[len(applied.Services)-1]
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":          true,
		"persisted":   s.configPath != "",
		"config_path": s.configPath,
		"service":     created,
		"config":      applied,
	})
}

func (s *Server) handleUpdateService(w http.ResponseWriter, r *http.Request) {
	targetID := r.PathValue("id")
	var svc config.ServiceConfig
	if err := decodeJSONBody(w, r, &svc); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	s.cfgMu.Lock()
	next := s.cfg.Clone()
	idx := -1
	for i := range next.Services {
		if next.Services[i].ID == targetID {
			idx = i
			break
		}
	}
	if idx < 0 {
		s.cfgMu.Unlock()
		writeError(w, http.StatusNotFound, manager.ErrNotFound.Error())
		return
	}
	next.Services[idx] = svc
	applied, err := s.applyConfigLocked(next)
	s.cfgMu.Unlock()
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errValidation) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"persisted":   s.configPath != "",
		"config_path": s.configPath,
		"service":     applied.Services[idx],
		"config":      applied,
	})
}

func (s *Server) handleDeleteService(w http.ResponseWriter, r *http.Request) {
	targetID := r.PathValue("id")

	s.cfgMu.Lock()
	next := s.cfg.Clone()
	idx := -1
	for i := range next.Services {
		if next.Services[i].ID == targetID {
			idx = i
			break
		}
	}
	if idx < 0 {
		s.cfgMu.Unlock()
		writeError(w, http.StatusNotFound, manager.ErrNotFound.Error())
		return
	}
	next.Services = append(next.Services[:idx], next.Services[idx+1:]...)
	applied, err := s.applyConfigLocked(next)
	s.cfgMu.Unlock()
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errValidation) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"persisted":   s.configPath != "",
		"config_path": s.configPath,
		"config":      applied,
	})
}

func (s *Server) handlePutDashboard(w http.ResponseWriter, r *http.Request) {
	var dash config.DashboardConfig
	if err := decodeJSONBody(w, r, &dash); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	s.cfgMu.Lock()
	next := s.cfg.Clone()
	next.Dashboard = &dash
	applied, err := s.applyConfigLocked(next)
	s.cfgMu.Unlock()
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, errValidation) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"persisted": s.configPath != "",
		"dashboard": applied.Dashboard,
	})
}

func (s *Server) resolveIntegrationService(id, kind string) (config.ServiceConfig, bool) {
	s.cfgMu.RLock()
	defer s.cfgMu.RUnlock()

	for _, sc := range s.cfg.Services {
		if sc.ID == id {
			return sc, true
		}
	}
	if (id == "auto" || id == "") && kind != "" {
		for _, sc := range s.cfg.Services {
			if integrations.InferKind(sc) == kind {
				return sc, true
			}
		}
	}
	return config.ServiceConfig{}, false
}

func (s *Server) handleIntegration(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	kind := r.URL.Query().Get("kind")

	svcCfg, found := s.resolveIntegrationService(id, kind)

	if !found {
		if (s.mock && kind != "") || kind == "tailscale" {
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			res := s.integ.Fetch(ctx, config.ServiceConfig{ID: kind, Name: kind}, kind)
			writeJSON(w, http.StatusOK, res)
			return
		}
		writeJSON(w, http.StatusOK, integrations.Result{
			Kind:      kind,
			ServiceID: id,
			OK:        false,
			Error:     "No matching service configured yet — add or link a service in Edit Mode.",
			FetchedAt: time.Now(),
		})
		return
	}

	// Avoid waiting on network timeouts when the service is stopped.
	// Reuse recent service state to avoid spawning systemctl on every 1s integration poll.
	if !s.mock {
		stateStr, ok := s.cachedServiceState(svcCfg.ID)
		if !ok {
			if svc, err := s.mgr.Get(svcCfg.ID); err == nil {
				sctx, scancel := context.WithTimeout(r.Context(), 2*time.Second)
				st := svc.Status(sctx)
				scancel()
				stateStr = st.State
				s.recordSingleServiceState(svcCfg.ID, stateStr)
			}
		}
		if stateStr == "stopped" || stateStr == "failed" {
			writeJSON(w, http.StatusOK, integrations.Result{
				Kind:      kind,
				ServiceID: svcCfg.ID,
				OK:        false,
				Error:     fmt.Sprintf("%s is currently %s", svcCfg.Name, stateStr),
				FetchedAt: time.Now(),
			})
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	res := s.integ.Fetch(ctx, svcCfg, kind)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handlePlexScan(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	section := r.URL.Query().Get("section")
	if section == "" {
		section = "all"
	}

	svcCfg, found := s.resolveIntegrationService(id, "plex")
	if !found {
		if s.mock {
			svcCfg = config.ServiceConfig{ID: "plex", Name: "Plex"}
		} else {
			writeError(w, http.StatusNotFound, "no Plex service configured")
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	if err := s.integ.ScanPlexLibrary(ctx, svcCfg, section); err != nil {
		if errors.Is(err, integrations.ErrInvalidPlexInput) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}

	res := s.integ.Fetch(ctx, svcCfg, "plex")
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"section":     section,
		"integration": res,
	})
}

func (s *Server) handlePlexThumb(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	thumbPath := r.URL.Query().Get("path")
	width, _ := strconv.Atoi(r.URL.Query().Get("w"))
	height, _ := strconv.Atoi(r.URL.Query().Get("h"))

	svcCfg, found := s.resolveIntegrationService(id, "plex")
	if !found {
		if s.mock {
			svcCfg = config.ServiceConfig{ID: "plex", Name: "Plex"}
		} else {
			writeError(w, http.StatusNotFound, "no Plex service configured")
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	data, contentType, err := s.integ.FetchPlexThumb(ctx, svcCfg, thumbPath, width, height)
	if err != nil {
		if errors.Is(err, integrations.ErrInvalidPlexInput) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) handleFileBrowserSearch(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	query := r.URL.Query().Get("q")
	source := r.URL.Query().Get("source")

	svcCfg, found := s.resolveIntegrationService(id, "filebrowser")
	if !found {
		if s.mock {
			svcCfg = config.ServiceConfig{ID: "filebrowser", Name: "FileBrowser Quantum"}
		} else {
			writeError(w, http.StatusNotFound, "no FileBrowser Quantum service configured")
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	items, err := s.integ.SearchFileBrowser(ctx, svcCfg, query, source)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"query": query,
		"items": items,
	})
}

func (s *Server) handleSystemUnits(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	units, err := s.mgr.ListSystemdUnits(ctx)
	resp := map[string]any{
		"units": units,
	}
	if units == nil {
		resp["units"] = []string{}
	}
	if err != nil {
		resp["warning"] = err.Error()
	}
	writeJSON(w, http.StatusOK, resp)
}

var errValidation = errors.New("invalid configuration")

func (s *Server) applyConfigLocked(candidate *config.Config) (*config.Config, error) {
	cp := candidate.Clone()
	if err := cp.NormalizeAndValidate(); err != nil {
		return nil, fmt.Errorf("%w: %v", errValidation, err)
	}
	if s.configPath != "" {
		if err := config.Save(s.configPath, cp); err != nil {
			return nil, fmt.Errorf("save config: %w", err)
		}
	}
	if err := s.mgr.Reload(cp); err != nil {
		return nil, fmt.Errorf("reload services: %w", err)
	}
	s.sys.SetDisks(cp.Disks)
	system.ClearDiskTreeCache()
	s.integ.Invalidate()
	s.clearServiceStates()
	s.cfg = cp.Clone()
	return cp, nil
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any) error {
	defer r.Body.Close()
	limited := http.MaxBytesReader(w, r.Body, maxConfigBodyBytes)
	dec := json.NewDecoder(limited)
	if err := dec.Decode(dst); err != nil {
		return fmt.Errorf("invalid JSON: %w", err)
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return errors.New("invalid JSON: unexpected trailing data")
	}
	return nil
}

func (s *Server) handleSystem(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.sys.Collect())
}

func (s *Server) handleStorageTree(w http.ResponseWriter, r *http.Request) {
	targetPath := r.URL.Query().Get("path")
	depth, _ := strconv.Atoi(r.URL.Query().Get("depth"))
	refresh := r.URL.Query().Get("refresh") == "1" || r.URL.Query().Get("refresh") == "true"

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	res, err := s.sys.DiskTree(ctx, targetPath, depth, refresh)
	if err != nil {
		if errors.Is(err, system.ErrInvalidPath) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func isValidIfaceName(s string) bool {
	if s == "" {
		return true
	}
	if len(s) > 32 || s[0] == '-' {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		ok := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-'
		if !ok {
			return false
		}
	}
	return true
}

func (s *Server) handleHotspot(w http.ResponseWriter, r *http.Request) {
	iface := r.URL.Query().Get("iface")
	if !isValidIfaceName(iface) {
		writeError(w, http.StatusBadRequest, "invalid network interface name")
		return
	}
	normRange, from, to, err := system.ParseHotspotRange(
		r.URL.Query().Get("range"),
		r.URL.Query().Get("from"),
		r.URL.Query().Get("to"),
		time.Now(),
	)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.sys.Hotspot(ctx, system.HotspotQuery{
		Interface: iface,
		Range:     normRange,
		From:      from,
		To:        to,
	}))
}

func (s *Server) handleServices(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	services := s.mgr.ListStatus(ctx)
	s.recordServiceStates(services)
	writeJSON(w, http.StatusOK, services)
}

func (s *Server) handleServiceAction(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		svc, err := s.mgr.Get(id)
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()

		switch action {
		case "start":
			err = svc.Start(ctx)
		case "stop":
			err = svc.Stop(ctx)
		case "restart":
			err = svc.Restart(ctx)
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}

		statusCtx, statusCancel := context.WithTimeout(r.Context(), 4*time.Second)
		defer statusCancel()
		st := svc.Status(statusCtx)
		s.recordSingleServiceState(id, st.State)
		s.integ.Invalidate()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":      true,
			"action":  action,
			"service": st,
		})
	}
}

func (s *Server) handleServiceLogs(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	svc, err := s.mgr.Get(id)
	if err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}

	lines := parseLinesParam(r, 200)
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	out, err := svc.Logs(ctx, lines)
	if err != nil && len(out) == 0 {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	resp := map[string]any{
		"id":    id,
		"lines": out,
	}
	if err != nil {
		resp["warning"] = err.Error()
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleServiceLogsStream(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	svc, err := s.mgr.Get(id)
	if err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	lines := parseLinesParam(r, 150)
	s.serveSSE(w, r, func(ctx context.Context, emit func(string) error) error {
		return svc.StreamLogs(ctx, lines, emit)
	})
}

func (s *Server) handleSystemLogs(w http.ResponseWriter, r *http.Request) {
	lines := parseLinesParam(r, 200)
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	out, err := s.mgr.SystemLogs(ctx, lines)
	if err != nil && len(out) == 0 {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	resp := map[string]any{
		"id":    "system",
		"lines": out,
	}
	if err != nil {
		resp["warning"] = err.Error()
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleSystemLogsStream(w http.ResponseWriter, r *http.Request) {
	lines := parseLinesParam(r, 150)
	s.serveSSE(w, r, func(ctx context.Context, emit func(string) error) error {
		return s.mgr.StreamSystemLogs(ctx, lines, emit)
	})
}

func (s *Server) serveSSE(w http.ResponseWriter, r *http.Request, stream func(ctx context.Context, emit func(line string) error) error) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeError(w, http.StatusInternalServerError, "streaming unsupported")
		return
	}

	// Disable write deadline for long-lived SSE streams.
	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Time{})

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	var writeMu sync.Mutex
	writeEvent := func(event, payload string) error {
		writeMu.Lock()
		defer writeMu.Unlock()
		if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, payload); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	}

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// Send periodic keepalive comments so proxies/tunnels don't drop idle connections.
	go func() {
		t := time.NewTicker(15 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				writeMu.Lock()
				_, err := fmt.Fprint(w, ": keepalive\n\n")
				if err == nil {
					flusher.Flush()
				}
				writeMu.Unlock()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()

	err := stream(ctx, func(line string) error {
		encoded, _ := json.Marshal(line)
		return writeEvent("log", string(encoded))
	})
	if err != nil && !errors.Is(err, context.Canceled) && ctx.Err() == nil {
		encoded, _ := json.Marshal(err.Error())
		_ = writeEvent("stream_error", string(encoded))
	}
}

func parseLinesParam(r *http.Request, def int) int {
	raw := r.URL.Query().Get("lines")
	if raw == "" {
		return def
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return def
	}
	if n > 2000 {
		return 2000
	}
	return n
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{
		"ok":    false,
		"error": msg,
	})
}
