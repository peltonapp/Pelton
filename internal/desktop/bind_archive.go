package desktop

import (
	"errors"
	"fmt"
	"strings"
	"sync"

	"github.com/emersion/go-imap/v2"

	pimap "github.com/peltonapp/Pelton/internal/imap"
	"github.com/peltonapp/Pelton/internal/mailexport"
	"github.com/peltonapp/Pelton/internal/storage"
)

// ArchiveUndoDTO carries what undo needs to move a message back: its stable rfc
// Message-ID (the moved copy has a new UID), the folder it came from and the
// folder it went to. MessageID is empty when the message had no Message-ID
// header, in which case undo is not possible.
// ExportPath is the .eml copy written by the account's export-on-archive
// option, empty when the option is off. ExportError explains why no copy was
// written when one was expected; the archive itself still succeeded, so the ui
// reports it rather than treating the whole action as failed.
type ArchiveUndoDTO struct {
	MessageID        string `json:"messageId"`
	OriginalFolderID int64  `json:"originalFolderId"`
	DestFolderID     int64  `json:"destFolderId"`
	ExportPath       string `json:"exportPath"`
	ExportError      string `json:"exportError"`
}

// ArchiveMessage moves a message to its account's Archive folder on the server.
// It errors clearly when the account has no archive folder. It returns the info
// needed to undo the archive.
func (a *App) ArchiveMessage(id int64) (ArchiveUndoDTO, error) {
	if err := a.ready(); err != nil {
		return ArchiveUndoDTO{}, err
	}
	m, err := a.store.GetMessage(a.mailCtx(), id)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	archive, err := a.findArchiveFolder(m.AccountID)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	return a.userMove(m, archive)
}

// userMove is moveMessageTo for a move the user made, which scripts hear
// about.
func (a *App) userMove(m *storage.Message, dest storage.Folder) (ArchiveUndoDTO, error) {
	undo, err := a.moveMessageTo(m, dest, nil)
	if err != nil {
		return undo, err
	}
	a.scriptMoved(a.ctx, m, dest)
	return undo, nil
}

// MoveMessage moves a message to any folder (of its own account) on the server,
// dropping the local row so it leaves the current view immediately; the next sync
// re-fetches it under the destination. It returns the info needed to undo.
func (a *App) MoveMessage(id, destFolderID int64) (ArchiveUndoDTO, error) {
	if err := a.ready(); err != nil {
		return ArchiveUndoDTO{}, err
	}
	m, err := a.store.GetMessage(a.mailCtx(), id)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	dest, err := a.store.GetFolder(a.ctx, destFolderID)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	if dest.AccountID != m.AccountID {
		return ArchiveUndoDTO{}, fmt.Errorf("pelton: cannot move a message to another account's folder")
	}
	return a.userMove(m, *dest)
}

// BulkArchiveDTO reports ArchiveMessages: the undo record of every message
// that moved, and how many did not and why the first of those failed.
type BulkArchiveDTO struct {
	Undo       []ArchiveUndoDTO `json:"undo"`
	Done       []int64          `json:"done"`
	Failed     int              `json:"failed"`
	FirstError string           `json:"firstError"`
}

func (r *BulkArchiveDTO) fail(n int, err error) {
	if n == 0 {
		return
	}
	if r.Failed == 0 {
		r.FirstError = err.Error()
	}
	r.Failed += n
}

// ArchiveMessages archives many messages the way ArchiveMessage archives one,
// including the export-on-archive copy, but with one server session per
// account and one MOVE per source folder rather than a login per message. A
// message that is already in its archive, or whose account has none, fails on
// its own without stopping the rest.
func (a *App) ArchiveMessages(ids []int64) (BulkArchiveDTO, error) {
	res := BulkArchiveDTO{Undo: []ArchiveUndoDTO{}, Done: []int64{}}
	if err := a.ready(); err != nil {
		return res, err
	}
	byAccount := map[int64]map[int64][]*storage.Message{}
	var accounts []int64
	for _, id := range ids {
		m, err := a.store.GetMessage(a.mailCtx(), id)
		if err != nil {
			res.fail(1, err)
			continue
		}
		if byAccount[m.AccountID] == nil {
			byAccount[m.AccountID] = map[int64][]*storage.Message{}
			accounts = append(accounts, m.AccountID)
		}
		byAccount[m.AccountID][m.FolderID] = append(byAccount[m.AccountID][m.FolderID], m)
	}
	for _, accountID := range accounts {
		a.archiveBatch(accountID, byAccount[accountID], &res)
	}
	return res, nil
}

