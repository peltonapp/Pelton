package phishing

import (
	"strings"
	"testing"

	"golang.org/x/net/idna"
)

// cp builds a string from code points, so the invisible characters these
// tests are about never sit raw in the source.
func cp(rs ...rune) string { return string(rs) }

var (
	rlo  = cp(0x202e)
	rli  = cp(0x2067)
	fsi  = cp(0x2068)
	pdi  = cp(0x2069)
	zwsp = cp(0x200b)
	zwj  = cp(0x200d)
	zwnj = cp(0x200c)
	shy  = cp(0x00ad)
	bom  = cp(0xfeff)
)

func signalOf(r Report, k Kind) (Signal, bool) {
	for _, s := range r.Signals {
		if s.Kind == k {
			return s, true
		}
	}
	return Signal{}, false
}

// TestAppleRelayIsNotANearCopyOfApple: Hide My Email mail comes from
// privaterelay.appleid.com, a registrable domain of its own that only contains
// the brand. It was once flagged as a near-copy of apple.com because "id" was
// read as a word added to the name.
func TestAppleRelayIsNotANearCopyOfApple(t *testing.T) {
	got := Analyse(Message{
		From:     "notifications_at_replit_com_abcd1234@privaterelay.appleid.com",
		FromName: "Replit",
		Subject:  "Your weekly summary",
		Auth: Auth{
			SPF: "pass", SPFDomain: "privaterelay.appleid.com",
			DKIM: "pass", DKIMDomain: "privaterelay.appleid.com", DMARC: "pass",
		},
		Correspondents: map[string]string{"support@apple.com": "apple support"},
	})
	if got.Level != LevelNone || len(got.Signals) != 0 {
		t.Errorf("Level = %q with signals %v, want nothing", got.Level, kinds(got))
	}
}

func TestReferenceLookalikes(t *testing.T) {
	cyrillicApple := cp(0x0430) + "pple.com"
	encoded, err := idna.ToASCII(cyrillicApple)
	if err != nil || !strings.HasPrefix(encoded, "xn--") {
		t.Fatalf("ToASCII(%q) = %q, %v", cyrillicApple, encoded, err)
	}
	tests := []struct {
		from, want string
	}{
		{"security@rnicrosoft.com", "microsoft.com"},
		{"x@micros0ft.com", "microsoft.com"},
		{"x@" + cyrillicApple, "apple.com"},
		{"x@" + encoded, "apple.com"},
		{"x@paypa1.com", "paypal.com"},
		{"x@g00gle.com", "google.com"},
		{"x@arnazon.de", "amazon.de"},
		{"x@paypal.com.verify-login.test", "paypal.com"},
	}
	for _, tt := range tests {
		got := Analyse(Message{From: tt.from, Auth: Auth{DMARC: "pass"}})
		s, ok := signalOf(got, KindLookalikeBrand)
		if !ok || s.Detail != tt.want {
			t.Errorf("%s: signals %v, want lookalike_brand of %s", tt.from, got.Signals, tt.want)
		}
		if got.Level != LevelWarning {
			t.Errorf("%s: Level = %q, want warning", tt.from, got.Level)
		}
	}

	quiet := []string{
		"x@microsoft.com", "x@login.microsoft.com", "x@mail.google.com", "x@amazon.de",
		"x@marketplace.amazon.co.uk", "x@privaterelay.appleid.com", "x@googlemail.com",
		"x@microsoftonline.com", "x@github.com", "x@netlify.com", "x@shopify.com",
		"x@apply.com", "x@paypal.de", "x@amazon.xyz",
	}
	for _, from := range quiet {
		got := Analyse(Message{From: from, Auth: Auth{DMARC: "pass"}})
		if _, ok := signalOf(got, KindLookalikeBrand); ok {
			t.Errorf("%s: called a lookalike of a reference domain: %v", from, got.Signals)
		}
	}
}

// TestCorrespondentDomainsAreNotBrandLookalikes: a domain the user writes to is
// real to them, whatever it resembles.
func TestCorrespondentDomainsAreNotBrandLookalikes(t *testing.T) {
	got := Analyse(Message{
		From: "x@paypa1.com", Auth: Auth{DMARC: "pass"},
		Correspondents: map[string]string{"y@paypa1.com": ""},
	})
	if len(got.Signals) != 0 {
		t.Errorf("signals %v, want none", kinds(got))
	}
}

func TestBrandWithWordIsOnlyACaution(t *testing.T) {
	for _, from := range []string{"x@paypal-secure.com", "x@secure-paypal.com", "x@paypalsupport.com", "x@microsoft-login.com"} {
		got := Analyse(Message{From: from, Auth: Auth{DMARC: "pass"}})
		if !hasKind(got, KindBrandInDomain) || got.Level != LevelCaution {
			t.Errorf("%s: Level = %q with %v, want a brand_in_domain caution", from, got.Level, kinds(got))
		}
	}
	for _, from := range []string{"x@appleid.com", "x@googlemail.com", "x@paypalmail.com", "x@upsupport.com"} {
		got := Analyse(Message{From: from, Auth: Auth{DMARC: "pass"}})
		if hasKind(got, KindBrandInDomain) {
			t.Errorf("%s: flagged as a brand with a word: %v", from, kinds(got))
		}
	}
}

