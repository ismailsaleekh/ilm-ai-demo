-- // human-approved: 2026-05-16
--
-- Migration 0005 — material favorites (add-material-favorites).
-- Adds the `is_favorite` boolean flag to the `materials` table. The flag
-- defaults to false; only the owning user can toggle it (the toggle is
-- owner-scoped in lib/dal/materials.ts — see `toggleFavorite`).
--
-- This file lives under lib/db/migrations/, a protected path
-- (see .claude/hooks/guard-sensitive.js): edits require a
-- "// human-approved: <date>" marker.

ALTER TABLE "materials"
  ADD COLUMN "is_favorite" boolean DEFAULT false NOT NULL;
