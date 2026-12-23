package desktop

import (
	"context"
	"time"

	"github.com/peltonapp/Pelton/internal/storage"
	psync "github.com/peltonapp/Pelton/internal/sync"
)

// waitForBackgroundWork waits for every goroutine goSafe started to return,
// giving up after timeout and reporting whether they all finished.
//
// The long-lived ones (the idle loops, the outbox worker, the pollers) only
// return when their context is cancelled, so cancel it first or this waits out
// the whole timeout.
func waitForBackgroundWork(timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for backgroundWork.Load() > 0 {
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(time.Millisecond)
	}
	return true
}

// execFullReconcile re-lists one folder in full, in one call. The task runs
// it a page per unit (fullCheckUnit).
func (a *App) execFullReconcile(ctx context.Context, account storage.Account, folder storage.Folder) error {
	_, err := a.fullCheckUnit(ctx, account, folder, &fullCheck{pager: &psync.StubPager{}})
	return err
}

// throttleCeiling is the largest N the account's server is known to take, 0
// while none is known.
func (s *accountSessions) throttleCeiling() int {
	s.resizeMu.Lock()
	defer s.resizeMu.Unlock()
	return s.throttle.Ceiling()
}

// throttleNextProbe is when the throttle may next try one more session,
// zero while no ceiling is known.
func (s *accountSessions) throttleNextProbe() time.Time {
	s.resizeMu.Lock()
	defer s.resizeMu.Unlock()
	return s.throttle.NextProbe()
}
