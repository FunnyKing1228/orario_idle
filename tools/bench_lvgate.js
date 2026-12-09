'use strict';
process.env.ORARIO_LVGATE = '1';
const path = require('path');
const ROOT = path.join(__dirname, '..');
process.env.DATA_DIR = path.join(ROOT, 'tests', 'P_lvgate_bench');
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const LG = require(ROOT + '/src/lvgate');
const WM = require(ROOT + '/src/world');
const SAVE = process.argv[2] || path.join(ROOT, 'saves', 'tok_lzgp293gmyhmx9935se.json');
const N = Number(process.argv[3] || 12);
const raw = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
const world = { chars: {} };
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
function cloneChar() {
  const c = JSON.parse(JSON.stringify(raw));
  c.id = 'bench_' + Math.random().toString(36).slice(2, 8);
  c.online = true; c.log = []; c.mons = []; c.nextId = 1; c.atb = 0;
  c.loc = { f: 28, zone: 'main' }; c.state = 'hunt';
  c.lvGate = { cleared: {}, hinted: { 4: 1 }, loses: {}, cdUntil: 0 };
  c.exc = Math.max(c.exc || 0, 1100);
  // 量測世界可能沒有存檔眷族（例如 hecate）：沒有 home 時先拔掉主神，避免 perkStats 炸掉
  const g = c.wd && c.wd.god;
  if (g) {
    try {
      const s = WM._api().famState(g);
      if (!s || !s.home) c.wd.god = null;
    } catch (e) { c.wd.god = null; }
  }
  world.chars[c.id] = c; return c;
}
function fightOnce(seed) {
  let s = seed; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const old = Math.random; Math.random = rnd; const c = cloneChar();
  const err = LG.begin(c, 4);
  if (err) { Math.random = old; delete world.chars[c.id]; return { win: false, why: err, dur: 0, min: 100 }; }
  const p0 = E.stats(c); c.hp = p0.maxhp; c.mp = p0.maxmp || 0;
  let min = 1, ticks = 0, win = false, why = 'timeout';
  while (ticks < 2400) {
    ticks++; const p = E.stats(c); min = Math.min(min, c.hp / Math.max(1, p.maxhp));
    if (!c.lvGate.fight) { win = !!c.lvGate.cleared[4]; why = win ? 'win' : 'lose'; break; }
    if (c.hp <= 0 || c.hp <= p.maxhp * .05) { if (c.lvGate.fight) LG.end(c, 'lose'); why = 'lose'; break; }
    if (!LG.living(c).length) { LG.checkWin(c); win = !!c.lvGate.cleared[4]; why = win ? 'win' : 'lose'; break; }
    const foes = LG.living(c).sort((a, b) => a.hp - b.hp);
    if (foes[0]) { c.atb = (c.atb || 0) + (p.spd || 40) / 100 * 0.5; while (c.atb >= 1 && foes[0] && foes[0].hp > 0 && c.lvGate.fight) { c.atb -= 1; E.strike(c, p, foes[0], 1, '揮出', false, { basic: 1 }); if (foes[0].hp <= 0) E.kill(c, foes[0]); } }
    for (const m of LG.living(c)) { m.atb = (m.atb || 0) + (m.spd || 40) / 100 * 0.5; while (m.atb >= 1 && c.hp > 1 && c.lvGate.fight) { m.atb -= 1; const cap = Math.round(p.maxhp * (m.hitCap || .1)); const rawD = Math.round(Math.max(1, m.atk - p.def * 0.3)); c.hp = Math.max(0, c.hp - Math.min(cap, rawD)); } }
    H.run('combatTick', c, E.stats(c));
  }
  Math.random = old; delete world.chars[c.id];
  return { win, why, dur: ticks * 0.5, min: Math.round(min * 1000) / 10 };
}
const rows = []; for (let i = 0; i < N; i++) rows.push(fightOnce(1000 + i * 97));
const wins = rows.filter((r) => r.win).length;
const winRate = wins / N;
console.log(JSON.stringify({ save: path.basename(SAVE), name: raw.name, lv: raw.lv, N, wins, winRate: Math.round(winRate * 1000) / 10 + '%', avgDur: Math.round(rows.reduce((a, r) => a + r.dur, 0) / N), avgMinHp: Math.round(rows.reduce((a, r) => a + r.min, 0) / N * 10) / 10 + '%', sample: rows.slice(0, 5) }, null, 2));
// 第 4 參：lose＝期望現機體打不過；win＝期望多半能過；省略則只印結果
const expect = process.argv[4];
if (expect === 'lose' && winRate > 0.15) process.exit(2);
if (expect === 'win' && winRate < 0.3) process.exit(2);
