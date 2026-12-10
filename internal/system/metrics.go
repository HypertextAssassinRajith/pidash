package system

import (
	"bufio"
	"context"
	"io"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Metrics represents a point-in-time snapshot of Raspberry Pi host health.
type Metrics struct {
	Hostname      string         `json:"hostname"`
	OS            string         `json:"os"`
	Arch          string         `json:"arch"`
	UptimeSeconds float64        `json:"uptime_seconds"`
	CPUPercent    float64        `json:"cpu_percent"`
	LoadAvg       [3]float64     `json:"load_avg"`
	TempCelsius   *float64       `json:"temp_celsius,omitempty"`
	Memory        MemoryMetrics  `json:"memory"`
	Disks         []DiskMetrics  `json:"disks"`
	Network       NetworkMetrics `json:"network"`
	Timestamp     time.Time      `json:"timestamp"`
	Mock          bool           `json:"mock,omitempty"`
}

// NetworkMetrics holds aggregate non-loopback network throughput and counters.
type NetworkMetrics struct {
	Interface     string  `json:"interface,omitempty"`
	RxBytesPerSec float64 `json:"rx_bytes_per_sec"`
	TxBytesPerSec float64 `json:"tx_bytes_per_sec"`
	RxTotalBytes  uint64  `json:"rx_total_bytes"`
	TxTotalBytes  uint64  `json:"tx_total_bytes"`
}

// MemoryMetrics holds RAM and swap usage in bytes.
type MemoryMetrics struct {
	TotalBytes     uint64  `json:"total_bytes"`
	UsedBytes      uint64  `json:"used_bytes"`
	AvailableBytes uint64  `json:"available_bytes"`
	UsedPercent    float64 `json:"used_percent"`
	SwapTotalBytes uint64  `json:"swap_total_bytes"`
	SwapUsedBytes  uint64  `json:"swap_used_bytes"`
	SwapPercent    float64 `json:"swap_percent"`
}

// DiskMetrics holds filesystem capacity for a mount path.
type DiskMetrics struct {
	Path        string  `json:"path"`
	TotalBytes  uint64  `json:"total_bytes"`
	UsedBytes   uint64  `json:"used_bytes"`
	FreeBytes   uint64  `json:"free_bytes"`
	UsedPercent float64 `json:"used_percent"`
}

// Collector reads host vitals with minimal overhead.
type Collector struct {
	disks          []string
	mock           bool
	mu             sync.Mutex
	prevIdle       uint64
	prevTot        uint64
	hasPrev        bool
	prevNetRx      uint64
	prevNetTx      uint64
	prevNetAt      time.Time
	hasPrevNet     bool
	lastMetrics    Metrics
	lastMetricsAt  time.Time
	hasLastMetrics bool
	hotspotPrev    map[string]hotspotSample
	hotspotLast    map[string]hotspotLiveCache
	hotspotHistory *hotspotHistoryStore
	hotspotCancel  context.CancelFunc
	started        time.Time
}

// NewCollector creates a system metrics collector for the given mount paths.
func NewCollector(disks []string, mock bool) *Collector {
	return &Collector{
		disks:          append([]string(nil), disks...),
		mock:           mock,
		hotspotHistory: newHotspotHistoryStore("", mock),
		started:        time.Now(),
	}
}

// EnableHotspotHistory enables persistent per-device hotspot usage history
// stored at filePath and starts a lightweight 60-second background recorder on Linux.
func (c *Collector) EnableHotspotHistory(filePath string) {
	if c.mock {
		return
	}
	c.mu.Lock()
	if c.hotspotCancel != nil {
		c.hotspotCancel()
		c.hotspotCancel = nil
	}
	c.hotspotHistory = newHotspotHistoryStore(filePath, false)
	if runtime.GOOS == "linux" {
		ctx, cancel := context.WithCancel(context.Background())
		c.hotspotCancel = cancel
		go c.runHotspotRecorder(ctx)
	}
	c.mu.Unlock()
}

// Close stops background collectors and flushes any pending hotspot history to disk.
func (c *Collector) Close() {
	c.mu.Lock()
	cancel := c.hotspotCancel
	c.hotspotCancel = nil
	store := c.hotspotHistory
	c.mu.Unlock()

	if cancel != nil {
		cancel()
	}
	if store != nil {
		_ = store.Flush()
	}
}

func (c *Collector) runHotspotRecorder(ctx context.Context) {
	// Initial warm-up sample so counters are baselined immediately after boot.
	sampleCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	_ = c.Hotspot(sampleCtx, HotspotQuery{Range: "live"})
	cancel()

	ticker := time.NewTicker(60 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			sctx, scancel := context.WithTimeout(ctx, 4*time.Second)
			_ = c.Hotspot(sctx, HotspotQuery{Range: "live"})
			scancel()
		}
	}
}

// SetDisks updates the monitored mount paths safely at runtime.
func (c *Collector) SetDisks(disks []string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.disks = append([]string(nil), disks...)
	c.hasLastMetrics = false
}

func (c *Collector) getDisks() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string(nil), c.disks...)
}

const metricsCacheTTL = 500 * time.Millisecond

