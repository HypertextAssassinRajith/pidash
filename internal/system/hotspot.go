package system

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

// HotspotClient represents a single device connected to (or recently seen on) the Raspberry Pi Wi-Fi hotspot.
type HotspotClient struct {
	MAC             string  `json:"mac"`
	IP              string  `json:"ip,omitempty"`
	Hostname        string  `json:"hostname"`
	Online          bool    `json:"online"`
	LastSeen        int64   `json:"last_seen,omitempty"`
	SignalDBM       *int    `json:"signal_dbm,omitempty"`
	SignalPercent   int     `json:"signal_percent,omitempty"`
	ConnectedSec    int64   `json:"connected_seconds,omitempty"`
	InactiveMs      int64   `json:"inactive_ms,omitempty"`
	DownBytesPerSec float64 `json:"down_bytes_per_sec"` // AP TX -> Client Download
	UpBytesPerSec   float64 `json:"up_bytes_per_sec"`   // AP RX -> Client Upload
	DownTotalBytes  uint64  `json:"down_total_bytes"`
	UpTotalBytes    uint64  `json:"up_total_bytes"`
	PeriodDownBytes uint64  `json:"period_down_bytes,omitempty"`
	PeriodUpBytes   uint64  `json:"period_up_bytes,omitempty"`
	LinkMbps        float64 `json:"link_mbps,omitempty"`
}

// HotspotStatus is the JSON payload returned by GET /api/system/hotspot.
type HotspotStatus struct {
	Active          bool            `json:"active"`
	Interface       string          `json:"interface,omitempty"`
	SSID            string          `json:"ssid,omitempty"`
	Channel         string          `json:"channel,omitempty"`
	IP              string          `json:"ip,omitempty"`
	Range           string          `json:"range"`
	From            *time.Time      `json:"from,omitempty"`
	To              *time.Time      `json:"to,omitempty"`
	OnlineClients   int             `json:"online_clients"`
	TotalClients    int             `json:"total_clients"`
	TotalDownBps    float64         `json:"total_down_bytes_per_sec"`
	TotalUpBps      float64         `json:"total_up_bytes_per_sec"`
	TotalDownBytes  uint64          `json:"total_down_bytes"`
	TotalUpBytes    uint64          `json:"total_up_bytes"`
	PeriodDownBytes uint64          `json:"period_down_bytes,omitempty"`
	PeriodUpBytes   uint64          `json:"period_up_bytes,omitempty"`
	HistoryEnabled  bool            `json:"history_enabled"`
	Clients         []HotspotClient `json:"clients"`
	Warning         string          `json:"warning,omitempty"`
	Mock            bool            `json:"mock,omitempty"`
	Timestamp       time.Time       `json:"timestamp"`
}

type hotspotSample struct {
	downBytes uint64
	upBytes   uint64
	at        time.Time
}

type hotspotLiveCache struct {
	status HotspotStatus
	at     time.Time
}

const hotspotLiveCacheTTL = 500 * time.Millisecond

type iwIfaceInfo struct {
	Name    string
	Type    string
	SSID    string
	Channel string
}

type iwStation struct {
	MAC          string
	InactiveMs   int64
	RxBytes      uint64 // Client -> AP (Client Upload)
	TxBytes      uint64 // AP -> Client (Client Download)
	SignalDBM    *int
	ConnectedSec int64
	TxBitrate    float64
	RxBitrate    float64
}

type leaseInfo struct {
	IP       string
	Hostname string
}

// Hotspot returns connected Wi-Fi hotspot clients, live speeds, and optional historical totals.
func (c *Collector) Hotspot(ctx context.Context, q HotspotQuery) HotspotStatus {
	q.Interface = strings.TrimSpace(q.Interface)
	if q.Range == "" {
		q.Range = "live"
	}

	var st HotspotStatus
	if c.mock {
		st = c.collectHotspotMock(q.Interface)
	} else {
		st = c.collectHotspotLive(ctx, q.Interface)
	}

	st.Range = q.Range
	st.HistoryEnabled = c.hotspotHistory != nil

	if q.Range != "live" && c.hotspotHistory != nil && !q.From.IsZero() && !q.To.IsZero() {
		fromCopy := q.From
		toCopy := q.To
		st.From = &fromCopy
		st.To = &toCopy
		applyHotspotHistoryRange(&st, c.hotspotHistory.QueryRange(q.From, q.To))
	} else {
		st.OnlineClients = len(st.Clients)
		st.TotalClients = len(st.Clients)
	}

	sortHotspotClients(st.Clients)
	return st
}

