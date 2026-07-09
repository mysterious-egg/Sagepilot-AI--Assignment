export const WAKE_NOW = "WAKE_NOW";
export const STAY_ASLEEP = "STAY_ASLEEP";

const wakeOnTypes = new Set([
  "payment_confirmed",
  "payment_failed",
  "shipment_created",
  "shipment_delayed",
  "delivered",
  "refund_requested",
  "refund_resolved",
  "customer_message_received",
  "no_update_for_n_hours",
]);

export function evaluateWakePolicy(event) {
  if (wakeOnTypes.has(event.type)) {
    return WAKE_NOW;
  }
  return STAY_ASLEEP;
}
