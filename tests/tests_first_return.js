'use strict';
const assert = require('node:assert/strict');
const E = require('../src/engine'), Q = require('../src/quest');

// 只重建要點地面按鈕時的狀態：首趟擊倒 10 隻哥布林、有待更新的力量。
// 擊殺走任務事件；不需要連線、存檔或隨機戰鬥。
function firstReturn() {
  const c = E.newChar('rookie', '新人', 'dagger');
  for (let i = 0; i < 10; i++) Q.onKill(c, 'goblin', 1);
  assert.ok(Q.done(c), '第一個任務已完成、尚未領獎');
  c.pend.str = 2;
  return c;
}

function claimFirst(c) {
  assert.equal(E.claimQuest(c), null, '領取第一個任務獎勵');
  assert.equal(Q.cur(c).g.a, 'update', '下一個任務要求更新恩惠');
}

function update(c) {
  const before = c.st.str;
  assert.equal(E.updateFalna(c), null);
  assert.equal(c.st.str, before + 2, '力量確實刻入恩惠');
  assert.equal(c.pend.str, 0, '沒有剩餘能力可以再更新');
}

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(firstReturn()); pass++; }
  catch (err) { fail++; console.error(`FAIL ${name}：${err.message}`); }
}

test('沒有更新恩惠不能領第二份獎勵', c => {
  claimFirst(c);
  assert.equal(Q.done(c), false);
  assert.notEqual(E.claimQuest(c), null);
});
test('先領首個任務，再更新恩惠', c => {
  claimFirst(c);
  update(c);
  assert.equal(E.claimQuest(c), null, '可領取恩惠任務獎勵');
});
test('同次回城先更新恩惠，再領首個任務', c => {
  update(c);
  claimFirst(c);
  assert.equal(E.claimQuest(c), null, '不必第二次下地城就能領取恩惠任務獎勵');
});

process.exitCode = fail ? 1 : 0;
console.log(`${pass} 通過，${fail} 失敗`);
