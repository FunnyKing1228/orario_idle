'use strict';
// 六大後期打磨與深度擴充回歸測試：
// 1. B16–B70 公會主線任務（0 額外流派點數）
// 2. 高階偉業適度放大（Lv.3+）
// 3. B50 深層營地 5 設施＋現場服務＋B51–70 深淵紫套＋紫套名稱修復
// 4. 公會魔物生態研究圖鑑（星級與階級加成）
// 5. 巴別塔二手攤（VIP 櫃／高階秘石特賣／每日 3 次黑市神秘包裹）
// 6. 新發展能力（魔導／神秘／堅壁）與高階覺醒技能（+4）
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_endgame_polish_tmp';
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(path.join(process.env.DATA_DIR, f));

const E = require(ROOT + '/src/engine');
const F = require(ROOT + '/src/fun');
const Q = require(ROOT + '/src/quest');
const VS = require(ROOT + '/src/vsets');
const BT = require(ROOT + '/src/boutique');
const WM = require(ROOT + '/src/world');
const PD = require(ROOT + '/src/partydata');
const MW = require(ROOT + '/src/mwep');
const H = require(ROOT + '/src/hooks');

let ok = 0, bad = 0;
const t = (name, cond, info = '') => {
  if (cond) ok++;
  else { bad++; console.log('FAIL:', name, info); }
};

const world = { chars: {} };
const mk = (id, wep = 'sword') => {
  const c = E.newChar(id, id, wep);
  c.online = true; c.lastSeen = Date.now(); c.log = [];
  world.chars[id] = c;
  return c;
};
H.run('worldLoad', process.env.DATA_DIR, world);

// 1. B16–B70 公會主線任務（0 額外 tp）
{
  const deepQ = Q.QUESTS.filter((q) => (q.g && q.g.f || 0) >= 16);
  t('新增 B16–B70 公會主線任務（>= 10 個）', deepQ.length >= 10, deepQ.length);
  t('最深主線到 B70', Q.QUESTS.some((q) => q.g && q.g.f === 70));
  t('B16–B70 主線不發額外流派點數', deepQ.every((q) => !q.r || !q.r.tp), deepQ.filter((q) => q.r && q.r.tp).map((q) => q.n));
  t('B16–B70 主線都有實際獎勵', deepQ.every((q) => q.r && ((q.r.money || 0) > 0 || q.r.ws)));
}

// 2. 高階偉業適度放大（Lv.1–2 為 1×，Lv.3+ 放大）
{
  const c1 = mk('ex1'), c5 = mk('ex5');
  c1.lv = 1; c5.lv = 5;
  t('Lv.1 excScale 為 1', F.excScale(c1) === 1, F.excScale(c1));
  t('Lv.2 excScale 為 1', F.excScale({ lv: 2 }) === 1);
  t('Lv.5 excScale 顯著放大', F.excScale(c5) >= 6, F.excScale(c5));
  c5.maxFloor = 52; c5.loc = { f: 52, zone: 'main' }; c5.exc = 0;
  F.onKill(c5, { k: 'goblin', n: '強化種・深淵獸', elite: true, lv: 5 });
  t('Lv.5 適層強化種偉業放大', c5.exc >= 6, c5.exc);
}

