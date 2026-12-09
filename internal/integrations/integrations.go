package integrations

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"pidash/internal/config"
)

// Result is a lightweight, unified response envelope for any service integration widget.
type Result struct {
	Kind      string         `json:"kind"`
	ServiceID string         `json:"service_id"`
	OK        bool           `json:"ok"`
	Mock      bool           `json:"mock,omitempty"`
	Error     string         `json:"error,omitempty"`
	LatencyMs int64          `json:"latency_ms,omitempty"`
	Data      map[string]any `json:"data,omitempty"`
	FetchedAt time.Time      `json:"fetched_at"`
}

type cacheEntry struct {
	res       Result
	expiresAt time.Time
}

// Client fetches live service integration metrics with short TTL caching and strict timeouts.
type Client struct {
	mock     bool
	ttl      time.Duration
	slowTTL  time.Duration
	mu       sync.Mutex
	cache    map[string]cacheEntry
	plexMeta map[string]plexMetaEntry
}

// NewClient constructs a lightweight integration proxy client.
func NewClient(mock bool) *Client {
	return &Client{
		mock:     mock,
		ttl:      800 * time.Millisecond,
		slowTTL:  2500 * time.Millisecond,
		cache:    make(map[string]cacheEntry),
		plexMeta: make(map[string]plexMetaEntry),
	}
}

func (c *Client) ttlForKind(kind string) time.Duration {
	switch kind {
	case "filebrowser", "tailscale", "http":
		if c.slowTTL > 0 {
			return c.slowTTL
		}
	}
	return c.ttl
}

// Invalidate clears cached integration responses (e.g. after config reload).
func (c *Client) Invalidate() {
	c.mu.Lock()
	c.cache = make(map[string]cacheEntry)
	c.plexMeta = make(map[string]plexMetaEntry)
	c.mu.Unlock()
}

// InferKind guesses the integration kind from explicit config or service metadata.
func InferKind(svc config.ServiceConfig) string {
	if svc.Integration != nil && svc.Integration.Kind != "" {
		return strings.ToLower(strings.TrimSpace(svc.Integration.Kind))
	}
	hay := strings.ToLower(svc.ID + " " + svc.Name + " " + svc.Icon + " " + svc.Unit)
	switch {
	case strings.Contains(hay, "qbit") || strings.Contains(hay, "torrent"):
		return "qbittorrent"
	case strings.Contains(hay, "jellyfin"):
		return "jellyfin"
	case strings.Contains(hay, "plex"):
		return "plex"
	case strings.Contains(hay, "redis"):
		return "redis"
	case strings.Contains(hay, "pihole"):
		return "pihole"
	case strings.Contains(hay, "tailscale"):
		return "tailscale"
	case strings.Contains(hay, "filebrowser") || strings.Contains(hay, "quantum"):
		return "filebrowser"
	default:
		return "http"
	}
}

// Fetch returns cached or freshly polled integration data for a single service.
func (c *Client) Fetch(ctx context.Context, svc config.ServiceConfig, overrideKind string) Result {
	kind := strings.ToLower(strings.TrimSpace(overrideKind))
	if kind == "" {
		kind = InferKind(svc)
	}
	cacheKey := svc.ID + ":" + kind

	c.mu.Lock()
	if entry, ok := c.cache[cacheKey]; ok && time.Now().Before(entry.expiresAt) {
		c.mu.Unlock()
		return entry.res
	}
	c.mu.Unlock()

	var res Result
	if c.mock {
		res = mockResult(svc, kind)
	} else {
		timeout := 2500 * time.Millisecond
		if kind == "plex" || kind == "tailscale" || kind == "filebrowser" {
			timeout = 4 * time.Second
		}
		fctx, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()
		res = c.fetchLive(fctx, svc, kind)
	}

	c.mu.Lock()
	c.cache[cacheKey] = cacheEntry{
		res:       res,
		expiresAt: time.Now().Add(c.ttlForKind(kind)),
	}
	c.mu.Unlock()
	return res
}

