'use strict';
// 歌利亞困人／放人：廣播與信件合成人數，不一人一則
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_goltrap_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), Wm = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('gt', 'gt', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 3; world.chars.gt = c;
H.run('worldLoad', process.env.DATA_DIR, world); Wm.ensure(); c.wd = c.wd || {}; Wm._pvp.lightView(c); c.wd.god = 'hestia';
const W = Wm.W, G = Wm._gol;
const fam = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos').slice(0, 5);
for (const n of fam) { n.fam = 'hestia'; n.st = 'dun'; n.f = 20; n.trap = false; c.wd.met = c.wd.met || {}; c.wd.met[n.id] = 1; c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 50; }
t('有家人可測', fam.length >= 3, fam.length);
const logs0 = () => c.log.filter((l) => /被困|可以回家|平安回來/.test(l.s)).map((l) => l.s);
const news0 = () => W.news.filter((n) => /B18 以下/.test(n.s)).map((n) => n.s);
// 困住
W.gol = false;
const nBefore = news0().length, lBefore = logs0().length;
G.trapBelow(true);
t('困住：廣播只有一則人數', news0().length === nBefore + 1 && /名冒險者被困/.test(news0().slice(-1)[0]), news0().slice(-1));
t('困住：信件合成一句', logs0().length === lBefore + 1 && /名冒險者被困/.test(logs0().slice(-1)[0]), logs0().slice(lBefore));
t('困住：標了 trap', fam.every((n) => n.trap));
// 放人（模擬歌利亞被打倒：W.gol 還是 true→false）
W.gol = true;
const B = require(ROOT + '/src/boss'); B._state().alive = false;
const n1 = news0().length, l1 = logs0().length;
G.golHour();
t('放人：廣播合成「終於可以回家」', news0().length === n1 + 1 && /終於可以回家/.test(news0().slice(-1)[0]), news0().slice(-1));
t('放人：信件也合成一句', logs0().length === l1 + 1 && (/終於可以回家|平安回來/.test(logs0().slice(-1)[0])), logs0().slice(l1));
t('放人：trap 清掉', fam.every((n) => !n.trap));
console.log(`goltrap: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
