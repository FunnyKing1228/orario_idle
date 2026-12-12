// 歐拉麗・文字掛機版：裝備系統（照 SAO 的做法：9 格、五種品質、額外屬性、強化、魔石）
// 純資料＋純函式；隨機數由呼叫的人傳進來（引擎和模擬器共用）
'use strict';

// ---------------- 欄位 ----------------
const SLOTS = ['weapon', 'shield', 'armor', 'head', 'hands', 'feet', 'neck', 'ear', 'ring'];
const SLOTN = { weapon: '武器', shield: '副手', armor: '鎧甲', head: '頭盔', hands: '手套', feet: '鞋子', neck: '項鍊', ear: '耳環', ring: '戒指' };
const ACC = new Set(['neck', 'ear', 'ring']);

// ---------------- 品質（SAO：正品／上品／極品／名品／珍品）----------------
// lines：額外屬性條數範圍；enh：最多強化幾次；price：賣價倍率；color：介面顏色
const QUALITY = {
  // base：基本屬性（底材的攻擊、防禦…）的倍率，顏色越高越強（2026-12-06）
  plain: { n: '正品', lines: [0, 0], enh: 4, price: 1, color: 'plain', base: 1 },
  fine:  { n: '上品', lines: [1, 2], enh: 6, price: 2, color: 'fine', base: 1.1 },
  rare:  { n: '極品', lines: [3, 4], enh: 8, price: 5, color: 'rare', base: 1.25 },
  set:   { n: '珍品', lines: [2, 3], enh: 8, price: 8, color: 'set', base: 1.3 },
  violet:{ n: '紫裝', lines: [3, 4], enh: 9, price: 12, color: 'violet', base: 1.35 }, // B40+ 主題套裝；成套才有區域答案
  named: { n: '名品', lines: [4, 4], enh: 10, price: 20, color: 'named', base: 1.4 },  // 金色：4 條，可以用魔石
  myth:  { n: '神匠', lines: [5, 5], enh: 10, price: 50, color: 'myth', base: 1.5 },   // 紅色：被動＋出廠 5 條溢價流派詞條（不能用魔石重洗）
};
const QORDER = ['plain', 'fine', 'rare', 'set', 'violet', 'named', 'myth'];
const MAX_LINES = { fine: 3, rare: 5, set: 4, violet: 4, named: 6, myth: 5 }; // 添石最多加到幾條（神匠仍不能用魔石）

// ---------------- 樓層帶：B1–2 第 1 帶 … B11–12 第 6 帶 ----------------
// B18 以前照舊（最多 8 帶，B17–18 不變）；B19 起接著往上：B19–20 帶 9……B50 帶 24、B60 帶 29
const bandOf = (f) => f <= 18 ? Math.min(8, Math.max(1, Math.ceil(f / 2))) : Math.min(35, Math.ceil((f - 2) / 2));
// 2026-12-09：無圖地帶延伸到 B60（帶數上限 30）；12-10 延伸到 B70（上限 35）
const BAND_PRE = ['', '粗製', '鐵', '鋼', '精鋼', '黑鐵', '秘銀', '精金', '山銅', '魔鋼', '龍骨', '星鐵', '蒼鋼', '緋金', '黑曜', '玄鐵', '金剛', '天鋼', '魔金', '冥鐵', '聖銀', '龍鱗', '深淵', '神鋼', '天鐵', '神金', '回響', '裂縫', '紫晶', '深瞳', '無圖', '沉鐘', '古鋼', '隕鐵', '星骸', '墜星'];
const ACC_PRE = ['', '銅', '銀', '金', '白金', '魔晶', '秘銀', '精金', '山銅', '翡翠', '紅玉', '藍玉', '月長石', '星辰', '龍眼', '虹晶', '黑珍珠', '琥珀', '天青', '緋晶', '冥晶', '聖晶', '龍晶', '神晶', '天晶', '星晶', '殘響', '縫晶', '瞳晶', '虛晶', '無圖晶', '沉鐘晶', '古鐘晶', '隕星晶', '星骸晶', '墜星晶'];

// ---------------- 底材（正品的固定屬性，照帶數成長）----------------
// 武器四型沿用原本的戰鬥特色；重武器是雙手，不能拿盾
const WEAPON_T = {
  dagger: { noun: '短刀', atk: .8, spd: .05, crit: .02 },
  sword:  { noun: '單手劍', atk: 1 },
  heavy:  { noun: '大劍', atk: 1.6, spd: -.08, twoHand: true },
  spear:  { noun: '長槍', atk: 1.1, dex: 20 },
  bow:    { noun: '弓', atk: 1.0, crit: .04, dex: 15, twoHand: true }, // 2026-12-09：暴擊／命中偏高，雙手
  fist:   { noun: '拳套', atk: .95, spd: .04, crit: .02, twoHand: true }, // 2026-12-09：出手偏快，雙手
  staff:  { noun: '法杖', atk: .6, mag: true, twoHand: true }, // 2026-12-08 R1：魔法威力、精神力上限照階長
};
// 武器的「型」（2026-12-08 R2）：同一種武器底下的不同樣式。第一個是基本型。
// atkK／fx：B19 起掉落的型才有這些差異（攻擊少一點、換一個小特色；沒有負屬性）；B1–18 的掉落只換名字（紅線：數值照舊）。
// re：商店、訂做的裝備照名字歸到哪一型（數值照表上寫的）
const WFORM = {
  dagger: [{ k: 'dag', n: '短刀' }, { k: 'twin', n: '雙刀', atkK: .9, fx: { speedPct: .05 }, re: /雙/ }, { k: 'stil', n: '刺刀', atkK: .9, fx: { crit: .04 }, re: /刺|影刃/ }, { k: 'katar', n: '拳刃', atkK: .91, fx: { critDmg: .18 }, re: /拳刃/ }],
  sword:  [{ k: 'blade', n: '單手劍' }, { k: 'rapier', n: '細劍', atkK: .88, fx: { speedPct: .03, dex: 3 }, re: /細劍|刺劍/ }, { k: 'saber', n: '彎刀', atkK: .92, fx: { crit: .03 }, re: /彎刀|刀$/ }, { k: 'katana', n: '太刀', atkK: .93, fx: { crit: .03, critDmg: .16 }, re: /太刀/ }],
  heavy:  [{ k: 'gs', n: '大劍' }, { k: 'axe', n: '戰斧', atkK: .93, fx: { crit: .04 }, re: /斧/ }, { k: 'maul', n: '戰鎚', atkK: .92, fx: { armorPen: .08 }, re: /鎚|錘/ }, { k: 'scythe', n: '戰鐮', atkK: .91, fx: { armorPen: .1, leech: .02 }, re: /鐮/ }],
  spear:  [{ k: 'lance', n: '長槍' }, { k: 'halb', n: '戟', atkK: .92, fx: { aoeDmg: .1 }, re: /戟/ }, { k: 'pike', n: '長矛', atkK: .94, fx: { dex: 4 }, re: /矛/ }, { k: 'twin', n: '雙頭槍', atkK: .9, fx: { speedPct: .06, crit: .02 }, re: /雙頭槍/ }],
  bow:    [{ k: 'bow', n: '弓' }, { k: 'short', n: '短弓', atkK: .9, fx: { speedPct: .05 }, re: /短弓/ }, { k: 'long', n: '長弓', atkK: .92, fx: { crit: .03 }, re: /長弓|翼弓/ }, { k: 'xbow', n: '連弩', atkK: .91, fx: { armorPen: .1, speedPct: .03 }, re: /弩/ }],
  fist:   [{ k: 'glove', n: '拳套' }, { k: 'knuck', n: '指虎', atkK: .9, fx: { crit: .04 }, re: /指虎|纏手/ }, { k: 'claw', n: '爪刃', atkK: .92, fx: { armorPen: .08 }, re: /爪/ }, { k: 'cestus', n: '鐵凱臂甲', atkK: .93, fx: { defPct: .06, hpPct: .05 }, re: /臂甲/ }],
  staff:  [{ k: 'rod', n: '法杖' }, { k: 'wand', n: '短杖', atkK: .9, fx: { speedPct: .05 }, re: /短杖/ }, { k: 'long', n: '長杖', atkK: .9, fx: { mpPct: .08 }, re: /長杖|骨杖/ }, { k: 'astro', n: '星象儀杖', atkK: .92, fx: { magPct: .08, crit: .03 }, re: /星象/ }],
};
// 職業專屬副手（放在 shield 欄，B19 起混入掉落，也可工坊打造；法師配魔導書、弓手配魔石箭袋）
const OFFHAND_T = {
  tome:   { noun: '魔導書', req: 'staff', d: '法師專屬副手：大幅強化魔力、精神力與詠唱節奏（詠唱時間 −12%）。' },
  quiver: { noun: '魔石箭袋', req: 'bow', d: '弓手專屬副手：強化暴傷與破甲，普攻有 28% 機率追加一發魔石連射箭。' },
};
const formsOf = (sub) => WFORM[sub] || [];
const formOf = (it) => formsOf(it.sub).find((F) => F.k === it.form) || formsOf(it.sub)[0] || null;
// 商店、訂做的裝備：照名字歸型
const formByName = (sub, n) => { const L = formsOf(sub); return (L.find((F) => F.re && F.re.test(n)) || L[0] || {}).k || ''; };
// 不吃亂數的雜湊（B1–18 用：不能改變掉落的亂數順序）
const hashS = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
// 隨機掉落的武器／副手種類：法杖／弓／拳／魔導書／魔石箭袋從 B19 起才混進來（B1–18 的掉落照舊，紅線）
const DROP_SUBS = (slot, f) => {
  if (slot === 'weapon' && !(f >= 19)) return Object.keys(WEAPON_T).filter((k) => k !== 'staff' && k !== 'bow' && k !== 'fist');
  if (slot === 'shield') return f >= 19 ? ['', 'tome', 'quiver'] : [''];
  return subsOf(slot);
};
const W_ATK = [0, 4, 7, 11, 16, 22, 30, 40, 52]; for (let b = 9; b <= 35; b++) W_ATK[b] = Math.round(W_ATK[b - 1] * 1.12); // 帶 9 以後每帶 ×1.12（無圖到 B60＝帶 29）
const ARMOR_T = {
  heavy: { noun: '板甲', def: 1, spd: -.06 },
  mid:   { noun: '鎖子甲', def: .7 },
  light: { noun: '皮甲', def: .45, evade: .02 },
};
const A_DEF = [0, 2, 4, 7, 10, 14, 18, 23, 29]; for (let b = 9; b <= 35; b++) A_DEF[b] = Math.round(A_DEF[b - 1] * 1.12);
function baseStats(slot, sub, b) {
  const o = rawBase(slot, sub, b);
  for (const k of Object.keys(o)) if (o[k] < 0) delete o[k]; // 不要負面詞條
  return o;
}
function rawBase(slot, sub, b) {
  switch (slot) {
    case 'weapon': { const t = WEAPON_T[sub]; return { atk: Math.round(W_ATK[b] * t.atk), ...(t.spd ? { speedPct: t.spd } : {}), ...(t.crit ? { crit: t.crit } : {}), ...(t.dex ? { dex: t.dex } : {}), ...(t.mag ? { magPct: Math.round((.04 + .012 * b) * 1000) / 1000, mpPct: Math.round((.04 + .008 * b) * 1000) / 1000 } : {}) }; } // bow：crit／dex 已在 WEAPON_T
    case 'shield':
      if (sub === 'tome') return { def: Math.round(A_DEF[b] * .25 * 10) / 10, magPct: Math.round((.06 + .012 * Math.min(b, 18)) * 1000) / 1000, mpPct: Math.round((.08 + .01 * Math.min(b, 18)) * 1000) / 1000, mpRegen: Math.round((.004 + .0005 * Math.min(b, 12)) * 10000) / 10000 };
      if (sub === 'quiver') return { def: Math.round(A_DEF[b] * .2 * 10) / 10, crit: Math.round((.03 + .004 * Math.min(b, 12)) * 1000) / 1000, critDmg: Math.round((.14 + .015 * Math.min(b, 18)) * 1000) / 1000, armorPen: Math.round((.06 + .01 * Math.min(b, 16)) * 1000) / 1000 };
      return { def: Math.round(A_DEF[b] * .5 * 10) / 10, block: .04 + .01 * Math.min(b, 12), speedPct: -.06 };
    case 'armor': { const t = ARMOR_T[sub]; return { def: Math.round(A_DEF[b] * t.def * 10) / 10, ...(t.spd ? { speedPct: t.spd } : {}), ...(t.evade ? { evade: t.evade } : {}) }; }
    case 'head': return { def: Math.round(A_DEF[b] * .3 * 10) / 10, hp: 4 * b };
    case 'hands': return { atk: Math.max(1, Math.round(W_ATK[b] * .15)) };
    case 'feet': return { def: Math.round(A_DEF[b] * .2 * 10) / 10, speedPct: .02 };
    case 'neck': return { hp: 6 * b };
    case 'ear': return { regenPct: .001 * Math.min(b, 12) };
    case 'ring': return { crit: .01 + .004 * Math.min(b, 12) };
  }
  return {};
}
function baseName(slot, sub, b) {
  if (slot === 'weapon') return BAND_PRE[b] + WEAPON_T[sub].noun;
  if (slot === 'armor') return BAND_PRE[b] + ARMOR_T[sub].noun;
  if (slot === 'shield' && OFFHAND_T[sub]) return BAND_PRE[b] + OFFHAND_T[sub].noun;
  const noun = { shield: '盾', head: '頭盔', hands: '手套', feet: '靴', neck: '項鍊', ear: '耳環', ring: '戒指' }[slot];
  return (ACC.has(slot) ? ACC_PRE[b] : BAND_PRE[b]) + noun;
}
const subsOf = (slot) => slot === 'weapon' ? Object.keys(WEAPON_T) : slot === 'armor' ? Object.keys(ARMOR_T) : [''];

