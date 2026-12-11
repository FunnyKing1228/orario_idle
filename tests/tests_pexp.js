'use strict';
// 玩家的遠征（K8）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_pexp_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, lv = 3, mf = 20) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.lv = lv; c.maxFloor = mf; c.money = 1e6; world.chars[id] = c; return c; };
const A = mk('pa'), L = mk('pl', 2);
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const X = WM._pexp, W = WM.W;
const cmd = (c, m) => (m.a === 'w_pexp' ? X.pexpStart(c, m.to, m.sup, m.corps, m.kit) : (m.a === 'w_pexpj' && c.wd && (c.wd.xq = null), H.first('command', c, m))); // 遠征的機制測試：誰能發起（每日次數）另外在 tests_xcd
t('Lv2 不行', typeof cmd(L, { a: 'w_pexp', to: 21, sup: 20 }) === 'string');
t('目標太淺', typeof cmd(A, { a: 'w_pexp', to: 20, sup: 20 }) === 'string');
t('目標太深', typeof cmd(A, { a: 'w_pexp', to: 26, sup: 20 }) === 'string');
t('補給太少', typeof cmd(A, { a: 'w_pexp', to: 22, sup: 5 }) === 'string');
const m0 = A.money;
t('成立', cmd(A, { a: 'w_pexp', to: 22, sup: 120 }) === null && A.wd.pexp && A.money === m0 - 120 * X.PEXP.supCost);
t('不能兩支', typeof cmd(A, { a: 'w_pexp', to: 22, sup: 40 }) === 'string');
// 在地城裡：藥水從補給拿
A.loc = { f: 20, zone: D_zone() }; A.potions = 0; X.pexpKill(A); t('從補給拿藥水', A.potions > 0 && A.wd.pexp.sup < 120, `${A.potions} ${A.wd.pexp.sup}`);
function D_zone() { return require(ROOT + '/src/data').FLOORS[20].areas[0].k; }
// 消耗
const s0 = A.wd.pexp.sup; A.state = 'hunt'; X.pexpHour(); t('每小時吃補給', A.wd.pexp.sup < s0);
A.state = 'away'; const s1 = A.wd.pexp.sup; X.pexpHour(); t('離開太久不吃', A.wd.pexp.sup === s1); A.state = 'hunt';
// 回地面：紮營
A.maxFloor = 21; A.loc = { f: 21, zone: 'x' }; X.pexpKill(A); A.loc = { town: true }; const s2 = A.wd.pexp.sup; X.pexpTown(A, false);
t('臨時營地', A.wd.pexp.camp === 21 && A.wd.pexp.sup === s2 - X.PEXP.camp, JSON.stringify(A.wd.pexp));
// 回營地（歌利亞活著的話過不去）
t('歌利亞擋路', typeof X.pexpGo(A) === 'string' || require(ROOT + '/src/boss').passable());
require(ROOT + '/src/boss')._state().alive = false;
const s3 = A.wd.pexp.sup; const gr = X.pexpGo(A); t('回營地', gr === null && A.trip && A.trip.to === 21 && A.trip.left <= 10 && A.wd.pexp.sup === s3 - Math.ceil(21 / 5), JSON.stringify(A.trip));
// 抵達
A.trip = null; A.loc = { f: 22, zone: 'x' }; A.maxFloor = 22; const mm = A.money; X.pexpKill(A);
t('抵達成功', !A.wd.pexp && A.money > mm && W.deepRec[22] && W.deepRec[22].n === 'pa');
// 找樓梯會讓 maxFloor 先變成下一層——人還在上一層不可算成功
{ const Z = mk('pz', 3, 20); cmd(Z, { a: 'w_pexp', to: 22, sup: 20 }); Z.loc = { f: 21, zone: 'x' }; Z.maxFloor = 22; X.pexpKill(Z);
  t('僅 maxFloor 達標、人未到目標層 → 不算成功', !!Z.wd.pexp && Z.wd.pexp.at === 21, Z.wd.pexp); }
