package smtp

import (
	"fmt"
	"mime"
	"net/mail"
	"strings"
	"testing"
)

func TestDispositionKeepsAPlainNameAsItWas(t *testing.T) {
	if got := disposition("attachment", "doc.txt"); got != `attachment; filename="doc.txt"` {
		t.Errorf("got %q", got)
	}
}

func TestDispositionSurvivesAParser(t *testing.T) {
	names := []string{
		"doc.txt",
		`"Final" report.pdf`,
		`back\slash.txt`,
		"Übersicht 2026.pdf",
		"报告.docx",
		"semi;colon, comma.txt",
		"100% done (final).txt",
	}
	for _, name := range names {
		value := disposition("attachment", name)
		_, params, err := mime.ParseMediaType(value)
		if err != nil {
			t.Errorf("%q: %v (header %q)", name, err, value)
			continue
		}
		if params["filename"] != name {
			t.Errorf("%q read back as %q (header %q)", name, params["filename"], value)
		}
	}
}

func TestDispositionDropsLineBreaks(t *testing.T) {
	value := disposition("attachment", "a\r\nBcc: someone@example.com.txt")
	if strings.ContainsAny(value, "\r\n") {
		t.Errorf("a line break survived: %q", value)
	}
}

func TestDispositionGivesOldReadersAPlainName(t *testing.T) {
	value := disposition("attachment", "Übersicht.pdf")
	if !strings.Contains(value, `filename="_bersicht.pdf"`) {
		t.Errorf("no plain stand-in in %q", value)
	}
	for _, line := range strings.Split(value, "\r\n") {
		for i := 0; i < len(line); i++ {
			if line[i] >= 0x80 {
				t.Fatalf("raw 8-bit byte in header: %q", value)
			}
		}
	}
}

func TestAddressListFoldsBetweenAddresses(t *testing.T) {
	var addrs []Address
	for i := range 60 {
		addrs = append(addrs, Address{Name: fmt.Sprintf("Person Number %d", i), Email: fmt.Sprintf("person%d@example.com", i)})
	}
	value := formatAddressList(addrs)
	for _, line := range strings.Split("To: "+value, "\r\n") {
		if len(line) > 78 {
			t.Errorf("line of %d characters: %q", len(line), line)
		}
	}
	unfolded := strings.ReplaceAll(value, "\r\n", "")
	parsed, err := mail.ParseAddressList(unfolded)
	if err != nil {
		t.Fatal(err)
	}
	if len(parsed) != len(addrs) {
		t.Errorf("read back %d addresses, want %d", len(parsed), len(addrs))
	}
}

func TestAddressListStaysOnOneLineWhenShort(t *testing.T) {
	got := formatAddressList([]Address{{Email: "a@example.com"}, {Name: "Bea", Email: "b@example.com"}})
	want := `a@example.com, "Bea" <b@example.com>`
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}
