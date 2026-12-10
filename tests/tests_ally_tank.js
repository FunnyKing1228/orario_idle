'use strict';
// Lv.6 隊友不能被深層 AoE 蓄力一刀秒退
const path = require('path').join(__dirname, '..', 'src') + '/';
const E = require(path + 'engine'), D = require(path + 'data');
const P = require(path + 'party'), PD = require(path + 'partydata');
let R = 0.99; E.setRandom(() => R); // 幾乎不閃
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const st = { str: 2800, end: 2400, dex: 1800, agi: 900, mag: 400 };
const n = { id: 'lv6f', n: '六星盾', lv: 6, fam: '測', wt: 'sword', role: 'front', st, gq: 1 };
const a = P.mkAlly(n);
t('Lv.6 前衛血量夠深層用', a.s.maxhp >= 7000, a.s.maxhp);
t('Lv.6 前衛有防', a.s.def >= 400, a.s.def);

const c = E.newChar('atk', '測', 'sword'); c.log = []; c.online = true; c.loc = { f: 52, zone: 'main' }; c.state = 'hunt';
c.party.mem = [a]; a.hp = a.s.maxhp;
const mk = D.monK(52), ag = D.monAge('glassm', 52), b = D.MON.glassm;
const m = {
  id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk * ag, def: b.def, spd: b.spd, dex: b.dex,
  hp: 99999, maxhp: 99999, st: {}, ag: {},
};
const rel = { ...b.tele, warned: 1 };
const h0 = a.hp;
P.hitAlly(c, m, a, rel);
const lost = h0 - a.hp;
t('裂鏡人碎鏡：沒被秒退', a.hp > 0 && !a.ko, { hp: a.hp, lost, max: a.s.maxhp });
t('單下不超過 hitCap', lost <= Math.round(a.s.maxhp * PD.ALLY_HIT_CAP.front) + 1, { lost, cap: a.s.maxhp * PD.ALLY_HIT_CAP.front });
t('有受傷但還站著', lost > 100 && a.hp > a.s.maxhp * .5, { lost, hp: a.hp });

// 連吃三下仍可能活（有奶可救）
a.hp = a.s.maxhp;
for (let i = 0; i < 2; i++) P.hitAlly(c, m, a, rel);
t('連兩下碎鏡還活著', a.hp > 0 && !a.ko, a.hp);

console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
