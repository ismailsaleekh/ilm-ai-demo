import { describe, it, expect, beforeEach, afterEach } from "vitest";

// Proves the R3 graceful-degradation gate: `lib/config/integrations.ts` is the
// single place the app decides "is integration X configured?". The whole R3
// wave depends on these predicates treating an EMPTY-STRING env var (an
// `STRIPE_SECRET_KEY=` line — defect H-5) and a demo PLACEHOLDER the same as
// "not configured", while accepting a real value.
//
// `process.env` is a per-test sandbox: every relevant key is cleared in
// `beforeEach` and the original env is restored in `afterEach`, so these
// tests neither leak into nor depend on the ambient environment.

import {
  isConfiguredValue,
  isGoogleOAuthConfigured,
  isTelegramConfigured,
  isStripeSecretConfigured,
  isStripeBillingConfigured,
  isStripeWebhookConfigured,
} from "@/lib/config/integrations";

const KEYS = [
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_PREMIUM",
  "STRIPE_WEBHOOK_SECRET",
] as const;

const original: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of KEYS) {
    original[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = original[key];
    }
  }
});

describe("isConfiguredValue", () => {
  it("rejects undefined and null", () => {
    expect(isConfiguredValue(undefined)).toBe(false);
    expect(isConfiguredValue(null)).toBe(false);
  });

  it("rejects an empty string — the H-5 case", () => {
    expect(isConfiguredValue("")).toBe(false);
  });

  it("rejects a whitespace-only string", () => {
    expect(isConfiguredValue("   ")).toBe(false);
    expect(isConfiguredValue("\t\n")).toBe(false);
  });

  it("rejects known demo placeholders (case-insensitive)", () => {
    expect(isConfiguredValue("sk_test_placeholder_not_a_real_key")).toBe(false);
    expect(isConfiguredValue("sk_unconfigured_placeholder")).toBe(false);
    expect(isConfiguredValue("replace-with-openssl-rand-base64-32")).toBe(
      false,
    );
    expect(isConfiguredValue("YOUR-GOOGLE-CLIENT-ID")).toBe(false);
    expect(isConfiguredValue("changeme")).toBe(false);
    expect(isConfiguredValue("example-value")).toBe(false);
  });

  it("accepts a real-looking value", () => {
    expect(isConfiguredValue("sk_live_51Habc123realkeyvalue")).toBe(true);
    expect(
      isConfiguredValue("123456789:AAExampleLooksRealButContainsExampl"),
    ).toBe(false);
    expect(isConfiguredValue("987654321:AAHrealtokenmaterialhere0011")).toBe(
      true,
    );
  });
});

describe("isStripeSecretConfigured (defect H-5)", () => {
  it("is false when STRIPE_SECRET_KEY is unset", () => {
    expect(isStripeSecretConfigured()).toBe(false);
  });

  it("is false when STRIPE_SECRET_KEY is an empty string", () => {
    process.env.STRIPE_SECRET_KEY = "";
    expect(isStripeSecretConfigured()).toBe(false);
  });

  it("is false when STRIPE_SECRET_KEY is whitespace only", () => {
    process.env.STRIPE_SECRET_KEY = "   ";
    expect(isStripeSecretConfigured()).toBe(false);
  });

  it("is false when STRIPE_SECRET_KEY is the demo placeholder", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_placeholder_not_a_real_key";
    expect(isStripeSecretConfigured()).toBe(false);
  });

  it("is true when STRIPE_SECRET_KEY is a real key", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51HrealkeymaterialABCdef";
    expect(isStripeSecretConfigured()).toBe(true);
  });
});

describe("isStripeBillingConfigured", () => {
  it("is false when only the secret key is set", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterial";
    expect(isStripeBillingConfigured()).toBe(false);
  });

  it("is false when only the price id is set", () => {
    process.env.STRIPE_PRICE_PREMIUM = "price_1HrealPremiumPrice";
    expect(isStripeBillingConfigured()).toBe(false);
  });

  it("is false when the price id is an empty string", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterial";
    process.env.STRIPE_PRICE_PREMIUM = "";
    expect(isStripeBillingConfigured()).toBe(false);
  });

  it("is true when both the secret key and the price id are real", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterial";
    process.env.STRIPE_PRICE_PREMIUM = "price_1HrealPremiumPrice";
    expect(isStripeBillingConfigured()).toBe(true);
  });
});

describe("isStripeWebhookConfigured", () => {
  it("is false without a webhook secret", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterial";
    expect(isStripeWebhookConfigured()).toBe(false);
  });

  it("is true with a real key and webhook secret", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterial";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_realwebhooksecretmaterial";
    expect(isStripeWebhookConfigured()).toBe(true);
  });
});

describe("isGoogleOAuthConfigured (defect H-3)", () => {
  it("is false when both Google vars are unset", () => {
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it("is false when both Google vars are empty strings", () => {
    process.env.AUTH_GOOGLE_ID = "";
    process.env.AUTH_GOOGLE_SECRET = "";
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it("is false when only the id is set", () => {
    process.env.AUTH_GOOGLE_ID = "real-google-client-id.apps.googleusercontent";
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it("is false when the secret is a placeholder", () => {
    process.env.AUTH_GOOGLE_ID = "real-google-client-id.apps.googleusercontent";
    process.env.AUTH_GOOGLE_SECRET = "your-google-client-secret";
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it("is true when both Google vars are real", () => {
    process.env.AUTH_GOOGLE_ID = "812abc.apps.googleusercontent.com";
    process.env.AUTH_GOOGLE_SECRET = "GOCSPX-realGoogleSecretMaterial";
    expect(isGoogleOAuthConfigured()).toBe(true);
  });
});

describe("isTelegramConfigured", () => {
  it("is false when TELEGRAM_BOT_TOKEN is unset", () => {
    expect(isTelegramConfigured()).toBe(false);
  });

  it("is false when TELEGRAM_BOT_TOKEN is an empty string", () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    expect(isTelegramConfigured()).toBe(false);
  });

  it("is false for the bot's all-zero placeholder token", () => {
    process.env.TELEGRAM_BOT_TOKEN =
      "000000000:unconfigured-telegram-bot-token-placeholdr";
    expect(isTelegramConfigured()).toBe(false);
  });

  it("is false for any all-zero numeric id even without a placeholder marker", () => {
    process.env.TELEGRAM_BOT_TOKEN = "0:AAHsomethingthatlooksrealenough00";
    expect(isTelegramConfigured()).toBe(false);
  });

  it("is true for a real-looking bot token", () => {
    process.env.TELEGRAM_BOT_TOKEN = "987654321:AAHrealtokenmaterialhere0011";
    expect(isTelegramConfigured()).toBe(true);
  });
});
