'use strict';
// 身上的加成（行動列的標籤）、市場和懸賞的文字池
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_buffs_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata'), F = require(ROOT + '/src/fun');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('bf', 'bf', 'sword'); c.online = true; c.loc = { town: true }; world.chars.bf = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const LV = () => WM._pvp.lightView(c);

// 沒有主神、沒吃飯、沒有祝福：什麼都沒有
{ const v = LV(); t('一開始沒有加成', !v.wb && !v.meal && !v.perk, JSON.stringify({ wb: v.wb, meal: v.meal, perk: v.perk })); }

// 眷族的加成
c.wd.god = 'hestia';
{ const v = LV(); t('眷族的加成：名字和內容', v.perk && v.perk.n === WD.FAMS.hestia.perk.n && v.perk.d.length > 5, JSON.stringify(v.perk)); }

// 餐點
c.wd.meal = { k: 'stew' };
{ const v = LV(); t('餐點：名字和效果', v.meal === WD.MEALS.stew.n && v.mealD === WD.MEALS.stew.d, v.meal + ' / ' + v.mealD); }

// 世界的祝福：剩幾分鐘、效果寫出百分比，強的版本 ×1.5
c.wbuff = { until: Date.now() + 90 * 60e3, m: 1 };
{ const v = LV(); t('祝福：剩餘分鐘', v.wb && v.wb.min >= 89 && v.wb.min <= 90, v.wb && v.wb.min);
  t('祝福：效果照 WB 寫', v.wb && v.wb.d.includes(`裝備掉落 +${Math.round(F.WB.s.dropK * 100)}%`) && v.wb.d.includes('B19 以後的探索'), v.wb && v.wb.d); }
c.wbuff.m = 1.5;
{ const v = LV(); t('強的祝福：數字 ×1.5', v.wb && v.wb.d.includes(`裝備掉落 +${Math.round(F.WB.s.dropK * 150)}%`), v.wb && v.wb.d); }
c.wbuff.until = Date.now() - 1;
{ const v = LV(); t('祝福過期就不見', !v.wb); }

// 市場漲跌新聞：每句都用「{m}」包起來（多種素材時引號才會成對）、各至少 7 句
for (const k of ['market_crash', 'market_rise']) {
  const L = WD.NEWS[k];
  t(`${k} 至少 7 句`, L.length >= 7, L.length);
  t(`${k} 素材都用「」包好`, L.every((s) => s.includes('「{m}」') && s.includes('{why}')));
  const filled = L.map((s) => s.replace('{m}', 'A」「B').replace('{why}', 'X'));
  t(`${k} 代入多種素材後引號成對`, filled.every((s) => (s.match(/「/g) || []).length === (s.match(/」/g) || []).length));
}
// 懸賞告示：一律寫發懸賞的人
for (const [k, L] of Object.entries(WD.BOUNTY_TXT)) t(`懸賞 ${k}：都用 {fam} 開頭、至少 8 句`, L.length >= 8 && L.every((s) => s.startsWith('{fam}：')), L.length);
// 本部被找麻煩：各至少 6 句，不寫「他」
for (const [k, L] of Object.entries(WD.HARASS)) t(`騷擾 ${k}：至少 6 句`, L.length >= 6, L.length);
t('騷擾：遇襲的家人不寫成「他」', !WD.HARASS.ambush.some((s) => /把他|他打/.test(s)));

// 更新恩惠時主神的台詞：每位至少 8 句（塔納托斯話少，5 句），不重複
{ const all = { ...WD.FAMS, ...WD.NEWFAMS };
  for (const [k, F] of Object.entries(all)) { const U = F.up || []; t(`${F.god} 的更新台詞夠多`, U.length >= (k === 'thanatos' ? 5 : 8), U.length); t(`${F.god} 的更新台詞不重複`, new Set(U).size === U.length); } }
// 回城時路人的反應（依 Lv）、NPC 隊友出發時的台詞
for (const [lv, L] of Object.entries(WD.FAME)) t(`Lv.${lv} 的路人反應至少 7 句`, L.length >= 7 && new Set(L).size === L.length, L.length);
for (const [k, L] of Object.entries(WD.PARTY_L)) t(`隊友（${k}）出發台詞至少 6 句`, L.length >= 6 && new Set(L).size === L.length, L.length);
// NPC 冒險者的台詞：每種個性每個場合至少 3 句、不重複；買藥一定有價錢；不寫「他／她」（NPC 不分性別寫）
for (const [k, P] of Object.entries(WD.PERS)) for (const [j, L] of Object.entries(P.L)) {
  t(`${k}.${j} 至少 3 句、不重複`, L.length >= 3 && new Set(L).size === L.length, L.length);
  if (j === 'trade') t(`${k}.trade 都有價錢`, L.every((s) => s.includes('{p}')));
  t(`${k}.${j} 不寫他／她`, !L.some((s) => /(?<!其)[他她]/.test(s)), L.find((s) => /(?<!其)[他她]/.test(s)));
}
console.log(`buffs: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
