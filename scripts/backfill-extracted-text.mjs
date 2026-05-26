#!/usr/bin/env node
// scripts/backfill-extracted-text.mjs
//
// One-off backfill for materials uploaded BEFORE the
// add-material-text-extraction change (their extracted_text is NULL).
// Fetches each object's bytes from S3/MinIO, runs the same extraction
// the upload path now does, and updates the row.
//
// Standalone on purpose: raw `pg` + `@aws-sdk/client-s3` + the parsers,
// so it runs with plain `node` against the running Postgres + MinIO
// without the app's TypeScript build.
//
// Idempotent: only touches rows where extracted_text IS NULL. Safe to
// re-run. Reads connection config from the same env the app uses.
//
//   node scripts/backfill-extracted-text.mjs

import pg from "pg";
import {
  GetObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { extractText as extractPdfText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

const MAX = 100_000;
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function normalize(text) {
  const n = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return n.length > MAX ? n.slice(0, MAX) : n;
}

async function extract(bytes, contentType) {
  try {
    let raw;
    if (contentType === "text/plain") {
      raw = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    } else if (contentType === "application/pdf") {
      const pdf = await getDocumentProxy(bytes);
      raw = (await extractPdfText(pdf, { mergePages: true })).text;
    } else if (contentType === DOCX) {
      raw = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    } else {
      return null;
    }
    const out = normalize(raw);
    return out.length > 0 ? out : null;
  } catch (err) {
    console.error(`  ! extract failed: ${err?.message ?? err}`);
    return null;
  }
}

async function main() {
  const databaseUrl =
    process.env.DATABASE_URL ?? "postgresql://ilm:ilm@localhost:5432/ilm_ai";
  const pool = new pg.Pool({ connectionString: databaseUrl });

  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "minioadmin",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "minioadmin",
    },
  });
  const bucket = process.env.S3_BUCKET ?? "ilm-materials";

  const { rows } = await pool.query(
    `SELECT id, storage_key, content_type, filename
       FROM materials
      WHERE extracted_text IS NULL
      ORDER BY created_at`,
  );
  console.log(`Found ${rows.length} material(s) without extracted_text.`);

  let updated = 0;
  let skipped = 0;
  for (const m of rows) {
    process.stdout.write(`- ${m.filename} (${m.content_type}) ... `);
    let bytes;
    try {
      const obj = await s3.send(
        new GetObjectCommand({ Bucket: bucket, Key: m.storage_key }),
      );
      bytes = await obj.Body.transformToByteArray();
    } catch (err) {
      console.log(`object read failed (${err?.message ?? err}) — skipped`);
      skipped++;
      continue;
    }
    const text = await extract(bytes, m.content_type);
    if (!text) {
      console.log("no extractable text — left NULL");
      skipped++;
      continue;
    }
    await pool.query(`UPDATE materials SET extracted_text = $1 WHERE id = $2`, [
      text,
      m.id,
    ]);
    console.log(`extracted ${text.length} chars ✓`);
    updated++;
  }

  console.log(`\nDone. ${updated} updated, ${skipped} left NULL.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
