// 換裝方案：記下好幾套裝備；同一件裝可以掛在多套裡，一換就幫你穿上
'use strict';
const H = require('./hooks');
const I = require('./items');
const E = () => require('./engine');
const MAX = 6;

function ensure(c) {
  if (!Array.isArray(c.loadouts)) c.loadouts = [];
  return c.loadouts;
}

function snapshot(c) {
  const slots = {};
  for (const sl of I.SLOTS) {
    const it = c.eq && c.eq[sl];
    if (it) slots[sl] = it.id;
  }
  return slots;
}

function findOwned(c, id) {
  id = String(id);
  for (const sl of I.SLOTS) {
    const it = c.eq && c.eq[sl];
    if (it && String(it.id) === id) return { it, where: 'eq', slot: sl };
  }
  const i = (c.inv || []).findIndex((x) => x && String(x.id) === id);
  if (i >= 0) return { it: c.inv[i], where: 'inv', i };
  return null;
}

function save(c, m) {
  if (c.mons && c.mons.length) return '戰鬥中不能存換裝方案。';
  const L = ensure(c);
  const i = m.i != null ? Math.floor(+m.i) : -1;
  const n = String(m.n || '').trim().slice(0, 12) || `方案 ${L.length + 1}`;
  const slots = snapshot(c);
  if (!Object.keys(slots).length) return '身上沒有裝備可以存。';
  if (i >= 0 && i < L.length) {
    L[i] = { n: n || L[i].n, slots };
  } else {
    if (L.length >= MAX) return `最多存 ${MAX} 套。`;
    L.push({ n, slots });
  }
  c.invVer = (c.invVer || 0) + 1;
  H.api.log(c, 'sys', `換裝方案「${L[i >= 0 && i < L.length ? i : L.length - 1].n}」已記住。`);
  return null;
}

function apply(c, m) {
  if (c.mons && c.mons.length) return '戰鬥中不能換裝。';
  if (!c.loc || !c.loc.town) return '要在地面才能一鍵換裝。';
  const L = ensure(c);
  const i = Math.floor(+m.i);
  if (!(i >= 0 && i < L.length)) return '沒有這套方案。';
  const plan = L[i], Eng = E();
  // 先全部卸到背包（空間不夠就停）
  for (const sl of [...I.SLOTS]) {
    if (!c.eq[sl]) continue;
    const err = Eng.unequip(c, sl);
    if (err) return err;
  }
  let ok = 0, miss = 0;
  for (const sl of I.SLOTS) {
    const id = plan.slots[sl]; if (!id) continue;
    const r = findOwned(c, id);
    if (!r) { miss++; continue; }
    if (r.where === 'eq' && r.slot === sl) { ok++; continue; }
    // 若還穿在別格（理論上已卸空），或在背包
    if (r.where === 'eq') {
      const err = Eng.unequip(c, r.slot); if (err) return err;
    }
    // 副手武器：若方案記在 shield 且是武器，用 equipOff
    const it = findOwned(c, id);
    if (!it || it.where !== 'inv') { miss++; continue; }
    let err;
    if (sl === 'shield' && it.it.slot === 'weapon') err = Eng.equipOff(c, id);
    else {
      // 目標格可能與物品 slot 不同（不該發生）；照物品自己的 slot 裝
      err = Eng.equip(c, id);
    }
    if (err) { miss++; continue; }
    ok++;
  }
  c.invVer = (c.invVer || 0) + 1;
  H.api.log(c, 'sys', `換上「${plan.n}」（${ok} 件${miss ? `，缺 ${miss} 件` : ''}）。`);
  return null;
}

function rename(c, m) {
  const L = ensure(c);
  const i = Math.floor(+m.i);
  if (!(i >= 0 && i < L.length)) return '沒有這套方案。';
  const n = String(m.n || '').trim().slice(0, 12);
  if (!n) return '要有名字。';
  L[i].n = n;
  c.invVer = (c.invVer || 0) + 1;
  return null;
}

function del(c, m) {
  const L = ensure(c);
  const i = Math.floor(+m.i);
  if (!(i >= 0 && i < L.length)) return '沒有這套方案。';
  const n = L[i].n;
  L.splice(i, 1);
  c.invVer = (c.invVer || 0) + 1;
  H.api.log(c, 'sys', `刪掉換裝方案「${n}」。`);
  return null;
}

function view(c) {
  const L = ensure(c);
  const owned = new Set();
  for (const sl of I.SLOTS) if (c.eq && c.eq[sl]) owned.add(String(c.eq[sl].id));
  for (const it of c.inv || []) if (it) owned.add(String(it.id));
  return {
    max: MAX,
    list: L.map((x, i) => {
      const ids = Object.values(x.slots || {});
      const have = ids.filter((id) => owned.has(String(id))).length;
      return { i, n: x.n, nSlot: ids.length, have, slots: x.slots };
    }),
  };
}

H.on('view', (c) => ({ loadouts: view(c) }));
H.on('command', (c, m) => {
  if (m.a === 'loadoutSave') return save(c, m);
  if (m.a === 'loadoutApply') return apply(c, m);
  if (m.a === 'loadoutDel') return del(c, m);
  if (m.a === 'loadoutRename') return rename(c, m);
});

module.exports = { save, apply, del, rename, view, MAX, snapshot };
