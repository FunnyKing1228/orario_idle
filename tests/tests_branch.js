'use strict';
// S2 流派分支：資料、門檻、效果引擎（branches.js）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_branch_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts'), D = require(ROOT + '/src/data');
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
  for (let i = 0; i < 10 && m.hp === 1e6; i++) { delete c.arts.st.gc_wrath; H.run('taken', c, m, 10, { blk: true, p }); } t('回擊：格擋後打回去（普攻可能被閃開，試幾次）', m.hp < 1e6, m.hp); t('怒擊：拿到加成', c.arts.st.gc_wrath && c.arts.st.gc_wrath.t > 0);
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
// Lv1 在 B3 偶爾一隻都沒打倒就被圍昏——正常戰況，重來最多 3 次
for (let k = 0; k < 3; k++) { const c = mk();
  SN(c, 'g_block', 'g_wall', 'gc_riposte', 'gc_read', 'gc_thorn', 'gc_wrath', 'gc_ks_iron', 'gc_cap', 'gp_rally', 'gp_oath', 'gp_endure', 'gp_stand', 'gp_ks_fort', 'gp_cap');
  const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' };
  let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
  const won = c.sess.kills > 0 || c.stoneN > 0;
  if (!err && !won && c.sess.faints > 0 && k < 2) continue;
  t('實戰 20 分鐘沒有錯誤', !err, err); t('有打倒怪', won, [c.sess.kills, c.sess.faints]); break; }
