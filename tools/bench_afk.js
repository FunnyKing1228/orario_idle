'use strict';
// 掛機穩定性量測：載入存檔，在指定樓層跑真引擎 tick
// node tools/bench_afk.js [save] [secs=600]
process.env.ORARIO_SIM = '1';
process.env.ORARIO_RIVAL = '0';
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
process.env.DATA_DIR = path.join(ROOT, 'tests', 'P_afk_bench');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) {
  try { fs.unlinkSync(path.join(process.env.DATA_DIR, f)); } catch (_) {}
}

const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const WM = require(ROOT + '/src/world');
const D = require(ROOT + '/src/data');
const I = require(ROOT + '/src/items');

const SAVE = process.argv[2] || path.join(ROOT, 'saves', 'tok_lzgp293gmyhmx9935se.json');
const SECS = Number(process.argv[3] || 600);
const FIXED_POTS = process.argv.includes('--fixed-pots'); // 固定藥量、不中途補滿（較貼近真掛）
const TICK = E.TICK || 0.5;
const raw = JSON.parse(fs.readFileSync(SAVE, 'utf8'));

H.run('worldLoad', process.env.DATA_DIR, { chars: {} });
WM.ensure();

function stripGod(c) {
  const g = c.wd && c.wd.god;
  if (!g) return;
  try {
    const s = WM._api().famState(g);
    if (!s || !s.home) c.wd.god = null;
  } catch (_) { c.wd.god = null; }
}

function mkGear(slot, o) {
  const it = {
    id: 'bench_' + slot + '_' + Math.random().toString(36).slice(2, 7),
    slot, sub: o.sub || '', band: o.band || 20, q: o.q || 'myth',
    pas: o.pas, f: o.f || 42, n: o.n || ('測' + slot), d: '',
    fixed: o.fixed || {}, lines: o.lines || [], tries: 0,
    plus: o.plus || 8, enh: o.enh || {},
  };
  return it;
}

function bumpGearSolid(c, mode) {
  // mode: glass = 強化現有玻璃刀裝；tank = 改穿硬甲殼＋高防件；mix = 弱槽換成深層神話＋硬強化
  const harden = (it, dir, n) => {
    if (!it) return;
    it.plus = Math.max(it.plus || 0, 10);
    it.enh = Object.assign({}, it.enh || {});
    const lim = I.enhLimit(it) || 10;
    it.enh[dir] = Math.min(lim, Math.max(it.enh[dir] || 0, n));
  };

  if (mode === 'glass' || mode === 'mix') {
    harden(c.eq.weapon, 'sharp', 10);
    harden(c.eq.shield, 'sharp', 10);
    harden(c.eq.hands, 'fatal', 8);
    harden(c.eq.ring, 'fatal', 8);
    harden(c.eq.armor, 'light', 8);
    harden(c.eq.head, 'light', 8);
  }
  if (mode === 'tank' || mode === 'mix') {
    // 弱槽：腳／頸／耳換成深層神話（防＋硬殼系）
    c.eq.feet = mkGear('feet', {
      n: '深層・苔影踏靴', q: 'myth', band: 22, pas: 'first', plus: 10,
      fixed: { def: 38, speedPct: 0.08, evade: 0.05, travel: 0.1 },
      enh: { hard: 10 },
      lines: [
        { s: 'defPct', tier: 1, v: 0.12 },
        { s: 'hpPct', tier: 1, v: 0.1 },
        { s: 'dmgTaken', tier: 2, v: 0.05 },
        { s: 'evade', tier: 2, v: 0.04 },
      ],
    });
    c.eq.neck = mkGear('neck', {
      n: '深層・守脈項鍊', q: 'myth', band: 20, pas: 'tail', plus: 10,
      fixed: { hp: 120, regenPct: 0.008, hpPct: 0.12, def: 20 },
      enh: { vital: 10 },
      lines: [
        { s: 'hpPct', tier: 1, v: 0.12 },
        { s: 'defPct', tier: 1, v: 0.1 },
        { s: 'regenPct', tier: 2, v: 0.006 },
        { s: 'dmgTaken', tier: 2, v: 0.05 },
      ],
    });
    c.eq.ear = mkGear('ear', {
      n: '深層・堅心耳飾', q: 'myth', band: 20, plus: 10,
      fixed: { def: 24, hp: 80, lure: 0.08 },
      enh: { vital: 8 },
      lines: [
        { s: 'hpPct', tier: 1, v: 0.1 },
        { s: 'defPct', tier: 1, v: 0.08 },
        { s: 'dmgTaken', tier: 2, v: 0.04 },
        { s: 'regenPct', tier: 2, v: 0.005 },
      ],
    });
  }
  if (mode === 'tank') {
    // 軀幹改重甲硬殼＋堅固強化（犧牲部分閃避換血／防）
    c.eq.armor = mkGear('armor', {
      n: '深層・鐵棘硬殼', q: 'myth', sub: 'heavy', band: 22, pas: 'shell', plus: 10,
      fixed: { def: 72, defPct: 0.18, hp: 160, evade: 0.02 },
      enh: { hard: 10 },
      lines: [
        { s: 'defPct', tier: 1, v: 0.15 },
        { s: 'hpPct', tier: 1, v: 0.14 },
        { s: 'dmgTaken', tier: 1, v: 0.08 },
        { s: 'hp', tier: 2, v: 140 },
      ],
    });
    harden(c.eq.head, 'hard', 10);
    harden(c.eq.weapon, 'sharp', 8);
    harden(c.eq.shield, 'sharp', 8);
  }
}

