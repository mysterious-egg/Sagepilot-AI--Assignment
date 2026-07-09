import { appendActivity } from "./memory.js";

function logActivity(tool, params, note) {
  const entry = {
    tool,
    params,
    note,
    executedAt: new Date().toISOString(),
  };
  appendActivity(entry);
  console.log(`  → [${tool}] ${note}`);
  return entry;
}

export function messageCustomer(orderId, message) {
  return logActivity("messageCustomer", { orderId, message }, `Customer notified for order ${orderId}: "${message}"`);
}

export function messageLogisticsTeam(orderId, message) {
  return logActivity("messageLogisticsTeam", { orderId, message }, `Logistics team notified for order ${orderId}: "${message}"`);
}

export function createInternalNote(orderId, note) {
  return logActivity("createInternalNote", { orderId, note }, `Internal note for order ${orderId}: "${note}"`);
}

export function escalate(orderId, reason) {
  return logActivity("escalate", { orderId, reason }, `Order ${orderId} escalated — reason: "${reason}"`);
}

export function markForReview(orderId, reason) {
  return logActivity("markForReview", { orderId, reason }, `Order ${orderId} marked for review — reason: "${reason}"`);
}
