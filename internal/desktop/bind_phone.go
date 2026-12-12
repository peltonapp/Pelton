package desktop

import (
	"runtime"
	"strconv"
)

// What NotificationPermission reports.
const (
	notificationPermissionGranted      = "granted"
	notificationPermissionDenied       = "denied"
	notificationPermissionUndetermined = "undetermined"
	notificationPermissionUnsupported  = "unsupported"
)

// NotificationPermission reports whether the phone lets Pelton show
// notifications: "granted", "denied", "undetermined" while the user has not
// been asked yet, or "unsupported" on a desktop, which asks on its own.
func (a *App) NotificationPermission() string {
	return mobileNotificationStatus()
}

// RequestNotificationPermission asks the phone to let Pelton show
// notifications and reports whether it may. The system question is shown at
// most once; after that this only reports the answer, which the user can
// change in the system settings. It returns false on a desktop.
func (a *App) RequestNotificationPermission() bool {
	return mobileRequestNotifications()
}

// BackgroundMailDTO is how the phone looks for new mail while Pelton is not
// on screen.
type BackgroundMailDTO struct {
	// BackgroundCheck lets the system wake Pelton now and then to check.
	BackgroundCheck bool `json:"backgroundCheck"`
	// InstantNotifications keeps a connection to the mail server open (Android
	// only), shown by an ongoing notification.
	InstantNotifications bool `json:"instantNotifications"`
	// InstantAvailable is true where InstantNotifications can be turned on.
	InstantAvailable bool `json:"instantAvailable"`
	// BatteryExempt is true when Android leaves Pelton out of its battery
	// optimisation, which instant notifications need to stay reliable.
	BatteryExempt bool `json:"batteryExempt"`
}

// BackgroundMail returns the background mail settings.
func (a *App) BackgroundMail() BackgroundMailDTO {
	return BackgroundMailDTO{
		BackgroundCheck:      a.boolSetting(settingBackgroundCheck, true),
		InstantNotifications: a.boolSetting(settingInstantNotifications, false),
		InstantAvailable:     runtime.GOOS == "android",
		BatteryExempt:        mobileBatteryExempt(),
	}
}

// SetBackgroundCheck turns the background check on or off.
func (a *App) SetBackgroundCheck(on bool) error {
	return a.SetSetting(settingBackgroundCheck, strconv.FormatBool(on))
}

// SetInstantNotifications turns instant notifications on or off. They only
// run while the background check is on too.
func (a *App) SetInstantNotifications(on bool) error {
	return a.SetSetting(settingInstantNotifications, strconv.FormatBool(on))
}

// EnergySaving reports whether the phone is saving energy (Low Power Mode or
// Battery Saver, while not charging). Mail is then only checked when the app
// is opened or refreshed by hand. EventEnergySaving reports changes. Always
// false on a desktop.
func (a *App) EnergySaving() bool {
	return a.energySaving()
}

// hapticKinds maps the kinds HapticFeedback takes to the names Wails' haptics
// use on both phones.
var hapticKinds = map[string]string{
	"selection": "selection",
	"light":     "impact-light",
	"medium":    "impact-medium",
	"success":   "success",
	"warning":   "warning",
	"error":     "error",
}

// HapticFeedback plays a short haptic on a phone: "selection", "light",
// "medium", "success", "warning" or "error". An unknown kind, and any kind
// on a desktop, does nothing.
func (a *App) HapticFeedback(kind string) {
	if name, ok := hapticKinds[kind]; ok {
		mobileHaptic(name)
	}
}

// OpenBatterySettings opens Android's battery optimisation settings, where
// the user can leave Pelton out. It does nothing elsewhere.
func (a *App) OpenBatterySettings() {
	mobileOpenBatterySettings()
}
