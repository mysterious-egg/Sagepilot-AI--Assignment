# Sagepilot AI

A workflow simulation for order lifecycle management, built with Node.js and JavaScript ES Modules. No frameworks, no database, no cloud — everything runs in memory.

---

## Overview

Sagepilot processes a stream of order events — payments, shipments, customer messages, refunds — through a rule-based workflow engine. On each wake-up it evaluates the event, selects an activity, logs it to an in-memory activity log, and records the event to a timeline. Older timeline entries are periodically collapsed into a rolling memory summary. The workflow runs until it reaches a terminal state (`delivered`, `refund_resolved`, or `manual_termination`) or exhausts the event queue.

---

## Project Structure

```
sagepilot-ai/
├── package.json        # ES Module project manifest
├── events.json         # Input event stream
└── src/
    ├── index.js        # Entry point — loads events, starts workflow
    ├── workflow.js     # Main loop, state, activity dispatch, final report
    ├── wakePolicy.js   # Decides WAKE_NOW or STAY_ASLEEP per event type
    ├── tools.js        # Mock activities — append to the in-memory activity log
    ├── memory.js       # In-memory store: activity log, timeline, summary, learnings
    └── timer.js        # ScheduledTimer class and delay utilities
```

---

## Requirements

- **Node.js** v18 or later (native ES Modules, `fs/promises`)
- No `npm install` required — zero external dependencies

---

## How to Run

```bash
node src/index.js
```

---

## Sample Output

```
PS C:\Users\maja0\OneDrive\Desktop\Sagepilot AI> node src/index.js                                                     
Loaded 10 event(s):
  [evt_001] payment_confirmed @ 2026-07-10T08:00:00Z
  [evt_002] shipment_created @ 2026-07-10T09:30:00Z
  [evt_003] shipment_delayed @ 2026-07-10T14:00:00Z
  [evt_004] customer_message_received @ 2026-07-10T15:00:00Z
  [evt_005] customer_message_received @ 2026-07-10T15:05:00Z
  [evt_006] refund_requested @ 2026-07-10T15:10:00Z
  [evt_007] refund_resolved @ 2026-07-10T16:00:00Z
  [evt_008] no_update_for_n_hours @ 2026-07-11T08:00:00Z
  [evt_009] delivered @ 2026-07-11T12:00:00Z
  [evt_010] payment_failed @ 2026-07-11T13:00:00Z

Starting workflow loop...
Scheduled wake-up interval: 200ms

[evt_001] STAY_ASLEEP — type: "payment_confirmed"
[evt_002] STAY_ASLEEP — type: "shipment_created"

[evt_003] WAKE_NOW — type: "shipment_delayed" | orderId: ord_101
  → [messageCustomer] Customer notified for order ord_101: "Your shipment is delayed. We apologise for the inconvenience."

[evt_004] WAKE_NOW — type: "customer_message_received" | orderId: ord_101
  → [markForReview] Order ord_101 marked for review — reason: "Unread customer message requires agent attention."
[scheduled-wake-1] Periodic wake-up @ 2026-07-09T23:58:34.693Z

[evt_005] WAKE_NOW — type: "customer_message_received" | orderId: ord_101
  → [escalate] Order ord_101 escalated — reason: "Customer messaging repeatedly while shipment is delayed."

[evt_006] WAKE_NOW — type: "refund_requested" | orderId: ord_101
  → [escalate] Order ord_101 escalated — reason: "Customer requested a refund."

[evt_007] WAKE_NOW — type: "refund_resolved" | orderId: ord_101
  → [createInternalNote] Internal note for order ord_101: "Refund resolved. Workflow will stop."

══════════════════════════════════════════
  FINAL WORKFLOW REPORT
══════════════════════════════════════════

── Order State ───────────────────────────
  paymentStatus  : confirmed
  shipmentStatus : delayed
  refundStatus   : resolved
  customerNotified: true
  escalationCount : 2
  lastWakeTime   : 2026-07-09T23:58:34.817Z

── Activity Log ──────────────────────────
  [2026-07-09T23:58:34.571Z] messageCustomer: Customer notified for order ord_101: "Your shipment is delayed. We apologise for the inconvenience."
  [2026-07-09T23:58:34.631Z] markForReview: Order ord_101 marked for review — reason: "Unread customer message requires agent attention."
  [2026-07-09T23:58:34.694Z] escalate: Order ord_101 escalated — reason: "Customer messaging repeatedly while shipment is delayed."
  [2026-07-09T23:58:34.756Z] escalate: Order ord_101 escalated — reason: "Customer requested a refund."
  [2026-07-09T23:58:34.818Z] createInternalNote: Internal note for order ord_101: "Refund resolved. Workflow will stop."

── Memory Summary ────────────────────────
  Summary of earlier events: 2026-07-10T14:00:00Z shipment_delayed (ord_101); 2026-07-10T15:00:00Z customer_message_received (ord_101); 2026-07-10T15:05:00Z customer_message_received (ord_101); 2026-07-10T15:10:00Z refund_requested (ord_101)

── Timeline ──────────────────────────────
  2026-07-10T14:00:00Z  shipment_delayed  (ord_101)
  2026-07-10T15:00:00Z  customer_message_received  (ord_101)
  2026-07-10T15:05:00Z  customer_message_received  (ord_101)
  2026-07-10T15:10:00Z  refund_requested  (ord_101)
  2026-07-10T16:00:00Z  refund_resolved  (ord_101)

── Learnings ─────────────────────────────
  • Delayed shipments frequently lead to refund requests.
  • Customer contact often precedes refund escalation.

── Stats ─────────────────────────────────
  Processed        : 5 event(s)
  Skipped          : 2 event(s)
  Scheduled wake-ups: 1
  Activities logged : 5
  Termination reason: refund_resolved
══════════════════════════════════════════

```

