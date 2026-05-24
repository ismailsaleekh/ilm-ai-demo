-- Migration 0006 — quiz history (ai-c2).
--
-- Two tables for the quiz feature:
--   - quiz_sessions: a generated question, awaiting the learner's pick.
--   - quiz_answers : the graded answer + the explainer's structured output.
--
-- Both are user-isolated (`user_id` FK with ON DELETE CASCADE). The DAL
-- (`lib/dal/quiz.ts`) scopes every read and write by `user_id`.

CREATE TABLE "quiz_sessions" (
  "id"          text PRIMARY KEY,
  "user_id"     text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "material_id" text NOT NULL REFERENCES "materials"("id") ON DELETE CASCADE,
  "question"    text NOT NULL,
  "created_at"  timestamp NOT NULL DEFAULT now()
);
CREATE INDEX "quiz_sessions_user_id_idx" ON "quiz_sessions" ("user_id");
CREATE INDEX "quiz_sessions_user_material_idx"
  ON "quiz_sessions" ("user_id", "material_id");

CREATE TABLE "quiz_answers" (
  "id"                   text PRIMARY KEY,
  "session_id"           text NOT NULL REFERENCES "quiz_sessions"("id") ON DELETE CASCADE,
  "user_id"              text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "student_answer_index" integer NOT NULL,
  "is_correct"           text NOT NULL,
  "partial_credit"       integer NOT NULL,
  "explanation"          text NOT NULL,
  "answered_at"          timestamp NOT NULL DEFAULT now()
);
CREATE INDEX "quiz_answers_user_id_idx" ON "quiz_answers" ("user_id");
CREATE INDEX "quiz_answers_session_id_idx" ON "quiz_answers" ("session_id");