func applyHotspotHistoryRange(st *HotspotStatus, hist map[string]periodUsage) {
	byMAC := make(map[string]int, len(st.Clients))
	onlineCount := 0
	for i := range st.Clients {
		cl := &st.Clients[i]
		byMAC[cl.MAC] = i
		if cl.Online {
			onlineCount++
		}
		if h, ok := hist[cl.MAC]; ok {
			cl.PeriodDownBytes = h.DLBytes
			cl.PeriodUpBytes = h.ULBytes
			if cl.LastSeen == 0 {
				cl.LastSeen = h.LastSeen
			}
		}
	}

	for mac, h := range hist {
		if _, exists := byMAC[mac]; exists {
			continue
		}
		host := h.Hostname
		if host == "" {
			if h.IP != "" {
				host = h.IP
			} else {
				host = shortMACLabel(mac)
			}
		}
		st.Clients = append(st.Clients, HotspotClient{
			MAC:             mac,
			IP:              h.IP,
			Hostname:        host,
			Online:          false,
			LastSeen:        h.LastSeen,
			PeriodDownBytes: h.DLBytes,
			PeriodUpBytes:   h.ULBytes,
		})
	}

	var pDL, pUL uint64
	for _, cl := range st.Clients {
		pDL += cl.PeriodDownBytes
		pUL += cl.PeriodUpBytes
	}
	st.OnlineClients = onlineCount
	st.TotalClients = len(st.Clients)
	st.PeriodDownBytes = pDL
	st.PeriodUpBytes = pUL
}

