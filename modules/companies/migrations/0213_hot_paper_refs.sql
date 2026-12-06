CREATE TABLE hot_paper_refs (
  id text PRIMARY KEY,
  work text,
  refs jsonb NOT NULL,
  fetched_at timestamptz NOT NULL
);
