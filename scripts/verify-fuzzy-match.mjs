import assert from 'node:assert/strict';
import { mergeSuggestions, rankItemSuggestions } from '../src/lib/fuzzyMatch.ts';

const sampleSuggestions = [
  { item: 'Kopi & Toast', category: 'Food & Beverage', count: 5, lastAmount: 4.2, lastMode: 'individual' },
  { item: 'Hawker Chicken Rice', category: 'Food & Beverage', count: 3, lastAmount: 6.5, lastMode: 'individual' },
  { item: 'Song Fa Bak Kut Teh @ Mandai', category: 'Food & Beverage', count: 2, lastAmount: 10.7, lastMode: 'individual' },
  { item: 'MRT Top-up', category: 'Transportation', count: 6, lastAmount: 20, lastMode: 'individual' },
  { item: 'Starbucks @ Mall', category: 'Food & Beverage', count: 2, lastAmount: 6.8, lastMode: 'individual' },
  { item: 'Supermarket Groceries', category: 'Food & Beverage', count: 4, lastAmount: 36.8, lastMode: 'shared' },
];

// 1. Exact prefix match
const prefix = rankItemSuggestions('kopi', sampleSuggestions);
assert.equal(prefix[0]?.item, 'Kopi & Toast');
assert.equal(prefix[0]?.matchKind, 'prefix');

// 2. Typo autocorrect (transposition + missing letter)
const typo1 = rankItemSuggestions('koip', sampleSuggestions);
assert.equal(typo1[0]?.item, 'Kopi & Toast', 'koip should autocorrect to Kopi & Toast');
assert.equal(typo1[0]?.matchKind, 'typo');

const typo2 = rankItemSuggestions('chiken rice', sampleSuggestions);
assert.equal(typo2[0]?.item, 'Hawker Chicken Rice', 'chiken rice should match Hawker Chicken Rice');

const typo3 = rankItemSuggestions('strabucks', sampleSuggestions);
assert.equal(typo3[0]?.item, 'Starbucks @ Mall', 'strabucks should match Starbucks @ Mall');

// 3. Missing spaces
const spaceless = rankItemSuggestions('songfa', sampleSuggestions);
assert.equal(spaceless[0]?.item, 'Song Fa Bak Kut Teh @ Mandai');

// 4. Out-of-order tokens
const reordered = rankItemSuggestions('mandai bak', sampleSuggestions);
assert.equal(reordered[0]?.item, 'Song Fa Bak Kut Teh @ Mandai');

// 5. Newly learned item merged immediately and matched with typos
const merged = mergeSuggestions(
  sampleSuggestions,
  [],
  [{ item: 'Nasi Lemak Corner', category: 'Food & Beverage', count: 1, lastAmount: 7.5, lastMode: 'individual' }]
);
const learnedMatch = rankItemSuggestions('nasi lmak', merged);
assert.equal(learnedMatch[0]?.item, 'Nasi Lemak Corner');

// 6. Unrelated new item should NOT trigger false autocorrect
const unrelated = rankItemSuggestions('Dental Clinic', merged);
assert.equal(unrelated.length, 0, 'Unrelated new name must not produce false autocorrect suggestions');

console.log('ALL 6 FUZZY MATCH & AUTOCORRECT TESTS PASSED!');
