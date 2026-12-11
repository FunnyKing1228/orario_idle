'use strict';
// Y2 交給指揮官：判斷樓層、組大團隊、跟著他走（往下、圍攻樓層主、抵達後回家）、定期召集
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_cmdexp_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), CX = require(ROOT + '/src/cmdexp'), CMD = require(ROOT + '/src/command'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('cx', 'cx', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = 3; c.maxFloor = 20; c.money = 5e6; world.chars.cx = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api(), P = WM._pexp;
const g = 'hestia'; c.wd.god = g;
for (const n of W.npcs) if (n.fam === g) n.fam = 'apollo';
const fam = W.npcs.filter((n) => n.fam !== g && n.st !== 'dead' && n.fam !== 'apollo').slice(0, 12);
fam.forEach((n, i) => { n.fam = g; n.lv = i === 0 ? 4 : 3; n.st = 'town'; n.trap = 0; n.role = i % 4 === 3 ? 'heal' : 'front'; n.cmdXp = 0; });
fam[0].pers = 'serious'; fam[0].cmdXp = 2000; // 指揮官
const cmd = (m) => H.first('command', c, m);

// 1. 深度表、門檻、目標選層（連續遠征不能每次只 +1）
t('B30 前深度表不變', Math.round(CX.depthOf(1)) === 8 && Math.round(CX.depthOf(2)) === 16 && Math.round(CX.depthOf(3)) === 26);
t('深層壓迫後 Lv4 估深 ≈ B34（舊 B38）', Math.round(CX.depthOf(4)) === 34, CX.depthOf(4));
t('深層壓迫後 Lv5 估深 ≈ B43（舊 B47）', Math.round(CX.depthOf(5)) === 43, CX.depthOf(5));
t('深層壓迫後 Lv6 估深 ≈ B48（舊 B52）', Math.round(CX.depthOf(6)) === 48, CX.depthOf(6));
t('個人門檻表：Lv3 卡 B36、Lv2 卡 B18（遠征不硬擋，只勸告）', CX.gateMax(3) === 36 && CX.gateMax(2) === 18);
t('minPush 至少 3', CX.CX.minPush >= 3, CX.CX.minPush);
{ const hi = (mf) => Math.min(D.MAX_FLOOR, mf + P.PEXP.maxAhead);
  t('戰力遠高於最深：一次推到 aim（受 maxAhead）', CX.targetOf(20, 30, hi(20), true) === 25, CX.targetOf(20, 30, hi(20), true));
  t('戰力貼近最深：仍至少 +minPush，不是 +1', CX.targetOf(25, 26, hi(25), true) === 25 + CX.CX.minPush, CX.targetOf(25, 26, hi(25), true));
  t('戰力落後最深：仍至少 +minPush', CX.targetOf(28, 26, hi(28), true) === 28 + CX.CX.minPush, CX.targetOf(28, 26, hi(28), true));
  // 連續三次遠征（假設每次都達標）：深度一次跳一截，不是 B20→21→22
  let mf = 20; const got = [];
  for (let i = 0; i < 3; i++) { const to = CX.targetOf(mf, 26, hi(mf), true); got.push(to); mf = to; }
  t('連續三次目標每次至少 +minPush', got.every((to, i) => to - (i ? got[i - 1] : 20) >= CX.CX.minPush), got);
  t('連續三次不是 +1 爬行', got[0] >= 23 && got[1] - got[0] >= 3 && got[2] - got[1] >= 3, got);
  t('靠近 maxAhead：不會超過 hi', CX.targetOf(34, 40, Math.min(hi(34), 36), true) === 36, CX.targetOf(34, 40, 36, true));
  t('只剩 1 層空間：可以只 +1', CX.targetOf(35, 40, 36, true) === 36);
  t('缺治療：至少 +2、比有治療保守', CX.targetOf(25, 26, hi(25), false) === 27 && CX.targetOf(25, 30, hi(25), false) <= CX.targetOf(25, 30, hi(25), true), [CX.targetOf(25, 26, hi(25), false), CX.targetOf(25, 30, hi(25), true)]);
  // 同戰力 aim：舊表會推到 B47；深層壓迫後 aim 地板是 B43（仍吃 maxAhead／minPush）
  t('同戰力 aim B43：戰力遠高於最深時推到 aim', CX.targetOf(38, 43, hi(38), true) === 43, CX.targetOf(38, 43, hi(38), true));
  t('同戰力 aim 已貼近：仍 minPush、不會樂觀衝到舊 B47', CX.targetOf(42, 43, hi(42), true) === 42 + CX.CX.minPush && CX.targetOf(42, 43, hi(42), true) < 47, CX.targetOf(42, 43, hi(42), true));
}
// 1b. 起點回退、熟路加速（不要電梯直達最深）
t('起點＝最深 − back', CX.startOf(20) === 15 && CX.startOf(3) === 1, [CX.startOf(20), CX.startOf(3)]);
t('熟路磨練較少、新深度仍要完整', CX.trainNeed(18, 20) === CX.CX.trainKnown && CX.trainNeed(20, 20) === CX.CX.train && CX.trainNeed(21, 20) === CX.CX.train, [CX.trainNeed(18, 20), CX.trainNeed(20, 20)]);
t('熟路下令間隔較短', CX.gapNeed(18, 20) === CX.CX.gapKnown && CX.gapNeed(20, 20) === CX.CX.gap);
// 2. 判斷
{ const cm = CMD.commander(g); t('指揮官是 fam[0]', cm && cm.id === fam[0].id, cm && cm.n);
  const J = CX.judge(c);
  t('有計畫', !J.err, J.err);
  t('目標比你到過的深、不超過 +5', J.to > 20 && J.to <= 25, J.to);
  t('計畫起點回退、不直達最深', J.start === CX.startOf(20) && J.start < J.mf && /不直達最深|起清熟路/.test(J.why), [J.start, J.mf, J.why]);
  t('理由寫出路線與目標', J.why.includes('走得到') && J.why.includes(`推到 B${J.to}`) && J.why.includes(fam[0].n), J.why);
  t('帶人人數＝指揮 leadCap（≤眷族上限）', J.n === CMD.leadCap(J.cmd, P.corpsCap(c)) && J.n === J.cap && J.n <= P.corpsCap(c), [J.n, J.cmd, J.cap]);
  t('理由寫能帶幾人', /能帶 \d+/.test(J.why), J.why);
  t('指揮官在名單裡', J.ids[0] === fam[0].id);
  { const snap = fam.map((n) => ({ n, lv: n.lv, pers: n.pers, xp: n.cmdXp, fam: n.fam }));
    // 眷族再塞人把 famCap 拉高；全員壓弱指揮 → leadCap < famCap
    const extra = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== g && n.fam !== 'apollo').slice(0, 24);
    extra.forEach((n) => { n.fam = g; n.st = 'town'; n.lv = 1; n.pers = 'lazy'; n.cmdXp = 0; n.trap = 0; });
    fam.forEach((n) => { n.lv = 1; n.pers = 'lazy'; n.cmdXp = 0; });
    const famCap = P.corpsCap(c), cmW = CMD.commander(g), cmdV = CMD.cmdOf(cmW), need = CMD.leadCap(cmdV, famCap);
    const Jw = CX.judge(c);
    t('弱指揮 leadCap 低於大眷族上限', need < famCap && famCap > 12, [need, famCap, cmdV, cmW && cmW.n]);
    t('指揮弱帶得比眷族上限少', !Jw.err && Jw.n < famCap && Jw.n === Jw.cap && /顧不過來/.test(Jw.why), [Jw.n, famCap, Jw.cmd, Jw.cap, Jw.why]);
    snap.forEach((s) => { s.n.lv = s.lv; s.n.pers = s.pers; s.n.cmdXp = s.xp; s.n.fam = s.fam; });
    extra.forEach((n) => { n.fam = 'apollo'; }); }
  t('leadCap 隨指揮上升', CMD.leadCap(15) < CMD.leadCap(50) && CMD.leadCap(50) < CMD.leadCap(80) && CMD.leadCap(100, 12) === 12, [CMD.leadCap(15), CMD.leadCap(50), CMD.leadCap(80)]);
  t('高指揮能帶過舊 28 上限', CMD.leadCap(80) > 28 && CMD.leadCap(100) >= 50, [CMD.leadCap(80), CMD.leadCap(100)]);
  t('有補給與費用', J.sup >= 10 && J.cost > 0);
  t('指揮高：帶信號彈', J.kit.includes('flare'), J.kit);
  const toHeal = J.to;
  fam.forEach((n) => { if (n.role === 'heal') n.role = 'front'; });
  const J0 = CX.judge(c);
  t('缺治療：目標偏保守', J0.to <= toHeal && /沒有治療/.test(J0.why), [J0.to, toHeal, J0.why]);
  fam.forEach((n, i) => { n.role = i % 4 === 3 ? 'heal' : 'front'; });
  // 戰力已貼近最深：連續邀請的目標仍一次多層，不是 B25→26→27
  { const seq = []; let mf = 25; c.lv = 3;
    for (let i = 0; i < 3; i++) {
      c.maxFloor = mf; c.expMax = mf;
      const J2 = CX.judge(c); t(`貼近戰力第 ${i + 1} 次有計畫`, !J2.err, J2.err);
      if (J2.err) break;
      t(`貼近戰力第 ${i + 1} 次至少 +${CX.CX.minPush}`, J2.to >= mf + CX.CX.minPush, [mf, J2.to]);
      seq.push(J2.to); mf = J2.to;
    }
    t('連續遠征目標不是每次 +1', seq.length === 3 && seq[0] - 25 >= 3 && seq[1] - seq[0] >= 3, seq);
    c.maxFloor = 20; c.expMax = 0;
  } }
// 3. 指揮越高越準
{ const spread = (xp) => { fam[0].cmdXp = xp; const L = []; for (let i = 0; i < 200; i++) { c.maxFloor = 1; c.lv = 6; const J = CX.judge(c); L.push(J.why.match(/走得到 B(\d+)/)[1] * 1); } c.lv = 3; c.maxFloor = 20; const m = L.reduce((a, b) => a + b, 0) / L.length; return Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / L.length); };
  const lo = spread(0), hi = spread(5000); fam[0].cmdXp = 2000;
  t('指揮高的判斷比較穩', hi < lo, [hi, lo]); }
