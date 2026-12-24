// Makes up invoice lists with known mistakes and counts how many the tool finds.
import { check } from '../src/find.js';
function rng(seed) { let s = seed; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const day = (n) => new Date(Date.UTC(2026, 10, 1) + n * 86400000).toISOString().slice(0, 10);

export function firm(seed, sameAmounts) {
  const r = rng(seed); const mine = [], portal = [], truth = new Map(); let n = 1000 + Math.floor(r() * 8000);
  portal.push({ number: 'START', status: 'paid', statusText: 'Paid', amount: 100, date: '2026-10-01', order: '', reason: '' });
  for (let i = 0; i < 80; i++) {
    n += r() < sameAmounts ? 1 : 1 + Math.floor(r() * 4); const number = String(n);
    const amount = r() < sameAmounts ? 45000 : 5000 + Math.floor(r() * 400000);
    const d = Math.floor(r() * 45); const order = r() < 0.6 ? String(70000 + i) : '';
    mine.push({ number, customer: 'Acme', date: day(d), amount, order, terms: 90 });
    const row = { number: `INV-${number.padStart(6, '0')}`, status: 'approved', statusText: 'Approved', amount, date: day(d + 1), order, reason: '' };
    const roll = r();
    if (roll < 0.05) { truth.set(number, 'missing'); continue; }
    if (roll < 0.1) { const at = Math.floor(r() * (number.length - 1)); const c = number.split(''); [c[at], c[at + 1]] = [c[at + 1], c[at]]; if (c.join('') !== number) { row.number = c.join(''); truth.set(number, 'typo'); } }
    else if (roll < 0.14) { row.status = 'stopped'; row.statusText = 'Rejected'; truth.set(number, 'stopped'); }
    else if (roll < 0.18) { row.amount -= 1000; truth.set(number, 'amount'); }
    portal.push(row);
  }
  return { mine, portal, truth };
}
for (const [label, same] of [['Varied amounts', 0], ['Half the invoices for one fixed amount', 0.5]]) {
  const c = {}; let clean = 0, wrong = 0;
  for (let s = 1; s <= 300; s++) {
    const f = firm(s, same); const { results } = check({ mine: f.mine, portals: { Acme: f.portal }, today: '2026-12-24' });
    for (const x of results) {
      const t = f.truth.get(x.number);
      if (!t) { clean++; if (x.kind !== 'fine') wrong++; continue; }
      c[t] ??= { all: 0, right: 0, flagged: 0 }; c[t].all++; if (x.kind === t) c[t].right++; if (!['fine', 'paid', 'beforeList', 'notChecked'].includes(x.kind)) c[t].flagged++;
    }
  }
  console.log(`\n${label}: 300 made-up firms, 80 invoices each`);
  for (const [k, v] of Object.entries(c)) console.log(`  ${k.padEnd(8)} flagged ${(100 * v.flagged / v.all).toFixed(1)}%, named right ${(100 * v.right / v.all).toFixed(1)}% of ${v.all}`);
  console.log(`  good invoices flagged by mistake: ${wrong} of ${clean} (${(100 * wrong / clean).toFixed(2)}%)`);
}
