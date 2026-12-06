package manager

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strconv"
	"sync"
	"time"

	"pidash/internal/config"
)

// ErrNotFound is returned when a requested service ID does not exist.
var ErrNotFound = errors.New("service not found")

// ServiceStatus is the JSON-friendly status snapshot of a single service.
type ServiceStatus struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Description   string     `json:"description,omitempty"`
	Category      string     `json:"category,omitempty"`
	Icon          string     `json:"icon,omitempty"`
	Type          string     `json:"type"`
	State         string     `json:"state"` // running, stopped, failed, starting, unknown
	SubState      string     `json:"sub_state,omitempty"`
	PID           int        `json:"pid,omitempty"`
	MemoryBytes   uint64     `json:"memory_bytes,omitempty"`
	StartedAt     *time.Time `json:"started_at,omitempty"`
	UptimeSeconds float64    `json:"uptime_seconds,omitempty"`
	Port          int        `json:"port,omitempty"`
	URLScheme     string     `json:"url_scheme,omitempty"`
	URLPath       string     `json:"url_path,omitempty"`
	URL           string     `json:"url,omitempty"`
	Unit          string     `json:"unit,omitempty"`
	Command       string     `json:"command,omitempty"`
	Error         string     `json:"error,omitempty"`
}

// Service abstracts systemd units, managed commands, custom scripts, and mocks.
type Service interface {
	Config() config.ServiceConfig
	Status(ctx context.Context) ServiceStatus
	Start(ctx context.Context) error
	Stop(ctx context.Context) error
	Restart(ctx context.Context) error
	Logs(ctx context.Context, lines int) ([]string, error)
	StreamLogs(ctx context.Context, lines int, emit func(line string) error) error
	Close() error
}

// Manager owns all configured services.
type Manager struct {
	order   []Service
	byID    map[string]Service
	useSudo bool
	mock    bool
}

// New constructs a Manager from the application configuration.
func New(cfg *config.Config, mock bool) (*Manager, error) {
	m := &Manager{
		order:   make([]Service, 0, len(cfg.Services)),
		byID:    make(map[string]Service, len(cfg.Services)),
		useSudo: cfg.UseSudo,
		mock:    mock,
	}

	for i, sc := range cfg.Services {
		var svc Service
		if mock {
			svc = newMockService(sc, cfg.LogBufferLines, i)
		} else {
			switch sc.Type {
			case "systemd":
				svc = newSystemdService(sc, cfg.UseSudo)
			case "command":
				svc = newCommandService(sc, cfg.LogBufferLines)
			case "script":
				svc = newScriptService(sc, cfg.LogBufferLines)
			default:
				return nil, fmt.Errorf("unsupported service type %q for %q", sc.Type, sc.ID)
			}
		}
		m.order = append(m.order, svc)
		m.byID[sc.ID] = svc
	}

	return m, nil
}

// StartAutoStart launches any command services marked auto_start: true.
func (m *Manager) StartAutoStart(ctx context.Context) {
	if m.mock {
		return
	}
	for _, svc := range m.order {
		if svc.Config().Type == "command" && svc.Config().AutoStart {
			_ = svc.Start(ctx)
		}
	}
}

// Get returns a service by its configured ID.
func (m *Manager) Get(id string) (Service, error) {
	svc, ok := m.byID[id]
	if !ok {
		return nil, ErrNotFound
	}
	return svc, nil
}

// ListStatus fetches status for all services concurrently while preserving config order.
func (m *Manager) ListStatus(ctx context.Context) []ServiceStatus {
	out := make([]ServiceStatus, len(m.order))
	var wg sync.WaitGroup
	wg.Add(len(m.order))
	for i, svc := range m.order {
		go func(idx int, s Service) {
			defer wg.Done()
			sctx, cancel := context.WithTimeout(ctx, 4*time.Second)
			defer cancel()
			out[idx] = s.Status(sctx)
		}(i, svc)
	}
	wg.Wait()
	return out
}

// Close shuts down any supervised child processes cleanly.
func (m *Manager) Close() {
	for _, svc := range m.order {
		_ = svc.Close()
	}
}

