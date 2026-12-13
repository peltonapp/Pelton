package storage

// FreeDiskBytes reports the space available to this user on the filesystem
// holding dir. ok is false where it cannot be read.
func FreeDiskBytes(dir string) (free uint64, ok bool) {
	return freeDiskBytes(dir)
}
