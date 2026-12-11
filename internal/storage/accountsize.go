package storage

import (
	"context"
	"database/sql"
)

// AccountSize is how much of one account's mail is stored on this computer.
type AccountSize struct {
	AccountID int64
	Bytes     int64
}

// accountSizesSQL adds up, per account, the stored message text (plain and
// html bodies, in bytes) and the attachment files kept on disk. octet_length
// reads a value's size from the record header, so the bodies are not loaded.
const accountSizesSQL = `
SELECT account_id, COALESCE(SUM(bytes), 0) FROM (
    SELECT f.account_id AS account_id, octet_length(m.body_plain) + octet_length(m.body_html) AS bytes
    FROM messages m JOIN folders f ON f.id = m.folder_id
    WHERE ` + notVaultedM + `
    UNION ALL
    SELECT f.account_id, a.size_bytes
    FROM attachments a
    JOIN messages m ON m.id = a.message_id
    JOIN folders f ON f.id = m.folder_id
    WHERE a.disk_path != '' AND ` + notVaultedM + `
)
GROUP BY account_id`

// AccountSizes returns the bytes each account's mail takes on this computer:
// message text plus downloaded attachments. Mail in a vault is left out, like
// in the other mail statistics. Accounts without stored mail are absent.
func (d *DB) AccountSizes(ctx context.Context) ([]AccountSize, error) {
	var out []AccountSize
	err := d.queryRows(ctx, "account sizes", accountSizesSQL, nil, func(rows *sql.Rows) error {
		var s AccountSize
		if err := rows.Scan(&s.AccountID, &s.Bytes); err != nil {
			return err
		}
		out = append(out, s)
		return nil
	})
	return out, err
}
