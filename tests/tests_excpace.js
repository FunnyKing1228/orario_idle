'use strict';
// 偉業的節奏（2026-12-07 使用者要求）：門檻 Lv3 以前加倍、之後大幅提高；Lv3 起在低等級樓層的偉業只算 1/4；NPC 一起放慢
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_excpace_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), F = require(ROOT + '/src/fun');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('xp', 'xp', 'sword'); c.log = [];
t('門檻 50/120/400/1200', F.LV_NEED[1] === 50 && F.LV_NEED[2] === 120 && F.LV_NEED[3] === 400 && F.LV_NEED[4] === 1200, JSON.stringify(F.LV_NEED));
const at = (lv, f) => { c.lv = lv; c.exc = 0; c.loc = { f, zone: 'main' }; F.addExc(c, 4, 'x'); return c.exc; };
t('Lv1 在 B5：全額', at(1, 5) === 4);
t('Lv2 在 B5：全額（Lv3 以前不打折）', at(2, 5) === 4);
t('Lv3 在 B15：1/4', at(3, 15) === 1, c.exc);
t('Lv3 在 B20：全額', at(3, 20) === 4);
t('Lv4 在 B30：1/4', at(4, 30) === 1);
t('Lv4 在 B40：全額', at(4, 40) === 4);
t('在地面（沒有樓層）不打折', (() => { c.lv = 4; c.exc = 0; c.loc = { town: true }; F.addExc(c, 4, 'x'); return c.exc === 4; })());
c.lv = 3; c.exc = 0; c.loc = { f: 10, zone: 'main' }; F.addExc(c, 1, 'x'); F.addExc(c, 1, 'x');
t('小數會累積', c.exc === .5, c.exc);
// 打折時戰報寫清楚（不然計數不動會以為壞了）
c.log = []; c.lv = 3; c.loc = { f: 10, zone: 'main' }; F.addExc(c, 1, '打倒強化種');
t('打折的戰報', c.log.some((l) => /算不上什麼偉業/.test(JSON.stringify(l))), JSON.stringify(c.log.slice(-1)));
c.log = []; c.loc = { f: 25, zone: 'main' }; F.addExc(c, 1, '打倒強化種');
t('夠深就是★偉業', c.log.some((l) => /★ 偉業/.test(JSON.stringify(l))), JSON.stringify(c.log.slice(-1)));
const src = fs.readFileSync(ROOT + '/src/world.js', 'utf8');
const m = src.match(/const NPC_NEED0 = (\{[^}]*\})/); const N = Function('return ' + m[1].replace('Infinity', '1/0'))();
t('NPC 門檻：Lv1、Lv2 照舊；Lv3 以上 12-09 使用者要中高級長得快一點；Lv6 可升 7', N[1] >= 400 && N[2] >= 840 && N[3] >= 1200 && N[4] >= 2600 && N[5] >= 4300 && N[6] >= 7200 && N[6] < Infinity, m[1]);
// W1：Lv2 起門檻再除以成長倍率
const NN = require(ROOT + '/src/world.js')._need;
t('W1 NPC 門檻：Lv1 不變、Lv2 ÷0.8、Lv3 ÷0.7、Lv6 有限', NN[1] === 400 && NN[2] === 1050 && NN[3] === 1714 && NN[6] === 18000, JSON.stringify(NN));

{ const g = require(ROOT + '/src/engine.js').lvGK; t('W1 成長倍率 1/.8/.7/.6…/.1', g(1) === 1 && g(2) === .8 && g(3) === .7 && g(4) === .6 && g(9) === .1 && g(12) === .1); }
console.log(`excpace: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
