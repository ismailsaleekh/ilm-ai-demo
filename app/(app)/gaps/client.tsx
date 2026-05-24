"use client";

import { useCallback, useState } from "react";
import type { GapReport } from "@/lib/ai/schemas/gap-detection.schemas";

type RecentStruggle = {
  id: string;
  concept: string;
  attempts: number;
  correctRate: number;
  recordedAt: string;
  insight: string;
};

export function GapsClient({
  aiEnabled,
  recentStruggles,
}: {
  aiEnabled: boolean;
  recentStruggles: RecentStruggle[];
}) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<GapReport | null>(null);
  const [paused, setPaused] = useState<{ threadId: string } | null>(null);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onGenerate = useCallback(async () => {
    setRunning(true);
    setReport(null);
    setPaused(null);
    setDemoBanner(null);
    setError(null);
    try {
      const res = await fetch("/api/ai/gaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const payload = await res.json();
      if (payload.demoMode) {
        setDemoBanner(payload.message);
        return;
      }
      if (payload.paused) {
        const interruptVal = payload.interrupt?.value ?? payload.interrupt;
        setReport(interruptVal?.report ?? null);
        setPaused({ threadId: payload.threadId });
      } else {
        setReport(payload.report);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  }, []);

  const onDecide = useCallback(
    async (decision: "approve" | "discard") => {
      if (!paused) return;
      setRunning(true);
      try {
        const res = await fetch("/api/ai/gaps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "resume",
            threadId: paused.threadId,
            decision,
          }),
        });
        const payload = await res.json();
        setReport(payload.report);
        setPaused(null);
        if (decision === "approve") {
          // Reload so the "Recent struggles" list updates with the
          // newly-persisted rows.
          window.location.reload();
        }
      } finally {
        setRunning(false);
      }
    },
    [paused],
  );

  return (
    <div className="space-y-8">
      {!aiEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <strong>AI demo mode</strong> — set{" "}
          <code className="font-mono">ANTHROPIC_API_KEY</code> to enable
          live gap detection.
        </div>
      )}

      <section className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-base font-semibold">Generate a new gap report</h2>
        <button
          type="button"
          onClick={onGenerate}
          disabled={running}
          className="mt-3 rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {running ? "Running…" : "Generate gap report"}
        </button>
      </section>

      {demoBanner && (
        <div className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <strong>Demo response.</strong> {demoBanner}
        </div>
      )}

      {report && (
        <section
          className={`rounded-md border p-4 ${
            paused
              ? "border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/40"
              : "border-emerald-200 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/40"
          }`}
          data-testid="gap-report"
        >
          <h2 className="text-base font-semibold">
            {paused ? "Draft gap report — awaiting your approval" : "Gap report"}
          </h2>
          <p className="mt-2 text-sm">
            Window: {report.windowStart} → {report.windowEnd} ·{" "}
            {report.totalQuizzes} quizzes · overall{" "}
            {(report.overallCorrectRate * 100).toFixed(0)}%
          </p>
          <p className="mt-2 text-sm italic">{report.encouragement}</p>
          {report.struggles.length > 0 ? (
            <ul className="mt-3 space-y-3 text-sm">
              {report.struggles.map((s) => (
                <li
                  key={s.concept}
                  className="rounded-md border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <p>
                    <strong>{s.concept}</strong> · {s.attempts} attempts ·{" "}
                    {(s.correctRate * 100).toFixed(0)}% correct
                  </p>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                    {s.insight}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Review: {s.reviewSuggestion}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm">
              No specific concept struggles detected in this window — keep
              going.
            </p>
          )}
          {paused && (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => onDecide("approve")}
                disabled={running}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm text-white disabled:opacity-50"
                data-testid="gap-approve"
              >
                {running ? "Saving…" : "Approve & save"}
              </button>
              <button
                type="button"
                onClick={() => onDecide("discard")}
                disabled={running}
                className="rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
                data-testid="gap-discard"
              >
                Discard
              </button>
            </div>
          )}
        </section>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {recentStruggles.length > 0 && (
        <section>
          <h2 className="text-base font-semibold">Recent struggles</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {recentStruggles.map((s) => (
              <li
                key={s.id}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex items-baseline justify-between">
                  <strong>{s.concept}</strong>
                  <span className="text-xs text-zinc-500">
                    {(s.correctRate * 100).toFixed(0)}% over {s.attempts}{" "}
                    attempts
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {s.insight}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
