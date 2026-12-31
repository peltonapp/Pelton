package desktop

import (
	"context"
	"slices"
	"testing"

	"github.com/peltonapp/Pelton/internal/mcpserver"
	"github.com/peltonapp/Pelton/internal/outbox"
	"github.com/peltonapp/Pelton/internal/storage"
)

func TestMCPQueueSendReply(t *testing.T) {
	app, _, accountID := pgpTestApp(t, nil, nil)
	inboxID, err := app.store.CreateFolder(app.ctx, &storage.Folder{
		AccountID:    accountID,
		Name:         "Inbox",
		IMAPPath:     "INBOX",
		RoleOverride: roleInbox,
	})
	if err != nil {
		t.Fatalf("create inbox: %v", err)
	}
	sentID, err := app.store.CreateFolder(app.ctx, &storage.Folder{
		AccountID:    accountID,
		Name:         "Sent",
		IMAPPath:     "Sent",
		RoleOverride: roleSent,
	})
	if err != nil {
		t.Fatalf("create sent: %v", err)
	}

	incomingID, err := app.store.InsertMessage(app.ctx, &storage.Message{
		AccountID:   accountID,
		FolderID:    inboxID,
		UID:         1,
		MessageID:   "<parent@example.com>",
		References:  []string{"<root@example.com>"},
		FromAddress: "Ada Lovelace <ada@example.com>",
		ToAddresses: "me@example.com, Bob <bob@example.com>",
		CcAddresses: "carol@example.com, ada@example.com",
		Subject:     "Project update",
	})
	if err != nil {
		t.Fatalf("upsert incoming: %v", err)
	}

	w := &mcpWriter{app: app}

	t.Run("reply fills sender, Re: subject, and threading headers", func(t *testing.T) {
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: incomingID,
			Body:      "Thanks Ada!",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		if p.AccountID != accountID {
			t.Errorf("AccountID = %d, want %d", p.AccountID, accountID)
		}
		if p.To != "ada@example.com" || p.Cc != "" {
			t.Errorf("To=%q Cc=%q, want To=ada@example.com Cc=''", p.To, p.Cc)
		}
		if p.Subject != "Re: Project update" {
			t.Errorf("Subject = %q, want 'Re: Project update'", p.Subject)
		}
		if p.InReplyTo != "<parent@example.com>" || p.ReplyToID != incomingID {
			t.Errorf("InReplyTo=%q ReplyToID=%d", p.InReplyTo, p.ReplyToID)
		}
		wantRefs := []string{"<root@example.com>", "<parent@example.com>"}
		if !slices.Equal(p.References, wantRefs) {
			t.Errorf("References = %v, want %v", p.References, wantRefs)
		}

		dtos, err := app.AgentProposals()
		if err != nil || len(dtos) != 1 {
			t.Fatalf("AgentProposals: %v (%d)", err, len(dtos))
		}
		if dtos[0].ReplyToSubject != "Project update" {
			t.Errorf("ReplyToSubject = %q, want 'Project update'", dtos[0].ReplyToSubject)
		}
	})

	t.Run("reply_all includes other recipients without self or duplicates", func(t *testing.T) {
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: incomingID,
			ReplyAll:  true,
			Body:      "Looping everyone in.",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		if p.To != "ada@example.com, bob@example.com" {
			t.Errorf("To = %q, want 'ada@example.com, bob@example.com'", p.To)
		}
		if p.Cc != "carol@example.com" {
			t.Errorf("Cc = %q, want 'carol@example.com'", p.Cc)
		}
	})

	t.Run("respects Reply-To header and avoids duplicating Re: prefix", func(t *testing.T) {
		replyToMsgID, err := app.store.InsertMessage(app.ctx, &storage.Message{
			AccountID:   accountID,
			FolderID:    inboxID,
			UID:         2,
			MessageID:   "<rt@example.com>",
			FromAddress: "noreply@example.com",
			ReplyTo:     "support@example.com",
			ToAddresses: "me@example.com",
			Subject:     "Re: Ticket #9",
		})
		if err != nil {
			t.Fatalf("upsert: %v", err)
		}
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: replyToMsgID,
			Body:      "Here are the logs.",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		if p.To != "support@example.com" {
			t.Errorf("To = %q, want 'support@example.com'", p.To)
		}
		if p.Subject != "Re: Ticket #9" {
			t.Errorf("Subject = %q, want 'Re: Ticket #9'", p.Subject)
		}
	})

	t.Run("reply to own message in Sent addresses original recipients", func(t *testing.T) {
		sentMsgID, err := app.store.InsertMessage(app.ctx, &storage.Message{
			AccountID:   accountID,
			FolderID:    sentID,
			UID:         3,
			MessageID:   "<sent@example.com>",
			FromAddress: "me@example.com",
			ToAddresses: "ada@example.com, bob@example.com",
			CcAddresses: "carol@example.com",
			Subject:     "Follow up",
		})
		if err != nil {
			t.Fatalf("upsert sent: %v", err)
		}
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: sentMsgID,
			ReplyAll:  true,
			Body:      "One more detail.",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		if p.To != "ada@example.com, bob@example.com" || p.Cc != "carol@example.com" {
			t.Errorf("To=%q Cc=%q", p.To, p.Cc)
		}
	})

	t.Run("explicit To and Subject override defaults while keeping threading", func(t *testing.T) {
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: incomingID,
			To:        []string{"custom@example.com"},
			Subject:   "Custom subject",
			Body:      "Body",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		if p.To != "custom@example.com" || p.Subject != "Custom subject" {
			t.Errorf("To=%q Subject=%q", p.To, p.Subject)
		}
		if p.InReplyTo != "<parent@example.com>" {
			t.Errorf("InReplyTo = %q, want '<parent@example.com>'", p.InReplyTo)
		}
	})

	t.Run("threads through In-Reply-To when References is missing", func(t *testing.T) {
		parentID, err := app.store.InsertMessage(app.ctx, &storage.Message{
			AccountID:   accountID,
			FolderID:    inboxID,
			UID:         4,
			MessageID:   "<only-parent@example.com>",
			InReplyTo:   []string{"<root@example.com>"},
			FromAddress: "ada@example.com",
			ToAddresses: "me@example.com",
			Subject:     "Deeper in the thread",
		})
		if err != nil {
			t.Fatalf("insert: %v", err)
		}
		id, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: parentID,
			Body:      "Thanks.",
		})
		if err != nil {
			t.Fatalf("QueueSend: %v", err)
		}
		p, err := app.store.GetAgentProposal(app.ctx, id)
		if err != nil {
			t.Fatalf("GetAgentProposal: %v", err)
		}
		want := []string{"<root@example.com>", "<only-parent@example.com>"}
		if !slices.Equal(p.References, want) {
			t.Errorf("References = %v, want %v", p.References, want)
		}
	})

	t.Run("missing in_reply_to target returns error", func(t *testing.T) {
		if _, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			InReplyTo: 999999,
			Body:      "Body",
		}); err == nil {
			t.Fatal("expected error for nonexistent in_reply_to")
		}
	})

	t.Run("needs an account when it is not a reply", func(t *testing.T) {
		if _, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			To:   []string{"ada@example.com"},
			Body: "Body",
		}); err == nil {
			t.Fatal("expected error for a proposal with neither account_id nor in_reply_to")
		}
	})

	t.Run("refuses to reply from another account", func(t *testing.T) {
		otherID, err := app.store.CreateAccount(app.ctx, &storage.Account{Email: "other@example.com"})
		if err != nil {
			t.Fatalf("create account: %v", err)
		}
		if _, err := w.QueueSend(context.Background(), mcpserver.OutgoingMessage{
			AccountID: otherID,
			InReplyTo: incomingID,
			Body:      "Body",
		}); err == nil {
			t.Fatal("expected error for in_reply_to in another account")
		}
	})
}

