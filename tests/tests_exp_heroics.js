'use strict';
// 遠征熱血演出＋奇幻光環 Buff＋先鋒擋刀＋聖域急癒＋王牌馳援＋功臣榜測試
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-exphero-'));
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), X = require(ROOT + '/src/expsquad');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const world = { chars: {} };
const c = E.newChar('eh', '熱血測', 'sword');
c.online = true; c.log = []; c.loc = { town: true }; c.lv = 4; c.maxFloor = 30; c.money = 1e7;
c.st = { str: 600, end: 400, dex: 400, agi: 400, mag: 300 };
c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
world.chars.eh = c;
H.run('worldLoad', dir, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), W = A.W, PX = WM._pexp;

// 準備一支含 Lv.6 王牌、Lv.5 先鋒、Lv.5 治療、Lv.5 法師的豪華眷族
const team = W.npcs.filter((x) => x.st !== 'dead' && x.fam !== 'thanatos').slice(0, 12);
team.forEach((n, i) => {
  n.fam = 'hestia'; n.st = 'town'; n.trap = 0;
  if (i === 0) { n.lv = 6; n.role = 'front'; n.alias = '凍原之槍'; n.sig = { n: '凍原號令' }; }
  else if (i === 1) { n.lv = 5; n.role = 'front'; n.alias = '不動之壁'; n.sig = { n: '不動之壁' }; }
  else if (i === 2) { n.lv = 5; n.role = 'heal'; n.alias = '星屑詠者'; }
  else if (i === 3) { n.lv = 5; n.role = 'back'; n.wt = 'staff'; n.alias = '蒼炎賢者'; }
  else { n.lv = 4; n.role = i % 3 === 0 ? 'heal' : i % 2 === 0 ? 'front' : 'back'; }
});

const baseSt = E.stats(c);
const err = PX.pexpStart(c, 32, 80, Math.min(10, PX.corpsCap(c)));
t('成立豪華遠征', err === null, err);
const x = PX.pexpOf(c);
c.loc = { f: 30, zone: 'main' }; c.state = 'hunt'; c.hunt = true;
const mob1 = { id: 1, k: 'ogre', n: '深層食人魔', lv: 30, hp: 50000, maxhp: 50000, atk: 500, def: 10, spd: 50, dex: 50, val: 100, atb: 0, age: 0, st: {}, ag: {}, ch: { n: '碎地重擊', int: true, t: 2 } };
const mob2 = { id: 2, k: 'ogre', n: '深層魔狼', lv: 30, hp: 50000, maxhp: 50000, atk: 400, def: 10, spd: 50, dex: 50, val: 100, atb: 0, age: 0, st: {}, ag: {} };
c.mons = [mob1, mob2];
H.run('combatTick', c, baseSt);
t('小隊編成完成', !!(x.sq && x.sq.squads.length >= 2));

// 1. 奇幻光環總覽與數值實裝
const auras = X.aurasOf(x.sq);
const ks = auras.map((a) => a.k);
t('具備魔導附刃／晨曦聖域／靈泉回響／疾風祝禱／第一級威壓',
  ['mage', 'field', 'mana', 'haste', 'ace'].every((k) => ks.includes(k)), ks);
const buffSt = E.stats(c);
t('遠征奇幻光環實際提升攻擊、速度、暴擊、暴傷',
  buffSt.atk > baseSt.atk && buffSt.spd > baseSt.spd && buffSt.crit > baseSt.crit && buffSt.critDmg > baseSt.critDmg,
  { atk: [baseSt.atk, buffSt.atk], spd: [baseSt.spd, buffSt.spd], crit: [baseSt.crit, buffSt.crit], cdmg: [baseSt.critDmg, buffSt.critDmg] });

// 2. 戰旗號令、穹頂光壁、靈泉回響、聖域淨化、王牌馳援破招
c.hp = Math.round(buffSt.maxhp * 0.55);
c.arts = c.arts || { mp: 0, st: {} };
c.arts.mp = 10;
c.arts.st.poison = { t: 10, v: 5 };
const pendBefore = JSON.stringify(c.pend);
x.sq.t = 3;
H.run('combatTick', c, buffSt);
t('靈泉回響回復精神力', c.arts.mp > 10, c.arts.mp);
t('聖域淨化自動驅散中毒', !c.arts.st.poison, c.arts.st);
t('指揮官觸發戰旗號令', x.sq.rally > 0 && X.aurasOf(x.sq).some((a) => a.k === 'rally'), x.sq.rally);
t('法師觸發穹頂光壁並額外減傷', x.sq.aegis > 0 && X.aurasOf(x.sq).some((a) => a.k === 'aegis'), x.sq.aegis);
t('第一級王牌馳援打斷蓄力並造成傷害', !mob1.ch && mob1.hp < 50000, { ch: mob1.ch, hp: mob1.hp });
t('王牌馳援寫進主戰鬥紀錄且不額外刷成長', c.log.some((l) => /【王牌馳援】/.test(l.s)) && JSON.stringify(c.pend) === pendBefore, c.log.map((l) => l.s));

// 3. 先鋒護衛：替你擋下致命重擊
const rawDmg = Math.round(buffSt.maxhp * 0.6);
const blk = X.interceptHit(c, mob1, rawDmg, buffSt);
t('先鋒擋下至少 68% 致命傷害', blk >= Math.round(rawDmg * 0.68), { rawDmg, blk });
t('先鋒護衛寫進主戰鬥紀錄與即時高光', c.log.some((l) => /【先鋒護衛】/.test(l.s)) && x.sq.spot && x.sq.spot.kind === 'tank', x.sq.spot);
t('先鋒護衛有冷卻不會連發', X.interceptHit(c, mob1, rawDmg, buffSt) === 0);

// 4. 聖域急癒：跌破 40% 血立刻急拉並淨化
c.hp = Math.round(buffSt.maxhp * 0.20);
c.arts.st.burn = { t: 8, v: 5 };
const healed = X.emergencyHeal(c, x.sq);
t('聖域急癒把殘血拉回安全線並解灼燒', healed && c.hp > buffSt.maxhp * 0.55 && !c.arts.st.burn, { hp: c.hp, max: buffSt.maxhp });
t('聖域急癒寫進主戰鬥紀錄與即時高光', c.log.some((l) => /【聖域急癒】/.test(l.s)) && x.sq.spot && x.sq.spot.kind === 'heal', x.sq.spot);
t('聖域急癒有冷卻不會連發', !X.emergencyHeal(c, x.sq));

// 5. 畫面 view 與結算功臣榜 MVP
const V = X.view(c);
t('畫面送出 auras、spot、成員 alias 與小隊扛傷／治療',
  V && V.auras.length >= 5 && V.spot && V.squads.some((q) => q.mem.some((m) => m.alias)) && V.squads.some((q) => q.tank > 0));
const res = X.settle(x);
t('結算含三大 MVP 功臣榜與本趟名場面',
  res && res.mvp && res.mvp.tank && res.mvp.tank.guardN >= 1 && res.mvp.heal && res.mvp.heal.saveN >= 1 && res.mvp.ace && res.mvp.ace.breakN >= 1 && res.hi.length >= 2,
  res);

console.log(`exp_heroics: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
