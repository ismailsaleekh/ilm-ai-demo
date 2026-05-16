// Presigned-URL construction for material uploads and downloads.
//
// UPLOADS use a presigned POST — NEVER a presigned PUT. A PUT URL cannot
// constrain the request body: a client could upload a 5 GB file or any
// Content-Type. `createPresignedPost` attaches a policy document that S3
// validates server-side — a `content-length-range` condition caps the size,
// and an exact `Content-Type` condition pins the declared type.
//
// DOWNLOADS use a short-lived presigned GET, minted only after the calling
// code has verified the requester owns the material.
//
// See .claude/skills/upload-handling/SKILL.md for the full convention.

import { randomUUID } from "node:crypto";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3, S3_BUCKET } from "./s3";

/** Hard upload ceiling — also enforced server-side after the upload lands. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Presigned-POST validity window, in seconds. */
const UPLOAD_EXPIRES_SECONDS = 300;

/** Presigned-GET validity window, in seconds (downloads are short-lived). */
const DOWNLOAD_EXPIRES_SECONDS = 300;

const ALLOWED = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

/**
 * Build a presigned POST for a new upload. The returned `url` + `fields` are
 * posted directly from the browser to S3 — the app server never proxies file
 * bytes. The object key is a server-minted UUID; the user filename never
 * appears in it.
 */
export async function buildUploadUrl(userId: string, mime: string) {
  if (!ALLOWED.has(mime)) throw new Error("unsupported type");
  const materialId = randomUUID();
  const key = `users/${userId}/${materialId}`;
  return createPresignedPost(s3, {
    Bucket: process.env.S3_BUCKET!,
    Key: key,
    Conditions: [
      ["content-length-range", 1, 25 * 1024 * 1024],
      ["eq", "$Content-Type", mime],
    ],
    Expires: 300,
  });
}

/**
 * The shape `buildUploadUrl` resolves to, plus the storage key and material
 * UUID the caller needs to record once the browser confirms the upload.
 */
export type PreparedUpload = {
  /** The material UUID — also the `materials.id` primary key. */
  materialId: string;
  /** The object key the upload will land at. */
  key: string;
  /** The presigned POST endpoint the browser posts the file to. */
  url: string;
  /** Hidden form fields S3 requires alongside the file. */
  fields: Record<string, string>;
};

/**
 * Like `buildUploadUrl`, but also returns the `materialId` and `key` so the
 * route can persist them after the browser reports a successful upload. The
 * upload route uses this variant; `buildUploadUrl` is the minimal form shown
 * in the project skill.
 */
export async function prepareUpload(
  userId: string,
  mime: string,
): Promise<PreparedUpload> {
  if (!ALLOWED.has(mime)) throw new Error("unsupported type");
  const materialId = randomUUID();
  const key = `users/${userId}/${materialId}`;
  const { url, fields } = await createPresignedPost(s3, {
    Bucket: S3_BUCKET,
    Key: key,
    Conditions: [
      ["content-length-range", 1, MAX_UPLOAD_BYTES],
      ["eq", "$Content-Type", mime],
    ],
    Expires: UPLOAD_EXPIRES_SECONDS,
  });
  return { materialId, key, url, fields };
}

/**
 * Mint a short-lived presigned GET URL for an object. The caller MUST have
 * already verified that the requesting user owns the material — this function
 * does no authorization. `Content-Disposition: attachment` makes the browser
 * download the file under its original name rather than render it inline.
 */
export async function buildDownloadUrl(
  key: string,
  filename: string,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${sanitizeFilename(
      filename,
    )}"`,
  });
  return getSignedUrl(s3, command, { expiresIn: DOWNLOAD_EXPIRES_SECONDS });
}

/** Strip characters that could break the Content-Disposition header. */
function sanitizeFilename(filename: string): string {
  return filename.replace(/["\r\n]/g, "_");
}
