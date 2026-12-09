package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"pidash/internal/config"
)

// ErrInvalidPlexInput is returned when a Plex section key or thumbnail path is invalid.
var ErrInvalidPlexInput = errors.New("invalid plex input")

const (
	maxPlexJSONBytes      = 4 * 1024 * 1024
	maxPlexThumbBytes     = 2 * 1024 * 1024
	plexMetaCacheTTL      = 30 * time.Second
	plexMetaScanningTTL   = 2 * time.Second
)

type plexMetaEntry struct {
	server     map[string]any
	libraries  []map[string]any
	recent     []map[string]any
	counts     map[string]int
	totalItems int
	webURL     string
	webScheme  string
	webPort    int
	expiresAt  time.Time
}

var (
	mockPlexMu        sync.Mutex
	mockPlexStarted   = time.Now()
	mockPlexScanning  = map[string]time.Time{}
	mockPlexScannedAt = map[string]int64{
		"1": time.Now().Unix() - 42*60,
		"2": time.Now().Unix() - 18*60,
		"3": time.Now().Unix() - 6*3600,
	}
)

// ValidatePlexSectionKey ensures a Plex library section key is either "all" or numeric digits.
func ValidatePlexSectionKey(key string) error {
	key = strings.TrimSpace(key)
	if key == "all" {
		return nil
	}
	if key == "" || len(key) > 16 {
		return fmt.Errorf("%w: invalid library key", ErrInvalidPlexInput)
	}
	for i := 0; i < len(key); i++ {
		if key[i] < '0' || key[i] > '9' {
			return fmt.Errorf("%w: library key must be numeric or 'all'", ErrInvalidPlexInput)
		}
	}
	return nil
}

// ValidatePlexThumbPath ensures a thumbnail path is a safe relative Plex library path
// to prevent SSRF or path traversal through the thumbnail proxy.
func ValidatePlexThumbPath(p string) error {
	if len(p) == 0 || len(p) > 512 {
		return fmt.Errorf("%w: invalid thumbnail path length", ErrInvalidPlexInput)
	}
	if !strings.HasPrefix(p, "/library/") {
		return fmt.Errorf("%w: thumbnail path must start with /library/", ErrInvalidPlexInput)
	}
	if strings.Contains(p, "..") || strings.Contains(p, "//") || strings.ContainsAny(p, "\\?# \t\r\n") {
		return fmt.Errorf("%w: unsafe characters in thumbnail path", ErrInvalidPlexInput)
	}
	for i := 0; i < len(p); i++ {
		if p[i] < 0x20 || p[i] == 0x7f {
			return fmt.Errorf("%w: control character in thumbnail path", ErrInvalidPlexInput)
		}
	}
	return nil
}

func plexBaseURL(svc config.ServiceConfig) string {
	base := baseURLForService(svc)
	if base != "" {
		return base
	}
	return "http://127.0.0.1:32400"
}

func resolvePlexToken(svc config.ServiceConfig) string {
	raw := ""
	if svc.Integration != nil {
		raw = strings.TrimSpace(svc.Integration.APIKey)
	}
	if strings.HasPrefix(raw, "$") && len(raw) > 1 {
		envName := strings.Trim(strings.TrimPrefix(raw, "$"), "{}")
		return strings.TrimSpace(os.Getenv(envName))
	}
	if raw == "" {
		return strings.TrimSpace(os.Getenv("PLEX_TOKEN"))
	}
	return raw
}

func plexHeaders(token string) map[string]string {
	return map[string]string{
		"Accept":                   "application/json",
		"X-Plex-Token":             token,
		"X-Plex-Product":           "PiDash",
		"X-Plex-Client-Identifier": "pidash-home-server",
	}
}

