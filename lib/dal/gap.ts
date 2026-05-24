// Data Access Layer — gap-detection (ai-c5).
//
// userId-scoped. Cross-user reads return empty arrays.

import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { conceptStruggles } from "@/lib/db/schema";
import type { ConceptStruggle } from "@/lib/ai/schemas/gap-detection.schemas";

export type ConceptStruggleView = {
  id: string;
  concept: string;
  attempts: number;
  correctRate: number;
  detail: ConceptStruggle;
  recordedAt: Date;
};

/**
 * Persist a batch of ConceptStruggle rows from an approved GapReport.
 * Called from the `commit` node AFTER the interrupt() approval.
 */
export async function recordConceptStruggles(
  userId: string,
  struggles: ConceptStruggle[],
): Promise<void> {
  if (struggles.length === 0) return;
  await db.insert(conceptStruggles).values(
    struggles.map((s) => ({
      userId,
      concept: s.concept,
      attempts: s.attempts,
      correctRate: Math.round(s.correctRate * 100),
      detail: JSON.stringify(s),
    })),
  );
}

export async function listRecentConceptStruggles(
  userId: string,
  options: { limit?: number } = {},
): Promise<ConceptStruggleView[]> {
  if (!userId) return [];
  const limit = options.limit ?? 30;
  const rows = await db
    .select()
    .from(conceptStruggles)
    .where(eq(conceptStruggles.userId, userId))
    .orderBy(desc(conceptStruggles.recordedAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    concept: row.concept,
    attempts: row.attempts,
    correctRate: row.correctRate / 100,
    detail: JSON.parse(row.detail) as ConceptStruggle,
    recordedAt: row.recordedAt,
  }));
}
