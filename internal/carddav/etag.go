package carddav

import (
	"bytes"
	"html"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/emersion/go-webdav"
)

// lenientETags sits between go-webdav and the server and puts every etag into
// the quoted form that library insists on. Some servers (mailbox.org among
// them) send etags bare or as weak validators, and go-webdav fails the whole
// response over one of those (#708).
type lenientETags struct {
	next webdav.HTTPClient
}

func (c lenientETags) Do(req *http.Request) (*http.Response, error) {
	resp, err := c.next.Do(req)
	if err != nil {
		return resp, err
	}
	if etag := resp.Header.Get("ETag"); etag != "" {
		resp.Header.Set("ETag", quotedETag(etag))
	}
	if resp.StatusCode != http.StatusMultiStatus || resp.Body == nil {
		return resp, nil
	}
	body, err := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if err != nil {
		return nil, err
	}
	body = quoteETagElements(body)
	resp.Body = io.NopCloser(bytes.NewReader(body))
	resp.ContentLength = int64(len(body))
	resp.Header.Del("Content-Length")
	return resp, nil
}

// etagElement matches a getetag element with plain character data, whatever
// namespace prefix the server chose.
var etagElement = regexp.MustCompile(`(<(?:[A-Za-z_][\w.-]*:)?getetag(?:\s[^>]*)?>)([^<]*)(</)`)

func quoteETagElements(body []byte) []byte {
	return etagElement.ReplaceAllFunc(body, func(match []byte) []byte {
		parts := etagElement.FindSubmatch(match)
		value := html.UnescapeString(string(parts[2]))
		quoted := quotedETag(value)
		if quoted == value {
			return match
		}
		out := make([]byte, 0, len(match)+8)
		out = append(out, parts[1]...)
		out = append(out, html.EscapeString(quoted)...)
		return append(out, parts[3]...)
	})
}

// quotedETag returns the etag as a quoted string go-webdav can read. One that
// already is such a string comes back unchanged, and so does an empty one.
func quotedETag(etag string) string {
	trimmed := strings.TrimSpace(etag)
	if trimmed == "" {
		return etag
	}
	if _, err := strconv.Unquote(trimmed); err == nil && strings.HasPrefix(trimmed, `"`) {
		return trimmed
	}
	return strconv.Quote(trimmed)
}

// PlainETag is the form an etag is stored in: without the surrounding quotes,
// except for a weak validator, whose quotes are part of what is sent back.
func PlainETag(etag string) string {
	if strings.HasPrefix(etag, "W/") {
		return etag
	}
	return strings.Trim(etag, `"`)
}