func plexWebMeta(svc config.ServiceConfig, base string) (webURL, scheme string, port int) {
	if svc.URL != "" {
		u := strings.TrimRight(svc.URL, "/")
		if !strings.HasSuffix(u, "/web") {
			u += "/web"
		}
		return u, "", 0
	}
	parsed, err := url.Parse(base)
	if err != nil {
		return "", "http", 32400
	}
	scheme = parsed.Scheme
	if scheme == "" {
		scheme = "http"
	}
	port = 32400
	if p := parsed.Port(); p != "" {
		if n, err := strconv.Atoi(p); err == nil && n > 0 {
			port = n
		}
	} else if svc.Port > 0 {
		port = svc.Port
	} else if scheme == "https" {
		port = 443
	} else {
		port = 80
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "127.0.0.1" || host == "localhost" || host == "::1" {
		return "", scheme, port
	}
	return strings.TrimRight(base, "/") + "/web", scheme, port
}

// ScanPlexLibrary triggers a Plex library refresh for sectionKey ("all" or numeric section ID).
func (c *Client) ScanPlexLibrary(ctx context.Context, svc config.ServiceConfig, sectionKey string) error {
	if err := ValidatePlexSectionKey(sectionKey); err != nil {
		return err
	}
	if c.mock {
		mockPlexMu.Lock()
		defer mockPlexMu.Unlock()
		until := time.Now().Add(6 * time.Second)
		now := time.Now().Unix()
		if sectionKey == "all" {
			for k := range mockPlexScannedAt {
				mockPlexScanning[k] = until
				mockPlexScannedAt[k] = now
			}
		} else {
			if _, ok := mockPlexScannedAt[sectionKey]; !ok {
				return fmt.Errorf("%w: unknown mock library section %q", ErrInvalidPlexInput, sectionKey)
			}
			mockPlexScanning[sectionKey] = until
			mockPlexScannedAt[sectionKey] = now
		}
		c.Invalidate()
		return nil
	}

	token := resolvePlexToken(svc)
	if token == "" {
		return fmt.Errorf("add a Plex Token (X-Plex-Token) in %s → Edit → Integration", svc.Name)
	}
	base := plexBaseURL(svc)
	hc := &http.Client{Timeout: 5 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("%s/library/sections/%s/refresh", base, sectionKey), nil)
	if err != nil {
		return err
	}
	for k, v := range plexHeaders(token) {
		req.Header.Set(k, v)
	}
	resp, err := hc.Do(req)
	if err != nil {
		return fmt.Errorf("Plex scan request failed: %w", err)
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode == http.StatusUnauthorized {
		return fmt.Errorf("Plex unauthorized (check X-Plex-Token)")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("Plex scan returned HTTP %d", resp.StatusCode)
	}
	c.Invalidate()
	return nil
}

// FetchPlexThumb proxies a resized Plex thumbnail without exposing X-Plex-Token to the browser.
func (c *Client) FetchPlexThumb(ctx context.Context, svc config.ServiceConfig, thumbPath string, width, height int) ([]byte, string, error) {
	if err := ValidatePlexThumbPath(thumbPath); err != nil {
		return nil, "", err
	}
	if c.mock {
		return renderMockPlexPoster(thumbPath), "image/svg+xml", nil
	}

	token := resolvePlexToken(svc)
	if token == "" {
		return nil, "", fmt.Errorf("missing X-Plex-Token")
	}
	if width <= 0 || width > 600 {
		width = 240
	}
	if height <= 0 || height > 900 {
		height = 360
	}
	q := url.Values{}
	q.Set("width", strconv.Itoa(width))
	q.Set("height", strconv.Itoa(height))
	q.Set("minSize", "1")
	q.Set("upscale", "1")
	q.Set("url", thumbPath)

	hc := &http.Client{Timeout: 5 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, plexBaseURL(svc)+"/photo/:/transcode?"+q.Encode(), nil)
	if err != nil {
		return nil, "", err
	}
	for k, v := range plexHeaders(token) {
		req.Header.Set(k, v)
	}
	req.Header.Set("Accept", "image/webp,image/jpeg,image/png,*/*")

	resp, err := hc.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("Plex thumbnail HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxPlexThumbBytes))
	if err != nil {
		return nil, "", err
	}
	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = http.DetectContentType(data)
	}
	return data, ct, nil
}

func (c *Client) fetchPlex(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	token := resolvePlexToken(svc)
	if token == "" {
		return nil, fmt.Errorf("add a Plex Token (X-Plex-Token) in %s → Edit → Integration (or set PLEX_TOKEN)", svc.Name)
	}

	base := plexBaseURL(svc)
	hc := &http.Client{Timeout: 3800 * time.Millisecond}
	headers := plexHeaders(token)
	metaKey := svc.ID + "|" + base

	c.mu.Lock()
	cachedMeta, hasMeta := c.plexMeta[metaKey]
	if hasMeta && time.Now().After(cachedMeta.expiresAt) {
		hasMeta = false
	}
	c.mu.Unlock()

	var (
		wg        sync.WaitGroup
		streams   []map[string]any
		sessErr   error
		totalBW   int
		lanBW     int
		wanBW     int
		directCnt int
		copyCnt   int
		transCnt  int
		hwCnt     int

		rootErr   error
		meta      plexMetaEntry
		libs      []map[string]any
		recent    []map[string]any
		movies    int
		shows     int
		episodes  int
		tracks    int
		totalItem int
		anyScan   bool
	)

	// 1. Active sessions — always fetched fresh so live stream progress, bandwidth,
	// and play/pause/transcode changes show up every second.
	wg.Add(1)
	go func() {
		defer wg.Done()
		var raw struct {
			MediaContainer struct {
				Metadata []plexSessionRaw `json:"Metadata"`
			} `json:"MediaContainer"`
		}
		if err := getPlexJSON(ctx, hc, base+"/status/sessions", headers, &raw); err != nil {
			sessErr = err
			return
		}
		streams = make([]map[string]any, 0, len(raw.MediaContainer.Metadata))
		for i, m := range raw.MediaContainer.Metadata {
			sm := mapPlexSession(m, i)
			streams = append(streams, sm)

			bw, _ := sm["bandwidth_kbps"].(int)
			totalBW += bw
			if loc, _ := sm["local"].(bool); loc {
				lanBW += bw
			} else {
				wanBW += bw
			}
			switch sm["stream_decision"] {
			case "transcode":
				transCnt++
				if hw, _ := sm["hw_transcode"].(bool); hw {
					hwCnt++
				}
			case "direct_stream":
				copyCnt++
			default:
				directCnt++
			}
		}
	}()

	if hasMeta {
		meta = cachedMeta
	} else {
		// Slow-changing server identity, libraries, and recently added items are
		// refreshed periodically (or immediately on ScanPlexLibrary / Invalidate).
		wg.Add(3)

		// 2. Server identity
		go func() {
			defer wg.Done()
			var rootRaw struct {
				MediaContainer struct {
					FriendlyName             string    `json:"friendlyName"`
					Version                  string    `json:"version"`
					Platform                 string    `json:"platform"`
					PlatformVersion          string    `json:"platformVersion"`
					MachineIdentifier        string    `json:"machineIdentifier"`
					MyPlex                   plexBool  `json:"myPlex"`
					TranscoderActiveSessions plexInt64 `json:"transcoderActiveVideoSessions"`
				} `json:"MediaContainer"`
			}
			if err := getPlexJSON(ctx, hc, base+"/", headers, &rootRaw); err != nil {
				rootErr = err
				return
			}
			mc := rootRaw.MediaContainer
			serverName := strings.TrimSpace(mc.FriendlyName)
			if serverName == "" {
				serverName = svc.Name
			}
			meta.server = map[string]any{
				"name":                       serverName,
				"version":                    trimPlexVersion(mc.Version),
				"platform":                   mc.Platform,
				"platform_version":           mc.PlatformVersion,
				"machine_id":                 mc.MachineIdentifier,
				"my_plex":                    bool(mc.MyPlex),
				"transcoder_active_sessions": int(mc.TranscoderActiveSessions),
			}
		}()

		// 3. Libraries & counts
		go func() {
			defer wg.Done()
			var raw struct {
				MediaContainer struct {
					Directory []struct {
						Key        string    `json:"key"`
						Title      string    `json:"title"`
						Type       string    `json:"type"`
						Refreshing plexBool  `json:"refreshing"`
						ScannedAt  plexInt64 `json:"scannedAt"`
					} `json:"Directory"`
				} `json:"MediaContainer"`
			}
			if err := getPlexJSON(ctx, hc, base+"/library/sections", headers, &raw); err != nil {
				return
			}
			dirs := raw.MediaContainer.Directory
			libs = make([]map[string]any, len(dirs))
			var lwg sync.WaitGroup
			sem := make(chan struct{}, 4)

			for i, d := range dirs {
				if bool(d.Refreshing) {
					anyScan = true
				}
				entry := map[string]any{
					"key":        d.Key,
					"title":      d.Title,
					"type":       d.Type,
					"count":      0,
					"refreshing": bool(d.Refreshing),
					"scanned_at": int64(d.ScannedAt),
				}
				libs[i] = entry

				lwg.Add(1)
				go func(idx int, key, kind string) {
					defer lwg.Done()
					sem <- struct{}{}
					defer func() { <-sem }()

					cnt := fetchPlexSectionCount(ctx, hc, base, headers, key, "")
					libs[idx]["count"] = cnt
					switch kind {
					case "show":
						eps := fetchPlexSectionCount(ctx, hc, base, headers, key, "4")
						libs[idx]["child_count"] = eps
						libs[idx]["child_label"] = "episodes"
					case "artist":
						tr := fetchPlexSectionCount(ctx, hc, base, headers, key, "10")
						libs[idx]["child_count"] = tr
						libs[idx]["child_label"] = "tracks"
					}
				}(i, d.Key, d.Type)
			}
			lwg.Wait()

			for _, l := range libs {
				cnt, _ := l["count"].(int)
				child, _ := l["child_count"].(int)
				switch l["type"] {
				case "movie":
					movies += cnt
					totalItem += cnt
				case "show":
					shows += cnt
					episodes += child
					if child > 0 {
						totalItem += child
					} else {
						totalItem += cnt
					}
				case "artist":
					tracks += child
					if child > 0 {
						totalItem += child
					} else {
						totalItem += cnt
					}
				default:
					totalItem += cnt
				}
			}
		}()

		// 4. Recently added
		go func() {
			defer wg.Done()
			var raw struct {
				MediaContainer struct {
					Metadata []plexRecentRaw `json:"Metadata"`
				} `json:"MediaContainer"`
			}
			if err := getPlexJSON(ctx, hc, base+"/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=12", headers, &raw); err != nil {
				return
			}
			recent = make([]map[string]any, 0, len(raw.MediaContainer.Metadata))
			for _, m := range raw.MediaContainer.Metadata {
				recent = append(recent, mapPlexRecent(m))
			}
		}()
	}

	wg.Wait()
	if !hasMeta && rootErr != nil {
		return nil, fmt.Errorf("Plex API: %w", rootErr)
	}
	if sessErr != nil {
		return nil, fmt.Errorf("Plex sessions: %w", sessErr)
	}
	if streams == nil {
		streams = []map[string]any{}
	}

	if !hasMeta {
		if libs == nil {
			libs = []map[string]any{}
		}
		if recent == nil {
			recent = []map[string]any{}
		}
		webURL, webScheme, webPort := plexWebMeta(svc, base)
		metaTTL := plexMetaCacheTTL
		if anyScan {
			metaTTL = plexMetaScanningTTL
		}
		meta.libraries = libs
		meta.recent = recent
		meta.counts = map[string]int{
			"movies":   movies,
			"shows":    shows,
			"episodes": episodes,
			"tracks":   tracks,
		}
		meta.totalItems = totalItem
		meta.webURL = webURL
		meta.webScheme = webScheme
		meta.webPort = webPort
		meta.expiresAt = time.Now().Add(metaTTL)

		c.mu.Lock()
		if c.plexMeta == nil {
			c.plexMeta = make(map[string]plexMetaEntry)
		}
		c.plexMeta[metaKey] = meta
		c.mu.Unlock()
	}

	return map[string]any{
		"server":     meta.server,
		"web_url":    meta.webURL,
		"web_scheme": meta.webScheme,
		"web_port":   meta.webPort,
		"summary": map[string]any{
			"active_streams":       len(streams),
			"direct_play_count":    directCnt,
			"direct_stream_count":  copyCnt,
			"transcode_count":      transCnt,
			"hw_transcode_count":   hwCnt,
			"total_bandwidth_kbps": totalBW,
			"lan_bandwidth_kbps":   lanBW,
			"wan_bandwidth_kbps":   wanBW,
			"library_count":        len(meta.libraries),
			"total_items":          meta.totalItems,
		},
		"counts":         meta.counts,
		"streams":        streams,
		"libraries":      meta.libraries,
		"recently_added": meta.recent,
	}, nil
}

func fetchPlexSectionCount(ctx context.Context, hc *http.Client, base string, headers map[string]string, key, mediaType string) int {
	u := fmt.Sprintf("%s/library/sections/%s/all?X-Plex-Container-Start=0&X-Plex-Container-Size=0", base, key)
	if mediaType != "" {
		u += "&type=" + mediaType
	}
	var raw struct {
		MediaContainer struct {
			TotalSize plexInt64 `json:"totalSize"`
			Size      plexInt64 `json:"size"`
		} `json:"MediaContainer"`
	}
	if err := getPlexJSON(ctx, hc, u, headers, &raw); err != nil {
		return 0
	}
	if raw.MediaContainer.TotalSize > 0 {
		return int(raw.MediaContainer.TotalSize)
	}
	return int(raw.MediaContainer.Size)
}

func getPlexJSON(ctx context.Context, hc *http.Client, targetURL string, headers map[string]string, dst any) error {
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
	if resp.StatusCode == http.StatusUnauthorized {
		return fmt.Errorf("unauthorized (check X-Plex-Token)")
	}
	if resp.StatusCode >= 400 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, maxPlexJSONBytes)).Decode(dst)
}