// 4. 擋下來的情況（公會個人門檻不再硬擋遠征目標）
{ c.lv = 2; t('Lv2 不能遠征', typeof CX.judge(c).err === 'string'); c.lv = 3;
  c.maxFloor = 36; c.expMax = 36;
  const Jg = CX.judge(c);
  t('過個人門檻仍可訂遠征目標', !Jg.err && Jg.to > 36 && Jg.to <= 41, Jg);
  t('過門檻只勸告、不硬擋', /遠征練手|危險自己掂量/.test(Jg.why || '') && !/公會不會讓你再往下/.test(Jg.err || ''), Jg.why);
  c.maxFloor = 20; c.expMax = 0;
  fam[0].st = 'hurt'; t('指揮官在養傷', /養傷/.test(CX.judge(c).err || '')); fam[0].st = 'town'; }
// 5. 商量 → 出發
t('在地城不能商量', (() => { c.loc = { f: 3, zone: 'main' }; const r = cmd({ a: 'cx_ask' }); c.loc = { town: true }; return typeof r === 'string'; })());
t('商量', cmd({ a: 'cx_ask' }) === null && c.wd.cxPlan);
{ const v = WM._pvp.lightView(c); t('畫面：遠征頁有計畫', v.pexp && v.pexp.cx && v.pexp.cx.plan && v.pexp.cx.plan.to === c.wd.cxPlan.to, v.pexp && v.pexp.cx); }
{ const n0 = c.log.length, cmN = c.wd.cxPlan.cmN;
  t('再想想會清掉計畫', cmd({ a: 'cx_no' }) === null && !c.wd.cxPlan);
  t('再想想有日誌', c.log.slice(n0).some((l) => /【遠征】/.test(l.s || '') && /擱下/.test(l.s || '') && (l.s || '').includes(cmN)), c.log.slice(n0).map((l) => l.s));
  t('再商量一次', cmd({ a: 'cx_ask' }) === null && c.wd.cxPlan); }
