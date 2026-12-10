'use strict';
// 模擬真實玩家 Lv1→6（無光環），對照 NPC 隊友戰鬥數值。node scripts/npc_parity_sim.js
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-parity-'));
const E = require('../src/engine');
const F = require('../src/fun');
const P = require('../src/party');
const PD = require('../src/partydata');
const WM = require('../src/world');
const world = { chars: {} };
E.H.run('worldLoad', process.env.DATA_DIR, world);
WM.ensure();

const KEYS = E.STAT_KEYS;
const ST_W = { str: .46, end: .24, dex: .22, agi: .06, mag: .02 };
const need = WM._need;

const synthGear = (lv, q, wt) => PD.synthGear(lv, q, wt);

function dist(tot) {
  const s = {}; let u = 0;
  for (const k of KEYS) { s[k] = Math.round(tot * ST_W[k]); u += s[k]; }
  s.str += tot - u;
  return s;
}

function realPlayer(lv) {
  const c = E.newChar('rp' + lv, '真玩', 'sword');
  c.online = true; c.loc = { town: true };
  while (c.lv < lv) {
    const L = c.lv;
    c.exc = F.LV_NEED[L] || 50;
    if (L >= (F.LV_GATE_FROM || 4)) { c.lvGate = c.lvGate || { cleared: {} }; c.lvGate.cleared[L] = 1; }
    // 本級練到可升級：主能力過 D，總量約「剛達標的實戰者」
    const baseTot = 500 + 900 * (L - 1) + 400;
    Object.assign(c.st, dist(baseTot));
    c.st.str = Math.max(c.st.str, 520);
    F.levelUp(c);
  }
  // 本級實戰中上：Lv5＋加一截（對齊 world NPC_SUM）
  const midTot = 700 + 1400 * (lv - 1) + 500 + (lv >= 6 ? 4200 : lv >= 5 ? 2500 : lv >= 4 ? 1200 : 0);
  const cur = KEYS.reduce((a, k) => a + F.stOf(c, k), 0);
  if (cur < midTot) {
    const add = dist(midTot - cur);
    for (const k of KEYS) c.st[k] = (c.st[k] || 0) + add[k];
  }
  const q = 1 + .15 * (lv - 1) + (lv >= 5 ? .2 : 0);
  c.eq = synthGear(lv, q, 'sword');
  const tot = KEYS.reduce((a, k) => a + F.stOf(c, k), 0);
  const p = E.stats(c);
  return { lv, tot, st: Object.fromEntries(KEYS.map((k) => [k, F.stOf(c, k)])), hp: p.maxhp, atk: +p.atk.toFixed(1), def: +p.def.toFixed(1), spd: Math.round(p.spd) };
}

function npcAlly(lv) {
  const n = {
    id: 'na' + lv, n: 'NPC' + lv, lv, wt: 'sword', role: 'front', pers: 'serious', fam: 'hestia',
    exc: Math.floor((need[lv] < Infinity ? need[lv] : 3000) * .5),
    gq: 1 + .12 * (lv - 1), st: 'town', trap: false, money: 0, best: 1, born: 1, job: 'dun',
  };
  // 直接走 mkAlly 用的數值路徑（與編組相同）
  const st = (() => {
    // world.npcStats 未直接 export：用 roster 前先塞進名冊
    WM.W.npcs.push(n);
    const c = E.newChar('rc' + lv, 'rc', 'sword');
    world.chars[c.id] = c; c.loc = { town: true }; c.lv = lv;
    E.command(c, { a: 'w_pick', fam: 'hestia' });
    n.fam = c.wd.god;
    const r = P.roster(c).find((x) => x.id === n.id);
    if (!r) throw new Error('roster miss ' + lv);
    return r;
  })();
  const a = P.mkAlly(st);
  const tot = KEYS.reduce((s, k) => s + (st.st[k] || 0), 0);
  return { lv, tot, st: st.st, hp: a.s.maxhp, atk: +a.s.atk.toFixed(1), def: +a.s.def.toFixed(1), spd: Math.round(a.s.spd) };
}

console.log('lv | 玩家 tot/hp/atk/def | NPC tot/hp/atk/def | hp比 atk比 def比');
for (let lv = 1; lv <= 6; lv++) {
  const p = realPlayer(lv), n = npcAlly(lv);
  const r = (a, b) => (b ? (a / b) : 0).toFixed(2);
  console.log(`${lv} | ${p.tot}/${p.hp}/${p.atk}/${p.def} | ${n.tot}/${n.hp}/${n.atk}/${n.def} | ${r(n.hp, p.hp)} ${r(n.atk, p.atk)} ${r(n.def, p.def)}`);
}