func TestApproveAgentProposalCarriesThreadingHeaders(t *testing.T) {
	app, _, accountID := pgpTestApp(t, nil, nil)
	app.queue = outbox.NewQueue(app.store)
	id, err := app.store.CreateAgentProposal(app.ctx, storage.AgentProposal{
		AccountID:  accountID,
		To:         "ada@example.com",
		Subject:    "Re: Plans",
		Body:       "Approved.",
		InReplyTo:  "<parent@example.com>",
		References: []string{"<root@example.com>", "<parent@example.com>"},
		ReplyToID:  10,
	})
	if err != nil {
		t.Fatalf("CreateAgentProposal: %v", err)
	}

	dtos, err := app.AgentProposals()
	if err != nil || len(dtos) != 1 {
		t.Fatalf("AgentProposals: %v (%d)", err, len(dtos))
	}
	if dtos[0].InReplyTo != "<parent@example.com>" || dtos[0].ReplyToID != 10 {
		t.Errorf("DTO = %+v", dtos[0])
	}

	if err := app.ApproveAgentProposal(id); err != nil {
		t.Fatalf("ApproveAgentProposal: %v", err)
	}
	p, err := app.store.GetAgentProposal(app.ctx, id)
	if err == nil || p != nil {
		t.Fatalf("proposal still exists after approval")
	}
}
