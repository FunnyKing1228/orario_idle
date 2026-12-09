'use strict';
// 只退一個流派節點（12-08 使用者的朋友：「技能只重置一點就好」）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_unlearn_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const cmd = (c, m) => H.first('command', c, m);
const mk = () => { const c = E.newChar('u' + Math.random(), 'un', 'sword'); c.log = []; c.loc = { town: true }; c.lv = 5; c.money = 1e6; c.tp = 99; return c; };
const G = AD.STYLES.guard.nodes, t1 = Object.keys(G).filter((k) => !G[k].br && G[k].t === 1);
const kid = Object.keys(G).find((k) => !G[k].br && G[k].t === 2 && (G[k].req || []).length === 1);
const par = G[kid].req[0];
{ const c = mk(); for (const k of t1) t('學 ' + k, !A.learnNode(c, k)); const e = A.learnNode(c, kid); t('學第 2 層', !e, e);
  const used = Object.keys(c.arts.sn).length, m0 = c.money;
  const others = t1.filter((k) => k !== par);
  // 第 2 層靠第 1 層的點數（門檻）和前置撐著
  t('前置不能退', typeof cmd(c, { a: 'unlearn', k: par }) === 'string' || (G[kid].req.length > 1));
  const e2 = cmd(c, { a: 'unlearn', k: kid }); t('葉子節點退得掉', !e2 && !c.arts.sn[kid], e2);
  t('只少一點', Object.keys(c.arts.sn).length === used - 1);
  t('花一點的重置費', m0 - c.money === AD.STYLE_RESET, m0 - c.money);
  t('退了之後前置也退得掉', !cmd(c, { a: 'unlearn', k: par }));
  t('沒學的不能退', typeof cmd(c, { a: 'unlearn', k: par }) === 'string');
  c.loc = { f: 3 }; t('地城裡不能退', typeof cmd(c, { a: 'unlearn', k: others[0] }) === 'string');
  c.loc = { town: true }; c.money = 0; t('沒錢不能退', typeof cmd(c, { a: 'unlearn', k: others[0] }) === 'string'); }
// 門檻：第 2 層需要第 1 層的點數
{ const c = mk(); for (const k of t1) A.learnNode(c, k); A.learnNode(c, kid);
  const need = AD.TIER_NEED[2]; const nonPar = t1.filter((k) => k !== par);
  const r = cmd(c, { a: 'unlearn', k: nonPar[0] });
  t('退掉後門檻不夠：不能退', (t1.length - 1 < need) ? typeof r === 'string' : !r, [r, t1.length, need]); }
// 組合技靠流派點數
{ const c = mk(); c.arts.sn = {}; const ca = Object.keys(AD.STYLES.guard.nodes).filter((k) => !G[k].br && G[k].t === 1).slice(0, AD.COMBO_NEED);
  const B = AD.STYLES.berserk.nodes, cb = Object.keys(B).filter((k) => !B[k].br && B[k].t === 1).slice(0, AD.COMBO_NEED);
  for (const k of [...ca, ...cb]) A.learnNode(c, k); const e = A.learnNode(c, 'x_gb'); t('學組合', !e, e);
  if (ca.length === AD.COMBO_NEED) t('組合靠的點不能退', typeof cmd(c, { a: 'unlearn', k: ca[0] }) === 'string');
  t('組合本身退得掉', !cmd(c, { a: 'unlearn', k: 'x_gb' })); }
console.log(`${pass} 通過，${fail} 失敗`);
