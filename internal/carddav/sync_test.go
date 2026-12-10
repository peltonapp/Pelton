package carddav

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// syncServer answers a sync report the way servers do, with etags only, and
// hands the cards out through multiget and plain GET.
type syncServer struct {
	// cards maps a path to its vCard; an empty card is one the server returns
	// as unreadable text.
	cards map[string]string
	// deleted paths are reported as gone by the sync report.
	deleted []string
	// noMultiget makes the server refuse the multiget report.
	noMultiget bool
	multigets  int
	gets       int
}

func card(uid, name string) string {
	return "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:" + uid + "\r\nFN:" + name + "\r\nEND:VCARD\r\n"
}

func xmlText(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\r", "&#13;").Replace(s)
}

func (s *syncServer) start(t *testing.T) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		switch {
		case r.Method == http.MethodOptions:
			w.Header().Set("DAV", "1, 3, addressbook")
		case r.Method == "REPORT" && strings.Contains(string(body), "sync-collection"):
			var b strings.Builder
			b.WriteString(`<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">`)
			for p := range s.cards {
				fmt.Fprintf(&b, `<d:response><d:href>%s</d:href><d:propstat><d:prop><d:getetag>"v1"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`, p)
			}
			for _, p := range s.deleted {
				fmt.Fprintf(&b, `<d:response><d:href>%s</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>`, p)
			}
			b.WriteString(`<d:sync-token>token-2</d:sync-token></d:multistatus>`)
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			w.WriteHeader(http.StatusMultiStatus)
			_, _ = w.Write([]byte(b.String()))
		case r.Method == "REPORT" && strings.Contains(string(body), "addressbook-multiget"):
			s.multigets++
			if s.noMultiget {
				w.WriteHeader(http.StatusNotImplemented)
				return
			}
			var b strings.Builder
			b.WriteString(`<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">`)
			for p, data := range s.cards {
				if !strings.Contains(string(body), p) {
					continue
				}
				if data == "" {
					data = "not a card"
				}
				fmt.Fprintf(&b, `<d:response><d:href>%s</d:href><d:propstat><d:prop><d:getetag>"v1"</d:getetag><c:address-data>%s</c:address-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`, p, xmlText(data))
			}
			b.WriteString(`</d:multistatus>`)
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			w.WriteHeader(http.StatusMultiStatus)
			_, _ = w.Write([]byte(b.String()))
		case r.Method == http.MethodGet:
			s.gets++
			data, ok := s.cards[r.URL.Path]
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			if data == "" {
				data = "not a card"
			}
			w.Header().Set("Content-Type", "text/vcard; charset=utf-8")
			w.Header().Set("ETag", `"v1"`)
			_, _ = w.Write([]byte(data))
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	t.Cleanup(srv.Close)
	client, err := Connect(context.Background(), Config{URL: srv.URL, Username: "me", Password: "secret", HTTP: srv.Client()})
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	return client
}

func names(contacts []Contact) map[string]string {
	out := map[string]string{}
	for _, c := range contacts {
		out[c.Path] = c.FullName
	}
	return out
}

func TestSyncReturnsTheChangedContacts(t *testing.T) {
	srv := &syncServer{
		cards: map[string]string{
			"/book/one.vcf": card("one", "Ada One"),
			"/book/two.vcf": card("two", "Ben Two"),
		},
		deleted: []string{"/book/gone.vcf"},
	}
	changes, err := srv.start(t).Sync(context.Background(), "/book/", "token-1")
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	got := names(changes.Updated)
	if len(got) != 2 || got["/book/one.vcf"] != "Ada One" || got["/book/two.vcf"] != "Ben Two" {
		t.Errorf("updated = %v, want both contacts", got)
	}
	for _, c := range changes.Updated {
		if c.ETag != "v1" {
			t.Errorf("%s: etag %q, want v1", c.Path, c.ETag)
		}
	}
	if len(changes.Deleted) != 1 || changes.Deleted[0] != "/book/gone.vcf" {
		t.Errorf("deleted = %v", changes.Deleted)
	}
	if changes.Token != "token-2" {
		t.Errorf("token = %q", changes.Token)
	}
}

func TestSyncFetchesLargeBooksInBatches(t *testing.T) {
	srv := &syncServer{cards: map[string]string{}}
	total := multigetBatch*2 + 3
	for i := range total {
		srv.cards[fmt.Sprintf("/book/c%03d.vcf", i)] = card(fmt.Sprintf("u%d", i), fmt.Sprintf("Contact %d", i))
	}
	changes, err := srv.start(t).Sync(context.Background(), "/book/", "")
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(changes.Updated) != total {
		t.Errorf("got %d contacts, want %d", len(changes.Updated), total)
	}
	if srv.multigets != 3 {
		t.Errorf("made %d multigets, want 3", srv.multigets)
	}
}

func TestSyncSkipsACardItCannotRead(t *testing.T) {
	srv := &syncServer{cards: map[string]string{
		"/book/one.vcf": card("one", "Ada One"),
		"/book/bad.vcf": "",
	}}
	changes, err := srv.start(t).Sync(context.Background(), "/book/", "")
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	got := names(changes.Updated)
	if len(got) != 1 || got["/book/one.vcf"] != "Ada One" {
		t.Errorf("updated = %v, want only the readable contact", got)
	}
}

func TestSyncWorksWithoutMultiget(t *testing.T) {
	srv := &syncServer{
		cards:      map[string]string{"/book/one.vcf": card("one", "Ada One")},
		noMultiget: true,
	}
	changes, err := srv.start(t).Sync(context.Background(), "/book/", "")
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if got := names(changes.Updated); got["/book/one.vcf"] != "Ada One" {
		t.Errorf("updated = %v", got)
	}
	if srv.gets != 1 {
		t.Errorf("made %d single fetches, want 1", srv.gets)
	}
}

func TestSyncFailsWhenNoCardCanBeFetched(t *testing.T) {
	srv := &syncServer{
		cards:      map[string]string{"/book/bad.vcf": ""},
		noMultiget: true,
	}
	if _, err := srv.start(t).Sync(context.Background(), "/book/", ""); err == nil {
		t.Fatal("sync succeeded although no card could be fetched")
	}
}