---

## Supported Event Types

| Event type | Wake decision | Activity triggered |
|---|---|---|
| `payment_confirmed` | `WAKE_NOW` | `messageCustomer` |
| `payment_failed` | `WAKE_NOW` | `messageCustomer` |
| `shipment_created` | `WAKE_NOW` | `messageCustomer` |
| `shipment_delayed` | `WAKE_NOW` | `messageLogisticsTeam` |
| `delivered` | `WAKE_NOW` *(terminal)* | `createInternalNote` |
| `refund_requested` | `WAKE_NOW` | `escalate` |
| `refund_resolved` | `WAKE_NOW` *(terminal)* | `createInternalNote` |
| `customer_message_received` | `WAKE_NOW` | `markForReview` |
| `no_update_for_n_hours` | `WAKE_NOW` | `messageLogisticsTeam` |
| *(unknown)* | `STAY_ASLEEP` | *(skipped)* |

---

## Terminal Conditions

The workflow stops automatically when it processes any of the following event types:

- `delivered`
- `refund_resolved`
- `manual_termination`

All events remaining in the queue after the terminal event are abandoned.

---

## Mapping to Temporal Concepts

The table below maps each Temporal primitive to its equivalent in this codebase.

| Temporal concept | This simulation | Location |
|---|---|---|
| **Workflow** | `runWorkflow(events)` — the long-running async function that owns all state and drives the event loop from start to termination | `src/workflow.js` |
| **Signal** | An entry in `events.json` with a recognised `type` field. Signals are delivered externally and queued; the workflow consumes them sequentially, one per iteration | `events.json` → `workflow.js` queue |
| **Timer** | `ScheduledTimer` simulates a scheduled wake-up: it holds `nextFireAt` in memory and is polled on every loop tick via `isDue()`. Conceptually maps to a Temporal durable timer, but has no persistence — it resets if the process restarts | `src/timer.js` |
| **Activity** | The five exported functions in `tools.js` (`messageCustomer`, `messageLogisticsTeam`, `createInternalNote`, `escalate`, `markForReview`). Each performs a discrete side-effect and appends a structured entry to the activity log | `src/tools.js` |
| **Query** | `getActivityLog()`, `getTimeline()`, `getSummary()`, `getLearnings()` — read-only inspection of workflow state. They return snapshots without mutating anything | `src/memory.js` |
| **Continue-as-new** | `collapseOldEventsIntoSummary()` — once the timeline exceeds a threshold, older entries are collapsed into a rolling summary string to prevent unbounded history growth. The concept maps to Temporal's `continueAsNew`, which resets event history while preserving workflow state | `src/workflow.js` |

---

## Where an LLM Could Improve the System

**1. Activity selection**
`chooseActivity` uses a `switch` on `event.type`. An LLM could replace this with context-aware decision making — receiving the current event, timeline, and memory summary and returning which tool to call, rather than matching a fixed rule.

**2. Customer message generation**
Messages passed to `messageCustomer` and `createInternalNote` are hardcoded strings. An LLM could generate them from the current order context, producing responses that reflect the actual history of the order rather than a generic template.

**3. Memory summarization**
`collapseOldEventsIntoSummary` and `deriveLearnings` apply fixed rules. An LLM could produce a more useful rolling summary by reasoning over the full timeline rather than pattern-matching against a known list.

The workflow remains the source of truth. The LLM only recommends actions or generates content. Workflow state, timers, retries, and termination remain deterministic and controlled by the workflow.

---

