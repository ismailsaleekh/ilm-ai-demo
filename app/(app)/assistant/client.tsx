"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";

type Decision = {
  intent: "companion" | "quiz" | "plan" | "gap_report" | "unclear";
  confidence: number;
  clarification: string | null;
};

export function AssistantClient({ aiEnabled }: { aiEnabled: boolean }) {
  const [message, setMessage] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [redirectHint, setRedirectHint] = useState<string | null>(null);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef<string>(crypto.randomUUID());

  const onSubmit = useCallback(async () => {
    if (!message.trim() || streaming) return;
    setStreaming(true);
    setDecision(null);
    setRedirectHint(null);
    setDemoBanner(null);
    setError(null);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          conversationId: conversationIdRef.current,
        }),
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
            if (payload.mode === "demo") setDemoBanner(payload.chunk.message);
            else if (payload.mode === "decision") {
              setDecision(payload.chunk.decision);
              setRedirectHint(payload.chunk.redirectHint);
            }
          } catch {
            /* ignore */
          }
        }
      }
    } finally {
      setStreaming(false);
    }
  }, [message, streaming]);

  return (
    <div className="space-y-6">
      {!aiEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <strong>AI demo mode</strong> — set{" "}
          <code className="font-mono">ANTHROPIC_API_KEY</code> to enable
          live routing.
        </div>
      )}

      <div className="space-y-3">
        <label className="block text-sm font-medium">Your message</label>
        <textarea
          rows={3}
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          placeholder="Ask anything — I'll figure out which specialist to send you to."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={streaming}
        />
        <button
          type="button"
          onClick={onSubmit}
          disabled={streaming || !message.trim()}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {streaming ? "Routing…" : "Send"}
        </button>
      </div>

      {demoBanner && (
        <div className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <strong>Demo response.</strong> {demoBanner}
        </div>
      )}

      {decision && (
        <article
          className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
          data-testid="assistant-decision"
        >
          <p className="text-sm">
            <strong>Detected intent:</strong>{" "}
            <code className="font-mono">{decision.intent}</code> ·
            confidence <code>{decision.confidence.toFixed(2)}</code>
          </p>
          {decision.clarification && (
            <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
              <strong>Clarification:</strong> {decision.clarification}
            </p>
          )}
          {redirectHint && (
            <p className="mt-2 text-sm">
              <Link
                href={redirectHint}
                className="text-blue-600 underline dark:text-blue-400"
              >
                Continue to {redirectHint}
              </Link>
            </p>
          )}
        </article>
      )}

      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}
    </div>
  );
}
