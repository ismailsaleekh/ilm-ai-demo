-- // human-approved: 2026-04-28
--
-- Migration 0003 — subscriptions capability.
-- Creates the `subscriptions` and `stripe_events` tables backing the
-- Stripe-billed two-tier (Free/Premium) subscription model (F3).
--
--   subscriptions  — one row per user; mirrors Stripe subscription state into
--                    Postgres so the app resolves a tier without a Stripe
--                    round-trip. user_id is the per-user isolation key.
--   stripe_events  — the idempotency ledger. The UNIQUE constraint on
--                    event_id is what makes webhook processing exactly-once:
--                    a re-delivered event cannot insert a second row.
--
-- This file lives under lib/db/migrations/, a protected path
-- (see .claude/hooks/guard-sensitive.js): edits require a
-- "// human-approved: <date>" marker.

CREATE TABLE "subscriptions" (
  "user_id" text PRIMARY KEY NOT NULL,
  "stripe_customer_id" text NOT NULL,
  "stripe_subscription_id" text,
  "tier" text DEFAULT 'free' NOT NULL,
  "status" text,
  "current_period_end" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "subscriptions_stripe_customer_id_unique"
    UNIQUE ("stripe_customer_id")
);

CREATE TABLE "stripe_events" (
  "id" text PRIMARY KEY NOT NULL,
  "event_id" text NOT NULL,
  "type" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "received_at" timestamp DEFAULT now() NOT NULL,
  "processed_at" timestamp
);

-- THE idempotency constraint: one row per Stripe event id, ever. A
-- re-delivered webhook event hits this UNIQUE index and is skipped, so its
-- side effect runs at most once.
CREATE UNIQUE INDEX "stripe_events_event_id_unique"
  ON "stripe_events" ("event_id");

-- Deleting a user cascades to their subscription record.
ALTER TABLE "subscriptions"
  ADD CONSTRAINT "subscriptions_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE cascade ON UPDATE no action;

-- The webhook resolves a Stripe customer back to a user; index that lookup.
CREATE INDEX "subscriptions_stripe_customer_id_idx"
  ON "subscriptions" ("stripe_customer_id");
