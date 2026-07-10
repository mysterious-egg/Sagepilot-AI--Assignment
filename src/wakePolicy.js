export const WAKE_NOW = "WAKE_NOW";
export const STAY_ASLEEP = "STAY_ASLEEP";

const sleepOnTypes = new Set([
  "payment_confirmed",
  "shipment_created",
]);

export function evaluateWakePolicy(event) {
  if (sleepOnTypes.has(event.type)) {
    return STAY_ASLEEP;
  }

  const knownTypes = new Set([
    "payment_failed",
    "shipment_delayed",
    "delivered",
    "refund_requested",
    "refund_resolved",
    "customer_message_received",
    "no_update_for_n_hours",
  ]);

  if (knownTypes.has(event.type)) {
    return WAKE_NOW;
  }

  return STAY_ASLEEP;
}
