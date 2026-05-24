-- Migration 0008 — concept struggles (ai-c5).
--
-- One row per approved ConceptStruggle. Storing individual rows (not whole
-- reports) lets future queries aggregate across reports. correctRate is
-- stored as a percent integer (0..100) for clean indexing — the JSON
-- detail carries the original 0.0–1.0 float.

CREATE TABLE "concept_struggles" (
  "id"                text PRIMARY KEY,
  "user_id"           text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "concept"           text NOT NULL,
  "attempts"          integer NOT NULL,
  "correct_rate_pct"  integer NOT NULL,
  "detail"            text NOT NULL,
  "recorded_at"       timestamp NOT NULL DEFAULT now()
);
CREATE INDEX "concept_struggles_user_id_idx" ON "concept_struggles" ("user_id");
CREATE INDEX "concept_struggles_user_concept_idx"
  ON "concept_struggles" ("user_id", "concept");
