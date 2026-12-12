'use strict';
// 五大裝備與打造機制整合驗證：
// 1. 八種新神匠被動＋進化＋同被動共鳴
// 2. 樓層主靈魂銘刻（附魔）
// 3. 職業專屬副手（魔導書配法杖、魔石箭袋配弓）
// 4. 武器 4 型擴充＋自選武器外型打造
// 5. 調合三種奇幻戰術秘藥（狂戰士秘藥、妖精靈藥、秘境尋寶香）
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-exp-t-'));
const ROOT = path.join(__dirname, '..');
const E = require(ROOT + '/src/engine');
const I = require(ROOT + '/src/items');
const D = require(ROOT + '/src/data');
const A = require(ROOT + '/src/arts');
const ME = require(ROOT + '/src/mythevo');
const SM = require(ROOT + '/src/smith');

let ok = 0, bad = 0;
const t = (n, cond, info) => { if (cond) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

// 1. 八種新被動與進化對齊
const NEW_PAS = ['echo', 'mana', 'pierce', 'combo', 'chrono', 'frost', 'blood', 'warden'];
t('八種新被動與進化版皆存在於 PASSIVE', NEW_PAS.every((k) => I.PASSIVE[k] && I.PASSIVE[k + '2']));
t('全部 64 件名匠都有對應神匠進化配方', ME.EVO.length === I.NAMED.length, [ME.EVO.length, I.NAMED.length]);
t('已無簡體字「隔热」', I.NAMED.every((x) => !/隔热/.test(x.n)));
t('B60 法杖深淵之瞳的凝視改配魔導殘響', I.NAMED.find((x) => x.f === 60).pas === 'echo');
t('B67 星砂沙漏改配時間沙漏', I.NAMED.find((x) => x.f === 67).pas === 'chrono');

// 1b. 同被動共鳴：兩件未進化自動升格為進階 (*2)＋面板 +4% 全屬性
{
  const c = E.newChar('res1', '共鳴者', 'sword');
  c.eq.feet = { id: 'r1', slot: 'feet', sub: '', n: '靴A', q: 'myth', f: 32, band: 12, fixed: { def: 5 }, lines: [], enh: {}, plus: 0, tries: 0, pas: 'chrono' };
  const s1 = E.stats(c);
  t('單件未進化 chrono：PAS true、PASe false', E.PAS(c, 'chrono') && !E.PASe(c, 'chrono2'));
  c.eq.neck = { id: 'r2', slot: 'neck', sub: '', n: '星砂沙漏', q: 'myth', f: 67, band: 20, fixed: { hp: 0 }, lines: [], enh: {}, plus: 0, tries: 0, pas: 'chrono' };
  const s2 = E.stats(c);
  t('兩件同被動觸發共鳴：自動升格 PASe chrono2', E.PASn(c, 'chrono') === 2 && E.PASe(c, 'chrono2'));
  t('共鳴帶來全屬性加成（ATK/HP 皆高於單件）', s2.atk > s1.atk && s2.maxhp > s1.maxhp, { a1: s1.atk, a2: s2.atk, h1: s1.maxhp, h2: s2.maxhp });
  const gv = E.gearView(c);
  t('gearView 標示 pasRes 與 resPairs', gv.eq.feet.pasRes === 2 && gv.resPairs.some((x) => x.k === 'chrono'), gv.resPairs);
}

// 1c. 新被動實戰觸發（時間沙漏縮 CD、血誓吸血、秘銀魔源回魔）
{
  const c = E.newChar('pas1', '測試者', 'sword');
  c.online = true; c.loc = { f: 10, zone: 'main' }; c.state = 'hunt'; c.log = [];
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.eq.feet = { id: 'p_ch', slot: 'feet', sub: '', n: '沙漏靴', q: 'myth', f: 32, band: 12, fixed: { def: 5 }, lines: [], enh: {}, plus: 0, tries: 0, pas: 'chrono' };
  c.eq.ring = { id: 'p_mn', slot: 'ring', sub: '', n: '魔源戒', q: 'myth', f: 31, band: 12, fixed: {}, lines: [], enh: {}, plus: 0, tries: 0, pas: 'mana' };
  c.eq.weapon = { id: 'p_bl', slot: 'weapon', sub: 'sword', n: '血劍', q: 'myth', f: 27, band: 12, fixed: { atk: 100 }, lines: [], enh: {}, plus: 0, tries: 0, pas: 'blood' };
  const p = E.stats(c);
  c.hp = Math.round(p.maxhp * .3); c.arts.mp = 0; c.arts.cd.s_slash = 5;
  const m = { id: 1, k: 'goblin', n: '哥布林', atk: 5, def: 1, spd: 10, dex: 10, hp: 500, maxhp: 500, st: {}, ag: {} };
  c.mons = [m];
  const hp0 = c.hp;
  E.setRandom(() => 0.5);
  A.strike(c, p, m, 2, '斬向', false, { basic: 1 });
  t('血誓護壁命中回血', c.hp > hp0, { hp0, hp: c.hp });
  m.hp = 0; E.H.run('kill', c, m);
  t('時間沙漏擊殺縮短武技冷卻', c.arts.cd.s_slash < 5, c.arts.cd.s_slash);
  t('秘銀魔源擊殺回復精神力', c.arts.mp > 0, c.arts.mp);
}

// 2. 樓層主靈魂銘刻（engrave）
{
  const c = E.newChar('eng1', '銘刻師', 'sword');
  c.online = true; c.loc = { town: true }; c.money = 2000000;
  c.mats = { '墜星龍的逆鱗': 2, '歌利亞的魔石碎片': 3 };
  const wId = c.eq.weapon.id, s0 = E.stats(c);
  const err = E.engrave(c, wId, 'fallstar');
  t('墜星餘輝銘刻成功', err === null && c.eq.weapon.soul === 'fallstar', err);
  const s1 = E.stats(c);
  t('銘刻屬性即時反映至戰鬥面板', s1.atk > s0.atk && s1.maxhp > s0.maxhp && s1.critDmg > s0.critDmg, { s0, s1 });
  const badSlot = E.engrave(c, wId, 'goliath');
  t('部位不符會擋下（歌利亞之壁不能刻在武器上）', typeof badSlot === 'string', badSlot);
}

// 3. 職業專屬副手（魔導書配法杖、魔石箭袋配弓）
{
  const c = E.newChar('off1', '法弓手', 'staff');
  c.online = true; c.loc = { town: true }; c.money = 100000;
  const shKey = Object.keys(D.GEAR).find((x) => D.GEAR[x].slot === 'shield' && !D.GEAR[x].sub);
  const bowKey = Object.keys(D.GEAR).find((x) => D.GEAR[x].slot === 'weapon' && D.GEAR[x].sub === 'bow');
  const tome = E.fromGear('tome_mid'), quiv = E.fromGear('quiv_mid'), sh = E.fromGear(shKey);
  c.inv.push(tome, quiv, sh);
  t('法杖不能拿普通盾牌', typeof E.equip(c, sh.id) === 'string');
  t('法杖不能裝魔石箭袋', typeof E.equip(c, quiv.id) === 'string');
  const sBefore = E.stats(c);
  t('法杖可裝備魔導書副手', E.equip(c, tome.id) === null && E.offSub(c) === 'tome');
  t('魔導書明顯提升魔攻與精神力上限', E.stats(c).matk > sBefore.matk && E.stats(c).maxmp > sBefore.maxmp);
  // 換弓自動卸下魔導書，並能裝上魔石箭袋
  const bow = E.fromGear(bowKey); c.inv.push(bow);
  t('換弓自動收回魔導書', E.equip(c, bow.id) === null && !c.eq.shield);
  t('弓可裝備魔石箭袋副手', E.equip(c, quiv.id) === null && E.offSub(c) === 'quiver');
}

// 4. 武器 4 型擴充＋自選武器外型打造
{
  t('七大武器系皆有 4 種外型', Object.keys(D.WTYPE).every((k) => I.WFORM[k] && I.WFORM[k].length === 4));
  const c = E.newChar('cf1', '刀匠', 'sword');
  c.online = true; c.loc = { town: true }; c.money = 1000000;
  const k = Object.keys(D.GEAR).find((x) => D.GEAR[x].src === 'craft' && D.GEAR[x].slot === 'weapon' && D.GEAR[x].sub === 'sword');
  const g = D.GEAR[k];
  for (const [m, q] of Object.entries(g.need)) c.mats[m] = q * 5;
  const err = E.craftGear(c, k, 'plain', null, 'katana');
  const made = c.inv[c.inv.length - 1];
  t('自選太刀外型打造成功', err === null && made && made.form === 'katana' && made.n.includes('太刀'), { err, made });
}

// 5. 調合三種奇幻戰術秘藥
{
  const c = E.newChar('mx1', '鍊金術師', 'sword');
  c.online = true; c.loc = { town: true }; c.money = 50000; c.dev = ['mix'];
  c.mats = { '戰鬥野豬的獠牙': 4, '地獄犬的火焰袋': 2, '樹精的心材': 4, '水妖鳥的羽毛': 4, '藍蝶的翅膀': 2, '暗黑菌菇的孢子': 6 };
  t('可調合狂戰士秘藥／妖精靈藥／秘境尋寶香',
    SM.mix(c, 'fury') === null && SM.mix(c, 'fairy') === null && SM.mix(c, 'incense') === null);
  c.loc = { f: 15, zone: 'main' }; c.state = 'hunt';
  const s0 = E.stats(c);
  c.hp = Math.round(s0.maxhp * .25);
  c.mons = [{ id: 1, k: 'goblin', n: '怪', hp: 100, maxhp: 100, atk: 5, def: 1, spd: 10, dex: 10, st: {} }];
  SM.mixTick(c, s0);
  const s1 = E.stats(c);
  t('戰鬥中自動點香、喝狂戰士秘藥與妖精靈藥',
    c.mix.t.incense > 0 && c.mix.t.fury > 0 && c.mix.t.fairy > 0 && c.hp > s0.maxhp * .5,
    { t: c.mix.t, hp: c.hp, max: s0.maxhp });
  t('狂戰士秘藥即時提升攻速與暴傷', s1.spd > s0.spd && s1.critDmg > s0.critDmg, { s0: [s0.spd, s0.critDmg], s1: [s1.spd, s1.critDmg] });
}

console.log(`arsenal_expansion: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
