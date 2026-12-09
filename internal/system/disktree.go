package system

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	posixpath "path"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// ErrInvalidPath is returned when a requested storage tree path is invalid or outside allowed roots.
var ErrInvalidPath = errors.New("invalid storage path")

// DiskNode represents one directory or file node in a TreeSize-style storage tree.
type DiskNode struct {
	Name        string      `json:"name"`
	Path        string      `json:"path"`
	IsDir       bool        `json:"is_dir"`
	SizeBytes   uint64      `json:"size_bytes"`
	Percent     float64     `json:"percent"` // percentage of parent directory
	FileCount   int         `json:"file_count,omitempty"`
	DirCount    int         `json:"dir_count,omitempty"`
	HasChildren bool        `json:"has_children,omitempty"`
	Truncated   bool        `json:"truncated,omitempty"`
	Synthetic   bool        `json:"synthetic,omitempty"` // true for grouped "(N smaller items)" rows
	Children    []*DiskNode `json:"children,omitempty"`
}

// DiskTreeResult is the JSON payload returned by GET /api/system/storage/tree.
type DiskTreeResult struct {
	Root         *DiskNode `json:"root"`
	Disks        []string  `json:"disks"`
	ScannedAt    time.Time `json:"scanned_at"`
	DurationMs   int64     `json:"duration_ms"`
	TotalFiles   int       `json:"total_files"`
	TotalDirs    int       `json:"total_dirs"`
	SkippedCount int       `json:"skipped_count,omitempty"`
	Truncated    bool      `json:"truncated,omitempty"`
	Mock         bool      `json:"mock,omitempty"`
}

const (
	diskTreeCacheTTL     = 2 * time.Minute
	diskTreeMaxCache     = 24
	diskTreeMaxEntries   = 250000
	diskTreeMaxChildren  = 30
	diskTreeDefaultDepth = 2
	diskTreeMaxDepth     = 4
)

type diskTreeCacheEntry struct {
	res       DiskTreeResult
	expiresAt time.Time
}

type inodeKey struct {
	dev uint64
	ino uint64
}

var (
	diskTreeMu    sync.Mutex
	diskTreeCache = make(map[string]diskTreeCacheEntry)
)

// ClearDiskTreeCache clears cached directory size scans (e.g. after config changes).
func ClearDiskTreeCache() {
	diskTreeMu.Lock()
	diskTreeCache = make(map[string]diskTreeCacheEntry)
	diskTreeMu.Unlock()
}

// DiskTree returns a TreeSize-style hierarchical size breakdown for targetPath.
// Depth controls how many levels of nested children are included in the JSON tree (1..4).
func (c *Collector) DiskTree(ctx context.Context, targetPath string, depth int, forceRefresh bool) (DiskTreeResult, error) {
	disks := c.getDisks()
	if len(disks) == 0 {
		disks = []string{"/"}
	}
	if depth <= 0 {
		depth = diskTreeDefaultDepth
	}
	if depth > diskTreeMaxDepth {
		depth = diskTreeMaxDepth
	}

	targetPath = strings.TrimSpace(targetPath)
	if targetPath == "" {
		targetPath = disks[0]
	}

	if c.mock {
		return mockDiskTree(targetPath, disks, depth)
	}

	cleaned := filepath.Clean(targetPath)
	if !filepath.IsAbs(cleaned) {
		return DiskTreeResult{}, fmt.Errorf("%w: path must be absolute", ErrInvalidPath)
	}
	if !pathWithinAllowedDisks(cleaned, disks) {
		return DiskTreeResult{}, fmt.Errorf("%w: path %q is outside monitored disks", ErrInvalidPath, cleaned)
	}

	cacheKey := fmt.Sprintf("%s::%d", cleaned, depth)
	if !forceRefresh {
		diskTreeMu.Lock()
		if entry, ok := diskTreeCache[cacheKey]; ok && time.Now().Before(entry.expiresAt) {
			diskTreeMu.Unlock()
			return entry.res, nil
		}
		diskTreeMu.Unlock()
	}

	start := time.Now()
	res, err := scanDiskTreeLive(ctx, cleaned, disks, depth)
	if err != nil {
		return DiskTreeResult{}, err
	}
	res.DurationMs = time.Since(start).Milliseconds()
	res.ScannedAt = time.Now()

	diskTreeMu.Lock()
	if len(diskTreeCache) >= diskTreeMaxCache {
		// Evict expired or oldest entry to keep RAM minimal on 1GB Pi.
		var oldestKey string
		var oldestExp time.Time
		now := time.Now()
		for k, v := range diskTreeCache {
			if now.After(v.expiresAt) {
				delete(diskTreeCache, k)
				continue
			}
			if oldestKey == "" || v.expiresAt.Before(oldestExp) {
				oldestKey = k
				oldestExp = v.expiresAt
			}
		}
		if len(diskTreeCache) >= diskTreeMaxCache && oldestKey != "" {
			delete(diskTreeCache, oldestKey)
		}
	}
	diskTreeCache[cacheKey] = diskTreeCacheEntry{
		res:       res,
		expiresAt: time.Now().Add(diskTreeCacheTTL),
	}
	diskTreeMu.Unlock()

	return res, nil
}

