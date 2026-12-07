'use strict';
// 神意（K7）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_whim_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world'), WD = require(ROOT + '/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, god) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.maxFloor = 8; world.chars[id] = c; return c; };
const A = mk('wa');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const X = WM._whim, W = WM.W, api = H.api;
const setup = (c, god, t_) => { c.wd.god = god; const L = WD.WHIM[god]; const keep = WD.WHIM[god]; WD.WHIM[god] = L.filter((x) => x.t === t_); X.whimNew(c); WD.WHIM[god] = keep; return c.wd.whim; };
const kill = (c, n, o = {}) => { for (let i = 0; i < n; i++) { E.spawn(c, 'goblin'); const m = c.mons.pop(); Object.assign(m, o); c.cnt.kill = (c.cnt.kill || 0) + 1; H.run('kill', c, m); } };
t('每個主神都有神意', Object.keys(WD.FAMS).every((k) => WD.WHIM[k] && WD.WHIM[k].length), Object.keys(WD.FAMS).filter((k) => !WD.WHIM[k]));
// 強化種
let w = setup(A, 'loki', 'elite'); t('洛基：強化種', w.t === 'elite' && w.f === 6 && /強化種/.test(w.line), JSON.stringify(w));
t('收到信', JSON.stringify(A.wd.inbox).includes('神意'));
A.loc = { f: 5, zone: 'main' }; kill(A, 4, { elite: true }); t('樓層不夠不算', w.p === 0);
A.loc = { f: 7, zone: 'main' }; kill(A, 4, { elite: true }); t('完成', w.done && A.wd.whimPts === 2, JSON.stringify(w));
// 一趟
const B = mk('wb'); w = setup(B, 'hermes', 'trip'); B.loc = { f: 5, zone: 'main' }; kill(B, 100); B.loc = { town: true }; H.run('town', B, false);
t('一趟不夠：重算', !w.done && w.p === 0);
B.loc = { f: 5, zone: 'main' }; kill(B, 260); t('還沒上去不算', !w.done); B.loc = { town: true }; H.run('town', B, false); t('一趟完成', w.done && B.wd.whimPts === 1);
// 不倒下
const C = mk('wc'); w = setup(C, 'hestia', 'nofaint'); C.loc = { f: 5, zone: 'main' }; kill(C, 100); C.faintN = 1; kill(C, 1); t('倒下重來', w.p === 0 && WM._whim.whimProg(C) === 0 + 0, WM._whim.whimProg(C));
kill(C, 300); t('不倒下完成', w.done);
// 換武器
const Dd = mk('wd'); w = setup(Dd, 'freya', 'weapon'); t('最不熟的武器', w.w && w.w !== 'sword' && /（/.test(w.line), w.line);
Dd.loc = { f: 5, zone: 'main' }; kill(Dd, 200); t('用原本武器不算', w.p === 0);
// 素材
const M = mk('wm'); w = setup(M, 'soma', 'mat'); M.mats = { [w.m]: 3 }; H.run('town', M, false); t('素材不夠', !w.done);
M.mats[w.m] = 10; H.run('town', M, false); t('素材交出', w.done && M.mats[w.m] === 10 - w.n, JSON.stringify(M.mats));
// 不靠藥水
const N = mk('wn'); w = setup(N, 'takemikazuchi', 'nopot'); N.loc = { f: 5, zone: 'main' }; kill(N, 2, { elite: true }); N.cnt.pot = (N.cnt.pot || 0) + 1; kill(N, 1, { elite: true }); t('喝藥重來', w.p === 0, w.p);
// 換東西
A.loc = { town: true }; A.wd.whimPts = 6; const s0 = JSON.stringify(A.bag || A.inv || []).length;
t('換稱號', X.whimBuy(A, 'title') === null && A.wd.whimT.includes(WD.WHIM_TITLE.loki));
t('稱號不重複', typeof X.whimBuy(A, 'title') === 'string');
const before = A.log.length; t('換飾品', X.whimBuy(A, 'gift') === null && A.log.slice(before).some((l) => /洛基的/.test(l.s)), JSON.stringify(A.log.slice(-2)));
t('點數不夠', typeof X.whimBuy(A, 'gift') === 'string' && A.wd.whimPts === 1, A.wd.whimPts);
t('換資金', X.whimBuy(A, 'fund') === null && A.wd.whimPts === 0);
A.loc = { f: 3 }; A.wd.whimPts = 5; t('地城裡不能換', typeof X.whimBuy(A, 'fund') === 'string'); A.loc = { town: true };
// 新的一週
W.sec += 1800 * 7; H.run('town', A, false); t('新的一週換新的', A.wd.whim.wk === X.whimWk() && !A.wd.whim.done);
console.log(`whim: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