func (c *Collector) collectHotspotLive(ctx context.Context, ifaceOverride string) HotspotStatus {
	now := time.Now()

	if runtime.GOOS != "linux" {
		return HotspotStatus{
			Clients:   []HotspotClient{},
			Timestamp: now,
			Warning:   "Live Pi hotspot monitoring requires Linux (nl80211 / iw); run in -mock mode on macOS/Windows to preview.",
		}
	}

	c.mu.Lock()
	if cached, ok := c.hotspotLast[ifaceOverride]; ok && now.Sub(cached.at) < hotspotLiveCacheTTL {
		snap := cached.status
		snap.Clients = append([]HotspotClient(nil), cached.status.Clients...)
		c.mu.Unlock()
		return snap
	}
	c.mu.Unlock()

	st := HotspotStatus{
		Clients:   []HotspotClient{},
		Timestamp: now,
	}

	iwBin, iwErr := exec.LookPath("iw")
	var selected iwIfaceInfo

	if iwErr == nil {
		ifaces, err := readIWInterfaces(ctx, iwBin)
		if err == nil {
			selected = pickHotspotInterface(ifaces, ifaceOverride)
		}
	}

	iface := selected.Name
	if iface == "" {
		iface = ifaceOverride
	}
	if iface == "" {
		iface = "wlan0"
	}

	st.Interface = iface
	st.SSID = selected.SSID
	st.Channel = selected.Channel
	st.IP = interfaceIPv4(iface)

	leases := loadDHCPLeases()
	arpByMAC := loadProcARP(iface)

	if iwErr != nil {
		st.Warning = "Install 'iw' (sudo apt install iw) for per-device upload/download counters; showing ARP/DHCP clients."
		clients := buildClientsFromARPOnly(arpByMAC, leases)
		st.Clients = clients
		st.TotalClients = len(clients)
		st.Active = len(clients) > 0 || st.IP != ""
		return st
	}

	stations, err := readIWStationDump(ctx, iwBin, iface)
	if err != nil {
		st.Warning = fmt.Sprintf("Could not read stations on %s: %v", iface, err)
		return st
	}

	st.Active = strings.EqualFold(selected.Type, "AP") || len(stations) > 0

	c.mu.Lock()
	if c.hotspotPrev == nil {
		c.hotspotPrev = make(map[string]hotspotSample)
	}
	nextPrev := make(map[string]hotspotSample, len(stations))
	clients := make([]HotspotClient, 0, len(stations))

	for _, s := range stations {
		mac := strings.ToLower(s.MAC)
		// From AP perspective: TX = Client Download, RX = Client Upload.
		dlTotal := s.TxBytes
		ulTotal := s.RxBytes

		var dlBps, ulBps float64
		var dlDelta, ulDelta uint64
		if prev, ok := c.hotspotPrev[mac]; ok {
			dt := now.Sub(prev.at).Seconds()
			if dlTotal >= prev.downBytes {
				dlDelta = dlTotal - prev.downBytes
			} else {
				// Station reconnected and kernel reset its counters.
				dlDelta = dlTotal
			}
			if ulTotal >= prev.upBytes {
				ulDelta = ulTotal - prev.upBytes
			} else {
				ulDelta = ulTotal
			}
			if dt > 0.2 {
				dlBps = round1(float64(dlDelta) / dt)
				ulBps = round1(float64(ulDelta) / dt)
			}
		}
		nextPrev[mac] = hotspotSample{downBytes: dlTotal, upBytes: ulTotal, at: now}

		ip := ""
		hostname := ""
		if l, ok := leases[mac]; ok {
			ip = l.IP
			hostname = l.Hostname
		}
		if ip == "" {
			ip = arpByMAC[mac]
		}
		if hostname == "" || hostname == "*" {
			if ip != "" {
				hostname = ip
			} else {
				hostname = shortMACLabel(mac)
			}
		}

		if c.hotspotHistory != nil {
			c.hotspotHistory.Record(now, mac, hostname, ip, dlDelta, ulDelta)
		}

		linkMbps := s.TxBitrate
		if s.RxBitrate > linkMbps {
			linkMbps = s.RxBitrate
		}

		var sigPct int
		if s.SignalDBM != nil {
			sigPct = dbmToPercent(*s.SignalDBM)
		}

		clients = append(clients, HotspotClient{
			MAC:             mac,
			IP:              ip,
			Hostname:        hostname,
			Online:          true,
			LastSeen:        now.Unix(),
			SignalDBM:       s.SignalDBM,
			SignalPercent:   sigPct,
			ConnectedSec:    s.ConnectedSec,
			InactiveMs:      s.InactiveMs,
			DownBytesPerSec: dlBps,
			UpBytesPerSec:   ulBps,
			DownTotalBytes:  dlTotal,
			UpTotalBytes:    ulTotal,
			LinkMbps:        round1(linkMbps),
		})

		st.TotalDownBps += dlBps
		st.TotalUpBps += ulBps
		st.TotalDownBytes += dlTotal
		st.TotalUpBytes += ulTotal
	}
	c.hotspotPrev = nextPrev
	c.mu.Unlock()

	sortHotspotClients(clients)
	st.Clients = clients
	st.TotalClients = len(clients)
	st.TotalDownBps = round1(st.TotalDownBps)
	st.TotalUpBps = round1(st.TotalUpBps)

	c.mu.Lock()
	if c.hotspotLast == nil {
		c.hotspotLast = make(map[string]hotspotLiveCache)
	}
	cachedCopy := st
	cachedCopy.Clients = append([]HotspotClient(nil), st.Clients...)
	c.hotspotLast[ifaceOverride] = hotspotLiveCache{status: cachedCopy, at: now}
	c.mu.Unlock()
	return st
}

func readIWInterfaces(ctx context.Context, iwBin string) ([]iwIfaceInfo, error) {
	cmd := exec.CommandContext(ctx, iwBin, "dev")
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return parseIWDevOutput(string(out)), nil
}

