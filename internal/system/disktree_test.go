package system

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestDiskTreeLiveScanAndValidation(t *testing.T) {
	ClearDiskTreeCache()

	root := t.TempDir()
	bigDir := filepath.Join(root, "big")
	smallDir := filepath.Join(root, "small")
	nestedDir := filepath.Join(bigDir, "nested")
	if err := os.MkdirAll(nestedDir, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.MkdirAll(smallDir, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}

	// Write files of distinct sizes (32KB, 16KB, 4KB)
	if err := os.WriteFile(filepath.Join(bigDir, "a.bin"), make([]byte, 32*1024), 0o644); err != nil {
		t.Fatalf("write a.bin: %v", err)
	}
	if err := os.WriteFile(filepath.Join(nestedDir, "b.bin"), make([]byte, 16*1024), 0o644); err != nil {
		t.Fatalf("write b.bin: %v", err)
	}
	if err := os.WriteFile(filepath.Join(smallDir, "c.bin"), make([]byte, 4*1024), 0o644); err != nil {
		t.Fatalf("write c.bin: %v", err)
	}
	// Symlink back to root should be skipped without looping
	_ = os.Symlink(root, filepath.Join(smallDir, "loop"))

	col := NewCollector([]string{root}, false)
	res, err := col.DiskTree(context.Background(), root, 2, true)
	if err != nil {
		t.Fatalf("DiskTree: %v", err)
	}
	if res.Root == nil || !res.Root.IsDir {
		t.Fatalf("expected root dir node, got %+v", res.Root)
	}
	if res.TotalFiles != 3 || res.TotalDirs != 3 {
		t.Fatalf("expected 3 files and 3 dirs, got files=%d dirs=%d", res.TotalFiles, res.TotalDirs)
	}
	if len(res.Root.Children) != 2 {
		t.Fatalf("expected 2 top-level children, got %d", len(res.Root.Children))
	}
	// Sorted largest first: big before small
	if res.Root.Children[0].Name != "big" || res.Root.Children[1].Name != "small" {
		t.Fatalf("expected [big, small], got [%s, %s]", res.Root.Children[0].Name, res.Root.Children[1].Name)
	}
	if res.Root.Children[0].SizeBytes <= res.Root.Children[1].SizeBytes {
		t.Fatalf("expected big (%d) > small (%d)", res.Root.Children[0].SizeBytes, res.Root.Children[1].SizeBytes)
	}
	if !res.Root.Children[0].HasChildren || len(res.Root.Children[0].Children) != 2 {
		t.Fatalf("expected big to include 2 children at depth 2, got %+v", res.Root.Children[0].Children)
	}

	// Reject relative path and path outside configured disks
	if _, err := col.DiskTree(context.Background(), "relative/path", 2, false); err == nil {
		t.Fatalf("expected error for relative path")
	}
	otherDir := t.TempDir()
	if _, err := col.DiskTree(context.Background(), otherDir, 2, false); err == nil {
		t.Fatalf("expected error for path outside configured disks")
	}
}

func TestDiskTreeMockMode(t *testing.T) {
	col := NewCollector([]string{"/", "/mnt/media"}, true)

	res, err := col.DiskTree(context.Background(), "/", 2, false)
	if err != nil {
		t.Fatalf("mock DiskTree(/): %v", err)
	}
	if !res.Mock || res.Root == nil || len(res.Root.Children) == 0 {
		t.Fatalf("unexpected mock root result: %+v", res)
	}
	// Drill down into /var/lib
	sub, err := col.DiskTree(context.Background(), "/var/lib", 2, false)
	if err != nil {
		t.Fatalf("mock DiskTree(/var/lib): %v", err)
	}
	if sub.Root == nil || sub.Root.Path != "/var/lib" || len(sub.Root.Children) == 0 {
		t.Fatalf("unexpected mock drilldown: %+v", sub.Root)
	}
	// External drive fallback
	ext, err := col.DiskTree(context.Background(), "/mnt/media", 2, false)
	if err != nil || ext.Root == nil || ext.Root.Path != "/mnt/media" || len(ext.Root.Children) == 0 {
		t.Fatalf("unexpected mock external drive: err=%v root=%+v", err, ext.Root)
	}
}
