//go:build windows

package system

import "time"

func (c *Collector) collectNative() Metrics {
	host, goos, goarch := defaultOSInfo()
	return Metrics{
		Hostname:      host,
		OS:            goos,
		Arch:          goarch,
		UptimeSeconds: time.Since(c.started).Seconds(),
		Disks:         []DiskMetrics{},
		Timestamp:     time.Now(),
	}
}
