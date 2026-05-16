import { describe, it, expect, beforeEach, vi } from "vitest";

// Integration test for the grammY bot using an IN-PROCESS FAKE Telegram API.
//
// No network: grammY's API transformer hook (`bot.api.config.use`) intercepts
// every outbound Telegram call and answers it locally, recording it. We feed
// the bot synthetic `/start` and `/status` updates with `bot.handleUpdate`
// and assert the bot's outbound `sendMessage` calls. The DAL (`@/lib/db`) is
// mocked, so no Postgres is needed either — `pnpm test:unit` runs anywhere.
//
// This covers the spec-level "Account Linkage Flow" and "Status Command"
// requirements (openspec/specs/telegram-bot/spec.md) end-to-end through the
// real grammY command routing.

import { hashLinkCode } from "@/lib/telegram/linkCode";

// ── In-memory telegram_links store, behind the @/lib/dal/telegram mock ──────

type Link = {
  userId: string;
  hash: string | null;
  expiresAt: Date | null;
  attempts: number;
  chatId: string | null;
  streakCount: number;
  learningGoal: string | null;
};

let store: Map<string, Link>;

function byHash(hash: string): Link | undefined {
  for (const l of store.values()) {
    if (l.hash && l.hash === hash) return l;
  }
  return undefined;
}
function byChat(chatId: string): Link | undefined {
  for (const l of store.values()) {
    if (l.chatId === chatId) return l;
  }
  return undefined;
}

// Mock the Telegram DAL with the in-memory store. The bot's command handlers
// import `linkCodeStore`, `getStatusForChat` from here.
vi.mock("@/lib/dal/telegram", () => ({
  linkCodeStore: {
    async putCode(userId: string, hash: string, expiresAt: Date) {
      const l = store.get(userId);
      if (l) {
        l.hash = hash;
        l.expiresAt = expiresAt;
        l.attempts = 0;
      }
    },
    async findByHash(hash: string) {
      const l = byHash(hash);
      return l && l.expiresAt
        ? { userId: l.userId, expiresAt: l.expiresAt, attempts: l.attempts }
        : null;
    },
    async incrementAttempts(userId: string) {
      const l = store.get(userId);
      if (!l) return 0;
      l.attempts += 1;
      return l.attempts;
    },
    async redeem(userId: string, chatId: string) {
      const l = store.get(userId);
      if (!l) return;
      l.chatId = chatId;
      l.hash = null;
      l.expiresAt = null;
      l.attempts = 0;
    },
    async invalidate(userId: string) {
      const l = store.get(userId);
      if (!l) return;
      l.hash = null;
      l.expiresAt = null;
      l.attempts = 0;
    },
  },
  async getStatusForChat(chatId: string) {
    const l = byChat(chatId);
    return l
      ? { streakCount: l.streakCount, learningGoal: l.learningGoal }
      : null;
  },
}));

// Imported AFTER the mock is registered.
const { createBot } = await import("@/lib/telegram/bot");
const { Bot } = await import("grammy");

// ── In-process fake Telegram API ────────────────────────────────────────────
//
// A grammY transformer answers every outbound API method locally and records
// it, so the bot never touches the network.

type ApiCall = { method: string; payload: Record<string, unknown> };

function fakeApiBot() {
  // The token is a throwaway — no real Telegram call is ever made.
  const bot = createBot("test:bot-token-not-real-and-never-sent");
  const calls: ApiCall[] = [];

  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    if (method === "getMe") {
      return Promise.resolve({
        ok: true,
        result: {
          id: 1,
          is_bot: true,
          first_name: "IlmBot",
          username: "ilm_ai_bot",
        },
      }) as never;
    }
    return Promise.resolve({ ok: true, result: { message_id: 1 } }) as never;
  });

  return { bot, calls };
}

// Build a synthetic Telegram update carrying a text message.
let updateSeq = 0;
function textUpdate(chatId: number, text: string) {
  updateSeq += 1;
  return {
    update_id: updateSeq,
    message: {
      message_id: updateSeq,
      date: Math.floor(Date.now() / 1000),
      chat: { id: chatId, type: "private" as const, first_name: "Tester" },
      from: { id: chatId, is_bot: false, first_name: "Tester" },
      text,
      entities: text.startsWith("/")
        ? [
            {
              type: "bot_command" as const,
              offset: 0,
              length: text.split(" ")[0].length,
            },
          ]
        : [],
    },
  };
}

function replies(calls: ApiCall[]): string[] {
  return calls
    .filter((c) => c.method === "sendMessage")
    .map((c) => String(c.payload.text));
}

beforeEach(() => {
  store = new Map();
  updateSeq = 0;
});

describe("telegram bot — /start account linkage", () => {
  it("a valid link code links the chat and confirms", async () => {
    const { bot, calls } = fakeApiBot();
    await bot.init();

    // Seed a link row for a user, then mint a code into it.
    const code = "0123456789abcdef";
    store.set("user-1", {
      userId: "user-1",
      hash: hashLinkCode(code),
      expiresAt: new Date(Date.now() + 300_000),
      attempts: 0,
      chatId: null,
      streakCount: 0,
      learningGoal: null,
    });

    await bot.handleUpdate(textUpdate(555, `/start ${code}`));

    expect(replies(calls).some((r) => r.includes("now linked"))).toBe(true);
    expect(store.get("user-1")!.chatId).toBe("555");
    expect(store.get("user-1")!.hash).toBeNull(); // code consumed
  });

  it("an expired code gets the generic non-oracle reply", async () => {
    const { bot, calls } = fakeApiBot();
    await bot.init();

    const code = "deadbeefdeadbeef";
    store.set("user-2", {
      userId: "user-2",
      hash: hashLinkCode(code),
      expiresAt: new Date(Date.now() - 1_000), // already expired
      attempts: 0,
      chatId: null,
      streakCount: 0,
      learningGoal: null,
    });

    await bot.handleUpdate(textUpdate(777, `/start ${code}`));

    expect(replies(calls).some((r) => r.includes("expired"))).toBe(true);
    expect(store.get("user-2")!.chatId).toBeNull(); // not linked
  });

  it("a bare /start explains how to link", async () => {
    const { bot, calls } = fakeApiBot();
    await bot.init();

    await bot.handleUpdate(textUpdate(888, "/start"));

    expect(replies(calls).some((r) => r.includes("link code"))).toBe(true);
  });
});

describe("telegram bot — /status", () => {
  it("a linked chat gets its streak and goal", async () => {
    const { bot, calls } = fakeApiBot();
    await bot.init();

    store.set("user-3", {
      userId: "user-3",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: "999",
      streakCount: 7,
      learningGoal: "Master cloud architecture",
    });

    await bot.handleUpdate(textUpdate(999, "/status"));

    const out = replies(calls);
    expect(out.some((r) => r.includes("7 days"))).toBe(true);
    expect(out.some((r) => r.includes("Master cloud architecture"))).toBe(true);
  });

  it("an unlinked chat is told it is not linked", async () => {
    const { bot, calls } = fakeApiBot();
    await bot.init();

    await bot.handleUpdate(textUpdate(1010, "/status"));

    expect(replies(calls).some((r) => r.includes("not linked"))).toBe(true);
  });
});

describe("telegram bot — construction", () => {
  it("createBot builds a grammy Bot instance", () => {
    const { bot } = fakeApiBot();
    expect(bot).toBeInstanceOf(Bot);
  });
});
