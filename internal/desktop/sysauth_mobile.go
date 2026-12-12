//go:build ios || android

package desktop

import (
	"errors"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// biometricEvent is the event Wails answers a biometric prompt with, on both
// phones: {"ok": bool, "error": string}.
const biometricEvent = "common:biometric"

// biometricWait is how long a prompt may stay unanswered.
const biometricWait = 3 * time.Minute

func newSystemAuth() systemAuth { return phoneAuth{} }

// phoneAuth is the phone's own prompt: Face ID or Touch ID on iOS, the
// BiometricPrompt on Android, each falling back to the device passcode. Like
// the macOS one it is a yes or no answer with no stored item behind it.
type phoneAuth struct{}

// available is true: both phones fall back to the passcode, and a phone
// without one answers the prompt with a failure the lock screen can show.
func (phoneAuth) available() bool { return true }

func (phoneAuth) authenticate(reason string) (bool, error) {
	wapp := application.Get()
	if wapp == nil {
		return false, errors.New("pelton: the app is not running")
	}
	answer := make(chan map[string]any, 1)
	off := wapp.Event.On(biometricEvent, func(e *application.CustomEvent) {
		data, _ := e.Data.(map[string]any)
		select {
		case answer <- data:
		default:
		}
	})
	defer off()
	application.Mobile.BiometricAuthenticate(reason)
	select {
	case data := <-answer:
		if ok, _ := data["ok"].(bool); ok {
			return true, nil
		}
		msg, _ := data["error"].(string)
		return false, errors.New("pelton: " + msg)
	case <-time.After(biometricWait):
		return false, errors.New("pelton: the prompt was not answered")
	}
}
