// Shared helpers for the Stripe webhook handlers.
//
// THE RULE (audited by `stripe-state-reviewer`): a handler NEVER trusts the
// subscription state embedded in the webhook payload. Webhook delivery is
// unordered and at-least-once, so a `customer.subscription.updated` and a
// `customer.subscription.deleted` can arrive out of order. Every handler
// REFETCHES the subscription from the Stripe API and writes THAT state — the
// result is convergent: even a stale event writes the true current state.

import { stripe, type Stripe } from "@/lib/stripe/client";
import { tierForStatus } from "@/lib/stripe/products";
import {
  getSubscriptionByCustomerId,
  upsertSubscription,
  type SubscriptionState,
} from "@/lib/dal/subscription";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/**
 * Refetch a subscription FRESH from the Stripe API. Handlers call this rather
 * than reading `event.data.object`, so out-of-order delivery still converges.
 */
export async function refetchSubscription(
  subscriptionId: string,
): Promise<Stripe.Subscription> {
  return stripe.subscriptions.retrieve(subscriptionId);
}

/**
 * The current-period-end of a subscription. In the pinned Stripe API version
 * (`2026-04-22.dahlia`) `current_period_end` lives on each subscription ITEM,
 * not the subscription object — this reads it from the first item and
 * converts the Unix-seconds value to a `Date`.
 */
export function periodEndOf(subscription: Stripe.Subscription): Date | null {
  const seconds = subscription.items?.data?.[0]?.current_period_end;
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

/** The Stripe customer id off a subscription, whether expanded or an id. */
export function customerIdOf(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer,
): string {
  return typeof customer === "string" ? customer : customer.id;
}

/**
 * Resolve a refetched Stripe subscription into the row state to persist, then
 * upsert it — keyed by the user the Stripe customer maps to.
 *
 * The customer-id ⇄ userId link was established at first Checkout
 * (`linkStripeCustomer`). If no row exists for the customer (an event for a
 * customer this app never created) the event is acknowledged but skipped —
 * there is no user to attribute it to.
 *
 * Runs on the supplied transaction handle so the subscription write commits
 * together with the `stripe_events` ledger update.
 */
export async function applySubscriptionState(
  subscription: Stripe.Subscription,
  executor: DbExecutor,
): Promise<void> {
  const stripeCustomerId = customerIdOf(subscription.customer);

  const existing = await getSubscriptionByCustomerId(
    stripeCustomerId,
    executor,
  );
  if (!existing) {
    // No user is linked to this Stripe customer — nothing to update. The
    // route still returns 200 so Stripe does not retry.
    return;
  }

  const state: SubscriptionState = {
    userId: existing.userId,
    stripeCustomerId,
    stripeSubscriptionId: subscription.id,
    tier: tierForStatus(subscription.status),
    status: subscription.status,
    currentPeriodEnd: periodEndOf(subscription),
  };
  await upsertSubscription(state, executor);
}