func parseIWDevOutput(raw string) []iwIfaceInfo {
	var out []iwIfaceInfo
	var cur *iwIfaceInfo

	sc := bufio.NewScanner(strings.NewReader(raw))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if strings.HasPrefix(line, "Interface ") {
			if cur != nil {
				out = append(out, *cur)
			}
			cur = &iwIfaceInfo{Name: strings.TrimSpace(strings.TrimPrefix(line, "Interface "))}
			continue
		}
		if cur == nil {
			continue
		}
		switch {
		case strings.HasPrefix(line, "type "):
			cur.Type = strings.TrimSpace(strings.TrimPrefix(line, "type "))
		case strings.HasPrefix(line, "ssid "):
			cur.SSID = strings.TrimSpace(strings.TrimPrefix(line, "ssid "))
		case strings.HasPrefix(line, "channel "):
			// e.g. "channel 6 (2437 MHz), width: 20 MHz, center1: 2437 MHz"
			rest := strings.TrimPrefix(line, "channel ")
			if idx := strings.IndexByte(rest, ','); idx > 0 {
				rest = rest[:idx]
			}
			cur.Channel = "Ch " + strings.TrimSpace(rest)
		}
	}
	if cur != nil {
		out = append(out, *cur)
	}
	return out
}

func pickHotspotInterface(ifaces []iwIfaceInfo, override string) iwIfaceInfo {
	if override != "" {
		for _, inf := range ifaces {
			if inf.Name == override {
				return inf
			}
		}
		return iwIfaceInfo{Name: override}
	}
	for _, inf := range ifaces {
		if strings.EqualFold(inf.Type, "AP") {
			return inf
		}
	}
	if len(ifaces) > 0 {
		return ifaces[0]
	}
	return iwIfaceInfo{}
}

func readIWStationDump(ctx context.Context, iwBin, iface string) ([]iwStation, error) {
	cmd := exec.CommandContext(ctx, iwBin, "dev", iface, "station", "dump")
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg != "" {
			return nil, fmt.Errorf("%s", msg)
		}
		return nil, err
	}
	return parseIWStationDump(stdout.String()), nil
}

func parseIWStationDump(raw string) []iwStation {
	var out []iwStation
	var cur *iwStation

	sc := bufio.NewScanner(strings.NewReader(raw))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if strings.HasPrefix(line, "Station ") {
			if cur != nil {
				out = append(out, *cur)
			}
			fields := strings.Fields(line)
			if len(fields) >= 2 {
				cur = &iwStation{MAC: strings.ToLower(fields[1])}
			} else {
				cur = nil
			}
			continue
		}
		if cur == nil {
			continue
		}
		key, val, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		key = strings.TrimSpace(strings.ToLower(key))
		val = strings.TrimSpace(val)

		switch key {
		case "rx bytes":
			if n, err := strconv.ParseUint(firstField(val), 10, 64); err == nil {
				cur.RxBytes = n
			}
		case "tx bytes":
			if n, err := strconv.ParseUint(firstField(val), 10, 64); err == nil {
				cur.TxBytes = n
			}
		case "inactive time":
			if n, err := strconv.ParseInt(firstField(val), 10, 64); err == nil {
				cur.InactiveMs = n
			}
		case "connected time":
			if n, err := strconv.ParseInt(firstField(val), 10, 64); err == nil {
				cur.ConnectedSec = n
			}
		case "signal":
			if n, err := strconv.Atoi(firstField(val)); err == nil {
				v := n
				cur.SignalDBM = &v
			}
		case "tx bitrate":
			if f, err := strconv.ParseFloat(firstField(val), 64); err == nil {
				cur.TxBitrate = f
			}
		case "rx bitrate":
			if f, err := strconv.ParseFloat(firstField(val), 64); err == nil {
				cur.RxBitrate = f
			}
		}
	}
	if cur != nil {
		out = append(out, *cur)
	}
	return out
}

func loadDHCPLeases() map[string]leaseInfo {
	out := make(map[string]leaseInfo)
	candidates := []string{
		"/var/lib/misc/dnsmasq.leases",
		"/tmp/dnsmasq.leases",
	}
	if nmLeases, err := filepath.Glob("/var/lib/NetworkManager/dnsmasq-*.leases"); err == nil {
		candidates = append(candidates, nmLeases...)
	}
	for _, p := range candidates {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		parseDnsmasqLeases(string(data), out)
	}
	return out
}

