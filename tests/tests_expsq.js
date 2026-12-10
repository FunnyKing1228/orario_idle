'use strict';
// W5 遠征小隊（使用者 12-08）：指揮官編隊、職責、撤退換班、領域回復、法師 buff、先鋒減傷、25 層以後怪物更兇
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_expsq_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), X = require(ROOT + '/src/expsquad');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('xs', 'xs', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 3; c.maxFloor = 24; c.money = 1e7; world.chars.xs = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), W = A.W, PX = WM._pexp;
// 把象神眷族和洛基眷族的人搬進來當家人（有前衛、後衛、治療）
// 人數、等級固定（12-09 洛基／芙蕾雅補到 200 人、等級偏高後，整個眷族搬來會強到測不出換班）
for (const n of W.npcs.filter((x) => ['ganesha', 'loki', 'dian'].includes(x.fam) && x.st !== 'dead').slice(0, 18)) { n.fam = 'hestia'; n.st = 'town'; n.trap = 0; n.lv = Math.min(n.lv, 4); }
{ const L = W.npcs.filter((x) => x.fam === 'hestia').sort((a, b) => b.lv - a.lv); for (const n of L.slice(2, 5)) { n.role = 'heal'; n.lv = Math.max(3, n.lv); } for (const n of L.slice(5, 7)) n.role = 'back'; }
const pool = PX.corpsPool(c).length;
t('有家人可以帶', pool >= 8, pool);
const err = PX.pexpStart(c, 26, 50, Math.min(12, PX.corpsCap(c), pool));
t('成立遠征', err === null, err);
const x = PX.pexpOf(c);
c.loc = { f: 26, zone: 'main' }; c.state = 'hunt'; c.mons = [{ n: '測試', hp: 1e9, maxhp: 1e9, k: 'x', st: {} }];
const p = E.stats(c);
H.run('combatTick', c, p);
t('第一次戰鬥就編隊', x.sq && x.sq.squads.length >= 2, x.sq && x.sq.squads.length);
const duties = x.sq.squads.map((q) => q.duty);
t('有先鋒和支援', duties.includes('van') && duties.includes('sup'), duties);
t('指揮官是後援隊裡指揮最高的', (() => { const L = PX.corpsOf(x); const best = Math.max(...L.map((n) => require(ROOT + '/src/command').cmdOf(n))); return require(ROOT + '/src/command').cmdOf(PX.npcById(x.sq.cmdr)) === best; })());
t('編隊有戰報', x.sq.log[0].includes('小隊'));
t('戰報寫你編進小隊', x.sq.log.some((l) => /你編進/.test(l)));
t('有編席 pcQ', x.sq.pcQ != null);
// 指揮＋治療餘韻：少留乾等的後備、戰鬥中會叫後輩遊擊
t('jrSlots：指揮／治療越高越多', X.jrSlots(20, 1, 5) <= X.jrSlots(90, 3, 5) && X.jrSlots(90, 3, 5) >= 3, [X.jrSlots(20, 1, 5), X.jrSlots(90, 3, 5)]);
t('jrSlots：沒治療就 0', X.jrSlots(99, 0, 5) === 0);
{ const atkN = duties.filter((d) => d === 'atk').length, resN = duties.filter((d) => d === 'res').length;
  t('多人遠征不會幾乎全是後備', !(x.sq.squads.length >= 4 && resN >= x.sq.squads.length - 2), duties); }
{ const cm = PX.npcById(x.sq.cmdr);
  if (cm) { cm.cmdExp = (cm.cmdExp || 0) + 8000; }
  // 塞兩隊後備，輕鬆樓層應被推成遊擊
  const mk = (id) => ({ id, n: '測' + id, duty: 'res', hp: 1000, mx: 1000, st: 'ok', kills: 0, tank: 0, heal: 0, ids: x.sq.squads[0].ids.slice(0, 1) });
  x.sq.squads.push(mk('jrA'), mk('jrB'));
  c.loc.f = 5; x.sq.t = 3; x.sq.jrPushSaid = 0;
  for (let i = 0; i < 20; i++) H.run('combatTick', c, p);
  const d2 = x.sq.squads.map((q) => q.duty);
  t('餘韻時有遊擊', d2.includes('jr') || x.sq.log.some((l) => /遊擊|餘韻|後輩/.test(l)), d2.concat(x.sq.log.slice(-4)));
  // 前線受傷：遊擊收回
  x.sq.squads.filter((q) => q.duty === 'van' || q.duty === 'atk').forEach((q) => { q.hp = q.mx * .3; });
  x.sq.jrPullSaid = 0; x.sq.t = 3;
  for (let i = 0; i < 8; i++) H.run('combatTick', c, p);
  t('前線緊了遊擊收回', !x.sq.squads.some((q) => q.duty === 'jr') || x.sq.log.some((l) => /退回後備/.test(l)), x.sq.squads.map((q) => q.duty));
  x.sq = X.form(x); X.seatPc(x.sq); // 後面測先鋒擋傷／畫面，重編乾淨的一隊
  c.loc.f = 26; }
