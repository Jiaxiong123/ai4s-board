CREATE TABLE hot_paper_media (
  id text PRIMARY KEY,
  authors text NOT NULL,
  pmcid text,
  figures jsonb NOT NULL,
  fetched_at timestamptz NOT NULL
);
