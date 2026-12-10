'use strict';
// 怪物多段：硬殼以整下共用額度；2–3 段總傷 > 單下，但遠小於每段滿額 ×N
process.env.DATA_DIR = __dirname + '/P_mon_multi_tmp';
require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require('../src/engine'), A = require('../src/arts'), I = require('../src/items'), D = require('../src/data');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const mkSwing = () => ({ roll: 1, crit: false, magBudget: null, shellLeft: null });

const mk = (f = 1) => {
  const c = E.newChar('mm' + Math.random().toString(36).slice(2, 7), '怪連', 'sword');
  c.loc = { f, zone: 'main' }; c.state = 'hunt'; c.online = true;
  c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  return c;
};
const equipShell = (c) => {
  const it = I.makeNamed(Math.random, 8);
  c.inv.push(it); E.equip(c, it.id); return it;
};

// —— 縮放規則 ——
{
  t('淺層慢怪 1 段', D.monHitSegs({ spd: 40, k: 'goblin' }, 5) === 1);
  t('淺層超快可 2 段', D.monHitSegs({ spd: 95, k: 'bat', tags: ['swarm'] }, 5) === 2);
  t('B20 普通 1／快 2', D.monHitSegs({ spd: 50 }, 22) === 1 && D.monHitSegs({ spd: 90 }, 22) === 2);
  t('B30 起至少 2', D.monHitSegs({ spd: 40 }, 30) >= 2);
  t('B30 高敏至少 3', D.monHitSegs({ spd: 100, tags: ['swarm'] }, 32) >= 3);
  t('B45 精英／快可到 4', D.monHitSegs({ spd: 110, elite: 1 }, 45) === 4);
  t('稀有不拆', D.monHitSegs({ spd: 200, rare: 1 }, 50) === 1);
  t('樓層主 B17 兩連', D.monHitSegs({ ext: 1, spd: 80 }, 17) === 2);
  t('樓層主 B27 三連', D.monHitSegs({ ext: 1, spd: 80 }, 27) === 3);
  t('樓層主 B40+ 四連', D.monHitSegs({ ext: 1, spd: 80 }, 42) === 4);
}

// —— 硬殼：多段總傷 > 單下，但共用額度遠小於每段滿額 ×N ——
{
  const c = mk(35); equipShell(c); E.spawn(c, 'goblin');
  const m = c.mons[0]; m.atk = 99999; m.spd = 40; m.dex = 0; // 強制不閃；段數用 o.segs 指定
  const p = E.stats(c);
  E.setRandom(() => .99);

  c.hp = p.maxhp; c.sess.taken = 0;
  A.hitPlayer(c, m, p, null, { segs: 1, si: 0, swing: mkSwing() });
  const one = p.maxhp - c.hp;

  c.hp = p.maxhp; c.sess.taken = 0; c.state = 'hunt';
  const sw3 = mkSwing();
  for (let i = 0; i < 3; i++) A.hitPlayer(c, m, p, null, { segs: 3, si: i, swing: sw3 });
  const three = p.maxhp - c.hp;
  E.setRandom(Math.random);

  t('硬殼單下 ≤12%', one <= Math.ceil(p.maxhp * .12) + 1, one);
  t('硬殼三連 > 單下', three > one * 1.4, { one, three, pct: +(three / p.maxhp).toFixed(3) });
  t('硬殼三連約 1.9×單下（非 3×）', Math.abs(three / one - 1.9) < .2, { one, three, ratio: three / one });
  t('硬殼三連遠小於 3×單下', three < one * 2.5, { one, three });
}

