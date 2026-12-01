// Tests the multi-PPC logic of src/ps-mobile/*.gs with Google services stubbed out.
// Run: node --test tests/server-items.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = f => fs.readFileSync(path.join(__dirname, '../src/ps-mobile', f), 'utf8');
const ctx = vm.createContext({console});
vm.runInContext(src('Code.gs') + '\n' + src('Safety.gs'), ctx);
// Stubs for calls that would reach Google services.
vm.runInContext(`
  getAccountProfile = () => ({email: 'w@autodoc.eu', name: ''});
  psValidPhotoToken_ = () => true;
  psSecret_ = () => 'k';
  Utilities = {computeHmacSha256Signature: v => v, base64EncodeWebSafe: v => String(v)};
`, ctx);

const id = '11111111-2222-4333-8444-555555555555';
const folder = 'A'.repeat(33);
const input = extra => Object.assign({submissionId: id, orderNumber: '179577593', reason: 'Mounted part',
  comment: 'montazh', photos: [{submissionId: id, nonce: '11111111-2222-4333-8444-666666666666',
    index: 1, size: 100, mime: 'image/jpeg', fileId: 'F'.repeat(33), folderId: folder, token: 't'}]}, extra);

test('one PPC keeps the old record shape', () => {
  const data = ctx.psReadRecord_(input({ppc: '935110501790229935', articleNr: '24.0125-0201.1'}));
  assert.strictEqual(data.ppc, '935110501790229935');
  assert.strictEqual(data.items, undefined);
  assert.strictEqual(ctx.psItems_(data).length, 1);
});

test('one item in "items" is the same as the old fields', () => {
  const data = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935', articleNr: 'A1'}]}));
  assert.strictEqual(data.items, undefined);
  assert.strictEqual(data.articleNr, 'A1');
});

test('several PPCs become items; the first one fills ppc/articleNr', () => {
  const data = ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935', articleNr: 'A1'},
    {ppc: '935110501790229934', articleNr: 'A2'},
    {noPpc: true, articleNr: ''}]}));
  assert.strictEqual(data.items.length, 3);
  assert.strictEqual(data.ppc, '935110501790229935');
  assert.strictEqual(data.items[2].ppc, '');
  assert.strictEqual(ctx.psPhotoName_(data, 0), '179577593-PS1.jpg');
});

