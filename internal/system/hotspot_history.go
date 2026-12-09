package system

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ErrInvalidRange is returned when a caller specifies an invalid hotspot history time range.
var ErrInvalidRange = errors.New("invalid history time range")

const (
	fineBucketSec      = 5 * 60           // 5-minute buckets for accurate 1h / 1d queries
	hourBucketSec      = 60 * 60          // 1-hour buckets for 7d / 30d / custom queries
	fineRetention      = 48 * time.Hour   // keep 48h of 5-minute buckets
	hourRetention      = 90 * 24 * time.Hour // keep 90 days of hourly buckets
	historyFlushPeriod = 2 * time.Minute  // limit SD card writes on Raspberry Pi
)

type usageBucket struct {
	TS int64  `json:"t"` // bucket start unix timestamp (UTC)
	DL uint64 `json:"d"` // client download bytes (AP TX)
	UL uint64 `json:"u"` // client upload bytes (AP RX)
}

type deviceHistory struct {
	MAC       string        `json:"mac"`
	Hostname  string        `json:"hostname,omitempty"`
	IP        string        `json:"ip,omitempty"`
	LastSeen  int64         `json:"last_seen"`
	Fine      []usageBucket `json:"fine,omitempty"`   // 5-minute buckets (up to 48h)
	Hourly    []usageBucket `json:"hourly,omitempty"` // 1-hour buckets (up to 90d)
}

type hotspotHistoryFile struct {
	Version int                       `json:"version"`
	Devices map[string]*deviceHistory `json:"devices"`
}

// HotspotQuery specifies the interface and optional historical window to aggregate.
type HotspotQuery struct {
	Interface string
	Range     string    // "", "live", "1h", "1d", "7d", "30d", "custom"
	From      time.Time // used when Range == "custom"
	To        time.Time // used when Range == "custom"
}

type hotspotHistoryStore struct {
	mu        sync.Mutex
	filePath  string
	devices   map[string]*deviceHistory
	dirty     bool
	lastFlush time.Time
}

func newHotspotHistoryStore(filePath string, mock bool) *hotspotHistoryStore {
	s := &hotspotHistoryStore{
		filePath:  strings.TrimSpace(filePath),
		devices:   make(map[string]*deviceHistory),
		lastFlush: time.Now(),
	}
	if mock {
		s.seedMockHistory(time.Now())
		return s
	}
	if s.filePath != "" {
		s.loadFromDisk()
	}
	return s
}

func (s *hotspotHistoryStore) loadFromDisk() {
	data, err := os.ReadFile(s.filePath)
	if err != nil {
		return
	}
	var parsed hotspotHistoryFile
	if err := json.Unmarshal(data, &parsed); err != nil || parsed.Devices == nil {
		return
	}
	s.devices = parsed.Devices
	s.pruneLocked(time.Now())
}

func (s *hotspotHistoryStore) Record(now time.Time, mac, hostname, ip string, dlDelta, ulDelta uint64) {
	mac = strings.ToLower(strings.TrimSpace(mac))
	if mac == "" {
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	dev, ok := s.devices[mac]
	if !ok {
		dev = &deviceHistory{MAC: mac}
		s.devices[mac] = dev
	}
	if hostname != "" && hostname != "*" && hostname != ip {
		dev.Hostname = hostname
	} else if dev.Hostname == "" && hostname != "" && hostname != "*" {
		dev.Hostname = hostname
	}
	if ip != "" {
		dev.IP = ip
	}
	dev.LastSeen = now.Unix()

	if dlDelta > 0 || ulDelta > 0 {
		fineTS := (now.Unix() / fineBucketSec) * fineBucketSec
		hourTS := (now.Unix() / hourBucketSec) * hourBucketSec
		dev.Fine = addBucketUsage(dev.Fine, fineTS, dlDelta, ulDelta)
		dev.Hourly = addBucketUsage(dev.Hourly, hourTS, dlDelta, ulDelta)
		s.dirty = true
	}

	if s.dirty && s.filePath != "" && now.Sub(s.lastFlush) >= historyFlushPeriod {
		s.pruneLocked(now)
		_ = s.flushLocked()
		s.lastFlush = now
		s.dirty = false
	}
}

func (s *hotspotHistoryStore) Flush() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.dirty || s.filePath == "" {
		return nil
	}
	s.pruneLocked(time.Now())
	if err := s.flushLocked(); err != nil {
		return err
	}
	s.dirty = false
	s.lastFlush = time.Now()
	return nil
}