// archiveBatch moves one account's messages, grouped by source folder, to its
// archive, one pooled task per source folder.
func (a *App) archiveBatch(accountID int64, bySource map[int64][]*storage.Message, res *BulkArchiveDTO) {
	total := 0
	for _, msgs := range bySource {
		total += len(msgs)
	}
	dest, err := a.findArchiveFolder(accountID)
	if err != nil {
		res.fail(total, err)
		return
	}
	account, err := a.store.GetAccount(a.ctx, accountID)
	if err != nil {
		res.fail(total, err)
		return
	}
	moved := 0
	for sourceID, msgs := range bySource {
		moved += a.archiveFromFolder(*account, sourceID, dest, msgs, res)
	}
	if moved > 0 {
		a.emit(EventMailNew, MailNewEvent{AccountID: accountID, FolderID: dest.ID, Count: moved})
	}
}

// archiveFromFolder moves msgs, which all sit in sourceID, to dest in one
// pooled task and command and drops their rows. It returns how many moved.
func (a *App) archiveFromFolder(account storage.Account, sourceID int64, dest storage.Folder, msgs []*storage.Message, res *BulkArchiveDTO) int {
	source, err := a.store.GetFolder(a.ctx, sourceID)
	if err != nil {
		res.fail(len(msgs), err)
		return 0
	}
	if source.ID == dest.ID {
		res.fail(len(msgs), fmt.Errorf("pelton: this message is already in %s", dest.Name))
		return 0
	}
	var done []*storage.Message
	err = a.protocolFor(account).moveMessages(msgs, *source, dest, account, func(i int, raw []byte, exportError string) {
		m := msgs[i]
		if err := a.store.DeleteMessage(a.ctx, m.ID); err != nil && !errors.Is(err, storage.ErrMessageNotFound) {
			res.fail(1, err)
			return
		}
		if err := a.store.DeleteAttachmentFilesForMessage(m.AccountID, m.ID); err != nil {
			a.log.Error("move: remove attachment files", "id", m.ID, "err", err)
		}
		var path string
		if len(raw) > 0 {
			if path, err = exportOptions(account).Write(exportMeta(m), raw); err != nil {
				exportError = err.Error()
				a.log.Error("archive export: write file", "id", m.ID, "err", err)
			}
		}
		done = append(done, m)
		res.Done = append(res.Done, m.ID)
		res.Undo = append(res.Undo, ArchiveUndoDTO{
			MessageID:        m.MessageID,
			OriginalFolderID: source.ID,
			DestFolderID:     dest.ID,
			ExportPath:       path,
			ExportError:      exportError,
		})
	})
	if err != nil {
		res.fail(len(msgs)-len(done), err)
	}
	for _, m := range done {
		a.scriptMoved(a.ctx, m, dest)
	}
	return len(done)
}

// keywordChange is a keyword pair set on a message just before it moves, so the
// server's filter sees the user's verdict (RFC 5788 $Junk / $NotJunk).
type keywordChange struct {
	add, remove imap.Flag
}

// moveMessageTo performs the server move of a cached message to dest, then drops
// the local row and its files. It is the shared core of archive, move and the
// spam marks. A non-nil kw is stored on the message first, where the source
// mailbox keeps it; a keyword the server refuses never blocks the move.
//
// Asking for a move into the folder the message already sits in is an error
// rather than a silent success: the caller drops the row from the list on
// success, so reporting one for a move that never happened made the message
// look deleted until the next sync brought it back.
func (a *App) moveMessageTo(m *storage.Message, dest storage.Folder, kw *keywordChange) (ArchiveUndoDTO, error) {
	source, err := a.store.GetFolder(a.ctx, m.FolderID)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	if dest.ID == source.ID {
		return ArchiveUndoDTO{}, fmt.Errorf("pelton: this message is already in %s", dest.Name)
	}
	account, err := a.store.GetAccount(a.ctx, m.AccountID)
	if err != nil {
		return ArchiveUndoDTO{}, err
	}
	return a.protocolFor(*account).moveMessage(m, *source, dest, *account, kw)
}

