package credentials

import "github.com/zalando/go-keyring"

// Backend is where secrets are kept. A missing entry is reported as
// keyring.ErrNotFound by Get and Delete.
type Backend interface {
	Set(service, user, secret string) error
	Get(service, user string) (string, error)
	Delete(service, user string) error
}

// backend is the store in use: the OS credential store unless SetBackend
// replaced it.
var backend Backend = osKeyring{}

// SetBackend replaces the secret store. The phone apps call it once at
// startup, before anything reads a secret, since the desktop credential
// stores do not exist there.
func SetBackend(b Backend) {
	if b != nil {
		backend = b
	}
}

// osKeyring is the desktop credential store, through go-keyring.
type osKeyring struct{}

func (osKeyring) Set(service, user, secret string) error {
	return keyring.Set(service, user, secret)
}

func (osKeyring) Get(service, user string) (string, error) {
	return keyring.Get(service, user)
}

func (osKeyring) Delete(service, user string) error {
	return keyring.Delete(service, user)
}
