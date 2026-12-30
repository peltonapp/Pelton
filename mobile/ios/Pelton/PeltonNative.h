#import <UIKit/UIKit.h>

// Native parts of the iOS app. The pelton_ios_* functions are called from Go
// (internal/desktop/mobile_ios.go); the Pelton* functions without that prefix
// are called from the app delegate.

// PeltonNotificationsInstall makes Pelton the notification centre's delegate,
// so a tap on a new-mail notification opens its message.
void PeltonNotificationsInstall(void);

// PeltonBackgroundRegister registers the background refresh task and
// schedules it whenever the app goes to the background.
void PeltonBackgroundRegister(void);

// PeltonPrivacyCoverShow covers window with a plain view when the app lock is
// on, so the app switcher snapshot shows no mail. PeltonPrivacyCoverHide
// takes the cover away again.
void PeltonPrivacyCoverShow(UIWindow *window);
void PeltonPrivacyCoverHide(void);

// PeltonKeyboardInstall tells the page about the keyboard before it moves and
// keeps the web view from scrolling under it.
void PeltonKeyboardInstall(void);

// Called from Go.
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
// Implemented in Swift, PeltonSummary.swift.
int pelton_ios_summary_available(void);
char *pelton_ios_summarize(const char *instructions, const char *mail, int *status);
void pelton_ios_summarize_stop(void);

// Exported by Go.
extern int PeltonScanned(char *text);
extern void PeltonScanEnded(int noCamera);
extern void PeltonCodeEntered(char *code);
extern void PeltonNotificationOpened(char *userInfoJSON);
extern int PeltonBackgroundSync(int seconds);
extern void PeltonBackgroundSyncCancel(void);