// finishMove is the local half of a move the server has already accepted: it
// drops the cached row and its files, announces the destination, and writes the
// export copy when raw was fetched.
func (a *App) finishMove(m *storage.Message, source, dest storage.Folder, account storage.Account, raw []byte, exportError string) (ArchiveUndoDTO, error) {
	// a sync of the source may have dropped the row already; the move is
	// done either way.
	if err := a.store.DeleteMessage(a.ctx, m.ID); err != nil && !errors.Is(err, storage.ErrMessageNotFound) {
		return ArchiveUndoDTO{}, err
	}
	if err := a.store.DeleteAttachmentFilesForMessage(m.AccountID, m.ID); err != nil {
		a.log.Error("move: remove attachment files", "id", m.ID, "err", err)
	}
	a.emit(EventMailNew, MailNewEvent{AccountID: m.AccountID, FolderID: dest.ID, Count: 1})

	var path string
	if len(raw) > 0 {
		var err error
		path, err = exportOptions(account).Write(exportMeta(m), raw)
		if err != nil {
			exportError = err.Error()
			a.log.Error("archive export: write file", "id", m.ID, "err", err)
		}
	}
	return ArchiveUndoDTO{
		MessageID:        m.MessageID,
		OriginalFolderID: source.ID,
		DestFolderID:     dest.ID,
		ExportPath:       path,
		ExportError:      exportError,
	}, nil
}

// exportWanted reports whether this move should also leave a local .eml copy:
// the account asked for it, a directory is set, and the destination really is
// the archive rather than any other folder the user moved mail to.
func exportWanted(account storage.Account, dest storage.Folder) bool {
	return account.ExportOnArchive && account.ExportDir != "" && folderRole(dest) == roleArchive
}

// exportOptions maps an account's stored export settings onto the exporter.
func exportOptions(account storage.Account) mailexport.Options {
	return mailexport.Options{
		Dir:        account.ExportDir,
		Subfolders: account.ExportSubfolders,
		Template:   account.ExportNameTemplate,
	}
}

// exportMeta is what the file name is built from. The display name is preferred
// over the bare address for {from}, matching what the message list shows.
func exportMeta(m *storage.Message) mailexport.Meta {
	from := m.FromName
	if from == "" {
		from = m.FromAddress
	}
	return mailexport.Meta{
		Date:      m.Date,
		Subject:   m.Subject,
		From:      from,
		MessageID: m.MessageID,
	}
}

// RestoreMessage undoes a move: it finds the message in fromFolderID by its rfc
// Message-ID (its UID changed when it was moved) and moves it back to
// toFolderID. Undoing a spam mark also takes back the keyword the mark set, so
// the server's filter is not left learning from a verdict the user withdrew. It
// errors when the message has no Message-ID, the folders belong to different
// accounts, or the server can no longer find it.
func (a *App) RestoreMessage(rfcMessageID string, fromFolderID, toFolderID int64) error {
	if err := a.ready(); err != nil {
		return err
	}
	if rfcMessageID == "" {
		return fmt.Errorf("pelton: this message cannot be moved back (no Message-ID)")
	}
	from, err := a.store.GetFolder(a.ctx, fromFolderID)
	if err != nil {
		return err
	}
	dest, err := a.store.GetFolder(a.ctx, toFolderID)
	if err != nil {
		return err
	}
	if from.AccountID != dest.AccountID {
		return fmt.Errorf("pelton: cannot move a message to another account's folder")
	}
	account, err := a.store.GetAccount(a.ctx, dest.AccountID)
	if err != nil {
		return err
	}
	// undoing a spam mark takes back the keyword the mark set.
	var kw *keywordChange
	switch {
	case folderRole(*from) == roleJunk:
		kw = &keywordChange{remove: keywordJunk}
	case folderRole(*dest) == roleJunk:
		kw = &keywordChange{remove: keywordNotJunk}
	}
	if err := a.protocolFor(*account).moveBack(rfcMessageID, *from, *dest, *account, kw); err != nil {
		return err
	}
	if folderRole(*from) == roleJunk {
		if err := a.store.ForgetSpamOrigin(a.ctx, from.AccountID, rfcMessageID); err != nil {
			a.log.Error("undo spam: forget origin", "err", err)
		}
	}
	return nil
}

