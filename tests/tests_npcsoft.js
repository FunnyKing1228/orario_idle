'use strict';
// NPC Lv6→7 門檻＋Lv5／6 偉業 soft-cap 100（對齊玩家預留）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcsoft_tmp';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const WM = require(ROOT + '/src/world');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
void E;
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const NEED = WM._need, S = WM._soft, G = WM._grow, W = WM.W;

t('NPC_NEED[6] 有限', NEED[6] > NEED[5] && NEED[6] < Infinity, NEED[6]);
t('SOFT_GAP 100', S.NPC_SOFT_GAP === 100);
t('Lv5 soft-cap＝need−100', (() => {
  const n = { lv: 5, exc: 0, gateOk: {} };
  return S.npcExcCap(n) === NEED[5] - 100;
})());
t('Lv6 soft-cap＝need−100', (() => {
  const n = { lv: 6, exc: 0 };
  return S.npcExcCap(n) === NEED[6] - 100;
})());
t('Lv4 無 soft-cap', S.npcExcCap({ lv: 4, exc: 0 }) === NEED[4]);
t('過 soft 不能直接升', (() => {
  const n = { id: 's1', n: '測軟', fam: 'loki', lv: 5, wt: 'sword', pers: 'brave', st: 'town', f: 1, left: 0, rest: 0, exc: NEED[5], money: 0, best: 30, born: 1, job: 'dun' };
  const before = n.lv; G.npcLevel(n);
  return n.lv === before && n.exc === NEED[5] - 100 && n.gateDay > 0;
})());
t('滿日突破後可升 Lv6', (() => {
  const day0 = WM.clock().day;
  const n = { id: 's2', n: '測破', fam: 'loki', lv: 5, wt: 'sword', pers: 'brave', st: 'town', f: 1, left: 0, rest: 0, exc: NEED[5] - 100, money: 0, best: 30, born: 1, job: 'dun', gateDay: day0 };
  G.npcLevel(n);
  return n.lv === 6 && n.exc === 0 && n.gateOk && n.gateOk[5] === 1;
})());
t('Lv6 突破後可升 Lv7', (() => {
  const day0 = WM.clock().day;
  const n = { id: 's3', n: '測七', fam: 'freya', lv: 6, wt: 'sword', pers: 'proud', st: 'town', f: 1, left: 0, rest: 0, exc: NEED[6] - 100, money: 0, best: 50, born: 1, job: 'dun', gateDay: day0 };
  G.npcLevel(n);
  return n.lv === 7 && n.exc === 0;
})());
t('needV4 壓回過高偉業', W.needV4 === 1);
t('進度以 soft 為分母', (() => {
  const n = { lv: 5, exc: Math.floor((NEED[5] - 100) / 2), lvHist: [] };
  const v = G.npcGrowView(n);
  return v.soft === true && v.prog === 50;
})());

console.log(`npcsoft: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
