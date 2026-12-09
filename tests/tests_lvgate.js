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

t('MAX_LV 7', F.MAX_LV === 7);
t('LV_NEED 5/6', F.LV_NEED[5] === 3600 && F.LV_NEED[6] === 10000);
t('未過關不能升', (() => { const c = mk('a'); c.exc = 1200; return !F.canLevel(c) && !F.lvGateOk(c); })());
t('提示只在偉業滿', (() => {
  const c = mk('b');
  c.exc = 1199; LG.onExc(c);
  const early = !(c.lvGate && c.lvGate.hinted[4]);
  c.exc = 1200; LG.onExc(c);
  const msgs = (c.log || []).map((l) => l.s).join('\n');
  return early && c.lvGate.hinted[4] && /B28/.test(msgs) && !/升級試煉/.test(msgs);
})());
t('偉業未滿不能開', (() => { const c = mk('c0'); c.exc = 1100; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; return typeof LG.begin(c, 4) === 'string' && !(c.lvGate && c.lvGate.fight); })());
t('錯層不能開', (() => { const c = mk('c'); c.exc = 1200; c.loc = { f: 10, zone: 'main' }; return typeof LG.begin(c, 4) === 'string'; })());
t('B28 可開四兄弟', (() => { const c = mk('d'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; return LG.begin(c, 4) == null && c.lvGate.fight && LG.living(c).length === 4 && LG.stripPas(c); })());
t('交手中 PAS 關', (() => { const c = mk('e'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = 99999; c.eq = { armor: { pas: 'shell', q: 'myth', n: 'x', slot: 'armor', lines: [], enh: {}, fixed: {} } }; LG.begin(c, 4); return E.PAS(c, 'shell') === false; })());
t('清關後可升', (() => { const c = mk('f'); c.exc = 1200; c.lvGate = { cleared: { 4: 1 }, hinted: {}, loses: {} }; return F.lvGateOk(c) && F.canLevel(c); })());
t('打贏解鎖不清等', (() => { const c = mk('g'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = E.stats(c).maxhp; LG.begin(c, 4); c.mons = []; LG.checkWin(c); return c.lvGate.cleared[4] === 1 && c.lv === 4 && F.canLevel(c); })());
t('失敗扣偉業與冷卻', (() => {
  day.n = 10;
  const c = mk('lose'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'lose');
  return c.exc === 1100 && c.lvGate.cdDay === 17 && LG.onCd(c) && typeof LG.begin(c, 4) === 'string' && !c.lvGate.hinted[4]
    && !(c.log || []).some((l) => /升級試煉/.test(l.s));
})());
t('逃跑也算失敗', (() => {
  day.n = 20;
  const c = mk('flee'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'flee');
  return c.exc === 1100 && LG.onCd(c) && typeof LG.begin(c, 4) === 'string';
})());
t('冷卻結束再提示', (() => {
  day.n = 30;
  const c = mk('rehint'); c.exc = 1200; c.loc = { f: 28, zone: 'main' }; c.hp = 99999;
  LG.begin(c, 4); LG.end(c, 'lose');
  const mid = !c.lvGate.hinted[4] && LG.onCd(c);
  c.exc = 1200; // 補回被扣的偉業
  day.n = c.lvGate.cdDay; // 冷卻剛好結束
  c.log = [];
  LG.maybeHint(c);
  return mid && !LG.onCd(c) && c.lvGate.hinted[4] && (c.log || []).some((l) => /B28/.test(l.s)) && !(c.log || []).some((l) => /升級試煉/.test(l.s));
})());
t('琉可開', (() => { const c = mk('h'); c.lv = 5; c.exc = 3600; c.loc = { f: 34, zone: 'main' }; c.hp = 99999; return LG.begin(c, 5) == null && LG.living(c)[0].n === '琉·璃昂'; })());
t('奧塔爾可開', (() => { const c = mk('i'); c.lv = 6; c.exc = 10000; c.loc = { f: 42, zone: 'main' }; c.hp = 99999; return LG.begin(c, 6) == null && LG.living(c)[0].n === '奧塔爾'; })());
console.log(`lvgate: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
