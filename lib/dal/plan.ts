// Data Access Layer — learning plans (ai-c4).
//
// userId-scoped. Cross-user requests resolve to null (404-equivalent).

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { learningPlans } from "@/lib/db/schema";
import type { LearningPlan } from "@/lib/ai/schemas/plan.schemas";

export type LearningPlanView = {
  id: string;
  goal: string;
  targetDate: string;
  plan: LearningPlan;
  approvedAt: Date | null;
  createdAt: Date;
};

export async function createLearningPlan(
  userId: string,
  goal: string,
  targetDate: string,
  plan: LearningPlan,
): Promise<LearningPlanView> {
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(learningPlans)
    .values({
      id,
      userId,
      goal,
      targetDate,
      plan: JSON.stringify(plan),
    })
    .returning();
  return {
    id: row.id,
    goal: row.goal,
    targetDate: row.targetDate,
    plan,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
  };
}

export async function approveLearningPlan(
  userId: string,
  planId: string,
): Promise<LearningPlanView | null> {
  const [row] = await db
    .update(learningPlans)
    .set({ approvedAt: new Date() })
    .where(and(eq(learningPlans.id, planId), eq(learningPlans.userId, userId)))
    .returning();
  if (!row) return null;
  return {
    id: row.id,
    goal: row.goal,
    targetDate: row.targetDate,
    plan: JSON.parse(row.plan) as LearningPlan,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
  };
}

export async function getLearningPlan(
  userId: string,
  planId: string,
): Promise<LearningPlanView | null> {
  if (!userId || !planId) return null;
  const [row] = await db
    .select()
    .from(learningPlans)
    .where(and(eq(learningPlans.id, planId), eq(learningPlans.userId, userId)));
  if (!row) return null;
  return {
    id: row.id,
    goal: row.goal,
    targetDate: row.targetDate,
    plan: JSON.parse(row.plan) as LearningPlan,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
  };
}

export async function listLearningPlans(
  userId: string,
  options: { limit?: number } = {},
): Promise<LearningPlanView[]> {
  if (!userId) return [];
  const limit = options.limit ?? 20;
  const rows = await db
    .select()
    .from(learningPlans)
    .where(eq(learningPlans.userId, userId))
    .orderBy(desc(learningPlans.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    goal: row.goal,
    targetDate: row.targetDate,
    plan: JSON.parse(row.plan) as LearningPlan,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
  }));
}
