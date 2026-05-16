// Handler — `customer.subscription.updated`.
//
// Fired on any change to a subscription: a renewal, a plan change, a status
// transition (`trialing` → `active`, `active` → `past_due`, …). The event
// payload contains a subscription object, but it MUST NOT be trusted — webhook
// delivery is unordered, so this handler refetches the subscription FRESH
// from the Stripe API and writes that current state.

import { type Stripe } from "@/lib/stripe/client";
import { refetchSubscription, applySubscriptionState } from "./shared";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/**
 * Process a subscription update by refetching the subscription from Stripe
 * and upserting the user's mirrored state.
 *
 * @param event    the verified Stripe event.
 * @param executor the webhook's transaction handle.
 */
export async function handleSubscriptionUpdated(
  event: Stripe.Event,
  executor: DbExecutor,
): Promise<void> {
  // Read only the id off the payload; refetch everything else from Stripe.
  const payload = event.data.object as Stripe.Subscription;
  const subscription = await refetchSubscription(payload.id);
  await applySubscriptionState(subscription, executor);
}
