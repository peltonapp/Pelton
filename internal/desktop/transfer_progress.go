package desktop

import (
	"strings"

	"github.com/peltonapp/Pelton/internal/transfer"
)

// TransferProgressEvent is the payload for EventTransferProgress: how far the
// phone is in adding the mailboxes of a transfer. Failed names the mailboxes
// that could not be added so far; Done is set on the last event.
type TransferProgressEvent struct {
	Added  int      `json:"added"`
	Total  int      `json:"total"`
	Failed []string `json:"failed"`
	Done   bool     `json:"done"`
}

// addEachMailbox adds the mailboxes of a transfer that are not in have yet,
// one at a time, and reports progress after the start and after each one.
// A mailbox that fails is noted and the rest carry on. It returns how many
// were added, the emails that failed, and the first error.
func addEachMailbox(
	boxes []transfer.Mailbox,
	have map[string]bool,
	add func(transfer.Mailbox) error,
	report func(TransferProgressEvent),
) (added int, failed []string, firstErr error) {
	var pending []transfer.Mailbox
	for _, m := range boxes {
		if !have[strings.ToLower(m.Email)] {
			pending = append(pending, m)
		}
	}
	if len(pending) == 0 {
		return 0, nil, nil
	}
	failed = []string{}
	send := func(done bool) {
		report(TransferProgressEvent{Added: added, Total: len(pending), Failed: append([]string{}, failed...), Done: done})
	}
	send(false)
	for i, m := range pending {
		if err := add(m); err != nil {
			failed = append(failed, m.Email)
			if firstErr == nil {
				firstErr = err
			}
		} else {
			added++
		}
		send(i == len(pending)-1)
	}
	return added, failed, firstErr
}
