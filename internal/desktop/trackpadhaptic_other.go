//go:build !darwin || ios

package desktop

// Only a Mac's Force Touch trackpad takes haptics from an app.

func trackpadHaptic(int) {}
