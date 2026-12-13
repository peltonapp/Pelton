// Package mailcode finds the one-time code in a message: the six digits a
// sign-in asks for, a confirmation code, a TAN. It reads only the text it is
// given and guesses from wording, so it prefers to find nothing over handing
// back a number that is not a code.
package mailcode

import (
	"regexp"
	"strings"
)

// scanLimit is how much of a body is read. A code sits at the top of the mail
// that carries it.
const scanLimit = 4000

// reach is how far from a word like "code" a candidate may stand: after it,
// and before it for wording like "123456 is your code".
const (
	reachAfter  = 160
	reachBefore = 48
)

// keyword matches the words that announce a code, in the languages Pelton is
// translated into. Compounds such as Bestätigungscode end in one of them.
var keyword = regexp.MustCompile(`(?i)(code|otp\b|\bpin\b|\btan\b|one[- ]time pass|passwort|kennwort|código|codigo|codice|\bkod\b|код)`)

// notACode matches the kinds of code that are not for signing in. A keyword
// that follows one of these is skipped.
var notACode = regexp.MustCompile(`(?i)(promo|discount|coupon|voucher|gutschein|rabatt|zip|post|postal|bar|qr|tracking|source|area|country|dress|error|status|html|morse|referral|invite|einladungs|aktions)[\s-]?$`)

// candidate matches what a code can look like: digits, digits in two groups,
// or capitals mixed with digits.
var candidate = regexp.MustCompile(`[A-Z0-9]{4,8}|\d{3}[ -]\d{3}\b`)

// Has reports whether text is worth reading for a code at all. It is cheap,
// so a caller can skip preparing a body that would not be read.
func Has(text string) bool {
	return keyword.MatchString(text)
}

// Find returns the code a message with this subject and plain text body
// carries, without spaces or hyphens, or "" when it has none.
func Find(subject, body string) string {
	if len(body) > scanLimit {
		body = body[:scanLimit]
	}
	if code := find(subject); code != "" {
		return code
	}
	return find(body)
}

func find(text string) string {
	words := keyword.FindAllStringIndex(text, -1)
	if len(words) == 0 {
		return ""
	}
	var kept [][]int
	for _, w := range words {
		if !notACode.MatchString(text[max(0, w[0]-16):w[0]]) {
			kept = append(kept, w)
		}
	}
	if len(kept) == 0 {
		return ""
	}
	best, bestDistance := "", -1
	for _, c := range candidate.FindAllStringIndex(text, -1) {
		code, ok := accept(text, c[0], c[1])
		if !ok {
			continue
		}
		for _, w := range kept {
			distance := -1
			switch {
			case c[0] >= w[1] && c[0]-w[1] <= reachAfter:
				distance = c[0] - w[1]
			case c[1] <= w[0] && w[0]-c[1] <= reachBefore:
				// a code ahead of its keyword is the less usual order.
				distance = (w[0] - c[1]) * 2
			}
			if distance >= 0 && (bestDistance < 0 || distance < bestDistance) {
				best, bestDistance = code, distance
			}
		}
	}
	return best
}

// accept decides whether the candidate at text[start:end] can be a code and
// returns it cleaned up.
func accept(text string, start, end int) (string, bool) {
	raw := text[start:end]
	if start > 0 && joins(text[start-1], true) {
		return "", false
	}
	if end < len(text) && joins(text[end], false) {
		return "", false
	}
	// part of a longer number, a date, a time, an amount or a version.
	if end+1 < len(text) && strings.ContainsRune(".,:/", rune(text[end])) && isDigit(text[end+1]) {
		return "", false
	}
	if start > 1 && strings.ContainsRune(".,:/", rune(text[start-1])) && isDigit(text[start-2]) {
		return "", false
	}
	code := strings.NewReplacer(" ", "", "-", "").Replace(raw)
	digits, letters := 0, 0
	for i := 0; i < len(code); i++ {
		if isDigit(code[i]) {
			digits++
		} else {
			letters++
		}
	}
	if letters == 0 {
		if len(code) == 4 && (strings.HasPrefix(code, "19") || strings.HasPrefix(code, "20")) {
			return "", false
		}
		return code, true
	}
	// capitals alone are a word, and one digit is more often a product name.
	if len(code) < 6 || digits < 2 {
		return "", false
	}
	return code, true
}

// joins reports whether the byte next to a candidate makes it part of
// something longer: a word, an address, a phone number, a reference.
func joins(c byte, before bool) bool {
	switch {
	case c >= 0x80, isDigit(c), c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z':
		return true
	case c == '_', c == '@', c == '#', c == '$', c == '%', c == '=', c == '/':
		return true
	case before && (c == '+' || c == '-' || c == '.'):
		return true
	case !before && c == '-':
		return true
	}
	return false
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }
