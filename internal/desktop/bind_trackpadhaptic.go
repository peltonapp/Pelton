package desktop

// trackpadHapticPatterns maps the kinds TrackpadHaptic takes to AppKit's
// NSHapticFeedbackPattern values.
var trackpadHapticPatterns = map[string]int{
	"generic":   0,
	"alignment": 1,
	"level":     2,
}

// trackpadHapticPattern returns the pattern for a kind and whether there is one.
func trackpadHapticPattern(kind string) (int, bool) {
	pattern, ok := trackpadHapticPatterns[kind]
	return pattern, ok
}

// TrackpadHaptic gives a short tap on a Mac's Force Touch trackpad:
// "alignment" for something reaching a mark, "level" for passing into a
// further stage, "generic" for anything else. An unknown kind, and any kind
// off a Mac, does nothing.
func (a *App) TrackpadHaptic(kind string) {
	if pattern, ok := trackpadHapticPattern(kind); ok {
		trackpadHaptic(pattern)
	}
}
