package desktop

import "testing"

func TestTrackpadHapticPattern(t *testing.T) {
	for kind, want := range map[string]int{"generic": 0, "alignment": 1, "level": 2} {
		got, ok := trackpadHapticPattern(kind)
		if !ok || got != want {
			t.Errorf("trackpadHapticPattern(%q) = %d, %v; want %d, true", kind, got, ok, want)
		}
	}
	if _, ok := trackpadHapticPattern("thump"); ok {
		t.Error("an unknown kind has a pattern")
	}
}
