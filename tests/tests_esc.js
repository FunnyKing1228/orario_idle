'use strict';
// 護衛委託（K5）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_esc_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; world.chars[id] = c; return c; };
const A = mk('ea'); A.maxFloor = 20;
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, X = WM._esc; W.esc = [];
const cmd = (c, m) => H.first('command', c, m);
X.escHour();
const escCap = WM.weekTheme(WM.clock().day).k === 'esc' ? 3 : 2;
t('有委託（護衛日 3、平常 2）', W.esc.length === escCap, W.esc.length);
const mkE = (kind, f) => { W.esc = []; X.escNew(); const e = W.esc[0]; e.kind = kind; e.f = f; e.stay = X.ESC_KIND[kind].stay || 0; e.goal = X.ESC_KIND[kind].d(e); e.tk = 1; return e; };
// 學者
let e = mkE('scholar', 6);
t('接下', cmd(A, { a: 'w_esc', id: e.id }) === null && A.wd.esc && A.wd.esc.on);
t('一次一個', typeof cmd(A, { a: 'w_esc', id: e.id }) === 'string');
A.loc = { f: 6, zone: 'main' }; A.mons = [];
for (let i = 0; i < 1210; i++) X.escTick(A, E.stats(A));
t('記錄完成', A.wd.esc.st === 'back');
const m0 = A.money; A.loc = { town: true }; H.run('town', A, false);
t('回地面完成', !A.wd.esc && A.money - m0 === e.rew, A.money - m0);
t('學者給怪物筆記', A.book && Object.values(A.book).some((n) => n >= 5), JSON.stringify(A.book));
// 被打倒＝失敗
e = mkE('scholar', 6); cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 6, zone: 'main' };
const g0 = A.wd.guild; const mon = { k: 'goblin', n: '哥布林', atk: 99999, hp: 10 };
A.hp = E.stats(A).maxhp; let hit = false, saved = false;
for (let i = 0; i < 400 && A.wd.esc; i++) { const h = A.hp; hit = X.escHit(A, mon, null) || hit; if (A.hp < h) saved = true; if (A.wd.esc) A.wd.esc.cd = 0; }
t('怪會打委託人', hit);
t('致命的一下：你替他擋了一次', saved && A.hp >= 1);
t('倒下就失敗', !A.wd.esc && A.wd.guild < g0 && W.escMem[e.who] >= 1);
// 挑釁時不會打
e = mkE('scholar', 6); A.loc = { town: true }; cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 6, zone: 'main' };
let any = false; for (let i = 0; i < 200; i++) any = X.escHit(A, { ...mon, taunt: 3 }, null) || any;
t('挑釁中不打委託人', !any && A.wd.esc);
// 藥水
A.wd.esc.hp = 1; A.potions = 5; X.escTick(A, E.stats(A));
t('分藥水', A.potions === 4 && A.wd.esc.hp > 1);
// 正在跟你纏鬥的怪：比較少轉頭打委託人；剛挨一下之後有空檔
{ let n0 = 0, n1 = 0; const sp = (m) => { if (!A.wd.esc) return; A.wd.esc.hp = 1e9; A.wd.esc.cd = 0; return X.escHit(A, m, null); };
  for (let i = 0; i < 3000; i++) { if (sp({ ...mon, atk: 1 })) n0++; if (sp({ ...mon, atk: 1, eng: 1 })) n1++; }
  t('纏鬥中的怪少很多', n1 < n0 * .5 && n1 > 0, [n0, n1]);
  A.wd.esc.cd = 0; let k = 0; for (let i = 0; i < 300; i++) if (X.escHit(A, { ...mon, atk: 1 }, null)) k++;
  t('挨一下之後你擋到他前面（不會連續被打）', k === 1, k);
  A.wd.esc.cd = 4; for (let i = 0; i < 10; i++) X.escTick(A, E.stats(A)); t('空檔會過去', !(A.wd.esc.cd > 0)); A.wd.esc.hp = 5; }
