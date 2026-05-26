"use client";

// The upload panel: a file picker and a paste-text form.
//
// File upload flow (presigned POST — never PUT):
//   1. POST /api/uploads/presign  → receive the S3 `url` + `fields`.
//   2. POST the file directly to S3 with those fields (the app server never
//      proxies the bytes).
//   3. Call `finalizeUpload` — the server fetches the object and magic-byte
//      validates it before persisting the material.

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { savePastedText, finalizeUpload, type ActionState } from "./actions";

const ACCEPT =
  "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,.pdf,.docx,.txt";

export function UploadPanel({ collectionId }: { collectionId?: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const [textState, textAction, textPending] = useActionState(
    savePastedText,
    undefined as ActionState,
  );

  // The dark button opens the OS file dialog when nothing is selected yet;
  // selecting a file then auto-uploads (onChange → handleFileUpload). This
  // matches what people expect from an "Upload file" button.
  function onUploadButtonClick() {
    if (busy) return;
    fileRef.current?.click();
  }

  async function handleFileUpload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    setFileMsg(null);
    setFileErr(null);
    try {
      // 1. Ask the server for a presigned POST.
      const presignRes = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          collectionId,
        }),
      });
      if (!presignRes.ok) {
        const body = (await presignRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? "Could not start the upload.");
      }
      const presign = (await presignRes.json()) as {
        materialId: string;
        key: string;
        url: string;
        fields: Record<string, string>;
        filename: string;
        collectionId: string | null;
      };

      // 2. Upload the file directly to S3 with the policy fields.
      const form = new FormData();
      for (const [k, v] of Object.entries(presign.fields)) form.append(k, v);
      form.append("Content-Type", file.type);
      form.append("file", file);
      const s3Res = await fetch(presign.url, { method: "POST", body: form });
      if (!s3Res.ok) {
        throw new Error("Storage rejected the upload (size or type).");
      }

      // 3. Finalize — server magic-byte validates and persists the material.
      const result = await finalizeUpload({
        materialId: presign.materialId,
        key: presign.key,
        filename: presign.filename,
        collectionId: presign.collectionId,
      });
      if (result?.status === "error") throw new Error(result.message);

      setFileMsg("Material uploaded.");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setFileErr(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Add a material"
      className="flex flex-col gap-6 rounded-lg border border-slate-200 p-4"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Upload a file</h2>
        <p className="text-xs text-slate-500">
          PDF, Word (.docx), or plain text. Up to 25 MB.
        </p>
        <input
          ref={fileRef}
          type="file"
          aria-label="Choose file"
          accept={ACCEPT}
          className="sr-only"
          onChange={handleFileUpload}
        />
        <button
          type="button"
          onClick={onUploadButtonClick}
          disabled={busy}
          className="self-start rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? "Uploading…" : "Choose & upload file"}
        </button>
        {fileErr ? (
          <p role="alert" className="text-sm text-red-600">
            {fileErr}
          </p>
        ) : null}
        {fileMsg ? (
          <p role="status" className="text-sm text-green-700">
            {fileMsg}
          </p>
        ) : null}
      </div>

      <form action={textAction} className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Paste text</h2>
        {collectionId ? (
          <input type="hidden" name="collectionId" value={collectionId} />
        ) : null}
        <label className="flex flex-col gap-1 text-xs font-medium">
          Title
          <input
            name="filename"
            type="text"
            required
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Content
          <textarea
            name="content"
            rows={4}
            required
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={textPending}
          className="self-start rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {textPending ? "Saving…" : "Save text"}
        </button>
        {textState?.status === "error" ? (
          <p role="alert" className="text-sm text-red-600">
            {textState.message}
          </p>
        ) : null}
        {textState?.status === "ok" ? (
          <p role="status" className="text-sm text-green-700">
            {textState.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
