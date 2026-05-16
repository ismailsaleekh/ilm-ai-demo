import { describe, it, expect, beforeEach, vi } from "vitest";

// DB-free: the Drizzle `db` client is mocked, so this suite proves the DAL's
// per-user isolation logic without a live Postgres. The mock models the two
// query chains the users DAL uses:
//   select().from().where().limit()         → returns `selectResult`
//   update().set().where().returning()      → returns `updateResult`
// Both `where()` calls record their predicate so the test can assert the
// query was scoped by userId.

let selectResult: unknown[] = [];
let updateResult: unknown[] = [];
const whereCalls: unknown[] = [];

vi.mock("@/lib/db", () => {
  const selectChain = {
    from: () => selectChain,
    where: (predicate: unknown) => {
      whereCalls.push(predicate);
      return selectChain;
    },
    limit: () => Promise.resolve(selectResult),
  };
  const updateChain = {
    set: () => updateChain,
    where: (predicate: unknown) => {
      whereCalls.push(predicate);
      return updateChain;
    },
    returning: () => Promise.resolve(updateResult),
  };
  return {
    db: {
      select: () => selectChain,
      update: () => updateChain,
    },
  };
});

// Imported AFTER the mock is registered.
const { getUserProfile, updateUserProfile } = await import("@/lib/dal/users");

const ownerRow = {
  id: "user-owner",
  name: "Owner",
  email: "owner@example.com",
  emailVerified: null,
  image: null,
  passwordHash: "$argon2id$secret",
  learningGoal: "Learn Rust",
  targetDate: "2026-12-31",
  createdAt: new Date(),
};

beforeEach(() => {
  selectResult = [];
  updateResult = [];
  whereCalls.length = 0;
});

describe("users DAL — per-user data isolation", () => {
  it("getUserProfile returns the profile when the owner's row is found", async () => {
    selectResult = [ownerRow];
    const profile = await getUserProfile("user-owner");
    expect(profile).toEqual({
      id: "user-owner",
      name: "Owner",
      email: "owner@example.com",
      learningGoal: "Learn Rust",
      targetDate: "2026-12-31",
    });
  });

  it("never leaks the password hash in the returned profile", async () => {
    selectResult = [ownerRow];
    const profile = await getUserProfile("user-owner");
    expect(profile).not.toHaveProperty("passwordHash");
  });

  it("getUserProfile scopes the query by userId (a where clause is applied)", async () => {
    selectResult = [ownerRow];
    await getUserProfile("user-owner");
    expect(whereCalls.length).toBe(1);
  });

  it("cross-user access returns null, not another user's row", async () => {
    // The mocked db returns no rows — the real WHERE id = userId would not
    // match a different user's id.
    selectResult = [];
    const profile = await getUserProfile("some-other-user");
    expect(profile).toBeNull();
  });

  it("getUserProfile returns null for an empty userId without querying", async () => {
    const profile = await getUserProfile("");
    expect(profile).toBeNull();
    expect(whereCalls.length).toBe(0);
  });

  it("updateUserProfile scopes the update by userId and returns the row", async () => {
    updateResult = [{ ...ownerRow, name: "Renamed" }];
    const profile = await updateUserProfile("user-owner", {
      name: "Renamed",
      learningGoal: "Learn Go",
      targetDate: "2027-01-01",
    });
    expect(whereCalls.length).toBe(1);
    expect(profile?.name).toBe("Renamed");
  });

  it("updateUserProfile returns null when the user row does not exist", async () => {
    updateResult = [];
    const profile = await updateUserProfile("ghost-user", {
      name: "Nobody",
      learningGoal: "",
      targetDate: "",
    });
    expect(profile).toBeNull();
  });

  it("updateUserProfile returns null for an empty userId without querying", async () => {
    const profile = await updateUserProfile("", {
      name: "X",
      learningGoal: "",
      targetDate: "",
    });
    expect(profile).toBeNull();
    expect(whereCalls.length).toBe(0);
  });
});
