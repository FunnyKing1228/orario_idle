'use strict';
// 攻速軟頂：超過每 tick 一手的速度，轉薄攻擊／魔攻；出手間隔不低於 0.5s
const path = require('path').join(__dirname, '..', 'src') + '/';
const E = require(path + 'engine');
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

t('劍軟頂 200', E.spdSoftOf(1) === 200);
t('短刀軟頂 156', Math.abs(E.spdSoftOf(.78) - 156) < 0.01, E.spdSoftOf(.78));
t('未過軟頂無補償', E.spdOverK(200, 1) === 0);
t('剛好過一點有補償', E.spdOverK(250, 1) > 0 && E.spdOverK(250, 1) < .05, E.spdOverK(250, 1));
t('1284 約兩成補償、不超 25%', (() => {
  const k = E.spdOverK(1284, 1);
  return k > .15 && k <= .25;
})(), E.spdOverK(1284, 1));
t('極端堆速仍封頂 25%', E.spdOverK(99999, 1) === .25);

{
  const c = E.newChar('so', '速', 'sword');
  c.st = { str: 500, end: 200, dex: 200, agi: 50, mag: 50 };
  const lo = E.stats(c);
  c.st.agi = 9000;
  const hi = E.stats(c);
  t('高敏速度上去', hi.spd > lo.spd * 5, [lo.spd, hi.spd]);
  t('高敏攻擊因溢出變高', hi.atk > lo.atk * 1.05, [lo.atk, hi.atk, hi.spdOver]);
  t('高敏魔攻也轉', hi.matk > lo.matk * 1.05, [lo.matk, hi.matk]);
  t('軟頂欄位', hi.spdSoft === 200 && hi.spdOver > 0 && hi.spdExtra >= 2);
}

// 方案 A：高速追擊（疾影連斬）分級、群怪清場、單挑王護欄、不加成長、ATB 不爆表
t('劍連斬分級：399→0 / 400→1 / 800→2 / 1400→3 / 99999→3',
  E.spdExtraOf(399, 1) === 0 && E.spdExtraOf(400, 1) === 1 && E.spdExtraOf(800, 1) === 2 && E.spdExtraOf(1400, 1) === 3 && E.spdExtraOf(99999, 1) === 3);
t('短刀軟頂低，312 即開連斬+1', E.spdExtraOf(312, .78) === 1 && E.spdExtraOf(1100, .78) === 3);

const mkSess = () => ({ secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 });
{
  // 5 隻小怪、1500 速劍（連斬+3）→ 一次 0.5s 出手清掉 4 隻（原目標 1 + 連斬 3）
  const c = E.newChar('sc1', '疾影', 'sword');
  c.loc = { f: 1, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.lv = 5; c.sess = mkSess(); c.sess = mkSess();
  c.st = { str: 2000, end: 500, dex: 2000, agi: 12000, mag: 100 };
  c.hp = E.stats(c).maxhp;
  const mk = (id, hp = 50, extra = {}) => ({ id, k: 'goblin', n: `哥布林${id}`, lv: 1, hp, maxhp: hp, atk: 1, def: 0, spd: 10, dex: 1, val: 10, atb: 0, age: 0, st: {}, ag: {}, ...extra });
  c.mons = [mk(1), mk(2), mk(3), mk(4), mk(5)];
  c.atb = 1;
  E.setRandom(() => 0.5);
  E.playerAct(c);
  E.setRandom(Math.random);
  // 劍普攻會順勢帶到旁邊一隻，連斬+3 會把剩下的連收，場上至少少 4 隻（甚至全清）
  t('高攻速群怪同心跳清 4 隻以上', c.mons.length <= 1, { left: c.mons.length });
}

{
  // 單挑樓層主：speedChase 不得對同一個王重複出第二擊
  const c = E.newChar('sc2', '單挑王', 'dagger');
  c.loc = { f: 17, zone: 'hall' }; c.state = 'hunt'; c.hunt = true; c.lv = 5; c.sess = mkSess();
  c.st = { str: 500, end: 500, dex: 500, agi: 12000, mag: 100 };
  const p = E.stats(c); c.hp = p.maxhp;
  const boss = { id: 99, k: 'goliath', n: '歌利亞', lv: 25, hp: 500000, maxhp: 500000, atk: 10, def: 10, spd: 10, dex: 10, val: 0, atb: 0, age: 0, st: {}, ag: {}, boss: 1 };
  c.mons = [boss];
  const did = E.speedChase(c, p, boss);
  t('單挑王不觸發連斬灌傷', did === 0 && boss.hp === 500000, { did, hp: boss.hp });
}

{
  // 王＋3 隻小怪：只掃小怪、不重複打已挨主攻的王，且不加額外成長
  const c = E.newChar('sc3', '清小怪', 'dagger');
  c.loc = { f: 37, zone: 'lair' }; c.state = 'hunt'; c.hunt = true; c.lv = 5; c.sess = mkSess();
  c.st = { str: 1200, end: 500, dex: 2000, agi: 12000, mag: 100 };
  const p = E.stats(c); c.hp = p.maxhp;
  const boss = { id: 100, k: 'udaeus', n: '烏戴歐斯', lv: 40, hp: 500000, maxhp: 500000, atk: 10, def: 10, spd: 10, dex: 10, val: 0, atb: 0, age: 0, st: {}, ag: {}, boss: 1 };
  const add = (id) => ({ id, k: 'spartoi', n: `骷髏${id}`, lv: 5, hp: 100, maxhp: 100, atk: 1, def: 0, spd: 10, dex: 1, val: 10, atb: 0, age: 0, st: {}, ag: {} });
  c.mons = [boss, add(1), add(2), add(3)];
  const pend0 = JSON.stringify(c.pend);
  E.setRandom(() => 0.5);
  const did = E.speedChase(c, p, boss);
  E.setRandom(Math.random);
  t('王＋小怪：連斬只掃 3 隻小怪、不動王', did === 3 && boss.hp === 500000 && c.mons.length === 1 && c.mons[0] === boss, { did, bossHp: boss.hp, left: c.mons.length });
  t('高速追擊不重複刷能力成長（守住 8h 紅線）', JSON.stringify(c.pend) === pend0, { before: pend0, after: JSON.stringify(c.pend) });
}

{
  // ATB 夾在 1 以內，不再於高攻速下無限堆疊到數十條
  const c = E.newChar('sc4', '條不爆', 'sword');
  c.loc = { f: 1, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.lv = 5; c.sess = mkSess();
  c.st = { str: 50, end: 500, dex: 500, agi: 12000, mag: 100 };
  c.hp = E.stats(c).maxhp;
  const dummy = { id: 1, k: 'goblin', n: '木樁', lv: 1, hp: 999999, maxhp: 999999, atk: 1, def: 0, spd: 1, dex: 1, val: 10, atb: 0, age: 0, st: {}, ag: {}, boss: 1 };
  c.mons = [dummy];
  for (let i = 0; i < 10; i++) E.tickChar(c, Date.now() + i * 500);
  t('高攻速連續 10 tick 後行動條仍 ≤ 1', c.atb <= 1, { atb: c.atb });
}

console.log(`spdover: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
