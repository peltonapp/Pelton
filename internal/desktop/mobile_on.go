//go:build ios || android

// mobile_on.go is what the phone apps do differently from a desktop: where
// secrets are kept, where a saved file goes, and how it is handed on.
package desktop

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
	"github.com/zalando/go-keyring"

	"github.com/peltonapp/Pelton/internal/credentials"
)

// onMobile reports that this build is the iOS or Android app.
const onMobile = true

func init() {
	credentials.SetBackend(phoneSecureStore())
}

func secureKey(service, user string) string {
	return service + "/" + user
}

// wailsSecureStore is the secure storage Wails offers on both phones:
// Keychain items on iOS, Keystore-backed storage on Android.
type wailsSecureStore struct{}

func (wailsSecureStore) Set(service, user, secret string) error {
	return application.Mobile.SecureSet(secureKey(service, user), secret)
}

func (wailsSecureStore) Get(service, user string) (string, error) {
	value, found, err := application.Mobile.SecureGet(secureKey(service, user))
	if err != nil {
		return "", err
	}
	if !found {
		return "", keyring.ErrNotFound
	}
	return value, nil
}

func (wailsSecureStore) Delete(service, user string) error {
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

// mobilePreviewDir is the folder inside the app's own storage where copies of
// attachments wait for the system viewer.
func mobilePreviewDir() (string, error) {
	root := application.Mobile.StoragePath()
	if root == "" {
		return "", fmt.Errorf("pelton: the app's storage folder is not available")
	}
	return filepath.Join(root, "preview"), nil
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

// mobileHaptic plays one of Wails' haptic patterns.
func mobileHaptic(name string) {
	application.Mobile.Haptic(name)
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

// mobileNotificationPayload is the JSON both phones' notification code takes:
// the text, and the ids a tap hands back to dispatchNotificationResponse.
func mobileNotificationPayload(n notification) string {
	payload := map[string]any{
		"id":    "pelton-" + strconv.FormatInt(notifySeq.Add(1), 10),
		"title": n.title,
		"body":  n.body,
	}
	if n.messageID > 0 {
		payload[notifyDataMessageID] = n.messageID
	}
	if n.feedEntryID > 0 {
		payload[notifyDataFeedEntry] = n.feedEntryID
	}
	if n.chatRoom != "" {
		payload[notifyDataChatRoom] = n.chatRoom
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return ""
	}
	return string(raw)
}

// phone is what the native side of the phone apps reaches Go through: the
// running App once it has started, and notification taps that arrived before
// the frontend could hear about them.
var phone struct {
	mu       sync.Mutex
	app      *App
	frontend bool
	pending  []map[string]any
	started  chan struct{}
	cancel   context.CancelFunc
	// saving is the system's energy saving: Low Power Mode or Battery Saver,
	// while the phone is not charging.
	saving atomic.Bool
	// away is when the app last went to the background, zero while it is in
	// front.
	away time.Time
}

// phoneWentAway runs when the app goes to the background. With the app lock
// on and no idle time it locks at once; otherwise phoneCameBack decides.
func (a *App) phoneWentAway() {
	phone.mu.Lock()
	phone.away = time.Now()
	phone.mu.Unlock()
	if a.lock.Enabled() && a.intSetting(settingAppLockIdle, defaultAppLockIdle) <= 0 {
		a.lock.Lock()
	}
}

// phoneCameBack runs when the app returns to the front, and locks it when it
// was away for at least the lock's idle time.
func (a *App) phoneCameBack() {
	phone.mu.Lock()
	away := phone.away
	phone.away = time.Time{}
	phone.mu.Unlock()
	if away.IsZero() || !a.lock.Enabled() {
		return
	}
	idle := time.Duration(max(a.intSetting(settingAppLockIdle, defaultAppLockIdle), 0)) * time.Minute
	if time.Since(away) >= idle {
		a.lock.Lock()
	}
}

func init() {
	phone.started = make(chan struct{})
}

// phoneStarted registers a as the running app, once its store is open, and
// applies the background mail settings.
func (a *App) phoneStarted() {
	phone.mu.Lock()
	first := phone.app == nil
	phone.app = a
	phone.mu.Unlock()
	if first {
		close(phone.started)
		a.clearPreviews()
	}
	a.watchEnergy()
	a.applyBackgroundCheck()
}

// energySaving reports whether the phone asks apps to save energy (Low Power
// Mode, Battery Saver) and is not charging. Pelton then does no background
// work of its own; see lowPowerMode.
func (a *App) energySaving() bool {
	return phone.saving.Load()
}

// setEnergySaving records a change of the phone's energy saving and tells the
// frontend.
func setEnergySaving(active bool) {
	if phone.saving.Swap(active) == active {
		return
	}
	phone.mu.Lock()
	a := phone.app
	phone.mu.Unlock()
	if a == nil {
		return
	}
	a.log.Info("energy saving", "active", active)
	a.emit(EventEnergySaving, EnergySavingEvent{Active: active})
}

// phoneFrontendReady runs when the page has loaded its runtime. A tap on a
// notification that started the app is handed on now, when something listens.
func (a *App) phoneFrontendReady() {
	phone.mu.Lock()
	phone.frontend = true
	pending := phone.pending
	phone.pending = nil
	phone.mu.Unlock()
	for _, info := range pending {
		a.openPhoneNotification(info)
	}
}

// phoneNotificationOpened takes a tap on a notification from the native side.
// info is the data the notification was posted with.
func phoneNotificationOpened(info map[string]any) {
	phone.mu.Lock()
	a := phone.app
	if a == nil || !phone.frontend {
		phone.pending = append(phone.pending, info)
		phone.mu.Unlock()
		return
	}
	phone.mu.Unlock()
	a.openPhoneNotification(info)
}

// openPhoneNotification does what the desktop does with a clicked
// notification.
func (a *App) openPhoneNotification(info map[string]any) {
	a.onNotificationResponse(notifications.NotificationResult{
		Response: notifications.NotificationResponse{UserInfo: info},
	})
}

// phoneBackgroundSettle is how long a background check waits after the sync
// itself, for message bodies still on their way and the notifications that
// follow them.
const phoneBackgroundSettle = 4 * time.Second

// runPhoneBackgroundSync is one background check, started by the system while
// the app is not on screen. It waits for the app to start if the check
// launched it, syncs every account and returns within seconds, whether it got
// through or not. It reports whether every account synced.
func runPhoneBackgroundSync(seconds int) bool {
	deadline := time.Now().Add(time.Duration(seconds) * time.Second)
	wait, stop := context.WithDeadline(context.Background(), deadline)
	phone.mu.Lock()
	phone.cancel = stop
	phone.mu.Unlock()
	defer stop()

	select {
	case <-phone.started:
	case <-wait.Done():
		return false
	}
	phone.mu.Lock()
	a := phone.app
	phone.mu.Unlock()
	if a.demoMode || a.store == nil {
		return true
	}

	ctx, cancel := context.WithDeadline(a.ctx, deadline.Add(-phoneBackgroundSettle))
	defer cancel()
	go func() {
		<-wait.Done()
		cancel()
	}()
	ok := a.backgroundSync(ctx)
	select {
	case <-wait.Done():
	case <-time.After(phoneBackgroundSettle):
	}
	return ok
}

// cancelPhoneBackgroundSync ends a running background check at once, when the
// system takes back the time it gave.
func cancelPhoneBackgroundSync() {
	phone.mu.Lock()
	if phone.cancel != nil {
		phone.cancel()
	}
	phone.mu.Unlock()
}

// backgroundSync syncs every remote account side by side until ctx ends. It
// reports whether all of them got through.
func (a *App) backgroundSync(ctx context.Context) bool {
	accounts, err := a.store.ListAccounts(ctx)
	if err != nil {
		a.log.Warn("background check", "err", err)
		return false
	}
	var failed atomic.Bool
	var wg sync.WaitGroup
	for _, account := range accounts {
		if account.Local {
			continue
		}
		wg.Go(func() {
			if err := a.syncAccountCtx(ctx, account, false); err != nil {
				failed.Store(true)
				a.log.Warn("background check", "account", account.ID, "err", err)
			}
		})
	}
	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()
	select {
	case <-done:
		return !failed.Load()
	case <-ctx.Done():
		return false
	}
}

// hasRemoteAccount reports whether there is an account with a server to check.
func (a *App) hasRemoteAccount() bool {
	accounts, err := a.store.ListAccounts(a.ctx)
	if err != nil {
		return false
	}
	for _, account := range accounts {
		if !account.Local {
			return true
		}
	}
	return false
}

// applyBackgroundCheck turns the phone's background mail on or off to match
// the settings and whether there is any account to check.
func (a *App) applyBackgroundCheck() {
	if a.demoMode || a.store == nil {
		return
	}
	on := a.boolSetting(settingBackgroundCheck, true) && a.hasRemoteAccount()
	instant := on && a.boolSetting(settingInstantNotifications, false)
	setPhoneBackground(on, instant)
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
