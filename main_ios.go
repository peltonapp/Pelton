//go:build ios

package main

import "C"

// WailsIOSMain runs main. The Wails app delegate calls it from a background
// thread once UIKit has finished launching, since a c-archive never runs main
// on its own.
//
//export WailsIOSMain
func WailsIOSMain() {
	main()
}
