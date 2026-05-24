// app/(app)/quiz/page.tsx — Server Component for /quiz.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { listMaterials } from "@/lib/dal/materials";
import { AI_ENABLED } from "@/lib/ai/config";
import { QuizClient } from "./client";

export default async function QuizPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const ms = await listMaterials(userId);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Quiz</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Pick a material. The quiz generator drafts a multiple-choice
          question; pick your answer; the explainer writes back why each
          choice is right or wrong, with a citation to the material.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Pattern: sequential multi-agent (generator → grader → explainer).
        </p>
      </header>

      <QuizClient
        materials={ms.map((m) => ({ id: m.id, filename: m.filename }))}
        aiEnabled={AI_ENABLED}
      />
    </div>
  );
}