require(ROOT + '/src/boss')._state().alive = false; // 歌利亞已經被打倒（不然到不了 B18 以下）
let to = c.wd.cxPlan.to; const m0 = c.money + (A.famState(g).fund || 0);
t('出發', cmd({ a: 'cx_go' }) === null, cmd({ a: 'cx_go' }));
let x = P.pexpOf(c);
t('遠征成立、指揮官帶隊', x && x.cmd && x.cmd.id === fam[0].id && x.to === to);
t('後援隊 10 人、指揮官在裡面、都在遠征', x.corps.length === 10 && x.corps.includes(fam[0].id) && x.corps.every((id) => P.npcById(id).st === 'exp'));
t('付了錢', c.money + (A.famState(g).fund || 0) < m0);
t('出發先去回退起點、不是電梯直達最深', c.trip && c.trip.to === CX.startOf(20) && c.trip.to === 15, c.trip);
t('遠征 from 記的是出發時最深', x.from === 20, x.from);
// 5b. 歌利亞擋路：起點若在 B18 以下，出發改去大廳（mf=25 → start=20）
{ c.trip = null; c.loc = { town: true }; c.wd.pexp = null; c.solo = null; c.maxFloor = 25; c.expMax = 25; for (const n of fam) { n.st = 'town'; n.sub = 0; }
  require(ROOT + '/src/boss')._state().alive = true;
  c.wd.xq = null; // 這段測歌利亞擋路，不是每日次數（次數在 tests_xcd）
  t('商量（歌利亞擋路）', cmd({ a: 'cx_ask' }) === null && c.wd.cxPlan && c.wd.cxPlan.start === 20, c.wd.cxPlan && c.wd.cxPlan.start);
  t('出發（歌利亞擋路）', cmd({ a: 'cx_go' }) === null && c.wd.pexp);
  const toHall = (c.trip && c.trip.to === 17 && c.trip.zone === 'hall') || (c.loc && c.loc.f === 17 && c.loc.zone === 'hall');
  t('起點在歌利亞之後：出發改去大廳、人不停在地面', toHall && !c.loc.town, [c.trip, c.loc, c.wd.pexp && c.wd.pexp.from]);
  t('有帶去大廳的命令', c.log.some((l) => /大廳/.test(l.s || '') && /歌利亞/.test(l.s || '')));
  require(ROOT + '/src/boss')._state().alive = false;
  // 清掉這趟，後面測試重新出發一次（回到 mf=20）
  c.trip = null; c.loc = { town: true }; if (c.wd.pexp) { for (const id of c.wd.pexp.corps || []) { const n = P.npcById(id); if (n) { n.st = 'town'; n.sub = 0; } } c.wd.pexp = null; } c.solo = null; c.maxFloor = 20; c.expMax = 0;
  c.wd.xq = null;
  t('商量（清完再出發）', cmd({ a: 'cx_ask' }) === null);
  to = c.wd.cxPlan.to;
  t('再出發仍從回退起點', cmd({ a: 'cx_go' }) === null && c.trip && c.trip.to === CX.startOf(20), c.trip);
  x = P.pexpOf(c);
}
// 6. 跟著走：新深度（f ≥ from）要磨滿 train 才往下；熟路較少隻即可
c.trip = null; c.loc = { f: 20, zone: CX.huntZone(20) }; c.mons = []; c.state = 'hunt';
x.from = 20; x.cmd.fk = {}; x.cmd.t = 0;
for (let i = 0; i < 10; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); }
t('樓梯還沒找到：留在 B20', c.loc.f === 20 && !c.trip);
c.maxFloor = 21; for (let i = 0; i < 3; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); }
t('新深度磨滿後下令往 B21', c.trip && c.trip.to === 21, c.trip);
t('紀錄有他的命令', c.log.some((l) => (l.s || '').includes(`【${fam[0].n}】`)));
// 熟路：from 更深時，少磨幾隻就推進（且只 +1 層，不跳層）
{ const mf0 = c.maxFloor; x.to = Math.max(x.to || 0, 22); x.from = 25; x.cmd.fk = {}; x.cmd.t = 0;
  c.trip = null; c.mons = []; c.maxFloor = 19; c.loc = { f: 18, zone: CX.huntZone(18) }; c.state = 'hunt';
  for (let i = 0; i < CX.CX.trainKnown; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); if (c.trip) break; }
  t('熟路：較少磨練就往下一層', c.trip && c.trip.to === 19, [c.trip, x.cmd.fk]);
  t('熟路命令有寫', c.log.some((l) => /熟路/.test(l.s || '')), c.log.slice(-5).map((l) => l.s));
  // 不夠 trainKnown 時不推
  c.trip = null; c.loc = { f: 18, zone: CX.huntZone(18) }; x.cmd.fk = {}; x.cmd.t = 0;
  W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 });
  t('熟路磨不夠還不下令', !c.trip && (x.cmd.fk[18] || 0) < CX.CX.trainKnown, x.cmd.fk);
  c.maxFloor = mf0; c.trip = null; c.loc = { f: 21, zone: CX.huntZone(21) }; x.from = 20; x.cmd.fk = {}; }