func TestHiddenCharacters(t *testing.T) {
	flagged := []struct {
		name string
		msg  Message
		want string
	}{
		{"override in the name", Message{From: "a@example.com", FromName: "Invoice " + rlo + "fdp.exe"}, "Invoice [U+202E]fdp.exe"},
		{"zero width space in the subject", Message{From: "a@example.com", Subject: "Pay" + zwsp + "Pal account"}, "Pay[U+200B]Pal account"},
		{"soft hyphen in the address", Message{From: "pay" + shy + "pal@example.com"}, "pay[U+00AD]pal@example.com"},
		{"joiner inside a latin word", Message{From: "a@example.com", FromName: "Pay" + zwj + "Pal"}, "Pay[U+200D]Pal"},
		{"unclosed isolate", Message{From: "a@example.com", FromName: rli + "exe.pdf"}, "[U+2067]exe.pdf"},
		{"byte order mark inside text", Message{From: "a@example.com", Subject: "Hello" + bom + " there"}, "Hello[U+FEFF] there"},
	}
	for _, tt := range flagged {
		got := Analyse(tt.msg)
		s, ok := signalOf(got, KindHiddenCharacters)
		if !ok {
			t.Errorf("%s: signals %v, want hidden_characters", tt.name, kinds(got))
			continue
		}
		if s.Detail != tt.want {
			t.Errorf("%s: detail %q, want %q", tt.name, s.Detail, tt.want)
		}
		if got.Level != LevelWarning {
			t.Errorf("%s: Level = %q, want warning", tt.name, got.Level)
		}
	}

	quiet := []struct {
		name string
		msg  Message
	}{
		{"a closed isolate around a name", Message{From: "notification@facebookmail.com", Subject: fsi + "Anna" + pdi + " commented on your post"}},
		{"an emoji sequence", Message{From: "a@example.com", Subject: "Family " + cp(0x1F468) + zwj + cp(0x1F469) + zwj + cp(0x1F467)}},
		{"a persian non-joiner", Message{From: "a@example.com", FromName: "می" + zwnj + "خواهم"}},
		{"plain text", Message{From: "a@example.com", FromName: "Anna Beck", Subject: "Lunch?"}},
	}
	for _, tt := range quiet {
		if got := Analyse(tt.msg); hasKind(got, KindHiddenCharacters) {
			t.Errorf("%s: flagged as hidden characters", tt.name)
		}
	}
}

func TestMixedScriptName(t *testing.T) {
	got := Analyse(Message{From: "a@example.com", FromName: "Pаypal Support"})
	if !hasKind(got, KindMixedScriptName) || got.Level != LevelCaution {
		t.Errorf("Level = %q with %v, want a mixed_script_name caution", got.Level, kinds(got))
	}
	for _, name := range []string{"Jürgen Müller", "Ελένη Smith", "Иван Petrov", "Zoë"} {
		if got := Analyse(Message{From: "a@example.com", FromName: name}); hasKind(got, KindMixedScriptName) {
			t.Errorf("%q: flagged as mixing alphabets", name)
		}
	}
}

func TestNameShowsAnotherDomain(t *testing.T) {
	tests := []struct {
		name, from string
		want       string
		level      string
	}{
		{"PayPal.com", "service@mailer.example", "paypal.com", LevelWarning},
		{"support@paypal.com", "x7f2@mailer.example", "support@paypal.com", LevelWarning},
		{"Heise.de Newsletter", "news@mailer.example", "heise.de", LevelCaution},
	}
	for _, tt := range tests {
		got := Analyse(Message{From: tt.from, FromName: tt.name, Auth: Auth{DMARC: "pass"}})
		s, ok := signalOf(got, KindNameShowsAddress)
		if !ok || s.Detail != tt.want || got.Level != tt.level {
			t.Errorf("%q from %s: Level = %q with %v, want name_shows_address %q at %q", tt.name, tt.from, got.Level, got.Signals, tt.want, tt.level)
		}
	}

	quiet := []struct{ name, from string }{
		{"Booking.com", "noreply@mailer.booking.com"},
		{"J.R.R. Tolkien", "jrr@example.com"},
		{"Dr. Anna Beck", "anna@example.com"},
		{"Replit <notifications_at_replit_com_abcd@privaterelay.appleid.com>", "notifications_at_replit_com_abcd@privaterelay.appleid.com"},
	}
	for _, tt := range quiet {
		if got := Analyse(Message{From: tt.from, FromName: tt.name}); hasKind(got, KindNameShowsAddress) {
			t.Errorf("%q from %s: flagged: %v", tt.name, tt.from, got.Signals)
		}
	}
}

func TestConfusableSkeleton(t *testing.T) {
	same := []struct{ a, b string }{
		{"rnicrosoft", "microsoft"},
		{"vvhatsapp", "whatsapp"},
		{"clropbox", "dropbox"},
		{"PAYPAL", "paypal"},
		{"раураl", "paypal"}, // cyrillic
		{"ｇｏｏｇｌｅ", "google"}, // fullwidth
		{"g00gle", "google"},
		{"αpple", "apple"}, // greek alpha
		{"Iinkedin", "linkedin"},
		{"paypa1", "paypal"},
	}
	for _, tt := range same {
		if a, b := confusableSkeleton(tt.a), confusableSkeleton(tt.b); a != b {
			t.Errorf("skeletons of %q and %q differ: %q, %q", tt.a, tt.b, a, b)
		}
	}
	different := []struct{ a, b string }{
		{"github", "gitlab"},
		{"slack", "stack"},
		{"nnicrosoft", "microsoft"},
		{"apply", "apple"},
	}
	for _, tt := range different {
		if confusableSkeleton(tt.a) == confusableSkeleton(tt.b) {
			t.Errorf("%q and %q share a skeleton", tt.a, tt.b)
		}
	}
}