// —— 自動拆段：深層高敏走 monHitSegs ——
{
  const c = mk(40); equipShell(c); E.spawn(c, 'bat');
  const m = c.mons[0]; m.atk = 99999; m.dex = 0;
  // bat 深層 spd 被 MON_SPD_K 拉高，應 ≥3
  const segs = D.monHitSegs(m, 40);
  t('B40 壞蝙蝠 ≥3 段', segs >= 3, { segs, spd: m.spd });
  const p = E.stats(c);
  c.hp = p.maxhp; c.sess.taken = 0;
  E.setRandom(() => .99);
  A.hitPlayer(c, m, p); // 不帶 o → 自動多段
  E.setRandom(Math.random);
  const lost = p.maxhp - c.hp;
  const hitN = c.log.filter((l) => /受到/.test(l.s) && /點傷害/.test(l.s)).length;
  t('自動多段戰報 ≥2', hitN >= 2, hitN);
  t('自動多段有連擊提示', c.log.some((l) => /連|thrash/.test(l.s)));
  t('硬殼下自動多段 > 單下上限', lost > p.maxhp * .12 * 1.2, { lost, pct: lost / p.maxhp, segs });
  t('硬殼下自動多段遠小於段數×上限', lost < p.maxhp * .12 * segs * .85, { lost, pct: lost / p.maxhp, segs });
}

// —— 蓄力技也拆段（總傷／段，硬殼各算）——
{
  const c = mk(40); equipShell(c); E.spawn(c, 'shadow');
  const m = c.mons[0]; m.atk = 99999; m.dex = 0; m.spd = 40;
  const p = E.stats(c);
  const rel = { n: '指刃', verb: '十根指刃一起劃了過來', k: 2 };
  E.setRandom(() => .99);
  c.hp = p.maxhp;
  A.hitPlayer(c, m, p, rel, { segs: 1, si: 0, swing: mkSwing() });
  const one = p.maxhp - c.hp;
  c.hp = p.maxhp; c.state = 'hunt'; c.log = [];
  const sw2 = mkSwing();
  for (let i = 0; i < 2; i++) A.hitPlayer(c, m, p, rel, { segs: 2, si: i, swing: sw2 });
  const two = p.maxhp - c.hp;
  E.setRandom(Math.random);
  t('蓄力兩連 > 單下硬殼', two > one * 1.2, { one, two });
  t('蓄力兩連遠小於 2×單下', two < one * 1.8, { one, two });
  t('蓄力連擊只報一次 verb', c.log.filter((l) => /十根指刃/.test(l.s)).length === 1, c.log.map((l) => l.s));
}

// —— 無硬殼：4 段 pre-shell 總傷 ≈ 1 段（不可每段滿傷 ×4）——
{
  const c = mk(45); E.spawn(c, 'nightreaver');
  const m = c.mons[0]; m.atk = 2000; m.dex = 0; m.spd = 40;
  const p = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
  c.arts.md = 1; // 不閃
  const rel = { n: '撕', verb: '從死角撕開', k: 2.8, st: { bleed: [1, 10] } };
  const swing = { roll: 1, crit: false, magBudget: null };
  E.setRandom(() => .99);
  c.hp = 1e9; c.sess.taken = 0; c.log = []; c.arts.st = {};
  A.hitPlayer(c, m, p, rel, { segs: 1, si: 0, swing });
  const one = 1e9 - c.hp;
  c.hp = 1e9; c.sess.taken = 0; c.log = []; c.state = 'hunt'; c.arts.st = {};
  for (let i = 0; i < 4; i++) A.hitPlayer(c, m, p, rel, { segs: 4, si: i, swing });
  const four = 1e9 - c.hp;
  const bleeds = c.log.filter((l) => /流血/.test(l.s)).length;
  E.setRandom(Math.random);
  t('無硬殼四連總傷 ≈ 單下', Math.abs(four - one) <= 4, { one, four });
  t('無硬殼四連遠小於 4×單下', four < one * 1.5, { one, four });
  t('流血只觸發一次', bleeds === 1, bleeds);
}

