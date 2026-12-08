package system

import (
	"context"
	"testing"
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
	st := col.Hotspot(context.Background(), "")
	if !st.Mock || !st.Active || st.SSID != "PiHome-AP" || len(st.Clients) < 3 {
		t.Fatalf("unexpected mock hotspot status: %+v", st)
	}
	if st.TotalDownBps <= 0 || st.TotalUpBps <= 0 {
		t.Fatalf("expected positive download/upload speeds, got dl=%v ul=%v", st.TotalDownBps, st.TotalUpBps)
	}
}
