'use strict';
// N 世界：其他國家
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_nat_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const c = E.newChar('na', 'na', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.na = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, X = WM._nat, WD_ = require(ROOT + '/src/worlddata');
const v = X.natView();
t('五個（含歐拉麗）', v.list.length === 5 && v.list.some((x) => x.me));
t('照國力排', v.list.every((x, i) => i === 0 || x.pow <= v.list[i - 1].pow));
for (let i = 0; i < 200; i++) X.natDaily();
const S = X.natW();
t('數值在合理範圍', Object.values(S).every((s) => s.pop >= 50 && s.avg > .8 && s.avg < 4 && s.rel >= -100 && s.rel <= 100), JSON.stringify(S));
t('拉基亞不友善', S.rakia.rel < 0, S.rakia.rel);
const nn = W.news.filter((n) => n.k === 'nat');
t('有交流新聞', nn.length > 20, nn.length);
t('四種交流都出現過', ['envoy', 'trade', 'duel', 'friction'].every((k) => Object.values(S).some((s) => s.last) ) && new Set(nn.map((n) => n.s.slice(4, 10))).size > 5);
t('沒有大括號殘留', !nn.some((n) => /\{\w+\}|undefined/.test(n.s)));
const r0 = S.altena.rel; X.natEvent({ k: 'altena', t: 'envoy' }); t('使節加好感', S.altena.rel > r0 || S.altena.rel === 100);
const r1 = S.rakia.rel; X.natEvent({ k: 'rakia', t: 'friction' }); t('摩擦降好感', S.rakia.rel < r1 || S.rakia.rel === -100);
t('畫面資料', require(ROOT + '/src/world')._pvp.heavyView(c).nat.list.length === 5);
// ---- N2 野外大討伐 ----
const Y = WM._wh, F = require(ROOT + '/src/fun');
c.wd.god = 'hestia';
const P2 = E.newChar('nb', 'nb', 'sword'); P2.online = true; P2.log = []; P2.loc = { town: true }; world.chars.nb = P2; WM.ensure(); P2.wd = P2.wd || {}; require(ROOT + '/src/world')._pvp.lightView(P2); P2.wd.god = 'loki';
const Ev = Y.whW(); Ev.at = W.sec - 1; Y.whHour(); t('先預告', Ev.st === 'ann');
Ev.at = W.sec - 1; Y.whHour(); t('開始（各國當下就有第一個小時的分數）', Ev.st === 'on' && Object.values(Ev.sc).every((v) => v > 0));
c.loc = { f: 30, zone: 'x' }; for (let i = 0; i < 3000; i++) Y.whKill(c); // NPC 也有個人戰果（2026-12-07），玩家要打得夠多才穩拿第一
P2.loc = { f: 5, zone: 'x' }; for (let i = 0; i < 50; i++) Y.whKill(P2);
t('越深越算數', Math.round(Ev.me.na) === 12000 && Math.round(Ev.me.nb) === 75, JSON.stringify(Ev.me));
c.loc = { town: true }; const pc0 = Ev.pc; Y.whKill(c); t('地面不算', Ev.pc === pc0);
for (let i = 0; i < 10; i++) Y.whHour();
t('各國都在累積', Object.values(Ev.sc).every((v) => v > 0), JSON.stringify(Ev.sc));
const vw = Y.whView(c); t('畫面：排名和我的名次', vw.rank.length === 5 && vw.me && vw.me.pos === 1);
t('城鎮小卡資料', require(ROOT + '/src/world')._pvp.lightView(c).whOn);
// 眷族的貢獻
t('擊殺記到自己眷族', Math.round(Ev.fm.hestia) >= 400 && Ev.fm.loki >= 75, JSON.stringify({ h: Ev.fm.hestia, l: Ev.fm.loki }));
t('城裡的基本盤也分給眷族', Object.keys(Ev.fm).length > 5 && !('thanatos' in Ev.fm));
{ const v_ = Y.whView(c); t('畫面：眷族排名', v_.fam.length === 5 && v_.myFam && v_.myFam.n === '赫斯緹雅眷族', JSON.stringify(v_.myFam)); }
Ev.fm.hestia = 1e9; const mH = c.money, fp = W.fam.hestia.pts;
// 強制歐拉麗贏
Ev.sc.orario = 1e9; Y.whEnd(Ev);
t('結束', Ev.st === 'idle' && Ev.last.pos === 1 && Ev.last.top[0].id === 'na');
t('眷族第一：謝禮和眷族點數', Ev.last.fam[0].k === 'hestia' && c.money > mH && W.fam.hestia.pts > fp && c.wd.inbox.some((m) => /出力第 1 名的眷族/.test(m.s)));
t('新聞寫眷族第一', W.news.some((n) => /眷族裡出力最多的是赫斯緹雅眷族/.test(n.s)));
t('第一名的人拿強祝福', c.wbuff && c.wbuff.m === 1.5 && c.wbuff.until > Date.now() + 2.9 * 3600e3, JSON.stringify(c.wbuff));
t('全城拿祝福', P2.wbuff && P2.wbuff.m >= 1);
// 落幕餘韻（出力／路過；一天內一次）
t('落幕設 echo', Ev.echo === Ev.id && Ev.echoWin === true, [Ev.echo, Ev.echoWin]);
t('在地面出力者當場唸', c.whEchoId === Ev.echo && c.log.some((l) => /城門邊還堆著|聽說你打了不少/.test(l.s)), (c.log || []).map((l) => l.s).filter((s) => /野外大討伐|城門/.test(s)).slice(-3));
{ const EvE = Y.whW(), day = WM.clock().day;
  EvE.echo = 77; EvE.echoDay = day; EvE.echoWin = true; EvE.echoPos = 1; EvE.me = { na: 100 };
  c.whEchoId = 0; c.loc = { town: true }; c.log = []; Y.whEcho(c);
  t('出力餘韻', c.whEchoId === 77 && c.log.some((l) => /城門邊還堆著/.test(l.s)));
  const n = c.log.filter((l) => /城門邊|廣場上還在談|旗收了|貼著名次/.test(l.s)).length; Y.whEcho(c);
  t('餘韻不重複', c.log.filter((l) => /城門邊|廣場上還在談|旗收了|貼著名次/.test(l.s)).length === n);
  const P3 = E.newChar('nc', 'nc', 'dagger'); P3.online = true; P3.loc = { town: true }; world.chars.nc = P3; WM.ensure(); P3.wd = P3.wd || {}; require(ROOT + '/src/world')._pvp.lightView(P3); P3.wd.god = 'hestia'; P3.log = [];
  H.run('town', P3, false);
  t('路過餘韻', P3.whEchoId === 77 && P3.log.some((l) => /廣場上還在談|酒氣/.test(l.s)), P3.log.map((l) => l.s));
  EvE.echoWin = false; EvE.echoPos = 3; EvE.me = { na: 1 }; c.whEchoId = 0; c.log = []; Y.whEcho(c);
  t('輸了出力餘韻', c.log.some((l) => /第 3 名/.test(l.s) && /下次再拚/.test(l.s)));
  EvE.echoDay = day - 2; c.whEchoId = 0; c.log = []; Y.whEcho(c);
  t('過期不唸', !c.whEchoId && !c.log.length);
}
const g0 = F.bonus(c, {}); t('祝福的加成', Math.abs(g0.dropK - .45) < 1e-9 && Math.abs(g0.travel - .45) < 1e-9, JSON.stringify(g0));
t('探索加成（B19 以後）', Math.abs(F.wbExplore(c, 30) - 1.45) < 1e-9 && F.wbExplore(c, 10) === 1);
t('成長沒有加', !F.WB.growth);
c.wbuff.until = Date.now() - 1; t('過期就沒了', !F.bonus(c, {}).dropK && F.wbExplore(c, 30) === 1);
// 輸的時候：只有前三名
const Ev2 = Y.whW(); Ev2.at = W.sec - 1; Y.whHour(); Ev2.at = W.sec - 1; Y.whHour(); P2.wbuff = null; c.wbuff = null;
c.loc = { f: 10, zone: "x" }; for (let i = 0; i < 300; i++) Y.whKill(c); P2.loc = { f: 3, zone: "x" }; for (let i = 0; i < 300; i++) Y.whKill(P2); Ev2.sc.rakia = 1e9; Y.whEnd(Ev2);
t("輸了：前三名還有祝福", c.wbuff && c.wbuff.m === 1 && P2.wbuff && Ev2.last.pos > 1, [c.wbuff, P2.wbuff, Ev2.last]);
const Ev3 = Y.whW(); Ev3.at = W.sec - 1; Y.whHour(); Ev3.at = W.sec - 1; Y.whHour(); c.wbuff = null; Y.whKill(c); Ev3.sc.rakia = 1e9; Y.whEnd(Ev3); t('輸了又只有一個人：沒有', !c.wbuff);
// ---- N3 外國的戰爭、切磋大會 ----
const Z = WM._nw;
for (const o of [c, P2]) { o.loc = { town: true }; o.trip = null; o.mons = []; }
Z.nwStart('rakia', 'war');
t('宣戰：預告', W.nw.st === 'ann' && W.nw.foes.length === 5 && W.nw.foes[4].cap);
t('預告時不能出陣', typeof Z.nwGo(c) === 'string');
W.nw.at = W.sec - 1; Z.nwHour(); t('開戰', W.nw.st === 'on');
t('城鎮小卡', require(ROOT + '/src/world')._pvp.lightView(c).nwOn);
t('出陣', Z.nwGo(c) === null && c.loc.zone === 'arena', JSON.stringify(c.loc));
t('不能出兩次', typeof Z.nwGo(c) === 'string');
WM._pvp.arenaEnd(c, false, '倒下'); // 0 場
c.loc = { town: true }; Z.nwGo(P2); P2.loc = { town: true }; Z.nwScore(P2, 4);
t('記分', W.nw.who.nb.best === 4 && W.nw.who.na.best === 0);
t('眷族計分：玩家的戰果記到眷族', (W.nw.fs || {})[P2.wd.god] >= 4, JSON.stringify(W.nw.fs));
for (let h = 0; h < 23; h++) { W.sec += 75; Z.nwHour(); }
t('NPC 也會出陣幫眷族累積', Object.keys(W.nw.fs).length >= 3, JSON.stringify(W.nw.fs));
t('畫面：眷族的出力', Z.nwView(P2).fam.length >= 3 && Z.nwView(P2).myFam);
W.nw.fs[P2.wd.god] = 999; const fp2 = W.fam[P2.wd.god].pts;
const m0 = P2.money; W.nw.at = W.sec - 1; Z.nwHour();
t('結算', W.nw.st === 'done' && W.nw.res && P2.money > m0);
t('落幕設 echo', W.nw.echo === W.nw.id && P2.nwEchoId === W.nw.echo && P2.log.some((l) => /轍印|搬運傷員|清戰場|空箱子|旗收了|打得最硬|打得兇|出過陣|上場/.test(l.s)), (P2.log || []).map((l) => l.s).filter((s) => /城外|轍印|傷員|清戰場/.test(s)).slice(-3));
{ const E_ = W.nw, day = WM.clock().day, snap = { echo: E_.echo, doneAt: E_.doneAt, kind: E_.kind, res: E_.res, who: E_.who, k: E_.k };
  E_.echo = 88; E_.doneAt = day; E_.kind = 'war'; E_.res = { win: true }; E_.who = { na: { best: 2 } }; E_.k = 'rakia';
  c.nwEchoId = 0; c.loc = { town: true }; c.log = []; Z.nwEcho(c);
  t('城外出陣餘韻', c.nwEchoId === 88 && c.log.some((l) => /舉槍致意|打得最硬|守衛朝你點頭|打得兇/.test(l.s)));
  const n = c.log.filter((l) => /城外戰場/.test(l.s) && /舉槍致意|打得最硬|守衛朝你點頭|打得兇/.test(l.s)).length; Z.nwEcho(c);
  t('城外餘韻不重複', c.log.filter((l) => /城外戰場/.test(l.s) && /舉槍致意|打得最硬|守衛朝你點頭|打得兇/.test(l.s)).length === n);
  const P4 = E.newChar('nd', 'nd', 'bow'); P4.online = true; P4.loc = { town: true }; world.chars.nd = P4; WM.ensure(); P4.wd = P4.wd || {}; require(ROOT + '/src/world')._pvp.lightView(P4); P4.wd.god = 'hestia'; P4.log = [];
  H.run('town', P4, false);
  t('城外路過餘韻', P4.nwEchoId === 88 && P4.log.some((l) => /守住了|轍印一直延伸/.test(l.s)), P4.log.map((l) => l.s));
  E_.kind = 'cup'; E_.who = { na: { best: 1 } }; c.nwEchoId = 0; c.log = []; Z.nwEcho(c);
  t('切磋出陣餘韻', c.log.some((l) => /切磋大會/.test(l.s) && /揮了揮手/.test(l.s)));
  E_.who = {}; c.nwEchoId = 0; c.log = []; Z.nwEcho(c);
  t('切磋路過餘韻', c.log.some((l) => /切磋大會/.test(l.s) && /斷矛|旗布/.test(l.s)));
  E_.doneAt = day - 2; c.nwEchoId = 0; c.log = []; Z.nwEcho(c);
  t('城外過期不唸', !c.nwEchoId && !c.log.length);
  Object.assign(E_, snap);
}
t('眷族第一：點數和謝禮', W.fam[P2.wd.god].pts > fp2 && P2.wd.inbox.some((m) => /出力第 1 名的眷族/.test(m.s)) && W.nw.famTop[0].k === P2.wd.god);
t('沒打倒人的信不寫 ₣0', !c.wd.inbox.some((m) => /₣0|0 個敵人/.test(m.s)) && c.wd.inbox.some((m) => /一個敵人都沒能打倒/.test(m.s)), JSON.stringify(c.wd.inbox.slice(-1)));
t('上新聞', JSON.stringify(W.news).includes('城外的戰場') || JSON.stringify(W.news).includes('吃了敗仗'));
t('畫面', Z.nwView(c) && Z.nwView(c).res);
{ const V = Z.nwView(c).scene, S = V && V.scene; // 城外的戰況看得到過程，勝負跟結算一樣
  t('城外戰況：有重播', S && S.f.length > 3 && S.u.some((u) => u.s === 'a') && S.u.some((u) => u.s === 'b'), V);
  t('城外戰況：出陣的冒險者在歐拉麗那邊', S.u.some((u) => u.s === 'b' && u.p && u.n === P2.name));
  const last = S.f[S.f.length - 1], aliveOf = (k) => S.u.filter((u, i) => u.s === k && last.h[i] > 0).length;
  t('城外戰況：結果跟勝負一樣', W.nw.res.win ? aliveOf('b') > 0 && aliveOf('a') === 0 || aliveOf('b') >= aliveOf('a') : aliveOf('a') >= aliveOf('b'), [W.nw.res.win, aliveOf('a'), aliveOf('b')]); }
// 切磋大會
W.nwLast = 0; const natS = X.natW(); natS.altena.rel = 80; W.nw.doneAt = -9; let got = null; for (let i = 0; i < 300 && !(W.nw && W.nw.kind === 'cup' && W.nw.st === 'ann'); i++) { W.nwLast = 0; W.nw.st = 'done'; Z.nwCheck(); }
t('友好國會辦切磋大會', W.nw.kind === 'cup' && W.nw.st === 'ann', JSON.stringify(W.nw && W.nw.kind));
W.nw.at = W.sec - 1; Z.nwHour(); const m1 = c.money; Z.nwGo(c); c.loc = { town: true }; Z.nwScore(c, 5); W.nw.at = W.sec - 1; Z.nwHour();
t('切磋第一名拿獎品', W.nw.res.champ === 'na' && c.money > m1);
// 報名 → 回到地面自動出陣
{ WM._pvp.arenaEnd(c, false); WM._pvp.arenaEnd(P2, false); W.nwLast = 0; W.nw.st = 'done'; Z.nwStart('rakia', 'war');
  c.loc = { f: 12, zone: 'x' }; c.trip = { f: 12 }; c.hp = 99999;
  t('預告時在地下城也能報名', Z.nwSign(c) === null && Z.nwView(c).signed);
  t('取消再報名', Z.nwSign(c) === null && !Z.nwView(c).signed && Z.nwSign(c) === null && Z.nwView(c).signed);
  W.nw.at = W.sec - 1; Z.nwHour(); t('開戰時人在地下城：不動', !W.nw.who.na && c.loc.f === 12);
  c.trip = null; c.mons = []; c.hp = 1; c.loc = { town: true }; c.state = 'town'; H.run('town', c, false); t('回到地面自動出陣', W.nw.who.na && c.loc.zone === 'arena', JSON.stringify(c.loc));
  WM._pvp.arenaEnd(c, false, '倒下'); c.loc = { town: true };
  t('出陣過不能再報名', typeof Z.nwSign(c) === 'string');
  W.nw.at = W.sec - 1; Z.nwHour();
  W.nwLast = 0; W.nw.st = 'done'; Z.nwStart('rakia', 'war'); P2.hp = 99999; P2.loc = { town: true }; Z.nwSign(P2);
  W.nw.at = W.sec - 1; Z.nwHour(); t('人就在地面：開戰時直接出陣', W.nw.who.nb && P2.loc.zone === 'arena');
  WM._pvp.arenaEnd(P2, false, '倒下'); P2.loc = { town: true }; W.nw.at = W.sec - 1; Z.nwHour();
  t('沒戰場不能報名', typeof Z.nwSign(c) === 'string'); }
// ---- N4 人口成長與移入 ----
const Q = WM._pop;
const n0 = W.npcs.filter((n) => n.st !== 'dead').length;
t('排名加成', Q.natRankBonus() > 0);
for (let i = 0; i < 120; i++) Q.popDaily();
const n1 = W.npcs.filter((n) => n.st !== 'dead').length;
t('人口會成長', n1 > n0 + 20, `${n0}→${n1}`);
t('有從外國來的人', W.npcs.some((n) => n.from && WD_.NATIONS[n.from]));
t('Lv2 以上的移民有二つ名', W.npcs.filter((n) => n.from && n.lv >= 2).every((n) => n.alias));
t('人口有上限', n1 <= Q.POP.cap + 10, n1);
t('有新眷族', (W.newFams || []).length >= 1, JSON.stringify(W.newFams));
// 全部加進來之後，其他系統照常
for (const k of Object.keys(WD_.NEWFAMS)) Q.addFam(k);
t('新眷族在列表', require(ROOT + '/src/world')._pvp.heavyView(c).fams.some((f) => f.k === 'janus'));
let crash = null; try { for (let i = 0; i < 24 * 30; i++) { W.sec += 75; WM._hourly(); } } catch (e) { crash = e.stack; }
t('跑 30 天不出錯', !crash, crash);
c.loc = { town: true }; c.wd.god = 'janus'; let crash2 = null; try { require(ROOT + '/src/world')._pvp.heavyView(c); require(ROOT + '/src/world')._pvp.lightView(c); } catch (e) { crash2 = e.stack; }
t('加入新眷族的畫面不出錯', !crash2, crash2);
{ for (const k of Object.keys(WD_.NEWFAMS)) WM._pop.addFam(k);
  c.wd.god = 'hestia'; delete c.wd.meal; const s0 = E.stats(c); c.wd.god = 'janus'; const s1 = E.stats(c); c.wd.god = 'bellona'; const s2 = E.stats(c); c.wd.god = 'iris'; const s3 = E.stats(c);
  t('新眷族的加成有效（雅努斯防禦）', s1.def > s0.def, s0.def + '→' + s1.def);
  t('新眷族的加成有效（貝羅娜攻擊）', s2.atk > s0.atk, s0.atk + '→' + s2.atk);
  t('新眷族的加成有效（伊里斯移動）', Math.abs(s3.travel - s0.travel - .15) < 1e-9, s0.travel + '→' + s3.travel);
  t('每個新眷族都有自己的加成', Object.values(WD_.NEWFAMS).every((f) => f.perk.n !== '新來的' && f.ps && Object.keys(f.ps).length));
  c.wd.god = 'janus'; }
{ const R = require(ROOT + '/src/world')._pvp.heavyView(c).roster, me = R.find((n) => n.pc && n.me);
  t('名冊裡有自己（真人）', !!me && me.n === c.name, R.length);
  t('名冊照等級排（殉職放最後）', R.every((n, i) => !i || (R[i - 1].dead - n.dead) < 0 || (R[i - 1].dead === n.dead && (R[i - 1].lv || 0) >= (n.lv || 0)))); }
console.log(`nat: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
