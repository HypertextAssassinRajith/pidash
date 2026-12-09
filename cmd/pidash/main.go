package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"
	"time"

	"pidash/internal/config"
	"pidash/internal/manager"
	"pidash/internal/server"
	"pidash/internal/system"
)

var version = "0.1.0"

func main() {
	var (
		configPath = flag.String("config", "config.json", "path to JSON configuration file")
		listenAddr = flag.String("listen", "", "override listen address (e.g. 0.0.0.0:9090)")
		mockMode   = flag.Bool("mock", false, "run in mock mode (for local testing without systemd)")
		initConfig = flag.Bool("init-config", false, "write a sample config.json to -config path and exit")
		showVer    = flag.Bool("version", false, "print version and exit")
	)
	flag.Parse()

	if *showVer {
		fmt.Printf("pidash %s (%s/%s)\n", version, runtime.GOOS, runtime.GOARCH)
		return
	}

	if *initConfig {
		if err := writeDefaultConfig(*configPath); err != nil {
			log.Fatalf("init-config: %v", err)
		}
		fmt.Printf("Wrote default configuration to %s\n", *configPath)
		return
	}

	var cfg *config.Config
	effectiveConfigPath := ""
	if _, err := os.Stat(*configPath); err == nil {
		cfg, err = config.Load(*configPath)
		if err != nil {
			log.Fatalf("load config: %v", err)
		}
		effectiveConfigPath = *configPath
		log.Printf("loaded config from %s (%d services)", *configPath, len(cfg.Services))
	} else if *mockMode {
		cfg = config.Default()
		log.Printf("config %q not found; using built-in default config in mock mode", *configPath)
	} else {
		log.Fatalf("config file %q not found (run with -init-config to generate one, or pass -mock to preview)", *configPath)
	}

	if *listenAddr != "" {
		cfg.Listen = *listenAddr
	}

	mgr, err := manager.New(cfg, *mockMode)
	if err != nil {
		log.Fatalf("init manager: %v", err)
	}
	defer mgr.Close()

	mgr.StartAutoStart(context.Background())

	sysCollector := system.NewCollector(cfg.Disks, *mockMode)
	if !*mockMode {
		histPath := "hotspot-history.json"
		if effectiveConfigPath != "" {
			histPath = filepath.Join(filepath.Dir(effectiveConfigPath), "hotspot-history.json")
		}
		sysCollector.EnableHotspotHistory(histPath)
	}
	defer sysCollector.Close()
	srv, err := server.New(cfg, effectiveConfigPath, mgr, sysCollector, *mockMode)
	if err != nil {
		log.Fatalf("init server: %v", err)
	}

	httpServer := &http.Server{
		Addr:              cfg.Listen,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		WriteTimeout:      35 * time.Second, // SSE handler disables write deadline per stream
		IdleTimeout:       120 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		mode := "live"
		if *mockMode {
			mode = "mock"
		}
		log.Printf("PiDash %s listening on http://%s (%s mode)", version, cfg.Listen, mode)
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("http server: %v", err)
		}
	}()

	<-ctx.Done()
	log.Printf("shutting down PiDash...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutdownCtx)
}

func writeDefaultConfig(path string) error {
	if _, err := os.Stat(path); err == nil {
		return fmt.Errorf("file %q already exists", path)
	}
	data, err := json.MarshalIndent(config.Default(), "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	return os.WriteFile(path, data, 0o644)
}
