"use client";

// app/(app)/chat/client.tsx — Client Component for the chat UI.
//
// Consumes the SSE stream from /api/ai/companion. Renders the
// answer text as it arrives plus a live indicator of which graph
// node is executing (the `updates` stream mode).

import { useCallback, useMemo, useRef, useState } from "react";

type MaterialOption = {
  id: string;
  filename: string;
  collectionId: string | null;
};

export function ChatClient({
  materials,
  aiEnabled,
}: {
  materials: MaterialOption[];
  aiEnabled: boolean;
}) {
  const [materialId, setMaterialId] = useState<string>(
    materials[0]?.id ?? "",
  );
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [citation, setCitation] = useState<{
    materialId: string;
    locator: string;
  } | null>(null);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef<string>(crypto.randomUUID());

  const onSend = useCallback(async () => {
    if (!question.trim() || streaming) return;
    setStreaming(true);
    setAnswerText("");
    setCitation(null);
    setActiveNode("fetchMaterial");
    setDemoBanner(null);
    setError(null);

    try {
      const res = await fetch("/api/ai/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialId: materialId || null,
          question,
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
        // SSE event boundaries: blank line between events.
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
            } else if (payload.mode === "updates") {
              // updates: { nodeName: { ...state }, ... }
              const node = Object.keys(payload.chunk ?? {})[0];
              if (node) {
                setActiveNode(node);
                const update = payload.chunk[node];
                if (update?.answer) {
                  setAnswerText(update.answer.text);
                  setCitation(update.answer.citation);
                }
              }
            } else if (payload.mode === "messages") {
              // messages-tuple: [chunk, metadata] where chunk has .content
              // For structured output the final answer arrives via
              // updates mode; messages-mode chunks here would be tool
              // call internals — we ignore them in this minimal UI.
            }
          } catch {
            // ignore non-JSON keepalives
          }
        }
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setStreaming(false);
      setActiveNode(null);
    }
  }, [materialId, question, streaming]);

  const noMaterials = materials.length === 0;

  return (
    <div className="space-y-6">
      {!aiEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <strong>AI demo mode</strong> — set{" "}
          <code className="font-mono">ANTHROPIC_API_KEY</code> in your
          environment to enable live responses. Asks below will return a
          canned demo reply.
        </div>
      )}

      {noMaterials ? (
        <p className="rounded border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          You have no materials yet — upload one in your library to start.
        </p>
      ) : (
        <div className="space-y-3">
          <label className="block text-sm font-medium">Material</label>
          <select
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            value={materialId}
            onChange={(e) => setMaterialId(e.target.value)}
            disabled={streaming}
          >
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.filename}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-sm font-medium">Your question</label>
        <textarea
          rows={3}
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          placeholder="Ask anything about the selected material…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={streaming || noMaterials}
        />
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onSend}
            disabled={streaming || !question.trim() || noMaterials}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {streaming ? "Thinking…" : "Ask"}
          </button>
          {activeNode && (
            <span className="text-xs text-zinc-500" data-testid="ai-active-node">
              Running: {activeNode}
            </span>
          )}
        </div>
      </div>

      {demoBanner && (
        <div className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <strong>Demo response.</strong> {demoBanner}
        </div>
      )}

      {answerText && (
        <article
          className="rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
          data-testid="ai-companion-answer"
        >
          <p className="whitespace-pre-wrap text-sm">{answerText}</p>
          {citation && (
            <p
              className="mt-3 text-xs text-zinc-500"
              data-testid="ai-companion-citation"
            >
              Citation: <code>{citation.materialId}</code> — {citation.locator}
            </p>
          )}
        </article>
      )}

      {error && (
        <p className="text-sm text-red-600" data-testid="ai-companion-error">
          {error}
        </p>
      )}
    </div>
  );
}
