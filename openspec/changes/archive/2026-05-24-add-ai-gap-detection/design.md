# Design: add-ai-gap-detection

## The graph shape — orchestrator-worker + HITL gate

```
START
  │
  ▼
loadHistory       (read last 30 quiz_answers, no LLM)
  │
  ▼
orchestrator      (Opus 4.7 — picks K concepts to dig into)
  │  Send API — dynamic fan-out
  ┌──┼──┐
  ▼  ▼  ▼
conceptWorker × K (Sonnet 4.6 — analyses each concept in parallel)
  │  │  │
  └──┼──┘
     ▼
synthesizer       (Opus 4.7 — writes the GapReport)
     │
     ▼
awaitApproval     (interrupt() — graph PAUSES; state in PostgresSaver)
     │
     ▼ (resume with Command({resume: "approve" | "discard"}))
   commit         (if approved: persist concept_struggles, else noop)
     │
     ▼
    END
```

## The `interrupt()` pattern

```typescript
const awaitApproval = async (state: State) => {
  const decision = interrupt({
    type: "gap_report_approval",
    report: state.draftReport,
    question: "Save this gap report?",
  });
  return { approved: decision === "approve" };
};
```

When this node calls `interrupt()`:
1. The graph PAUSES. The runtime returns a result with an
   `__interrupt__` field containing the value passed to
   `interrupt()` (the report + question).
2. The PostgresSaver persists the current state under the
   `thread_id`. Process can crash; state survives.
3. The UI reads `__interrupt__`, shows Approve / Discard buttons.
4. When the user clicks, the route handler invokes the graph again
   with `Command({ resume: "approve" })` or `"discard"`.
5. The graph resumes at the `awaitApproval` node, `interrupt()`
   returns the resume value, the node returns
   `{ approved: <bool> }`.

**Idempotency rule:** any code BEFORE `interrupt()` re-runs on
resume. That's why side effects (persistence, Stripe charges, etc.)
go AFTER the interrupt — in the `commit` node. We do NOT write to
`concept_struggles` before approval.

## The budget-guard hook

`.claude/hooks/budget-guard.js` is a `PreToolUse` hook. Before any
file edit, it scans the proposed content for new instances of
`createModel("reasoning")`. If it finds one, it checks for a
nearby `// budget-guard: <max-tokens>` comment within 3 lines. If
the comment is missing, the hook returns a structured `deny` on
stdout.

The PreToolUse hook fires BEFORE Claude Code applies an edit. A
denied edit is rejected; Claude reads the rejection reason and
must adjust (typically by adding the budget-guard comment or
moving to a `"generation"` tier).

This is the SAME PATTERN as Session 1's `guard-sensitive.js` and
`token-leak-check.js`. Mechanical verification; 100% compliance;
not 70-90% prompt compliance.

## The Telegram integration

```typescript
// /quiz <material-id>
botCommand("quiz", async (ctx, materialId) => {
  const userId = await resolveLinkedUserId(ctx.from.id);
  if (!userId) return ctx.reply("Link your account first via /start <code>.");
  const result = await quizQuestionGraph.invoke(
    { userId, materialId, ...emptyState },
    { configurable: { thread_id: `user-${userId}-quiz-tg-${Date.now()}` } },
  );
  await ctx.reply(formatQuestion(result.question));
  // Subsequent /answer N replies invoke quizAnswerGraph.
});

// /gaps
botCommand("gaps", async (ctx) => {
  const userId = await resolveLinkedUserId(ctx.from.id);
  if (!userId) return ctx.reply("Link your account first.");
  // Telegram doesn't have a sane way to do a multi-step approval
  // dialog without a web link. We send the draft report + a
  // "open in web app to approve" link. The web app's /gaps page
  // resumes the SAME thread_id.
  // ...
});
```

This is the architectural payoff of LangGraph + checkpointers:
**the same graph powers both the web UI and the bot.** The
orchestration is product code; the UI is implementation detail.

## The weekly cron

`lib/jobs/gap-report-weekly.ts` registers a Sunday-evening cron via
the same `node-cron` scheduler as the daily-reminder and streak
jobs from Session 1. For each user with a linked Telegram chat
that has answered N or more quizzes this week, the job generates a
gap report (no HITL — the cron auto-approves and posts via the
bot). The auto-approval path is gated by an env var
(`GAP_REPORT_CRON_AUTO_APPROVE=true`) to keep behaviour explicit.
