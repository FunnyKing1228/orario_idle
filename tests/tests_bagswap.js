'use strict';
// 背包滿時撿到更好的：丟下最差的那件換上（沒鎖、沒強化、品質較低）
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-bagswap-'));
const E = require('../src/engine');
let pass = 0, fail = 0, seq = 0;
const test = (n, fn) => { try { fn(); pass++; } catch (e) { console.error('FAIL', n, e.stack); fail++; } };
const char = () => { const id = 'bs' + (++seq); return E.newChar(id, id, 'sword'); };
const item = (q, f = 1, more = {}) => Object.assign(E.fromGear('buckler'), { q, f }, more);
const fill = (c, q = 'plain', f = 5) => { while (c.inv.length < E.INV_MAX) c.inv.push(item(q, f)); };
const log = (c) => c.log.map((l) => l.s).join('\n');

test('滿包撿到稀有：丟下最差的普通', () => {
  const c = char(); fill(c, 'fine'); const worst = c.inv[37] = item('plain', 3);
  const it = item('rare', 6); assert.equal(E.pickUp(c, it), 'bag');
  assert.equal(c.inv.length, E.INV_MAX); assert.ok(c.inv.includes(it)); assert.ok(!c.inv.includes(worst));
  assert.match(log(c), /留在原地/);
});
test('同品質先丟樓層淺的', () => {
  const c = char(); fill(c, 'plain', 5); const shallow = c.inv[10] = item('plain', 1);
  E.pickUp(c, item('fine', 4)); assert.ok(!c.inv.includes(shallow));
});
test('同品質或更低不換', () => {
  const c = char(); fill(c, 'fine'); const before = [...c.inv];
  assert.equal(E.pickUp(c, item('fine', 9)), 'full'); assert.equal(E.pickUp(c, item('plain', 9)), 'full');
  assert.deepEqual(c.inv, before); assert.match(log(c), /撿不起來/);
});
test('鎖住、強化過的不丟', () => {
  const c = char(); fill(c, 'set');
  c.inv[0] = item('plain', 1, { lock: true }); c.inv[1] = item('plain', 1, { plus: 2 });
  assert.equal(E.pickUp(c, item('rare', 9)), 'full'); assert.equal(c.inv.length, E.INV_MAX);
});
test('獎品路徑不丟東西（照舊交公會代保管）', () => {
  const c = char(); fill(c, 'plain'); assert.equal(E.pickUp(c, item('rare', 3), true), 'full');
  assert.ok(c.inv.every((x) => x.q === 'plain'));
});
test('沒滿照常撿', () => {
  const c = char(); c.inv.push(item('plain')); assert.equal(E.pickUp(c, item('fine')), 'bag'); assert.equal(c.inv.length, 2);
});
console.log(`${pass} 通過，${fail} 失敗`);
