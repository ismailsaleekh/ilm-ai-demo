# Design: add-ai-plan

## The graph shape

```
       START
         │
         ▼
 ┌───────────────┐
 │ orchestrator  │   (Opus 4.7 — picks topics + week count)
 └───────┬───────┘
         │  Send API — dynamic fan-out (count decided at runtime)
   ┌─────┼─────┐
   ▼     ▼     ▼
 worker worker worker     (Sonnet 4.6 — one per topic, parallel)
   │     │     │
   └─────┴─────┘
         │  (reducer on topicPlans: append-only)
         ▼
 ┌───────────────┐
 │ synthesizer   │   (Opus 4.7 — merges contradictions, sequences weeks)
 └───────┬───────┘
         ▼
        END   (LearningPlan stored as pendingApproval=true)
```

## Three schemas

```typescript
PlanScaffold  = { topics: string[1..8], weeks: 1..12, targetDate }
TopicPlan     = { topic, weekBreakdown: WeekFocus[] }
LearningPlan  = { weeks: { week, topicBlocks: {...}[] }[], generatedAt, pendingApproval }
```

## The `Send` API for parallel fan-out

The orchestrator's outgoing edge is a conditional edge whose function
returns an array of `Send`s — one per topic, with the per-topic
state embedded in each:

```typescript
const spawnWorkers = (state: typeof State.State) => {
  if (!state.scaffold) return [END];
  return state.scaffold.topics.map(
    (topic) => new Send("topicWorker", { ...state, currentTopic: topic })
  );
};
```

LangGraph schedules all workers in parallel in the next super-step.
The `topicPlans` state field MUST have an aggregating reducer
(`(a, b) => [...a, ...b]`) because multiple branches write to it.

## Per-node model picking

- `orchestrator` → Opus 4.7. Deciding which topics matter and how
  many weeks to allocate is genuinely hard reasoning over the
  user's material library. We run it once per plan.
- `topicWorker` → Sonnet 4.6. Generating a topic-specific week
  breakdown is substantial generation but not the hardest
  reasoning. We run this N times in parallel.
- `synthesizer` → Opus 4.7. Merging contradictory topic plans into
  a single coherent four-week plan needs the highest model. We run
  it once.

For a typical plan with 4 topics, this is 1 Opus + 4 Sonnet + 1
Opus = ~2 Opus + 4 Sonnet calls. Costs are bounded.

## The reducer on `topicPlans`

```typescript
topicPlans: Annotation<TopicPlan[]>({
  reducer: (a, b) => [...a, ...b],
  default: () => [],
}),
```

Without this, LangGraph throws on parallel writes. The
`graph-shape-reviewer` sub-agent flags any missing reducer.

## Pending approval (the c5 hook)

The synthesizer sets `pendingApproval: true` on the final
LearningPlan. The route handler persists it to `learning_plans`
with `approved_at = null`. In ai-c5 we add an `awaitApproval` node
with `interrupt()` so the user can review and approve / discard
before persistence. For c4 the row is stored immediately but
clearly marked as pending — the UI shows an Approve button that
flips the flag.