func baseURLForService(svc config.ServiceConfig) string {
	if svc.Integration != nil && svc.Integration.URL != "" {
		return strings.TrimRight(svc.Integration.URL, "/")
	}
	if svc.URL != "" {
		return strings.TrimRight(svc.URL, "/")
	}
	scheme := svc.URLScheme
	if scheme == "" {
		scheme = "http"
	}
	if svc.Port > 0 {
		return fmt.Sprintf("%s://127.0.0.1:%d", scheme, svc.Port)
	}
	return ""
}

func (c *Client) fetchLive(ctx context.Context, svc config.ServiceConfig, kind string) Result {
	start := time.Now()
	res := Result{
		Kind:      kind,
		ServiceID: svc.ID,
		FetchedAt: start,
	}

	var (
		data map[string]any
		err  error
	)

	switch kind {
	case "qbittorrent":
		data, err = fetchQBittorrent(ctx, svc)
	case "jellyfin":
		data, err = fetchJellyfin(ctx, svc)
	case "plex":
		data, err = c.fetchPlex(ctx, svc)
	case "redis":
		data, err = fetchRedis(ctx, svc)
	case "pihole":
		data, err = fetchPihole(ctx, svc)
	case "tailscale":
		data, err = fetchTailscale(ctx, svc)
	case "filebrowser":
		data, err = fetchFileBrowser(ctx, svc)
	default:
		data, err = fetchHTTPProbe(ctx, svc)
	}

	res.LatencyMs = time.Since(start).Milliseconds()
	if err != nil {
		res.OK = false
		res.Error = err.Error()
		return res
	}
	res.OK = true
	res.Data = data
	return res
}

func newHTTPClient() *http.Client {
	jar, _ := cookiejar.New(nil)
	return &http.Client{
		Timeout: 2500 * time.Millisecond,
		Jar:     jar,
	}
}

func fetchQBittorrent(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	base := baseURLForService(svc)
	if base == "" {
		return nil, fmt.Errorf("set a port or integration URL on %s", svc.Name)
	}
	hc := newHTTPClient()

	if svc.Integration != nil && svc.Integration.Username != "" {
		form := url.Values{
			"username": {svc.Integration.Username},
			"password": {svc.Integration.Password},
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/api/v2/auth/login", strings.NewReader(form.Encode()))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		resp, err := hc.Do(req)
		if err != nil {
			return nil, err
		}
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("qBittorrent auth HTTP %d", resp.StatusCode)
		}
	}

	var transfer struct {
		DLInfoSpeed int64  `json:"dl_info_speed"`
		UPInfoSpeed int64  `json:"up_info_speed"`
		DLInfoData  int64  `json:"dl_info_data"`
		UPInfoData  int64  `json:"up_info_data"`
		ConnStatus  string `json:"connection_status"`
	}
	if err := getJSON(ctx, hc, base+"/api/v2/transfer/info", nil, &transfer); err != nil {
		return nil, fmt.Errorf("qBittorrent API: %w (add username/password in service Integration if auth is enabled)", err)
	}

	var rawTorrents []struct {
		Name     string  `json:"name"`
		Progress float64 `json:"progress"`
		DLSpeed  int64   `json:"dlspeed"`
		UPSpeed  int64   `json:"upspeed"`
		State    string  `json:"state"`
		Size     int64   `json:"size"`
	}
	if err := getJSON(ctx, hc, base+"/api/v2/torrents/info?sort=added_on&reverse=true&limit=10", nil, &rawTorrents); err != nil {
		return nil, err
	}

	torrents := make([]map[string]any, 0, len(rawTorrents))
	for _, t := range rawTorrents {
		torrents = append(torrents, map[string]any{
			"name":     t.Name,
			"progress": int(t.Progress*100 + 0.5),
			"dl_speed": t.DLSpeed,
			"up_speed": t.UPSpeed,
			"state":    normalizeQbitState(t.State),
			"size":     t.Size,
		})
	}

	return map[string]any{
		"dl_speed":          transfer.DLInfoSpeed,
		"up_speed":          transfer.UPInfoSpeed,
		"dl_data":           transfer.DLInfoData,
		"up_data":           transfer.UPInfoData,
		"connection_status": transfer.ConnStatus,
		"torrents":          torrents,
	}, nil
}