// SystemLogs fetches recent host journal logs (useful for spotting OOM events or kernel errors).
func (m *Manager) SystemLogs(ctx context.Context, lines int) ([]string, error) {
	lines = clampLines(lines)
	if m.mock {
		now := time.Now().Format(time.RFC3339)
		return []string{
			now + " raspberrypi kernel: Linux version 6.6.51+rpt-rpi-v8 (aarch64)",
			now + " raspberrypi systemd[1]: Started pidash.service - Pi Home Server Dashboard.",
			now + " raspberrypi systemd[1]: Started qbittorrent-nox.service.",
			now + " raspberrypi systemd[1]: Started jellyfin.service.",
			now + " raspberrypi smbd[812]: daemon_ready: daemon 'smbd' finished starting up",
			now + " raspberrypi kernel: [mock mode] Real Raspberry Pi system journal appears here.",
		}, nil
	}
	cmd := buildCmd(ctx, m.useSudo, "journalctl", "-n", strconv.Itoa(lines), "--no-pager", "-o", "short-iso")
	return runLines(cmd)
}

// StreamSystemLogs streams live host journal logs until ctx is cancelled.
func (m *Manager) StreamSystemLogs(ctx context.Context, lines int, emit func(line string) error) error {
	lines = clampLines(lines)
	if m.mock {
		initial, _ := m.SystemLogs(ctx, lines)
		for _, line := range initial {
			if err := emit(line); err != nil {
				return err
			}
		}
		ticker := time.NewTicker(4 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return nil
			case t := <-ticker.C:
				line := fmt.Sprintf("%s raspberrypi kernel: [mock] heartbeat temp=48.2C mem_avail=384MB", t.Format(time.RFC3339))
				if err := emit(line); err != nil {
					return err
				}
			}
		}
	}
	cmd := buildCmd(ctx, m.useSudo, "journalctl", "-n", strconv.Itoa(lines), "-f", "--no-pager", "-o", "short-iso")
	return streamCmd(ctx, cmd, emit)
}

func baseStatus(cfg config.ServiceConfig) ServiceStatus {
	return ServiceStatus{
		ID:          cfg.ID,
		Name:        cfg.Name,
		Description: cfg.Description,
		Category:    cfg.Category,
		Icon:        cfg.Icon,
		Type:        cfg.Type,
		State:       "unknown",
		Port:        cfg.Port,
		URLScheme:   cfg.URLScheme,
		URLPath:     cfg.URLPath,
		URL:         cfg.URL,
		Unit:        cfg.Unit,
		Command:     cfg.Command,
	}
}

func clampLines(n int) int {
	if n <= 0 {
		return 150
	}
	if n > 2000 {
		return 2000
	}
	return n
}

func buildCmd(ctx context.Context, useSudo bool, name string, args ...string) *exec.Cmd {
	if useSudo {
		sudoArgs := append([]string{"-n", name}, args...)
		return exec.CommandContext(ctx, "sudo", sudoArgs...)
	}
	return exec.CommandContext(ctx, name, args...)
}

func runLines(cmd *exec.Cmd) ([]string, error) {
	out, err := cmd.CombinedOutput()
	lines := splitLines(string(out))
	if err != nil {
		if len(lines) > 0 {
			return lines, fmt.Errorf("%w: %s", err, lines[len(lines)-1])
		}
		return nil, err
	}
	return lines, nil
}

func streamCmd(ctx context.Context, cmd *exec.Cmd, emit func(line string) error) error {
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	cmd.Stderr = cmd.Stdout

	if err := cmd.Start(); err != nil {
		return err
	}

	done := make(chan struct{})
	defer close(done)
	go func() {
		select {
		case <-ctx.Done():
			if cmd.Process != nil {
				_ = cmd.Process.Kill()
			}
		case <-done:
		}
	}()

	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 0, 16*1024), 512*1024)
	for sc.Scan() {
		if err := emit(sc.Text()); err != nil {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
			return err
		}
	}
	_ = cmd.Wait()
	if ctx.Err() != nil {
		return nil
	}
	return sc.Err()
}

func splitLines(s string) []string {
	if s == "" {
		return []string{}
	}
	var lines []string
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '\n' {
			line := s[start:i]
			if len(line) > 0 && line[len(line)-1] == '\r' {
				line = line[:len(line)-1]
			}
			lines = append(lines, line)
			start = i + 1
		}
	}
	if start < len(s) {
		lines = append(lines, s[start:])
	}
	return lines
}
