package integrations

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"pidash/internal/config"
)

const maxFileBrowserJSONBytes = 4 * 1024 * 1024

func resolveFileBrowserToken(svc config.ServiceConfig) string {
	raw := ""
	if svc.Integration != nil {
		raw = strings.TrimSpace(svc.Integration.APIKey)
	}
	if strings.HasPrefix(raw, "$") && len(raw) > 1 {
		envName := strings.Trim(strings.TrimPrefix(raw, "$"), "{}")
		return strings.TrimSpace(os.Getenv(envName))
	}
	return raw
}

func fileBrowserBaseURL(svc config.ServiceConfig) string {
	base := baseURLForService(svc)
	if base != "" {
		return base
	}
	return "http://127.0.0.1:8080"
}

func fileBrowserWebMeta(svc config.ServiceConfig, base string) (webURL, scheme string, port int) {
	if svc.URL != "" {
		return strings.TrimRight(svc.URL, "/"), "", 0
	}
	parsed, err := url.Parse(base)
	if err != nil {
		return "", "http", 8080
	}
	scheme = parsed.Scheme
	if scheme == "" {
		scheme = "http"
	}
	port = 8080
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
	return strings.TrimRight(base, "/"), scheme, port
}

func authenticateFileBrowser(ctx context.Context, hc *http.Client, base string, svc config.ServiceConfig) (string, error) {
	if tok := resolveFileBrowserToken(svc); tok != "" {
		return tok, nil
	}
	if svc.Integration == nil || (svc.Integration.Username == "" && svc.Integration.Password == "") {
		return "", fmt.Errorf("add a FileBrowser Quantum API token or username/password in %s → Edit → Integration", svc.Name)
	}

	user := svc.Integration.Username
	pass := svc.Integration.Password

	// 1. Try FileBrowser Quantum login endpoint: POST /api/auth/login?username=... with X-Password header.
	q := url.Values{}
	q.Set("username", user)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/api/auth/login?"+q.Encode(), nil)
	if err == nil {
		req.Header.Set("X-Password", pass)
		req.Header.Set("Accept", "application/json, text/plain")
		if tok, ok := tryFBLoginRequest(hc, req); ok {
			return tok, nil
		}
	}

	// 2. Fallback: JSON body to /api/auth/login or /api/login.
	bodyBytes, _ := json.Marshal(map[string]string{
		"username": user,
		"password": pass,
	})
	for _, ep := range []string{"/api/auth/login", "/api/login"} {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+ep, bytes.NewReader(bodyBytes))
		if err != nil {
			continue
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/plain")
		if tok, ok := tryFBLoginRequest(hc, req); ok {
			return tok, nil
		}
	}

	return "", fmt.Errorf("FileBrowser Quantum login failed (check API token or username/password)")
}

func tryFBLoginRequest(hc *http.Client, req *http.Request) (string, bool) {
	resp, err := hc.Do(req)
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 16384))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", false
	}

	// Check auth cookie first if body is empty.
	trimmed := strings.TrimSpace(string(raw))
	if trimmed != "" {
		if strings.HasPrefix(trimmed, "{") {
			var obj struct {
				Token string `json:"token"`
			}
			if json.Unmarshal([]byte(trimmed), &obj) == nil && obj.Token != "" {
				return obj.Token, true
			}
		} else {
			tok := strings.Trim(trimmed, `"`)
			if tok != "" {
				return tok, true
			}
		}
	}
	for _, c := range resp.Cookies() {
		if (c.Name == "auth" || c.Name == "token") && c.Value != "" {
			return c.Value, true
		}
	}
	return "", false
}

func fbAuthHeaders(token string) map[string]string {
	return map[string]string{
		"Accept":        "application/json",
		"Authorization": "Bearer " + token,
		"X-Auth":        token,
	}
}

func fbGetBytes(ctx context.Context, hc *http.Client, targetURL string, headers map[string]string) ([]byte, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, 0, err
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxFileBrowserJSONBytes))
	return body, resp.StatusCode, err
}

