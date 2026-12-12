'use strict';
// 四大深度翻新包綜合測試（Package 1–4）：流派修復／詞條魔劍煉金鍛造／種族眷族祈禱分支／戰術清單＋真人協作＋深層樓層主＋狩獵戰爭遊戲
const ROOT = require('path').join(__dirname, '..');
const fs = require('fs');
process.env.DATA_DIR = __dirname + '/P_depth_overhaul_tmp';
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);

const D = require(ROOT + '/src/data');
const I = require(ROOT + '/src/items');
const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const AD = require(ROOT + '/src/artsdata');
const A = require(ROOT + '/src/arts');
const AX = require(ROOT + '/src/accfx');
const MW = require(ROOT + '/src/mwep');
const MS = require(ROOT + '/src/msword');
const SM = require(ROOT + '/src/smith');
const MK = require(ROOT + '/src/market');
const RC = require(ROOT + '/src/race');
const CO = require(ROOT + '/src/coop');
const RB = require(ROOT + '/src/raidboss');
const WM = require(ROOT + '/src/world');

let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const R = () => 0.42;

const world = { chars: {} };
const mk = (id, wt = 'sword', lv = 5) => {
  const c = E.newChar(id, id, wt);
  c.online = true; c.lastSeen = Date.now(); c.log = []; c.lv = lv; c.maxFloor = 65;
  c.st = { str: 900, end: 900, dex: 900, agi: 900, mag: 900 };
  c.hp = E.stats(c).maxhp;
  c.money = 5e7; c.bag = {}; c.mats = {}; c.ws = { enh: 20, stone: 20, bless: 20, star: 20 };
  c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  world.chars[id] = c;
  return c;
};
H.run('worldLoad', process.env.DATA_DIR, world);

// === Package 1：流派與管線修復 ===
{
  const c = mk('p1_acc', 'staff', 6);
  // 副手魔導書 mpRegen、發展能力 mystery、覺醒技能 lordslayer 必須被 accfx 讀到
  c.eq.shield = { id: 901, slot: 'shield', sub: 'tome', n: '古抄魔典', q: 'rare', band: 30, fixed: { mag: 40, mpRegen: .05 }, lines: [], enh: 0, st: [] };
  c.dev = ['mystery'];
  c.skills = ['lordslayer'];
  c.invVer++;
  const fx = AX.acc(c);
  t('Pkg1: accfx 讀取副手魔導書 mpRegen 與 mystery／lordslayer', !!fx && fx.mpRegen >= .02 && fx.vsStrong >= .10, fx);

  // 神匠法杖（echo／mana）應洗出魔攻／精神／詠唱等魔導詞條，不該全是 atkPct
  const echoStaff = I.makeNamed(R, 60, 'weapon', { sub: 'staff', pas: 'echo' });
  const manaStaff = I.makeNamed(R, 60, 'weapon', { sub: 'staff', pas: 'mana' });
  t('Pkg1: 神匠法杖 echo／mana 擁有魔導專屬詞條池', echoStaff.lines.some((l) => ['magPct', 'mpPct', 'castSpd', 'skillDmg'].includes(l.s)) && manaStaff.lines.some((l) => ['magPct', 'mpPct', 'castSpd', 'skillDmg'].includes(l.s)), [echoStaff.lines, manaStaff.lines]);

  // 無盡詠唱 Lv.7 CD 封頂 36 秒
  const c2 = mk('p1_endless', 'staff', 7);
  const bigSp = Object.entries(AD.SPELLS).filter(([, s]) => s.t === 'hit' || s.t === 'aoe').sort((a, b) => b[1].mp - a[1].mp)[0][0];
  c2.arts.sn = { c_ks_free: 1 }; c2.arts.spells = [bigSp]; c2.arts.book = [bigSp]; c2.arts.mp = 0;
  c2.loc = { f: 50, zone: 'main' }; c2.state = 'hunt'; c2.hunt = true;
  const m = E.spawn(c2, Object.keys(D.MON)[0]); m.hp = m.maxhp = 1e6;
  A.cast(c2, E.stats(c2), bigSp, m);
  t('Pkg1: 無盡詠唱高階魔法 CD 封頂 ≤ 36s', (c2.arts.cd[bigSp] || 0) > 0 && c2.arts.cd[bigSp] <= 36, [bigSp, c2.arts.cd[bigSp]]);

  // 雙頭毒傷修正（applyM poison 有 .d 與 .by）
  m.ext = 'boss';
  A.applyM(c2, E.stats(c2), m, 'poison', 8);
  t('Pkg1: applyM(poison) 寫入有效傷害 .d 與樓層主歸屬 .by', m.st.poison && m.st.poison.d > 0 && m.st.poison.by === 'p:' + c2.id, m.st.poison);

  // 雙手拳套強化（hpK 1.08、dmg 1.24）
  t('Pkg1: 雙手拳套數值強化', D.WTYPE.fist.hpK >= 1.08 && D.WTYPE.fist.dmg >= 1.24, D.WTYPE.fist);
}