func pathWithinAllowedDisks(target string, disks []string) bool {
	cleanTarget := filepath.Clean(target)
	for _, d := range disks {
		cleanDisk := filepath.Clean(d)
		if cleanDisk == cleanTarget {
			return true
		}
		if cleanDisk == string(filepath.Separator) && strings.HasPrefix(cleanTarget, string(filepath.Separator)) {
			return true
		}
		prefix := cleanDisk + string(filepath.Separator)
		if strings.HasPrefix(cleanTarget, prefix) {
			return true
		}
	}
	return false
}

type scanState struct {
	ctx        context.Context
	rootDev    uint64
	hasRootDev bool
	seenInodes map[inodeKey]struct{}
	visited    int
	totalFiles int
	totalDirs  int
	skipped    int
	truncated  bool
	maxDepth   int
}

func scanDiskTreeLive(ctx context.Context, rootPath string, disks []string, maxDepth int) (DiskTreeResult, error) {
	info, err := os.Lstat(rootPath)
	if err != nil {
		return DiskTreeResult{}, fmt.Errorf("stat %q: %w", rootPath, err)
	}
	if !info.IsDir() {
		return DiskTreeResult{}, fmt.Errorf("%w: %q is not a directory", ErrInvalidPath, rootPath)
	}

	rootMeta := extractFileStatMeta(info)
	st := &scanState{
		ctx:        ctx,
		rootDev:    rootMeta.dev,
		hasRootDev: rootMeta.hasDevIno,
		seenInodes: make(map[inodeKey]struct{}, 4096),
		maxDepth:   maxDepth,
	}

	rootNode := st.scanDir(rootPath, 0)
	rootNode.Percent = 100
	if rootPath == string(filepath.Separator) {
		rootNode.Name = rootPath
	} else {
		rootNode.Name = filepath.Base(rootPath)
	}

	return DiskTreeResult{
		Root:         rootNode,
		Disks:        disks,
		TotalFiles:   st.totalFiles,
		TotalDirs:    st.totalDirs,
		SkippedCount: st.skipped,
		Truncated:    st.truncated,
	}, nil
}

func isVirtualPseudoDir(p string) bool {
	if runtime.GOOS != "linux" {
		return false
	}
	switch p {
	case "/proc", "/sys", "/dev", "/run":
		return true
	}
	return false
}

