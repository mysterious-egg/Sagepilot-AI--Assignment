import { readFile } from "fs/promises";
import { runWorkflow } from "./workflow.js";

const eventsPath = new URL("../events.json", import.meta.url);

async function main() {
  const raw = await readFile(eventsPath, "utf-8");
  const events = JSON.parse(raw);

  console.log(`Loaded ${events.length} event(s):`);
  for (const event of events) {
    console.log(`  [${event.id}] ${event.type} @ ${event.occurredAt}`);
  }

  await runWorkflow(events);
}

main();
