import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFile, toText } from '../src/files.js';
import { readMine, headerScore, keepsColumn, day } from '../src/find.js';

/** A small Excel file, built here so that the test needs no other program. */
function xlsx(rows) {
  const col = (i) => String.fromCharCode(65 + i); const cell = (v, r, c) => (typeof v === 'number' ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>` : v === '' ? '' : `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t>${v.replace(/&/g, '&amp;')}</t></is></c>`);
  const xml = Buffer.from(`<worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`); const name = Buffer.from('xl/worksheets/sheet1.xml'), data = deflateRawSync(xml);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(xml.length, 24); dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
  return new Uint8Array(Buffer.concat([local, name, data, dir, name, end]));
}
test('reads an Excel invoice list with a title, date cells and untidy amounts, and leaves out other columns', async () => {
  const file = xlsx([['Open invoices'], [], ['Invoice', 'Customer', 'Bank account', 'Date', 'Amount', 'Terms'], ['INV-7', 'Acme & Sons, LLC', '12345678', 46370, 58.499999999999996, 'Net 45']]);
  const text = toText(await readFile('v.xlsx', file), headerScore, keepsColumn); assert.ok(!/12345678/.test(text));
  const { items, bad } = readMine(text); assert.deepEqual(bad, []); const [v] = items; assert.deepEqual([v.number, v.customer, v.date, v.amount, v.terms], ['INV-7', 'Acme & Sons, LLC', '2026-12-14', 5850, 45]);
});
test('Excel day numbers are read, other numbers are not', () => { assert.equal(day('46370'), '2026-12-14'); assert.equal(day('12345'), null); });
test('refuses files it can\'t read, with a reason', async () => { const b = (s) => new Uint8Array(Buffer.from(s, 'latin1')); await assert.rejects(readFile('a', b('%PDF-1')), /PDF/); await assert.rejects(readFile('a', b('\xd0\xcf\x11')), /old .xls/); await assert.rejects(readFile('a', b('<html>')), /web page/); assert.throws(() => toText([[['a', 'b'], ['1', '2']]], headerScore, keepsColumn), /No line with column names/); });
test('keeps the customer lines of a grouped report while other columns are left out', async () => {
  const csv = 'Acme Cleaning LLC\nOpen Invoices\n\n,Date,Transaction Type,Num,Term,Due Date,Open Balance\nNorthside Grocers\n'
    + ',11/02/2026,Invoice,2044,Net 60,01/01/2027,"2,415.50"\nTotal for Northside Grocers,,,,,,"2,415.50"\n';
  const text = toText(await readFile('a.csv', new TextEncoder().encode(csv)), headerScore, keepsColumn); assert.ok(!/Invoice,/.test(text));
  const { items, bad } = readMine(text); assert.deepEqual(bad, []);
  assert.deepEqual(items.map((v) => [v.customer, v.number, v.amount, v.terms, v.due]), [['Northside Grocers', '2044', 241550, 60, '2027-01-01']]);
});
