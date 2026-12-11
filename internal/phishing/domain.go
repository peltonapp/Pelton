package phishing

import (
	"errors"
	"slices"
	"strings"
	"unicode"

	"golang.org/x/net/idna"
	"golang.org/x/net/publicsuffix"
)

// domainOf returns the lowercased domain part of an address, or the input
// itself when it is already a bare domain. Angle brackets and trailing dots go.
func domainOf(addr string) string {
	s := strings.ToLower(strings.TrimSpace(addr))
	s = strings.Trim(s, "<>")
	if _, after, ok := strings.CutLast(s, "@"); ok {
		s = after
	}
	return strings.Trim(s, ". ")
}

// registrable returns the domain a name is registered under, so mail.paypal.com
// and paypal.com compare as the same organisation while paypal.com.evil.tld does
// not. It falls back to the input when the public suffix list has nothing to
// say, which keeps unusual internal domains working.
func registrable(domain string) string {
	if domain == "" {
		return ""
	}
	if etld1, err := publicsuffix.EffectiveTLDPlusOne(domain); err == nil {
		return etld1
	}
	return domain
}

// sameOrg reports whether two domains belong to the same registrable domain.
func sameOrg(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return registrable(a) == registrable(b)
}

// punycode reports whether any label of the domain is punycode, which is how an
// address made of lookalike characters reaches the wire. Not suspicious on its
// own: plenty of legitimate mail comes from internationalised domains.
func punycode(domain string) bool {
	for label := range strings.SplitSeq(domain, ".") {
		if strings.HasPrefix(label, "xn--") {
			return true
		}
	}
	return false
}

// unicodeDomain renders a punycode domain back to the characters it stands for,
// so a warning can show what the address is pretending to be rather than the
// encoded form nobody can read. Returns the input unchanged when it does not
// decode.
func unicodeDomain(domain string) string {
	decoded, err := idna.ToUnicode(domain)
	if err != nil {
		return domain
	}
	return decoded
}

// skeleton is a domain reduced to what it looks like rather than what it is:
// unicode form, confusables folded (see confusables.go), and the characters an
// eye skips over removed. Two domains with the same skeleton are visually the
// same string.
func skeleton(domain string) string {
	s := confusableSkeleton(unicodeDomain(domain))
	return strings.NewReplacer("-", "", ".", "").Replace(s)
}

// lookalike reports whether candidate is trying to pass as known: the same
// string to the eye, the same name under another suffix, the known domain
// buried in a longer one, or one small edit away. An exact match is not a
// lookalike, it is the real thing, and so is a subdomain of it.
func lookalike(candidate, known string) bool {
	return lookalikeStrength(candidate, known) > 0
}

// lookalikeStrength grades the resemblance. A domain that reads as the known
// one, character for character, is a different thing from the same name under
// another suffix: plenty of organisations own both the .com and the .org, so
// that one is worth mentioning and not worth accusing anybody over.
//
// Containing the known name with more letters around it is not a resemblance
// by itself: appleid.com, googlemail.com and microsoftonline.com belong to the
// companies whose names they carry. See brandWithWord for the narrower case.
func lookalikeStrength(candidate, known string) weight {
	if confusedWith(candidate, known) {
		return strong
	}
	c, k := registrable(candidate), registrable(known)
	if c == "" || k == "" || c == k {
		return 0
	}
	cn, kn := nameOf(c), nameOf(k)
	if cn != "" && kn != "" && readsAs(skeleton(cn), skeleton(kn)) {
		return strong
	}
	// the same name under a different suffix, as in paypal.co for paypal.com.
	if cn != "" && cn == kn {
		return medium
	}
	return 0
}

// confusedWith reports whether candidate is built to be mistaken for known by
// the eye rather than by a typo: the known domain buried in a longer one, or
// the same skeleton (homoglyphs, digits for letters, rn for m) on the whole
// registrable domain or on its name under any suffix.
func confusedWith(candidate, known string) bool {
	c, k := registrable(candidate), registrable(known)
	if c == "" || k == "" || c == k {
		return false
	}
	// the known domain sitting inside a longer one, as in paypal.com.evil.test.
	// Written that way it reads as the real domain to anyone scanning the
	// address, and it is not a subdomain of it: the registrable part is the
	// attacker's.
	if strings.Contains("."+strings.ToLower(candidate)+".", "."+k+".") {
		return true
	}
	if skeleton(c) == skeleton(k) {
		return true
	}
	cn, kn := nameOf(c), nameOf(k)
	return cn != "" && kn != "" && cn != kn && skeleton(cn) == skeleton(kn)
}

