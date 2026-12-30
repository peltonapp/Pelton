package phishing

import (
	"strings"

	"golang.org/x/text/unicode/norm"
)

// The confusables table. The idea is the skeleton of Unicode TR39 (Unicode
// Security Mechanisms, section 4): map every character to the one it is
// mistaken for, and two strings with the same skeleton read as the same
// string. TR39 ships thousands of mappings; this keeps the ones that turn up in
// lookalike domains and display names: Cyrillic, Greek and Armenian letters
// drawn like Latin ones, and digits that pass for letters. Fullwidth and other
// compatibility forms are folded by NFKC before the table is read, so they need
// no rows of their own.

// confusableRunes maps one character to the Latin letter it passes for.
var confusableRunes = map[rune]rune{
	// digits and Latin letters that pass for other Latin letters.
	'0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b',
	'i': 'l', 'ı': 'l', 'ɩ': 'l', 'ɑ': 'a', 'ɡ': 'g',

	// Cyrillic.
	'а': 'a', 'с': 'c', 'ԁ': 'd', 'е': 'e', 'ё': 'e', 'һ': 'h', 'і': 'l', 'ї': 'l',
	'ј': 'j', 'к': 'k', 'ӏ': 'l', 'о': 'o', 'р': 'p', 'ԛ': 'q', 'ѕ': 's', 'у': 'y',
	'ԝ': 'w', 'х': 'x', 'ь': 'b', 'ү': 'y',

	// Greek.
	'α': 'a', 'ε': 'e', 'η': 'n', 'ι': 'l', 'κ': 'k', 'ν': 'v', 'ο': 'o',
	'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ϲ': 'c', 'ϳ': 'j',

	// Armenian.
	'հ': 'h', 'ո': 'n', 'ս': 'u', 'օ': 'o', 'ց': 'g',

	// Lisu, which has a capital-I lookalike used in the wild.
	'ꓲ': 'l',
}

// confusableSequences are runs of letters that read as one letter at mail
// client sizes. They are folded before the single characters, on the text as
// written, so "rn" becomes "m" but an "i" folded to "l" does not join a "c"
// into a "d".
var confusableSequences = strings.NewReplacer("rn", "m", "vv", "w", "cl", "d")

// confusableSkeleton reduces text to what it looks like: compatibility forms
// folded (fullwidth, ligatures, mathematical letters), lowercase, the letter
// sequences above folded, then every character in the table replaced.
func confusableSkeleton(s string) string {
	s = strings.ToLower(norm.NFKC.String(s))
	s = confusableSequences.Replace(s)
	return strings.Map(func(r rune) rune {
		if to, ok := confusableRunes[r]; ok {
			return to
		}
		return r
	}, s)
}
