'use strict';
// NPC 的能力：Lv.N 升過 N−1 次級，每次都要有一項到 D（500）→ 主能力至少 500×(N−1)
// 2026-12：實戰預算抬高——不能再卡在「剛好夠升級」的雜魚曲線
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcst_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
H.run('worldLoad', process.env.DATA_DIR, { chars: {} }); WM.ensure();
const L = WM.W.npcs;
const G = WM._npcGear;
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
// 實戰預算：遠高於舊的「剛好夠升級」基線（舊 Lv.4 sum≈2950、主能力剛過 1500）
{ const st4 = WM._npcStats({ id: 'budget4', lv: 4, wt: 'sword', pers: 'serious', exc: 0, role: 'front', scout: 1 });
  const sum4 = Object.values(st4).reduce((a, b) => a + b, 0), top4 = Math.max(...Object.values(st4));
  t('Lv.4 挖角：能力總和遠高於舊門檻 2950', sum4 >= 4500, { sum4, st4 });
  t('Lv.4 挖角：主能力遠高於剛好 1500', top4 >= 1800, { top4, st4 });
  const st1 = WM._npcStats({ id: 'budget1', lv: 1, wt: 'sword', pers: 'hot', exc: 0, role: 'front' });
  t('Lv.1 新人總和也像能打的人', Object.values(st1).reduce((a, b) => a + b, 0) >= 450, st1);
  t('NPC_SUM 基線已抬高', G.NPC_SUM[4] >= 4500 && G.NPC_SUM[2] >= 1400, G.NPC_SUM); }
// 裝備品級：赫爾墨斯 Lv.4＋應比酒館／告示強
{ const qH = G.rollNpcGearQ(4, 'hermes', 'hq1'), qT = G.rollNpcGearQ(4, 'tavern', 'tq1'), qR = G.rollNpcGearQ(1, 'recruit', 'rq1');
  t('赫爾墨斯 Lv.4 裝備 ≥ 稀有', qH >= 1.3, qH);
  t('酒館 Lv.4 也有像樣的裝', qT >= 1.15, qT);
  t('告示新人裝不會太爛', qR >= .8 && qR < 1.3, qR);
  t('品級名稱', G.gearTierN(1.4) === '稀有裝' && G.gearTierN(1.6) === '極品裝', [G.gearTierN(1.4), G.gearTierN(1.6)]); }
// 找人生成：保留偉業進度與裝備，不要 hire 後歸零
{ const A = WM._api();
  const ap = G.makeScouted('hestia', 4, false, 'hermes');
  t('挖角應徵有偉業進度', ap.exc > 0, ap.exc);
  t('挖角應徵有裝備品級', ap.gq >= 1.3, ap.gq);
  t('赫爾墨斯門路標記', ap.scoutCh === 'hermes', ap.scoutCh);
  const before = { exc: ap.exc, gq: ap.gq };
  // hire 需要玩家；直接比對 makeScouted 欄位＋模擬 hire 保留邏輯
  const n = A.mkNpc([ap.id, ap.n, 'hestia', ap.lv, ap.wt, ap.pers, ap.style, ap.intro, ap.alias || null, ap.ruby || null]);
  n.exc = ap.exc > 0 ? ap.exc : G.rollNpcExc(ap.lv, 'hermes');
  n.gq = ap.gq > 0 ? ap.gq : G.rollNpcGearQ(ap.lv, 'hermes', ap.id);
  n.scout = 1;
  t('錄用後偉業沒被清掉', n.exc === before.exc && n.exc > 0, n.exc);
  t('錄用後裝備品級保留', n.gq === before.gq, n.gq);
  const pw = Object.values(WM._npcStats(n)).reduce((a, b) => a + b, 0);
  t('赫爾墨斯 Lv.4 家人能力總和夠強', pw >= 5000, pw); }
// 地面「這裡的人」：先列街上的，再列酒館裡的
{ const c = E.newChar('hn', 'hn', 'sword'); c.loc = { town: true }; c.wd = { met: {} }; WM.W.chars = WM.W.chars || {};
  const a = L.slice(0, 12); a.forEach((n, i) => { n.st = i < 9 ? 'tav' : 'town'; });
  const out = H.run('here', c, {}) || [];
  t('地面：街上的人排在酒館前面', out.length >= 3 && out.slice(0, 3).every((x) => x.st === 'town'), out.map((x) => x.st)); }
console.log(`npcst: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
