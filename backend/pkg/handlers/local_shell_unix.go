//go:build !windows

package handlers

import (
	"os"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

// foregroundGroup is the process group that has the terminal now, or 0.
func foregroundGroup(terminal *os.File) int {
	group := 0
	// Not Fd(): that would make reads from the terminal impossible to interrupt.
	conn, err := terminal.SyscallConn()
	if err != nil {
		return 0
	}
	_ = conn.Control(func(fd uintptr) {
		if found, err := unix.IoctlGetInt(int(fd), unix.TIOCGPGRP); err == nil { //nolint:gosec // G115: a file descriptor
			group = found
		}
	})
	return group
}

// signalAll signals process groups. One that has ended is no error.
func signalAll(groups []int, signal syscall.Signal) {
	for _, group := range groups {
		_ = syscall.Kill(-group, signal)
	}
}

// endWithin waits for every process of the groups to end, and says whether they
// did.
func endWithin(groups []int, patience time.Duration) bool {
	for deadline := time.Now().Add(patience); time.Now().Before(deadline); time.Sleep(shellPoll) {
		left := false
		for _, group := range groups {
			left = left || syscall.Kill(-group, 0) == nil
		}
		if !left {
			return true
		}
	}
	return false
}
