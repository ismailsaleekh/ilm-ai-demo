"use client";

import { useCallback, useState } from "react";
import type { LearningPlan } from "@/lib/ai/schemas/plan.schemas";

type ExistingPlan = {
  id: string;
  goal: string;
  targetDate: string;
  approvedAt: string | null;
  plan: LearningPlan;
  createdAt: string;
};

export function PlanClient({
  aiEnabled,
  existingPlans,
}: {
  aiEnabled: boolean;
  existingPlans: ExistingPlan[];
}) {
  const [goal, setGoal] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [workersComplete, setWorkersComplete] = useState(0);
  const [topicsExpected, setTopicsExpected] = useState<number | null>(null);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; plan: LearningPlan } | null>(
    null,
  );
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGenerate = useCallback(async () => {
    if (!goal.trim() || !targetDate || streaming) return;
    setStreaming(true);
    setActiveNode("orchestrator");
    setWorkersComplete(0);
    setTopicsExpected(null);
    setDraft(null);
    setDemoBanner(null);
    setError(null);
    try {
      const res = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", goal, targetDate }),
      });
      if (!res.ok || !res.body) {
        setError(`HTTP ${res.status}`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const ev of events) {
          const data = ev
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("");
          if (!data || data === "{}") continue;
          try {
            const p = JSON.parse(data);
            if (p.mode === "demo") setDemoBanner(p.chunk.message);
            else if (p.mode === "persisted") {
              setDraft({ id: p.chunk.planId, plan: p.chunk.plan });
            } else if (p.mode === "updates") {
              const node = Object.keys(p.chunk ?? {})[0];
              if (node) setActiveNode(node);
              const orchUpd = (p.chunk as Record<string, { scaffold?: { topics?: string[] } }>)
                .orchestrator;
              if (orchUpd?.scaffold?.topics)
                setTopicsExpected(orchUpd.scaffold.topics.length);
              if (typeof p.workersComplete === "number") {
                setWorkersComplete(p.workersComplete);
              }
            }
          } catch {
            /* ignore */
          }
        }
      }
    } finally {
      setStreaming(false);
      setActiveNode(null);
    }
  }, [goal, targetDate, streaming]);

  const onApprove = useCallback(async () => {
    if (!draft) return;
    setApproving(true);
    try {
      const res = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", planId: draft.id }),
      });
      if (!res.ok) {
        setError(`approve failed: HTTP ${res.status}`);
        return;
      }
      // Reload to show the now-approved plan in the list.
      window.location.reload();
    } finally {
      setApproving(false);
    }
  }, [draft]);

  return (
    <div className="space-y-8">
      {!aiEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <strong>AI demo mode</strong> — set{" "}
          <code className="font-mono">ANTHROPIC_API_KEY</code> to enable
          live plan generation.
        </div>
      )}

      {!draft && (
        <section className="space-y-3 rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <h2 className="text-base font-semibold">Generate a new plan</h2>
          <label className="block text-sm font-medium">
            Your goal
            <input
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              placeholder="e.g., Pass the AWS Solutions Architect exam"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              disabled={streaming}
            />
          </label>
          <label className="block text-sm font-medium">
            Target date
            <input
              type="date"
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              disabled={streaming}
            />
          </label>
          <button
            type="button"
            onClick={onGenerate}
            disabled={streaming || !goal.trim() || !targetDate}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {streaming ? "Generating…" : "Generate plan"}
          </button>
          {activeNode && (
            <div className="text-xs text-zinc-500" data-testid="ai-active-node">
              Running: <code>{activeNode}</code>
              {topicsExpected != null && activeNode === "topicWorker" && (
                <> — workers {workersComplete}/{topicsExpected}</>
              )}
            </div>
          )}
        </section>
      )}

      {demoBanner && (
        <div className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <strong>Demo response.</strong> {demoBanner}
        </div>
      )}

      {draft && (
        <section
          className="space-y-4 rounded-md border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-800 dark:bg-emerald-950/40"
          data-testid="plan-draft"
        >
          <h2 className="text-base font-semibold">Draft plan — review</h2>
          {draft.plan.weeks.map((w) => (
            <article
              key={w.week}
              className="rounded-md border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <h3 className="text-sm font-semibold">Week {w.week}</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {w.topicBlocks.map((b, i) => (
                  <li key={i}>
                    <strong>{b.topic}</strong> · {b.estimatedHours}h ·{" "}
                    {b.focus}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <button
            type="button"
            onClick={onApprove}
            disabled={approving}
            className="rounded-md bg-emerald-700 px-4 py-2 text-sm text-white disabled:opacity-50"
            data-testid="plan-approve"
          >
            {approving ? "Saving…" : "Approve plan"}
          </button>
          <button
            type="button"
            onClick={() => setDraft(null)}
            className="ml-2 rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
          >
            Discard
          </button>
        </section>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {existingPlans.length > 0 && (
        <section>
          <h2 className="text-base font-semibold">Your plans</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {existingPlans.map((p) => (
              <li
                key={p.id}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex items-center justify-between">
                  <span>
                    <strong>{p.goal}</strong> — target {p.targetDate}
                  </span>
                  <span className="text-xs text-zinc-500">
                    {p.approvedAt ? "approved" : "pending"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
