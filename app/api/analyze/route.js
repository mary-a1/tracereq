import { extractRequirements } from '../../../lib/llm.js';
import { checkRateLimit } from '../../../lib/rateLimit.js';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_CHARS = 12000;
const MIN_CHARS = 80;

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Send JSON with a "notes" field.' }, { status: 400 });
  }

  const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
  if (notes.length < MIN_CHARS) {
    return Response.json({ error: `Paste at least ${MIN_CHARS} characters of notes.` }, { status: 400 });
  }
  if (notes.length > MAX_CHARS) {
    return Response.json({ error: `Notes are limited to ${MAX_CHARS.toLocaleString()} characters in this demo.` }, { status: 400 });
  }

  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const limit = checkRateLimit(ip);
  if (!limit.ok) {
    return Response.json(
      { error: `Demo limit reached. Try again in about ${limit.retryMins} minutes, or use a sample.` },
      { status: 429 }
    );
  }

  try {
    const result = await extractRequirements(notes);
    // Verification runs in the browser (lib/verify.js) so visitors can see
    // the model output and the checks as two separate steps.
    return Response.json(result);
  } catch (err) {
    console.error(err);
    const missingKey = /No AI key/.test(err.message);
    return Response.json(
      { error: missingKey ? 'Live AI is not configured on this deployment yet. Try a sample.' : 'The AI request failed. Please try again.' },
      { status: missingKey ? 503 : 502 }
    );
  }
}