// ---------------- 額外屬性（從 SAO 的屬性表挑掛機用得到的）----------------
// cat：SAO 的分類；slots：能出現在哪些欄位；v：第 1 階～第 5 階的上限（第 1 階最強），會再乘帶數係數
const AFFIX = {
  atk:       { n: '攻擊力',     cat: 'attack',  unit: 'flat', v: [8, 6, 4.5, 3, 2],          scale: 1, slots: ['weapon', 'hands', 'ring'] },
  atkPct:    { n: '攻擊',       cat: 'attack',  unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['weapon', 'hands', 'neck', 'ring'] },
  armorPen:  { n: '無視防禦',   cat: 'attack',  unit: 'pct',  v: [.3, .22, .15, .1, .05],     slots: ['weapon', 'hands'] },
  aoeDmg:    { n: '範圍傷害',   cat: 'attack',  unit: 'pct',  v: [.4, .3, .2, .12, .06],      slots: ['weapon', 'hands', 'neck'] },
  crit:      { n: '暴擊率',     cat: 'crit',    unit: 'pct',  v: [.06, .045, .03, .02, .01],  slots: ['weapon', 'hands', 'head', 'ring', 'ear'] },
  critDmg:   { n: '暴擊傷害',   cat: 'crit',    unit: 'pct',  v: [.4, .3, .2, .12, .06],      slots: ['weapon', 'hands', 'neck', 'ring'] },
  speedPct:  { n: '攻速',       cat: 'speed',   unit: 'pct',  v: [.1, .075, .05, .03, .015],  slots: ['weapon', 'hands', 'feet', 'ring', 'ear'] },
  def:       { n: '防禦',       cat: 'defense', unit: 'flat', v: [5, 4, 3, 2, 1],             scale: 1, slots: ['shield', 'armor', 'head', 'feet'] },
  defPct:    { n: '防禦',       cat: 'defense', unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['shield', 'armor', 'head', 'feet', 'neck'] },
  evade:     { n: '迴避',       cat: 'defense', unit: 'pct',  v: [.05, .04, .03, .02, .01],   slots: ['armor', 'feet', 'head', 'ear'] },
  block:     { n: '格擋率',     cat: 'defense', unit: 'pct',  v: [.1, .08, .06, .04, .02],    slots: ['shield'] },
  dmgTaken:  { n: '減傷',       cat: 'defense', unit: 'pct',  v: [.08, .06, .045, .03, .015], slots: ['shield', 'armor', 'neck'] },
  hp:        { n: 'HP',         cat: 'life',    unit: 'flat', v: [15, 11, 7.5, 5, 2.5], // 專家 C1（2026-12-07）：×0.5，頂裝也要顧血
                        scale: 1, slots: ['armor', 'head', 'feet', 'neck', 'ear', 'shield'] },
  hpPct:     { n: 'HP',         cat: 'life',    unit: 'pct',  v: [.12, .09, .06, .04, .02],   slots: ['armor', 'head', 'neck', 'ear'] },
  regenPct:  { n: '自然回復',   cat: 'life',    unit: 'pct',  v: [.006, .0045, .003, .002, .001], slots: ['armor', 'neck', 'ear', 'head'] },
  killHeal:  { n: '擊殺回復',   cat: 'life',    unit: 'flat', v: [8, 6, 4, 3, 2],             scale: 1, slots: ['weapon', 'ring', 'neck', 'hands'] },
  potionHeal:{ n: '藥水回復量', cat: 'utility', unit: 'pct',  v: [.3, .22, .15, .1, .05],     slots: ['neck', 'ear', 'ring', 'armor'] },
  travel:    { n: '移動速度',   cat: 'utility', unit: 'pct',  v: [.2, .15, .1, .07, .04],     slots: ['feet', 'ear'] },
  lure:      { n: '引怪',       cat: 'utility', unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['neck', 'ear', 'ring'] },
  val:       { n: '賣價',       cat: 'utility', unit: 'pct',  v: [.1, .08, .06, .04, .02],    slots: ['ring', 'neck', 'ear'] },
  // R5 飾品效果（12-08）：只在帶 9 以上（B19 起）才會出現——B1–18 的詞條池和亂數完全照舊。效果在 accfx.js
  leech:     { n: '吸血',       cat: 'life',    unit: 'pct',  v: [.05, .035, .025, .018, .01], slots: ['ring', 'neck', 'weapon', 'hands'], minB: 9 },
  counter:   { n: '反擊',       cat: 'defense', unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['ring', 'ear', 'neck', 'shield', 'armor'], minB: 9 },
  mpRegen:   { n: '魔力回復',   cat: 'life',    unit: 'pct',  v: [.008, .006, .004, .003, .002], slots: ['neck', 'ear', 'ring'], minB: 9 },
  dropK:     { n: '掉落率',     cat: 'utility', unit: 'pct',  v: [.2, .15, .1, .07, .04],     slots: ['ring', 'neck', 'ear'], minB: 9 },
  stairs:    { n: '探索',       cat: 'utility', unit: 'pct',  v: [.2, .15, .1, .07, .04],     slots: ['ear', 'neck', 'feet'], minB: 9 },
  vsStrong:  { n: '強敵傷害',   cat: 'attack',  unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['ring', 'neck', 'weapon', 'hands'], minB: 9 },
  stRes:     { n: '狀態抗性',   cat: 'resist',  unit: 'pct',  v: [.3, .22, .15, .1, .05],     slots: ['ear', 'ring', 'neck', 'head', 'armor'], minB: 9 },
  // 2026-12-09：深層詞條擴充（minB 9，B1–18 亂數池不動）——法師／熟練／休息也要有得換
  magPct:    { n: '魔法威力',   cat: 'attack',  unit: 'pct',  v: [.15, .11, .08, .05, .03],   slots: ['weapon', 'neck', 'ear', 'ring'], minB: 9 },
  mpPct:     { n: '精神力上限', cat: 'life',    unit: 'pct',  v: [.12, .09, .06, .04, .02],   slots: ['weapon', 'neck', 'ear'], minB: 9 },
  masteryK:  { n: '熟練度',     cat: 'utility', unit: 'pct',  v: [.2, .15, .1, .07, .04],     slots: ['weapon', 'hands', 'ear', 'ring'], minB: 9 },
  restK:     { n: '休息回復',   cat: 'life',    unit: 'pct',  v: [.2, .15, .1, .07, .04],     slots: ['armor', 'head', 'neck'], minB: 9 },
  // 深層才開的部位擴充（獨立 key 避免動到 B1–18 的 slots；戰鬥時併進同名屬性）
  critDmg2:  { n: '暴擊傷害',   cat: 'crit',    unit: 'pct',  v: [.4, .3, .2, .12, .06],      slots: ['ear', 'head'], minB: 9, as: 'critDmg' },
  armorPen2: { n: '無視防禦',   cat: 'attack',  unit: 'pct',  v: [.3, .22, .15, .1, .05],     slots: ['ring'], minB: 9, as: 'armorPen' },
  speed2:    { n: '攻速',       cat: 'speed',   unit: 'pct',  v: [.1, .075, .05, .03, .015],  slots: ['head', 'neck'], minB: 9, as: 'speedPct' },
  dmgTaken2: { n: '減傷',       cat: 'defense', unit: 'pct',  v: [.08, .06, .045, .03, .015], slots: ['head', 'feet'], minB: 9, as: 'dmgTaken' },
  // 2026-12-12：流派專屬深度詞條（全數 minB 9，B1–18 紅線不動）——詠唱／戰技／異常／冷卻／治癒
  castSpd:   { n: '詠唱加速',   cat: 'speed',   unit: 'pct',  v: [.18, .14, .1, .06, .03],    slots: ['weapon', 'shield', 'neck', 'ear', 'ring'], minB: 9 },
  skillDmg:  { n: '戰技威力',   cat: 'attack',  unit: 'pct',  v: [.16, .12, .08, .05, .03],   slots: ['weapon', 'hands', 'ring'], minB: 9 },
  dotDmg:    { n: '異常增傷',   cat: 'attack',  unit: 'pct',  v: [.28, .21, .15, .1, .05],    slots: ['weapon', 'hands', 'ear', 'ring'], minB: 9 },
  cdr:       { n: '冷卻縮減',   cat: 'utility', unit: 'pct',  v: [.1, .075, .05, .035, .02],  slots: ['head', 'neck', 'ear'], minB: 9 },
  healPow:   { n: '治癒強度',   cat: 'life',    unit: 'pct',  v: [.22, .16, .12, .08, .04],   slots: ['weapon', 'shield', 'head', 'neck'], minB: 9 },
};
const affAs = (k) => (AFFIX[k] && AFFIX[k].as) || k;
const affOk = (k, slot, b) => AFFIX[k].slots.includes(slot) && (!AFFIX[k].minB || b >= AFFIX[k].minB);
const CATN = { attack: '攻擊', crit: '暴擊', speed: '速度', defense: '防禦', life: '生命', resist: '抗性', utility: '輔助' };
// 階級機率：第 5 階最常見
const TIER_W = [4, 10, 22, 30, 34];
// 平的數值照帶數放大，百分比不放大
const flatK = (b) => .6 + .4 * b;

