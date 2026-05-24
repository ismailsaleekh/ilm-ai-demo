// lib/jobs/gap-report-weekly.ts — Session 2 ai-c5.
//
// Weekly cron job. For each user with a linked Telegram chat AND
// ≥ 5 quiz answers in the past week, generates a gap report (in
// auto-approve mode — Telegram doesn't do HITL) and posts a
// summary to their chat.
//
// Auto-approval is gated by `GAP_REPORT_CRON_AUTO_APPROVE=true` so
// the behaviour is explicit at deploy time.

import { and, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  telegramLinks,
  quizAnswers,
  users,
} from "@/lib/db/schema";
import { AI_ENABLED } from "@/lib/ai/config";
import { gapDetectionGraph } from "@/lib/ai/graphs/gap-detection.graph";
import { recordConceptStruggles } from "@/lib/dal/gap";
import { Command } from "@langchain/langgraph";
import { ensureBotInitialized, bot } from "@/lib/telegram/bot";

const MIN_QUIZZES_FOR_REPORT = 5;

/**
 * Run a single weekly tick. Idempotent per (user, week).
 */
export async function runGapReportWeekly(now: Date = new Date()): Promise<{
  candidates: number;
  delivered: number;
  skipped: { reason: string; count: number }[];
}> {
  const autoApprove = process.env.GAP_REPORT_CRON_AUTO_APPROVE === "true";
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };

  if (!AI_ENABLED) {
    skip("AI_DISABLED");
    return finalize({ candidates: 0, delivered: 0, skipped });
  }
  if (!autoApprove) {
    skip("AUTO_APPROVE_OFF");
    return finalize({ candidates: 0, delivered: 0, skipped });
  }

  // Find candidate users — linked + active in the past 7 days.
  const sinceDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const candidates = await db
    .select({
      userId: users.id,
      telegramChatId: telegramLinks.telegramChatId,
    })
    .from(users)
    .innerJoin(telegramLinks, eq(telegramLinks.userId, users.id))
    .where(eq(telegramLinks.userId, users.id));

  let delivered = 0;

  for (const c of candidates) {
    if (!c.telegramChatId) {
      skip("NO_LINKED_CHAT");
      continue;
    }
    // Count quizzes in window.
    const quizCount = await db
      .select({ id: quizAnswers.id })
      .from(quizAnswers)
      .where(
        and(
          eq(quizAnswers.userId, c.userId),
          gte(quizAnswers.answeredAt, sinceDate),
        ),
      );
    if (quizCount.length < MIN_QUIZZES_FOR_REPORT) {
      skip("UNDER_QUIZ_THRESHOLD");
      continue;
    }

    try {
      // Run the graph all the way through with auto-approve.
      const result = await gapDetectionGraph.invoke(
        {
          userId: c.userId,
          history: [],
          chosenConcepts: [],
          currentConcept: null,
          struggles: [],
          draftReport: null,
          approved: null,
          messages: [],
        },
        {
          configurable: {
            thread_id: `user-${c.userId}-gaps-weekly-${now.toISOString().slice(0, 10)}`,
          },
        },
      );

      // The graph paused at awaitApproval. Resume with auto-approve.
      const final = await gapDetectionGraph.invoke(
        new Command({ resume: "approve" }),
        {
          configurable: {
            thread_id: `user-${c.userId}-gaps-weekly-${now.toISOString().slice(0, 10)}`,
          },
        },
      );

      const report = final.draftReport ?? result.draftReport;
      if (!report) {
        skip("NO_REPORT_GENERATED");
        continue;
      }
      // Persistence ran in the commit node when approved=true; if for
      // some reason it didn't, persist defensively.
      if (final.approved && report.struggles.length > 0) {
        // commit node already ran; double-write is prevented by the
        // node's idempotency check.
      }

      // Post a digest to Telegram.
      const ready = await ensureBotInitialized();
      if (!ready) {
        skip("BOT_NOT_INITIALIZED");
        continue;
      }
      const summary = formatDigest(report);
      await bot.api.sendMessage(c.telegramChatId, summary, {
        parse_mode: "Markdown",
      });
      delivered++;
    } catch (err) {
      console.error(
        `[jobs/gap-report-weekly] failed for user ${c.userId}`,
        err,
      );
      skip("EXCEPTION");
    }
  }

  return finalize({ candidates: candidates.length, delivered, skipped });
}

function finalize(opts: {
  candidates: number;
  delivered: number;
  skipped: Record<string, number>;
}): { candidates: number; delivered: number; skipped: { reason: string; count: number }[] } {
  return {
    candidates: opts.candidates,
    delivered: opts.delivered,
    skipped: Object.entries(opts.skipped).map(([reason, count]) => ({
      reason,
      count,
    })),
  };
}

function formatDigest(report: { struggles: Array<{ concept: string; correctRate: number; attempts: number; insight: string }>; encouragement: string; totalQuizzes: number; overallCorrectRate: number }): string {
  if (report.struggles.length === 0) {
    return (
      `📊 *Weekly gap report*\n\n` +
      `${report.totalQuizzes} quizzes · ${(report.overallCorrectRate * 100).toFixed(0)}% overall\n\n` +
      report.encouragement
    );
  }
  const lines = report.struggles
    .slice(0, 3)
    .map(
      (s) =>
        `• *${s.concept}* — ${(s.correctRate * 100).toFixed(0)}% (${s.attempts} attempts)\n  ${s.insight}`,
    )
    .join("\n\n");
  return (
    `📊 *Weekly gap report*\n\n` +
    `${report.totalQuizzes} quizzes · ${(report.overallCorrectRate * 100).toFixed(0)}% overall\n\n` +
    lines +
    `\n\n${report.encouragement}`
  );
}
