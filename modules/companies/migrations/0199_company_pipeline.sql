CREATE TABLE company_pipeline (
  slug text PRIMARY KEY,
  drugs jsonb NOT NULL,
  trial_count integer NOT NULL,
  note text,
  fetched_at timestamptz NOT NULL
);
