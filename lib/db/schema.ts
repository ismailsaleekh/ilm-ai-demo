// human-approved: 2026-04-18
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
