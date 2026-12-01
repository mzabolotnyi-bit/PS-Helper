// Tests syncProcessedByOrder_ from src/sheet-bound/AppSheetPrep.gs on a fake sheet.
// Run: node --test tests/processed-sync.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Columns: A Order ID, B Processed, C Processed sync (optional).
function fakeSheet(rows, withSync) {
  const grid = [['Order ID', 'Processed'].concat(withSync ? ['Processed sync'] : [])]
    .concat(rows.map(r => [r[0], r[1]].concat(withSync ? [r[2] || ''] : [])));
  const width = () => Math.max(...grid.map(r => r.length));
  const cell = (r, c) => (grid[r - 1] || [])[c - 1] ?? '';
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => cell(r + i, c + j))),
    getDisplayValues() { return this.getValues().map(x => x.map(String)); },
    setValue: v => { grid[r - 1][c - 1] = v; },
    setValues: vs => vs.forEach((row, i) => row.forEach((v, j) => { grid[r - 1 + i][c - 1 + j] = v; }))
  });
  return {grid, sheet: {getLastRow: () => grid.length, getLastColumn: width, getMaxColumns: () => 10,
    getRange: range, insertColumnsAfter() {}}};
}

function run(rows, withSync, newRows) {
  const f = fakeSheet(rows, withSync);
  const ctx = vm.createContext({SpreadsheetApp: {getActive: () => ({getSheetByName: () => f.sheet})}});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/sheet-bound/AppSheetPrep.gs'), 'utf8'), ctx);
  ctx.syncProcessedByOrder_(newRows || []);
  return f.grid.slice(1).map(r => r.slice(0, 3));
}

test('first run only records values, changes nothing', () => {
  const out = run([['1', 'Tak'], ['1', 'Nie'], ['2', 'Nie']], false);
  assert.deepStrictEqual(out.map(r => r[1]), ['Tak', 'Nie', 'Nie']);
  assert.deepStrictEqual(out.map(r => r[2]), ['Tak', 'Nie', 'Nie']);
});

test('changing the first row of an order copies it to the other rows', () => {
  const out = run([['1', 'Tak', 'Nie'], ['1', 'Nie', 'Nie'], ['2', 'Nie', 'Nie'], ['1', 'Nie', 'Nie']], true);
  assert.deepStrictEqual(out.map(r => r[1]), ['Tak', 'Tak', 'Nie', 'Tak']);
});

test('a change on a non-first row is not spread', () => {
  const out = run([['1', 'Nie', 'Nie'], ['1', 'Tak', 'Nie']], true);
  assert.deepStrictEqual(out.map(r => r[1]), ['Nie', 'Tak']);
});

test('a new PPC reopens a processed order without touching other rows', () => {
  const out = run([['1', 'Tak', 'Tak'], ['1', 'Tak', 'Tak'], ['1', 'Nie', '']], true, [4]);
  assert.deepStrictEqual(out.map(r => r[1]), ['Nie', 'Tak', 'Nie']);
  assert.deepStrictEqual(out.map(r => r[2]), ['Nie', 'Tak', 'Nie']);
});