function pickW(rnd, ws) { let r = rnd() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return i; } return ws.length - 1; }
function pick(rnd, a) { return a[Math.floor(rnd() * a.length)]; }

function rollValue(rnd, s, tier, b) {
  const A = AFFIX[s], hi = A.v[tier - 1], lo = tier < 5 ? A.v[tier] : hi * .5;
  let v = lo + (hi - lo) * rnd();
  if (A.unit === 'flat') v = Math.max(1, Math.round(v * flatK(b)));
  else v = Math.round(v * 1000) / 1000;
  return v;
}
function rollLine(rnd, slot, b, exclude = [], cat = null) {
  const taken = new Set(exclude.map(affAs));
  const pool = Object.keys(AFFIX).filter((k) => affOk(k, slot, b) && !taken.has(affAs(k)) && (!cat || AFFIX[k].cat === cat));
  if (!pool.length) return null;
  const s = pick(rnd, pool), tier = pickW(rnd, TIER_W) + 1;
  const l = { s, tier, v: rollValue(rnd, s, tier, b) }; if (s === 'hp') l.h2 = 1;
  return l;
}
// C1 遷移：舊裝備的 HP 平屬性減半（新的 HP 詞條有 h2 記號）；舊神匠補出廠詞條
function c1Fix(it) {
  let n = 0;
  for (const l of (it && it.lines) || []) if (l.s === 'hp' && !l.h2) { l.v = Math.round(l.v * 5) / 10; l.h2 = 1; n++; }
  n += mythFix(it);
  return n;
}
// 指定詞條（鍛冶）：階級照常隨機
function rollLineOf(rnd, s, b) { const tier = pickW(rnd, TIER_W) + 1, l = { s, tier, v: rollValue(rnd, s, tier, b) }; if (s === 'hp') l.h2 = 1; return l; }
function rollLines(rnd, slot, b, n) {
  const out = [];
  for (let i = 0; i < n; i++) { const l = rollLine(rnd, slot, b, out.map((x) => x.s)); if (l) out.push(l); }
  return out;
}

