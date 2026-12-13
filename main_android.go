//go:build android

package main

import "github.com/wailsapp/wails/v3/pkg/application"

// A c-shared library never runs main on its own; Wails calls it once the
// activity has loaded the library.
func init() {
	application.RegisterAndroidMain(main)
}
