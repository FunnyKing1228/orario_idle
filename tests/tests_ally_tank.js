'use strict';
// Lv.6 隊友（玩家同規面板）＋ hitCap：深層 AoE 不能一刀秒退
const path = require('path').join(__dirname, '..', 'src') + '/';
const E = require(path + 'engine'), D = require(path + 'data');
const P = require(path + 'party'), PD = require(path + 'partydata');
let R = 0.99; E.setRandom(() => R);
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

// 對齊中段 Lv.6 劍士量級（與 npc_parity_sim 同檔）
const st = { str: 6200, end: 3200, dex: 2800, agi: 800, mag: 280 };
const n = { id: 'lv6f', n: '六星盾', lv: 6, fam: '測', wt: 'sword', role: 'front', st, gq: 1.6 };
const a = P.mkAlly(n);
t('Lv.6 前衛血量對齊實戰名匠級玩家', a.s.maxhp >= 15000 && a.s.maxhp <= 35000, a.s.maxhp);
t('Lv.6 前衛有實戰防禦與減傷格擋', a.s.def >= 1500 && a.s.block >= .35 && a.s.dr >= .18, { def: a.s.def, blk: a.s.block, dr: a.s.dr });
t('攻擊對齊深層實戰第一級冒險者', a.s.atk >= 12000, a.s.atk);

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
const shell = PD.allyShellPct(a) || PD.ALLY_HIT_CAP.front;
t('單下不超過薄硬殼／hitCap', lost <= Math.round(a.s.maxhp * shell) + 1, { lost, shell: a.s.maxhp * shell });
t('有受傷但還站著', lost > 100 && a.hp > a.s.maxhp * .5, { lost, hp: a.hp });
t('Lv6 有套裝標籤', a.kit && a.kit.n, a.kit);

a.hp = a.s.maxhp;
for (let i = 0; i < 2; i++) P.hitAlly(c, m, a, rel);
t('連兩下碎鏡還活著', a.hp > 0 && !a.ko, a.hp);
// 薄硬殼下三下仍應明顯活著（舊 hitCap 半管×3 會倒）
a.hp = a.s.maxhp; a.ko = false;
for (let i = 0; i < 3; i++) P.hitAlly(c, m, a, rel);
t('連三下碎鏡還活著（薄硬殼）', a.hp > 0 && !a.ko, a.hp);

console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
