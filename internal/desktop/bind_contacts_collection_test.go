package desktop

import (
	"testing"

	"github.com/peltonapp/Pelton/internal/storage"
)

func TestCollectionPath(t *testing.T) {
	cases := []struct {
		name string
		book storage.AddressBook
		want string
	}{
		{"its own path wins", storage.AddressBook{URL: "https://dav.example.com/", CollectionPath: "/me/contacts/"}, "/me/contacts/"},
		{"the url is the collection", storage.AddressBook{URL: "https://dav.example.com/me/contacts/"}, "/me/contacts/"},
		{"a url without the closing slash", storage.AddressBook{URL: "https://dav.example.com/me/contacts"}, "/me/contacts/"},
		{"a bare host", storage.AddressBook{URL: "https://dav.example.com"}, "/"},
		{"a book without a server", storage.AddressBook{}, "/"},
	}
	for _, c := range cases {
		if got := collectionPath(c.book); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}
