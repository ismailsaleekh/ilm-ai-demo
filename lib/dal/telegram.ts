// Data Access Layer — Telegram linkage.
//
// THE ISOLATION RULE (see lib/dal/users.ts): every function that answers "for
// this user" takes a `userId` sourced from the Auth.js session; every function
// invoked from the bot resolves a Telegram `chatId` taken from a
// Telegram-VERIFIED update (never user-typed input). Every query is scoped to
// one user / one linked chat — no function can read another user's linkage.
//
// `telegram_links` mirrors three concerns into Postgres: the one-time link
// code (stored only as a SHA-256 hash — see lib/telegram/linkCode.ts), the
// linked Telegram chat id, and the reminder + streak state the node-cron jobs
// read and write.
//
// The `dal-isolation-reviewer` and `telegram-security-reviewer` sub-agents
// audit this module.

import { eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { telegramLinks, type TelegramLink } from "@/lib/db/schema";
import type { LinkCodeRecord, LinkCodeStore } from "@/lib/telegram/linkCode";

/** The status view the `/status` command renders for a linked chat. */
export type TelegramStatusView = {
  streakCount: number;
  learningGoal: string | null;
};

/**
 * Ensure a `telegram_links` row exists for `userId`. Called before minting a
 * link code. A no-op (DO NOTHING) if a row already exists. Scoped by `userId`.
 */
export async function ensureTelegramLink(userId: string): Promise<void> {
  if (!userId) return;
  await db
    .insert(telegramLinks)
    .values({ userId })
    .onConflictDoNothing({ target: telegramLinks.userId });
}

/**
 * The production `LinkCodeStore` backing `lib/telegram/linkCode.ts`. It reads
 * and writes the link-code columns of one user's `telegram_links` row, keyed
 * by the SHA-256 hash on lookup and by `userId` on mint. The plaintext code is
 * never seen here — only its hash.
 */
export const linkCodeStore: LinkCodeStore = {
  /** Store a freshly minted code's hash, expiry, and zeroed attempt counter. */
  async putCode(userId, hash, expiresAt) {
    await db
      .update(telegramLinks)
      .set({
        linkCodeHash: hash,
        linkCodeExpiresAt: expiresAt,
        linkCodeAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(telegramLinks.userId, userId));
  },

  /** Find a link-code record by the SHA-256 hash of the supplied code. */
  async findByHash(hash) {
    const [row] = await db
      .select()
      .from(telegramLinks)
      .where(eq(telegramLinks.linkCodeHash, hash))
      .limit(1);
    if (!row || !row.linkCodeExpiresAt) return null;
    return {
      userId: row.userId,
      expiresAt: row.linkCodeExpiresAt,
      attempts: row.linkCodeAttempts,
    } satisfies LinkCodeRecord;
  },

  /** Increment the attempt counter for a wrong-but-existing code guess. */
  async incrementAttempts(userId) {
    const [row] = await db
      .select({ attempts: telegramLinks.linkCodeAttempts })
      .from(telegramLinks)
      .where(eq(telegramLinks.userId, userId))
      .limit(1);
    const next = (row?.attempts ?? 0) + 1;
    await db
      .update(telegramLinks)
      .set({ linkCodeAttempts: next, updatedAt: new Date() })
      .where(eq(telegramLinks.userId, userId));
    return next;
  },

  /**
   * Redeem a code: link the Telegram chat and CLEAR the code fields in one
   * write, so the same code can never link a second chat.
   */
  async redeem(userId, chatId) {
    await db
      .update(telegramLinks)
      .set({
        telegramChatId: chatId,
        linkCodeHash: null,
        linkCodeExpiresAt: null,
        linkCodeAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(telegramLinks.userId, userId));
  },

  /** Invalidate a code (clear its fields) without linking — the 5th failure. */
  async invalidate(userId) {
    await db
      .update(telegramLinks)
      .set({
        linkCodeHash: null,
        linkCodeExpiresAt: null,
        linkCodeAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(telegramLinks.userId, userId));
  },
};

/**
 * The Telegram-linkage view the in-app `/profile` page renders. It deliberately
 * carries NO secret: the link-code hash is never returned, and `linkCode`
 * holds a freshly minted plaintext only on the request that minted it (it is
 * never read back from the database).
 */
export type TelegramLinkView = {
  /** Whether a Telegram chat is currently linked to this user. */
  linked: boolean;
  /** The user's chosen "HH:MM" daily-reminder time, or null when unset. */
  reminderTime: string | null;
  /** The current consecutive-day engagement streak. */
  streakCount: number;
  /** Whether an unredeemed link code is currently pending (and unexpired). */
  codePending: boolean;
};

/**
 * Resolve the in-app Telegram-linkage view for `userId`. The `userId` is
 * sourced from the Auth.js session, so this can only ever read the caller's
 * own linkage. Returns a not-linked view when no `telegram_links` row exists.
 * The link-code hash is never exposed.
 */
export async function getTelegramLinkView(
  userId: string,
  now: Date = new Date(),
): Promise<TelegramLinkView> {
  const notLinked: TelegramLinkView = {
    linked: false,
    reminderTime: null,
    streakCount: 0,
    codePending: false,
  };
  if (!userId) return notLinked;

  const [row] = await db
    .select()
    .from(telegramLinks)
    .where(eq(telegramLinks.userId, userId))
    .limit(1);
  if (!row) return notLinked;

  const codePending =
    row.linkCodeHash !== null &&
    row.linkCodeExpiresAt !== null &&
    row.linkCodeExpiresAt.getTime() > now.getTime();

  return {
    linked: row.telegramChatId !== null,
    reminderTime: row.reminderTime,
    streakCount: row.streakCount,
    codePending,
  };
}

/**
 * Set (or clear, with `null`) the daily-reminder time for `userId`. The time
 * is an already-validated "HH:MM" string. Ensures a `telegram_links` row
 * exists first so a user can choose a reminder time before linking a chat.
 * Scoped by the session `userId`.
 */
export async function setReminderTime(
  userId: string,
  reminderTime: string | null,
): Promise<void> {
  if (!userId) return;
  await ensureTelegramLink(userId);
  await db
    .update(telegramLinks)
    .set({ reminderTime, updatedAt: new Date() })
    .where(eq(telegramLinks.userId, userId));
}

/**
 * Unlink the Telegram chat for `userId`: clear the linked chat id and any
 * pending link-code fields in one write. The reminder time and streak are
 * left intact — unlinking a chat does not erase the user's preferences.
 * Scoped by the session `userId`.
 */
export async function unlinkTelegram(userId: string): Promise<void> {
  if (!userId) return;
  await db
    .update(telegramLinks)
    .set({
      telegramChatId: null,
      linkCodeHash: null,
      linkCodeExpiresAt: null,
      linkCodeAttempts: 0,
      updatedAt: new Date(),
    })
    .where(eq(telegramLinks.userId, userId));
}

/**
 * Resolve the `telegram_links` row for a TRUSTED Telegram chat id (the chat id
 * comes from a Telegram-verified update, never user-typed input). Returns
 * `null` for a chat that has not completed linkage.
 */
export async function getLinkByChatId(
  chatId: string,
): Promise<TelegramLink | null> {
  if (!chatId) return null;
  const [row] = await db
    .select()
    .from(telegramLinks)
    .where(eq(telegramLinks.telegramChatId, chatId))
    .limit(1);
  return row ?? null;
}

/**
 * The `/status` view — streak + learning goal — for a linked Telegram chat.
 * Returns `null` when the chat is not linked. The chat id is Telegram-verified;
 * the join reads only that one user's profile, so it cannot leak another
 * user's data.
 */
export async function getStatusForChat(
  chatId: string,
): Promise<TelegramStatusView | null> {
  if (!chatId) return null;
  const { users } = await import("@/lib/db/schema");
  const [row] = await db
    .select({
      streakCount: telegramLinks.streakCount,
      learningGoal: users.learningGoal,
    })
    .from(telegramLinks)
    .innerJoin(users, eq(users.id, telegramLinks.userId))
    .where(eq(telegramLinks.telegramChatId, chatId))
    .limit(1);
  return row ?? null;
}

/**
 * Record engagement for a linked chat: advance the streak if the last active
 * day was yesterday, reset it to 1 on a gap, leave it untouched for a repeat
 * same-day engagement. `today` is passed in (the job's clock) so the logic is
 * deterministic. Scoped by the Telegram chat id.
 */
export async function recordEngagement(
  chatId: string,
  today: string,
): Promise<void> {
  const link = await getLinkByChatId(chatId);
  if (!link) return;
  const next = nextStreak(link.lastActiveOn, link.streakCount, today);
  if (link.lastActiveOn === today && next === link.streakCount) return;
  await db
    .update(telegramLinks)
    .set({ streakCount: next, lastActiveOn: today, updatedAt: new Date() })
    .where(eq(telegramLinks.userId, link.userId));
}

/** Pure streak transition — exported so the streak job and tests can reuse it. */
export function nextStreak(
  lastActiveOn: string | null,
  current: number,
  today: string,
): number {
  if (lastActiveOn === today) return current;
  if (lastActiveOn && isYesterday(lastActiveOn, today)) return current + 1;
  return 1;
}

function isYesterday(day: string, today: string): boolean {
  const t = new Date(`${today}T00:00:00Z`).getTime();
  const d = new Date(`${day}T00:00:00Z`).getTime();
  return t - d === 24 * 60 * 60 * 1000;
}

/** Every linked user — the row set the scheduled jobs iterate over. */
export async function listLinkedUsers(): Promise<TelegramLink[]> {
  return db
    .select()
    .from(telegramLinks)
    .where(isNotNull(telegramLinks.telegramChatId));
}

/**
 * Mark a linked user reminded for `day`. The reminder job calls this after
 * sending, so a second tick on the same day is a no-op (idempotency).
 */
export async function markReminded(userId: string, day: string): Promise<void> {
  if (!userId) return;
  await db
    .update(telegramLinks)
    .set({ lastRemindedOn: day, updatedAt: new Date() })
    .where(eq(telegramLinks.userId, userId));
}