// Collect gathers current system vitals.
// Short 500ms caching avoids zeroed-out CPU/network rate deltas when multiple
// endpoints (/api/system, /api/overview) or browser tabs poll concurrently.
func (c *Collector) Collect() Metrics {
	if c.mock {
		return c.collectMock()
	}
	c.mu.Lock()
	if c.hasLastMetrics && time.Since(c.lastMetricsAt) < metricsCacheTTL {
		snap := c.lastMetrics
		snap.Disks = append([]DiskMetrics(nil), snap.Disks...)
		c.mu.Unlock()
		return snap
	}
	c.mu.Unlock()

	m := c.collectNative()

	c.mu.Lock()
	c.lastMetrics = m
	c.lastMetrics.Disks = append([]DiskMetrics(nil), m.Disks...)
	c.lastMetricsAt = time.Now()
	c.hasLastMetrics = true
	c.mu.Unlock()
	return m
}

func (c *Collector) collectMock() Metrics {
	host, _ := os.Hostname()
	if host == "" {
		host = "raspberrypi"
	}
	// Gentle deterministic oscillation so the UI feels live in mock mode.
	sec := float64(time.Now().Unix()%60) / 60.0
	cpu := 18.0 + 14.0*absSin(sec)
	temp := 47.5 + 4.0*absSin(sec+0.3)

	const totalRAM uint64 = 972 * 1024 * 1024 // ~1GB Pi usable RAM
	usedRAM := uint64(float64(totalRAM) * (0.58 + 0.08*absSin(sec+0.15)))
	availRAM := totalRAM - usedRAM

	const totalSwap uint64 = 512 * 1024 * 1024
	usedSwap := uint64(64 * 1024 * 1024)

	diskPaths := c.getDisks()
	disks := make([]DiskMetrics, 0, len(diskPaths))
	for i, d := range diskPaths {
		tot := uint64(32*1024*1024*1024) * uint64(i+1)
		used := uint64(float64(tot) * 0.44)
		disks = append(disks, DiskMetrics{
			Path:        d,
			TotalBytes:  tot,
			UsedBytes:   used,
			FreeBytes:   tot - used,
			UsedPercent: 44.0,
		})
	}

	return Metrics{
		Hostname:      host + " (mock)",
		OS:            "linux",
		Arch:          "arm64",
		UptimeSeconds: 184230 + time.Since(c.started).Seconds(),
		CPUPercent:    round1(cpu),
		LoadAvg:       [3]float64{round2(0.42 + 0.2*absSin(sec)), 0.51, 0.48},
		TempCelsius:   ptrFloat(round1(temp)),
		Memory: MemoryMetrics{
			TotalBytes:     totalRAM,
			UsedBytes:      usedRAM,
			AvailableBytes: availRAM,
			UsedPercent:    round1(float64(usedRAM) * 100 / float64(totalRAM)),
			SwapTotalBytes: totalSwap,
			SwapUsedBytes:  usedSwap,
			SwapPercent:    round1(float64(usedSwap) * 100 / float64(totalSwap)),
		},
		Disks: disks,
		Network: NetworkMetrics{
			Interface:     "eth0",
			RxBytesPerSec: round1(1850000 + 4200000*absSin(sec+0.2)),
			TxBytesPerSec: round1(320000 + 950000*absSin(sec+0.6)),
			RxTotalBytes:  uint64(18420000000),
			TxTotalBytes:  uint64(4280000000),
		},
		Timestamp: time.Now(),
		Mock:      true,
	}
}

func absSin(t float64) float64 {
	// Simple triangle wave in [0, 1] without importing math.
	t = t - float64(int(t))
	if t < 0 {
		t += 1
	}
	if t < 0.5 {
		return t * 2
	}
	return (1 - t) * 2
}

func round1(v float64) float64 {
	return float64(int(v*10+0.5)) / 10
}

func round2(v float64) float64 {
	return float64(int(v*100+0.5)) / 100
}

func ptrFloat(v float64) *float64 {
	return &v
}

func defaultOSInfo() (string, string, string) {
	host, _ := os.Hostname()
	return host, runtime.GOOS, runtime.GOARCH
}

func parseMemInfo(r io.Reader) MemoryMetrics {
	vals := make(map[string]uint64, 8)
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := sc.Text()
		key, rest, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		fields := strings.Fields(rest)
		if len(fields) == 0 {
			continue
		}
		n, err := strconv.ParseUint(fields[0], 10, 64)
		if err != nil {
			continue
		}
		// /proc/meminfo reports kB
		vals[key] = n * 1024
	}

	total := vals["MemTotal"]
	avail, hasAvail := vals["MemAvailable"]
	if !hasAvail {
		avail = vals["MemFree"] + vals["Buffers"] + vals["Cached"]
	}
	var used uint64
	if total > avail {
		used = total - avail
	}

	swapTotal := vals["SwapTotal"]
	swapFree := vals["SwapFree"]
	var swapUsed uint64
	if swapTotal > swapFree {
		swapUsed = swapTotal - swapFree
	}

	m := MemoryMetrics{
		TotalBytes:     total,
		UsedBytes:      used,
		AvailableBytes: avail,
		SwapTotalBytes: swapTotal,
		SwapUsedBytes:  swapUsed,
	}
	if total > 0 {
		m.UsedPercent = round1(float64(used) * 100.0 / float64(total))
	}
	if swapTotal > 0 {
		m.SwapPercent = round1(float64(swapUsed) * 100.0 / float64(swapTotal))
	}
	return m
}
