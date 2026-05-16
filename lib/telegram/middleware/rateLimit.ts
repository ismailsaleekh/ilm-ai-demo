// Per-chat inbound rate limiting — grammY middleware.
//
// THE PURPOSE (audited by `telegram-security-reviewer`): cap how many updates
// a single Telegram chat can have processed within a sliding window. This
// protects the bot generally and, specifically, keeps a chat from
// brute-forcing the link-code verification path faster than the 5-attempt cap
// is meant to allow.
//
// The window state is in-memory (a Map keyed by chat id). That is sufficient
// for the single-process demo deployment; distributing it across processes is
// an explicit non-goal (see the telegram-bot design doc).

import type { Context, MiddlewareFn, NextFunction } from "grammy";

/** Max updates a single chat may have processed within one window. */
export const RATE_LIMIT_MAX = 20;

/** The sliding-window length, in milliseconds. */
export const RATE_LIMIT_WINDOW_MS = 10_000;

/** A monotonic clock — injected so the window logic is testable. */
export type Clock = () => number;

/**
 * Build the per-chat rate-limit middleware.
 *
 * Each chat id maps to the timestamps of its recent processed updates. On a
 * new update, timestamps older than the window are dropped; if the remaining
 * count is at the limit, the update is dropped WITHOUT calling `next()` — the
 * command handlers never see it. Otherwise the timestamp is recorded and the
 * update proceeds.
 */
export function rateLimit(
  max: number = RATE_LIMIT_MAX,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
  now: Clock = () => Date.now(),
): MiddlewareFn<Context> {
  const hits = new Map<number, number[]>();

  return async (ctx: Context, next: NextFunction): Promise<void> => {
    const chatId = ctx.chat?.id;
    // An update with no chat (e.g. an inline query) is not rate-limited here.
    if (chatId === undefined) {
      await next();
      return;
    }

    const t = now();
    const recent = (hits.get(chatId) ?? []).filter((ts) => t - ts < windowMs);

    if (recent.length >= max) {
      // Over the limit — drop the update silently, do NOT call next().
      hits.set(chatId, recent);
      return;
    }

    recent.push(t);
    hits.set(chatId, recent);
    await next();
  };
}
