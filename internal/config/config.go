package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// Config holds the full application configuration loaded from JSON.
type Config struct {
	Listen         string           `json:"listen"`
	Title          string           `json:"title"`
	Disks          []string         `json:"disks"`
	UseSudo        bool             `json:"use_sudo"`
	LogBufferLines int              `json:"log_buffer_lines"`
	Services       []ServiceConfig  `json:"services"`
	Dashboard      *DashboardConfig `json:"dashboard,omitempty"`
}

// DashboardConfig stores the user's Homarr-style widget layout across board tabs.
type DashboardConfig struct {
	Widgets []WidgetConfig `json:"widgets,omitempty"`
}

// WidgetConfig defines one draggable, resizable widget tile on the dashboard.
type WidgetConfig struct {
	ID        string `json:"id"`
	Type      string `json:"type"`                 // clock, system_rings, service_switches, launchpad, health_monitor, network_io, disk_tree, hotspot, qbittorrent, jellyfin, plex, plex_libraries, plex_recent, filebrowser, filebrowser_shares, redis, pihole, tailscale, notes
	Title     string `json:"title,omitempty"`
	Tab       string `json:"tab,omitempty"`        // home, media, systems
	Cols      int    `json:"cols,omitempty"`       // 3..12 (12-column grid)
	Rows      int    `json:"rows,omitempty"`       // 1..6 (grid row span)
	ServiceID string `json:"service_id,omitempty"` // linked service ID for integration widgets
	Category  string `json:"category,omitempty"`   // optional category filter
	Path      string `json:"path,omitempty"`       // optional root path for disk_tree widget
	Interface string `json:"interface,omitempty"`  // optional Wi-Fi AP interface for hotspot widget (e.g. wlan0, uap0)
	Text      string `json:"text,omitempty"`       // custom note content
}

// IntegrationConfig holds optional live-status integration credentials for a service.
type IntegrationConfig struct {
	Kind     string `json:"kind,omitempty"`     // qbittorrent, jellyfin, plex, filebrowser, redis, pihole, tailscale, http
	URL      string `json:"url,omitempty"`      // optional override (defaults to http://127.0.0.1:<port>)
	Username string `json:"username,omitempty"` // e.g. qBittorrent/FileBrowser username or Tailscale tailnet name
	Password string `json:"password,omitempty"` // e.g. qBittorrent, FileBrowser, or Redis password
	APIKey   string `json:"api_key,omitempty"`  // e.g. Jellyfin API key, Plex X-Plex-Token, FileBrowser Quantum API token, Tailscale API key, or Pi-hole token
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

	// Optional live widget integration settings
	Integration *IntegrationConfig `json:"integration,omitempty"`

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
			{
				ID:          "tailscale",
				Name:        "Tailscale",
				Description: "Mesh VPN & remote access",
				Category:    "Network",
				Icon:        "tailscale",
				Type:        "systemd",
				Unit:        "tailscaled.service",
				Integration: &IntegrationConfig{
					Kind: "tailscale",
				},
			},
			{
				ID:          "filebrowser",
				Name:        "FileBrowser Quantum",
				Description: "Multi-source web file manager & shares",
				Category:    "Files",
				Icon:        "filebrowser",
				Type:        "systemd",
				Unit:        "filebrowser.service",
				Port:        8085,
				Integration: &IntegrationConfig{
					Kind: "filebrowser",
				},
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

// Clone returns a deep copy of the configuration.
func (c *Config) Clone() *Config {
	if c == nil {
		return nil
	}
	cp := *c
	if c.Disks != nil {
		cp.Disks = append([]string(nil), c.Disks...)
	}
	if c.Services != nil {
		cp.Services = make([]ServiceConfig, len(c.Services))
		for i, svc := range c.Services {
			cpSvc := svc
			if svc.Args != nil {
				cpSvc.Args = append([]string(nil), svc.Args...)
			}
			if svc.Env != nil {
				cpSvc.Env = make(map[string]string, len(svc.Env))
				for k, v := range svc.Env {
					cpSvc.Env[k] = v
				}
			}
			if svc.Integration != nil {
				cpInt := *svc.Integration
				cpSvc.Integration = &cpInt
			}
			cp.Services[i] = cpSvc
		}
	}
	if c.Dashboard != nil {
		cpDash := &DashboardConfig{}
		if c.Dashboard.Widgets != nil {
			cpDash.Widgets = append([]WidgetConfig(nil), c.Dashboard.Widgets...)
		}
		cp.Dashboard = cpDash
	}
	return &cp
}

// Save validates and atomically writes a JSON config file to disk.
func Save(path string, cfg *Config) error {
	if strings.TrimSpace(path) == "" {
		return errors.New("config path is empty")
	}
	if cfg == nil {
		return errors.New("config is nil")
	}

	cp := cfg.Clone()
	if err := cp.NormalizeAndValidate(); err != nil {
		return err
	}

	data, err := json.MarshalIndent(cp, "", "  ")
	if err != nil {
		return fmt.Errorf("encode config: %w", err)
	}
	data = append(data, '\n')

	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("create config directory %q: %w", dir, err)
	}

	mode := os.FileMode(0o644)
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	}

	tmp, err := os.CreateTemp(dir, ".pidash-config-*.tmp")
	if err != nil {
		return fmt.Errorf("create temp config file: %w", err)
	}
	tmpPath := tmp.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpPath)
		}
	}()

	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("write temp config file: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("sync temp config file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("close temp config file: %w", err)
	}
	_ = os.Chmod(tmpPath, mode)

	if err := os.Rename(tmpPath, path); err != nil {
		return fmt.Errorf("replace config file %q: %w", path, err)
	}
	cleanup = false
	return nil
}

