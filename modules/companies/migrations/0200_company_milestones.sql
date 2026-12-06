CREATE TABLE company_milestones (
  article_id text PRIMARY KEY,
  slug text NOT NULL,
  title text NOT NULL,
  at timestamptz NOT NULL
);