type plexSessionRaw struct {
	RatingKey        string    `json:"ratingKey"`
	Type             string    `json:"type"`
	Title            string    `json:"title"`
	ParentTitle      string    `json:"parentTitle"`
	GrandparentTitle string    `json:"grandparentTitle"`
	ParentIndex      plexInt64 `json:"parentIndex"`
	Index            plexInt64 `json:"index"`
	Year             plexInt64 `json:"year"`
	Duration         plexInt64 `json:"duration"`
	ViewOffset       plexInt64 `json:"viewOffset"`
	Thumb            string    `json:"thumb"`
	ParentThumb      string    `json:"parentThumb"`
	GrandparentThumb string    `json:"grandparentThumb"`
	User             struct {
		Title string `json:"title"`
	} `json:"User"`
	Player struct {
		Title    string   `json:"title"`
		Device   string   `json:"device"`
		Platform string   `json:"platform"`
		Product  string   `json:"product"`
		State    string   `json:"state"`
		Local    plexBool `json:"local"`
	} `json:"Player"`
	Session struct {
		ID        string    `json:"id"`
		Bandwidth plexInt64 `json:"bandwidth"`
		Location  string    `json:"location"`
	} `json:"Session"`
	Media []struct {
		VideoResolution string    `json:"videoResolution"`
		Bitrate         plexInt64 `json:"bitrate"`
		VideoCodec      string    `json:"videoCodec"`
		AudioCodec      string    `json:"audioCodec"`
		Container       string    `json:"container"`
		Part            []struct {
			Decision string `json:"decision"`
		} `json:"Part"`
	} `json:"Media"`
	TranscodeSession *struct {
		VideoDecision           string   `json:"videoDecision"`
		AudioDecision           string   `json:"audioDecision"`
		TranscodeHwRequested    plexBool `json:"transcodeHwRequested"`
		TranscodeHwFullPipeline plexBool `json:"transcodeHwFullPipeline"`
	} `json:"TranscodeSession"`
}