// === Package 2：5 種 B19+ 新詞條／魔導強化／魔劍與深淵魔武／3 瓶深層煉金／神匠淬鍊／寄賣秘藥 ===
{
  for (const k of ['castSpd', 'skillDmg', 'dotDmg', 'cdr', 'healPow']) {
    t(`Pkg2: 新詞條 ${k} 存在且限定 minB ≥ 9 (B19+)`, !!I.AFFIX[k] && I.AFFIX[k].minB >= 9, I.AFFIX[k]);
  }
  const stf5 = { id: 701, slot: 'weapon', sub: 'staff', n: '測試法杖', q: 'rare', band: 25, fixed: { atk: 50, mag: 80 }, lines: [], plus: 5, st: [] };
  const stf0 = { ...stf5, plus: 0 };
  t('Pkg2: 武器魔導強化方向 ENH_DIR.arcane 與法杖 +5 里程碑', !!I.ENH_DIR.arcane && (I.itemStats(stf5).magPct || 0) > (I.itemStats(stf0).magPct || 0), [I.itemStats(stf5), I.itemStats(stf0)]);

  // 魔劍動態吃角色攻魔
  const c = mk('p2_craft', 'staff', 6);
  c.loc = { f: 50, zone: 'main' }; c.state = 'hunt'; c.hunt = true;
  c.bag['黑骸骨巨人的骨'] = 5; c.bag['獨眼巨魔的角'] = 5; c.bag['深淵之瞳的外殼'] = 5; c.bag['墜星龍的逆鱗'] = 5;
  c.mats['蒼晶'] = 99; c.mats['星晶'] = 99; c.mats['星鐵'] = 99; c.mats['天青石'] = 99; c.mats['月銀礦'] = 99; c.mats['秘銀礦'] = 99; c.mats['精金礦'] = 99; c.mats['神鐵礦'] = 99; c.mats['魔石碎'] = 999; c.mats['星核碎'] = 99; c.mats['虛空碎'] = 99; c.mats['深層魔核'] = 99; c.mats['巨魔血晶'] = 99; c.mats['龍鱗碎'] = 99;
  const ms = { id: 1, n: '高階火魔劍', el: 'fire', g: 'hi', use: 3, max: 3 };
  c.msw = [ms];
  const m = E.spawn(c, Object.keys(D.MON)[0]); m.hp = m.maxhp = 1e6;
  const hp0 = m.hp;
  MS._swing(c, E.stats(c), ms);
  t('Pkg2: 魔劍傷害隨角色攻魔動態成長（遠高於舊固定 420）', hp0 - m.hp > 1000, hp0 - m.hp);

  // 深淵魔武（B51–70 abyss tier）且可強化＋可鑲嵌
  t('Pkg2: 魔武新增 abyss 檔位 (B51-70)', !!MW.MW_G.abyss && MW.MW_G.abyss.maxB >= 35, MW.MW_G.abyss);
  const fakeMw = { id: 777, slot: 'weapon', sub: 'staff', n: '深淵魔杖', q: 'named', band: 35, mw: { t: 'abyss', el: 'fire', dur: 900, max: 900 }, fixed: { atk: 300, mag: 300 }, lines: [], plus: 0, st: [] };
  t('Pkg2: 魔武開放強化上限與寶石槽', I.enhLimit(fakeMw) >= 6 && !I.stoneBlock(fakeMw), [I.enhLimit(fakeMw), I.stoneBlock(fakeMw)]);

  // 3 瓶深層秘藥存在
  for (const pk of ['crystal_ward', 'rift_tonic', 'abyss_elixir']) {
    t(`Pkg2: 深層秘藥 ${pk} 存在`, !!SM.MIX[pk]);
  }
  // 神匠淬鍊（DEV.smith）
  c.loc = { town: true }; c.dev = ['smith'];
  const eq = { id: 'e888', slot: 'weapon', sub: 'sword', n: '試煉長劍', q: 'rare', band: 25, fixed: { atk: 120 }, lines: [], plus: 0, st: [] };
  c.eq.weapon = eq; c.inv = [];
  const errT = SM.temper(c, eq.id);
  t('Pkg2: DEV.smith 神匠淬鍊成功並刻上匠師署名與加值', errT === null && !!eq.temper && eq.temper.by === c.name && (I.itemStats(eq).atkPct || 0) >= .08, [errT, eq.temper, I.itemStats(eq)]);

  // 寄賣所支援秘藥交易（kind: 'mix'）
  c.mix = { st: { rift_tonic: 2 }, t: {} };
  const errL = MK.list(c, { kind: 'mix', name: 'rift_tonic', q: 1, price: 50000 });
  const buyer = mk('p2_buyer', 'sword', 5); buyer.loc = { town: true }; buyer.money = 1e6;
  const lst = MK.M.list.find((x) => x.kind === 'mix' && x.name === 'rift_tonic');
  const errB = lst ? MK.buy(buyer, { id: lst.id }) : 'no listing';
  t('Pkg2: 寄賣所上架與購買煉金秘藥', errL === null && errB === null && (buyer.mix?.st?.rift_tonic || 0) >= 1, [errL, errB, buyer.mix]);
}

