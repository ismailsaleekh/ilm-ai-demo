// The grammY Telegram bot instance.
//
// The bot token is read from `process.env.TELEGRAM_BOT_TOKEN` — NEVER a source
// literal. (A mechanical guard backs this: `.claude/hooks/token-leak-check.js`
// is a PreToolUse hook that denies any edit introducing the bot-token format.)
//
// The bot runs purely as a WEBHOOK — `app/api/telegram/webhook/route.ts` hands
// each Telegram-verified update to `webhookCallback(bot, "std/http")`. There is
// no long-polling; `bot.start()` is never called in this app.
//
// Wiring order matters: the per-chat rate-limit middleware runs FIRST, so a
// flooding chat is throttled before any command handler (including the
// link-code verification path) is reached.

import { Bot } from "grammy";
import { rateLimit } from "@/lib/telegram/middleware/rateLimit";
import { handleStart } from "@/lib/telegram/commands/start";
import { handleStatus } from "@/lib/telegram/commands/status";
import { handleQuiz, handleAnswer } from "@/lib/telegram/commands/quiz";
import { handleGaps } from "@/lib/telegram/commands/gaps";
import { isTelegramConfigured } from "@/lib/config/integrations";

/**
 * A syntactically-valid placeholder token used when `TELEGRAM_BOT_TOKEN` is
 * unset (a secret-free build, or a unit-test run). grammY's `Bot` constructor
 * rejects an empty string, so importing this module must never pass `""`. The
 * placeholder is NOT a usable token — any real Telegram call without a
 * configured token fails fast against Telegram, exactly as intended. No
 * genuine token is ever a source literal.
 */
const PLACEHOLDER_TOKEN =
  "000000000:unconfigured-telegram-bot-token-placeholdr";

/**
 * The bot token. Read from the environment so importing this module in a
 * secret-free context (a unit-test run, a build) does not throw — only an
 * actual outbound Telegram call needs a real token.
 */
function botToken(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  return t && t.length > 0 ? t : PLACEHOLDER_TOKEN;
}

/**
 * Re-exported configured-vs-placeholder check (defect: placeholder-token job
 * noise). The reminder / streak jobs and the webhook route call this so they
 * SKIP bot initialisation entirely when only a placeholder token is present —
 * `bot.init()` against Telegram with a placeholder token would otherwise log
 * a caught `401 Unauthorized` on every per-minute tick. With this guard the
 * jobs degrade silently and the live `init()` runs only once a real token is
 * configured.
 */
export { isTelegramConfigured } from "@/lib/config/integrations";

/**
 * Build a fresh grammY `Bot`. Exported as a factory so `telegram-bot.test.ts`
 * can construct an isolated bot wired to an in-process fake Telegram API.
 */
export function createBot(token: string = botToken()): Bot {
  const bot = new Bot(token);

  // Per-chat rate limiting — must precede every command handler.
  bot.use(rateLimit());

  // /start <code> — account linkage via a one-time hashed link code.
  bot.command("start", handleStart);

  // /status — the linked user's current streak and learning goal.
  bot.command("status", handleStatus);

  // /quiz <materialId> — generate a quiz question via quizQuestionGraph (ai-c5).
  bot.command("quiz", handleQuiz);

  // /answer <sessionId> <A|B|C|D> — grade an answer via quizAnswerGraph (ai-c5).
  bot.command("answer", handleAnswer);

  // /gaps — show recent persisted concept_struggles (ai-c5).
  bot.command("gaps", handleGaps);

  return bot;
}

/**
 * The shared bot instance the webhook route serves. grammY requires
 * `bot.init()` before the first update is handled when running behind a
 * webhook; the route awaits `ensureBotInitialized()` once.
 */
export const bot = createBot();

let initialized = false;

/**
 * Initialise the bot exactly once (idempotent) before handling updates.
 *
 * Returns `true` when the bot is ready for outbound Telegram calls, `false`
 * when it was skipped because no real token is configured. grammY requires
 * `bot.init()` before the first webhook update is handled; that call reaches
 * Telegram, so with a placeholder token it fails with a `401`. The jobs and
 * the webhook route therefore check the boolean and skip every Telegram call
 * when it is `false`, so a placeholder token produces NO error noise — clean
 * graceful degradation. Once a real `TELEGRAM_BOT_TOKEN` is set, `init()` runs
 * and the bot works normally.
 */
export async function ensureBotInitialized(): Promise<boolean> {
  if (initialized) return true;
  if (!isTelegramConfigured()) return false;
  await bot.init();
  initialized = true;
  return true;
}
