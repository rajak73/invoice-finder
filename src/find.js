// Compares a firm's own invoice list with what a customer's payment website shows.

const DAY = 86400000;
export const MAX_ROWS = 5000;

// ---------- reading what people paste ----------

export function splitRows(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = src.split('\n').find((l) => l.trim()) ?? '';
  const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') endRow();
    else cell += c;
  }
  endRow();
  return { rows, unclosed: quoted };
}

// US amounts in whole cents. Returns null when unsure, such as 1.234,50.
export function cents(v) {
  let s = String(v ?? '').trim().replace(/^(USD|US\$|\$)\s*/i, '').replace(/\s*USD$/i, '');
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (/^-/.test(s)) { sign = -sign; s = s.slice(1); }
  s = s.replace(/^\$/, '').trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.replace(/,/g, '').split('.');
  return sign * (Number(w) * 100 + Number(f.padEnd(2, '0')));
}

// Takes 2026-12-24 or the US order 12/24/2026. Returns 2026-12-24, or null.
export function day(v) {
  const s = String(v ?? '').trim().replace(/[T ]\d{1,2}:.*$/, '');
  let y, m, d, x;
  if (/^\d{5}(\.\d+)?$/.test(s)) { const n = Math.floor(Number(s)); return n >= 36526 && n < 73051 ? new Date((n - 25569) * DAY).toISOString().slice(0, 10) : null; } // a date cell from Excel
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, m, d] = x;
  else if ((x = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s))) { [, m, d, y] = x; if (y.length === 2) y = `20${y}`; }
  else return null;
  const t = new Date(Date.UTC(+y, m - 1, +d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null;
}
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const addDays = (a, n) => new Date(Date.parse(a) + n * DAY).toISOString().slice(0, 10);

const NAMES = {
  number: ['invoice number', 'invoice no', 'invoice', 'invoice #', 'invoice id', 'inv', 'inv no', 'inv #', 'inv number', 'number', 'num', 'no', 'supplier invoice', 'vendor invoice', 'vendor invoice number', 'document number', 'reference'],
  customer: ['customer', 'client', 'customer name', 'bill to', 'name'],
  date: ['invoice date', 'date', 'submitted', 'submitted date', 'date submitted', 'created', 'created date', 'received', 'received date'],
  amount: ['amount', 'invoice amount', 'total', 'invoice total', 'total amount', 'open balance', 'balance'],
  order: ['po', 'po number', 'po no', 'po #', 'purchase order', 'work order', 'work order number', 'wo', 'wo number', 'wo #', 'tracking number', 'job', 'job number'],
  terms: ['terms', 'term', 'net days', 'payment terms'],
  due: ['due date', 'due', 'due on', 'date due'],
  status: ['status', 'invoice status', 'state', 'payment status'],
  reason: ['reason', 'rejection reason', 'reject reason', 'comment', 'comments', 'notes', 'note'],
};
const clean = (h) => h.toLowerCase().replace(/[._:]/g, ' ').replace(/\s+/g, ' ').trim();

function columns(head, wanted) {
  const at = {}; const used = new Set(); const h = head.map(clean);
  for (const key of wanted) for (const name of NAMES[key]) {
    const i = h.findIndex((x, j) => x === name && !used.has(j));
    if (i >= 0) { at[key] = i; used.add(i); break; }
  }
  return at;
}

// A total line has no invoice number, and says "Total for Acme" or, once other columns are left out, holds only amounts.
// "Total Cleaning" is a customer, not a total.
const TOTAL = /^((grand|sub) ?)?totals?( for .*)?:?$/i;
const isTotal = (r) => r.some((c) => TOTAL.test(c)) || r.filter(Boolean).every((c) => cents(c) !== null);
// A line with one cell of words, such as the customer above its invoices in a grouped report.
const labelOf = (r) => {
  const full = r.filter(Boolean);
  return full.length === 1 && /\p{L}/u.test(full[0]) && !TOTAL.test(full[0]) ? full[0] : '';
};

/** label: a column that a grouped report gives on a line of its own, above the rows it belongs to. */
function readList(text, { wanted, needed, label, build }) {
  const { rows, unclosed } = splitRows(text);
  if (!rows.length) return { items: [], bad: [], error: 'Nothing to read yet.' };
  if (unclosed) return { items: [], bad: [], error: 'A quote mark is opened and never closed, so the rows can\'t be told apart.' };
  // Reports often start with a title, so the column names may be a few lines down.
  const fits = (r) => { const at = columns(r, wanted); return needed.every((k) => k === label || at[k] !== undefined); };
  const top = Math.max(0, rows.slice(0, 30).findIndex(fits));
  const at = columns(rows[top], wanted); const body = rows.slice(top + 1);
  const grouped = label && at[label] === undefined && body.some(labelOf);
  const missing = needed.filter((k) => at[k] === undefined && !(k === label && grouped));
  if (missing.length) return { items: [], bad: [], error: `A line near the top must name the columns. Missing: ${missing.join(', ')}.` };
  if (body.length > MAX_ROWS) return { items: [], bad: [], error: `That is more than ${MAX_ROWS} rows. Paste a shorter period.` };
  const items = [], bad = []; let group = '';
  body.forEach((r, i) => {
    const row = top + i + 2; const get = (k) => (at[k] === undefined ? '' : r[at[k]] ?? '') || (k === label ? group : '');
    if (grouped && labelOf(r)) { group = labelOf(r); return; }
    if (!get('number') && isTotal(r)) return;
    const out = build(get);
    if (typeof out === 'string') bad.push({ row, why: out, text: r.join(' | ').slice(0, 120) }); else items.push({ ...out, row });
  });
  return { items, bad, error: '' };
}

const termDays = (v) => { const s = String(v).trim(); if (/^(due )?(on|upon) receipt$/i.test(s)) return 0; const x = /(\d{1,3})\s*(days?)?$/i.exec(s); return x ? Number(x[1]) : null; };

export const readMine = (text, defaultTerms = 30) => readList(text, {
  wanted: ['number', 'customer', 'date', 'amount', 'order', 'terms', 'due'], needed: ['number', 'customer', 'date', 'amount'], label: 'customer',
  build(get) {
    const number = get('number'), customer = get('customer'), date = day(get('date')), amount = cents(get('amount'));
    if (!number) return 'no invoice number'; if (!customer) return 'no customer';
    if (!date) return 'date not understood'; if (amount === null) return 'amount not understood';
    if (amount <= 0) return 'credit or zero, not chased';
    const t = termDays(get('terms'));
    if (get('terms') && t === null) return 'terms not understood';
    const due = get('due') ? day(get('due')) : null;
    if (get('due') && !due) return 'due date not understood'; if (due && due < date) return 'due date before the invoice date';
    return { number, customer, date, amount, order: get('order'), terms: t ?? defaultTerms, due };
  },
});

export const readPortal = (text) => readList(text, {
  wanted: ['number', 'status', 'amount', 'date', 'order', 'reason'], needed: ['number', 'status'],
  build(get) {
    const number = get('number'); if (!number) return 'no invoice number';
    const amount = get('amount') ? cents(get('amount')) : null; if (get('amount') && amount === null) return 'amount not understood';
    const date = get('date') ? day(get('date')) : null; if (get('date') && !date) return 'date not understood';
    return { number, statusText: get('status'), status: statusOf(get('status')), amount, date, order: get('order'), reason: get('reason') };
  },
});

// Portals each use their own words. Anything not recognised stays "unclear" and is shown to the person.
export function statusOf(text) {
  const s = String(text ?? '').toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (!s) return 'unclear';
  if (/\b(void(ed)?|cancell?ed|withdrawn|deleted)\b/.test(s)) return 'cancelled';
  if (/\b(reject(ed)?|declined|denied|disputed?|returned|failed|on hold|hold|not approved|disapproved|exception|error|invalid)\b/.test(s)) return 'stopped';
  if (/\b(part(ial(ly)?|ly)?|short) ?paid\b|\bpartial payment\b/.test(s)) return 'part';
  if (/\b(draft|unsubmitted|not submitted|not sent|incomplete|saved)\b/.test(s)) return 'draft';
  if (/\bpayment received\b/.test(s)) return 'paid';
  if (/\b(unpaid|not paid|awaiting|pending|in review|under review|review|submitted|received|processing|in process|open|new|sent|in progress|unapproved)\b/.test(s)) return 'waiting';
  if (/\b(approved|scheduled|ready for payment|accepted|authori[sz]ed)\b/.test(s)) return 'approved';
  if (/\b(paid|settled|payment (sent|issued|complete)|remitted)\b/.test(s)) return 'paid';
  return 'unclear';
}

// ---------- matching ----------

// INV-00123, inv 123 and 123 are the same number.
export function key(n) {
  const s = String(n).toUpperCase().replace(/^\s*(INVOICE|INV)\b[\s#.:-]*/, '').replace(/^INV(?=\d)/, '').replace(/[^A-Z0-9]/g, '');
  return s.replace(/^0+(?=.)/, '') || String(n).toUpperCase();
}
const orderKey = (n) => String(n ?? '').toUpperCase().replace(/^(PO|WO)(?=[\s#.:-]*\d)/, '').replace(/[^A-Z0-9]/g, '').replace(/^0+(?=.)/, '');
export const customerKey = (n) => String(n ?? '').toLowerCase().replace(/[.,]/g, ' ').replace(/\b(inc|llc|ltd|corp|co)\b/g, ' ').replace(/\s+/g, ' ').trim();

// One wrong, missing, extra or swapped character.
export function nearly(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]);
}

/**
 * mine: rows from readMine. portals: { [customer name]: rows from readPortal }.
 * An invoice for a customer with no list is "notChecked", never "missing".
 */
export function check({ mine, portals, today, slowDays = 10 }) {
  const lists = new Map(Object.entries(portals).map(([c, rows]) => [customerKey(c), { rows, used: new Set(), first: rows.map((r) => r.date).filter(Boolean).sort()[0] ?? null }]));
  const count = new Map(); for (const m of mine) { const k = `${customerKey(m.customer)}|${key(m.number)}`; count.set(k, (count.get(k) ?? 0) + 1); }
  const results = new Array(mine.length); const later = [], loose = [];

  mine.forEach((m, i) => {
    const list = lists.get(customerKey(m.customer));
    const due = m.due ?? addDays(m.date, m.terms); // a due date in the list wins over the terms
    const base = { ...m, due, late: Math.max(0, daysBetween(due, today)) };
    if (count.get(`${customerKey(m.customer)}|${key(m.number)}`) > 1) { results[i] = { ...base, kind: 'sameNumber', portal: null }; if (list) list.rows.forEach((r, j) => key(r.number) === key(m.number) && list.used.add(j)); return; }
    if (!list) { results[i] = { ...base, kind: 'notChecked', portal: null }; return; }
    const hits = list.rows.map((r, j) => [r, j]).filter(([r]) => key(r.number) === key(m.number));
    if (!hits.length) { later.push([i, base, list]); return; }
    // Another invoice mistyped as this number shows up here with its own amount, so it stays free to be claimed below.
    const same = hits.filter(([r]) => r.amount === null || r.amount === m.amount);
    const keep = same.length ? same : hits;
    keep.forEach(([, j]) => list.used.add(j));
    if (keep.length < hits.length) loose.push([i, base, list, hits]);
    results[i] = { ...base, ...judge(m, keep.map(([r]) => r), today, slowDays, base.late) };
  });

  // Only entries that no invoice number claimed can be a mistyped one. A pair must be the only fit on both sides.
  const fits = later.map(([, base, list]) => list.rows.map((r, j) => j).filter((j) => !list.used.has(j) && alike(base, list.rows[j])));
  later.forEach(([i, base, list], n) => {
    const own = fits[n]; const j = own[0];
    const rivals = later.filter(([, , l], x) => l === list && x !== n && fits[x].some((f) => own.includes(f))).length;
    if (own.length === 1 && !rivals) { results[i] = { ...base, kind: 'typo', portal: list.rows[j] }; return; }
    if (own.length) { results[i] = { ...base, kind: 'maybe', portal: null, candidates: own.map((x) => list.rows[x].number) }; return; }
    results[i] = { ...base, kind: list.first && base.date < list.first ? 'beforeList' : 'missing', portal: null };
  });
  later.forEach(([i, , list], n) => { if (['typo', 'maybe'].includes(results[i].kind)) fits[n].forEach((j) => list.used.add(j)); });
  loose.forEach(([i, base, list, hits]) => {
    const own = hits.filter(([r, j]) => !list.used.has(j) || r.amount === null || r.amount === base.amount);
    own.forEach(([, j]) => list.used.add(j));
    results[i] = { ...base, ...judge(base, own.map(([r]) => r), today, slowDays, base.late) };
  });

  const extra = [];
  for (const [c] of Object.entries(portals)) { const l = lists.get(customerKey(c)); l.rows.forEach((r, j) => { if (!l.used.has(j) && r.status !== 'cancelled') extra.push({ ...r, customer: c }); }); }
  return { results, extra };
}

function alike(m, r) {
  if (r.status === 'cancelled') return false;
  const sameAmount = r.amount !== null && r.amount === m.amount;
  const sameOrder = !!orderKey(m.order) && orderKey(m.order) === orderKey(r.order);
  const near = nearly(key(m.number), key(r.number));
  return (sameAmount && sameOrder) || (sameAmount && near);
}

function judge(m, rows, today, slowDays, late) {
  const live = rows.filter((r) => r.status !== 'cancelled');
  if (!live.length) return { kind: 'cancelled', portal: rows[0] };
  // A rejected copy followed by a good one is a normal resend, not a double.
  const going = live.filter((r) => r.status !== 'stopped' && r.status !== 'draft');
  if (going.length > 1) return { kind: 'double', portal: going[0], copies: going.length };
  const r = going[0] ?? live[live.length - 1];
  if (r.status === 'stopped') return { kind: 'stopped', portal: r };
  if (r.status === 'draft') return { kind: 'draft', portal: r };
  if (r.amount !== null && r.amount !== m.amount) return { kind: 'amount', portal: r, gap: m.amount - r.amount };
  if (r.status === 'part') return { kind: 'part', portal: r };
  if (r.status === 'unclear') return { kind: 'unclear', portal: r };
  if (r.status === 'paid') return { kind: 'paid', portal: r };
  if (late > 0) return { kind: 'overdue', portal: r };
  if (r.status === 'waiting' && r.date && daysBetween(r.date, today) > slowDays) return { kind: 'slow', portal: r, waited: daysBetween(r.date, today) };
  return { kind: 'fine', portal: r };
}

// ---------- what to do ----------

export const money = (c) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const usDay = (d) => { const [y, m, x] = d.split('-'); return `${+m}/${+x}/${y}`; };

export const KINDS = {
  missing: { order: 1, act: true, tag: 'Not on the site', tone: 'fail', say: () => 'It isn\'t in the list you pasted, so the customer may never pay it.', next: 'Submit it, then keep the confirmation.' },
  stopped: { order: 1, act: true, tag: 'Stopped', tone: 'fail', say: (r) => (r.portal.reason ? `The site says "${r.portal.statusText}": ${r.portal.reason.replace(/[.\s]+$/, '')}.` : `The site says "${r.portal.statusText}" and gives no reason.`), next: 'Fix it and send it again.' },
  draft: { order: 1, act: true, tag: 'Not sent', tone: 'fail', say: (r) => `It is on the site as "${r.portal.statusText}", so it was started but not sent.`, next: 'Open it and press submit.' },
  cancelled: { order: 1, act: true, tag: 'Cancelled', tone: 'fail', say: (r) => `The site says "${r.portal.statusText}" and shows no other copy.`, next: 'Send it again if the money is still owed.' },
  typo: { order: 2, act: true, tag: 'Wrong number', tone: 'fail', say: (r) => `The site has ${r.portal.number} for the same amount. It looks like this invoice, typed wrong.`, next: 'Ask the customer to correct the number. Don\'t send a second copy.' },
  maybe: { order: 2, act: true, tag: 'Check by hand', tone: 'unknown', say: (r) => `It could be ${r.candidates.join(' or ')} on the site.`, next: 'Open them and see which one is yours before you send anything.' },
  amount: { order: 2, act: true, tag: 'Wrong amount', tone: 'fail', say: (r) => `The site shows ${money(r.portal.amount)}, which is ${money(Math.abs(r.gap))} ${r.gap > 0 ? 'less' : 'more'} than your invoice.`, next: 'Find out which amount is right.' },
  double: { order: 2, act: true, tag: 'Sent twice', tone: 'unknown', say: (r) => `The site shows ${r.copies} live copies. Doubles can hold up payment.`, next: 'Ask the customer to cancel the extra one.' },
  part: { order: 2, act: true, tag: 'Part paid', tone: 'unknown', say: (r) => `The site says "${r.portal.statusText}".`, next: 'Ask what was held back and why.' },
  overdue: { order: 3, act: true, tag: 'Late', tone: 'fail', say: (r) => `The site says "${r.portal.statusText}". It was due on ${usDay(r.due)}, ${r.late} day${r.late === 1 ? '' : 's'} ago.`, next: 'Ask for a payment date.' },
  unclear: { order: 4, act: true, tag: 'Check by hand', tone: 'unknown', say: (r) => `The site's status is "${r.portal.statusText || 'blank'}", which this tool doesn't know.`, next: 'Open it and see what it means.' },
  slow: { order: 4, act: true, tag: 'Waiting long', tone: 'unknown', say: (r) => `Nobody has approved it for ${r.waited} days.`, next: 'Ask who has to approve it.' },
  sameNumber: { order: 4, act: true, tag: 'Number used twice', tone: 'unknown', say: () => 'Your own list has this number more than once for this customer.', next: 'Fix your list, then check again.' },
  beforeList: { order: 5, act: false, tag: 'Outside the list', tone: 'unknown', say: () => 'It is older than anything in the list you pasted.', next: 'Paste a longer period from the site to check it.' },
  notChecked: { order: 6, act: false, tag: 'Not checked', tone: 'unknown', say: () => 'No list from this customer\'s site yet.', next: 'Paste that list to check it.' },
  fine: { order: 7, act: false, tag: 'On its way', tone: 'pass', say: (r) => `The site says "${r.portal.statusText}". Due ${usDay(r.due)}.`, next: '' },
  paid: { order: 8, act: false, tag: 'Paid', tone: 'pass', say: () => 'The site says it is paid. Check that it reached your bank.', next: '' },
};

export const todo = (results) => results.filter((r) => KINDS[r.kind].act).sort((a, b) => KINDS[a.kind].order - KINDS[b.kind].order || b.amount - a.amount || a.number.localeCompare(b.number));
export const stuck = (results) => todo(results).reduce((s, r) => s + (r.kind === 'amount' ? Math.abs(r.gap) : r.amount), 0);

const ASK = {
  missing: (r) => `I can't find invoice ${r.number} on your payment site. Can you tell me whether you have it, or if I should submit it now?`,
  stopped: (r) => `Invoice ${r.number} shows as "${r.portal.statusText}" on your payment site${r.portal.reason ? `, with the note "${r.portal.reason}"` : ', with no reason given'}. What do you need from us so that it can be approved?`,
  cancelled: (r) => `Invoice ${r.number} shows as "${r.portal.statusText}" on your payment site. Can you tell me why, and whether I should submit it again?`,
  typo: (r) => `Our invoice ${r.number} looks like the one you have as ${r.portal.number}. Can you correct the number, or tell me how to?`,
  amount: (r) => `Invoice ${r.number} is for ${money(r.amount)} on our side, but your payment site shows ${money(r.portal.amount)}. Can you tell me what changed?`,
  double: (r) => `Invoice ${r.number} is on your payment site ${r.copies} times. Can you cancel the extra copy so that the right one gets paid?`,
  part: (r) => `Invoice ${r.number} shows as "${r.portal.statusText}". Can you tell me what was held back and why?`,
  overdue: (r) => `Invoice ${r.number} was due on ${usDay(r.due)} and shows as "${r.portal.statusText}". What date will it be paid?`,
  slow: (r) => `Invoice ${r.number} has been waiting for approval for ${r.waited} days. Who needs to approve it?`,
};
export function message(r) {
  if (!ASK[r.kind]) return '';
  const facts = [`Amount: ${money(r.amount)}`, `Invoice date: ${usDay(r.date)}`, ...(r.order ? [`Order: ${r.order}`] : [])];
  return `Hello,\n\n${ASK[r.kind](r)}\n\n${facts.join('\n')}\n\nThank you.`;
}

export function weekly({ results, extra }, today) {
  const list = todo(results);
  if (!list.length) return `Invoices, ${usDay(today)}: nothing needs you.`;
  return [`Invoices, ${usDay(today)}: ${list.length} need${list.length === 1 ? 's' : ''} work, ${money(stuck(results))} held up`, '', ...list.map((r, i) => `${i + 1}. ${r.number}, ${r.customer}, ${money(r.amount)}. ${KINDS[r.kind].tag}. ${KINDS[r.kind].next}`),
    ...(extra.length ? ['', `On a site but not in your list: ${extra.map((e) => e.number).join(', ')}`] : [])].join('\n');
}

// A cell that starts like a formula is made plain text, so that a name in the list can't run anything in a spreadsheet.
const cell = (v) => { const s = String(v ?? '').replace(/^[=+\-@\t]/, "'$&"); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** The work list for a spreadsheet. stuckFor(r) gives the days an invoice has been stuck, when known. */
export function toCsv(results, stuckFor = () => '') {
  const head = ['Invoice', 'Customer', 'Amount', 'Due', 'Problem', 'What to do', 'Days stuck'];
  const rows = todo(results).map((r) => [r.number, r.customer, (r.amount / 100).toFixed(2), usDay(r.due),
    KINDS[r.kind].tag, KINDS[r.kind].next, stuckFor(r)]);
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

const KNOWN = new Set(Object.values(NAMES).flat());
export const keepsColumn = (h) => KNOWN.has(clean(String(h ?? '')));
export const headerScore = (row) => new Set(row.map((c) => clean(String(c ?? ''))).filter((c) => KNOWN.has(c))).size;
