package carddav

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestQuotedETag(t *testing.T) {
	cases := map[string]string{
		`"abc"`:      `"abc"`,
		`abc`:        `"abc"`,
		` abc `:      `"abc"`,
		`W/"abc"`:    `"W/\"abc\""`,
		`1234-5678`:  `"1234-5678"`,
		``:           ``,
		`"with sp"`:  `"with sp"`,
		`"unclosed`:  `"\"unclosed"`,
		`'a'`:        `"'a'"`,
		"`raw`":      "\"`raw`\"",
		`"a" extra`:  `"\"a\" extra"`,
		`http://x/1`: `"http://x/1"`,
	}
	for in, want := range cases {
		if got := quotedETag(in); got != want {
			t.Errorf("quotedETag(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPlainETag(t *testing.T) {
	cases := map[string]string{
		`"abc"`:   `abc`,
		`abc`:     `abc`,
		`W/"abc"`: `W/"abc"`,
		``:        ``,
	}
	for in, want := range cases {
		if got := PlainETag(in); got != want {
			t.Errorf("PlainETag(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestQuoteETagElements(t *testing.T) {
	cases := map[string]string{
		`<d:getetag>"abc"</d:getetag>`:                 `<d:getetag>"abc"</d:getetag>`,
		`<d:getetag>&quot;abc&quot;</d:getetag>`:       `<d:getetag>&quot;abc&quot;</d:getetag>`,
		`<D:getetag>abc</D:getetag>`:                   `<D:getetag>&#34;abc&#34;</D:getetag>`,
		`<getetag xmlns="DAV:">1-2</getetag>`:          `<getetag xmlns="DAV:">&#34;1-2&#34;</getetag>`,
		`<d:getetag>W/"abc"</d:getetag>`:               `<d:getetag>&#34;W/\&#34;abc\&#34;&#34;</d:getetag>`,
		`<d:getetag/><d:displayname>x</d:displayname>`: `<d:getetag/><d:displayname>x</d:displayname>`,
		`<d:getetag></d:getetag>`:                      `<d:getetag></d:getetag>`,
	}
	for in, want := range cases {
		if got := string(quoteETagElements([]byte(in))); got != want {
			t.Errorf("quoteETagElements(%s) = %s, want %s", in, got, want)
		}
	}
}

// a server that sends bare and weak etags must be read like any other,
// through both the address book listing and a single contact.
func TestConnectAndGetAcceptUnquotedETags(t *testing.T) {
	const listing = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/book/</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>1700000000-42</d:getetag>
        <d:resourcetype><d:collection/></d:resourcetype>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`
	etag := `1700000000-42`
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodOptions:
			w.Header().Set("DAV", "1, 3, addressbook")
			w.WriteHeader(http.StatusOK)
		case "PROPFIND":
			w.Header().Set("Content-Type", "application/xml; charset=utf-8")
			w.WriteHeader(http.StatusMultiStatus)
			_, _ = w.Write([]byte(listing))
		case http.MethodGet:
			w.Header().Set("Content-Type", "text/vcard; charset=utf-8")
			w.Header().Set("ETag", etag)
			_, _ = w.Write([]byte("BEGIN:VCARD\r\nVERSION:3.0\r\nUID:one\r\nFN:Ada One\r\nEND:VCARD\r\n"))
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	t.Cleanup(srv.Close)

	ctx := context.Background()
	client, err := Connect(ctx, Config{URL: srv.URL, Username: "me", Password: "secret", HTTP: srv.Client()})
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	if _, err := client.dav.Stat(ctx, "/book/"); err != nil {
		t.Fatalf("listing with a bare etag: %v", err)
	}

	got, err := client.Get(ctx, "/book/one.vcf")
	if err != nil {
		t.Fatalf("get with a bare etag: %v", err)
	}
	if got.ETag != "1700000000-42" {
		t.Errorf("bare etag stored as %q", got.ETag)
	}

	etag = `W/"weak-7"`
	got, err = client.Get(ctx, "/book/one.vcf")
	if err != nil {
		t.Fatalf("get with a weak etag: %v", err)
	}
	if got.ETag != `W/"weak-7"` {
		t.Errorf("weak etag stored as %q", got.ETag)
	}
}
