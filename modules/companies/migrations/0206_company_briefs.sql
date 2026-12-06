CREATE TABLE company_briefs (
  slug text NOT NULL,
  drug_key text NOT NULL,
  material_hash text NOT NULL,
  sections jsonb NOT NULL,
  written_at timestamptz NOT NULL,
  PRIMARY KEY (slug, drug_key)
);
