'use strict';
// 神意（K7）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_whim_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, god) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.maxFloor = 8; world.chars[id] = c; return c; };
const A = mk('wa');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const X = WM._whim, W = WM.W, api = H.api;
const setup = (c, god, t_) => { c.wd.god = god; const L = WD.WHIM[god]; const keep = WD.WHIM[god]; WD.WHIM[god] = L.filter((x) => x.t === t_); X.whimNew(c); WD.WHIM[god] = keep; return c.wd.whim; };
const kill = (c, n, o = {}) => { for (let i = 0; i < n; i++) { E.spawn(c, 'goblin'); const m = c.mons.pop(); Object.assign(m, o); c.cnt.kill = (c.cnt.kill || 0) + 1; H.run('kill', c, m); } };
t('每個主神都有神意', Object.keys(WD.FAMS).every((k) => WD.WHIM[k] && WD.WHIM[k].length), Object.keys(WD.FAMS).filter((k) => !WD.WHIM[k]));
// 強化種
let w = setup(A, 'loki', 'elite'); t('洛基：強化種', w.t === 'elite' && w.f === 6 && /強化種/.test(w.line), JSON.stringify(w));
t('收到信', JSON.stringify(A.wd.inbox).includes('神意'));
A.loc = { f: 5, zone: 'main' }; kill(A, 4, { elite: true }); t('樓層不夠不算', w.p === 0);
A.loc = { f: 7, zone: 'main' }; kill(A, 4, { elite: true }); t('完成', w.done && A.wd.whimPts === 2, JSON.stringify(w));
// 一趟
const B = mk('wb'); w = setup(B, 'hermes', 'trip'); B.loc = { f: 5, zone: 'main' }; kill(B, 100); B.loc = { town: true }; H.run('town', B, false);
t('一趟不夠：重算', !w.done && w.p === 0);
B.loc = { f: 5, zone: 'main' }; kill(B, 260); t('還沒上去不算', !w.done); B.loc = { town: true }; H.run('town', B, false); t('一趟完成', w.done && B.wd.whimPts === 1);
// 不倒下
const C = mk('wc'); w = setup(C, 'hestia', 'nofaint'); C.loc = { f: 5, zone: 'main' }; kill(C, 100); C.faintN = 1; kill(C, 1); t('倒下重來', w.p === 0 && WM._whim.whimProg(C) === 0 + 0, WM._whim.whimProg(C));
kill(C, 300); t('不倒下完成', w.done);
// 換武器
const Dd = mk('wd'); w = setup(Dd, 'freya', 'weapon'); t('最不熟的武器', w.w && w.w !== 'sword' && /（/.test(w.line), w.line);
Dd.loc = { f: 5, zone: 'main' }; kill(Dd, 200); t('用原本武器不算', w.p === 0);
// 素材
const M = mk('wm'); w = setup(M, 'soma', 'mat'); M.mats = { [w.m]: 3 }; H.run('town', M, false); t('素材不夠', !w.done);
M.mats[w.m] = 10; H.run('town', M, false); t('素材交出', w.done && M.mats[w.m] === 10 - w.n, JSON.stringify(M.mats));
// 不靠藥水
const N = mk('wn'); w = setup(N, 'takemikazuchi', 'nopot'); N.loc = { f: 5, zone: 'main' }; kill(N, 2, { elite: true }); N.cnt.pot = (N.cnt.pot || 0) + 1; kill(N, 1, { elite: true }); t('喝藥重來', w.p === 0, w.p);
// 換東西
A.loc = { town: true }; A.wd.whimPts = 6; const s0 = JSON.stringify(A.bag || A.inv || []).length;
A.log = [];
t('換稱號', X.whimBuy(A, 'title') === null && A.wd.whimT.includes(WD.WHIM_TITLE.loki));
t('換稱號餘韻', A.log.some((l) => /只有我會這樣叫你/.test(l.s)), A.log.map((l) => l.s));
t('稱號不重複', typeof X.whimBuy(A, 'title') === 'string');
const before = A.log.length; t('換飾品', X.whimBuy(A, 'gift') === null && A.log.slice(before).some((l) => /洛基的/.test(l.s)), JSON.stringify(A.log.slice(-2)));
t('換飾品餘韻', A.log.slice(before).some((l) => /別弄丟了|我挑的/.test(l.s)), A.log.slice(before).map((l) => l.s));
t('點數不夠', typeof X.whimBuy(A, 'gift') === 'string' && A.wd.whimPts === 1, A.wd.whimPts);
A.log = []; t('換資金', X.whimBuy(A, 'fund') === null && A.wd.whimPts === 0);
t('換資金餘韻', A.log.some((l) => /刀刃上/.test(l.s)), A.log.map((l) => l.s));
A.loc = { f: 3 }; A.wd.whimPts = 5; t('地城裡不能換', typeof X.whimBuy(A, 'fund') === 'string'); A.loc = { town: true };
// Z8：重選發展＋同眷族加成
A.wd.whimPts = 5; A.dev = ['smith']; A.devPick = false; A.log = [];
t('重選發展', X.whimBuy(A, 'redev') === null && A.dev.length === 0 && A.devPick === true && A.wd.whimPts === 0);
t('重選餘韻', A.log.some((l) => /選好了再來找我|我不催/.test(l.s)), A.log.map((l) => l.s));
t('沒發展不能重選', typeof X.whimBuy(A, 'redev') === 'string');
{ const M = mk('wm2'); M.wd.god = 'loki'; M.loc = { f: 7, zone: 'main' }; A.loc = { f: 7, zone: 'main' };
  A.wd.whim = { t: 'elite', n: 1, p: 1, f: 6, line: 'x', done: 0, wk: X.whimWk() }; A.wd.whimPts = 0;
  const pts0 = A.wd.whimPts; require(ROOT + '/src/world')._whim; // ensure
  // 直接呼叫完成路徑：塞 done via kill prog
  A.wd.whim.done = 0; const before = A.wd.whimPts;
  // 用內部：whimProg path — 設 p 夠大並觸發 whimDone via kill hook
  const killN = () => { E.spawn(A, 'goblin'); const m = A.mons.pop(); m.elite = true; A.cnt.kill = (A.cnt.kill || 0) + 1; H.run('kill', A, m); };
  A.wd.whim = { t: 'elite', n: 1, p: 0, f: 6, line: 'x', done: 0, wk: X.whimWk() };
  killN();
  const th = require(ROOT + '/src/world').weekTheme(require(ROOT + '/src/world').clock().day);
  const expect = before + 2 + 1 + (th.k === 'whim' ? 1 : 0); // 基礎＋同眷族＋神意日
  t('同眷族同層完成多 1 點', A.wd.whim.done && A.wd.whimPts === expect, [A.wd.whimPts, expect, th.k, A.log.slice(-1)]);
}
// 新的一週
A.loc = { town: true }; W.sec += 1800 * 7; H.run('town', A, false); t('新的一週換新的', A.wd.whim.wk === X.whimWk() && !A.wd.whim.done);
// 累積完成稱號
{ const T = mk('wt'); T.wd.god = 'loki'; T.wd.whimN = 2; T.wd.whimDT = []; T.loc = { f: 7, zone: 'main' };
  T.wd.whim = { t: 'elite', n: 1, p: 0, f: 6, line: 'x', done: 0, wk: X.whimWk() };
  E.spawn(T, 'goblin'); const m = T.mons.pop(); m.elite = true; T.cnt.kill = 1; H.run('kill', T, m);
  t('第 3 次稱號', T.wd.whimN === 3 && (T.wd.whimDT || []).includes('聽懂神意的人') && T.log.some((l) => /聽懂神意的人/.test(l.s)));
  T.wd.whimN = 9; T.wd.whim = { t: 'elite', n: 1, p: 0, f: 6, line: 'x', done: 0, wk: X.whimWk() };
  E.spawn(T, 'goblin'); const m2 = T.mons.pop(); m2.elite = true; T.cnt.kill = 2; H.run('kill', T, m2);
  t('第 10 次稱號', T.wd.whimN === 10 && (T.wd.whimDT || []).includes('神意的常客'));
  const n10 = T.log.filter((l) => /神意的常客/.test(l.s)).length;
  T.wd.whimN = 9; T.wd.whim = { t: 'elite', n: 1, p: 0, f: 6, line: 'x', done: 0, wk: X.whimWk() };
  E.spawn(T, 'goblin'); const m3 = T.mons.pop(); m3.elite = true; T.cnt.kill = 3; H.run('kill', T, m3);
  t('稱號不重複', T.wd.whimDT.filter((x) => x === '神意的常客').length === 1 && T.log.filter((l) => /神意的常客/.test(l.s)).length === n10);
}
// 完成後回地面餘韻（跨週仍會唸；只一次）
{ const E1 = mk('we'); E1.wd.god = 'loki';
  E1.wd.whim = { t: 'elite', n: 1, p: 0, f: 6, line: 'x', done: 0, wk: X.whimWk() };
  E1.loc = { f: 7, zone: 'main' }; E1.whimEcho = null;
  E.spawn(E1, 'goblin'); const m = E1.mons.pop(); m.elite = true; E1.cnt.kill = 1; H.run('kill', E1, m);
  t('地城完成先有滿意與餘韻旗', E1.wd.whim.done && E1.whimEcho && E1.whimEcho.god === 'loki', E1.whimEcho);
  E1.log = []; E1.loc = { town: true }; H.run('town', E1, false);
  t('回地面餘韻', !E1.whimEcho && E1.log.some((l) => /本部燈|醉鹿亭|聽懂了|做得不錯/.test(l.s)), E1.log.map((l) => l.s));
  const nEcho = E1.log.filter((l) => /本部燈|醉鹿亭/.test(l.s)).length; H.run('town', E1, false);
  t('餘韻不重複', E1.log.filter((l) => /本部燈|醉鹿亭/.test(l.s)).length === nEcho);
  E1.log = []; X.whimEcho(E1);
  t('沒旗不唸', !E1.log.length);
}
// 幫助：需求隨家人數；家人可幫忙湊進度
{
  const Hlp = mk('whhelp'); Hlp.wd.god = 'miach'; Hlp.online = true; Hlp.log = [];
  const n0 = X.whimHelpNeed('miach');
  t('幫助底數至少 3', n0 >= 3);
  const alive = W.npcs.filter((n) => n.fam === 'miach' && n.st !== 'dead');
  // 暫時把別家的人掛進來拉高需求
  const borrow = W.npcs.filter((n) => n.fam !== 'miach' && n.st !== 'dead').slice(0, 8);
  const oldFam = borrow.map((n) => n.fam);
  for (const n of borrow) n.fam = 'miach';
  const n1 = X.whimHelpNeed('miach');
  t('家人多需求更高', n1 > n0 && n1 <= 12, [n0, n1, alive.length + borrow.length]);
  for (let i = 0; i < borrow.length; i++) borrow[i].fam = oldFam[i];
  w = setup(Hlp, 'miach', 'help');
  t('幫助神意用動態人數', w.t === 'help' && w.n === X.whimHelpNeed('miach'), w.n);
  const need = w.n; Hlp.wd.whimPts = 0;
  const helper = W.npcs.find((n) => n.fam === 'miach' && n.st !== 'dead');
  t('有家人可幫忙', !!helper);
  for (let i = 0; i < need; i++) X.whimHelpNpc(helper);
  t('家人幫忙可完成幫助神意', w.done && Hlp.wd.whimPts >= 2, [w.p, need, w.done, Hlp.wd.whimPts]);
  t('幫忙有日誌', Hlp.log.some((l) => /家人.*藥水/.test(l.s)), Hlp.log.slice(-3).map((l) => l.s));
}
console.log(`whim: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