// S2 第二段：毒、擴散、全體、吸血、波及、對象狀態
{ const c = mk('dagger'); SN(c, 'ap_ks_viper', 'ap_needle'); const m = mon(c); const p = E.stats(c);
  t('毒針：沒中毒 ×1', H.mul('dealK', c, m, {}) === 1);
  H.run('dealt', c, m, 10, { basic: true, p }); t('蝮蛇：普攻一定中毒', m.st.poison && m.st.poison.d > 0, m.st);
  t('毒針：中毒 ×1.1', Math.abs(H.mul('dealK', c, m, {}) - 1.1) < 1e-9);
  const hp0 = m.hp; A.fightTick(c, p); t('毒會扣血', m.hp < hp0, [hp0, m.hp]); }
{ const c = mk('dagger'); SN(c, 'ap_spread'); const m1 = mon(c), m2 = mon(c), m3 = mon(c); m1.st = { poison: { t: 5, d: 1 } };
  c.mons = c.mons.filter((x) => x !== m1); H.run('kill', c, m1); t('擴散：其他的怪中毒', m2.st && m2.st.poison && m3.st && m3.st.poison); }
{ const c = mk('dagger'); SN(c, 'ap_spread'); const m1 = mon(c), m2 = mon(c); c.mons = c.mons.filter((x) => x !== m1); H.run('kill', c, m1); t('擴散：沒中毒的怪倒下不傳', !(m2.st && m2.st.poison)); }
{ const c = mk('dagger'); SN(c, 'ap_cap'); const L = [mon(c), mon(c)]; H.run('combatTick', c, E.stats(c)); H.run('combatTick', c, E.stats(c));
  t('毒霧：全體中毒＋受傷', L.every((m) => m.st && m.st.poison && m.hp < 1e6)); }
{ const c = mk('dagger'); SN(c, 'as_after'); const m = mon(c); for (let i = 0; i < 10 && m.hp >= 1e6; i++) { c.arts.cd = {}; H.run('evaded', c, m, E.stats(c)); } t('殘像：閃避後影子出刀（會被閃，最多試 10 次）', m.hp < 1e6); }
{ const c = mk('heavy'); SN(c, 'bs_leech'); const m = mon(c); const p = E.stats(c); c.hp = 10; H.run('dealt', c, m, 1000, { basic: true, p }); t('吸血：回 3%', Math.abs(c.hp - 40) < 1e-6, c.hp); }
{ const c = mk('heavy'); SN(c, 'br_shout'); const L = [mon(c), mon(c), mon(c)]; H.run('combatTick', c, E.stats(c)); t('戰吼：全體緩速', L.every((m) => m.st && m.st.slow)); }
{ const c = mk('heavy'); SN(c, 'br_crush'); const m = mon(c); t('碾壓：沒被控 ×1', H.mul('dealK', c, m, {}) === 1); m.st = { slow: { t: 3 } }; t('碾壓：緩速中 ×1.25', Math.abs(H.mul('dealK', c, m, {}) - 1.25) < 1e-9); }
{ const c = mk('heavy'); SN(c, 'br_ks_titan'); const m1 = mon(c), m2 = mon(c), m3 = mon(c); for (let i = 0; i < 10 && !(m2.hp < 1e6 && m3.hp < 1e6); i++) H.run('dealt', c, m1, 100, { basic: true, p: E.stats(c) }); t('巨人：餘勁波及其他的怪', m2.hp < 1e6 && m3.hp < 1e6 && m1.hp === 1e6); }
{ const c = mk('heavy'); SN(c, 'br_ks_warlord'); const m1 = mon(c), m2 = mon(c), m3 = mon(c); c.mons = c.mons.filter((x) => x !== m1); H.run('kill', c, m1); t('戰爭領主：殺一隻全體暈', m2.st && m2.st.stun && m3.st && m3.st.stun); }
// 實戰：刺客、狂戰士的分支
for (const [w, L] of [['dagger', ['a_slip', 'a_ambush', 'a_rend', 'a_shadow', 'a_exec', 'ap_coat', 'ap_needle', 'ap_spread', 'ap_ks_viper', 'ap_cap', 'as_after', 'as_twin', 'as_ghost', 'as_ks_army', 'as_cap']],
  ['heavy', ['b_thick', 'b_cleave', 'b_frenzy', 'b_lust', 'b_rage', 'bs_leech', 'bs_gorge', 'bs_second', 'bs_ks_vamp', 'bs_cap', 'br_shout', 'br_glare', 'br_rage2', 'br_terror', 'br_ks_titan', 'br_cap']]]) {
  // Lv1 在 B3 偶爾一隻都沒打倒就被圍昏（送回地面後就不會再下去）——那是正常的戰況，重來最多 3 次
  for (let k = 0; k < 3; k++) {
    const c = mk(w); SN(c, ...L); const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' };
    let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
    const won = c.sess.kills > 0 || Object.values(c.floorKills || {}).some((v) => v > 0);
    if (!err && !won && c.sess.faints > 0 && k < 2) continue;
    t(`實戰（${w}）20 分鐘沒有錯誤`, !err, err); t(`實戰（${w}）有打倒怪`, won, [c.sess.kills, c.floorKills, c.sess.faints]); break;
  }
}
// S2 第三段：魔法彈、連鎖、指定目標、燃燒
{ const c = mk('staff'); SN(c, 'cs_wisp'); const m = mon(c); for (let i = 0; i < 9; i++) H.run('combatTick', c, E.stats(c)); t('光靈：每 4 秒撞一下', m.hp < 1e6, m.hp); }
{ const c = mk('staff'); SN(c, 'ce_ks_cascade'); const m1 = mon(c), m2 = mon(c); H.run('dealt', c, m1, 50, { mag: true, p: E.stats(c) }); t('瀑流：魔法跳到另一隻', m2.hp < 1e6 && m1.hp === 1e6); }
{ const c = mk('staff'); SN(c, 'ce_ks_cascade'); const m1 = mon(c); H.run('dealt', c, m1, 50, { mag: false, p: E.stats(c) }); t('瀑流：物理不跳', m1.hp === 1e6); }
{ const c = mk('sword'); SN(c, 'be_flare'); const m = mon(c); H.run('dealt', c, m, 50, { weak: false, p: E.stats(c) }); t('閃焰：沒打中弱點不追擊', m.hp === 1e6);
  H.run('dealt', c, m, 50, { weak: true, p: E.stats(c) }); t('閃焰：打中弱點追擊', m.hp < 1e6); }
{ const c = mk('staff'); SN(c, 'ce_ks_focus'); const m = mon(c); t('單點：一隻 魔法 ×1.35', Math.abs(H.mul('dealK', c, m, { mag: true }) - 1.35) < 1e-9); t('單點：物理 ×1', H.mul('dealK', c, m, {}) === 1); }
{ const c = mk('sword'); SN(c, 'rt_snare2'); const m1 = mon(c), m2 = mon(c); H.run('combatTick', c, E.stats(c)); t('套索：開戰套住第一隻', m1.st && m1.st.stun && !(m2.st && m2.st.stun)); }
{ const c = mk('sword'); SN(c, 'rt_cap'); const L = [mon(c), mon(c), mon(c)]; H.run('combatTick', c, E.stats(c)); t('天羅地網：全體暈＋毒＋受傷', L.every((m) => m.st.stun && m.st.poison && m.hp < 1e6)); }
{ const c = mk('staff'); SN(c, 'cs_hound'); const m = mon(c); for (let i = 0; i < 11; i++) H.run('combatTick', c, E.stats(c)); t('炎犬：撲咬＋燃燒', m.hp < 1e6 && m.st && m.st.burn, m.st); }
{ const c = mk('sword'); SN(c, 'be_spark'); const m = mon(c); m.hp = 1; const p = E.stats(c); c.mons.forEach((x) => x !== m && (x.hp = 0));
  let k0 = c.sess.kills; for (let i = 0; i < 40 && c.mons.includes(m); i++) A.strike(c, p, m, 1, '測試', false, { basic: 1 }); t('打倒只結算一次（追擊不重複給獎勵）', c.sess.kills - k0 <= 1, c.sess.kills - k0); }
