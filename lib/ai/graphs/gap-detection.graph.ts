// The knowledge-gap-detection graph (ai-c5).
//
// Pattern: ORCHESTRATOR-WORKER with PARALLEL FAN-OUT (Send) +
//          HITL GATE via interrupt().
//
//   START
//     │
//     ▼
//   loadHistory             (DAL read — no LLM)
//     │
//     ▼
//   orchestrator            (Opus 4.7 — picks K concepts)
//     │ Send × K
//   conceptWorker × K        (Sonnet 4.6 — analyse in parallel)
//     │
//     ▼
//   synthesizer             (Opus 4.7 — writes GapReport)
//     │
//     ▼
//   awaitApproval           (interrupt() — graph PAUSES)
//     │  resume: "approve" | "discard"
//     ▼
//   commit                  (persists if approved, else noop)
//     │
//     ▼
//    END
//
// Idempotency: every node BEFORE awaitApproval is side-effect-free
// because on resume the node containing interrupt() re-runs from
// the top. concept_struggles persistence happens in `commit`
// AFTER the interrupt — the right side of the gate.

import {
  Annotation,
  Command,
  MessagesAnnotation,
  Send,
  StateGraph,
  START,
  END,
  interrupt,
} from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { z } from "zod";
import { createModel } from "@/lib/ai/models";
import { getCheckpointer } from "@/lib/ai/checkpointer";
import { cacheable } from "@/lib/ai/prompts/shared.prompt";
import { GAP_ORCHESTRATOR_PROMPT } from "@/lib/ai/prompts/gap-orchestrator.prompt";
import { GAP_WORKER_PROMPT } from "@/lib/ai/prompts/gap-worker.prompt";
import { GAP_SYNTHESIZER_PROMPT } from "@/lib/ai/prompts/gap-synthesizer.prompt";
import {
  ConceptStruggle,
  GapReport,
  type ConceptStruggle as ConceptStruggleType,
  type GapReport as GapReportType,
} from "@/lib/ai/schemas/gap-detection.schemas";
import { listQuizAnswers, getQuizSession } from "@/lib/dal/quiz";
import { recordConceptStruggles } from "@/lib/dal/gap";

/** Shape of a single quiz history row consumed by the orchestrator. */
type QuizHistoryEntry = {
  sessionId: string;
  isCorrect: boolean;
  concept: string;
  question: string;
  studentAnswerIndex: number;
  correctIndex: number;
  citation: { materialId: string; locator: string };
};

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>(),
  history: Annotation<QuizHistoryEntry[]>({
    reducer: (a, b) => (b.length > 0 ? b : a),
    default: () => [],
  }),
  /** Concepts the orchestrator chose to dig into. Each spawns a worker. */
  chosenConcepts: Annotation<
    Array<{ concept: string; evidenceQuestionIds: string[] }>
  >({
    reducer: (a, b) => (b.length > 0 ? b : a),
    default: () => [],
  }),
  /** Set per-worker via Send. */
  currentConcept: Annotation<{
    concept: string;
    evidenceQuestionIds: string[];
  } | null>(),
  /** Aggregated concurrently from workers — explicit reducer required. */
  struggles: Annotation<ConceptStruggleType[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  /** The synthesizer's final report (before approval). */
  draftReport: Annotation<GapReportType | null>(),
  /** Set after interrupt() resumes. */
  approved: Annotation<boolean | null>(),
});
export type GapDetectionState = typeof State.State;

// ─── loadHistory ────────────────────────────────────────────────

const loadHistory = async (state: typeof State.State) => {
  const answers = await listQuizAnswers(state.userId, { limit: 30 });
  const enriched: QuizHistoryEntry[] = [];
  for (const a of answers) {
    const sess = await getQuizSession(state.userId, a.sessionId);
    if (!sess) continue;
    enriched.push({
      sessionId: a.sessionId,
      isCorrect: a.isCorrect,
      concept: sess.question.concept,
      question: sess.question.question,
      studentAnswerIndex: a.studentAnswerIndex,
      correctIndex: sess.question.correctIndex,
      citation: sess.question.citation,
    });
  }
  return { history: enriched };
};

// ─── orchestrator ───────────────────────────────────────────────

// Schema for the orchestrator's intermediate output (an array of
// { concept, evidenceQuestionIds }).
const OrchestratorChoice = z.object({
  chosen: z
    .array(
      z.object({
        concept: z.string().min(2),
        evidenceQuestionIds: z.array(z.string()).min(1),
      }),
    )
    .max(8),
});

