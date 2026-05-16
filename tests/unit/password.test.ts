import { describe, it, expect } from "vitest";
import {
  hashPassword,
  verifyPassword,
  ARGON2ID,
  ARGON2ID_OPTIONS,
  MIN_PASSWORD_LENGTH,
} from "@/lib/auth/password";

// DB-free: this suite exercises only the pure Argon2id hashing functions, so
// the Stop hook's `pnpm test:unit` gate needs no live Postgres.

describe("password hashing", () => {
  const valid = "correct horse battery";

  it("uses the OWASP Argon2id parameters (m=19456, t=2, p=1)", () => {
    expect(ARGON2ID_OPTIONS.algorithm).toBe(ARGON2ID);
    expect(ARGON2ID).toBe(2); // Argon2id discriminant
    expect(ARGON2ID_OPTIONS.memoryCost).toBe(19456);
    expect(ARGON2ID_OPTIONS.timeCost).toBe(2);
    expect(ARGON2ID_OPTIONS.parallelism).toBe(1);
  });

  it("produces an Argon2id PHC hash, not plaintext", async () => {
    const hash = await hashPassword(valid);
    expect(hash).not.toBe(valid);
    expect(hash.startsWith("$argon2id$")).toBe(true);
  });

  it("salts: hashing the same password twice yields different hashes", async () => {
    const a = await hashPassword(valid);
    const b = await hashPassword(valid);
    expect(a).not.toBe(b);
  });

  it("verifies a correct password", async () => {
    const hash = await hashPassword(valid);
    expect(await verifyPassword(hash, valid)).toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword(valid);
    expect(await verifyPassword(hash, "wrong password!!")).toBe(false);
  });

  it("rejects a password shorter than the minimum length", async () => {
    await expect(hashPassword("short")).rejects.toThrow(
      `at least ${MIN_PASSWORD_LENGTH}`,
    );
  });

  it("verifyPassword returns false (never throws) on a malformed hash", async () => {
    expect(await verifyPassword("not-a-real-hash", valid)).toBe(false);
    expect(await verifyPassword("", valid)).toBe(false);
  });
});
