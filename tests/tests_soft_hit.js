'use strict';
// 深層蓄力：拿掉半管軟上限後，撐防禦（高防＋姿態）無硬殼也扛得住；玻璃機體仍危險
const E = require('../src/engine'), A = require('../src/arts'), D = require('../src/data');
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const mk = D.monK(52), ag = D.monAge('glassm', 52), b = D.MON.glassm;
const mon = () => ({
  id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk * ag, def: 1, spd: 1, dex: 1,
  hp: 1e9, maxhp: 1e9, st: {}, ag: {},
});
const rel = { ...b.tele, warned: 1 };

function char(st, guard) {
  const c = E.newChar('t', '坦', 'heavy');
  c.lv = 6; Object.assign(c.st, st);
  c.loc = { f: 52, zone: 'main' }; c.state = 'hunt';
  c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.arts.md = 1;
  if (guard) c.arts.st.guard = { t: 10 };
  const p = Object.assign(E.stats(c), { block: 0, dr: 0, ev: 0, def: st._def || E.stats(c).def });
  if (st._def) p.def = st._def;
  // 深層坦裝級血量：用假 maxhp（公式血太薄，測的是傷害曲線不是恩惠曲線）
  if (st._hp) { p.maxhp = st._hp; }
  c.hp = p.maxhp;
  return { c, p };
}

E.setRandom(() => .99); // 不閃不格

{
  const { c, p } = char({ str: 800, end: 2000, dex: 400, agi: 300, mag: 100, _def: 1400, _hp: 7500 }, true);
  t('無硬殼', !E.PAS(c, 'shell'));
  A.hitPlayer(c, mon(), p, rel, { segs: 1, si: 0, swing: { roll: 1, crit: false } });
  t('撐防禦＋姿態：碎鏡沒秒殺', c.hp > 0, { hp: c.hp, lost: p.maxhp - c.hp, max: p.maxhp });
  t('受傷但剩一半以上', c.hp >= p.maxhp * .45, { hp: c.hp, max: p.maxhp });
}

{
  const { c, p } = char({ str: 800, end: 2000, dex: 400, agi: 300, mag: 100, _def: 1400, _hp: 7500 }, false);
  A.hitPlayer(c, mon(), p, rel, { segs: 1, si: 0, swing: { roll: 1, crit: false } });
  // 沒姿態仍可能很痛，但不該再是「沒硬殼＝必退」的破萬秒殺
  t('高防無姿態：傷害低於舊破萬', p.maxhp - c.hp < 10000, { lost: p.maxhp - c.hp });
}

{
  const { c, p } = char({ str: 300, end: 80, dex: 200, agi: 200, mag: 50, _def: 80, _hp: 3800 }, false);
  A.hitPlayer(c, mon(), p, rel, { segs: 1, si: 0, swing: { roll: 1, crit: false } });
  t('玻璃機體無姿態：仍可能被重創／倒下', c.hp <= 0 || c.hp < p.maxhp * .15, { hp: c.hp });
}

{
  // 確認沒有「半管硬卡」：故意把防拉超高，受傷應遠低於半管
  const { c, p } = char({ str: 800, end: 2000, dex: 400, agi: 300, mag: 100, _def: 8000, _hp: 8000 }, true);
  A.hitPlayer(c, mon(), p, rel, { segs: 1, si: 0, swing: { roll: 1, crit: false } });
  const lost = p.maxhp - c.hp;
  t('超高防不是卡在半管', lost < p.maxhp * .25, { lost, half: p.maxhp * .5 });
}

E.setRandom(Math.random);
console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