func mapPlexSession(m plexSessionRaw, idx int) map[string]any {
	title, sub, thumb := formatPlexLabels(
		m.Type, m.Title, m.ParentTitle, m.GrandparentTitle,
		int(m.ParentIndex), int(m.Index), int(m.Year),
		m.Thumb, m.ParentThumb, m.GrandparentThumb,
	)
	user := strings.TrimSpace(m.User.Title)
	if user == "" {
		user = "User"
	}
	device := strings.TrimSpace(m.Player.Title)
	if device == "" {
		device = strings.TrimSpace(m.Player.Product)
	}
	if device == "" {
		device = strings.TrimSpace(m.Player.Device)
	}
	if device == "" {
		device = "Plex Client"
	}
	state := strings.ToLower(strings.TrimSpace(m.Player.State))
	if state == "" {
		state = "playing"
	}
	loc := strings.ToLower(strings.TrimSpace(m.Session.Location))
	local := bool(m.Player.Local) || loc == "lan"
	if loc == "" {
		if local {
			loc = "lan"
		} else {
			loc = "wan"
		}
	}

	bw := int(m.Session.Bandwidth)
	decision := "direct_play"
	resLabel := ""
	vCodec := ""
	aCodec := ""
	if len(m.Media) > 0 {
		med := m.Media[0]
		resLabel = normalizePlexRes(med.VideoResolution)
		vCodec = strings.ToUpper(med.VideoCodec)
		aCodec = strings.ToUpper(med.AudioCodec)
		if bw <= 0 && med.Bitrate > 0 {
			bw = int(med.Bitrate)
		}
		if len(med.Part) > 0 {
			switch strings.ToLower(med.Part[0].Decision) {
			case "transcode":
				decision = "transcode"
			case "copy":
				decision = "direct_stream"
			}
		}
	}
	hw := false
	if m.TranscodeSession != nil {
		vd := strings.ToLower(m.TranscodeSession.VideoDecision)
		ad := strings.ToLower(m.TranscodeSession.AudioDecision)
		if vd == "transcode" || ad == "transcode" {
			decision = "transcode"
		} else if vd == "copy" || ad == "copy" {
			decision = "direct_stream"
		}
		hw = bool(m.TranscodeSession.TranscodeHwRequested) || bool(m.TranscodeSession.TranscodeHwFullPipeline)
	}

	pct := 0
	if m.Duration > 0 && m.ViewOffset > 0 {
		pct = int(float64(m.ViewOffset)*100.0/float64(m.Duration) + 0.5)
		if pct > 100 {
			pct = 100
		}
	}
	id := m.Session.ID
	if id == "" {
		id = fmt.Sprintf("%s-%d", m.RatingKey, idx)
	}
	if ValidatePlexThumbPath(thumb) != nil {
		thumb = ""
	}
	return map[string]any{
		"id":              id,
		"rating_key":      m.RatingKey,
		"type":            m.Type,
		"title":           title,
		"subtitle":        sub,
		"year":            int(m.Year),
		"thumb_path":      thumb,
		"user":            user,
		"device":          device,
		"platform":        m.Player.Platform,
		"state":           state,
		"paused":          state == "paused",
		"local":           local,
		"location":        loc,
		"bandwidth_kbps":  bw,
		"stream_decision": decision,
		"hw_transcode":    hw,
		"resolution":      resLabel,
		"video_codec":     vCodec,
		"audio_codec":     aCodec,
		"duration_ms":     int64(m.Duration),
		"view_offset_ms":  int64(m.ViewOffset),
		"progress":        pct,
	}
}

