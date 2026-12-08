package manager

import (
	"context"
	"fmt"
	"sync"
	"time"

	"pidash/internal/config"
)

type mockService struct {
	cfg config.ServiceConfig
	buf *RingBuffer

	mu        sync.Mutex
	running   bool
	pid       int
	memBytes  uint64
	startedAt time.Time
}

func newMockService(cfg config.ServiceConfig, bufLines int, index int) *mockService {
	// Realistic 1GB Pi RAM footprints in mock mode.
	memPresets := []uint64{
		84 * 1024 * 1024,  // qbittorrent-nox
		245 * 1024 * 1024, // jellyfin
		38 * 1024 * 1024,  // copyparty
		22 * 1024 * 1024,  // samba
		54 * 1024 * 1024,  // v2raya
		14 * 1024 * 1024,  // netpong
		28 * 1024 * 1024,  // tailscaled
		36 * 1024 * 1024,  // filebrowser quantum
	}
	mem := memPresets[index%len(memPresets)]
	running := index != 5 // leave last service stopped so user sees both states

	m := &mockService{
		cfg:       cfg,
		buf:       NewRingBuffer(bufLines),
		running:   running,
		pid:       1100 + index*37,
		memBytes:  mem,
		startedAt: time.Now().Add(-time.Duration(45+index*73) * time.Minute),
	}

	now := time.Now()
	m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: service initialized (%s)",
		now.Add(-5*time.Minute).Format(time.RFC3339), cfg.ID, m.pid, cfg.Type))
	if running {
		if cfg.Port > 0 {
			m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: listening on 0.0.0.0:%d",
				now.Add(-4*time.Minute).Format(time.RFC3339), cfg.ID, m.pid, cfg.Port))
		}
		m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: ready and serving requests",
			now.Add(-1*time.Minute).Format(time.RFC3339), cfg.ID, m.pid))
	} else {
		m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: service is currently stopped",
			now.Add(-2*time.Minute).Format(time.RFC3339), cfg.ID, m.pid))
	}
	return m
}

func (m *mockService) Config() config.ServiceConfig {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.cfg
}

func (m *mockService) UpdateConfig(cfg config.ServiceConfig) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cfg = cfg
}

func (m *mockService) Status(_ context.Context) ServiceStatus {
	m.mu.Lock()
	defer m.mu.Unlock()

	st := baseStatus(m.cfg)
	if m.running {
		st.State = "running"
		st.SubState = "running"
		st.PID = m.pid
		st.MemoryBytes = m.memBytes
		started := m.startedAt
		st.StartedAt = &started
		st.UptimeSeconds = time.Since(started).Seconds()
	} else {
		st.State = "stopped"
		st.SubState = "dead"
	}
	return st
}

func (m *mockService) Start(_ context.Context) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.running {
		m.running = true
		m.pid += 3
		m.startedAt = time.Now()
		m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: started via PiDash (mock)",
			m.startedAt.Format(time.RFC3339), m.cfg.ID, m.pid))
	}
	return nil
}

func (m *mockService) Stop(_ context.Context) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.running {
		m.running = false
		m.buf.Append(fmt.Sprintf("%s raspberrypi %s[%d]: stopped cleanly via PiDash (mock)",
			time.Now().Format(time.RFC3339), m.cfg.ID, m.pid))
	}
	return nil
}

func (m *mockService) Restart(ctx context.Context) error {
	_ = m.Stop(ctx)
	time.Sleep(150 * time.Millisecond)
	return m.Start(ctx)
}

func (m *mockService) Logs(_ context.Context, lines int) ([]string, error) {
	return m.buf.Tail(clampLines(lines)), nil
}

func (m *mockService) StreamLogs(ctx context.Context, lines int, emit func(line string) error) error {
	history, ch, unsub := m.buf.TailAndSubscribe(clampLines(lines))
	defer unsub()

	for _, line := range history {
		if err := emit(line); err != nil {
			return err
		}
	}

	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()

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
		case t := <-ticker.C:
			m.mu.Lock()
			running := m.running
			pid := m.pid
			id := m.cfg.ID
			m.mu.Unlock()
			if running {
				line := fmt.Sprintf("%s raspberrypi %s[%d]: [mock] heartbeat ok", t.Format(time.RFC3339), id, pid)
				m.buf.Append(line)
			}
		}
	}
}

func (m *mockService) Close() error { return nil }
