import { describe, it, expect, beforeEach } from "vitest";

// DB-free: the link-code logic in `lib/telegram/linkCode.ts` is PURE — it
// takes an injected clock and an injected store. This suite exercises every
// rule of the spec-level "One-Time Hashed Link Codes" requirement
// (openspec/specs/telegram-bot/spec.md) with an in-memory fake store and a
// controllable clock — no Postgres, no Telegram. So `pnpm test:unit` (the
// Stop-hook gate) runs anywhere.
//
// The rules under test:
//   - codes are stored HASHED (SHA-256), never plaintext
//   - TTL is at most 300 seconds
//   - a code is invalidated after at most 5 verification attempts
//   - there is NO valid-but-expired oracle (expired == unknown, no counter
//     increment on expiry)

import {
  LINK_CODE_TTL_MS,
  MAX_LINK_CODE_ATTEMPTS,
  hashLinkCode,
  generateLinkCode,
  mintLinkCode,
  verifyLinkCode,
  registerWrongAttempt,
  type Clock,
  type LinkCodeRecord,
  type LinkCodeStore,
} from "@/lib/telegram/linkCode";

// ── In-memory fake of the link-code store ───────────────────────────────────
//
// One row per user, keyed by userId, plus a hash→userId index for lookup —
// exactly the shape the real Drizzle-backed `linkCodeStore` exposes, minus
// Postgres.

type Row = {
  userId: string;
  hash: string | null;
  expiresAt: Date | null;
  attempts: number;
  chatId: string | null;
};

let rows: Map<string, Row>;

function makeStore(): LinkCodeStore {
  return {
    async putCode(userId, hash, expiresAt) {
      rows.set(userId, {
        userId,
        hash,
        expiresAt,
        attempts: 0,
        chatId: null,
      });
    },
    async findByHash(hash): Promise<LinkCodeRecord | null> {
      for (const r of rows.values()) {
        if (r.hash && r.hash === hash && r.expiresAt) {
          return {
            userId: r.userId,
            expiresAt: r.expiresAt,
            attempts: r.attempts,
          };
        }
      }
      return null;
    },
    async incrementAttempts(userId) {
      const r = rows.get(userId);
      if (!r) return 0;
      r.attempts += 1;
      return r.attempts;
    },
    async redeem(userId, chatId) {
      const r = rows.get(userId);
      if (!r) return;
      r.chatId = chatId;
      r.hash = null;
      r.expiresAt = null;
      r.attempts = 0;
    },
    async invalidate(userId) {
      const r = rows.get(userId);
      if (!r) return;
      r.hash = null;
      r.expiresAt = null;
      r.attempts = 0;
    },
  };
}

/** A clock fixed at `t`, advanceable between calls. */
function clockAt(t: { ms: number }): Clock {
  return () => new Date(t.ms);
}

beforeEach(() => {
  rows = new Map();
});

describe("link code — hashing", () => {
  it("the SHA-256 hash is deterministic and 64 hex chars", () => {
    const h = hashLinkCode("abc123");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashLinkCode("abc123")).toBe(h);
  });

  it("different codes hash to different values", () => {
    expect(hashLinkCode("code-one")).not.toBe(hashLinkCode("code-two"));
  });

  it("generateLinkCode returns a plaintext and its matching hash", () => {
    const { code, hash } = generateLinkCode();
    expect(code).toMatch(/^[0-9a-f]{16}$/);
    expect(hash).toBe(hashLinkCode(code));
  });

  it("mint stores ONLY the hash — the plaintext is never persisted", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 1_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    const row = rows.get("u1")!;
    // The stored value is the HASH, not the plaintext.
    expect(row.hash).toBe(hashLinkCode(code));
    expect(row.hash).not.toBe(code);
    // And the expiry is exactly the 300s TTL ceiling.
    expect(row.expiresAt!.getTime()).toBe(t.ms + LINK_CODE_TTL_MS);
    expect(LINK_CODE_TTL_MS).toBe(300_000);
  });
});

describe("link code — successful linkage", () => {
  it("a valid unexpired code links the chat and invalidates the code", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 1_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    // Verify well within the TTL window.
    t.ms += 60_000;
    const result = await verifyLinkCode(code, "chat-99", store, clockAt(t));

    expect(result).toEqual({ status: "linked", userId: "u1" });
    const row = rows.get("u1")!;
    expect(row.chatId).toBe("chat-99"); // telegram_chat_id is set
    expect(row.hash).toBeNull(); // code invalidated — cannot relink
  });

  it("a redeemed code cannot link a second chat", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 2_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    await verifyLinkCode(code, "chat-A", store, clockAt(t));
    const second = await verifyLinkCode(code, "chat-B", store, clockAt(t));

    // The code is gone — a second /start with it is unknown.
    expect(second).toEqual({ status: "expired_or_unknown" });
    expect(rows.get("u1")!.chatId).toBe("chat-A");
  });
});

