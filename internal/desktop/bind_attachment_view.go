package desktop

import (
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/peltonapp/Pelton/internal/storage"
)

// previewKeep is how long a file written for the system viewer stays before
// the next open sweeps it away. The iPhone removes its own copy when the
// viewer is dismissed; Android gives no such signal.
const previewKeep = time.Hour

// OpenAttachmentInSystemViewer writes an attachment to the app's preview
// folder and hands it to the phone's own document viewer (QuickLook on iOS,
// an app chosen by Android). It returns false when there is no such viewer or
// the attachment could not be read, so the caller can fall back to the
// built-in preview. A desktop always returns false.
func (a *App) OpenAttachmentInSystemViewer(messageID, attachmentID int64) bool {
	if !onMobile || a.ready() != nil {
		return false
	}
	dir, err := mobilePreviewDir()
	if err != nil || dir == "" {
		return false
	}
	sweepPreviews(dir, previewKeep, time.Now())

	atts, err := a.store.ListAttachments(a.mailCtx(), messageID)
	if err != nil {
		return false
	}
	for _, att := range atts {
		if att.ID != attachmentID {
			continue
		}
		local, err := a.localAttachment(att)
		if err != nil {
			a.log.Warn("system viewer: fetch attachment", "err", err)
			return false
		}
		path := previewPath(dir, local.Filename, time.Now())
		if err := a.writeAttachmentFile(*local, path); err != nil {
			a.log.Warn("system viewer: write attachment", "err", err)
			_ = os.RemoveAll(filepath.Dir(path))
			return false
		}
		if !mobileViewFile(path) {
			_ = os.RemoveAll(filepath.Dir(path))
			return false
		}
		return true
	}
	return false
}

// clearPreviews removes every file written for the system viewer, which no
// viewer holds open once the app has just started.
func (a *App) clearPreviews() {
	if dir, err := mobilePreviewDir(); err == nil && dir != "" {
		_ = os.RemoveAll(dir)
	}
}

// writeAttachmentFile copies an attachment that is on disk to path.
func (a *App) writeAttachmentFile(att storage.Attachment, path string) error {
	src, err := a.store.OpenAttachment(a.mailCtx(), att)
	if err != nil {
		return err
	}
	defer src.Close()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	out, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, src); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

// previewPath is where the copy of an attachment goes: in a folder of its
// own, named by the time, so the file keeps its real name and extension and
// two opens never collide.
func previewPath(dir, filename string, now time.Time) string {
	name := filepath.Base(strings.ReplaceAll(filename, "\\", "/"))
	if name == "" || name == "." || name == string(filepath.Separator) {
		name = "attachment"
	}
	return filepath.Join(dir, strconv.FormatInt(now.UnixNano(), 10), name)
}

// sweepPreviews removes the preview folders last written longer than keep ago.
func sweepPreviews(dir string, keep time.Duration, now time.Time) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			continue
		}
		if now.Sub(info.ModTime()) > keep {
			_ = os.RemoveAll(filepath.Join(dir, e.Name()))
		}
	}
}
