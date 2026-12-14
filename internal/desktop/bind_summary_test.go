package desktop

import (
	"strings"
	"testing"
)

func TestSummaryPrompt(t *testing.T) {
	if got := summaryPrompt("Ann", "Hi", "short mail", summaryMinChars); got != "" {
		t.Errorf("a short mail got a prompt: %q", got)
	}
	if got := summaryPrompt("Ann", "Hi", "short mail", 1); got == "" {
		t.Error("a short mail the user asked about got no prompt")
	}

	body := strings.Repeat("word \n\t", 100)
	got := summaryPrompt("Ann", "Plans", body, summaryMinChars)
	if !strings.HasPrefix(got, "A mail from Ann with the subject \"Plans\". Its text:\n\nword word") {
		t.Errorf("prompt = %q", got)
	}

	long := summaryPrompt("Ann", "Plans", strings.Repeat("ä", summaryMaxChars*2), summaryMinChars)
	if n := strings.Count(long, "ä"); n != summaryMaxChars {
		t.Errorf("prompt holds %d characters of the mail, want %d", n, summaryMaxChars)
	}
}

func TestSummaryInstructionsNameTheLanguage(t *testing.T) {
	if got := summaryInstructions("de"); !strings.Contains(got, "Always write in German") {
		t.Errorf("instructions = %q", got)
	}
}

func TestSummaryRunStopsOnlyItsOwnMail(t *testing.T) {
	var run summaryRunning
	run.start(7)
	if run.stop(8) {
		t.Error("stopped a mail the model is not writing about")
	}
	if !run.stop(7) || !run.end() {
		t.Error("the running mail was not stopped")
	}
	run.start(9)
	if run.end() {
		t.Error("a new run started out stopped")
	}
}

func TestCleanSummary(t *testing.T) {
	cases := map[string]string{
		"Your order has shipped.":               "Your order has shipped.",
		"Subject: Your order has shipped.":      "Your order has shipped.",
		"\"Your order has shipped.\"":           "Your order has shipped.",
		"Betreff: „Deine Bestellung ist da.“":   "Deine Bestellung ist da.",
		"**Summary:** “Pay by Friday.”":         "Pay by Friday.",
		"Zusammenfassung:\n  Zahle bis Freitag": "Zahle bis Freitag",
		"She said \"no\" to the offer.":         "She said \"no\" to the offer.",
		"\"":                                    "\"",
	}
	for in, want := range cases {
		if got := cleanSummary(in); got != want {
			t.Errorf("cleanSummary(%q) = %q, want %q", in, got, want)
		}
	}
}