t('上新聞', JSON.stringify(W.news || []).includes('抵達了 B22'));
t('第 1 次遠征稱號', A.wd.pexpN === 1 && (A.wd.pexpT || []).includes('遠征的腳印') && A.log.some((l) => /遠征的腳印/.test(l.s)));
// 倒下失敗
const B = mk('pb'); cmd(B, { a: 'w_pexp', to: 21, sup: 20 }); B.loc = { f: 20, zone: 'x' }; X.pexpKill(B); B.loc = { town: true }; X.pexpTown(B, true); t('倒下失敗', !B.wd.pexp && !(B.wd.pexpN > 0));
// 期限
const C = mk('pc'); cmd(C, { a: 'w_pexp', to: 21, sup: 20 }); W.sec += 1800 * 3 + 10; X.pexpHour(); t('超過三天失敗', !C.wd.pexp);
// 沒到目標但推進過：逾期／解散拿一半的推進報酬；倒下沒有；沒推進也沒有（12-08）
{ const P1 = mk('pp1', 3, 20); cmd(P1, { a: 'w_pexp', to: 24, sup: 20 }); P1.loc = { f: 22, zone: 'x' }; X.pexpKill(P1); const m1 = P1.money; W.sec += 1800 * 3 + 10; X.pexpHour();
  const r1 = P1.wd.pexpRes; t('逾期：推進 2 層有報酬', !P1.wd.pexp && r1 && r1.gain === 2 && r1.v > 0 && P1.money === m1 + r1.v, r1);
  const P2 = mk('pp2', 3, 20); cmd(P2, { a: 'w_pexp', to: 24, sup: 20 }); P2.loc = { f: 21, zone: 'x' }; X.pexpKill(P2); P2.loc = { town: true }; const m2 = P2.money; cmd(P2, { a: 'w_pexpq' });
  const r2 = P2.wd.pexpRes; t('解散：推進 1 層有報酬，是 2 層的一半', r2 && r2.gain === 1 && r2.v > 0 && Math.abs(r2.v * 2 - r1.v) <= 1 && P2.money === m2 + r2.v, [r2 && r2.v, r1 && r1.v]);
  const P3 = mk('pp3', 3, 20); cmd(P3, { a: 'w_pexp', to: 24, sup: 20 }); P3.loc = { f: 23, zone: 'x' }; X.pexpKill(P3); P3.loc = { town: true }; const m3 = P3.money; X.pexpTown(P3, true);
  t('倒下：沒有推進報酬', P3.money === m3 && !(P3.wd.pexpRes && P3.wd.pexpRes.v), P3.wd.pexpRes && P3.wd.pexpRes.v);
  const P4 = mk('pp4', 3, 20); cmd(P4, { a: 'w_pexp', to: 24, sup: 20 }); P4.loc = { town: true }; const m4 = P4.money; cmd(P4, { a: 'w_pexpq' });
  t('沒往下推：沒有', P4.money === m4 && !P4.wd.pexpRes.v);
}
// 遠征跟單人的進度分開（12-08）：結束時還原單人最深層；遠征找到樓梯的樓層成了地圖，自己找 ×2；下次遠征從遠征到過的最深出發
{ const S1 = mk('ps1', 3, 20); S1.explore = { 20: 500 };
  t('分開：成立', cmd(S1, { a: 'w_pexp', to: 24, sup: 20 }) === null && S1.solo && S1.solo.mf === 20);
  S1.loc = { f: 20, zone: 'main' }; E._explore(S1, 20, 1e7); E._explore(S1, 21, 1e7); S1.loc = { f: 22, zone: 'main' }; X.pexpKill(S1); E._explore(S1, 22, 100);
  t('分開：遠征中往下推', S1.maxFloor === 22, S1.maxFloor);
  S1.loc = { town: true }; cmd(S1, { a: 'w_pexpq' });
  t('分開：結束後單人最深層還原', S1.maxFloor === 20 && !S1.solo, S1.maxFloor);
  t('分開：單人探索度還原', S1.explore[20] === 500 && !S1.explore[21] && !S1.explore[22], S1.explore);
  t('分開：記下遠征深度', S1.expMax === 22, S1.expMax);
  t('分開：B20、B21 成了地圖', S1.mapFl && S1.mapFl[20] && S1.mapFl[21] && !S1.mapFl[22], S1.mapFl);
  t('分開：留下地圖的紀錄', S1.log.some((l) => /畫下的地圖：B20–B21/.test(l.s)));
  t('結算畫面：畫下的地圖', S1.wd.pexpRes && JSON.stringify(S1.wd.pexpRes.map) === '[20,21]', S1.wd.pexpRes && S1.wd.pexpRes.map);
  t('地圖：自己找樓梯 ×2', H.mul('exploreK', S1, 20) === X.PEXP.mapK && H.mul('exploreK', S1, 22) === 1);
  t('畫面：遠征從遠征到過的最深算', X.pexpView(S1).mf === 22 && typeof cmd(S1, { a: 'w_pexp', to: 22, sup: 20 }) === 'string');
  t('畫面：自己的最深另外列', X.pexpView(S1).self === 20 && /遠征到過最深的 B22/.test(cmd(S1, { a: 'w_pexp', to: 22, sup: 20 })));
  t('下次遠征：能直接到 B22', cmd(S1, { a: 'w_pexp', to: 23, sup: 20 }) === null && S1.maxFloor === 22 && S1.solo.mf === 20);
  t('遠征中：地圖不加（小隊另算）', H.mul('exploreK', S1, 20) === 1);
  S1.loc = { f: 22, zone: 'main' }; W.sec += 1800 * 4; X.pexpHour();
  t('逾期：單人還原、人送回地面', S1.maxFloor === 20 && (S1.loc.town || S1.trip), [S1.maxFloor, S1.loc, !!S1.trip]);
  // 朋友加入：也分開
  const S2 = mk('ps2', 3, 20), S3 = mk('ps3', 3, 19); cmd(S2, { a: 'w_pexp', to: 21, sup: 20 }); cmd(S3, { a: 'w_pexpj', id: 'ps2' });
  t('朋友：加入也記下單人進度', S3.solo && S3.solo.mf === 19);
  S3.maxFloor = 21; S3.loc = { f: 21, zone: 'x' }; X.pexpKill(S3);
  t('朋友：成功後兩人都還原', !S2.wd.pexp && S3.maxFloor === 19 && S2.maxFloor === 20 && S3.expMax === 21, [S2.maxFloor, S3.maxFloor, S3.expMax]);
  // 舊存檔：出發前就在遠征的（沒有 solo）照舊
  const S4 = mk('ps4', 3, 20); cmd(S4, { a: 'w_pexp', to: 21, sup: 20 }); S4.solo = null; S4.maxFloor = 21; S4.loc = { town: true }; cmd(S4, { a: 'w_pexpq' });
  t('舊遠征：不還原', S4.maxFloor === 21); }
