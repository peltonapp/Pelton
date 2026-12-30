package desktop

import (
	"testing"

	"github.com/peltonapp/Pelton/internal/storage"
)

func TestArchiveByName(t *testing.T) {
	folder := func(path string, attrs ...string) storage.Folder {
		return storage.Folder{Name: path, IMAPPath: path, Delimiter: "/", Attributes: attrs}
	}
	cases := []struct {
		name    string
		folders []storage.Folder
		want    string
	}{
		{"german name", []storage.Folder{folder("INBOX"), folder("Archiv")}, "Archiv"},
		{"any case", []storage.Folder{folder("ARCHIVES")}, "ARCHIVES"},
		{"under the inbox", []storage.Folder{folder("INBOX/Archiv")}, "INBOX/Archiv"},
		{"top level before nested", []storage.Folder{folder("Work/Archiv"), folder("Archiv")}, "Archiv"},
		{"nested when alone", []storage.Folder{folder("Work/Archiv")}, "Work/Archiv"},
		{"not a folder with another role", []storage.Folder{folder("Archiv", "\\Trash")}, ""},
		{"not a longer name", []storage.Folder{folder("Archiv 2024"), folder("Rechnungsarchiv")}, ""},
	}
	for _, c := range cases {
		got, ok := archiveByName(c.folders)
		if ok != (c.want != "") || got.IMAPPath != c.want {
			t.Errorf("%s: got %q (%v), want %q", c.name, got.IMAPPath, ok, c.want)
		}
	}
}

func TestAllMailFolder(t *testing.T) {
	folder := func(path string, attrs ...string) storage.Folder {
		return storage.Folder{Name: path, IMAPPath: path, Delimiter: "/", Attributes: attrs}
	}
	got, ok := allMailFolder([]storage.Folder{folder("INBOX"), folder("[Gmail]/Trash", "\\Trash"), folder("[Gmail]/All Mail", "\\HasNoChildren", "\\All")})
	if !ok || got.IMAPPath != "[Gmail]/All Mail" {
		t.Errorf("got %q (%v), want the all-mail folder", got.IMAPPath, ok)
	}
	if _, ok := allMailFolder([]storage.Folder{folder("INBOX"), folder("Work")}); ok {
		t.Error("found an all-mail folder where there is none")
	}
}
