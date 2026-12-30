package desktop

import (
	"encoding/base64"
	"errors"
	"strconv"
	"time"

	qrcode "github.com/skip2/go-qrcode"

	"github.com/peltonapp/Pelton/internal/credentials"
	"github.com/peltonapp/Pelton/internal/crypto"
	"github.com/peltonapp/Pelton/internal/transfer"
)

// Setting up a phone from the desktop: the desktop shows the chosen
// mailboxes as a sequence of QR codes, sealed with a one time code it shows
// beside them (internal/transfer), and the phone scans them (transfer_phone.go
// on the phone builds).

// transferQRSize is the edge, in pixels, of one QR code image.
const transferQRSize = 512

var (
	errTransferNotConfirmed = errors.New("pelton: confirm that the mailboxes may be shown as codes first")
	errTransferNoMailbox    = errors.New("pelton: choose at least one mailbox with a server to set up on the phone")
	errTransferTooLarge     = errors.New("pelton: that is too much for one set of codes; choose fewer mailboxes or leave the encryption keys out")
)

// AccountTransferRequest is what the "Set up on your phone" dialog asks for.
type AccountTransferRequest struct {
	AccountIDs []int64 `json:"accountIds"`
	// IncludeKeys adds each mailbox's private OpenPGP key, still protected by
	// its own passphrase if it has one.
	IncludeKeys bool `json:"includeKeys"`
	// Confirmed is the user's explicit yes to showing the secrets as codes.
	Confirmed bool `json:"confirmed"`
	// Passphrase and Reason open the app lock's check when the lock is on:
	// the passphrase for a passphrase lock, the prompt's line for the system
	// prompt.
	Passphrase string `json:"passphrase"`
	Reason     string `json:"reason"`
}

// AccountTransferDTO is a transfer ready to be shown.
type AccountTransferDTO struct {
	// Auth is the app lock's check; when it did not pass nothing else is set.
	Auth LockAuthResultDTO `json:"auth"`
	// Images are the QR codes as PNG data URLs, to be shown one after another.
	Images []string `json:"images"`
	// Code is the one time code the phone asks for, shown apart from the
	// images.
	Code string `json:"code"`
	// ExpiresAt is when the phone stops accepting the transfer (RFC 3339).
	ExpiresAt string `json:"expiresAt"`
	// NoKeys lists the mailboxes whose key was asked for but that have none
	// to send.
	NoKeys []string `json:"noKeys"`
}

// CreateAccountTransfer seals the chosen mailboxes, with their passwords or
// sign-in tokens, into QR codes for the phone to scan. It needs the explicit
// confirmation, and with the app lock on it checks the user the way unlocking
// does. A mailbox's proxy is not carried: the phone connects directly.
func (a *App) CreateAccountTransfer(req AccountTransferRequest) (AccountTransferDTO, error) {
	if onMobile {
		return AccountTransferDTO{}, errNotOnPhone
	}
	if err := a.ready(); err != nil {
		return AccountTransferDTO{}, err
	}
	if !req.Confirmed {
		return AccountTransferDTO{}, errTransferNotConfirmed
	}
	if a.lock.Enabled() {
		if res := a.authenticateForChange(req.Passphrase, req.Reason); !res.OK {
			return AccountTransferDTO{Auth: res}, nil
		}
	}
	bundle, noKeys, err := a.transferBundle(req.AccountIDs, req.IncludeKeys)
	if err != nil {
		return AccountTransferDTO{}, err
	}
	code, err := transfer.NewCode()
	if err != nil {
		return AccountTransferDTO{}, err
	}
	now := time.Now()
	parts, err := transfer.Seal(bundle, code, now)
	if errors.Is(err, transfer.ErrTooLarge) {
		return AccountTransferDTO{}, errTransferTooLarge
	}
	if err != nil {
		return AccountTransferDTO{}, err
	}
	out := AccountTransferDTO{
		Auth:      LockAuthResultDTO{OK: true},
		Code:      code,
		ExpiresAt: now.Add(transfer.TTL).UTC().Format(time.RFC3339),
		NoKeys:    noKeys,
	}
	for _, part := range parts {
		png, err := qrcode.Encode(part, qrcode.Medium, transferQRSize)
		if err != nil {
			return AccountTransferDTO{}, err
		}
		out.Images = append(out.Images, "data:image/png;base64,"+base64.StdEncoding.EncodeToString(png))
	}
	a.log.Info("showing mailboxes for a phone to scan", "mailboxes", len(bundle.Mailboxes), "codes", len(parts))
	return out, nil
}