function applyTrain(c, mode) {
  const setAll = (n) => { for (const k of E.STAT_KEYS) c.st[k] = Math.min(999, Math.max(c.st[k] || 0, n)); };
  const set = (k, n) => { c.st[k] = Math.min(999, Math.max(c.st[k] || 0, n)); };
  if (mode === 'end500') set('end', 500);
  else if (mode === 'end300') set('end', 300);
  else if (mode === 'all500') setAll(500);
  else if (mode === 'mid') {
    // Lv4 中高：主攻敏到門檻附近，耐／靈／魔補起來
    set('str', 550); set('agi', 550); set('dex', 420); set('end', 420); set('mag', 350);
  }
  else if (mode === 'near999') setAll(850);
  else if (mode === 'd999') setAll(999);
  c.pend = { str: 0, end: 0, dex: 0, agi: 0, mag: 0 };
}

function cloneChar(mut) {
  const c = JSON.parse(JSON.stringify(raw));
  c.id = 'afk_' + Math.random().toString(36).slice(2, 8);
  c.online = true;
  c.log = [];
  c.mons = [];
  c.nextId = 1;
  c.atb = 0;
  c.spawnIn = 0.5;
  c.trip = null;
  c.faintN = 0;
  c.arts = c.arts || {};
  c.arts.corner = 0;
  c.arts.chant = null;
  stripGod(c);
  if (mut) mut(c);
  const p0 = E.stats(c);
  c.hp = p0.maxhp;
  if (c.arts) c.arts.mp = p0.maxmp;
  c.potions = FIXED_POTS ? Math.max(0, Number(raw.potions) || 36) : Math.max(c.potions || 0, 40);
  c.pot0 = c.potions;
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.state = 'hunt';
  c.hunt = true;
  return c;
}

function goFloor(c, f, zone) {
  c.maxFloor = Math.max(c.maxFloor || 1, f);
  c.loc = { f, zone };
  c.state = 'hunt';
  c.hunt = true;
  c.mons = [];
  c.spawnIn = 0.2;
  c.atb = 0;
  c.arts.corner = 0;
}

