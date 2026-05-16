// human-approved: 2026-04-18
// human-approved: 2026-04-22
// human-approved: 2026-04-28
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
