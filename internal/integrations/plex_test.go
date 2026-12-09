package integrations

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"pidash/internal/config"
)

func TestPlexLiveIntegrationScanAndThumb(t *testing.T) {
	var scanHits atomic.Int32

	fakePlex := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Plex-Token") != "secret-plex-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"friendlyName":                  "Pi Plex Server",
					"version":                       "1.41.3.9314-abc123",
					"platform":                      "Linux",
					"platformVersion":               "6.6",
					"machineIdentifier":             "plex-machine-1",
					"myPlex":                        true,
					"transcoderActiveVideoSessions": 1,
				},
			})
		case "/status/sessions":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"Metadata": []map[string]any{
						{
							"ratingKey":  "100",
							"type":       "movie",
							"title":      "Oppenheimer",
							"year":       2023,
							"duration":   10800000,
							"viewOffset": 2700000,
							"thumb":      "/library/metadata/100/thumb/1700001",
							"User":       map[string]any{"title": "alice"},
							"Player":     map[string]any{"title": "Apple TV", "platform": "tvOS", "state": "playing", "local": true},
							"Session":    map[string]any{"id": "s1", "bandwidth": 14000, "location": "lan"},
							"Media": []map[string]any{{
								"videoResolution": "4k",
								"videoCodec":      "hevc",
								"audioCodec":      "eac3",
								"Part":            []map[string]any{{"decision": "directplay"}},
							}},
						},
						{
							"ratingKey":        "200",
							"type":             "episode",
							"title":            "Pilot",
							"grandparentTitle": "Breaking Bad",
							"parentIndex":      1,
							"index":            1,
							"duration":         3600000,
							"viewOffset":       1800000,
							"grandparentThumb": "/library/metadata/199/thumb/1700002",
							"User":             map[string]any{"title": "bob"},
							"Player":           map[string]any{"title": "iPhone", "platform": "iOS", "state": "paused", "local": false},
							"Session":          map[string]any{"id": "s2", "bandwidth": 4000, "location": "wan"},
							"Media": []map[string]any{{
								"videoResolution": "720",
								"videoCodec":      "h264",
								"audioCodec":      "aac",
								"Part":            []map[string]any{{"decision": "transcode"}},
							}},
							"TranscodeSession": map[string]any{
								"videoDecision":        "transcode",
								"audioDecision":        "copy",
								"transcodeHwRequested": true,
							},
						},
					},
				},
			})
		case "/library/sections":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"Directory": []map[string]any{
						{"key": "1", "title": "Movies", "type": "movie", "refreshing": false, "scannedAt": 1730000000},
						{"key": "2", "title": "TV Shows", "type": "show", "refreshing": false, "scannedAt": 1730000100},
					},
				},
			})
		case "/library/sections/1/all":
			_ = json.NewEncoder(w).Encode(map[string]any{"MediaContainer": map[string]any{"totalSize": 120}})
		case "/library/sections/2/all":
			if r.URL.Query().Get("type") == "4" {
				_ = json.NewEncoder(w).Encode(map[string]any{"MediaContainer": map[string]any{"totalSize": 450}})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"MediaContainer": map[string]any{"totalSize": 18}})
		case "/library/recentlyAdded":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"Metadata": []map[string]any{{
						"ratingKey":           "501",
						"type":                "movie",
						"title":               "Arrival",
						"year":                2016,
						"addedAt":             1730000200,
						"librarySectionTitle": "Movies",
						"thumb":               "/library/metadata/501/thumb/1700005",
					}},
				},
			})
		case "/library/sections/1/refresh":
			scanHits.Add(1)
			w.WriteHeader(http.StatusOK)
		case "/photo/:/transcode":
			if r.URL.Query().Get("url") != "/library/metadata/100/thumb/1700001" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "image/jpeg")
			_, _ = w.Write([]byte("fake-jpeg"))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer fakePlex.Close()

	t.Setenv("TEST_PLEX_TOK", "secret-plex-token")
	svc := config.ServiceConfig{
		ID:   "plex",
		Name: "Plex Media Server",
		Type: "systemd",
		Unit: "plexmediaserver.service",
		Integration: &config.IntegrationConfig{
			Kind:   "plex",
			URL:    fakePlex.URL,
			APIKey: "$TEST_PLEX_TOK",
		},
	}

	if got := InferKind(svc); got != "plex" {
		t.Fatalf("expected inferred kind plex, got %q", got)
	}

	client := NewClient(false)
	res := client.Fetch(context.Background(), svc, "plex")
	if !res.OK || res.Error != "" {
		t.Fatalf("expected OK plex result, got ok=%v err=%q", res.OK, res.Error)
	}

	srvMap, _ := res.Data["server"].(map[string]any)
	if srvMap["name"] != "Pi Plex Server" || srvMap["version"] != "1.41.3.9314" {
		t.Fatalf("unexpected server map: %+v", srvMap)
	}
	sumMap, _ := res.Data["summary"].(map[string]any)
	if sumMap["active_streams"] != 2 || sumMap["total_bandwidth_kbps"] != 18000 || sumMap["hw_transcode_count"] != 1 {
		t.Fatalf("unexpected summary map: %+v", sumMap)
	}
	counts, _ := res.Data["counts"].(map[string]int)
	if counts["movies"] != 120 || counts["shows"] != 18 || counts["episodes"] != 450 {
		t.Fatalf("unexpected counts: %+v", counts)
	}

	// Scan library
	if err := client.ScanPlexLibrary(context.Background(), svc, "1"); err != nil {
		t.Fatalf("ScanPlexLibrary(1): %v", err)
	}
	if scanHits.Load() != 1 {
		t.Fatalf("expected 1 scan hit, got %d", scanHits.Load())
	}
	if err := client.ScanPlexLibrary(context.Background(), svc, "../bad"); err == nil {
		t.Fatalf("expected invalid section key error")
	}

	// Thumbnail proxy + path traversal protection
	img, ct, err := client.FetchPlexThumb(context.Background(), svc, "/library/metadata/100/thumb/1700001", 200, 300)
	if err != nil || ct != "image/jpeg" || string(img) != "fake-jpeg" {
		t.Fatalf("unexpected thumb result: err=%v ct=%q data=%q", err, ct, string(img))
	}
	for _, bad := range []string{"/etc/passwd", "http://evil.com/x", "/library/../secret", "/library/a?x=1"} {
		if _, _, err := client.FetchPlexThumb(context.Background(), svc, bad, 200, 300); err == nil {
			t.Fatalf("expected FetchPlexThumb to reject %q", bad)
		}
	}
}