// 第二個抵達不覆蓋紀錄
const G = mk('pg', 3, 21); cmd(G, { a: 'w_pexp', to: 22, sup: 20 }); G.loc = { f: 22, zone: 'x' }; G.maxFloor = 22; X.pexpKill(G); t('紀錄留給第一個', W.deepRec[22].n === 'pa');
// 解散
const Q = mk('pq'); cmd(Q, { a: 'w_pexp', to: 21, sup: 20 }); t('解散', cmd(Q, { a: 'w_pexpq' }) === null && !Q.wd.pexp);
t('畫面資料', X.pexpView(A).rec.length >= 1 && X.pexpView(A).can);
// ---- 朋友一起 ----
const Ld = mk('gl'), F1 = mk('gf1'), F2 = mk('gf2', 3, 17), F3 = mk('gf3', 2);
cmd(Ld, { a: 'w_pexp', to: 23, sup: 30 });
t('看得到朋友的遠征', X.pexpView(F1).open.some((e) => e.id === E.pubId('gl') && e.ok));
t('Lv2 不能加入', typeof cmd(F3, { a: 'w_pexpj', id: 'gl' }) === 'string');
t('太淺跟不上', typeof cmd(F2, { a: 'w_pexpj', id: 'gl', sup: 0 }) === 'string');
const fm = F1.money; t('加入並帶補給', cmd(F1, { a: 'w_pexpj', id: 'gl', sup: 10 }) === null && Ld.wd.pexp.sup === 40 && Ld.wd.pexp.mem.includes('gf1') && F1.money === fm - 10 * X.PEXP.supCost, JSON.stringify(Ld.wd.pexp));
t('隊員看到同一支', X.pexpView(F1).on && X.pexpView(F1).on.to === 23 && !X.pexpView(F1).on.lead && X.pexpView(F1).on.mem.length === 2);
// 隊員用的是共用補給
F1.loc = { f: 21, zone: 'x' }; F1.potions = 0; X.pexpKill(F1); t('共用補給', F1.potions > 0 && Ld.wd.pexp.sup < 40 && Ld.wd.pexp.at === 21);
// 隊員倒下：只有自己離隊
const F4 = mk('gf4'); cmd(F4, { a: 'w_pexpj', id: 'gl' }); F4.loc = { town: true }; X.pexpTown(F4, true);
t('隊員倒下只離隊', !F4.wd.pexp && Ld.wd.pexp && !Ld.wd.pexp.mem.includes('gf4'));
// 隊員回地面紮營，隊長也看得到營地
F1.maxFloor = 21; F1.loc = { town: true }; X.pexpTown(F1, false); t('共用營地', Ld.wd.pexp.camp === 21);
// 隊員找到樓梯：全隊成功
F1.loc = { f: 23, zone: 'x' }; F1.maxFloor = 23; const lm = Ld.money, f1m = F1.money; X.pexpKill(F1);
t('全隊成功', !Ld.wd.pexp && !F1.wd.pexp && Ld.money > lm && F1.money > f1m);
t('紀錄寫全隊', W.deepRec[23] && /gl/.test(W.deepRec[23].n) && /gf1/.test(W.deepRec[23].n), JSON.stringify(W.deepRec[23]));
// 隊長倒下：全隊結束
const L2 = mk('gl2'), F5 = mk('gf5'); cmd(L2, { a: 'w_pexp', to: 22, sup: 20 }); cmd(F5, { a: 'w_pexpj', id: 'gl2' });
L2.loc = { town: true }; X.pexpTown(L2, true); t('隊長倒下全隊結束', !L2.wd.pexp && !F5.wd.pexp);
// 退出
const L3 = mk('gl3'), F6 = mk('gf6'); cmd(L3, { a: 'w_pexp', to: 22, sup: 20 }); cmd(F6, { a: 'w_pexpj', id: 'gl3' });
t('隊員退出', cmd(F6, { a: 'w_pexpq' }) === null && !F6.wd.pexp && L3.wd.pexp && !L3.wd.pexp.mem.length);
// 人數上限
for (const id of ['m1', 'm2', 'm3']) cmd(mk(id), { a: 'w_pexpj', id: 'gl3' });
t('最多 4 人', typeof cmd(mk('m4'), { a: 'w_pexpj', id: 'gl3' }) === 'string');
// 遠征目標 B50：成功時銜接深層營地首達
{ require(ROOT + '/src/boss')._state().alive = false;
  const D50 = mk('pd50', 5, 49); D50.money = 1e7;
  t('B50 遠征成立', cmd(D50, { a: 'w_pexp', to: 50, sup: 40 }) === null);
  D50.loc = { f: 50, zone: 'main' }; D50.maxFloor = 50; X.pexpKill(D50);
  t('B50 遠征成功銜接首達', !D50.wd.pexp && D50.b50Arr && (D50.wd.b50T || []).includes('深層營地的旅人') && D50.log.some((l) => /遠征走到了盡頭/.test(l.s)), JSON.stringify({ arr: D50.b50Arr, t: D50.wd && D50.wd.b50T }));
}
// 第 5 次遠征稱號
{ require(ROOT + '/src/boss')._state().alive = false;
  const T5 = mk('pt5', 3, 20); T5.wd.pexpN = 4; T5.wd.pexpT = ['遠征的腳印']; T5.log = [];
  cmd(T5, { a: 'w_pexp', to: 21, sup: 20 }); T5.loc = { f: 21, zone: 'x' }; T5.maxFloor = 21; X.pexpKill(T5);
  t('第 5 次遠征稱號', T5.wd.pexpN === 5 && (T5.wd.pexpT || []).includes('遠征課認得的人') && T5.log.some((l) => /遠征課認得的人/.test(l.s)));
  const nTitle = T5.log.filter((l) => /遠征課認得的人/.test(l.s)).length;
  T5.wd.pexpN = 4; T5.loc = { town: true }; cmd(T5, { a: 'w_pexp', to: 22, sup: 20 }); T5.loc = { f: 22, zone: 'x' }; T5.maxFloor = 22; X.pexpKill(T5);
  t('遠征稱號不重複', T5.wd.pexpT.filter((x) => x === '遠征課認得的人').length === 1 && T5.log.filter((l) => /遠征課認得的人/.test(l.s)).length === nTitle);
  const hv = X.pexpView(T5); t('pexpView 稱號', (hv.titles || []).includes('遠征課認得的人') && hv.pexpN >= 5, hv);
}
// 關結算畫面：成功／失敗各一句餘韻
{ require(ROOT + '/src/boss')._state().alive = false;
  const E1 = mk('pe1', 3, 20); cmd(E1, { a: 'w_pexp', to: 21, sup: 20 }); E1.loc = { f: 21, zone: 'x' }; E1.maxFloor = 21; X.pexpKill(E1);
  t('成功有結算', E1.wd.pexpRes && E1.wd.pexpRes.ok); E1.log = [];
  t('關結算成功餘韻', cmd(E1, { a: 'w_pexpok' }) === null && !E1.wd.pexpRes && E1.log.some((l) => /遠征回來|先去休息|回來了/.test(l.s)), E1.log.map((l) => l.s));
  const E2 = mk('pe2', 5, 40); cmd(E2, { a: 'w_pexp', to: 42, sup: 30 }); E2.loc = { f: 42, zone: 'x' }; E2.maxFloor = 42; X.pexpKill(E2);
  E2.log = []; cmd(E2, { a: 'w_pexpok' });
  t('深層成功餘韻', E2.log.some((l) => /B42|潮氣/.test(l.s)), E2.log.map((l) => l.s));
  const E3 = mk('pe3', 3, 20); cmd(E3, { a: 'w_pexp', to: 21, sup: 20 }); E3.loc = { f: 20, zone: 'x' }; X.pexpKill(E3); E3.loc = { town: true };
  cmd(E3, { a: 'w_pexpq' }); // 可能已結束；改直接設失敗結算
  E3.wd.pexpRes = { ok: false, to: 21, t: W.sec }; E3.log = [];
  t('關結算失敗餘韻', cmd(E3, { a: 'w_pexpok' }) === null && !E3.wd.pexpRes && E3.log.some((l) => /半截地圖|沒有多說/.test(l.s)), E3.log.map((l) => l.s));
}
console.log(`pexp: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