func fetchFileBrowser(ctx context.Context, svc config.ServiceConfig) (map[string]any, error) {
	base := fileBrowserBaseURL(svc)
	hc := newHTTPClient()
	hc.Timeout = 4 * time.Second

	// Quick liveness probe
	healthy := false
	if _, code, err := fbGetBytes(ctx, hc, base+"/health", nil); err == nil && code >= 200 && code < 400 {
		healthy = true
	}

	token, err := authenticateFileBrowser(ctx, hc, base, svc)
	if err != nil {
		return nil, err
	}
	headers := fbAuthHeaders(token)

	// 1. Fetch sources (try /api/sources, /api/settings/sources, /api/status)
	sources, version := fetchFBSources(ctx, hc, base, headers)

	// 2. Fetch active shares (try /api/shares, /api/share/list, /api/share)
	shares := fetchFBShares(ctx, hc, base, headers)

	// 3. Fetch users count (best-effort; requires admin permission)
	usersCount, adminCount := fetchFBUsers(ctx, hc, base, headers)

	// 4. Fetch root / recent resources from the primary source
	primarySource := ""
	if len(sources) > 0 {
		if n, ok := sources[0]["name"].(string); ok {
			primarySource = n
		}
	}
	items := fetchFBResources(ctx, hc, base, headers, primarySource)

	// Verify at least one authenticated call succeeded (prevents silently accepting a bad token)
	if !healthy && len(sources) == 0 && len(shares) == 0 && len(items) == 0 && usersCount == 0 {
		if _, code, err := fbGetBytes(ctx, hc, base+"/api/resources?path=/", headers); err != nil || code == http.StatusUnauthorized || code == http.StatusForbidden {
			if err != nil {
				return nil, fmt.Errorf("FileBrowser Quantum API: %w", err)
			}
			return nil, fmt.Errorf("FileBrowser Quantum unauthorized (HTTP %d — check API token or credentials)", code)
		}
	}

	var totalUsed, totalCap uint64
	var totalFiles, totalDirs int
	for _, src := range sources {
		if u, ok := src["used_bytes"].(uint64); ok {
			totalUsed += u
		}
		if t, ok := src["total_bytes"].(uint64); ok {
			totalCap += t
		}
		if f, ok := src["files"].(int); ok {
			totalFiles += f
		}
		if d, ok := src["folders"].(int); ok {
			totalDirs += d
		}
	}

	webURL, webScheme, webPort := fileBrowserWebMeta(svc, base)
	return map[string]any{
		"healthy":    healthy || len(sources) > 0 || len(items) > 0,
		"version":    version,
		"web_url":    webURL,
		"web_scheme": webScheme,
		"web_port":   webPort,
		"summary": map[string]any{
			"source_count":  len(sources),
			"share_count":   len(shares),
			"user_count":    usersCount,
			"admin_count":   adminCount,
			"total_files":   totalFiles,
			"total_folders": totalDirs,
			"used_bytes":    totalUsed,
			"total_bytes":   totalCap,
		},
		"sources": sources,
		"shares":  shares,
		"recent":  items,
	}, nil
}

// SearchFileBrowser queries FileBrowser Quantum's search API for matching files and folders.
func (c *Client) SearchFileBrowser(ctx context.Context, svc config.ServiceConfig, query, source string) ([]map[string]any, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return []map[string]any{}, nil
	}
	if c.mock {
		return mockFileBrowserSearch(query), nil
	}

	base := fileBrowserBaseURL(svc)
	hc := newHTTPClient()
	hc.Timeout = 4 * time.Second
	token, err := authenticateFileBrowser(ctx, hc, base, svc)
	if err != nil {
		return nil, err
	}
	headers := fbAuthHeaders(token)

	q := url.Values{}
	q.Set("query", query)
	if source != "" {
		q.Set("sources", source)
		q.Set("source", source)
	}

	var body []byte
	var code int
	for _, ep := range []string{"/api/tools/search", "/api/search"} {
		body, code, err = fbGetBytes(ctx, hc, base+ep+"?"+q.Encode(), headers)
		if err == nil && code >= 200 && code < 300 {
			break
		}
	}
	if err != nil {
		return nil, err
	}
	if code < 200 || code >= 300 {
		return nil, fmt.Errorf("search returned HTTP %d", code)
	}

	var rawList []map[string]any
	if err := json.Unmarshal(body, &rawList); err != nil {
		// Some versions wrap results in {"items":[...]} or {"results":[...]}
		var wrapper struct {
			Items   []map[string]any `json:"items"`
			Results []map[string]any `json:"results"`
		}
		if err2 := json.Unmarshal(body, &wrapper); err2 == nil {
			if len(wrapper.Items) > 0 {
				rawList = wrapper.Items
			} else {
				rawList = wrapper.Results
			}
		}
	}

	out := make([]map[string]any, 0, minInt(len(rawList), 25))
	for _, item := range rawList {
		if len(out) >= 25 {
			break
		}
		out = append(out, normalizeFBItem(item, source))
	}
	return out, nil
}