// AccountTransferAvailable reports whether this build can take mailboxes
// over by scanning a desktop's codes: the phone apps can.
func (a *App) AccountTransferAvailable() bool {
	return onMobile
}

// StartAccountTransferScan opens the camera to scan the codes a desktop
// shows, asks for the one time code shown beside them, and adds the
// mailboxes. It returns true once at least one mailbox was added and false
// when the user cancelled; anything that went wrong is the error, worded for
// the user.
func (a *App) StartAccountTransferScan() (bool, error) {
	if !onMobile {
		return false, errors.New("pelton: scanning a transfer is part of the phone app")
	}
	if err := a.ready(); err != nil {
		return false, err
	}
	return a.scanTransfer()
}

// transferBundle collects the chosen mailboxes with their secrets, and their
// keys when asked. It returns the addresses of mailboxes that have no key.
func (a *App) transferBundle(ids []int64, withKeys bool) (transfer.Bundle, []string, error) {
	var b transfer.Bundle
	noKeys := []string{}
	var keys *crypto.PGPKeyStore
	if withKeys {
		k, err := a.keyStore()
		if err != nil {
			return b, nil, err
		}
		keys = k
	}
	for _, id := range ids {
		acct, err := a.store.GetAccount(a.ctx, id)
		if err != nil {
			return b, nil, err
		}
		if acct.Local {
			continue
		}
		secret, err := credentials.Load(id)
		if err != nil {
			return b, nil, err
		}
		// a fresh access token is fetched with the refresh token on the phone.
		secret.AccessToken = ""
		secret.Expiry = time.Time{}
		m := transfer.Mailbox{
			Email: acct.Email, DisplayName: acct.DisplayName,
			LocalLabel: acct.LocalLabel, UseLocalLabel: acct.UseLocalLabel,
			Username: acct.Username,
			IMAPHost: acct.IMAPHost, IMAPPort: acct.IMAPPort, IMAPTLS: acct.IMAPTLS,
			SMTPHost: acct.SMTPHost, SMTPPort: acct.SMTPPort, SMTPTLS: acct.SMTPTLS,
			TrustedCerts: acct.TrustedCerts, CAPEM: acct.CAPEM,
			Secret: secret,
		}
		if keys != nil {
			if key := a.transferKey(keys, id, acct.Email); key != nil {
				m.PGPKeys = [][]byte{key}
			} else {
				noKeys = append(noKeys, acct.Email)
			}
		}
		b.Mailboxes = append(b.Mailboxes, m)
	}
	if len(b.Mailboxes) == 0 {
		return b, nil, errTransferNoMailbox
	}
	return b, noKeys, nil
}

// transferKey exports the private key a mailbox signs with: the one chosen
// for it, or the one its address finds. nil when it has none.
func (a *App) transferKey(keys *crypto.PGPKeyStore, accountID int64, email string) []byte {
	fp := a.stringSetting(settingAccountPGPKey+strconv.FormatInt(accountID, 10), "")
	if fp == "" {
		ent, err := keys.SenderKey(email)
		if err != nil {
			return nil
		}
		fp = crypto.Fingerprint(ent)
	}
	blob, err := keys.Export(fp, true)
	if err != nil {
		return nil
	}
	return blob
}
