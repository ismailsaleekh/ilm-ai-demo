import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AI_ENABLED } from "@/lib/ai/config";
import { listRecentConceptStruggles } from "@/lib/dal/gap";
import { GapsClient } from "./client";

export default async function GapsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const struggles = await listRecentConceptStruggles(session.user.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Knowledge gaps</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          The orchestrator reads your quiz history, picks the concepts
          you’re struggling with, and produces a personalised report —
          which you approve before anything is persisted.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Pattern: orchestrator-worker + HITL gate via <code>interrupt()</code>.
        </p>
      </header>
      <GapsClient
        aiEnabled={AI_ENABLED}
        recentStruggles={struggles.map((s) => ({
          id: s.id,
          concept: s.concept,
          attempts: s.attempts,
          correctRate: s.correctRate,
          recordedAt: s.recordedAt.toISOString(),
          insight: s.detail.insight,
        }))}
      />
    </div>
  );
}
