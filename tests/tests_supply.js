// 深層的補給商人
process.env.DATA_DIR = __dirname + '/P_sup_tmp';
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine'), D = require(R + 'data');
require(R + 'hooks').run('worldLoad', process.env.DATA_DIR, { chars: {} }); require(R + 'world').ensure();
let ok = 0, bad = 0; const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };
const mk = (f, pot, hunt = true) => { const c = E.newChar('s' + Math.random(), 's', 'sword'); c.lv = 4; c.maxFloor = 50; c.loc = { f, zone: D.FLOORS[f].areas[0].k }; c.hunt = hunt; c.mons = []; c.potions = pot; c.money = 1e7; c.log = []; c.sess = { val: 0, dealt: 0, taken: 0, secs: 0, faints: 0, kills: 0 }; return c; };
const buy = (c) => { const m = c.money, p = c.potions; E.tickChar(c, Date.now()); return { n: c.potions - p, each: c.potions > p ? (m - c.money) / (c.potions - p) : 0 }; };
{ const r = buy(mk(8, 1)); t('B8 照舊三倍', r.n > 0 && r.each === D.POTION.cost * 3, JSON.stringify(r)); }
{ const r = buy(mk(24, 0)); t('B24 五倍', r.n > 0 && r.each === D.POTION.cost * 5, JSON.stringify(r)); }
{ const r = buy(mk(37, 1)); t('B37 五倍', r.n > 0 && r.each === D.POTION.cost * 5, JSON.stringify(r)); }
{ const r = buy(mk(30, 0)); t('B30 沒有', r.n === 0); }
{ const r = buy(mk(24, 5)); t('還有藥不買', r.n === 0); }
{ const c = mk(50, 3, false); const r = buy(c); t('B50 營地休息時補', r.n > 0 && r.each === D.POTION.cost * 4 && c.log.some((l) => /深層營地/.test(l.s)), JSON.stringify(r)); }
{ const WM = require(R + 'world'); delete WM.W.b50; WM.W.b50 = { fac: { apot: { m: 0, mats: {}, done: true, by: {} } } };
  const c = mk(50, 3, false); const r = buy(c);
  t('B50 藥商帳篷蓋好後兩倍', r.n > 0 && r.each === D.POTION.cost * 2 && c.log.some((l) => /兩倍價/.test(l.s)), JSON.stringify(r)); }
console.log(`supply: ${ok} 通過，${bad} 失敗`); if (bad) process.exit(1);
