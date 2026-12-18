// TraceReq verification engine.
// The model drafts. This file checks. Nothing here calls an AI model,
// so every result is deterministic and repeatable.

export const PARTIAL_THRESHOLD = 0.85;
const MIN_QUOTE_WORDS = 3;

// Words that make a requirement hard to test. Extend this list after each eval run.
export const VAGUE_TERMS = [
  'fast', 'faster', 'quick', 'quickly', 'quicker', 'easy', 'easily', 'easier', 'simple', 'simply',
  'user-friendly', 'user friendly', 'intuitive', 'seamless', 'seamlessly', 'secure', 'robust',
  'scalable', 'efficient', 'flexible', 'modern', 'clean', 'nice', 'better', 'improved', 'optimal',
  'appropriate', 'reasonable', 'adequate', 'minimal', 'as soon as possible', 'asap', 'etc',
  'and/or', 'personal', 'smooth', 'well'
];

// Non-functional areas that teams often forget to specify.
export const NFR_AREAS = [
  { area: 'Security', keywords: ['security', 'encrypt', 'authentication', 'mfa', 'multi-factor', '2fa', 'password', 'token', 'secure'] },
  { area: 'Access roles', keywords: ['role', 'permission', 'admin', 'access', 'authoriz', 'only i', 'only the'] },
  { area: 'Performance', keywords: ['second', 'latency', 'load time', 'response time', 'performance', 'milliseconds', 'concurrent', 'within', 'under 2', 'under 3'] },
  { area: 'Error handling', keywords: ['error', 'fail', 'timeout', 'times out', 'fallback', 'fall back', 'retry', 'outage', ' is down', ' goes down'] },
  { area: 'Audit and logging', keywords: ['audit', 'log ', 'logging', 'logged', 'trail', 'report of', 'access report', 'history'] },
  { area: 'Accessibility', keywords: ['accessib', 'wcag', 'screen reader', 'keyboard', 'contrast', 'font size', 'text size', 'zoom'] },
  { area: 'Privacy', keywords: ['privacy', 'personal information', 'pii', 'consent', 'retention', 'not store', 'never stored', 'data residency'] }
];

// Lowercase, drop punctuation, collapse spaces. Keep a map back to the
// original character positions so the UI can highlight the real text.
export function normalizeWithMap(text = '') {
  let norm = '';
  const map = [];
  let lastSpace = true;
  const t = String(text).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i].toLowerCase();
    if (ch === "'") continue; // "customer's" and "customers" should match
    if (/[\p{L}\p{N}]/u.test(ch)) {
      norm += ch;
      map.push(i);
      lastSpace = false;
    } else if (!lastSpace) {
      norm += ' ';
      map.push(i);
      lastSpace = true;
    }
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

const words = (s) => normalizeWithMap(s).norm.split(' ').filter((w) => w.length > 2);

// Split notes into sentence spans with their original positions.
export function sentenceSpans(notes = '') {
  const spans = [];
  const re = /[^\n.!?]+[.!?]*/g;
  let m;
  while ((m = re.exec(notes)) !== null) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text.length < 4) continue;
    // Drop a "Name:" or "Name (Role):" speaker prefix from the span.
    const prefix = text.match(/^[A-Z][\w .'-]{0,40}(\([^)]*\))?:\s+/);
    const cut = prefix ? prefix[0].length : 0;
    const start = m.index + lead + cut;
    spans.push({ start, end: m.index + lead + text.length, text: text.slice(cut) });
  }
  return spans;
}

// Core check: does this quote actually exist in the notes?
export function findQuote(notes, quote) {
  if (quote === null || quote === undefined || String(quote).trim() === '') {
    return { status: 'assumed', range: null, score: 0, note: 'No source given. The model marked this as its own inference.' };
  }
  const q = normalizeWithMap(quote).norm;
  if (q.split(' ').length < MIN_QUOTE_WORDS) {
    return { status: 'unverified', range: null, score: 0, note: 'Quote is too short to verify.' };
  }
  const n = normalizeWithMap(notes);
  const idx = n.norm.indexOf(q);
  if (idx >= 0) {
    return {
      status: 'supported',
      range: [n.map[idx], n.map[idx + q.length - 1] + 1],
      score: 1,
      note: 'Exact quote found in the notes.'
    };
  }

  // No exact match. Look for the sentence with the most word overlap.
  const qWords = words(quote);
  let best = { score: 0, span: null };
  for (const span of sentenceSpans(notes)) {
    const sWords = new Set(words(span.text));
    if (!sWords.size || !qWords.length) continue;
    const hits = qWords.filter((w) => sWords.has(w)).length;
    const score = hits / qWords.length;
    if (score > best.score) best = { score, span };
  }
  const pct = Math.round(best.score * 100);
  if (best.span && best.score >= PARTIAL_THRESHOLD) {
    return {
      status: 'partial',
      range: [best.span.start, best.span.end],
      score: best.score,
      closest: best.span.text,
      note: `Not word for word. Closest sentence is a ${pct}% match.`
    };
  }
  return {
    status: 'unverified',
    range: null,
    score: best.score,
    closest: best.span ? best.span.text : null,
    note: best.span
      ? `Quote not found in the notes. Best match was only ${pct}%. The model may have invented this.`
      : 'Quote not found in the notes. The model may have invented this.'
  };
}

