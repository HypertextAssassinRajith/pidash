package system

import (
	"strings"
	"testing"
)

func TestParseMemInfoWithSwap(t *testing.T) {
	sample := `MemTotal:         926720 kB
MemFree:          182400 kB
MemAvailable:     486400 kB
Buffers:           41200 kB
Cached:           298000 kB
SwapCached:         8192 kB
SwapTotal:        524288 kB
SwapFree:         393216 kB
`
	m := parseMemInfo(strings.NewReader(sample))

	if m.TotalBytes != 926720*1024 {
		t.Fatalf("TotalBytes = %d, want %d", m.TotalBytes, 926720*1024)
	}
	if m.UsedBytes != (926720-486400)*1024 {
		t.Fatalf("UsedBytes = %d, want %d", m.UsedBytes, (926720-486400)*1024)
	}
	if m.SwapTotalBytes != 524288*1024 {
		t.Fatalf("SwapTotalBytes = %d, want %d", m.SwapTotalBytes, 524288*1024)
	}
	if m.SwapUsedBytes != (524288-393216)*1024 {
		t.Fatalf("SwapUsedBytes = %d, want %d", m.SwapUsedBytes, (524288-393216)*1024)
	}
	if m.SwapPercent != 25.0 {
		t.Fatalf("SwapPercent = %v, want 25.0", m.SwapPercent)
	}
}

func TestParseMemInfoNoSwap(t *testing.T) {
	sample := `MemTotal:        1000000 kB
MemAvailable:     500000 kB
SwapTotal:             0 kB
SwapFree:              0 kB
`
	m := parseMemInfo(strings.NewReader(sample))

	if m.SwapTotalBytes != 0 || m.SwapUsedBytes != 0 || m.SwapPercent != 0 {
		t.Fatalf("expected zero swap metrics, got %+v", m)
	}
	if m.UsedPercent != 50.0 {
		t.Fatalf("UsedPercent = %v, want 50.0", m.UsedPercent)
	}
}

func TestCollectorMockIncludesSwap(t *testing.T) {
	c := NewCollector([]string{"/"}, true)
	m := c.Collect()
	if m.Memory.SwapTotalBytes == 0 || m.Memory.SwapUsedBytes == 0 || m.Memory.SwapPercent <= 0 {
		t.Fatalf("expected non-zero mock swap metrics, got %+v", m.Memory)
	}
}
