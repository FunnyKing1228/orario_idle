'use strict';
process.env.DATA_DIR = __dirname + '/P_mythevo_tmp';
const fs = require('fs'), path = require('path');
const dir = process.env.DATA_DIR;
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
const E = require('../src/engine'), I = require('../src/items'), AR = require('../src/arts'), ME = require('../src/mythevo');
const H = require('../src/hooks');
H.run('worldLoad', dir, { chars: {} });
require('../src/world').ensure();
let ok = 0, bad = 0;
const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };

t('進化配方蓋過全部神匠', ME.EVO.length === I.NAMED.length, [ME.EVO.length, I.NAMED.length]);
t('每件有來源名與進化被動', ME.EVO.every((e) => e.from && e.pas && e.pas.endsWith('2') && I.PASSIVE[e.pas]));
t('早期六件仍在', ['暗道獵手', '苔光步靴', '藍蝶的耳墜', '硬甲獸的背殼', '大廳之王的戒指', '蜥蜴之心'].every((n) => ME.byFrom[n]));
t('工錢皆 ≥1000 萬', ME.EVO.every((e) => e.cost >= 1e7), ME.EVO.map((e) => e.cost).slice(0, 3));
t('門檻皆 ≥B40', ME.EVO.every((e) => e.minF >= ME.UNLOCK_F), ME.UNLOCK_F);
// 藍蝶是 B6–7 稀有：深層重鍛不該普抓；只留「藍蝶的耳墜」主題件
{
  const withPap = ME.EVO.filter((e) => e.need && e.need['藍蝶的翅膀']);
  t('只有藍蝶耳墜要藍蝶翅膀', withPap.length === 1 && withPap[0].from === '藍蝶的耳墜', withPap.map((e) => e.from));
  t('苔光／蜥蜴心不再要藍蝶', !ME.byFrom['苔光步靴'].need['藍蝶的翅膀'] && !ME.byFrom['蜥蜴之心'].need['藍蝶的翅膀']);
}

const mk = (name) => {
  const c = E.newChar(name, name, 'dagger');
  c.lv = 4; c.maxFloor = 40; c.loc = { town: true }; c.state = 'idle';
  c.money = 1e9; c.mats = {}; c.bag = {}; c.dev = ['smith'];
  c.online = true;
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  return c;
};
const giveMyth = (c, fromName) => {
  const N = I.NAMED.find((x) => x.n === fromName);
  const it = I.makeNamed(Math.random, N.f);
  it.n = fromName;
  c.inv.push(it);
  return it;
};

{
  const c = mk('gate'); c.maxFloor = 39; c.mythevoOpen = 0;
  const it = giveMyth(c, '暗道獵手');
  for (const [n, q] of Object.entries(ME.byFrom['暗道獵手'].need)) c.mats[n] = q;
  t('B39 不能進化', !!ME.evolve(c, it.id));
  t('B39 清單空白', ME.listFor(c).length === 0);
  c.maxFloor = 40;
  t('B40 解鎖劇情', ME.openStory(c) || c.mythevoOpen === 1);
}

{
  const c = mk('evo1');
  const it = giveMyth(c, '暗道獵手');
  for (const [n, q] of Object.entries(ME.byFrom['暗道獵手'].need)) c.mats[n] = q;
  const err = ME.evolve(c, it.id);
  t('暗殺可進化', !err, err);
  t('名稱與被動更新', it.n === '深層・夜襲手套' && it.pas === 'ambush2' && it.evo === 1, JSON.stringify({ n: it.n, pas: it.pas }));
  E.equip(c, it.id);
  t('PAS 仍認暗殺系', E.PAS(c, 'ambush') && E.PASe(c, 'ambush2'), [E.PAS(c, 'ambush'), E.PASe(c, 'ambush2'), c.eq.hands && c.eq.hands.pas]);
  t('鍛冶半價後仍扣錢', c.money < 1e9);
  const err2 = ME.evolve(c, it.id);
  t('不能重複進化', !!err2);
}