func normalizeQbitState(st string) string {
	s := strings.ToLower(st)
	switch {
	case strings.Contains(s, "paused") || strings.Contains(s, "stopped"):
		return "PAUSED"
	case strings.Contains(s, "stalleddl") || strings.Contains(s, "stalled"):
		return "STALLED"
	case strings.Contains(s, "dl") || strings.Contains(s, "downloading") || strings.Contains(s, "meta"):
		return "LEECHING"
	case strings.Contains(s, "up") || strings.Contains(s, "seeding"):
		return "SEEDING"
	case strings.Contains(s, "error") || strings.Contains(s, "missing"):
		return "ERROR"
	default:
		return strings.ToUpper(st)
	}
}

func fetchJellyfin(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	base := baseURLForService(svc)
	if base == "" {
		return nil, fmt.Errorf("set a port or integration URL on %s", svc.Name)
	}
	apiKey := ""
	if svc.Integration != nil {
		apiKey = svc.Integration.APIKey
	}
	if apiKey == "" {
		return nil, fmt.Errorf("add a Jellyfin API key in %s → Edit → Integration", svc.Name)
	}

	hc := newHTTPClient()
	headers := map[string]string{"X-Emby-Token": apiKey}

	var sessions []struct {
		UserName       string `json:"UserName"`
		DeviceName     string `json:"DeviceName"`
		NowPlayingItem *struct {
			Name          string `json:"Name"`
			SeriesName    string `json:"SeriesName"`
			Type          string `json:"Type"`
			RunTimeTicks  int64  `json:"RunTimeTicks"`
			MediaStreams  []struct {
				Type   string `json:"Type"`
				Height int    `json:"Height"`
			} `json:"MediaStreams"`
		} `json:"NowPlayingItem"`
		PlayState struct {
			PositionTicks int64  `json:"PositionTicks"`
			IsPaused      bool   `json:"IsPaused"`
			PlayMethod    string `json:"PlayMethod"`
		} `json:"PlayState"`
	}
	if err := getJSON(ctx, hc, base+"/Sessions", headers, &sessions); err != nil {
		return nil, fmt.Errorf("Jellyfin API: %w", err)
	}

	streams := make([]map[string]any, 0, len(sessions))
	for _, s := range sessions {
		if s.NowPlayingItem == nil {
			continue
		}
		item := s.NowPlayingItem
		title := item.Name
		if item.SeriesName != "" {
			title = item.SeriesName + " · " + item.Name
		}
		pct := 0
		if item.RunTimeTicks > 0 && s.PlayState.PositionTicks > 0 {
			pct = int(float64(s.PlayState.PositionTicks) * 100.0 / float64(item.RunTimeTicks))
			if pct > 100 {
				pct = 100
			}
		}
		resLabel := ""
		for _, ms := range item.MediaStreams {
			if ms.Type == "Video" && ms.Height > 0 {
				resLabel = fmt.Sprintf("%dp", ms.Height)
				break
			}
		}
		method := s.PlayState.PlayMethod
		if method == "" {
			method = "DirectPlay"
		}
		streams = append(streams, map[string]any{
			"user":        s.UserName,
			"device":      s.DeviceName,
			"title":       title,
			"media_type":  item.Type,
			"progress":    pct,
			"paused":      s.PlayState.IsPaused,
			"play_method": method,
			"resolution":  resLabel,
		})
	}

	var counts struct {
		MovieCount   int `json:"MovieCount"`
		SeriesCount  int `json:"SeriesCount"`
		EpisodeCount int `json:"EpisodeCount"`
		SongCount    int `json:"SongCount"`
	}
	_ = getJSON(ctx, hc, base+"/Items/Counts", headers, &counts)

	return map[string]any{
		"streams": streams,
		"counts": map[string]int{
			"movies":   counts.MovieCount,
			"series":   counts.SeriesCount,
			"episodes": counts.EpisodeCount,
			"songs":    counts.SongCount,
		},
	}, nil
}

