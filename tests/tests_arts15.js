'use strict';
// S3：每種武器 15 招武技，門檻拉到 15 萬，新招偏接招
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_arts15_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const W = ['dagger', 'sword', 'heavy', 'spear', 'bow', 'fist', 'staff'];
for (const w of W) {
  const L = AD.ART_ORDER[w];
  t(w + '：15 招', L.length === 15, L.length);
  t(w + '：門檻由小到大', L.every((k, i) => !i || AD.ARTS[k].m > AD.ARTS[L[i - 1]].m));
  t(w + '：最後一招 15 萬', AD.ARTS[L[14]].m === 150000);
  t(w + '：第 6 招起 ≥ 3 萬（模擬器 8 小時碰不到）', AD.ARTS[L[5]].m >= 30000);
  t(w + '：新招都有說明、冷卻、效果', L.slice(5).every((k) => AD.ARTS[k].d && AD.ARTS[k].cd > 0 && AD.ARTS[k].g));
  t(w + '：接招的對象存在', L.slice(5).every((k) => (AD.ARTS[k].g.bonus || []).every((b) => !b.if.startsWith('after:') || AD.ARTS[b.if.slice(6)])));
}
t('key 不撞流派節點', Object.keys(AD.ARTS).every((k) => !AD.NODE[k] || AD.ARTS[k].node));
t('目錄送得出去', W.every((w) => A.CATALOG.order[w].length === 15));
const MK = Object.keys(D.MON)[0];
const mk = (w) => { const c = E.newChar('a' + Math.random(), 'ar', w); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; return c; };
const big = (c) => { const m = E.spawn(c, MK); m.hp = m.maxhp = 1e7; m.dex = 0; return m; };
// 熟練度不到用不了，到了可以
{ const c = mk('dagger'); c.arts.mastery.dagger = 29999; t('熟練度不夠：亂舞不能用', !A.artReady(c, 'd_flurry'));
  c.arts.mastery.dagger = 30000; t('3 萬：亂舞可以用', A.artReady(c, 'd_flurry')); t('還沒到：千刃不能用', !A.artReady(c, 'd_finale')); }
// 每一招都打得出去、不報錯
for (const w of W) { let ok = true, err = '';
  for (const k of AD.ART_ORDER[w].slice(5)) { const c = mk(w); c.arts.mastery[w] = 2e5; for (let i = 0; i < 3; i++) big(c); const p = E.stats(c);
    try { A.runArt(c, p, k); } catch (e) { ok = false; err = k + ' ' + e.message; } if (c.arts.cd[k] !== AD.ARTS[k].cd) { ok = false; err = k + ' 冷卻'; } }
  t(w + '：10 招都打得出去', ok, err); }
// 接招：影縫之後的影襲比較痛
const avg = (f, n = 60) => { let s = 0; for (let i = 0; i < n; i++) s += f(); return s / n; };
{ const dmg = (after) => { const c = mk('dagger'); c.arts.mastery.dagger = 2e5; const m = big(c); if (after) c.arts.la = { k: 'd_pin', t: 8 }; A.runArt(c, E.stats(c), 'd_shadow', m); return 1e7 - m.hp; };
  const a0 = avg(() => dmg(false)), a1 = avg(() => dmg(true)); t('影襲：接在影縫之後 ≥ ×2', a1 > a0 * 2, [a0, a1]); }
{ const c = mk('dagger'); c.arts.mastery.dagger = 2e5; const m = big(c); A.runArt(c, E.stats(c), 'd_pin', m); t('出招後記下「上一招」', c.arts.la && c.arts.la.k === 'd_pin');
  t('條件：after 成立', A.artCond(c, E.stats(c), m, 'after:d_pin')); t('條件：別的招不成立', !A.artCond(c, E.stats(c), m, 'after:d_twin')); }
// 割喉：殘血 ×3
{ const dmg = (low) => { const c = mk('dagger'); c.arts.mastery.dagger = 2e5; const m = big(c); if (low) m.hp = 2e6; const h = m.hp; A.runArt(c, E.stats(c), 'd_throat', m); return h - m.hp; };
  const a0 = avg(() => dmg(false)), a1 = avg(() => dmg(true)); t('割喉：殘血 ×3', a1 > a0 * 2.5, [a0, a1]); }
// 打斷後的計時
{ const c = mk('sword'); c.arts.mastery.sword = 2e5; const m = big(c); m.ch = { n: '蓄力', t: 3 }; A.interrupt(c, m); t('打斷後記下', c.arts.li > 0 && A.artCond(c, E.stats(c), m, 'afterInt')); }
// 自己的效果
{ const c = mk('sword'); c.arts.mastery.sword = 2e5; big(c); A.runArt(c, E.stats(c), 'sw_guard'); t('守勢：護盾＋減傷', c.arts.st.shield && c.arts.st.shield.v > 0 && c.arts.st.wall); }
{ const c = mk('dagger'); c.arts.mastery.dagger = 2e5; big(c); c.atb = 0; A.runArt(c, E.stats(c), 'd_mirage'); t('幻影步：殘影＋行動條', c.arts.st.blur && c.atb >= .3); }
{ const c = mk('staff'); c.arts.mastery.staff = 2e5; big(c); c.arts.mp = 0; A.runArt(c, E.stats(c), 'st_drain'); t('吸魔：回精神力', c.arts.mp > 0); }
{ const c = mk('heavy'); c.arts.mastery.heavy = 2e5; const ms = [big(c), big(c), big(c)]; let n = 0; for (let i = 0; i < 20; i++) { for (const m of ms) { m.st = {}; m.sti = 0; } c.arts.cd = {}; A.runArt(c, E.stats(c), 'hv_roar'); n += ms.filter((m) => m.st.stun).length; } t('咆哮：大約六成暈', n > 20 && n < 52, n); }
// 全體：打到每一隻
{ const c = mk('spear'); c.arts.mastery.spear = 2e5; const ms = [big(c), big(c), big(c)]; for (const m of ms) m.def = 0; for (let i = 0; i < 10 && !ms.every((m) => m.hp < 1e7); i++) { c.arts.cd = {}; A.runArt(c, E.stats(c), 'sp_wheel'); } t('槍輪：三隻都受傷（會被閃，最多試 10 次）', ms.every((m) => m.hp < 1e7)); }
// 法杖的新招是魔法（不吃閃避）
{ let miss = 0; for (let i = 0; i < 30; i++) { const c = mk('staff'); c.arts.mastery.staff = 2e5; const m = big(c); m.dex = 1e6; A.runArt(c, E.stats(c), 'st_lance', m); if (m.hp >= 1e7) miss++; } t('魔槍：不會被閃', miss === 0, miss); }
// 打到一半解鎖：熟練度跨過門檻時自動加進戰術
{ const c = mk('dagger'); c.arts.mastery.dagger = 29990; big(c); const p = E.stats(c); for (let i = 0; i < 200 && c.arts.mastery.dagger < 30000; i++) { c.arts.cd = {}; A.runArt(c, p, 'd_twin'); if (!c.mons.length) big(c); }
  t('跨過 3 萬：亂舞進戰術清單', c.arts.gam.some((x) => x.a === 'art:d_flurry'), c.arts.mastery.dagger); }
console.log(`${pass} 通過，${fail} 失敗`);
