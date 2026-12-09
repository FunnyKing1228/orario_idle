'use strict';
// Lv.2 以上的成員一定要有二つ名
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_alias2_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const c = E.newChar('al', 'al', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.al = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, X = WM._alias;
const noName = () => W.npcs.filter((n) => n.lv >= 2 && !n.alias && n.fam !== 'thanatos' && n.st !== 'dead');
t('新世界的老手都有名字', noName().length === 0, noName().map((n) => n.n).join(','));
t('塔納托斯的人保持無名', W.npcs.some((n) => n.fam === 'thanatos' && !n.alias));
// 自己眷族裡沒名字的 Lv2：排進神會
const k = 'hestia'; c.wd.god = k;
const n = W.npcs.find((x) => x.fam !== 'thanatos' && x.lv >= 2); n.fam = k; n.alias = ''; n.ruby = '';
const o = W.npcs.find((x) => x.fam !== 'thanatos' && x.fam !== k && x.lv >= 2 && x !== n); o.alias = '';
W.denQ = []; X.aliasBackfill(); X.aliasBackfill();
t('自己眷族的排進神會（只排一次）', W.denQ.filter((e) => e.id === n.id).length === 1 && !n.alias);
t('別人眷族的直接補上', !!o.alias);
c.denEchoDay = 0; c.log = [];
X.denatus();
t('神會給了名字', !!n.alias && JSON.stringify(W.news).includes(n.n), n.alias);
t('落幕設 echo', W.denEcho && W.denEcho.n >= 1 && W.denEcho.day === WM.clock().day, W.denEcho);
t('在地面路過當場唸', c.denEchoDay === W.denEcho.day && c.log.some((l) => /巴別塔頂樓的窗還亮著|街上有人在傳/.test(l.s)), c.log.map((l) => l.s).filter((s) => /神會/.test(s)).slice(-2));
{ const day = WM.clock().day;
  W.denEcho = { day, n: 1, named: [c.id] }; c.denEchoDay = 0; c.log = []; X.denEcho(c);
  t('自己被命名餘韻', c.denEchoDay === day && c.log.some((l) => /念你的二つ名/.test(l.s)));
  const nEcho = c.log.filter((l) => /念你的二つ名|窗還亮著|喝酒大會/.test(l.s)).length; X.denEcho(c);
  t('神會餘韻不重複', c.log.filter((l) => /念你的二つ名|窗還亮著|喝酒大會/.test(l.s)).length === nEcho);
  W.denEcho = { day, n: 0, named: [] }; c.denEchoDay = 0; c.log = []; X.denEcho(c);
  t('喝酒大會餘韻', c.log.some((l) => /喝酒大會/.test(l.s)));
  const c2 = E.newChar('al2', 'al2', 'dagger'); c2.online = true; c2.loc = { f: 3, zone: 'main' }; world.chars.al2 = c2; WM.ensure(); c2.wd = c2.wd || {}; require(ROOT + '/src/world')._pvp.lightView(c2); c2.wd.god = 'hestia'; c2.denEchoDay = 0; c2.log = [];
  W.denEcho = { day, n: 1, named: [] }; H.run('town', c2, false);
  t('地城不唸', !c2.denEchoDay);
  c2.loc = { town: true }; H.run('town', c2, false);
  t('回地面補唸', c2.denEchoDay === day && c2.log.some((l) => /窗還亮著|街上有人在傳/.test(l.s)));
  W.denEcho.day = day - 2; c2.denEchoDay = 0; c2.log = []; H.run('town', c2, false);
  t('神會過期不唸', !c2.denEchoDay && !c2.log.some((l) => /巴別塔|喝酒大會/.test(l.s)));
}
// 不撞名
const all = W.npcs.map((x) => x.alias).filter(Boolean);
t('二つ名幾乎不重複', new Set(all).size >= all.length - 3, `${all.length} ${new Set(all).size}`);
console.log(`alias: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