func fetchRedis(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	addr := ""
	if svc.Integration != nil && svc.Integration.URL != "" {
		raw := svc.Integration.URL
		if strings.Contains(raw, "://") {
			if u, err := url.Parse(raw); err == nil && u.Host != "" {
				addr = u.Host
			}
		} else {
			addr = raw
		}
	}
	if addr == "" {
		port := svc.Port
		if port <= 0 {
			port = 6379
		}
		addr = fmt.Sprintf("127.0.0.1:%d", port)
	}

	var d net.Dialer
	conn, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("connect Redis %s: %w", addr, err)
	}
	defer conn.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}

	rw := bufio.NewReadWriter(bufio.NewReader(conn), bufio.NewWriter(conn))
	if svc.Integration != nil && svc.Integration.Password != "" {
		fmt.Fprintf(rw, "AUTH %s\r\n", svc.Integration.Password)
		_ = rw.Flush()
		authLine, err := rw.ReadString('\n')
		if err != nil {
			return nil, err
		}
		if strings.HasPrefix(authLine, "-") {
			return nil, fmt.Errorf("Redis AUTH failed: %s", strings.TrimSpace(authLine))
		}
	}

	_, _ = rw.WriteString("INFO\r\n")
	if err := rw.Flush(); err != nil {
		return nil, err
	}

	header, err := rw.ReadString('\n')
	if err != nil {
		return nil, err
	}
	header = strings.TrimSpace(header)
	if strings.HasPrefix(header, "-") {
		return nil, fmt.Errorf("Redis INFO error: %s", header)
	}
	if !strings.HasPrefix(header, "$") {
		return nil, fmt.Errorf("unexpected Redis response")
	}
	n, err := strconv.Atoi(header[1:])
	if err != nil || n < 0 || n > 1<<20 {
		return nil, fmt.Errorf("invalid Redis INFO payload")
	}
	buf := make([]byte, n)
	if _, err := io.ReadFull(rw, buf); err != nil {
		return nil, err
	}

	kv := make(map[string]string, 64)
	totalKeys := 0
	for _, line := range strings.Split(string(buf), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		kv[k] = v
		if strings.HasPrefix(k, "db") && strings.Contains(v, "keys=") {
			for _, part := range strings.Split(v, ",") {
				if ks, ok := strings.CutPrefix(part, "keys="); ok {
					if cnt, err := strconv.Atoi(ks); err == nil {
						totalKeys += cnt
					}
				}
			}
		}
	}

	clients, _ := strconv.Atoi(kv["connected_clients"])
	hits, _ := strconv.ParseInt(kv["keyspace_hits"], 10, 64)
	misses, _ := strconv.ParseInt(kv["keyspace_misses"], 10, 64)
	hitRate := 0.0
	if hits+misses > 0 {
		hitRate = float64(hits) * 100.0 / float64(hits+misses)
	}
	opsSec, _ := strconv.Atoi(kv["instantaneous_ops_per_sec"])
	uptime, _ := strconv.Atoi(kv["uptime_in_seconds"])

	return map[string]any{
		"version":           kv["redis_version"],
		"connected_clients": clients,
		"used_memory_human": kv["used_memory_human"],
		"total_keys":        totalKeys,
		"hit_rate_percent":  int(hitRate + 0.5),
		"ops_per_sec":       opsSec,
		"uptime_seconds":    uptime,
	}, nil
}

func fetchPihole(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	base := baseURLForService(svc)
	if base == "" {
		base = "http://127.0.0.1:80"
	}
	endpoint := base + "/admin/api.php?summaryRaw"
	if svc.Integration != nil && svc.Integration.APIKey != "" {
		endpoint += "&auth=" + url.QueryEscape(svc.Integration.APIKey)
	}
	hc := newHTTPClient()
	var summary struct {
		QueriesToday      int     `json:"dns_queries_today"`
		AdsBlockedToday   int     `json:"ads_blocked_today"`
		AdsPercentToday   float64 `json:"ads_percentage_today"`
		DomainsOnBlocklist int    `json:"domains_being_blocked"`
	}
	if err := getJSON(ctx, hc, endpoint, nil, &summary); err != nil {
		return nil, fmt.Errorf("Pi-hole API: %w", err)
	}
	return map[string]any{
		"queries_today":       summary.QueriesToday,
		"blocked_today":       summary.AdsBlockedToday,
		"percent_blocked":     summary.AdsPercentToday,
		"domains_on_blocklist": summary.DomainsOnBlocklist,
	}, nil
}

