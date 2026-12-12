package desktop

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/zalando/go-keyring"

	"github.com/peltonapp/Pelton/internal/credentials"
	"github.com/peltonapp/Pelton/internal/storage"
)

func newTransferTestApp(t *testing.T, auth *fakeAuth) (*App, int64) {
	t.Helper()
	keyring.MockInit()
	a := newLockTestApp(t, auth)
	id, err := a.store.CreateAccount(a.ctx, &storage.Account{
		Email: "ann@example.test", IMAPHost: "imap.example.test", IMAPPort: 993,
		SMTPHost: "smtp.example.test", SMTPPort: 587,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := credentials.Store(id, credentials.Secret{Method: credentials.MethodPassword, Password: "hunter2"}); err != nil {
		t.Fatal(err)
	}
	return a, id
}

func TestAccountTransferNeedsConfirmation(t *testing.T) {
	a, id := newTransferTestApp(t, nil)
	if _, err := a.CreateAccountTransfer(AccountTransferRequest{AccountIDs: []int64{id}}); !errors.Is(err, errTransferNotConfirmed) {
		t.Fatalf("got %v, want errTransferNotConfirmed", err)
	}
}

func TestAccountTransferShowsCodesAndAKeyApart(t *testing.T) {
	a, id := newTransferTestApp(t, nil)
	out, err := a.CreateAccountTransfer(AccountTransferRequest{AccountIDs: []int64{id}, Confirmed: true})
	if err != nil {
		t.Fatal(err)
	}
	if !out.Auth.OK || len(out.Images) != 1 || !strings.HasPrefix(out.Images[0], "data:image/png;base64,") {
		t.Fatalf("want one QR image, got %+v", out)
	}
	if len(out.Code) != 11 || out.Code[5] != '-' {
		t.Fatalf("code %q is not two groups of five", out.Code)
	}
	expires, err := time.Parse(time.RFC3339, out.ExpiresAt)
	if err != nil || time.Until(expires) <= 0 || time.Until(expires) > 11*time.Minute {
		t.Fatalf("expiry %q: %v", out.ExpiresAt, err)
	}
}

func TestAccountTransferChecksTheAppLock(t *testing.T) {
	auth := &fakeAuth{present: true, pass: false}
	a, id := newTransferTestApp(t, auth)
	if err := a.store.Set(a.ctx, settingAppLockMethod, lockMethodSystem); err != nil {
		t.Fatal(err)
	}
	if err := a.store.Set(a.ctx, settingAppLock, "true"); err != nil {
		t.Fatal(err)
	}
	a.applyLockSettings()
	out, err := a.CreateAccountTransfer(AccountTransferRequest{AccountIDs: []int64{id}, Confirmed: true})
	if err != nil {
		t.Fatal(err)
	}
	if out.Auth.OK || len(out.Images) != 0 || out.Code != "" || auth.calls != 1 {
		t.Fatalf("a failed check must show nothing: %+v (calls %d)", out, auth.calls)
	}
	auth.pass = true
	out, err = a.CreateAccountTransfer(AccountTransferRequest{AccountIDs: []int64{id}, Confirmed: true})
	if err != nil || !out.Auth.OK || len(out.Images) == 0 {
		t.Fatalf("after a passing check: %+v, %v", out, err)
	}
}

func TestAccountTransferSkipsLocalFolders(t *testing.T) {
	a, _ := newTransferTestApp(t, nil)
	local, err := a.store.CreateAccount(a.ctx, &storage.Account{Email: "Local Folders", Local: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.CreateAccountTransfer(AccountTransferRequest{AccountIDs: []int64{local}, Confirmed: true}); !errors.Is(err, errTransferNoMailbox) {
		t.Fatalf("got %v, want errTransferNoMailbox", err)
	}
}
