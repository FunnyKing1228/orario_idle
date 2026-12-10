'use strict';
// 無硬殼也有軟上限：撐防禦可玩；硬殼更緊、連擊磨穿
const E = require('../src/engine'), A = require('../src/arts'), D = require('../src/data');
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('soft', '軟上限', 'sword');
c.lv = 5; Object.assign(c.st, { str: 400, end: 800, dex: 300, agi: 300, mag: 100 });
c.loc = { f: 52, zone: 'main' }; c.state = 'hunt';
c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
c.arts.md = 1; // 不閃
const p = Object.assign(E.stats(c), { block: 0, dr: 0, ev: 0 });
c.hp = p.maxhp;
t('沒有硬殼', !E.PAS(c, 'shell'));

const mk = D.monK(52), ag = D.monAge('glassm', 52), b = D.MON.glassm;
const m = {
  id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk * ag, def: 1, spd: 1, dex: 1,
  hp: 1e9, maxhp: 1e9, st: {}, ag: {},
};
const rel = { ...b.tele, warned: 1 };
E.setRandom(() => .99); // 不格擋
A.hitPlayer(c, m, p, rel, { segs: 1, si: 0, swing: { roll: 1, crit: false } });
const lost = p.maxhp - c.hp;
t('裂鏡碎鏡無硬殼：沒被秒', c.hp > 0, { hp: c.hp, lost, max: p.maxhp });
t('單下 ≤ 半管', lost <= Math.round(p.maxhp * .5) + 1, { lost, half: p.maxhp * .5 });
t('確有受傷', lost > p.maxhp * .2, lost);

// 連擊整段共用軟額度（不是每段半管）
c.hp = p.maxhp; c.sess.taken = 0;
const softLeft = Math.round(p.maxhp * .5);
const swing = { roll: 1, crit: false, softLeft };
for (let i = 0; i < 4; i++) A.hitPlayer(c, m, p, rel, { segs: 4, si: i, swing });
const multi = p.maxhp - c.hp;
t('四連無硬殼合計 ≤ 半管', multi <= Math.round(p.maxhp * .5) + 2, { multi, half: p.maxhp * .5 });
t('四連仍活著', c.hp > 0, c.hp);

E.setRandom(Math.random);
console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
