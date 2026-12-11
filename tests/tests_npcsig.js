'use strict';
// Lv5+ 個性技：解鎖、穩定種子、具名覆寫、薄效果
const path = require('path').join(__dirname, '..', 'src') + '/';
const SG = require(path + 'npcsig');
const WD = require(path + 'worlddata');
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

// 同 id 穩定
{
  const a = { id: 'sig_a', n: '甲', lv: 5, role: 'front', wt: 'sword', pers: 'serious', best: 30, fam: 'hestia' };
  const b = { id: 'sig_a', n: '甲', lv: 5, role: 'front', wt: 'sword', pers: 'serious', best: 30, fam: 'hestia' };
  const sa = SG.sigPick(a), sb = SG.sigPick(b);
  t('同 id 穩定', sa && sb && sa.k === sb.k && sa.n === sb.n, [sa, sb]);
  t('有招名與一句', !!(sa.n && sa.d && sa.fx), sa);
}

// Lv4 不解鎖
{
  const n = { id: 'sig_low', n: '低', lv: 4, role: 'heal', wt: 'staff', pers: 'gentle', best: 10 };
  t('Lv4 ensure 為空', SG.ensure(n) == null && !n.sig);
  n.lv = 5;
  const s = SG.unlock(n, false);
  t('升到 Lv5 解鎖', !!(s && n.sig && n.sig.k === s.k), n.sig);
}

// 具名覆寫
{
  for (const [id, o] of Object.entries(WD.SIG_OF)) {
    const n = { id, n: id, lv: 5, role: 'front', wt: 'sword', pers: 'cold', best: 40, fam: 'loki' };
    const s = SG.sigPick(n);
    t(`具名 ${id}`, s && s.k === o.k && s.n === o.n && s.d === o.d, s);
  }
}

// migrate：已有 Lv5 無 sig
{
  const L = [
    { id: 'm1', n: '一', lv: 5, role: 'back', wt: 'bow', pers: 'hot', best: 20 },
    { id: 'm2', n: '二', lv: 3, role: 'front', wt: 'sword', pers: 'serious', best: 5 },
    { id: 'm3', n: '三', lv: 6, role: 'heal', wt: 'staff', pers: 'gentle', best: 28, sig: { k: 'massHeal', n: '舊', d: '舊', fx: { healK: 1.1 } } },
  ];
  const n = SG.migrateAll(L);
  t('migrate 只補缺的', n === 1 && L[0].sig && L[0].sig.k && L[1].sig == null && L[2].sig.n === '舊', L.map((x) => x.sig && x.sig.n));
}

// 候選池：治療偏 massHeal／fieldGrace
{
  const n = { id: 'heal_pool', n: '奶', lv: 5, role: 'heal', wt: 'staff', pers: 'gentle', best: 12 };
  const C = SG.candidates(n).map((p) => p.k);
  t('治療候選含廣域／領域', C.includes('massHeal') || C.includes('fieldGrace') || C.includes('bloodOath'), C);
}

// 薄效果讀取
{
  const n = { id: 'n01', n: '瑟', lv: 6, role: 'front', wt: 'spear', pers: 'cold', best: 40 };
  SG.ensure(n);
  t('n01 凍原號令', n.sig && n.sig.n === '凍原號令' && n.sig.fx.teamTaken < 1, n.sig);
  t('allyAtkK 預設', SG.allyAtkK(n, {}) >= 1);
  const tank = { id: 'n02', n: '盾', lv: 5, role: 'front', wt: 'heavy', pers: 'serious', best: 25 };
  SG.ensure(tank);
  t('鐵壁減傷', SG.allyTakenK(tank) < 1, SG.allyTakenK(tank));
}

// 同原型不同殼仍可撞原型但不應全服同名（抽樣）
{
  const names = new Set();
  for (let i = 0; i < 40; i++) {
    const n = { id: 'v' + i, n: 'V' + i, lv: 5, role: i % 2 ? 'heal' : 'front', wt: i % 3 ? 'staff' : 'sword', pers: ['hot', 'cold', 'gentle', 'serious'][i % 4], best: 10 + i };
    names.add(SG.sigPick(n).n);
  }
  t('40 人招名多樣性', names.size >= 8, names.size);
}

console.log(`npcsig: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
