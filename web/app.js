import { readMine, readPortal, check, todo, stuck, message, weekly, toCsv, KINDS, money, usDay, customerKey, keepsColumn, headerScore } from '../src/find.js';
import { readFile, toText } from '../src/files.js';
import { MEANS, applyWords, wordKey, idOf, snapshot, changes, readMemory } from '../src/memory.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const now = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let state = { example: true, mine: EXAMPLE.mine, portals: new Map(EXAMPLE.portals.map(([c, t]) => [customerKey(c), t])), at: customerKey(EXAMPLE.portals[0][0]) };
const blank = () => ({ example: false, mine: '', portals: new Map(), at: '' });
let shown = null;
const KEY = 'invoice-finder-v1'; let memory = load();
function load() { try { return readMemory(localStorage.getItem(KEY)); } catch { return readMemory(''); } }
function store() { try { localStorage.setItem(KEY, JSON.stringify(memory)); return true; } catch { return false; } }
const names3 = (list) => list.slice(0, 6).map((r) => esc(r.number)).join(', ') + (list.length > 6 ? ` and ${list.length - 6} more` : '');
const today = () => (state.example ? EXAMPLE.today : now());

const notes = (r, what) => (r.error ? (r.error === 'Nothing to read yet.' ? '' : `<p class="banner fail" style="margin-top:12px">${esc(r.error)}</p>`)
  : `<p class="note">${r.items.length} ${what} read.</p>${r.bad.length ? `<p class="banner unknown" style="margin-top:12px">${r.bad.length} left out: ${r.bad.slice(0, 5).map((b) => `line ${b.row}, ${esc(b.why)}`).join('; ')}${r.bad.length > 5 ? '; and more' : ''}.</p>` : ''}`);

