'use strict';
// 各階段 DPS（公平：雙方戰技／流派點滿、熟練 V）
//   短刀：刺客＋狂戰＋修羅10＋戰歌＋殘血怒氣
//   法杖：詠唱者（傾注路線）＋咒文熟練 V＋魔力增幅
// node tools/bench_dps.js
process.env.ORARIO_SIM = '1';
process.env.DATA_DIR = require('path').join(__dirname, '../tests/P_bench_dps');
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(require('path').join(process.env.DATA_DIR, f));

const E = require('../src/engine');
const H = require('../src/hooks');
const AD = require('../src/artsdata');
const A = require('../src/arts');
const WM = require('../src/world');

const SECS = 30;
const TICK = .5;

// 各階段代表數值（能力＋裝備攻擊；深層用累積後的實際能力，不靠 bank）
const STAGES = [
  { n: '前期 Lv1', lv: 1, gearAtk: 8, str: 80, mag: 80, end: 40, dex: 60, agi: 70 },
  { n: '中期 Lv2', lv: 2, gearAtk: 40, str: 200, mag: 200, end: 100, dex: 160, agi: 180 },
  { n: '後期 Lv3', lv: 3, gearAtk: 120, str: 400, mag: 400, end: 180, dex: 300, agi: 320 },
  { n: '深層 Lv4', lv: 4, gearAtk: 280, str: 900, mag: 900, end: 450, dex: 700, agi: 750 },
];

function grantNodes(c, keys) {
  c.arts.sn = c.arts.sn || {};
  c.arts.nm = c.arts.nm || {};
  for (const k of keys) {
    const N = AD.NODE[k];
    if (!N) continue;
    c.arts.sn[k] = 1;
    c.arts.nm[k] = N.mx || 1;
  }
}

function equip(c, atk) {
  const base = (slot, sub, fixed) => ({
    id: 'bench_' + slot + '_' + c.wt, slot, sub, n: '測' + slot, q: 'rare',
    fixed, lines: [], tries: 0, plus: 0, enh: {}, band: Math.max(1, c.lv || 1),
  });
  c.eq = {
    weapon: base('weapon', c.wt, {
      atk,
      ...(c.wt === 'dagger' ? { speedPct: .08, crit: .06 } : {}),
    }),
    head: base('head', null, { atk: Math.round(atk * .15) }),
    body: base('body', null, { atk: Math.round(atk * .2), def: 20 }),
    hand: base('hand', null, { atk: Math.round(atk * .1) }),
    foot: base('foot', null, { atk: Math.round(atk * .1) }),
    acc1: base('acc', null, { atk: Math.round(atk * .08) }),
  };
}

function maxSpells(c) {
  const atk = ['lance', 'blaze', 'tempest', 'fang', 'thunder', 'blade'].filter((k) => AD.SPELLS[k]);
  c.lv = Math.max(c.lv, 4);
  c.arts.book = [...atk, 'mpow', 'valor', 'gale'];
  c.arts.spells = [...atk.slice(0, AD.SPELL_SLOTS(c.lv) - 1), 'mpow'];
  c.arts.mxp = {};
  for (const k of c.arts.book) c.arts.mxp[k] = 9999;
  c.arts.mp = 9999;
  c.arts.res = 0;
}

function mk(wt, S, mode) {
  // mode: dagger | spell（咒文＋詠唱者）| bare（咒文無流派）| full（咒文＋武技）
  const c = E.newChar('b_' + wt + mode + S.n, 'b', wt);
  c.online = true; c.log = []; c.lv = Math.max(S.lv, 4);
  c.st = { str: S.str, end: S.end, dex: S.dex, agi: S.agi, mag: S.mag };
  c.bank = { str: 0, end: 0, dex: 0, agi: 0, mag: 0 };
  c.exc = 0; c.maxFloor = 18; c.money = 1e9;
  equip(c, S.gearAtk);
  c.arts.mastery[wt] = 200000;
  c.lv = Math.max(c.lv, 5);
  maxSpells(c);

  if (wt === 'dagger') {
    grantNodes(c, [
      ...Object.keys(AD.STYLES.assassin.nodes),
      ...Object.keys(AD.STYLES.berserk.nodes),
      't_bab', 'x_ab',
    ]);
    c.arts.style = 'assassin';
    const prefer = ['d_mirage', 'd_assassin', 'd_flurry', 'd_finale', 'd_cross', 'd_shadow', 'd_throat', 'd_back'];
    const arts = AD.ART_ORDER.dagger.filter((k) => AD.ARTS[k]);
    const ordered = [...prefer, ...arts].filter((k, i, a) => a.indexOf(k) === i);
    const L = ordered.slice(0, 6).map((k) => ({ c: 'always', a: 'art:' + k }));
    L.push({ c: 'always', a: 'attack' });
    E.command(c, { a: 'gam', list: L.slice(0, 8) });
  } else {
    if (mode !== 'bare') {
      grantNodes(c, [
        ...Object.keys(AD.STYLES.chanter.nodes).filter((k) => k !== 'c_ks_free'),
        'x_bc', 'x_sc', 'x_cg',
      ]);
      c.arts.style = 'chanter';
    }
    const spells = c.arts.spells.filter((k) => AD.SPELLS[k] && ['hit', 'aoe'].includes(AD.SPELLS[k].t));
    const L = spells.map((k) => ({ c: 'mpGt', x: 3, a: 'spell:' + k }));
    if (mode === 'full') {
      const arts = AD.ART_ORDER.staff.filter((k) => AD.ARTS[k]);
      for (const k of ['st_cannon', 'st_lance', 'st_meteor', 'st_flare'].filter((x) => arts.includes(x)).slice(0, 3)) {
        L.push({ c: 'always', a: 'art:' + k });
      }
    }
    L.push({ c: 'always', a: 'attack' });
    E.command(c, { a: 'gam', list: L.slice(0, 8) });
  }

  // 安全樓層：不刷真怪，只打木樁
  c.loc = { f: 18, zone: 'rivira' }; c.state = 'hunt'; c.hunt = true; c.spawnIn = 1e9;
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.arts.st = c.arts.st || {};
  if (wt === 'dagger') {
    c.arts.st.valor = { t: 999 };
    c.arts.st.shura = { t: 999, n: 10 };
    c.arts.st.blur = { t: 999 };
  } else {
    c.arts.st.mpow = { t: 999 };
  }
  return c;
}

