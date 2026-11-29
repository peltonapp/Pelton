//go:build ios

package desktop

import (
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// postMobileNotification shows a local notification. The system asks for
// permission the first time.
func postMobileNotification(title, body string) {
	if payload := mobileNotificationPayload(title, body); payload != "" {
		application.IOS.PostNotification(payload)
	}
}

// watchForeground refreshes mail each time the app returns to the front.
func (a *App) watchForeground() {
	if a.wapp == nil {
		return
	}
	a.wapp.Event.OnApplicationEvent(events.IOS.ApplicationWillEnterForeground, func(*application.ApplicationEvent) {
		a.refreshOnForeground()
	})
}
