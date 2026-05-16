-- // human-approved: 2026-05-02
--
-- Migration 0004 — telegram-bot capability.
-- Creates the `telegram_links` table backing the Telegram bot (F4): account
-- linkage via one-time hashed codes, the node-cron daily reminder, and the
-- engagement-streak counters.
--
--   telegram_links — one row per user. Holds (1) the one-time link code as a
--                    SHA-256 hash plus its expiry and attempt counter, (2) the
--                    linked Telegram chat id, and (3) the reminder + streak
--                    state the scheduled jobs read and write. user_id is both
--                    the primary key and the per-user isolation key.
--
-- This file lives under lib/db/migrations/, a protected path
-- (see .claude/hooks/guard-sensitive.js): edits require a
-- "// human-approved: <date>" marker.

CREATE TABLE "telegram_links" (
  "user_id" text PRIMARY KEY NOT NULL,
  -- SHA-256 hash of the one-time link code; the plaintext is never stored.
  "link_code_hash" text,
  -- The link code expiry — minted at now + 300s at most (the TTL ceiling).
  "link_code_expires_at" timestamp,
  -- Failed verification attempts; the code is invalidated once this hits 5.
  "link_code_attempts" integer DEFAULT 0 NOT NULL,
  -- The linked Telegram chat id; null until a valid /start <code> is redeemed.
  "telegram_chat_id" text,
  -- The user-chosen daily-reminder time, "HH:MM" (24h).
  "reminder_time" text,
  -- The current consecutive-day engagement streak.
  "streak_count" integer DEFAULT 0 NOT NULL,
  -- The last day the user engaged (date only).
  "last_active_on" date,
  -- The last day a daily reminder was sent — makes the reminder job idempotent.
  "last_reminded_on" date,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

-- One Telegram chat links to at most one Ilm AI user.
CREATE UNIQUE INDEX "telegram_links_telegram_chat_id_unique"
  ON "telegram_links" ("telegram_chat_id");

-- The /start redemption path looks a code up by its SHA-256 hash.
CREATE UNIQUE INDEX "telegram_links_link_code_hash_unique"
  ON "telegram_links" ("link_code_hash");

-- Deleting a user cascades to their Telegram linkage record.
ALTER TABLE "telegram_links"
  ADD CONSTRAINT "telegram_links_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE cascade ON UPDATE no action;
