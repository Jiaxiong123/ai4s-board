CREATE TABLE company_papers (
  slug text NOT NULL,
  drug_key text NOT NULL,
  paper_id text NOT NULL,
  title text NOT NULL,
  journal text NOT NULL,
  published text NOT NULL,
  pmid text NOT NULL,
  doi text NOT NULL,
  abstract text NOT NULL,
  open_access boolean NOT NULL,
  figures jsonb NOT NULL,
  passages text NOT NULL,
  citations integer,
  authors jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (slug, drug_key, paper_id)
);
