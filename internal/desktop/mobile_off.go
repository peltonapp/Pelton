//go:build !ios && !android

package desktop

// onMobile reports that this build is the iOS or Android app.
const onMobile = false

// The phone-only hooks do nothing on a desktop.

func mobileSavePath(string) (string, error) { return "", nil }

func mobileShareFile(string) {}

func mobileOpenURL(string) {}

func mobileStatusBar(uint8, uint8, uint8, bool) {}

func postMobileNotification(string, string) {}

func (a *App) watchForeground() {}
