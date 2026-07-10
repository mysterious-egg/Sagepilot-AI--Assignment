import { evaluateWakePolicy, WAKE_NOW } from "./wakePolicy.js";
import { ScheduledTimer, delay } from "./timer.js";
import {
  getActivityLog,
  appendTimeline,
  getTimeline,
  updateSummary,
  getSummary,
  appendLearning,
  getLearnings,
} from "./memory.js";
import {
  messageCustomer,
  messageLogisticsTeam,
  createInternalNote,
  escalate,
  markForReview,
} from "./tools.js";

const SCHEDULED_INTERVAL_MS = 200;
const POLL_INTERVAL_MS = 50;
const SUMMARY_COLLAPSE_THRESHOLD = 3;

const terminalEventTypes = new Set(["delivered", "refund_resolved", "manual_termination"]);

function createOrderState() {
  return {
    paymentStatus: null,
    shipmentStatus: null,
    refundStatus: null,
    customerNotified: false,
    escalationCount: 0,
    lastCustomerMessage: null,
    lastWakeTime: null,
    terminal: false,
    memorySummary: "",
  };
}

function createLoopState() {
  return {
    status: "idle",
    currentEventId: null,
    processedIds: [],
    skippedIds: [],
    scheduledWakeCount: 0,
    terminationReason: null,
  };
}

function applyEventToOrderState(event, orderState) {
  switch (event.type) {
    case "payment_confirmed":
      orderState.paymentStatus = "confirmed";
      break;
    case "payment_failed":
      orderState.paymentStatus = "failed";
      break;
    case "shipment_created":
      orderState.shipmentStatus = "created";
      break;
    case "shipment_delayed":
      orderState.shipmentStatus = "delayed";
      break;
    case "delivered":
      orderState.shipmentStatus = "delivered";
      orderState.terminal = true;
      break;
    case "refund_requested":
      orderState.refundStatus = "requested";
      break;
    case "refund_resolved":
      orderState.refundStatus = "resolved";
      orderState.terminal = true;
      break;
    case "customer_message_received":
      orderState.lastCustomerMessage = event.occurredAt;
      break;
  }
  orderState.lastWakeTime = new Date().toISOString();
}

function chooseActivity(event, orderState) {
  const id = event.orderId ?? "unknown";
  const summary = getSummary();

  switch (event.type) {
    case "payment_failed":
      return () => messageCustomer(id, "Your payment failed. Please update your payment details.");

    case "shipment_delayed":
      if (!orderState.customerNotified) {
        orderState.customerNotified = true;
        return () => messageCustomer(id, "Your shipment is delayed. We apologise for the inconvenience.");
      }
      return () => messageLogisticsTeam(id, "Shipment still delayed. Customer already notified. Please provide an update.");

    case "customer_message_received":
      if (orderState.shipmentStatus === "delayed" && orderState.escalationCount > 0) {
        orderState.escalationCount += 1;
        return () => escalate(id, "Customer messaging repeatedly while shipment is delayed.");
      }
      orderState.escalationCount += 1;
      return () => markForReview(id, "Unread customer message requires agent attention.");

    case "refund_requested":
      if (orderState.refundStatus === "resolved") {
        return () => createInternalNote(id, "Refund already resolved. Skipping escalation.");
      }
      if (summary.includes("shipment_delayed")) {
        return () => escalate(id, "Refund requested after a delayed shipment — likely related.");
      }
      return () => escalate(id, "Customer requested a refund.");

    case "refund_resolved":
      return () => createInternalNote(id, "Refund resolved. Workflow will stop.");

    case "delivered":
      return () => createInternalNote(id, "Order delivered successfully. Workflow will stop.");

    case "no_update_for_n_hours":
      return () => messageLogisticsTeam(id, `No update received for ${event.hours ?? "N"} hours. Please provide a status.`);

    default:
      return () => createInternalNote(id, `Unhandled event type: ${event.type}`);
  }
}

function onScheduledWake(orderState, loopState) {
  loopState.scheduledWakeCount += 1;
  console.log(`[scheduled-wake-${loopState.scheduledWakeCount}] Periodic wake-up @ ${new Date().toISOString()}`);

  if (orderState.shipmentStatus === "delayed" && !orderState.customerNotified) {
    const id = "ord-unknown";
    console.log("  [timer check] Shipment delayed and customer not yet notified.");
    orderState.customerNotified = true;
    messageCustomer(id, "Your shipment is delayed. We are looking into it.");
  }
}

function recordTimeline(event) {
  appendTimeline({
    eventId: event.id,
    type: event.type,
    orderId: event.orderId ?? null,
    occurredAt: event.occurredAt,
    recordedAt: new Date().toISOString(),
  });
}

