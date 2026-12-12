package desktop

import (
	"net/url"
	"strings"
	"testing"
)

func TestMessageWindowURL(t *testing.T) {
	page := messageWindowURL(42, "Lunch & <plans>?")
	if !strings.HasPrefix(page, "/?") {
		t.Fatalf("messageWindowURL = %q, want a query on the root page", page)
	}
	query, err := url.ParseQuery(strings.TrimPrefix(page, "/?"))
	if err != nil {
		t.Fatalf("parse %q: %v", page, err)
	}
	if got := query.Get("window"); got != "message" {
		t.Errorf("window = %q, want message", got)
	}
	if got := query.Get("id"); got != "42" {
		t.Errorf("id = %q, want 42", got)
	}
	if got := query.Get("subject"); got != "Lunch & <plans>?" {
		t.Errorf("subject = %q, want it unchanged", got)
	}
}

func TestMessageWindowURLWithoutSubject(t *testing.T) {
	if page := messageWindowURL(7, ""); strings.Contains(page, "subject") {
		t.Errorf("messageWindowURL = %q, want no subject", page)
	}
}
