// Handler — `invoice.payment_failed`.
//
// Fired when a recurring charge fails (an expired or declined card). The
// subscription does not end immediately — Stripe moves it to `past_due` and
// retries per the account's dunning settings. This handler refetches the
// subscription FRESH from the Stripe API and mirrors the resulting status, so
// `getActiveTier` reflects the past-due state and the user is no longer
// treated as Premium.

import { type Stripe } from "@/lib/stripe/client";
import { refetchSubscription, applySubscriptionState } from "./shared";
import type { DbExecutor } from "@/lib/stripe/webhook/idempotency";

/**
 * Process a failed invoice payment by refetching the affected subscription
 * and mirroring its (now past-due) status.
 *
 * @param event    the verified Stripe event.
 * @param executor the webhook's transaction handle.
 */
export async function handlePaymentFailed(
  event: Stripe.Event,
  executor: DbExecutor,
): Promise<void> {
  const invoice = event.data.object as Stripe.Invoice;

  // An invoice may not be tied to a subscription (e.g. a one-off invoice).
  // Resolve the subscription id defensively across SDK shape variations.
  const subscriptionId = subscriptionIdOfInvoice(invoice);
  if (!subscriptionId) return;

  // Refetch FRESH from Stripe — the event payload is not trusted.
  const subscription = await refetchSubscription(subscriptionId);
  await applySubscriptionState(subscription, executor);
}

/**
 * Pull the subscription id off an invoice. Across Stripe API versions the
 * link has been exposed both directly on the invoice and via the invoice's
 * parent/line data — this reads it defensively so a shape change does not
 * silently drop the event.
 */
function subscriptionIdOfInvoice(invoice: Stripe.Invoice): string | null {
  const record = invoice as unknown as Record<string, unknown>;

  // Direct `subscription` field (older shape).
  const direct = record.subscription;
  if (typeof direct === "string") return direct;
  if (direct && typeof direct === "object" && "id" in direct) {
    return String((direct as { id: unknown }).id);
  }

  // `parent.subscription_details.subscription` (current shape).
  const parent = record.parent as
    | { subscription_details?: { subscription?: unknown } }
    | undefined;
  const viaParent = parent?.subscription_details?.subscription;
  if (typeof viaParent === "string") return viaParent;
  if (viaParent && typeof viaParent === "object" && "id" in viaParent) {
    return String((viaParent as { id: unknown }).id);
  }

  return null;
}