func parseDnsmasqLeases(raw string, out map[string]leaseInfo) {
	sc := bufio.NewScanner(strings.NewReader(raw))
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) < 4 {
			continue
		}
		mac := strings.ToLower(fields[1])
		ip := fields[2]
		host := fields[3]
		if host == "*" {
			host = ""
		}
		out[mac] = leaseInfo{IP: ip, Hostname: host}
	}
}

func loadProcARP(iface string) map[string]string {
	out := make(map[string]string)
	data, err := os.ReadFile("/proc/net/arp")
	if err != nil {
		return out
	}
	parseProcARP(string(data), iface, out)
	return out
}

func parseProcARP(raw, iface string, out map[string]string) {
	sc := bufio.NewScanner(strings.NewReader(raw))
	first := true
	for sc.Scan() {
		if first {
			first = false
			continue
		}
		fields := strings.Fields(sc.Text())
		if len(fields) < 6 {
			continue
		}
		ip, flags, mac, dev := fields[0], fields[2], strings.ToLower(fields[3]), fields[5]
		if iface != "" && dev != iface {
			continue
		}
		if flags == "0x0" || mac == "00:00:00:00:00:00" {
			continue
		}
		out[mac] = ip
	}
}

func buildClientsFromARPOnly(arpByMAC map[string]string, leases map[string]leaseInfo) []HotspotClient {
	clients := make([]HotspotClient, 0, len(arpByMAC))
	for mac, ip := range arpByMAC {
		host := ""
		if l, ok := leases[mac]; ok && l.Hostname != "" {
			host = l.Hostname
		}
		if host == "" {
			host = ip
		}
		clients = append(clients, HotspotClient{
			MAC:      mac,
			IP:       ip,
			Hostname: host,
			Online:   true,
			LastSeen: time.Now().Unix(),
		})
	}
	sortHotspotClients(clients)
	return clients
}

func interfaceIPv4(name string) string {
	iface, err := net.InterfaceByName(name)
	if err != nil {
		return ""
	}
	addrs, err := iface.Addrs()
	if err != nil {
		return ""
	}
	for _, a := range addrs {
		if ipNet, ok := a.(*net.IPNet); ok && ipNet.IP != nil {
			if v4 := ipNet.IP.To4(); v4 != nil {
				return v4.String()
			}
		}
	}
	return ""
}

func sortHotspotClients(clients []HotspotClient) {
	sort.Slice(clients, func(i, j int) bool {
		ni := strings.ToLower(clients[i].Hostname)
		nj := strings.ToLower(clients[j].Hostname)
		if ni != nj {
			return ni < nj
		}
		return clients[i].MAC < clients[j].MAC
	})
}

func dbmToPercent(dbm int) int {
	// Standard Wi-Fi RSSI quality mapping: -90 dBm (0%) to -40 dBm (100%).
	if dbm <= -90 {
		return 5
	}
	if dbm >= -40 {
		return 100
	}
	return (dbm + 90) * 2
}

func shortMACLabel(mac string) string {
	if len(mac) >= 5 {
		return "Device-" + strings.ToUpper(strings.ReplaceAll(mac[len(mac)-5:], ":", ""))
	}
	return mac
}

func firstField(s string) string {
	fields := strings.Fields(s)
	if len(fields) == 0 {
		return ""
	}
	return fields[0]
}

func ptrInt(v int) *int { return &v }

