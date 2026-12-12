package desktop

import (
	"time"

	"github.com/peltonapp/Pelton/internal/storage"
)

// storageUsageTTL is how long a measured data directory size is reused: the
// walk reads every file, which is not something to do on each call.
const storageUsageTTL = time.Minute

// StorageUsageDTO is how much room Pelton's data takes and how much is left.
type StorageUsageDTO struct {
	// MailBytes is the data directory: database, search index, attachments.
	MailBytes int64 `json:"mailBytes"`
	// FreeBytes is the space left on its volume, or -1 where it cannot be read.
	FreeBytes int64 `json:"freeBytes"`
}

// StorageUsage reports the size of Pelton's data directory and the free space
// on the volume that holds it. The size is measured at most once a minute.
func (a *App) StorageUsage() (StorageUsageDTO, error) {
	if err := a.ready(); err != nil {
		return StorageUsageDTO{}, err
	}
	out := StorageUsageDTO{FreeBytes: -1}
	if a.dataDir == "" {
		return out, nil
	}
	out.MailBytes = a.cachedDirSize(a.dataDir, storageUsageTTL)
	if free, ok := storage.FreeDiskBytes(a.dataDir); ok {
		out.FreeBytes = int64(min(free, uint64(1<<62)))
	}
	return out, nil
}
