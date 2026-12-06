package manager

import (
	"sync"
)

const maxLineBytes = 4096

// RingBuffer stores a bounded history of log lines and fans out new lines to live subscribers.
type RingBuffer struct {
	mu      sync.Mutex
	lines   []string
	maxSize int
	subs    map[int]chan string
	nextSub int
}

// NewRingBuffer creates a bounded log buffer with capacity maxSize.
func NewRingBuffer(maxSize int) *RingBuffer {
	if maxSize <= 0 {
		maxSize = 500
	}
	return &RingBuffer{
		lines:   make([]string, 0, min(maxSize, 64)),
		maxSize: maxSize,
		subs:    make(map[int]chan string),
	}
}

// Append adds a line to the buffer and notifies all live subscribers without blocking.
func (r *RingBuffer) Append(line string) {
	if len(line) > maxLineBytes {
		line = line[:maxLineBytes] + "...[truncated]"
	}

	r.mu.Lock()
	if len(r.lines) >= r.maxSize {
		copy(r.lines, r.lines[1:])
		r.lines[len(r.lines)-1] = line
	} else {
		r.lines = append(r.lines, line)
	}
	for _, ch := range r.subs {
		select {
		case ch <- line:
		default:
			// Drop oldest queued message if subscriber is lagging.
			select {
			case <-ch:
			default:
			}
			select {
			case ch <- line:
			default:
			}
		}
	}
	r.mu.Unlock()
}

// Tail returns up to n most recent lines.
func (r *RingBuffer) Tail(n int) []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.tailLocked(n)
}

// TailAndSubscribe atomically returns up to n recent lines and subscribes to future lines.
func (r *RingBuffer) TailAndSubscribe(n int) ([]string, <-chan string, func()) {
	r.mu.Lock()
	defer r.mu.Unlock()

	history := r.tailLocked(n)
	id := r.nextSub
	r.nextSub++
	ch := make(chan string, 128)
	r.subs[id] = ch

	unsub := func() {
		r.mu.Lock()
		if c, ok := r.subs[id]; ok {
			delete(r.subs, id)
			close(c)
		}
		r.mu.Unlock()
	}
	return history, ch, unsub
}

func (r *RingBuffer) tailLocked(n int) []string {
	total := len(r.lines)
	if total == 0 {
		return []string{}
	}
	if n <= 0 || n > total {
		n = total
	}
	out := make([]string, n)
	copy(out, r.lines[total-n:])
	return out
}
