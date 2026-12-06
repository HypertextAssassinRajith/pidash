package server

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"strconv"
	"sync"
	"time"

	"pidash/internal/config"
	"pidash/internal/manager"
	"pidash/internal/system"
)

//go:embed web/*
var webFiles embed.FS

// Server serves the PiDash REST API, SSE log streams, and embedded web UI.
type Server struct {
	cfg     *config.Config
	mgr     *manager.Manager
	sys     *system.Collector
	mock    bool
	handler http.Handler
}

// New constructs a configured HTTP Server handler.
func New(cfg *config.Config, mgr *manager.Manager, sys *system.Collector, mock bool) (*Server, error) {
	s := &Server{
		cfg:  cfg,
		mgr:  mgr,
		sys:  sys,
		mock: mock,
	}

	webSub, err := fs.Sub(webFiles, "web")
	if err != nil {
		return nil, fmt.Errorf("embed web fs: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/overview", s.handleOverview)
	mux.HandleFunc("GET /api/system", s.handleSystem)
	mux.HandleFunc("GET /api/system/logs", s.handleSystemLogs)
	mux.HandleFunc("GET /api/system/logs/stream", s.handleSystemLogsStream)
	mux.HandleFunc("GET /api/services", s.handleServices)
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

	writeJSON(w, http.StatusOK, map[string]any{
		"title":    s.cfg.Title,
		"mock":     s.mock,
		"system":   s.sys.Collect(),
		"services": s.mgr.ListStatus(ctx),
	})
}

func (s *Server) handleSystem(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.sys.Collect())
}

func (s *Server) handleServices(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.mgr.ListStatus(ctx))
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
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":      true,
			"action":  action,
			"service": svc.Status(statusCtx),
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
