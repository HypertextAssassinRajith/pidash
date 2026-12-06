package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDefaultConfigValid(t *testing.T) {
	cfg := Default()
	if err := cfg.NormalizeAndValidate(); err != nil {
		t.Fatalf("default config should be valid: %v", err)
	}
	if cfg.Listen != "0.0.0.0:8090" {
		t.Fatalf("expected default listen 0.0.0.0:8090, got %q", cfg.Listen)
	}
	if len(cfg.Services) < 6 {
		t.Fatalf("expected at least 6 default services, got %d", len(cfg.Services))
	}
}

func TestLoadExampleConfig(t *testing.T) {
	examplePath := filepath.Join("..", "..", "config.example.json")
	cfg, err := Load(examplePath)
	if err != nil {
		t.Fatalf("failed to load config.example.json: %v", err)
	}
	if len(cfg.Services) == 0 {
		t.Fatalf("expected services in config.example.json")
	}
}

func TestValidationErrors(t *testing.T) {
	cases := []struct {
		name string
		cfg  Config
	}{
		{
			name: "no services",
			cfg:  Config{},
		},
		{
			name: "duplicate id",
			cfg: Config{
				Services: []ServiceConfig{
					{ID: "app", Type: "systemd", Unit: "a.service"},
					{ID: "app", Type: "systemd", Unit: "b.service"},
				},
			},
		},
		{
			name: "invalid id chars",
			cfg: Config{
				Services: []ServiceConfig{
					{ID: "bad id!", Type: "systemd", Unit: "a.service"},
				},
			},
		},
		{
			name: "missing systemd unit",
			cfg: Config{
				Services: []ServiceConfig{
					{ID: "app", Type: "systemd"},
				},
			},
		},
		{
			name: "missing command binary",
			cfg: Config{
				Services: []ServiceConfig{
					{ID: "app", Type: "command"},
				},
			},
		},
		{
			name: "missing script stop_cmd",
			cfg: Config{
				Services: []ServiceConfig{
					{ID: "app", Type: "script", StartCmd: "echo start"},
				},
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := tc.cfg.NormalizeAndValidate(); err == nil {
				t.Fatalf("expected validation error for %s", tc.name)
			}
		})
	}
}

func TestLoadMissingFile(t *testing.T) {
	_, err := Load(filepath.Join(t.TempDir(), "does-not-exist.json"))
	if err == nil {
		t.Fatalf("expected error loading nonexistent file")
	}
	if !os.IsNotExist(err) && err.Error() == "" {
		t.Fatalf("unexpected error: %v", err)
	}
}