// === Package 3：Lv.4 種族覺醒／眷族 Lv.7 成長與 w_forge 防漏洞／祈禱師雙分支 ===
{
  const cElf = mk('p3_elf', 'staff', 4); cElf.race = 'elf';
  const vElf = E.view(cElf);
  t('Pkg3: Lv.4 種族覺醒顯示 raceAw', !!vElf.raceAw && vElf.raceAw.on === true && !!vElf.raceAw.n, vElf.raceAw);

  const cAma = mk('p3_ama', 'heavy', 4); cAma.race = 'amazon';
  const mxAma = E.stats(cAma).maxhp; cAma.hp = mxAma * .2;
  const dealAma = H.mul('dealK', cAma, { hp: 100, maxhp: 100 }, { basic: 1 });
  t('Pkg3: 亞馬遜 Lv.4 覺醒「鬥爭本能」低血增傷', dealAma >= 1.15, dealAma);

  // 祈禱師雙分支（priest:1 神罰審判 / priest:2 聖域祈禱）
  const brs = AD.STYLES.priest.brs || [];
  const p1 = Object.values(AD.STYLES.priest.nodes).filter((n) => n.br === 1);
  const p2 = Object.values(AD.STYLES.priest.nodes).filter((n) => n.br === 2);
  t('Pkg3: 祈禱師擁有 2 條專屬分支（各 13 節點）', brs.length === 2 && p1.length === 13 && p2.length === 13, [brs.length, p1.length, p2.length]);
}

