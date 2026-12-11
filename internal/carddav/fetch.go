package carddav

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/emersion/go-vcard"
	"github.com/peltonapp/Pelton/internal/dav"
)

const (
	// multigetBatch is how many cards one multiget asks for. Slow servers
	// spend a fraction of a second per card, so a batch this size answers well
	// inside requestTimeout.
	multigetBatch = 20
	// queryTimeout bounds the single query a server that refuses multiget is
	// asked, which has to carry every card in one answer.
	queryTimeout = 5 * time.Minute
	// maxResponse caps one answer read into memory.
	maxResponse = 64 << 20
)

// requestTimeout bounds the listing and each multiget on their own, so one slow
// request cannot use up the time of the whole sync.
var requestTimeout = 60 * time.Second

// errMultigetRejected marks a server that refuses addressbook-multiget, which
// is answered with one addressbook-query instead.
var errMultigetRejected = errors.New("carddav: the server refuses multiget")

const (
	nsDAV     = "DAV:"
	nsCardDAV = "urn:ietf:params:xml:ns:carddav"
)

type multistatus struct {
	Responses []msResponse `xml:"DAV: response"`
}

type msResponse struct {
	Href      string       `xml:"DAV: href"`
	Status    string       `xml:"DAV: status"`
	Propstats []msPropstat `xml:"DAV: propstat"`
}

type msPropstat struct {
	Status string `xml:"DAV: status"`
	Prop   struct {
		ETag         string `xml:"DAV: getetag"`
		AddressData  string `xml:"urn:ietf:params:xml:ns:carddav address-data"`
		ResourceType struct {
			Collection *struct{} `xml:"DAV: collection"`
		} `xml:"DAV: resourcetype"`
	} `xml:"DAV: prop"`
}

// entry is one resource a multistatus answer names.
type entry struct {
	Path       string
	ETag       string
	Data       string
	Collection bool
}

// entries reads the resources out of a multistatus body. A response the server
// reports as missing, or whose properties it could not supply, is left out.
func entries(body []byte) ([]entry, error) {
	var ms multistatus
	if err := xml.Unmarshal(body, &ms); err != nil {
		return nil, fmt.Errorf("carddav: read server answer: %w", err)
	}
	var out []entry
	for _, r := range ms.Responses {
		if statusCode(r.Status) >= 400 {
			continue
		}
		parsed, err := url.Parse(strings.TrimSpace(r.Href))
		if err != nil {
			continue
		}
		e := entry{Path: parsed.Path}
		found := false
		for _, ps := range r.Propstats {
			if code := statusCode(ps.Status); code != 0 && code != http.StatusOK {
				continue
			}
			found = true
			e.ETag = plainListedETag(ps.Prop.ETag)
			e.Data = ps.Prop.AddressData
			e.Collection = ps.Prop.ResourceType.Collection != nil
		}
		if found {
			out = append(out, e)
		}
	}
	return out, nil
}

// statusCode reads the code out of a status line such as "HTTP/1.1 200 OK",
// and is 0 for an empty or unreadable one.
func statusCode(line string) int {
	fields := strings.Fields(line)
	if len(fields) < 2 {
		return 0
	}
	code, _ := strconv.Atoi(fields[1])
	return code
}

// plainListedETag turns an etag as a server sent it into the stored form,
// accepting bare and weak validators the way the rest of the package does.
func plainListedETag(raw string) string {
	quoted := quotedETag(strings.TrimSpace(raw))
	if unquoted, err := strconv.Unquote(quoted); err == nil {
		return PlainETag(unquoted)
	}
	return PlainETag(quoted)
}

// request sends one WebDAV request and returns its multistatus entries.
func (c *Client) request(ctx context.Context, method, path, depth, body string) ([]entry, error) {
	req, err := c.conn.Request(ctx, method, path, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/xml; charset=utf-8")
	if depth != "" {
		req.Header.Set("Depth", depth)
	}
	resp, err := c.conn.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("carddav: %s %s: %w", strings.ToLower(method), path, err)
	}
	defer dav.Drain(resp)
	if resp.StatusCode >= 400 {
		return nil, &dav.StatusError{Method: method, Path: path, Code: resp.StatusCode, Status: resp.Status}
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponse))
	if err != nil {
		return nil, fmt.Errorf("carddav: read %s: %w", path, err)
	}
	return entries(raw)
}

const xmlHeader = `<?xml version="1.0" encoding="utf-8"?>`

// list returns the path and etag of every card in the book without asking the
// server to build any of them.
func (c *Client) list(ctx context.Context, bookPath string) ([]entry, error) {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	body := xmlHeader + `<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:resourcetype/></d:prop></d:propfind>`
	all, err := c.request(ctx, dav.MethodPropfind, bookPath, "1", body)
	if err != nil {
		return nil, err
	}
	self := strings.TrimSuffix(bookPath, "/")
	cards := all[:0]
	for _, e := range all {
		if e.Collection || strings.TrimSuffix(e.Path, "/") == self {
			continue
		}
		cards = append(cards, e)
	}
	return cards, nil
}