func TestPlexMockIntegration(t *testing.T) {
	client := NewClient(true)
	svc := config.ServiceConfig{ID: "plex", Name: "Plex"}
	res := client.Fetch(context.Background(), svc, "plex")
	if !res.OK || !res.Mock || res.Data == nil {
		t.Fatalf("unexpected mock plex result: %+v", res)
	}
	if err := client.ScanPlexLibrary(context.Background(), svc, "1"); err != nil {
		t.Fatalf("mock ScanPlexLibrary: %v", err)
	}
	svg, ct, err := client.FetchPlexThumb(context.Background(), svc, "/library/mock/dune", 200, 300)
	if err != nil || ct != "image/svg+xml" || !strings.Contains(string(svg), "<svg") {
		t.Fatalf("unexpected mock plex thumb: err=%v ct=%q", err, ct)
	}
}

func TestPlexFastSessionRefreshWithCachedMetadata(t *testing.T) {
	var sessionHits atomic.Int32
	var sectionHits atomic.Int32

	fakePlex := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"friendlyName": "Fast Plex",
					"version":      "1.41.3",
				},
			})
		case "/status/sessions":
			n := sessionHits.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"Metadata": []map[string]any{{
						"ratingKey":  "100",
						"type":       "movie",
						"title":      "Live Movie",
						"duration":   100000,
						"viewOffset": int(n) * 1000,
						"User":       map[string]any{"title": "alice"},
						"Player":     map[string]any{"title": "TV", "state": "playing", "local": true},
						"Session":    map[string]any{"id": "s1", "bandwidth": 8000, "location": "lan"},
					}},
				},
			})
		case "/library/sections":
			sectionHits.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"MediaContainer": map[string]any{
					"Directory": []map[string]any{
						{"key": "1", "title": "Movies", "type": "movie", "refreshing": false},
					},
				},
			})
		case "/library/sections/1/all":
			_ = json.NewEncoder(w).Encode(map[string]any{"MediaContainer": map[string]any{"totalSize": 42}})
		case "/library/recentlyAdded":
			_ = json.NewEncoder(w).Encode(map[string]any{"MediaContainer": map[string]any{"Metadata": []map[string]any{}}})
		case "/library/sections/1/refresh":
			w.WriteHeader(http.StatusOK)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer fakePlex.Close()

	svc := config.ServiceConfig{
		ID:   "plex",
		Name: "Plex",
		Type: "systemd",
		Unit: "plexmediaserver.service",
		Integration: &config.IntegrationConfig{
			Kind:   "plex",
			URL:    fakePlex.URL,
			APIKey: "tok",
		},
	}

	client := NewClient(false)
	if client.ttl >= time.Second {
		t.Fatalf("expected live integration cache TTL < 1s for 1s polling, got %v", client.ttl)
	}
	client.ttl = 15 * time.Millisecond

	r1 := client.Fetch(context.Background(), svc, "plex")
	if !r1.OK {
		t.Fatalf("first fetch failed: %+v", r1)
	}
	if sessionHits.Load() != 1 || sectionHits.Load() != 1 {
		t.Fatalf("expected 1 session hit and 1 section hit, got sess=%d sec=%d", sessionHits.Load(), sectionHits.Load())
	}

	time.Sleep(25 * time.Millisecond)

	r2 := client.Fetch(context.Background(), svc, "plex")
	if !r2.OK {
		t.Fatalf("second fetch failed: %+v", r2)
	}
	if sessionHits.Load() != 2 {
		t.Fatalf("expected fresh session hit (2), got %d", sessionHits.Load())
	}
	if sectionHits.Load() != 1 {
		t.Fatalf("expected library sections to remain cached (1), got %d", sectionHits.Load())
	}
	streams2, _ := r2.Data["streams"].([]map[string]any)
	if len(streams2) != 1 || streams2[0]["view_offset_ms"] != int64(2000) {
		t.Fatalf("expected updated view_offset_ms=2000, got %+v", streams2)
	}

	// ScanPlexLibrary invalidates metadata cache too
	if err := client.ScanPlexLibrary(context.Background(), svc, "1"); err != nil {
		t.Fatalf("ScanPlexLibrary: %v", err)
	}
	r3 := client.Fetch(context.Background(), svc, "plex")
	if !r3.OK || sectionHits.Load() != 2 {
		t.Fatalf("expected metadata cache invalidation after scan, ok=%v sec=%d", r3.OK, sectionHits.Load())
	}
}
