import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AI_ENABLED } from "@/lib/ai/config";
import { AssistantClient } from "./client";

export default async function AssistantPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Assistant</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          One chat box. The router classifies what you want and dispatches
          to the right specialist — companion, quiz, plan, or gap report.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Pattern: router (Haiku 4.5 classifier with confidence-gated
          dispatch).
        </p>
      </header>
      <AssistantClient aiEnabled={AI_ENABLED} />
    </div>
  );
}
