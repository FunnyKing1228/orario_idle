// 深層的隱藏房間（G-2）
process.env.DATA_DIR = __dirname + '/P_room_tmp';
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine'), F = require(R + 'fun');
require(R + 'hooks').run('worldLoad', process.env.DATA_DIR, { chars: {} }); require(R + 'world').ensure();
let ok = 0, bad = 0; const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };
t('只在 B19 以後', F.EV.room.f === 19);
const mk = () => { const c = E.newChar('r' + Math.random(), 'r', 'sword'); c.lv = 4; c.maxFloor = 30; c.loc = { f: 30, zone: 'main' }; c.state = 'hunt'; c.sess = { val: 0, dealt: 0, taken: 0, secs: 0, faints: 0, kills: 0 }; c.online = true; c.log = []; F.init(c); return c; };
const seen = { chest: 0, nest: 0, relic: 0, item: 0 };
for (let i = 0; i < 300; i++) {
  const c = mk(), m0 = c.money, inv0 = c.inv.length; F._room(c, 30);
  if (c.ev.cur && c.ev.cur.k === 'elite') seen.nest++;
  else if (c.money > m0) { seen.chest++; if (c.inv.length > inv0) seen.item++; }
  else if (c.bag['金核'] > 0) seen.relic++;
}
t('三種都會出現', seen.chest > 100 && seen.nest > 50 && seen.relic > 20, JSON.stringify(seen));
t('寶箱有時有裝備', seen.item > 30 && seen.item < seen.chest, JSON.stringify(seen));
{ const c = mk(); for (let i = 0; i < 30; i++) F._room(c, 30); t('有計數', c.cnt.room === 30); t('文字沉浸', c.log.some((l) => /隱藏的房間/.test(l.s))); }
console.log(`room: ${ok} 通過，${bad} 失敗`); if (bad) process.exit(1);
