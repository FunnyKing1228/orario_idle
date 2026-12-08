'use strict';
// 護衛委託（K5）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_esc_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world'), D = require(ROOT + '/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; world.chars[id] = c; return c; };
const A = mk('ea'); A.maxFloor = 20;
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, X = WM._esc; W.esc = [];
const cmd = (c, m) => H.first('command', c, m);
X.escHour();
t('有兩張委託', W.esc.length === 2, W.esc.length);
const mkE = (kind, f) => { W.esc = []; X.escNew(); const e = W.esc[0]; e.kind = kind; e.f = f; e.goal = X.ESC_KIND[kind].d(e); e.tk = 1; return e; };
// 學者
let e = mkE('scholar', 6);
t('接下', cmd(A, { a: 'w_esc', id: e.id }) === null && A.wd.esc && A.wd.esc.on);
t('一次一個', typeof cmd(A, { a: 'w_esc', id: e.id }) === 'string');
A.loc = { f: 6, zone: 'main' }; A.mons = [];
for (let i = 0; i < 1210; i++) X.escTick(A, E.stats(A));
t('記錄完成', A.wd.esc.st === 'back');
const m0 = A.money; A.loc = { town: true }; H.run('town', A, false);
t('回地面完成', !A.wd.esc && A.money - m0 === e.rew, A.money - m0);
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
// 商人：到里維拉就完成
e = mkE('merchant', 18); cmd(A, { a: 'w_esc', id: e.id }); A.loc = { f: 18, zone: 'rivira' }; const m1 = A.money; X.escTick(A, E.stats(A));
t('商人到里維拉完成', !A.wd.esc && A.money > m1);
// 救援：要先找到，才跟著
A.loc = { town: true }; e = mkE('rescue', 7); cmd(A, { a: 'w_esc', id: e.id });
t('救援一開始不在身邊', A.wd.esc.on === false && !X.escHit(A, mon, null));
A.loc = { f: 7, zone: 'main' }; for (let i = 0; i < 2000 && A.wd.esc.st === 'find'; i++) X.escTick(A, E.stats(A));
t('找到了', A.wd.esc.st === 'back' && A.wd.esc.on);
// 還沒到過的層不能接
A.loc = { town: true }; A.wd.esc = null; e = mkE('scholar', 30);
t('沒到過不能接', typeof cmd(A, { a: 'w_esc', id: e.id }) === 'string');
// 沒有委託人時 escHit 不做事（單人戰鬥不變）
A.wd.esc = null; t('沒委託不影響', X.escHit(A, mon, null) === false);
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