func (s *hotspotHistoryStore) flushLocked() error {
	payload := hotspotHistoryFile{
		Version: 1,
		Devices: s.devices,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	dir := filepath.Dir(s.filePath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".pidash-hotspot-history-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpPath)
		}
	}()
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpPath, s.filePath); err != nil {
		return err
	}
	cleanup = false
	return nil
}

func (s *hotspotHistoryStore) pruneLocked(now time.Time) {
	fineCut := now.Add(-fineRetention).Unix()
	hourCut := now.Add(-hourRetention).Unix()
	for mac, dev := range s.devices {
		dev.Fine = pruneBuckets(dev.Fine, fineCut)
		dev.Hourly = pruneBuckets(dev.Hourly, hourCut)
		if len(dev.Fine) == 0 && len(dev.Hourly) == 0 && dev.LastSeen < hourCut {
			delete(s.devices, mac)
		}
	}
}

type periodUsage struct {
	MAC      string
	Hostname string
	IP       string
	LastSeen int64
	DLBytes  uint64
	ULBytes  uint64
}

func (s *hotspotHistoryStore) QueryRange(from, to time.Time) map[string]periodUsage {
	s.mu.Lock()
	defer s.mu.Unlock()

	fromUnix := from.Unix()
	toUnix := to.Unix()
	now := time.Now()
	// Use fine 5-minute buckets when the entire window falls within fineRetention.
	useFine := from.After(now.Add(-fineRetention + time.Minute))

	out := make(map[string]periodUsage, len(s.devices))
	for mac, dev := range s.devices {
		var dl, ul uint64
		if useFine {
			for _, b := range dev.Fine {
				if b.TS+fineBucketSec >= fromUnix && b.TS <= toUnix {
					dl += b.DL
					ul += b.UL
				}
			}
		} else {
			for _, b := range dev.Hourly {
				if b.TS+hourBucketSec >= fromUnix && b.TS <= toUnix {
					dl += b.DL
					ul += b.UL
				}
			}
		}
		if dl > 0 || ul > 0 || (dev.LastSeen >= fromUnix && dev.LastSeen <= toUnix) {
			out[mac] = periodUsage{
				MAC:      mac,
				Hostname: dev.Hostname,
				IP:       dev.IP,
				LastSeen: dev.LastSeen,
				DLBytes:  dl,
				ULBytes:  ul,
			}
		}
	}
	return out
}

func addBucketUsage(buckets []usageBucket, ts int64, dl, ul uint64) []usageBucket {
	n := len(buckets)
	if n > 0 && buckets[n-1].TS == ts {
		buckets[n-1].DL += dl
		buckets[n-1].UL += ul
		return buckets
	}
	if n == 0 || buckets[n-1].TS < ts {
		return append(buckets, usageBucket{TS: ts, DL: dl, UL: ul})
	}
	// Rare out-of-order timestamp (e.g. NTP clock jump on Pi boot).
	for i := range buckets {
		if buckets[i].TS == ts {
			buckets[i].DL += dl
			buckets[i].UL += ul
			return buckets
		}
	}
	buckets = append(buckets, usageBucket{TS: ts, DL: dl, UL: ul})
	sort.Slice(buckets, func(i, j int) bool { return buckets[i].TS < buckets[j].TS })
	return buckets
}

func pruneBuckets(buckets []usageBucket, cutoff int64) []usageBucket {
	idx := 0
	for idx < len(buckets) && buckets[idx].TS < cutoff {
		idx++
	}
	if idx == 0 {
		return buckets
	}
	if idx >= len(buckets) {
		return nil
	}
	kept := make([]usageBucket, len(buckets)-idx)
	copy(kept, buckets[idx:])
	return kept
}

// ParseHotspotRange resolves a named range ("live", "1h", "1d", "7d", "30d", "custom")
// and optional custom from/to strings into normalized bounds.
func ParseHotspotRange(rawRange, rawFrom, rawTo string, now time.Time) (normRange string, from, to time.Time, err error) {
	r := strings.ToLower(strings.TrimSpace(rawRange))
	switch r {
	case "", "live":
		return "live", time.Time{}, time.Time{}, nil
	case "1h", "1hour":
		return "1h", now.Add(-1 * time.Hour), now, nil
	case "1d", "24h", "1day":
		return "1d", now.Add(-24 * time.Hour), now, nil
	case "7d", "7day", "7days", "1w":
		return "7d", now.Add(-7 * 24 * time.Hour), now, nil
	case "30d", "30day", "30days", "1m":
		return "30d", now.Add(-30 * 24 * time.Hour), now, nil
	case "custom":
		from, err = parseFlexibleTime(rawFrom, false)
		if err != nil {
			return "", time.Time{}, time.Time{}, fmt.Errorf("%w: invalid 'from' time", ErrInvalidRange)
		}
		if strings.TrimSpace(rawTo) == "" {
			to = now
		} else {
			to, err = parseFlexibleTime(rawTo, true)
			if err != nil {
				return "", time.Time{}, time.Time{}, fmt.Errorf("%w: invalid 'to' time", ErrInvalidRange)
			}
		}
		if !to.After(from) {
			return "", time.Time{}, time.Time{}, fmt.Errorf("%w: 'to' must be after 'from'", ErrInvalidRange)
		}
		return "custom", from, to, nil
	default:
		return "", time.Time{}, time.Time{}, fmt.Errorf("%w: unsupported range %q", ErrInvalidRange, rawRange)
	}
}