// 戰鬥中不動
c.trip = null; c.loc = { f: 21, zone: D.FLOORS[21].areas[0].k }; c.maxFloor = 22; c.mons = [{ hp: 10 }];
for (let i = 0; i < 10; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); }
t('還有怪的時候不下令', !c.trip); c.mons = [];
// 6b. B17 歌利亞擋路：指揮官帶全隊進嘆息大廳
{ const BS = require(ROOT + '/src/boss'); const al0 = BS._state().alive, mf0 = c.maxFloor, lh0 = c.lordHint; BS._state().alive = true;
  c.trip = null; c.mons = []; c.maxFloor = 17; c.lordHint = { 17: 1 }; c.loc = { f: 17, zone: 'main' }; W.sec += 60; H.run('kill', c, { k: 'goblin', lv: 1 });
  const toHall = (c.trip && c.trip.zone === 'hall') || (c.loc.f === 17 && c.loc.zone === 'hall');
  t('歌利亞擋路：指揮官帶大家進大廳', toHall, [c.trip, c.loc]);
  t('他的命令有寫', c.log.some((l) => (l.s || '').includes('進大廳')));
  BS._state().alive = al0; c.maxFloor = mf0; c.lordHint = lh0; c.trip = null; c.loc = { f: 21, zone: D.FLOORS[21].areas[0].k }; c.mons = []; }
