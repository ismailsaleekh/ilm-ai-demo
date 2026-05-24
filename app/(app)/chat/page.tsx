// app/(app)/chat/page.tsx — Server Component for /chat.
//
// Loads the user's materials (DAL-scoped) and hands them to the
// client. The chat session itself is fully client-side because it
// streams the SSE response from /api/ai/companion.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { listMaterials } from "@/lib/dal/materials";
import { AI_ENABLED } from "@/lib/ai/config";
import { ChatClient } from "./client";

export default async function ChatPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  const ms = await listMaterials(userId);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Learning companion</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Pick one of your materials, then ask a question. Every answer is
          grounded in your material and cites the section it was based on.
        </p>
      </header>

      <ChatClient
        materials={ms.map((m) => ({
          id: m.id,
          filename: m.filename,
          collectionId: m.collectionId,
        }))}
        aiEnabled={AI_ENABLED}
      />
    </div>
  );
}
