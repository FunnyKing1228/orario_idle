// W2 種族（使用者 12-08）：開局選；現有角色可以補選一次。
// 效果＝能力成長的偏重（五項倍率加起來永遠是 5，不會比較快，只是長的方向不同）＋一點小小的固定加成（只有加、沒有減）。
// NPC 也有種族：沒有的話依眷族、武器、職責和名字算一個固定的；npcStats 用同一組偏重分配能力。
'use strict';
const H = require('./hooks');

const RACE = {
  human:   { n: '人類',   g: { str: 1,    end: 1,    dex: 1,    agi: 1,    mag: 1    }, s: { hpPct: .03 },
    aw: { n: '無限可能', s: { atkPct: .05, magPct: .05, hpPct: .05, masteryK: .15 }, d: 'Lv.4 覺醒：攻／魔威／HP +5%、武技熟練 +15%。' },
    d: '什麼都能練，不偏不倚。Lv.4 覺醒「無限可能」。' },
  elf:     { n: '精靈',   g: { str: .9,   end: .85,  dex: 1.05, agi: 1.05, mag: 1.15 }, s: { mpPct: .1 },
    aw: { n: '森之魔導共鳴', s: { magPct: .08, castSpd: .10, mpRegen: .003 }, d: 'Lv.4 覺醒：魔威 +8%、詠唱加速 +10%、回魔；施法 20% 回復 8% 精神力。' },
    d: '魔力長得快、精神力多；身體比較單薄。Lv.4 覺醒「森之魔導共鳴」。' },
  halfelf: { n: '半精靈', g: { str: .95,  end: .95,  dex: 1.02, agi: 1,    mag: 1.08 }, s: { mpPct: .05, hpPct: .01 },
    aw: { n: '雙血脈調和', s: { atkPct: .06, magPct: .06, castSpd: .06, hpPct: .05 }, d: 'Lv.4 覺醒：攻／魔威 +6%、詠唱加速 +6%、HP +5%。' },
    d: '帶一點精靈的魔力，身體也還算結實。Lv.4 覺醒「雙血脈調和」。' },
  dwarf:   { n: '矮人',   g: { str: 1.1,  end: 1.15, dex: 1,    agi: .85,  mag: .9   }, s: { hpPct: .06, def: 2 },
    aw: { n: '鋼岩之血', s: { defPct: .10, block: .05, dmgTaken: .05 }, d: 'Lv.4 覺醒：防禦 +10%、格擋 +5%、減傷 +5%。' },
    d: '耐久和力量長得快、血厚；腳程慢。Lv.4 覺醒「鋼岩之血」。' },
  beast:   { n: '獸人',   g: { str: 1.05, end: .95,  dex: 1,    agi: 1.15, mag: .85  }, s: { speedPct: .02 },
    aw: { n: '月下野性', s: { speedPct: .06, critDmg: .15, leech: .02, dotDmg: .12 }, d: 'Lv.4 覺醒：攻速 +6%、暴傷 +15%、吸血 +2%、異常增傷 +12%。' },
    d: '敏捷長得快、反應快；不擅長魔法。Lv.4 覺醒「月下野性」。' },
  pallum:  { n: '小人族', g: { str: .85,  end: .9,   dex: 1.15, agi: 1.1,  mag: 1    }, s: { evade: .02 },
    aw: { n: '小勇者的統率', s: { crit: .04, critDmg: .18, evade: .03, vsStrong: .08 }, d: 'Lv.4 覺醒：暴擊 +4%、暴傷 +18%、迴避 +3%、強敵傷害 +8%。' },
    d: '靈巧和敏捷長得快、難以打中；天生會帶人。Lv.4 覺醒「小勇者的統率」。' },
  amazon:  { n: '亞馬遜', g: { str: 1.15, end: .9,   dex: 1,    agi: 1.1,  mag: .85  }, s: { atkPct: .02 },
    aw: { n: '鬥神血脈', s: { atkPct: .08, critDmg: .12 }, d: 'Lv.4 覺醒：攻擊 +8%、暴傷 +12%；每少 10% HP 額外增傷 +2.5%（最高 +20%）。' },
    d: '天生的戰士：力量和敏捷長得快；不太防守。Lv.4 覺醒「鬥神血脈」。' },
};
const ORDER = ['human', 'elf', 'halfelf', 'dwarf', 'beast', 'pallum', 'amazon'];
const ok = (k) => Object.prototype.hasOwnProperty.call(RACE, k);

