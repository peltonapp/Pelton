-- Contacts that were already on a CardDAV server never arrived, because a sync
-- did not fetch the cards it was told about. Forgetting the sync tokens makes
-- the next sync of every address book a full one, which brings them in.
UPDATE address_books SET sync_token = '';