type plexRecentRaw struct {
	RatingKey           string    `json:"ratingKey"`
	Type                string    `json:"type"`
	Title               string    `json:"title"`
	ParentTitle         string    `json:"parentTitle"`
	GrandparentTitle    string    `json:"grandparentTitle"`
	ParentIndex         plexInt64 `json:"parentIndex"`
	Index               plexInt64 `json:"index"`
	Year                plexInt64 `json:"year"`
	AddedAt             plexInt64 `json:"addedAt"`
	LibrarySectionTitle string    `json:"librarySectionTitle"`
	Thumb               string    `json:"thumb"`
	ParentThumb         string    `json:"parentThumb"`
	GrandparentThumb    string    `json:"grandparentThumb"`
	LeafCount           plexInt64 `json:"leafCount"`
}

func mapPlexRecent(m plexRecentRaw) map[string]any {
	title, sub, thumb := formatPlexLabels(
		m.Type, m.Title, m.ParentTitle, m.GrandparentTitle,
		int(m.ParentIndex), int(m.Index), int(m.Year),
		m.Thumb, m.ParentThumb, m.GrandparentThumb,
	)
	if m.Type == "season" {
		if m.ParentTitle != "" {
			title = m.ParentTitle
			sub = m.Title
		}
		if m.LeafCount > 0 {
			if sub != "" {
				sub = fmt.Sprintf("%s · %d eps", sub, int(m.LeafCount))
			} else {
				sub = fmt.Sprintf("%d episodes", int(m.LeafCount))
			}
		}
		if m.ParentThumb != "" {
			thumb = m.ParentThumb
		}
	}
	if ValidatePlexThumbPath(thumb) != nil {
		thumb = ""
	}
	return map[string]any{
		"rating_key": m.RatingKey,
		"type":       m.Type,
		"title":      title,
		"subtitle":   sub,
		"year":       int(m.Year),
		"library":    m.LibrarySectionTitle,
		"thumb_path": thumb,
		"added_at":   int64(m.AddedAt),
	}
}

