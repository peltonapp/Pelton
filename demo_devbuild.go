//go:build (ios || android) && debug && !realmail

package main

// demoByDefault makes a debug build of the phone app open with the sample
// inbox, since a phone has no command line to ask for it. The realmail build
// tag gives a debug build that uses real mailboxes.
const demoByDefault = true
