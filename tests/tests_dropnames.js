'use strict';
// R3：掉落的名字變成一池子（照樓層的怪和素材），屬性、亂數順序都不變
const ROOT = require('path').join(__dirname, '..');
const I = require(ROOT + '/src/items'), DN = require(ROOT + '/src/dropnames');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
// 固定種子的亂數
const seeded = (s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
// 亂數用量不變：同一個種子，rollDrop 之後下一個亂數一樣（跟不取名的 makeItem 路徑比）
{ const r1 = seeded(7), r2 = seeded(7); let same = true;
  const orig = DN.flavor; for (let i = 0; i < 300; i++) { I.rollDrop(r1, 5, true); } 
  require.cache[require.resolve(ROOT + '/src/dropnames')].exports.flavor = (it) => it.n;
  for (let i = 0; i < 300; i++) { I.rollDrop(r2, 5, true); }
  require.cache[require.resolve(ROOT + '/src/dropnames')].exports.flavor = orig;
  same = r1() === r2(); t('取名不吃亂數', same); }
const all = [];
for (const f of [1, 3, 5, 8, 12, 17, 22, 30, 40]) for (let i = 0; i < 300; i++) { const it = I.rollDrop(seeded(f * 1000 + i), f, true); if (it) all.push(it); }
// 神匠／名品／紫裝套都有自己的名字與固定屬性，不走 dropnames 規則
const plain = all.filter((x) => x.q !== 'myth' && x.q !== 'named' && x.q !== 'violet' && !x.vset);
t('有掉落可以檢查', plain.length > 1000, plain.length);
const base = (it) => (it.form ? null : I.baseName(it.slot, it.sub, it.band));
t('名字結尾還是原本的種類', plain.every((it) => { const b = base(it); return !b || it.n.endsWith(b); }), plain.filter((it) => base(it) && !it.n.endsWith(base(it))).slice(0, 3).map((x) => x.n));
t('屬性照舊（固定屬性＝原本的基本值）', plain.filter((x) => x.slot !== 'weapon').every((it) => JSON.stringify(it.fixed) === JSON.stringify(I.baseStats(it.slot, it.sub, it.band))));
const names = new Set(plain.map((x) => x.n)), bases = new Set(plain.map((x) => x.slot + x.sub + x.band));
t('名字比種類多很多', names.size > bases.size * 2, [names.size, bases.size]);
const P5 = DN.partsAt(5);
t('B5 的素材名來自那一層的怪', P5.includes('針兔角') && P5.includes('蜥蜴鱗'), P5);
t('不拿耳朵、舌頭取名', !Object.keys(require(ROOT + '/src/data').FLOORS).some((f) => DN.partsAt(+f).some((s) => /耳朵|舌頭|鱗粉/.test(s))));
const withPart = plain.filter((it) => DN.partsAt(it.f).some((p) => it.n.startsWith(p))).length / plain.length;
t('大約 3 成帶素材名', withPart > .2 && withPart < .4, withPart);
const same = plain.filter((it) => it.n === (it.form ? it.n : base(it))).length / plain.length;
t('大約 4 成照舊', same > .3 && same < .5, same);
{ const it = { id: 'abc', f: 5, q: 'rare', n: '鋼長槍', slot: 'weapon' }; t('同一件取名固定', DN.flavor(it) === DN.flavor(it)); }
t('神匠、名品不改名', DN.flavor({ id: 'x', f: 5, q: 'myth', n: '牙刃' }) === '牙刃' && DN.flavor({ id: 'y', f: 5, q: 'named', n: '某名品' }) === '某名品');
t('地面的東西不改名', DN.flavor({ id: 'z', f: 0, q: 'rare', n: '鋼盾', slot: 'shield' }) === '鋼盾');
console.log(`${pass} 通過，${fail} 失敗`);
