// S3-compatible object-storage client for Ilm AI.
//
// A single shared AWS SDK v3 `S3Client`, pointed at the configured endpoint.
// The same client works unchanged against MinIO (local dev) and Cloudflare R2
// or AWS S3 (production) — only the endpoint and credentials differ.
//
// `forcePathStyle: true` is required for MinIO: MinIO serves buckets as
// `http://host:9000/<bucket>/<key>` rather than the virtual-hosted
// `http://<bucket>.host/...` style that AWS S3 prefers.

import { S3Client } from "@aws-sdk/client-s3";

/** The private bucket that holds every user's uploaded materials. */
export const S3_BUCKET = process.env.S3_BUCKET ?? "ilm-materials";

/** Region — arbitrary for MinIO; a real region for AWS S3. */
const S3_REGION = process.env.S3_REGION ?? "us-east-1";

/** Endpoint — MinIO locally; omit/override for AWS S3 in production. */
const S3_ENDPOINT = process.env.S3_ENDPOINT ?? "http://localhost:9000";

// Reuse the client across hot-reloads in development.
const globalForS3 = globalThis as unknown as { __ilmS3?: S3Client };

export const s3 =
  globalForS3.__ilmS3 ??
  new S3Client({
    region: S3_REGION,
    endpoint: S3_ENDPOINT,
    // Path-style addressing — required for MinIO, harmless for S3/R2.
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "minioadmin",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "minioadmin",
    },
  });

if (process.env.NODE_ENV !== "production") globalForS3.__ilmS3 = s3;
