// 模擬器：用真的引擎讓機器人一直掛，量收入、擊殺、倒下、成長。
// node sim.js --hours 3 --weapon dagger --runs 3
'use strict';
const E = require('./engine');
const D = require('./data');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const HOURS = Number(arg('hours', 3)), RUNS = Number(arg('runs', 3));
const WEAPONS = arg('weapon', 'dagger,sword,heavy,spear').split(',');
const POT_STOCK = Number(arg('pots', 8));
const GEAR = arg('gear', '1') === '1';

const score = (p) => Math.sqrt(p.atk * (1 + p.crit * p.critDmg) * p.spd / p.gap * (1 + p.aoe * .3)) * Math.sqrt(p.maxhp * (1 + p.def * .15) / (1 - p.ev) / (1 - p.dr) / (1 - p.block * .7));
function run(weapon, seed) {
  let s = seed;
  E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
  const c = E.newChar('bot', 'bot', weapon);
  if (arg('mino', 'flee') === 'fight') c.tactic.mino = 'fight';
  const lvAt = {};
  c.log = []; c.online = true;
  const world = { chars: { bot: c } };
  let t = 0, trips = 0, hourMark = 3600, earned = 0, lastEarned = 0, lastKills = 0;
  const rows = [];
  // 機器人像一般玩家：這趟倒下就退一級（危險→安全→上一層），順利又有剩藥就往下一級
  const ladder = () => { const L = []; for (let f = 1; f <= c.maxFloor; f++) for (const a of D.FLOORS[f].areas) L.push([f, a.k]); return L; };
  let step = 0, lastFaints = 0;
  const plan = () => {
    const L = ladder(), fainted = (c.faintN || 0) > lastFaints;
    lastFaints = c.faintN || 0;
    if (fainted) step = Math.max(0, step - 1);
    else if (trips && c.potions >= POT_STOCK / 2) step = Math.min(L.length - 1, step + 1);
    step = Math.min(step, L.length - 1);
    return L[step];
  };
  const restock = () => {
    while (!E.claimQuest(c));
    const m0 = c.money; E.sellAll(c, 'all'); earned += c.money - m0; E.updateFalna(c);
    if (c.devPick) E.pickDev(c, ['hunter', 'abnorm', 'swift', 'heal', 'luck'].find((k) => !c.dev.includes(k)));
    if (!lvAt[c.lv]) lvAt[c.lv] = (t / 3600).toFixed(1);
    while (!E.claimQuest(c));
    for (const k of ['might', 'tough', 'herb', 'guard', 'eye', 'nimble', 'luck', 'trade', 'walk']) while (!E.learnTalent(c, k));
    // 像玩家一樣換裝：撿到的裝備比身上好就換，剩下的賣掉；錢夠（留 1000 買藥）就買商店的同類型武器和基本防具
    if (GEAR) {
      for (const [k, g] of Object.entries(D.GEAR)) if (g.src === 'shop' && (g.slot !== 'weapon' || g.sub === c.wt) && c.money - g.cost > 1000 && !(g.slot === 'shield' && c.wt === 'heavy')) {
        const cur = c.eq[g.slot]; if (cur && cur.cost >= g.cost) continue;
        if (!E.buyGear(c, k)) bestGear();
      }
      bestGear();
      E.sellJunk(c, ['plain', 'fine', 'rare', 'set', 'named']);
    }
    const need = Math.max(0, POT_STOCK - c.potions);
    if (need) E.buyPotions(c, Math.min(need, Math.floor(c.money / D.POTION.cost)) || 1);
    const [f, z] = plan(); E.goDungeon(c, f, z); trips++;
  };
  function bestGear() {
    for (const it of [...c.inv]) {
      if (it.slot === 'weapon' && it.sub !== c.wt) continue;
      const before = score(E.stats(c)), old = c.eq[it.slot];
      if (E.equip(c, it.id)) continue;
      if (score(E.stats(c)) <= before) { if (old) E.equip(c, old.id); else E.unequip(c, it.slot); }
    }
  }
  restock();
  while (t < HOURS * 3600) {
    t += E.TICK;
    E.tickChar(c, 0);
    // 回城條件：被打回城、或藥喝光又退去休息、或掛了 40 分鐘
    if (c.loc.town) restock();
    else if (!c.trip && ((c.state === 'rest' && c.potions === 0) || (c.sess && c.sess.secs > 2400))) E.toTown(c);
    if (t >= hourMark) {
      const tot = E.STAT_KEYS.reduce((a, k) => a + c.st[k] + (c.base ? c.base[k] : 0), 0);
      const k = Object.values(c.floorKills).reduce((a, b) => a + b, 0);
      rows.push({ g: Object.values(c.eq).filter(Boolean).map((it) => it.n + (it.q !== 'plain' ? '(' + it.q[0] + ')' : '')).join('/') + ' 殺' + Math.round(score(E.stats(c))), h: hourMark / 3600, floor: `B${c.loc.f || 0}${c.loc.zone || ''}/${c.maxFloor}`, fN: c.faintN || 0, inc: earned - lastEarned, kph: k - lastKills, total: Math.round(tot), q: c.q.i, lv: c.lv, exc: c.exc, sk: c.skills.length, st: E.STAT_KEYS.map((k) => Math.floor(c.st[k])).join('/') });
      lastEarned = earned; lastKills = k;
      hourMark += 3600;
    }
  }
  return { rows, trips, c, lvAt };
}

for (const w of WEAPONS) {
  console.log(`\n=== ${D.WEAP[w].n} ===  （每小時：最深層、這小時賣得的法利、這小時擊殺、能力總和；最後的力/耐/靈/敏/魔）`);
  for (let r = 0; r < RUNS; r++) {
    const { rows, c, lvAt } = run(w, 1000 + r * 7919);
    const faints = c.faintN || 0;
    console.log(`#${r + 1} ` + rows.map((x) => `${x.h}h ${x.floor} 倒${x.fN} 收${x.inc} 殺${x.kph} Σ${x.total} 任${x.q} L${x.lv}偉${x.exc}技${x.sk}`).join(' | ') + `  最後 ${rows.at(-1).st} ${rows.at(-1).g}  （紀錄裡的倒下 ${faints}）升級時間 ${JSON.stringify(lvAt)} 技能 ${c.skills.join(',')} 計數 ${JSON.stringify(c.cnt)}`);
  }
}
