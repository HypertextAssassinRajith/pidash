package manager

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"pidash/internal/config"
)

type systemdService struct {
	cfg     config.ServiceConfig
	useSudo bool
}

func newSystemdService(cfg config.ServiceConfig, useSudo bool) *systemdService {
	return &systemdService{cfg: cfg, useSudo: useSudo}
}

func (s *systemdService) Config() config.ServiceConfig { return s.cfg }

func (s *systemdService) Status(ctx context.Context) ServiceStatus {
	st := baseStatus(s.cfg)
	cmd := buildCmd(
		ctx,
		s.useSudo,
		"systemctl",
		"show",
		s.cfg.Unit,
		"--no-pager",
		"--property=LoadState,ActiveState,SubState,MainPID,MemoryCurrent,ExecMainStartTimestampUSec",
	)
	out, err := cmd.CombinedOutput()
	if err != nil {
		st.State = "unknown"
		st.Error = strings.TrimSpace(string(out))
		if st.Error == "" {
			st.Error = err.Error()
		}
		return st
	}

	props := parseSystemdProps(string(out))
	if props["LoadState"] == "not-found" {
		st.State = "unknown"
		st.SubState = "not-found"
		st.Error = fmt.Sprintf("systemd unit %q not found", s.cfg.Unit)
		return st
	}

	active := props["ActiveState"]
	sub := props["SubState"]
	st.SubState = sub

	switch active {
	case "active":
		st.State = "running"
	case "activating", "reloading":
		st.State = "starting"
	case "deactivating":
		st.State = "stopping"
	case "failed":
		st.State = "failed"
	case "inactive":
		st.State = "stopped"
	default:
		st.State = active
		if st.State == "" {
			st.State = "unknown"
		}
	}

	if pid, err := strconv.Atoi(props["MainPID"]); err == nil && pid > 0 {
		st.PID = pid
	}
	if memStr := props["MemoryCurrent"]; memStr != "" && memStr != "[not set]" {
		if mem, err := strconv.ParseUint(memStr, 10, 64); err == nil && mem != math.MaxUint64 {
			st.MemoryBytes = mem
		}
	}
	if st.State == "running" {
		if usec, err := strconv.ParseInt(props["ExecMainStartTimestampUSec"], 10, 64); err == nil && usec > 0 {
			started := time.UnixMicro(usec)
			st.StartedAt = &started
			if dur := time.Since(started).Seconds(); dur > 0 {
				st.UptimeSeconds = dur
			}
		}
	}
	return st
}

func (s *systemdService) Start(ctx context.Context) error {
	return s.runAction(ctx, "start")
}

func (s *systemdService) Stop(ctx context.Context) error {
	return s.runAction(ctx, "stop")
}

func (s *systemdService) Restart(ctx context.Context) error {
	return s.runAction(ctx, "restart")
}

func (s *systemdService) runAction(ctx context.Context, action string) error {
	actCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	cmd := buildCmd(actCtx, s.useSudo, "systemctl", action, s.cfg.Unit)
	out, err := cmd.CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if msg != "" {
			return fmt.Errorf("systemctl %s %s: %s", action, s.cfg.Unit, msg)
		}
		return fmt.Errorf("systemctl %s %s: %w", action, s.cfg.Unit, err)
	}
	return nil
}

func (s *systemdService) Logs(ctx context.Context, lines int) ([]string, error) {
	lines = clampLines(lines)
	cmd := buildCmd(ctx, s.useSudo, "journalctl", "-u", s.cfg.Unit, "-n", strconv.Itoa(lines), "--no-pager", "-o", "short-iso")
	return runLines(cmd)
}

func (s *systemdService) StreamLogs(ctx context.Context, lines int, emit func(line string) error) error {
	lines = clampLines(lines)
	cmd := buildCmd(ctx, s.useSudo, "journalctl", "-u", s.cfg.Unit, "-n", strconv.Itoa(lines), "-f", "--no-pager", "-o", "short-iso")
	return streamCmd(ctx, cmd, emit)
}

func (s *systemdService) Close() error { return nil }

func parseSystemdProps(raw string) map[string]string {
	props := make(map[string]string, 8)
	for _, line := range splitLines(raw) {
		k, v, ok := strings.Cut(line, "=")
		if ok {
			props[strings.TrimSpace(k)] = strings.TrimSpace(v)
		}
	}
	return props
}
