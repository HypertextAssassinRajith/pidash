package integrations

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"pidash/internal/config"
)

func TestFileBrowserQuantumLiveTokenAndSearch(t *testing.T) {
	fakeFB := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"status":"ok"}`))
			return
		}
		if r.Header.Get("Authorization") != "Bearer fbq-secret-tok" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/sources":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{
					"name":        "MainStorage",
					"path":        "/srv/files",
					"status":      "ready",
					"used":        10737418240,
					"total":       32212254720,
					"numFiles":    1250,
					"numDirs":     84,
					"lastIndexed": time.Now().Unix(),
				},
			})
		case "/api/shares":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{
					"hash":           "abc123XY",
					"path":           "/Photos/Trip",
					"source":         "MainStorage",
					"shareType":      "normal",
					"expire":         time.Now().Add(48 * time.Hour).Unix(),
					"hasPassword":    true,
					"downloads":      7,
					"downloadsLimit": 20,
					"username":       "admin",
				},
			})
		case "/api/users":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"id": 1, "username": "admin", "permissions": map[string]any{"admin": true}},
				{"id": 2, "username": "guest", "permissions": map[string]any{"admin": false}},
			})
		case "/api/resources":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"folders": []map[string]any{
					{"name": "Photos", "path": "/Photos", "size": 4096000, "modified": time.Now().Format(time.RFC3339)},
				},
				"files": []map[string]any{
					{"name": "backup.tar.zst", "path": "/backup.tar.zst", "size": 52428800, "type": "archive", "modified": time.Now().Format(time.RFC3339)},
				},
			})
		case "/api/tools/search":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"name": "backup.tar.zst", "path": "/backup.tar.zst", "source": "MainStorage", "size": 52428800, "type": "archive"},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer fakeFB.Close()

	t.Setenv("TEST_FBQ_TOKEN", "fbq-secret-tok")
	svc := config.ServiceConfig{
		ID:   "filebrowser",
		Name: "FileBrowser Quantum",
		Type: "systemd",
		Unit: "filebrowser.service",
		Integration: &config.IntegrationConfig{
			Kind:   "filebrowser",
			URL:    fakeFB.URL,
			APIKey: "$TEST_FBQ_TOKEN",
		},
	}

	if InferKind(svc) != "filebrowser" {
		t.Fatalf("expected inferred kind filebrowser")
	}

	client := NewClient(false)
	res := client.Fetch(context.Background(), svc, "filebrowser")
	if !res.OK || res.Error != "" {
		t.Fatalf("expected OK filebrowser result, got ok=%v err=%q", res.OK, res.Error)
	}
	sum, _ := res.Data["summary"].(map[string]any)
	if sum["source_count"] != 1 || sum["share_count"] != 1 || sum["user_count"] != 2 || sum["total_files"] != 1250 {
		t.Fatalf("unexpected summary: %+v", sum)
	}
	recent, _ := res.Data["recent"].([]map[string]any)
	if len(recent) != 2 {
		t.Fatalf("expected 2 recent items, got %d", len(recent))
	}

	// Search
	hits, err := client.SearchFileBrowser(context.Background(), svc, "backup", "MainStorage")
	if err != nil || len(hits) != 1 || hits[0]["name"] != "backup.tar.zst" {
		t.Fatalf("unexpected search hits: err=%v hits=%+v", err, hits)
	}
}

func TestFileBrowserQuantumLoginAndMock(t *testing.T) {
	fakeFB := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/health":
			w.WriteHeader(http.StatusOK)
		case "/api/auth/login":
			if r.URL.Query().Get("username") == "admin" && r.Header.Get("X-Password") == "pass123" {
				_, _ = w.Write([]byte("jwt-token-xyz"))
				return
			}
			w.WriteHeader(http.StatusUnauthorized)
		case "/api/sources":
			if r.Header.Get("Authorization") != "Bearer jwt-token-xyz" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode([]map[string]any{{"name": "Local", "path": "/srv", "numFiles": 42}})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer fakeFB.Close()

	svc := config.ServiceConfig{
		ID:   "fbq",
		Name: "FileBrowser Quantum",
		Integration: &config.IntegrationConfig{
			Kind:     "filebrowser",
			URL:      fakeFB.URL,
			Username: "admin",
			Password: "pass123",
		},
	}

	client := NewClient(false)
	res := client.Fetch(context.Background(), svc, "filebrowser")
	if !res.OK {
		t.Fatalf("expected login-based fetch to succeed, got err=%q", res.Error)
	}

	// Mock mode
	mockClient := NewClient(true)
	mockRes := mockClient.Fetch(context.Background(), config.ServiceConfig{ID: "filebrowser"}, "filebrowser")
	if !mockRes.OK || !mockRes.Mock || mockRes.Data == nil {
		t.Fatalf("unexpected mock filebrowser result: %+v", mockRes)
	}
	hits, err := mockClient.SearchFileBrowser(context.Background(), svc, "backup", "")
	if err != nil || len(hits) == 0 {
		t.Fatalf("expected mock search hit, got err=%v hits=%+v", err, hits)
	}
}
