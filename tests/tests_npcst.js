'use strict';
// NPC 的能力：Lv.N 升過 N−1 次級，每次都要有一項到 D（500）→ 主能力至少 500×(N−1)
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcst_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
H.run('worldLoad', process.env.DATA_DIR, { chars: {} }); WM.ensure();
const L = WM.W.npcs;
t('有 NPC', L.length > 20, L.length);
const bad = [];
for (const lv of [1, 2, 3, 4, 5, 6, 7]) for (const wt of ['dagger', 'sword', 'heavy', 'spear', 'bow', 'staff']) for (const pers of ['hot', 'lazy', 'gentle', 'timid']) for (const exc of [0, 1e9]) {
  const n = { id: `x${lv}${wt}${pers}${exc}`, lv, wt, pers, exc, role: 'front' };
  const st = WM._npcStats(n), top = Math.max(...Object.values(st));
  if (top < 500 * (lv - 1)) bad.push(`${lv}/${wt}/${pers}: ${top}`);
  if (Object.values(st).some((v) => !(v >= 0))) bad.push('負的或 NaN ' + JSON.stringify(st));
}
t('每個 Lv 的主能力都過 500×(Lv−1)', !bad.length, bad.slice(0, 5));
for (const n of L) { const st = WM._npcStats(n); if (Math.max(...Object.values(st)) < 500 * ((n.lv || 1) - 1)) bad.push(n.n); }
t('世界上的 NPC 也都符合', !bad.length, bad.slice(0, 5));
{ const lo = WM._npcStats({ id: 'q', lv: 4, wt: 'spear', pers: 'greedy', exc: 0, role: 'front' }), hi = WM._npcStats({ id: 'q', lv: 4, wt: 'spear', pers: 'greedy', exc: 1e9, role: 'front' });
  t('這一級練得越多，主能力越高', Math.max(...Object.values(hi)) > Math.max(...Object.values(lo)) + 200, [lo, hi]);
  const s5 = WM._npcStats({ id: 'q', lv: 5, wt: 'spear', pers: 'greedy', exc: 0, role: 'front' });
  t('Lv.5 剛升級 > Lv.4 快升級', Math.max(...Object.values(s5)) >= Math.max(...Object.values(hi)) - 50, [s5, hi]); }
// 地面「這裡的人」：先列街上的，再列酒館裡的
{ const c = E.newChar('hn', 'hn', 'sword'); c.loc = { town: true }; c.wd = { met: {} }; WM.W.chars = WM.W.chars || {};
  const a = L.slice(0, 12); a.forEach((n, i) => { n.st = i < 9 ? 'tav' : 'town'; });
  const out = H.run('here', c, {}) || [];
  t('地面：街上的人排在酒館前面', out.length >= 3 && out.slice(0, 3).every((x) => x.st === 'town'), out.map((x) => x.st)); }
console.log(`npcst: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
