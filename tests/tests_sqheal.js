'use strict';
// 遠征小隊的治療與支援（使用者 12-09：「大家都要好好做事」「就算不在支援隊也應該補血」「支援技能怎麼每次都只看到同一招」）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_sqheal_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), X = require(ROOT + '/src/expsquad');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sh', 'sh', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 3; c.maxFloor = 24; c.money = 1e7; world.chars.sh = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), W = A.W, PX = WM._pexp;
const L = W.npcs.filter((x) => x.st !== 'dead').slice(0, 12);
L.forEach((n) => { n.fam = 'hestia'; n.st = 'town'; n.trap = 0; n.lv = 3; n.role = 'front'; n.wt = 'sword'; });
{ const er = PX.pexpStart(c, 26, 50, Math.min(PX.corpsCap(c), PX.corpsPool(c).length)); t('成立遠征', er === null, [er, PX.corpsPool(c).length]); }
const x = PX.pexpOf(c); c.loc = { f: 30, zone: 'main' };
H.api.rnd = () => .5;
// 手排四隊：支援（治療 Lv.2）、先鋒（含一個治療）、主攻（含一個 Lv.3 法師）、後備
const [h1, h2, m1] = [L[0], L[1], L[2]]; h1.role = 'heal'; h1.lv = 2; h2.role = 'heal'; h2.lv = 3; m1.role = 'back'; m1.wt = 'staff';
const sq = (n, duty, ids) => ({ id: n, n: '第' + n + '小隊', ids: ids.map((m) => m.id), duty, hp: 1000, mx: 1000, st: 'ok', kills: 0, tank: 0, heal: 0 });
const mk = () => ({ cmdr: null, squads: [sq('一', 'sup', [h1, L[3]]), sq('二', 'van', [h2, L[4], L[5]]), sq('三', 'atk', [m1, L[6], L[7]]), sq('四', 'res', [L[8], L[9], L[10], L[11]])], kills: 0, log: [], t: 0, swaps: 0, downs: 0 });
const Q = (k) => x.sq.squads.find((q) => q.n === '第' + k + '小隊');

// 1. 不在支援隊的治療也會補：先顧自己隊
x.sq = mk(); Q('二').hp = 500; X.step(c, x);
t('先鋒隊裡的治療補了自己隊', Q('二').heal > 0, Q('二').heal);
t('先鋒隊的血有回上來', Q('二').hp > 500 - 60, Q('二').hp);
// 2. 自己隊沒事，就幫最危險的那隊
x.sq = mk(); Q('三').hp = 300; X.step(c, x);
t('自己隊滿血：先鋒隊的治療去幫主攻', Q('二').heal > 0 && Q('三').hp > 300, [Q('二').heal, Q('三').hp]);
// 3. 群體治癒：兩隊以上受傷，支援隊 Lv.2 以上
x.sq = mk(); Q('二').hp = 400; Q('三').hp = 400; Q('四').hp = 600; X.step(c, x);
t('兩隊以上受傷：支援隊放群體治癒', Q('一').cast && Q('一').cast.k === '群體治癒', Q('一').cast);
t('群體治癒補到不只一隊', Q('三').hp > 400 && Q('四').hp > 600, [Q('三').hp, Q('四').hp]);
t('危急時戰報寫招式名', x.sq.log.some((l) => /群體治癒/.test(l)), x.sq.log);
// 4. 復甦：Lv.4 治療把倒下的小隊拉起來，冷卻中不會連放
x.sq = mk(); h2.lv = 4; Q('四').st = 'down'; Q('四').hp = 0; X.step(c, x);
t('Lv.4 治療放復甦，倒下的小隊退到後面包紮', Q('四').st === 'back' && Q('四').hp > 0, [Q('四').st, Q('四').hp]);
t('戰報寫復甦', x.sq.log.some((l) => /復甦/.test(l)), x.sq.log);
Q('四').st = 'down'; Q('四').hp = 0; X.step(c, x);
t('復甦有冷卻', Q('四').st === 'down');
h2.lv = 3;
// 5. 先鋒倒下：後備頂上
x.sq = mk(); Q('二').st = 'down'; Q('二').hp = 0; X.step(c, x);
t('先鋒倒下，後備頂上先鋒', Q('四').duty === 'van', x.sq.squads.map((q) => [q.n, q.duty, q.st]));
t('戰報寫頂上先鋒', x.sq.log.some((l) => /頂上先鋒/.test(l)));
// 6. 結界：先鋒快撐不住，Lv.3 法師替他擋
x.sq = mk(); Q('二').hp = 300; X.step(c, x);
t('先鋒血少：Lv.3 法師放結界', Q('二').ward > 0, Q('二').ward);
t('戰報寫結界', x.sq.log.some((l) => /結界/.test(l)));
{ x.sq = mk(); const a = Q('二'); a.ward = 3; a.hp = 1000; const s0 = { ...a }; X.step(c, x); const withW = 1000 - a.hp + a.heal;
  x.sq = mk(); const b = Q('二'); b.hp = 1000; X.step(c, x); const noW = 1000 - b.hp + b.heal;
  t('結界期間先鋒受的傷比較少', withW < noW, [withW, noW]); }
// 7. 法師援護：不在支援隊的法師也算；不疊加
x.sq = mk(); const mb = X.mageBuffOf(x.sq);
t('主攻隊裡的法師也會援護', mb && mb.n === m1.n, mb);
{ const L2 = L[7]; L2.role = 'back'; L2.lv = 1; const mb2 = X.mageBuffOf(x.sq); t('兩個法師不疊加，取最高等級', mb2 && mb2.pct === mb.pct, [mb.pct, mb2 && mb2.pct]); L2.role = 'front'; L2.lv = 3; }
// 8. 畫面：誰放了什麼招、治療人數不算倒下的隊
x.sq = mk(); Q('二').hp = 500; X.step(c, x);
const V = X.view(c);
t('畫面：小隊卡寫誰放了什麼招', V.squads.some((q) => q.cast && q.cast.includes(h2.n) && /急救|群體治癒/.test(q.cast)), V.squads.map((q) => q.cast));
t('畫面：法師援護標在法師所在的小隊', V.squads.find((q) => q.n === '第三小隊').mageBuff);
Q('一').st = 'down';
t('畫面：倒下那隊的治療不算人數', X.view(c).healN === 1, X.view(c).healN);
// 9. 沒有治療：不會補血
L.forEach((n) => { n.role = 'front'; n.wt = 'sword'; }); x.sq = mk(); Q('二').hp = 500; X.step(c, x);
t('沒有治療：沒人補血', x.sq.squads.every((q) => !q.heal), x.sq.squads.map((q) => q.heal));
console.log(`sqheal: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
