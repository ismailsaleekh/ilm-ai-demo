-- // human-approved: 2026-04-22
--
-- Migration 0002 — materials-library capability.
-- Creates the `collections` and `materials` tables backing the personal
-- materials library (F2). Both carry a `user_id` FK to `users` — that column
-- is the per-user isolation key the Data Access Layer scopes every query by.
--
-- This file lives under lib/db/migrations/, a protected path
-- (see .claude/hooks/guard-sensitive.js): edits require a
-- "// human-approved: <date>" marker.

CREATE TABLE "collections" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "name" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "materials" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "collection_id" text,
  "filename" text NOT NULL,
  "storage_key" text NOT NULL,
  "content_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "kind" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "materials_storage_key_unique" UNIQUE ("storage_key")
);

-- A user cannot have two collections with the same name; different users may.
CREATE UNIQUE INDEX "collections_user_id_name_unique"
  ON "collections" ("user_id", "name");

-- Per-user listing of materials is the hot query path.
CREATE INDEX "materials_user_id_idx" ON "materials" ("user_id");
CREATE INDEX "materials_collection_id_idx" ON "materials" ("collection_id");

-- Deleting a user cascades to their collections and materials.
ALTER TABLE "collections"
  ADD CONSTRAINT "collections_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE cascade ON UPDATE no action;

ALTER TABLE "materials"
  ADD CONSTRAINT "materials_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE cascade ON UPDATE no action;

-- Deleting a collection leaves its materials in place as uncollected materials.
ALTER TABLE "materials"
  ADD CONSTRAINT "materials_collection_id_collections_id_fk"
  FOREIGN KEY ("collection_id") REFERENCES "collections"("id")
  ON DELETE set null ON UPDATE no action;
