//go:build windows

package system

import "io/fs"

type fileStatMeta struct {
	dev       uint64
	ino       uint64
	diskBytes uint64
	hasDevIno bool
}

func extractFileStatMeta(info fs.FileInfo) fileStatMeta {
	return fileStatMeta{
		diskBytes: uint64(maxInt64(info.Size(), 0)),
		hasDevIno: false,
	}
}
