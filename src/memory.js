const store = {};
const activityLog = [];
const timeline = [];
const learnings = [];
let memorySummary = "";

export function set(key, value) {
  store[key] = value;
}

export function get(key) {
  return store[key];
}

export function remove(key) {
  delete store[key];
}

export function getAll() {
  return { ...store };
}

export function appendActivity(entry) {
  activityLog.push(entry);
}

export function getActivityLog() {
  return [...activityLog];
}

export function appendTimeline(entry) {
  timeline.push(entry);
}

export function getTimeline() {
  return [...timeline];
}

export function updateSummary(text) {
  memorySummary = text;
}

export function getSummary() {
  return memorySummary;
}

export function appendLearning(text) {
  learnings.push(text);
}

export function getLearnings() {
  return [...learnings];
}
