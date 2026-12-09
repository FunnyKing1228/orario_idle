'use strict';
// 眷族之間的戰爭遊戲（K9，真人對真人）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_pvp_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, lv = 3, mf = 20) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.lv = lv; c.maxFloor = mf; c.money = 1e6; world.chars[id] = c; return c; };
const A1 = mk('a1', 3, 25), A2 = mk('a2', 2, 12), B1 = mk('b1', 4, 30), N = mk('n0', 1, 3);
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const X = WM._pvp, W = WM.W, ks = Object.keys(W.fam);
const ka = ks[0], kb = ks[1], kc = ks[2];
A1.wd.god = ka; A2.wd.god = ka; B1.wd.god = kb; N.wd.god = kc;
W.wars = [];
const cmd = (c, m) => H.first('command', c, m);
t('沒有冒險者的眷族不能宣戰', typeof cmd(A1, { a: 'w_pvp', k: ks[3] }) === 'string');
t('Lv1 不能宣戰', typeof cmd(N, { a: 'w_pvp', k: ka }) === 'string');
A1.loc = { f: 3, zone: 'x' }; t('地城裡不能宣戰', typeof cmd(A1, { a: 'w_pvp', k: kb }) === 'string'); A1.loc = { town: true };
t('宣戰對象', X.heavyView(A1).pvp.some((o) => o.k === kb) && !X.heavyView(A1).pvp.some((o) => o.k === ka));
t('宣戰成立', cmd(A1, { a: 'w_pvp', k: kb }) === null, W.wars.length);
const w = W.wars.find((x) => x.pvp);
t('有賭注', w && w.prize > 0 && w.prize <= X.PVP.prizeMax, w && w.prize);
t('不能連著宣戰', typeof cmd(A2, { a: 'w_pvp', k: kc }) === 'string');
const S1 = mk('s1', 1, 3); W.fam[ka].pvpCd = W.fam[ka].pvpCd; // 旁觀者（沒有眷族）
const sm0 = S1.money;
t('有賠率', w.odds && w.odds.a > 1 && w.odds.b > 1);
t('旁觀者下注', cmd(S1, { a: 'w_bet', war: w.id, side: 'a', n: 5000 }) === null && S1.money === sm0 - 5000);
t('自己眷族不能押輸', typeof cmd(B1, { a: 'w_bet', war: w.id, side: 'a', n: 500 }) === 'string');
t('城市頁看得到賠率', X.heavyView(S1).wars.some((x) => x.id === w.id && x.pvp && x.odds));
t('攻方看到等待', X.lightView(A1).war.phase === 'wait');
t('守方看到宣戰', X.lightView(B1).war.phase === 'ask' && X.lightView(B1).war.aN);
t('攻方不能自己接受', typeof cmd(A1, { a: 'w_war', ans: 'accept' }) === 'string');
t('守方接受', cmd(B1, { a: 'w_war', ans: 'accept' }) === null && w.phase === 'prep');
w.until = W.sec - 1; X.warHour();
t('開戰拍快照', w.phase === 'fight' && w.snap.a.length === 5 && w.snap.b.length === 5 && w.snap.a[4].cap);
t('真人快照照最深樓層', w.snap.a.some((e) => e.pc && e.f === 24), JSON.stringify(w.snap.a));
// 出陣
const fa0 = W.fam[kb].fund, faA = W.fam[ka].fund;
t('攻方出陣', cmd(A1, { a: 'w_wargo' }) === null, cmd);
t('不能出兩次', (() => { const r = cmd(A1, { a: 'w_wargo' }); return typeof r === 'string'; })());
t('開戰後不能下注', typeof cmd(S1, { a: 'w_bet', war: w.id, side: 'b', n: 500 }) === 'string');
X.arenaEnd(A1, false, '倒下'); // 這裡直接當 A1 打了 0 場
t('記分', w.score.a && w.score.a.n === 0);
t('第 1 次出陣稱號', A1.wd.warN === 1 && (A1.wd.warT || []).includes('走過鬥技場的人') && A1.log.some((l) => /走過鬥技場的人/.test(l.s)));
WM._pvp.pvpScore(w, A2, 3); w.went.push('a2');
t('最好的成績', w.score.a.n === 3 && w.score.a.by === 'a2');
t('守方看到比分', X.lightView(B1).war.score.foe.n === 3);
W.fam[kb].fund = 1000; B1.money = 1e6;
cmd(B1, { a: 'w_wargo' }); X.arenaEnd(B1, false); // B1 打 0 場，全員出陣完 → 結束
t('全員出陣完就結算', w.phase === 'done' && w.win === ka, w.phase + ' ' + w.win);
t('輸方付賭注', W.fam[kb].fund === 0 && B1.money === 1e6 - (w.prize - 1000) && W.fam[ka].fund === faA + w.prize, `${W.fam[kb].fund} ${B1.money} ${W.fam[ka].fund - faA} ${w.prize}`);
t('押中拿錢', S1.money === sm0 - 5000 + Math.round(5000 * w.odds.a), S1.money - sm0);
t('有直播', w.live.length >= 3 && w.live.some((e) => e.s.includes('走進了鬥技場')), JSON.stringify(w.live));
t('上新聞', JSON.stringify(W.news).includes('戰爭遊戲結果'));
// 拒絕
W.fam[ka].pvpCd = 0; W.fam[kb].fund = 0; B1.money = 1e6; for (const c of [A1, A2, B1]) c.loc = { town: true };
cmd(A1, { a: 'w_pvp', k: kb }); const w2 = W.wars.find((x) => x.pvp && x.phase === 'ask'); const p2 = w2.prize;
const fA = W.fam[ka].fund; cmd(B1, { a: 'w_war', ans: 'refuse' });
t('拒絕付一半', w2.phase === 'done' && w2.win === ka && W.fam[ka].fund - fA === Math.round(p2 / 2), `${W.fam[ka].fund - fA} ${p2}`);
// 沒人出戰：不分勝負
W.fam[ka].pvpCd = 0; cmd(A1, { a: 'w_pvp', k: kb }); const w3 = W.wars.find((x) => x.pvp && x.phase === 'ask');
const sm3 = S1.money; cmd(S1, { a: 'w_bet', war: w3.id, side: 'b', n: 300 }); cmd(B1, { a: 'w_war', ans: 'accept' }); w3.until = W.sec - 1; X.warHour(); w3.until = W.sec - 1; X.warHour();
t('時間到沒人出戰不分勝負', w3.phase === 'done' && !w3.win);
t('不分勝負退錢', S1.money === sm3);
// 守方也能先拿分：時間到時比分高的贏
W.fam[ka].pvpCd = 0; cmd(A1, { a: 'w_pvp', k: kb }); const w4 = W.wars.find((x) => x.pvp && x.phase === 'ask');
cmd(B1, { a: 'w_war', ans: 'accept' }); w4.until = W.sec - 1; X.warHour();
X.pvpScore(w4, B1, 2); w4.went.push('b1'); w4.until = W.sec - 1; X.warHour();
t('時間到只有一方出戰', w4.phase === 'done' && w4.win === kb);
// 第 5 次出陣稱號
{ const wx = WM._nw.wx; A1.wd.warN = 4; A1.wd.warT = ['走過鬥技場的人']; A1.log = [];
  wx(A1).arena = { mode: 'war', wid: 'x', list: [], i: 0 };
  X.arenaEnd(A1, false, '倒下');
  t('第 5 次出陣稱號', A1.wd.warN === 5 && (A1.wd.warT || []).includes('戰爭遊戲的常客') && A1.log.some((l) => /戰爭遊戲的常客/.test(l.s)));
  const nTitle = A1.log.filter((l) => /戰爭遊戲的常客/.test(l.s)).length;
  A1.wd.warN = 4; wx(A1).arena = { mode: 'war', wid: 'x', list: [], i: 0 }; X.arenaEnd(A1, false, '倒下');
  t('出陣稱號不重複', A1.wd.warT.filter((x) => x === '戰爭遊戲的常客').length === 1 && A1.log.filter((l) => /戰爭遊戲的常客/.test(l.s)).length === nTitle);
}
console.log(`tests_pvp: ${pass} pass, ${fail} fail`); if (fail) process.exit(1);
