'use strict';
// 找人×10、一次婉拒
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_scout10_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sc10', 'sc10', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.money = 0; world.chars.sc10 = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), S = A.famState('hestia'), cmd = (m) => H.first('command', c, m);
S.home.hall = 5; S.apps = []; S.fund = 0; c.money = 5000 * 10;
t('找10次：酒館', cmd({ a: 'w_scout10', k: 'tavern' }) === null && S.apps.length === 10, S.apps.length);
t('扣了 10×5000', c.money === 0, c.money);
t('彙整日誌', c.log.some((l) => /酒館打聽/.test(l.s) && /Lv\./.test(l.s) && /找了 10 次|共 ₣/.test(l.s)), c.log.map((l) => l.s).slice(-3));
t('一次日誌不洗版', c.log.filter((l) => /酒館打聽/.test(l.s)).length === 1, c.log.filter((l) => /酒館打聽/.test(l.s)).map((l) => l.s));
const n0 = S.apps.length;
t('一次婉拒', cmd({ a: 'w_reject_all' }) === null && S.apps.length === 0, S.apps.length);
t('婉拒日誌', c.log.some((l) => String(l.s).includes(`一次婉拒了 ${n0}`)), c.log.map((l) => l.s).slice(-2));
t('沒人可婉拒', /沒有人在應徵/.test(cmd({ a: 'w_reject_all' })));
// 錢不夠中途停
S.apps = []; c.money = 5000 * 3 + 100; c.log = [];
t('中途停：只找 3 次', cmd({ a: 'w_scout10', k: 'tavern' }) === null && S.apps.length === 3, S.apps.length);
t('中途停日誌', c.log.some((l) => /錢只夠找 3 次/.test(l.s)), c.log.map((l) => l.s));
// 赫爾墨斯 pity：連找會進保底
S.apps = []; S.fund = 500000 * 10; c.money = 0; c.wd.scoutP = { hermes: 9 }; c.log = [];
t('赫爾墨斯×10', cmd({ a: 'w_scout10', k: 'hermes' }) === null && S.apps.length === 10, S.apps.length);
t('pity 觸發 Lv.4+', S.apps.some((a) => a.lv >= 4), S.apps.map((a) => a.lv));
t('pity 計數清過或重算', (c.wd.scoutP.hermes || 0) < 10, c.wd.scoutP);
console.log(`scout10: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
