-- Migration 0007 — learning plans (ai-c4).
--
-- One table; scoped by `user_id`. Plans persist with `approved_at = null`;
-- the user approves via the UI (ai-c4) or via an `interrupt()` resume (ai-c5).

CREATE TABLE "learning_plans" (
  "id"          text PRIMARY KEY,
  "user_id"     text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "goal"        text NOT NULL,
  "target_date" date NOT NULL,
  "plan"        text NOT NULL,
  "approved_at" timestamp,
  "created_at"  timestamp NOT NULL DEFAULT now()
);
CREATE INDEX "learning_plans_user_id_idx" ON "learning_plans" ("user_id");