// NormalizeAndValidate fills defaults and checks for invalid settings.
func (c *Config) NormalizeAndValidate() error {
	c.Listen = strings.TrimSpace(c.Listen)
	if c.Listen == "" {
		c.Listen = "0.0.0.0:9090"
	}
	c.Title = strings.TrimSpace(c.Title)
	if c.Title == "" {
		c.Title = "PiDash"
	}
	cleanDisks := make([]string, 0, len(c.Disks))
	for _, d := range c.Disks {
		d = strings.TrimSpace(d)
		if d != "" {
			cleanDisks = append(cleanDisks, d)
		}
	}
	if len(cleanDisks) == 0 {
		cleanDisks = []string{"/"}
	}
	c.Disks = cleanDisks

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
		svc.Name = strings.TrimSpace(svc.Name)
		svc.Description = strings.TrimSpace(svc.Description)
		svc.Category = strings.TrimSpace(svc.Category)
		svc.Icon = strings.TrimSpace(svc.Icon)
		svc.URLScheme = strings.ToLower(strings.TrimSpace(svc.URLScheme))
		svc.URLPath = strings.TrimSpace(svc.URLPath)
		svc.URL = strings.TrimSpace(svc.URL)
		svc.Unit = strings.TrimSpace(svc.Unit)
		svc.Command = strings.TrimSpace(svc.Command)
		svc.WorkDir = strings.TrimSpace(svc.WorkDir)
		svc.StartCmd = strings.TrimSpace(svc.StartCmd)
		svc.StopCmd = strings.TrimSpace(svc.StopCmd)
		svc.RestartCmd = strings.TrimSpace(svc.RestartCmd)
		svc.StatusCmd = strings.TrimSpace(svc.StatusCmd)
		svc.LogFile = strings.TrimSpace(svc.LogFile)
		if svc.Integration != nil {
			svc.Integration.Kind = strings.ToLower(strings.TrimSpace(svc.Integration.Kind))
			svc.Integration.URL = strings.TrimSpace(svc.Integration.URL)
			svc.Integration.Username = strings.TrimSpace(svc.Integration.Username)
			svc.Integration.APIKey = strings.TrimSpace(svc.Integration.APIKey)
			if svc.Integration.Kind == "" && svc.Integration.URL == "" && svc.Integration.Username == "" && svc.Integration.Password == "" && svc.Integration.APIKey == "" {
				svc.Integration = nil
			}
		}

		if svc.ID == "" || !validIDRe.MatchString(svc.ID) {
			return fmt.Errorf("service[%d]: invalid id %q (use letters, digits, ., _, -)", i, svc.ID)
		}
		if seen[svc.ID] {
			return fmt.Errorf("duplicate service id %q", svc.ID)
		}
		seen[svc.ID] = true

		if svc.Port < 0 || svc.Port > 65535 {
			return fmt.Errorf("service %q: port %d out of range (0-65535)", svc.ID, svc.Port)
		}

		if svc.Name == "" {
			svc.Name = svc.ID
		}
		if svc.Category == "" {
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
			if svc.Unit == "" {
				return fmt.Errorf("service %q: systemd type requires 'unit'", svc.ID)
			}
		case "command":
			if svc.Command == "" {
				return fmt.Errorf("service %q: command type requires 'command'", svc.ID)
			}
		case "script":
			if svc.StartCmd == "" || svc.StopCmd == "" {
				return fmt.Errorf("service %q: script type requires 'start_cmd' and 'stop_cmd'", svc.ID)
			}
		default:
			return fmt.Errorf("service %q: unsupported type %q (must be systemd, command, or script)", svc.ID, svc.Type)
		}
	}

	if c.Dashboard != nil {
		cleanWidgets := make([]WidgetConfig, 0, len(c.Dashboard.Widgets))
		seenW := make(map[string]bool, len(c.Dashboard.Widgets))
		for i, w := range c.Dashboard.Widgets {
			w.ID = strings.TrimSpace(w.ID)
			w.Type = strings.ToLower(strings.TrimSpace(w.Type))
			w.Title = strings.TrimSpace(w.Title)
			w.Tab = strings.ToLower(strings.TrimSpace(w.Tab))
			w.ServiceID = strings.TrimSpace(w.ServiceID)
			w.Category = strings.TrimSpace(w.Category)
			w.Path = strings.TrimSpace(w.Path)
			w.Interface = strings.TrimSpace(w.Interface)
			if w.Type == "" {
				continue
			}
			if w.ID == "" {
				w.ID = fmt.Sprintf("w-%s-%d", w.Type, i+1)
			}
			if seenW[w.ID] {
				w.ID = fmt.Sprintf("%s-%d", w.ID, i+1)
			}
			seenW[w.ID] = true
			if w.Tab == "" {
				w.Tab = "home"
			}
			if w.Cols < 2 || w.Cols > 12 {
				w.Cols = 6
			}
			if w.Rows < 0 {
				w.Rows = 0
			}
			if w.Rows > 8 {
				w.Rows = 8
			}
			cleanWidgets = append(cleanWidgets, w)
		}
		c.Dashboard.Widgets = cleanWidgets
	}

	if len(c.Services) == 0 {
		return errors.New("config must define at least one service")
	}
	return nil
}