// 3. B50 深層營地 5 設施＋現場服務＋深淵紫套
{
  const W = WM.W, B50 = WM._b50;
  t('B50 營地有 5 個設施', PD.DEEPCAMP.fac.length === 5, PD.DEEPCAMP.fac.map((x) => x.k));
  const c = mk('b50svc');
  c.maxFloor = 50; c.loc = { f: 50, zone: 'camp' }; c.money = 5e6;
  // 還沒蓋好前不能用
  t('未蓋深層託運站會擋下', typeof E.command(c, { a: 'w_b50ship' }) === 'string');
  // 全部蓋好
  B50.b50View(c);
  for (const fac of PD.DEEPCAMP.fac) { W.b50.fac[fac.k].done = true; W.b50.fac[fac.k].m = fac.m; }
  c.stones = 10000; c.stoneN = 5; c.bag = { '弗摩爾的角': 2 }; c.mats = {};
  const mBefore = c.money;
  t('B50 深層託運成功', E.command(c, { a: 'w_b50ship' }) === null);
  t('託運清空背包並入倉', c.stoneN === 0 && Object.keys(c.bag).length === 0 && c.mats['弗摩爾的角'] === 2 && c.money > mBefore);
  c.hp = 10; if (c.arts) c.arts.mp = 0;
  t('B50 營火燉肉湯成功', E.command(c, { a: 'w_b50meal' }) === null);
  const st = E.stats(c);
  t('燉肉湯回滿 HP/MP 且賦予戰意', c.hp === st.maxhp && (!c.arts || (c.arts.mp === st.maxmp && c.arts.st && c.arts.st.might)));
  // 野戰修理魔劍
  const sw = MW.make('fire', 'hi', 'sword'); sw.mw.dur = 1; c.inv.push(sw);
  t('B50 野戰修魔劍成功', E.command(c, { a: 'w_b50fix' }) === null && sw.mw.dur === sw.mw.max, sw.mw);

  // 紫套：暮影改戒＋B51-70 三套＋bonuses 名稱修復
  t('暮影套改為全職業通用部位（含 ring，無 weapon）', VS.SETS.dusk.slots.includes('ring') && !VS.SETS.dusk.slots.includes('weapon'));
  t('新增 B51–70 三套紫裝', !!(VS.SETS.crystal && VS.SETS.bell && VS.SETS.star));
  const vChar = mk('vchar', 'staff');
  vChar.lv = 6; vChar.maxFloor = 70; vChar.loc = { f: 55, zone: 'crystal' };
  const s0 = E.stats(vChar);
  for (const sl of VS.SETS.crystal.slots) {
    const it = VS.makeViolet(() => .2, 55, 'crystal');
    it.slot = sl; it.n = VS.SETS.crystal.names[sl];
    vChar.eq[sl] = it;
  }
  t('紫晶四件免疫晶石區反傷', VS.crystalK(vChar) === 0);
  const bns = VS.bonuses(vChar);
  t('紫套 bonuses 名稱未被數字覆蓋', bns.length === 2 && typeof bns[0].n === 'string' && bns[0].n.includes('紫晶秘紋'), JSON.stringify(bns));
  const sCry = E.stats(vChar);
  t('紫晶四件提升魔威與精神力上限', sCry.matk > s0.matk && sCry.maxmp > s0.maxmp, JSON.stringify({ matk0: s0.matk, matk1: sCry.matk, mp0: s0.maxmp, mp1: sCry.maxmp }));
  // 沉鐘四件：擊殺縮短武技冷卻
  for (const sl of Object.keys(vChar.eq)) vChar.eq[sl] = null;
  for (const sl of VS.SETS.bell.slots) {
    const it = VS.makeViolet(() => .2, 62, 'bell');
    it.slot = sl; it.n = VS.SETS.bell.names[sl];
    vChar.eq[sl] = it;
  }
  vChar.arts = vChar.arts || { cd: {} }; vChar.arts.cd = { slash: 5 };
  H.run('kill', vChar, { k: 'goblin' });
  t('沉鐘四件擊殺縮短武技 CD 1 秒', vChar.arts.cd.slash === 4, vChar.arts.cd);
  // 墜星四件
  for (const sl of Object.keys(vChar.eq)) vChar.eq[sl] = null;
  for (const sl of VS.SETS.star.slots) {
    const it = VS.makeViolet(() => .2, 68, 'star');
    it.slot = sl; it.n = VS.SETS.star.names[sl];
    vChar.eq[sl] = it;
  }
  const sStar = E.stats(vChar);
  t('墜星四件強化攻擊／魔威／暴傷', sStar.atk > s0.atk && sStar.critDmg > s0.critDmg);
}

