// What the tool remembers between weeks: last week's findings, and what each site's own status words mean.
import { KINDS, customerKey, key, daysBetween } from './find.js';

export const MEANS = { waiting: 'Waiting for approval', approved: 'Approved', paid: 'Paid', part: 'Part paid', stopped: 'Rejected or on hold', draft: 'Not sent yet', cancelled: 'Cancelled' };
const word = (s) => String(s ?? '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
export const wordKey = (customer, text) => `${customerKey(customer)}|${word(text)}`;
export const idOf = (r) => `${customerKey(r.customer)}|${key(r.number)}`;

/** Uses a meaning the person gave to a site's own word. Only words the tool does not know can be taught. */
export const applyWords = (rows, customer, words) => rows.map((r) => (r.status === 'unclear' && r.statusText && words[wordKey(customer, r.statusText)] ? { ...r, status: words[wordKey(customer, r.statusText)], taught: true } : r));

/** Keeps the day each problem was first seen, so that the page can say how long it has been stuck. */
export function snapshot(results, last, today) {
  const items = {};
  for (const r of results) { const id = idOf(r); const was = last?.items[id]; const act = KINDS[r.kind].act; const seen = act && was?.act && was.first ? was.first : today;
    items[id] = r.kind === 'notChecked' && was ? was : { number: r.number, customer: r.customer, amount: r.amount, kind: r.kind, act, first: act ? seen : null }; }
  return { date: today, items };
}

/** What moved since the last saved week. An invoice that wasn't checked this time is never called fixed. */
export function changes(results, last, today) {
  const out = { fresh: [], fixed: [], gone: [], since: new Map() }; if (!last) return out; const here = new Set();
  for (const r of results) { const id = idOf(r); here.add(id); const was = last.items[id]; const act = KINDS[r.kind].act;
    if (act) { if (was?.act && was.first) { if (daysBetween(was.first, today) > 0) out.since.set(id, daysBetween(was.first, today)); } else out.fresh.push(r); } else if (was?.act && ['fine', 'paid'].includes(r.kind)) out.fixed.push({ ...r, was: was.kind }); }
  for (const [id, was] of Object.entries(last.items)) if (was.act && !here.has(id)) out.gone.push(was);
  return out;
}

const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
/** Accepts only data shaped like ours, so that a damaged store can't break the page. */
export function readMemory(json) {
  const none = { v: 1, last: null, words: {} }; let m; try { m = JSON.parse(json); } catch { return none; } if (m?.v !== 1) return none;
  const words = Object.fromEntries(Object.entries(m.words && typeof m.words === 'object' ? m.words : {}).filter(([, v]) => Object.hasOwn(MEANS, v)));
  const items = m.last?.items; const ok = isDay(m.last?.date) && items && typeof items === 'object' && Object.values(items).every((x) => x && typeof x.number === 'string' && typeof x.customer === 'string' && Number.isInteger(x.amount) && Object.hasOwn(KINDS, x.kind) && typeof x.act === 'boolean' && (x.first === null || isDay(x.first)));
  return { v: 1, last: ok ? { date: m.last.date, items } : null, words };
}