// readsAs reports whether the name candidate is one edit from known that a
// reader skims past: two neighbouring letters swapped, a letter doubled or
// dropped, one letter swapped for a similar-looking one, a vowel for another
// vowel on a longer name, or any one edit on a name long enough that no other
// real name sits one letter away. An arbitrary letter on a short name is a
// different word: slack and stack, notion and motion are different companies.
func readsAs(candidate, known string) bool {
	n := len([]rune(known))
	if n < 4 || candidate == known {
		return false
	}
	if transposed(candidate, known) || sameCollapsed(candidate, known) {
		return true
	}
	if a, b, ok := substitution(candidate, known); ok {
		switch {
		case similarLetters[[2]rune{a, b}] || similarLetters[[2]rune{b, a}]:
			return true
		case n >= 6 && isVowel(a) && isVowel(b):
			return true
		}
		return n >= 9
	}
	return n >= 8 && editDistanceAtMost(candidate, known, 1)
}

// similarLetters are pairs that look alike in the fonts a mail client uses and
// that the skeleton does not already fold.
var similarLetters = map[[2]rune]bool{
	{'c', 'e'}: true, {'u', 'v'}: true, {'n', 'h'}: true, {'g', 'q'}: true,
	{'b', 'd'}: true, {'p', 'q'}: true, {'j', 'l'}: true, {'c', 'o'}: true,
}

func isVowel(r rune) bool {
	return strings.ContainsRune("aeiouy", r)
}

// substitution returns the one pair of differing letters when a and b have
// the same length and differ in exactly one position.
func substitution(a, b string) (rune, rune, bool) {
	ra, rb := []rune(a), []rune(b)
	if len(ra) != len(rb) {
		return 0, 0, false
	}
	at := -1
	for i := range ra {
		if ra[i] != rb[i] {
			if at >= 0 {
				return 0, 0, false
			}
			at = i
		}
	}
	if at < 0 {
		return 0, 0, false
	}
	return ra[at], rb[at], true
}

// transposed reports whether a and b differ only by one pair of neighbouring
// characters swapped.
func transposed(a, b string) bool {
	ra, rb := []rune(a), []rune(b)
	if len(ra) != len(rb) || a == b {
		return false
	}
	for i := 0; i < len(ra)-1; i++ {
		if ra[i] == rb[i] {
			continue
		}
		return ra[i] == rb[i+1] && ra[i+1] == rb[i] && string(ra[i+2:]) == string(rb[i+2:])
	}
	return false
}

// sameCollapsed reports whether a and b are the same once every run of a
// repeated character is read as one: a doubled or a dropped letter.
func sameCollapsed(a, b string) bool {
	return a != b && collapse(a) == collapse(b)
}

func collapse(s string) string {
	var out []rune
	for _, r := range s {
		if len(out) > 0 && out[len(out)-1] == r {
			continue
		}
		out = append(out, r)
	}
	return string(out)
}

// baitWords are what a lookalike adds to a real name to look official. Words
// real companies put next to their own names on their own domains (id, mail,
// online, team, info) are left out: appleid.com and googlemail.com are genuine.
var baitWords = []string{
	"secure", "security", "login", "signin", "verify", "verification", "account", "accounts",
	"support", "billing", "payment", "update", "alert", "alerts", "helpdesk", "auth",
}

// brandWithWord reports whether the registrable domain candidate is the name
// of known with one of the bait words written before or after it, as in
// paypal-secure.com. That is worth a mention but not a near-copy: nothing in
// it is meant to fool the eye, and the name stays readable for what it is.
func brandWithWord(candidate, known string) bool {
	c, k := registrable(candidate), registrable(known)
	if c == "" || k == "" || c == k {
		return false
	}
	cn, kn := nameOf(c), nameOf(k)
	if len(kn) < 4 || cn == "" {
		return false
	}
	cn = strings.ReplaceAll(cn, "-", "")
	for _, w := range baitWords {
		if cn == kn+w || cn == w+kn {
			return true
		}
	}
	return false
}

