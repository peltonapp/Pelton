-- An agent-proposed reply keeps the message it answers, its threading
-- references and the local id of that message. Approving it then sends the
-- same In-Reply-To and References the Reply button produces, and the approval
-- view can name the message it answers.
ALTER TABLE agent_proposals ADD COLUMN in_reply_to TEXT NOT NULL DEFAULT '';
ALTER TABLE agent_proposals ADD COLUMN references_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE agent_proposals ADD COLUMN reply_to_id INTEGER NOT NULL DEFAULT 0;




