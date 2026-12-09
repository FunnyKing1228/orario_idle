'use strict';
// V3 遠征的選配（使用者 12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_kit_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.lv = 3; c.maxFloor = 20; c.money = 1e6; world.chars[id] = c; return c; };
const A = mk('ka'), B = mk('kb'), C = mk('kc');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
for (const c of [A, B, C]) { c.wd = c.wd || {}; WM._pvp.lightView(c); }
A.wd.god = 'hestia'; const api = WM._api(), S = api.famState('hestia');
const K = WM._kit, X = WM._pexp, cmd = (c, m) => (m.a === 'w_pexp' ? X.pexpStart(c, m.to, m.sup, m.corps, m.kit) : (m.a === 'w_pexpj' && c.wd && (c.wd.xq = null), H.first('command', c, m))); // 遠征的機制測試：誰能發起（每日次數）另外在 tests_xcd
t('越深越貴', K.kitCost('flare', 30) > K.kitCost('flare', 15) && K.kitCost('ration', 15) === 8000, [K.kitCost('flare', 30), K.kitCost('ration', 15)]);
t('六樣都有說明', Object.values(K.PEXP_KIT).length === 6 && Object.values(K.PEXP_KIT).every((x) => x.n && x.d && x.base > 0));
// 先從眷族資金付
S.fund = 10000; const m0 = A.money, tot = 40 * X.PEXP.supCost + K.kitCost('ration', 22) + K.kitCost('tent', 22);
t('成立（帶乾糧、帳篷）', cmd(A, { a: 'w_pexp', to: 22, sup: 40, kit: ['ration', 'tent', 'bogus'] }) === null && A.wd.pexp.kit.ration && A.wd.pexp.kit.tent && !A.wd.pexp.kit.bogus);
t('眷族資金先扣、不夠的從自己', S.fund === 0 && A.money === m0 - (tot - 10000), [S.fund, m0 - A.money, tot]);
// 乾糧：消耗 ×0.75
A.loc = { f: 20, zone: 'x' }; A.state = 'hunt'; const s0 = A.wd.pexp.sup; X.pexpHour(); const eat = s0 - A.wd.pexp.sup;
t('乾糧：每小時少吃', Math.abs(eat - X.PEXP.eatH * .75) < 1e-9, eat);
// 帳篷：紮營不花補給
A.maxFloor = 21; A.loc = { f: 21, zone: 'x' }; X.pexpKill(A); A.loc = { town: true }; const s1 = A.wd.pexp.sup; X.pexpTown(A, false);
t('帳篷：紮營不花補給', A.wd.pexp.camp === 21 && A.wd.pexp.sup === s1 && A.log.some((l) => l.s.includes('帳篷')), A.wd.pexp);
// 測繪圖、信號彈、延長許可、搬運工
B.money = 1e7; const until0 = WM.W.sec;
t('搬運工：補給上限 +50', cmd(B, { a: 'w_pexp', to: 21, sup: 250, kit: ['porter', 'map', 'flare', 'permit'] }) === null, B.wd.pexp);
t('延長許可：期限 4 天', Math.abs(B.wd.pexp.until - until0 - WM.DAY * 4) < 2);
t('沒有搬運工：250 份不行', typeof cmd(C, { a: 'w_pexp', to: 21, sup: 250 }) === 'string');
B.maxFloor = 20; B.loc = { f: 20, zone: 'x' }; X.pexpKill(B); B.loc = { town: true }; X.pexpTown(B, false);
const v = WM._pvp.heavyView ? null : null; const go = Math.ceil(20 / X.PEXP.goPer / 2);
require(ROOT + '/src/boss')._state().alive = false; const s2 = B.wd.pexp.sup; const gr = X.pexpGo(B);
t('測繪圖：回營地補給減半', gr === null && B.wd.pexp.sup === s2 - go, [gr, s2 - B.wd.pexp.sup, go]);
B.trip = null; B.loc = { town: true }; X.pexpTown(B, true);
t('信號彈：第一次倒下不失敗', !!B.wd.pexp && B.wd.pexp.flared && B.log.some((l) => l.s.includes('信號彈')));
X.pexpTown(B, true); t('第二次倒下就失敗', !B.wd.pexp);
// 錢不夠
C.money = 100; t('錢不夠擋下', /不夠/.test(cmd(C, { a: 'w_pexp', to: 21, sup: 40, kit: ['flare'] })));
console.log(`kit: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