describe("link code — TTL (at most 300 seconds)", () => {
  it("a code one second before expiry still links", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 3_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    t.ms += LINK_CODE_TTL_MS - 1_000; // 299s later — still inside the window
    const result = await verifyLinkCode(code, "chat-1", store, clockAt(t));
    expect(result.status).toBe("linked");
  });

  it("a code past the 300s TTL is rejected", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 4_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    t.ms += LINK_CODE_TTL_MS + 1; // just past 300s
    const result = await verifyLinkCode(code, "chat-1", store, clockAt(t));
    expect(result.status).toBe("expired_or_unknown");
    expect(rows.get("u1")!.chatId).toBeNull(); // not linked
  });

  it("a code exactly at the TTL boundary is treated as expired", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 5_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    t.ms += LINK_CODE_TTL_MS; // expiresAt <= now → expired
    const result = await verifyLinkCode(code, "chat-1", store, clockAt(t));
    expect(result.status).toBe("expired_or_unknown");
  });
});

describe("link code — no valid-but-expired oracle", () => {
  it("an expired code and an unknown code return the IDENTICAL result", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 6_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));

    t.ms += LINK_CODE_TTL_MS + 5_000; // the real code is now expired
    const expired = await verifyLinkCode(code, "chat-1", store, clockAt(t));
    const unknown = await verifyLinkCode(
      "ffffffffffffffff",
      "chat-1",
      store,
      clockAt(t),
    );

    // Same status — an attacker cannot tell "real but timed out" from
    // "never existed".
    expect(expired).toEqual(unknown);
    expect(expired.status).toBe("expired_or_unknown");
  });

  it("verifying an expired code does NOT increment the attempt counter", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: null,
      expiresAt: null,
      attempts: 0,
      chatId: null,
    });
    const t = { ms: 7_000_000 };
    const { code } = await mintLinkCode("u1", store, clockAt(t));
    t.ms += LINK_CODE_TTL_MS + 1;

    await verifyLinkCode(code, "chat-1", store, clockAt(t));
    await verifyLinkCode(code, "chat-1", store, clockAt(t));

    // The expired code is already dead — nothing to brute-force, so the
    // counter must not move (a moving counter would itself be an oracle).
    expect(rows.get("u1")!.attempts).toBe(0);
  });
});

describe("link code — attempt cap (at most 5)", () => {
  it("the 5th wrong attempt invalidates the code", async () => {
    const store = makeStore();
    // A live code on file with 4 prior wrong attempts.
    rows.set("u1", {
      userId: "u1",
      hash: hashLinkCode("the-real-code"),
      expiresAt: new Date(9_999_999_999_999),
      attempts: MAX_LINK_CODE_ATTEMPTS - 1,
      chatId: null,
    });

    const result = await registerWrongAttempt("u1", store);
    expect(result.status).toBe("attempts_exhausted");
    // The code is invalidated — a later correct guess no longer works.
    expect(rows.get("u1")!.hash).toBeNull();
  });

  it("an attempt below the cap returns 'wrong' and keeps the code alive", async () => {
    const store = makeStore();
    rows.set("u1", {
      userId: "u1",
      hash: hashLinkCode("the-real-code"),
      expiresAt: new Date(9_999_999_999_999),
      attempts: 1,
      chatId: null,
    });

    const result = await registerWrongAttempt("u1", store);
    expect(result.status).toBe("wrong");
    expect(rows.get("u1")!.attempts).toBe(2);
    expect(rows.get("u1")!.hash).not.toBeNull(); // still usable
  });

  it("a live code already AT the cap is invalidated on the next verify", async () => {
    const store = makeStore();
    const code = "abcdef0123456789";
    rows.set("u1", {
      userId: "u1",
      hash: hashLinkCode(code),
      expiresAt: new Date(9_999_999_999_999),
      attempts: MAX_LINK_CODE_ATTEMPTS, // already exhausted
      chatId: null,
    });

    // Even the CORRECT code cannot link once the cap is reached.
    const result = await verifyLinkCode(
      code,
      "chat-1",
      store,
      () => new Date(1_000_000),
    );
    expect(result.status).toBe("attempts_exhausted");
    expect(rows.get("u1")!.hash).toBeNull();
    expect(rows.get("u1")!.chatId).toBeNull();
  });
});
