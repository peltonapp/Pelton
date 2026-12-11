package contactmerge

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/peltonapp/Pelton/internal/storage"
)

// withLocalBook adds a book without a server, the kind an import creates, and
// makes opening it an error so a test notices any attempt.
func withLocalBook(t *testing.T, f *fixture, name string) storage.AddressBook {
	t.Helper()
	book := storage.AddressBook{Name: name}
	if _, err := f.db.CreateAddressBook(context.Background(), &book); err != nil {
		t.Fatal(err)
	}
	f.books[name] = book
	open := f.env.Open
	f.env.Open = func(ctx context.Context, b storage.AddressBook) (Remote, error) {
		if b.Local() {
			return nil, errors.New("a local book has no server to open")
		}
		return open(ctx, b)
	}
	f.env.Collection = func(b storage.AddressBook) string {
		if b.CollectionPath == "" {
			return "/"
		}
		return b.CollectionPath
	}
	return book
}

func addLocal(t *testing.T, f *fixture, book storage.AddressBook, path, body string) storage.Contact {
	t.Helper()
	c := stored(t, 0, book.ID, path, body)
	if err := f.db.SaveContact(context.Background(), &c); err != nil {
		t.Fatal(err)
	}
	return c
}

func TestRunMergesAnImportedContactIntoASyncedOne(t *testing.T) {
	f := newFixture(t, "personal")
	ctx := context.Background()
	imported := withLocalBook(t, f, "imported")
	a := f.add(t, "personal", "/personal/a.vcf", "UID:u1\nFN:Ada Lovelace\nEMAIL:ada@work.example")
	b := addLocal(t, f, imported, "/u2.vcf", "UID:u2\nFN:Ada L\nEMAIL:ada@home.example")

	res, err := Run(ctx, f.env, Request{
		SurvivorID:   storedID(t, f, a),
		MergeIDs:     []int64{storedID(t, f, b)},
		TargetBookID: f.books["personal"].ID,
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := f.ids(t); strings.Join(got, ",") != "/personal/a.vcf" {
		t.Errorf("stored contacts = %v, want only the merged one", got)
	}
	if len(res.Contact.Emails) != 2 {
		t.Errorf("merged contact has %d addresses, want 2", len(res.Contact.Emails))
	}

	restored, err := Undo(ctx, f.env, res.Record)
	if err != nil {
		t.Fatal(err)
	}
	if len(restored) != 2 {
		t.Errorf("undo restored %d contacts, want 2", len(restored))
	}
	if list, _ := f.db.ListContacts(ctx, imported.ID); len(list) != 1 {
		t.Errorf("the imported book holds %d contacts after undo, want 1", len(list))
	}
}

func TestRunMergesTwoImportedContacts(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	imported := withLocalBook(t, f, "imported")
	a := addLocal(t, f, imported, "/u1.vcf", "UID:u1\nFN:Ada Lovelace\nEMAIL:ada@work.example")
	b := addLocal(t, f, imported, "/u2.vcf", "UID:u2\nFN:Ada L\nEMAIL:ada@home.example")

	res, err := Run(ctx, f.env, Request{SurvivorID: storedID(t, f, a), MergeIDs: []int64{storedID(t, f, b)}})
	if err != nil {
		t.Fatal(err)
	}
	if list, _ := f.db.ListContacts(ctx, imported.ID); len(list) != 1 || len(list[0].Emails) != 2 {
		t.Errorf("after the merge the book holds %d contacts", len(list))
	}
	if _, err := Undo(ctx, f.env, res.Record); err != nil {
		t.Fatal(err)
	}
	if list, _ := f.db.ListContacts(ctx, imported.ID); len(list) != 2 {
		t.Errorf("after undo the book holds %d contacts, want 2", len(list))
	}
}
