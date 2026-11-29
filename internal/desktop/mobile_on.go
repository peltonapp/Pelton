//go:build ios || android

// mobile_on.go is what the phone apps do differently from a desktop: where
// secrets are kept, where a saved file goes, and how it is handed on.
package desktop

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/zalando/go-keyring"

	"github.com/peltonapp/Pelton/internal/credentials"
)

// onMobile reports that this build is the iOS or Android app.
const onMobile = true

func init() {
	credentials.SetBackend(secureStore{})
}

// secureStore keeps secrets in the phone's own secure storage: the app's
// Keychain items on iOS, Keystore-backed storage on Android.
type secureStore struct{}

func secureKey(service, user string) string {
	return service + "/" + user
}

func (secureStore) Set(service, user, secret string) error {
	return application.Mobile.SecureSet(secureKey(service, user), secret)
}

func (secureStore) Get(service, user string) (string, error) {
	value, found, err := application.Mobile.SecureGet(secureKey(service, user))
	if err != nil {
		return "", err
	}
	if !found {
		return "", keyring.ErrNotFound
	}
	return value, nil
}

func (secureStore) Delete(service, user string) error {
	return application.Mobile.SecureDelete(secureKey(service, user))
}

// mobileSavePath picks where a file the user saves is written. A phone has no
// save dialog, so it goes into a Downloads folder inside the app's own storage
// under a name that is not taken yet.
func mobileSavePath(name string) (string, error) {
	root := application.Mobile.StoragePath()
	if root == "" {
		return "", fmt.Errorf("pelton: the app's storage folder is not available")
	}
	dir := filepath.Join(root, "Downloads")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", fmt.Errorf("pelton: create %q: %w", dir, err)
	}
	name = filepath.Base(name)
	if name == "" || name == "." || name == string(filepath.Separator) {
		name = "attachment"
	}
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	path := filepath.Join(dir, name)
	for i := 2; ; i++ {
		if _, err := os.Stat(path); os.IsNotExist(err) {
			return path, nil
		}
		path = filepath.Join(dir, stem+" "+strconv.Itoa(i)+ext)
	}
}

// mobileShareFile opens the system share sheet for a saved file, which is how
// it reaches the Files app or another app.
func mobileShareFile(path string) {
	payload, err := json.Marshal(map[string]string{"url": "file://" + path})
	if err != nil {
		return
	}
	application.Mobile.Share(string(payload))
}

// mobileOpenURL hands a link to the phone, which opens it in the browser or
// the app registered for it.
func mobileOpenURL(link string) {
	application.Mobile.OpenURL(link)
}

// mobileStatusBar sets the status bar text to suit the page: light text over
// a dark page, dark text over a light one. Android also takes the colour.
func mobileStatusBar(red, green, blue uint8, dark bool) {
	style := "dark"
	if dark {
		style = "light"
	}
	payload, err := json.Marshal(map[string]any{
		"style":  style,
		"hidden": false,
		"color":  fmt.Sprintf("#%02X%02X%02X", red, green, blue),
	})
	if err != nil {
		return
	}
	application.Mobile.SetStatusBar(string(payload))
}

// mobileNotificationPayload is the JSON both platforms take for a local
// notification.
func mobileNotificationPayload(title, body string) string {
	payload, err := json.Marshal(map[string]any{"title": title, "body": body, "delay": 1})
	if err != nil {
		return ""
	}
	return string(payload)
}

// refreshOnForeground syncs mail when the app comes back to the front. A
// phone suspends the app in the background and its connections with it, so
// what is on screen is stale until something asks again.
func (a *App) refreshOnForeground() {
	if a.demoMode || a.store == nil {
		return
	}
	goSafe("refreshing mail after returning to the app", func() {
		if err := a.syncListedAccounts(nil, false); err != nil {
			a.log.Warn("sync on returning to the app", "err", err)
		}
	})
}
