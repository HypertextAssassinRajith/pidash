//go:build !linux && !windows

package system

import (
	"syscall"
	"time"
)

func (c *Collector) collectNative() Metrics {
	host, goos, goarch := defaultOSInfo()
	diskPaths := c.getDisks()
	disks := make([]DiskMetrics, 0, len(diskPaths))
	for _, p := range diskPaths {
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
		disks = append(disks, DiskMetrics{
			Path:        p,
			TotalBytes:  total,
			UsedBytes:   used,
			FreeBytes:   free,
			UsedPercent: pct,
		})
	}

	return Metrics{
		Hostname:      host,
		OS:            goos,
		Arch:          goarch,
		UptimeSeconds: time.Since(c.started).Seconds(),
		Disks:         disks,
		Timestamp:     time.Now(),
	}
}