test('duplicate PPC and invalid PPC are rejected', () => {
  assert.throws(() => ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935'}, {ppc: '935110501790229935'}]})), /dwa razy/);
  assert.throws(() => ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935'}, {ppc: '12'}]})), /PPC 2:/);
});

test('fingerprint differs when positions differ', () => {
  const a = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935'}, {ppc: '935110501790229934'}]}));
  const b = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935'}, {ppc: '935110501790229933'}]}));
  assert.notStrictEqual(ctx.psRecordFingerprint_(a), ctx.psRecordFingerprint_(b));
});

const snapshot = busyRows => {
  const rows = new Map();
  busyRows.forEach(r => rows.set(r, {values: ['x', 'x', 'x', '', '', '', '', '', '', '', '', ''],
    formulas: Array(12).fill('')}));
  return {rows: rows, lastRow: Math.max(1, ...busyRows)};
};

test('free rows: one row takes the first gap, several need consecutive rows', () => {
  const s = snapshot([2, 3, 5, 8]);
  assert.strictEqual(ctx.psFirstEmptyTargetRow_(s, [], [], 1), 4);
  assert.strictEqual(ctx.psFirstEmptyTargetRow_(s, [], [], 2), 6);
  assert.strictEqual(ctx.psFirstEmptyTargetRow_(s, [], [], 3), 9);
});

test('rows reserved by a pending multi-PPC request are skipped', () => {
  const pending = {sheetDone: false, targetRow: 4, data: {items: [{ppc: 'a'}, {ppc: 'b'}]}};
  const entries = [['id', 'w', 'QUEUED', '', '', '4', JSON.stringify(pending), '']];
  assert.strictEqual(ctx.psFirstEmptyTargetRow_(snapshot([2, 3]), entries, [], 1), 6);
});

test('each row gets its own PPC/article and the request id in Zgłoszenie', () => {
  const data = ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935', articleNr: 'A1'}, {ppc: '935110501790229934', articleNr: 'A2'}]}));
  data.dateSerial = 1;
  const cell = (reqs, col) => reqs.map(r => r.updateCells)
    .find(u => u && u.start.columnIndex === col).rows[0].values[0].userEnteredValue.stringValue;
  const second = ctx.psTargetRequests_(11, data, 'chips', [], 1, 26);
  assert.strictEqual(cell(second, 4), '935110501790229934');
  assert.strictEqual(cell(second, 3), 'A2');
  assert.strictEqual(cell(second, 9), 'montazh');
  assert.strictEqual(cell(second, 25), id.slice(0, 8));
  assert.strictEqual(second[0].updateCells.start.rowIndex, 10);
});

test('saved rows are checked position by position', () => {
  const data = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935'}, {ppc: '935110501790229934'}]}));
  const row = ppc => ({values: ['d', 'w@autodoc.eu', '179577593', '', ppc, 'Mounted part',
    '', '', '', '', '', ctx.psFolderUrl_(folder)], formulas: Array(12).fill('')});
  ctx.psAssertCompleteRow_(row('935110501790229934'), data, 1);
  assert.throws(() => ctx.psAssertCompleteRow_(row('935110501790229935'), data, 1), /REVIEW/);
});

test('each PPC row gets its own reason; PPC 1 keeps the main one', () => {
  const data = ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935', articleNr: 'A1', reason: 'Other'},
    {ppc: '935110501790229934', articleNr: 'A1', reason: 'Incomplete'},
    {ppc: '935110501790229933', articleNr: 'A1'}]}));
  data.dateSerial = 1;
  const cell = (reqs, col) => reqs.map(r => r.updateCells)
    .find(u => u && u.start.columnIndex === col).rows[0].values[0].userEnteredValue.stringValue;
  const rows = [0, 1, 2].map(i => ctx.psTargetRequests_(10 + i, data, 'chips', [], i, 26));
  assert.deepStrictEqual(rows.map(r => cell(r, 5)), ['Mounted part', 'Incomplete', 'Mounted part']);
  // Same article on every row, one PPC per row.
  assert.deepStrictEqual(rows.map(r => cell(r, 3)), ['A1', 'A1', 'A1']);
  assert.deepStrictEqual(rows.map(r => cell(r, 4)),
    ['935110501790229935', '935110501790229934', '935110501790229933']);
});

test('unknown per-PPC reason is rejected; reason change alters the fingerprint', () => {
  assert.throws(() => ctx.psReadRecord_(input({items: [
    {ppc: '935110501790229935'}, {ppc: '935110501790229934', reason: 'Nope'}]})), /PPC 2: wybierz powód/);
  const a = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935'}, {ppc: '935110501790229934'}]}));
  const b = ctx.psReadRecord_(input({items: [{ppc: '935110501790229935'}, {ppc: '935110501790229934', reason: 'Other'}]}));
  assert.notStrictEqual(ctx.psRecordFingerprint_(a), ctx.psRecordFingerprint_(b));
});

test('journal entries without item reasons still check against the main reason', () => {
  const data = {reporterEmail: 'w@autodoc.eu', orderNumber: '179577593', reason: 'Mounted part', folderId: folder,
    items: [{ppc: '935110501790229935', articleNr: ''}, {ppc: '935110501790229934', articleNr: ''}]};
  const row = ['d', 'w@autodoc.eu', '179577593', '', '935110501790229934', 'Mounted part',
    '', '', '', '', '', ctx.psFolderUrl_(folder)];
  ctx.psAssertCompleteRow_({values: row, formulas: Array(12).fill('')}, data, 1);
});