func fetchFBSources(ctx context.Context, hc *http.Client, base string, headers map[string]string) ([]map[string]any, string) {
	version := ""
	endpoints := []string{"/api/sources", "/api/settings", "/api/status"}
	for _, ep := range endpoints {
		body, code, err := fbGetBytes(ctx, hc, base+ep, headers)
		if err != nil || code < 200 || code >= 300 {
			continue
		}

		// Try decoding array of sources directly
		var arr []map[string]any
		if json.Unmarshal(body, &arr) == nil && len(arr) > 0 {
			out := make([]map[string]any, 0, len(arr))
			for _, m := range arr {
				out = append(out, normalizeFBSource(m))
			}
			return out, version
		}

		// Try decoding object containing sources / version / index info
		var obj map[string]any
		if json.Unmarshal(body, &obj) == nil {
			if v, ok := obj["version"].(string); ok && v != "" {
				version = v
			}
			if rawSrc, ok := obj["sources"]; ok {
				if parsed := parseSourcesAny(rawSrc); len(parsed) > 0 {
					return parsed, version
				}
			}
			if srv, ok := obj["server"].(map[string]any); ok {
				if parsed := parseSourcesAny(srv["sources"]); len(parsed) > 0 {
					return parsed, version
				}
			}
		}
	}
	return []map[string]any{}, version
}

func parseSourcesAny(raw any) []map[string]any {
	switch v := raw.(type) {
	case []any:
		out := make([]map[string]any, 0, len(v))
		for _, item := range v {
			if m, ok := item.(map[string]any); ok {
				out = append(out, normalizeFBSource(m))
			}
		}
		return out
	case map[string]any:
		out := make([]map[string]any, 0, len(v))
		for name, item := range v {
			if m, ok := item.(map[string]any); ok {
				if _, hasName := m["name"]; !hasName {
					m["name"] = name
				}
				out = append(out, normalizeFBSource(m))
			}
		}
		sort.Slice(out, func(i, j int) bool {
			ni, _ := out[i]["name"].(string)
			nj, _ := out[j]["name"].(string)
			return strings.ToLower(ni) < strings.ToLower(nj)
		})
		return out
	}
	return nil
}

func normalizeFBSource(m map[string]any) map[string]any {
	name := firstNonEmptyString(m, "name", "Name", "source", "path")
	path := firstNonEmptyString(m, "path", "Path")
	status := firstNonEmptyString(m, "status", "Status")
	if status == "" {
		status = "ready"
	}
	used := firstUint64(m, "used", "usedBytes", "used_bytes", "size", "totalSize")
	total := firstUint64(m, "total", "totalBytes", "total_bytes", "capacity")
	files := firstInt(m, "numFiles", "files", "fileCount", "file_count")
	dirs := firstInt(m, "numDirs", "folders", "dirCount", "dir_count", "numFolders")
	lastIdx := firstTimestamp(m, "lastIndexed", "lastIndexedUnix", "last_indexed")

	return map[string]any{
		"name":         name,
		"path":         path,
		"status":       strings.ToLower(status),
		"used_bytes":   used,
		"total_bytes":  total,
		"files":        files,
		"folders":      dirs,
		"last_indexed": lastIdx,
	}
}

func fetchFBShares(ctx context.Context, hc *http.Client, base string, headers map[string]string) []map[string]any {
	for _, ep := range []string{"/api/shares", "/api/share/list", "/api/share"} {
		body, code, err := fbGetBytes(ctx, hc, base+ep, headers)
		if err != nil || code < 200 || code >= 300 {
			continue
		}
		var arr []map[string]any
		if json.Unmarshal(body, &arr) == nil {
			out := make([]map[string]any, 0, len(arr))
			for _, m := range arr {
				out = append(out, normalizeFBShare(m))
			}
			return out
		}
	}
	return []map[string]any{}
}

