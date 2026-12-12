package desktop

import "github.com/wailsapp/wails/v3/pkg/application"

// SetMobileChrome paints the strips the phone keeps around the page (behind
// the status bar and the home indicator) in the page's own background colour,
// and picks light or dark status bar text to match. dark says the page is
// dark. It does nothing on a desktop.
func (a *App) SetMobileChrome(red, green, blue uint8, dark bool) {
	if !onMobile || a.win == nil {
		return
	}
	a.win.SetBackgroundColour(application.NewRGB(red, green, blue))
	mobileStatusBar(red, green, blue, dark)
}
