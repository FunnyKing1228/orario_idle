// 模擬器：用真的引擎讓機器人一直掛，量收入、擊殺、倒下、成長。
// node sim.js --hours 3 --weapon dagger --runs 3
// 加 --preset 1 可量玩家的預設清單，不讓機器人每趟自行安排戰術。
'use strict';
process.env.ORARIO_SIM = '1'; // rival.js：sim 裡宿敵預設不出現
if (process.argv.includes('--rival')) process.env.ORARIO_RIVAL = '1';
const E = require('./src/engine');
const D = require('./src/data');
const AD = require('./src/artsdata');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const HOURS = Number(arg('hours', 3)), RUNS = Number(arg('runs', 3));
const WEAPONS = arg('weapon', 'dagger,sword,heavy,spear').split(',');
const POT_STOCK = Number(arg('pots', 8));
const GEAR = arg('gear', '1') === '1';
const MAGIC = arg('magic', '1') === '1';
const DBG = Number(arg('dbg', 0));
const SIZE = arg('size', '0') === '1'; const wTop = () => { const W = require('./src/world').W || {}; return Object.entries(W).map(([k, v]) => [k, (JSON.stringify(v) || '').length]).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, n]) => `${k}:${n}`).join(' '); }; // --size 1：每小時印存檔大小和最大的欄位
const SCAN = arg('scan', '0') === '1', BADTXT = /undefined|NaN|null|\[object|Infinity/, SCANHIT = new Map(); // --scan 1：抓紀錄裡壞掉的字串
process.on('exit', () => { if (SCAN) { console.log(`SCAN ${SCANHIT.size} 種壞字串`); for (const v of SCANHIT.values()) console.log('  ' + v); } });
const CASTER = arg('caster', '0') === '1';
// --nolv 1：拿掉流派節點的等級門檻（只用來量熟練度的累積速度）
if (arg('nolv', '0') === '1') for (const N of Object.values(AD.NODE)) N.lv = 1;
const PARTY = Math.max(0, Math.min(3, Number(arg('party', 0)))); // 組隊：給機器人 N 位假隊友（sim 沒有 W 的名單）
const PY = require('./src/party'), PD = require('./src/partydata'), FN = require('./src/fun');
// 假隊友：等級／能力總和跟機器人同一套（無 85% 減額）；戰鬥再走 engine.stats，與真人同規
const ST_W = { sword: { str: .46, end: .24, dex: .22, agi: .06, mag: .02 }, spear: { str: .36, end: .16, dex: .34, agi: .12, mag: .02 }, mage: { str: .06, end: .2, dex: .22, agi: .08, mag: .44 } };
function fakeRoster(c) {
  const tot = E.STAT_KEYS.reduce((a, k) => a + FN.stOf(c, k), 0);
  const q = 1 + .12 * Math.max(0, (c.lv || 1) - 1);
  return PD.SIM_ALLIES.slice(0, PARTY).map((x) => ({ ...x, lv: c.lv, fam: '模擬眷族', gq: q, st: Object.fromEntries(Object.entries(ST_W[x.wt]).map(([k, w]) => [k, Math.round(tot * w)])) }));
} // 法師機器人：買魔導書、點詠唱者、魔法優先 // 倒下時印最後幾行紀錄 // 錢夠就買便宜的魔導書（火花）
// 系統 B：每種武器挑一個流派，照順序點
const STYLE_PLAN = {
  dagger: ['a_slip', 'a_rend', 'a_exec', 'a_ambush', 'a_shadow', 'a_mark', 'a_chain', 'a_venom', 'a_vanish', 'a_ks_dance', 'a_cap'],
  sword:  ['g_block', 'g_brace', 'g_auto', 'g_vigor', 'g_wall', 'g_last', 'g_grudge', 'g_bash', 'g_stagger', 'g_ks_fort', 'g_cap'],
  heavy:  ['b_thick', 'b_frenzy', 'b_lust', 'b_cleave', 'b_rage', 'b_charge', 'b_storm', 'b_numb', 'b_undying', 'b_ks_mad', 'b_cap'],
  spear:  ['r_herb', 'r_trap', 'r_pin', 'r_eye', 'r_kite', 'r_tempo', 'r_prey', 'r_hunt', 'r_scout', 'r_ks_volley', 'r_cap'],
  bow:    ['r_herb', 'r_trap', 'r_pin', 'r_eye', 'r_kite', 'r_tempo', 'r_prey', 'r_hunt', 'r_scout', 'r_ks_volley', 'r_cap'], // 弓：遊俠
  fist:   ['b_thick', 'b_frenzy', 'b_lust', 'b_cleave', 'b_rage', 'b_charge', 'b_storm', 'b_numb', 'b_undying', 'b_ks_mad', 'b_cap'], // 拳：狂戰士
  staff:  ['c_focus', 'c_short', 'c_parallel', 'c_amp', 'c_well', 'c_over', 'c_chain', 'c_crit', 'c_ward', 'c_ks_free', 'c_cap'], // 法杖（R1）：詠唱流派
};
// --build 名字：比較兇的組合（看紅線用）。--tp N：多給 N 點（模擬任務做得比機器人多的玩家）
const BUILDS = {
  dance:  ['a_ambush', 'a_slip', 'a_feint', 'a_shadow', 'a_chain', 'a_vanish', 'a_ks_dance', 'a_rend', 'a_cap', 'a_venom', 'a_mark'],
  toxin:  ['a_rend', 'a_ambush', 'a_venom', 'a_exec', 'a_mark', 'a_chain', 'a_ks_toxin', 'a_slip', 'a_cap', 'a_shadow', 'a_vanish'],
  volley: ['r_trap', 'r_scout', 'r_snare', 'r_eye', 'r_prey', 'r_tempo', 'r_ks_volley', 'r_herb', 'r_cap', 'r_kite', 'r_hunt'],
  snipe:  ['r_trap', 'r_scout', 'r_pin', 'r_eye', 'r_prey', 'r_tempo', 'r_ks_snipe', 'r_herb', 'r_cap', 'r_kite', 'r_hunt'],
  thirst: ['b_thick', 'b_frenzy', 'b_lust', 'b_rage', 'b_undying', 'b_numb', 'b_ks_thirst', 'b_cleave', 'b_cap', 'b_charge', 'b_storm'],
  mad:    ['b_thick', 'b_frenzy', 'b_cleave', 'b_rage', 'b_charge', 'b_storm', 'b_ks_mad', 'b_lust', 'b_cap', 'b_numb', 'b_undying'],
  fort:   ['g_wall', 'g_brace', 'g_block', 'g_vigor', 'g_auto', 'g_stagger', 'g_ks_fort', 'g_bash', 'g_cap', 'g_grudge', 'g_last'],
  venge:  ['g_wall', 'g_brace', 'g_block', 'g_vigor', 'g_bash', 'g_grudge', 'g_ks_venge', 'g_auto', 'g_cap', 'g_stagger', 'g_last'],
  hunter: ['r_trap', 'r_snare', 'a_ambush', 'a_slip', 'a_rend', 'r_scout', 'x_ar', 'a_feint', 'a_chain', 'r_eye', 'a_shadow', 'r_tempo'],
  shield: ['g_wall', 'g_block', 'g_brace', 'b_thick', 'b_frenzy', 'b_cleave', 'x_gb', 'g_vigor', 'b_lust', 'g_bash', 'b_rage', 'g_grudge'],
};
const AOE = { sword: 's_whirl', heavy: 'h_quake', spear: 'p_sweep', bow: 'o_rain', fist: 'f_flurry' };
// 機器人的戰術清單：喝藥、撤退、打斷蓄力、（治療魔法）、範圍、最強的武技／魔法、普攻
function botGam(c) {
  const t = c.wt, a = c.arts, n = E.H.api && require('./src/arts').slots(c);
  const got = AD.ART_ORDER[t].filter((k) => (a.mastery[t] || 0) >= AD.ARTS[k].m);
  const intArt = got.find((k) => AD.ARTS[k].int);
  const L = [{ c: 'hpLt', x: 30, a: 'flee' }];
  if (a.spells.includes('heal')) L.splice(0, 0, { c: 'hpLt', x: 55, a: 'spell:heal' });
  L.push(intArt ? { c: 'tgCharge', a: 'art:' + intArt } : { c: 'tgCharge', a: 'guard' });
  const aoe = AOE[t] && got.includes(AOE[t]) && AOE[t] !== intArt ? AOE[t] : null;
  // 攻擊魔法：魔法攻擊比普攻弱太多就不用（像玩家看傷害數字決定）
  const p = E.stats(c);
  for (const k of a.spells) if (k !== 'heal' && ['hit', 'aoe'].includes(AD.SPELLS[k].t) && CASTER) L.splice(CASTER ? 3 : L.length, 0, { c: 'mpGt', x: 25, a: 'spell:' + k });
  for (const k of a.spells) if (!CASTER && k !== 'heal' && ['hit', 'aoe'].includes(AD.SPELLS[k].t) && p.matk * AD.SPELLS[k].k * (AD.SPELLS[k].t === 'aoe' ? 2 : 1) >= p.atk * (1 + AD.SPELLS[k].ch / 2.5) * .8)
    L.push({ c: 'mpGt', x: 40, a: 'spell:' + k });
  if (aoe) L.push({ c: 'foes', x: 2, a: 'art:' + aoe });
  for (const k of [...got].reverse()) if (k !== intArt && k !== aoe && !['s_stance', 'p_brace', 'h_wall', 'd_blur'].includes(k)) L.push({ c: 'always', a: 'art:' + k });
  if (intArt) L.push({ c: 'always', a: 'art:' + intArt });
  L.push({ c: 'always', a: 'attack' });
  // 前面幾格最重要：格數不夠時保留喝藥、撤退、打斷，再來是傷害
  const err = E.command(c, { a: 'gam', list: L.slice(0, Math.max(n, 4)) });
  if (err) throw new Error(err);
}

const score = (p) => Math.sqrt(p.atk * (1 + p.crit * p.critDmg) * p.spd / p.gap * (1 + p.aoe * .3)) * Math.sqrt(p.maxhp * (1 + p.def * .15) / (1 - p.ev) / (1 - p.dr) / (1 - p.block * .7));
// --humans N：N 個機器人組成真人隊伍（第一個是隊長），每個人都印一行（看每個人的成長有沒有比單人快）
const HUMANS = Math.max(1, Math.min(4, Number(arg('humans', 1))));
function run(weapon, seed) {
  let s = seed;
  E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
  if (PARTY) PY.setRoster(fakeRoster);
  let t = 0;
  PY.setClock(() => t);
  PY.CO()._reset();
  const world = { chars: {} };
  const bots = [];
  for (let i = 0; i < HUMANS; i++) bots.push(mkBot(i, weapon, world, () => t, bots));
  if (HUMANS > 1) { const L0 = bots[0].c; for (const b of bots.slice(1)) { let e = E.command(L0, { a: 'c_inv', n: b.c.name }); if (!e) e = E.command(b.c, { a: 'c_acc', g: L0.coop.g }); if (e) throw new Error(e); } }
  for (const b of [...bots].reverse()) b.restock();
  while (t < HOURS * 3600) {
    t += E.TICK;
    const fl = DBG ? bots.map((b) => [b.c.faintN || 0, b.c.loc && b.c.loc.f, E.stats(b.c).maxhp, b.c.potions, Math.round((b.c.arts && b.c.arts.mp) || 0) + '/' + E.stats(b.c).maxmp, (b.c.mons || []).length]) : null;
    E.tick(world, 0);
    if (DBG) bots.forEach((b, i) => { const c = b.c; if ((c.faintN || 0) > fl[i][0]) console.log(`FAINT ${c.wt} ${(t / 3600).toFixed(2)}h B${fl[i][1]} 最大HP${fl[i][2]} 剩藥${fl[i][3]} 精神力${fl[i][4]} 身邊${fl[i][5]}隻\n  ` + c.log.slice(-DBG).map((l) => l.s).join('\n  ')); }); // --dbg N：倒下時印最後 N 行
    for (const b of [...bots].reverse()) b.step(t);
    if (SIZE && t % 3600 < E.TICK) for (const b of bots) { const top = Object.entries(b.c).map(([k, v]) => [k, (JSON.stringify(v) || '').length]).sort((x, y) => y[1] - x[1]).slice(0, 8); if (arg('sizek', '')) { const [o, k] = arg('sizek').split('.'); const src = o === 'W' ? (require('./src/world').W || {})[k] : b.c[k]; if (src && typeof src === 'object') console.log(`SIZEK ${(t / 3600).toFixed(0)}h ${arg('sizek')} ` + Object.entries(src).map(([kk, v]) => [kk, (JSON.stringify(v) || '').length]).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([kk, n]) => `${kk}:${n}`).join(' ')); } console.log(`SIZE ${b.c.wt} ${(t / 3600).toFixed(0)}h 角色 ${JSON.stringify(b.c).length}B  ` + top.map(([k, n]) => `${k}:${n}`).join(' ') + (world ? `  世界 ${JSON.stringify(require('./src/world').W || {}).length}B ${wTop()}` : '')); }
    if (SCAN && t % 3600 < E.TICK) for (const b of bots) { const seen = new Set(); const walk = (o, path, d) => { if (d > 8 || o == null) return; if (typeof o === 'number') { if (!isFinite(o)) SCANHIT.set('view:' + path.replace(/\.\d+/g, '.#'), `${b.c.wt} ${(t / 3600).toFixed(0)}h view ${path} = ${o}`); return; } if (typeof o === 'string') { if (BADTXT.test(o)) SCANHIT.set('viewS:' + path.replace(/\.\d+/g, '.#'), `${b.c.wt} ${(t / 3600).toFixed(0)}h view ${path} = ${o.slice(0, 80)}`); return; } if (typeof o !== 'object' || seen.has(o)) return; seen.add(o); for (const [k, v] of Object.entries(o)) walk(v, path + '.' + k, d + 1); }; try { walk(E.view(b.c), 'v', 0); walk(require('./src/world')._pvp.heavyView(b.c), 'wh', 0); } catch (e) { SCANHIT.set('viewErr', `${b.c.wt} view 例外 ${e.message}`); } }
    if (SCAN) for (const b of bots) { const L = b.c.log, from = b._scanI || 0; for (const l of L) if (l.i > from && BADTXT.test(l.s)) SCANHIT.set(l.s.replace(/\d+/g, '#'), `${b.c.wt} ${(t / 3600).toFixed(2)}h ${l.s}`); b._scanI = L.length ? L[L.length - 1].i : from; }
  }
  return bots.map((b) => b.out());
}
function mkBot(idx, weapon, world, now, bots) {
  const id = idx ? 'bot' + (idx + 1) : 'bot';
  const c = E.newChar(id, id, weapon);
  if (process.env.RACE) c.race = process.env.RACE; // W2 種族 sim
  world.chars[id] = c;
  const lead = () => !c.coop || PY.CO().grp(c) && String(PY.CO().grp(c).lead) === String(c.id);
  const leadC = () => { const g = PY.CO().grp(c); return g ? world.chars[g.lead] : c; };
  if (arg('mino', 'flee') === 'fight') c.tactic.mino = 'fight';
  const lvAt = {};
  c.tp = (c.tp || 0) + Number(arg('tp', 0));
  c.log = []; c.online = true;
  let downs = 0;
  let t = 0; const T = () => (t = now());
  let trips = 0, hourMark = 3600, earned = 0, lastEarned = 0, lastKills = 0;
  const rows = [];
  // 機器人像一般玩家：這趟倒下就退一級（危險→安全→上一層），順利又有剩藥就往下一級
  const ladder = () => { const L = [], mf = Math.min(...bots.filter((o) => !c.coop || o.c.coop).map((o) => o.c.maxFloor)); for (let f = 1; f <= mf; f++) for (const a of D.FLOORS[f].areas) if (a.t !== 'den') L.push([f, a.k]); return L; };
  let step = 0, lastFaints = 0;
  const plan = () => {
    const L = ladder(), fainted = (c.faintN || 0) > lastFaints;
    lastFaints = c.faintN || 0;
    if (fainted) step = Math.max(0, step - 1);
    else if (trips && c.potions >= POT_STOCK / 2) step = Math.min(L.length - 1, step + 1);
    step = Math.min(step, L.length - 1);
    return L[step];
  };
  const restock = (noGo) => {
    T();
    while (!E.claimQuest(c));
    const m0 = c.money; E.sellAll(c, 'all'); earned += c.money - m0; E.updateFalna(c);
    if (c.devPick) E.pickDev(c, ['hunter', 'abnorm', 'swift', 'heal', 'luck'].find((k) => !c.dev.includes(k)));
    if (!lvAt[c.lv]) lvAt[c.lv] = (t / 3600).toFixed(1);
    while (!E.claimQuest(c));
    for (const k of arg('nodes', '') ? arg('nodes').split(',') : arg('build', '') ? BUILDS[arg('build')] : CASTER ? ['c_focus', 'c_short', 'c_parallel', 'c_amp', 'c_well', 'c_over', 'c_chain', 'c_crit', 'c_ward', 'c_ks_free', 'c_cap'] : STYLE_PLAN[arg('style', c.wt)]) E.learnTalent(c, k);
    if (CASTER || c.wt === 'staff') for (const k of ['spark', 'lance', 'blaze']) if (!c.arts.spells.includes(k) && c.arts.spells.length < 3 && c.money > AD.SPELLS[k].grim + 2000) E.command(c, { a: 'grim', k });
    if (MAGIC && !c.arts.spells.includes('spark') && c.arts.spells.length < 3 && c.money > 12000) E.command(c, { a: 'grim', k: 'spark' });
    if (arg('preset', '0') !== '1') botGam(c);
    if (PARTY) { const e = E.command(c, { a: 'p_set', ids: PD.SIM_ALLIES.slice(0, PARTY).map((x) => x.id).filter((id) => !(c.party.down[id] > t)) }); if (e) throw new Error(e); }
    // 像玩家一樣換裝：撿到的裝備比身上好就換，剩下的賣掉；錢夠（留 1000 買藥）就買商店的同類型武器和基本防具
    if (GEAR) {
      for (const [k, g] of Object.entries(D.GEAR)) if (g.src === 'shop' && (g.slot !== 'weapon' || g.sub === c.wt) && c.money - g.cost > 1000 && !(g.slot === 'shield' && c.wt === 'heavy')) {
        const cur = c.eq[g.slot]; if (cur && cur.cost >= g.cost) continue;
        if (!E.buyGear(c, k)) bestGear();
      }
      bestGear(); dualGear();
      E.sellJunk(c, ['plain', 'fine', 'rare', 'set', 'violet', 'named', 'myth'], null, true);
    }
    const need = Math.max(0, POT_STOCK - c.potions);
    if (need) E.buyPotions(c, Math.min(need, Math.floor(c.money / D.POTION.cost)) || 1);
    if (noGo || !lead()) { trips++; return; } // 隊員：等隊長帶（一起出發）
    const [f, z] = plan(); let e = c.coop ? E.command(c, { a: 'go', f, zone: z }) : E.goDungeon(c, f, z);
    // 歌利亞重生擋住 B18 時退回上一層（專家評測三：30h 以上的 sim 會撞到）
    if (e && !c.coop && f > 1) { const ff = f - 1; e = E.goDungeon(c, ff, D.FLOORS[ff].areas[0].k); }
    if (e) throw new Error(e); trips++;
  };
  // --dual 1：短刀／劍的機器人把背包裡最好的同類武器裝到副手（雙持）
  function dualGear() {
    if (arg('dual', '0') !== '1' || !['dagger', 'sword'].includes(c.wt) || !c.eq.weapon) return;
    const cur = c.eq.shield && c.eq.shield.slot === 'weapon' ? c.eq.shield : null;
    const best = c.inv.filter((x) => x.slot === 'weapon' && x.sub === c.wt).sort((a, b) => b.band - a.band || b.lines.length - a.lines.length)[0];
    if (best && (!cur || best.band > cur.band)) E.equipOff(c, best.id);
    else if (!cur && !best) { const k = Object.keys(D.GEAR).find((k) => D.GEAR[k].sub === c.wt && D.GEAR[k].src === 'shop'); if (k && c.money > D.GEAR[k].cost + 1000) { E.buyGear(c, k); const it = c.inv.find((x) => x.gk === k); if (it) E.equipOff(c, it.id); } }
  }
  function bestGear() {
    for (const it of [...c.inv]) {
      if (it.slot === 'weapon' && it.sub !== c.wt) continue;
      if (arg('dual', '0') === '1' && it.slot === 'shield' && ['dagger', 'sword'].includes(c.wt)) continue;
      const before = score(E.stats(c)), old = c.eq[it.slot];
      if (E.equip(c, it.id)) continue;
      if (score(E.stats(c)) <= before) { if (old) E.equip(c, old.id); else E.unequip(c, it.slot); }
    }
  }
  // 每個 tick（引擎 tick 之後）：回城、補給、出發
  function tickBot() {
    T(); c._simT = t;
    if (c._nm) { const R = c._nm, p = E.stats(c); R.min = Math.min(R.min, c.hp / p.maxhp); if (!c.mons.includes(R.m)) { R.secs = t - R.s0; R.res = (c.faintN || 0) > R.f0 ? '倒' : R.m.hp <= 0 ? '贏' : '走'; c._nm = null; } }
    if (c.loc.f) c.lastF = c.loc.f + (c.loc.zone || '');
    if (arg('arrive', '0') === '1' && c.maxFloor > (c._arrF || 1)) { c._arrF = c.maxFloor; const p = E.stats(c); console.log('ARRIVE', c.wt, c.maxFloor, (t / 3600).toFixed(1), JSON.stringify({ hp: p.maxhp, atk: +p.atk.toFixed(1), def: +p.def.toFixed(1), spd: Math.round(p.spd), dex: Math.round(p.dex), crit: +p.crit.toFixed(2), ev: +p.ev.toFixed(3), gap: p.gap, S: Math.round(E.STAT_KEYS.reduce((a, k) => a + c.st[k], 0)) })); } // 到新樓層時的戰力（難度校準用）
    if (c.party) downs = Math.max(downs, 0) + c.party.mem.filter((a) => a.ko && !a._cnt && (a._cnt = 1)).length;
    if (c.coop && !lead()) {
      // 隊員：在地面就補給；隊長在地城就歸隊；藥喝光又在休息就自己回去
      const L = leadC();
      if (c.loc.town && !c.trip) { if (!c._stocked) { restock(true); c._stocked = 1; } if (L && !L.loc.town && !L.trip) E.command(c, { a: 'c_follow' }); }
      else { c._stocked = 0; if (!c.trip && c.state === 'rest' && c.potions === 0) E.toTown(c); }
    } else if (c.loc.town) {
      // 隊長：等在地面的隊員都補給好（他們在同一個 tick 先跑）
      restock();
    } else if (!c.trip && ((c.state === 'rest' && c.potions === 0) || (c.sess && c.sess.secs > 2400))) { if (c.coop) E.command(c, { a: 'town' }); else E.toTown(c); }
    if (t >= hourMark) {
      const tot = E.STAT_KEYS.reduce((a, k) => a + c.st[k] + (c.base ? c.base[k] : 0), 0);
      const k = Object.values(c.floorKills).reduce((a, b) => a + b, 0);
      rows.push({ g: Object.values(c.eq).filter(Boolean).map((it) => it.n + (it.q !== 'plain' ? '(' + it.q[0] + ')' : '')).join('/') + ' 殺' + Math.round(score(E.stats(c))), h: hourMark / 3600, floor: `B${c.loc.f || 0}${c.loc.zone || ''}/${c.maxFloor}`, fN: c.faintN || 0, inc: earned - lastEarned, kph: k - lastKills, total: Math.round(tot), q: c.q.i, lv: c.lv, exc: c.exc, sk: c.skills.length, st: E.STAT_KEYS.map((k) => Math.floor(c.st[k])).join('/') });
      lastEarned = earned; lastKills = k;
      hourMark += 3600;
    }
  }
  return { c, restock, step: tickBot, out: () => ({ rows, trips, c, lvAt, downs }) };
}