function runHunt(label, mut, floor, zone, secs) {
  const world = { chars: {} };
  const c = cloneChar(mut);
  world.chars[c.id] = c;
  goFloor(c, floor, zone);
  const p0 = E.stats(c);
  c.hp = p0.maxhp;

  let restT = 0, huntT = 0, cornerT = 0;
  let taken0 = 0, dealt0 = 0, kills0 = 0;
  let potUsed = 0;
  let minHp = 1;
  let longestHunt = 0, curHunt = 0;
  let restStarts = 0;
  let prevState = c.state;
  let faints = 0;
  const potStart = c.potions;

  // 固定種子，方便比較
  let s = 1234567 + floor * 97 + (zone === 'dwood' ? 3 : 1);
  const oldRnd = Math.random;
  Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  E.setRandom && E.setRandom(Math.random);

  for (let t = 0; t < secs; t += TICK) {
    // 倒下後拉回同層繼續量（模擬喝完藥又下去）
    if (!c.loc.f || c.loc.town) {
      goFloor(c, floor, zone);
      const p = E.stats(c);
      c.hp = p.maxhp;
      if (c.arts) c.arts.mp = Math.max(c.arts.mp || 0, p.maxmp * 0.6);
      if (!FIXED_POTS && c.potions < 8) c.potions = 40; // 回補以便量「壓力」而非「藥完回城」
    }
    if (c.potions < potStart - potUsed) potUsed = potStart - c.potions;

    const beforeFaint = c.faintN || 0;
    E.tick(world, 0);
    if ((c.faintN || 0) > beforeFaint) {
      faints += (c.faintN || 0) - beforeFaint;
      goFloor(c, floor, zone);
      const p = E.stats(c);
      c.hp = p.maxhp;
      if (!FIXED_POTS) c.potions = Math.max(c.potions, 20);
    }

    const p = E.stats(c);
    minHp = Math.min(minHp, c.hp / Math.max(1, p.maxhp));
    if (c.state === 'rest') {
      restT += TICK;
      curHunt = 0;
      if (prevState !== 'rest') restStarts++;
    } else {
      huntT += TICK;
      curHunt += TICK;
      longestHunt = Math.max(longestHunt, curHunt);
    }
    if (c.arts && c.arts.corner) cornerT += TICK;
    prevState = c.state;
  }

  Math.random = oldRnd;
  if (E.setRandom) E.setRandom(Math.random);

  const kills = Object.values(c.floorKills || {}).reduce((a, b) => a + b, 0) - Object.values(raw.floorKills || {}).reduce((a, b) => a + b, 0);
  // sess kills more reliable for this session
  const sk = (c.sess && c.sess.kills) || 0;
  const taken = (c.sess && c.sess.taken) || 0;
  const dealt = (c.sess && c.sess.dealt) || 0;
  const mins = secs / 60;
  const p = E.stats(c);
  potUsed = potStart - c.potions;
  if (potUsed < 0) potUsed = 0;

  return {
    label,
    floor: `B${floor}/${zone}`,
    atk: Math.round(p.atk),
    def: Math.round(p.def),
    spd: Math.round(p.spd),
    maxhp: p.maxhp,
    ev: Math.round(p.ev * 1000) / 10,
    st: E.STAT_KEYS.map((k) => Math.floor(c.st[k])).join('/'),
    restPct: Math.round((restT / secs) * 1000) / 10,
    cornerPct: Math.round((cornerT / secs) * 1000) / 10,
    restN: restStarts,
    restPerMin: Math.round((restStarts / mins) * 100) / 100,
    longestHunt: Math.round(longestHunt),
    hpLossPerMin: Math.round(taken / mins),
    dps: Math.round(dealt / secs),
    kills: sk || kills,
    kpm: Math.round(((sk || kills) / mins) * 10) / 10,
    potUsed,
    potPerMin: Math.round((potUsed / mins) * 100) / 100,
    faints,
    minHpPct: Math.round(minHp * 1000) / 10,
    surviveNoRestMin: Math.round((longestHunt / 60) * 10) / 10,
  };
}

function packTTK(label, mut, floor, zone) {
  const world = { chars: {} };
  const c = cloneChar(mut);
  world.chars[c.id] = c;
  goFloor(c, floor, zone);
  const p0 = E.stats(c);
  c.hp = p0.maxhp;

  // 強制刷滿 cap 隻
  const z = D.areaOf(floor, zone) || D.FLOORS[floor].areas.find((a) => a.k === zone) || D.FLOORS[floor].areas[0];
  const trait = D.TRAITS[z.t || ''] || {};
  const cap = (trait.cap || 3) + 0;
  let s = 4242 + floor;
  const oldRnd = Math.random;
  Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  if (E.setRandom) E.setRandom(Math.random);

  c.mons = [];
  for (let i = 0; i < cap; i++) E.spawn(c);
  const pack = (c.mons || []).map((m) => ({ n: m.n, k: m.k, hp: m.hp, segs: D.monHitSegs(m, floor) }));
  const hp0 = c.hp;
  const taken0 = (c.sess && c.sess.taken) || 0;
  let t = 0;
  let ok = false;
  while (t < 120) {
    t += TICK;
    E.tick(world, 0);
    // 鎖定樓層，避免逃跑／回城
    if (c.loc.f !== floor) goFloor(c, floor, zone);
    c.state = 'hunt'; c.hunt = true;
    if (!(c.mons || []).length) { ok = true; break; }
    if (c.hp <= 0 || (c.faintN || 0) > 0) break;
  }
  const taken = ((c.sess && c.sess.taken) || 0) - taken0;
  Math.random = oldRnd;
  if (E.setRandom) E.setRandom(Math.random);
  return {
    label,
    floor: `B${floor}/${zone}`,
    pack: pack.map((m) => `${m.n}×${m.segs}段`).join(', '),
    packN: pack.length,
    ttk: ok ? Math.round(t * 10) / 10 : (t >= 120 ? '>120' : 'faint'),
    hpLost: Math.round(hp0 - Math.max(0, c.hp)),
    taken: Math.round(taken),
    win: ok,
  };
}

