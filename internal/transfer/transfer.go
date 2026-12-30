// Package transfer moves mailboxes from one Pelton to another through QR
// codes shown on one screen and scanned by the other, with no network in
// between.
//
// A transfer is a Bundle, JSON-encoded and compressed, sealed with
// XChaCha20-Poly1305 under a key derived by Argon2id from a one time code of
// ten characters (50 bits). The code is shown next to the QR codes, never in
// them, so a photo of the codes alone is useless: the slow key derivation
// makes trying codes offline impractical, and the receiving side rejects a
// transfer after its expiry, which is part of the authenticated data.
//
// The sealed bytes are cut into parts, each one QR code in alphanumeric mode
// (base45), small enough for a phone camera to read off a screen. A transfer
// of many parts is shown one code after another; the parts can be scanned in
// any order.
package transfer

import (
	"bytes"
	"compress/flate"
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/chacha20poly1305"

	"github.com/peltonapp/Pelton/internal/credentials"
)

// Bundle is what one transfer carries.
type Bundle struct {
	Mailboxes []Mailbox `json:"m"`
}

// Mailbox is one account's settings and secret, and the private OpenPGP keys
// that go with it when the user asked for them.
type Mailbox struct {
	Email         string             `json:"e"`
	DisplayName   string             `json:"n,omitempty"`
	LocalLabel    string             `json:"l,omitempty"`
	UseLocalLabel bool               `json:"ul,omitempty"`
	Username      string             `json:"u,omitempty"`
	IMAPHost      string             `json:"ih"`
	IMAPPort      int                `json:"ip"`
	IMAPTLS       string             `json:"it,omitempty"`
	SMTPHost      string             `json:"sh"`
	SMTPPort      int                `json:"sp"`
	SMTPTLS       string             `json:"st,omitempty"`
	TrustedCerts  []string           `json:"tc,omitempty"`
	CAPEM         string             `json:"ca,omitempty"`
	Secret        credentials.Secret `json:"s"`
	// PGPKeys are exported OpenPGP keys with their private halves, still
	// protected by their own passphrases if they have one.
	PGPKeys [][]byte `json:"k,omitempty"`
}

const (
	// Prefix starts the text of every part's QR code.
	Prefix = "PLT1:"

	version = 1
	magic   = "PT"

	// TTL is how long a transfer can be opened after it was made.
	TTL = 10 * time.Minute

	// PartBytes is the most sealed bytes one part carries. With its header in
	// base45 that is a QR code of version 15 or less at medium error
	// correction, which phones read off a screen without trouble.
	PartBytes = 360

	// MaxParts is the most parts a transfer may have. More is a sequence too
	// long to scan comfortably; Seal refuses it with ErrTooLarge.
	MaxParts = 24

	// The Argon2id cost: deliberately slow, about half a second on a phone.
	kdfTime    = 3
	kdfMemory  = 64 * 1024
	kdfThreads = 4
	// The largest cost a received transfer may ask for, so a forged one
	// cannot make the phone allocate without bound.
	maxKDFTime   = 10
	maxKDFMemory = 256 * 1024

	saltSize   = 16
	idSize     = 8
	headerSize = len(magic) + 1 + idSize + 8 + 1 + 4 + 1 + saltSize + chacha20poly1305.NonceSizeX
	partHead   = idSize + 2

	maxPlain = 1 << 20
)

// Errors Open and Collector report.
var (
	ErrWrongCode = errors.New("transfer: the code does not open this transfer")
	ErrExpired   = errors.New("transfer: this transfer has expired")
	ErrTooLarge  = errors.New("transfer: too much to fit in a scannable sequence of codes")
	ErrNotPelton = errors.New("transfer: not a Pelton transfer code")
	ErrMalformed = errors.New("transfer: the transfer is damaged")
	ErrMixed     = errors.New("transfer: these codes belong to different transfers")
)

// Seal encrypts b under code and returns the text of each part's QR code.
// The transfer expires TTL after now.
func Seal(b Bundle, code string, now time.Time) ([]string, error) {
	key := normalizeCode(code)
	if len(key) != codeLength {
		return nil, ErrWrongCode
	}
	plain, err := compress(b)
	if err != nil {
		return nil, err
	}
	header := make([]byte, headerSize)
	copy(header, magic)
	header[2] = version
	id := header[3 : 3+idSize]
	salt := header[headerSize-saltSize-chacha20poly1305.NonceSizeX : headerSize-chacha20poly1305.NonceSizeX]
	nonce := header[headerSize-chacha20poly1305.NonceSizeX:]
	for _, buf := range [][]byte{id, salt, nonce} {
		if _, err := io.ReadFull(rand.Reader, buf); err != nil {
			return nil, err
		}
	}
	binary.BigEndian.PutUint64(header[3+idSize:], uint64(now.Add(TTL).Unix()))
	header[3+idSize+8] = kdfTime
	binary.BigEndian.PutUint32(header[3+idSize+9:], kdfMemory)
	header[3+idSize+13] = kdfThreads

	aead, err := chacha20poly1305.NewX(deriveKey(key, salt, kdfTime, kdfMemory, kdfThreads))
	if err != nil {
		return nil, err
	}
	sealed := aead.Seal(append([]byte(nil), header...), nonce, plain, header)

	count := (len(sealed) + PartBytes - 1) / PartBytes
	if count > MaxParts {
		return nil, ErrTooLarge
	}
	parts := make([]string, 0, count)
	for i := range count {
		chunk := sealed[i*PartBytes : min((i+1)*PartBytes, len(sealed))]
		part := make([]byte, 0, partHead+len(chunk))
		part = append(part, id...)
		part = append(part, byte(i), byte(count))
		part = append(part, chunk...)
		parts = append(parts, Prefix+encode45(part))
	}
	return parts, nil
}

