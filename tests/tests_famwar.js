'use strict';
// 戰爭遊戲（被神宣戰）：眷族的家人也會出戰（使用者的朋友：「明明有 Lv.4 的人為什麼不去打？」）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_famwar_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('fw', 'fw', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = 2; c.maxFloor = 12; world.chars.fw = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, X = WM._pvp;
const kb = Object.keys(W.fam).find((k) => !['apollo', 'ishtar', 'soma', 'loki', 'freya', 'ganesha'].includes(k) && (W.fam[k] || {}).fund !== undefined);
c.wd.god = kb;
// 家人：先把原本的成員搬走，放一個 Lv.4、一個 Lv.1
for (const n of W.npcs) if (n.fam === kb) n.fam = 'apollo';
const free = W.npcs.filter((n) => n.fam !== kb && n.st !== 'exp' && n.fam !== 'apollo').slice(0, 2);
free[0].fam = kb; free[0].lv = 4; free[0].exc = 0; free[0].st = 'idle'; free[0].trap = 0; free[1].fam = kb; free[1].lv = 1;
const mkWar = () => { const w = { id: 'tw' + Math.random(), a: 'apollo', b: kb, pc: true, rule: 'x', ruleN: 'x', ruleD: '', cause: '', p: .5, phase: 'fight', until: W.sec + 1e6, at: 0, prize: 10000 }; W.wars.push(w); return w; };
// 1. 家人先上：團長不打，只打其他人
{ let cleared = 0, capHit = false;
  for (let k = 0; k < 200; k++) { const w = mkWar(); const L = [1, 2, 3, 4, 5].map((i) => ({ n: 'foe' + i, lv: 2, tier: 1, cap: i === 5 })); const r = X.famDuel(w, L, false); cleared += L.length - r.left.length; if (!r.left.some((e) => e.cap)) capHit = true; W.wars = []; }
  t('家人會打倒對手（Lv.4 對 Lv.2 大多會贏）', cleared > 200 * 2.5, cleared);
  t('出陣時團長留給冒險者', !capHit); }
// 2. 出陣：剩下的對手變少
// 家人那一場有輸有贏（對方是真的阿波羅團員）：最多試 8 次，看「家人贏了以後剩下的人變少」
{ let err, a;
  for (let k = 0; k < 8; k++) { WM._wx(c).arena = null; c.loc = { town: true }; c.mons = []; W.wars = []; mkWar(); err = H.first('command', c, { a: 'w_wargo' }); a = WM._wx(c).arena; if (err || (a && a.list.length < 5)) break; }
  t('出陣成功', err === null || err === undefined, err);
  t('鬥技場裡的對手少於 5 個、最後是團長', a && a.list.length < 5 && a.list[a.list.length - 1].cap, a && a.list.map((e) => e.n));
  t('紀錄裡有家人出戰', c.log.some((l) => /上場|纏鬥/.test(JSON.stringify(l))));
  WM._wx(c).arena = null; c.loc = { town: true }; c.mons = []; W.wars = []; }
// 3. 沒有人出陣：家人代為出戰，不再直接棄權
{ let win = 0, n = 0;
  for (let k = 0; k < 60; k++) { const w = mkWar(); w.until = W.sec - 1; X.warHour(); n++; if (w.win === kb) win++; W.wars = []; for (const m of W.npcs) if (m.fam === 'apollo' && (m === free[0] || m === free[1])) m.fam = kb; }
  t('家人代為出戰會贏一些', win > 0, `${win}/${n}`); }
// 3b. 派家人出戰：畫面上看得到最強的家人，按下去就直接打完
{ for (const m of [free[0], free[1]]) m.fam = kb; const w = mkWar();
  const v = X.lightView(c); t('畫面上有可以派的家人', v.war && v.war.ace && v.war.ace.includes(free[0].n), v.war && v.war.ace);
  t('派家人出戰', H.first('command', c, { a: 'w_warsend' }) === null && w.phase === 'done', w.phase);
  t('打完不能再派', typeof H.first('command', c, { a: 'w_warsend' }) === 'string');
  W.wars = []; for (const m of [free[0], free[1]]) m.fam = kb; }
// 3c. U2：新聞、信件寫是誰去打的
{ for (const m of [free[0], free[1]]) m.fam = kb; free[0].st = 'idle'; const w = mkWar(); W.news = W.news || []; const n0 = W.news[W.news.length - 1]; c.wd.inbox = []; w.until = W.sec - 1; X.warHour();
  const nw = JSON.stringify(W.news.slice(W.news.indexOf(n0) + 1)), ib = JSON.stringify(c.wd.inbox || []);
  t('新聞寫出戰的人', nw.includes(free[0].n), nw.slice(0, 300));
  t('信件寫出戰的人', ib.includes(free[0].n + '（Lv.4）代為出戰'), ib.slice(0, 300));
  W.wars = []; for (const m of [free[0], free[1]]) m.fam = kb; }
// 3d. U2：家人都不夠格（只有 Lv.1、對方有 Lv.2）才棄權
{ free[0].fam = 'apollo'; free[1].fam = kb; free[1].lv = 1;
  const w = mkWar(); const r = X.famDuel(w, [{ n: 'f', lv: 2, tier: 1, cap: true }], true);
  t('Lv.1 不夠格上場打 Lv.2', r.helpers.length === 0, r.helpers.map((n) => n.lv));
  const r2 = X.famDuel(w, [{ n: 'f', lv: 1, tier: 0, cap: true }], true);
  t('對方也只有 Lv.1 時 Lv.1 可以上', r2.helpers.length === 1);
  W.wars = []; const w2 = mkWar(); w2.until = W.sec - 1; const n0 = W.news[W.news.length - 1]; X.warHour();
  const nw = JSON.stringify(W.news.slice(W.news.indexOf(n0) + 1));
  t('家人不夠格→棄權', w2.phase === 'done' && w2.win === 'apollo', w2.win);
  t('棄權理由寫不夠格', nw.includes('沒有夠格'), nw.slice(0, 200));
  W.wars = []; free[0].fam = kb; }