func formatPlexLabels(kind, title, parent, grandparent string, parentIdx, idx, year int, thumb, parentThumb, gpThumb string) (outTitle, outSub, outThumb string) {
	outThumb = thumb
	switch kind {
	case "episode":
		outTitle = grandparent
		if outTitle == "" {
			outTitle = title
		}
		code := ""
		if parentIdx > 0 && idx > 0 {
			code = fmt.Sprintf("S%02dE%02d", parentIdx, idx)
		} else if idx > 0 {
			code = fmt.Sprintf("E%02d", idx)
		}
		if code != "" && title != "" {
			outSub = code + " · " + title
		} else if code != "" {
			outSub = code
		} else {
			outSub = title
		}
		if gpThumb != "" {
			outThumb = gpThumb
		} else if parentThumb != "" {
			outThumb = parentThumb
		}
	case "track":
		outTitle = title
		if grandparent != "" && parent != "" {
			outSub = grandparent + " · " + parent
		} else if grandparent != "" {
			outSub = grandparent
		} else {
			outSub = parent
		}
		if parentThumb != "" {
			outThumb = parentThumb
		} else if gpThumb != "" {
			outThumb = gpThumb
		}
	case "album":
		outTitle = title
		outSub = parent
		if year > 0 && outSub != "" {
			outSub = fmt.Sprintf("%s (%d)", outSub, year)
		} else if year > 0 {
			outSub = strconv.Itoa(year)
		}
	default:
		outTitle = title
		if year > 0 {
			outSub = strconv.Itoa(year)
		}
	}
	return outTitle, outSub, outThumb
}

