// The quiz orchestration graph (ai-c2).
//
// Pattern: SEQUENTIAL MULTI-AGENT PIPELINE — three roles, three
// schema boundaries, two compiled graphs sharing one State (because
// the user's pick is *between* the phases).
//
//   PHASE 1 — quizQuestionGraph:
//     START ──> generator ──> END
//
//   PHASE 2 — quizAnswerGraph:
//     START ──> grader ──> explainer ──> END
//
// Per-node models:
//   - generator   → Sonnet 4.6  (createModel("generation"))
//   - grader      → NONE         (deterministic integer comparison)
//   - explainer   → Sonnet 4.6  (createModel("generation"))

import {
  Annotation,
  MessagesAnnotation,
  StateGraph,
  START,
  END,
} from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { materials } from "@/lib/db/schema";
import { createModel } from "@/lib/ai/models";
import { getCheckpointer } from "@/lib/ai/checkpointer";
import { cacheable } from "@/lib/ai/prompts/shared.prompt";
import { QUIZ_GENERATOR_PROMPT } from "@/lib/ai/prompts/quiz-generator.prompt";
import { QUIZ_EXPLAINER_PROMPT } from "@/lib/ai/prompts/quiz-explainer.prompt";
import {
  QuizQuestion,
  GradeResult,
  Explanation,
  type QuizQuestion as QuizQuestionType,
  type GradeResult as GradeResultType,
  type Explanation as ExplanationType,
} from "@/lib/ai/schemas/quiz.schemas";

// Shared state. Each graph reads the fields it needs and writes the
// ones it produces. Fields not touched by a node carry through
// unchanged (LangGraph default last-write-wins; no parallel writes
// here so no reducer needed).
const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>(),
  materialId: Annotation<string>(),
  /** The question id (= the quiz_sessions row's id). */
  questionId: Annotation<string | null>(),
  /** The generated question. */
  question: Annotation<QuizQuestionType | null>(),
  /** The learner's pick. Set between phases by the route handler. */
  studentAnswerIndex: Annotation<number | null>(),
  /** The deterministic grade. */
  grade: Annotation<GradeResultType | null>(),
  /** The final explanation. */
  explanation: Annotation<ExplanationType | null>(),
});
export type QuizState = typeof State.State;

// ───────────────────────────────────────────────────────────────
// PHASE 1 — generator
// ───────────────────────────────────────────────────────────────

const generator = async (state: typeof State.State) => {
  const [row] = await db
    .select({ extractedText: materials.extractedText })
    .from(materials)
    .where(
      and(
        eq(materials.id, state.materialId),
        eq(materials.userId, state.userId),
      ),
    );
  if (!row?.extractedText) {
    // Honest gate — return a placeholder question that's clearly
    // marked as such. The route handler detects this and returns
    // a 422 to the UI instead of persisting it.
    return {
      question: null,
    };
  }
  const model = createModel("generation").withStructuredOutput(QuizQuestion);
  const question = await model.invoke([
    new SystemMessage({
      content: [cacheable(QUIZ_GENERATOR_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Material id: ${state.materialId}\n\n` +
        `--- BEGIN MATERIAL CONTENT ---\n` +
        `${row.extractedText}\n` +
        `--- END MATERIAL CONTENT ---\n\n` +
        `Generate ONE quiz question grounded in this material. ` +
        `Ground the citation's materialId at "${state.materialId}".`,
    ),
  ]);
  return { question };
};

export const quizQuestionGraph = new StateGraph(State)
  .addNode("generator", generator)
  .addEdge(START, "generator")
  .addEdge("generator", END)
  .compile({ checkpointer: getCheckpointer() });

// ───────────────────────────────────────────────────────────────
// PHASE 2 — grader → explainer
// ───────────────────────────────────────────────────────────────

const grader = async (state: typeof State.State) => {
  // Deterministic. No LLM. No tokens.
  if (
    state.studentAnswerIndex == null ||
    !state.question ||
    !state.questionId
  ) {
    return { grade: null };
  }
  const isCorrect = state.studentAnswerIndex === state.question.correctIndex;
  return {
    grade: {
      questionId: state.questionId,
      studentAnswerIndex: state.studentAnswerIndex,
      isCorrect,
      partialCredit: isCorrect ? 1 : 0,
    } satisfies GradeResultType,
  };
};

const explainer = async (state: typeof State.State) => {
  if (!state.question || state.grade == null) {
    return { explanation: null };
  }
  const model = createModel("generation").withStructuredOutput(Explanation);
  const explanation = await model.invoke([
    new SystemMessage({
      content: [cacheable(QUIZ_EXPLAINER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Question: ${JSON.stringify(state.question, null, 2)}\n\n` +
        `The learner picked choice index ${state.grade.studentAnswerIndex}.\n` +
        `The correct choice index is ${state.question.correctIndex}.\n` +
        `isCorrect = ${state.grade.isCorrect}.\n\n` +
        `Produce an Explanation per the schema. The whyOthersWrong ` +
        `array MUST have exactly 3 entries, in choice-order, ` +
        `skipping the correct choice.`,
    ),
  ]);
  return { explanation };
};

export const quizAnswerGraph = new StateGraph(State)
  .addNode("grader", grader)
  .addNode("explainer", explainer)
  .addEdge(START, "grader")
  .addEdge("grader", "explainer")
  .addEdge("explainer", END)
  .compile({ checkpointer: getCheckpointer() });
