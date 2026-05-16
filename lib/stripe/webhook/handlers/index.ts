// Webhook event dispatch.
//
// `dispatch` routes a verified Stripe event to its type-specific handler. It
// is called by `app/api/stripe/webhook/route.ts` AFTER `recordEvent` has
// confirmed the event is not an already-processed replay.
//
// Two guarantees live here:
//
//  1. UNKNOWN EVENT TYPES ARE A NO-OP — never an error. Stripe retries any
//     non-2xx response, so throwing (or letting the route 4xx) on an event
//     type this app does not handle would cause a retry storm. `dispatch`
//     simply returns for an unrecognized `event.type`; the route answers 200.
//
//  2. THE SIDE EFFECT AND ITS COMPLETION MARKER COMMIT TOGETHER. The handler's
//     subscription write (`upsertSubscription`) and `markEventProcessed` run
//     inside ONE database transaction — so the ledger row is flipped to
//     'processed' if and only if the side effect committed. A crash before
//     the commit leaves the row 'queued', and `recordEvent` re-processes it
//     on Stripe's next delivery (handlers are convergent — they refetch and
//     rewrite current state, so a re-run is safe).

import { type Stripe } from "@/lib/stripe/client";
import { db } from "@/lib/db";
import { markEventProcessed } from "@/lib/stripe/webhook/idempotency";
import { handleCheckoutCompleted } from "./checkoutCompleted";
import { handleSubscriptionUpdated } from "./subscriptionUpdated";
import { handleSubscriptionDeleted } from "./subscriptionDeleted";
import { handlePaymentFailed } from "./paymentFailed";

/** The Stripe event types this app processes. */
export const HANDLED_EVENT_TYPES = [
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
] as const;

/**
 * Dispatch a verified Stripe event to its handler.
 *
 * For a handled type, the handler runs and the event's ledger row is marked
 * `processed` — both inside one transaction. For an unknown type, this is a
 * clean no-op so the route still returns 200 (never a 4xx → no retry storm).
 *
 * @param event the verified Stripe event (already past `recordEvent`).
 */
export async function dispatch(event: Stripe.Event): Promise<void> {
  await db.transaction(async (tx) => {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event, tx);
        break;
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event, tx);
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event, tx);
        break;
      case "invoice.payment_failed":
        await handlePaymentFailed(event, tx);
        break;
      default:
        // An event type this app does not handle. NOT an error — return
        // cleanly so the route answers 200 and Stripe does not retry.
        return;
    }
    // The side effect committed in this transaction — mark the event done in
    // the SAME transaction so the ledger row and the effect are consistent.
    await markEventProcessed(event.id, tx);
  });
}