// ---------------- 神匠：每層一件的傳說裝備，固定屬性＋一個改變打法的被動（PASSIVE）----------------
// 被動的效果寫在 arts.js／engine.js（搜尋 PAS(c, 'xxx')）
const PASSIVE = {
  exec:   { n: '處刑', d: '打中 HP 不到 20% 的怪直接收掉（樓層主、強敵除外）；每收掉一隻，下一刀立刻出手。' },
  exec2:  { n: '深層處刑', d: '打中 HP 不到 25% 的怪直接收掉（樓層主、強敵除外）；每收掉一隻，下一刀立刻出手。', up: '處刑門檻 20%→25%' },
  first:  { n: '踏光', d: '每有新的怪出現，你一定先出手。（冰原會凍住，除非進化或抗寒）' },
  first2: { n: '破霜踏光', d: '每有新的怪出現，你一定先出手——冰原也一樣。', up: '冰原也能先出手' },
  tail:   { n: '斷尾', d: '受到致命傷時撐住，HP 回到 40%（每 3 分鐘一次）。' },
  tail2:  { n: '再生斷尾', d: '受到致命傷時撐住，HP 回到 50%（每 2.5 分鐘一次）。', up: '回血 40%→50%；冷卻 3 分→2.5 分' },
  guard:  { n: '守門', d: '格擋時把擋下的傷害 ×2 打回去，並讓那隻怪暈眩 1 秒。' },
  guard2: { n: '深層守門', d: '格擋時把擋下的傷害 ×2.5 打回去，並讓那隻怪暈眩 1.5 秒。', up: '反傷 ×2→×2.5；暈眩 1→1.5 秒' },
  ambush: { n: '暗殺', d: '對還沒出手過的怪，攻擊必定暴擊；對強化種、稀有怪、樓層主傷害再 ×2。（闇之森的怪一出現就醒著）' },
  ambush2:{ n: '深闇暗殺', d: '未出手的怪必定暴擊；已出手的怪仍有一半機率暗殺。對鎧甲怪再 ×1.25；強化種／稀有／樓層主 ×2。', up: '已出手怪半機率暗殺；鎧甲怪再 ×1.25；闇之森不預醒' },
  shadow: { n: '影分身', d: '每第三下普攻，影子會在另一隻怪身上重複一次（×0.8）。只有一隻時影子打同一隻。' },
  shadow2:{ n: '深層影分身', d: '每第二下普攻，影子會在另一隻怪身上重複一次（×1.0）。只有一隻時影子打同一隻。', up: '每三下→每二下；影子傷害 ×0.8→×1.0' },
  lure:   { n: '誘蝶', d: '稀有怪出現的機率 ×3，每次同時出現的怪 +1。（熔岩裡多引怪會多被烤）' },
  lure2:  { n: '選蝶', d: '稀有怪 ×3，強化種較常出現；不再多塞普通怪。熔岩裡不會因為引怪被多燙。', up: '強化種較常出現；不多塞普通怪；熔岩不多燙' },
  shell:  { n: '硬殼', d: '每一下最多只會打掉你 12% 的最大 HP（競技場潮湧裡放寬到 18%）。多段連擊會各算一下，比較磨得動；樓層主也吃硬殼，但會連擊磨穿。不是深層入場券——撐防禦也能打，硬殼是更穩的選擇。' },
  shell2: { n: '深層硬殼', d: '每一下最多 10% 最大 HP（競技場 12%）。多段連擊仍各算一下；樓層主也吃硬殼。', up: '每下上限 12%→10%（競技場 18%→12%）' },
  king:   { n: '不退之王', d: '每打倒一隻怪攻擊 +1.5%（最多 +30%）；一下被打掉 10% 以上的 HP 會掉 5 層，回地面歸零。' },
  king2:  { n: '不退深王', d: '每打倒一隻怪攻擊 +2%（最多 +40%）；被重擊改掉 3 層，回地面歸零。', up: '每層 +1.5%→+2%（頂 30%→40%）；重擊掉層 5→3' },
  quake:  { n: '震地', d: '大劍第三下的橫掃會讓所有怪暈眩 1.5 秒。' },
  quake2: { n: '深層震地', d: '大劍第三下的橫掃會讓所有怪暈眩 2.5 秒。', up: '暈眩 1.5→2.5 秒' },
  rage:   { n: '狂暴', d: 'HP 低於一半時出手速度 +40%。' },
  rage2:  { n: '深層狂暴', d: 'HP 低於 60% 時出手速度 +55%。', up: '觸發 50%→60% HP；攻速 +40%→+55%' },
  swarm:  { n: '蟲群', d: '場上每多一隻怪，攻擊 +8%（最多 +40%）。' },
  swarm2: { n: '深層蟲群', d: '場上每多一隻怪，攻擊 +10%（最多 +50%）。', up: '每怪 +8%→+10%（頂 40%→50%）' },
  tide:   { n: '潮汐', d: '每被打中一次，下一次攻擊 +25%（最多疊 3 層，出手就用掉）。' },
  tide2:  { n: '深層潮汐', d: '每被打中一次，下一次攻擊 +30%（最多疊 4 層，出手就用掉）。', up: '每層 +25%→+30%；最多 3→4 層' },
  mirror: { n: '鏡晶', d: '受到的傷害有 15% 會彈回打你的怪。' },
  mirror2:{ n: '深層鏡晶', d: '受到的傷害有 22% 會彈回打你的怪。', up: '反彈 15%→22%' },
  reap:   { n: '收割', d: '打倒一隻怪時，場上其他的怪受到那隻最大 HP 15% 的傷害（不會因此倒下）。' },
  reap2:  { n: '深層收割', d: '打倒一隻怪時，場上其他的怪受到那隻最大 HP 22% 的傷害（不會因此倒下）。', up: '波及 15%→22% 最大 HP' },
  ember:  { n: '餘燼', d: '暴擊時，場上其他的怪受到這一擊 30% 的燒傷。' },
  ember2: { n: '深層餘燼', d: '暴擊時，場上其他的怪受到這一擊 40% 的燒傷。', up: '燒傷 30%→40%' },
  giant:  { n: '巨眼', d: '對強化種、稀有怪、樓層主傷害 +40%，受到它們的傷害 -20%。' },
  giant2: { n: '深層巨眼', d: '對強化種、稀有怪、樓層主傷害 +55%，受到它們的傷害 -30%。', up: '輸出 +40%→+55%；減傷 20%→30%' },
  scale:  { n: '逆鱗', d: '被打中的傷害會存起來，下一次長槍刺中時把存的 ×2 一起打出去（最多存最大 HP 的 1.5 倍）。' },
  scale2: { n: '深層逆鱗', d: '被打中的傷害會存起來，下一次長槍刺中時把存的 ×2.5 一起打出去（最多存最大 HP 的 2 倍）。', up: '釋放 ×2→×2.5；上限 1.5→2 倍最大 HP' },
  // 2026-12-12：八種全新流派被動（補齊法師／弓／拳／控場／吸血／盾坦／縮 CD，大幅減少神匠重複撞車）
  echo:   { n: '魔導殘響', d: '施放攻擊魔法時有 22% 機率迸發免費殘響，立即再打出 45% 魔攻追擊。' },
  echo2:  { n: '深層魔導殘響', d: '施放攻擊魔法時有 35% 機率迸發免費殘響，立即再打出 65% 魔攻追擊。', up: '觸發 22%→35%；殘響威力 45%→65%' },
  mana:   { n: '秘銀魔源', d: '擊殺回復 8% 最大精神力；精神力高於 60% 時魔法威力 +18%。' },
  mana2:  { n: '深層魔源', d: '擊殺回復 14% 最大精神力；精神力高於 50% 時魔法威力 +28%。', up: '回魔 8%→14%；魔威 +18%→+28%（門檻 50%）' },
  pierce: { n: '貫星鷹眼', d: '攻擊無視飛行與迷霧的閃避懲罰；暴擊時額外無視 25% 防禦、暴傷 +20%。' },
  pierce2:{ n: '深層鷹眼', d: '攻擊無視飛行與迷霧的閃避懲罰；暴擊時額外無視 40% 防禦、暴傷 +35%。', up: '暴擊破甲 25%→40%；暴傷 +20%→+35%' },
  combo:  { n: '連環崩勁', d: '每次命中疊加勁力（每層傷害 +4%，最多 8 層），疊滿時震碎敵人護甲 4 秒。' },
  combo2: { n: '深層崩勁', d: '每次命中疊加勁力（每層傷害 +6%，最多 8 層），疊滿時震碎敵人護甲 6 秒。', up: '每層 +4%→+6%；破甲 4→6 秒' },
  chrono: { n: '時間沙漏', d: '每次擊殺或閃避成功時，所有武技冷卻縮短 1.2 秒。' },
  chrono2:{ n: '深層沙漏', d: '每次擊殺或閃避成功時，所有武技冷卻縮短 2.0 秒。', up: '縮短冷卻 1.2→2.0 秒' },
  frost:  { n: '霜結領域', d: '暴擊時以寒氣緩速敵人 5 秒；對緩速或冰凍中的敵人傷害 +18%。' },
  frost2: { n: '深層霜域', d: '暴擊時以寒氣緩速敵人 7 秒；對緩速或冰凍中的敵人傷害 +28%。', up: '緩速 5→7 秒；增傷 +18%→+28%' },
  blood:  { n: '血誓護壁', d: '每次攻擊回復造成傷害 4% 的生命（單下上限 6% 最大 HP）；HP 低於 40% 時吸取量翻倍。' },
  blood2: { n: '深層血壁', d: '每次攻擊回復造成傷害 6.5% 的生命（單下上限 9% 最大 HP）；HP 低於 50% 時吸取量翻倍。', up: '吸取 4%→6.5%；低血門檻 40%→50%' },
  warden: { n: '聖壁守護', d: '每次格擋回復 3% 最大生命，並獲得 3 秒堅壁（額外減傷 12%）。' },
  warden2:{ n: '深層聖壁', d: '每次格擋回復 5% 最大生命，並獲得 4 秒堅壁（額外減傷 18%）。', up: '回血 3%→5%；減傷 12%→18%' },
};

// ---------------- 樓層主靈魂銘刻（工坊消耗樓層主素材替裝備刻上附魔銘文，隨時可更換）----------------
const SOUL_MARKS = {
  goliath: {
    n: '歌利亞之壁', lord: '歌利亞', slots: ['armor', 'shield', 'head', 'feet', 'neck'],
    need: { '歌利亞的魔石碎片': 3 }, cost: 15000,
    fx: { hpPct: .06, defPct: .05 },
    d: 'HP +6%、防禦 +5%；格擋成功時回復 2.5% 最大生命。',
  },
  amphis: {
    n: '雙頭蛇毒牙', lord: '雙頭水蛇', slots: ['weapon', 'hands', 'ring'],
    need: { '雙頭水蛇的鱗': 3 }, cost: 40000,
    fx: { atkPct: .06, magPct: .06 },
    d: '攻擊與魔威 +6%；命中時有 28% 機率賦予猛毒 5 秒。',
  },
  udaeus: {
    n: '黑王殘鋒', lord: '黑骸骨巨人', slots: ['weapon', 'hands', 'ring'],
    need: { '黑骸骨巨人的骨': 3 }, cost: 100000,
    fx: { armorPen: .08, critDmg: .12 },
    d: '無視防禦 +8%、暴傷 +12%；對 HP 低於 35% 的敵人傷害再 +12%。',
  },
  balor: {
    n: '獨眼灼瞳', lord: '獨眼巨魔', slots: ['weapon', 'head', 'neck'],
    need: { '獨眼巨魔的角': 3 }, cost: 250000,
    fx: { atkPct: .08, crit: .03 },
    d: '攻擊 +8%、暴擊 +3%；對強化種／稀有怪／樓層主傷害再 +12%。',
  },
  voidgaze: {
    n: '深淵虹膜', lord: '深淵之瞳', slots: ['weapon', 'shield', 'ear', 'neck'],
    need: { '深淵之瞳的外殼': 3 }, cost: 500000,
    fx: { magPct: .10, mpPct: .10, evade: .02 },
    d: '魔威 +10%、精神力上限 +10%、迴避 +2%；命中或施法有 20% 機率回復 5% 精神力。',
  },
  fallstar: {
    n: '墜星餘輝', lord: '墜星龍', slots: SLOTS,
    need: { '墜星龍的逆鱗': 2 }, cost: 1000000,
    fx: { atkPct: .10, magPct: .10, hpPct: .08, critDmg: .15 },
    d: '攻擊／魔威 +10%、HP +8%、暴傷 +15%；暴擊時降下星火追加 15% 傷害。',
  },
};

