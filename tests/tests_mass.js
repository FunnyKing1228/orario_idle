'use strict';
// W4 戰爭遊戲全員參戰（使用者 12-08）：陣型、局部以多打少、指揮官策略、血量翻倍、玩家打自己那一路
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_mass_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), Q = require(ROOT + '/src/squad');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = ['front', 'front', 'back', 'heal', 'front', 'back'];
const mk = (pre, lvs) => lvs.map((lv, i) => ({ id: pre + i, n: pre + i, lv, role: R[i % R.length], cmd: i === 0 }));
// 純戰鬥
const r1 = Q.battle({ a: mk('a', [2, 2, 2, 2, 2, 2]), b: mk('b', [2, 2, 2, 2, 2, 2]), rnd, cmdA: 30, cmdB: 30 });
t('有勝負', r1.win === 'a' || r1.win === 'b');
t('拉鋸：同等的打超過 10 回合', r1.rounds > 10, r1.rounds);
t('每回合都有三路的快照', r1.snaps.length === r1.rounds && r1.snaps.every((s) => s.lanes.length === 3));
t('戰報開頭是雙方的命令', r1.log[0].c === 'cmd' && r1.log[1].c === 'cmd');
const winRate = (a, b, cA, cB, mode, N = 300) => { let w = 0; for (let i = 0; i < N; i++) if (Q.battle({ a, b, rnd, cmdA: cA, cmdB: cB, mode }).win === 'a') w++; return w / N; };
t('指揮高的比較會贏', winRate(mk('a', Array(8).fill(2)), mk('b', Array(8).fill(2)), 90, 5) > .6);
t('人多勢眾：8 個 Lv1 打得贏 3 個 Lv2', winRate(mk('a', Array(8).fill(1)), mk('b', [2, 2, 2]), 30, 30) > .8);
t('等級差：1 個 Lv3 打得贏 2 個 Lv1', winRate(mk('a', [3]), mk('b', [1, 1]), 30, 30) > .8);
t('攻城：人多的攻方能拔旗', winRate(mk('a', Array(10).fill(2)), mk('b', Array(5).fill(2)), 30, 30, 'siege') > .8);
let one = 0; for (let i = 0; i < 60; i++) { const r = Q.battle({ a: mk('a', [1, 1, 1, 1, 1, 1, 1, 1, 1]), b: mk('b', [3, 1, 1]), rnd, cmdA: 30, cmdB: 30 }); if (r.hl.some((h) => h.k === '1vN')) one++; }
t('會出現一個人擋好幾個人的場面', one > 10, one);
let up = 0; for (let i = 0; i < 60; i++) { const r = Q.battle({ a: mk('a', [1, 1, 1, 1, 1, 1]), b: mk('b', [2, 2]), rnd, cmdA: 30, cmdB: 30 }); if (r.hl.some((h) => h.k === 'up')) up++; }
t('低等級打倒高等級會被記下', up > 20, up);
const P = Q.plan({ a: mk('a', [2, 2, 2, 2, 2]), b: mk('b', [2, 2, 2, 2, 2]), rnd, cmdA: 50, cmdB: 50 });
t('排陣：三路都有人或照策略分配', P.A.every((u) => u.lane >= 0 && u.lane <= 2) && Q.STRAT[P.strat.a.k]);
const forced = Q.battle({ a: mk('a', [2, 2, 2]), b: mk('b', [2, 2, 2]), rnd, strat: { a: { k: 'hold' }, b: { k: 'center' } }, pre: ['開場'] });
t('可以指定策略、加開場戰報', forced.strat.a.k === 'hold' && forced.strat.b.k === 'center' && forced.log[0].s === '開場');
t('戰報有交手過程（誰攻向誰）', r1.log.some((l) => l.c === 'hit' && /攻向|打倒/.test(l.s)), r1.log.filter((l) => l.c === 'hit').slice(0, 3));
t('交手紀錄 acts 有路名與雙方', Array.isArray(r1.acts) && r1.acts.length > 0 && r1.acts.every((a) => a.an && a.bn && a.lane >= 0), r1.acts.length);
t('快照寫出各路還站著的人', r1.snaps.every((s) => s.lanes.every((L) => Array.isArray(L.aWho) && Array.isArray(L.bWho))));
// 世界：洛基 → 赫斯緹雅（玩家眷族）
const world = { chars: {} };
const c = E.newChar('ms', 'ms', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 2; world.chars.ms = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia'; c.wd.inbox = [];
const A = WM._api(), W = A.W;
for (const n of W.npcs.filter((x) => x.fam === 'ganesha')) { n.fam = 'hestia'; n.st = 'town'; }
for (const n of W.npcs.filter((x) => x.fam === 'apollo')) n.st = 'town';
const w = WM._nw.declareWar('apollo', 'hestia', true); w.rule = 'annihilate'; w.ruleN = '殲滅戰'; w.phase = 'fight'; w.prize = 1000;
WM._pvp.famWar(w);
t('沒人出陣：全員戰打完', w.phase === 'done' && w.mass && w.mass.log.length > 5);
t('戰報存在眷族裡', A.famState('hestia').lastMass && A.famState('hestia').lastMass.id === w.id);
t('寄了戰報', c.wd.inbox.some((x) => /全員上場/.test(x.s)));
t('信件有交手片段', c.wd.inbox.some((x) => /交手片段/.test(x.s) && /攻向|打倒/.test(x.s)), (c.wd.inbox.find((x) => /全員上場/.test(x.s)) || {}).s);
t('戰報存了 acts', Array.isArray(w.mass.acts) && w.mass.acts.length > 0, w.mass.acts && w.mass.acts.length);
t('倒下的家人去養傷', w.mass.units.filter((u) => u.down && u.side === 'b').every((u) => { const n = W.npcs.find((x) => x.id === u.id); return !n || n.st === 'hurt'; }));
t('看得到戰報', WM._pvp.heavyView(c).my.lastMass.rounds > 0);
const scOk = (S) => S && Array.isArray(S.u) && S.u.length > 0 && S.f.length >= 2 && S.f.every((F) => F.h.length === S.u.length && F.l.length === S.u.length && F.l.every((x) => x >= 0 && x <= 2) && F.a.every(([a, b, k]) => a >= 0 && a < S.u.length && b >= 0 && b < S.u.length && k >= 0 && k <= 2)) && S.f.slice(1).some((F) => F.a.length) && S.f[0].a.length === 0 && S.f[S.f.length - 1].h.some((h) => h === 0);
{ const M = WM._pvp.heavyView(c).my.lastMass; t('戰場重播：每回合誰在哪一路、誰打了誰', scOk(M.scene), M.scene && M.scene.f.length);
  t('重播：打倒的那一下對象血量歸零', M.scene.f.every((F) => F.a.filter((x) => x[2] === 1).every((x) => F.h[x[1]] === 0)));
  t('重播：玩家／指揮官有標記', M.scene.u.some((u) => u.c)); }
// 玩家出陣
for (const n of W.npcs.filter((x) => x.st === 'hurt')) n.st = 'town';
const w2 = WM._nw.declareWar('apollo', 'hestia', true); w2.rule = 'siege'; w2.ruleN = '攻城戰'; w2.phase = 'fight'; w2.prize = 1000;
c.log = []; const e = WM._nw.warGo(c);
const ar = WM._nw.wx(c).arena;
t('出陣：進鬥技場打自己那一路', e === null && ar && ar.mass && ar.list.length >= 1 && ar.list.length <= 4, e);
t('戰報告訴你被排在哪一路', c.log.some((l) => /你被排在(左翼|中央|右翼)/.test(JSON.stringify(l))));
WM._pvp.arenaEnd(c, true);
for (let i = 0; i < 80 && w2.phase === 'fight'; i++) { if (w2.live) w2.live.nextAt = 0; WM._pvp.lightView(c); }
t('打完自己那一路，整場打完', w2.phase === 'done' && w2.mass && w2.mass.log.some((l) => /守住了這一路/.test(l.s)), w2.phase);
t('玩家留在陣裡', w2.mass && w2.mass.units.some((u) => u.pc));
// 偉業：在鬥技場打倒高等級的人
{ const w3 = WM._nw.declareWar('apollo', 'hestia', true); w3.rule = 'annihilate'; w3.ruleN = '殲滅戰'; w3.phase = 'fight'; w3.prize = 1000; for (const n of W.npcs.filter((x) => x.st === 'hurt')) n.st = 'town';
  c.lv = 1; c.exc = 0; E.toTown(c); c.loc = { town: true }; c.trip = null; const e3 = WM._nw.warGo(c); const ar3 = WM._nw.wx(c).arena;
  if (e3 === null && ar3) { ar3.i = ar3.list.reduce((b, x, i, a) => (x.lv > a[b].lv ? i : b), 0); const foe = ar3.list[ar3.i]; if (!(foe.lv > 1)) foe.lv = 3; /* 隨機名單偶爾全是 Lv1：固定成高等級，測的是偉業不是抽籤 */ const m = { k: 'w_foe', n: foe.n, hp: 0, maxhp: 1, lv: foe.lv }; c.loc = { f: 0, zone: 'arena' }; H.run('kill', c, m);
    t('打倒高等級的人有偉業', foe.lv > 1 && c.exc >= 3, [foe.lv, c.exc]); } else t('第三場出陣', false, e3); }
console.log(`mass: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
