// Handler — `customer.subscription.deleted`.
//
// Fired when a subscription is fully cancelled (the user let it lapse, or
// cancelled immediately via the customer portal). The user must drop back to
// the Free tier.
//
// Even here the handler refetches from Stripe rather than trusting the
// payload: `stripe.subscriptions.retrieve` on a cancelled subscription still
// returns it, with `status: 'canceled'`. `tierForStatus('canceled')` resolves
// to Free, so the upsert downgrades the user. Refetching keeps the "never
// trust the payload" rule uniform across every handler and converges correctly
// even if a later `updated` event raced ahead of this `deleted` one.

import { type Stripe } from "@/lib/stripe/client";
import {
  refetchSubscription,
  applySubscriptionState,
  customerIdOf,
} from "./shared";
import {
  getSubscriptionByCustomerId,
  upsertSubscription,
} from "@/lib/dal/subscription";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/**
 * Process a subscription deletion — downgrade the user to Free.
 *
 * @param event    the verified Stripe event.
 * @param executor the webhook's transaction handle.
 */
export async function handleSubscriptionDeleted(
  event: Stripe.Event,
  executor: DbExecutor,
): Promise<void> {
  const payload = event.data.object as Stripe.Subscription;

  // Refetch FRESH from Stripe. A cancelled subscription is still retrievable
  // and comes back with status 'canceled'.
  let subscription: Stripe.Subscription;
  try {
    subscription = await refetchSubscription(payload.id);
  } catch {
    // The subscription is fully gone from Stripe — fall back to the payload's
    // customer id and force the user to Free directly.
    const stripeCustomerId = customerIdOf(payload.customer);
    const existing = await getSubscriptionByCustomerId(
      stripeCustomerId,
      executor,
    );
    if (!existing) return;
    await upsertSubscription(
      {
        userId: existing.userId,
        stripeCustomerId,
        stripeSubscriptionId: null,
        tier: "free",
        status: "canceled",
        currentPeriodEnd: null,
      },
      executor,
    );
    return;
  }

  // The refetched status is 'canceled'; applySubscriptionState maps it to the
  // Free tier and downgrades the user.
  await applySubscriptionState(subscription, executor);
}
