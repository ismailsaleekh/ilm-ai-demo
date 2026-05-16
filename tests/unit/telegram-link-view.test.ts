import { describe, it, expect, beforeEach, vi } from "vitest";

// DB-free: the Drizzle `db` client is mocked so this suite proves the in-app
// half of Feature 4 — the `/profile` Telegram DAL helpers (`getTelegramLinkView`,
// `setReminderTime`, `unlinkTelegram`) and the reminder-time input schema —
// without a live Postgres.
//
// The mock models the three query chains these helpers use:
//   select().from().where().limit()                 → returns `selectResult`
//   update().set(payload).where(predicate)           → records both
//   insert().values().onConflictDoNothing()          → records the insert
// `set` payloads and `where` predicates are recorded so the tests can assert
// what was written and that every write is scoped by userId.

let selectResult: unknown[] = [];
const whereCalls: unknown[] = [];
const setPayloads: Record<string, unknown>[] = [];
let insertCalled = false;

vi.mock("@/lib/db", () => {
  const selectChain = {
    from: () => selectChain,
    where: (predicate: unknown) => {
      whereCalls.push(predicate);
      return selectChain;
    },
    innerJoin: () => selectChain,
    limit: () => Promise.resolve(selectResult),
  };
  const updateChain = {
    set: (payload: Record<string, unknown>) => {
      setPayloads.push(payload);
      return updateChain;
    },
    where: (predicate: unknown) => {
      whereCalls.push(predicate);
      return Promise.resolve(undefined);
    },
  };
  const insertChain = {
    values: () => insertChain,
    onConflictDoNothing: () => {
      insertCalled = true;
      return Promise.resolve(undefined);
    },
  };
  return {
    db: {
      select: () => selectChain,
      update: () => updateChain,
      insert: () => insertChain,
    },
  };
});

// Imported AFTER the mock is registered.
const { getTelegramLinkView, setReminderTime, unlinkTelegram } =
  await import("@/lib/dal/telegram");
const { reminderTimeSchema } = await import("@/lib/telegram/schemas");

/** A `telegram_links` row, with sensible not-linked defaults. */
function linkRow(overrides: Record<string, unknown> = {}) {
  return {
    userId: "user-1",
    linkCodeHash: null,
    linkCodeExpiresAt: null,
    linkCodeAttempts: 0,
    telegramChatId: null,
    reminderTime: null,
    streakCount: 0,
    lastActiveOn: null,
    lastRemindedOn: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  selectResult = [];
  whereCalls.length = 0;
  setPayloads.length = 0;
  insertCalled = false;
});

describe("getTelegramLinkView", () => {
  it("returns a not-linked view when no telegram_links row exists", async () => {
    selectResult = [];
    const view = await getTelegramLinkView("user-1");
    expect(view).toEqual({
      linked: false,
      reminderTime: null,
      streakCount: 0,
      codePending: false,
    });
  });

  it("returns a not-linked view for an empty userId without querying", async () => {
    const view = await getTelegramLinkView("");
    expect(view.linked).toBe(false);
    expect(whereCalls.length).toBe(0);
  });

  it("reports linked=true and the streak when a chat is linked", async () => {
    selectResult = [
      linkRow({
        telegramChatId: "chat-9",
        streakCount: 7,
        reminderTime: "08:30",
      }),
    ];
    const view = await getTelegramLinkView("user-1");
    expect(view).toEqual({
      linked: true,
      reminderTime: "08:30",
      streakCount: 7,
      codePending: false,
    });
  });

  it("never exposes the link-code hash in the view", async () => {
    selectResult = [
      linkRow({
        linkCodeHash: "deadbeef".repeat(8),
        linkCodeExpiresAt: new Date(Date.now() + 100_000),
      }),
    ];
    const view = await getTelegramLinkView("user-1");
    expect(view).not.toHaveProperty("linkCodeHash");
    expect(JSON.stringify(view)).not.toContain("deadbeef");
  });

  it("reports codePending=true for a pending, unexpired link code", async () => {
    const now = new Date(1_000_000);
    selectResult = [
      linkRow({
        linkCodeHash: "a".repeat(64),
        linkCodeExpiresAt: new Date(now.getTime() + 60_000),
      }),
    ];
    const view = await getTelegramLinkView("user-1", now);
    expect(view.codePending).toBe(true);
  });

  it("reports codePending=false once the pending code has expired", async () => {
    const now = new Date(2_000_000);
    selectResult = [
      linkRow({
        linkCodeHash: "a".repeat(64),
        linkCodeExpiresAt: new Date(now.getTime() - 1),
      }),
    ];
    const view = await getTelegramLinkView("user-1", now);
    expect(view.codePending).toBe(false);
  });

  it("scopes the lookup by userId (a where clause is applied)", async () => {
    selectResult = [linkRow()];
    await getTelegramLinkView("user-1");
    expect(whereCalls.length).toBe(1);
  });
});

