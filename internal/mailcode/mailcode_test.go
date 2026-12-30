package mailcode

import "testing"

func TestFind(t *testing.T) {
	cases := []struct {
		name, subject, body, want string
	}{
		{"code in the subject", "123456 is your verification code", "", "123456"},
		{"code after the keyword", "Sign in", "Your verification code is 482913. It expires in 10 minutes.", "482913"},
		{"code on its own line", "Confirm your address", "Use this code to finish signing in:\n\n  739201\n\nIf this was not you, ignore this mail.", "739201"},
		{"two groups", "Your code", "Enter the code 123 456 to continue.", "123456"},
		{"hyphenated groups", "Your code", "Your security code: 123-456", "123456"},
		{"letters and digits", "Login", "Your login code is X7K29Q. Do not share it.", "X7K29Q"},
		{"four digits", "PIN", "Your PIN is 4821.", "4821"},
		{"eight digits", "Verify", "Verification code: 12345678", "12345678"},
		{"german", "Ihr Bestätigungscode", "Ihr Bestätigungscode lautet 558210 und ist 5 Minuten gültig.", "558210"},
		{"tan", "Ihre TAN", "Die TAN für Ihren Auftrag: 904417", "904417"},
		{"spanish", "Código de verificación", "Tu código es 771204.", "771204"},
		{"the nearest number wins", "Code", "Order 5521987 was placed in 2026. Your code: 664201. Call 030 1234567.", "664201"},
		{"otp", "OTP", "Use OTP 918273 to log in.", "918273"},

		{"no keyword", "Invoice 482913", "Your invoice 482913 is attached. Total 120,00.", ""},
		{"a year is not a code", "Code of conduct", "Our code of conduct was updated in 2026.", ""},
		{"a promo code is not a code", "20% off", "Use promo code SAVE2026 at checkout.", ""},
		{"a zip code is not a code", "Delivery", "We deliver to zip code 53111 from Monday.", ""},
		{"an amount is not a code", "Your code review", "The code review cost 1500,00 this month.", ""},
		{"a time is not a code", "Code freeze", "Code freeze starts at 1730:00 sharp.", ""},
		{"a phone number is not a code", "Access code", "Questions about your code? Call +49228123456.", ""},
		{"a word in capitals is not a code", "Code", "Your code is PRIVATE and stays with you.", ""},
		{"too far from the keyword", "Newsletter", "We rewrote our code base. Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua. At vero eos et accusam. Ticket 482913.", ""},
		{"empty", "", "", ""},
	}
	for _, c := range cases {
		if got := Find(c.subject, c.body); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestHas(t *testing.T) {
	if !Has("Your verification code") || !Has("Ihr Bestätigungscode") {
		t.Error("a mail that names a code was not recognised")
	}
	if Has("Lunch on Friday?") {
		t.Error("a mail without any such word was recognised")
	}
}

func TestFindReadsOnlyTheTopOfALongBody(t *testing.T) {
	long := make([]byte, scanLimit)
	for i := range long {
		long[i] = 'x'
	}
	if got := Find("Hello", string(long)+" Your code is 123456."); got != "" {
		t.Errorf("read past the limit: %q", got)
	}
}
