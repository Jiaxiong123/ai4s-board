CREATE TABLE hot_papers (
  id text PRIMARY KEY,
  title text NOT NULL,
  journal text NOT NULL,
  published text NOT NULL,
  doi text NOT NULL,
  abstract text NOT NULL,
  citations integer NOT NULL,
  zh jsonb,
  fetched_at timestamptz NOT NULL
);
