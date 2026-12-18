// Simple in-memory rate limit for the public demo.
// Serverless instances can restart, so this is a speed bump, not a wall.
// Also set a monthly spend limit in your AI provider's console.

const WINDOW_MS = 60 * 60 * 1000;
const MAX_RUNS = 5;
const hits = new Map();

export function checkRateLimit(key) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_RUNS) {
    hits.set(key, recent);
    const retryMins = Math.ceil((WINDOW_MS - (now - recent[0])) / 60000);
    return { ok: false, retryMins };
  }
  recent.push(now);
  hits.set(key, recent);
  return { ok: true, remaining: MAX_RUNS - recent.length };
}