// --named P：每次生怪有 P 的機率換成「特別種」（Y3 校準用：一場打多久、掉多少血、倒下幾次；不給偉業）
const NAMED_P = Number(arg('named', 0)), NMR = [];
if (NAMED_P > 0) {
  const H_ = require('./src/hooks'), NMm = require('./src/named');
  H_.on('spawned', (c, m) => {
    if (c._nm || m.rare || m.elite || Math.random() > NAMED_P) return;
    const up = NMR.length % 2 ? 2 : 1, N = { id: 'sim' + NMR.length, k: m.k, f: c.loc.f, z: c.loc.zone, up, n: '「模擬」' + m.n, until: 1e12 };
    const sc = NMm.S(); sc.list.push(N); c.nmHunt = N.id; const p0 = NMm.NM.pHunt; NMm.NM.pHunt = 1; NMm.spawned(c, m); NMm.NM.pHunt = p0; sc.list = sc.list.filter((x) => x !== N); c.nmHunt = null;
    if (m.named) { c._nm = { m, up, f: c.loc.f, lv: c.lv, s0: c._simT || 0, f0: c.faintN || 0, min: 1 }; NMR.push(c._nm); }
  });
}
for (const w of WEAPONS) {
  console.log(`\n=== ${D.WEAP[w].n} ===  （每小時：最深層、這小時賣得的法利、這小時擊殺、能力總和；最後的力/耐/靈/敏/魔）`);
  for (let r = 0; r < RUNS; r++) {
   for (const { rows, c, lvAt, downs } of run(w, 1000 + r * 7919)) {
    if (process.env.ORARIO_RIVAL === '1' && c.rival) { const S = c.rival.st || [], avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), W_ = S.filter((x) => x.how === 'win'), L_ = S.filter((x) => x.how === 'lose');
      console.log(`宿敵 #${r + 1}：${S.length} 場  贏 ${W_.length}  被放過 ${L_.length}  走 ${S.length - W_.length - L_.length}  平均 ${avg(S.map((x) => x.dur)).toFixed(0)} 秒  最低血量 ${(avg(S.map((x) => x.min)) * 100).toFixed(0)}%  最後強度 ×${c.rival.k.toFixed(2)}  ${S.map((x) => x.how[0] + x.dur).join(' ')}`); }
    const faints = c.faintN || 0;
    if (arg('dump', '0') === '1') { const p = E.stats(c); console.log('DUMP', JSON.stringify({ lv: c.lv, maxF: c.maxFloor, hp: p.maxhp, atk: +p.atk.toFixed(1), def: +p.def.toFixed(1), spd: Math.round(p.spd), dex: Math.round(p.dex), crit: +p.crit.toFixed(2), matk: +p.matk.toFixed(1), pot: c.potions, money: c.money, gear: Object.values(c.eq).filter(Boolean).map((x) => x.n).join('/') })); }
    console.log(`#${r + 1} ` + rows.map((x) => `${x.h}h ${x.floor} 倒${x.fN} 收${x.inc} 殺${x.kph} Σ${x.total} 任${x.q} L${x.lv}偉${x.exc}技${x.sk}`).join(' | ') + `  最後 ${rows.at(-1).st} ${rows.at(-1).g}  （紀錄裡的倒下 ${faints}）升級時間 ${JSON.stringify(lvAt)} 技能 ${c.skills.join(',')} 計數 ${JSON.stringify(c.cnt)} 流派 ${Object.keys(c.arts.sn).join(',')} 魔法 ${c.arts.spells.join(',')} 熟練 ${Math.floor(c.arts.mastery[c.wt])}${PARTY ? ` 隊友倒下 ${downs}` : ''} 節點熟練 ${JSON.stringify(Object.fromEntries(Object.keys(c.arts.sn).map((k) => [k, Math.floor((c.arts.nm || {})[k] || 0)])))} 組合 ${JSON.stringify(c.arts.cc || {})}`);
   }
  }
  if (NAMED_P > 0) { const done = NMR.filter((R) => R.res); for (const up of [1, 2]) { const L = done.filter((R) => R.up === up), win = L.filter((R) => R.res === '贏'); if (!L.length) continue;
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    console.log(`特別種＋${up}：${L.length} 場  贏 ${win.length}  倒 ${L.filter((R) => R.res === '倒').length}  走 ${L.filter((R) => R.res === '走').length}  贏的平均 ${avg(win.map((R) => R.secs)).toFixed(0)} 秒  最低血量平均 ${(avg(L.map((R) => R.min)) * 100).toFixed(0)}%  樓層 ${[...new Set(L.map((R) => R.f))].sort((a, b) => a - b).join(',')}`); } NMR.length = 0; }
}
