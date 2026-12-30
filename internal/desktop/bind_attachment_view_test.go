package desktop

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestOpenAttachmentInSystemViewerIsFalseOnADesktop(t *testing.T) {
	if onMobile {
		t.Skip("desktop behaviour")
	}
	if (&App{}).OpenAttachmentInSystemViewer(1, 2) {
		t.Error("a desktop reported a system viewer")
	}
}

func TestPreviewPathKeepsTheNameInAFolderOfItsOwn(t *testing.T) {
	now := time.Unix(100, 5)
	dir := filepath.Join("data", "preview")

	got := previewPath(dir, "Invoice 2026.pdf", now)
	want := filepath.Join(dir, "100000000005", "Invoice 2026.pdf")
	if got != want {
		t.Errorf("previewPath = %q, want %q", got, want)
	}
	if again := previewPath(dir, "Invoice 2026.pdf", now.Add(time.Nanosecond)); again == got {
		t.Error("two opens share a path")
	}
}

func TestPreviewPathCannotLeaveItsFolder(t *testing.T) {
	dir := filepath.Join("data", "preview")
	for _, name := range []string{"../../etc/passwd", `..\..\secret.pdf`, "", ".", "/"} {
		got := previewPath(dir, name, time.Unix(1, 0))
		if !strings.HasPrefix(got, dir+string(filepath.Separator)) {
			t.Errorf("previewPath(%q) = %q leaves %q", name, got, dir)
		}
		if filepath.Dir(filepath.Dir(got)) != dir {
			t.Errorf("previewPath(%q) = %q is not one folder deep", name, got)
		}
	}
}

func TestSweepPreviewsRemovesOnlyOldFolders(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	old := filepath.Join(dir, "old")
	fresh := filepath.Join(dir, "fresh")
	for _, p := range []string{old, fresh} {
		if err := os.MkdirAll(p, 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(p, "a.pdf"), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Chtimes(old, now.Add(-2*time.Hour), now.Add(-2*time.Hour)); err != nil {
		t.Fatal(err)
	}

	sweepPreviews(dir, time.Hour, now)

	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Error("the old folder is still there")
	}
	if _, err := os.Stat(fresh); err != nil {
		t.Errorf("the fresh folder is gone: %v", err)
	}
	sweepPreviews(filepath.Join(dir, "missing"), time.Hour, now)
}
