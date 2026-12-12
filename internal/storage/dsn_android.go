//go:build android

package storage

// platformParams keeps SQLite's temporary files in memory. Android has no
// temp directory an app can write to, so a transaction that spills its
// savepoint journal to one is rolled back.
const platformParams = "&_pragma=temp_store(MEMORY)"
