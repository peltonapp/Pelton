package storage

import (
	"context"
	"testing"
	"time"
)

// an address forwarded into a second mailbox delivers one message to both
// inboxes, with the same Message-ID.
func forwardedCopies(t *testing.T, db *DB) (inboxes []int64, first, second, alone int64) {
	t.Helper()
	ctx := context.Background()
	date := time.Date(2026, 12, 11, 18, 11, 0, 0, time.UTC)
	var ids []int64
	for _, email := range []string{"me@one.example", "me@two.example"} {
		acc, err := db.CreateAccount(ctx, &Account{Email: email})
		if err != nil {
			t.Fatal(err)
		}
		f, err := db.EnsureLocalFolder(ctx, acc, "INBOX")
		if err != nil {
			t.Fatal(err)
		}
		inboxes = append(inboxes, f.ID)
		id, err := db.InsertMessage(ctx, &Message{AccountID: acc, FolderID: f.ID, UID: 1,
			MessageID: "<forwarded@x>", Subject: "forwarded", Date: date})
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
		if email == "me@two.example" {
			alone, err = db.InsertMessage(ctx, &Message{AccountID: acc, FolderID: f.ID, UID: 2,
				MessageID: "<alone@x>", Subject: "alone", Date: date.Add(-time.Hour)})
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	return inboxes, ids[0], ids[1], alone
}

func TestAcrossAccountsListsAForwardedMessageOnce(t *testing.T) {
	t.Parallel()
	db := newTestDB(t)
	ctx := context.Background()
	inboxes, first, _, alone := forwardedCopies(t, db)

	q := MessageQuery{FolderIDs: inboxes, AcrossAccounts: true, Limit: 50}
	msgs, err := db.QueryMessages(ctx, q)
	if err != nil {
		t.Fatal(err)
	}
	if len(msgs) != 2 || msgs[0].ID != first || msgs[1].ID != alone {
		t.Fatalf("got %+v, want the first copy and the message of one account", msgs)
	}
	if n, _ := db.CountMessages(ctx, q); n != 2 {
		t.Errorf("count = %d, want 2", n)
	}

	pages, err := db.QueryThreads(ctx, ThreadQuery{Query: q})
	if err != nil {
		t.Fatal(err)
	}
	if len(pages) != 2 || pages[0].Head.ID != first || pages[1].Head.ID != alone {
		t.Fatalf("got %d conversations %+v, want the first copy and the message of one account", len(pages), pages)
	}
	if n, _ := db.CountThreads(ctx, ThreadQuery{Query: q}); n != 2 {
		t.Errorf("conversation count = %d, want 2", n)
	}

	q.AcrossAccounts = false
	if n, _ := db.CountMessages(ctx, q); n != 3 {
		t.Errorf("count without AcrossAccounts = %d, want 3", n)
	}
}

func TestAcrossAccountsFallsBackToTheOtherCopy(t *testing.T) {
	t.Parallel()
	db := newTestDB(t)
	ctx := context.Background()
	inboxes, first, second, _ := forwardedCopies(t, db)

	if err := db.MarkDeletePending(ctx, first); err != nil {
		t.Fatal(err)
	}
	msgs, err := db.QueryMessages(ctx, MessageQuery{FolderIDs: inboxes, AcrossAccounts: true, Limit: 50})
	if err != nil {
		t.Fatal(err)
	}
	if len(msgs) != 2 || msgs[0].ID != second {
		t.Fatalf("got %+v, want the second copy listed once the first is gone", msgs)
	}
}

// a copy in another folder of the same account is OneCopy's business alone.
func TestAcrossAccountsLeavesCopiesInOneAccountAlone(t *testing.T) {
	t.Parallel()
	db := newTestDB(t)
	ctx := context.Background()
	folders, _, _ := gmailCopies(t, db)

	if n, _ := db.CountMessages(ctx, MessageQuery{FolderIDs: folders, AcrossAccounts: true}); n != 5 {
		t.Errorf("count = %d, want all 5 rows", n)
	}
}
