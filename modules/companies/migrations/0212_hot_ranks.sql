CREATE TABLE hot_ranks (
  day date NOT NULL,
  kind text NOT NULL,
  key text NOT NULL,
  rank integer NOT NULL,
  score integer NOT NULL,
  direction text NOT NULL,
  PRIMARY KEY (day, kind, key)
);
