package carddav

import (
	"context"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

// syncServer answers PROPFIND listings, multiget and query reports the way a
// CardDAV server does.
type syncServer struct {
	mu sync.Mutex
	// cards maps a path to its vCard; an empty card is one the server returns
	// as unreadable text.
	cards map[string]string
	// etags maps a path to its etag; a card without an entry has "v1".
	etags map[string]string
	// noMultiget makes the server refuse the multiget report.
	noMultiget bool
	// multigetStatus is the status a refused multiget answers with, 501 when
	// unset.
	multigetStatus int
	// failOver makes a multiget naming more hrefs than this answer 503.
	failOver int
	// failPath makes a multiget naming this path answer 503.
	failPath string
	// perCard is how long the server spends on each card of a multiget or query.
	perCard time.Duration

	propfinds    int
	queries      int
	multigetSize []int
}

var hrefPattern = regexp.MustCompile(`<d:href>([^<]*)</d:href>`)

func card(uid, name string) string {
	return "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:" + uid + "\r\nFN:" + name + "\r\nEND:VCARD\r\n"
}

func xmlText(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\r", "&#13;").Replace(s)
}

func (s *syncServer) paths() []string {
	return slices.Sorted(maps.Keys(s.cards))
}

func (s *syncServer) etag(path string) string {
	if e, ok := s.etags[path]; ok {
		return e
	}
	return "v1"
}

func (s *syncServer) writeMultistatus(w http.ResponseWriter, body string) {
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.WriteHeader(http.StatusMultiStatus)
	_, _ = io.WriteString(w, `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">`+body+`</d:multistatus>`)
}

func (s *syncServer) cardResponse(p string) string {
	data := s.cards[p]
	if data == "" {
		data = "not a card"
	}
	return fmt.Sprintf(`<d:response><d:href>%s</d:href><d:propstat><d:prop><d:getetag>"%s"</d:getetag><c:address-data>%s</c:address-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`, p, s.etag(p), xmlText(data))
}

func (s *syncServer) start(t *testing.T) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		body := string(raw)
		s.mu.Lock()
		defer s.mu.Unlock()
		switch {
		case r.Method == http.MethodOptions:
			w.Header().Set("DAV", "1, 3, addressbook")
		case r.Method == "PROPFIND":
			s.propfinds++
			var b strings.Builder
			b.WriteString(`<d:response><d:href>/book/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`)
			for _, p := range s.paths() {
				fmt.Fprintf(&b, `<d:response><d:href>%s</d:href><d:propstat><d:prop><d:getetag>"%s"</d:getetag><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`, p, s.etag(p))
			}
			s.writeMultistatus(w, b.String())
		case r.Method == "REPORT" && strings.Contains(body, "addressbook-multiget"):
			hrefs := hrefPattern.FindAllStringSubmatch(body, -1)
			s.multigetSize = append(s.multigetSize, len(hrefs))
			if s.noMultiget {
				status := s.multigetStatus
				if status == 0 {
					status = http.StatusNotImplemented
				}
				w.WriteHeader(status)
				return
			}
			if s.failOver > 0 && len(hrefs) > s.failOver {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			var b strings.Builder
			for _, h := range hrefs {
				if h[1] == s.failPath {
					w.WriteHeader(http.StatusServiceUnavailable)
					return
				}
				if _, ok := s.cards[h[1]]; ok {
					b.WriteString(s.cardResponse(h[1]))
				}
			}
			if !s.sleep(r, len(hrefs)) {
				return
			}
			s.writeMultistatus(w, b.String())
		case r.Method == "REPORT" && strings.Contains(body, "addressbook-query"):
			s.queries++
			var b strings.Builder
			for p := range s.cards {
				b.WriteString(s.cardResponse(p))
			}
			if !s.sleep(r, len(s.cards)) {
				return
			}
			s.writeMultistatus(w, b.String())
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

// sleep spends perCard for each of n cards, stopping early when the client
// gives up, and reports whether the request is still open.
func (s *syncServer) sleep(r *http.Request, n int) bool {
	if s.perCard == 0 {
		return true
	}
	select {
	case <-time.After(time.Duration(n) * s.perCard):
		return true
	case <-r.Context().Done():
		return false
	}
}

// collect runs a sync and gathers what it saves, keyed by path.
func collect(t *testing.T, c *Client, known map[string]string) (map[string]Contact, []string, error) {
	t.Helper()
	saved := map[string]Contact{}
	present, err := c.Sync(context.Background(), "/book/", known, func(batch []Contact) error {
		for _, contact := range batch {
			saved[contact.Path] = contact
		}
		return nil
	})
	return saved, present, err
}

func fillBook(srv *syncServer, n int) {
	srv.cards = map[string]string{}
	for i := range n {
		srv.cards[fmt.Sprintf("/book/c%03d.vcf", i)] = card(fmt.Sprintf("u%d", i), fmt.Sprintf("Contact %d", i))
	}
}

func TestSyncDownloadsANewBookInBatches(t *testing.T) {
	srv := &syncServer{}
	total := multigetBatch*2 + 3
	fillBook(srv, total)
	saved, present, err := collect(t, srv.start(t), nil)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(saved) != total || len(present) != total {
		t.Errorf("saved %d, present %d, want %d of each", len(saved), len(present), total)
	}
	want := []int{multigetBatch, multigetBatch, 3}
	if fmt.Sprint(srv.multigetSize) != fmt.Sprint(want) {
		t.Errorf("multiget sizes = %v, want %v", srv.multigetSize, want)
	}
	if srv.propfinds != 1 || srv.queries != 0 {
		t.Errorf("made %d propfinds and %d queries, want 1 and 0", srv.propfinds, srv.queries)
	}
	for _, c := range saved {
		if c.ETag != "v1" {
			t.Errorf("%s: etag %q, want v1", c.Path, c.ETag)
		}
	}
}

func TestSyncAnswersASlowServerInSmallRequests(t *testing.T) {
	old := requestTimeout
	requestTimeout = 600 * time.Millisecond
	t.Cleanup(func() { requestTimeout = old })

	srv := &syncServer{perCard: 20 * time.Millisecond}
	fillBook(srv, 60)
	start := time.Now()
	saved, _, err := collect(t, srv.start(t), nil)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(saved) != 60 {
		t.Errorf("saved %d contacts, want 60", len(saved))
	}
	if time.Since(start) < requestTimeout {
		t.Errorf("the whole sync took less than one request timeout, so the book was not slow enough to prove anything")
	}
	if srv.queries != 0 {
		t.Errorf("made %d single queries, want none", srv.queries)
	}
}

func TestSyncSkipsCardsWithAnUnchangedETag(t *testing.T) {
	srv := &syncServer{}
	fillBook(srv, 5)
	client := srv.start(t)
	first, _, err := collect(t, client, nil)
	if err != nil {
		t.Fatalf("first sync: %v", err)
	}
	known := map[string]string{}
	for p, c := range first {
		known[p] = c.ETag
	}

	srv.multigetSize = nil
	again, present, err := collect(t, client, known)
	if err != nil {
		t.Fatalf("second sync: %v", err)
	}
	if len(again) != 0 || len(srv.multigetSize) != 0 {
		t.Errorf("an unchanged book downloaded %d cards in %d multigets", len(again), len(srv.multigetSize))
	}
	if len(present) != 5 {
		t.Errorf("present = %d, want 5", len(present))
	}

	srv.etags = map[string]string{"/book/c002.vcf": "v2"}
	changed, _, err := collect(t, client, known)
	if err != nil {
		t.Fatalf("third sync: %v", err)
	}
	if len(changed) != 1 || changed["/book/c002.vcf"].ETag != "v2" {
		t.Errorf("changed = %v, want only c002 at v2", changed)
	}
	if fmt.Sprint(srv.multigetSize) != "[1]" {
		t.Errorf("multiget sizes = %v, want [1]", srv.multigetSize)
	}
}

func TestSyncReportsCardsGoneFromTheServer(t *testing.T) {
	srv := &syncServer{}
	fillBook(srv, 3)
	client := srv.start(t)
	delete(srv.cards, "/book/c001.vcf")
	_, present, err := collect(t, client, map[string]string{"/book/c001.vcf": "v1"})
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	for _, p := range present {
		if p == "/book/c001.vcf" {
			t.Errorf("present still names the deleted card: %v", present)
		}
	}
	if len(present) != 2 {
		t.Errorf("present = %v, want the two remaining cards", present)
	}
}

func TestSyncFallsBackToOneQueryWhenMultigetIsRejected(t *testing.T) {
	for _, status := range []int{http.StatusNotImplemented, http.StatusBadRequest, http.StatusMethodNotAllowed} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			srv := &syncServer{noMultiget: true, multigetStatus: status}
			fillBook(srv, 45)
			saved, present, err := collect(t, srv.start(t), nil)
			if err != nil {
				t.Fatalf("sync: %v", err)
			}
			if len(saved) != 45 || len(present) != 45 {
				t.Errorf("saved %d, present %d, want 45 of each", len(saved), len(present))
			}
			if srv.queries != 1 {
				t.Errorf("made %d queries, want 1", srv.queries)
			}
			if len(srv.multigetSize) != 1 {
				t.Errorf("made %d multigets, want 1 before giving up on them", len(srv.multigetSize))
			}
		})
	}
}