func normalizeFBShare(m map[string]any) map[string]any {
	hash := firstNonEmptyString(m, "hash", "Hash", "id")
	path := firstNonEmptyString(m, "path", "Path")
	source := firstNonEmptyString(m, "source", "Source")
	shareType := firstNonEmptyString(m, "shareType", "share_type", "type")
	if shareType == "" {
		shareType = "normal"
	}
	hasPass := firstNonEmptyString(m, "password_hash", "passwordHash") != ""
	if b, ok := m["hasPassword"].(bool); ok {
		hasPass = b
	}
	return map[string]any{
		"hash":            hash,
		"path":            path,
		"source":          source,
		"share_type":      strings.ToLower(shareType),
		"expire":          firstTimestamp(m, "expire", "expires", "expireAt"),
		"has_password":    hasPass,
		"downloads":       firstInt(m, "downloads", "downloadCount"),
		"downloads_limit": firstInt(m, "downloadsLimit", "maxDownloads"),
		"username":        firstNonEmptyString(m, "username", "user"),
	}
}

func fetchFBUsers(ctx context.Context, hc *http.Client, base string, headers map[string]string) (total, admins int) {
	body, code, err := fbGetBytes(ctx, hc, base+"/api/users", headers)
	if err != nil || code < 200 || code >= 300 {
		return 0, 0
	}
	var users []map[string]any
	if err := json.Unmarshal(body, &users); err != nil {
		return 0, 0
	}
	for _, u := range users {
		total++
		if perm, ok := u["permissions"].(map[string]any); ok {
			if adm, ok := perm["admin"].(bool); ok && adm {
				admins++
			}
		} else if adm, ok := u["admin"].(bool); ok && adm {
			admins++
		}
	}
	return total, admins
}

