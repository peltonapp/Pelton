//go:build ios

package desktop

/*
#include <stdlib.h>

// Implemented by the app target, mobile/ios/Pelton.
void pelton_ios_post_notification(const char *json);
int pelton_ios_notification_status(void);
int pelton_ios_request_notification_permission(void);
void pelton_ios_set_background_refresh(int enabled);
void pelton_ios_set_privacy_cover(int enabled);
int pelton_ios_keychain_set(const char *key, const char *value);
char *pelton_ios_keychain_get(const char *key, int *status);
int pelton_ios_keychain_delete(const char *key);
void pelton_ios_start_scan(void);
void pelton_ios_finish_scan(void);
void pelton_ios_ask_code(const char *title, const char *message);
void pelton_ios_set_badge(int count);
int pelton_ios_preview_file(const char *path);
int pelton_ios_summary_available(void);
char *pelton_ios_summarize(const char *instructions, const char *mail, int *status);
void pelton_ios_summarize_stop(void);
*/
import "C"

import (
	"encoding/json"
	"fmt"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/zalando/go-keyring"

	"github.com/peltonapp/Pelton/internal/credentials"
)

// errSecItemNotFound is the Keychain's answer for a key it has no item for.
const errSecItemNotFound = -25300

// keychainStore keeps secrets in Keychain items of Pelton's own that stay
// readable after the first unlock since the phone started, so a background
// check on a locked phone can still log in. Secrets an earlier build kept in
// Wails' store, which is only readable while the phone is unlocked, move over
// the first time they are read.
type keychainStore struct {
	legacy wailsSecureStore
}

func phoneSecureStore() credentials.Backend {
	return keychainStore{}
}

func (s keychainStore) Set(service, user, secret string) error {
	key := C.CString(secureKey(service, user))
	defer C.free(unsafe.Pointer(key))
	value := C.CString(secret)
	defer C.free(unsafe.Pointer(value))
	if status := C.pelton_ios_keychain_set(key, value); status != 0 {
		return fmt.Errorf("pelton: store a secret in the keychain: status %d", int(status))
	}
	_ = s.legacy.Delete(service, user)
	return nil
}

func (s keychainStore) Get(service, user string) (string, error) {
	key := C.CString(secureKey(service, user))
	defer C.free(unsafe.Pointer(key))
	var status C.int
	value := C.pelton_ios_keychain_get(key, &status)
	if value != nil {
		defer C.free(unsafe.Pointer(value))
		return C.GoString(value), nil
	}
	if status != errSecItemNotFound {
		return "", fmt.Errorf("pelton: read a secret from the keychain: status %d", int(status))
	}
	secret, err := s.legacy.Get(service, user)
	if err != nil {
		return "", err
	}
	if err := s.Set(service, user, secret); err != nil {
		return "", err
	}
	return secret, nil
}

func (s keychainStore) Delete(service, user string) error {
	key := C.CString(secureKey(service, user))
	defer C.free(unsafe.Pointer(key))
	legacyErr := s.legacy.Delete(service, user)
	switch status := C.pelton_ios_keychain_delete(key); {
	case status == 0:
		return nil
	case status != errSecItemNotFound:
		return fmt.Errorf("pelton: delete a secret from the keychain: status %d", int(status))
	case legacyErr == nil:
		return nil
	default:
		return keyring.ErrNotFound
	}
}

// postMobileNotification shows a local notification. The system asks for
// permission the first time.
func postMobileNotification(n notification) {
	payload := mobileNotificationPayload(n)
	if payload == "" {
		return
	}
	raw := C.CString(payload)
	defer C.free(unsafe.Pointer(raw))
	C.pelton_ios_post_notification(raw)
}

// mobileSetBadge puts the unread count on the app icon, or clears it at zero.
func mobileSetBadge(count int) bool {
	C.pelton_ios_set_badge(C.int(count))
	return true
}

func mobileNotificationStatus() string {
	switch C.pelton_ios_notification_status() {
	case 0:
		return notificationPermissionUndetermined
	case 1:
		return notificationPermissionDenied
	default:
		return notificationPermissionGranted
	}
}

func mobileRequestNotifications() bool {
	return C.pelton_ios_request_notification_permission() != 0
}

// setPhoneBackground turns the background refresh task on or off. iOS has no
// instant delivery without a push relay, so instant is not used.
func setPhoneBackground(on, _ bool) {
	enabled := C.int(0)
	if on {
		enabled = 1
	}
	C.pelton_ios_set_background_refresh(enabled)
}

func mobileOpenBatterySettings() {}

func mobileBatteryExempt() bool { return false }

func setPhonePrivacyCover(on bool) {
	enabled := C.int(0)
	if on {
		enabled = 1
	}
	C.pelton_ios_set_privacy_cover(enabled)
}

