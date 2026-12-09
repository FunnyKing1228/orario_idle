process.env.DATA_DIR = __dirname + '/P_ss_tmp';
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine');
let ok = 0, bad = 0; const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };
require(R + 'hooks').run('worldLoad', process.env.DATA_DIR, { chars: {} }); require(R + 'world').ensure();
const mk = (k, lv, mf) => { const c = E.newChar('s' + k, 's' + k, 'sword'); c.lv = lv; c.maxFloor = mf; c.loc = { town: true }; c.online = true; c.lastSeen = Date.now(); return c; };
{ const c = mk('a', 3, 18); E.tick({ chars: { [c.id]: c } }); t('Lv3 到 B18 就找到往 B19 的樓梯', c.maxFloor === 19, c.maxFloor); }
{ const c = mk('b', 2, 18); E.tick({ chars: { [c.id]: c } }); t('Lv2 在 B18 還是被公會擋住', c.maxFloor === 18, c.maxFloor); c.lv = 3; E.tick({ chars: { [c.id]: c } }); t('升到 Lv3 之後馬上能下去', c.maxFloor === 19, c.maxFloor); }
{ const c = mk('c', 3, 17); E.tick({ chars: { [c.id]: c } }); t('一般樓層還是要探索', c.maxFloor === 17, c.maxFloor); }
console.log(`safestair: ${ok} 通過，${bad} 失敗`); if (bad) process.exit(1);