// Open decrypts a transfer put back together by a Collector. It fails with
// ErrExpired once the transfer's expiry has passed, before and after
// checking the code, and with ErrWrongCode for a wrong code or anything
// changed in transit.
func Open(sealed []byte, code string, now time.Time) (Bundle, error) {
	if len(sealed) < headerSize+chacha20poly1305.Overhead || string(sealed[:2]) != magic {
		return Bundle{}, ErrMalformed
	}
	if sealed[2] != version {
		return Bundle{}, fmt.Errorf("transfer: made by a newer Pelton (format %d)", sealed[2])
	}
	header := sealed[:headerSize]
	expiry := time.Unix(int64(binary.BigEndian.Uint64(header[3+idSize:])), 0)
	if !now.Before(expiry) {
		return Bundle{}, ErrExpired
	}
	t := uint32(header[3+idSize+8])
	m := binary.BigEndian.Uint32(header[3+idSize+9:])
	p := header[3+idSize+13]
	if t == 0 || t > maxKDFTime || m == 0 || m > maxKDFMemory || p == 0 {
		return Bundle{}, ErrMalformed
	}
	key := normalizeCode(code)
	if len(key) != codeLength {
		return Bundle{}, ErrWrongCode
	}
	salt := header[headerSize-saltSize-chacha20poly1305.NonceSizeX : headerSize-chacha20poly1305.NonceSizeX]
	nonce := header[headerSize-chacha20poly1305.NonceSizeX:]
	aead, err := chacha20poly1305.NewX(deriveKey(key, salt, t, m, p))
	if err != nil {
		return Bundle{}, err
	}
	plain, err := aead.Open(nil, nonce, sealed[headerSize:], header)
	if err != nil {
		return Bundle{}, ErrWrongCode
	}
	return decompress(plain)
}

func deriveKey(code string, salt []byte, t, m uint32, p uint8) []byte {
	return argon2.IDKey([]byte(code), salt, t, m, p, chacha20poly1305.KeySize)
}

func compress(b Bundle) ([]byte, error) {
	raw, err := json.Marshal(b)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w, err := flate.NewWriter(&buf, flate.BestCompression)
	if err != nil {
		return nil, err
	}
	if _, err := w.Write(raw); err != nil {
		return nil, err
	}
	if err := w.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func decompress(plain []byte) (Bundle, error) {
	raw, err := io.ReadAll(io.LimitReader(flate.NewReader(bytes.NewReader(plain)), maxPlain+1))
	if err != nil || len(raw) > maxPlain {
		return Bundle{}, ErrMalformed
	}
	var b Bundle
	if err := json.Unmarshal(raw, &b); err != nil {
		return Bundle{}, ErrMalformed
	}
	return b, nil
}

// Collector puts a transfer back together from its parts, scanned in any
// order and any number of times.
type Collector struct {
	id    []byte
	parts [][]byte
	have  int
}

// Add takes the text of one scanned QR code. It reports how many of the
// transfer's parts it now has and how many there are; have == need means
// the transfer is complete. A code that is not a Pelton transfer fails with
// ErrNotPelton, one from another transfer with ErrMixed.
func (c *Collector) Add(text string) (have, need int, err error) {
	payload, ok := strings.CutPrefix(text, Prefix)
	if !ok {
		return c.have, len(c.parts), ErrNotPelton
	}
	raw, err := decode45(payload)
	if err != nil || len(raw) <= partHead {
		return c.have, len(c.parts), ErrMalformed
	}
	id, index, count := raw[:idSize], int(raw[idSize]), int(raw[idSize+1])
	if count == 0 || count > MaxParts || index >= count {
		return c.have, len(c.parts), ErrMalformed
	}
	if c.id == nil {
		c.id = append([]byte(nil), id...)
		c.parts = make([][]byte, count)
	} else if !bytes.Equal(c.id, id) || count != len(c.parts) {
		return c.have, len(c.parts), ErrMixed
	}
	if c.parts[index] == nil {
		c.parts[index] = append([]byte(nil), raw[partHead:]...)
		c.have++
	}
	return c.have, len(c.parts), nil
}

// Sealed returns the whole transfer once every part is in, or nil.
func (c *Collector) Sealed() []byte {
	if c.parts == nil || c.have < len(c.parts) {
		return nil
	}
	return bytes.Join(c.parts, nil)
}