// ---------------- 名品：每層一件，固定的屬性（像 SAO 的每層名品）----------------
const NAMED = [
  { f: 1, slot: 'weapon', sub: 'dagger', n: '哥布林王的牙刃', pas: 'exec', d: '用特別大的哥布林牙磨成的短刀。', fixed: { atkPct: .12, killHeal: 4 } },
  { f: 2, slot: 'feet', n: '苔光步靴', pas: 'first', d: '踩過發光苔蘚的靴子，走起來特別輕。', fixed: { travel: .2, evade: .03 } },
  { f: 3, slot: 'neck', n: '蜥蜴之心', pas: 'tail', d: '洞窟蜥蜴的魔石做成的墜飾，摸起來溫溫的。', fixed: { regenPct: .005, hpPct: .08 } },
  { f: 4, slot: 'shield', n: '大廳的守門盾', pas: 'guard', d: '不知道是誰留在大廳的舊盾，傷痕累累但很可靠。', fixed: { block: .1, dmgTaken: .05 } },
  { f: 5, slot: 'hands', n: '暗道獵手', pas: 'ambush', d: '在漆黑中也能抓穩武器的手套。', fixed: { crit: .05, critDmg: .25 } },
  { f: 6, slot: 'weapon', sub: 'sword', n: '影斬', pas: 'shadow', d: '戰爭陰影的指刃打成的劍，刀身幾乎不反光。', fixed: { crit: .06, armorPen: .2 } },
  { f: 7, slot: 'ear', n: '藍蝶的耳墜', pas: 'lure', d: '藍蝶鱗粉凝成的耳墜，掛著就會吸引怪物。', fixed: { lure: .15, val: .08 } },
  { f: 8, slot: 'armor', sub: 'heavy', n: '硬甲獸的背殼', pas: 'shell', d: '整片硬甲獸的背殼直接當成鎧甲。', fixed: { defPct: .15, hp: 25 } },
  { f: 9, slot: 'ring', n: '大廳之王的戒指', pas: 'king', d: '大廳深處撿到的戒指，戴上就不想退。', fixed: { atkPct: .1, speedPct: .06 } },
  { f: 10, slot: 'weapon', sub: 'heavy', n: '霧之森的巨木', pas: 'quake', d: '半獸人拿來當棍子的樹幹，被削成了大劍的形狀。', fixed: { atkPct: .15, aoeDmg: .4 } },
  { f: 11, slot: 'head', n: '銀背的頭冠', pas: 'rage', d: '銀背猩猩的鬃毛編成的頭冠。', fixed: { hpPct: .12, regenPct: .004 } },
  { f: 12, slot: 'weapon', sub: 'spear', n: '幼龍的逆鱗槍', pas: 'scale', d: '槍尖是一片幼龍的逆鱗。', fixed: { atkPct: .18, crit: .05, critDmg: .3 } },
  // 深層：B19 起盡量每層一件（2026-12-09：使用者嫌只藏在少數樓層太單調）
  { f: 19, slot: 'feet', n: '根鬚纏足', pas: 'first', d: '大樹迷宮的根鬚纏成的靴子，踩到新怪就搶先一步。', fixed: { travel: .15, evade: .04 } },
  { f: 20, slot: 'hands', n: '枝階的攀援手套', pas: 'ambush', d: '在枝幹間躍來躍去的人留下的手套，第一刀特別狠。', fixed: { crit: .05, speedPct: .04 } },
  { f: 21, slot: 'ring', n: '曼陀羅的毒戒', pas: 'exec', d: '戒面嵌著一顆乾掉的曼陀羅果，專收殘血。', fixed: { atkPct: .08, critDmg: .2 } },
  { f: 22, slot: 'head', n: '蟲后的觸冠', pas: 'swarm', d: '大樹迷宮深處蟲后的觸角，戴上就聽得見蟲群的騷動。', fixed: { atkPct: .1, hpPct: .08 } },
  { f: 23, slot: 'armor', sub: 'mid', n: '樹精皮甲', pas: 'shell', d: '樹精的樹皮一層層疊成的鎧甲，硬得像牆。', fixed: { defPct: .12, hpPct: .08 } },
  { f: 24, slot: 'ear', n: '食料庫的蟲笛', pas: 'lure', d: '吹一下，週遭的蟲就會圍過來——連稀有的也會。', fixed: { lure: .12, val: .1 } },
  { f: 25, slot: 'weapon', sub: 'spear', n: '上游的魚叉', pas: 'scale', d: '瀑布上游漁人用的魚叉，尖端還帶著水氣。', fixed: { atkPct: .14, crit: .04 } },
  { f: 26, slot: 'neck', n: '水都的貝殼', pas: 'tide', d: '水之都的人魚留下的貝殼墜飾，被打一下就蓄一層浪。', fixed: { hpPct: .1, regenPct: .004 } },
  { f: 27, slot: 'weapon', sub: 'sword', n: '雙頭水蛇的鱗劍', pas: 'blood', d: '用水蛇的鱗一片片疊成的劍，傷口會反過來滋養劍主。', fixed: { atkPct: .16, regenPct: .004 } },
  { f: 28, slot: 'weapon', sub: 'dagger', n: '黑曜石短匕', pas: 'shadow', d: '黑曜谷挖出的黑玻璃，磨成幾乎看不見的刃。', fixed: { crit: .07, armorPen: .15 } },
  { f: 29, slot: 'head', n: '熔岩裂谷的頭盔', pas: 'ember', d: '盔簷還燙著，暴擊時火星會濺到旁邊。', fixed: { hpPct: .1, critDmg: .2 } },
  { f: 30, slot: 'shield', n: '石像鬼的翼盾', pas: 'guard', d: '石像鬼折斷的翼膜繃在盾框上，擋下的力會還回去。', fixed: { block: .12, defPct: .1 } },
  { f: 31, slot: 'ring', n: '晶石荒野的指環', pas: 'mana', d: '戒面是一小片會吸納魔力的晶石，戰得越久魔源越清澈。', fixed: { magPct: .1, mpPct: .08 } },
  { f: 32, slot: 'feet', n: '晶石峽谷的踏靴', pas: 'chrono', d: '靴底嵌著碎晶，每一步都像把時間往前撥了一格。', fixed: { speedPct: .06, travel: .1 } },
  { f: 33, slot: 'shield', n: '晶石荒野的鏡盾', pas: 'mirror', d: '整塊晶石磨成的盾，映出來的影子會反咬回去。', fixed: { block: .1, defPct: .12 } },
  { f: 34, slot: 'hands', n: '骸骨迴廊的骨爪', pas: 'reap', d: '套在手指上的指骨爪，收掉一隻會刮到旁邊。', fixed: { atkPct: .1, crit: .04 } },
  { f: 35, slot: 'armor', sub: 'heavy', n: '亡者之井的屍鎧', pas: 'shell', d: '從井裡撈起的鎧甲，還帶著陰冷的濕氣。', fixed: { defPct: .14, hp: 40 } },
  { f: 36, slot: 'ear', n: '白宮前庭的耳骨', pas: 'mana', d: '掛在耳垂上的一截白石耳骨，聽得到地脈魔力流動的聲音。', fixed: { magPct: .08, mpPct: .08 } },
  { f: 37, slot: 'ring', n: '黑骸骨的指骨', pas: 'reap', d: '白宮之主留下的一節指骨，套在手上冷得發痛。', fixed: { atkPct: .12, speedPct: .05 } },
  { f: 38, slot: 'weapon', sub: 'sword', n: '熔岩之河的焰刃', pas: 'ember', d: '刀身從熔岩河撈起來時還在燒。', fixed: { atkPct: .15, critDmg: .25 } },
  { f: 39, slot: 'neck', n: '火山洞的火鳥羽', pas: 'rage', d: '火鳥的尾羽編成的墜飾，血越少跳得越快。', fixed: { hpPct: .08, speedPct: .05 } },
  { f: 40, slot: 'feet', n: '灰燼平原的行靴', pas: 'chrono', d: '踩過灰燼的長靴，連招之間的空檔短得幾乎看不見。', fixed: { travel: .12, evade: .05 } },
  { f: 41, slot: 'hands', n: '熔岩瀑布的隔熱手套', pas: 'tide', d: '耐熱的厚手套，被燙一下反而握得更緊。', fixed: { atkPct: .09, hpPct: .06 } },
  { f: 42, slot: 'armor', sub: 'light', n: '冰原的霜裘', pas: 'frost', d: '霜狼皮縫成的厚裘，帶著冰原徹骨的寒氣。', fixed: { defPct: .1, evade: .04 } },
  { f: 43, slot: 'weapon', sub: 'heavy', n: '冰河的霜巨劍', pas: 'frost', d: '冰河裡挖出的巨劍，刃口結霜；暴擊時凍霧鎖住獵物。', fixed: { atkPct: .2, critDmg: .3 } },
  { f: 44, slot: 'ring', n: '冰之迴廊的凍戒', pas: 'frost', d: '戒圈結了一層永不融化的霜，讓逼近的魔物步履沉重。', fixed: { defPct: .08, hpPct: .08 } },
  { f: 45, slot: 'weapon', sub: 'spear', n: '凍土的冰槍', pas: 'scale', d: '槍尖是一根永久凍土裡挖出的冰錐。', fixed: { atkPct: .16, crit: .05 } },
  { f: 46, slot: 'head', n: '闇之森的蛾冠', pas: 'ambush', d: '夜蛾的觸角編成的冠，專偷還沒醒過來的獵物。', fixed: { crit: .06, critDmg: .2 } },
  { f: 47, slot: 'weapon', sub: 'dagger', n: '闇森深處的牙匕', pas: 'shadow', d: '食人樹的尖牙磨成的短刀，影子也會跟著咬。', fixed: { atkPct: .12, crit: .06 } },
  { f: 48, slot: 'shield', n: '荒野入口的骨盾', pas: 'warden', d: '入口處堆著的巨獸肩胛骨，每一次格擋都穩住呼吸。', fixed: { block: .11, hpPct: .08 } },
  { f: 49, slot: 'neck', n: '獨眼巨魔的眼', pas: 'giant', d: '摩伊特拉的獨眼巨魔留下的眼珠，一直盯著最大的獵物。', fixed: { hpPct: .12, atkPct: .1 } },
  { f: 50, slot: 'ear', n: '營地的歸途耳環', pas: 'lure', d: '深層營地匠人敲的耳環，戴著就容易碰上稀奇的傢伙。', fixed: { lure: .1, val: .12 } },
  // 無圖地帶 B51–60（地圖到 B50 為止；以下是公會沒有名字的地方）
  { f: 51, slot: 'feet', n: '無圖的第一步', pas: 'first', d: '踏出深層營地之後撿到的靴子。靴底還沒有別人的腳印。', fixed: { travel: .12, evade: .05 } },
  { f: 52, slot: 'shield', n: '裂鏡碎片盾', pas: 'mirror', d: '鏡廊碎掉的一片，擋下來的力會照原樣還回去。', fixed: { block: .12, defPct: .1 } },
  { f: 53, slot: 'ear', n: '低語井的耳塞', pas: 'king', d: '塞上之後聽不見回聲——也聽不見自己想退的念頭。', fixed: { atkPct: .1, speedPct: .05 } },
  { f: 54, slot: 'hands', n: '空洞兵的護手', pas: 'combo', d: '空殼套在手上，出拳連擊的勁道一重疊過一重。', fixed: { atkPct: .1, hpPct: .08 } },
  { f: 55, slot: 'weapon', sub: 'dagger', n: '迷宮底的殘響刃', pas: 'blood', d: '暗紅色的短刀，每一次斬擊都吸取敵人的生機。', fixed: { atkPct: .14, crit: .07 } },
  { f: 56, slot: 'neck', n: '裂縫邊的紫晶墜', pas: 'echo', d: '貼著胸口的紫晶會共鳴魔力，讓咒文在空氣中再度迴響。', fixed: { magPct: .1, mpPct: .1, hpPct: .08 } },
  { f: 57, slot: 'weapon', sub: 'bow', n: '虛空側廊的無聲弓', pas: 'pierce', d: '弦振無聲，箭矢貫穿迷霧與裝甲直指要害。', fixed: { atkPct: .12, crit: .06, critDmg: .25 } },
  { f: 58, slot: 'armor', sub: 'heavy', n: '紫晶殿的板甲', pas: 'shell', d: '整塊紫晶挖空做成的鎧，重，但縫打不穿。', fixed: { defPct: .14, hpPct: .1 } },
  { f: 59, slot: 'ring', n: '地核外緣的熱戒', pas: 'ember', d: '戒圈燙手，暴擊時火星會濺到旁邊。', fixed: { atkPct: .12, critDmg: .28 } },
  { f: 60, slot: 'weapon', sub: 'staff', n: '深淵之瞳的凝視', pas: 'echo', d: '杖頂嵌著一小片虹膜，詠唱結束後魔力會在深淵中迴響。', fixed: { atkPct: .15, magPct: .14, mpPct: .1 } },
  // 沉鐘古城 B61–65、墜星之淵 B66–70
  { f: 61, slot: 'head', n: '溺城衛兵的盔', pas: 'warden', d: '盔裡還凝著古城的水霧，舉盾抵禦時護佑全身。', fixed: { defPct: .1, hpPct: .1 } },
  { f: 62, slot: 'hands', n: '市集秤手的手套', pas: 'combo', d: '精準拿捏每一分力道，連擊越打越重。', fixed: { atkPct: .1, critDmg: .25 } },
  { f: 63, slot: 'ear', n: '鐘樓的小鈴', pas: 'chrono', d: '掛在耳邊的古城小鈴，每清脆一響就撥快武技的節拍。', fixed: { speedPct: .06, evade: .04 } },
  { f: 64, slot: 'shield', n: '墓園的棺蓋盾', pas: 'guard', d: '一整片棺蓋。擋得住，也砸得回去。', fixed: { block: .13, defPct: .1 } },
  { f: 65, slot: 'weapon', sub: 'sword', n: '大聖堂的斷劍', pas: 'reap', d: '祭壇上供著的劍，斷了一截還是很利。', fixed: { atkPct: .16, crit: .06 } },
  { f: 66, slot: 'feet', n: '坑緣的焦靴', pas: 'first', d: '靴底燒焦了，踩在燙地上也不會停。', fixed: { travel: .12, speedPct: .05 } },
  { f: 67, slot: 'neck', n: '星砂沙漏', pas: 'chrono', d: '沙漏裡的星砂永不落盡，讓招式冷卻如流沙般飛逝。', fixed: { hpPct: .12, regenPct: .005 } },
  { f: 68, slot: 'weapon', sub: 'fist', n: '隕鐵林的鐵拳', pas: 'quake', d: '從燒紅的鐵柱上敲下來的拳套，一拳震到旁邊。', fixed: { atkPct: .16, aoeDmg: .3 } },
  { f: 69, slot: 'ring', n: '觀星者的指環', pas: 'pierce', d: '戒面刻著星圖，指引每一記暴擊貫穿敵人的破綻。', fixed: { atkPct: .1, crit: .04, critDmg: .2 } },
  { f: 70, slot: 'weapon', sub: 'heavy', n: '墜星', pas: 'giant', d: '星核旁邊插著的一把劍，劍身是那顆星的碎片。', fixed: { atkPct: .2, critDmg: .3, hpPct: .08 } },
];

