//go:build !windows

package system

import (
	"io/fs"
	"syscall"
)

type fileStatMeta struct {
	dev       uint64
	ino       uint64
	diskBytes uint64
	hasDevIno bool
}

func extractFileStatMeta(info fs.FileInfo) fileStatMeta {
	st, ok := info.Sys().(*syscall.Stat_t)
	if !ok || st == nil {
		return fileStatMeta{diskBytes: uint64(maxInt64(info.Size(), 0))}
	}
	diskBytes := uint64(maxInt64(info.Size(), 0))
	if st.Blocks > 0 {
		// POSIX st_blocks is always in 512-byte units.
		b := uint64(st.Blocks) * 512
		if b > 0 {
			diskBytes = b
		}
	}
	return fileStatMeta{
		dev:       uint64(st.Dev),
		ino:       uint64(st.Ino),
		diskBytes: diskBytes,
		hasDevIno: true,
	}
}
