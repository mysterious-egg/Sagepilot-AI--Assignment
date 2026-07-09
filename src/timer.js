export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function nowMs() {
  return Date.now();
}

export function msUntil(isoTimestamp) {
  return new Date(isoTimestamp).getTime() - Date.now();
}

export class ScheduledTimer {
  constructor(intervalMs) {
    this.intervalMs = intervalMs;
    this.nextFireAt = Date.now() + intervalMs;
  }

  isDue() {
    return Date.now() >= this.nextFireAt;
  }

  reset() {
    this.nextFireAt = Date.now() + this.intervalMs;
  }

  nextFireTime() {
    return new Date(this.nextFireAt).toISOString();
  }
}