func (s *scanState) scanDir(dirPath string, depth int) *DiskNode {
	node := &DiskNode{
		Name:  filepath.Base(dirPath),
		Path:  dirPath,
		IsDir: true,
	}

	if s.truncated || s.ctx.Err() != nil {
		s.truncated = true
		node.Truncated = true
		return node
	}

	entries, err := os.ReadDir(dirPath)
	if err != nil {
		s.skipped++
		return node
	}

	var children []*DiskNode
	keepChildren := depth < s.maxDepth

	for _, entry := range entries {
		if s.ctx.Err() != nil || s.visited >= diskTreeMaxEntries {
			s.truncated = true
			node.Truncated = true
			break
		}
		s.visited++

		name := entry.Name()
		fullPath := filepath.Join(dirPath, name)
		typ := entry.Type()

		// Never follow symlinks to avoid loops or double-counting.
		if typ&fs.ModeSymlink != 0 {
			continue
		}

		if entry.IsDir() {
			if isVirtualPseudoDir(fullPath) {
				continue
			}
			info, err := entry.Info()
			if err != nil {
				s.skipped++
				continue
			}
			meta := extractFileStatMeta(info)
			// Stay on the same filesystem device (like `du -x`) so mounted external drives aren't double-counted under `/`.
			if s.hasRootDev && meta.hasDevIno && meta.dev != s.rootDev {
				continue
			}

			s.totalDirs++
			node.DirCount++
			sub := s.scanDir(fullPath, depth+1)
			node.SizeBytes += sub.SizeBytes
			node.FileCount += sub.FileCount
			node.DirCount += sub.DirCount
			if keepChildren {
				if sub.FileCount > 0 || sub.DirCount > 0 || len(sub.Children) > 0 {
					sub.HasChildren = true
				}
				children = append(children, sub)
			} else if sub.FileCount > 0 || sub.DirCount > 0 {
				node.HasChildren = true
			}
			continue
		}

		// Regular files (skip sockets, pipes, devices)
		if !typ.IsRegular() && typ != 0 {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			s.skipped++
			continue
		}
		if !info.Mode().IsRegular() {
			continue
		}
		meta := extractFileStatMeta(info)
		if meta.hasDevIno {
			if s.hasRootDev && meta.dev != s.rootDev {
				continue
			}
			ik := inodeKey{dev: meta.dev, ino: meta.ino}
			if _, seen := s.seenInodes[ik]; seen {
				continue
			}
			s.seenInodes[ik] = struct{}{}
		}

		s.totalFiles++
		node.FileCount++
		node.SizeBytes += meta.diskBytes

		if keepChildren && meta.diskBytes > 0 {
			children = append(children, &DiskNode{
				Name:      name,
				Path:      fullPath,
				IsDir:     false,
				SizeBytes: meta.diskBytes,
				FileCount: 1,
			})
		}
	}

	if keepChildren && len(children) > 0 {
		node.HasChildren = true
		node.Children = finalizeChildren(children, node.SizeBytes)
	}
	return node
}

