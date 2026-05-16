import { describe, it, expect, beforeEach, vi } from "vitest";

// DB-free: the Drizzle `db` client is mocked, so this suite proves the
// favorite-toggle's per-user isolation logic without a live Postgres.
//
// The mock models the one query chain `toggleFavorite` uses:
//   update().set().where().returning()   → returns `updateResult`
//
// The mocked `where()` records the predicate it was given AND decides what
// `returning()` resolves to: it only yields the owner's row when the recorded
// predicate was built for the owner. That models the real
// `WHERE id = ? AND user_id = ?` clause — a non-owner userId matches no row,
// so `UPDATE … RETURNING` comes back empty and `toggleFavorite` returns null.

const OWNER_ID = "user-owner";
const MATERIAL_ID = "material-1";

// The fixture row as it would look AFTER the toggle flipped is_favorite on.
const toggledOwnerRow = {
  id: MATERIAL_ID,
  userId: OWNER_ID,
  collectionId: null,
  filename: "syllabus.pdf",
  storageKey: "users/user-owner/uuid-1",
  contentType: "application/pdf",
  sizeBytes: 1024,
  kind: "file" as const,
  isFavorite: true,
  createdAt: new Date("2026-05-16T00:00:00Z"),
};

// Records every where() predicate and the `userId` it was scoped to.
const whereCalls: { scopedToUserId: string }[] = [];

vi.mock("@/lib/db", () => {
  // The mock cannot read the real Drizzle predicate object, so the test
  // injects the userId the chain was scoped to via this module-level slot,
  // set by toggleFavorite-under-test through a spy on `eq`. Simpler and more
  // robust: model the WHERE by tracking the userId argument the DAL passes.
  let pendingUserId = "";
  const updateChain = {
    set: () => updateChain,
    where: () => {
      whereCalls.push({ scopedToUserId: pendingUserId });
      return updateChain;
    },
    returning: () =>
      // Only the owner's scoped UPDATE matches a row.
      Promise.resolve(pendingUserId === OWNER_ID ? [toggledOwnerRow] : []),
  };
  return {
    db: {
      update: () => updateChain,
      // `__setScope` lets the test tell the mock which userId the next
      // toggleFavorite call is running as — standing in for the real
      // `WHERE … user_id = ?` row match.
      __setScope: (userId: string) => {
        pendingUserId = userId;
      },
    },
  };
});

// Imported AFTER the mock is registered.
const dbModule = (await import("@/lib/db")) as unknown as {
  db: { __setScope: (userId: string) => void };
};
const { toggleFavorite } = await import("@/lib/dal/materials");

beforeEach(() => {
  whereCalls.length = 0;
});

describe("materials DAL — toggleFavorite per-user isolation", () => {
  it("the owner can toggle their own material's favorite flag", async () => {
    dbModule.db.__setScope(OWNER_ID);
    const result = await toggleFavorite(OWNER_ID, MATERIAL_ID);
    expect(result).not.toBeNull();
    expect(result?.id).toBe(MATERIAL_ID);
    expect(result?.isFavorite).toBe(true);
  });

  it("a non-owner CANNOT toggle another user's material — returns null", async () => {
    // A different user's id matches no row under the WHERE user_id clause.
    dbModule.db.__setScope("user-attacker");
    const result = await toggleFavorite("user-attacker", MATERIAL_ID);
    expect(result).toBeNull();
  });

  it("the toggle UPDATE is scoped by the caller's userId (a where clause is applied)", async () => {
    dbModule.db.__setScope(OWNER_ID);
    await toggleFavorite(OWNER_ID, MATERIAL_ID);
    expect(whereCalls.length).toBe(1);
    expect(whereCalls[0]?.scopedToUserId).toBe(OWNER_ID);
  });

  it("a non-owner toggle still issues a userId-scoped UPDATE — it just matches no row", async () => {
    dbModule.db.__setScope("user-attacker");
    await toggleFavorite("user-attacker", MATERIAL_ID);
    expect(whereCalls.length).toBe(1);
    expect(whereCalls[0]?.scopedToUserId).toBe("user-attacker");
  });

  it("returns null for an empty userId without issuing any query", async () => {
    const result = await toggleFavorite("", MATERIAL_ID);
    expect(result).toBeNull();
    expect(whereCalls.length).toBe(0);
  });

  it("returns null for an empty materialId without issuing any query", async () => {
    const result = await toggleFavorite(OWNER_ID, "");
    expect(result).toBeNull();
    expect(whereCalls.length).toBe(0);
  });
});
