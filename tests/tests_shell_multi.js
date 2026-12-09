'use strict';
// 硬殼＝每一下封頂；多段普攻／連擊武技各算一下，有效 HP% 高於等量單下
process.env.DATA_DIR = __dirname + '/P_shell_multi_tmp';
require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require('../src/engine'), A = require('../src/arts'), I = require('../src/items'), AD = require('../src/artsdata');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const mk = (w = 'dagger') => {
  const c = E.newChar('sm' + Math.random().toString(36).slice(2, 7), '多段', w);
  c.loc = { f: 1, zone: 'main' }; c.state = 'hunt'; c.online = true;
  c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  return c;
};
const equipShell = (c) => {
  const it = I.makeNamed(Math.random, 8); // B8 硬甲獸的背殼 → shell
  c.inv.push(it); E.equip(c, it.id); return it;
};
const big = (c) => {
  const m = E.spawn(c, Object.keys(require('../src/data').MON)[0]);
  m.hp = m.maxhp = 1e7; m.dex = 0; m.def = 0; return m;
};
const hitLogs = (c) => c.log.filter((l) => /受到/.test(l.s) && /點傷害/.test(l.s));

// —— 硬殼：三下各自封頂 > 等量單下 ——
{
  const c = mk(); equipShell(c); E.spawn(c);
  const m = c.mons[0]; m.atk = 99999; const p = E.stats(c);
  c.hp = p.maxhp; E.setRandom(() => .99); A.hitPlayer(c, m, p); E.setRandom(Math.random);
  const one = p.maxhp - c.hp;
  t('硬殼單下 ≤12%', one <= Math.ceil(p.maxhp * .12) + 1, one);

  c.hp = p.maxhp; c.sess.taken = 0;
  E.setRandom(() => .99);
  for (let i = 0; i < 3; i++) A.hitPlayer(c, m, p);
  E.setRandom(Math.random);
  const three = p.maxhp - c.hp;
  t('硬殼三下明顯高於一下', three > one * 2.2, { one, three, pct: three / p.maxhp });
  t('硬殼三下約 36%', Math.abs(three / p.maxhp - .36) < .05, three / p.maxhp);
}

// —— 數學：等總傷下，多段過封頂 > 單段 ——
{
  const maxhp = 10000, cap = .12, limit = (d) => Math.min(d, Math.round(maxhp * cap));
  const singleEff = limit(4800);
  const multiEff = [1200, 1200, 1200, 1200].reduce((s, d) => s + limit(d), 0);
  t('等總傷：四段有效 > 單段', multiEff > singleEff && multiEff === 4800 && singleEff === 1200, { singleEff, multiEff });
}

// —— 短刀普攻拆兩段 ——
{
  const c = mk('dagger'); const m = big(c);
  E.setRandom(() => .55);
  const before = m.hp; E.basicAttack(c, E.stats(c), m); E.setRandom(Math.random);
  t('短刀普攻至少兩段戰報', hitLogs(c).length >= 2, hitLogs(c).length);
  t('短刀普攻有打到', m.hp < before);
}

// —— 連刺四段；暗殺五段 ——
{
  const c = mk('dagger'); c.arts.mastery.dagger = 2e5; const m = big(c);
  E.setRandom(() => .55); A.runArt(c, E.stats(c), 'd_twin', m); E.setRandom(Math.random);
  const twinHits = c.log.filter((l) => /連刺/.test(l.s) && /受到/.test(l.s)).length;
  t('連刺四段', twinHits === 4, twinHits);
  t('連刺說明寫四下', /四/.test(AD.ARTS.d_twin.d));
}
{
  const c = mk('dagger'); c.arts.mastery.dagger = 2e5; const m = big(c);
  E.setRandom(() => .55); A.runArt(c, E.stats(c), 'd_assassin', m); E.setRandom(Math.random);
  const n = c.log.filter((l) => /無聲地貼上去連刺/.test(l.s) && /受到/.test(l.s)).length;
  t('暗殺五段', n === 5, n);
  t('暗殺資料 hits=5', AD.ARTS.d_assassin.g.hits === 5, AD.ARTS.d_assassin.g);
}

// —— 多段武技在硬殼式封頂下，有效傷高於等倍率單下 ——
{
  E.setRandom(() => .55);
  const measure = (hits, mul) => {
    const c = mk('dagger'); c.st.str = 5000; c.arts.mastery.dagger = 2e5;
    const m = big(c); m.hp = m.maxhp = 500; const p = E.stats(c); // atk≈240；cap=60；段傷會超限
    const parts = [];
    for (let i = 0; i < hits; i++) {
      const h0 = m.hp;
      A.strike(c, p, m, mul, '測', false, { art: 1, single: 1, gk: 1 / hits, noGain: 1 });
      parts.push(h0 - m.hp);
      if (m.hp < m.maxhp) m.hp = m.maxhp; // 每段都打滿血目標，避免後段打空
    }
    const cap = Math.round(m.maxhp * .12);
    const capped = parts.reduce((s, d) => s + Math.min(d, cap), 0);
    const once = Math.min(parts.reduce((a, b) => a + b, 0), cap);
    return { capped, once, parts, cap };
  };
  const four = measure(4, .4);
  const one = measure(1, 1.6);
  t('每段都超硬殼上限', four.parts.every((d) => d > four.cap), four.parts);
  t('四段×0.4 過硬殼式上限 > 單下×1.6', four.capped > one.once, { four: four.capped, one: one.once, parts: four.parts, cap: four.cap });
  E.setRandom(Math.random);
}

// —— 拳／弓普攻也拆段 ——
{
  const c = mk('fist'); const m = big(c); c.combo = 0;
  E.setRandom(() => .55); E.basicAttack(c, E.stats(c), m); E.setRandom(Math.random);
  t('拳普攻（非重拳）兩段', hitLogs(c).length >= 2, hitLogs(c).length);
}
{
  const c = mk('bow'); const m = big(c);
  E.setRandom(() => .55); E.basicAttack(c, E.stats(c), m); E.setRandom(Math.random);
  t('弓普攻同一目標兩段', hitLogs(c).length >= 2, hitLogs(c).length);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
