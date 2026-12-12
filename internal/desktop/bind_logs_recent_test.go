package desktop

import (
	"fmt"
	"strings"
	"testing"
)

func TestRecentLogsReturnsTheNewestLinesOldestFirst(t *testing.T) {
	a := newDevToolsApp(t)
	// the first call starts the buffer, so write after it.
	a.RecentLogs()
	for i := 0; i < recentLogLines+50; i++ {
		a.log.Info(fmt.Sprintf("entry %d", i))
	}

	lines := strings.Split(strings.TrimSpace(a.RecentLogs()), "\n")
	if len(lines) != recentLogLines {
		t.Fatalf("got %d lines, want %d", len(lines), recentLogLines)
	}
	if !strings.Contains(lines[len(lines)-1], fmt.Sprintf("entry %d\"", recentLogLines+49)) {
		t.Errorf("last line = %q", lines[len(lines)-1])
	}
	if !strings.Contains(lines[0], "entry 50\"") {
		t.Errorf("first line = %q", lines[0])
	}
}

func TestRecentLogsWithoutAWriterIsEmpty(t *testing.T) {
	if got := (&App{}).RecentLogs(); got != "" {
		t.Errorf("RecentLogs = %q, want empty", got)
	}
}
