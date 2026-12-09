'use strict';
// W3 指揮能力（使用者 12-08）：NPC 的指揮、眷族的指揮官（玩家不能當）、帶隊會成長並留下紀錄
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_command_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), CM = require(ROOT + '/src/command');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('cm', 'cm', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.cm = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c);
const A = WM._api();
const loki = A.npcMembers('loki');
t('洛基眷族有人', loki.length >= 5);
const vals = loki.map((n) => CM.cmdOf(n));
t('指揮是正整數', vals.every((v) => Number.isInteger(v) && v >= 1), vals);
const cm = CM.commander('loki');
t('指揮官是指揮最高的 NPC', cm && CM.cmdOf(cm) === Math.max(...vals));
const n5 = loki.find((n) => n.lv === 5), n1 = loki.find((n) => n.lv === 1);
t('高等級的人通常比較會帶', CM.cmdOf(n5) > CM.cmdOf(n1), [CM.cmdOf(n5), CM.cmdOf(n1)]);
t('冷靜認真的比懶散的會帶（同等級）', CM.cmdOf({ id: 'a', lv: 3, pers: 'serious' }) - CM.cmdOf({ id: 'a', lv: 3, pers: 'lazy' }) === 22);
// 成長
const v0 = CM.cmdOf(cm); for (let i = 0; i < 20; i++) CM.lead('loki', 'war', true, 8);
const cm2 = CM.commander('loki'), v1 = CM.cmdOf(cm2);
t('帶隊會成長', v1 > v0, [v0, v1]);
t('成長紀錄', cm2.cmdLog.length === 12 && cm2.cmdLog.every((e) => e.k === 'war' && e.ok), cm2.cmdLog.length);
t('次數', cm2.cmdN === 20);
const xp = cm2.cmdXp; CM.lead('loki', 'war', false, 8); t('輸了也學得到，只是少', cm2.cmdXp - xp > 0 && cm2.cmdXp - xp < 12 * 8 / 8);
t('小人族天生會指揮 +12', CM.cmdOf({ id: 'p1', lv: 3, pers: 'hot', race: 'pallum' }) - CM.cmdOf({ id: 'p1', lv: 3, pers: 'hot', race: 'human' }) === 12);
t('排名字母', CM.rankOf(90) === 'S' && CM.rankOf(1) === 'F');
// 玩家所在眷族：家書、view
c.wd.god = 'loki'; c.wd.inbox = [];
for (let i = 0; i < 30; i++) CM.lead('loki', 'exp', true, 10);
t('家人收到成長的消息', (c.wd.inbox || []).some((x) => /指揮 \d+ → \d+/.test(x.s)));
const V = CM.famCmdView('loki');
t('眷族頁有指揮官', V && V.id === cm2.id && V.log.length && V.cmdR);
t('沒有 NPC 的眷族沒有指揮官', CM.commander('nobody_fam') === null);
t('玩家不會是指揮官', !A.pcMembers('loki').some((o) => o.id === (CM.commander('loki') || {}).id));
console.log(`command: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
