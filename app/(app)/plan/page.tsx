import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AI_ENABLED } from "@/lib/ai/config";
import { listLearningPlans } from "@/lib/dal/plan";
import { PlanClient } from "./client";

export default async function PlanPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const plans = await listLearningPlans(session.user.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Learning plan</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          The orchestrator picks topics from your materials, spawns one
          worker per topic in parallel, and synthesizes a week-by-week
          plan you can approve.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Pattern: orchestrator-worker with parallel fan-out (Send API).
        </p>
      </header>
      <PlanClient
        aiEnabled={AI_ENABLED}
        existingPlans={plans.map((p) => ({
          id: p.id,
          goal: p.goal,
          targetDate: p.targetDate,
          approvedAt: p.approvedAt?.toISOString() ?? null,
          plan: p.plan,
          createdAt: p.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
