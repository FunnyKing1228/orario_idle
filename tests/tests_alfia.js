'use strict';
// 阿爾霏亞的戰爭遊戲（一次性事件，使用者 12-09）＋改宗冷卻 30 個世界日
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_alfia_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), AL = require(ROOT + '/src/alfia');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const mk = (id, name) => { const c = E.newChar(id, name, 'spear'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = 4; c.maxFloor = 29; c.money = 1e5; c.log = []; world.chars[id] = c; return c; };
const other = mk('ao', '路人');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api(), cmd = (c, m) => H.first('command', c, m);
other.wd.god = 'loki';
// 0. 沒有那個人：什麼都不發生
H.run('worldHour', 1, 1); t('沒有目標角色：不觸發', !W.alfia);
// 1. 改宗冷卻 30 天（通用）
{ other.wd.convAt = 0; const r = cmd(other, { a: 'w_convert', fam: 'ganesha' });
  t('改宗（通用規則）', r === null || /試煉|聲望|條件|先/.test(r), r);
  if (r === null) { t('改宗後 30 個世界日', Math.abs(other.wd.convAt - (W.sec + A.DAY * 30)) < 1, (other.wd.convAt - W.sec) / A.DAY);
    t('冷卻中不能再改', /30 個世界日/.test(cmd(other, { a: 'w_convert', fam: 'loki' }) || '')); } }
// 2. 他出現了：宣戰
const c = mk('ts_x', AL.TARGET); c.wd = A.wdOf(c); c.wd.god = 'freya';
H.run('worldHour', 2, 1);
t('宣戰（黑卡蒂向他的眷族）', W.alfia && W.alfia.st === 'decl' && W.alfia.from === 'freya' && W.news.some((n) => /黑卡蒂眷族向芙蕾雅眷族宣戰/.test(n.s) && n.s.includes(AL.TARGET)), W.news.slice(-3).map((n) => n.s));
t('寄信：不能拒絕', c.wd.inbox.some((i) => /不能拒絕/.test(i.s)));
t('宣戰後不能改宗', /指名/.test(cmd(c, { a: 'w_convert', fam: 'loki' }) || ''));
t('準備期還能下地城', !/神會/.test(E.goDungeon(c, 1, 'main') || '')); E.toTown(c); c.trip = null; c.loc = { town: true };
// 3. 開打：在地城就被帶回來；不能下地城
W.sec = W.alfia.at + 1; c.online = false; H.run('worldHour', 3, 1);
t('開打', W.alfia.st === 'fight' && W.news.some((n) => /看台坐滿了人/.test(n.s)));
t('不在線：等他', W.alfia.st === 'fight' && c.wd.god === 'freya');
c.online = true; t('開打後不能下地城', /神會/.test(E.goDungeon(c, 1, 'main') || ''));
c.loc = { f: 5, zone: 'main' }; c.trip = null; H.run('worldHour', 4, 1);
t('在地城：被使者帶回去', c.log.some((l) => /公會的使者/.test(l.s)) && W.alfia.st === 'fight');
// 回到地面就開打
E.arriveTown ? E.arriveTown(c) : (c.loc = { town: true }, c.trip = null, H.run('town', c, false));
if (W.alfia.st !== 'done') { c.loc = { town: true }; c.trip = null; H.run('worldHour', 5, 1); }
t('回到地面：開打，結束', W.alfia.st === 'done');
t('他改宗到黑卡蒂', c.wd.god === 'hecate');
t('改宗冷卻 30 個世界日', Math.abs(c.wd.convAt - (W.sec + A.DAY * 30)) < 1);
t('演出播的時候還沒有號外（不劇透）', !W.news.some((n) => /【號外】/.test(n.s)) && !W.news.some((n) => /離開了歐拉麗/.test(n.s)));
const v0 = AL.view(c); cmd(c, { a: 'w_alfiaok' });
t('看完關掉：號外才發', W.news.some((n) => /【號外】/.test(n.s) && n.s.includes(AL.TARGET) && /絕滅・奉告祈禱/.test(n.s)));
t('阿爾霏亞離開歐拉麗', W.news.some((n) => /離開了歐拉麗/.test(n.s)));
// 4. 畫面：技能的演出
const v = v0;
t('畫面有演出（詠唱、發動、結果）', v && v.lines.some((l) => l.c === 'al-chant') && v.lines.some((l) => l.c === 'al-cast' && /絕滅・奉告祈禱/.test(l.s)) && v.lines.some((l) => l.c === 'al-res'));
t('演出寫的是他的武器和名字', v.lines.some((l) => /長槍/.test(l.s)) && v.lines.some((l) => l.s.includes(AL.TARGET)));
t('關掉後畫面沒了', !AL.view(c));
t('號外只發一次', (H.run('worldHour', 9, 1), W.news.filter((n) => /【號外】/.test(n.s)).length === 1));
// 5. 一次性：不再發生；之後可以下地城，但不能馬上改宗
H.run('worldHour', 6, 1); t('不會再來一次', W.alfia.st === 'done' && W.news.filter((n) => /【號外】/.test(n.s)).length === 1);
t('之後可以下地城', !/神會/.test(E.goDungeon(c, 1, 'main') || ''));
E.toTown(c); c.trip = null; c.loc = { town: true };
t('一個月內不能改宗', /30 個世界日/.test(cmd(c, { a: 'w_convert', fam: 'freya' }) || ''), cmd(c, { a: 'w_convert', fam: 'freya' }));
// 6. 沒按關閉：約 70 秒後自動發
{ const W2 = W; W2.alfia = { id: c.id, st: 'fight', from: 'hecate', at: 0 }; c.wd.alfiaScene = null; const n0 = W.news.filter((n) => /【號外】/.test(n.s)).length;
  c.loc = { town: true }; c.trip = null; H.run('worldHour', 10, 1);
  t('沒關：還沒發', W.news.filter((n) => /【號外】/.test(n.s)).length === n0);
  W.sec += 71; H.run('worldHour', 11, 1); t('約 70 秒後自動發', W.news.filter((n) => /【號外】/.test(n.s)).length === n0 + 1); }
console.log(`alfia: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