func (c *Collector) collectHotspotMock(ifaceOverride string) HotspotStatus {
	now := time.Now()
	elapsed := time.Since(c.started).Seconds()
	sec := float64(now.Unix()%60) / 60.0

	iface := ifaceOverride
	if iface == "" {
		iface = "wlan0"
	}

	dl1 := round1(2400000 + 1800000*absSin(sec+0.1))
	ul1 := round1(160000 + 95000*absSin(sec+0.4))

	dl2 := round1(1150000 + 900000*absSin(sec+0.5))
	ul2 := round1(380000 + 260000*absSin(sec+0.2))

	dl3 := round1(1950000 + 850000*absSin(sec+0.7))
	ul3 := round1(58000 + 30000*absSin(sec+0.3))

	dl4 := round1(2400 + 1800*absSin(sec))
	ul4 := round1(5200 + 2800*absSin(sec+0.6))

	clients := []HotspotClient{
		{
			MAC:             "a4:83:e7:2b:91:0c",
			IP:              "10.42.0.12",
			Hostname:        "Rajith-iPhone",
			Online:          true,
			LastSeen:        now.Unix(),
			SignalDBM:       ptrInt(-46),
			SignalPercent:   dbmToPercent(-46),
			ConnectedSec:    int64(7420 + elapsed),
			InactiveMs:      40,
			DownBytesPerSec: dl1,
			UpBytesPerSec:   ul1,
			DownTotalBytes:  uint64(1840*mb) + uint64(elapsed*1800000),
			UpTotalBytes:    uint64(142*mb) + uint64(elapsed*140000),
			LinkMbps:        72.2,
		},
		{
			MAC:             "3c:22:fb:61:4a:88",
			IP:              "10.42.0.18",
			Hostname:        "MacBook-Pro",
			Online:          true,
			LastSeen:        now.Unix(),
			SignalDBM:       ptrInt(-52),
			SignalPercent:   dbmToPercent(-52),
			ConnectedSec:    int64(14850 + elapsed),
			InactiveMs:      90,
			DownBytesPerSec: dl2,
			UpBytesPerSec:   ul2,
			DownTotalBytes:  uint64(3120*mb) + uint64(elapsed*1100000),
			UpTotalBytes:    uint64(685*mb) + uint64(elapsed*320000),
			LinkMbps:        144.4,
		},
		{
			MAC:             "d0:03:4b:9e:11:7f",
			IP:              "10.42.0.25",
			Hostname:        "LivingRoom-TV",
			Online:          true,
			LastSeen:        now.Unix(),
			SignalDBM:       ptrInt(-63),
			SignalPercent:   dbmToPercent(-63),
			ConnectedSec:    int64(4210 + elapsed),
			InactiveMs:      150,
			DownBytesPerSec: dl3,
			UpBytesPerSec:   ul3,
			DownTotalBytes:  uint64(4650*mb) + uint64(elapsed*1600000),
			UpTotalBytes:    uint64(98*mb) + uint64(elapsed*48000),
			LinkMbps:        65.0,
		},
		{
			MAC:             "24:6f:28:a1:55:e2",
			IP:              "10.42.0.41",
			Hostname:        "ESP32-Sensor",
			Online:          true,
			LastSeen:        now.Unix(),
			SignalDBM:       ptrInt(-73),
			SignalPercent:   dbmToPercent(-73),
			ConnectedSec:    int64(86400 + elapsed),
			InactiveMs:      820,
			DownBytesPerSec: dl4,
			UpBytesPerSec:   ul4,
			DownTotalBytes:  uint64(12*mb) + uint64(elapsed*2000),
			UpTotalBytes:    uint64(28*mb) + uint64(elapsed*4500),
			LinkMbps:        26.0,
		},
	}

	sortHotspotClients(clients)
	var totDlBps, totUlBps float64
	var totDl, totUl uint64
	for _, cl := range clients {
		totDlBps += cl.DownBytesPerSec
		totUlBps += cl.UpBytesPerSec
		totDl += cl.DownTotalBytes
		totUl += cl.UpTotalBytes
	}

	return HotspotStatus{
		Active:         true,
		Interface:      iface,
		SSID:           "PiHome-AP",
		Channel:        "Ch 6 (2437 MHz)",
		IP:             "10.42.0.1",
		TotalClients:   len(clients),
		TotalDownBps:   round1(totDlBps),
		TotalUpBps:     round1(totUlBps),
		TotalDownBytes: totDl,
		TotalUpBytes:   totUl,
		Clients:        clients,
		Mock:           true,
		Timestamp:      now,
	}
}
