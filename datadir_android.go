//go:build android

package main

import (
	"bytes"
	"os"
	"path/filepath"
)

// Android gives an app no usable home directory, so os.UserConfigDir has
// nothing to return and the store cannot open. Point it at the app's private
// files directory, which the system names after the package.
func init() {
	if os.Getenv("XDG_CONFIG_HOME") != "" {
		return
	}
	raw, err := os.ReadFile("/proc/self/cmdline")
	if err != nil {
		return
	}
	pkg := string(bytes.SplitN(raw, []byte{0}, 2)[0])
	if pkg == "" {
		return
	}
	dir := filepath.Join("/data/data", pkg, "files")
	_ = os.Setenv("XDG_CONFIG_HOME", dir)
	_ = os.Setenv("HOME", dir)
	if os.Getenv("TMPDIR") == "" {
		tmp := filepath.Join("/data/data", pkg, "cache")
		if os.MkdirAll(tmp, 0o700) == nil {
			_ = os.Setenv("TMPDIR", tmp)
		}
	}
}
