'use strict';
// U3（使用者 12-08「魔法前期很爛」）：咒文有固定白值、法杖起家會火花
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_magic_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), A = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const b = (lv) => A.spBase({ lv });
t('白值 Lv1 8', b(1) === 8);
t('白值跟著等級長', b(2) > 15 && b(2) < 25 && b(3) > b(2) && b(5) > 55 && b(5) < 75, [b(2), b(3), b(5)]);
const s = E.newChar('mg1', 'mg1', 'staff');
t('法杖起家會火花', s.arts.book.includes('spark') && s.arts.spells.includes('spark'));
t('戰術清單有火花', s.arts.gam.some((g) => g.a === 'spell:spark' && g.c === 'mpGt'));
t('只給一次', (() => { s.arts.spells = []; s.arts.book = []; require(ROOT + '/src/hooks').run('init', s); return !s.arts.book.length; })());
const w = E.newChar('mg2', 'mg2', 'sword');
t('劍士不會白拿', !w.arts.book.length && !w.arts.gam.some((g) => /spell/.test(g.a)));
// 火花的傷害：魔力 0 的新手也明顯比魔攻本身高（白值×1.0 加上去）
w.loc = { f: 1, zone: 'main' }; w.sess = { t0: Date.now() };
const p = E.stats(w), m = { n: '測試', hp: 1e6, maxhp: 1e6, def: 0, st: {}, acted: 1, k: 'gob' }; w.mons = [m]; w.arts.book.push('spark'); w.arts.spells.push('spark');
let tot = 0; for (let i = 0; i < 200; i++) { const h0 = m.hp; w.arts.mp = 99; A._cast ? A._cast(w, p, 'spark', m) : null; tot += h0 - m.hp; }
if (A._cast) t('火花平均傷害 ≥ 白值＋魔攻的八成', tot / 200 >= (8 + p.matk) * .8, [tot / 200, p.matk]);
t('瞬發詠唱補償 ×1', A.spChantK(0) === 1);
t('4 秒詠唱補償 ×2.4', Math.abs(A.spChantK(4) - 2.4) < 1e-9, A.spChantK(4));
// 魔法欄：場上怪的弱點／抗性帶給畫面（對目前目標標預估）
{ const H = require(ROOT + '/src/hooks');
  w.mons = [{ id: 1, k: 'cgolem', n: '晶石魔像', hp: 100, maxhp: 100, def: 0, dex: 0, st: {}, atk: 1 }];
  const foe = H.merge('view', w).ax.foe;
  t('畫面有目前目標的抗／弱', foe && foe.n === '晶石魔像' && foe.res.includes('fire') && foe.weak.includes('thunder'), foe);
  // 抗火：火花實際約半傷
  const p2 = E.stats(w); let hit = 0; for (let i = 0; i < 80; i++) { const h0 = w.mons[0].hp; w.arts.mp = 99; A._cast(w, p2, 'spark', w.mons[0]); hit += h0 - w.mons[0].hp; w.mons[0].hp = 1e6; }
  const base = (A.spBase(w) + p2.matk); t('抗火咒文約半傷', hit / 80 < base * .7 && hit / 80 > base * .3, [hit / 80, base]);
}
// 長詠唱：爆炎陣應明顯高於「只算倍率、不算詠唱補償」
{ w.mons = [{ id: 2, k: 'goblin', n: '哥布林', hp: 1e9, maxhp: 1e9, def: 0, dex: 0, st: {}, acted: 1, atk: 1 }];
  w.arts.book.push('blaze'); w.arts.spells.push('blaze'); w.arts.mxp = w.arts.mxp || {}; w.arts.mxp.blaze = 0;
  const p3 = E.stats(w); let hit = 0; for (let i = 0; i < 60; i++) { const h0 = w.mons[0].hp; w.arts.mp = 99; A._cast(w, p3, 'blaze', w.mons[0]); hit += h0 - w.mons[0].hp; w.mons[0].hp = 1e9; }
  const bare = (A.spBase(w) + p3.matk) * 1.6; // 無詠唱補償
  t('爆炎陣有詠唱補償', hit / 60 > bare * 1.8, [hit / 60, bare]);
}
console.log(`magic: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
