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
X.denatus();
t('神會給了名字', !!n.alias && JSON.stringify(W.news).includes(n.n), n.alias);
// 不撞名
const all = W.npcs.map((x) => x.alias).filter(Boolean);
t('二つ名幾乎不重複', new Set(all).size >= all.length - 3, `${all.length} ${new Set(all).size}`);
console.log(`alias: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
