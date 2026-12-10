'use strict';
// NPC 隊友 Lv1–6：戰鬥面板對齊真實玩家中段（同 engine.stats、無 ALLY_K／職責暗修）
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-parity-t-'));
const E = require('../src/engine');
const F = require('../src/fun');
const P = require('../src/party');
const PD = require('../src/partydata');
const WM = require('../src/world');
const world = { chars: {} };
E.H.run('worldLoad', process.env.DATA_DIR, world);
WM.ensure();

let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };
const KEYS = E.STAT_KEYS;
const ST_W = { str: .46, end: .24, dex: .22, agi: .06, mag: .02 };
const need = WM._need;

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
    Object.assign(c.st, dist(500 + 900 * (L - 1) + 400));
    c.st.str = Math.max(c.st.str, 520);
    F.levelUp(c);
  }
  // Lv5＋對齊「有裝有練」實戰者（與 world NPC_SUM 同檔）
  const midTot = 700 + 1400 * (lv - 1) + 500 + (lv >= 6 ? 4200 : lv >= 5 ? 2500 : lv >= 4 ? 1200 : 0);
  const cur = KEYS.reduce((a, k) => a + F.stOf(c, k), 0);
  if (cur < midTot) {
    const add = dist(midTot - cur);
    for (const k of KEYS) c.st[k] = (c.st[k] || 0) + add[k];
  }
  c.eq = PD.synthGear(lv, 1 + .15 * (lv - 1) + (lv >= 5 ? .2 : 0), 'sword');
  return E.stats(c);
}

function npcAlly(lv) {
  const n = {
    id: 'na' + lv, n: 'NPC' + lv, lv, wt: 'sword', role: 'front', pers: 'serious', fam: 'hestia',
    exc: Math.floor((need[lv] < Infinity ? need[lv] : 3000) * .5),
    gq: 1 + .12 * (lv - 1), st: 'town', trap: false, money: 0, best: 1, born: 1, job: 'dun',
  };
  WM.W.npcs.push(n);
  const c = E.newChar('rc' + lv, 'rc', 'sword');
  world.chars[c.id] = c; c.loc = { town: true }; c.lv = lv;
  E.command(c, { a: 'w_pick', fam: 'hestia' });
  n.fam = c.wd.god;
  const r = P.roster(c).find((x) => x.id === n.id);
  t(`Lv${lv} 進得了編組`, !!r, r);
  return P.mkAlly(r).s;
}

t('ALLY_K 為 1（無減傷光環）', PD.ALLY_K === 1, PD.ALLY_K);

for (let lv = 1; lv <= 6; lv++) {
  const p = realPlayer(lv), a = npcAlly(lv);
  const rh = a.maxhp / p.maxhp, ra = a.atk / p.atk, rd = a.def / p.def;
  t(`Lv${lv} HP 對齊（0.85–1.25）`, rh >= .85 && rh <= 1.25, { rh, npc: a.maxhp, pc: p.maxhp });
  t(`Lv${lv} ATK 對齊（0.80–1.30）`, ra >= .8 && ra <= 1.3, { ra, npc: a.atk, pc: p.atk });
  t(`Lv${lv} DEF 對齊（0.85–1.25）`, rd >= .85 && rd <= 1.25, { rd, npc: a.def, pc: p.def });
}

console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