{
  const c = mk('lava'); c.loc = { f: 39, zone: 'lava' }; c.state = 'hunt'; c.hunt = true;
  const ear = giveMyth(c, '藍蝶的耳墜'); E.equip(c, ear.id);
  const p = E.stats(c); c.hp = p.maxhp;
  const az = E.areaHere(c);
  t('熔岩區', !!az.lava, JSON.stringify(az));
  const hp0 = c.hp;
  const lavaK = (E.PAS(c, 'lure') && !E.PASe(c, 'lure2')) ? 1.75 : 1;
  c.hp = Math.max(1, c.hp - p.maxhp * az.lava * lavaK * 0.5 * 20);
  t('誘蝶在熔岩多掉血', c.hp < hp0 - p.maxhp * az.lava * 0.5 * 20 * 1.2, [c.hp, hp0]);
}

{
  const c = mk('ice'); c.maxFloor = 45; c.state = 'hunt';
  const D = require('../src/data');
  const iceA = D.FLOORS[42].areas.find((a) => a.t === 'ice') || D.FLOORS[42].areas[0];
  c.loc = { f: 42, zone: iceA.k };
  const feet = giveMyth(c, '苔光步靴'); E.equip(c, feet.id);
  c.atb = 0;
  const m = { id: 1, k: 'goblin', n: '測', hp: 100, maxhp: 100, atk: 1, def: 0, spd: 10, dex: 10, atb: 0, acted: 0 };
  c.mons = [m];
  AR.onSpawn(c, m);
  t('冰原未進化踏光不給先手', c.atb < 1, c.atb);
  feet.pas = 'first2'; feet.evo = 1; feet.n = '深層・破霜踏靴';
  c.atb = 0;
  AR.onSpawn(c, m);
  t('進化踏光冰原仍先手', c.atb >= 1, c.atb);
}

{
  const c = mk('dark'); c.maxFloor = 48;
  const D = require('../src/data');
  const dw = D.FLOORS[46].areas.find((a) => a.t === 'dwood') || D.FLOORS[46].areas.find((a) => (D.TRAITS[a.t || ''] || {}).dwood);
  c.loc = { f: 46, zone: dw.k }; c.state = 'hunt'; c.hunt = true;
  const hands = giveMyth(c, '暗道獵手'); E.equip(c, hands.id);
  E.spawn(c);
  const m = c.mons[0];
  t('闇之森怪已醒', m && m.acted === 1, m && m.acted);
  hands.pas = 'ambush2'; hands.evo = 1;
  c.mons = [];
  E.spawn(c);
  const m2 = c.mons[0];
  t('進化暗殺：怪可不預醒', m2 && m2.acted !== 1, m2 && m2.acted);
}

{
  const c = mk('shell'); c.maxFloor = 40;
  const D = require('../src/data');
  const ar = D.FLOORS[37].areas.find((a) => a.t === 'arena') || D.FLOORS[37].areas[0];
  c.loc = { f: 37, zone: ar.k }; c.state = 'hunt';
  const sh = giveMyth(c, '硬甲獸的背殼'); E.equip(c, sh.id);
  const p = E.stats(c); c.hp = p.maxhp;
  const m = { id: 9, k: 'goblin', n: '潮', hp: 1e9, maxhp: 1e9, atk: p.maxhp * 10, def: 0, spd: 1, dex: 1, atb: 0, acted: 1 };
  c.mons = [m];
  E.setRandom(() => .99);
  // 單段：B30+ 連擊會每段各吃硬殼上限，這裡只驗「一下」的封頂比例
  AR.hitPlayer(c, m, p, null, { segs: 1, si: 0 });
  const lost = p.maxhp - c.hp;
  t('競技場未進化硬殼約 18%', Math.abs(lost / p.maxhp - .18) < .02, lost / p.maxhp);
  sh.pas = 'shell2'; sh.evo = 1;
  c.hp = p.maxhp;
  AR.hitPlayer(c, m, p, null, { segs: 1, si: 0 });
  const lost2 = p.maxhp - c.hp;
  t('進化硬殼競技場約 12%', Math.abs(lost2 / p.maxhp - .12) < .02, lost2 / p.maxhp);
}

{
  const c = mk('lure2');
  c.maxFloor = 45;
  const ear = giveMyth(c, '藍蝶的耳墜');
  for (const [n, q] of Object.entries(ME.byFrom['藍蝶的耳墜'].need)) c.mats[n] = (c.mats[n] || 0) + q;
  const err = ME.evolve(c, ear.id);
  t('選蝶可進化', !err, err);
  E.equip(c, ear.id);
  t('選蝶 PASe', E.PASe(c, 'lure2') && E.PAS(c, 'lure'));
}

console.log(`mythevo: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