// MixedScript reports whether any label of the domain mixes Latin letters
// with Cyrillic, Greek or Armenian ones, which no ordinary name does and every
// homoglyph attack needs.
func MixedScript(domain string) bool {
	return slices.ContainsFunc(strings.Split(unicodeDomain(domainOf(domain)), "."), mixesScripts)
}

// mixesScripts reports whether one word holds Latin letters and letters of
// the scripts drawn like them.
func mixesScripts(word string) bool {
	var latin, other bool
	for _, r := range word {
		switch {
		case unicode.Is(unicode.Latin, r):
			latin = true
		case unicode.In(r, unicode.Cyrillic, unicode.Greek, unicode.Armenian):
			other = true
		}
	}
	return latin && other
}

// LookalikeOf returns the known domain candidate imitates and whether the
// resemblance is strong, checking against every domain in known. A candidate
// that is itself one of the known domains imitates nobody: two organisations
// the user writes to are both real, however alike their names.
func LookalikeOf(candidate string, known []string) (string, bool) {
	best, w := closestLookalike(domainOf(candidate), known)
	return best, w == strong
}

// closestLookalike returns the domain in known that candidate resembles most
// and how strongly. A candidate that is one of the known domains, or a
// subdomain of one, imitates nobody.
func closestLookalike(candidate string, known []string) (string, weight) {
	c := registrable(candidate)
	if c == "" || isOneOf(c, known) {
		return "", 0
	}
	var best string
	var bestWeight weight
	for _, k := range known {
		if w := lookalikeStrength(candidate, domainOf(k)); w > bestWeight {
			best, bestWeight = registrable(domainOf(k)), w
		}
	}
	return best, bestWeight
}

// isOneOf reports whether the registrable domain c belongs to any of the
// addresses or domains in known.
func isOneOf(c string, known []string) bool {
	return slices.ContainsFunc(known, func(k string) bool { return registrable(domainOf(k)) == c })
}

// UnicodeDomain renders a punycode domain in the characters it stands for.
func UnicodeDomain(domain string) string {
	return unicodeDomain(domain)
}

// editDistanceAtMost reports whether a and b are within max insertions,
// deletions or substitutions of each other. It bails out as soon as the row
// minimum exceeds max, so a long pair of unrelated names costs little.
func editDistanceAtMost(a, b string, max int) bool {
	ra, rb := []rune(a), []rune(b)
	if abs(len(ra)-len(rb)) > max {
		return false
	}
	prev := make([]int, len(rb)+1)
	curr := make([]int, len(rb)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ra); i++ {
		curr[0] = i
		best := curr[0]
		for j := 1; j <= len(rb); j++ {
			cost := 1
			if ra[i-1] == rb[j-1] {
				cost = 0
			}
			curr[j] = min(prev[j]+1, min(curr[j-1]+1, prev[j-1]+cost))
			if curr[j] < best {
				best = curr[j]
			}
		}
		if best > max {
			return false
		}
		prev, curr = curr, prev
	}
	return prev[len(rb)] <= max
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

// nameOf returns a registrable domain without its public suffix: the label the
// owner actually chose. "paypal.co.uk" gives "paypal".
func nameOf(registrableDomain string) string {
	suffix, _ := publicsuffix.PublicSuffix(registrableDomain)
	name := strings.TrimSuffix(registrableDomain, "."+suffix)
	if name == registrableDomain {
		return ""
	}
	return name
}

// publicSuffixCheck reports whether a string is a plausible domain by asking
// the public suffix list, so anchor text like "3.14" or "e.g" is not read as a
// host.
func publicSuffixCheck(host string) (string, error) {
	// icann=false covers both a private suffix and a tld nobody has registered,
	// which is what "3.14" and "e.g" look like. Requiring the icann list keeps
	// prose from being read as a location.
	if _, icann := publicsuffix.PublicSuffix(host); !icann {
		return "", errNotADomain
	}
	return publicsuffix.EffectiveTLDPlusOne(host)
}

// errNotADomain marks a string the public suffix list does not recognise.
var errNotADomain = errors.New("phishing: not a registrable domain")
