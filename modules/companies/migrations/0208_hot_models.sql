CREATE TABLE hot_models (
  id text PRIMARY KEY,
  cited integer,
  by_year jsonb NOT NULL,
  stars integer,
  fetched_at timestamptz NOT NULL
);
