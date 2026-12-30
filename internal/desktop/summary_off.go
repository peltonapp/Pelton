//go:build !darwin && !android

package desktop

// Windows and Linux have no on-device model Pelton writes preview summaries
// with.

func mobileSummaryAvailable() bool { return false }

func mobileSummarize(string, string) (string, int) { return "", summaryNotNow }

func mobileSummarizeStop() {}
