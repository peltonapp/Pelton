package desktop

import (
	"fmt"
	"regexp"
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

// summaryLanguages names the languages Pelton can be set to, as the model is
// told them.
var summaryLanguages = map[string]string{
	"en":    "English",
	"de":    "German",
	"fr":    "French",
	"nl":    "Dutch",
	"es":    "Spanish",
	"it":    "Italian",
	"pl":    "Polish",
	"ru":    "Russian",
	"tr":    "Turkish",
	"pt":    "Portuguese",
	"ar":    "Arabic",
	"zh-CN": "Simplified Chinese",
}

// PreviewSummaryAvailable reports whether this device can write preview
// summaries: an iPhone or a Mac with Apple Intelligence turned on.
func (a *App) PreviewSummaryAvailable() bool {
	return mobileSummaryAvailable()
}

// summaryRun is the mail the model is writing about right now, and whether
// the user stopped it.
var summaryRun summaryRunning

type summaryRunning struct {
	mu      sync.Mutex
	id      int64
	stopped bool
}

func (r *summaryRunning) start(id int64) {
	r.mu.Lock()
	r.id, r.stopped = id, false
	r.mu.Unlock()
}

// end closes the run and reports whether it was stopped.
func (r *summaryRunning) end() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.id = 0
	return r.stopped
}

// stop marks the run of a message as stopped; false when the model is not
// writing about that message.
func (r *summaryRunning) stop(id int64) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.id != id {
		return false
	}
	r.stopped = true
	return true
}

// RemovePreviewSummary takes a message's summary away, so the list shows its
// own first lines again, and stops the model when it is writing that summary
// right now. The empty summary that is kept stops it from being written
// again until the user asks for it.
func (a *App) RemovePreviewSummary(id int64, language string) error {
	if _, known := summaryLanguages[language]; !known {
		language = "en"
	}
	if summaryRun.stop(id) {
		mobileSummarizeStop()
	}
	return a.store.SavePreviewSummary(a.mailCtx(), id, language, "")
}

// PreviewSummary returns the preview line the device's own language model
// wrote for a message in the language Pelton is set to, writing it first
// when there is none yet. Empty when the mail has nothing to summarise or the
// model cannot do it; the list then keeps the mail's own first lines. again
// is the user asking for this one mail: it is written anew, however short.
func (a *App) PreviewSummary(id int64, language string, again bool) (string, error) {
	if _, known := summaryLanguages[language]; !known {
		language = "en"
	}
	ctx := a.mailCtx()
	if !again {
		if kept, found, err := a.store.PreviewSummary(ctx, id, language); err != nil || found {
			return kept, err
		}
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
	least := summaryMinChars
	if again {
		least = 1
	}
	prompt := summaryPrompt(m.FromName, m.Subject, quoteText(m.BodyPlain, m.BodyHTML), least)
	if prompt == "" {
		return "", nil
	}

	summarising.Lock()
	summaryRun.start(id)
	text, status := mobileSummarize(summaryInstructions(language), prompt)
	stopped := summaryRun.end()
	summarising.Unlock()
	a.log.Info("preview summary", "id", id, "status", status, "stopped", stopped, "prompt", len(prompt), "summary", len(text))
	if stopped {
		return "", nil
	}

	switch status {
	case summaryWritten:
		text = cleanSummary(text)
	case summaryRefused:
		text = ""
	default:
		return "", nil
	}
	if err := a.store.SavePreviewSummary(ctx, id, language, text); err != nil {
		return "", err
	}
	return text, nil
}

// summaryInstructions tells the model what a preview line is and which
// language to write it in.
func summaryInstructions(language string) string {
	return "You write the preview line a mail app shows under a mail's subject. " +
		"Say in one sentence of at most 25 words what the mail tells or asks its reader. " +
		"Always write in " + summaryLanguages[language] + ", whatever language the mail is in. " +
		"Do not repeat the subject. " +
		"Answer with the sentence alone: no label or heading in front of it, no quotation marks around it, no greeting, " +
		"and do not begin with \"This mail\" or \"The sender\"."
}

// summaryPrompt is what the model reads of a mail: who wrote it, its subject
// and the start of its text. Empty for a mail with less than least
// characters of text, which needs no summary.
func summaryPrompt(from, subject, body string, least int) string {
	body = strings.Join(strings.Fields(body), " ")
	chars := []rune(body)
	if len(chars) < least {
		return ""
	}
	if len(chars) > summaryMaxChars {
		body = string(chars[:summaryMaxChars])
	}
	return fmt.Sprintf("A mail from %s with the subject %q. Its text:\n\n%s", from, subject, body)
}

// summaryLabel is a heading a model puts in front of its answer against its
// instructions, in the languages it answers in.
var summaryLabel = regexp.MustCompile(`(?i)^\**(subject|summary|preview|betreff|zusammenfassung|vorschau|objet|résumé|resume|asunto|resumen|oggetto|riassunto|onderwerp|samenvatting|temat|podsumowanie|assunto|resumo|konu|özet|тема|резюме|主题|摘要|الموضوع|ملخص)\**\s*[:：]\**\s*`)

// summaryQuotes are the marks a model wraps its answer in.
const summaryQuotes = "\"'`“”„‟‘’‚«»‹›「」『』"

// cleanSummary makes a model's answer one plain line: no heading in front,
// no quotation marks around it.
func cleanSummary(text string) string {
	text = strings.Join(strings.Fields(text), " ")
	for {
		before := text
		text = summaryLabel.ReplaceAllString(text, "")
		text = unquote(text)
		if text == before {
			return text
		}
	}
}

// unquote takes away quotation marks that open and close the whole text.
func unquote(text string) string {
	chars := []rune(text)
	if len(chars) < 2 {
		return text
	}
	if strings.ContainsRune(summaryQuotes, chars[0]) && strings.ContainsRune(summaryQuotes, chars[len(chars)-1]) {
		return strings.TrimSpace(string(chars[1 : len(chars)-1]))
	}
	return text
}
