package transfer

import (
	"crypto/rand"
	"strings"
)

// codeAlphabet is Crockford's base32: no I, L, O or U, so the code reads
// aloud and types without mix-ups.
const codeAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

// codeLength is the characters in a code: 50 bits.
const codeLength = 10

// NewCode returns a fresh one time code, shown as two groups of five
// ("7KQ2M-X9D4R").
func NewCode() (string, error) {
	raw := make([]byte, codeLength)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	var sb strings.Builder
	for i, b := range raw {
		if i == codeLength/2 {
			sb.WriteByte('-')
		}
		sb.WriteByte(codeAlphabet[b&31])
	}
	return sb.String(), nil
}

// normalizeCode turns what the user typed into the code's ten characters:
// case, spaces and dashes do not matter, and the letters Crockford's
// alphabet leaves out are read as the digits they look like. Anything else
// makes the result the wrong length, so it never opens a transfer.
func normalizeCode(typed string) string {
	var sb strings.Builder
	for _, r := range strings.ToUpper(typed) {
		switch r {
		case ' ', '-', '\t':
			continue
		case 'O':
			r = '0'
		case 'I', 'L':
			r = '1'
		}
		if !strings.ContainsRune(codeAlphabet, r) {
			return ""
		}
		sb.WriteRune(r)
	}
	return sb.String()
}
