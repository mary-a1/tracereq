// TraceReq evaluation.
// Runs every test case through the model, verifies the output in code,
// and scores it against the answer key.
//
//   npm run eval           live run (needs a key in .env.local)
//   npm run eval -- --demo  scores the prepared demo drafts, no API call
//
// Add more cases as JSON files in eval/cases/ (see eval/cases/_template.json).

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLES } from '../lib/samples.js';
import { verifyExtraction } from '../lib/verify.js';
import { extractRequirements } from '../lib/llm.js';

const here = dirname(fileURLToPath(import.meta.url));
const demo = process.argv.includes('--demo');

const extraCases = readdirSync(join(here, 'cases'))
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => JSON.parse(readFileSync(join(here, 'cases', f), 'utf8')));
const cases = [...SAMPLES, ...extraCases];

const textOf = (it) => [it.text, ...it.quotes.map((q) => q.quote || '')].join(' ').toLowerCase();
const hit = (items, keys) => items.some((it) => keys.every((k) => textOf(it).includes(k.toLowerCase())));

const rows = [];
for (const c of cases) {
  if (demo && !c.demoExtraction) continue;
  process.stdout.write(`Running ${c.id} ... `);
  let extraction;
  let model = 'prepared demo';
  try {
    if (demo) extraction = c.demoExtraction;
    else ({ extraction, model } = await extractRequirements(c.notes));
  } catch (e) {
    console.log(`failed: ${e.message}`);
    continue;
  }
  const r = verifyExtraction(c.notes, extraction);
  const conflicts = r.items.filter((it) => it.kind === 'conflict');
  const questions = r.items.filter((it) => it.kind === 'question');
  const exp = c.expected || {};
  const row = {
    id: c.id,
    model,
    ...r.summary,
    conflictsFound: (exp.conflicts || []).filter((k) => hit(conflicts, k)).length,
    conflictsExpected: (exp.conflicts || []).length,
    questionsFound: (exp.questions || []).filter((k) => hit(questions, k)).length,
    questionsExpected: (exp.questions || []).length,
    gapsFlagged: (exp.gaps || []).filter((a) => r.gaps.find((g) => g.area === a)?.status !== 'covered').length,
    gapsExpected: (exp.gaps || []).length,
    unverifiedItems: r.items.filter((it) => it.status === 'unverified').map((it) => it.text)
  };
  rows.push(row);
  console.log(`done (${row.total} items, ${row.unverified} unverified)`);
}

const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a');
const totals = {
  cases: rows.length,
  items: sum('total'),
  traceable: pct(sum('supported') + sum('partial'), sum('total')),
  unverifiedCaught: sum('unverified'),
  conflictRecall: pct(sum('conflictsFound'), sum('conflictsExpected')),
  questionRecall: pct(sum('questionsFound'), sum('questionsExpected')),
  gapRecall: pct(sum('gapsFlagged'), sum('gapsExpected'))
};

console.log('\nResults');
console.table(rows.map(({ unverifiedItems, model, ...r }) => r));
console.log('Totals', totals);

const md = [
  `# TraceReq eval results`,
  '',
  `Run: ${new Date().toISOString()} | Mode: ${demo ? 'prepared demo drafts' : 'live model'} | Model: ${rows[0]?.model || 'n/a'}`,
  '',
  `- Cases: ${totals.cases}`,
  `- Items drafted: ${totals.items}`,
  `- Traceable to the notes: ${totals.traceable}`,
  `- Items with no real source, caught before review: ${totals.unverifiedCaught} (an AI-only workflow would have shown these as fact)`,
  `- Planted conflicts found: ${totals.conflictRecall}`,
  `- Expected open questions raised: ${totals.questionRecall}`,
  `- Expected NFR gaps flagged: ${totals.gapRecall}`,
  '',
  '| Case | Items | Supported | Close | Assumed | Unverified | Conflicts | Questions | Gaps |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.total} | ${r.supported} | ${r.partial} | ${r.assumed} | ${r.unverified} | ${r.conflictsFound}/${r.conflictsExpected} | ${r.questionsFound}/${r.questionsExpected} | ${r.gapsFlagged}/${r.gapsExpected} |`
  ),
  '',
  '## Items caught as unverified',
  '',
  ...rows.flatMap((r) => r.unverifiedItems.map((t) => `- **${r.id}:** ${t}`)),
  ''
].join('\n');

mkdirSync(join(here, 'results'), { recursive: true });
const stamp = demo ? 'demo' : 'latest';
writeFileSync(join(here, 'results', `${stamp}.json`), JSON.stringify({ totals, rows }, null, 2));
writeFileSync(join(here, 'results', `${stamp}.md`), md);
console.log(`\nSaved eval/results/${stamp}.md and ${stamp}.json`);