function dummy(c) {
  const m = {
    id: c.nextId++, k: 'bench', n: '量測木樁', hp: 1e12, maxhp: 1e12, lv: c.lv + 2,
    atk: 0, def: 10, spd: 1, dex: 0, val: 0, atb: 0, st: {}, acted: 1,
  };
  c.mons = [m];
  return m;
}

function fight(c, secs) {
  const p0 = E.stats(c);
  const low = c.wt === 'dagger'; // 短刀殘血吃怒氣／狂化
  c.hp = Math.max(1, p0.maxhp * (low ? .35 : 1));
  c.arts.mp = Math.max(p0.maxmp * 20, 9999);
  dummy(c);
  const dealt0 = c.sess.dealt;
  const w = { chars: { [c.id]: c } };
  for (let t = 0; t < secs; t += TICK) {
    E.tick(w);
    c.loc = { f: 18, zone: 'rivira' };
    c.state = 'hunt'; c.hunt = true; c.trip = null; c.spawnIn = 1e9;
    c.hp = Math.max(1, p0.maxhp * (low ? .35 : 1));
    c.arts.mp = Math.max(c.arts.mp, p0.maxmp * 5);
    c.arts.md = 0;
    if (c.wt === 'dagger') {
      c.arts.st.valor = { t: 999 };
      c.arts.st.shura = { t: 999, n: 10 };
      c.arts.st.blur = { t: 999 };
    } else {
      c.arts.st.mpow = { t: 999 };
    }
    c.mons = (c.mons || []).filter((m) => m.k === 'bench');
    if (!c.mons.length) dummy(c);
    else { c.mons[0].hp = 1e12; c.mons[0].atk = 0; }
  }
  return { dps: (c.sess.dealt - dealt0) / secs, atk: p0.atk, matk: p0.matk, nodes: Object.keys(c.arts.sn || {}).length };
}

H.run('worldLoad', process.env.DATA_DIR, { chars: {} });
WM.ensure();

console.log(`量測 ${SECS}s｜短刀滿配（殘血）vs 法杖咒文（詠唱者滿／無流派）\n`);
console.log(
  '階段'.padEnd(12),
  '短刀'.padStart(8),
  '咒文滿'.padStart(8),
  '咒文裸'.padStart(8),
  '滿/刀'.padStart(7),
  '裸/刀'.padStart(7),
  '刀atk'.padStart(7),
  '杖matk'.padStart(8),
);
const rows = [];
for (const S of STAGES) {
  const d = fight(mk('dagger', S, 'dagger'), SECS);
  const sp = fight(mk('staff', S, 'spell'), SECS);
  const br = fight(mk('staff', S, 'bare'), SECS);
  const ratio = d.dps ? sp.dps / d.dps : 0;
  const bareR = d.dps ? br.dps / d.dps : 0;
  rows.push({ stage: S.n, dagger: Math.round(d.dps), spell: Math.round(sp.dps), bare: Math.round(br.dps), pct: Math.round(ratio * 100), barePct: Math.round(bareR * 100) });
  console.log(
    S.n.padEnd(12),
    String(Math.round(d.dps)).padStart(8),
    String(Math.round(sp.dps)).padStart(8),
    String(Math.round(br.dps)).padStart(8),
    (ratio * 100).toFixed(0).padStart(6) + '%',
    (bareR * 100).toFixed(0).padStart(6) + '%',
    String(Math.round(d.atk)).padStart(7),
    String(Math.round(sp.matk)).padStart(8),
  );
}

console.log('\nJSON', JSON.stringify(rows));

// 單發：暗殺（滿 buff）vs 焰槍（mpow＋超載＋熟練 V）
console.log('\n--- 單發粗估 ---');
const spK5 = 1 + AD.SPELL_RANK_K * 4;
for (const S of STAGES) {
  const d = mk('dagger', S, 'dagger');
  const s = mk('staff', S, 'spell');
  const pd = E.stats(d), ps = E.stats(s);
  const lance = (A.spBase(s) + ps.matk) * spK5 * AD.SPELLS.lance.k * A.spChantK(AD.SPELLS.lance.ch) * 1.3 * 1.4;
  const assassin = pd.atk * 2.5 * 1.5 * 1.25 * 1.5 * (1 + .07 * 6); // blur×戰歌×修羅×怒約6層
  console.log(S.n, `暗殺≈${Math.round(assassin)}  焰槍≈${Math.round(lance)}  焰/暗=${(lance / assassin * 100).toFixed(0)}%`);
}