describe("setReminderTime", () => {
  it("ensures a telegram_links row exists before writing", async () => {
    await setReminderTime("user-1", "09:00");
    expect(insertCalled).toBe(true);
  });

  it("writes the chosen HH:MM reminder time", async () => {
    await setReminderTime("user-1", "09:00");
    const payload = setPayloads.at(-1)!;
    expect(payload.reminderTime).toBe("09:00");
    expect(payload.updatedAt).toBeInstanceOf(Date);
  });

  it("clears the reminder time when passed null", async () => {
    await setReminderTime("user-1", null);
    const payload = setPayloads.at(-1)!;
    expect(payload.reminderTime).toBeNull();
  });

  it("is a no-op for an empty userId", async () => {
    await setReminderTime("", "09:00");
    expect(insertCalled).toBe(false);
    expect(setPayloads.length).toBe(0);
  });

  it("scopes the update by userId", async () => {
    await setReminderTime("user-1", "09:00");
    // one where from the update; the insert has no where.
    expect(whereCalls.length).toBe(1);
  });
});

describe("unlinkTelegram", () => {
  it("clears the chat id and every pending link-code field", async () => {
    await unlinkTelegram("user-1");
    const payload = setPayloads.at(-1)!;
    expect(payload.telegramChatId).toBeNull();
    expect(payload.linkCodeHash).toBeNull();
    expect(payload.linkCodeExpiresAt).toBeNull();
    expect(payload.linkCodeAttempts).toBe(0);
  });

  it("preserves the reminder time and streak (not in the write payload)", async () => {
    await unlinkTelegram("user-1");
    const payload = setPayloads.at(-1)!;
    expect(payload).not.toHaveProperty("reminderTime");
    expect(payload).not.toHaveProperty("streakCount");
  });

  it("is a no-op for an empty userId", async () => {
    await unlinkTelegram("");
    expect(setPayloads.length).toBe(0);
  });

  it("scopes the update by userId", async () => {
    await unlinkTelegram("user-1");
    expect(whereCalls.length).toBe(1);
  });
});

describe("reminderTimeSchema", () => {
  it("accepts a valid 24-hour HH:MM time", () => {
    expect(reminderTimeSchema.safeParse("08:30").success).toBe(true);
    expect(reminderTimeSchema.safeParse("00:00").success).toBe(true);
    expect(reminderTimeSchema.safeParse("23:59").success).toBe(true);
  });

  it("accepts an empty string (clears the reminder)", () => {
    expect(reminderTimeSchema.safeParse("").success).toBe(true);
  });

  it("rejects an out-of-range hour or minute", () => {
    expect(reminderTimeSchema.safeParse("24:00").success).toBe(false);
    expect(reminderTimeSchema.safeParse("12:60").success).toBe(false);
  });

  it("rejects a 12-hour or non-padded time", () => {
    expect(reminderTimeSchema.safeParse("8:30").success).toBe(false);
    expect(reminderTimeSchema.safeParse("8:30 PM").success).toBe(false);
  });

  it("rejects free-form non-time input", () => {
    expect(reminderTimeSchema.safeParse("morning").success).toBe(false);
    expect(reminderTimeSchema.safeParse("0830").success).toBe(false);
  });
});
