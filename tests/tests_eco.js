'use strict';
// 地城的生態（K6）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_eco_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), F = require(ROOT + '/src/fun');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { f: 6, zone: 'main' }; c.state = 'hunt'; world.chars[id] = c; return c; };
const A = mk('ea'), B = mk('eb');
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, api = H.api;
const kill = (c, n) => { for (let i = 0; i < n; i++) { E.spawn(c, 'goblin'); const m = c.mons.pop(); H.run('kill', c, m); } };
t('一開始 0', api.ecoP(A) === 0);
kill(A, 600); t('擊殺加壓力', Math.abs(api.ecoP(A) - 10) < .5, api.ecoP(A));
t('朋友共用', api.ecoP(B) === api.ecoP(A));
B.loc = { f: 6, zone: 'other' }; t('別的區域不算', api.ecoP(B) === 0); B.loc = { f: 6, zone: 'main' };
const p0 = api.ecoP(A); W.sec += 3600; t('一小時退三分之一', Math.abs(api.ecoP(A) - p0 * .65) < .1, api.ecoP(A));
t('稀有怪倍率', api.ecoRareK(A) > 1 && api.ecoRareK(A) < 1.1);
const C = mk('ec'); C.loc = { f: 2, zone: 'main' }; kill(C, 600); t('B2 不算', api.ecoP(C) === 0);
// 到頂 → 區域之主
const seen = []; const lg = api.log; api.log = (c, k, m, ...r) => { if (/進食|變少|吃掉/.test(m)) seen.push(m); return lg(c, k, m, ...r); }; kill(A, 6000); t('到頂', api.ecoP(A) === 100); const key = '6:main';
t('區域之主待命', W.eco[key].lord === 1);
t('有描述', seen.length === 3, JSON.stringify(seen));
let lord = null; for (let i = 0; i < 300 && !lord; i++) { A.mons = []; E.spawn(A); lord = A.mons.find((m) => m.ecoLord); }
t('區域之主出現', !!lord && /區域之主/.test(lord.n));
t('只出一隻', (() => { for (let i = 0; i < 100; i++) { E.spawn(A); } return A.mons.filter((m) => m.ecoLord).length === 1; })());
const bag0 = (A.bag || []).length + (A.inv || []).length;
const X = WM._eco; W.bounties = W.bounties || []; X.ecoBounty();
const lb = W.bounties.filter((b) => b.kind === 'lord' && b.key === key && !b.done);
t('貼出討伐懸賞', lb.length === 1 && /區域之主/.test(lb[0].goal), JSON.stringify(lb.map((b) => b.goal)));
X.ecoBounty(); t('不重複貼', W.bounties.filter((b) => b.kind === 'lord' && !b.done).length === 1);
t('酒館傳聞', /大的影子/.test(X.ecoRumor()), X.ecoRumor());
const Hm = mk('eh'); Hm.wd = Hm.wd || {}; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); const hw = Hm.wd; hw.god = 'hermes'; const ib0 = JSON.stringify(hw.inbox || []).length; X.ecoDaily();
t('赫爾墨斯的情報', /被獵得最兇/.test(JSON.stringify(hw.inbox || [])), JSON.stringify(hw.inbox || []).slice(0, 200));
const m0 = A.money;
A.mons = [lord]; H.run('kill', A, lord); t('打倒歸零', W.eco[key].p === 0 && !W.eco[key].lord);
t('懸賞算給打倒的人', lb[0].done && lb[0].done.cid === A.id, JSON.stringify(lb[0].done));
t('第 1 隻之主稱號', A.wd.ecoN === 1 && (A.wd.ecoT || []).includes('趕走過區域之主的人') && A.log.some((l) => /趕走過區域之主的人/.test(l.s)));
// 另一個區域：別人打倒 → 懸賞關掉
{ const k2 = '7:main'; W.eco[k2] = { p: 100, t: W.sec, lord: 1 }; X.ecoBounty(); const b2 = W.bounties.find((b) => b.key === k2 && !b.done);
  const G = mk('eg'); G.loc = { f: 7, zone: 'main' }; let L = null; for (let i = 0; i < 300 && !L; i++) { G.mons = []; E.spawn(G); L = G.mons.find((m) => m.ecoLord); }
  b2.prog = {}; delete b2.prog[G.id]; W.bounties.forEach((b) => { if (b !== b2 && !b.done && b.kind !== 'lord') b.done = { exp: true }; });
  H.run('kill', G, L); t('打倒的人拿到懸賞', b2.done && b2.done.cid === G.id, JSON.stringify(b2.done)); }
// 第 5 隻之主稱號
{ A.wd.ecoN = 4; A.wd.ecoT = ['趕走過區域之主的人']; A.log = []; A.loc = { f: 6, zone: 'main' };
  H.run('kill', A, { ecoLord: 1, n: '區域之主・測試' });
  t('第 5 隻之主稱號', A.wd.ecoN === 5 && (A.wd.ecoT || []).includes('壓力的剋星') && A.log.some((l) => /壓力的剋星/.test(l.s)));
  const nTitle = A.log.filter((l) => /壓力的剋星/.test(l.s)).length;
  A.wd.ecoN = 4; H.run('kill', A, { ecoLord: 1, n: '區域之主・測試2' });
  t('之主稱號不重複', A.wd.ecoT.filter((x) => x === '壓力的剋星').length === 1 && A.log.filter((l) => /壓力的剋星/.test(l.s)).length === nTitle);
}
// 強化種的偉業上限
const D = mk('ed'); D.ev = D.ev || {}; D.exc = 0; D.lv = 1;
for (let i = 0; i < 6; i++) { E.spawn(D, 'goblin'); const m = D.mons.pop(); m.elite = true; F.onKill ? F.onKill(D, m) : H.run('kill', D, m); }
t('強化種偉業每小時最多 2', D.exc === 2, D.exc);
W.sec += 3601; { E.spawn(D, 'goblin'); const m = D.mons.pop(); m.elite = true; F.onKill(D, m); } t('一小時後又可以', D.exc === 3, D.exc);
// 事件權重：壓力高強化種變多
console.log(`eco: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