// —— 硬殼：四連可超過單下 HP%，但有效傷不可接近 4× 未封頂 raw ——
{
  const c = mk(45); equipShell(c); E.spawn(c, 'nightreaver');
  const m = c.mons[0]; m.atk = 50000; m.dex = 0; m.spd = 40;
  const p = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
  c.arts.md = 1;
  const swing = { roll: 1, crit: false, magBudget: null };
  E.setRandom(() => .99);
  // 帳面 raw（無軟上限／硬殼）；hitPlayer 現在沒硬殼也有半管軟上限，不能再用它量 raw
  const rawOne = Math.round(m.atk * 1);

  c.hp = p.maxhp; c.sess.taken = 0;
  A.hitPlayer(c, m, p, null, { segs: 1, si: 0, swing: mkSwing() });
  const one = p.maxhp - c.hp;
  c.hp = p.maxhp; c.sess.taken = 0; c.state = 'hunt';
  const sw4 = mkSwing();
  for (let i = 0; i < 4; i++) A.hitPlayer(c, m, p, null, { segs: 4, si: i, swing: sw4 });
  const four = p.maxhp - c.hp;
  E.setRandom(Math.random);
  t('硬殼四連 > 單下', four > one * 1.5, { one, four });
  t('硬殼四連約 2.35×單下（非 4×）', four < one * 2.8 && four > one * 2, { one, four, ratio: four / one });
  t('硬殼四連遠小於 4×raw', four < rawOne * 1.2, { four, rawOne, one });
}

// —— 魔力盾（被動％）：四連擋量 ≈ 單下；不耗 MP；熟練只算第一下——
{
  const c = mk(45); c.tp = 99; c.lv = 5; c.st.mag = 500;
  E.spawn(c, 'goblin');
  const m = c.mons[0]; m.atk = 800; m.dex = 0; m.spd = 40;
  t('魔力盾可學會', !A.learnNode(c, 's_flow') && !A.learnNode(c, 's_infuse') && !A.learnNode(c, 's_ward') && A.has(c, 's_ward'));
  const p = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
  c.arts.md = 1; c.arts.mp = 40;
  const swing = { roll: 1, crit: false, magBudget: null };
  const noteSum = (logs) => logs.reduce((s, l) => {
    const m = /魔力盾擋下 (\d+)/.exec(l.s); return s + (m ? +m[1] : 0);
  }, 0);
  E.setRandom(() => .99);
  c.hp = 1e9; c.log = []; c.arts.mp = 40; c.arts.nm = {};
  A.hitPlayer(c, m, p, null, { segs: 1, si: 0, swing });
  const block1 = noteSum(c.log); const lost1 = 1e9 - c.hp; const mp1 = c.arts.mp;
  c.hp = 1e9; c.log = []; c.state = 'hunt'; c.arts.mp = 40; c.arts.nm = {}; c.arts.st = {};
  for (let i = 0; i < 4; i++) A.hitPlayer(c, m, p, null, { segs: 4, si: i, swing });
  const block4 = noteSum(c.log); const lost4 = 1e9 - c.hp; const mp4 = c.arts.mp;
  const nm = (c.arts.nm && c.arts.nm.s_ward) || 0;
  E.setRandom(Math.random);
  t('魔力盾四連擋量 ≈ 單下', Math.abs(block4 - block1) <= 3, { block1, block4 });
  t('魔力盾不耗精神', mp1 === 40 && mp4 === 40, { mp1, mp4 });
  t('魔力盾四連 HP 損 ≈ 單下', Math.abs(lost4 - lost1) <= 4, { lost1, lost4 });
  t('魔力盾熟練只加一次', nm === 1, nm);
}

// —— 魔法連擊：瞬發九成額度整段共用（不可每段各 90%）——
{
  const c = mk(45); E.spawn(c, 'hellhnd');
  const m = c.mons[0]; m.atk = 1e7; m.dex = 0; m.spd = 40;
  c.st.end = 8000;
  const p = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
  c.arts.md = 1;
  const rel = { n: '火舌', verb: '吐出火焰', k: 2, mag: 1 };
  const budget = Math.floor(p.maxhp * .9);
  const swing = { roll: 1, crit: false, magBudget: { left: budget } };
  E.setRandom(() => .99);
  c.hp = p.maxhp; c.log = [];
  for (let i = 0; i < 4; i++) A.hitPlayer(c, m, p, rel, { segs: 4, si: i, swing });
  const lost = p.maxhp - Math.max(0, c.hp);
  E.setRandom(Math.random);
  t('魔法四連 ≤ 瞬發九成', lost <= budget + 1, { lost, budget, maxhp: p.maxhp });
  t('魔法四連遠小於 4×九成', lost < budget * 2, { lost, budget });
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