// budget-guard: 4000
const orchestrator = async (state: typeof State.State) => {
  if (state.history.length === 0) {
    return { chosenConcepts: [] };
  }
  const model = createModel("reasoning").withStructuredOutput(
    OrchestratorChoice,
  );
  const chosen = await model.invoke([
    new SystemMessage({
      content: [cacheable(GAP_ORCHESTRATOR_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Quiz history (${state.history.length} entries):\n` +
        JSON.stringify(state.history, null, 2) +
        `\n\nProduce { chosen: [{ concept, evidenceQuestionIds }] } ` +
        `with up to 8 entries.`,
    ),
  ]);
  return { chosenConcepts: chosen.chosen };
};

// ─── parallel fan-out ───────────────────────────────────────────

const spawnWorkers = (state: typeof State.State) => {
  if (state.chosenConcepts.length === 0) return ["synthesizer"];
  return state.chosenConcepts.map(
    (c) =>
      new Send("conceptWorker", {
        ...state,
        currentConcept: c,
      } satisfies typeof State.State),
  );
};

// ─── conceptWorker ──────────────────────────────────────────────

const conceptWorker = async (state: typeof State.State) => {
  if (!state.currentConcept) return { struggles: [] };
  const evidence = state.history.filter((h) =>
    state.currentConcept!.evidenceQuestionIds.includes(h.sessionId),
  );
  const model = createModel("generation").withStructuredOutput(ConceptStruggle);
  const struggle = await model.invoke([
    new SystemMessage({
      content: [cacheable(GAP_WORKER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Concept: "${state.currentConcept.concept}"\n\n` +
        `Evidence (${evidence.length} answers):\n${JSON.stringify(evidence, null, 2)}\n\n` +
        `Produce a ConceptStruggle for this concept.`,
    ),
  ]);
  return { struggles: [struggle] };
};

// ─── synthesizer ────────────────────────────────────────────────

// budget-guard: 6000
const synthesizer = async (state: typeof State.State) => {
  const totalQuizzes = state.history.length;
  const correctCount = state.history.filter((h) => h.isCorrect).length;
  const overallCorrectRate =
    totalQuizzes > 0 ? correctCount / totalQuizzes : 0;
  // Window dates — derive from history if available; otherwise use now.
  const windowEnd = new Date().toISOString().slice(0, 10);
  const windowStart = new Date(
    Date.now() - 30 * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  if (state.history.length === 0) {
    // Nothing to synthesise. Return a friendly empty report.
    return {
      draftReport: {
        windowStart,
        windowEnd,
        totalQuizzes: 0,
        overallCorrectRate: 0,
        struggles: [],
        encouragement:
          "No quizzes in the past month yet. Start one from /quiz and " +
          "this report will populate.",
      } satisfies GapReportType,
    };
  }

  const model = createModel("reasoning").withStructuredOutput(GapReport);
  const report = await model.invoke([
    new SystemMessage({
      content: [cacheable(GAP_SYNTHESIZER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Window: ${windowStart} → ${windowEnd}\n` +
        `totalQuizzes: ${totalQuizzes}\n` +
        `overallCorrectRate: ${overallCorrectRate.toFixed(3)}\n\n` +
        `Struggles from workers (${state.struggles.length}):\n` +
        JSON.stringify(state.struggles, null, 2) +
        `\n\nProduce a GapReport.`,
    ),
  ]);
  return { draftReport: report };
};

// ─── awaitApproval (HITL via interrupt()) ───────────────────────

const awaitApproval = async (state: typeof State.State) => {
  // Anything before interrupt() re-runs on resume — keep it pure.
  const decision = interrupt({
    type: "gap_report_approval",
    report: state.draftReport,
    question: "Save this gap report?",
  });
  return { approved: decision === "approve" };
};

// ─── commit ─────────────────────────────────────────────────────

const commit = async (state: typeof State.State) => {
  if (!state.approved || !state.draftReport) {
    return {};
  }
  await recordConceptStruggles(state.userId, state.draftReport.struggles);
  return {};
};

export const gapDetectionGraph = new StateGraph(State)
  .addNode("loadHistory", loadHistory)
  .addNode("orchestrator", orchestrator)
  .addNode("conceptWorker", conceptWorker)
  .addNode("synthesizer", synthesizer)
  .addNode("awaitApproval", awaitApproval)
  .addNode("commit", commit)
  .addEdge(START, "loadHistory")
  .addEdge("loadHistory", "orchestrator")
  .addConditionalEdges("orchestrator", spawnWorkers, [
    "conceptWorker",
    "synthesizer",
  ])
  .addEdge("conceptWorker", "synthesizer")
  .addEdge("synthesizer", "awaitApproval")
  .addEdge("awaitApproval", "commit")
  .addEdge("commit", END)
  .compile({ checkpointer: getCheckpointer() });

// Re-export for use in the route handler.
export { Command };
