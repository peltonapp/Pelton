package transfer

import (
	"bytes"
	"crypto/rand"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	qrcode "github.com/skip2/go-qrcode"

	"github.com/peltonapp/Pelton/internal/credentials"
)

var now = time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)

func sample() Bundle {
	return Bundle{Mailboxes: []Mailbox{{
		Email: "ann@example.org", DisplayName: "Ann Example", Username: "ann",
		IMAPHost: "imap.example.org", IMAPPort: 993, IMAPTLS: "ssl",
		SMTPHost: "smtp.example.org", SMTPPort: 587, SMTPTLS: "starttls",
		Secret: credentials.Secret{Method: credentials.MethodPassword, Password: "correct horse battery staple"},
	}}}
}

func collect(t *testing.T, parts []string) []byte {
	t.Helper()
	var c Collector
	for _, p := range parts {
		if _, _, err := c.Add(p); err != nil {
			t.Fatalf("add part: %v", err)
		}
	}
	sealed := c.Sealed()
	if sealed == nil {
		t.Fatal("collector incomplete after every part")
	}
	return sealed
}

func TestRoundTrip(t *testing.T) {
	code, err := NewCode()
	if err != nil {
		t.Fatal(err)
	}
	parts, err := Seal(sample(), code, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(parts) != 1 {
		t.Fatalf("one password mailbox should fit one code, got %d", len(parts))
	}
	got, err := Open(collect(t, parts), strings.ToLower(code), now.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if got.Mailboxes[0].Secret.Password != "correct horse battery staple" || got.Mailboxes[0].IMAPHost != "imap.example.org" {
		t.Fatalf("round trip changed the mailbox: %+v", got.Mailboxes[0])
	}
}

func TestCodeNeverInTheParts(t *testing.T) {
	code, _ := NewCode()
	parts, _ := Seal(sample(), code, now)
	for _, p := range parts {
		if strings.Contains(p, normalizeCode(code)) || strings.Contains(p, "correct horse") {
			t.Fatal("a part carries the code or the password in the clear")
		}
	}
}

func TestWrongCodeFails(t *testing.T) {
	code, _ := NewCode()
	other, _ := NewCode()
	parts, _ := Seal(sample(), code, now)
	sealed := collect(t, parts)
	for _, typed := range []string{other, "", "12345", code + "X"} {
		if _, err := Open(sealed, typed, now); !errors.Is(err, ErrWrongCode) {
			t.Fatalf("code %q: got %v, want ErrWrongCode", typed, err)
		}
	}
}

func TestExpiredFails(t *testing.T) {
	code, _ := NewCode()
	parts, _ := Seal(sample(), code, now)
	sealed := collect(t, parts)
	if _, err := Open(sealed, code, now.Add(TTL)); !errors.Is(err, ErrExpired) {
		t.Fatalf("at the expiry: got %v, want ErrExpired", err)
	}
	if _, err := Open(sealed, code, now.Add(TTL-time.Second)); err != nil {
		t.Fatalf("just before the expiry: %v", err)
	}
}

func TestPushedExpiryFails(t *testing.T) {
	code, _ := NewCode()
	parts, _ := Seal(sample(), code, now)
	sealed := collect(t, parts)
	// a later expiry written into the header must not open: it is
	// authenticated data.
	forged := slices.Clone(sealed)
	forged[3+idSize+7]++
	if _, err := Open(forged, code, now); !errors.Is(err, ErrWrongCode) {
		t.Fatalf("forged expiry: got %v, want ErrWrongCode", err)
	}
}

func TestTamperingFails(t *testing.T) {
	code, _ := NewCode()
	parts, _ := Seal(sample(), code, now)
	sealed := collect(t, parts)
	for _, i := range []int{3, headerSize - 1, headerSize, len(sealed) - 1} {
		bad := slices.Clone(sealed)
		bad[i] ^= 0x01
		if _, err := Open(bad, code, now); err == nil {
			t.Fatalf("byte %d flipped, still opened", i)
		}
	}
	if _, err := Open(sealed[:len(sealed)-1], code, now); err == nil {
		t.Fatal("a truncated transfer opened")
	}
}

func TestOversizeIsRefused(t *testing.T) {
	b := sample()
	noise := make([]byte, MaxParts*PartBytes)
	_, _ = rand.Read(noise)
	b.Mailboxes[0].PGPKeys = [][]byte{noise}
	code, _ := NewCode()
	if _, err := Seal(b, code, now); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("got %v, want ErrTooLarge", err)
	}
}

// TestPartsAreReadableCodes keeps every part a QR code a phone reads off a
// screen: alphanumeric, version 15 or smaller at medium error correction.
func TestPartsAreReadableCodes(t *testing.T) {
	b := sample()
	key := make([]byte, 5000)
	_, _ = rand.Read(key)
	b.Mailboxes[0].PGPKeys = [][]byte{key}
	code, _ := NewCode()
	parts, err := Seal(b, code, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(parts) < 2 {
		t.Fatalf("a 5 kB key should need several codes, got %d", len(parts))
	}
	for i, p := range parts {
		q, err := qrcode.New(p, qrcode.Medium)
		if err != nil {
			t.Fatal(err)
		}
		if q.VersionNumber > 15 {
			t.Fatalf("part %d needs QR version %d", i, q.VersionNumber)
		}
	}
	reversed := slices.Clone(parts)
	slices.Reverse(reversed)
	got, err := Open(collect(t, append(reversed, parts[0])), code, now)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got.Mailboxes[0].PGPKeys[0], key) {
		t.Fatal("the key changed on the way")
	}
}

func TestCollectorRejectsStrangers(t *testing.T) {
	code, _ := NewCode()
	a, _ := Seal(sample(), code, now)
	b, _ := Seal(sample(), code, now)
	var c Collector
	if _, _, err := c.Add("https://example.org"); !errors.Is(err, ErrNotPelton) {
		t.Fatalf("a web address: got %v", err)
	}
	if _, _, err := c.Add(Prefix + "%%%"); !errors.Is(err, ErrMalformed) {
		t.Fatalf("damaged part: got %v", err)
	}
	if _, _, err := c.Add(a[0]); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Add(b[0]); !errors.Is(err, ErrMixed) {
		t.Fatalf("part of another transfer: got %v", err)
	}
}

func TestBase45RoundTrip(t *testing.T) {
	for n := range 40 {
		b := make([]byte, n)
		_, _ = rand.Read(b)
		got, err := decode45(encode45(b))
		if err != nil || !bytes.Equal(got, b) {
			t.Fatalf("%d bytes: %v", n, err)
		}
	}
	// RFC 9285's examples.
	if encode45([]byte("AB")) != "BB8" || encode45([]byte("Hello!!")) != "%69 VD92EX0" {
		t.Fatal("encoding differs from RFC 9285")
	}
	for _, bad := range []string{"A", "GGW", "a00"} {
		if _, err := decode45(bad); err == nil {
			t.Fatalf("%q decoded", bad)
		}
	}
}

func TestNormalizeCode(t *testing.T) {
	cases := map[string]string{
		"7kq2m-x9d4r":   "7KQ2MX9D4R",
		" 7KQ2M X9D4R ": "7KQ2MX9D4R",
		"OIL00-11111":   "01100" + "11111",
		"7KQ2M-X9D4U":   "",
	}
	for in, want := range cases {
		if got := normalizeCode(in); got != want {
			t.Fatalf("%q: got %q, want %q", in, got, want)
		}
	}
	seen := map[string]bool{}
	for range 50 {
		c, err := NewCode()
		if err != nil || len(normalizeCode(c)) != codeLength {
			t.Fatalf("code %q: %v", c, err)
		}
		seen[c] = true
	}
	if len(seen) < 50 {
		t.Fatal("codes repeat")
	}
}