func fetchHTTPProbe(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	base := baseURLForService(svc)
	if base == "" {
		return nil, fmt.Errorf("no port or URL configured for %s", svc.Name)
	}
	hc := newHTTPClient()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base, nil)
	if err != nil {
		return nil, err
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, err
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	resp.Body.Close()
	return map[string]any{
		"url":         base,
		"status_code": resp.StatusCode,
		"reachable":   resp.StatusCode < 500,
	}, nil
}

func getJSON(ctx context.Context, hc *http.Client, targetURL string, headers map[string]string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return err
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := hc.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(dst)
}

func mockResult(svc config.ServiceConfig, kind string) Result {
	now := time.Now()
	res := Result{
		Kind:      kind,
		ServiceID: svc.ID,
		OK:        true,
		Mock:      true,
		LatencyMs: 14,
		FetchedAt: now,
	}

	switch kind {
	case "qbittorrent":
		res.Data = map[string]any{
			"dl_speed":          int64(14200000),
			"up_speed":          int64(2850000),
			"connection_status": "connected",
			"torrents": []map[string]any{
				{"name": "RaspberryPi-OS-arm64-2026.img.xz", "progress": 100, "dl_speed": int64(0), "up_speed": int64(1450000), "state": "SEEDING", "size": int64(1280000000)},
				{"name": "Ubuntu-24.04.2-Server-arm64.iso", "progress": 82, "dl_speed": int64(9800000), "up_speed": int64(920000), "state": "LEECHING", "size": int64(2640000000)},
				{"name": "Debian-13-Trixie-arm64-netinst.iso", "progress": 47, "dl_speed": int64(4400000), "up_speed": int64(480000), "state": "LEECHING", "size": int64(680000000)},
				{"name": "Big.Buck.Bunny.2008.1080p.mkv", "progress": 65, "dl_speed": int64(0), "up_speed": int64(0), "state": "STALLED", "size": int64(940000000)},
				{"name": "Sintel.2010.4K.Remastered.mkv", "progress": 0, "dl_speed": int64(0), "up_speed": int64(0), "state": "PAUSED", "size": int64(3120000000)},
			},
		}
	case "jellyfin":
		res.Data = map[string]any{
			"streams": []map[string]any{
				{"user": "rajith", "device": "Living Room TV", "title": "Big Buck Bunny", "media_type": "Movie", "progress": 64, "paused": false, "play_method": "DirectPlay", "resolution": "1080p"},
				{"user": "mobile", "device": "iPhone", "title": "Severance · S02E05", "media_type": "Episode", "progress": 38, "paused": true, "play_method": "DirectPlay", "resolution": "1080p"},
				{"user": "laptop", "device": "Brave Browser", "title": "Interstellar", "media_type": "Movie", "progress": 21, "paused": false, "play_method": "Transcode", "resolution": "720p"},
			},
			"counts": map[string]int{
				"movies":   84,
				"series":   19,
				"episodes": 412,
				"songs":    1260,
			},
		}
	case "plex":
		res.Data = mockPlexData()
	case "redis":
		res.Data = map[string]any{
			"version":           "7.2.5",
			"connected_clients": 6,
			"used_memory_human": "18.4M",
			"total_keys":        1428,
			"hit_rate_percent":  96,
			"ops_per_sec":       142,
			"uptime_seconds":    184230,
		}
	case "pihole":
		res.Data = map[string]any{
			"queries_today":        12480,
			"blocked_today":        2667,
			"percent_blocked":      21.4,
			"domains_on_blocklist": 148920,
		}
	case "tailscale":
		res.Data = mockTailscaleData()
	case "filebrowser":
		res.Data = mockFileBrowserData()
	default:
		res.Data = map[string]any{
			"url":         baseURLForService(svc),
			"status_code": 200,
			"reachable":   true,
		}
	}
	return res
}
