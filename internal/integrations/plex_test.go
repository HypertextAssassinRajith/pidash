package integrations

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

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
