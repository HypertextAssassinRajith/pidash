package manager

import (
	"context"
	"strings"
	"testing"
	"time"

	"pidash/internal/config"
)

func TestRingBufferBoundedAndPubSub(t *testing.T) {
	rb := NewRingBuffer(3)
	rb.Append("l1")
	rb.Append("l2")
	rb.Append("l3")
	rb.Append("l4")

	tail := rb.Tail(10)
	if len(tail) != 3 || tail[0] != "l2" || tail[2] != "l4" {
		t.Fatalf("unexpected ring buffer tail: %#v", tail)
	}

	hist, ch, unsub := rb.TailAndSubscribe(2)
	defer unsub()
	if len(hist) != 2 || hist[0] != "l3" || hist[1] != "l4" {
		t.Fatalf("unexpected history: %#v", hist)
	}

	rb.Append("l5")
	select {
	case got := <-ch:
		if got != "l5" {
			t.Fatalf("expected l5, got %q", got)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for live subscriber line")
	}
}

func TestCommandServiceLifecycle(t *testing.T) {
	sc := config.ServiceConfig{
		ID:      "echo-loop",
		Name:    "Echo Loop",
		Type:    "command",
		Command: "/bin/sh",
		Args:    []string{"-c", "echo hello-pidash; sleep 10"},
	}
	svc := newCommandService(sc, 100)
	defer svc.Close()

	ctx := context.Background()
	if st := svc.Status(ctx); st.State != "stopped" {
		t.Fatalf("expected initial state stopped, got %q", st.State)
	}

	if err := svc.Start(ctx); err != nil {
		t.Fatalf("start failed: %v", err)
	}

	st := svc.Status(ctx)
	if st.State != "running" || st.PID <= 0 {
		t.Fatalf("expected running with PID > 0, got %+v", st)
	}

	// Wait briefly for stdout line to be captured.
	deadline := time.Now().Add(2 * time.Second)
	found := false
	for time.Now().Before(deadline) {
		lines, err := svc.Logs(ctx, 50)
		if err != nil {
			t.Fatalf("logs failed: %v", err)
		}
		for _, l := range lines {
			if strings.Contains(l, "hello-pidash") {
				found = true
				break
			}
		}
		if found {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if !found {
		t.Fatalf("expected captured stdout 'hello-pidash' in logs")
	}

	if err := svc.Stop(ctx); err != nil {
		t.Fatalf("stop failed: %v", err)
	}
	if st := svc.Status(ctx); st.State != "stopped" {
		t.Fatalf("expected stopped after Stop(), got %+v", st)
	}
}

func TestMockManagerStartStopLogs(t *testing.T) {
	cfg := config.Default()
	mgr, err := New(cfg, true)
	if err != nil {
		t.Fatalf("New mock manager failed: %v", err)
	}
	defer mgr.Close()

	ctx := context.Background()
	statuses := mgr.ListStatus(ctx)
	if len(statuses) != len(cfg.Services) {
		t.Fatalf("expected %d statuses, got %d", len(cfg.Services), len(statuses))
	}

	svc, err := mgr.Get("qbittorrent")
	if err != nil {
		t.Fatalf("get qbittorrent: %v", err)
	}

	if err := svc.Stop(ctx); err != nil {
		t.Fatalf("stop: %v", err)
	}
	if st := svc.Status(ctx); st.State != "stopped" {
		t.Fatalf("expected stopped, got %q", st.State)
	}
	if err := svc.Start(ctx); err != nil {
		t.Fatalf("start: %v", err)
	}
	if st := svc.Status(ctx); st.State != "running" {
		t.Fatalf("expected running, got %q", st.State)
	}

	lines, err := svc.Logs(ctx, 20)
	if err != nil || len(lines) == 0 {
		t.Fatalf("expected logs, got len=%d err=%v", len(lines), err)
	}
}
