'use strict';
// R4 魔劍武器（12-08）：買、普攻帶屬性、自己放魔法、耐久、送修
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_mwep_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), MW = require(ROOT + '/src/mwep');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
// 商品
const sv = MW.shopView();
t('七種武器、至少兩個等級、三種屬性', sv.subs.length === 7 && Object.keys(sv.g).length >= 2 && Object.keys(sv.el).length === 3);
t('價錢都有、上等比較貴', MW.SUBS.every((s) => sv.g.lo.cost[s] > 0 && sv.g.hi.cost[s] > sv.g.lo.cost[s]), JSON.stringify(sv.g));
t('架子上每種都有基本屬性文字', MW.SUBS.every((s) => /攻擊/.test(sv.g.lo.st[s]) && /攻擊/.test(sv.g.hi.st[s])), JSON.stringify(sv.g.lo.st));
for (const s of MW.SUBS) for (const g of ['lo', 'hi']) { const it = MW.make('ice', g, s); t(`${s}/${g} 沒有負屬性`, it && Object.values(it.fixed).every((v) => v > 0), it && it.fixed); }
{ const it = MW.make('fire', 'lo', 'sword'), R = MW.refOf('sword', 'lo'); t('數值是訂做品的 85%', Math.abs(it.fixed.atk - R.fixed.atk * .85) < .01 && it.cost === R.cost * 1.5, [it.fixed, R.fixed]); }
// 買
const c = E.newChar('mw', 'mw', 'sword'); c.log = []; c.online = true; c.loc = { town: true };
c.money = 100; t('錢不夠買不了', E.command(c, { a: 'mw_buy', g: 'lo', el: 'fire', sub: 'sword' }) === '法利不夠。');
c.money = 5e6; t('買得到', E.command(c, { a: 'mw_buy', g: 'lo', el: 'fire', sub: 'sword' }) === null && c.money === 5e6 - 1.2e6, c.money);
const it = c.inv.find((x) => x.mw); t('在背包裡', !!it && it.n === '炎之魔劍（劍）');
t('亂買被擋', E.command(c, { a: 'mw_buy', g: 'zz', el: 'fire', sub: 'sword' }) === '沒有這種魔劍。');
t('裝得上', E.equip(c, it.id) === null && c.eq.weapon === it);
const iv = E.itemView(it, true, 'weapon'); t('畫面有魔劍資料', iv.mw && iv.mw.el === '炎' && iv.mw.dur === 300 && iv.mw.k === 4, iv.mw);
// 實戰：普攻帶屬性（打得到弱點）、自己放魔法、扣耐久
c.maxFloor = 12; c.potions = 50; c.lv = 3; for (const k of ['str', 'end', 'dex', 'agi']) c.st[k] = 900; c.hp = E.stats(c).maxhp;
const world = { chars: { mw: c } }; t('出發', E.goDungeon(c, 10, 'wood') == null);
let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
t('跑 20 分鐘沒錯誤', !err, err);
const L = c.log.map((l) => l.s).join('\n');
t('普攻打出炎屬性', /（火・(弱點！|抗性)）/.test(L) || /炎/.test(L), L.slice(-500));
t('自己放出魔法', L.includes('劍身噴出一道火流'), '');
t('耐久扣了', it.mw.dur < 300, it.mw.dur);
// 用完裂開：不再帶屬性、不再放
it.mw.dur = 1; c.mons = []; c._mwCd = 0;
const R0 = c.log.length; for (let i = 0; i < 1200 && it.mw.dur > 0; i++) E.tick(world, Date.now());
t('最後一發後裂開', it.mw.dur === 0 && c.log.some((l) => l.s.includes('裂開了')), [it.mw.dur, c.loc, c.log.length, R0, c.log.slice(-3).map((l) => l.s)]);
t('裂了就沒有屬性', !MW.live(c) && require(ROOT + '/src/hooks').first('weaponEl', c) === undefined);
// 送修
E.townReturn ? E.townReturn(c) : null; c.loc = { town: true }; c.mons = [];
const fc = MW.fixCost(it); t('整把送修 ₣300,000', fc === 300000, fc);
const m0 = c.money; t('送修', E.command(c, { a: 'mw_fix', id: it.id }) === null && it.mw.dur === 300 && c.money === m0 - fc);
t('修好的不用再修', E.command(c, { a: 'mw_fix', id: it.id }) === '這把不用修。');
// 沒拿魔劍的人不受影響
const c2 = E.newChar('nm', 'nm', 'sword'); t('一般的劍沒有屬性', require(ROOT + '/src/hooks').first('weaponEl', c2) === undefined);
{ const o = MW.make('fire', 'lo', 'sword'); o.mw.max = 120; o.mw.dur = 20; MW.up(o); t('舊魔劍升級：120→300 發、剩下的補上', o.mw.max === 300 && o.mw.dur === 200, o.mw);
  o.mw.dur = 150; t('用掉一半：送修 ₣150,000', MW.fixCost(o) === 150000, MW.fixCost(o));
  const h = MW.make('ice', 'hi', 'spear'); t('上等 600 發', h.mw.max === 600 && h.mw.dur === 600); h.mw.dur = 0; t('上等整把送修 ₣3,000,000', MW.fixCost(h) === 3000000); }
console.log(`mwep: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
