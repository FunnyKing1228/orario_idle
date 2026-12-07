'use strict';
// S2 流派分支：資料、門檻、效果引擎（branches.js）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_branch_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), AD = require(ROOT + '/artsdata'), A = require(ROOT + '/arts'), D = require(ROOT + '/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const KEYS = new Set(['atkPct', 'magPct', 'defPct', 'hpPct', 'block', 'evade', 'crit', 'critDmg', 'speedPct', 'mpPct', 'potionHeal', 'regenPct', 'armorPen', 'aoeDmg']);
const ON = new Set(['taken', 'dealt', 'evaded', 'kill', 'wave', 'tick']);
// 資料
for (const [s, S] of Object.entries(AD.STYLES)) for (const b of S.brs || []) {
  const L = Object.entries(S.nodes).filter(([, n]) => n.br === b.k);
  t(`${S.n}・${b.n}：13 個節點`, L.length === 13, L.length);
  t(`${S.n}・${b.n}：層 3/4/3/2/1`, [1, 2, 3, 4, 5].map((x) => L.filter(([, n]) => n.t === x).length).join() === '3,4,3,2,1');
  t(`${S.n}・${b.n}：前置都在同一條分支`, L.every(([, n]) => (n.req || []).every((r) => S.nodes[r] && S.nodes[r].br === b.k)));
  t(`${S.n}・${b.n}：都有效果`, L.every(([, n]) => (n.fx || []).length > 0), L.filter(([, n]) => !(n.fx || []).length).map(([k]) => k));
  t(`${S.n}・${b.n}：效果格式`, L.every(([, n]) => n.fx.every((f) => (f.p ? KEYS.has(f.p) : f.deal != null || f.take != null || ON.has(f.on)))), L.flatMap(([k, n]) => n.fx.filter((f) => !(f.p ? KEYS.has(f.p) : f.deal != null || f.take != null || ON.has(f.on))).map(() => k)));
  t(`${S.n}・${b.n}：說明代得進熟練度`, L.every(([, n]) => !/\{/.test(AD.fmtD(n.d, .7))));
  t(`${S.n}・${b.n}：門檻比本流深`, L.every(([k, n]) => AD.NODE[k].tneed === AD.TIER_NEED_BR[n.t] && AD.NODE[k].lv === AD.TIER_LV_BR[n.t]));
}
const FULL = () => Object.fromEntries(Object.keys(AD.NODE).map((k) => [k, 1e9]));
const mk = (w = 'sword') => { const c = E.newChar('b' + Math.random(), 'br', w); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true; c.lastSeen = Date.now(); c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.arts.nm = FULL(); return c; };
const SN = (c, ...ks) => { c.arts.sn = Object.fromEntries(ks.map((k) => [k, 1])); };
const mon = (c) => { const m = E.spawn(c, Object.keys(D.MON)[0]); m.hp = m.maxhp = 1e6; return m; };
// 門檻：分支第 1 層要 Lv.2、流派 5 點
{ const c = mk(); c.tp = 99; SN(c);
  t('Lv.1 學不到分支', typeof A.learnNode(c, 'gc_read') === 'string');
  c.lv = 2; t('Lv.2 但流派 0 點也學不到', typeof A.learnNode(c, 'gc_read') === 'string');
  for (const k of ['g_block', 'g_wall', 'g_brace', 'g_bash', 'g_auto']) t('本流 ' + k, A.learnNode(c, k) === null);
  t('流派 5 點：分支第 1 層打開', A.learnNode(c, 'gc_read') === null);
  t('分支第 2 層要 7 點', typeof A.learnNode(c, 'gc_parry') === 'string');
  A.learnNode(c, 'g_vigor'); t('7 點後可以學', A.learnNode(c, 'gc_parry') === null); }
// 常駐加成
{ const c = mk(); const d0 = E.stats(c).def; SN(c, 'gc_steel'); t('鋼筋：防禦變高', E.stats(c).def > d0 * 1.03, [d0, E.stats(c).def]);
  const h0 = (SN(c), E.stats(c).maxhp); SN(c, 'gp_watch'); t('看顧：HP +8%', E.stats(c).maxhp >= Math.round(h0 * 1.07), [h0, E.stats(c).maxhp]); }
// 受傷時的效果：荊棘彈回、磐石減傷
{ const c = mk(); SN(c, 'gc_thorn'); const m = mon(c); const p = E.stats(c); c.hp = p.maxhp;
  H.run('taken', c, m, 100, { blk: false, mag: false, p }); t('荊棘：彈回 15%', m.hp === 1e6 - 15, m.hp);
  H.run('taken', c, m, 100, { blk: false, mag: true, p }); t('荊棘：魔法不彈', m.hp === 1e6 - 15); }
{ const c = mk(); SN(c, 'gc_bulwark'); const m = mon(c); c.arts.st.guard = { t: 5 };
  t('磐石：姿態中 ×0.85', Math.abs(H.mul('takenK', c, m, { p: E.stats(c) }) - .85) < 1e-9); delete c.arts.st.guard; t('沒擺姿態 ×1', H.mul('takenK', c, m, { p: E.stats(c) }) === 1); }
// 格擋：回擊、怒擊
{ const c = mk(); SN(c, 'gc_riposte', 'gc_wrath'); const m = mon(c); const p = E.stats(c);
  H.run('taken', c, m, 10, { blk: true, p }); t('回擊：格擋後打回去', m.hp < 1e6, m.hp); t('怒擊：拿到加成', c.arts.st.gc_wrath && c.arts.st.gc_wrath.t > 0);
  t('怒擊：下一下 +40%', Math.abs(H.mul('dealK', c, m, {}) - 1.4) < 1e-9); t('怒擊：用掉了', H.mul('dealK', c, m, {}) === 1); }
// 決鬥者
{ const c = mk(); SN(c, 'gc_ks_duel'); const m = mon(c); t('決鬥者：一隻 ×1.3', Math.abs(H.mul('dealK', c, m, {}) - 1.3) < 1e-9);
  mon(c); mon(c); t('決鬥者：三隻受傷 ×1.15', Math.abs(H.mul('takenK', c, m, { p: E.stats(c) }) - 1.15) < 1e-9); }
// 新的一波：鼓舞
{ const c = mk(); SN(c, 'gp_rally'); mon(c); c.atb = 0; H.run('combatTick', c, E.stats(c)); t('鼓舞：開戰行動條 +10%', Math.abs(c.atb - .1) < 1e-9, c.atb);
  c.atb = 0; H.run('combatTick', c, E.stats(c)); t('同一波不重複', c.atb === 0); }
// 守護神：殘血全隊回復，有冷卻
{ const c = mk(); SN(c, 'gp_cap'); mon(c); const p = E.stats(c); c.hp = p.maxhp * .2; H.run('combatTick', c, p); H.run('combatTick', c, p);
  t('守護神：殘血回 25%', c.hp > p.maxhp * .4, c.hp / p.maxhp); t('守護神：護盾', c.arts.st.shield && c.arts.st.shield.v > 0);
  c.hp = p.maxhp * .2; H.run('combatTick', c, p); H.run('combatTick', c, p); t('守護神：有冷卻', c.hp < p.maxhp * .25); }
// 沒點分支：鉤子不改任何東西
{ const c = mk(); SN(c, 'g_block'); const m = mon(c); t('沒點分支：dealK 1', H.mul('dealK', c, m, {}) === 1); t('沒點分支：takenK 1', H.mul('takenK', c, m, { p: E.stats(c) }) === 1); }
// 實戰：兩條分支都點一些，打 20 分鐘
{ const c = mk(); c.eq.shield = Object.values(D.GEAR).filter((g) => g.slot === 'shield')[0] ? require(ROOT + '/items').fromGear ? null : null : null;
  SN(c, 'g_block', 'g_wall', 'gc_riposte', 'gc_read', 'gc_thorn', 'gc_wrath', 'gc_ks_iron', 'gc_cap', 'gp_rally', 'gp_oath', 'gp_endure', 'gp_stand', 'gp_ks_fort', 'gp_cap');
  const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' };
  let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
  t('實戰 20 分鐘沒有錯誤', !err, err); t('有打倒怪', c.sess.kills > 0 || c.stoneN > 0, c.sess.kills); }
console.log(`branch: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
