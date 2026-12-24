import { readMine, readPortal, check, todo, stuck, message, weekly, KINDS, money, usDay, customerKey } from '../src/find.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const now = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let state = { example: true, mine: EXAMPLE.mine, portals: new Map(EXAMPLE.portals.map(([c, t]) => [customerKey(c), t])), at: customerKey(EXAMPLE.portals[0][0]) };
let shown = null;
const today = () => (state.example ? EXAMPLE.today : now());

const notes = (r, what) => (r.error ? (r.error === 'Nothing to read yet.' ? '' : `<p class="banner fail" style="margin-top:12px">${esc(r.error)}</p>`)
  : `<p class="note">${r.items.length} ${what} read.</p>${r.bad.length ? `<p class="banner unknown" style="margin-top:12px">${r.bad.length} left out: ${r.bad.slice(0, 5).map((b) => `line ${b.row}, ${esc(b.why)}`).join('; ')}${r.bad.length > 5 ? '; and more' : ''}.</p>` : ''}`);

function draw() {
  const mine = readMine(state.mine); const portals = {}; const names = new Map();
  for (const m of mine.items) if (!names.has(customerKey(m.customer))) names.set(customerKey(m.customer), m.customer);
  if (!names.has(state.at)) state.at = names.keys().next().value ?? '';
  for (const [k, text] of state.portals) { if (!names.has(k)) continue; const p = readPortal(text); if (!p.error) portals[names.get(k)] = p.items; }
  const out = check({ mine: mine.items, portals, today: today() }); const list = todo(out.results); shown = { out, list };
  const unread = out.results.filter((r) => r.kind === 'notChecked' || r.kind === 'beforeList').length;

  $('#date').textContent = usDay(today());
  $('#example').hidden = !state.example;
  $('#count').innerHTML = [[money(stuck(out.results)), 'held up'], [list.length, 'to work on'], [unread, 'not checked yet']].map(([n, l]) => `<li><strong>${n}</strong>${l}</li>`).join('');
  $('#jobs').innerHTML = list.map((r, i) => { const k = KINDS[r.kind]; return `<li class="job"><h3>${esc(r.number)}, ${money(r.amount)}<span class="tag ${k.tone}">${k.tag}</span></h3><p class="who">${esc(r.customer)}, ${usDay(r.date)}${r.order ? `, ${esc(r.order)}` : ''}</p><p>${esc(k.say(r))} ${esc(k.next)}</p>${message(r) ? `<div class="row"><button data-msg="${i}">Write to the customer</button></div>` : ''}</li>`; }).join('')
    || `<li class="job"><p>${!mine.items.length ? 'Paste your unpaid invoices to start.' : unread === out.results.length ? 'Now paste the list from a customer\'s site.' : 'Nothing needs you in what was checked.'}</p></li>`;
  $('#copy-week').hidden = !list.length;
  $('#extra-box').hidden = !out.extra.length;
  $('#extra').innerHTML = out.extra.map((e) => `<div class="ask"><p><strong>${esc(e.number)}</strong>, ${esc(e.customer)}${e.amount !== null ? `, ${money(e.amount)}` : ''}. The site says "${esc(e.statusText)}".</p></div>`).join('');
  $('#rest').innerHTML = out.results.filter((r) => !KINDS[r.kind].act).sort((a, b) => KINDS[a.kind].order - KINDS[b.kind].order).map((r) => { const k = KINDS[r.kind]; return `<tr><td>${esc(r.number)}<br><span style="color:var(--soft)">${esc(r.customer)}</span></td><td>${money(r.amount)}</td><td><strong>${k.tag}.</strong> ${esc(k.say(r))} ${esc(k.next)}</td></tr>`; }).join('') || '<tr><td colspan="3">Nothing here.</td></tr>';
  $('#r-mine').innerHTML = notes(mine, 'invoices');
  $('#p-customer').innerHTML = [...names].map(([k, n]) => `<option value="${esc(k)}"${k === state.at ? ' selected' : ''}>${esc(n)}${state.portals.get(k)?.trim() ? '' : ' (no list yet)'}</option>`).join('');
  $('#p-customer').disabled = $('#t-portal').disabled = !names.size;
  $('#r-portal').innerHTML = notes(readPortal(state.portals.get(state.at) ?? ''), 'entries');
}
function fill() { $('#t-mine').value = state.mine; draw(); $('#t-portal').value = state.portals.get(state.at) ?? ''; }
function open(title, text) { $('#dlg-h').textContent = title; $('#dlg textarea').value = text; $('#dlg-copy').textContent = 'Copy'; $('#dlg').showModal(); }

$('#t-mine').addEventListener('input', (e) => { const was = state.at; state.mine = e.target.value; draw(); if (state.at !== was) $('#t-portal').value = state.portals.get(state.at) ?? ''; });
$('#t-portal').addEventListener('input', (e) => { state.portals.set(state.at, e.target.value); draw(); });
$('#p-customer').addEventListener('change', (e) => { state.at = e.target.value; draw(); $('#t-portal').value = state.portals.get(state.at) ?? ''; });
$('#new').addEventListener('click', () => { state = { example: false, mine: '', portals: new Map(), at: '' }; fill(); $('#t-mine').focus(); });
$('#copy-week').addEventListener('click', () => open('This list as text', weekly(shown.out, today())));
$('#jobs').addEventListener('click', (e) => { const b = e.target.closest('[data-msg]'); if (b) { const r = shown.list[b.dataset.msg]; open(`Message about ${r.number}`, message(r)); } });
$('#dlg').addEventListener('click', async (e) => {
  if (e.target.closest('[data-close]')) $('#dlg').close();
  if (e.target.id === 'dlg-copy') { const t = $('#dlg textarea'); try { await navigator.clipboard.writeText(t.value); $('#dlg-copy').textContent = 'Copied'; } catch { t.select(); $('#dlg-copy').textContent = 'Press Ctrl+C'; } }
});
fill();
