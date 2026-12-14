package desktop

import (
	"strings"
	"testing"
)

func TestSummaryPrompt(t *testing.T) {
	if got := summaryPrompt("Ann", "Hi", "short mail"); got != "" {
		t.Errorf("a short mail got a prompt: %q", got)
	}

	body := strings.Repeat("word \n\t", 100)
	got := summaryPrompt("Ann", "Plans", body)
	if !strings.HasPrefix(got, "From: Ann\nSubject: Plans\n\nword word") {
		t.Errorf("prompt = %q", got)
	}

	long := summaryPrompt("Ann", "Plans", strings.Repeat("ä", summaryMaxChars*2))
	if n := strings.Count(long, "ä"); n != summaryMaxChars {
		t.Errorf("prompt holds %d characters of the mail, want %d", n, summaryMaxChars)
	}
}
