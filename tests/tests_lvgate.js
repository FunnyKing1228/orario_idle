'use strict';
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_lvgate_tmp';
process.env.ORARIO_LVGATE = '1';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const F = require(ROOT + '/src/fun');
const LG = require(ROOT + '/src/lvgate');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'dagger'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 4; c.exc = 0; c.st = { str: 500, end: 500, dex: 500, agi: 500, mag: 500 }; c.maxFloor = 30; world.chars[id] = c; return c; };
H.run('worldLoad', process.env.DATA_DIR, world);

const day = { n: 1 };
const _wt = H.api.worldTime;
H.api.worldTime = () => { const t = (typeof _wt === 'function' ? _wt() : null) || {}; return Object.assign({}, t, { day: day.n, h: t.h != null ? t.h : 12 }); };

const SOFT = F.LV_NEED[4] - F.EXC_SOFT_GAP; // 1100
t('MAX_LV 7', F.MAX_LV === 7);
t('LV_NEED 5/6', F.LV_NEED[5] === 3600 && F.LV_NEED[6] === 10000);
t('SOFT_GAP 對齊 LOSE', F.EXC_SOFT_GAP === LG.LOSE_EXC && SOFT === 1100);
t('未過關 soft-cap', (() => { const c = mk('cap'); c.exc = 0; F.addExc(c, 2000, '刷'); return c.exc === SOFT && F.excCap(c) === SOFT; })());
t('溢位載入壓回', (() => { const c = mk('over'); c.exc = 1311.55; F.clampExc(c); return c.exc === SOFT; })());
t('未過關不能升', (() => { const c = mk('a'); c.exc = SOFT; return !F.canLevel(c) && !F.lvGateOk(c); })());
t('偉業滿但能力未到 D 不提示', (() => {
  const c = mk('grind0'); c.exc = SOFT;
  c.st = { str: 415, end: 138, dex: 253, agi: 452, mag: 187 };
  LG.onExc(c);
  const v = LG.view(c);
  return !(c.lvGate && c.lvGate.hinted[4]) && v.lvGate.grind && !v.lvGate.near && /磨練/.test(v.lvGate.grindMsg || '');
})());
t('能力未到 D 不能開', (() => {
  const c = mk('grind1'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  c.st = { str: 415, end: 138, dex: 253, agi: 452, mag: 187 };
  const err = LG.begin(c, 4);
  return err === LG.GRIND_MSG && !(c.lvGate && c.lvGate.fight);
})());
t('提示要 soft-cap＋任一項到 D', (() => {
  const c = mk('b');
  c.st = { str: 450, end: 156, dex: 277, agi: 499, mag: 192 }; c.exc = SOFT; LG.onExc(c);
  const early = !(c.lvGate && c.lvGate.hinted[4]);
  c.st.agi = 502; LG.onExc(c); // 只要一項到 D 即可
  const msgs = (c.log || []).map((l) => l.s).join('\n');
  return early && c.lvGate.hinted[4] && /B28/.test(msgs) && !/升級試煉/.test(msgs);
})());
t('偉業未到 soft-cap 不能開', (() => { const c = mk('c0'); c.exc = SOFT - 1; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; return typeof LG.begin(c, 4) === 'string' && !(c.lvGate && c.lvGate.fight); })());
t('soft-cap＋任一項到 D 可開', (() => {
  const c = mk('c1'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  c.st = { str: 450, end: 156, dex: 277, agi: 502, mag: 192 };
  return LG.begin(c, 4) == null && c.lvGate.fight;
})());
t('五圍未齊但一項到 D 可開', (() => {
  const c = mk('one'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  c.st = { str: 450, end: 156, dex: 277, agi: 502, mag: 192 };
  const v = LG.view(c);
  return v.lvGate.near && !v.lvGate.grind && LG.begin(c, 4) == null;
})());
t('錯層不能開', (() => { const c = mk('c'); c.exc = SOFT; c.loc = { f: 10, zone: 'main' }; return typeof LG.begin(c, 4) === 'string'; })());
t('B28 可開四兄弟', (() => { const c = mk('d'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; return LG.begin(c, 4) == null && c.lvGate.fight && LG.living(c).length === 4 && LG.stripPas(c); })());
t('交手中 PAS 關', (() => { const c = mk('e'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; c.eq = { armor: { pas: 'shell', q: 'myth', n: 'x', slot: 'armor', lines: [], enh: {}, fixed: {} } }; LG.begin(c, 4); return E.PAS(c, 'shell') === false; })());
t('清關後可升', (() => { const c = mk('f'); c.exc = 1200; c.lvGate = { cleared: { 4: 1 }, hinted: {}, loses: {} }; return F.lvGateOk(c) && F.canLevel(c) && F.excCap(c) === 1200; })());
t('清關後可堆到 need', (() => {
  const c = mk('f2'); c.exc = SOFT; c.lvGate = { cleared: { 4: 1 }, hinted: {}, loses: {} };
  F.addExc(c, 500, '補');
  return c.exc === 1200 && F.view(c).exc === 1200;
})());
t('打贏補滿偉業可升', (() => {
  const c = mk('g'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = E.stats(c).maxhp;
  LG.begin(c, 4); c.mons = []; LG.checkWin(c);
  return c.lvGate.cleared[4] === 1 && c.lv === 4 && c.exc === 1200 && F.canLevel(c)
    && (c.log || []).some((l) => /偉業補滿/.test(l.s));
})());
t('舊存檔 cleared 補滿', (() => {
  const c = mk('mig'); c.exc = SOFT; c.lvGate = { cleared: { 4: 1 }, hinted: {}, loses: {} };
  LG.topUpClearedExc(c);
  return c.exc === 1200 && F.canLevel(c);
})());
t('失敗扣偉業與冷卻', (() => {
  day.n = 10;
  const c = mk('lose'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'lose');
  return c.exc === SOFT - LG.LOSE_EXC && c.lvGate.cdDay === 17 && LG.onCd(c) && typeof LG.begin(c, 4) === 'string' && !c.lvGate.hinted[4]
    && !(c.log || []).some((l) => /升級試煉/.test(l.s));
})());
t('逃跑也算失敗', (() => {
  day.n = 20;
  const c = mk('flee'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'flee');
  return c.exc === SOFT - LG.LOSE_EXC && LG.onCd(c) && typeof LG.begin(c, 4) === 'string';
})());
t('冷卻結束再提示', (() => {
  day.n = 30;
  const c = mk('rehint'); c.exc = SOFT; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'lose');
  const mid = !c.lvGate.hinted[4] && LG.onCd(c);
  c.exc = SOFT; // 補回被扣的偉業（仍卡 soft-cap）
  day.n = c.lvGate.cdDay; // 冷卻剛好結束
  c.log = [];
  LG.maybeHint(c);
  return mid && !LG.onCd(c) && c.lvGate.hinted[4] && (c.log || []).some((l) => /B28/.test(l.s)) && !(c.log || []).some((l) => /升級試煉/.test(l.s));
})());
t('琉可開', (() => { const c = mk('h'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999; return LG.begin(c, 5) == null && LG.living(c)[0].n === '琉·璃昂'; })());
t('奧塔爾可開', (() => { const c = mk('i'); c.lv = 6; c.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; c.loc = { f: 42, zone: 'main' }; c.hp = 99999; return LG.begin(c, 6) == null && LG.living(c)[0].n === '奧塔爾'; })());
// 開場衝鋒／槍弓先手不能在重算血量前秒掉占位怪（否則 living 空、下一 tick 直接通關）
t('琉開打還在場上', (() => {
  const c = mk('alive5'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999;
  c.arts = c.arts || {}; c.arts.pass = Object.assign({}, c.arts.pass || {}, { b_charge: 1 });
  LG.begin(c, 5);
  const m = LG.living(c)[0];
  return !!m && m.n === '琉·璃昂' && m.hp === m.maxhp && m.hp > 10000 && !m.needScale;
})());
t('奧塔爾開打還在場上', (() => {
  const c = mk('alive6'); c.lv = 6; c.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; c.loc = { f: 42, zone: 'main' }; c.hp = 99999;
  c.arts = c.arts || {}; c.arts.pass = Object.assign({}, c.arts.pass || {}, { b_charge: 1 });
  LG.begin(c, 6);
  const m = LG.living(c)[0];
  return !!m && m.n === '奧塔爾' && m.hp === m.maxhp && m.hp > 10000 && m.regenFlat > 0;
})());
t('琉夜間王牌有演出', (() => {
  const c = mk('show5'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 5);
  const _wt = H.api.worldTime; H.api.worldTime = () => ({ day: 1, h: 22 });
  c.lvGate.windT = 8; c.lvGate.shownStar = 0; c.lvGate.showAt = 0;
  LG.tickRyu(c, E.stats(c));
  H.api.worldTime = _wt;
  const sh = c.lvGateShow;
  return !!sh && sh.theme === 'ryu' && sh.lines.some((l) => /妖精星唱/.test(l.s)) && LG.view(c).lvGateShow;
})());
t('奧塔爾惟尼有演出', (() => {
  const c = mk('show6'); c.lv = 6; c.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; c.loc = { f: 42, zone: 'main' }; c.hp = E.stats(c).maxhp;
  LG.begin(c, 6); const m = LG.living(c)[0]; m.hp = m.maxhp;
  c.lvGate.viniT = 11; c.lvGate.weakT = 0; c.lvGate.shownVini = 0; c.lvGate.showAt = 0;
  LG.tickOttar(c, E.stats(c));
  return c.lvGateShow && c.lvGateShow.theme === 'ottar' && c.lvGateShow.lines.some((l) => /惟尼/.test(l.s));
})());
t('琉血量掛玩家輸出', (() => {
  const weak = mk('w5'); weak.lv = 5; weak.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; weak.loc = { f: 34, zone: 'main' }; weak.hp = 99999;
  weak.st = { str: 120, end: 100, dex: 100, agi: 500, mag: 50 }; // 一項到 D 才能開
  weak.eq = {};
  LG.begin(weak, 5); const mw = LG.living(weak)[0];
  const strong = mk('s5'); strong.lv = 5; strong.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; strong.loc = { f: 34, zone: 'main' }; strong.hp = 99999;
  strong.st = { str: 900, end: 400, dex: 400, agi: 900, mag: 200 };
  strong.eq = {};
  LG.begin(strong, 5); const ms = LG.living(strong)[0];
  return !!mw && !!ms && ms.maxhp > mw.maxhp * 2;
})());
t('無門檻不溢位', (() => { const c = mk('j'); c.lv = 3; c.exc = 0; F.addExc(c, 9999, '刷'); return c.exc === F.LV_NEED[3]; })());
t('琉低血開始詠唱', (() => {
  const c = mk('ryuH'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 5); const m = LG.living(c)[0]; m.hp = m.maxhp * .3; c.lvGate.healCd = 0;
  LG.tickRyu(c, E.stats(c));
  return c.lvGate.healCast > 0 && (c.log || []).some((l) => /諾亞治癒/.test(l.s) && /詠唱/.test(l.s));
})());
t('琉詠唱可打斷', (() => {
  const c = mk('ryuB'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 5); const m = LG.living(c)[0]; m.hp = m.maxhp * .3; c.lvGate.healCd = 0;
  LG.tickRyu(c, E.stats(c));
  const cast0 = c.lvGate.healCast; m.hp -= m.maxhp * .1; // 超過 healBreak
  LG.tickRyu(c, E.stats(c));
  return cast0 > 0 && !(c.lvGate.healCast > 0) && (c.log || []).some((l) => /打斷/.test(l.s));
})());
t('奧塔爾低血狂化', (() => {
  const c = mk('otR'); c.lv = 6; c.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; c.loc = { f: 42, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 6); const m = LG.living(c)[0]; m.hp = m.maxhp * .5;
  c.lvGate.showAt = 0; c.lvGate.shownRage = 0;
  LG.tickOttar(c, E.stats(c));
  return m.rage === 1 && (c.lvGateShow && /戰豬招來/.test(JSON.stringify(c.lvGateShow.lines)) || (c.log || []).some((l) => /戰豬招來/.test(l.s)));
})());
t('奧塔爾惟尼有前搖', (() => {
  const c = mk('otV'); c.lv = 6; c.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; c.loc = { f: 42, zone: 'main' }; c.hp = E.stats(c).maxhp;
  LG.begin(c, 6); const m = LG.living(c)[0]; m.hp = m.maxhp; // 不狂化
  c.lvGate.viniT = 11; c.lvGate.weakT = 0;
  const hp0 = c.hp; LG.tickOttar(c, E.stats(c));
  const casting = c.lvGate.viniCast > 0 && c.hp === hp0;
  while (c.lvGate.viniCast > 0) LG.tickOttar(c, E.stats(c));
  return casting && c.hp < hp0 && (c.log || []).some((l) => /惟尼/.test(l.s));
})());
t('法杖流派琉血量正確縮放且諾亞治癒有次數與實戰DPS封頂', (() => {
  const c = mk('staff5'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP; c.loc = { f: 34, zone: 'main' }; c.hp = 99999;
  c.wt = 'staff'; c.eq = { weapon: { id: 'w1', slot: 'weapon', sub: 'staff', q: 'myth', n: '測杖', fixed: { matk: 8000 }, lines: [{ s: 'crit', tier: 1, v: 1 }, { s: 'critDmg', tier: 1, v: 3 }], enh: {} } };
  const po = LG.playerOut(c);
  LG.begin(c, 5); const m = LG.living(c)[0];
  m.hp = m.maxhp * .3; c.lvGate.healCd = 0; c.lvGate.fightSec = 30; c.lvGate.dealt = 300000; // 10k live DPS
  LG.tickRyu(c, E.stats(c));
  const hpBefore = m.hp;
  while (c.lvGate.healCast > 0) LG.tickRyu(c, E.stats(c));
  const healed = m.hp - hpBefore;
  c.lvGate.healN = LG.FIXED.ryu.healMax; c.lvGate.healCd = 0; m.hp = m.maxhp * .2;
  LG.tickRyu(c, E.stats(c));
  return po.buildK <= 0.45 && healed <= 50000 && !(c.lvGate.healCast > 0);
})());
t('重開無殘留怪時自動清掉 lvGate.fight 不誤罰', (() => {
  const c = mk('orphan'); c.lv = 5; c.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP;
  c.lvGate = { cleared: {}, hinted: {}, loses: {}, cdDay: 0, fight: 1, kind: 'ryu', fromLv: 5 };
  c.mons = [];
  H.run('worldLoad', process.env.DATA_DIR, { chars: { [c.id]: c } });
  return c.lvGate.fight === 0 && c.exc === F.LV_NEED[5] - F.EXC_SOFT_GAP && !LG.onCd(c);
})());
console.log(`lvgate: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
