package desktop

import (
	"fmt"
	"strings"
	"sync"
)

// What a native summary attempt came to.
const (
	summaryWritten = iota
	// summaryRefused is a mail the model will not summarise, now or later.
	summaryRefused
	// summaryNotNow is a model that could not answer this time.
	summaryNotNow
)

const (
	// summaryMinChars is the shortest mail worth a summary; a shorter one
	// already fits the preview.
	summaryMinChars = 200
	// summaryMaxChars is how much of a mail the model is given, which keeps
	// the request inside its context window.
	summaryMaxChars = 4000
)

// summarising lets one mail at a time through to the on-device model.
var summarising sync.Mutex

// PreviewSummaryAvailable reports whether this device can write preview
// summaries: an iPhone with Apple Intelligence turned on.
func (a *App) PreviewSummaryAvailable() bool {
	return mobileSummaryAvailable()
}

// PreviewSummary returns the preview line the device's own language model
// wrote for a message, writing it first when there is none yet. Empty when
// the mail has nothing to summarise or the model cannot do it; the list then
// keeps the mail's own first lines.
func (a *App) PreviewSummary(id int64) (string, error) {
	ctx := a.mailCtx()
	if kept, found, err := a.store.PreviewSummary(ctx, id); err != nil || found {
		return kept, err
	}
	if !mobileSummaryAvailable() {
		return "", nil
	}
	m, err := a.store.GetMessage(ctx, id)
	if err != nil {
		return "", err
	}
	if !m.BodyComplete {
		// a mail whose text is still on the server is fetched first, as
		// opening it would.
		if err := a.fetchBodyJoined(m); err != nil {
			a.log.Info("preview summary: no body", "id", id, "err", err)
			return "", nil
		}
		if m, err = a.store.GetMessage(ctx, id); err != nil {
			return "", err
		}
	}
	prompt := summaryPrompt(m.FromName, m.Subject, quoteText(m.BodyPlain, m.BodyHTML))
	if prompt == "" {
		return "", nil
	}

	summarising.Lock()
	text, status := mobileSummarize(prompt)
	summarising.Unlock()
	a.log.Info("preview summary", "id", id, "status", status, "prompt", len(prompt), "summary", len(text))

	switch status {
	case summaryWritten:
		text = strings.Join(strings.Fields(text), " ")
	case summaryRefused:
		text = ""
	default:
		return "", nil
	}
	if err := a.store.SavePreviewSummary(ctx, id, text); err != nil {
		return "", err
	}
	return text, nil
}

// summaryPrompt is what the model reads of a mail: who wrote it, its subject
// and the start of its text. Empty for a mail too short to need a summary.
func summaryPrompt(from, subject, body string) string {
	body = strings.Join(strings.Fields(body), " ")
	chars := []rune(body)
	if len(chars) < summaryMinChars {
		return ""
	}
	if len(chars) > summaryMaxChars {
		body = string(chars[:summaryMaxChars])
	}
	return fmt.Sprintf("From: %s\nSubject: %s\n\n%s", from, subject, body)
}
