package desktop

// AccountSizeDTO is how many bytes one mailbox's mail takes on this computer:
// stored message text plus downloaded attachments.
type AccountSizeDTO struct {
	AccountID int64 `json:"accountId"`
	Bytes     int64 `json:"bytes"`
}

// AccountSizes returns the local size of every mailbox in one query, for the
// mailbox list in settings. A mailbox with nothing stored is absent.
func (a *App) AccountSizes() ([]AccountSizeDTO, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	sizes, err := a.store.AccountSizes(a.ctx)
	if err != nil {
		return nil, err
	}
	out := make([]AccountSizeDTO, 0, len(sizes))
	for _, s := range sizes {
		out = append(out, AccountSizeDTO{AccountID: s.AccountID, Bytes: s.Bytes})
	}
	return out, nil
}