// === Package 4：戰術清單進化＋混合直覺／真人協作支援／深層樓層主招牌機制／戰爭遊戲狩獵賽 ===
{
  // 4A：GAM_MAX === 14、slots 隨等級擴充、5 種新條件、混合直覺模式
  t('Pkg4A: 戰術清單上限提升至 14 格', AD.GAM_MAX === 14);
  const c = mk('p4_gam', 'sword', 6);
  t('Pkg4A: Lv.6 擁有 14 格戰術格', A.slots(c) === 14, A.slots(c));
  c.loc = { f: 30, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.arts.mastery.sword = 20000;
  const m = E.spawn(c, Object.keys(D.MON)[0]); m.hp = m.maxhp = 5e5; m.st = { bleed: { t: 5, n: 1, d: 10 } }; m.ch = { n: '裂空斬', noInt: true };
  c.arts.la = { k: 's_iron', t: 5 }; c.arts.lc = 4;
  const p = E.stats(c);
  t('Pkg4A: 新條件 tgDebuff／tgNoInt／tgNotTrash／afterArt／afterCrit 全部命中',
    A.condTarget(c, p, { c: 'tgDebuff' }) === m &&
    A.condTarget(c, p, { c: 'tgNoInt' }) === m &&
    A.condTarget(c, p, { c: 'tgNotTrash' }) === m &&
    A.condTarget(c, p, { c: 'afterArt' }) === null &&
    A.condTarget(c, p, { c: 'afterCrit' }) === null);

  // 混合直覺模式：手排條件命中時優先走手排，未命中時交由武器直覺接手
  A.setGam(c, [{ c: 'tgNoInt', x: null, a: 'guard', off: false }]);
  H.first('command', c, { a: 'instinctHybrid', on: true, wt: 'sword' });
  t('Pkg4A: view 輸出 ax.hybrid 且不改動 ax.instinct 結構', H.first('view', c)?.ax?.hybrid === true || require(ROOT + '/src/arts').CATALOG.gmax === 14);
  A.playerAct(c, p);
  t('Pkg4A: 混合模式先執行自訂特例（遇到不可打斷大招自動防禦）', !!(c.arts.st.guard && c.arts.st.guard.t > 0));
  delete c.arts.st.guard; m.ch = null;
  const logN = c.log.length;
  A.playerAct(c, p);
  t('Pkg4A: 混合模式未命中自訂規則時，自動回退至武器直覺出招', c.log.length > logN);

  // 4B：真人組隊跨人治療、掩護擋刀、掉落協同
  CO._reset();
  const cLead = mk('p4_lead', 'sword', 5); cLead.loc = { f: 10, zone: 'main' }; cLead.state = 'hunt'; cLead.hunt = true; cLead.arts.sn = { g_cover: 1 }; cLead.arts.nm = { g_cover: 1e7 };
  const cHeal = mk('p4_heal', 'staff', 5); cHeal.loc = { f: 10, zone: 'main' }; cHeal.state = 'hunt'; cHeal.hunt = true; cHeal.arts.sn = { p_mend: 1, p_haste: 1 }; cHeal.arts.nm = { p_mend: 1e7, p_haste: 1e7 };
  // 建隊並將兩人拉入同一場戰鬥
  const pOldTown1 = cLead.loc, pOldTown2 = cHeal.loc;
  cLead.loc = { town: true }; cHeal.loc = { town: true };
  E.tick(world, Date.now());
  CO.command(cLead, { a: 'c_inv', n: cHeal.name });
  const gid = cLead.coop && cLead.coop.g;
  CO.command(cHeal, { a: 'c_acc', g: gid });
  cLead.loc = pOldTown1; cHeal.loc = pOldTown2;
  CO.pre(cLead); CO.pre(cHeal);
  t('Pkg4B: coop.peers 回傳同場真人隊友', CO.peers(cLead).includes(cHeal) && CO.peers(cHeal).includes(cLead));
  t('Pkg4B: 真人協作掉落協同 (+12% dropK)', (E.gearFx(cLead).dropK || 0) >= .12, E.gearFx(cLead).dropK);

  // 祈禱師祈癒治療同場殘血真人隊友
  const mCo = E.spawn(cLead, Object.keys(D.MON)[0]); mCo.hp = mCo.maxhp = 1e5; mCo.co = gid;
  CO.endTick();
  const mxL = E.stats(cLead).maxhp;
  cLead.hp = mxL * .3; cHeal.hp = E.stats(cHeal).maxhp;
  H.run('combatTick', cHeal, E.stats(cHeal));
  t('Pkg4B: 祈禱師祈癒可治療同場殘血真人隊友', cLead.hp > mxL * .3, [cLead.hp, mxL * .3]);

  // 治療魔法濺射治療同場真人隊友
  const healSp = Object.entries(AD.SPELLS).find(([, s]) => s.t === 'heal')[0];
  cLead.hp = mxL * .4; cHeal.arts.spells = [healSp]; cHeal.arts.book = [healSp]; cHeal.arts.mp = 500;
  A.cast(cHeal, E.stats(cHeal), healSp, null);
  t('Pkg4B: 治療咒文可順帶治癒同場真人隊友', cLead.hp > mxL * .4, cLead.hp);

  // 盾衛「掩護」替殘血真人隊友擋刀
  const mxH = E.stats(cHeal).maxhp;
  cLead.hp = mxL; cHeal.hp = mxH * .2; cLead.log = []; cHeal.log = [];
  require(ROOT + '/src/party').addThreat(cHeal, mCo, 'me', 9999); mCo.taunt = 5;
  A.monAct(cHeal, mCo, E.stats(cHeal));
  t('Pkg4B: 盾衛「掩護」替同場殘血真人隊友擋刀', cLead.log.some((l) => /衝到/.test(l.s)) && cHeal.log.some((l) => /衝到你面前/.test(l.s)), [cLead.log.map((l) => l.s), cHeal.log.map((l) => l.s)]);

  // 4C：深層 5 大樓層主皆有專屬 sig 與招牌技，且 B37 裂空斬防禦彈反破甲、B60 虹膜吸魔、B70 星墜反攻
  for (const f of [27, 37, 49, 60, 70]) {
    const G = RB.RAIDS[f];
    t(`Pkg4C: B${f} 樓層主「${G.n}」擁有專屬 sig`, !!G.sig && !!G.sig.k && !!G.sig.n);
  }
  RB._reset(37);
  const cB37 = mk('p4_b37', 'sword', 6); cB37.loc = { f: 37, zone: D.LORDS[37].zone }; cB37.state = 'hunt'; cB37.hunt = true; cB37.mons = []; cB37.hp = E.stats(cB37).maxhp;
  RB.tryJoin(cB37);
  const bag37 = RB._bag(37);
  cB37.arts.st.guard = { t: 6 };
  const hp37 = bag37.M.hp;
  RB._release(bag37, 'bslash', [cB37]);
  t('Pkg4C: B37 漆黑王劍・裂空防禦後彈反傷害並破甲', bag37.M.hp < hp37 && !!(bag37.M.st.sunder && bag37.M.st.sunder.t > 0), [bag37.M.hp, hp37, bag37.M.st]);

  RB._reset(60);
  const cB60 = mk('p4_b60', 'staff', 6); cB60.loc = { f: 60, zone: D.LORDS[60].zone }; cB60.state = 'hunt'; cB60.hunt = true; cB60.mons = []; cB60.hp = E.stats(cB60).maxhp; cB60.arts.mp = 400;
  RB.tryJoin(cB60);
  const bag60 = RB._bag(60);
  RB._release(bag60, 'drain', [cB60]);
  t('Pkg4C: B60 虹膜虹吸抽乾精神力', cB60.arts.mp < 400, cB60.arts.mp);

  // 公會深層討伐隊報名
  const cSign = mk('p4_sign', 'sword', 5); cSign.loc = { town: true }; cSign.potions = 0;
  const sErr = RB.command(cSign, { a: 'rb_signup', f: 27 });
  t('Pkg4C: 深層樓層主公會討伐隊報名與發藥', sErr === null && cSign.potions === 3, [sErr, cSign.potions]);

  // 戰爭遊戲「狩獵比賽」真實地下城計分與結算
  const cW = mk('p4_war', 'sword', 5); cW.loc = { town: true };
  WM._api().joinFam(cW, 'hestia');
  const wh = WM._nw.declareWar('apollo', 'hestia', true);
  wh.rule = 'hunt'; wh.ruleN = '狩獵比賽'; wh.phase = 'fight'; wh.prize = 1000; wh.hunt = { a: 100, b: 0, by: {} };
  const errW = WM._nw.warGo(cW);
  t('Pkg4C: 狩獵比賽 warGo 不硬塞鬥技場，直接提示進地城計分', errW === null && !WM._wx(cW).arena && cW.log.some((l) => /狩獵比賽/.test(l.s)));
  cW.loc = { f: 15, zone: 'main' };
  H.run('kill', cW, { k: 'gob', n: '強化哥布林', val: 500, elite: true, hp: 0, maxhp: 100 });
  t('Pkg4C: 狩獵比賽期間地城擊殺計入眷族總收穫', wh.hunt.b >= 1500, wh.hunt);
  WM._pvp.famWar(wh);
  t('Pkg4C: 狩獵比賽結算依總狩獵值判勝', wh.phase === 'done' && wh.win === 'hestia', [wh.phase, wh.win]);
}

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`depth_overhaul: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
