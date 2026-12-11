package storage

import (
	"context"
	"testing"
)

func TestContactETagsListsOneBooksPaths(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	book := newBook(t, db, "personal")
	other := newBook(t, db, "work")
	saveContact(t, db, book.ID, "/a.vcf", "Ada")
	saveContact(t, db, book.ID, "/b.vcf", "Ben")
	saveContact(t, db, other.ID, "/c.vcf", "Cy")

	got, err := db.ContactETags(ctx, book.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got["/a.vcf"] != "v1" || got["/b.vcf"] != "v1" {
		t.Errorf("etags = %v, want /a.vcf and /b.vcf at v1", got)
	}
}

func TestKeepContactPathsDropsOnlyWhatIsNotListed(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	book := newBook(t, db, "personal")
	other := newBook(t, db, "work")
	kept := saveContact(t, db, book.ID, "/a.vcf", "Ada")
	saveContact(t, db, book.ID, "/b.vcf", "Ben")
	saveContact(t, db, other.ID, "/b.vcf", "Ben at work")

	if err := db.KeepContactPaths(ctx, book.ID, []string{"/a.vcf", "/never-stored.vcf"}); err != nil {
		t.Fatal(err)
	}

	got, err := db.ListContacts(ctx, book.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].ID != kept.ID {
		t.Errorf("book holds %d contacts after the cut, want only the listed one with its id", len(got))
	}
	if rest, _ := db.ListContacts(ctx, other.ID); len(rest) != 1 {
		t.Errorf("the other book holds %d contacts, want 1", len(rest))
	}
}
