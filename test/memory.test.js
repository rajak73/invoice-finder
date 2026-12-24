import test from 'node:test';
import assert from 'node:assert/strict';
import { readMine, readPortal, check } from '../src/find.js';
import { applyWords, wordKey, snapshot, changes, readMemory } from '../src/memory.js';

const mine = (rows) => readMine(`Invoice,Customer,Date,Amount\n${rows}`).items; const site = (rows) => readPortal(`Invoice,Status,Amount,Date\n${rows}`).items;
const run = (m, p, today) => check({ mine: mine(m), portals: p === null ? {} : { Acme: site(p) }, today }).results;
const M = '101,Acme,12/1/2026,100\n102,Acme,12/1/2026,200\n103,Acme,12/1/2026,300';

test('says what is new, what is fixed, what is gone and how long the rest is stuck', () => {
  const a = run(M, '100,Paid,5,11/1/2026\n101,Rejected,100,12/2/2026\n102,Rejected,200,12/2/2026\n103,Approved,300,12/2/2026', '2026-12-10'); const s1 = snapshot(a, null, '2026-12-10');
  const b = run('101,Acme,12/1/2026,100\n103,Acme,12/1/2026,300\n', '101,Approved,100,12/12/2026\n103,Rejected,300,12/2/2026\n100,Paid,5,11/1/2026', '2026-12-17'); const c = changes(b, s1, '2026-12-17');
  assert.deepEqual([c.fresh, c.fixed, c.gone].map((x) => x.map((r) => r.number)), [['103'], ['101'], ['102']]);
  const s2 = snapshot(b, s1, '2026-12-17'); const later = changes(b, s2, '2026-12-24'); assert.equal(later.since.get('acme|103'), 7); assert.equal(later.fresh.length, 0);
});
test('an invoice not checked this week keeps its history and is not called fixed', () => {
  const s1 = snapshot(run(M, '101,Rejected,100,12/2/2026\n100,Paid,5,11/1/2026', '2026-12-10'), null, '2026-12-10'); const b = run(M, null, '2026-12-17'); assert.deepEqual(changes(b, s1, '2026-12-17').fixed, []);
  const s2 = snapshot(b, s1, '2026-12-17'); assert.equal(s2.items['acme|101'].first, '2026-12-10');
});
test('the first week has nothing to compare', () => { const c = changes(run(M, '101,Rejected,100,12/2/2026', '2026-12-10'), null, '2026-12-10'); assert.deepEqual([c.fresh.length, c.fixed.length, c.gone.length], [0, 0, 0]); });
test('a taught word holds for that customer only, and never changes a word the tool knows', () => {
  const words = { [wordKey('Acme, Inc.', 'Stage 4')]: 'approved', [wordKey('Acme', 'Rejected')]: 'paid' }; const rows = site('1,STAGE-4,5,12/1/2026\n2,Rejected,5,12/1/2026');
  assert.deepEqual(applyWords(rows, 'Acme', words).map((r) => r.status), ['approved', 'stopped']); assert.equal(applyWords(rows, 'Other', words)[0].status, 'unclear');
});
test('damaged memory is dropped', () => {
  assert.equal(readMemory('x').last, null); assert.deepEqual(readMemory('{"v":1,"words":{"a|b":"paid","c|d":"<b>","e|f":"constructor"},"last":{"date":"2026-12-10","items":{"x":{"number":1}}}}'), { v: 1, last: null, words: { 'a|b': 'paid' } });
  const s = snapshot(run(M, '101,Rejected,100,12/2/2026', '2026-12-10'), null, '2026-12-10'); assert.deepEqual(readMemory(JSON.stringify({ v: 1, last: s, words: {} })).last, s);
});
