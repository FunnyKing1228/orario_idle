'use strict';
// 鍛冶與調合（K4）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_sm_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), D = require(ROOT + '/src/data'), SM = require(ROOT + '/src/smith'), F = require(ROOT + '/src/fun');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
H.run('worldLoad', process.env.DATA_DIR, world);
const A = mk('sa'), B = mk('sb');
// 發展能力有兩個新選項
A.devPick = true; const pk = F.view ? null : null;
t('鍛冶可選', F.pickDev(A, 'smith') === null && A.dev.includes('smith'));
B.devPick = true; F.pickDev(B, 'mix');
const st0 = E.stats(B), st1 = E.stats(mk('sc'));
t('不加戰鬥屬性', st0.atk === st1.atk && st0.def === st1.def && st0.maxhp === st1.maxhp);
// 鍛冶：指定屬性、半價、刻名
const gk = Object.keys(D.GEAR).find((k) => D.GEAR[k].src === 'craft' && D.GEAR[k].slot === 'weapon');
const g = D.GEAR[gk], CN = E.craftNeed(g, 'fine');
const fill = (c) => { c.mats = {}; for (const [n, q] of Object.entries(E.craftNeed(g, "rare").need)) c.mats[n] = q * 50; c.money = 1e8; c.inv = []; c.loc = { town: true }; };
fill(A); const m0 = A.money;
t('自己打', E.craftGear(A, gk, 'fine', ['crit']) === null, A.log.slice(-1)[0]);
t('訂做日誌帶【訂做】', A.log.some((l) => /【訂做】/.test(l.s || '') && /打好了|做好了/.test(l.s || '')), A.log.map((l) => l.s));
const it = A.inv[0];
t('半價', m0 - A.money === Math.round(CN.cost * .5), m0 - A.money);
t('指定的暴擊在第一條', it.lines[0].s === 'crit', JSON.stringify(it.lines));
t('刻名', it.maker === A.name && /作/.test(it.d));
t('熟練 +1', A.smithN === 1 && SM.smithPicks(A) === 1);
let okAll = true; for (let i = 0; i < 20; i++) { A.inv = []; const er = E.craftGear(A, gk, "fine", ["crit", "atkPct"]); if (er) { console.log("ERR", i, er); break; } if (A.inv[0].lines[0].s !== 'crit') okAll = false; }
t('一直都是指定的', okAll);
t('10 件後能指定 2 條', SM.smithPicks(A) === 2);
A.inv = []; E.craftGear(A, gk, 'rare', ['crit', 'atkPct']); 
t('2 條都指定到', A.inv[0].lines[0].s === 'crit' && A.inv[0].lines[1].s === 'atkPct', JSON.stringify(A.inv[0].lines));
A.inv = []; E.craftGear(A, gk, 'fine', ['def']);
t('不適用的部位不指定', A.inv[0].lines.every((l) => l.s !== 'def'));
t('沒有重複詞條', (() => { A.inv = []; E.craftGear(A, gk, 'rare', ['crit', 'crit']); const s = A.inv[0].lines.map((l) => l.s); return new Set(s).size === s.length; })());
// 沒鍛冶：原價、不能指定
const C = mk('sd'); fill(C); const c0 = C.money; E.craftGear(C, gk, 'fine', ['crit']);
t('沒鍛冶原價', c0 - C.money === CN.cost && !C.inv[0].maker);
// 調合
B.loc = { town: true }; B.mats = { '火蜥蜴的鱗': 4, '地獄犬的火焰袋': 2, '水妖鳥的羽毛': 3, '毒妖蛆的毒囊': 2, '暗黑菌菇的孢子': 1, '曼陀羅草的根': 2 }; B.money = 1e5;
t('沒調合不能調', typeof H.first('command', A, { a: 'mix', k: 'fire' }) === 'string');
t('調抗火', H.first('command', B, { a: 'mix', k: 'fire' }) === null && B.mix.st.fire === 3 && B.mats['火蜥蜴的鱗'] === 2);
t('調合主日誌帶【調合】', B.log.some((l) => /【調合】/.test(l.s) && /調出/.test(l.s)), B.log.map((l) => l.s));
t('調合餘韻', B.log.some((l) => /【調合】/.test(l.s) && /迪安凱特|藥師|藥舖|藥草/.test(l.s)), B.log.map((l) => l.s));
for (const k of ['cold', 'anti', 'mind']) H.first('command', B, { a: 'mix', k });
t('四種都調到', B.mix.st.cold === 3 && B.mix.st.anti === 3 && B.mix.st.mind === 3);
B.loc = { f: 5, zone: 'main' };
t('地城不能調', typeof SM.mix(B, 'fire') === 'string');
// 熔岩：自動喝、不掉血
const lava = Object.keys(D.FLOORS).find((f) => D.FLOORS[f].areas.some((a) => D.TRAITS && a.t && D.TRAITS[a.t] && D.TRAITS[a.t].lava));
const lf = +lava, lz = D.FLOORS[lf].areas.find((a) => D.TRAITS[a.t] && D.TRAITS[a.t].lava);
B.loc = { f: lf, zone: lz.k }; B.mons = [{ k: 'x', hp: 1e9, maxhp: 1e9 }];
const p = E.stats(B); SM.mixTick(B, p);
t('熔岩自動喝抗火', B.mix.st.fire === 2 && SM.mixOn(B, 'fire'), JSON.stringify([lf, lz.k, B.mix]));
SM.mixTick(B, p); t('有效時不會再喝', B.mix.st.fire === 2);
// 解毒、精神
B.arts = B.arts || {}; B.arts.st = { poison: { t: 10 } }; B.loc = { f: 5, zone: 'main' }; SM.mixTick(B, p);
t('解毒', !B.arts.st.poison && B.mix.st.anti === 2);
B.arts.mp = 0; const pm = { ...p, maxmp: 50 }; SM.mixTick(B, pm);
t('精神藥', B.arts.mp === 50 && B.mix.st.mind === 2);
// 熟練：15 次多一瓶
B.mixN = 15; B.loc = { town: true }; B.mats = { '曼陀羅草的根': 2 }; SM.mix(B, 'mind');
t('熟練多一瓶', B.mix.st.mind === 2 + 4, B.mix.st.mind);
// 調合累積稱號（第 5／20 次）
{ B.mixN = 4; B.wd = B.wd || {}; B.wd.mixT = []; B.log = []; B.mats = { '曼陀羅草的根': 2 }; B.money = 1e5;
  t('第 5 次調合稱號', SM.mix(B, 'mind') === null && B.mixN === 5 && (B.wd.mixT || []).includes('調過藥的人') && B.log.some((l) => /調過藥的人/.test(l.s)));
  B.mixN = 19; B.log = []; B.mats = { '曼陀羅草的根': 2 };
  t('第 20 次調合稱號', SM.mix(B, 'mind') === null && B.mixN === 20 && (B.wd.mixT || []).includes('迪安凱特認得的藥師'));
  const nTitle = B.log.filter((l) => /迪安凱特認得的藥師/.test(l.s)).length;
  B.mixN = 19; B.mats = { '曼陀羅草的根': 2 }; SM.mix(B, 'mind');
  t('調合稱號不重複', B.wd.mixT.filter((x) => x === '迪安凱特認得的藥師').length === 1 && B.log.filter((l) => /迪安凱特認得的藥師/.test(l.s)).length === nTitle);
}
{ B.wd = B.wd || {}; B.wd.god = 'dian'; B.log = []; B.mats = { '曼陀羅草的根': 2 }; B.money = 1e5;
  t('迪安凱特成員調合餘韻', SM.mix(B, 'mind') === null && B.log.some((l) => /【調合】/.test(l.s) && /治療院|迪安凱特|米亞赫/.test(l.s)), B.log.map((l) => l.s));
  B.wd.god = 'hestia'; }
// 畫面
const v = H.merge('view', A); t('view smith', v.smith && v.smith.picks === 2);
const v2 = H.merge('view', B); t('view mix', v2.mixv && v2.mixv.list.length === 10 && (v2.mixv.titles || []).includes('迪安凱特認得的藥師'));
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
