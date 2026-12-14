package storage

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// PreviewSummary returns the preview line kept for a message. found is false
// when none was written yet; an empty summary that is found records a mail
// that cannot be summarised.
func (d *DB) PreviewSummary(ctx context.Context, messageID int64) (summary string, found bool, err error) {
	err = d.sql.QueryRowContext(ctx, `SELECT summary FROM preview_summaries WHERE message_id = ?`, messageID).Scan(&summary)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("storage: preview summary of %d: %w", messageID, err)
	}
	return summary, true, nil
}

// SavePreviewSummary keeps the preview line of a message, replacing an
// earlier one.
func (d *DB) SavePreviewSummary(ctx context.Context, messageID int64, summary string) error {
	const query = `INSERT INTO preview_summaries (message_id, summary) VALUES (?, ?)
		ON CONFLICT(message_id) DO UPDATE SET summary = excluded.summary`
	if _, err := d.sql.ExecContext(ctx, query, messageID, summary); err != nil {
		return fmt.Errorf("storage: save preview summary of %d: %w", messageID, err)
	}
	return nil
}
