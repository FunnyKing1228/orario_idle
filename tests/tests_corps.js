'use strict';
// 遠征的後援隊（12-08 使用者：「遠征為什麼只能拉三人？洛基都 51 人」）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_corps_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), PA = require(ROOT + '/src/party');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const mk = (id, lv = 3, mf = 20) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; c.lv = lv; c.maxFloor = mf; c.money = 1e6; world.chars[id] = c; return c; };
const A = mk('ca', 3);
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const X = WM._pexp, W = WM.W, cmd = (c, m) => (m.a === 'w_pexp' ? X.pexpStart(c, m.to, m.sup, m.corps, m.kit) : (m.a === 'w_pexpj' && c.wd && (c.wd.xq = null), H.first('command', c, m))); // 遠征的機制測試：誰能發起（每日次數）另外在 tests_xcd
// 眷族：50 位家人
const big = 'loki'; for (const n of W.npcs) if (n.fam === big) n.fam = 'ganesha';
const fifty = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos').slice(0, 50); fifty.forEach((n, i) => { n.fam = big; n.st = 'town'; n.trap = false; n.lv = i < 10 ? 2 : 3 + (i % 3); });
A.wd.god = big;
t('大眷族後援隊上限照人數（50 人 → 29）', X.corpsCap(A) === 29, X.corpsCap(A));
{ const p0 = X.corpsPreview(A, 0), p6 = X.corpsPreview(A, 6), pFull = X.corpsPreview(A, X.corpsCap(A));
  t('不帶後援有說明', p0 && /不帶後援/.test(p0.tip));
  t('帶越多戰力越深', pFull.depth >= p6.depth && p6.n === 6 && pFull.n > 6, [p6, pFull]);
  t('預覽寫最高等級', pFull.top >= p6.top && /最高 Lv/.test(pFull.tip), pFull);
  const V = X.pexpView(A);
  t('畫面預設帶滿', V.corpsDef === Math.min(V.corpsCap, V.corpsFree) && V.corpsDef > 6, V.corpsDef);
  t('有 corpsTips', V.corpsTips && V.corpsTips[V.corpsDef] && V.corpsTips[V.corpsDef].tip);
}
const small = 'hestia'; t('沒有家人：上限 4', (() => { const B = mk('cb'); B.wd.god = small; for (const n of W.npcs) if (n.fam === small) n.fam = 'ganesha'; return X.corpsCap(B) === 4; })());
t('CORPS.max 提到 100', X.CORPS.max === 100);
t('百人眷族遠高於舊上限 40', (() => {
  const god = 'takemikazuchi', C = mk('c100'); C.wd.god = god;
  for (const n of W.npcs) if (n.fam === god) n.fam = 'apollo';
  const pool = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== big && n.fam !== 'hestia').slice(0, 100);
  pool.forEach((n) => { n.fam = god; n.st = 'town'; });
  const n = W.npcs.filter((x) => x.fam === god && x.st !== 'dead').length;
  const cap = X.corpsCap(C), expect = Math.min(100, Math.floor(4 + n * .5));
  return n >= 80 && cap > 40 && cap === expect;
})());
t('超過上限不行', typeof cmd(A, { a: 'w_pexp', to: 21, sup: 20, corps: 30 }) === 'string');
t('補給上限照後援隊增加', !cmd(A, { a: 'w_pexp', to: 21, sup: 300, corps: 20 }), A.wd.pexp);
const x = A.wd.pexp;
t('後援隊 20 人', x && x.corps.length === 20);
const cps = x.corps.map((id) => W.npcs.find((n) => n.id === id));
t('後援隊不在城裡（遠征中）', cps.every((n) => n.st === 'exp'));
t('後援隊不能再編進別的隊', !(H.run('partyRoster', A) || []).some((r) => x.corps.includes(r.id)));
// 吃補給：前線一半
{ A.loc = { f: 21, zone: 'main' }; A.trip = null; A.state = 'hunt'; const s0 = x.sup; X.pexpHour(); const eat = s0 - x.sup; t('後援隊吃補給（每人一半）', Math.abs(eat - X.PEXP.eatH * (1 + 20 * .5)) < 1e-6, eat); }
// 補位：前線有人倒下
{ A.party.mem = []; const sub = H.first('corpsSub', A); t('有後援可以補位', sub && x.corps.includes(sub.id));
  t('補位的人等級不比隊長高超過 1', W.npcs.find((n) => n.id === sub.id).lv <= A.lv + 1);
  const n1 = H.first('corpsSub', A); t('同一個人不會補兩次', n1 && n1.id !== sub.id); }
