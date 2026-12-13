package desktop

import (
	"fmt"
	"net/url"
)

// externalSchemes are the link kinds handed to the system. Anything else is
// refused, so a message cannot make the app open a file or a custom scheme.
var externalSchemes = map[string]bool{"http": true, "https": true, "mailto": true, "tel": true}

// OpenExternalURL opens a link outside the app: in the system browser on a
// desktop, through the phone's own handler on mobile.
func (a *App) OpenExternalURL(link string) error {
	parsed, err := url.Parse(link)
	if err != nil {
		return fmt.Errorf("pelton: open link: %w", err)
	}
	if !externalSchemes[parsed.Scheme] {
		return fmt.Errorf("pelton: open link: %q links are not opened", parsed.Scheme)
	}
	if onMobile {
		mobileOpenURL(link)
		return nil
	}
	if a.wapp == nil {
		return nil
	}
	return a.wapp.Browser.OpenURL(link)
}