func parseFlexibleTime(raw string, endOfDay bool) (time.Time, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, errors.New("empty time")
	}
	if unix, err := strconv.ParseInt(raw, 10, 64); err == nil && unix > 0 {
		return time.Unix(unix, 0), nil
	}
	layouts := []string{
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02 15:04:05",
		"2006-01-02 15:04",
	}
	for _, layout := range layouts {
		if t, err := time.ParseInLocation(layout, raw, time.Local); err == nil {
			return t, nil
		}
	}
	if t, err := time.ParseInLocation("2006-01-02", raw, time.Local); err == nil {
		if endOfDay {
			return t.Add(24*time.Hour - time.Second), nil
		}
		return t, nil
	}
	return time.Time{}, fmt.Errorf("cannot parse time %q", raw)
}

func (s *hotspotHistoryStore) seedMockHistory(now time.Time) {
	type mockDevSpec struct {
		mac       string
		host      string
		ip        string
		dlPerHour uint64
		ulPerHour uint64
		offline   time.Duration // 0 if online now
	}
	specs := []mockDevSpec{
		{"a4:83:e7:2b:91:0c", "Rajith-iPhone", "10.42.0.12", 165 * mb, 18 * mb, 0},
		{"3c:22:fb:61:4a:88", "MacBook-Pro", "10.42.0.18", 240 * mb, 54 * mb, 0},
		{"d0:03:4b:9e:11:7f", "LivingRoom-TV", "10.42.0.25", 390 * mb, 12 * mb, 0},
		{"24:6f:28:a1:55:e2", "ESP32-Sensor", "10.42.0.41", 2 * mb, 5 * mb, 0},
		{"88:66:5a:12:4c:90", "iPad-Air", "10.42.0.33", 120 * mb, 14 * mb, 3 * time.Hour},
		{"c0:ee:fb:77:01:2a", "Guest-Android", "10.42.0.49", 85 * mb, 11 * mb, 28 * time.Hour},
	}

	hourEnd := (now.Unix() / hourBucketSec) * hourBucketSec
	fineEnd := (now.Unix() / fineBucketSec) * fineBucketSec

	for idx, sp := range specs {
		lastSeen := now.Add(-sp.offline)
		dev := &deviceHistory{
			MAC:      sp.mac,
			Hostname: sp.host,
			IP:       sp.ip,
			LastSeen: lastSeen.Unix(),
		}

		// Populate 35 days of sparse hourly buckets
		for h := 35 * 24; h >= 0; h-- {
			ts := hourEnd - int64(h*hourBucketSec)
			if ts > lastSeen.Unix() {
				continue
			}
			// Simulate realistic active hours of day
			hourOfDay := (ts / 3600) % 24
			if sp.host != "ESP32-Sensor" && hourOfDay >= 1 && hourOfDay <= 6 {
				continue
			}
			wave := 0.55 + 0.9*absSin(float64(h+idx*5)/11.0)
			dl := uint64(float64(sp.dlPerHour) * wave)
			ul := uint64(float64(sp.ulPerHour) * wave)
			dev.Hourly = append(dev.Hourly, usageBucket{TS: ts, DL: dl, UL: ul})
		}

		// Populate last 36 hours of 5-minute buckets
		for f := 36 * 12; f >= 0; f-- {
			ts := fineEnd - int64(f*fineBucketSec)
			if ts > lastSeen.Unix() {
				continue
			}
			wave := 0.5 + 0.9*absSin(float64(f+idx*3)/9.0)
			dl := uint64(float64(sp.dlPerHour/12) * wave)
			ul := uint64(float64(sp.ulPerHour/12) * wave)
			dev.Fine = append(dev.Fine, usageBucket{TS: ts, DL: dl, UL: ul})
		}

		s.devices[sp.mac] = dev
	}
}