// mobileViewFile shows a saved file in QuickLook; false when QuickLook
// cannot show it.
func mobileViewFile(path string) bool {
	cpath := C.CString(path)
	defer C.free(unsafe.Pointer(cpath))
	return C.pelton_ios_preview_file(cpath) != 0
}

// mobileSummaryAvailable reports whether the phone's own language model
// (Apple Intelligence) is there and ready.
func mobileSummaryAvailable() bool {
	return C.pelton_ios_summary_available() != 0
}

// mobileSummarize has the phone's own language model write the preview line
// of a mail, and says what the attempt came to. It waits for the model.
func mobileSummarize(instructions, mail string) (string, int) {
	crules := C.CString(instructions)
	defer C.free(unsafe.Pointer(crules))
	cmail := C.CString(mail)
	defer C.free(unsafe.Pointer(cmail))
	var status C.int
	out := C.pelton_ios_summarize(crules, cmail, &status)
	if out == nil {
		return "", int(status)
	}
	defer C.free(unsafe.Pointer(out))
	return C.GoString(out), int(status)
}

// mobileSummarizeStop stops the summary the model is writing.
func mobileSummarizeStop() { C.pelton_ios_summarize_stop() }

func nativeStartScan() { C.pelton_ios_start_scan() }

func nativeFinishScan() { C.pelton_ios_finish_scan() }

func nativeAskCode(title, message string) {
	ctitle := C.CString(title)
	defer C.free(unsafe.Pointer(ctitle))
	cmessage := C.CString(message)
	defer C.free(unsafe.Pointer(cmessage))
	C.pelton_ios_ask_code(ctitle, cmessage)
}

// PeltonScanned takes the text of a QR code the scanner read; see
// phoneScanned.
//
//export PeltonScanned
func PeltonScanned(text *C.char) C.int {
	return C.int(phoneScanned(C.GoString(text)))
}

// PeltonScanEnded reports the scanner closing without a complete transfer;
// noCamera is 1 when the camera may not be used.
//
//export PeltonScanEnded
func PeltonScanEnded(noCamera C.int) {
	phoneScanEnded(noCamera != 0)
}

// PeltonCodeEntered answers the code prompt; code is NULL when cancelled.
//
//export PeltonCodeEntered
func PeltonCodeEntered(code *C.char) {
	if code == nil {
		phoneCodeEntered(nil)
		return
	}
	typed := C.GoString(code)
	phoneCodeEntered(&typed)
}

// PeltonNotificationOpened is called by the app when a notification is
// tapped. userInfo is the JSON data the notification was posted with.
//
//export PeltonNotificationOpened
func PeltonNotificationOpened(userInfo *C.char) {
	info := map[string]any{}
	_ = json.Unmarshal([]byte(C.GoString(userInfo)), &info)
	phoneNotificationOpened(info)
}

// PeltonBackgroundSync runs one background check within seconds and returns
// 1 when every account synced, 0 otherwise.
//
//export PeltonBackgroundSync
func PeltonBackgroundSync(seconds C.int) C.int {
	if runPhoneBackgroundSync(int(seconds)) {
		return 1
	}
	return 0
}

// PeltonBackgroundSyncCancel ends a running background check at once.
//
//export PeltonBackgroundSyncCancel
func PeltonBackgroundSyncCancel() {
	cancelPhoneBackgroundSync()
}

// watchEnergy follows Low Power Mode and charging through the battery events
// Wails posts for the app's whole life.
func (a *App) watchEnergy() {
	var power struct {
		Charging bool `json:"charging"`
		LowPower bool `json:"lowPower"`
	}
	if err := json.Unmarshal([]byte(application.IOS.PowerJSON()), &power); err == nil {
		setEnergySaving(power.LowPower && !power.Charging)
	}
	if a.wapp == nil {
		return
	}
	a.wapp.Event.OnApplicationEvent(events.IOS.BatteryChanged, func(e *application.ApplicationEvent) {
		data := e.Context().Data()
		low, _ := data["lowPowerMode"].(bool)
		state, _ := data["state"].(string)
		setEnergySaving(low && state != "charging" && state != "full")
	})
}

// watchForeground refreshes mail each time the app returns to the front.
func (a *App) watchForeground() {
	if a.wapp == nil {
		return
	}
	a.wapp.Event.OnApplicationEvent(events.IOS.ApplicationWillEnterForeground, func(*application.ApplicationEvent) {
		a.phoneCameBack()
		a.refreshOnForeground()
	})
	a.wapp.Event.OnApplicationEvent(events.IOS.ApplicationDidEnterBackground, func(*application.ApplicationEvent) {
		a.phoneWentAway()
	})
}
