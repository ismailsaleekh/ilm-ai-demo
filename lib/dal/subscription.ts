// Data Access Layer — subscriptions.
//
// THE ISOLATION RULE (see lib/dal/users.ts): every function that answers "for
// this user" takes a `userId` as its first argument, and the caller MUST
// source that `userId` from the Auth.js session — never from request input.
// Every such query is scoped by `userId`.
//
// `subscriptions` mirrors Stripe state into Postgres so the hot path
// (`getActiveTier`, called on every upload and billing-page load) never makes
// a Stripe round-trip. The webhook handlers are the only writers.
//
// The `dal-isolation-reviewer` and `stripe-state-reviewer` sub-agents audit
// this module.

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { subscriptions, materials, type Subscription } from "@/lib/db/schema";
import { type Tier, tierForStatus } from "@/lib/stripe/products";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/** The billing-shaped view the billing page renders. */
export type BillingView = {
  tier: Tier;
  status: string | null;
  stripeCustomerId: string | null;
  currentPeriodEnd: Date | null;
};

/**
 * Resolve the EFFECTIVE tier for `userId`.
 *
 * Premium is granted only when the user has a subscription row whose status
 * maps to Premium (`active`/`trialing`) AND whose current period has not
 * lapsed. No row at all, a non-Premium status, or a lapsed period all resolve
 * to Free. The query is scoped by `userId`, so it can never read another
 * user's subscription.
 */
export async function getActiveTier(userId: string): Promise<Tier> {
  if (!userId) return "free";
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  if (!row) return "free";

  const statusTier = tierForStatus(row.status);
  if (statusTier !== "premium") return "free";

  // A Premium status whose paid period has already ended is treated as Free
  // until a renewal webhook refreshes it.
  if (row.currentPeriodEnd && row.currentPeriodEnd.getTime() < Date.now()) {
    return "free";
  }
  return "premium";
}

/**
 * The full billing view for `userId` — current tier, raw Stripe status, the
 * Stripe customer id (so the billing page can open the portal), and the
 * period end. Scoped by `userId`.
 */
export async function getBillingView(userId: string): Promise<BillingView> {
  if (!userId) {
    return {
      tier: "free",
      status: null,
      stripeCustomerId: null,
      currentPeriodEnd: null,
    };
  }
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  if (!row) {
    return {
      tier: "free",
      status: null,
      stripeCustomerId: null,
      currentPeriodEnd: null,
    };
  }
  return {
    tier: await getActiveTier(userId),
    status: row.status,
    stripeCustomerId: row.stripeCustomerId,
    currentPeriodEnd: row.currentPeriodEnd,
  };
}

/**
 * Count the materials owned by `userId`. The Free-tier cap check on the
 * upload path consults this. Scoped by `userId`.
 */
export async function countMaterials(userId: string): Promise<number> {
  if (!userId) return 0;
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(materials)
    .where(eq(materials.userId, userId));
  return row?.count ?? 0;
}

/**
 * Look up the subscription row for a Stripe customer id. The webhook handlers
 * use this to resolve an incoming event back to a user — the event carries a
 * Stripe customer id, not a Ilm AI userId. NOT a per-user-isolated read: the
 * caller is the trusted webhook, not an end user.
 */
export async function getSubscriptionByCustomerId(
  stripeCustomerId: string,
  executor: DbExecutor = db,
): Promise<Subscription | null> {
  const [row] = await executor
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.stripeCustomerId, stripeCustomerId))
    .limit(1);
  return row ?? null;
}

/** The state a lifecycle webhook writes for one user's subscription. */
export type SubscriptionState = {
  userId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string | null;
  tier: Tier;
  status: string | null;
  currentPeriodEnd: Date | null;
};

/**
 * Upsert a user's subscription record from refetched Stripe state. Called by
 * the webhook handlers — they pass state they fetched FRESH from the Stripe
 * API (never the webhook payload), so an out-of-order event still converges
 * the row to the true current state.
 *
 * Keyed by `user_id`. Accepts a transaction handle so the upsert and the
 * `stripe_events` ledger update commit together.
 */
export async function upsertSubscription(
  state: SubscriptionState,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .insert(subscriptions)
    .values({
      userId: state.userId,
      stripeCustomerId: state.stripeCustomerId,
      stripeSubscriptionId: state.stripeSubscriptionId,
      tier: state.tier,
      status: state.status,
      currentPeriodEnd: state.currentPeriodEnd,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: {
        stripeCustomerId: state.stripeCustomerId,
        stripeSubscriptionId: state.stripeSubscriptionId,
        tier: state.tier,
        status: state.status,
        currentPeriodEnd: state.currentPeriodEnd,
        updatedAt: new Date(),
      },
    });
}

/**
 * Record the Stripe customer created for `userId` at first Checkout, before
 * any subscription exists. Establishes the customer-id ⇄ userId link the
 * webhook later resolves. A no-op (DO NOTHING) if a row already exists.
 */
export async function linkStripeCustomer(
  userId: string,
  stripeCustomerId: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .insert(subscriptions)
    .values({ userId, stripeCustomerId, tier: "free", status: null })
    .onConflictDoNothing({ target: subscriptions.userId });
}

/**
 * The Stripe customer id already on file for `userId`, or `null`. The
 * Checkout route reuses an existing customer rather than creating a duplicate.
 * Scoped by `userId`.
 */
export async function getStripeCustomerId(
  userId: string,
): Promise<string | null> {
  if (!userId) return null;
  const [row] = await db
    .select({ stripeCustomerId: subscriptions.stripeCustomerId })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  return row?.stripeCustomerId ?? null;
}
