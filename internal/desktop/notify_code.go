package desktop

import (
	"errors"
	"strings"
	"time"

	"github.com/peltonapp/Pelton/internal/mailcode"
	"github.com/peltonapp/Pelton/internal/mailview"
	"github.com/peltonapp/Pelton/internal/storage"
)

// One-time codes in mail: the list and the reader offer to copy the code a
// message carries, and a code that has just arrived raises a notification
// with a Copy code button, so signing in somewhere does not mean opening the
// mail first. The code is found by internal/mailcode from the message text
// alone; nothing leaves the machine.

// notifyActionCopyCode is the button of a code notification.
const notifyActionCopyCode = "copyCode"

// codeFreshFor is how old a message may be for its code to be announced. A
// code is good for minutes, so one that turns up in a later sync is of no use.
const codeFreshFor = 5 * time.Minute

// codeLocales holds the title of a code notification and the label of its
// button per language.
var codeLocales = map[string][2]string{
	"en":    {"Code", "Copy code"},
	"de":    {"Code", "Code kopieren"},
	"fr":    {"Code", "Copier le code"},
	"nl":    {"Code", "Code kopiëren"},
	"es":    {"Código", "Copiar código"},
	"it":    {"Codice", "Copia codice"},
	"pl":    {"Kod", "Kopiuj kod"},
	"ru":    {"Код", "Скопировать код"},
	"tr":    {"Kod", "Kodu kopyala"},
	"pt":    {"Código", "Copiar código"},
	"ar":    {"الرمز", "نسخ الرمز"},
	"zh-CN": {"验证码", "复制验证码"},
}

func codeStringsFor(lang string) (title, button string) {
	s, ok := codeLocales[lang]
	if !ok {
		s = codeLocales["en"]
	}
	return s[0], s[1]
}

// messageCode returns the one-time code a message carries, or "". An html
// only message is read when its subject or its opening lines mention a code,
// so a list of newsletters is not converted to text for nothing.
func messageCode(m storage.Message) string {
	if strings.TrimSpace(m.BodyPlain) != "" && !looksBinary(m.BodyPlain) {
		if !mailcode.Has(m.Subject) && !mailcode.Has(m.BodyPlain) {
			return ""
		}
		return mailcode.Find(m.Subject, m.BodyPlain)
	}
	if !mailcode.Has(m.Subject) && !mailcode.Has(mailview.Snippet("", m.BodyHTML)) {
		return ""
	}
	return mailcode.Find(m.Subject, mailview.PlainText(m.BodyHTML))
}

// codeNotification is the notification for a message that carries a code, or
// false when it carries none or arrived too long ago.
func codeNotification(m storage.Message, s notifyStrings, now time.Time) (notification, bool) {
	if m.Date.IsZero() || now.Sub(m.Date) > codeFreshFor {
		return notification{}, false
	}
	code := messageCode(m)
	if code == "" {
		return notification{}, false
	}
	from := strings.TrimSpace(m.FromName)
	if from == "" {
		from = bareAddress(m.FromAddress)
	}
	if from == "" {
		from = s.fromUnknown
	}
	return notification{title: s.code + ": " + code, body: from, messageID: m.ID, code: true}, true
}

// copyCodeFromNotification puts the code of a message on the clipboard. The
// code is read from the message again, so it never travels in the
// notification's own data, and not at all while the app is locked.
func (a *App) copyCodeFromNotification(messageID int64) error {
	if err := a.ready(); err != nil {
		return err
	}
	if a.locked() {
		return errors.New("pelton: locked")
	}
	m, err := a.store.GetMessage(a.ctx, messageID)
	if err != nil {
		return err
	}
	code := messageCode(*m)
	if code == "" {
		return errors.New("pelton: the message has no code")
	}
	if a.wapp == nil || !a.wapp.Clipboard.SetText(code) {
		return errors.New("pelton: the clipboard is not available")
	}
	return nil
}