// 6c. 遠征途中打倒樓層主後要繼續往下（defeat 不發 kill、大廳 noSpawn → 以前會卡死）
{ const BS = require(ROOT + '/src/boss'); const al0 = BS._state().alive, mf0 = c.maxFloor, lh0 = c.lordHint, n0 = c.log.length;
  BS._state().alive = true; BS._state().hp = BS._state().maxhp || 1;
  c.trip = null; c.mons = []; c.maxFloor = 17; c.lordHint = { 17: 1 }; c.loc = { f: 17, zone: 'hall' }; c.state = 'hunt';
  x.cmd.t = W.sec; // 剛進大廳下過令：若仍吃 gap 就會再卡死
  BS.defeat(c, null);
  const cont = (c.trip && c.trip.to === 18) || (c.loc && c.loc.f === 18);
  t('打倒歌利亞後遠征繼續往 B18', cont && c.maxFloor >= 18, [c.trip, c.loc, c.maxFloor]);
  t('打倒後有「路通了」的命令', c.log.slice(n0).some((l) => /路通了/.test(l.s || '')), c.log.slice(n0).map((l) => l.s));
  // 不能走進里維拉（noSpawn）：否則沒有 kill，遠征會只多一層就停死
  const z18 = (c.trip && c.trip.to === 18 && c.trip.zone) || (c.loc && c.loc.f === 18 && c.loc.zone);
  const a18 = D.FLOORS[18].areas.find((a) => a.k === z18) || {};
  t('打倒後下一站是能刷怪的區、不是里維拉', !!z18 && z18 !== 'rivira' && !(D.TRAITS[a18.t || ''] || {}).noSpawn, z18);
  BS._state().alive = al0; c.maxFloor = mf0; c.lordHint = lh0; c.trip = null; c.loc = { f: 21, zone: D.FLOORS[21].areas[0].k }; c.mons = []; }
