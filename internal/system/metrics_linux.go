//go:build linux

package system

import (
	"bufio"
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
)

func (c *Collector) collectNative() Metrics {
	host, goos, goarch := defaultOSInfo()
	m := Metrics{
		Hostname:      host,
		OS:            goos,
		Arch:          goarch,
		UptimeSeconds: readUptime(),
		CPUPercent:    c.readCPUPercent(),
		LoadAvg:       readLoadAvg(),
		TempCelsius:   readTempCelsius(),
		Memory:        readMemInfo(),
		Disks:         readDisks(c.getDisks()),
		Network:       c.readNetwork(),
		Timestamp:     time.Now(),
	}
	return m
}

func (c *Collector) readCPUPercent() float64 {
	data, err := os.ReadFile("/proc/stat")
	if err != nil {
		return 0
	}
	line, _, _ := strings.Cut(string(data), "\n")
	fields := strings.Fields(line)
	if len(fields) < 5 || fields[0] != "cpu" {
		return 0
	}

	var total, idle uint64
	for i := 1; i < len(fields); i++ {
		v, err := strconv.ParseUint(fields[i], 10, 64)
		if err != nil {
			continue
		}
		total += v
		// field 4 is idle, field 5 is iowait
		if i == 4 || i == 5 {
			idle += v
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	if !c.hasPrev || total <= c.prevTot {
		c.prevIdle = idle
		c.prevTot = total
		c.hasPrev = true
		return 0
	}

	diffTot := total - c.prevTot
	diffIdle := idle - c.prevIdle
	c.prevIdle = idle
	c.prevTot = total

	if diffTot == 0 {
		return 0
	}
	busy := float64(diffTot-diffIdle) * 100.0 / float64(diffTot)
	if busy < 0 {
		busy = 0
	}
	if busy > 100 {
		busy = 100
	}
	return round1(busy)
}

func readLoadAvg() [3]float64 {
	data, err := os.ReadFile("/proc/loadavg")
	if err != nil {
		return [3]float64{}
	}
	fields := strings.Fields(string(data))
	var out [3]float64
	for i := 0; i < 3 && i < len(fields); i++ {
		if v, err := strconv.ParseFloat(fields[i], 64); err == nil {
			out[i] = round2(v)
		}
	}
	return out
}

func readUptime() float64 {
	data, err := os.ReadFile("/proc/uptime")
	if err != nil {
		return 0
	}
	fields := strings.Fields(string(data))
	if len(fields) == 0 {
		return 0
	}
	v, err := strconv.ParseFloat(fields[0], 64)
	if err != nil {
		return 0
	}
	return v
}

func readTempCelsius() *float64 {
	candidates := []string{
		"/sys/class/thermal/thermal_zone0/temp",
		"/sys/class/hwmon/hwmon0/temp1_input",
	}
	for _, path := range candidates {
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		raw := strings.TrimSpace(string(data))
		v, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			continue
		}
		if v > 1000 {
			v = v / 1000.0
		}
		return ptrFloat(round1(v))
	}
	return nil
}

func readMemInfo() MemoryMetrics {
	f, err := os.Open("/proc/meminfo")
	if err != nil {
		return MemoryMetrics{}
	}
	defer f.Close()

	vals := make(map[string]uint64, 8)
	sc := bufio.NewScanner(f)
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

func readDisks(paths []string) []DiskMetrics {
	out := make([]DiskMetrics, 0, len(paths))
	for _, p := range paths {
		var st syscall.Statfs_t
		if err := syscall.Statfs(p, &st); err != nil {
			continue
		}
		bsize := uint64(st.Bsize)
		total := st.Blocks * bsize
		free := st.Bavail * bsize
		var used uint64
		if total > st.Bfree*bsize {
			used = total - st.Bfree*bsize
		}
		var pct float64
		if total > 0 {
			pct = round1(float64(used) * 100.0 / float64(total))
		}
		out = append(out, DiskMetrics{
			Path:        p,
			TotalBytes:  total,
			UsedBytes:   used,
			FreeBytes:   free,
			UsedPercent: pct,
		})
	}
	return out
}

func (c *Collector) readNetwork() NetworkMetrics {
	f, err := os.Open("/proc/net/dev")
	if err != nil {
		return NetworkMetrics{}
	}
	defer f.Close()

	var totalRx, totalTx uint64
	var primaryIface string
	var maxRx uint64

	sc := bufio.NewScanner(f)
	lineIdx := 0
	for sc.Scan() {
		lineIdx++
		if lineIdx <= 2 {
			continue // skip header rows
		}
		line := strings.TrimSpace(sc.Text())
		iface, rest, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		iface = strings.TrimSpace(iface)
		if iface == "" || iface == "lo" || strings.HasPrefix(iface, "veth") || strings.HasPrefix(iface, "docker") {
			continue
		}
		fields := strings.Fields(rest)
		if len(fields) < 9 {
			continue
		}
		rx, err1 := strconv.ParseUint(fields[0], 10, 64)
		tx, err2 := strconv.ParseUint(fields[8], 10, 64)
		if err1 != nil || err2 != nil {
			continue
		}
		totalRx += rx
		totalTx += tx
		if primaryIface == "" || rx > maxRx {
			primaryIface = iface
			maxRx = rx
		}
	}

	now := time.Now()
	c.mu.Lock()
	defer c.mu.Unlock()

	netm := NetworkMetrics{
		Interface:    primaryIface,
		RxTotalBytes: totalRx,
		TxTotalBytes: totalTx,
	}
	if c.hasPrevNet {
		dt := now.Sub(c.prevNetAt).Seconds()
		if dt > 0.2 {
			if totalRx >= c.prevNetRx {
				netm.RxBytesPerSec = round1(float64(totalRx-c.prevNetRx) / dt)
			}
			if totalTx >= c.prevNetTx {
				netm.TxBytesPerSec = round1(float64(totalTx-c.prevNetTx) / dt)
			}
		}
	}
	c.prevNetRx = totalRx
	c.prevNetTx = totalTx
	c.prevNetAt = now
	c.hasPrevNet = true
	return netm
}
