package desktop

import (
	"context"
	"fmt"
	"net/mail"
	"slices"
	"strings"

	"github.com/peltonapp/Pelton/internal/mcpserver"
	"github.com/peltonapp/Pelton/internal/storage"
)

// mcpWriter adapts the app's own message actions to mcpserver.Writer.
//
// Every method goes through the same binding the ui calls, so an agent's move
// is the same operation as the user's, with the same server round-trip and the
// same undo. What it adds is the record: each call is logged with what it did
// and to which message, because a folder change with no author is the one thing
// nobody can investigate afterwards.
type mcpWriter struct {
	app *App
}

// reach checks that an MCP client may touch a message at all: one in a vault
// is out of reach unless that vault is unlocked and allows MCP, so a guessed
// id acts on nothing it could not read.
func (w *mcpWriter) reach(ctx context.Context, id int64) error {
	_, err := w.app.store.GetMessage(mcpCtx(ctx), id)
	return err
}

func (w *mcpWriter) MarkRead(ctx context.Context, id int64, read bool) error {
	err := w.reach(ctx, id)
	if err == nil {
		err = w.app.SetSeen(id, read)
	}
	state := "unread"
	if read {
		state = "read"
	}
	return w.record(mcpserver.ToolMarkRead, id, "marked "+state, err)
}

func (w *mcpWriter) Move(ctx context.Context, id, folderID int64) error {
	err := w.reach(ctx, id)
	if err == nil {
		_, err = w.app.MoveMessage(id, folderID)
	}
	return w.record(mcpserver.ToolMoveMessage, id, "moved to "+w.folderName(folderID), err)
}

func (w *mcpWriter) Archive(ctx context.Context, id int64) error {
	err := w.reach(ctx, id)
	if err == nil {
		_, err = w.app.ArchiveMessage(id)
	}
	return w.record(mcpserver.ToolArchive, id, "archived", err)
}

func (w *mcpWriter) Flag(ctx context.Context, id int64, flagged bool) error {
	err := w.reach(ctx, id)
	if err == nil {
		err = w.app.SetFlagged(id, flagged)
	}
	action := "unstarred"
	if flagged {
		action = "starred"
	}
	return w.record(mcpserver.ToolFlagMessage, id, action, err)
}

func (w *mcpWriter) SetFlagColor(ctx context.Context, id int64, color int) error {
	err := w.reach(ctx, id)
	if err == nil {
		err = w.app.SetFlagColor(id, color)
	}
	action := "cleared the colour label"
	if color != 0 {
		action = fmt.Sprintf("set colour label %d", color)
	}
	return w.record(mcpserver.ToolSetFlagColor, id, action, err)
}

// Delete moves to the trash. There is deliberately no path from here to an
// expunge: emptying the trash stays with the person at the keyboard.
func (w *mcpWriter) Delete(ctx context.Context, id int64) error {
	err := w.reach(ctx, id)
	if err == nil {
		err = w.app.DeleteMessage(id)
	}
	return w.record(mcpserver.ToolDeleteMessage, id, "moved to the trash", err)
}

// QueueSend stores the message and raises it in the app. It does not send, and
// nothing is uploaded anywhere: a message the user has not seen must not reach
// a server, however confident the agent is that it should.
func (w *mcpWriter) QueueSend(ctx context.Context, msg mcpserver.OutgoingMessage) (int64, error) {
	// account_id is optional only because a reply can take it from the message it
	// answers, so a proposal that has neither cannot be sent from anywhere.
	if msg.AccountID == 0 && msg.InReplyTo == 0 {
		return 0, fmt.Errorf("desktop: a proposed message needs an account_id or an in_reply_to")
	}
	var (
		inReplyTo  string
		references []string
	)
	if msg.InReplyTo != 0 {
		orig, err := w.app.store.GetMessage(mcpCtx(ctx), msg.InReplyTo)
		if err != nil {
			_ = w.record(mcpserver.ToolSendMessage, msg.InReplyTo, "failed to look up message for reply", err)
			return 0, err
		}
		if msg.AccountID == 0 {
			msg.AccountID = orig.AccountID
		} else if msg.AccountID != orig.AccountID {
			err = fmt.Errorf("desktop: message %d is not in account %d", msg.InReplyTo, msg.AccountID)
			_ = w.record(mcpserver.ToolSendMessage, msg.InReplyTo, "refused a reply across accounts", err)
			return 0, err
		}
		var ownEmail string
		if acc, err := w.app.store.GetAccount(w.app.ctx, msg.AccountID); err == nil && acc != nil {
			ownEmail = acc.Email
		}
		var fromSent bool
		if folder, err := w.app.store.GetFolder(w.app.ctx, orig.FolderID); err == nil && folder != nil {
			fromSent = folderRole(*folder) == roleSent
		}
		if len(msg.To) == 0 && len(msg.Cc) == 0 && len(msg.Bcc) == 0 {
			msg.To, msg.Cc = buildReplyRecipients(orig, msg.ReplyAll, ownEmail, fromSent)
		}
		if strings.TrimSpace(msg.Subject) == "" {
			msg.Subject = replySubject(orig.Subject)
		}
		inReplyTo = orig.MessageID
		references = replyReferences(orig)
	}
	if len(msg.To) == 0 && len(msg.Cc) == 0 && len(msg.Bcc) == 0 {
		return 0, fmt.Errorf("desktop: a proposed message needs at least one recipient")
	}
	to := strings.Join(msg.To, ", ")
	id, err := w.app.store.CreateAgentProposal(w.app.ctx, storage.AgentProposal{
		AccountID:  msg.AccountID,
		To:         to,
		Cc:         strings.Join(msg.Cc, ", "),
		Bcc:        strings.Join(msg.Bcc, ", "),
		Subject:    msg.Subject,
		Body:       msg.Body,
		InReplyTo:  inReplyTo,
		References: references,
		ReplyToID:  msg.InReplyTo,
	})
	if err != nil {
		_ = w.record(mcpserver.ToolSendMessage, msg.InReplyTo, "proposed a message to "+to, err)
		return 0, err
	}
	_ = w.record(mcpserver.ToolSendMessage, msg.InReplyTo,
		"proposed a message to "+to+", awaiting your approval", nil)
	w.app.emit(EventAgentProposals, nil)
	return id, nil
}

