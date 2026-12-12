package storage

import (
	"bytes"
	"context"
	"testing"
	"time"
)

func TestAccountSizesCountsBodiesAndAttachmentsPerAccount(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	local, err := db.EnsureLocalAccount(ctx)
	if err != nil {
		t.Fatal(err)
	}
	inbox, err := db.EnsureLocalFolder(ctx, local.ID, "INBOX")
	if err != nil {
		t.Fatal(err)
	}
	other, err := db.CreateAccount(ctx, &Account{Email: "b@example.com"})
	if err != nil {
		t.Fatal(err)
	}
	otherInbox := Folder{AccountID: other, Name: "INBOX", IMAPPath: "INBOX", RemoteID: "INBOX"}
	if _, err := db.CreateFolder(ctx, &otherInbox); err != nil {
		t.Fatal(err)
	}
	empty, err := db.CreateAccount(ctx, &Account{Email: "c@example.com"})
	if err != nil {
		t.Fatal(err)
	}

	add := func(account, folder int64, uid uint32, plain, html string, attachment int) {
		t.Helper()
		var atts []IncomingAttachment
		if attachment > 0 {
			atts = []IncomingAttachment{{Filename: "a.bin", Content: bytes.NewReader(make([]byte, attachment))}}
		}
		_, err := db.InsertMessageWithAttachments(ctx, &Message{
			AccountID: account, FolderID: folder, UID: uid, MessageID: "<m" + string(rune('a'+uid)) + "@test>",
			Subject: "s", FromAddress: "x@example.com", Date: time.Now(),
			BodyPlain: plain, BodyHTML: html, BodyComplete: true,
		}, atts)
		if err != nil {
			t.Fatal(err)
		}
	}
	// "ü" is two bytes, so the count is bytes rather than characters.
	add(local.ID, inbox.ID, 1, "hellü", "<p>hi</p>", 100)
	add(local.ID, inbox.ID, 2, "abc", "", 0)
	add(other, otherInbox.ID, 1, "", "", 40)

	sizes, err := db.AccountSizes(ctx)
	if err != nil {
		t.Fatal(err)
	}
	got := map[int64]int64{}
	for _, s := range sizes {
		got[s.AccountID] = s.Bytes
	}
	if want := int64(6 + 9 + 100 + 3); got[local.ID] != want {
		t.Errorf("local = %d, want %d", got[local.ID], want)
	}
	if got[other] != 40 {
		t.Errorf("other = %d, want 40", got[other])
	}
	if _, ok := got[empty]; ok {
		t.Errorf("an account without mail should be absent, got %d", got[empty])
	}
}