func TestSyncQueryFallbackKeepsUnchangedCards(t *testing.T) {
	srv := &syncServer{noMultiget: true}
	fillBook(srv, 4)
	known := map[string]string{"/book/c000.vcf": "v1", "/book/c001.vcf": "v1"}
	saved, _, err := collect(t, srv.start(t), known)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(saved) != 2 || saved["/book/c002.vcf"].FullName == "" || saved["/book/c003.vcf"].FullName == "" {
		t.Errorf("saved = %v, want only c002 and c003", saved)
	}
}

func TestSyncRetriesAFailedBatchInHalves(t *testing.T) {
	srv := &syncServer{failOver: multigetBatch / 2}
	fillBook(srv, multigetBatch)
	saved, _, err := collect(t, srv.start(t), nil)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(saved) != multigetBatch {
		t.Errorf("saved %d contacts, want %d", len(saved), multigetBatch)
	}
	half := multigetBatch / 2
	if want := fmt.Sprint([]int{multigetBatch, half, half}); fmt.Sprint(srv.multigetSize) != want {
		t.Errorf("multiget sizes = %v, want %s", srv.multigetSize, want)
	}
}

func TestSyncKeepsProgressWhenARetryFails(t *testing.T) {
	srv := &syncServer{failPath: "/book/c035.vcf"}
	fillBook(srv, 40)
	saved, _, err := collect(t, srv.start(t), nil)
	if err == nil {
		t.Fatal("sync succeeded although a batch kept failing")
	}
	// the first batch and the first half of the second came through.
	if want := multigetBatch + multigetBatch/2; len(saved) != want {
		t.Errorf("saved %d contacts, want %d", len(saved), want)
	}
	if want := fmt.Sprint([]int{20, 20, 10, 10}); fmt.Sprint(srv.multigetSize) != want {
		t.Errorf("multiget sizes = %v, want %s", srv.multigetSize, want)
	}
}

func TestSyncSkipsACardItCannotRead(t *testing.T) {
	srv := &syncServer{cards: map[string]string{
		"/book/one.vcf": card("one", "Ada One"),
		"/book/bad.vcf": "",
	}}
	saved, present, err := collect(t, srv.start(t), nil)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(saved) != 1 || saved["/book/one.vcf"].FullName != "Ada One" {
		t.Errorf("saved = %v, want only the readable contact", saved)
	}
	if len(present) != 2 {
		t.Errorf("present = %v, want both paths so the bad card is not deleted locally", present)
	}
}

func TestSyncStopsWhenCancelled(t *testing.T) {
	srv := &syncServer{perCard: 50 * time.Millisecond}
	fillBook(srv, 40)
	client := srv.start(t)
	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(100*time.Millisecond, cancel)
	_, err := client.Sync(ctx, "/book/", nil, func([]Contact) error { return nil })
	if err == nil {
		t.Fatal("sync finished although it was cancelled")
	}
}
