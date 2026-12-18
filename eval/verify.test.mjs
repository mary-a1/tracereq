// Unit tests for the verification engine. No API key needed.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findQuote, findVagueTerms, verifyExtraction } from '../lib/verify.js';
import { SAMPLES } from '../lib/samples.js';

const notes = `Dana (Product): We want the bot to use the customer's preferred name if they have one on file.
Leila: The legal name must still be used anywhere we confirm identity.`;

test('exact quote is supported, ignoring case and punctuation', () => {
  const r = findQuote(notes, "we want the bot to use the customers preferred name");
  assert.equal(r.status, 'supported');
  assert.ok(notes.slice(r.range[0], r.range[1]).startsWith('We want the bot'));
});

test('curly quotes and extra spaces still match', () => {
  const r = findQuote(notes, 'the customer’s   preferred name if they have one');
  assert.equal(r.status, 'supported');
});

test('a close paraphrase is a partial match', () => {
  const r = findQuote(notes, 'The legal name must be used anywhere we confirm identity.');
  assert.equal(r.status, 'partial');
});

test('an invented quote is unverified', () => {
  const r = findQuote(notes, 'Customers want their nickname synced across every device.');
  assert.equal(r.status, 'unverified');
});

test('a null quote is an assumption, not a failure', () => {
  assert.equal(findQuote(notes, null).status, 'assumed');
});

test('very short quotes cannot be verified', () => {
  assert.equal(findQuote(notes, 'legal name').status, 'unverified');
});

test('vague terms are found as whole words only', () => {
  assert.deepEqual(findVagueTerms('The page should load quickly and be easy to use.'), ['quickly', 'easy']);
  assert.deepEqual(findVagueTerms('Breakfast menu'), []);
});

test('a conflict with one invented side is unverified', () => {
  const r = verifyExtraction(notes, {
    conflicts: [{ description: 'x', quote_a: 'The legal name must still be used anywhere we confirm identity.', quote_b: 'Leila wants to remove legal names from all screens today.' }]
  });
  assert.equal(r.items[0].status, 'unverified');
});

test('every planted mistake in the demo samples is caught', () => {
  for (const s of SAMPLES) {
    const r = verifyExtraction(s.notes, s.demoExtraction);
    assert.ok(r.summary.unverified >= 1, `${s.id}: invented story should be unverified`);
  }
});

test('expected gaps are flagged for every sample', () => {
  for (const s of SAMPLES) {
    const r = verifyExtraction(s.notes, s.demoExtraction);
    for (const area of s.expected.gaps) {
      const g = r.gaps.find((x) => x.area === area);
      assert.notEqual(g.status, 'covered', `${s.id}: ${area} should be flagged`);
    }
  }
});
