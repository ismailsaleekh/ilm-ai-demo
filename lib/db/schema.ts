// human-approved: 2026-04-18
// human-approved: 2026-04-22
// human-approved: 2026-04-28
// human-approved: 2026-05-02
// human-approved: 2026-05-15  (AI scaffold: add materials.extracted_text)
// human-approved: 2026-05-19  (AI quiz: add quiz_sessions, quiz_answers)
// human-approved: 2026-05-23  (AI plan: add learning_plans)
// human-approved: 2026-05-24  (AI gap-detection: add concept_struggles)
//
// Drizzle ORM schema for Ilm AI.
//
// Tables are added here as each feature is proposed → applied → archived
// through the OpenSpec workflow:
//   F1 Auth & profiles      → users, accounts, sessions, verification_tokens
//   F2 Materials library    → collections, materials
//   F3 Subscription/billing → subscriptions
//   F4 Telegram bot         → telegram_links
//
// This file is a protected path (see .claude/hooks/guard-sensitive.js):
// edits require an explicit "// human-approved: <date>" marker.

import {
  pgTable,
  text,
  timestamp,
  primaryKey,
  integer,
  date,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

// ── F1: Auth & user profiles ────────────────────────────────────────────────
//
// The users / accounts / sessions / verification_tokens shape follows the
// Auth.js Drizzle adapter contract. Profile columns (name, learning_goal,
// target_date) live on `users` — the profile is part of the auth capability.

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // `name` doubles as the editable profile display name.
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  image: text("image"),
  // Argon2id hash of the password for Credentials sign-in. Null for accounts
  // that only ever sign in with Google OAuth.
  passwordHash: text("password_hash"),
  // ── Profile fields ──
  learningGoal: text("learning_goal"),
  targetDate: date("target_date", { mode: "string" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

// ── F2: Materials library ───────────────────────────────────────────────────
//
// A `collection` is a user-named folder; a `material` is one uploaded file (or
// pasted-text blob) stored in S3-compatible object storage. Both tables carry
// a `user_id` FK to `users` — that column is the per-user isolation key the
// DAL (`lib/dal/materials.ts`, `lib/dal/collections.ts`) scopes every query
// by. The storage key is a server-minted UUID path; the user-supplied
// filename lives ONLY in the `filename` metadata column, never in the key.

export const collections = pgTable(
  "collections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // The owning user — the isolation key for every collections DAL query.
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // User-chosen name (e.g. "Cloud Architecture") — not a preset category.
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (collection) => [
    // A user cannot have two collections with the same name; different users
    // may reuse a name freely.
    uniqueIndex("collections_user_id_name_unique").on(
      collection.userId,
      collection.name,
    ),
  ],
);

export const materials = pgTable("materials", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // The owning user — the isolation key for every materials DAL query.
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Optional collection. ON DELETE set null: deleting a collection leaves its
  // materials in the library as uncollected, it does not delete them.
  collectionId: text("collection_id").references(() => collections.id, {
    onDelete: "set null",
  }),
  // Original user-supplied filename — METADATA ONLY. It is never used to build
  // the storage key, so it cannot drive path traversal or key collisions.
  filename: text("filename").notNull(),
  // Server-minted object key: `users/<userId>/<materialUUID>`.
  storageKey: text("storage_key").notNull().unique(),
  // The validated MIME type (magic-byte verified — not the client header).
  contentType: text("content_type").notNull(),
  // Object size in bytes.
  sizeBytes: integer("size_bytes").notNull(),
  // `file` for an uploaded file, `pasted` for pasted-text content.
  kind: text("kind").$type<"file" | "pasted">().notNull(),
  // Plain-text extraction of the material's content, populated out-of-
  // band (e.g., by an upload-time parser). Nullable — legacy and not-
  // yet-extracted materials are valid. AI agents read this column via
  // the `read_material` tool to ground answers without a retrieval
  // pipeline. This is NOT a RAG embedding; it is the literal text of
  // the document, stored once per material.
  extractedText: text("extracted_text"),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export type Collection = typeof collections.$inferSelect;
export type NewCollection = typeof collections.$inferInsert;
export type Material = typeof materials.$inferSelect;
export type NewMaterial = typeof materials.$inferInsert;

// ── F3: Subscription & billing ──────────────────────────────────────────────
//
// `subscriptions` mirrors each user's Stripe subscription state into Postgres
// so the hot path (every upload, every page load) resolves a tier without a
// Stripe round-trip — `lib/dal/subscription.ts` is the only reader, the
// webhook is the only writer. One row per user, keyed by `user_id`.
//
// `stripe_events` is the idempotency ledger. Stripe guarantees at-least-once
// webhook delivery, so the same event can arrive more than once. The UNIQUE
// constraint on `event_id` makes processing exactly-once: the webhook does an
// insert-then-process, and a re-delivery hits the constraint and is skipped.

export const subscriptions = pgTable("subscriptions", {
  // One subscription record per user — the user_id is both PK and the
  // per-user isolation key every subscriptions DAL query is scoped by.
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // The Stripe customer — created at first Checkout, reused for the portal.
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  // The Stripe subscription id. Null while the user is Free (no subscription).
  stripeSubscriptionId: text("stripe_subscription_id"),
  // The resolved tier. `getActiveTier` derives the effective tier from this
  // plus `status` and `currentPeriodEnd`; the column is the mirrored value.
  tier: text("tier").$type<"free" | "premium">().notNull().default("free"),
  // The Stripe subscription status (active, trialing, past_due, canceled …).
  status: text("status"),
  // When the current paid period ends — used to expire a lapsed Premium.
  currentPeriodEnd: timestamp("current_period_end", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});

export const stripeEvents = pgTable(
  "stripe_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // The Stripe event id (e.g. "evt_abc123"). The UNIQUE constraint on this
    // column is THE idempotency mechanism — a re-delivered event cannot
    // insert a second row, so its side effect runs at most once.
    eventId: text("event_id").notNull(),
    // The Stripe event type (e.g. "customer.subscription.updated").
    type: text("type").notNull(),
    // `queued` once the row is inserted; `processed` once the side effect has
    // committed. A `queued` row found on re-delivery means a prior attempt
    // crashed between the insert and the side effect — it is re-processed.
    status: text("status")
      .$type<"queued" | "processed">()
      .notNull()
      .default("queued"),
    receivedAt: timestamp("received_at", { mode: "date" })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { mode: "date" }),
  },
  (event) => [
    // THE idempotency constraint: one row per Stripe event id, ever.
    uniqueIndex("stripe_events_event_id_unique").on(event.eventId),
  ],
);

export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;
export type StripeEvent = typeof stripeEvents.$inferSelect;
export type NewStripeEvent = typeof stripeEvents.$inferInsert;

// ── F4: Telegram bot ────────────────────────────────────────────────────────
//
// `telegram_links` holds one row per user — created when the user first
// requests linkage in the app. It carries three concerns:
//
//   1. The one-time LINK CODE. Only the SHA-256 hash of the code is stored
//      (`link_code_hash`) — never the plaintext — together with an expiry
//      (`link_code_expires_at`, at most 300s after minting) and an attempt
//      counter (`link_code_attempts`, capped at 5). A database leak therefore
//      exposes no usable codes.
//   2. The LINKAGE itself: `telegram_chat_id` is set once a valid `/start
//      <code>` is redeemed, and the code fields are cleared so the code can
//      never link a second chat.
//   3. The REMINDER + STREAK state the node-cron jobs read and write:
//      `reminder_time` (the user-chosen HH:MM), `streak_count`,
//      `last_active_on`, and `last_reminded_on`.
//
// `user_id` is both the primary key and the per-user isolation key every
// `lib/dal/telegram.ts` query is scoped by.

export const telegramLinks = pgTable(
  "telegram_links",
  {
    // One linkage record per user — the user_id is both PK and the per-user
    // isolation key every telegram DAL query is scoped by.
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    // SHA-256 hash of the one-time link code. The plaintext code is shown to
    // the user once and never persisted; only this hash is stored. Null once
    // the code has been redeemed or cleared.
    linkCodeHash: text("link_code_hash"),
    // When the current link code expires — minted at `now + 300s` at most.
    linkCodeExpiresAt: timestamp("link_code_expires_at", { mode: "date" }),
    // Failed verification attempts against the current code; the code is
    // invalidated once this reaches 5.
    linkCodeAttempts: integer("link_code_attempts").notNull().default(0),
    // The linked Telegram chat id. Null until a valid `/start <code>` is
    // redeemed. UNIQUE — one Telegram chat links to at most one user.
    telegramChatId: text("telegram_chat_id"),
    // The user-chosen daily-reminder time, stored as "HH:MM" (24h, the
    // scheduler's timezone). Null disables the reminder.
    reminderTime: text("reminder_time"),
    // The current consecutive-day engagement streak.
    streakCount: integer("streak_count").notNull().default(0),
    // The last day (date only) the user engaged — drives the streak count.
    lastActiveOn: date("last_active_on", { mode: "string" }),
    // The last day a daily reminder was sent — makes the reminder job
    // idempotent (a user is reminded at most once per day).
    lastRemindedOn: date("last_reminded_on", { mode: "string" }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (link) => [
    // One Telegram chat links to at most one Ilm AI user.
    uniqueIndex("telegram_links_telegram_chat_id_unique").on(
      link.telegramChatId,
    ),
    // The link-code redemption path looks a code up by its hash.
    uniqueIndex("telegram_links_link_code_hash_unique").on(link.linkCodeHash),
  ],
);

export type TelegramLink = typeof telegramLinks.$inferSelect;
export type NewTelegramLink = typeof telegramLinks.$inferInsert;

// ── Session 2 / ai-c2: Quiz history ─────────────────────────────────────────
//
// `quiz_sessions` stores a generated quiz question between the question-
// generation phase and the user-picks-an-answer phase. `quiz_answers` stores
// the graded answer with its explanation. Both are scoped by `user_id` —
// `lib/dal/quiz.ts` enforces this on every read and write.

export const quizSessions = pgTable("quiz_sessions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  materialId: text("material_id")
    .notNull()
    .references(() => materials.id, { onDelete: "cascade" }),
  // The full generated QuizQuestion (JSON). Storing it lets us replay,
  // audit, and reference back from quiz_answers without re-running the
  // generator.
  question: text("question").notNull(), // JSON-encoded QuizQuestion
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export const quizAnswers = pgTable("quiz_answers", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  sessionId: text("session_id")
    .notNull()
    .references(() => quizSessions.id, { onDelete: "cascade" }),
  // Denormalised user_id — lets every quiz_answers query scope by userId
  // without a join, and makes the DAL isolation rule structurally explicit.
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // 0..3 — the choice the learner picked.
  studentAnswerIndex: integer("student_answer_index").notNull(),
  // The integer-comparison grade.
  isCorrect: text("is_correct").$type<"true" | "false">().notNull(),
  // 0..1; 0 or 1 for multiple-choice.
  partialCredit: integer("partial_credit").notNull(),
  // The full generated Explanation (JSON). Stored so the post-grade UI
  // is reloadable and the gap-detection feature (ai-c5) can read it back.
  explanation: text("explanation").notNull(), // JSON-encoded Explanation
  answeredAt: timestamp("answered_at", { mode: "date" }).notNull().defaultNow(),
});

export type QuizSession = typeof quizSessions.$inferSelect;
export type NewQuizSession = typeof quizSessions.$inferInsert;
export type QuizAnswer = typeof quizAnswers.$inferSelect;
export type NewQuizAnswer = typeof quizAnswers.$inferInsert;

// ── Session 2 / ai-c4: Learning plans ───────────────────────────────────────
//
// `learning_plans` stores generated LearningPlan rows. Plans are written with
// `approved_at = null` (pendingApproval = true on the JSON); the user
// explicitly approves via the UI which flips the timestamp. In ai-c5 the
// interrupt-based HITL flow takes over the approval logic — the persistence
// shape stays identical.

export const learningPlans = pgTable("learning_plans", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  goal: text("goal").notNull(),
  targetDate: date("target_date", { mode: "string" }).notNull(),
  // The full LearningPlan JSON.
  plan: text("plan").notNull(),
  // null until the user approves; the timestamp of approval otherwise.
  approvedAt: timestamp("approved_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export type LearningPlanRow = typeof learningPlans.$inferSelect;
export type NewLearningPlan = typeof learningPlans.$inferInsert;

// ── Session 2 / ai-c5: Knowledge gap detection ──────────────────────────────
//
// `concept_struggles` stores approved ConceptStruggle rows from the gap-
// detection graph. We store individual concept rows (not full reports) so
// future queries can join across multiple reports — e.g., "show me every
// time the user struggled with concept X over the past year".
//
// Per-user isolation: `user_id` FK + every DAL query scoped by userId.

export const conceptStruggles = pgTable("concept_struggles", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  concept: text("concept").notNull(),
  attempts: integer("attempts").notNull(),
  correctRate: integer("correct_rate_pct").notNull(),
  // The full ConceptStruggle JSON (so insight + reviewSuggestion + evidence
  // are preserved and replayable).
  detail: text("detail").notNull(),
  recordedAt: timestamp("recorded_at", { mode: "date" }).notNull().defaultNow(),
});

export type ConceptStruggleRow = typeof conceptStruggles.$inferSelect;
export type NewConceptStruggle = typeof conceptStruggles.$inferInsert;
