// Zod input schemas for the materials-library surface.
//
// Every route and server action that accepts upload, paste, or CRUD input
// parses through one of these schemas before touching storage or the
// database — invalid input is rejected at the boundary, never trusted
// downstream.

import { z } from "zod";
import { ALLOWED_MIME_TYPES, isAllowedMimeType } from "./validate";

/** Request body for `POST /api/uploads/presign`. */
export const presignRequestSchema = z.object({
  // The original filename — metadata only; it never reaches the storage key.
  filename: z.string().trim().min(1, "Filename is required.").max(255),
  // The declared MIME type. Must be on the allowlist; still magic-byte
  // verified after the upload lands.
  contentType: z.string().refine(isAllowedMimeType, {
    message: `Content type must be one of: ${ALLOWED_MIME_TYPES.join(", ")}`,
  }),
  // Optional target collection — ownership is checked server-side.
  collectionId: z.string().trim().min(1).optional(),
});

/** A new collection's name. */
export const collectionNameSchema = z
  .string()
  .trim()
  .min(1, "Collection name is required.")
  .max(120, "Collection name is too long.");

/** Pasted-text material input. */
export const pastedTextSchema = z.object({
  filename: z.string().trim().min(1, "A title is required.").max(255),
  content: z
    .string()
    .min(1, "Paste some text first.")
    .max(1024 * 1024, "Pasted text is too long (1 MB max)."),
  collectionId: z.string().trim().min(1).optional(),
});

export type PresignRequest = z.infer<typeof presignRequestSchema>;
export type PastedTextInput = z.infer<typeof pastedTextSchema>;
