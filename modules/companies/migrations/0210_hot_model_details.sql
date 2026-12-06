CREATE TABLE hot_model_details (
  id text PRIMARY KEY,
  title text NOT NULL,
  journal text NOT NULL,
  year integer,
  abstract text NOT NULL,
  pmcid text,
  figures jsonb NOT NULL,
  readme text NOT NULL,
  image text,
  zh jsonb,
  fetched_at timestamptz NOT NULL
);