// 成長偏重：在 engine.js gain() 乘上去
H.on('gainK', (c, k) => { const r = c && c.race && RACE[c.race]; return r ? r.g[k] || 1 : undefined; });
// 固定加成＋Lv.4 種族覺醒：加在裝備屬性總和上（Lv.1 維持輕量，不碰 8 小時紅線）
H.on('stats', (c, o) => {
  const r = c && c.race && RACE[c.race]; if (!r) return;
  for (const [k, v] of Object.entries(r.s)) o[k] = (o[k] || 0) + v;
  if ((c.lv || 1) >= 4 && r.aw && !(c.lvGate && c.lvGate.fight)) {
    for (const [k, v] of Object.entries(r.aw.s || {})) o[k] = (o[k] || 0) + v;
  }
});
// 精靈覺醒：施法 20% 回復 8% 精神力
H.on('spellCast', (c) => {
  if (!c || c.race !== 'elf' || (c.lv || 1) < 4 || !c.arts || (c.lvGate && c.lvGate.fight)) return;
  if (H.api.rnd && H.api.rnd() < .2) {
    const mx = H.api.stats ? H.api.stats(c).maxmp : 0;
    if (mx > 0) c.arts.mp = Math.min(mx, (c.arts.mp || 0) + mx * .08);
  }
});
// 亞馬遜覺醒：血量越低傷害越高（最多 +20%）
H.on('dealK', (c) => {
  if (!c || c.race !== 'amazon' || (c.lv || 1) < 4 || (c.lvGate && c.lvGate.fight)) return undefined;
  const mx = (c.arts && c.arts._mx) || (H.api.stats ? H.api.stats(c).maxhp : 1);
  if (!(mx > 0)) return undefined;
  const steps = Math.min(8, Math.floor(Math.max(0, 1 - c.hp / mx) * 10));
  return steps > 0 ? 1 + steps * .025 : undefined;
});

// 選種族：還沒有種族的角色只能選一次（開局選，或舊角色補選）
function setRace(c, k) {
  if (c.race) return '種族是生下來就決定的。';
  if (!ok(k)) return '沒有這個種族。';
  c.race = k;
  H.api.log && H.api.log(c, 'sys', `你是${RACE[k].n}。${RACE[k].d}`);
  return null;
}
H.on('command', (c, m) => (m.a === 'race' ? setRace(c, String(m.k)) : undefined));
H.on('view', (c) => {
  const r = c.race && RACE[c.race];
  return {
    race: c.race || null,
    raceN: r ? r.n : null,
    raceAw: r && r.aw ? { on: (c.lv || 1) >= 4, n: r.aw.n, d: r.aw.d } : null,
    races: c.race ? null : list(),
  };
});

// NPC：固定的種族（同一個人永遠一樣）
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const FAM_W = { ishtar: { amazon: 6, human: 1, beast: 1 }, hephaestus: { dwarf: 3, human: 3 }, goibniu: { dwarf: 3, human: 2 }, takemikazuchi: { human: 5, beast: 1 }, loki: { human: 3, elf: 2, beast: 2, dwarf: 1, amazon: 1, pallum: 1 } };
function npcRace(n) {
  if (n.race && ok(n.race)) return n.race;
  const w = { human: 5, elf: 1.2, halfelf: 1, dwarf: 1, beast: 1.6, pallum: .8, amazon: .5, ...(FAM_W[n.fam] || {}) };
  if (n.role === 'heal' || n.wt === 'staff') { w.elf += 3; w.halfelf += 2; }
  if (n.wt === 'heavy') w.dwarf += 2;
  if (n.wt === 'dagger') { w.pallum += 1.5; w.beast += 1; }
  const tot = Object.values(w).reduce((a, b) => a + b, 0); let x = hash(n.id + 'race') * tot;
  for (const k of ORDER) { x -= w[k] || 0; if (x < 0) return (n.race = k); }
  return (n.race = 'human');
}
const raceG = (k) => (ok(k) ? RACE[k].g : RACE.human.g);

function list() { return ORDER.map((k) => ({ k, n: RACE[k].n, d: RACE[k].d, g: RACE[k].g, s: RACE[k].s })); }
module.exports = { RACE, ORDER, setRace, npcRace, raceG, list };
