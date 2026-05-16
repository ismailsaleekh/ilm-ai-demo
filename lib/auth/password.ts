// Password hashing for the Credentials (email/password) sign-in path.
//
// Algorithm: Argon2id — a project convention ("never bcrypt or plain SHA",
// see AGENTS.md). Parameters follow the OWASP Argon2id baseline:
//   memory cost m = 19456 KiB, time cost t = 2, parallelism p = 1.
//
// This module is pure and DB-free, so `tests/unit/password.test.ts` exercises
// it without any live database.

import { hash, verify } from "@node-rs/argon2";

// `@node-rs/argon2` exports `Algorithm` as a `const enum`, which cannot be
// referenced under TypeScript's `isolatedModules`. Argon2id is value 2; we
// pin it as a typed literal so the option object stays self-documenting.
export const ARGON2ID = 2 as const;

// OWASP-recommended Argon2id parameters. Kept in one place so the security
// auditor can confirm them at a glance.
export const ARGON2ID_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19456, // KiB  (m)
  timeCost: 2, //          (t)
  parallelism: 1, //       (p)
} as const;

/** Minimum password length enforced at sign-up (see lib/auth/schemas.ts). */
export const MIN_PASSWORD_LENGTH = 10;

/**
 * Hash a plaintext password with Argon2id. The returned PHC string embeds the
 * algorithm, parameters, and a per-password random salt.
 */
export async function hashPassword(plaintext: string): Promise<string> {
  if (plaintext.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }
  return hash(plaintext, ARGON2ID_OPTIONS);
}

/**
 * Verify a plaintext password against a stored Argon2id hash. Returns false —
 * never throws — on a malformed or mismatched hash, so callers can treat every
 * failure path identically and avoid leaking which field was wrong.
 */
export async function verifyPassword(
  storedHash: string,
  plaintext: string,
): Promise<boolean> {
  if (!storedHash) return false;
  try {
    return await verify(storedHash, plaintext);
  } catch {
    return false;
  }
}
