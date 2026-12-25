import test from 'node:test';
import assert from 'node:assert/strict';
import { splitRows, cents, day, key, nearly, statusOf, readMine, readPortal, check, todo, stuck, message, weekly, toCsv, KINDS } from '../src/find.js';

const today = '2026-12-24';
const run = (mine, portal, extra = {}) => {
  const m = readMine(`Invoice,Customer,Date,Amount,PO,Terms\n${mine}`); assert.equal(m.error, ''); assert.deepEqual(m.bad, []);
  const p = readPortal(`Invoice Number,Status,Amount,Date,Work order,Reason\n${portal}`); assert.equal(p.error, ''); assert.deepEqual(p.bad, []);
  return check({ mine: m.items, portals: { Acme: p.items }, today, ...extra });
};
const kinds = (r) => r.results.map((x) => x.kind);
const old = 'OLD1,Paid,1.00,01/01/2026,,';

test('reads quoted cells, tabs and semicolons', () => {
  assert.deepEqual(splitRows('a,b\n"x, ""y""","line\ntwo"').rows, [['a', 'b'], ['x, "y"', 'line\ntwo']]);
  assert.deepEqual(splitRows('a\tb\r\n1\t2').rows, [['a', 'b'], ['1', '2']]);
  assert.deepEqual(splitRows('a;b\n1,5;2').rows, [['a', 'b'], ['1,5', '2']]);
  assert.match(readPortal('Invoice,Status\n"1,Paid').error, /quote/);
});
test('amounts are exact cents, and odd ones are refused', () => {
  assert.equal(cents('$1,234.5'), 123450); assert.equal(cents('19.99'), 1999); assert.equal(cents('(50.00)'), -5000); assert.equal(cents('-$5'), -500);
  for (const x of ['1.234,50', '12,34', 'abc', '', '1.999']) assert.equal(cents(x), null, x);
});
test('dates are US order or ISO, and impossible ones are refused', () => {
  assert.equal(day('12/3/2026'), '2026-12-03'); assert.equal(day('2026-02-28T10:00'), '2026-02-28'); assert.equal(day('1/2/26'), '2026-01-02');
  for (const x of ['24/12/2026', '2/30/2026', 'soon']) assert.equal(day(x), null, x);
});
test('the same number written differently still matches', () => {
  for (const x of ['INV-00123', 'inv 123', 'Invoice #123', '0123', 'INV123']) assert.equal(key(x), '123', x);
  assert.notEqual(key('INVEST-1'), key('EST-1')); assert.notEqual(key('A-12'), key('B-12'));
});
test('one slip in a number is close, two are not', () => {
  assert.ok(nearly('1234', '1243')); assert.ok(nearly('1234', '123')); assert.ok(nearly('1234', '1239')); assert.ok(nearly('1123', '123'));
  assert.ok(!nearly('1234', '1256')); assert.ok(!nearly('12', '13')); assert.ok(!nearly('1234', '1234'));
});
test('statuses that contain a good word but mean a bad thing', () => {
  const want = { 'Not Approved': 'stopped', Unpaid: 'waiting', 'Partially Paid': 'part', 'Payment rejected': 'stopped', 'Approved - on hold': 'stopped', 'Pending approval': 'waiting', 'Approved for payment': 'approved', 'Payment received': 'paid', Paid: 'paid', PAID: 'paid', Voided: 'cancelled', 'Not submitted': 'draft', Zeta: 'unclear', '': 'unclear', 'Awaiting payment': 'waiting', 'Payment Scheduled': 'approved' };
  for (const [k, v] of Object.entries(want)) assert.equal(statusOf(k), v, k);
});
test('missing, stopped, draft, cancelled, paid and fine', () => {
  const r = run(['101,Acme,12/1/2026,100,,', '102,Acme,12/1/2026,200,,', '103,Acme,12/1/2026,300,,', '104,Acme,12/1/2026,400,,', '105,Acme,12/1/2026,500,,', '106,Acme,12/15/2026,600,,'].join('\n'),
    [old, '102,Rejected,200,12/2/2026,,No PO', '103,Draft,300,12/2/2026,,', '104,Cancelled,400,12/2/2026,,', '105,Paid,500,12/2/2026,,', '106,Submitted,600,12/16/2026,,'].join('\n'));
  assert.deepEqual(kinds(r), ['missing', 'stopped', 'draft', 'cancelled', 'paid', 'fine']);
  assert.deepEqual(r.extra.map((e) => e.number), ['OLD1']);
});
test('a customer with no list is not called missing', () => {
  assert.deepEqual(kinds(run('1001,Other Co,12/1/2026,100,,', old)), ['notChecked']);
});
test('an invoice older than the pasted list is not called missing', () => {
  assert.deepEqual(kinds(run('1001,Acme,10/1/2026,100,,\n1002,Acme,12/9/2026,100,,', '900,Paid,5,12/1/2026,,')), ['beforeList', 'missing']);
});
test('customer names match with or without Inc', () => {
  assert.deepEqual(kinds(run('1001,"ACME, Inc.",12/9/2026,100,,', '1001,Paid,100,12/9/2026,,')), ['paid']);
});
test('a mistyped number is found and not called missing or extra', () => {
  const r = run('4512,Acme,12/9/2026,875.25,,', `${old}\n4521,Submitted,875.25,12/9/2026,,`);
  assert.deepEqual(kinds(r), ['typo']); assert.equal(r.results[0].portal.number, '4521'); assert.ok(!r.extra.some((e) => e.number === '4521'));
});
test('same order and amount is enough even when the number is very different', () => {
  assert.deepEqual(kinds(run('4512,Acme,12/9/2026,875.25,PO 77,', `${old}\nXX9,Submitted,875.25,12/9/2026,0077,`)), ['typo']);
});
test('a near number with another amount is still missing', () => {
  assert.deepEqual(kinds(run('4512,Acme,12/9/2026,875.25,,', `${old}\n4513,Submitted,90,12/9/2026,,`)), ['missing']);
});
test('monthly invoices of one amount: a next number that is ours is never taken for a typo', () => {
  assert.deepEqual(kinds(run('4512,Acme,12/9/2026,500,,\n4513,Acme,12/9/2026,500,,', `${old}\n4513,Approved,500,12/9/2026,,`)), ['missing', 'fine']);
});
test('two possible fits are left to the person, in either direction', () => {
  assert.deepEqual(kinds(run('4512,Acme,12/9/2026,500,,', `${old}\n4511,Submitted,500,12/9/2026,,\n4522,Submitted,500,12/9/2026,,`)), ['maybe']);
  const r = run('4512,Acme,12/9/2026,500,,\n4513,Acme,12/9/2026,500,,', `${old}\n4511,Submitted,500,12/9/2026,,`);
  assert.deepEqual(kinds(r), ['maybe', 'maybe']);
});
test('amount, double, part, overdue, slow and unclear', () => {
  const r = run(['1,Acme,12/1/2026,100,,', '2,Acme,12/1/2026,100,,', '3,Acme,12/1/2026,100,,', '4,Acme,11/1/2026,100,,30', '5,Acme,12/1/2026,100,,60', '6,Acme,12/1/2026,100,,'].join('\n'),
    ['1,Approved,90,12/1/2026,,', '2,Approved,100,12/1/2026,,', '2,Submitted,100,12/2/2026,,', '3,Partially paid,100,12/1/2026,,', '4,Approved,100,11/1/2026,,', '5,Submitted,100,12/1/2026,,', '6,Zeta,100,12/1/2026,,'].join('\n'));
  assert.deepEqual(kinds(r), ['amount', 'double', 'part', 'overdue', 'slow', 'unclear']);
  assert.equal(r.results[0].gap, 1000); assert.equal(r.results[3].late, 23); assert.equal(r.results[4].waited, 23);
});
test('another invoice mistyped as a number we also use is told apart', () => {
  assert.deepEqual(kinds(run('4512,Acme,12/9/2026,700,,\n4521,Acme,12/9/2026,300,,', `${old}\n4521,Approved,300,12/9/2026,,\n4521,Approved,700,12/9/2026,,`)), ['typo', 'fine']);
  assert.deepEqual(kinds(run('4521,Acme,12/9/2026,300,,', '4521,Approved,300,12/9/2026,,\n4521,Approved,700,12/9/2026,,')), ['double']);
});
test('a resend after a rejection is not a double', () => {
  assert.deepEqual(kinds(run('7,Acme,12/14/2026,100,,', '7,Rejected,100,12/14/2026,,No PO\n7,Submitted,100,12/20/2026,,')), ['fine']);
});
test('due on the day is not late', () => {
  assert.deepEqual(kinds(run('7,Acme,11/24/2026,100,,30', '7,Approved,100,11/24/2026,,')), ['fine']);
});
test('a number used twice in the own list is flagged, not guessed', () => {
  assert.deepEqual(kinds(run('7,Acme,12/14/2026,100,,\nINV-7,Acme,12/15/2026,200,,', '7,Approved,100,12/14/2026,,')), ['sameNumber', 'sameNumber']);
});
test('bad rows are reported with their line, not dropped in silence', () => {
  const m = readMine('Invoice #,Customer,Invoice Date,Total,Terms\n1,A,12/1/2026,10,Net 45\n2,A,31/12/2026,10,\n3,A,12/1/2026,-5,\n4,A,12/1/2026,10,2% 10 net thirty');
  assert.equal(m.items[0].terms, 45); assert.deepEqual(m.bad.map((b) => [b.row, b.why]), [[3, 'date not understood'], [4, 'credit or zero, not chased'], [5, 'terms not understood']]);
  assert.match(readMine('1,A,12/1/2026,10').error, /name the columns/);
});
test('the list puts the biggest lost money first and adds it up', () => {
  const r = run('1,Acme,12/1/2026,100,,\n2,Acme,12/1/2026,900,,\n3,Acme,12/1/2026,5000,,', `${old}\n3,Approved,4990,12/1/2026,,`);
  assert.deepEqual(todo(r.results).map((x) => x.number), ['2', '1', '3']); assert.equal(stuck(r.results), 101000);
  assert.match(weekly(r, today), /3 need work, \$1,010\.00 held up/);
});
test('every kind has words, and messages carry the facts', () => {
  const r = run('1,Acme,12/1/2026,1234.5,PO 9,', `${old}\n1,Rejected,1234.5,12/2/2026,,Missing photos`);
  assert.match(message(r.results[0]), /Missing photos[\s\S]*\$1,234\.50[\s\S]*PO 9/);
  assert.equal(message({ kind: 'fine' }), ''); for (const k of Object.values(KINDS)) assert.ok(k.tag && k.say && k.tone);
});
test('a due date in the list wins over the terms, and a "Term" column is read', () => {
  const m = readMine('Num,Customer,Date,Term,Due Date,Amount\n2044,Acme,11/2/2026,Net 60,1/1/2027,"2,415.50"\n2045,Acme,11/2/2026,Net 30,,100');
  assert.deepEqual(m.bad, []); assert.deepEqual(m.items.map((x) => [x.terms, x.due]), [[60, '2027-01-01'], [30, null]]);
  const r = check({ mine: m.items, portals: { Acme: readPortal('Invoice,Status\n2044,Approved\n2045,Approved').items }, today });
  assert.deepEqual(r.results.map((x) => [x.kind, x.due]), [['fine', '2027-01-01'], ['overdue', '2026-12-02']]);
  assert.deepEqual(readMine('Invoice,Customer,Date,Amount,Due\n1,A,12/1/2026,10,11/1/2026').bad.map((b) => b.why), ['due date before the invoice date']);
});
test('reads a report grouped by customer, under a title, and skips its totals', () => {
  const m = readMine(['Acme Cleaning LLC', 'Open Invoices', ',Date,Num,Term,Due Date,Open Balance', 'Northside Grocers', ',11/02/2026,2044,Net 60,01/01/2027,"2,415.50"',
    'Total for Northside Grocers,,,,,"2,415.50"', 'Total Cleaning Co', ',12/01/2026,2050,Net 30,,100', ',,,,,"2,515.50"', 'TOTAL,,,,,"2,515.50"'].join('\n'));
  assert.equal(m.error, ''); assert.deepEqual(m.bad, []);
  assert.deepEqual(m.items.map((x) => [x.customer, x.number, x.amount, x.row]), [['Northside Grocers', '2044', 241550, 5], ['Total Cleaning Co', '2050', 10000, 8]]);
  assert.equal(readMine('Invoice,Customer,Date,Amount\n1,Total,12/1/2026,10').items[0].customer, 'Total');
  assert.match(readMine('Invoice,Date,Amount\n1,12/1/2026,10').error, /Missing: customer/);
});
test('the work list saves as CSV, with formulas made harmless', () => {
  const r = run('1,Acme,12/1/2026,100,,\n@SUM(A1),Acme,12/1/2026,50,,\n3,Acme,12/1/2026,70,,', `${old}\n3,Paid,70,12/2/2026,,`);
  const csv = toCsv(r.results, (x) => (x.number === '1' ? 7 : '')).split('\r\n');
  assert.equal(csv[0], 'Invoice,Customer,Amount,Due,Problem,What to do,Days stuck');
  assert.equal(csv[1], '1,Acme,100.00,12/31/2026,Not on the site,"Submit it, then keep the confirmation.",7');
  assert.match(csv[2], /^'@SUM\(A1\),Acme,50\.00,/); assert.equal(csv.length, 3);
});
