package system

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

func TestParseIWDevAndStationDump(t *testing.T) {
	iwDevRaw := `
phy#0
	Interface wlan0
		ifindex 3
		wdev 0x1
		addr dc:a6:32:11:22:33
		ssid PiHome-Hotspot
		type AP
		channel 6 (2437 MHz), width: 20 MHz, center1: 2437 MHz
`
	ifaces := parseIWDevOutput(iwDevRaw)
	if len(ifaces) != 1 || ifaces[0].Name != "wlan0" || ifaces[0].Type != "AP" || ifaces[0].SSID != "PiHome-Hotspot" {
		t.Fatalf("unexpected parsed interfaces: %+v", ifaces)
	}
	picked := pickHotspotInterface(ifaces, "")
	if picked.Name != "wlan0" || picked.Channel != "Ch 6 (2437 MHz)" {
		t.Fatalf("unexpected picked interface: %+v", picked)
	}

	stationRaw := `
Station aa:bb:cc:dd:ee:01 (on wlan0)
	inactive time:	120 ms
	rx bytes:	5242880
	tx bytes:	41943040
	signal:  	-49 dBm
	tx bitrate:	72.2 MBit/s MCS 7
	rx bitrate:	65.0 MBit/s MCS 6
	connected time:	3600 seconds
Station aa:bb:cc:dd:ee:02 (on wlan0)
	inactive time:	450 ms
	rx bytes:	1048576
	tx bytes:	2097152
	signal:  	-68 dBm
	tx bitrate:	39.0 MBit/s MCS 4
	connected time:	900 seconds
`
	stations := parseIWStationDump(stationRaw)
	if len(stations) != 2 {
		t.Fatalf("expected 2 stations, got %d", len(stations))
	}
	if stations[0].MAC != "aa:bb:cc:dd:ee:01" || stations[0].TxBytes != 41943040 || stations[0].RxBytes != 5242880 {
		t.Fatalf("unexpected station[0]: %+v", stations[0])
	}
	if stations[0].SignalDBM == nil || *stations[0].SignalDBM != -49 || stations[0].ConnectedSec != 3600 {
		t.Fatalf("unexpected signal/connected: %+v", stations[0])
	}

	// Verify DHCP leases & /proc/net/arp parsing
	leases := make(map[string]leaseInfo)
	parseDnsmasqLeases("1734000000 aa:bb:cc:dd:ee:01 10.42.0.15 Pixel-Phone 01:aa:bb\n", leases)
	if l := leases["aa:bb:cc:dd:ee:01"]; l.IP != "10.42.0.15" || l.Hostname != "Pixel-Phone" {
		t.Fatalf("unexpected lease: %+v", l)
	}

	arp := make(map[string]string)
	parseProcARP("IP address       HW type     Flags       HW address            Mask     Device\n10.42.0.20       0x1         0x2         aa:bb:cc:dd:ee:02     *        wlan0\n", "wlan0", arp)
	if arp["aa:bb:cc:dd:ee:02"] != "10.42.0.20" {
		t.Fatalf("unexpected arp map: %+v", arp)
	}
}

func TestHotspotMockMode(t *testing.T) {
	col := NewCollector([]string{"/"}, true)
	st := col.Hotspot(context.Background(), HotspotQuery{Range: "live"})
	if !st.Mock || !st.Active || st.SSID != "PiHome-AP" || len(st.Clients) < 3 {
		t.Fatalf("unexpected mock hotspot status: %+v", st)
	}
	if st.TotalDownBps <= 0 || st.TotalUpBps <= 0 {
		t.Fatalf("expected positive download/upload speeds, got dl=%v ul=%v", st.TotalDownBps, st.TotalUpBps)
	}
	// Default sort is alphabetical by device name
	for i := 1; i < len(st.Clients); i++ {
		if st.Clients[i-1].Hostname > st.Clients[i].Hostname {
			t.Fatalf("expected alphabetical client order, got %q before %q", st.Clients[i-1].Hostname, st.Clients[i].Hostname)
		}
	}

	// Historical ranges (1h, 1d, 7d, 30d) include growing totals and offline devices
	now := time.Now()
	_, from1h, to1h, err := ParseHotspotRange("1h", "", "", now)
	if err != nil {
		t.Fatalf("ParseHotspotRange(1h): %v", err)
	}
	h1 := col.Hotspot(context.Background(), HotspotQuery{Range: "1h", From: from1h, To: to1h})
	_, from7d, to7d, err := ParseHotspotRange("7d", "", "", now)
	if err != nil {
		t.Fatalf("ParseHotspotRange(7d): %v", err)
	}
	h7 := col.Hotspot(context.Background(), HotspotQuery{Range: "7d", From: from7d, To: to7d})
	if h7.PeriodDownBytes <= h1.PeriodDownBytes {
		t.Fatalf("expected 7d download (%d) > 1h download (%d)", h7.PeriodDownBytes, h1.PeriodDownBytes)
	}
	if len(h7.Clients) <= len(st.Clients) {
		t.Fatalf("expected 7d history to include offline historical devices, got %d vs live %d", len(h7.Clients), len(st.Clients))
	}
}

func TestHotspotHistoryPersistenceAndCustomRange(t *testing.T) {
	histFile := filepath.Join(t.TempDir(), "hotspot-history.json")
	store := newHotspotHistoryStore(histFile, false)

	now := time.Now()
	store.Record(now.Add(-20*time.Minute), "aa:bb:cc:dd:ee:01", "Phone", "10.42.0.10", 5*mb, 1*mb)
	store.Record(now.Add(-5*time.Minute), "aa:bb:cc:dd:ee:01", "Phone", "10.42.0.10", 3*mb, 2*mb)
	store.Record(now.Add(-72*time.Hour), "aa:bb:cc:dd:ee:02", "OldLaptop", "10.42.0.20", 100*mb, 20*mb)
	if err := store.Flush(); err != nil {
		t.Fatalf("Flush: %v", err)
	}

	// Reload from disk and verify buckets persisted
	reloaded := newHotspotHistoryStore(histFile, false)
	recent := reloaded.QueryRange(now.Add(-1*time.Hour), now)
	if u := recent["aa:bb:cc:dd:ee:01"]; u.DLBytes != 8*mb || u.ULBytes != 3*mb {
		t.Fatalf("unexpected 1h reloaded usage: %+v", u)
	}
	if _, ok := recent["aa:bb:cc:dd:ee:02"]; ok {
		t.Fatalf("did not expect 72h-old device in 1h window")
	}

	week := reloaded.QueryRange(now.Add(-7*24*time.Hour), now)
	if u := week["aa:bb:cc:dd:ee:02"]; u.DLBytes != 100*mb || u.ULBytes != 20*mb {
		t.Fatalf("unexpected 7d reloaded usage: %+v", u)
	}

	// Custom range parsing & validation
	r, f, to, err := ParseHotspotRange("custom", "2026-12-01", "2026-12-05", now)
	if err != nil || r != "custom" || !to.After(f) {
		t.Fatalf("expected valid custom range, got r=%q f=%v to=%v err=%v", r, f, to, err)
	}
	if _, _, _, err := ParseHotspotRange("custom", "2026-12-05", "2026-12-01", now); err == nil {
		t.Fatalf("expected error when to < from")
	}
}
