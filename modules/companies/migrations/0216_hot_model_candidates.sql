CREATE TABLE hot_model_candidates (
  repo text PRIMARY KEY,
  papers jsonb NOT NULL DEFAULT '[]',
  news integer NOT NULL DEFAULT 0,
  cited_by integer NOT NULL DEFAULT 0,
  stars integer,
  draft jsonb,
  status text NOT NULL DEFAULT 'open',
  decided_at timestamptz
);