export function findVagueTerms(text = '') {
  const lower = ` ${String(text).toLowerCase()} `;
  const found = [];
  for (const term of VAGUE_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i');
    if (re.test(lower) && !found.includes(term)) found.push(term);
  }
  return found;
}

const RANK = { supported: 3, partial: 2, assumed: 1, unverified: 0 };
const worst = (a, b) => (RANK[a] <= RANK[b] ? a : b);

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

// Turn a raw model extraction into reviewable items with verification results.
export function verifyExtraction(notes, extraction = {}) {
  const items = [];

  asArray(extraction.stories).forEach((s, i) => {
    const check = findQuote(notes, s.source_quote);
    const criteria = asArray(s.acceptance_criteria).map(String);
    items.push({
      id: `story-${i + 1}`,
      kind: 'story',
      text: String(s.title || ''),
      criteria,
      quotes: [{ quote: s.source_quote ?? null, ...check }],
      status: check.status,
      vague: findVagueTerms([s.title, ...criteria].join(' '))
    });
  });

  asArray(extraction.assumptions).forEach((a, i) => {
    const check = findQuote(notes, a.source_quote);
    items.push({
      id: `assumption-${i + 1}`,
      kind: 'assumption',
      text: String(a.text || ''),
      criteria: [],
      quotes: [{ quote: a.source_quote ?? null, ...check }],
      status: check.status,
      vague: []
    });
  });

  asArray(extraction.open_questions).forEach((q, i) => {
    const check = findQuote(notes, q.source_quote);
    items.push({
      id: `question-${i + 1}`,
      kind: 'question',
      text: String(q.text || ''),
      criteria: [],
      quotes: [{ quote: q.source_quote ?? null, ...check }],
      status: check.status,
      vague: []
    });
  });

  asArray(extraction.conflicts).forEach((c, i) => {
    const a = findQuote(notes, c.quote_a);
    const b = findQuote(notes, c.quote_b);
    // A conflict needs two real sides. A missing quote counts as unverified, not assumed.
    const sa = a.status === 'assumed' ? 'unverified' : a.status;
    const sb = b.status === 'assumed' ? 'unverified' : b.status;
    items.push({
      id: `conflict-${i + 1}`,
      kind: 'conflict',
      text: String(c.description || ''),
      criteria: [],
      quotes: [
        { speaker: c.speaker_a || 'Side A', quote: c.quote_a ?? null, ...a, status: sa },
        { speaker: c.speaker_b || 'Side B', quote: c.quote_b ?? null, ...b, status: sb }
      ],
      status: worst(sa, sb),
      vague: []
    });
  });

  // Gap check: which non-functional areas do the stories never mention?
  const storyText = items
    .filter((it) => it.kind === 'story')
    .map((it) => [it.text, ...it.criteria].join(' '))
    .join(' ')
    .toLowerCase();
  const notesText = ` ${String(notes).toLowerCase()} `;
  const gaps = NFR_AREAS.map(({ area, keywords }) => {
    const inStories = keywords.some((k) => storyText.includes(k));
    const inNotes = keywords.some((k) => notesText.includes(k));
    return {
      area,
      status: inStories ? 'covered' : inNotes ? 'notes_only' : 'missing',
      note: inStories
        ? 'Covered by at least one story.'
        : inNotes
          ? 'Mentioned in the notes but no story covers it.'
          : 'Not mentioned anywhere. Ask stakeholders.'
    };
  });

  const vagueInNotes = findVagueTerms(notes);

  const count = (s) => items.filter((it) => it.status === s).length;
  const summary = {
    total: items.length,
    supported: count('supported'),
    partial: count('partial'),
    assumed: count('assumed'),
    unverified: count('unverified'),
    vagueFlags: items.reduce((n, it) => n + it.vague.length, 0),
    gapsOpen: gaps.filter((g) => g.status !== 'covered').length
  };
  summary.traceable = summary.total ? Math.round(((summary.supported + summary.partial) / summary.total) * 100) : 0;

  return { items, gaps, vagueInNotes, summary };
}
