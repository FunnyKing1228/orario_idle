'use strict';
// NPC 實戰對等與人味驗證：
// 1. Lv.5/Lv.6 NPC 面板對齊真名匠裝玩家（非白板假人）
// 2. NPC 完整享有格擋、減傷、破甲、爆傷、吸血、群清追擊、法師群攻、自備藥水與節流人味台詞
// 3. 戰爭遊戲 Lv.6 團長對上全裝 Lv.6 玩家不再刮 1 滴血
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-alive-t-'));
const ROOT = path.join(__dirname, '..');
const E = require(ROOT + '/src/engine');
const F = require(ROOT + '/src/fun');
const D = require(ROOT + '/src/data');
const A = require(ROOT + '/src/arts');
const P = require(ROOT + '/src/party');
const PD = require(ROOT + '/src/partydata');
const WM = require(ROOT + '/src/world');
const H = require(ROOT + '/src/hooks');

let ok = 0, bad = 0;
const t = (n, cond, info) => { if (cond) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const world = { chars: {} };
H.run('worldLoad', process.env.DATA_DIR, world);
WM.ensure();

// 1. 建立真 Lv.6 玩家（有實戰詞條裝）與 Lv.6 前衛／法師 NPC 比對
function mkGearedLv6Player() {
  const c = E.newChar('p6', '真玩六', 'sword');
  c.online = true; c.loc = { town: true }; c.maxFloor = 55;
  while (c.lv < 6) {
    const L = c.lv;
    c.exc = F.LV_NEED[L] || 50;
    if (L >= (F.LV_GATE_FROM || 4)) { c.lvGate = c.lvGate || { cleared: {} }; c.lvGate.cleared[L] = 1; }
    c.st = { str: 700, end: 500, dex: 400, agi: 350, mag: 100 };
    F.levelUp(c);
  }
  c.st = { str: 1400, end: 900, dex: 700, agi: 600, mag: 200 };
  c.eq = PD.synthGear(6, 1.6, 'sword', 'front');
  const p = E.stats(c);
  c.hp = p.maxhp;
  return { c, p };
}

const { c: p6c, p: p6 } = mkGearedLv6Player();
const lv6Front = P.mkAlly({
  id: 'n_front6', n: '瑟蕾絲・鐵杉', lv: 6, fam: 'loki', wt: 'sword', role: 'front', pers: 'serious',
  st: { str: 6500, end: 3600, dex: 3000, agi: 2100, mag: 400 }, gq: 1.6,
});
const lv6Mage = P.mkAlly({
  id: 'n_mage6', n: '艾絲緹雅・霜語', lv: 6, fam: 'loki', wt: 'mage', role: 'back', pers: 'cold',
  st: { str: 800, end: 2200, dex: 2400, agi: 1800, mag: 6800 }, gq: 1.6,
});

t('Lv.6 前衛 NPC 血量對齊實戰玩家（>= 18000）', lv6Front.s.maxhp >= 18000, lv6Front.s.maxhp);
t('Lv.6 前衛 NPC 具備真實格擋／減傷／破甲／爆傷／吸血',
  lv6Front.s.block >= .35 && lv6Front.s.dr >= .20 && lv6Front.s.pen >= .35 && lv6Front.s.critDmg >= 1.2 && lv6Front.s.leech >= .05,
  lv6Front.s);
t('Lv.6 隊友自備藥水與特級回復藥', lv6Front.potions >= 20 && lv6Front.hiPot >= 3, { p: lv6Front.potions, hi: lv6Front.hiPot });
t('Lv.6 法師解鎖群攻「星落炎雨」', PD.skillsOf(lv6Mage).some((s) => s.k === 'starfall' && s.aoe), PD.skillsOf(lv6Mage));

// 2. 格擋＋減傷＋吸血＋群清追擊驗證
const c = E.newChar('cb', '測戰', 'sword');
c.online = true; c.log = []; c.loc = { f: 50, zone: 'main' }; c.state = 'hunt';
c.sess = { start: Date.now(), secs: 60, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
c.party.mem = [lv6Front];

// 2a. 吸血＋順勢橫掃＋疾影追擊
E.setRandom(() => 0.1); // 確保命中、暴擊
const mkMob = (id) => ({ id, k: 'fomor', n: '弗摩爾' + id, atk: 2000, def: 400, spd: 80, dex: 100, hp: 500000, maxhp: 500000, st: {}, ag: {} });
c.mons = [mkMob(1), mkMob(2), mkMob(3)];
lv6Front.hp = Math.round(lv6Front.s.maxhp * .7);
const hpBeforeLeech = lv6Front.hp;
P.strike(c, lv6Front, c.mons[0], 1, '出手', { basic: 1 });
t('吸血回復生效', lv6Front.hp > hpBeforeLeech, { before: hpBeforeLeech, after: lv6Front.hp });
t('順勢橫掃／疾影追擊會打到其他活怪', c.mons[1].hp < c.mons[1].maxhp, { m1: c.mons[0].hp, m2: c.mons[1].hp, m3: c.mons[2].hp });

// 2b. 舉盾格擋與格擋台詞
c.log = []; c._pChatAt = 0; lv6Front.chatCd = 0;
E.setRandom(() => 0.15); // > ev? Wait: check ev vs 0.15; use 0.49? No, ev <= 0.48, block = 0.50! Wait: 0.49 misses ev (<0.48) and hits block (<0.50)!
// Even simpler: use a sequence of randoms: ev roll = 0.99 (no evade), dmg roll = 0.5, block roll = 0.1 (block!), banter roll = 0.1 (banter!)
let rSeq = [0.99, 0.5, 0.1, 0.1, 0.1, 0.5, 0.5];
let rIdx = 0;
E.setRandom(() => rSeq[Math.min(rIdx++, rSeq.length - 1)]);
P.hitAlly(c, c.mons[0], lv6Front, null);
t('前衛舉盾格擋寫進紀錄', c.log.some((l) => /舉盾格擋/.test(l.s)), c.log.map((l) => l.s));
t('格擋後觸發個性台詞', c.log.some((l) => /這點力道|盾架穩了|刮漆|正面交給我/.test(l.s)), c.log.map((l) => l.s));

// 2c. 自備藥水與性格台詞（低血時於行動回合飲用）
c.log = []; c._pChatAt = 0; lv6Front.chatCd = 0; lv6Front.cd = {};
lv6Front.hp = Math.round(lv6Front.s.maxhp * .20);
const hiBefore = lv6Front.hiPot;
E.setRandom(() => 0.5);
const drank = P.tryDrinkPot(c, lv6Front);
t('低血隊友會喝自備特級回復藥', drank && lv6Front.hiPot === hiBefore - 1 && lv6Front.hp > lv6Front.s.maxhp * .6, { drank, hi: lv6Front.hiPot, hp: lv6Front.hp });
t('喝藥帶有性格台詞且不含「他／她」',
  c.log.some((l) => /掏出隨身特級回復藥/.test(l.s) && !/[他她]/.test(l.s)),
  c.log.map((l) => l.s));

// 2d. 戰間喘息台詞（有節流、不洗版）
c.mons = []; c.log = []; c._pChatAt = 0; c._pRestAt = 1; lv6Front.chatCd = 0; lv6Front.hp = lv6Front.s.maxhp;
E.setRandom(() => 0.01);
P.tick(c, E.stats(c));
const restLogs1 = c.log.length;
P.tick(c, E.stats(c));
t('戰間喘息台詞會觸發且受冷卻節流（不會連續洗版）', restLogs1 === 1 && c.log.length === 1, c.log.map((l) => l.s));

// 2e. 驗證所有 BANTER 台詞無「他／她」
const allBanter = [];
for (const v of Object.values(PD.BANTER)) {
  if (Array.isArray(v)) allBanter.push(...v);
  else for (const arr of Object.values(v)) allBanter.push(...arr);
}
t('所有 BANTER 台詞零「他／她」違規', allBanter.length >= 25 && allBanter.every((s) => !/[他她]/.test(s)), allBanter.filter((s) => /[他她]/.test(s)));

// 3. 戰爭遊戲 Lv.6 團長對上全裝 Lv.6 玩家：不再刮 1 滴血！
p6c.loc = { f: 0, zone: 'arena' }; p6c.state = 'hunt'; p6c.log = []; p6c.mons = [];
p6c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
H.api.spawnK(p6c, 'w_foe');
const cap = p6c.mons[0];
const foeSpec = { n: '芬恩（測試團長）', lv: 6, mult: 1, cap: true, tier: 4, adv: true };
WM._foe.scaleFoe(p6c, cap, foeSpec);
WM._foe.warToughen(p6c, cap, 4, 5, foeSpec);
WM._foe.pvpBuff(cap);
t('Lv.6 戰爭遊戲團長帶有冒險者破甲', cap.pen >= .45, cap.pen);

// 關掉閃避與格擋（roll=0.99），測真實單下傷害
E.setRandom(() => 0.99);
const p6Before = p6c.hp;
A.hitPlayer(p6c, cap, p6, null);
const p6Lost = p6Before - p6c.hp;
t('Lv.6 戰爭遊戲團長打全裝 Lv.6 玩家具實質威脅（單下 >= 800 傷，不再 1 滴刮痧）',
  p6Lost >= 800, { lost: p6Lost, maxhp: p6.maxhp, def: Math.round(p6.def), capAtk: Math.round(cap.atk), capPen: cap.pen });

console.log(`npc_alive: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
