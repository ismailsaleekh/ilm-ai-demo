import { describe, it, expect, beforeEach } from "vitest";
import {
  rateLimitSignIn,
  clearRateLimit,
  resetRateLimiter,
  RATE_LIMIT_MAX_ATTEMPTS,
} from "@/lib/auth/rate-limit";

// DB-free: the sign-in rate limiter is pure in-memory state.

describe("sign-in rate limiter", () => {
  beforeEach(() => resetRateLimiter());

  it("allows attempts up to the limit", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      expect(rateLimitSignIn("user@example.com").allowed).toBe(true);
    }
  });

  it("blocks the attempt after the limit is exceeded", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      rateLimitSignIn("user@example.com");
    }
    expect(rateLimitSignIn("user@example.com").allowed).toBe(false);
  });

  it("tracks identifiers independently", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      rateLimitSignIn("a@example.com");
    }
    expect(rateLimitSignIn("a@example.com").allowed).toBe(false);
    expect(rateLimitSignIn("b@example.com").allowed).toBe(true);
  });

  it("is case-insensitive on the identifier", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      rateLimitSignIn("User@Example.com");
    }
    expect(rateLimitSignIn("user@example.com").allowed).toBe(false);
  });

  it("clearRateLimit resets an identifier after a successful sign-in", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_ATTEMPTS; i++) {
      rateLimitSignIn("user@example.com");
    }
    clearRateLimit("user@example.com");
    expect(rateLimitSignIn("user@example.com").allowed).toBe(true);
  });
});
