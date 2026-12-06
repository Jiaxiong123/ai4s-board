CREATE TABLE company_icons (
  slug text PRIMARY KEY,
  body bytea NOT NULL,
  content_type text NOT NULL,
  fetched_at timestamptz NOT NULL
);