func fetchFBResources(ctx context.Context, hc *http.Client, base string, headers map[string]string, source string) []map[string]any {
	q := url.Values{}
	q.Set("path", "/")
	if source != "" {
		q.Set("source", source)
	}
	body, code, err := fbGetBytes(ctx, hc, base+"/api/resources?"+q.Encode(), headers)
	if err != nil || code < 200 || code >= 300 {
		return []map[string]any{}
	}

	var obj struct {
		Folders []map[string]any `json:"folders"`
		Files   []map[string]any `json:"files"`
		Items   []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(body, &obj); err != nil {
		return []map[string]any{}
	}

	var combined []map[string]any
	for _, f := range obj.Folders {
		f["isDir"] = true
		combined = append(combined, normalizeFBItem(f, source))
	}
	for _, f := range obj.Files {
		f["isDir"] = false
		combined = append(combined, normalizeFBItem(f, source))
	}
	for _, f := range obj.Items {
		combined = append(combined, normalizeFBItem(f, source))
	}

	sort.Slice(combined, func(i, j int) bool {
		mi, _ := combined[i]["modified"].(int64)
		mj, _ := combined[j]["modified"].(int64)
		if mi != mj {
			return mi > mj
		}
		ni, _ := combined[i]["name"].(string)
		nj, _ := combined[j]["name"].(string)
		return strings.ToLower(ni) < strings.ToLower(nj)
	})
	if len(combined) > 16 {
		combined = combined[:16]
	}
	return combined
}

func normalizeFBItem(m map[string]any, defaultSource string) map[string]any {
	name := firstNonEmptyString(m, "name", "Name")
	path := firstNonEmptyString(m, "path", "Path")
	if name == "" && path != "" {
		parts := strings.Split(strings.TrimRight(path, "/"), "/")
		name = parts[len(parts)-1]
	}
	src := firstNonEmptyString(m, "source", "Source")
	if src == "" {
		src = defaultSource
	}
	isDir := false
	if b, ok := m["isDir"].(bool); ok {
		isDir = b
	} else if t := strings.ToLower(firstNonEmptyString(m, "type")); t == "directory" || t == "dir" || t == "folder" {
		isDir = true
	}
	return map[string]any{
		"name":     name,
		"path":     path,
		"source":   src,
		"is_dir":   isDir,
		"size":     firstUint64(m, "size", "Size"),
		"type":     firstNonEmptyString(m, "type", "Type"),
		"modified": firstTimestamp(m, "modified", "Modified", "modTime"),
	}
}

func firstNonEmptyString(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func firstUint64(m map[string]any, keys ...string) uint64 {
	for _, k := range keys {
		switch v := m[k].(type) {
		case float64:
			if v > 0 {
				return uint64(v)
			}
		case int64:
			if v > 0 {
				return uint64(v)
			}
		case uint64:
			if v > 0 {
				return v
			}
		case string:
			if n, err := strconv.ParseUint(strings.TrimSpace(v), 10, 64); err == nil && n > 0 {
				return n
			}
		}
	}
	return 0
}

func firstInt(m map[string]any, keys ...string) int {
	return int(firstUint64(m, keys...))
}

func firstTimestamp(m map[string]any, keys ...string) int64 {
	for _, k := range keys {
		switch v := m[k].(type) {
		case float64:
			if v > 0 {
				return int64(v)
			}
		case int64:
			if v > 0 {
				return v
			}
		case string:
			s := strings.TrimSpace(v)
			if s == "" {
				continue
			}
			if n, err := strconv.ParseInt(s, 10, 64); err == nil && n > 0 {
				return n
			}
			if t, err := time.Parse(time.RFC3339, s); err == nil {
				return t.Unix()
			}
		}
	}
	return 0
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func mockFileBrowserData() map[string]any {
	now := time.Now().Unix()
	const (
		mb = uint64(1024 * 1024)
		gb = uint64(1024 * 1024 * 1024)
	)

	sources := []map[string]any{
		{
			"name":         "MainStorage",
			"path":         "/srv/files",
			"status":       "ready",
			"used_bytes":   uint64(14*gb + 420*mb),
			"total_bytes":  uint64(32 * gb),
			"files":        8420,
			"folders":      612,
			"last_indexed": now - 140,
		},
		{
			"name":         "MediaDrive",
			"path":         "/mnt/media",
			"status":       "ready",
			"used_bytes":   uint64(312 * gb),
			"total_bytes":  uint64(500 * gb),
			"files":        6410,
			"folders":      485,
			"last_indexed": now - 420,
		},
	}

	shares := []map[string]any{
		{
			"hash":            "q9Xk2mLp",
			"path":            "/Photos/2026-Trip",
			"source":          "MainStorage",
			"share_type":      "normal",
			"expire":          now + 5*86400,
			"has_password":    true,
			"downloads":       14,
			"downloads_limit": 50,
			"username":        "rajith",
		},
		{
			"hash":            "v7Bn4wRz",
			"path":            "/Uploads/FamilyDrop",
			"source":          "MainStorage",
			"share_type":      "upload",
			"expire":          0,
			"has_password":    true,
			"downloads":       0,
			"downloads_limit": 0,
			"username":        "rajith",
		},
		{
			"hash":            "m3Kt8yQa",
			"path":            "/Movies/Big.Buck.Bunny.1080p.mkv",
			"source":          "MediaDrive",
			"share_type":      "normal",
			"expire":          now + 18*3600,
			"has_password":    false,
			"downloads":       6,
			"downloads_limit": 10,
			"username":        "alex",
		},
	}

	recent := []map[string]any{
		{"name": "pi-backup-2026-12.tar.zst", "path": "/Backups/pi-backup-2026-12.tar.zst", "source": "MainStorage", "is_dir": false, "size": uint64(482 * mb), "type": "archive", "modified": now - 18*60},
		{"name": "Photos", "path": "/Photos", "source": "MainStorage", "is_dir": true, "size": uint64(4*gb + 200*mb), "type": "directory", "modified": now - 95*60},
		{"name": "homelab-notes.md", "path": "/Docs/homelab-notes.md", "source": "MainStorage", "is_dir": false, "size": uint64(48 * 1024), "type": "text", "modified": now - 3*3600},
		{"name": "Uploads", "path": "/Uploads", "source": "MainStorage", "is_dir": true, "size": uint64(1*gb + 650*mb), "type": "directory", "modified": now - 7*3600},
		{"name": "config.example.json", "path": "/Configs/config.example.json", "source": "MainStorage", "is_dir": false, "size": uint64(4 * 1024), "type": "text", "modified": now - 19*3600},
	}

	return map[string]any{
		"healthy":    true,
		"version":    "1.1.2-quantum",
		"web_scheme": "http",
		"web_port":   8085,
		"summary": map[string]any{
			"source_count":  len(sources),
			"share_count":   len(shares),
			"user_count":    3,
			"admin_count":   1,
			"total_files":   14830,
			"total_folders": 1097,
			"used_bytes":    uint64(326*gb + 420*mb),
			"total_bytes":   uint64(532 * gb),
		},
		"sources": sources,
		"shares":  shares,
		"recent":  recent,
	}
}

func mockFileBrowserSearch(query string) []map[string]any {
	data := mockFileBrowserData()
	recent, _ := data["recent"].([]map[string]any)
	q := strings.ToLower(query)
	out := make([]map[string]any, 0)
	for _, item := range recent {
		name, _ := item["name"].(string)
		path, _ := item["path"].(string)
		if strings.Contains(strings.ToLower(name), q) || strings.Contains(strings.ToLower(path), q) {
			out = append(out, item)
		}
	}
	return out
}