// archiveCreate lets one archive at a time make an account's missing Archive
// folder, so two at once do not both try.
var archiveCreate sync.Mutex

// findArchiveFolder returns where the account's archived mail goes: its
// archive-role folder, a folder named like one, or the all-mail folder of a
// label-based server such as Gmail. An account with none of these gets an
// Archive folder made for it.
func (a *App) findArchiveFolder(accountID int64) (storage.Folder, error) {
	if f, ok, err := a.existingArchiveFolder(accountID); err != nil || ok {
		return f, err
	}
	archiveCreate.Lock()
	defer archiveCreate.Unlock()
	if f, ok, err := a.existingArchiveFolder(accountID); err != nil || ok {
		return f, err
	}
	made, err := a.CreateFolder(CreateFolderRequest{AccountID: accountID, Name: storage.FolderArchive})
	if err != nil {
		return storage.Folder{}, fmt.Errorf("pelton: this account has no Archive folder and one could not be created: %w", err)
	}
	f, err := a.store.GetFolder(a.ctx, made.ID)
	if err != nil {
		return storage.Folder{}, err
	}
	return *f, nil
}

func (a *App) existingArchiveFolder(accountID int64) (storage.Folder, bool, error) {
	f, ok, err := a.findRoleFolder(accountID, roleArchive)
	if err != nil || ok {
		return f, ok, err
	}
	folders, err := a.store.ListFolders(a.ctx, accountID)
	if err != nil {
		return storage.Folder{}, false, err
	}
	if f, ok := archiveByName(folders); ok {
		return f, true, nil
	}
	f, ok = allMailFolder(folders)
	return f, ok, nil
}

// allMailFolder finds the folder a label-based server keeps every message
// in. Moving a message there takes it out of the inbox, which is what
// archiving means on such a server.
func allMailFolder(folders []storage.Folder) (storage.Folder, bool) {
	for _, f := range folders {
		if folderRole(f) != roleNormal {
			continue
		}
		for _, attr := range f.Attributes {
			if strings.EqualFold(strings.TrimPrefix(attr, "\\"), "all") {
				return f, true
			}
		}
	}
	return storage.Folder{}, false
}

// archiveNames are what servers call an archive folder they do not mark as
// one, in lower case.
var archiveNames = map[string]bool{
	"archives": true, "archiv": true, "archivo": true, "archivio": true,
	"arquivo": true, "archief": true, "arkiv": true, "archiwum": true,
}

// archiveByName finds a folder that is an archive by its name alone, for an
// account with no folder in the archive role. A folder that has another role
// is not taken, and one at the top level goes before one further down.
func archiveByName(folders []storage.Folder) (storage.Folder, bool) {
	var nested *storage.Folder
	for i, f := range folders {
		if folderRole(f) != roleNormal {
			continue
		}
		path := pimap.StripInboxNamespace(f.IMAPPath, f.Delimiter)
		name := path
		if f.Delimiter != "" {
			name = path[strings.LastIndex(path, f.Delimiter)+1:]
		}
		if !archiveNames[strings.ToLower(name)] {
			continue
		}
		if name == path {
			return f, true
		}
		if nested == nil {
			nested = &folders[i]
		}
	}
	if nested != nil {
		return *nested, true
	}
	return storage.Folder{}, false
}

// findRoleFolder returns the account's first folder with the given role, and
// false when it has none.
func (a *App) findRoleFolder(accountID int64, role string) (storage.Folder, bool, error) {
	folders, err := a.store.ListFolders(a.ctx, accountID)
	if err != nil {
		return storage.Folder{}, false, err
	}
	for _, f := range folders {
		if folderRole(f) == role {
			return f, true, nil
		}
	}
	return storage.Folder{}, false, nil
}