const V0 = X.view(c);
t('畫面標你編在小隊', V0 && V0.me && !V0.me.front && V0.me.q && V0.me.seat && V0.how, V0 && V0.me);
t('seat 含隊名與職責', V0 && V0.me && V0.me.seat && V0.me.seat.includes(V0.me.q) && V0.me.duty && V0.me.seat.includes(V0.me.duty), V0 && V0.me);
t('你的小隊排第一', V0 && V0.squads[0] && V0.squads[0].you);
t('你的名字在小隊名單', V0 && V0.squads.some((q) => q.you && q.mem.some((m) => m.you)));
t('先鋒小隊有標', V0.squads.some((q) => q.cover && /先鋒/.test(q.duty)));
t('遠征多出怪', X.capAdd(c) >= 1 && X.rateK(c) < 1, [X.capAdd(c), X.rateK(c)]);
t('fun 合併遠征出怪', require(ROOT + '/src/fun').capAdd(c) >= 1);
c.loc.f = 53;
t('B53 遠征少塞一點', X.capAdd(c) <= 2 && X.rateK(c) >= .7, [X.capAdd(c), X.rateK(c)]);
c.loc.f = 26;
// 先鋒擋傷 × 職責分攤 ×（沒身邊前衛再 ×VAN_SOLO）；應明顯比裸扛輕
const expectTk = (f) => {
  const dh = X.pcDutyHit(c); let k = f >= X.DEEP ? X.DEEP_K.dmg : 1;
  k *= X.VAN_K; k *= X.PC_DUTY_K + (1 - X.PC_DUTY_K) * dh; k *= X.VAN_SOLO_K; return k;
};
const tk = H.mul('takenK', c, { n: 'm' }, {});
t('B26：編隊後比裸扛輕', tk < 1 && tk < X.DEEP_K.dmg * .7, tk);
t('B26：takenK 公式對上', Math.abs(tk - expectTk(26)) < 1e-9, [tk, expectTk(26)]);
c.loc.f = 10; const tk10 = H.mul('takenK', c, { n: 'm' }, {}); c.loc.f = 26;
t('B10：淺層也有分攤', Math.abs(tk10 - expectTk(10)) < 1e-9, [tk10, expectTk(10)]);
t('先鋒減傷夠深', X.VAN_K <= .6);
t('主攻席比先鋒席更輕', (() => {
  const atk = x.sq.squads.find((q) => q.duty === 'atk');
  const van = x.sq.squads.find((q) => q.duty === 'van');
  if (!atk || !van) return true;
  x.sq.pcQ = atk.id; const a = X.pcDutyHit(c);
  x.sq.pcQ = van.id; const v = X.pcDutyHit(c);
  x.sq.pcQ = atk.id; return a < v;
})());
// 法師 buff
const sup = x.sq.squads.find((q) => q.duty === 'sup'), hasMage = sup.ids.some((id) => { const n = PX.npcById(id); return n.role === 'back' || n.wt === 'staff'; });
const st = E.stats(c);
t('支援隊有法師的話有 buff', !hasMage || st.atk > p.atk * 0.999, [hasMage, st.atk, p.atk]);
{ const Vb = X.view(c); t('畫面有法師援護標示', !hasMage || (Vb && Vb.buff && Vb.buff.pct > 0), Vb && Vb.buff);
  t('畫面有領域標示', !(sup.ids.map(PX.npcById).some((n) => n.role === 'heal' && n.lv >= 3)) || (Vb && Vb.fieldBuff), Vb && Vb.fieldBuff); }
// 邊打邊回：先鋒掉血但不換班，仍會綠光
{ const van = x.sq.squads.find((q) => q.duty === 'van' && q.st === 'ok');
  if (van && hasMage !== undefined) {
    const swaps0 = x.sq.swaps; van.hp = van.mx * .35;
    for (let i = 0; i < 6; i++) H.run('combatTick', c, p);
    const Vh = X.view(c);
    t('掉血時可邊打邊回（綠光或 hold）', Vh && Vh.squads.some((q) => q.healFlash || q.healHold), Vh && Vh.squads.map((q) => [q.n, q.healFlash, q.healHold, q.hp]));
    t('有治療時中度掉血不急著換班', x.sq.swaps === swaps0 || van.st === 'ok' || van.healHold, [x.sq.swaps, swaps0, van.st]);
  }
}
// 打很久：會換班、會回血
c.loc.f = 55; c.hp = 1; for (let i = 0; i < 8000 && !(x.sq.swaps > 0 || x.sq.squads.some((q) => q.hard || q.st === 'down' || q.st === 'back' || q.healHold || q.heal > 0)); i++) { H.run('combatTick', c, p); if (c.hp < 5) c.hp = 5; }
for (let i = 0; i < 200; i++) H.run('combatTick', c, p);
const V = X.view(c);
t('畫面有所有小隊', V && V.squads.length === x.sq.squads.length && V.squads.every((q) => q.hp >= 0 && q.hp <= 100 && q.mem.length));
t('B55 打久了：有人換班、硬撐、倒下，或治療在補', x.sq.swaps > 0 || x.sq.squads.some((q) => q.hard || q.st === 'down' || q.st === 'back' || q.healHold || q.heal > 0), [x.sq.swaps, x.sq.log.slice(-3)]);
t('小隊有戰果', x.sq.kills > 0);
const healed = sup.heal > 0;
t('支援隊有補血', healed || !x.sq.squads.find((q) => q.duty === 'sup'), sup.heal);
{ const van = x.sq.squads.find((q) => q.duty === 'van' || q.st === 'back' || q.hard); if (van) { van.hp = van.mx * .4; for (let i = 0; i < 8; i++) H.run('combatTick', c, p); }
  const Vh = X.view(c); t('回血時畫面有 healFlash', Vh && Vh.squads.some((q) => q.healFlash), Vh && Vh.squads.map((q) => [q.n, q.healFlash, q.hp])); }
