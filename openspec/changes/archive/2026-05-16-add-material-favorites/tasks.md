# Tasks: add-material-favorites

## 1. Schema

- [x] 1.1 Add an `is_favorite` boolean column (NOT NULL, default `false`) to
      the `materials` table in `lib/db/schema.ts` (protected path — the edit
      carries a `// human-approved:` marker).
- [x] 1.2 Write migration `lib/db/migrations/0005_material_favorites.sql`
      adding the `is_favorite` column with a `false` default (protected path
      — the file carries a `// human-approved:` marker).

## 2. Data Access Layer

- [x] 2.1 Surface `isFavorite` on the `MaterialView` type and `toView`
      mapper in `lib/dal/materials.ts`.
- [x] 2.2 Add `toggleFavorite(userId, materialId)` to `lib/dal/materials.ts`
      — the `UPDATE` is scoped by `WHERE id = ? AND user_id = ?`; a
      cross-user or unknown id resolves to `null`. The `userId` is sourced
      from the session at the call site, never from request input.

## 3. API route

- [x] 3.1 Add `app/api/materials/[id]/favorite/route.ts` — `POST` resolves
      the user from the Auth.js session, calls `toggleFavorite`, and
      responds 404 (never 403) on a cross-user or unknown id.

## 4. UI

- [x] 4.1 Add a star toggle button to each row in
      `app/(app)/library/material-list.tsx` that calls the favorite route
      and reflects the new state.

## 5. Spec delta

- [x] 5.1 Write the `materials-library` delta: a `## MODIFIED Requirements`
      block re-stating "Per-User Materials Isolation" so it covers the
      favorite flag, plus an `## ADDED Requirements` block for the new
      "Material Favorites" requirement.

## 6. Tests and verification

- [x] 6.1 Add `tests/unit/dal-materials-favorite.test.ts` — proves a
      non-owner cannot toggle a favorite (DB-free; the Drizzle `db` client
      is mocked, as in `dal-users.test.ts`).
- [x] 6.2 Run `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
      `pnpm test:unit`, `pnpm build` — all green.
- [x] 6.3 Run `openspec validate add-material-favorites` — clean.
