CREATE TABLE hot_verdicts (
  id text PRIMARY KEY,
  basis text NOT NULL,
  verdict text NOT NULL,
  written_at timestamptz NOT NULL
);