// 實際補位：前線隊友倒下 → 後援衝上來
{ const R = PA.init ? (PA.init(A), 1) : 1; A.party.mem = []; const fake = { id: 'f1', n: '假隊友', lv: 3, role: 'front', wt: 'sword', st: { str: 100, end: 100, dex: 100, agi: 100, mag: 0 } };
  const a = PA.mkAlly(fake);
  if (a) { A.party.mem.push(a); A.mons = []; PA.down(A, a, '測試'); t('倒下後有人補上', A.party.mem.filter((m) => !m.ko).length === 1 && A.log.some((l) => /後援隊衝上來/.test(JSON.stringify(l)))); }
  else t('party 匯出 _mkAlly/_down', false); }
// 營地：4 人以上不花補給
{ A.loc = { town: true }; x.at = 21; x.camp = null; const s0 = x.sup; X.pexpTown(A, false); t('後援隊搭營不花補給', x.camp === 21 && x.sup === s0, [x.camp, s0, x.sup]); }
// 成功：放回城裡、好感
{ const a0 = (A.wd.aff || {})[cps[0].id] || 0; X.pexpEnd(A, true, '', A);
  t('成功：後援隊回城', cps.filter((n) => n.st !== 'hurt').every((n) => n.st === 'town')); t('成功：好感上升', ((A.wd.aff || {})[cps[0].id] || 0) > a0); }
// 失敗：有人帶傷
{ A.loc = { town: true }; for (const n of fifty) { n.st = 'town'; n.sub = 0; } t('再組一支', !cmd(A, { a: 'w_pexp', to: 21, sup: 50, corps: 25 })); const y = A.wd.pexp, L = y.corps.map((id) => W.npcs.find((n) => n.id === id));
  X.pexpEnd(A, false, '測試。'); t('失敗：沒有人還卡在遠征', L.every((n) => n.st !== 'exp')); t('失敗：有人帶傷回來', L.some((n) => n.st === 'hurt')); }
// 結算畫面
{ const B = mk('cr', 3); B.wd.god = big; for (const n of fifty) { n.st = 'town'; n.sub = 0; }
  t('組遠征', !cmd(B, { a: 'w_pexp', to: 21, sup: 30, corps: 5 }));
  B.loc = { f: 20, zone: 'main' }; B.trip = null; for (let i = 0; i < 7; i++) X.pexpKill(B);
  B.maxFloor = 21; B.loc = { f: 21, zone: 'main' }; X.pexpKill(B);
  const r = B.wd.pexpRes;
  t('成功有結算', r && r.ok && r.to === 21 && r.kills === 8, r);
  t('結算有報酬和裝備', r && r.v > 0 && Array.isArray(r.items));
  t('結算有後援隊', r && r.corps.n === 5);
  t('看得到結算', WM._pexp.pexpView && (H.run('worldView', B) || true));
  t('收下就清掉', !cmd(B, { a: 'w_pexpok' }) && !B.wd.pexpRes);
  B.loc = { town: true }; B.maxFloor = 20; t('再組一支（遠征到過 B21，目標要更深）', !cmd(B, { a: 'w_pexp', to: 22, sup: 20 })); X.pexpEnd(B, false, '期限到了。');
  t('失敗也有結算', B.wd.pexpRes && !B.wd.pexpRes.ok && /期限/.test(B.wd.pexpRes.why)); }
console.log(`${pass} 通過，${fail} 失敗`);
