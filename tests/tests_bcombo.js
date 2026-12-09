'use strict';
// S4 分支組合技：資料、學習條件、效果、實戰
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_bcombo_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts'), D = require(ROOT + '/src/data');
const { BCOMBOS } = require(ROOT + '/src/branchcombos');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const L = Object.entries(BCOMBOS);
t('20 個分支組合', L.length === 20, L.length);
t('都在 COMBOS 和 NODE 裡', L.every(([k]) => AD.COMBOS[k] && AD.NODE[k] && AD.NODE[k].s === 'combo'));
const brOk = (sb) => { const [s, b] = sb.split(':'); const S = AD.STYLES[s]; return !!S && (+b === 0 ? !(S.brs || []).length || s === 'priest' : (S.brs || []).some((x) => x.k === +b)); };
t('分支都存在', L.every(([, x]) => Object.keys(x.bn).every(brOk)), L.filter(([, x]) => !Object.keys(x.bn).every(brOk)).map(([k]) => k));
t('分支來自不同流派', L.every(([, x]) => x.ss.length === Object.keys(x.bn).length));
t('兩分支 Lv3、三分支 Lv4', L.every(([k, x]) => AD.NODE[k].lv === (x.ss.length > 2 ? 4 : 3)));
t('不重複組合', new Set(L.map(([, x]) => Object.keys(x.bn).sort().join())).size === L.length);
t('說明代得進熟練度', L.every(([, x]) => !/\{/.test(AD.fmtD(x.d, .7))));
t('都有熟練度上限', L.every(([k]) => AD.MX[k] > 0 || AD.NODE[k].mx > 0));
t('目錄不送 fx', A.CATALOG.combos.y_hunt && A.CATALOG.combos.y_hunt.fx === undefined && A.CATALOG.combos.y_hunt.bn);
t('流派節點總數 ≥ 280', Object.keys(AD.NODE).length >= 280, Object.keys(AD.NODE).length);
const FULL = () => Object.fromEntries(Object.keys(AD.NODE).map((k) => [k, 1e7]));
const mk = (w = 'sword') => { const c = E.newChar('b' + Math.random(), 'bc', w); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true; c.lastSeen = Date.now(); c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.arts.nm = FULL(); return c; };
const SN = (c, ...ks) => { c.arts.sn = Object.fromEntries(ks.map((k) => [k, 1])); };
const brNodes = (sb, n) => { const [s, b] = sb.split(':'); return Object.entries(AD.STYLES[s].nodes).filter(([, x]) => (x.br || 0) === +b).sort((p, q) => p[1].t - q[1].t).slice(0, n).map(([k]) => k); };
// 學習條件
{ const c = mk(); c.lv = 3; c.tp = 99; SN(c, ...brNodes('berserk:2', 4), ...brNodes('ranger:2', 3));
  t('分支點數不夠學不了', !!A.learnNode(c, 'y_hunt'));
  SN(c, ...brNodes('berserk:2', 4), ...brNodes('ranger:2', 4)); c.tp = 99;
  const e = A.learnNode(c, 'y_hunt'); t('各 4 點學得了', !e && c.arts.sn.y_hunt, e);
  const c2 = mk(); c2.lv = 2; c2.tp = 99; SN(c2, ...brNodes('berserk:2', 4), ...brNodes('ranger:2', 4)); t('Lv2 學不了', !!A.learnNode(c2, 'y_hunt'));
  const c3 = mk(); c3.lv = 3; c3.tp = 99; SN(c3, ...brNodes('berserk:1', 4), ...brNodes('ranger:1', 4)); t('別條分支的點數不算', !!A.learnNode(c3, 'y_hunt')); }
{ const c = mk(); c.lv = 3; c.tp = 99; SN(c, ...brNodes('guard:2', 4), ...Object.keys(AD.STYLES.priest.nodes).filter((k) => AD.NODE[k].t <= 2).slice(0, 4)); t('祈禱師用本流算', !A.learnNode(c, 'y_holywall')); }
const mon = (c) => { const m = E.spawn(c, Object.keys(D.MON)[0]); m.hp = m.maxhp = 1e6; return m; };
// 效果
{ const c = mk(); SN(c, 'y_hunt'); const m = mon(c); t('圍獵：沒被控 ×1', H.mul('dealK', c, m, {}) === 1); m.st.stun = { t: 3 }; t('圍獵：暈眩 ×1.25', Math.abs(H.mul('dealK', c, m, {}) - 1.25) < 1e-9); }
{ const c = mk(); SN(c, 'y_marked'); const m = mon(c); t('獵影：暴擊 +25%', Math.abs(H.mul('dealK', c, m, { crit: true }) - 1.25) < 1e-9 && H.mul('dealK', c, m, { crit: false }) === 1); }
{ const c = mk(); SN(c, 'y_holywall'); mon(c); const p = E.stats(c); c.arts._brWave = 0; H.run('combatTick', c, p); t('聖盾：開戰護盾', c.arts.st.shield && c.arts.st.shield.v > 0); t('組合技有計次', (c.arts.cc || {}).y_holywall === 1); t('紀錄寫組合技', c.log.some((x) => /組合技・聖盾/.test(JSON.stringify(x)))); }
{ const c = mk(); SN(c, 'y_venomtrap'); const m = mon(c); m.trapped = 1; H.run('dealt', c, m, 10, { p: E.stats(c) }); t('毒阱：陷阱上的怪中毒', m.st.poison && m.st.poison.t > 0); const m2 = mon(c); H.run('dealt', c, m2, 10, { p: E.stats(c) }); t('毒阱：沒踩陷阱不中毒', !m2.st.poison); }
{ const c = mk(); SN(c, 'y_unbroken'); const p = E.stats(c); const m = mon(c); c.hp = p.maxhp; t('不屈：血多不減傷', H.mul('takenK', c, m, { p }) === 1); c.hp = p.maxhp * .2; t('不屈：瀕死減傷', H.mul('takenK', c, m, { p }) < 1); }
{ const c = mk(); SN(c, 'y_holyfire'); const m = mon(c); const p = E.stats(c); for (let i = 0; i < 8; i++) H.run('combatTick', c, p); t('聖火：每 3 秒打一下', m.hp < 1e6); }
// 實戰：每個組合都掛著打 10 分鐘
for (const w of ['sword', 'staff', 'dagger']) {
  const c = mk(w); SN(c, ...Object.keys(BCOMBOS));
  const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' };
  let err = null; try { for (let i = 0; i < 1200; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
  t(`實戰（${w}）10 分鐘沒有錯誤`, !err, err); t(`實戰（${w}）有打倒怪`, c.sess.kills > 0, c.sess.kills);
  t(`實戰（${w}）組合技有觸發`, Object.keys(c.arts.cc || {}).some((k) => BCOMBOS[k]), c.arts.cc);
}
console.log(`${pass} 通過，${fail} 失敗`);