func finalizeChildren(children []*DiskNode, parentSize uint64) []*DiskNode {
	sort.Slice(children, func(i, j int) bool {
		if children[i].SizeBytes != children[j].SizeBytes {
			return children[i].SizeBytes > children[j].SizeBytes
		}
		if children[i].IsDir != children[j].IsDir {
			return children[i].IsDir
		}
		return children[i].Name < children[j].Name
	})

	if len(children) > diskTreeMaxChildren {
		kept := children[:diskTreeMaxChildren]
		var otherSize uint64
		var otherFiles, otherDirs int
		rem := children[diskTreeMaxChildren:]
		for _, r := range rem {
			otherSize += r.SizeBytes
			if r.IsDir {
				otherDirs += 1 + r.DirCount
				otherFiles += r.FileCount
			} else {
				otherFiles++
			}
		}
		kept = append(kept, &DiskNode{
			Name:      fmt.Sprintf("(%d smaller items)", len(rem)),
			Path:      "",
			IsDir:     false,
			SizeBytes: otherSize,
			FileCount: otherFiles,
			DirCount:  otherDirs,
			Synthetic: true,
		})
		children = kept
	}

	for _, ch := range children {
		if parentSize > 0 {
			ch.Percent = round1(float64(ch.SizeBytes) * 100.0 / float64(parentSize))
		}
	}
	return children
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

// ============================================================
// Realistic Raspberry Pi Demo Mock Filesystem Tree
// ============================================================

func mockDiskTree(targetPath string, disks []string, depth int) (DiskTreeResult, error) {
	fullRoot := buildMockRootTree()
	cleaned := posixpath.Clean(strings.ReplaceAll(strings.TrimSpace(targetPath), "\\", "/"))
	if cleaned == "." || cleaned == "" {
		cleaned = "/"
	}
	if !strings.HasPrefix(cleaned, "/") {
		cleaned = "/" + cleaned
	}

	target := findMockNode(fullRoot, cleaned)
	if target == nil {
		// If user configured a custom mock disk like /mnt/media, return a realistic USB media tree.
		target = buildMockExternalDrive(cleaned)
	}

	cloned := cloneTreeToDepth(target, depth)
	cloned.Percent = 100

	return DiskTreeResult{
		Root:       cloned,
		Disks:      disks,
		ScannedAt:  time.Now(),
		DurationMs: 18,
		TotalFiles: cloned.FileCount,
		TotalDirs:  cloned.DirCount,
		Mock:       true,
	}, nil
}

func findMockNode(node *DiskNode, targetPath string) *DiskNode {
	if node == nil {
		return nil
	}
	if node.Path == targetPath {
		return node
	}
	for _, ch := range node.Children {
		if found := findMockNode(ch, targetPath); found != nil {
			return found
		}
	}
	return nil
}

func cloneTreeToDepth(src *DiskNode, remainingDepth int) *DiskNode {
	cp := *src
	cp.Children = nil
	if len(src.Children) > 0 {
		cp.HasChildren = true
		if remainingDepth > 0 {
			cp.Children = make([]*DiskNode, 0, len(src.Children))
			for _, ch := range src.Children {
				cp.Children = append(cp.Children, cloneTreeToDepth(ch, remainingDepth-1))
			}
			cp.Children = finalizeChildren(cp.Children, cp.SizeBytes)
		}
	}
	return &cp
}

const (
	mb = uint64(1024 * 1024)
	gb = uint64(1024 * 1024 * 1024)
)

func mockFile(name, path string, size uint64) *DiskNode {
	return &DiskNode{Name: name, Path: path, IsDir: false, SizeBytes: size, FileCount: 1}
}

func mockDir(name, path string, children ...*DiskNode) *DiskNode {
	n := &DiskNode{Name: name, Path: path, IsDir: true, Children: children}
	for _, ch := range children {
		n.SizeBytes += ch.SizeBytes
		n.FileCount += ch.FileCount
		if ch.IsDir {
			n.DirCount += 1 + ch.DirCount
		}
	}
	if len(children) > 0 {
		n.HasChildren = true
		n.Children = finalizeChildren(n.Children, n.SizeBytes)
	}
	return n
}

func buildMockRootTree() *DiskNode {
	return mockDir("/", "/",
		mockDir("srv", "/srv",
			mockDir("media", "/srv/media",
				mockDir("Movies", "/srv/media/Movies",
					mockFile("Dune.Part.Two.2024.1080p.mkv", "/srv/media/Movies/Dune.Part.Two.2024.1080p.mkv", 2450*mb),
					mockFile("Interstellar.2014.1080p.mkv", "/srv/media/Movies/Interstellar.2014.1080p.mkv", 1820*mb),
					mockFile("Blade.Runner.2049.mkv", "/srv/media/Movies/Blade.Runner.2049.mkv", 1340*mb),
				),
				mockDir("TV Shows", "/srv/media/TV Shows",
					mockDir("Severance", "/srv/media/TV Shows/Severance",
						mockFile("S02E01-S02E06.1080p.bundle.mkv", "/srv/media/TV Shows/Severance/S02E01-S02E06.1080p.bundle.mkv", 1680*mb),
					),
					mockDir("Andor", "/srv/media/TV Shows/Andor",
						mockFile("S02E01-S02E06.1080p.bundle.mkv", "/srv/media/TV Shows/Andor/S02E01-S02E06.1080p.bundle.mkv", 940*mb),
					),
				),
			),
			mockDir("downloads", "/srv/downloads",
				mockFile("Ubuntu-24.04.2-Server-arm64.iso", "/srv/downloads/Ubuntu-24.04.2-Server-arm64.iso", 1280*mb),
				mockFile("Debian-13-Trixie-arm64.iso", "/srv/downloads/Debian-13-Trixie-arm64.iso", 680*mb),
			),
			mockDir("files", "/srv/files",
				mockFile("family-photos-2025.tar.zst", "/srv/files/family-photos-2025.tar.zst", 520*mb),
			),
		),
		mockDir("var", "/var",
			mockDir("lib", "/var/lib",
				mockDir("plexmediaserver", "/var/lib/plexmediaserver",
					mockFile("Cache/Transcode-temp.ts", "/var/lib/plexmediaserver/Cache/Transcode-temp.ts", 1120*mb),
					mockFile("Metadata/posters.db", "/var/lib/plexmediaserver/Metadata/posters.db", 640*mb),
				),
				mockDir("jellyfin", "/var/lib/jellyfin",
					mockFile("metadata/library.db", "/var/lib/jellyfin/metadata/library.db", 420*mb),
				),
				mockDir("apt", "/var/lib/apt",
					mockFile("lists-cache.bin", "/var/lib/apt/lists-cache.bin", 165*mb),
				),
			),
			mockDir("log", "/var/log",
				mockDir("journal", "/var/log/journal",
					mockFile("system.journal", "/var/log/journal/system.journal", 780*mb),
					mockFile("user-1000.journal", "/var/log/journal/user-1000.journal", 145*mb),
				),
				mockFile("syslog.1", "/var/log/syslog.1", 92*mb),
			),
			mockDir("cache", "/var/cache",
				mockDir("apt", "/var/cache/apt",
					mockFile("archives.pkg", "/var/cache/apt/archives.pkg", 390*mb),
				),
			),
		),
		mockDir("usr", "/usr",
			mockDir("lib", "/usr/lib",
				mockFile("aarch64-linux-gnu.so.bundle", "/usr/lib/aarch64-linux-gnu.so.bundle", 1040*mb),
			),
			mockDir("share", "/usr/share",
				mockFile("locale-and-docs.dat", "/usr/share/locale-and-docs.dat", 480*mb),
			),
			mockDir("bin", "/usr/bin",
				mockFile("system-binaries", "/usr/bin/system-binaries", 260*mb),
			),
		),
		mockDir("home", "/home",
			mockDir("pi", "/home/pi",
				mockDir("backups", "/home/pi/backups",
					mockFile("pi-config-2026-12.tar.gz", "/home/pi/backups/pi-config-2026-12.tar.gz", 480*mb),
				),
				mockDir(".cache", "/home/pi/.cache",
					mockFile("pip-wheels.cache", "/home/pi/.cache/pip-wheels.cache", 210*mb),
				),
			),
		),
		mockDir("opt", "/opt",
			mockDir("copyparty", "/opt/copyparty",
				mockFile("copyparty-sfx.py", "/opt/copyparty/copyparty-sfx.py", 12*mb),
			),
			mockDir("v2raya", "/opt/v2raya",
				mockFile("geoip-geosite.dat", "/opt/v2raya/geoip-geosite.dat", 96*mb),
			),
		),
	)
}

func buildMockExternalDrive(mountPath string) *DiskNode {
	name := posixpath.Base(mountPath)
	if name == "" || name == "." {
		name = mountPath
	}
	return mockDir(name, mountPath,
		mockDir("Movies", posixpath.Join(mountPath, "Movies"),
			mockFile("4K-Collection.mkv", posixpath.Join(mountPath, "Movies", "4K-Collection.mkv"), 18*gb),
			mockFile("Classics.mkv", posixpath.Join(mountPath, "Movies", "Classics.mkv"), 9*gb),
		),
		mockDir("TV Shows", posixpath.Join(mountPath, "TV Shows"),
			mockFile("SciFi-Series.mkv", posixpath.Join(mountPath, "TV Shows", "SciFi-Series.mkv"), 14*gb),
		),
		mockDir("Backups", posixpath.Join(mountPath, "Backups"),
			mockFile("nas-snapshot.tar.zst", posixpath.Join(mountPath, "Backups", "nas-snapshot.tar.zst"), 6*gb),
		),
	)
}
