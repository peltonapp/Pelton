package phishing

import (
	"fmt"
	"strings"
)

// Hidden and text-direction characters: the ones that change how text reads
// without showing themselves. An override turns "invoice<RLO>fdp.exe" into
// what reads as "invoiceexe.pdf", and an invisible space splits "pay pal" so a
// filter looking for "paypal" misses it while the reader sees the word.

const (
	runeLRE  rune = 0x202a
	runeRLE  rune = 0x202b
	runePDF  rune = 0x202c
	runeLRO  rune = 0x202d
	runeRLO  rune = 0x202e
	runeLRI  rune = 0x2066
	runeRLI  rune = 0x2067
	runeFSI  rune = 0x2068
	runePDI  rune = 0x2069
	runeZWSP rune = 0x200b
	runeZWNJ rune = 0x200c
	runeZWJ  rune = 0x200d
	runeWJ   rune = 0x2060
	runeSHY  rune = 0x00ad
	runeBOM  rune = 0xfeff
)

// directionControl reports whether r is one of the embedding, override or
// isolate controls.
func directionControl(r rune) bool {
	return (r >= runeLRE && r <= runeRLO) || (r >= runeLRI && r <= runePDI)
}

// hiddenRunes marks, per rune of s, whether it is a hidden or text-direction
// character used to mislead. Overrides and the invisible spaces always are.
// Embeddings and isolates are only when unbalanced: properly closed ones are
// how software wraps a name in a sentence ("<FSI>Anna<PDI> replied"), and they
// cannot turn letters around. Joiners are only next to a Latin letter or
// digit: between emoji they build one picture, and in Persian or Indic text
// they are part of spelling.
func hiddenRunes(s string) []bool {
	rs := []rune(s)
	marks := make([]bool, len(rs))
	var open []int
	for i, r := range rs {
		switch r {
		case runeLRO, runeRLO, runeZWSP, runeWJ, runeSHY, runeBOM:
			marks[i] = true
		case runeZWJ, runeZWNJ:
			marks[i] = (i > 0 && asciiAlnum(rs[i-1])) || (i+1 < len(rs) && asciiAlnum(rs[i+1]))
		case runeLRE, runeRLE, runeLRI, runeRLI, runeFSI:
			open = append(open, i)
		case runePDF, runePDI:
			if n := len(open); n > 0 && closes(r, rs[open[n-1]]) {
				open = open[:n-1]
			} else {
				marks[i] = true
			}
		}
	}
	for _, i := range open {
		marks[i] = true
	}
	return marks
}

// closes reports whether closer ends the embedding or isolate opener started.
func closes(closer, opener rune) bool {
	if closer == runePDI {
		return opener == runeLRI || opener == runeRLI || opener == runeFSI
	}
	return opener == runeLRE || opener == runeRLE
}

func asciiAlnum(r rune) bool {
	return (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
}

// hasHidden reports whether s carries a hidden or text-direction character
// used to mislead, by the rules of hiddenRunes.
func hasHidden(s string) bool {
	for _, m := range hiddenRunes(s) {
		if m {
			return true
		}
	}
	return false
}

// reveal writes every direction control and every misleading hidden
// character in s as a visible code such as [U+202E], so a warning can show
// the text without the text rearranging itself.
func reveal(s string) string {
	marks := hiddenRunes(s)
	var b strings.Builder
	for i, r := range []rune(s) {
		if marks[i] || directionControl(r) {
			fmt.Fprintf(&b, "[U+%04X]", r)
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}
