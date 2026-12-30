package transfer

import (
	"errors"
	"strings"
)

// base45 is RFC 9285's alphabet, which is exactly the character set of a QR
// code's alphanumeric mode, so encoded data packs at 5.5 bits a character
// instead of the 8 of byte mode.
const base45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"

var errBase45 = errors.New("transfer: not valid base45")

// encode45 encodes b in base45 (RFC 9285).
func encode45(b []byte) string {
	var sb strings.Builder
	sb.Grow(len(b)/2*3 + 2)
	for i := 0; i+1 < len(b); i += 2 {
		n := int(b[i])*256 + int(b[i+1])
		sb.WriteByte(base45[n%45])
		sb.WriteByte(base45[n/45%45])
		sb.WriteByte(base45[n/2025])
	}
	if len(b)%2 == 1 {
		n := int(b[len(b)-1])
		sb.WriteByte(base45[n%45])
		sb.WriteByte(base45[n/45])
	}
	return sb.String()
}

// decode45 reverses encode45, refusing anything it could not have written.
func decode45(s string) ([]byte, error) {
	if len(s)%3 == 1 {
		return nil, errBase45
	}
	out := make([]byte, 0, len(s)/3*2+1)
	for i := 0; i < len(s); i += 3 {
		end := min(i+3, len(s))
		n, weight := 0, 1
		for j := i; j < end; j++ {
			v := strings.IndexByte(base45, s[j])
			if v < 0 {
				return nil, errBase45
			}
			n += v * weight
			weight *= 45
		}
		if end-i == 3 {
			if n > 0xffff {
				return nil, errBase45
			}
			out = append(out, byte(n>>8), byte(n))
		} else {
			if n > 0xff {
				return nil, errBase45
			}
			out = append(out, byte(n))
		}
	}
	return out, nil
}
