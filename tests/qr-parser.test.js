// Tests the QR parser embedded in src/ps-mobile/Index.html. Run: node --test tests/qr-parser.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../src/ps-mobile/Index.html'), 'utf8');
const block = html.split('// QR-PARSER-START')[1].split('// QR-PARSER-END')[0];
const parsePsQr = new Function(block + '; return parsePsQr;')();

test('canonical label fills all three fields', () => {
  const r = parsePsQr('ORD:180669617|PPC:127441051791395715|ART:2198388');
  assert.deepStrictEqual([r.order, r.ppc, r.article, r.missing, r.invalid],
    ['180669617', '127441051791395715', '2198388', [], []]);
});

test('old AWS Helper label: PS1 prefix and RSN are ignored', () => {
  const r = parsePsQr('PS1|ORD:180331611|PPC:200930691771324108|ART:VKJC 5786|RSN:problem_solve');
  assert.deepStrictEqual([r.order, r.ppc, r.article], ['180331611', '200930691771324108', 'VKJC 5786']);
});

test('missing PPC is reported, not invalid', () => {
  const r = parsePsQr('ORD:180331611|ART:0 986 452 041');
  assert.deepStrictEqual([r.ppc, r.missing, r.invalid], ['', ['PPC'], []]);
});

test('trailing R is stripped from PPC; QTY and unknown keys ignored', () => {
  const r = parsePsQr('ORD:180331611|PPC:200930691771324108R|QTY:2|FOO:x');
  assert.strictEqual(r.ppc, '200930691771324108');
});

test('article may contain a colon (split on first colon only)', () => {
  assert.strictEqual(parsePsQr('ORD:180331611|ART:AB:12').article, 'AB:12');
});

test('invalid values become empty and are listed', () => {
  const r = parsePsQr('ORD:12345|PPC:12AB|ART:' + 'x'.repeat(41));
  assert.deepStrictEqual([r.order, r.ppc, r.article, r.invalid], ['', '', '', ['ORD', 'PPC', 'ART']]);
});

test('plain input is not a label', () => {
  ['180331611', '200930691771324108', 'https://aws.autodoc.de/order/view/180331611', '', 'QTY:2']
    .forEach(text => assert.strictEqual(parsePsQr(text), null));
});

test('lower-case keys from a scanner with caps issues still parse', () => {
  assert.strictEqual(parsePsQr('ord:180331611|ppc:200930691771324108').order, '180331611');
});

test('KOM comment from the new label format', () => {
  const r = parsePsQr('ORD:181242760|PPC:800321201785870125|ART:47507|KOM:privet , tut problema - nuzhno reshat');
  assert.deepStrictEqual([r.order, r.ppc, r.article, r.comment, r.invalid],
    ['181242760', '800321201785870125', '47507', 'privet , tut problema - nuzhno reshat', []]);
});

test('KOM runs until the next known part and may contain | and :', () => {
  assert.strictEqual(parsePsQr('ORD:181242760|KOM:a|b: c|QTY:2').comment, 'a|b: c|QTY:2');
  assert.strictEqual(parsePsQr('ORD:181242760|KOM:a|b: c|PPC:800321201785870125').comment, 'a|b: c');
});

test('AWS Helper labels: KOM before RSN, empty or filled', () => {
  const empty = parsePsQr('ORD:181695906|PPC:727799001787174306|ART:KP15587XS|KOM:|RSN:Retoure issue');
  assert.deepStrictEqual([empty.order, empty.ppc, empty.article, empty.comment, empty.reason, empty.invalid],
    ['181695906', '727799001787174306', 'KP15587XS', '', 'Retoure issue', []]);
  const filled = parsePsQr('ORD:181695906|PPC:727799001787174306|ART:KP15587XS|KOM:77777778789465454|RSN:Retoure issue');
  assert.deepStrictEqual([filled.comment, filled.reason], ['77777778789465454', 'Retoure issue']);
});

test('label without KOM has an empty comment', () => {
  const r = parsePsQr('ORD:181242760|PPC:800321201785870125');
  assert.deepStrictEqual([r.comment, r.invalid], ['', []]);
});

test('comment longer than 500 characters is invalid', () => {
  const r = parsePsQr('ORD:181242760|KOM:' + 'x'.repeat(501));
  assert.deepStrictEqual([r.comment, r.invalid], ['', ['KOM']]);
});

const labelStart = new Function(block + '; return labelStart;')();

test('a label scanned after existing text is found in short fields only', () => {
  assert.strictEqual(labelStart('179577593ORD:179577593|PPC:1234567890', true), 9);
  assert.strictEqual(labelStart('179577593ORD:179577593|PPC:1234567890', false), -1);
  assert.strictEqual(labelStart('ORD:179577593', false), 0);
  assert.strictEqual(labelStart('montazh', true), -1);
});

test('RSN carries the reason; KOM stays last', () => {
  const r = parsePsQr('ORD:181242760|PPC:800321201785870125|ART:47507|RSN:Mounted part|KOM:montazh | 2 diski');
  assert.deepStrictEqual([r.reason, r.comment, r.invalid], ['Mounted part', 'montazh | 2 diski', []]);
});

test('label without RSN has an empty reason', () => {
  assert.strictEqual(parsePsQr('ORD:181242760|PPC:800321201785870125').reason, '');
});

test('one label with two PPCs of the same article', () => {
  const r = parsePsQr('ORD:179577593|PPC:935110501790229935,935110501790229934|ART:24.0125-0201.1|KOM:|RSN:Mounted part');
  assert.deepStrictEqual([r.ppcs, r.ppc, r.article, r.reason, r.invalid],
    [['935110501790229935', '935110501790229934'], '935110501790229935', '24.0125-0201.1', 'Mounted part', []]);
});

test('PPC list keeps the good ones and reports a bad one', () => {
  const r = parsePsQr('ORD:179577593|PPC:935110501790229935;12AB|ART:X');
  assert.deepStrictEqual([r.ppcs, r.invalid], [['935110501790229935'], ['PPC']]);
});