// 玩家倒下＝失敗
A.loc = { town: true }; H.run('town', A, true);
t('玩家倒下失敗', !A.wd.esc);
// 商人：到指定層守攤，時間到當場完成（不是送到里維拉）
e = mkE('merchant', 12); cmd(A, { a: 'w_esc', id: e.id });
t('商人目標不是里維拉送貨', A.wd.esc.f === 12 && A.wd.esc.stay === 360 && /守攤/.test(A.wd.esc.goal));
A.loc = { f: 12, zone: 'main' }; A.mons = [];
for (let i = 0; i < 800; i++) X.escTick(A, E.stats(A));
t('商人守攤完成', !A.wd.esc);
t('商人給熟客木牌', A.wd.rvFav >= WM.clock().day + 3, A.wd.rvFav);
t('地城結算留下餘韻', A.escEcho && A.escEcho.ok === 1, A.escEcho);
{ A.log = []; A.loc = { town: true }; H.run('town', A, false);
  t('回地面公會門口餘韻', !A.escEcho && A.log.some((l) => /公會門口還貼著|櫃台小姐朝你點了點頭/.test(l.s)), A.log.map((l) => l.s).filter((s) => /護衛/.test(s)).slice(-2));
  const n = A.log.filter((l) => /公會門口還貼著|櫃台小姐朝你點了點頭/.test(l.s)).length; H.run('town', A, false);
  t('護衛餘韻不重複', A.log.filter((l) => /公會門口還貼著|櫃台小姐朝你點了點頭/.test(l.s)).length === n);
}
// 地城失敗：回地面也有公會門口餘韻
{ e = mkE('scholar', 6); cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 6, zone: 'main' }; A.log = [];
  X.escFail(A, '委託人倒下了。');
  t('地城失敗留下餘韻', A.escEcho && A.escEcho.ok === 0, A.escEcho);
  A.log = []; A.loc = { town: true }; H.run('town', A, false);
  t('失敗回地面餘韻', !A.escEcho && A.log.some((l) => /懸賞板少了一張單|沒人送回來/.test(l.s)), A.log.map((l) => l.s).filter((s) => /護衛/.test(s)));
}
// 回地面才結算（學者）：不當場重複門口餘韻
{ e = mkE('scholar', 6); cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 6, zone: 'main' }; A.mons = [];
  for (let i = 0; i < 1210; i++) X.escTick(A, E.stats(A));
  t('學者回程不預設餘韻', A.wd.esc && A.wd.esc.st === 'back' && !A.escEcho);
  A.log = []; A.loc = { town: true }; H.run('town', A, false);
  t('學者回地面只有完成句', !A.escEcho && A.log.some((l) => /護衛完成/.test(l.s)) && !A.log.some((l) => /公會門口還貼著/.test(l.s)));
}
// 舊委託相容：沒 stay、f=18 → 到里維拉仍完成
{ A.loc = { town: true }; e = mkE('merchant', 18); e.stay = 0; e.goal = '護送商人把貨送到 B18 的里維拉';
  cmd(A, { a: 'w_esc', id: e.id }); A.wd.esc.stay = 0; A.wd.esc.f = 18;
  const mOld = A.money; A.loc = { f: 18, zone: 'rivira' }; X.escTick(A, E.stats(A));
  t('舊商人送里維拉仍完成', !A.wd.esc && A.money > mOld); }
// 安全層歇腳：引擎 tick 也要能結算（先前 noEv 跳過 dungeonTick 會卡死）
{ A.loc = { town: true }; A.wd.esc = null; e = mkE('merchant', 18); e.stay = 0; e.goal = '護送商人把貨送到 B18 的里維拉';
  cmd(A, { a: 'w_esc', id: e.id }); A.wd.esc.stay = 0; A.wd.esc.f = 18;
  A.loc = { f: 18, zone: 'rivira' }; A.state = 'hunt'; A.hunt = true; A.mons = []; A.online = true; A.trip = null;
  const m2 = A.money;
  E.tickChar(A, Date.now());
  t('里維拉歇腳 tick 也能完成商人護衛', !A.wd.esc && A.money > m2, [!!A.wd.esc, A.money - m2]);
}
// 救援：要先找到，才跟著
A.loc = { town: true }; e = mkE('rescue', 7); cmd(A, { a: 'w_esc', id: e.id });
t('救援一開始不在身邊', A.wd.esc.on === false && !X.escHit(A, mon, null));
A.loc = { f: 7, zone: 'main' }; for (let i = 0; i < 2000 && A.wd.esc.st === 'find'; i++) X.escTick(A, E.stats(A));
t('找到了', A.wd.esc.st === 'back' && A.wd.esc.on);
{ const h0 = A.wd.hipot || 0; A.loc = { town: true }; H.run('town', A, false);
  t('救援給高等藥', !A.wd.esc && (A.wd.hipot || 0) === h0 + 1, A.wd.hipot); }
