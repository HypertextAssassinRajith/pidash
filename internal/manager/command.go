package manager

import (
	"bufio"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"

	"pidash/internal/config"
)

type commandService struct {
	cfg config.ServiceConfig
	buf *RingBuffer

	mu        sync.Mutex
	cmd       *exec.Cmd
	pid       int
	startedAt time.Time
	running   bool
	failed    bool
	lastErr   string
	exitDone  chan struct{}
}

func newCommandService(cfg config.ServiceConfig, bufLines int) *commandService {
	return &commandService{
		cfg: cfg,
		buf: NewRingBuffer(bufLines),
	}
}

func (c *commandService) Config() config.ServiceConfig {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.cfg
}

func (c *commandService) UpdateMetadata(cfg config.ServiceConfig) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cfg = cfg
}

func (c *commandService) Status(_ context.Context) ServiceStatus {
	c.mu.Lock()
	defer c.mu.Unlock()

	st := baseStatus(c.cfg)
	if c.running {
		st.State = "running"
		st.SubState = "running"
		st.PID = c.pid
		started := c.startedAt
		st.StartedAt = &started
		st.UptimeSeconds = time.Since(started).Seconds()
		st.MemoryBytes = readProcessRSS(c.pid)
	} else if c.failed {
		st.State = "failed"
		st.SubState = "failed"
		st.Error = c.lastErr
	} else {
		st.State = "stopped"
		st.SubState = "dead"
	}
	return st
}

func (c *commandService) Start(_ context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.running {
		return nil
	}

	pr, pw, err := os.Pipe()
	if err != nil {
		return fmt.Errorf("create log pipe: %w", err)
	}

	cmd := exec.Command(c.cfg.Command, c.cfg.Args...)
	if c.cfg.WorkDir != "" {
		cmd.Dir = c.cfg.WorkDir
	}
	if len(c.cfg.Env) > 0 {
		env := os.Environ()
		for k, v := range c.cfg.Env {
			env = append(env, k+"="+v)
		}
		cmd.Env = env
	}
	cmd.Stdout = pw
	cmd.Stderr = pw
	configureCommandProcess(cmd)

	if err := cmd.Start(); err != nil {
		_ = pr.Close()
		_ = pw.Close()
		c.failed = true
		c.lastErr = err.Error()
		c.buf.Append(fmt.Sprintf("[%s] [pidash] failed to start: %v", time.Now().Format(time.RFC3339), err))
		return fmt.Errorf("start %s: %w", c.cfg.ID, err)
	}
	// Close parent's write end so reader sees EOF when child exits.
	_ = pw.Close()

	c.cmd = cmd
	c.pid = cmd.Process.Pid
	c.startedAt = time.Now()
	c.running = true
	c.failed = false
	c.lastErr = ""
	exitDone := make(chan struct{})
	c.exitDone = exitDone

	c.buf.Append(fmt.Sprintf("[%s] [pidash] started (pid=%d): %s %s",
		c.startedAt.Format(time.RFC3339), c.pid, c.cfg.Command, strings.Join(c.cfg.Args, " ")))

	// Stream child output into ring buffer.
	go func() {
		defer pr.Close()
		sc := bufio.NewScanner(pr)
		sc.Buffer(make([]byte, 0, 16*1024), 256*1024)
		for sc.Scan() {
			c.buf.Append(fmt.Sprintf("[%s] %s", time.Now().Format("15:04:05"), sc.Text()))
		}
	}()

	// Wait for process exit in background.
	go func(p *exec.Cmd, done chan struct{}) {
		waitErr := p.Wait()
		c.mu.Lock()
		if c.cmd == p {
			c.running = false
			c.cmd = nil
			c.pid = 0
			if waitErr != nil {
				c.failed = true
				c.lastErr = waitErr.Error()
				c.buf.Append(fmt.Sprintf("[%s] [pidash] process exited with error: %v", time.Now().Format(time.RFC3339), waitErr))
			} else {
				c.buf.Append(fmt.Sprintf("[%s] [pidash] process exited cleanly", time.Now().Format(time.RFC3339)))
			}
		}
		c.mu.Unlock()
		close(done)
	}(cmd, exitDone)

	return nil
}

func (c *commandService) Stop(ctx context.Context) error {
	c.mu.Lock()
	if !c.running || c.cmd == nil || c.cmd.Process == nil {
		c.running = false
		c.failed = false
		c.lastErr = ""
		c.mu.Unlock()
		return nil
	}
	cmd := c.cmd
	pid := c.pid
	done := c.exitDone
	c.buf.Append(fmt.Sprintf("[%s] [pidash] stopping process (pid=%d)...", time.Now().Format(time.RFC3339), pid))
	c.mu.Unlock()

	// Send SIGTERM to the entire process group (or terminate on Windows).
	terminateProcessGroup(cmd, pid, false)

	timer := time.NewTimer(5 * time.Second)
	defer timer.Stop()

	select {
	case <-done:
	case <-timer.C:
		terminateProcessGroup(cmd, pid, true)
		select {
		case <-done:
		case <-time.After(2 * time.Second):
		}
	case <-ctx.Done():
		terminateProcessGroup(cmd, pid, true)
		return ctx.Err()
	}

	c.mu.Lock()
	c.failed = false
	c.lastErr = ""
	c.mu.Unlock()
	return nil
}

func (c *commandService) Restart(ctx context.Context) error {
	if err := c.Stop(ctx); err != nil {
		return err
	}
	return c.Start(ctx)
}

func (c *commandService) Logs(_ context.Context, lines int) ([]string, error) {
	return c.buf.Tail(clampLines(lines)), nil
}

func (c *commandService) StreamLogs(ctx context.Context, lines int, emit func(line string) error) error {
	history, ch, unsub := c.buf.TailAndSubscribe(clampLines(lines))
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

func (c *commandService) Close() error {
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	return c.Stop(ctx)
}

// readProcessRSS reads VmRSS from /proc/<pid>/status on Linux; returns 0 on non-Linux or error.
func readProcessRSS(pid int) uint64 {
	if pid <= 0 {
		return 0
	}
	data, err := os.ReadFile(fmt.Sprintf("/proc/%d/status", pid))
	if err != nil {
		return 0
	}
	for _, line := range splitLines(string(data)) {
		if strings.HasPrefix(line, "VmRSS:") {
			fields := strings.Fields(line)
			if len(fields) >= 2 {
				if kb, err := strconv.ParseUint(fields[1], 10, 64); err == nil {
					return kb * 1024
				}
			}
		}
	}
	return 0
}
