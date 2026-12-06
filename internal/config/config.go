package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"
)

// Config holds the full application configuration loaded from JSON.
type Config struct {
	Listen         string          `json:"listen"`
	Title          string          `json:"title"`
	Disks          []string        `json:"disks"`
	UseSudo        bool            `json:"use_sudo"`
	LogBufferLines int             `json:"log_buffer_lines"`
	Services       []ServiceConfig `json:"services"`
}

// ServiceConfig describes one managed service.
type ServiceConfig struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Description string            `json:"description,omitempty"`
	Category    string            `json:"category,omitempty"`
	Icon        string            `json:"icon,omitempty"` // built-in key (qbittorrent, jellyfin, copyparty, samba, v2raya, netpong, ...) or image URL
	Type        string            `json:"type"`           // "systemd", "command", "script"

	// Optional web UI link metadata
	Port      int    `json:"port,omitempty"`
	URLScheme string `json:"url_scheme,omitempty"`
	URLPath   string `json:"url_path,omitempty"`
	URL       string `json:"url,omitempty"`

	// For type == "systemd"
	Unit string `json:"unit,omitempty"`

	// For type == "command" (directly supervised child process)
	Command   string            `json:"command,omitempty"`
	Args      []string          `json:"args,omitempty"`
	WorkDir   string            `json:"workdir,omitempty"`
	Env       map[string]string `json:"env,omitempty"`
	AutoStart bool              `json:"auto_start,omitempty"`

	// For type == "script" (arbitrary shell commands + optional log file)
	StartCmd   string `json:"start_cmd,omitempty"`
	StopCmd    string `json:"stop_cmd,omitempty"`
	RestartCmd string `json:"restart_cmd,omitempty"`
	StatusCmd  string `json:"status_cmd,omitempty"`
	LogFile    string `json:"log_file,omitempty"`
}

var validIDRe = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$`)

// Default returns a sensible default configuration matching common Pi services.
func Default() *Config {
	return &Config{
		Listen:         "0.0.0.0:9090",
		Title:          "Pi Home Server",
		Disks:          []string{"/"},
		UseSudo:        false,
		LogBufferLines: 500,
		Services: []ServiceConfig{
			{
				ID:          "qbittorrent",
				Name:        "qBittorrent-nox",
				Description: "Headless BitTorrent client",
				Category:    "Downloads",
				Icon:        "qbittorrent",
				Type:        "systemd",
				Unit:        "qbittorrent-nox.service",
				Port:        8080,
			},
			{
				ID:          "jellyfin",
				Name:        "Jellyfin",
				Description: "Media server",
				Category:    "Media",
				Icon:        "jellyfin",
				Type:        "systemd",
				Unit:        "jellyfin.service",
				Port:        8090,
			},
			{
				ID:          "copyparty",
				Name:        "CopyParty",
				Description: "Portable file server",
				Category:    "Files",
				Icon:        "copyparty",
				Type:        "command",
				Command:     "python3",
				Args:        []string{"/opt/copyparty/copyparty-sfx.py", "-p", "3923"},
				Port:        3923,
			},
			{
				ID:          "samba",
				Name:        "Samba (SMB)",
				Description: "Windows/LAN network file sharing",
				Category:    "Files",
				Icon:        "samba",
				Type:        "systemd",
				Unit:        "smbd.service",
			},
			{
				ID:          "v2raya",
				Name:        "v2rayA",
				Description: "Proxy & routing web client",
				Category:    "Network",
				Icon:        "v2raya",
				Type:        "systemd",
				Unit:        "v2raya.service",
				Port:        2017,
			},
			{
				ID:          "netpong",
				Name:        "NetPong",
				Description: "Network utility service",
				Category:    "Network",
				Icon:        "netpong",
				Type:        "command",
				Command:     "/usr/local/bin/netpong",
				Args:        []string{},
			},
		},
	}
}

// Load reads and validates a JSON config file from disk.
func Load(path string) (*Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read config %q: %w", path, err)
	}

	var cfg Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, fmt.Errorf("parse config %q: %w", path, err)
	}

	if err := cfg.NormalizeAndValidate(); err != nil {
		return nil, err
	}
	return &cfg, nil
}

// NormalizeAndValidate fills defaults and checks for invalid settings.
func (c *Config) NormalizeAndValidate() error {
	if strings.TrimSpace(c.Listen) == "" {
		c.Listen = "0.0.0.0:9090"
	}
	if strings.TrimSpace(c.Title) == "" {
		c.Title = "PiDash"
	}
	if len(c.Disks) == 0 {
		c.Disks = []string{"/"}
	}
	if c.LogBufferLines <= 0 {
		c.LogBufferLines = 500
	}
	if c.LogBufferLines > 5000 {
		c.LogBufferLines = 5000
	}

	seen := make(map[string]bool, len(c.Services))
	for i := range c.Services {
		svc := &c.Services[i]
		svc.ID = strings.TrimSpace(svc.ID)
		svc.Type = strings.ToLower(strings.TrimSpace(svc.Type))
		if svc.ID == "" || !validIDRe.MatchString(svc.ID) {
			return fmt.Errorf("service[%d]: invalid id %q (use letters, digits, ., _, -)", i, svc.ID)
		}
		if seen[svc.ID] {
			return fmt.Errorf("duplicate service id %q", svc.ID)
		}
		seen[svc.ID] = true

		if strings.TrimSpace(svc.Name) == "" {
			svc.Name = svc.ID
		}
		if strings.TrimSpace(svc.Category) == "" {
			svc.Category = "General"
		}
		if svc.URLScheme == "" {
			svc.URLScheme = "http"
		}
		if svc.URLPath == "" {
			svc.URLPath = "/"
		}

		switch svc.Type {
		case "systemd":
			if strings.TrimSpace(svc.Unit) == "" {
				return fmt.Errorf("service %q: systemd type requires 'unit'", svc.ID)
			}
		case "command":
			if strings.TrimSpace(svc.Command) == "" {
				return fmt.Errorf("service %q: command type requires 'command'", svc.ID)
			}
		case "script":
			if strings.TrimSpace(svc.StartCmd) == "" || strings.TrimSpace(svc.StopCmd) == "" {
				return fmt.Errorf("service %q: script type requires 'start_cmd' and 'stop_cmd'", svc.ID)
			}
		default:
			return fmt.Errorf("service %q: unsupported type %q (must be systemd, command, or script)", svc.ID, svc.Type)
		}
	}

	if len(c.Services) == 0 {
		return errors.New("config must define at least one service")
	}
	return nil
}
