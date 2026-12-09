'use strict';
// G-3：遠征隊在深層經過、帶回深層素材
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_dexp_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, f) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.log = []; c.loc = f ? { f, zone: 'main' } : { town: true }; c.lv = 4; c.maxFloor = 40; c.potions = 0; world.chars[id] = c; return c; };
const deep = mk('dp', 30), shallow = mk('sh', 10), town = mk('tw', 0), mine = mk('mn', 30);
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, X = WM._exp; mine.wd.god = 'loki'; deep.wd.god = 'hestia';
const lk = W.npcs.filter((n) => n.fam === 'loki' && n.lv >= 3).map((n) => n.id);
W.exp.loki = { st: 'away', target: 55, who: lk, g17: true, at: 999, id: 'eX' };
for (let i = 0; i < 80; i++) X.expHour();
const met = (c) => c.log.filter((l) => /遠征隊/.test(l.s)).length;
t('深層會碰到遠征隊（一次）', met(deep) === 1 && deep.potions === 2, `${met(deep)} ${deep.potions}`);
t('自己眷族的遠征隊給比較多', met(mine) === 1 && mine.potions === 5, `${met(mine)} ${mine.potions}`);
t('淺層／地面不會', met(shallow) === 0 && met(town) === 0);
t('文字沒有殘留', !deep.log.some((l) => /undefined|\{\w+\}/.test(l.s)));
// 帶回深層素材
const before = JSON.stringify(W.mkt); X.expReturn('loki', W.exp.loki);
t('深層素材變便宜', JSON.stringify(W.news).includes('帶回了深層的素材') && JSON.stringify(W.mkt) !== before);
console.log(`dexp: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