for (const [w, L] of [['sword', ['s_infuse', 's_quick', 's_flow', 's_edge', 's_echo', 'be_spark', 'be_conduct', 'be_flare', 'be_ks_brand', 'be_cap', 'bw_wave', 'bw_reach', 'bw_cross', 'bw_ks_sky', 'bw_cap']],
  ['staff', ['c_focus', 'c_short', 'c_well', 'c_ultra', 'c_crit', 'cs_wisp', 'cs_hound', 'cs_flock', 'cs_ks_lord', 'cs_cap', 'ce_chain', 'ce_res', 'ce_fork', 'ce_ks_cascade', 'ce_cap']],
  ['spear', ['r_scout', 'r_trap', 'r_herb', 'r_eye', 'r_pin', 'rb_knife', 'rb_volley2', 'rb_rain', 'rb_ks_storm', 'rb_cap', 'rt_spike', 'rt_mine', 'rt_snare2', 'rt_ks_field', 'rt_cap']]]) {
  // Lv1 在 B3 偶爾一隻都沒打倒就被圍昏（送回地面後就不會再下去）——那是正常的戰況，重來最多 3 次
  for (let k = 0; k < 3; k++) {
    const c = mk(w); SN(c, ...L); const world = { chars: { [c.id]: c } }; E.goDungeon(c, 3, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' };
    let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
    const won = c.sess.kills > 0 || Object.values(c.floorKills || {}).some((v) => v > 0);
    if (!err && !won && c.sess.faints > 0 && k < 2) continue;
    t(`實戰（${w}）20 分鐘沒有錯誤`, !err, err); t(`實戰（${w}）有打倒怪`, won, [c.sess.kills, c.floorKills, c.sess.faints]); break;
  }
}
// 機率說明跟熟練度連動：fx.ch 對應的 % 要用 {N}%，I 階才會顯示比較低
{
  let miss = 0;
  for (const [k, N] of Object.entries(AD.NODE)) {
    if (!N.br || !N.fx) continue;
    for (const f of N.fx) {
      if (f.ch == null) continue;
      const pct = Math.round(f.ch * 100);
      if (!new RegExp('\\{' + pct + '\\}%').test(N.d)) { miss++; console.log('MISS ch fmt', k, N.d); }
    }
  }
  t('分支機率說明都用 {N}%', miss === 0, miss);
  t('火花 I 顯示較低機率', /10%/.test(AD.fmtD(AD.NODE.be_spark.d, .4)) && /25%/.test(AD.fmtD(AD.NODE.be_spark.d, 1)));
}
console.log(`branch: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
