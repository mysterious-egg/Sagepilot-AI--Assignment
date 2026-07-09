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

function createState() {
  return {
    status: "idle",
    currentEventId: null,
    processedIds: [],
    skippedIds: [],
    scheduledWakeCount: 0,
    terminationReason: null,
  };
}

function chooseActivity(event) {
  const id = event.orderId ?? "unknown";

  switch (event.type) {
    case "payment_confirmed":
      return () => messageCustomer(id, "Your payment was confirmed. We are preparing your order.");

    case "payment_failed":
      return () => messageCustomer(id, "Your payment failed. Please update your payment details.");

    case "shipment_created":
      return () => messageCustomer(id, "Your order has been shipped and is on its way.");

    case "shipment_delayed":
      return () => messageLogisticsTeam(id, "Shipment is delayed. Please investigate and provide an update.");

    case "delivered":
      return () => createInternalNote(id, "Order delivered successfully. Workflow will stop.");

    case "refund_requested":
      return () => escalate(id, "Customer requested a refund.");

    case "refund_resolved":
      return () => createInternalNote(id, "Refund resolved. Workflow will stop.");

    case "customer_message_received":
      return () => markForReview(id, "Unread customer message requires agent attention.");

    case "no_update_for_n_hours":
      return () => messageLogisticsTeam(id, `No update received for ${event.hours ?? "N"} hours. Please provide a status.`);

    default:
      return () => createInternalNote(id, `Unhandled event type: ${event.type}`);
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

function collapseOldEventsIntoSummary(timeline) {
  if (timeline.length < SUMMARY_COLLAPSE_THRESHOLD) {
    return;
  }

  const toCollapse = timeline.slice(0, timeline.length - 1);
  const lines = toCollapse.map((e) => `${e.occurredAt} ${e.type} (${e.orderId ?? "—"})`);
  const collapsed = lines.join("; ");
  updateSummary(`Summary of earlier events: ${collapsed}`);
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

function printFinalReport(state) {
  const log = getActivityLog();
  const timeline = getTimeline();
  const summary = getSummary();
  const learnings = getLearnings();

  console.log("\n══════════════════════════════════════════");
  console.log("  FINAL WORKFLOW REPORT");
  console.log("══════════════════════════════════════════");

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
  console.log(`  Processed        : ${state.processedIds.length} event(s)`);
  console.log(`  Skipped          : ${state.skippedIds.length} event(s)`);
  console.log(`  Scheduled wake-ups: ${state.scheduledWakeCount}`);
  console.log(`  Activities logged : ${log.length}`);
  console.log(`  Termination reason: ${state.terminationReason ?? "queue exhausted"}`);
  console.log("══════════════════════════════════════════\n");
}

export async function runWorkflow(events) {
  const state = createState();
  const timer = new ScheduledTimer(SCHEDULED_INTERVAL_MS);
  const queue = [...events];

  console.log("\nStarting workflow loop...");
  console.log(`Scheduled wake-up interval: ${SCHEDULED_INTERVAL_MS}ms\n`);

  while (queue.length > 0) {
    if (timer.isDue()) {
      state.scheduledWakeCount += 1;
      console.log(`[scheduled-wake-${state.scheduledWakeCount}] Periodic wake-up @ ${new Date().toISOString()}`);
      timer.reset();
    }

    const event = queue.shift();
    state.status = "evaluating";
    state.currentEventId = event.id;

    const decision = evaluateWakePolicy(event);

    if (decision === WAKE_NOW) {
      state.status = "awake";
      await processEvent(event, state);
      state.processedIds.push(event.id);

      if (terminalEventTypes.has(event.type)) {
        state.terminationReason = event.type;
        break;
      }
    } else {
      state.status = "sleeping";
      state.skippedIds.push(event.id);
      console.log(`[${event.id}] STAY_ASLEEP — type: "${event.type}"`);
    }

    if (queue.length > 0) {
      await delay(POLL_INTERVAL_MS);
    }
  }

  state.status = "done";
  state.currentEventId = null;

  const timeline = getTimeline();
  collapseOldEventsIntoSummary(timeline);
  deriveLearnings(timeline);

  printFinalReport(state);
}

async function processEvent(event, state) {
  console.log(`\n[${event.id}] WAKE_NOW — type: "${event.type}" | orderId: ${event.orderId ?? "—"}`);
  recordTimeline(event);
  const activity = chooseActivity(event);
  activity();
}
