//go:build !((ios || android) && debug && !realmail)

package main

// demoByDefault is off everywhere but in a debug build of the phone app.
const demoByDefault = false
