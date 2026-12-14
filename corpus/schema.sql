-- Floor-plan command corpus.
-- One SQLite file, rebuilt by `npm run corpus:build`.
-- Postgres stays the projects database. This file is the phrase dataset.

CREATE TABLE actions (
  id TEXT PRIMARY KEY,
  requires_selection INTEGER NOT NULL CHECK (requires_selection IN (0, 1)),
  summary_en TEXT NOT NULL,
  summary_pt TEXT NOT NULL,
  summary_es TEXT NOT NULL,
  sort_order INTEGER NOT NULL UNIQUE
) STRICT;

-- outcome
--   execute  apply command_json
--   suggest  ask "did you mean this?" and show command_json
--   clarify  the action is in scope but a piece is missing; command_json is null
--   refuse   not supported, or the user asked what we support; list `actions`
CREATE TABLE utterances (
  id INTEGER PRIMARY KEY,
  template TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'pt', 'es')),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0),
  selection TEXT NOT NULL CHECK (
    selection IN ('none', 'terrain', 'room', 'furniture', 'wall', 'window', 'door')
  ),
  pattern TEXT NOT NULL CHECK (
    pattern IN (
      'exact',
      'typo',
      'missing_word',
      'size_variant',
      'synonym',
      'suggest',
      'clarify',
      'refuse'
    )
  ),
  outcome TEXT NOT NULL CHECK (outcome IN ('execute', 'suggest', 'clarify', 'refuse')),
  reason TEXT CHECK (
    reason IS NULL
    OR reason IN (
      'typo',
      'synonym',
      'unit_conversion',
      'near_miss',
      'needs_selection',
      'needs_object',
      'needs_size',
      'needs_angle',
      'ambiguous',
      'incompatible',
      'does_not_fit',
      'unsupported',
      'out_of_domain',
      'help'
    )
  ),
  command_json TEXT CHECK (command_json IS NULL OR json_valid(command_json)),
  response_json TEXT NOT NULL CHECK (json_valid(response_json)),
  note TEXT,
  CHECK (
    (
      outcome = 'execute'
      AND pattern IN ('exact', 'typo', 'missing_word', 'size_variant', 'synonym')
      AND reason IS NULL
      AND command_json IS NOT NULL
    )
    OR (
      outcome = 'suggest'
      AND pattern = 'suggest'
      AND reason IS NOT NULL
      AND command_json IS NOT NULL
    )
    OR (
      outcome = 'clarify'
      AND pattern = 'clarify'
      AND reason IN (
        'needs_selection',
        'needs_object',
        'needs_size',
        'needs_angle',
        'ambiguous',
        'incompatible',
        'does_not_fit'
      )
      AND command_json IS NULL
    )
    OR (
      outcome = 'refuse'
      AND pattern = 'refuse'
      AND reason IN ('unsupported', 'out_of_domain', 'help')
      AND command_json IS NULL
    )
  ),
  UNIQUE (lang, text, selection)
) STRICT;

CREATE INDEX utterances_outcome ON utterances (outcome, lang);
CREATE INDEX utterances_template ON utterances (template);

CREATE VIEW utterance_counts AS
SELECT lang, outcome, pattern, count(*) AS n
FROM utterances
GROUP BY lang, outcome, pattern;
