# Proposal: add-material-favorites

## Intent
Let users mark materials as favorites for quick access — star a material in
the library, the star persists, and only the owner can toggle it.

## Scope
**In scope:**
- Add `is_favorite` boolean column on materials
- DAL function: `toggleFavorite(userId, materialId)`
- API route: `POST /api/materials/[id]/favorite`
- UI: star toggle on the library list

**Out of scope:**
- Favorite collections (separate change)
- Sort/filter by favorite (separate change)

## Approach
- Add an `is_favorite` boolean column (default `false`) to the `materials`
  table — a schema edit plus migration `0005_material_favorites.sql`. Both
  are protected paths: the edits carry a `// human-approved:` marker.
- `toggleFavorite(userId, materialId)` in `lib/dal/materials.ts` follows the
  established DAL isolation pattern exactly: `userId` is the first argument,
  sourced from the Auth.js session at the call site; the `UPDATE` is scoped
  by `WHERE id = ? AND user_id = ?` so a non-owner can never flip another
  user's flag, and a cross-user miss resolves to `null` → 404.
- `POST /api/materials/[id]/favorite` resolves the user from the session,
  calls `toggleFavorite`, and responds 404 (never 403) on a cross-user or
  unknown id so existence is not leaked.
- A star button on each library row optimistically reflects the new state
  and calls the API route.

## Rollback plan
- Drop column `materials.is_favorite` (no data loss in the pre-launch state).
- Remove `toggleFavorite`, the `app/api/materials/[id]/favorite/route.ts`
  route, and the star button.

## Why
Favorites are the smallest useful quality-of-life addition to the materials
library: a one-column, owner-scoped flag. It extends the existing
`materials-library` capability rather than introducing a new one, so the
spec change is a `## MODIFIED Requirements` delta (the isolation requirement
gains favorites) plus an `## ADDED Requirements` block for the new
favorite-toggle behavior.

## What Changes
- Add `is_favorite` (boolean, default `false`) to the `materials` table in
  `lib/db/schema.ts`, plus migration `0005_material_favorites.sql` (both
  protected paths — the edits carry `// human-approved:` markers).
- Add `toggleFavorite(userId, materialId)` to `lib/dal/materials.ts` — owner-
  scoped, cross-user miss returns `null`. Surface `isFavorite` on
  `MaterialView`.
- Add `app/api/materials/[id]/favorite/route.ts` — `POST` toggles the flag
  for the session user; 404 on a cross-user/unknown id.
- Add a star toggle to the library list (`app/(app)/library/material-list.tsx`).
- Add unit test `tests/unit/dal-materials-favorite.test.ts` — proves a
  non-owner cannot toggle, DB-free.

## Capabilities

### New Capabilities
<!-- None — favorites extend the existing materials-library capability. -->

### Modified Capabilities
- `materials-library`: gains a per-material favorite flag. Toggling is
  owner-scoped through the DAL — the existing per-user isolation guarantee
  now explicitly covers the favorite flag.

## Impact
- **New dependencies:** none.
- **Database:** new column `materials.is_favorite`; migration
  `lib/db/migrations/0005_material_favorites.sql`.
- **Routing:** new `app/api/materials/[id]/favorite` route.
- **Code:** `lib/db/schema.ts` extended (a protected path — the edit carries
  a `// human-approved:` marker); `lib/dal/materials.ts` gains
  `toggleFavorite`; `app/(app)/library/` gains a star toggle.
- **Environment:** no new environment variables.
