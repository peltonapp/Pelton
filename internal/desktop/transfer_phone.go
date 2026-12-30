//go:build ios || android

package desktop

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/peltonapp/Pelton/internal/transfer"
)

// The phone's side of a transfer from the desktop: the native scanner
// (mobile/ios, mobile/android) hands every QR code it reads to
// phoneScanned, and the one time code is asked in a native prompt.

const (
	// transferMaxCodeTries is how many wrong codes end a scan: the transfer
	// has to be shown afresh on the desktop then.
	transferMaxCodeTries = 8
	// transferFreeTries is how many wrong codes are answered without a wait.
	transferFreeTries = 3
	// transferScanWait is how long the scanner may stay open.
	transferScanWait = 15 * time.Minute
)

var (
	errTransferBusy     = errors.New("pelton: a scan is already open")
	errTransferExpired  = errors.New("pelton: these codes have expired. Show them again on your computer and scan the new ones")
	errTransferTooMany  = errors.New("pelton: too many wrong codes. Show the mailboxes again on your computer and scan the new codes")
	errTransferDamaged  = errors.New("pelton: the codes could not be read completely. Scan them again")
	errTransferNoCamera = errors.New("pelton: Pelton may not use the camera. Allow it in the system settings to scan the codes")
)

// scan is the scan in progress, between the native scanner and scanTransfer.
var scan struct {
	mu        sync.Mutex
	collector *transfer.Collector
	ended     chan error
	codes     chan *string
}

// scanTransfer runs a transfer from the scanner to the added mailboxes.
func (a *App) scanTransfer() (bool, error) {
	scan.mu.Lock()
	if scan.collector != nil {
		scan.mu.Unlock()
		return false, errTransferBusy
	}
	scan.collector = &transfer.Collector{}
	scan.ended = make(chan error, 1)
	scan.codes = make(chan *string, 1)
	ended, codes := scan.ended, scan.codes
	scan.mu.Unlock()
	defer func() {
		scan.mu.Lock()
		scan.collector = nil
		scan.mu.Unlock()
	}()

	nativeStartScan()
	var err error
	select {
	case err = <-ended:
	case <-time.After(transferScanWait):
		nativeFinishScan()
		return false, nil
	}
	if errors.Is(err, errScanCancelled) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	scan.mu.Lock()
	sealed := scan.collector.Sealed()
	scan.mu.Unlock()
	if sealed == nil {
		return false, errTransferDamaged
	}

	bundle, ok, err := a.openTransfer(sealed, codes)
	if err != nil || !ok {
		return false, err
	}
	return a.addTransferred(bundle)
}

// openTransfer asks for the one time code until it opens the transfer, the
// user gives up, or too many wrong codes were typed. After the first few
// wrong ones each try waits longer.
func (a *App) openTransfer(sealed []byte, codes chan *string) (transfer.Bundle, bool, error) {
	message := "Type the code shown beside the QR codes on your computer."
	for tries := 0; ; {
		nativeAskCode("Code from your computer", message)
		typed := <-codes
		if typed == nil {
			return transfer.Bundle{}, false, nil
		}
		bundle, err := transfer.Open(sealed, *typed, time.Now())
		switch {
		case err == nil:
			return bundle, true, nil
		case errors.Is(err, transfer.ErrExpired):
			return transfer.Bundle{}, false, errTransferExpired
		case !errors.Is(err, transfer.ErrWrongCode):
			return transfer.Bundle{}, false, errTransferDamaged
		}
		tries++
		a.log.Warn("transfer: wrong code", "tries", tries)
		if tries >= transferMaxCodeTries {
			return transfer.Bundle{}, false, errTransferTooMany
		}
		if tries >= transferFreeTries {
			time.Sleep(time.Duration(1<<(tries-transferFreeTries)) * 5 * time.Second)
		}
		message = fmt.Sprintf("That code does not fit these QR codes. Check it on your computer and type it again (%d tries left).", transferMaxCodeTries-tries)
	}
}