const SCENARIOS = [
  { id: 'baseline', name: '現況', mut: null },
  { id: 'end300', name: '只練耐→300', mut: (c) => applyTrain(c, 'end300') },
  { id: 'end500', name: '只練耐→500', mut: (c) => applyTrain(c, 'end500') },
  { id: 'all500', name: '全能力→500', mut: (c) => applyTrain(c, 'all500') },
  { id: 'mid', name: 'Lv4中高練', mut: (c) => applyTrain(c, 'mid') },
  { id: 'gear_mix', name: '現練＋弱槽裝', mut: (c) => bumpGearSolid(c, 'mix') },
  { id: 'gear_tank', name: '現練＋坦克甲', mut: (c) => bumpGearSolid(c, 'tank') },
  { id: 'end500_tank', name: '耐500＋坦克甲', mut: (c) => { applyTrain(c, 'end500'); bumpGearSolid(c, 'tank'); } },
  { id: 'all500_mix', name: '全500＋弱槽裝', mut: (c) => { applyTrain(c, 'all500'); bumpGearSolid(c, 'mix'); } },
  { id: 'mid_tank', name: '中高練＋坦克', mut: (c) => { applyTrain(c, 'mid'); bumpGearSolid(c, 'tank'); } },
  { id: 'near999', name: '近滿（850）', mut: (c) => applyTrain(c, 'near999') },
];

const FLOORS = [
  { f: 47, z: 'dwood' },
  { f: 47, z: 'edge' },
  { f: 46, z: 'edge' },
  { f: 43, z: 'lee' },
  { f: 50, z: 'edge' },
];

console.log(`存檔 ${path.basename(SAVE)}｜${raw.name} Lv${raw.lv}`);
console.log(`能力 力${Math.floor(raw.st.str)}/耐${Math.floor(raw.st.end)}/靈${Math.floor(raw.st.dex)}/敏${Math.floor(raw.st.agi)}/魔${Math.floor(raw.st.mag)}｜藥${raw.potions}｜B${raw.loc && raw.loc.f}/${raw.loc && raw.loc.zone}｜maxB${raw.maxFloor}`);
{
  const tmp = cloneChar();
  const p = E.stats(tmp);
  console.log(`戰力 ATK${Math.round(p.atk)} DEF${Math.round(p.def)} SPD${Math.round(p.spd)} HP${p.maxhp} 閃${(p.ev * 100).toFixed(1)}% DR${((p.dr || 0) * 100).toFixed(0)}%｜硬殼=${tmp.eq.armor && tmp.eq.armor.pas === 'shell' ? '有' : '無'}`);
  console.log('裝備:', Object.entries(tmp.eq).filter(([, v]) => v).map(([k, v]) => `${k}:${v.n}+${v.plus||0}/${v.q}/b${v.band}`).join(' | '));
}

console.log(`\n=== Pack TTK（滿編怪包）===`);
for (const sc of ['baseline', 'end500', 'gear_tank', 'end500_tank', 'all500_mix', 'mid_tank']) {
  const S = SCENARIOS.find((x) => x.id === sc);
  for (const fl of [{ f: 47, z: 'dwood' }, { f: 50, z: 'edge' }]) {
    const r = packTTK(S.name, S.mut, fl.f, fl.z);
    console.log(`${r.label.padEnd(14)} ${r.floor.padEnd(12)} n${r.packN} TTK ${String(r.ttk).padStart(5)}s  掉血${String(r.hpLost).padStart(4)}  ${r.win ? '清' : '未清'}  [${r.pack}]`);
  }
}

console.log(`\n=== AFK ${SECS}s（${SECS / 60} 分）掛機壓力 ===`);
const rows = [];
for (const fl of FLOORS) {
  for (const S of SCENARIOS) {
    // 為了速度：退層／邊區只跑關鍵情境
    const keyOnly = ['baseline', 'end500', 'gear_tank', 'end500_tank', 'all500_mix', 'mid_tank', 'mid', 'gear_mix'];
    if (!(fl.f === 47 && fl.z === 'dwood') && !keyOnly.includes(S.id)) continue;
    if (fl.f === 50 && !['baseline', 'end500_tank', 'mid_tank', 'all500_mix'].includes(S.id)) continue;
    const r = runHunt(S.name, S.mut, fl.f, fl.z, SECS);
    rows.push(r);
    console.log(
      `${r.label.padEnd(14)} ${r.floor.padEnd(12)}`,
      `休${String(r.restPct).padStart(5)}%`,
      `休次${String(r.restN).padStart(3)}`,
      `最長連戰${String(r.surviveNoRestMin).padStart(4)}分`,
      `掉血/分${String(r.hpLossPerMin).padStart(5)}`,
      `藥/分${String(r.potPerMin).padStart(4)}`,
      `殺/分${String(r.kpm).padStart(4)}`,
      `倒${r.faints}`,
      `最低HP${r.minHpPct}%`,
      `ATK${r.atk}/DEF${r.def}/HP${r.maxhp}`,
    );
  }
}

console.log('\nJSON', JSON.stringify({ save: path.basename(SAVE), name: raw.name, secs: SECS, rows }, null, 2));