func normalizePlexRes(res string) string {
	switch strings.ToLower(strings.TrimSpace(res)) {
	case "":
		return ""
	case "4k", "2160", "2160p":
		return "4K"
	case "1080", "1080p":
		return "1080p"
	case "720", "720p":
		return "720p"
	case "480", "480p", "sd":
		return "480p"
	default:
		r := strings.TrimSpace(res)
		if len(r) > 0 && r[len(r)-1] >= '0' && r[len(r)-1] <= '9' {
			return r + "p"
		}
		return strings.ToUpper(r)
	}
}

func trimPlexVersion(v string) string {
	v = strings.TrimSpace(v)
	if idx := strings.IndexByte(v, '-'); idx > 0 {
		return v[:idx]
	}
	return v
}

func mockPlexData() map[string]any {
	now := time.Now()
	elapsedMs := time.Since(mockPlexStarted).Milliseconds()

	dur1 := int64(166 * 60 * 1000)
	off1 := (int64(54*60*1000) + elapsedMs) % dur1
	pct1 := int(float64(off1)*100.0/float64(dur1) + 0.5)

	dur2 := int64(52 * 60 * 1000)
	off2 := (int64(19*60*1000) + elapsedMs) % dur2
	pct2 := int(float64(off2)*100.0/float64(dur2) + 0.5)

	streams := []map[string]any{
		{
			"id":              "mock-plex-1",
			"rating_key":      "101",
			"type":            "movie",
			"title":           "Dune: Part Two",
			"subtitle":        "2024",
			"year":            2024,
			"thumb_path":      "/library/mock/dune",
			"user":            "alex",
			"device":          "Living Room Apple TV",
			"platform":        "tvOS",
			"state":           "playing",
			"paused":          false,
			"local":           true,
			"location":        "lan",
			"bandwidth_kbps":  12400,
			"stream_decision": "direct_play",
			"hw_transcode":    false,
			"resolution":      "1080p",
			"video_codec":     "HEVC",
			"audio_codec":     "EAC3",
			"duration_ms":     dur1,
			"view_offset_ms":  off1,
			"progress":        pct1,
		},
		{
			"id":              "mock-plex-2",
			"rating_key":      "204",
			"type":            "episode",
			"title":           "Severance",
			"subtitle":        "S02E04 · Woe's Hollow",
			"year":            2025,
			"thumb_path":      "/library/mock/severance",
			"user":            "maya",
			"device":          "iPhone 16",
			"platform":        "iOS",
			"state":           "playing",
			"paused":          false,
			"local":           false,
			"location":        "wan",
			"bandwidth_kbps":  4200,
			"stream_decision": "transcode",
			"hw_transcode":    true,
			"resolution":      "720p",
			"video_codec":     "H264",
			"audio_codec":     "AAC",
			"duration_ms":     dur2,
			"view_offset_ms":  off2,
			"progress":        pct2,
		},
	}

	mockPlexMu.Lock()
	isRefreshing := func(key string) bool {
		until, ok := mockPlexScanning[key]
		if !ok {
			return false
		}
		if now.After(until) {
			delete(mockPlexScanning, key)
			return false
		}
		return true
	}
	libs := []map[string]any{
		{"key": "1", "title": "Movies", "type": "movie", "count": 248, "refreshing": isRefreshing("1"), "scanned_at": mockPlexScannedAt["1"]},
		{"key": "2", "title": "TV Shows", "type": "show", "count": 34, "child_count": 1142, "child_label": "episodes", "refreshing": isRefreshing("2"), "scanned_at": mockPlexScannedAt["2"]},
		{"key": "3", "title": "Music", "type": "artist", "count": 68, "child_count": 912, "child_label": "tracks", "refreshing": isRefreshing("3"), "scanned_at": mockPlexScannedAt["3"]},
	}
	mockPlexMu.Unlock()

	nowUnix := now.Unix()
	recent := []map[string]any{
		{"rating_key": "301", "type": "movie", "title": "Interstellar", "subtitle": "2014", "year": 2014, "library": "Movies", "thumb_path": "/library/mock/interstellar", "added_at": nowUnix - 35*60},
		{"rating_key": "302", "type": "episode", "title": "Andor", "subtitle": "S02E06 · What a Festive Evening", "year": 2025, "library": "TV Shows", "thumb_path": "/library/mock/andor", "added_at": nowUnix - 3*3600},
		{"rating_key": "303", "type": "movie", "title": "Blade Runner 2049", "subtitle": "2017", "year": 2017, "library": "Movies", "thumb_path": "/library/mock/bladerunner", "added_at": nowUnix - 11*3600},
		{"rating_key": "304", "type": "episode", "title": "Silo", "subtitle": "S02E10 · Into the Fire", "year": 2025, "library": "TV Shows", "thumb_path": "/library/mock/silo", "added_at": nowUnix - 26*3600},
		{"rating_key": "305", "type": "album", "title": "Random Access Memories", "subtitle": "Daft Punk (2013)", "year": 2013, "library": "Music", "thumb_path": "/library/mock/ram", "added_at": nowUnix - 48*3600},
		{"rating_key": "306", "type": "movie", "title": "The Martian", "subtitle": "2015", "year": 2015, "library": "Movies", "thumb_path": "/library/mock/martian", "added_at": nowUnix - 74*3600},
	}

	return map[string]any{
		"server": map[string]any{
			"name":                       "Pi Home Plex",
			"version":                    "1.41.3.9314",
			"platform":                   "Linux",
			"platform_version":           "Debian 13 (arm64)",
			"machine_id":                 "mock-pi-plex-01",
			"my_plex":                    true,
			"transcoder_active_sessions": 1,
		},
		"web_scheme": "http",
		"web_port":   32400,
		"summary": map[string]any{
			"active_streams":       2,
			"direct_play_count":    1,
			"direct_stream_count":  0,
			"transcode_count":      1,
			"hw_transcode_count":   1,
			"total_bandwidth_kbps": 16600,
			"lan_bandwidth_kbps":   12400,
			"wan_bandwidth_kbps":   4200,
			"library_count":        3,
			"total_items":          2302,
		},
		"counts": map[string]int{
			"movies":   248,
			"shows":    34,
			"episodes": 1142,
			"tracks":   912,
		},
		"streams":        streams,
		"libraries":      libs,
		"recently_added": recent,
	}
}

