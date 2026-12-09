'use strict';
// 魔法熟練度 M3
const path = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(path + 'engine'), A = require(path + 'arts'), AD = require(path + 'artsdata'), H = require(path + 'hooks');
let R = 0.5; E.setRandom(() => R);
let ok = 0, bad = 0; const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FAIL ' + n + ' ' + x); } };
const mk = () => { const c = E.newChar('t' + Math.random(), 'tester', 'sword'); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = false; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.st.mag = 300; A.init(c); return c; };
const spawn = (c) => { E.spawn(c, 'orc'); const m = c.mons[c.mons.length - 1]; m.hp = m.maxhp = 99999; m.def = 0; return m; };
const P = (c) => E.stats(c);
{ const c = mk(); t('新的是 I', A.spRank(c, 'smite') === 1);
  const m = spawn(c), p = P(c); c.arts.mp = 9999; A.cast(c, p, 'smite', m); t('施放 +1', c.arts.mxp.smite === 1);
  A.cast(c, p, 'lance', m); t('詠唱長加多', c.arts.mxp.lance === 2);
  c.arts.mxp.smite = 39; A.cast(c, p, 'smite', m); t('升到 II', A.spRank(c, 'smite') === 2 && c.log.some((l) => /熟練 II/.test(l.s)));
  c.arts.mxp.smite = 1000; t('V', A.spRank(c, 'smite') === 5); }
{ const c = mk(); const m = spawn(c), p = P(c); c.arts.mp = 9999; A.cast(c, p, 'smite', m); const d1 = 99999 - m.hp; m.hp = 99999;
  c.arts.mxp.smite = 1000; A.cast(c, p, 'smite', m); const d2 = 99999 - m.hp; t('V 威力 +20%', Math.abs(d2 / d1 - 1.2) < .02, `${d1} ${d2}`); }
{ const c = mk(); const m = spawn(c), p = P(c); c.arts.mp = 9999; c.arts.mxp.lance = 1000; const mp0 = c.arts.mp; const expect = A.spMp(c, 'lance'); A.cast(c, p, 'lance', m);
  t('V 精神力依熟練略減（在成長倍率上 −20%）', mp0 - c.arts.mp === expect && expect === Math.round(AD.SPELLS.lance.mp * A.spMpMul(c, 'lance') * .8), [mp0 - c.arts.mp, expect]); }
{ const c = mk(); const m = spawn(c), p = P(c); c.arts.spells = ['lance']; c.arts.mp = 9999; A.startSpell(c, p, 'lance', m); const t1 = c.arts.chant.total; c.arts.chant = null;
  c.arts.mxp.lance = 1000; A.startSpell(c, p, 'lance', m); const t2 = c.arts.chant.total; t('V 詠唱 −20%', Math.abs(t2 / t1 - .8) < .01, `${t1} ${t2}`); }
// 書店重複 → 熟練
{ const c = mk(); c.loc = { town: true }; c.money = 1e10; for (let i = 0; i < 60; i++) H.first('command', c, { a: 'grimdraw', cat: 'light', tier: 'plain' });
  t('重複的書加熟練', Object.values(c.arts.mxp).some((x) => x >= 30), JSON.stringify(c.arts.mxp)); }
t('目錄有門檻', Array.isArray(A.CATALOG.rank) && A.CATALOG.rank.length === 5);
console.log(`spellrank: ${ok} 通過，${bad} 失敗`); process.exit(bad ? 1 : 0);
