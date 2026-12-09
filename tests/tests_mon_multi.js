'use strict';
// 怪物多段：硬殼每下封頂；2–3 段總傷 > 等量單下
process.env.DATA_DIR = __dirname + '/P_mon_multi_tmp';
require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require('../src/engine'), A = require('../src/arts'), I = require('../src/items'), D = require('../src/data');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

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
  t('樓層主淺層 1', D.monHitSegs({ ext: 1, spd: 80 }, 20) === 1);
  t('樓層主深層輕拆 2', D.monHitSegs({ ext: 1, spd: 80 }, 42) === 2);
}

// —— 硬殼：等總傷下多段 > 單段 ——
{
  const c = mk(35); equipShell(c); E.spawn(c, 'goblin');
  const m = c.mons[0]; m.atk = 99999; m.spd = 40; m.dex = 0; // 強制不閃；段數用 o.segs 指定
  const p = E.stats(c);
  E.setRandom(() => .99);

  c.hp = p.maxhp; c.sess.taken = 0;
  A.hitPlayer(c, m, p, null, { segs: 1, si: 0 });
  const one = p.maxhp - c.hp;

  c.hp = p.maxhp; c.sess.taken = 0; c.state = 'hunt';
  for (let i = 0; i < 3; i++) A.hitPlayer(c, m, p, null, { segs: 3, si: i });
  const three = p.maxhp - c.hp;
  E.setRandom(Math.random);

  t('硬殼單下 ≤12%', one <= Math.ceil(p.maxhp * .12) + 1, one);
  t('硬殼三連 > 等量單下', three > one * 2.2, { one, three, pct: +(three / p.maxhp).toFixed(3) });
  t('硬殼三連約 36%', Math.abs(three / p.maxhp - .36) < .05, three / p.maxhp);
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
  t('硬殼下自動多段 > 單下上限', lost > p.maxhp * .12 * 1.5, { lost, pct: lost / p.maxhp, segs });
}

// —— 蓄力技也拆段（總傷／段，硬殼各算）——
{
  const c = mk(40); equipShell(c); E.spawn(c, 'shadow');
  const m = c.mons[0]; m.atk = 99999; m.dex = 0; m.spd = 40;
  const p = E.stats(c);
  const rel = { n: '指刃', verb: '十根指刃一起劃了過來', k: 2 };
  E.setRandom(() => .99);
  c.hp = p.maxhp;
  A.hitPlayer(c, m, p, rel, { segs: 1, si: 0 });
  const one = p.maxhp - c.hp;
  c.hp = p.maxhp; c.state = 'hunt'; c.log = [];
  for (let i = 0; i < 2; i++) A.hitPlayer(c, m, p, rel, { segs: 2, si: i });
  const two = p.maxhp - c.hp;
  E.setRandom(Math.random);
  t('蓄力兩連 > 單下硬殼', two > one * 1.5, { one, two });
  t('蓄力連擊只報一次 verb', c.log.filter((l) => /十根指刃/.test(l.s)).length === 1, c.log.map((l) => l.s));
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