var mockPlexPosters = map[string][4]string{
	"/library/mock/dune":         {"#c97b2c", "#2d1a0a", "DUNE", "PART TWO"},
	"/library/mock/severance":    {"#1f6f78", "#0b1e24", "SEVERANCE", "SEASON 2"},
	"/library/mock/interstellar": {"#27496d", "#0c1424", "INTER", "STELLAR"},
	"/library/mock/andor":        {"#8b3a2b", "#1e1210", "ANDOR", "SERIES"},
	"/library/mock/bladerunner":  {"#d46a2e", "#1d1324", "BLADE", "RUNNER"},
	"/library/mock/silo":         {"#5c6b73", "#1b2126", "SILO", "SEASON 2"},
	"/library/mock/ram":          {"#a67c2e", "#161616", "DAFT", "PUNK"},
	"/library/mock/martian":      {"#b54524", "#24110b", "THE", "MARTIAN"},
}

func renderMockPlexPoster(thumbPath string) []byte {
	spec, ok := mockPlexPosters[thumbPath]
	if !ok {
		spec = [4]string{"#e5a00d", "#1c1c1c", "PLEX", "MEDIA"}
	}
	svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%%" stop-color="%s"/>
      <stop offset="100%%" stop-color="%s"/>
    </linearGradient>
  </defs>
  <rect width="200" height="300" fill="url(#g)"/>
  <circle cx="165" cy="48" r="56" fill="#ffffff" fill-opacity="0.08"/>
  <circle cx="35" cy="255" r="70" fill="#000000" fill-opacity="0.22"/>
  <path d="M84 96 L124 128 L84 160 L98 128 Z" fill="#ffffff" fill-opacity="0.28"/>
  <text x="100" y="218" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="800" letter-spacing="2" fill="#ffffff">%s</text>
  <text x="100" y="244" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="600" letter-spacing="2" fill="#ffffff" fill-opacity="0.78">%s</text>
</svg>`, spec[0], spec[1], spec[2], spec[3])
	return []byte(svg)
}

type plexInt64 int64

func (f *plexInt64) UnmarshalJSON(b []byte) error {
	s := strings.TrimSpace(string(b))
	if s == "" || s == "null" {
		*f = 0
		return nil
	}
	if len(s) >= 2 && s[0] == '"' && s[len(s)-1] == '"' {
		s = strings.Trim(s, `"`)
	}
	if n, err := strconv.ParseInt(s, 10, 64); err == nil {
		*f = plexInt64(n)
		return nil
	}
	if fl, err := strconv.ParseFloat(s, 64); err == nil {
		*f = plexInt64(int64(fl))
	}
	return nil
}

type plexBool bool

func (f *plexBool) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.ToLower(strings.TrimSpace(string(b))), `"`)
	*f = (s == "true" || s == "1" || s == "yes")
	return nil
}
