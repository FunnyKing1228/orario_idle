'use strict';
// 戰爭遊戲現場戰場：出陣時看得到三路血條、站位、補師光罩與移動（使用者 12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_warlive_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), Q = require(ROOT + '/src/squad');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = ['front', 'front', 'back', 'heal', 'front', 'back'];
const mk = (pre, lvs) => lvs.map((lv, i) => ({ id: pre + i, n: pre + i, lv, role: R[i % R.length], cmd: i === 0 }));

const B = Q.openBattle({ a: mk('a', [2, 2, 2, 2, 2, 2]), b: mk('b', [2, 2, 2, 2, 2, 2]), rnd, cmdA: 40, cmdB: 40, nameA: '攻', nameB: '守' });
Q.setHold(B, ['b0', 'a0'], true);
Q.tickBattle(B); Q.tickBattle(B);
const f = Q.liveFrame(B, 'b0');
t('現場幀有三路', f && f.lanes.length === 3);
t('有我的位置', f.me && f.me.id === 'b0' && f.me.hold);
t('單位有站位 row', f.lanes.some((L) => L.b.cards.some((c) => c.row >= 0)));
t('血條百分比', f.lanes.every((L) => L.b.cards.every((c) => c.pct >= 0 && c.pct <= 100)));
t('補師光罩旗標是布林', f.lanes.every((L) => typeof L.healA === 'boolean' && typeof L.healB === 'boolean'));
Q.setHold(B, ['b0', 'a0'], false);
while (!B.win && B.r < Q.MAX_R) Q.tickBattle(B);
t('可打到結束', !!Q.closeBattle(B).win);

const world = { chars: {} };
const c = E.newChar('wl', 'wl', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 2; world.chars.wl = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia'; c.wd.inbox = [];
const A = WM._api(), W = A.W;
for (const n of W.npcs.filter((x) => x.fam === 'ganesha')) { n.fam = 'hestia'; n.st = 'town'; }
for (const n of W.npcs.filter((x) => x.fam === 'apollo')) n.st = 'town';
const w = WM._nw.declareWar('apollo', 'hestia', true); w.rule = 'annihilate'; w.ruleN = '殲滅戰'; w.phase = 'fight'; w.prize = 1000;
c.log = []; const e = WM._nw.warGo(c);
t('出陣成功', e === null, e);
t('現場局已開', !!(w.live && w.live.B && w.live.phase === 'duel'));
const lv = WM._pvp.lightView(c);
t('畫面有 warLive', !!(lv.warLive && lv.warLive.lanes && lv.warLive.lanes.length === 3), lv.warLive && Object.keys(lv.warLive));
t('標出我在哪一路', lv.warLive && lv.warLive.me && lv.warLive.me.lane >= 0);
t('有策略名', lv.warLive.strat && lv.warLive.strat.a.n && lv.warLive.strat.b.n);

// 推進幾回合：對決鎖住的人血不該被 AI 打光
const hp0 = w.live.duelIds.map((id) => { const u = Q.findUnit(w.live.B, id); return u ? u.hp : 0; });
w.live.nextAt = 0;
for (let i = 0; i < 5; i++) { w.live.nextAt = 0; WM._pvp.lightView(c); }
const hp1 = w.live.duelIds.map((id) => { const u = Q.findUnit(w.live.B, id); return u ? u.hp : 0; });
t('對決中的對手不被 AI 打死', w.live && !w.live.done && hp1.every((h, i) => h === hp0[i] || h > 0), [hp0, hp1]);

// 打完自己那一路 → 觀戰 → 收束
WM._pvp.arenaEnd(c, true);
const x1 = WM._wx(c); t('進入陣中觀戰', !!(x1.warWatch && w.live && w.live.phase === 'field'), x1 && x1.warWatch);
for (let i = 0; i < 80 && w.phase === 'fight'; i++) { if (w.live) w.live.nextAt = 0; WM._pvp.lightView(c); }
t('現場收束後戰爭結束', w.phase === 'done' && w.mass && w.mass.rounds > 0, w.phase);
t('觀戰狀態清掉', !WM._wx(c).warWatch);

console.log(`warlive: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