// multiget fetches the cards at the given paths in one request.
func (c *Client) multiget(ctx context.Context, bookPath string, paths []string) ([]Contact, error) {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	var b strings.Builder
	b.WriteString(xmlHeader)
	b.WriteString(`<c:addressbook-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav"><d:prop><d:getetag/><c:address-data/></d:prop>`)
	for _, p := range paths {
		b.WriteString("<d:href>")
		_ = xml.EscapeText(&b, []byte((&url.URL{Path: p}).EscapedPath()))
		b.WriteString("</d:href>")
	}
	b.WriteString(`</c:addressbook-multiget>`)
	got, err := c.request(ctx, dav.MethodReport, bookPath, "1", b.String())
	if err != nil {
		return nil, err
	}
	return contactsOf(got), nil
}

// query asks for every card in the book in one request.
func (c *Client) query(ctx context.Context, bookPath string) ([]Contact, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	body := xmlHeader + `<c:addressbook-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav"><d:prop><d:getetag/><c:address-data/></d:prop><c:filter test="anyof"/></c:addressbook-query>`
	got, err := c.request(ctx, dav.MethodReport, bookPath, "1", body)
	if err != nil {
		return nil, err
	}
	return contactsOf(got), nil
}

// contactsOf reads the cards out of the entries, leaving out any that are not
// a readable vCard so one bad card does not cost the rest.
func contactsOf(got []entry) []Contact {
	out := make([]Contact, 0, len(got))
	for _, e := range got {
		if strings.TrimSpace(e.Data) == "" {
			continue
		}
		card, err := vcard.NewDecoder(bytes.NewReader([]byte(e.Data))).Decode()
		if err != nil {
			continue
		}
		contact := FromCard(card)
		contact.Path = e.Path
		contact.ETag = e.ETag
		out = append(out, contact)
	}
	return out
}

// rejected reports whether the server refused the request for what it is
// rather than failing it: a client error other than a timeout or a rate limit,
// or "not implemented".
func rejected(err error) bool {
	var status *dav.StatusError
	if !errors.As(err, &status) {
		return false
	}
	switch status.Code {
	case http.StatusRequestTimeout, http.StatusTooManyRequests:
		return false
	case http.StatusNotImplemented:
		return true
	}
	return status.Code >= 400 && status.Code < 500
}

// fetchBatch downloads the cards at paths. A failed request is retried once as
// two halves; whatever was downloaded is returned along with the error.
func (c *Client) fetchBatch(ctx context.Context, bookPath string, paths []string) ([]Contact, error) {
	contacts, err := c.multiget(ctx, bookPath, paths)
	if err == nil {
		return contacts, nil
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if rejected(err) {
		return nil, fmt.Errorf("%w: %w", errMultigetRejected, err)
	}
	var out []Contact
	for half := range slices.Chunk(paths, max(1, (len(paths)+1)/2)) {
		contacts, err := c.multiget(ctx, bookPath, half)
		if err != nil {
			if ctx.Err() != nil {
				return out, ctx.Err()
			}
			return out, fmt.Errorf("carddav: fetch cards: %w", err)
		}
		out = append(out, contacts...)
	}
	return out, nil
}

// Sync brings a book up to date. It lists the book's paths and etags first,
// then downloads only the cards whose etag differs from known, a map of path to
// the etag stored locally. Each downloaded batch is handed to save before the
// next is asked for, so a sync that stops part way keeps what it fetched.
//
// The returned paths are every card the server holds, which the caller uses to
// drop what is gone. A server that refuses multiget is asked for the whole
// book in one query instead.
func (c *Client) Sync(ctx context.Context, bookPath string, known map[string]string, save func([]Contact) error) ([]string, error) {
	listing, err := c.list(ctx, bookPath)
	if err != nil {
		return nil, fmt.Errorf("carddav: list %s: %w", bookPath, err)
	}
	present := make([]string, 0, len(listing))
	var want []string
	for _, e := range listing {
		present = append(present, e.Path)
		if e.ETag == "" || known[e.Path] != e.ETag {
			want = append(want, e.Path)
		}
	}
	etags := make(map[string]string, len(listing))
	for _, e := range listing {
		etags[e.Path] = e.ETag
	}
	for len(want) > 0 {
		n := min(len(want), multigetBatch)
		contacts, err := c.fetchBatch(ctx, bookPath, want[:n])
		if errors.Is(err, errMultigetRejected) {
			return present, c.syncByQuery(ctx, bookPath, want, etags, save)
		}
		for i := range contacts {
			if contacts[i].ETag == "" {
				contacts[i].ETag = etags[contacts[i].Path]
			}
		}
		if len(contacts) > 0 {
			if saveErr := save(contacts); saveErr != nil {
				return present, saveErr
			}
		}
		if err != nil {
			return present, err
		}
		want = want[n:]
	}
	return present, nil
}

// syncByQuery downloads the wanted cards with one addressbook-query, for
// servers that refuse multiget.
func (c *Client) syncByQuery(ctx context.Context, bookPath string, want []string, etags map[string]string, save func([]Contact) error) error {
	contacts, err := c.query(ctx, bookPath)
	if err != nil {
		return fmt.Errorf("carddav: query %s: %w", bookPath, err)
	}
	wanted := make(map[string]bool, len(want))
	for _, p := range want {
		wanted[p] = true
	}
	var changed []Contact
	for _, contact := range contacts {
		if !wanted[contact.Path] {
			continue
		}
		if contact.ETag == "" {
			contact.ETag = etags[contact.Path]
		}
		changed = append(changed, contact)
	}
	if len(changed) == 0 {
		return nil
	}
	return save(changed)
}
