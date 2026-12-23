//go:build !ios && !android

package desktop

// onMobile reports that this build is the iOS or Android app.
const onMobile = false

// The phone-only hooks do nothing on a desktop.

func mobileSavePath(string) (string, error) { return "", nil }

func mobileShareFile(string) {}

func mobilePreviewDir() (string, error) { return "", nil }

func mobileViewFile(string) bool { return false }

func mobileSummaryAvailable() bool { return false }

func mobileSummarize(string, string) (string, int) { return "", summaryNotNow }

func mobileSummarizeStop() {}

func mobileOpenURL(string) {}

func mobileStatusBar(uint8, uint8, uint8, bool) {}

func postMobileNotification(notification) {}

func (a *App) watchForeground() {}

func (a *App) phoneStarted() {}

func (a *App) phoneFrontendReady() {}

func (a *App) applyBackgroundCheck() {}

func mobileNotificationStatus() string { return notificationPermissionUnsupported }

func mobileRequestNotifications() bool { return false }

func mobileSetBadge(int) bool { return false }

func mobileOpenBatterySettings() {}

func mobileBatteryExempt() bool { return false }

func setPhonePrivacyCover(bool) {}

func (a *App) energySaving() bool { return false }

func mobileHaptic(string) {}

func (a *App) scanTransfer() (bool, error) { return false, nil }
