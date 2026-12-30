-- The preview line a phone's on-device language model wrote for a mail, kept
-- so each mail is summarised once. An empty summary records a mail the model
-- turned down, which is not asked again.
CREATE TABLE preview_summaries (
    message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    summary    TEXT NOT NULL
);
