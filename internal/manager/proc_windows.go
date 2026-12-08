//go:build windows

package manager

import "os/exec"

func configureCommandProcess(_ *exec.Cmd) {}

func terminateProcessGroup(cmd *exec.Cmd, _ int, _ bool) {
	if cmd != nil && cmd.Process != nil {
		_ = cmd.Process.Kill()
	}
}
