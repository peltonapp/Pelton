package desktop

import (
	"errors"
	"reflect"
	"testing"

	"github.com/peltonapp/Pelton/internal/transfer"
)

func boxes(emails ...string) []transfer.Mailbox {
	out := make([]transfer.Mailbox, len(emails))
	for i, e := range emails {
		out[i] = transfer.Mailbox{Email: e}
	}
	return out
}

func TestAddEachMailboxReportsEveryStep(t *testing.T) {
	var events []TransferProgressEvent
	added, failed, err := addEachMailbox(
		boxes("a@x.org", "b@x.org", "c@x.org"),
		map[string]bool{},
		func(transfer.Mailbox) error { return nil },
		func(e TransferProgressEvent) { events = append(events, e) },
	)
	if added != 3 || len(failed) != 0 || err != nil {
		t.Fatalf("added=%d failed=%v err=%v", added, failed, err)
	}
	want := []TransferProgressEvent{
		{Added: 0, Total: 3, Failed: []string{}},
		{Added: 1, Total: 3, Failed: []string{}},
		{Added: 2, Total: 3, Failed: []string{}},
		{Added: 3, Total: 3, Failed: []string{}, Done: true},
	}
	if !reflect.DeepEqual(events, want) {
		t.Errorf("events = %+v, want %+v", events, want)
	}
}

func TestAddEachMailboxKeepsGoingAfterAFailure(t *testing.T) {
	var last TransferProgressEvent
	boom := errors.New("boom")
	added, failed, err := addEachMailbox(
		boxes("a@x.org", "bad@x.org", "c@x.org"),
		map[string]bool{},
		func(m transfer.Mailbox) error {
			if m.Email == "bad@x.org" {
				return boom
			}
			return nil
		},
		func(e TransferProgressEvent) { last = e },
	)
	if added != 2 || !reflect.DeepEqual(failed, []string{"bad@x.org"}) || err != boom {
		t.Fatalf("added=%d failed=%v err=%v", added, failed, err)
	}
	if !last.Done || last.Added != 2 || last.Total != 3 || !reflect.DeepEqual(last.Failed, []string{"bad@x.org"}) {
		t.Errorf("last event = %+v", last)
	}
}

func TestAddEachMailboxSkipsWhatThePhoneHas(t *testing.T) {
	var events []TransferProgressEvent
	var tried []string
	added, failed, _ := addEachMailbox(
		boxes("Have@x.org", "new@x.org"),
		map[string]bool{"have@x.org": true},
		func(m transfer.Mailbox) error { tried = append(tried, m.Email); return nil },
		func(e TransferProgressEvent) { events = append(events, e) },
	)
	if added != 1 || len(failed) != 0 || !reflect.DeepEqual(tried, []string{"new@x.org"}) {
		t.Fatalf("added=%d failed=%v tried=%v", added, failed, tried)
	}
	if events[0].Total != 1 {
		t.Errorf("total = %d, want 1", events[0].Total)
	}
}

func TestAddEachMailboxWithNothingNewReportsNothing(t *testing.T) {
	called := false
	added, failed, err := addEachMailbox(
		boxes("a@x.org"),
		map[string]bool{"a@x.org": true},
		func(transfer.Mailbox) error { return nil },
		func(TransferProgressEvent) { called = true },
	)
	if added != 0 || failed != nil || err != nil || called {
		t.Errorf("added=%d failed=%v err=%v called=%v", added, failed, err, called)
	}
}
