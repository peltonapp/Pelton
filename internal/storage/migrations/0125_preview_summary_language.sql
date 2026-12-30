-- A preview summary is written in the language Pelton is set to, so it
-- remembers which one that was and is written again after a change.
ALTER TABLE preview_summaries ADD COLUMN language TEXT NOT NULL DEFAULT '';