// buildReplyRecipients mirrors the UI's replyRecipients logic: Reply-To overrides
// From, replying to your own message addresses its original recipients instead
// of yourself, and Reply All includes original To/Cc while excluding ownEmail.
func buildReplyRecipients(orig *storage.Message, replyAll bool, ownEmail string, fromSent bool) (to, cc []string) {
	asked := parseHeaderEmails(orig.ReplyTo)
	sender := parseHeaderEmails(orig.FromAddress)
	answerTo := asked
	if len(answerTo) == 0 {
		answerTo = sender
	}
	own := strings.ToLower(strings.TrimSpace(ownEmail))
	fromAddr := ""
	if len(sender) > 0 {
		fromAddr = strings.ToLower(sender[0])
	}
	mine := fromSent || (own != "" && fromAddr == own)

	if !replyAll {
		if mine && len(asked) == 0 {
			if went := parseHeaderEmails(orig.ToAddresses); len(went) > 0 {
				return went, nil
			}
		}
		return answerTo, nil
	}

	if mine {
		if recipients := parseHeaderEmails(orig.ToAddresses); len(recipients) > 0 {
			return recipients, parseHeaderEmails(orig.CcAddresses)
		}
	}

	seen := map[string]bool{}
	keep := func(addr string) bool {
		key := strings.ToLower(strings.TrimSpace(addr))
		if key == "" || seen[key] || (own != "" && key == own) {
			return false
		}
		seen[key] = true
		return true
	}
	for _, addr := range append(slices.Clone(answerTo), parseHeaderEmails(orig.ToAddresses)...) {
		if keep(addr) {
			to = append(to, addr)
		}
	}
	if len(to) == 0 && len(sender) > 0 {
		to = append(to, sender[0])
	}
	for _, addr := range parseHeaderEmails(orig.CcAddresses) {
		if keep(addr) {
			cc = append(cc, addr)
		}
	}
	return to, cc
}

func parseHeaderEmails(header string) []string {
	header = strings.TrimSpace(header)
	if header == "" {
		return nil
	}
	if parsed, err := mail.ParseAddressList(header); err == nil {
		out := make([]string, 0, len(parsed))
		for _, a := range parsed {
			if email := strings.TrimSpace(a.Address); email != "" {
				out = append(out, email)
			}
		}
		return out
	}
	var out []string
	for part := range strings.SplitSeq(header, ",") {
		if part = strings.TrimSpace(part); part != "" {
			out = append(out, part)
		}
	}
	return out
}

func replySubject(subject string) string {
	trimmed := strings.TrimSpace(subject)
	if len(trimmed) >= 3 && strings.EqualFold(trimmed[:3], "re:") {
		return trimmed
	}
	if trimmed == "" {
		return "Re:"
	}
	return "Re: " + trimmed
}

func replyReferences(orig *storage.Message) []string {
	parent := orig.MessageID
	if parent == "" {
		return nil
	}
	// a message whose server kept only In-Reply-To still carries the thread in
	// its single parent, the way the Reply button threads it.
	ancestors := orig.References
	if len(ancestors) == 0 && len(orig.InReplyTo) == 1 {
		ancestors = orig.InReplyTo
	}
	out := slices.Clone(ancestors)
	if len(out) == 0 || out[len(out)-1] != parent {
		out = append(out, parent)
	}
	return out
}

// record logs the action and passes the error straight back, so logging can
// never change what the tool reports.
func (w *mcpWriter) record(tool string, messageID int64, summary string, err error) error {
	w.app.recordAgentAction(tool, messageID, summary, err)
	return err
}

// folderName resolves a folder id for the log line, falling back to the id when
// it cannot be read: a log entry is worth writing either way.
func (w *mcpWriter) folderName(id int64) string {
	folder, err := w.app.store.GetFolder(w.app.ctx, id)
	if err != nil || folder == nil {
		return fmt.Sprintf("folder %d", id)
	}
	return folder.Name
}
