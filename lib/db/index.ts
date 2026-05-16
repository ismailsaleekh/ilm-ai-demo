// Drizzle database client for Ilm AI.
//
// A single shared `pg` Pool wrapped by Drizzle. Imported by the DAL
// (`lib/dal/*`) and the Auth.js adapter. Unit tests never import this module
// directly — they mock it — so `pnpm test:unit` needs no live Postgres.

import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ?? "postgresql://ilm:ilm@localhost:5432/ilm_ai";

// Reuse the pool across hot-reloads in development.
const globalForDb = globalThis as unknown as { __ilmPool?: Pool };

const pool = globalForDb.__ilmPool ?? new Pool({ connectionString });
if (process.env.NODE_ENV !== "production") globalForDb.__ilmPool = pool;

export const db = drizzle(pool, { schema });
export type Db = typeof db;