function collapseOldEventsIntoSummary(timeline, orderState) {
  if (timeline.length < SUMMARY_COLLAPSE_THRESHOLD) {
    return;
  }
  const toCollapse = timeline.slice(0, timeline.length - 1);
  const lines = toCollapse.map((e) => `${e.occurredAt} ${e.type} (${e.orderId ?? "—"})`);
  const collapsed = lines.join("; ");
  const text = `Summary of earlier events: ${collapsed}`;
  updateSummary(text);
  orderState.memorySummary = text;
}

function deriveLearnings(timeline) {
  const types = timeline.map((e) => e.type);

  if (types.includes("shipment_delayed") && types.includes("refund_requested")) {
    appendLearning("Delayed shipments frequently lead to refund requests.");
  }
  if (types.includes("payment_confirmed") && types.includes("delivered")) {
    appendLearning("Order completed the full lifecycle from payment to delivery.");
  }
  if (types.includes("customer_message_received") && types.includes("refund_requested")) {
    appendLearning("Customer contact often precedes refund escalation.");
  }
  if (types.includes("no_update_for_n_hours")) {
    appendLearning("Logistics team did not provide updates proactively — consider SLA alerts.");
  }
}

function printFinalReport(loopState, orderState) {
  const log = getActivityLog();
  const timeline = getTimeline();
  const summary = getSummary();
  const learnings = getLearnings();

  console.log("\n══════════════════════════════════════════");
  console.log("  FINAL WORKFLOW REPORT");
  console.log("══════════════════════════════════════════");

  console.log("\n── Order State ───────────────────────────");
  console.log(`  paymentStatus  : ${orderState.paymentStatus ?? "—"}`);
  console.log(`  shipmentStatus : ${orderState.shipmentStatus ?? "—"}`);
  console.log(`  refundStatus   : ${orderState.refundStatus ?? "—"}`);
  console.log(`  customerNotified: ${orderState.customerNotified}`);
  console.log(`  escalationCount : ${orderState.escalationCount}`);
  console.log(`  lastWakeTime   : ${orderState.lastWakeTime ?? "—"}`);

  console.log("\n── Activity Log ──────────────────────────");
  for (const entry of log) {
    console.log(`  [${entry.executedAt}] ${entry.tool}: ${entry.note}`);
  }

  console.log("\n── Memory Summary ────────────────────────");
  console.log(`  ${summary || "(empty)"}`);

  console.log("\n── Timeline ──────────────────────────────");
  for (const entry of timeline) {
    console.log(`  ${entry.occurredAt}  ${entry.type}  (${entry.orderId ?? "—"})`);
  }

  console.log("\n── Learnings ─────────────────────────────");
  if (learnings.length === 0) {
    console.log("  (none)");
  } else {
    for (const learning of learnings) {
      console.log(`  • ${learning}`);
    }
  }

  console.log("\n── Stats ─────────────────────────────────");
  console.log(`  Processed        : ${loopState.processedIds.length} event(s)`);
  console.log(`  Skipped          : ${loopState.skippedIds.length} event(s)`);
  console.log(`  Scheduled wake-ups: ${loopState.scheduledWakeCount}`);
  console.log(`  Activities logged : ${log.length}`);
  console.log(`  Termination reason: ${loopState.terminationReason ?? "queue exhausted"}`);
  console.log("══════════════════════════════════════════\n");
}

export async function runWorkflow(events) {
  const loopState = createLoopState();
  const orderState = createOrderState();
  const timer = new ScheduledTimer(SCHEDULED_INTERVAL_MS);
  const queue = [...events];

  console.log("\nStarting workflow loop...");
  console.log(`Scheduled wake-up interval: ${SCHEDULED_INTERVAL_MS}ms\n`);

  while (queue.length > 0) {
    if (timer.isDue()) {
      onScheduledWake(orderState, loopState);
      timer.reset();
    }

    const event = queue.shift();
    loopState.status = "evaluating";
    loopState.currentEventId = event.id;

    const decision = evaluateWakePolicy(event);

    if (decision === WAKE_NOW) {
      loopState.status = "awake";
      applyEventToOrderState(event, orderState);
      await processEvent(event, orderState, loopState);
      loopState.processedIds.push(event.id);

      if (terminalEventTypes.has(event.type)) {
        loopState.terminationReason = event.type;
        break;
      }
    } else {
      loopState.status = "sleeping";
      loopState.skippedIds.push(event.id);
      applyEventToOrderState(event, orderState);
      console.log(`[${event.id}] STAY_ASLEEP — type: "${event.type}"`);
    }

    if (queue.length > 0) {
      await delay(POLL_INTERVAL_MS);
    }
  }

  loopState.status = "done";
  loopState.currentEventId = null;

  const timeline = getTimeline();
  collapseOldEventsIntoSummary(timeline, orderState);
  deriveLearnings(timeline);

  printFinalReport(loopState, orderState);
}

async function processEvent(event, orderState, loopState) {
  console.log(`\n[${event.id}] WAKE_NOW — type: "${event.type}" | orderId: ${event.orderId ?? "—"}`);
  recordTimeline(event);
  const activity = chooseActivity(event, orderState);
  activity();
}
