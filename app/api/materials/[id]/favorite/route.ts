// POST /api/materials/[id]/favorite — toggle the favorite flag on a material.
//
// Security posture:
//   - The user is resolved from the Auth.js session — never from the body or
//     any client-supplied id.
//   - The material id is the route parameter, but ownership is enforced in
//     the DAL: `toggleFavorite` scopes the UPDATE by `WHERE id = ? AND
//     user_id = ?`, so a non-owner's request matches no row.
//   - A cross-user or unknown id therefore yields `null`, which this route
//     turns into a 404 — never a 403 — so the material's existence is not
//     leaked.
//
// The library list calls this route when the user clicks the star button.

import { NextResponse } from "next/server";

import { getSessionUser } from "@/lib/dal/sessions";
import { toggleFavorite } from "@/lib/dal/materials";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  // userId comes from the session — the request never supplies an id.
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { id } = await params;

  // Owner-scoped in the DAL: a material owned by another user (or one that
  // does not exist) matches no row and resolves to null → 404, never 403.
  const material = await toggleFavorite(sessionUser.id, id);
  if (!material) {
    return NextResponse.json({ error: "Material not found." }, { status: 404 });
  }

  return NextResponse.json({
    id: material.id,
    isFavorite: material.isFavorite,
  });
}