// addTransferred adds the mailboxes of a transfer that this phone does not
// have yet, with their keys, and starts syncing them.
func (a *App) addTransferred(b transfer.Bundle) (bool, error) {
	existing, err := a.store.ListAccounts(a.ctx)
	if err != nil {
		return false, err
	}
	have := map[string]bool{}
	for _, acct := range existing {
		have[strings.ToLower(acct.Email)] = true
	}
	add := func(m transfer.Mailbox) error {
		dto, err := a.createAccount(transferRequest(m), m.Secret)
		if err != nil {
			a.log.Error("transfer: add mailbox", "err", err)
			return fmt.Errorf("pelton: %s could not be added: %w", m.Email, err)
		}
		a.importTransferredKeys(dto.ID, m.PGPKeys)
		if err := a.StartAccountSync(dto.ID); err != nil {
			a.log.Warn("transfer: start sync", "err", err)
		}
		return nil
	}
	report := func(e TransferProgressEvent) { a.emit(EventTransferProgress, e) }
	added, failed, firstErr := addEachMailbox(b.Mailboxes, have, add, report)
	if added == 0 && len(failed) == 0 {
		return false, errors.New("pelton: the mailboxes in these codes are already on this phone")
	}
	if added == 0 {
		return false, firstErr
	}
	a.log.Info("transfer: mailboxes added", "count", added)
	return true, nil
}

// transferRequest is the setup request a transferred mailbox makes.
func transferRequest(m transfer.Mailbox) AddAccountRequest {
	return AddAccountRequest{
		Email: m.Email, DisplayName: m.DisplayName,
		LocalLabel: m.LocalLabel, UseLocalLabel: m.UseLocalLabel,
		Username: m.Username,
		IMAPHost: m.IMAPHost, IMAPPort: m.IMAPPort, IMAPTLS: m.IMAPTLS,
		SMTPHost: m.SMTPHost, SMTPPort: m.SMTPPort, SMTPTLS: m.SMTPTLS,
		TrustedCerts: m.TrustedCerts, CAPEM: m.CAPEM,
		Password: m.Secret.Password, Provider: m.Secret.Provider,
		ClientID: m.Secret.ClientID, ClientSecret: m.Secret.ClientSecret,
	}
}

// importTransferredKeys files a mailbox's keys and has it sign with the
// first private one.
func (a *App) importTransferredKeys(accountID int64, blobs [][]byte) {
	if len(blobs) == 0 {
		return
	}
	keys, err := a.keyStore()
	if err != nil {
		a.log.Error("transfer: key store", "err", err)
		return
	}
	for _, blob := range blobs {
		infos, err := keys.Import(blob)
		if err != nil {
			a.log.Error("transfer: import key", "err", err)
			continue
		}
		for _, k := range infos {
			if k.HasPrivate {
				if err := a.store.Set(a.ctx, settingAccountPGPKey+strconv.FormatInt(accountID, 10), k.Fingerprint); err != nil {
					a.log.Error("transfer: choose key", "err", err)
				}
				return
			}
		}
	}
}

var errScanCancelled = errors.New("pelton: scan cancelled")

// phoneScanned takes one QR code the scanner read. It returns have<<8|need
// for the scanner's progress line, or -1 for a code that is not part of a
// Pelton transfer. Once every part is in it closes the scanner.
func phoneScanned(text string) int {
	scan.mu.Lock()
	defer scan.mu.Unlock()
	if scan.collector == nil {
		return -1
	}
	have, need, err := scan.collector.Add(text)
	if err != nil {
		return -1
	}
	if have == need {
		select {
		case scan.ended <- nil:
		default:
		}
		go nativeFinishScan()
	}
	return have<<8 | need
}

// phoneScanEnded is the scanner closing by itself: cancelled by the user, or
// without the camera.
func phoneScanEnded(noCamera bool) {
	err := errScanCancelled
	if noCamera {
		err = errTransferNoCamera
	}
	scan.mu.Lock()
	defer scan.mu.Unlock()
	if scan.ended != nil {
		select {
		case scan.ended <- err:
		default:
		}
	}
}

// phoneCodeEntered is the answer to the code prompt; nil when cancelled.
func phoneCodeEntered(code *string) {
	scan.mu.Lock()
	defer scan.mu.Unlock()
	if scan.codes != nil {
		select {
		case scan.codes <- code:
		default:
		}
	}
}