// ---------------- 產生一件裝備 ----------------
let seq = 0;
const newId = () => Date.now().toString(36) + (seq++).toString(36);
function priceOf(it) {
  const b = it.band;
  return Math.round(120 * b * b * QUALITY[it.q].price);
}
function makeItem(rnd, { slot, sub, band, q, f }) {
  slot = slot || pick(rnd, SLOTS);
  sub = sub ?? pick(rnd, DROP_SUBS(slot, f));
  const it = { id: newId(), slot, sub, band, q, f, n: baseName(slot, sub, band), fixed: baseStats(slot, sub, band), lines: [], tries: 0, plus: 0, enh: {}, isNew: true };
  if (slot === 'weapon' && formsOf(sub).length) { // R2：武器的型
    const L = formsOf(sub), deep = f >= 19, F = deep ? pick(rnd, L) : L[hashS(it.id) % L.length];
    it.form = F.k; it.n = BAND_PRE[band] + F.n;
    if (deep && F.atkK) { it.fixed.atk = Math.max(1, Math.round(it.fixed.atk * F.atkK)); for (const [k, v] of Object.entries(F.fx)) it.fixed[k] = (it.fixed[k] || 0) + (k === 'dex' ? v * band : v); }
  }
  const L = QUALITY[q].lines;
  if (L[1]) it.lines = rollLines(rnd, slot, band, L[0] + Math.floor(rnd() * (L[1] - L[0] + 1)));
  return it;
}
// 神匠定義：本層有就用本層；深層（B19+）若尚未補到，落到最近的下層那一件（避免只能死掛少數樓層）
function mythDef(f) {
  const exact = NAMED.find((x) => x.f === f);
  if (exact) return exact;
  if (f < 19) return null;
  const L = NAMED.filter((x) => x.f >= 19 && x.f <= f);
  if (!L.length) return null;
  return L.reduce((a, b) => (a.f >= b.f ? a : b));
}
// 神匠出廠詞條：不能洗；5 條全 T1 頂再乘溢價，固定表定額外屬性也加碼（避免紅裝固定數值輸給洗過／強化過的金）
const MYTH_N = 5;
const MYTH_LINE_VER = 3; // 舊存檔出廠詞條版本；小於這個就重鋪（v3 補齊 8 種新神匠被動專屬詞條）
const MYTH_LINE_K = 1.35; // 詞條相對同階天花板
const MYTH_FIXED_K = 1.25; // NAMED.fixed 額外屬性（不含底材）
const PAS_LINE = {
  exec: ['crit', 'critDmg', 'atkPct', 'killHeal', 'armorPen', 'vsStrong', 'speedPct'],
  first: ['speedPct', 'travel', 'evade', 'crit', 'speed2', 'stairs'],
  tail: ['hpPct', 'regenPct', 'dmgTaken', 'defPct', 'potionHeal', 'restK'],
  guard: ['block', 'defPct', 'dmgTaken', 'hp', 'counter', 'hpPct'],
  ambush: ['crit', 'critDmg', 'atkPct', 'vsStrong', 'speedPct', 'armorPen'],
  shadow: ['crit', 'critDmg', 'armorPen', 'atkPct', 'speedPct', 'aoeDmg', 'killHeal'],
  lure: ['lure', 'dropK', 'val', 'stairs', 'atkPct', 'speedPct'],
  shell: ['defPct', 'hpPct', 'dmgTaken', 'hp', 'regenPct', 'restK'],
  king: ['atkPct', 'speedPct', 'killHeal', 'crit', 'critDmg', 'armorPen'],
  quake: ['aoeDmg', 'atkPct', 'armorPen', 'atk', 'critDmg', 'speedPct'],
  rage: ['speedPct', 'hpPct', 'atkPct', 'regenPct', 'crit', 'critDmg'],
  swarm: ['aoeDmg', 'atkPct', 'lure', 'crit', 'killHeal', 'speedPct'],
  tide: ['atkPct', 'killHeal', 'leech', 'armorPen', 'crit', 'critDmg', 'hpPct', 'regenPct', 'dmgTaken'],
  mirror: ['defPct', 'counter', 'dmgTaken', 'block', 'hpPct', 'regenPct'],
  reap: ['critDmg', 'atkPct', 'aoeDmg', 'crit', 'killHeal', 'vsStrong', 'armorPen2'],
  ember: ['critDmg', 'crit', 'aoeDmg', 'atkPct', 'armorPen', 'speedPct'],
  giant: ['vsStrong', 'atkPct', 'hpPct', 'dmgTaken', 'critDmg', 'armorPen'],
  scale: ['atkPct', 'crit', 'critDmg', 'armorPen', 'hpPct', 'speedPct'],
  // 8 種新神匠被動專屬詞條表（修復 B60 神匠法杖洗出物理詞條）
  echo: ['magPct', 'mpPct', 'castSpd', 'crit', 'mpRegen', 'skillDmg', 'cdr'],
  mana: ['magPct', 'mpPct', 'mpRegen', 'castSpd', 'cdr', 'crit', 'hpPct'],
  pierce: ['crit', 'critDmg', 'armorPen', 'atkPct', 'vsStrong', 'speedPct', 'skillDmg'],
  combo: ['speedPct', 'atkPct', 'crit', 'skillDmg', 'critDmg', 'armorPen'],
  chrono: ['cdr', 'speedPct', 'evade', 'castSpd', 'crit', 'speed2', 'hpPct'],
  frost: ['dotDmg', 'crit', 'magPct', 'atkPct', 'defPct', 'hpPct', 'stRes'],
  blood: ['leech', 'hpPct', 'atkPct', 'critDmg', 'regenPct', 'vsStrong', 'dmgTaken'],
  warden: ['dmgTaken', 'defPct', 'hpPct', 'block', 'stRes', 'healPow', 'counter'],
};
const mythPasKey = (pas) => (pas && PAS_LINE[pas]) ? pas : (pas && /2$/.test(pas) && PAS_LINE[pas.slice(0, -1)] ? pas.slice(0, -1) : pas);
function mythLineKeys(N) {
  const band = bandOf(N.f), slot = N.slot;
  if (N.aff && N.aff.length) return N.aff.filter((k) => AFFIX[k] && affOk(k, slot, band)).slice(0, MYTH_N);
  const want = [...(PAS_LINE[mythPasKey(N.pas)] || ['atkPct', 'crit', 'hpPct', 'speedPct', 'critDmg'])];
  const ok = [], taken = new Set();
  for (const k of want) {
    if (!AFFIX[k] || !affOk(k, slot, band) || taken.has(affAs(k))) continue;
    ok.push(k); taken.add(affAs(k));
    if (ok.length >= MYTH_N) break;
  }
  if (ok.length < MYTH_N) {
    for (const k of Object.keys(AFFIX)) {
      if (!affOk(k, slot, band) || taken.has(affAs(k))) continue;
      ok.push(k); taken.add(affAs(k));
      if (ok.length >= MYTH_N) break;
    }
  }
  return ok;
}
function makeMythLines(N, band) {
  return mythLineKeys(N).map((s) => {
    const tier = 1; // 全 T1 頂
    const A = AFFIX[s];
    let v = A.v[tier - 1] * MYTH_LINE_K;
    if (A.unit === 'flat') v = Math.max(1, Math.round(v * flatK(band)));
    else v = Math.round(v * 1000) / 1000;
    const l = { s, tier, v, myth: MYTH_LINE_VER }; if (s === 'hp') l.h2 = 1;
    return l;
  });
}
function mythApplyFixed(N, sub, band, evo) {
  const fixed = { ...baseStats(N.slot, sub, band) };
  for (const [k, v] of Object.entries(N.fixed || {})) fixed[k] = (fixed[k] || 0) + Math.round(v * MYTH_FIXED_K * 1000) / 1000;
  if (evo) for (const k of Object.keys(fixed)) if (typeof fixed[k] === 'number') fixed[k] = Math.round(fixed[k] * 1.12 * 1000) / 1000;
  return fixed;
}
function mythFix(it) {
  if (!it || it.q !== 'myth') return 0;
  const lines = it.lines || [];
  const ver = lines.length ? Math.min(...lines.map((l) => l.myth || 0)) : 0;
  if (lines.length >= MYTH_N && ver >= MYTH_LINE_VER) return 0;
  const N = NAMED.find((x) => x.n === it.n || x.n === it.evoFrom) || mythDef(it.f);
  if (!N) return 0;
  const band = it.band || bandOf(it.f || N.f);
  const sub = it.sub ?? N.sub ?? '';
  it.fixed = mythApplyFixed(N, sub, band, it.evo);
  it.lines = makeMythLines({ ...N, pas: it.pas || N.pas, slot: it.slot || N.slot, f: it.f || N.f }, band);
  return 1;
}
function makeNamed(rnd, f) {
  const N = mythDef(f); if (!N) return null;
  const band = bandOf(N.f), sub = N.sub !== undefined ? N.sub : (N.slot === 'shield' ? '' : pick(rnd, DROP_SUBS(N.slot, N.f)));
  const fixed = mythApplyFixed(N, sub, band, false);
  return { id: newId(), slot: N.slot, sub, band, q: 'myth', pas: N.pas, f: N.f, n: N.n, d: N.d, fixed, lines: makeMythLines(N, band), tries: 0, plus: 0, enh: {}, isNew: true };
}
// 怪物掉裝備：一般怪 3%、稀有怪一定掉（而且至少上品）；名品 0.15%
const DROP = { chance: .03, rareMon: 1, named: .0004, namedRare: 5, violet: .0012, violetRare: 8, q: { plain: 62, fine: 30, rare: 8, named: .5 }, qRare: { fine: 57, rare: 40, named: 3 } }; // named（金）偶爾掉；神匠走 makeNamed（.15%）；B40+ 紫裝
// B19 起一般怪掉裝備的機率減半（2026-12-08 使用者決定收緊經濟；B1–18 不動）。稀有怪、寶箱照舊
const DEEP_DROP_K = (f) => f >= 19 ? .5 : 1;
function rollDrop(rnd, f, rareMon, k = 1) {
  if (rnd() < DROP.named * (rareMon ? DROP.namedRare : 1) * (f <= 4 ? .25 : 1)) return makeNamed(rnd, f); // B1–4 只有 1/4（專家評測：新人第 7 分鐘就拿到牙刃） // 神匠：一般怪 .04%、稀有怪 .2%（原本 .15%／3% 太常見）
  // B40+：紫裝主題套（熔灰／霜紋／暮影）——比神匠常見一點，成套才有區域答案
  if (f >= 40 && rnd() < DROP.violet * (rareMon ? DROP.violetRare : 1)) {
    try { const it = require('./vsets').makeViolet(rnd, f); if (it) return it; } catch (_) { /* */ }
  }
  if (!(rareMon || rnd() < DROP.chance * k * DEEP_DROP_K(f))) return null;
  const Q = rareMon ? DROP.qRare : DROP.q, ks = Object.keys(Q);
  const q = ks[pickW(rnd, ks.map((k) => Q[k]))];
  const it = makeItem(rnd, { band: bandOf(f), q, f });
  it.n = require('./dropnames').flavor(it); // R3：照樓層的怪和素材取名（不吃亂數）
  return it;
}