// 4. 公會魔物生態研究圖鑑
{
  const c = mk('booker');
  c.book = { goblin: 49 };
  t('49 隻尚未獲得研究星級', E.bookResearch(c).stars === 0);
  c.book = {};
  for (let i = 0; i < 6; i++) c.book['m' + i] = 2000; // 6 × 3★ = 18★ -> 第一階 (15★)
  const r1 = E.bookResearch(c);
  t('18★ 啟動第一階魔物生態研究', r1.stars === 18 && r1.dmg > 0 && r1.val > 0, JSON.stringify(r1));
  for (let i = 6; i < 12; i++) c.book['m' + i] = 2000; // 12 × 3★ = 36★ -> 第二階 (35★)
  const r2 = E.bookResearch(c);
  t('36★ 啟動第二階魔物生態研究（含掉落加成）', r2.stars === 36 && r2.n === '地下城紀錄員' && r2.drop > 0, JSON.stringify(r2));
  const v = E.view(c);
  t('view 輸出 bookRes', !!(v.bookRes && v.bookRes.stars === 36 && v.bookRes.n === '地下城紀錄員'), JSON.stringify(v.bookRes));
}

// 5. 巴別塔二手攤大翻身
{
  const c = mk('btuser');
  c.loc = { town: true }; c.money = 5e7;
  c.maxFloor = 10;
  t('B10 維持 4 件貨架（相容既有測試）', BT.stock(c).length === 4);
  c.maxFloor = 45; c.btq = null;
  t('B45 開啟第 5 個 VIP 特選櫃', BT.stock(c).length === 5);
  E.command(c, { a: 'bt_open' });
  const v1 = E.view(c);
  t('二手攤 view 含秘石特賣與黑市包裹', !!(v1.bt && v1.bt.stones.length === 4 && v1.bt.box && v1.bt.box.left === 3));
  t('購買祝福石成功', E.command(c, { a: 'bt_stone', k: 'bless' }) === null && c.stonesBag.bless === 1);
  t('購買天石 1 顆後該批售罄', E.command(c, { a: 'bt_stone', k: 'star' }) === null && typeof E.command(c, { a: 'bt_stone', k: 'star' }) === 'string');
  t('黑市神秘包裹可拆 3 次，第 4 次擋下',
    E.command(c, { a: 'bt_box' }) === null
    && E.command(c, { a: 'bt_box' }) === null
    && E.command(c, { a: 'bt_box' }) === null
    && typeof E.command(c, { a: 'bt_box' }) === 'string');
}

// 6. 新發展能力（+3）與高階覺醒技能（+4）
{
  t('新增 3 項發展能力', !!(F.DEV.mage && F.DEV.mystery && F.DEV.fortress));
  t('新增 4 項高階覺醒技能', !!(F.SKILLS.lordslayer && F.SKILLS.abysswalk && F.SKILLS.spellweave && F.SKILLS.duelist));
  const c = mk('skchar', 'staff');
  c.lv = 6; c.maxFloor = 55; c.cnt = { goliath: 3, cast: 16000 }; c.rival = { w: 12, l: 0 };
  const sBefore = E.stats(c);
  F.onUpdate(c);
  t('滿足條件於恩惠更新覺醒全部 4 個新技能',
    ['lordslayer', 'abysswalk', 'spellweave', 'duelist'].every((k) => c.skills.includes(k)),
    JSON.stringify(c.skills));
  const sAfter = E.stats(c);
  t('新技能實質強化戰鬥數值', sAfter.matk > sBefore.matk && sAfter.maxhp > sBefore.maxhp && sAfter.critDmg > sBefore.critDmg);
  c.dev = ['mage', 'fortress', 'mystery'];
  const sDev = E.stats(c);
  t('新發展能力（魔導／堅壁／神秘）實質生效', sDev.matk > sAfter.matk && sDev.maxmp > sAfter.maxmp && sDev.dr > sAfter.dr && sDev.block > sAfter.block && sDev.def > sAfter.def && sDev.critDmg > sAfter.critDmg);
}

console.log(`endgame_polish: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
