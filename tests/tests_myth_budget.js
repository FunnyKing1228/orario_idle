// 神匠副屬預算：同層未強化時應明顯高於名匠（金）詞條
process.env.DATA_DIR = __dirname + '/P_mythbud_tmp';
require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const I = require('../src/items');
let ok = 0, bad = 0;
const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };

const rnd = Math.random;
const F = 47;
const myth = I.makeNamed(rnd, F);
t('B47 神匠 5 條全 T1', myth.lines.length === I.MYTH_N && myth.lines.every((l) => l.tier === 1 && l.myth === I.MYTH_LINE_VER), JSON.stringify(myth.lines));
t('B47 神匠有攻速詞條', myth.lines.some((l) => l.s === 'speedPct' || l.s === 'speed2'), myth.lines.map((l) => l.s).join(','));

const band = I.bandOf(F);
const mb = I.mythAffixBudget(myth);
t('神匠預算 ≥ 5×溢價', mb + 1e-9 >= I.MYTH_N * I.MYTH_LINE_K, mb);

// 同層名匠短刀：平均／強勢（6 條 T1）未強化
let sum = 0, n = 400;
for (let i = 0; i < n; i++) sum += I.namedAffixBudget(I.makeItem(rnd, { slot: 'weapon', sub: 'dagger', band, q: 'named', f: F }));
const avgNamed = sum / n;
const strong = I.makeItem(() => 0.99, { slot: 'weapon', sub: 'dagger', band, q: 'named', f: F });
strong.lines = ['atkPct', 'crit', 'critDmg', 'armorPen', 'speedPct', 'killHeal'].map((s) => {
  const A = I.AFFIX[s];
  let v = A.v[0];
  if (A.unit === 'flat') v = Math.max(1, Math.round(v * (.6 + .4 * band)));
  return { s, tier: 1, v };
});
const sb = I.namedAffixBudget(strong);
t('神匠預算 > 同層名匠平均', mb > avgNamed * 1.5, `myth=${mb.toFixed(2)} avgNamed=${avgNamed.toFixed(2)}`);
t('神匠預算 ≥ 同層名匠 6×T1', mb + 1e-9 >= sb, `myth=${mb.toFixed(2)} strong6=${sb.toFixed(2)}`);

// 舊存檔詞條會升版重鋪
const old = I.makeNamed(rnd, F);
old.lines = old.lines.map((l) => ({ ...l, myth: 1, tier: 2, v: l.v * .5 }));
old.fixed = { atk: 1 }; // 故意弄壞，確認 mythFix 會重算 fixed
t('舊神匠升版', I.mythFix(old) === 1 && old.lines.length === I.MYTH_N && old.lines.every((l) => l.myth === I.MYTH_LINE_VER) && old.fixed.atk > 1);

const st = I.itemStats(myth);
t('B47 牙匕攻速明顯高於底材', (st.speedPct || 0) >= .18, st.speedPct);
t('B47 牙匕攻擊% 高於舊版 29%', (st.atkPct || 0) >= .35, st.atkPct);

console.log(`myth_budget: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
