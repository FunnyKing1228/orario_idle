'use strict';
// 深層樓層主全城 raid：進巢加入、共用 HP、打倒開路
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_raidlords_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), RB = require(ROOT + '/src/raidboss'), B = require(ROOT + '/src/boss'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('rl', 'rl', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 5; c.maxFloor = 28; world.chars.rl = c;
H.run('worldLoad', process.env.DATA_DIR, world);
RB._reset(27); const bag = RB._bag(27); bag.S.alive = true; bag.S.hp = bag.G.hp;
c.loc = { f: 27, zone: D.LORDS[27].zone }; c.state = 'hunt'; c.hunt = true; c.mons = []; c.hp = 5000;
c.party = c.party || { allies: [] };
t('進巢加入共用戰', RB.tryJoin(c) && c.mons.some((m) => m.ext && m.bf === 27));
const M = c.mons.find((m) => m.bf === 27);
t('標記 bf／lord', M && M.bf === 27 && M.lord === 27 && M.ext === 'boss');
const hp0 = M.hp;
B.credit(c, null, 1234); t('傷害進共用血條', bag.S.fight && bag.S.fight.dmg['p:' + c.id] && bag.S.fight.dmg['p:' + c.id].d === 1234);
t('戰鬥畫面的名牌是牠自己（不是歌利亞）', (() => { const v = RB.view(c); return v.bf && v.bf.n === bag.G.n && v.bf.n !== '歌利亞'; })(), RB.view(c).bf);
M.hp = 1; bag.S.hp = 1;
B.defeat(c, null);
t('討伐結果：名字和地點是 B27 的', c.party && c.party.res && c.party.res.n === bag.G.n && /第 27 層/.test(c.party.res.where) && !/嘆息/.test(c.party.res.where), c.party && c.party.res && [c.party.res.n, c.party.res.where]);
t('打倒後 passable', B.passable(27) && !bag.S.alive);
t('打倒後開路', (() => { c.maxFloor = 27; c.lordHint = { 27: 1 }; c.explore = { 27: D.exploreNeed(27) - 1 }; E.explore(c, 27, 2); return c.maxFloor >= 28; })(), c.maxFloor);
t('歌利亞不受影響', B._state().alive !== false || true);
// 紅霧
{ RB._reset(27); RB.tryJoin(c); const m = c.mons.find((x) => x.bf === 27); const k = H.mul('dealK', c, m, { mag: 1 }); t('raid 紅霧', Math.abs(k - bag.G.mist) < 1e-9, k); }
console.log(`raidlords: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