// ---------------- 強化（SAO 的公式）----------------
// 方向：武器 鋒利／快速／準確；防具 堅固／厚實／輕盈；飾品 活力／迅捷／致命
const ENH_DIR = {
  sharp: { n: '鋒利', s: 'atkPct', v: .04 }, quick: { n: '快速', s: 'speedPct', v: .02 }, acc: { n: '準確', s: 'crit', v: .01 }, arcane: { n: '魔導', s: 'magPct', v: .045 },
  hard: { n: '堅固', s: 'defPct', v: .04 }, thick: { n: '厚實', s: 'hpPct', v: .015 }, light: { n: '輕盈', s: 'evade', v: .008 },
  vital: { n: '活力', s: 'hpPct', v: .012 }, swift: { n: '迅捷', s: 'speedPct', v: .015 }, fatal: { n: '致命', s: 'critDmg', v: .05 },
};
const dirsOf = (slot) => slot === 'weapon' ? ['sharp', 'quick', 'acc', 'arcane'] : ACC.has(slot) ? ['vital', 'swift', 'fatal'] : ['hard', 'thick', 'light'];
const enhLimit = (it) => (it.shop && !it.mw) ? 0 : (it.mw ? 6 : QUALITY[it.q].enh);
// 成功率：max(.3, .92 − .07×+數 − 品質懲罰)，多放強化石會加，最多到 max(.6, .97 − .045×+數)
const qPen = (it) => ['rare', 'named', 'set', 'violet', 'myth'].includes(it.q) ? .24 : it.q === 'fine' ? .12 : 0;
const capRate = (plus) => Math.max(.6, .97 - .045 * plus);
const stoneBonus = (n) => .4 * (1 - Math.pow(.8, Math.max(1, n) - 1));
// 祝福石（2026-12-07）：放在強化石旁邊，每顆 +5%，不受上面的上限，放幾顆都行（最多到 100%）
function enhRate(it, stones = 1, bless = 0) { return Math.min(1, Math.min(capRate(it.plus), Math.max(.3, .92 - .07 * it.plus - qPen(it)) + stoneBonus(stones)) + .05 * Math.max(0, bless)); }
// 中層起的裝備強化更貴（2026-12-08 使用者決定收緊經濟）：裝備階 1–3 不變，之後每階 +40%（階 6 ×2.2、階 12 ×4.6、階 18 ×7）
const ENH_BAND_K = (b) => b <= 3 ? 1 : 1 + .4 * (b - 3);
function enhCost(it) { const base = { plain: 80, fine: 120, rare: 240, set: 400, violet: 600, named: 800, myth: 1200 }[it.q] || 800; return Math.round(base * it.band * 3 * (1 + it.plus * .5) * 1.3 ** it.plus * ENH_BAND_K(it.band)); } // 越後面越貴（PLAYTEST B3：中後期錢沒地方花）
// 2026-12-07：強化失敗不會再碎掉（使用者：後面要成功就已經不容易了）
const breakRate = () => 0;

