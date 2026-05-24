"use client";

// app/(app)/quiz/client.tsx — Client Component for the quiz UI.
//
// Two phases, mirrored from the route handler:
//   1) generate — POST { action: "generate", materialId } → SSE
//      → on `persisted` chunk: store sessionId + question
//   2) answer — POST { action: "answer", sessionId, studentAnswerIndex }
//      → SSE; on completion: render grade + explanation

import { useCallback, useRef, useState } from "react";
import type {
  QuizQuestion,
  Explanation,
  GradeResult,
} from "@/lib/ai/schemas/quiz.schemas";

type Material = { id: string; filename: string };

export function QuizClient({
  materials,
  aiEnabled,
}: {
  materials: Material[];
  aiEnabled: boolean;
}) {
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? "");
  const [question, setQuestion] = useState<QuizQuestion | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef<string>(crypto.randomUUID());

  const consumeSSE = useCallback(
    async (body: Record<string, unknown>) => {
      setError(null);
      setDemoBanner(null);
      setStreaming(true);
      try {
        const res = await fetch("/api/ai/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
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
              const payload = JSON.parse(data);
              if (payload.mode === "demo") {
                setDemoBanner(payload.chunk.message);
              } else if (payload.mode === "persisted") {
                setSessionId(payload.chunk.sessionId);
                setQuestion(payload.chunk.question);
              } else if (payload.mode === "updates") {
                const node = Object.keys(payload.chunk ?? {})[0];
                if (node) {
                  setActiveNode(node);
                  const update = payload.chunk[node];
                  if (update?.grade) setGrade(update.grade);
                  if (update?.explanation) setExplanation(update.explanation);
                }
              }
            } catch {
              /* ignore non-JSON keepalives */
            }
          }
        }
      } finally {
        setStreaming(false);
        setActiveNode(null);
      }
    },
    [],
  );

  const onGenerate = useCallback(() => {
    setQuestion(null);
    setSessionId(null);
    setPicked(null);
    setGrade(null);
    setExplanation(null);
    void conversationIdRef;
    void consumeSSE({ action: "generate", materialId });
  }, [materialId, consumeSSE]);

  const onAnswer = useCallback(
    (idx: number) => {
      if (!sessionId) return;
      setPicked(idx);
      void consumeSSE({
        action: "answer",
        sessionId,
        studentAnswerIndex: idx,
      });
    },
    [sessionId, consumeSSE],
  );

  return (
    <div className="space-y-6">
      {!aiEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <strong>AI demo mode</strong> — set{" "}
          <code className="font-mono">ANTHROPIC_API_KEY</code> in your
          environment to enable live quiz generation.
        </div>
      )}

      {!question && (
        <div className="space-y-3">
          <label className="block text-sm font-medium">Material</label>
          <select
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            value={materialId}
            onChange={(e) => setMaterialId(e.target.value)}
            disabled={streaming || materials.length === 0}
          >
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.filename}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onGenerate}
            disabled={streaming || !materialId}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {streaming ? "Generating…" : "Start quiz"}
          </button>
          {activeNode && (
            <span className="ml-3 text-xs text-zinc-500" data-testid="ai-active-node">
              Running: {activeNode}
            </span>
          )}
        </div>
      )}

      {demoBanner && (
        <div className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <strong>Demo response.</strong> {demoBanner}
        </div>
      )}

      {question && (
        <article
          className="space-y-4 rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
          data-testid="quiz-question"
        >
          <p className="text-sm font-medium">{question.question}</p>
          <p className="text-xs text-zinc-500">
            Concept: {question.concept} · Cited: {question.citation.locator}
          </p>
          <ul className="space-y-2">
            {question.choices.map((c, i) => {
              const isCorrect = grade?.isCorrect && picked === i;
              const isPickedWrong = !grade?.isCorrect && picked === i;
              const isAnswerKey =
                grade != null && question.correctIndex === i;
              const cls = isCorrect
                ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950"
                : isPickedWrong
                  ? "border-red-400 bg-red-50 dark:bg-red-950"
                  : isAnswerKey
                    ? "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/50"
                    : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={picked != null || streaming}
                    onClick={() => onAnswer(i)}
                    className={`w-full rounded-md border px-3 py-2 text-left text-sm ${cls}`}
                  >
                    <span className="mr-2 font-mono text-xs">
                      {String.fromCharCode(65 + i)}.
                    </span>
                    {c}
                  </button>
                </li>
              );
            })}
          </ul>
          {explanation && (
            <div
              className="space-y-2 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800"
              data-testid="quiz-explanation"
            >
              <p>
                <strong>Why correct:</strong> {explanation.whyCorrect}
              </p>
              <p>
                <strong>Why others are wrong:</strong>
              </p>
              <ul className="list-disc pl-6">
                {explanation.whyOthersWrong.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              <p>
                <strong>Review:</strong> {explanation.reviewSuggestion}
              </p>
              <button
                type="button"
                onClick={onGenerate}
                className="mt-2 rounded-md border border-zinc-300 px-3 py-1.5 text-xs dark:border-zinc-700"
              >
                Next question
              </button>
            </div>
          )}
        </article>
      )}

      {error && (
        <p className="text-sm text-red-600" data-testid="quiz-error">
          {error}
        </p>
      )}
    </div>
  );
}
