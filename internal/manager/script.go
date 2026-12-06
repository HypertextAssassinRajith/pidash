package manager

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"time"

	"pidash/internal/config"
)

type scriptService struct {
	cfg config.ServiceConfig
	buf *RingBuffer
}

func newScriptService(cfg config.ServiceConfig, bufLines int) *scriptService {
	return &scriptService{
		cfg: cfg,
		buf: NewRingBuffer(bufLines),
	}
}

func (s *scriptService) Config() config.ServiceConfig { return s.cfg }

func (s *scriptService) Status(ctx context.Context) ServiceStatus {
	st := baseStatus(s.cfg)
	if strings.TrimSpace(s.cfg.StatusCmd) == "" {
		st.State = "unknown"
		st.SubState = "no status_cmd"
		return st
	}
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", s.cfg.StatusCmd)
	if err := cmd.Run(); err == nil {
		st.State = "running"
		st.SubState = "active"
	} else {
		st.State = "stopped"
		st.SubState = "inactive"
	}
	return st
}

func (s *scriptService) Start(ctx context.Context) error {
	return s.runShell(ctx, "start", s.cfg.StartCmd)
}

func (s *scriptService) Stop(ctx context.Context) error {
	return s.runShell(ctx, "stop", s.cfg.StopCmd)
}

func (s *scriptService) Restart(ctx context.Context) error {
	if strings.TrimSpace(s.cfg.RestartCmd) != "" {
		return s.runShell(ctx, "restart", s.cfg.RestartCmd)
	}
	if err := s.Stop(ctx); err != nil {
		return err
	}
	return s.Start(ctx)
}

func (s *scriptService) runShell(ctx context.Context, label, command string) error {
	actCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	cmd := exec.CommandContext(actCtx, "/bin/sh", "-c", command)
	out, err := cmd.CombinedOutput()
	for _, line := range splitLines(string(out)) {
		s.buf.Append(fmt.Sprintf("[%s] [%s] %s", time.Now().Format("15:04:05"), label, line))
	}
	if err != nil {
		msg := strings.TrimSpace(string(out))
		s.buf.Append(fmt.Sprintf("[%s] [%s] error: %v", time.Now().Format("15:04:05"), label, err))
		if msg != "" {
			return fmt.Errorf("%s failed: %s", label, msg)
		}
		return fmt.Errorf("%s failed: %w", label, err)
	}
	s.buf.Append(fmt.Sprintf("[%s] [%s] ok", time.Now().Format("15:04:05"), label))
	return nil
}

func (s *scriptService) Logs(_ context.Context, lines int) ([]string, error) {
	lines = clampLines(lines)
	if s.cfg.LogFile != "" {
		return tailFileLines(s.cfg.LogFile, lines)
	}
	return s.buf.Tail(lines), nil
}

func (s *scriptService) StreamLogs(ctx context.Context, lines int, emit func(line string) error) error {
	lines = clampLines(lines)
	if s.cfg.LogFile != "" {
		return tailFollowFile(ctx, s.cfg.LogFile, lines, emit)
	}
	history, ch, unsub := s.buf.TailAndSubscribe(lines)
	defer unsub()
	for _, line := range history {
		if err := emit(line); err != nil {
			return err
		}
	}
	for {
		select {
		case <-ctx.Done():
			return nil
		case line, ok := <-ch:
			if !ok {
				return nil
			}
			if err := emit(line); err != nil {
				return err
			}
		}
	}
}

func (s *scriptService) Close() error { return nil }

func tailFileLines(path string, n int) ([]string, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open log file %q: %w", path, err)
	}
	defer f.Close()

	// Read at most last 512KB so we never blow up RAM on a 1GB Pi.
	const maxRead int64 = 512 * 1024
	if info, err := f.Stat(); err == nil && info.Size() > maxRead {
		_, _ = f.Seek(info.Size()-maxRead, io.SeekStart)
	}
	data, err := io.ReadAll(f)
	if err != nil {
		return nil, err
	}
	all := splitLines(string(data))
	if len(all) > n {
		all = all[len(all)-n:]
	}
	return all, nil
}

func tailFollowFile(ctx context.Context, path string, n int, emit func(line string) error) error {
	initial, err := tailFileLines(path, n)
	if err != nil {
		return err
	}
	for _, line := range initial {
		if err := emit(line); err != nil {
			return err
		}
	}

	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	offset, _ := f.Seek(0, io.SeekEnd)
	reader := bufio.NewReader(f)
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			if info, err := os.Stat(path); err == nil && info.Size() < offset {
				// File was truncated/rotated.
				_, _ = f.Seek(0, io.SeekStart)
				offset = 0
				reader.Reset(f)
			}
			for {
				line, err := reader.ReadString('\n')
				if len(line) > 0 {
					offset += int64(len(line))
					clean := strings.TrimRight(line, "\r\n")
					if emitErr := emit(clean); emitErr != nil {
						return emitErr
					}
				}
				if err != nil {
					break
				}
			}
		}
	}
}