// ---------------- 魔石（SAO 的工坊石頭，挑掛機用得到的五種）----------------
// 2026-12-07：只留賭石、翻石是隨機的；其他改成指定一條（很貴），天石不賣、只會在稀有怪身上找到
const STONES = {
  reroll: { n: '賭石', d: '額外屬性全部重洗，條數不變。', cost: 800 },
  add:    { n: '添石', d: '隨機加一條額外屬性（不超過這個品質的上限）。', cost: 1500 },
  tier:   { n: '翻石', d: '額外屬性的階級全部重擲，種類不變。', cost: 2000 },
  swap:   { n: '換石', d: '指定一條額外屬性，換成另一種（階級隨機）。', cost: 30000, pick: true },
  lift:   { n: '磨石', d: '指定一條額外屬性，往上升一階。', cost: 60000, pick: true },
  star:   { n: '天石', d: '全部額外屬性各升一階。商店買不到。', cost: null },
  bless:  { n: '祝福石', d: '強化時放在強化石旁邊，每顆成功率 +5%，放幾顆都行。商店買不到。', cost: null },
  enh:    { n: '強化石', d: '強化時要用一顆；多放幾顆成功率會提高。', cost: 400 },
};
// 能不能用魔石：正品、神匠、商店的不行（2026-12-07 拿掉「強化過就不行」）
function stoneBlock(it) {
  if (it.mw) return null; // 魔劍可強化也可魔石打磨
  if (it.q === 'plain') return '正品的裝備不能用魔石。';
  if (it.q === 'myth') return '神匠的裝備不能用魔石。';
  if (it.shop) return '商店的東西不能用魔石。';
  return null;
}
function applyStone(rnd, it, k, li) {
  const L = it.lines;
  const up = (l) => { if (l.tier <= 1) return false; l.tier--; l.v = rollValue(rnd, l.s, l.tier, it.band); return true; };
  if (STONES[k] && STONES[k].pick) { li = Math.floor(Number(li)); if (!(li >= 0 && li < L.length)) return { err: '先選要動哪一條。' }; }
  switch (k) {
    case 'reroll': it.lines = rollLines(rnd, it.slot, it.band, L.length); return `額外屬性重洗了（${L.length} 條）。`;
    case 'add': {
      if (L.length >= (MAX_LINES[it.q] || 0)) return { err: '已經是最多條了。' };
      const l = rollLine(rnd, it.slot, it.band, L.map((x) => x.s)); if (!l) return { err: '沒有能加的屬性了。' };
      L.push(l); return `加上了「${lineText(l)}」。`;
    }
    case 'tier': for (const l of L) { l.tier = pickW(rnd, TIER_W) + 1; l.v = rollValue(rnd, l.s, l.tier, it.band); } return '階級重擲了。';
    case 'swap': {
      const old = L[li], n = rollLine(rnd, it.slot, it.band, L.map((x) => x.s)); if (!n) return { err: '沒有別的屬性可以換了。' };
      L[li] = n; return `「${lineText(old)}」換成了「${lineText(n)}」。`;
    }
    case 'lift': { const l = L[li], was = lineText(l); if (!up(l)) return { err: '這一條已經是最高階了。' }; return `「${was}」升成了「${lineText(l)}」。`; }
    case 'star': { if (!L.length) return { err: '沒有額外屬性。' }; let n = 0; for (const l of L) if (up(l)) n++; if (!n) return { err: '全部都已經是最高階了。' }; return `${n} 條額外屬性各升了一階。`; }
  }
  return { err: '不知道這是什麼石頭。' };
}

// ---------------- 數值 ----------------
function fmtStat(s, v) {
  const A = AFFIX[s];
  const n = A ? A.n : { dex: '命中', def: '防禦', block: '格擋率', magPct: '魔法威力', mpPct: '精神力上限' }[s] || s;
  const unit = A ? A.unit : (s === 'dex' || s === 'def' || s === 'atk' || s === 'hp' ? 'flat' : 'pct');
  if (unit === 'flat') return `${n} ${v >= 0 ? '+' : ''}${Math.round(v * 10) / 10}`;
  return `${n} ${v >= 0 ? '+' : ''}${Math.round(v * 1000) / 10}%`;
}
const lineText = (l) => fmtStat(l.s, l.v);
// 一件裝備的全部屬性（固定＋額外＋強化）
// 基本屬性照品質放大（存檔裡的 fixed 是正品的值，顯示和計算都經過這裡）
// 強化里程碑：+3／+6／+9 時整件「鍛透」，固定數值各 +8%，再加一條看部位的特別加成
const MILE = [3, 6, 9];
const MILE_SP = {
  weapon: [['critDmg', .12], ['atkPct', .05], ['crit', .03]],
  staff:  [['magPct', .06], ['castSpd', .06], ['crit', .03]],
  armor: [['hpPct', .04], ['defPct', .06], ['evade', .015]],
  acc: [['speedPct', .02], ['crit', .02], ['critDmg', .15]],
};
const mileKeyOf = (it) => (it.slot === 'weapon' ? (it.sub === 'staff' ? 'staff' : 'weapon') : ACC.has(it.slot) ? 'acc' : 'armor');
const MILE_N = ['磨合', '共鳴', '鍛透'];
const mileOf = (it) => MILE.filter((m) => (it.plus || 0) >= m).length;
function mileView(it) {
  const k = mileKeyOf(it), n = mileOf(it), out = [];
  for (let i = 0; i < MILE.length; i++) out.push({ at: MILE[i], n: MILE_N[i], on: i < n, t: `固定數值 +8%、${fmtStat(MILE_SP[k][i][0], MILE_SP[k][i][1])}` });
  return out;
}
const fixedOf = (it) => { const k = ((QUALITY[it.q] || QUALITY.plain).base || 1) * (1 + .08 * mileOf(it)); const o = {}; for (const [a, v] of Object.entries(it.fixed)) o[a] = v * k; return o; };
function itemStats(it) {
  const o = fixedOf(it);
  for (const l of it.lines) { const k = affAs(l.s); o[k] = (o[k] || 0) + l.v; }
  for (const [d, n] of Object.entries(it.enh || {})) { const D = ENH_DIR[d]; o[D.s] = (o[D.s] || 0) + D.v * n; }
  const sp = MILE_SP[mileKeyOf(it)];
  for (let i = 0; i < mileOf(it); i++) o[sp[i][0]] = (o[sp[i][0]] || 0) + sp[i][1];
  if (it.soul && SOUL_MARKS[it.soul]) for (const [k, v] of Object.entries(SOUL_MARKS[it.soul].fx || {})) o[k] = (o[k] || 0) + v;
  if (it.temper && it.temper.fx) for (const [k, v] of Object.entries(it.temper.fx)) o[k] = (o[k] || 0) + v;
  return o;
}

/** 副屬預算（以 T1 天花板為 1）：神匠＝出廠詞條＋表定固定額外；名匠＝詞條 */
function lineBudgetOf(lines, band) {
  let s = 0;
  for (const l of lines || []) {
    const A = AFFIX[l.s]; if (!A) continue;
    s += A.unit === 'flat' ? l.v / flatK(band) / A.v[0] : l.v / A.v[0];
  }
  return s;
}
function mythAffixBudget(it) {
  const N = NAMED.find((x) => x.n === (it && (it.evoFrom || it.n))) || mythDef(it && it.f);
  const band = (it && it.band) || bandOf((it && it.f) || 1);
  let s = lineBudgetOf(it && it.lines, band);
  if (N && N.fixed) for (const [a, v] of Object.entries(N.fixed)) {
    const A = AFFIX[a]; if (!A) continue;
    const vv = v * MYTH_FIXED_K;
    s += A.unit === 'flat' ? vv / flatK(band) / A.v[0] : vv / A.v[0];
  }
  return s;
}
const namedAffixBudget = (it) => lineBudgetOf(it && it.lines, (it && it.band) || 1);

module.exports = { rollLineOf, affOk, affAs,
  SLOTS, SLOTN, ACC, QUALITY, QORDER, MAX_LINES, bandOf, WEAPON_T, WFORM, OFFHAND_T, SOUL_MARKS, formsOf, formOf, formByName, ARMOR_T, AFFIX, CATN, NAMED, mythDef,
  c1Fix, mythFix, makeItem, makeNamed, makeMythLines, rollDrop, priceOf, ENH_DIR, dirsOf, enhLimit, enhRate, enhCost, ENH_BAND_K, DEEP_DROP_K, breakRate,
  STONES, stoneBlock, applyStone, fmtStat, lineText, itemStats, baseStats, baseName, subsOf, DROP, newId, rollLines, fixedOf, PASSIVE, mileOf, mileView, MILE,
  MYTH_N, MYTH_LINE_K, MYTH_FIXED_K, MYTH_LINE_VER, mythAffixBudget, namedAffixBudget,
};