function draw() {
  const mine = readMine(state.mine); const portals = {}; const names = new Map();
  for (const m of mine.items) if (!names.has(customerKey(m.customer))) names.set(customerKey(m.customer), m.customer);
  if (!names.has(state.at)) state.at = names.keys().next().value ?? '';
  for (const [k, text] of state.portals) { if (!names.has(k)) continue; const p = readPortal(text); if (!p.error) portals[names.get(k)] = applyWords(p.items, names.get(k), state.example ? {} : memory.words); }
  const out = check({ mine: mine.items, portals, today: today() }); const list = todo(out.results);
  const unread = out.results.filter((r) => r.kind === 'notChecked' || r.kind === 'beforeList').length;
  const moved = changes(out.results, state.example ? null : memory.last, today()); shown = { out, list, moved };
  // On a phone, the two steps come first until something has been checked.
  document.querySelector('main').classList.toggle('fresh', unread === out.results.length);

  const lines = [['Fixed', moved.fixed], ['New', moved.fresh], ['No longer in your list', moved.gone]].filter(([, l]) => l.length).map(([n, l]) => `<li><strong>${n}, ${l.length}:</strong> ${names3(l)}</li>`).join('');
  $('#moved').innerHTML = !state.example && memory.last && mine.items.length ? `<p class="note" style="margin:0 0 6px">Since ${usDay(memory.last.date)}</p><ul style="margin:0 0 16px;padding-left:18px">${lines || '<li>Nothing moved.</li>'}</ul>` : '';
  $('#date').textContent = usDay(today());
  $('#example').hidden = !state.example;
  $('#count').innerHTML = [[money(stuck(out.results)), 'held up'], [list.length, 'to work on'], [unread, 'not checked yet']].map(([n, l]) => `<li><strong>${n}</strong>${l}</li>`).join('');
  $('#jobs').innerHTML = list.map((r, i) => { const k = KINDS[r.kind]; return `<li class="job"><h3>${esc(r.number)}, ${money(r.amount)}<span class="tag ${k.tone}">${k.tag}</span></h3><p class="who">${esc(r.customer)}, ${usDay(r.date)}${r.order ? `, ${esc(r.order)}` : ''}</p><p>${esc(k.say(r))} ${esc(k.next)}${moved.since.has(idOf(r)) ? ` Stuck for ${moved.since.get(idOf(r))} days or more.` : ''}</p>${r.kind === 'unclear' && r.portal.statusText && !state.example ? `<label>"${esc(r.portal.statusText)}" on this site means<select data-teach="${i}"><option value="">Choose</option>${Object.entries(MEANS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>` : ''}${message(r) ? `<div class="row"><button data-msg="${i}">Write to the customer</button></div>` : ''}</li>`; }).join('')
    || `<li class="job"><p>${!mine.items.length ? 'Add your unpaid invoices to start.' : unread === out.results.length ? 'Now add the list from a customer\'s site.' : 'Nothing needs you in what was checked.'}</p></li>`;
  $('#copy-week').hidden = $('#save-csv').hidden = !list.length; $('#keep').hidden = state.example || unread === out.results.length;
  $('#words').innerHTML = Object.entries(memory.words).map(([k, v]) => `<div class="ask"><p>"${esc(k.slice(k.indexOf('|') + 1))}" means ${esc(MEANS[v].toLowerCase())}, for ${esc(k.slice(0, k.indexOf('|')))}.</p><button data-unteach="${esc(k)}">Remove</button></div>`).join('');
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

// Typing or pasting a long list redraws once it pauses, not on every key.
let timer;
const redraw = () => {
  clearTimeout(timer);
  timer = setTimeout(() => { const was = state.at; draw(); if (state.at !== was) $('#t-portal').value = state.portals.get(state.at) ?? ''; }, 250);
};
$('#t-mine').addEventListener('input', (e) => {
  if (state.example && !e.target.value.includes(EXAMPLE.mine.split('\n')[1])) { state = blank(); $('#t-portal').value = ''; }
  state.mine = e.target.value; redraw();
});
$('#t-portal').addEventListener('input', (e) => { state.portals.set(state.at, e.target.value); redraw(); });
$('#p-customer').addEventListener('change', (e) => { state.at = e.target.value; draw(); $('#t-portal').value = state.portals.get(state.at) ?? ''; });
$('#new').addEventListener('click', () => { state = blank(); fill(); $('#t-mine').focus(); });
$('#copy-week').addEventListener('click', () => open('This list as text', weekly(shown.out, today())));
$('#save-csv').addEventListener('click', () => {
  const a = document.createElement('a'); const days = (r) => shown.moved.since.get(idOf(r)) ?? '';
  a.href = URL.createObjectURL(new Blob(['\uFEFF', toCsv(shown.out.results, days)], { type: 'text/csv' }));
  a.download = `invoices-to-chase-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('#jobs').addEventListener('click', (e) => { const b = e.target.closest('[data-msg]'); if (b) { const r = shown.list[b.dataset.msg]; open(`Message about ${r.number}`, message(r)); } });
$('#dlg').addEventListener('click', async (e) => {
  if (e.target.closest('[data-close]')) $('#dlg').close();
  if (e.target.id === 'dlg-copy') { const t = $('#dlg textarea'); try { await navigator.clipboard.writeText(t.value); $('#dlg-copy').textContent = 'Copied'; } catch { t.select(); $('#dlg-copy').textContent = 'Press Ctrl+C'; } }
});
$('#jobs').addEventListener('change', (e) => { const i = e.target.dataset.teach; if (i === undefined || !e.target.value) return; const r = shown.list[i]; memory.words[wordKey(r.customer, r.portal.statusText)] = e.target.value; store(); draw(); });
$('#words').addEventListener('click', (e) => { const b = e.target.closest('[data-unteach]'); if (b) { delete memory.words[b.dataset.unteach]; store(); draw(); } });
$('#keep').addEventListener('click', () => { memory.last = snapshot(shown.out.results, memory.last, today()); const ok = store(); draw(); $('#r-keep').textContent = ok ? 'Remembered. Add new lists next week to see what changed.' : 'This browser doesn\'t allow saving, so it will be forgotten when you close the page.'; });
let sure = false;
$('#erase').addEventListener('click', (e) => { if (!sure) { sure = true; e.target.textContent = 'Press again to forget'; return; } sure = false; e.target.textContent = 'Forget everything'; memory = readMemory(''); try { localStorage.removeItem(KEY); } catch { /* storage is off */ } draw(); $('#r-keep').textContent = 'Forgotten.'; });
async function takeFile(kind, file) {
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('This file is over 20 MB. Export a shorter period.');
    const text = toText(await readFile(file.name, new Uint8Array(await file.arrayBuffer())), headerScore, keepsColumn);
    if (kind === 'mine') { if (state.example) state = blank(); state.mine = text; } else state.portals.set(state.at, text); fill();
  } catch (e) { $(`#r-${kind}`).innerHTML = notes({ error: e.message }, ''); }
}
for (const k of ['mine', 'portal']) $(`#f-${k}`).addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await takeFile(k, f); e.target.value = ''; });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) $(`#f-${b.dataset.pick}`).click(); });
fill();