// 6d. 多層推進：磨練夠了會連續往下，不會只走一層
{ const mf0 = c.maxFloor; x.to = Math.max(x.to || 0, 24); x.cmd.fk = {}; x.cmd.t = 0;
  c.trip = null; c.mons = []; c.state = 'hunt'; c.maxFloor = 23;
  const saw = [];
  for (const f of [20, 21, 22]) {
    c.trip = null; c.loc = { f, zone: CX.huntZone(f) }; x.cmd.fk[f] = 0;
    for (let i = 0; i < 12; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); if (c.trip) break; }
    t(`B${f} 磨練後下令往 B${f + 1}`, c.trip && c.trip.to === f + 1, c.trip);
    if (c.trip) saw.push(c.trip.to);
    if (c.trip) { c.loc = { f: c.trip.to, zone: c.trip.zone }; c.trip = null; }
  }
  t('連續推進至少三層', saw.length >= 3 && saw[0] === 21 && saw[1] === 22 && saw[2] === 23, saw);
  c.maxFloor = mf0; c.trip = null; c.loc = { f: 21, zone: D.FLOORS[21].areas[0].k }; c.mons = []; x.cmd.fk = {}; }
// 6e. 卡在里維拉（舊路徑／noSpawn）時，進門或 tick 要繼續往 B19，不能停死
{ const mf0 = c.maxFloor, n0 = c.log.length; x.to = Math.max(x.to || 0, 22); x.cmd.t = W.sec; x.cmd.fk = {};
  c.trip = null; c.mons = []; c.maxFloor = 19; c.loc = { f: 18, zone: 'rivira' }; c.state = 'hunt';
  H.run('enterFloor', c, 18, 'rivira');
  const cont = (c.trip && c.trip.to === 19) || (c.loc && c.loc.f === 19);
  t('卡在里維拉：進門後繼續往 B19', cont, [c.trip, c.loc]);
  t('里維拉續進有命令', c.log.slice(n0).some((l) => /沒怪可練|往 B19/.test(l.s || '')), c.log.slice(n0).map((l) => l.s));
  // boss 後一路：大廳 → B18 能刷怪區 → 再往更深（模擬抵達後繼續磨）
  c.trip = null; c.loc = { f: 18, zone: CX.huntZone(18) }; c.maxFloor = 20; x.cmd.fk = {}; x.cmd.t = 0;
  for (let i = 0; i < 12; i++) { W.sec += 30; H.run('kill', c, { k: 'goblin', lv: 1 }); if (c.trip) break; }
  t('B18 刷怪區磨完繼續往 B19', c.trip && c.trip.to === 19, c.trip);
  c.maxFloor = mf0; c.trip = null; c.loc = { f: 21, zone: D.FLOORS[21].areas[0].k }; c.mons = []; x.cmd.fk = {}; }
