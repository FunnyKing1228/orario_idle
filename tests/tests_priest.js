'use strict';
// S1 祈禱師（支援流派）：治癒／加護／聖域
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_priest_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const P = AD.STYLES.priest;
t('有祈禱師流派、13 個節點', P && Object.keys(P.nodes).length === 13);
t('三欄都有、兩個關鍵、一個頂點', ['a', 'c', 'b'].every((x) => Object.values(P.nodes).some((n) => n.col === x)) && Object.values(P.nodes).filter((n) => n.ks).length === 2 && Object.values(P.nodes).filter((n) => n.cap).length === 1);
t('前置都存在', Object.values(P.nodes).every((n) => (n.req || []).every((k) => P.nodes[k])));
t('說明都能代入熟練度', Object.values(P.nodes).every((n) => !/\{/.test(AD.fmtD(n.d, .55))));
const FULL = () => Object.fromEntries(Object.keys(P.nodes).map((k) => [k, 1e7]));
const mk = () => { const c = E.newChar('p' + Math.random(), 'pr', 'staff'); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.arts.nm = FULL(); return c; };
const SN = (c, ...ks) => { c.arts.sn = Object.fromEntries(ks.map((k) => [k, 1])); };
const tick = (c, n = 1) => { for (let i = 0; i < n; i++) { const p = E.stats(c); H.run('combatTick', c, p); for (const k of Object.keys(c.arts.cd)) { c.arts.cd[k] -= .5; if (c.arts.cd[k] <= 0) delete c.arts.cd[k]; } } };
// 祈癒
{ const c = mk(); SN(c, 'p_mend'); E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); const mx = E.stats(c).maxhp;
  c.hp = mx * .5; tick(c); t('祈癒：HP 低於 60% 會補', c.hp > mx * .6, [c.hp, mx]);
  const h = c.hp = mx * .3; tick(c); t('祈癒有冷卻', c.hp === h);
  tick(c, 16); t('冷卻過了再補', c.hp > h);
  c.hp = mx * .9; c.arts.cd = {}; const h2 = c.hp; tick(c); t('HP 夠就不補', c.hp === h2); }
// 淨化
{ const c = mk(); SN(c, 'p_mend', 'p_purge'); E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); c.hp = 10; c.arts.st.burn = { t: 5, d: 3 }; c.arts.st.poison = { t: 5, d: 3 }; tick(c);
  t('淨化：解掉兩種異常', !c.arts.st.burn && !c.arts.st.poison, Object.keys(c.arts.st)); }
// 迅捷祈禱＋聖歌
{ const c = mk(); SN(c, 'p_haste', 'p_bless', 'p_choir'); E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); c.atb = 0; const mx = E.stats(c).maxhp; c.hp = mx * .5; tick(c);
  t('迅捷祈禱：行動條 +25%', c.atb >= .25, c.atb); t('聖歌：回血', c.hp > mx * .5); }
// 聖域＋審判
{ const c = mk(); SN(c, 'p_sanct', 'p_ward', 'p_judg'); const m = E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); m.hp = m.maxhp = 1e6; const mx = E.stats(c).maxhp; c.hp = mx * .5;
  tick(c, 4); t('聖域：每秒回血', c.hp > mx * .5 && c.hp < mx * .55, c.hp / mx); t('光之帳：開戰護盾', c.arts.st.shield && c.arts.st.shield.v > 0); t('審判：怪物被灼燒', m.hp < 1e6); }
// 祝福加攻擊、聖者扣攻擊
{ const c = mk(); const p0 = E.stats(c).atk; SN(c, 'p_bless'); E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); t('祝福：戰鬥中攻擊 +10%', E.stats(c).atk / p0 > 1.07, E.stats(c).atk / p0);
  c.mons = []; t('祝福：沒在打不加', Math.abs(E.stats(c).atk / p0 - 1) < .01);
  SN(c, 'p_ks_saint'); t('聖者：攻擊變低', E.stats(c).atk / p0 < .87, E.stats(c).atk / p0); }
// 神蹟、一個人的復甦
{ const c = mk(); SN(c, 'p_cap', 'p_revive'); const p = E.stats(c); c.hp = 0;
  const PR = require(ROOT + '/src/priest');
  t('神蹟：倒下前回滿', PR.saveFromDeath(c, p) && c.hp >= p.maxhp * .99);
  c.hp = 0; t('神蹟每趟一次，接著是復甦', PR.saveFromDeath(c, p) && c.hp > 0 && c.hp <= p.maxhp * .21);
  c.hp = 0; t('復甦有冷卻', !PR.saveFromDeath(c, p)); }
// 學得到：Lv1、0 點就能點第一層
{ const c = mk(); c.arts.sn = {}; c.tp = 99; const r = A.learnNode(c, 'p_mend'); t('第一層學得到', A.has(c, 'p_mend'), r); }
// 實戰：全部點滿（取一個關鍵），跟兩個隊友在 B3 打 20 分鐘不出錯
{ const c = mk(); c.online = true; c.lastSeen = Date.now(); SN(c, ...Object.keys(P.nodes).filter((k) => k !== 'p_ks_crus'));
  const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true;
  let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
  t('實戰 20 分鐘沒有錯誤', !err, err);
  const L = c.log.map((l) => l.s).join('\n');
  t('實戰：祈禱、聖域有發動', /祈禱/.test(L) && (c.arts.nm.p_sanct || 0) > 1e7, (c.arts.nm.p_sanct || 0) - 1e7); }
console.log(`priest: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
