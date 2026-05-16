import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Proves the R3 graceful-degradation behavior of the node-cron jobs: with a
// PLACEHOLDER / empty `TELEGRAM_BOT_TOKEN` the per-minute reminder tick (and
// the streak tick) must NOT initialise the bot and must NOT log a caught
// `401 Unauthorized` — they skip silently and return 0. With a real token and
// linked users they initialise the bot and send.
//
// `@/lib/telegram/bot` and `@/lib/dal/telegram` are mocked so the suite never
// touches Telegram or Postgres. `ensureBotInitialized` is a spy so the test
// can assert it was (or was not) called.

type LinkedUser = {
  userId: string;
  telegramChatId: string | null;
  reminderTime: string | null;
  lastRemindedOn: string | null;
  streakCount: number;
};

// `vi.mock` factories are hoisted; every variable they reference must be
// created with `vi.hoisted`. `state` is a mutable holder the tests reassign.
const { ensureBotInitialized, sendMessage, state } = vi.hoisted(() => ({
  ensureBotInitialized: vi.fn(),
  sendMessage: vi.fn(),
  state: {
    telegramConfigured: false,
    linkedUsers: [] as Array<{
      userId: string;
      telegramChatId: string | null;
      reminderTime: string | null;
      lastRemindedOn: string | null;
      streakCount: number;
    }>,
  },
}));

vi.mock("@/lib/telegram/bot", () => ({
  bot: { api: { sendMessage } },
  ensureBotInitialized,
  isTelegramConfigured: () => state.telegramConfigured,
}));

vi.mock("@/lib/dal/telegram", () => ({
  listLinkedUsers: () => Promise.resolve(state.linkedUsers),
  markReminded: vi.fn(() => Promise.resolve()),
}));

import { runReminderJob } from "@/lib/jobs/reminder";
import { runStreakJob } from "@/lib/jobs/streak";

let errorSpy: ReturnType<typeof vi.spyOn>;

/** Configure the mocked Telegram environment for one test. */
function configure(opts: { telegram: boolean; users?: LinkedUser[] }): void {
  state.telegramConfigured = opts.telegram;
  state.linkedUsers = opts.users ?? [];
}

beforeEach(() => {
  ensureBotInitialized.mockReset();
  ensureBotInitialized.mockResolvedValue(true);
  sendMessage.mockReset();
  sendMessage.mockResolvedValue(undefined);
  configure({ telegram: false });
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("runReminderJob — graceful degradation", () => {
  it("skips bot init and logs no error when Telegram is not configured", async () => {
    configure({ telegram: false });
    const sent = await runReminderJob(new Date());
    expect(sent).toBe(0);
    expect(ensureBotInitialized).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("skips bot init when configured but no users are linked", async () => {
    configure({ telegram: true, users: [] });
    const sent = await runReminderJob(new Date());
    expect(sent).toBe(0);
    expect(ensureBotInitialized).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("initialises the bot and sends when configured with a matching user", async () => {
    const at = new Date("2026-05-16T08:30:00Z");
    configure({
      telegram: true,
      users: [
        {
          userId: "u1",
          telegramChatId: "chat-1",
          reminderTime: at.toTimeString().slice(0, 5),
          lastRemindedOn: null,
          streakCount: 0,
        },
      ],
    });
    const sent = await runReminderJob(at);
    expect(ensureBotInitialized).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sent).toBe(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("sends nothing when bot init reports it is not ready", async () => {
    ensureBotInitialized.mockResolvedValue(false);
    const at = new Date("2026-05-16T08:30:00Z");
    configure({
      telegram: true,
      users: [
        {
          userId: "u1",
          telegramChatId: "chat-1",
          reminderTime: at.toTimeString().slice(0, 5),
          lastRemindedOn: null,
          streakCount: 0,
        },
      ],
    });
    const sent = await runReminderJob(at);
    expect(sent).toBe(0);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("runStreakJob — graceful degradation", () => {
  it("skips bot init and logs no error when Telegram is not configured", async () => {
    configure({ telegram: false });
    const sent = await runStreakJob();
    expect(sent).toBe(0);
    expect(ensureBotInitialized).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("skips bot init when configured but no users are linked", async () => {
    configure({ telegram: true, users: [] });
    const sent = await runStreakJob();
    expect(sent).toBe(0);
    expect(ensureBotInitialized).not.toHaveBeenCalled();
  });

  it("initialises the bot and notifies a user on a milestone streak", async () => {
    configure({
      telegram: true,
      users: [
        {
          userId: "u1",
          telegramChatId: "chat-1",
          reminderTime: null,
          lastRemindedOn: null,
          streakCount: 7,
        },
      ],
    });
    const sent = await runStreakJob();
    expect(ensureBotInitialized).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sent).toBe(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
