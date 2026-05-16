import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Proves the in-app billing-history module (spec F3 / defect H-4) and its
// graceful degradation (R3):
//   - `formatInvoiceAmount` formats minor-unit amounts correctly.
//   - `getBillingHistory` returns `notConfigured` WITHOUT touching Stripe when
//     the secret key is a placeholder / empty — the H-5 safety property.
//   - it returns `empty` for a configured Stripe with no customer / no
//     invoices, `ready` with shaped rows when invoices exist, and
//     `unavailable` (never a throw) when the Stripe call fails.
//
// The Stripe SDK is mocked so the suite never makes a network call.

// `vi.mock` factories are hoisted above all imports, so any variable a
// factory references must be created with `vi.hoisted` (also hoisted).
const { invoicesList } = vi.hoisted(() => ({ invoicesList: vi.fn() }));

vi.mock("@/lib/stripe/client", () => ({
  stripe: {
    invoices: {
      list: invoicesList,
    },
  },
}));

import {
  getBillingHistory,
  formatInvoiceAmount,
} from "@/lib/stripe/billing-history";

const original = process.env.STRIPE_SECRET_KEY;

beforeEach(() => {
  invoicesList.mockReset();
});

afterEach(() => {
  if (original === undefined) {
    delete process.env.STRIPE_SECRET_KEY;
  } else {
    process.env.STRIPE_SECRET_KEY = original;
  }
});

describe("formatInvoiceAmount", () => {
  it("formats a USD amount with a $ symbol", () => {
    expect(formatInvoiceAmount(1500, "USD")).toBe("$15.00");
  });

  it("formats EUR and GBP with their symbols", () => {
    expect(formatInvoiceAmount(999, "EUR")).toBe("€9.99");
    expect(formatInvoiceAmount(10000, "GBP")).toBe("£100.00");
  });

  it("falls back to a suffixed code for an unknown currency", () => {
    expect(formatInvoiceAmount(2500, "sek")).toBe("25.00 SEK");
  });

  it("handles a zero amount", () => {
    expect(formatInvoiceAmount(0, "usd")).toBe("$0.00");
  });
});

describe("getBillingHistory — graceful degradation (H-5)", () => {
  it("returns notConfigured and never calls Stripe when the key is empty", async () => {
    process.env.STRIPE_SECRET_KEY = "";
    const view = await getBillingHistory("cus_anything");
    expect(view.state).toBe("notConfigured");
    expect(invoicesList).not.toHaveBeenCalled();
  });

  it("returns notConfigured for a placeholder key", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_placeholder_not_a_real_key";
    const view = await getBillingHistory("cus_anything");
    expect(view.state).toBe("notConfigured");
    expect(invoicesList).not.toHaveBeenCalled();
  });

  it("returns notConfigured when the key is unset", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const view = await getBillingHistory("cus_anything");
    expect(view.state).toBe("notConfigured");
    expect(invoicesList).not.toHaveBeenCalled();
  });
});

describe("getBillingHistory — configured Stripe", () => {
  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51Hrealkeymaterialconfigured";
  });

  it("returns empty when the user has no Stripe customer", async () => {
    const view = await getBillingHistory(null);
    expect(view.state).toBe("empty");
    expect(invoicesList).not.toHaveBeenCalled();
  });

  it("returns empty when Stripe reports no invoices", async () => {
    invoicesList.mockResolvedValue({ data: [] });
    const view = await getBillingHistory("cus_real");
    expect(view.state).toBe("empty");
  });

  it("returns ready with shaped invoice rows", async () => {
    invoicesList.mockResolvedValue({
      data: [
        {
          id: "in_001",
          created: 1_700_000_000,
          amount_due: 1500,
          currency: "usd",
          status: "paid",
          hosted_invoice_url: "https://stripe.test/in_001",
          invoice_pdf: "https://stripe.test/in_001.pdf",
        },
      ],
    });
    const view = await getBillingHistory("cus_real");
    expect(view.state).toBe("ready");
    if (view.state !== "ready") throw new Error("expected ready");
    expect(view.invoices).toHaveLength(1);
    const row = view.invoices[0];
    expect(row.id).toBe("in_001");
    expect(row.amountDue).toBe(1500);
    expect(row.currency).toBe("USD");
    expect(row.status).toBe("paid");
    expect(row.created).toBeInstanceOf(Date);
    expect(row.hostedInvoiceUrl).toBe("https://stripe.test/in_001");
  });

  it("returns unavailable — never throws — when Stripe errors", async () => {
    invoicesList.mockRejectedValue(new Error("stripe is down"));
    const view = await getBillingHistory("cus_real");
    expect(view.state).toBe("unavailable");
  });
});
