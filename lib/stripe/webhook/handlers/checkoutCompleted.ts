// Handler — `checkout.session.completed`.
//
// Fired when a user finishes Stripe Checkout for the Premium plan. The
// Checkout session carries a `subscription` id; this handler REFETCHES that
// subscription from the Stripe API (never trusting the event payload) and
// upserts the user's record to Premium.

import { type Stripe } from "@/lib/stripe/client";
import { refetchSubscription, applySubscriptionState } from "./shared";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/**
 * Process a completed Checkout session.
 *
 * @param event    the verified Stripe event.
 * @param executor the webhook's transaction handle — the subscription write
 *                 commits together with the idempotency-ledger update.
 */
export async function handleCheckoutCompleted(
  event: Stripe.Event,
  executor: DbExecutor,
): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;

  // A one-time-payment Checkout would have no subscription — this app only
  // sells the recurring Premium plan, but guard anyway.
  if (session.mode !== "subscription" || !session.subscription) {
    return;
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription.id;

  // Refetch FRESH from Stripe — the event payload is not trusted.
  const subscription = await refetchSubscription(subscriptionId);
  await applySubscriptionState(subscription, executor);
}
