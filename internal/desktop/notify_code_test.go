package desktop

import (
	"testing"
	"time"

	"github.com/peltonapp/Pelton/internal/storage"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
)

func TestMessageCodeReadsPlainAndHTMLBodies(t *testing.T) {
	plain := storage.Message{Subject: "Sign in", BodyPlain: "Your verification code is 482913."}
	if got := messageCode(plain); got != "482913" {
		t.Errorf("plain body: got %q", got)
	}
	html := storage.Message{Subject: "Your login code", BodyHTML: "<html><body><p>Enter this code:</p><h1>739 201</h1></body></html>"}
	if got := messageCode(html); got != "739201" {
		t.Errorf("html body: got %q", got)
	}
	newsletter := storage.Message{Subject: "This week", BodyHTML: "<html><body><p>Lunch menu for the week, room 482913.</p></body></html>"}
	if got := messageCode(newsletter); got != "" {
		t.Errorf("a mail that mentions no code: got %q", got)
	}
}

func TestCodeNotificationOnlyForFreshMail(t *testing.T) {
	s := notifyStringsFor("en")
	now := time.Date(2026, 12, 8, 12, 0, 0, 0, time.UTC)
	m := storage.Message{ID: 9, FromName: "Example", Subject: "Sign in", BodyPlain: "Your code is 482913.", Date: now.Add(-2 * time.Minute)}

	n, ok := codeNotification(m, s, now)
	if !ok {
		t.Fatal("a code that arrived two minutes ago raised nothing")
	}
	if n.title != "Code: 482913" || n.body != "Example" || n.messageID != 9 || !n.code {
		t.Errorf("notification = %+v", n)
	}

	m.Date = now.Add(-6 * time.Minute)
	if _, ok := codeNotification(m, s, now); ok {
		t.Error("a code older than five minutes was announced")
	}
	m.Date = now.Add(-time.Minute)
	m.BodyPlain = "See you on Friday."
	if _, ok := codeNotification(m, s, now); ok {
		t.Error("a mail without a code was announced as one")
	}
}

func TestCopyCodeButtonReachesItsHandler(t *testing.T) {
	var copied, opened int64
	h := notifyHandlers{
		copyCode: func(id int64) error { copied = id; return nil },
		open:     func(id int64) { opened = id },
		show:     func() {},
	}
	err := dispatchNotificationResponse(h, notifications.NotificationResponse{
		ActionIdentifier: notifyActionCopyCode,
		UserInfo:         map[string]any{notifyDataMessageID: int64(9)},
	})
	if err != nil || copied != 9 || opened != 0 {
		t.Errorf("copied %d, opened %d, err %v", copied, opened, err)
	}
}

func TestCodeStringsFallBackToEnglish(t *testing.T) {
	s := notifyStringsFor("xx")
	if s.code != "Code" || s.actionCopyCode != "Copy code" {
		t.Errorf("fallback strings = %q, %q", s.code, s.actionCopyCode)
	}
	if de := notifyStringsFor("de"); de.actionCopyCode != "Code kopieren" {
		t.Errorf("german button = %q", de.actionCopyCode)
	}
}
