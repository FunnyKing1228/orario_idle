'use strict';
// 魔法劍士回報（12-09 朋友）：①元素共鳴熟練度一直 0/48 ②魔劍普攻出現「受到 0 點傷害（暗殺）（暴擊！）」
const E = require('../src/engine'), A = require('../src/arts'), I = require('../src/instant');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
E.setRandom(() => .55);
const setup = () => {
  const c = E.newChar('ms', '魔劍士', 'sword'); c.online = true; c.log = []; c.loc = { f: 2, zone: 'main' }; c.state = 'hunt'; c.hunt = false;
  c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.st.mag = 600; c.st.str = 600; c.arts.mp = 999;
  return c;
};
const learn = (c, k, nm) => { c.arts.sn[k] = 1; c.arts.nm[k] = nm; };
const lines = (c) => c.log.map((l) => l.s);
// ① 元素共鳴：附魔普攻打中弱點 → 累積熟練度、追擊倍率照熟練度
{ const c = setup(); learn(c, 's_ks_magic', 1e9); learn(c, 's_cap', 0); learn(c, 's_infuse', 1e9);
  const m = E.spawn(c, 'moth'); m.hp = m.maxhp = 1e7; const p = E.stats(c);
  c.arts.st.infuse = { t: 30, v: 'fire', n: 3 };
  const nm0 = c.arts.nm.s_cap || 0; A.strike(c, p, m, 1, '揮劍', false, { basic: 1 });
  t('元素共鳴觸發：熟練度 +1', (c.arts.nm.s_cap || 0) === nm0 + 1, c.arts.nm.s_cap);
  t('元素共鳴觸發：有共鳴追擊', lines(c).some((s) => /共鳴，追擊/.test(s)), lines(c));
  t('元素共鳴：不扣附魔次數', c.arts.st.infuse && c.arts.st.infuse.n === 3, c.arts.st.infuse);
  // 倍率照熟練度：低熟練的追擊比滿熟練的小
  const dmg = (nm) => { const c2 = setup(); learn(c2, 's_ks_magic', 1e9); learn(c2, 's_cap', nm); learn(c2, 's_infuse', 1e9); const m2 = E.spawn(c2, 'moth'); m2.hp = m2.maxhp = 1e7; const p2 = E.stats(c2); c2.arts.st.infuse = { t: 30, v: 'fire', n: 3 }; A.strike(c2, p2, m2, 1, '揮劍', false, { basic: 1 }); const L = c2.log.map((l) => l.s).find((s) => /共鳴，追擊/.test(s)) || ''; return +((L.match(/受到 ([\d,]+) 點/) || [0, '0'])[1].replace(/,/g, '')); };
  const lo = dmg(0), hi = dmg(1e9);
  t('追擊倍率跟著熟練度：滿熟練比剛學的痛', hi > lo && lo > 0, [lo, hi]);
  // 沒打中弱點：不觸發、不累積
  const c3 = setup(); learn(c3, 's_ks_magic', 1e9); learn(c3, 's_cap', 0); learn(c3, 's_infuse', 1e9);
  const m3 = E.spawn(c3, 'moth'); m3.hp = m3.maxhp = 1e7; c3.arts.st.infuse = { t: 30, v: 'ice', n: 3 }; A.strike(c3, E.stats(c3), m3, 1, '揮劍', false, { basic: 1 });
  t('沒打中弱點：不累積', !(c3.arts.nm.s_cap > 0)); }
// ② 魔劍普攻被瞬發上限吃光的那一下：不印「0 點傷害（暴擊）」
{ const c = setup(); learn(c, 's_ks_magic', 1e9); const m = E.spawn(c, 'goblin'); m.hp = m.maxhp = 30; const p = E.stats(c);
  I.run(c, () => { A.strike(c, p, m, 50, '揮劍', false, { basic: 1, autoCrit: 1 }); A.strike(c, p, m, 50, '再揮一劍', false, { basic: 1, autoCrit: 1 }); });
  const L = lines(c);
  t('滿血不會被一次出手秒掉（瞬發上限照舊）', m.hp > 0, m.hp);
  t('被上限吃光的那一下：不寫 0 點傷害', !L.some((s) => /受到 0 點傷害/.test(s)), L);
  t('改寫成怪物撐住了', L.some((s) => /硬是撐住了/.test(s)), L);
  A.strike(c, p, m, 50, '補一劍', false, { basic: 1 });
  t('下一次出手可以補刀', m.hp <= 0, m.hp); }
// ③ 魔力盾：被動擋傷（魔力／熟練）、不耗精神；擋後戰鬥回魔變慢
{ const AD = require('../src/artsdata');
  t('魔力盾升到 II 門檻明顯低於舊 720', AD.NODE.s_ward.mx * AD.RANK_AT[1] <= 300, AD.NODE.s_ward.mx * AD.RANK_AT[1]);
  t('說明改為被動／不耗精神', /被動/.test(AD.NODE.s_ward.d) && /不消耗精神/.test(AD.NODE.s_ward.d) && /回魔變慢/.test(AD.NODE.s_ward.d));
  t('說明上限隨熟練：V 約 40%', AD.fmtD(AD.NODE.s_ward.d, AD.RANK_K[4]).includes('40%'));
  const hit = (nm, mag) => {
    const c = setup(); c.st.mag = mag;
    learn(c, 's_flow', 1e9); learn(c, 's_ward', nm);
    E.spawn(c, 'goblin'); const m = c.mons[0]; m.atk = 600; m.dex = 0; m.spd = 40;
    const p = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
    c.arts.md = 1; c.arts.mp = 80; c.hp = 1e9; c.log = []; c.arts.wardSlow = 0;
    E.setRandom(() => .99);
    A.hitPlayer(c, m, p, null, { segs: 1, si: 0, swing: { roll: 1, crit: false, magBudget: null } });
    E.setRandom(Math.random);
    const blocked = c.log.reduce((s, l) => { const x = /魔力盾擋下 (\d+)/.exec(l.s); return s + (x ? +x[1] : 0); }, 0);
    return { blocked, mp: c.arts.mp, lost: 1e9 - c.hp, slow: c.arts.wardSlow || 0 };
  };
  const lo = hit(0, 500), hi = hit(1e9, 500), lowMag = hit(1e9, 100);
  t('高熟練擋更多傷', hi.blocked > lo.blocked && lo.blocked > 0, { lo, hi });
  t('不消耗精神力', hi.mp === 80 && lo.mp === 80, { hi: hi.mp, lo: lo.mp });
  t('擋下後掛回魔變慢', hi.slow > 0 && lo.slow > 0, { hi: hi.slow, lo: lo.slow });
  t('高熟練 HP 損 ≤ 低熟練', hi.lost <= lo.lost, { lo: lo.lost, hi: hi.lost });
  t('同熟練高魔力擋更多', hi.blocked > lowMag.blocked, { hi: hi.blocked, lowMag: lowMag.blocked }); }
console.log(`magsword: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
