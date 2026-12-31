package desktop

import (
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// fileFilter is one entry of a file dialog's type list: a label and a
// semicolon separated list of patterns, e.g. "*.pem;*.crt".
type fileFilter = application.FileFilter

// openDialogOptions describes a file or folder picker.
type openDialogOptions struct {
	Title   string
	Filters []fileFilter
	// Directory is where the dialog opens, empty for the system's choice.
	Directory string
	// ShowHidden lists hidden files and folders, which a mail program's
	// store often is, and opens folders macOS shows as packages.
	ShowHidden bool
}

// saveDialogOptions describes a save dialog.
type saveDialogOptions struct {
	Title           string
	DefaultFilename string
	Filters         []fileFilter
	// Directory is where the dialog opens, empty for the system's choice.
	Directory string
}

// settingLastSaveDir holds the folder attachments were last saved to.
const settingLastSaveDir = "last_save_dir"

// lastSaveDir is the folder a save dialog for attachments opens in: the one
// used last, while the setting is on and the folder still exists.
func (a *App) lastSaveDir() string {
	if !a.boolSetting(settingRememberSaveDir, true) {
		return ""
	}
	dir := a.stringSetting(settingLastSaveDir, "")
	if info, err := os.Stat(dir); dir == "" || err != nil || !info.IsDir() {
		return ""
	}
	return dir
}

// rememberSaveDir keeps dir as the folder the next save dialog opens in.
func (a *App) rememberSaveDir(dir string) {
	if dir == "" || a.store == nil || !a.boolSetting(settingRememberSaveDir, true) {
		return
	}
	if err := a.store.Set(a.ctx, settingLastSaveDir, dir); err != nil {
		a.log.Error("remember save folder", "err", err)
	}
}

// The dialog helpers below return an empty path (or no paths) and no error
// when the user cancels, and the same before the app is running, so callers
// treat "" as "nothing chosen".

// openFileDialog asks for one existing file.
func (a *App) openFileDialog(o openDialogOptions) (string, error) {
	if a.wapp == nil {
		return "", nil
	}
	return a.wapp.Dialog.OpenFileWithOptions(a.openOptions(o, true, false)).PromptForSingleSelection()
}

// openMultipleFilesDialog asks for any number of existing files.
func (a *App) openMultipleFilesDialog(o openDialogOptions) ([]string, error) {
	if a.wapp == nil {
		return nil, nil
	}
	return a.wapp.Dialog.OpenFileWithOptions(a.openOptions(o, true, false)).PromptForMultipleSelection()
}

// openDirectoryDialog asks for a folder.
func (a *App) openDirectoryDialog(o openDialogOptions) (string, error) {
	if a.wapp == nil {
		return "", nil
	}
	return a.wapp.Dialog.OpenFileWithOptions(a.openOptions(o, false, true)).PromptForSingleSelection()
}

// saveFileDialog asks where to write a file.
func (a *App) saveFileDialog(o saveDialogOptions) (string, error) {
	if a.wapp == nil {
		return "", nil
	}
	if onMobile {
		return mobileSavePath(o.DefaultFilename)
	}
	opts := &application.SaveFileDialogOptions{
		Title:                o.Title,
		Filename:             o.DefaultFilename,
		Filters:              o.Filters,
		Directory:            o.Directory,
		CanCreateDirectories: true,
	}
	if a.win != nil {
		opts.Window = a.win
	}
	return a.wapp.Dialog.SaveFileWithOptions(opts).PromptForSingleSelection()
}

func (a *App) openOptions(o openDialogOptions, files, dirs bool) *application.OpenFileDialogOptions {
	opts := &application.OpenFileDialogOptions{
		Title:                o.Title,
		Filters:              o.Filters,
		CanChooseFiles:       files,
		CanChooseDirectories: dirs,
		CanCreateDirectories: dirs,
		Directory:            o.Directory,
		ShowHiddenFiles:      o.ShowHidden,
		// an Apple Mail mailbox is a folder ending in .mbox, which macOS
		// would otherwise offer as a single file.
		TreatsFilePackagesAsDirectories: o.ShowHidden,
	}
	if a.win != nil {
		opts.Window = a.win
	}
	return opts
}