const field = sup.ids.map(PX.npcById).some((n) => n.role === 'heal' && n.lv >= 3);
t('有 Lv3 治療就有領域回復', !field || c.hp > 5, [field, c.hp]);
// 輕鬆的樓層：不太會換班
const s2 = X.form(x); X.seatPc(s2); x.sq = s2; c.loc.f = 3; for (let i = 0; i < 300; i++) H.run('combatTick', c, p);
t('B3 輕鬆：沒人倒下', x.sq.downs === 0, x.sq.downs);
t('B3 輕鬆：先鋒的血還很多', x.sq.squads.find((q) => q.duty === 'van').hp > x.sq.squads.find((q) => q.duty === 'van').mx * .7);
// 打王：小隊一起砍王
{ x.sq = X.form(x); X.seatPc(x.sq); c.loc.f = 25; const B = { n: '測試之王', hp: 100000, maxhp: 100000, ext: 1, st: {}, k: 'boss' }; c.mons = [B]; for (let i = 0; i < 120; i++) H.run('combatTick', c, p);
  t('小隊對王有傷害', B.hp < 100000 && B.hp > 50000, B.hp);
  const V2 = X.view(c); t('畫面顯示王的血和各隊對王的傷害', V2.boss && V2.boss.hp < 100 && V2.squads.some((q) => q.bd > 0));
  t('戰報有指揮官的號令', x.sq.log.some((l) => /擋住測試之王/.test(l))); c.mons = [{ n: '測試', hp: 1e9, maxhp: 1e9, k: 'x', st: {} }]; }
// 指揮好壞：撤退線
const res = X.settle(x);
t('結算有小隊戰果', res && res.kills >= 0 && 'swaps' in res);
// B25 以後的怪出手更快
const AR = require(ROOT + '/src/arts');
// 分頭找路（12-08）：B19 以後，每個還站得住的小隊算一個你；B18 以前不變；沒遠征不變
{ const up = x.sq.squads.filter((q) => q.st !== 'down').length;
  t('B26：探索倍率＝1＋還站得住的小隊數', H.mul('exploreK', c, 26) === 1 + up, [H.mul('exploreK', c, 26), up]);
  t('B18：探索倍率不變（紅線）', H.mul('exploreK', c, 18) === 1);
  const sv = x.sq.squads.map((q) => q.st); x.sq.squads.forEach((q) => { q.st = 'down'; });
  t('全隊倒下：不加', H.mul('exploreK', c, 26) === 1); x.sq.squads.forEach((q, i) => { q.st = sv[i]; });
  const lone = E.newChar('xs2', 'xs2', 'sword'); lone.loc = { f: 26, zone: 'main' };
  t('沒遠征：不加', H.mul('exploreK', lone, 26) === 1);
  const mf = c.maxFloor; c.maxFloor = 26; c.explore = { 26: 0 }; c.loc = { f: 26, zone: 'main' }; E._explore ? E._explore(c, 26, 10) : null;
  if (E._explore) t('實際累積的探索有乘上去', Math.abs(c.explore[26] - 10 * (1 + up)) < 1e-6, c.explore[26]);
  c.maxFloor = mf; }
{ const mf = c.maxFloor; c.maxFloor = 26; c.loc = { f: 26, zone: 'main' }; c.explore = { 26: 1000 };
  const V = X.view(c); t('畫面：最深那層顯示分頭找路', V.scout && V.scout.n > 0 && V.scout.to === 27 && V.scout.pct >= 0, V.scout);
  c.loc = { f: 25, zone: 'main' }; t('畫面：不是最深那層不顯示', !X.view(c).scout);
  c.maxFloor = 18; c.loc = { f: 18, zone: 'main' }; t('畫面：B18 不顯示', !X.view(c).scout); c.maxFloor = mf; c.loc = { f: 26, zone: 'main' }; }
console.log(`expsq: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