// 還沒到過的層不能接
A.loc = { town: true }; A.wd.esc = null; e = mkE('scholar', 30);
t('沒到過不能接', typeof cmd(A, { a: 'w_esc', id: e.id }) === 'string');
// 沒有委託人時 escHit 不做事（單人戰鬥不變）
A.wd.esc = null; t('沒委託不影響', X.escHit(A, mon, null) === false);
// Z7：亂跑加風險；交接給同層同行
{ const B = mk('eb'); B.maxFloor = 20; B.loc = { f: 6, zone: 'main' }; B.wd.god = A.wd.god = 'hestia';
  A.party = { ids: [B.id] }; B.party = { ids: [A.id] };
  e = mkE('scholar', 6); A.loc = { town: true }; cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 6, zone: 'main' }; A.mons = [{ k: 'goblin', n: '哥布林', atk: 1, hp: 10 }];
  A.wd.esc.away = 1; A.wd.esc.awayT = 0; A.wd.esc.hp = 1e9; A.wd.esc.cd = 0;
  let nAway = 0, nOk = 0;
  for (let i = 0; i < 2000; i++) { A.wd.esc.cd = 0; A.wd.esc.hp = 1e9; if (X.escHit(A, { ...mon, atk: 1 }, null)) nAway++; }
  A.wd.esc.away = 0; A.wd.esc.cd = 0;
  for (let i = 0; i < 2000; i++) { A.wd.esc.cd = 0; A.wd.esc.hp = 1e9; if (X.escHit(A, { ...mon, atk: 1 }, null)) nOk++; }
  t('亂跑時怪較常打委託人', nAway > nOk * 1.2, [nAway, nOk]);
  const who = A.wd.esc.who;
  t('交接', cmd(A, { a: 'w_eschand', id: B.id }) === null && !A.wd.esc && B.wd.esc && B.wd.esc.who === who);
  t('對方已有就不能再交', (() => { A.wd.esc = { ...B.wd.esc }; return typeof cmd(A, { a: 'w_eschand', id: B.id }) === 'string'; })());
  A.wd.esc = null; B.wd.esc = null; A.party = null; B.party = null;
}
// 累積完成稱號（商人守攤當場結）
{ const finM = () => { e = mkE('merchant', 12); cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 12, zone: 'main' }; A.mons = []; for (let i = 0; i < 800; i++) X.escTick(A, E.stats(A)); };
  A.loc = { town: true }; A.wd.esc = null; A.wd.escN = 4; A.wd.escT = [];
  finM();
  t('第 5 趟稱號', A.wd.escN === 5 && (A.wd.escT || []).includes('可靠的護衛') && A.log.some((l) => /可靠的護衛/.test(l.s)));
  A.wd.escN = 14; A.loc = { town: true }; finM();
  t('第 15 趟稱號', A.wd.escN === 15 && (A.wd.escT || []).includes('公會指名的護衛'));
  const nTitle = A.log.filter((l) => /公會指名的護衛/.test(l.s)).length;
  A.wd.escN = 14; A.loc = { town: true }; finM();
  t('稱號不重複', A.wd.escT.filter((x) => x === '公會指名的護衛').length === 1 && A.log.filter((l) => /公會指名的護衛/.test(l.s)).length === nTitle);
}
// 地面主動放棄：日誌是【護衛】退掉，不是【護衛失敗】
{ const Q = mk('eq'); Q.maxFloor = 20; Q.loc = { town: true };
  e = mkE('scholar', 6); t('放棄用角色接上', cmd(Q, { a: 'w_esc', id: e.id }) === null && Q.wd.esc);
  const g1 = Q.wd.guild;
  t('放棄', cmd(Q, { a: 'w_escq' }) === null && !Q.wd.esc && Q.wd.guild < g1);
  t('放棄有【護衛】日誌', Q.log.some((l) => /【護衛】/.test(l.s || '') && /退掉/.test(l.s || '')), Q.log.map((l) => l.s));
  t('放棄不是【護衛失敗】', !Q.log.some((l) => /【護衛失敗】/.test(l.s || '')), Q.log.map((l) => l.s));
}
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
