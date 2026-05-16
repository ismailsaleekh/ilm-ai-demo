// Object operations against S3-compatible storage.
//
// These wrap the AWS SDK v3 commands the materials library needs beyond
// presigning: read an object's bytes back (for post-upload magic-byte
// validation), write pasted-text content, and delete an object.
//
// Storage keys are always server-minted UUIDs (see lib/storage/keys.ts);
// no function here ever accepts a user-supplied filename as a key.

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { s3, S3_BUCKET } from "./s3";

/** Read an object's full content into memory. Used for magic-byte validation. */
export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const out = await s3.send(
    new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }),
  );
  if (!out.Body) throw new Error(`object ${key} has no body`);
  // `transformToByteArray` is provided by the SDK v3 streaming body mixin.
  return out.Body.transformToByteArray();
}

/** The byte size of a stored object — read from its metadata, no download. */
export async function getObjectSize(key: string): Promise<number> {
  const out = await s3.send(
    new HeadObjectCommand({ Bucket: S3_BUCKET, Key: key }),
  );
  return out.ContentLength ?? 0;
}

/**
 * Write pasted-text content directly to storage as a `text/plain` object.
 * Pasted text takes the same storage path as an uploaded `.txt` file, so the
 * materials library has exactly one storage + metadata code path.
 */
export async function putTextObject(
  key: string,
  text: string,
): Promise<number> {
  const body = new TextEncoder().encode(text);
  await s3.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: "text/plain",
    }),
  );
  return body.byteLength;
}

/**
 * Delete an object from storage. Called when a material is deleted, and when
 * an upload fails magic-byte validation (the stray object is removed). A
 * delete of a missing key is a no-op — S3 treats it as success.
 */
export async function deleteObject(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key }));
}
