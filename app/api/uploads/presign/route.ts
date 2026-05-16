// POST /api/uploads/presign
//
// Issues a presigned POST for a material upload. The browser calls this,
// receives the S3 POST `url` + `fields`, uploads the file directly to S3, and
// then calls the `finalizeUpload` server action to run magic-byte validation
// and persist the material.
//
// Security posture:
//   - The user is resolved from the Auth.js session — never from the body.
//   - The requested MIME type is checked against the allowlist (still
//     magic-byte verified after the upload).
//   - The object key is a server-minted UUID; the filename in the body is
//     metadata only and never reaches the key.
//   - The presigned POST policy caps the upload at 25 MB and pins the
//     Content-Type — S3 enforces both server-side.
//   - The free-tier material cap (F3) is enforced here: a Free user already
//     at the cap is refused a presigned POST before any upload begins. The
//     `finalizeUpload` server action re-checks, closing a presign-then-
//     finalize race.

import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { sessionUserFromSession } from "@/lib/dal/sessions";
import { getCollection } from "@/lib/dal/collections";
import { getActiveTier, countMaterials } from "@/lib/dal/subscription";
import { FREE_TIER_MATERIAL_CAP } from "@/lib/stripe/products";
import { prepareUpload } from "@/lib/storage/presign";
import { presignRequestSchema } from "@/lib/storage/schemas";

// The handler is wrapped with the Auth.js `auth()` helper so the session is
// resolved INSIDE the request scope and exposed on `req.auth`. Calling the
// standalone `auth()` inside a Route Handler under Next.js 16 throws
// `headers() was called outside a request scope`.
export const POST = auth(async (request): Promise<NextResponse> => {
  // userId comes from the session — the request body never supplies an id.
  const sessionUser = sessionUserFromSession(request.auth);
  if (!sessionUser) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = presignRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }
  const { filename, contentType, collectionId } = parsed.data;

  // Free-tier cap (F3): a Free user already holding the maximum number of
  // materials is refused before a presigned POST is issued. Premium is
  // unlimited. `finalizeUpload` re-checks, closing the presign→finalize race.
  if ((await getActiveTier(sessionUser.id)) === "free") {
    const count = await countMaterials(sessionUser.id);
    if (count >= FREE_TIER_MATERIAL_CAP) {
      return NextResponse.json(
        {
          error: `Free plan is limited to ${FREE_TIER_MATERIAL_CAP} materials. Upgrade to Premium for unlimited uploads.`,
        },
        { status: 402 },
      );
    }
  }

  // If a target collection was given, it MUST be owned by the session user.
  // A cross-user collectionId resolves to null → 404, never leaking existence.
  if (collectionId) {
    const collection = await getCollection(sessionUser.id, collectionId);
    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found." },
        { status: 404 },
      );
    }
  }

  const upload = await prepareUpload(sessionUser.id, contentType);

  return NextResponse.json({
    materialId: upload.materialId,
    key: upload.key,
    url: upload.url,
    fields: upload.fields,
    // Echoed back so the client can pass them to `finalizeUpload`.
    filename,
    contentType,
    collectionId: collectionId ?? null,
  });
});