// 4. 沒有家人：照舊棄權
for (const m of W.npcs) if (m.fam === kb) m.fam = 'apollo';
{ const w = mkWar(); w.until = W.sec - 1; X.warHour(); t('沒有家人就棄權', w.phase === 'done' && w.win === 'apollo'); }
// 代表戰看得到過程（使用者 12-08）：每一下誰打誰、血量、候場／場上／退場
{ for (const m of W.npcs.filter((n) => n.st !== 'dead').slice(0, 3)) { m.fam = kb; m.lv = 3; m.st = 'idle'; m.trap = 0; }
  const w = mkWar(); const r = X.famDuel(w, [1, 2, 3].map((i) => ({ n: 'foe' + i, lv: 2, tier: 1, cap: i === 3 })), true), S = r.scene;
  t('代表戰：有過程', S && S.ln && S.ln[1] === '場上' && S.f.length > 4 && S.f.every((F) => F.h.length === S.u.length && F.l.length === S.u.length), S && S.f.length);
  t('代表戰：倒下的人血量歸零、退場', S.f.every((F) => F.a.filter((x) => x[2] === 1).every((x) => F.h[x[1]] === 0)) && S.f[S.f.length - 1].h.some((h, i) => h === 0 && S.f[S.f.length - 1].l[i] === 2));
  t('代表戰：每一行都寫了交手幾下', r.lines.every((l) => /\d+ 下/.test(l)), r.lines);
  t('眷族頁看得到上一場代表戰', W.fam[kb].lastDuel && W.fam[kb].lastDuel.scene === S);
  W.wars = []; }
// 落幕餘韻：回地面一句鬥技場／廣場（出陣／自家／路過；一天內一次）
{ for (const m of W.npcs.filter((n) => n.st !== 'dead').slice(0, 2)) { m.fam = kb; m.lv = 4; m.st = 'idle'; m.trap = 0; }
  const w = mkWar(); c.loc = { town: true }; c.warEchoId = 0; c.log = [];
  X.warSend(c);
  t('落幕設 echo', W.warEcho && W.warEcho.id === w.id && W.warEcho.day === WM.clock().day, W.warEcho);
  t('自家餘韻', c.warEchoId === w.id && c.log.some((l) => /鬥技場外還擠著人|鬥技場外的人潮散了|贏了！|下次……/.test(l.s)), c.log.map((l) => l.s).filter((s) => /戰爭遊戲/.test(s)).slice(-2));
  const nEcho = c.log.filter((l) => /鬥技場外還擠著人|鬥技場外的人潮散了|旗子收下來|燈滅了|廣場上還有人在傳|雙方都沒人上場/.test(l.s)).length;
  H.run('town', c); t('戰爭餘韻不重複', c.log.filter((l) => /鬥技場外還擠著人|鬥技場外的人潮散了|旗子收下來|燈滅了|廣場上還有人在傳|雙方都沒人上場/.test(l.s)).length === nEcho);
  const day = WM.clock().day;
  W.warEcho = { id: 'we1', day, a: 'apollo', b: kb, win: kb, went: [c.id] }; c.warEchoId = 0; c.log = []; X.warEcho(c);
  t('出陣勝餘韻', c.warEchoId === 'we1' && c.log.some((l) => /旗子收下來了|朝你舉杯/.test(l.s)));
  W.warEcho = { id: 'we2', day, a: 'apollo', b: kb, win: 'apollo', went: [c.id] }; c.warEchoId = 0; c.log = []; X.warEcho(c);
  t('出陣敗餘韻', c.log.some((l) => /燈滅了|拍拍你的肩/.test(l.s)));
  const passGod = ['miach', 'hermes', 'takemikazuchi', 'hestia'].find((k) => k !== kb && k !== 'apollo') || 'miach';
  const c2 = E.newChar('fw2', 'fw2', 'dagger'); c2.online = true; c2.loc = { town: true }; world.chars.fw2 = c2; c2.wd = WM._api().wdOf(c2); c2.wd.god = passGod; c2.warEchoId = 0; c2.log = [];
  W.warEcho = { id: 'we3', day, a: 'apollo', b: kb, win: kb, went: [] }; H.run('town', c2);
  t('路過餘韻', c2.warEchoId === 'we3' && c2.log.some((l) => /廣場上還有人在傳/.test(l.s)), c2.log.map((l) => l.s));
  const c3 = E.newChar('fw3', 'fw3', 'bow'); c3.online = true; c3.loc = { f: 3, zone: 'main' }; world.chars.fw3 = c3; c3.wd = WM._api().wdOf(c3); c3.wd.god = kb; c3.warEchoId = 0; c3.log = [];
  W.warEcho = { id: 'we4', day, a: 'apollo', b: kb, win: kb, went: [] }; H.run('town', c3, false);
  t('地城不唸', !c3.warEchoId);
  c3.loc = { town: true }; H.run('town', c3, false);
  t('回地面補唸', c3.warEchoId === 'we4' && c3.log.some((l) => /鬥技場外還擠著人|贏了！/.test(l.s)));
  W.warEcho.day = day - 2; c3.warEchoId = 0; c3.log = []; H.run('town', c3, false);
  t('戰爭過期不唸', !c3.warEchoId && !c3.log.some((l) => /鬥技場|廣場上還有人在傳/.test(l.s)));
  W.wars = []; }
console.log(`famwar: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
