package desktop

import (
	"testing"
	"time"

	"github.com/peltonapp/Pelton/internal/storage"
)

func TestAccountSizesReportsStoredBytes(t *testing.T) {
	app, db, ctx := exportTestApp(t)
	id, err := db.CreateAccount(ctx, &storage.Account{Email: "me@example.com"})
	if err != nil {
		t.Fatalf("create account: %v", err)
	}
	folder := storage.Folder{AccountID: id, Name: "INBOX", IMAPPath: "INBOX", RemoteID: "INBOX"}
	if _, err := db.CreateFolder(ctx, &folder); err != nil {
		t.Fatalf("create folder: %v", err)
	}
	if _, err := db.InsertMessage(ctx, &storage.Message{
		AccountID: id, FolderID: folder.ID, UID: 1, MessageID: "<a@test>",
		Subject: "s", FromAddress: "x@example.com", Date: time.Now(),
		BodyPlain: "12345", BodyHTML: "123", BodyComplete: true,
	}); err != nil {
		t.Fatalf("insert: %v", err)
	}

	sizes, err := app.AccountSizes()
	if err != nil {
		t.Fatalf("sizes: %v", err)
	}
	if len(sizes) != 1 || sizes[0].AccountID != id || sizes[0].Bytes != 8 {
		t.Fatalf("sizes = %+v, want one entry of 8 bytes for account %d", sizes, id)
	}
}
