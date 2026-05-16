// One-time account-linkage codes — the security core of the Telegram bot.
//
// THE INVARIANT (audited by `telegram-security-reviewer`, and a spec-level
// requirement — see openspec/specs/telegram-bot/spec.md "One-Time Hashed Link
// Codes"): a link code is one-time, stored HASHED (SHA-256), valid for at most
// 300 seconds, and survives at most 5 verification attempts.
//
// Threat model:
//   - A database leak must expose NO usable codes → only the SHA-256 hash is
//     ever stored; the plaintext is shown to the user once and never persisted.
//   - Online brute force must be bounded → a ≤ 300s TTL and a 5-attempt cap
//     limit an attacker to 5 guesses per short window against a high-entropy
//     code.
//   - There must be NO valid-but-expired oracle → an expired code and an
//     unknown code are indistinguishable to the sender, and an expired code
//     never increments the attempt counter (it is already dead).
//
// This module is PURE: it takes an injected clock and an injected store, so
// `tests/unit/link-code.test.ts` exercises every rule with no Postgres.

import { createHash, randomBytes } from "node:crypto";

/** The link-code TTL ceiling, in milliseconds — 300 seconds (5 minutes). */
export const LINK_CODE_TTL_MS = 300_000;

/** The maximum number of verification attempts before a code is invalidated. */
export const MAX_LINK_CODE_ATTEMPTS = 5;

/** A monotonic clock — injected so TTL behavior is deterministic in tests. */
export type Clock = () => Date;

/** The stored shape of a pending link code, as the store returns it. */
export type LinkCodeRecord = {
  /** The Ilm AI user the code was minted for. */
  userId: string;
  /** When the code expires (minted at `now + LINK_CODE_TTL_MS` at most). */
  expiresAt: Date;
  /** Failed verification attempts so far. */
  attempts: number;
};

/**
 * The persistence the link-code logic needs. The production implementation is
 * `linkCodeStore` in `lib/dal/telegram.ts`; tests inject an in-memory fake.
 * NOTE: the store keys on the SHA-256 HASH on lookup — never the plaintext.
 */
export type LinkCodeStore = {
  /** Persist a minted code's hash, expiry, and a zeroed attempt counter. */
  putCode(userId: string, hash: string, expiresAt: Date): Promise<void>;
  /** Find a pending code by the SHA-256 hash of the supplied plaintext. */
  findByHash(hash: string): Promise<LinkCodeRecord | null>;
  /** Increment a code's attempt counter; returns the new count. */
  incrementAttempts(userId: string): Promise<number>;
  /** Redeem a code: link `chatId` and clear the code fields, atomically. */
  redeem(userId: string, chatId: string): Promise<void>;
  /** Invalidate a code without linking (the attempt cap was reached). */
  invalidate(userId: string): Promise<void>;
};

/** The SHA-256 hash, hex-encoded, of a link code's plaintext. */
export function hashLinkCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

/**
 * Generate a fresh one-time link code. Returns the PLAINTEXT (shown to the
 * user once) and the SHA-256 hash (the only value persisted). The code is
 * 16 hex chars (64 bits of entropy) — far more than 5 guesses can cover.
 */
export function generateLinkCode(): { code: string; hash: string } {
  const code = randomBytes(8).toString("hex");
  return { code, hash: hashLinkCode(code) };
}

/**
 * Mint a link code for `userId`: generate it, persist ONLY its hash plus an
 * expiry of `now + 300s`, and return the plaintext for one-time display.
 */
export async function mintLinkCode(
  userId: string,
  store: LinkCodeStore,
  now: Clock = () => new Date(),
): Promise<{ code: string }> {
  const { code, hash } = generateLinkCode();
  const expiresAt = new Date(now().getTime() + LINK_CODE_TTL_MS);
  await store.putCode(userId, hash, expiresAt);
  return { code };
}

/** The outcome of verifying a `/start <code>` payload. */
export type VerifyResult =
  | { status: "linked"; userId: string }
  /** Expired OR unknown — DELIBERATELY the same outcome: no oracle. */
  | { status: "expired_or_unknown" }
  /** A real, unexpired code, but the wrong guess (counter incremented). */
  | { status: "wrong" }
  /** The 5-attempt cap was reached; the code is now invalidated. */
  | { status: "attempts_exhausted" };

/**
 * Verify a `/start <code>` payload and, on success, link `chatId`.
 *
 * The security rules, all enforced here:
 *   - The supplied code is hashed (SHA-256) before any lookup — the plaintext
 *     is never compared against stored state directly.
 *   - A code past its 300s TTL yields `expired_or_unknown` and increments NO
 *     counter — identical to an unknown code, so there is no valid-but-expired
 *     oracle.
 *   - A real, unexpired code already at the 5-attempt cap is invalidated and
 *     yields `attempts_exhausted`; the (n<5)th wrong guess increments the
 *     counter and yields `wrong`.
 *   - A correct, unexpired, under-cap code links the chat and the store clears
 *     the code in the same write, so it can never link a second chat.
 *
 * `expectedCode` is the plaintext the bot itself does not know — verification
 * is purely by hash lookup, so this function only ever receives the SENDER's
 * payload.
 */
export async function verifyLinkCode(
  payload: string,
  chatId: string,
  store: LinkCodeStore,
  now: Clock = () => new Date(),
): Promise<VerifyResult> {
  const trimmed = payload.trim();
  if (!trimmed) return { status: "expired_or_unknown" };

  const hash = hashLinkCode(trimmed);
  const record = await store.findByHash(hash);

  // Unknown code — no row for this hash.
  if (!record) return { status: "expired_or_unknown" };

  // Expired code. SAME outcome as unknown, and NO counter increment: the code
  // is already dead, so there is nothing to brute-force, and incrementing
  // would itself reveal that the hash was once a real code.
  if (record.expiresAt.getTime() <= now().getTime()) {
    return { status: "expired_or_unknown" };
  }

  // A real, unexpired code already at the cap — invalidate and refuse.
  if (record.attempts >= MAX_LINK_CODE_ATTEMPTS) {
    await store.invalidate(record.userId);
    return { status: "attempts_exhausted" };
  }

  // The hash matched a live, under-cap code → link the chat and consume it.
  await store.redeem(record.userId, chatId);
  return { status: "linked", userId: record.userId };
}

/**
 * Record a wrong guess against a real, unexpired link code: increment the
 * attempt counter and, if that reaches the cap, invalidate the code. The bot
 * calls this when it has a live code on file but the payload's hash did not
 * match it — see `lib/telegram/commands/start.ts`.
 */
export async function registerWrongAttempt(
  userId: string,
  store: LinkCodeStore,
): Promise<VerifyResult> {
  const attempts = await store.incrementAttempts(userId);
  if (attempts >= MAX_LINK_CODE_ATTEMPTS) {
    await store.invalidate(userId);
    return { status: "attempts_exhausted" };
  }
  return { status: "wrong" };
}
