'use strict';
// NPC 精簡套裝：解鎖、穩定選題、薄硬殼、解毒優先、包紮
const path = require('path').join(__dirname, '..', 'src') + '/';
const E = require(path + 'engine'), D = require(path + 'data');
const P = require(path + 'party'), PD = require(path + 'partydata');
let R = 0.5; E.setRandom(() => { R = (R * 1.7 + 0.13) % 1; return R; });
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const st5 = { str: 4700, end: 2200, dex: 2000, agi: 650, mag: 180 };
const st5h = { str: 800, end: 2000, dex: 1800, agi: 700, mag: 4500 };

// 同 id 套裝固定
{
  const a = P.mkAlly({ id: 'kit_a', n: '甲', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  const b = P.mkAlly({ id: 'kit_a', n: '甲', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  t('同 id 套裝穩定', a.kit && a.kit.k === b.kit.k && a.kit.n === b.kit.n, [a.kit, b.kit]);
  t('套裝有名字', !!a.kit.n && a.kit.n.length >= 2, a.kit);
}

// 等級解鎖招式數
{
  const low = P.mkAlly({ id: 'kit_lv', n: '乙', lv: 2, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.1 });
  const mid = P.mkAlly({ id: 'kit_lv', n: '乙', lv: 4, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.3 });
  const hi = P.mkAlly({ id: 'kit_lv', n: '乙', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  const nLow = PD.skillsOf(low).length, nMid = PD.skillsOf(mid).length, nHi = PD.skillsOf(hi).length;
  t('Lv2 只有底招', nLow === (PD.ASK.sword || []).length, nLow);
  t('Lv4 多一招', nMid === nLow + 1, [nLow, nMid]);
  t('Lv5 多兩招', nHi === nLow + 2, [nLow, nHi]);
}

// 薄硬殼：Lv5 前衛單下 ≤ 20%
{
  E.setRandom(() => 0.99);
  const a = P.mkAlly({ id: 'shell_f', n: '殼', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  const c = E.newChar('sk', '測', 'sword'); c.log = []; c.online = true; c.loc = { f: 51, zone: 'echo' }; c.state = 'hunt';
  P.init(c); c.party.mem = [a]; a.hp = a.s.maxhp;
  const mk = D.monK(51), b = D.MON.glassm;
  const m = { id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk, def: b.def, spd: b.spd, dex: b.dex, hp: 9e9, maxhp: 9e9, st: {}, ag: {} };
  const rel = { ...b.tele, warned: 1 };
  const h0 = a.hp; P.hitAlly(c, m, a, rel);
  const lost = h0 - a.hp, shell = Math.round(a.s.maxhp * PD.ALLY_SHELL.front);
  t('Lv5 薄硬殼單下', lost <= shell + 1 && lost > 0, { lost, shell, max: a.s.maxhp });
  t('allyShellPct', PD.allyShellPct(a) === PD.ALLY_SHELL.front, PD.allyShellPct(a));
  t('Lv3 無薄硬殼', PD.allyShellPct({ ...a, lv: 3 }) === 0);
  t('Lv6 戰鬥倍率', PD.allyPowerK({ lv: 6 }) >= 1.4, PD.allyPowerK({ lv: 6 }));
}

// 碎鏡＋流血：薄硬殼後剩血夠高；包紮可清 DoT（無奶）
{
  E.setRandom(() => 0.99);
  const a = P.mkAlly({ id: 'bleed_f', n: '血', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  const c = E.newChar('bl', '測', 'sword'); c.log = []; c.online = true; c.loc = { f: 51, zone: 'echo' }; c.state = 'hunt';
  c.hp = 99999; P.init(c); c.party.mem = [a]; a.hp = a.s.maxhp; a.fx = {};
  const mk = D.monK(51), b = D.MON.glassm;
  const m = { id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk, def: b.def, spd: b.spd, dex: b.dex, hp: 9e9, maxhp: 9e9, st: {}, ag: {} };
  c.mons = [m];
  P.hitAlly(c, m, a, { ...b.tele, warned: 1 });
  t('碎鏡後還站著', a.hp > 0 && !a.ko && a.hp >= a.s.maxhp * .75, a.hp);
  a.fx.bleed = { t: 7, d: m.atk * 0.08 };
  // 強制包紮成功（rnd 要 < p）
  E.setRandom(() => 0.1);
  t('無奶可包紮清流血', P.tryBandage(c, a) && !a.fx.bleed, a.fx);
  // 若不包紮，薄硬殼後的殘血扛不住滿額流血——對照舊問題
  a.fx.bleed = { t: 7, d: m.atk * 0.08 };
  const bleedTot = m.atk * 0.08 * 7;
  t('滿額流血仍高於薄硬殼後殘血（需包紮／奶）', bleedTot > a.hp * 0.5, { bleedTot: bleedTot | 0, hp: a.hp | 0 });
}

// 有奶：碎鏡後治癒應回得來
{
  E.setRandom(() => 0.99);
  const f = P.mkAlly({ id: 'pair_f', n: '前', lv: 5, fam: '測', wt: 'sword', role: 'front', st: st5, gq: 1.48 });
  const h = P.mkAlly({ id: 'pair_h', n: '奶', lv: 5, fam: '測', wt: 'mage', role: 'heal', st: st5h, gq: 1.48 });
  const c = E.newChar('pr', '測', 'sword'); c.log = []; c.online = true; c.loc = { f: 51, zone: 'echo' }; c.state = 'hunt';
  c.hp = 99999; P.init(c); c.party.mem = [f, h]; f.hp = f.s.maxhp; h.hp = h.s.maxhp;
  const mk = D.monK(51), b = D.MON.glassm;
  const m = { id: 1, k: 'glassm', n: b.n, atk: b.atk * mk.atk, def: b.def, spd: b.spd, dex: b.dex, hp: 9e9, maxhp: 9e9, st: {}, ag: {} };
  c.mons = [m];
  P.hitAlly(c, m, f, { ...b.tele, warned: 1 });
  f.fx.bleed = { t: 7, d: m.atk * 0.08 };
  const before = f.hp;
  // 強制治療出手幾次
  for (let i = 0; i < 8; i++) { h.atb = 1; P.tick(c, E.stats(c)); }
  t('有奶：前衛血量回升或解毒', f.hp > before || !f.fx.bleed, { before, hp: f.hp, bleed: f.fx.bleed, logs: c.log.filter((l) => /治癒|解毒|繃帶/.test(l.s)).map((l) => l.s) });
  t('有奶：前衛沒倒', f.hp > 0 && !f.ko, f.hp);
}

console.log(`${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