// 7. 撤退：補給見底、HP 低、沒藥
x.sup = 0; c.potions = 0; c.hp = 1; W.sec += 60; H.run('kill', c, { k: 'goblin', lv: 1 });
t('撐不住：撤退', c.trip && c.trip.to === 0, c.trip); c.trip = null; c.loc = { f: 21, zone: 'main' }; x.sup = 30; c.hp = 100;
// 8. 抵達目標：帶大家回家
c.maxFloor = to; c.loc = { f: to, zone: CX.huntZone(to) }; W.sec += 60; H.run('kill', c, { k: 'goblin', lv: 1 });
t('抵達：遠征成功', !c.wd.pexp && c.wd.pexpRes && c.wd.pexpRes.ok, c.wd.pexpRes);
t('指揮官帶大家回地面', c.trip && c.trip.to === 0, c.trip);
t('指揮官長了經驗', (fam[0].cmdN || 0) >= 1);
// 9. 召集（12-10：每現實 24 小時來問一次；細節在 tests_xcd）
c.trip = null; c.loc = { town: true }; c.wd.inbox = []; c.wd.xq = null; c.wd.cxNext = null; c.wd.cxCall = null;
H.run('worldDay', 100);
t('今天還沒去：指揮官來問', !!c.wd.cxCall && c.wd.inbox.some((i) => i.s.includes('名單')), c.wd.inbox);
// 10. Lv.3 以下：不能自己找他帶頭；召集時可以報名跟著走（12-08 使用者）
{ c.lv = 2; c.maxFloor = 10; c.expMax = 0; c.wd.cxCall = null; c.wd.xq = null; c.wd.cxNext = null; c.wd.cxPlan = null; c.wd.pexp = null; c.trip = null; c.loc = { town: true };
  for (const n of fam) { n.st = 'town'; n.sub = 0; }
  t('Lv2 沒召集：不能請他帶頭', /召集/.test(cmd({ a: 'cx_ask' }) || ''), cmd({ a: 'cx_ask' }));
  t('畫面：標出 Lv2、沒在召集', (() => { const v = CX.view(c); return v.low === 1 && !v.call; })());
  c.wd.cxCall = null; c.wd.inbox = []; let got = false; for (let d = 200; d < 213; d++) { H.run('worldDay', d); if (c.wd.cxCall) { got = true; break; } }
  t('召集也會寄給 Lv2', got && c.wd.inbox.some((i) => i.s.includes('你也來')), c.wd.inbox.map((i) => i.s));
  c.wd.cxCall = A.clock().day + 1;
  t('召集時可以報名', cmd({ a: 'cx_ask' }) === null && c.wd.cxPlan && c.wd.cxPlan.low === 1, c.wd.cxPlan);
  t('Lv2 召集目標仍受 maxAhead（+1～5）', c.wd.cxPlan.to > 10 && c.wd.cxPlan.to <= 15, c.wd.cxPlan.to);
  t('出發', cmd({ a: 'cx_go' }) === null, c.wd.pexp);
  const y = P.pexpOf(c); t('Lv2 跟著指揮官出發了', y && y.cmd && y.cmd.id === fam[0].id && y.corps.length >= 2);
  t('遠征中不吃個人樓梯門檻', !!c.solo && !require(ROOT + '/src/fun').stairLocked(c, 18), [!!c.solo, require(ROOT + '/src/fun').stairLocked(c, 18)]);
  t('自己組還是不行（Lv2）', typeof P.pexpStart({ ...c, wd: { ver: 0 }, loc: { town: true } }, 12, 20, 0, [], null) === 'string'); }
// 11. Lv2 已到 B16：遠征可訂過 B18 門檻，並口頭提醒
{ c.lv = 2; c.maxFloor = 16; c.expMax = 16; c.wd.cxCall = A.clock().day + 1; c.wd.xq = null; c.wd.cxPlan = null; c.wd.pexp = null; c.solo = null; c.trip = null; c.loc = { town: true }; c.money = 5e6;
  for (const n of fam) { n.st = 'town'; n.sub = 0; }
  t('Lv2 過 B18 門檻仍可商量', cmd({ a: 'cx_ask' }) === null && c.wd.cxPlan && c.wd.cxPlan.to > 18, c.wd.cxPlan);
  t('理由有練手勸告', /遠征練手|危險自己掂量/.test((c.wd.cxPlan && c.wd.cxPlan.why) || ''), c.wd.cxPlan && c.wd.cxPlan.why);
  t('自己一個人仍被門檻卡住', require(ROOT + '/src/fun').stairLocked({ lv: 2 }, 18)); }
console.log(`cmdexp: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
