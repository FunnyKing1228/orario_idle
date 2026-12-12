// 歐拉麗・文字掛機版：戰鬥引擎（純邏輯，不碰網路和檔案，伺服器和模擬器共用）
'use strict';
const D = require('./data');
const I = require('./items');
const Q = require('./quest');
const F = require('./fun');
const H = require('./hooks');
const R = () => rnd();          // 給 items.js 用的亂數
const INV_MAX = 100;

const TICK = 0.5;              // 每次推進 0.5 秒
const GRACE = Number(process.env.GRACE_S || 120); // 斷線 2 分鐘內照打（測試可用環境變數縮短）
const LOG_MAX = 200;
const SEARCH = 1.5;
const EXTRA = 2;               // 已經在打的時候，第二、三隻出現的間隔倍率            // 沒怪時找下一隻最多幾秒
const MON_GAP = 1.6;           // 怪物出手間隔比玩家慢的倍率（同樣的速度值）
const GAIN_K = Number(process.env.GAIN_K || 0.285); // 2026-12-06 難度重做＋品階放大後（sim 校準） // 2026-12-06：加了全身鍛鍊（SPILL）後 .27 → .26，8h Σ 約 755
const SPILL = Number(process.env.SPILL || .05); // 全身鍛鍊（見 gain）           // 成長係數：用 sim.js 校準（系統 B 2026-12-05：武技多段、反擊、施法讓每秒出手變多，.31 → .27，8 小時能力總和約 735–742）
const STAT_KEYS = ['str', 'end', 'dex', 'agi', 'mag'];

let rnd = Math.random;
function setRandom(f) { rnd = f; }
// 世界廣播（伺服器接上；模擬器不用）
let emit = () => {};
function setEmit(f) { emit = f; } // emit(文字, 分類)：分類見 server.js say()
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pick = (a) => a[Math.floor(rnd() * a.length)];
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ---------------- 角色 ----------------
function newChar(id, name, weapon) {
  const c = F.init(mkChar(id, name, weapon));
  c.featRev = 2;
  H.run('init', c);
  c.eq.weapon = fromGear(c.wt); c.eq.armor = fromGear('none');
  c.hp = stats(c).maxhp;
  return c;
}
function mkChar(id, name, weapon) {
  return {
    id, name, wt: D.WEAP[weapon] ? weapon : 'dagger', lv: 1,
    eq: {}, inv: [], invVer: 1, filter: defFilter(), ws: {}, mats: {}, trip: null,
    st: { str: 0, end: 0, dex: 0, agi: 0, mag: 0 },
    pend: { str: 0, end: 0, dex: 0, agi: 0, mag: 0 },
    hp: 0, money: 500, potions: 5, bag: {}, stones: 0, stoneN: 0,
    loc: { town: true }, maxFloor: 1, floorKills: {}, explore: {},
    hunt: true, tactic: { potAt: 45, fleeAt: 30, engageAt: 30, monCap: 0, stopNoPot: false, mino: 'flee' },
    state: 'town',            // town / hunt / rest / away
    mons: [], spawnIn: 2, atb: 0, combo: 0, riposte: false, nextId: 1,
    online: false, lastSeen: 0,
    log: [], logSeq: 0,
    sess: null,               // 這趟下潛的統計
    created: Date.now(),
  };
}

// 攻速軟頂：每 0.5s tick 最多出手一次 → 填滿 ATB 要的速度＝200×gap；再堆只會卡在滿條。
// 溢出轉成薄攻擊／魔攻（遞減、最多約 +25%），並解鎖群怪「高速追擊（疾影連斬）」：
// 2×軟頂=+1、4×軟頂=+2、7×軟頂=+3（封頂 3 次；不加額外成長、不對單體王灌傷）。
const spdSoftOf = (gap) => 200 * Math.max(.01, gap || 1);
const spdOverK = (spd, gap) => {
  const soft = spdSoftOf(gap), over = Math.max(0, (spd || 0) - soft);
  if (!(over > 0)) return 0;
  return Math.min(.25, .08 * Math.log2(1 + over / soft));
};
const spdExtraOf = (spd, gap) => {
  const soft = spdSoftOf(gap);
  if (!spd || spd < soft * 2) return 0;
  const r = spd / soft;
  return r >= 7 ? 3 : r >= 4 ? 2 : 1;
};
// 戰鬥 2.0 有效 ATB 速度：140 以下線性（B1–18 體感不變），140 以上平滑對數漸近，永遠保留武器快慢手感
const effAtbSpd = (spd) => (spd <= 140 ? spd : 140 + 70 * Math.log2(1 + (spd - 140) / 140));
// 戰鬥 2.0 平滑防禦減傷：告別線性減法「要嘛刮痧 1 點、要嘛破防秒殺」的二元極端
function applyDef(raw, def, pen = 0, defK = .5) {
  const effDef = Math.max(0, (def || 0) * (1 - Math.min(.85, pen || 0)));
  if (!(effDef > 0)) return Math.max(1, raw);
  const ratio = (effDef * defK * 1.55) / (Math.max(18, raw * .8) + effDef * defK * 1.55);
  return Math.max(1, raw * (1 - Math.min(.78, ratio)));
}
// 能力值 → 戰鬥數值（戰鬥 2.0：防具活力同步拉起後期血防池，讓攻防血回到同一量級）
function stats(c) {
  // 能力值＝這一級的＋升級前累積的（原作：升級後能力歸零，但身體的強度都還在）
  const s = Object.fromEntries(STAT_KEYS.map((k) => [k, F.stOf(c, k)]));
  const t = D.WTYPE[gw(c).t], x = gearSum(c), g = (k) => x[k] || 0, L = F.lvK(c);
  // 戰鬥 2.0 深層防具生命池補齊：實掉 B19–70 防具原本平血僅有合成裝的 1/12，讓深層高防防具同步撐起實戰血池（不動 B1–18 與合成裝）
  const realArmorDef = Math.max(0, g('def') - 120);
  const effFlatHp = Math.max(g('hp'), realArmorDef * 4.5);
  const armorVit = Math.max(0, g('def') * .45 + g('hp') * .35 - 105);
  const hpGearK = 1 + .20 * (armorVit / (armorVit + 380));
  const dOver = Math.max(0, g('def') - 120);
  const defGearK = 1 + .45 * (dOver / (dOver + 400));
  const maxhp = Math.round((40 + s.end * .12 + s.str * .03 + effFlatHp) * (1 + g('hpPct')) * (t.hpK || 1) * L * hpGearK); // 大劍的人比較耐打（t.hpK）
  const spd = (40 + s.agi * .12) * Math.max(.3, 1 + g('speedPct')) * (PAS(c, 'rage') && c.hp < maxhp * (PASe(c, 'rage2') ? .6 : .5) ? (PASe(c, 'rage2') ? 1.55 : 1.4) : 1); // 狂暴／進化
  const overK = spdOverK(spd, t.gap), overM = 1 + overK;
  const kingK = PAS(c, 'king') ? 1 + (PASe(c, 'king2') ? .02 : .015 * pasPow(c, 'king')) * ((c.arts && c.arts.king) || 0) : 1;
  return {
    maxhp,
    // 出手越慢每下越重（乘上間隔倍率），各武器的基本每秒傷害一樣，差別在類型係數和特色
    atk: (6 + s.str * .05) * (1 + Math.pow(Math.max(0, g('atk')), .8) * .045) * t.dmg * t.gap * (1 + g('atkPct')) * L * F.lowHpK(c, maxhp) * kingK * overM, // 不退之王／進化；溢出攻速→薄攻擊
    // 裝備防禦乘平滑深層係數（防禦在深層不再形同虛設）
    def: (1 + s.end * .03 + g('def') * .6) * (1 + g('defPct')) * L * defGearK,
    spd,
    effSpd: Math.round(effAtbSpd(spd)),
    spdSoft: spdSoftOf(t.gap),
    spdOver: overK,
    spdExtra: spdExtraOf(spd, t.gap),
    dex: 45 + s.dex + g('dex'),
    crit: .05 + .6 * (1 - Math.exp(-s.dex / 1500)) + g('crit') + overK * .25, // 溢出攻速轉精準暴率（最高 +6.25%）
    // 魔法攻擊：魔力＋武器的攻擊力（一部分）；精神力上限跟魔力掛鉤（系統 B）
    matk: (5 + s.mag * .06) * (1 + Math.pow(Math.max(0, g('atk')), .8) * .045) * (1 + g('magPct')) * (t.magK || 1) * L * overM, // 法杖 magK；溢出攻速同樣轉魔攻
    // 2026-12-10：0.3→0.18、底 20→18，後期精神池不再像無限
    maxmp: Math.round((18 + s.mag * .18) * (1 + g('mpPct')) * (t.mpK || 1)),
    restK: g('restK'), idleK: g('idleK'), masteryK: g('masteryK'),
    critDmg: .5 + g('critDmg'), pen: Math.min(.8, g('armorPen')), aoe: g('aoeDmg'),
    block: Math.min(.5, g('block') + (t.block || 0)), dr: Math.min(.5, g('dmgTaken')), potK: g('potionHeal'),
    gap: t.gap,
    ev: g('evade') + overK * .2, regen: Math.min(.012, g('regenPct')), // 溢出攻速轉身法迴避（最高 +5%）；自然回復每秒最多 1.2%
    kheal: g('killHeal'),
    travel: Math.min(.6, g('travel')), lure: Math.min(.5, g('lure')), val: g('val'),
    castSpd: Math.min(.5, g('castSpd')), skillDmg: g('skillDmg'), dotDmg: g('dotDmg'), cdr: Math.min(.35, g('cdr')), healPow: g('healPow'),
  };
}
// 目前的武器類型和名字（空手就用創角選的類型）
// 神匠被動：進化版 (*2) 仍算進基礎被動；PASe 只認精確鍵（進化專用效果）
const PAS_BASE = {
  ambush2: 'ambush', first2: 'first', lure2: 'lure', shell2: 'shell', king2: 'king', tail2: 'tail',
  exec2: 'exec', guard2: 'guard', shadow2: 'shadow', quake2: 'quake', rage2: 'rage',
  swarm2: 'swarm', tide2: 'tide', mirror2: 'mirror', reap2: 'reap', ember2: 'ember',
  giant2: 'giant', scale2: 'scale',
  echo2: 'echo', mana2: 'mana', pierce2: 'pierce', combo2: 'combo',
  chrono2: 'chrono', frost2: 'frost', blood2: 'blood', warden2: 'warden',
};
const pasKeyOf = (p) => (p ? (PAS_BASE[p] || p) : '');
function pasCounts(c) {
  const m = {};
  if (!c || !c.eq) return m;
  for (const it of Object.values(c.eq)) if (it && it.pas) { const k = pasKeyOf(it.pas); m[k] = (m[k] || 0) + 1; }
  return m;
}
const PASn = (c, k) => {
  if (c && c.lvGate && c.lvGate.fight) return 0;
  return pasCounts(c)[k] || 0;
};
const PAS = (c, k) => PASn(c, k) > 0;
// 同被動穿 2 件以上觸發「被動共鳴」：自動升格為進階 (*2) 效果，不再白費第二件裝備
const PASe = (c, k) => {
  if (c && c.lvGate && c.lvGate.fight) return false;
  if (!c || !c.eq) return false;
  if (Object.values(c.eq).some((it) => it && it.pas === k)) return true;
  const base = PAS_BASE[k];
  return !!(base && PASn(c, base) >= 2);
};
// 戰鬥 2.0 神匠材質壓迫：未進化的低層神匠在深超過來源層 22 層以上時，被動威能隨落差遞減（最低 35%），解決初期神匠永遠換不掉
function itemPasPow(it, f, cnt) {
  if (!it || !it.pas) return 1;
  const pk = pasKeyOf(it.pas);
  if ((cnt || 0) >= 2) return 1; // 同被動共鳴視同深層重鍛
  const evo = !!(it.evo || (it.pas && it.pas !== pk));
  const srcF = evo ? Math.max(55, it.f || 55) : (it.f || (it.band ? it.band * 2 : f));
  const gap = Math.max(0, (f || 1) - srcF - 32);
  return gap <= 0 ? 1 : Math.max(.35, 1 - gap * .025);
}
function pasPow(c, k) {
  if (!c || !c.eq) return 1;
  const f = (c.loc && !c.loc.town && c.loc.f) || 1;
  const cnt = pasCounts(c)[k] || 0;
  if (cnt >= 2) return 1;
  let best = 0;
  for (const it of Object.values(c.eq)) {
    if (!it || pasKeyOf(it.pas) !== k) continue;
    const pow = itemPasPow(it, f, cnt);
    if (pow > best) best = pow;
  }
  return best || 1;
}
const SOUL = (c, k) => {
  if (c && c.lvGate && c.lvGate.fight) return false;
  return !!(c && c.eq && Object.values(c.eq).some((it) => it && it.soul === k));
};
function gw(c) { const w = c.eq && c.eq.weapon; return w ? { t: w.sub, n: w.n } : { t: c.wt || 'dagger', n: '拳頭' }; }
// 九格裝備的屬性加總
// 副手：盾牌、職業專屬副手（魔導書／魔石箭袋），或第二把單手武器（短刀、劍）。副手武器屬性算一半，普攻後有機率用副手追擊（追擊不長能力）
const OFF_OK = ['dagger', 'sword'], OFF_K = .5, OFF_HIT = { dagger: .5, sword: .35 }, OFF_MUL = .6;
const offWeapon = (c) => { const x = c.eq && c.eq.shield; return x && x.slot === 'weapon' ? x : null; };
const offSub = (c) => { const x = c.eq && c.eq.shield; return x && x.slot === 'shield' ? (x.sub || '') : ''; };
// 公會魔物生態研究圖鑑（從 15★ 起生效，不影響前 8 小時成長紅線）：每種怪 50/500/2000 隻解鎖 1/2/3 星
const BOOK_TIERS = [
  { at: 100, n: '歐拉麗活字典', dmg: .10, drop: .10, val: .10 },
  { at: 65,  n: '迷宮博物學者', dmg: .07, drop: .07, val: .07 },
  { at: 35,  n: '地下城紀錄員', dmg: .05, drop: .04, val: .05 },
  { at: 15,  n: '魔物觀察者',   dmg: .03, drop: 0,   val: .03 },
];
const bookStar = (k) => (k >= 2000 ? 3 : k >= 500 ? 2 : k >= 50 ? 1 : 0);
function bookResearch(c) {
  let stars = 0, studied = 0;
  for (const v of Object.values((c && c.book) || {})) { const s = bookStar(v || 0); if (s > 0) { stars += s; studied++; } }
  const cur = BOOK_TIERS.find((x) => stars >= x.at) || { at: 0, n: '見習紀錄', dmg: 0, drop: 0, val: 0 };
  const next = [...BOOK_TIERS].reverse().find((x) => x.at > stars) || null;
  return { stars, studied, n: cur.n, dmg: cur.dmg, drop: cur.drop, val: cur.val, next: next ? { at: next.at, n: next.n } : null };
}
function gearSum(c) {
  const o = {};
  for (const sl of I.SLOTS) {
    const it = c.eq && c.eq[sl]; if (!it) continue;
    const k0 = sl === 'shield' && it.slot === 'weapon' ? OFF_K : 1; // 副手拿武器：屬性算一半
    for (const [k, v] of Object.entries(I.itemStats(it))) o[k] = (o[k] || 0) + v * k0;
  }
  // 同被動共鳴：每對重複被動額外 +4% 攻／魔威／HP／防（最多 3 對 = +12%）
  if (!(c && c.lvGate && c.lvGate.fight)) {
    const pairs = Math.min(3, Object.values(pasCounts(c)).filter((n) => n >= 2).length);
    if (pairs > 0) { const b = pairs * .04; o.atkPct = (o.atkPct || 0) + b; o.magPct = (o.magPct || 0) + b; o.hpPct = (o.hpPct || 0) + b; o.defPct = (o.defPct || 0) + b; }
    const br = bookResearch(c);
    if (br.val > 0) o.val = (o.val || 0) + br.val;
    if (br.drop > 0) o.dropK = (o.dropK || 0) + br.drop;
  }
  const r = F.bonus(c, Q.talentStats(c, o));
  H.run('stats', c, r); // 外掛模組加屬性（直接改 r）
  return r;
}
const gearFx = gearSum;
const potHeal = (p) => Math.round((D.POTION.flat + p.maxhp * D.POTION.pct) * (1 + p.potK));
const pow = (u) => Math.max(u.atk, u.matk || 0) * 1.5 + u.def * 2 + u.maxhp * .15 + u.spd * .05;

// ---------------- 紀錄 ----------------
// merge：一樣的句子 60 秒內又來，就把前一行改成「（×N）」移到最下面，不再多寫一行（PLAYTEST D10）
// merge：一分鐘內、最近 12 行有同一句就合併成「（×N）」；merge 給字串時用它當合併的鍵（內容可以不同，顯示最新的那句）
// 戰鬥中的紅字（怪物蓄力、打中你、打斷詠唱、暈眩、狂暴…）只標了 danger：歸到「敵方」，篩選才藏得掉（使用者 12-08）
// 事件（ev）、偉業（feat）、已經有分類的不動
const LOG_CAT = /\b(me|enemy|loot|rare|sys|combo|ally|ab|ev|feat|lvup)\b/;
function log(c, cls, s, merge) {
  if (cls && !LOG_CAT.test(cls) && (/\btele\b/.test(cls) || (/\bdanger\b/.test(cls) && c && (c.mons || []).length))) cls += ' enemy'; // 怪物的蓄力預告一律算（同隊的跟隨者身上不一定有怪）
  if (merge) {
    const now = Date.now(), key = typeof merge === 'string' ? merge : s;
    for (let j = c.log.length - 1; j >= Math.max(0, c.log.length - 12); j--) {
      const o = c.log[j]; if (o.b !== key || now - o.t > 60000) continue;
      c.log.splice(j, 1); o.n = (o.n || 1) + 1;
      c.log.push({ i: ++c.logSeq, t: now, c: cls, s: `${s}（×${o.n}）`, b: key, n: o.n, rep: o.i });
      return;
    }
    c.log.push({ i: ++c.logSeq, t: now, c: cls, s, b: key });
    if (c.log.length > LOG_MAX) c.log.splice(0, c.log.length - LOG_MAX);
    return;
  }
  c.log.push({ i: ++c.logSeq, t: Date.now(), c: cls, s });
  if (c.log.length > LOG_MAX) c.log.splice(0, c.log.length - LOG_MAX);
}

// 剛被打倒的怪：出生和死亡在同一個推送間隔裡的，畫面也要看得到（不存檔）
const GONE = new Map();
function goneAdd(c, m) {
  const L = (GONE.get(c.id) || []).filter((g) => Date.now() - g.t < 1500);
  L.push({ id: m.id, n: m.n, lv: m.lv || 1, alv: m.alv || 0, tier: m.tier || 0, rare: !!m.rare, elite: !!m.elite, boss: m.k === 'mino' || !!m.boss, maxhp: m.maxhp, t: Date.now() });
  GONE.set(c.id, L.slice(-8));
}
const goneOf = (c) => (GONE.get(c.id) || []).filter((g) => Date.now() - g.t < 1500);
// 一般怪的擊倒、掉落：攢 30 秒寫成一行（不存檔）
const FOLD = new Map(), FOLD_MS = 30000;
function foldKill(c, n, got) {
  let f = FOLD.get(c.id); if (!f) FOLD.set(c.id, (f = { t: Date.now(), n: 0, kill: {}, got: {} }));
  f.n++; f.kill[n] = (f.kill[n] || 0) + 1; for (const g of got) f.got[g] = (f.got[g] || 0) + 1;
}
function foldFlush(c, force) {
  const f = FOLD.get(c.id); if (!f || (!force && Date.now() - f.t < FOLD_MS)) return;
  FOLD.delete(c.id);
  const L = (o) => Object.entries(o).map(([k, q]) => (q > 1 ? `${k} ×${q}` : k)).join('、');
  const g = L(f.got);
  log(c, 'loot', `擊倒 ${L(f.kill)}・魔石 ×${f.n}${g ? '・' + g : ''}`);
}

// ---------------- 成長 ----------------
// 跟動作版 gain() 同一個形狀：對手越強長越多，能力越高長越慢
// W1（使用者 12-08）：等級越高越難練。Lv1 照舊；Lv2 時 ×0.8、Lv3 ×0.7，每級再 −0.1，最低 ×0.1。NPC 在 world.js 用同樣的倍率放大升級門檻。
const lvGK = (lv) => (lv || 1) <= 1 ? 1 : Math.max(.1, Math.round((1 - .1 * lv) * 100) / 100);
function gain(c, k, base, ratio) {
  if (!c.sess) return;
  const cur = c.st[k] + c.pend[k];
  if (cur >= 999) return;
  // ratio² 地板 .05：過強一刀秒仍有下限；軟頂 1250／地板 .22：400–500 段別再貼死（前中期 cur 低時幾乎不變）
  const wgk = D.WTYPE[gw(c).t].gk || 1;
  const g = GAIN_K * base * clamp(ratio * ratio, .05, 2.5) * Math.max(.22, 1 - cur / 1250) * PY().gainK(c, k) * (c.loc && c.loc.zone === 'den' ? DEN_GK : 1) * (k === 'mag' ? Math.min(1, wgk) : wgk) * lvGK(c.lv) * H.mul('gainK', c, k); // gainK：種族的成長偏重（race.js）；魔力不吃重武器 1.5× gk 紅利
  c.pend[k] = Math.min(999 - c.st[k], c.pend[k] + g);
  // 全身鍛鍊：身體能力（力、耐、靈、敏）的成長，有一部分會分給落後太多的身體能力（不到最高的 40%）。
  // 落後越多分得越多；總量從係數扣回來（GAIN_K 跟著調），所以不會比較快，只是比較平均。
  if (k !== 'mag' && SPILL > 0) {
    const tot = (x) => c.st[x] + c.pend[x];
    const best = Math.max(...BODY.map(tot));
    const low = BODY.filter((x) => x !== k && tot(x) < best * .4 && tot(x) < 999);
    if (low.length) { const w = low.map((x) => 1 - tot(x) / (best * .4)), sw = w.reduce((a, b2) => a + b2, 0); low.forEach((x, i) => { c.pend[x] = Math.min(999 - c.st[x], c.pend[x] + g * SPILL * w[i] / Math.max(1, sw)); }); }
  }
}
const BODY = ['str', 'end', 'dex', 'agi'];
// 凶地：怪一直來、一直在打，每秒的出手和挨打是一般區域的 3 倍多；成長打折，讓凶地只多「錢和掉落」，不會練得更快
const DEN_GK = Number(process.env.DEN_GK || .18);
// 占位怪會在外面灌血：spawn 時先 defer 開場技
const DEFER_OPEN = new Set(['lvgate', 'rival', 'w_foe', 'w_ph1', 'w_ph2', 'w_ph3', 'w_ph4']);

// ---------------- 地下城 ----------------
function spawn(c, forceK, opt) {
  const f = c.loc.f, z = areaHere(c);
  const rareInc = (c.mix && c.mix.t && c.mix.t.incense > 0) ? 1.5 : 1;
  const k = forceK || (z.rare && rnd() < z.rare[1] * (PAS(c, 'lure') ? 3 : 1) * rareInc * (H.api.ecoRareK ? H.api.ecoRareK(c) : 1) ? z.rare[0] : pick(z.mons)), b = D.MON[k], fk = b.fixed ? 1 : D.floorK(f);
  opt = opt || {};
  // 稀有怪不吃區域倍率（牠本身就是重點）
  const hk = b.rare ? 1 : z.hpK, ak = b.rare ? 1 : z.atkK;
  const pk = PY().hpK(c); // 組隊：人多，怪也比較耐打（成長照原本的強度算，見 arts 的 powOf）
  const mk0 = b.fixed ? { hp: 1, atk: 1 } : D.monK(f), ag = b.fixed || b.rare ? 1 : D.monAge(k, f), mk = { hp: mk0.hp * ag, atk: mk0.atk * ag }; // 戰鬥強度照樓層目標（data.js monK）＋老面孔變強
  const hp = Math.round(b.hp * mk.hp * hk * pk);
  // 危險度：普通怪 = 模板 + 區域；稀有怪本來不加區域，但至少要踩在該區普通怪上限之上（深層稀有血已 × monK，標籤卻卡在舊模板會很好笑）
  let lv = b.lv + (b.rare ? 0 : z.lv);
  if (b.rare && !b.fixed) {
    const local = (z.mons || []).map((x) => D.MON[x]).filter((x) => x && !x.rare && !x.fixed && !x.hidden && !x.lord);
    if (local.length) lv = Math.max(lv, Math.max(...local.map((x) => x.lv + (z.lv || 0))) + 1);
  }
  const m = {
    id: c.nextId++, k, n: b.n, hp, maxhp: hp, pk, lv, rare: !!b.rare,
    atk: b.atk * mk.atk * ak, def: b.def * fk * (b.fixed || b.rare ? 1 : D.deepDefK(f)), spd: b.spd * D.MON_SPD_K(f), dex: b.dex * fk,
    val: Math.max(1, Math.round(b.val * fk * z.valK * D.VAL_K * D.earlyK(f) * D.deepK(f))),
    atb: z.firstK ? .55 + rnd() * .4 : z.frenzy ? rnd() * .1 : rnd() * .4, age: 0, // 食料庫：還在吃，慢半拍
  };
  // 深層：蓄力／特殊技較勤（智商更高的感覺）；B1–29 不變
  if (!b.fixed && !b.rare && b.tele && D.deepTeleK(f) < 1) {
    m.tele = { ...b.tele, every: Math.max(1.5, b.tele.every * D.deepTeleK(f)) };
  }
  // 同名的怪加上編號，紀錄比較好認：用第一個沒人用的
  const used = new Set(c.mons.filter((x) => x.k === k).map((x) => x.n));
  m.n = ['', 'Ｂ', 'Ｃ', 'Ｄ', 'Ｅ'].map((s) => b.n + s).find((n) => !used.has(n)) || b.n;
  // 闇之森：怪一出現就醒著——未進化暗殺吃不到；進化暗殺／暮影紫套可讓怪不預醒
  if (z.dwood && !PASe(c, 'ambush2')) {
    const VS = (() => { try { return require('./vsets'); } catch (_) { return null; } })();
    if (!VS || VS.duskMaybeAwake(c, rnd)) m.acted = 1;
  }
  // 凶地／monK 超出 floorK：記在 ghk／gak，powOf 除掉。B30+ 用 growStripK 略放寬，深層壓迫才不會越難越慢練。
  if (z.arena) { const n = c.arenaN || 0; m.val = Math.round(m.val * (1 + Math.min(1, n * .01))); } // 競技場：連殺越多魔石越大
  if (z.bone && b.undead) m.rise = z.bone; // 骸骨區：亡者倒下一次會再站起來
  {
    const sk = D.growStripK(f), exH = Math.max(1e-9, mk.hp / fk), exA = Math.max(1e-9, mk.atk / fk);
    m.ghk = (z.den ? z.hpK : 1) * Math.pow(exH, sk);
    m.gak = (z.den ? z.atkK : 1) * Math.pow(exA, sk);
  }
  c.mons.push(m);
  { const co = PY().CO().coOf(c); if (co) m.co = co; } // 真人組隊：整隊共用的怪
  F.decorate(c, m);
  if (H.api.ecoSpawn && !forceK && !opt.quiet) H.api.ecoSpawn(c, m); // 地城的生態：區域之主
  if (!forceK && !opt.quiet) H.run('spawned', c, m); // Y3 樓層的特別種（named.js）
  if (opt.quiet) { /* 殘響等：外面自己寫紀錄 */ }
  else if (m.elite || m.k === 'mino' || m.named || b.hidden) {} // 強化種、牛頭人在 fun.js 另外寫紀錄；特別種在 named.js
  else if (m.rare) log(c, 'rare', `稀有怪物 ${m.n} 出現了！`, 1); // 不廣播（使用者 12-08：稀有怪不要佔頻道）
  else log(c, 'enemy hit', pick([`${m.n} 從岩縫裡鑽了出來。`, `${m.n} 發現了你。`, `${m.n} 朝你逼近。`]));
  // 占位怪會在外面重算血量（黑角／升級關／鬥技場 w_foe…）：開場技先砍會秒掉占位 → 空場假通關
  const deferOpen = opt.quiet || opt.deferOpen || DEFER_OPEN.has(forceK);
  if (deferOpen) { m.needScale = 1; }
  else openSpawn(c, m);
  return m;
}
// 灌完真血後再叫：陷阱／衝鋒／槍弓先手（可重入防護）
function openSpawn(c, m) {
  if (!c || !m || !c.mons.includes(m) || m.hp <= 0 || m.opened) return false;
  m.opened = 1; delete m.needScale;
  AR().onSpawn(c, m);
  if (c.hp > 0 && c.mons.includes(m)) {
    if (gw(c).t === 'spear') strike(c, stats(c), m, .6, '搶先刺出', false, { gk: PY().rateK(c) });
    else if (gw(c).t === 'bow') strike(c, stats(c), m, .55, '搶先射出一箭', false, { gk: PY().rateK(c) });
  }
  return true;
}

function hitRoll(aDex, dDex, mist = 0) { return rnd() < clamp(.85 + (aDex - dDex) / 300 - mist, .3, .97); }

// 戰鬥的核心（出手、被打、戰術清單、武技、魔法、狀態）在 arts.js（系統 B）
// 這裡留著原本的名字給其他模組用：strike(c, p, m, mul, verb, aoe, o) 回傳造成的傷害
let A = null;
const AR = () => A || (A = require('./arts'));
const AD_ = () => require('./artsdata');
// 組隊（隊友、仇恨、里維拉）和樓層主：party.js（最後才載入）
let PM = null;
const PY = () => PM || (PM = require('./party'));
function strike(c, p, m, mul, verb, aoe, o) { return AR().strike(c, p, m, mul, verb, aoe, o); }

function kill(c, m) {
  if (m.rival && H.first('rivalDown', c, m)) return; // Y4 宿敵不會死（rival.js）
  if (m.rise && !m.co && m.lastEl !== 'fire' && m.lastEl !== 'light') { // 骸骨區：火和光以外，骨頭會再拼起來
    m.hp = Math.round(m.maxhp * m.rise); delete m.rise; m.atb = 0;
    log(c, 'enemy', `${m.n} 散落的骨頭喀啦喀啦地拼了回去，又站了起來！`); return;
  }
  c.mons = c.mons.filter((x) => x !== m);
  goneAdd(c, m);
  if (m.co && PY().CO().kill(c, m)) return; // 真人組隊：有出手的人各自結算（coop.js）
  reward(c, m);
}
// 打倒一隻怪的收穫（魔石、掉落、圖鑑、探索、任務）
function reward(c, m) {
  c.stones += m.val; c.stoneN++;
  c.sess.kills++; c.sess.val += m.val;
  c.book = c.book || {}; c.book[m.k] = (c.book[m.k] || 0) + 1;
  { const p = stats(c); if (p.kheal) c.hp = Math.min(p.maxhp, c.hp + p.kheal); }
  if (m.lord) lordDown(c, m);
  { const z = areaHere(c); if (z && z.frenzy) { const L = c.mons.filter((o) => o !== m && o.hp > 0 && !o.frenzy); for (const o of L) { o.frenzy = 1; o.atk *= 1.3; o.atb = Math.max(o.atb, .6); } if (L.length) log(c, 'enemy hit', '石英柱旁的怪物全都停下了進食，朝你撲了過來！'); } }
  // 回聲迷宮：打倒後有機率留下殘響（較弱；殘響本身不再殘響）
  { const z = areaHere(c);
    if (z && z.echo && !m.echo && !m.lord && !m.rare && !m.elite && !m.named && c.state === 'hunt' && rnd() < z.echo) {
      const ex = spawn(c, m.k, { quiet: 1 });
      if (ex) {
        ex.echo = 1; ex.n = `${(D.MON[m.k] || {}).n || m.n}的殘響`;
        ex.hp = ex.maxhp = Math.max(1, Math.round(ex.maxhp * .55));
        ex.atk *= .55; ex.val = Math.max(1, Math.round(ex.val * .45));
        ex.atb = .35 + rnd() * .4;
        log(c, 'enemy hit', `走廊裡還留著剛才的聲音——${ex.n}凝了出來。`);
      }
    }
  }
  const f = c.loc.f;
  if (f === 0) { surfaceReward(c, m); return; } // 地面（怪物祭、鬥技場、戰爭遊戲）：不是地城，沒有掉落和探索
  c.floorKills[f] = (c.floorKills[f] || 0) + 1;
  explore(c, f, D.EXPLORE_PER_KILL);
  const got = [];
  for (const [n, v, p] of D.DROPS[m.k] || []) if (rnd() < p) { c.bag[n] = (c.bag[n] || 0) + 1; c.sess.val += priceOf(n); got.push(n); }
  if (m.rare) log(c, 'rare', `擊倒 ${m.n}・魔石${got.length ? '、' + got.join('、') : ''}`);
  else foldKill(c, m.n, got); // 一般怪：30 秒一行摘要（專家評測 #4：紀錄洗版）
  const az = areaHere(c) || {};
  if ((m.rare || m.elite || m.boss) && rnd() < (m.boss ? .04 : m.elite ? .01 : .005)) { c.ws.star = (c.ws.star || 0) + 1; c.invVer++; log(c, 'loot rare', `${m.n} 倒下的地方，有一顆透著星光的石頭——天石。`); }
  const ak = az.arena ? 1 + Math.min(1, (c.arenaN || 0) * .01) : 1; // 競技場：連殺加成
  if (az.arena) { c.arenaN = (c.arenaN || 0) + 1; if (c.arenaN % 25 === 0) log(c, 'feat', `競技場的連殺到了 ${c.arenaN}。看台上沒有人，但湧出來的怪更多了。`); }
  const it = I.rollDrop(R, f, m.rare, (1 + (gearSum(c).dropK || 0)) * (az.dropK || 1) * ak);
  if (it) pickUp(c, it);
  rareMat(c, m, f, az);
  // 2026-12-09：普通怪本來就不掉；稀有／強化種機率略提高（掛整晚比較不會空手）
  if (rnd() < (m.boss ? .12 : m.elite ? .08 : m.rare ? .05 : az.den ? .008 : 0)) { c.ws.bless = (c.ws.bless || 0) + 1; c.invVer++; log(c, 'loot rare', `${m.n} 倒下的地方，有一顆微微發著暖光的石頭——祝福石。`); }
  if (az.den && rnd() < .04) { c.ws.enh = (c.ws.enh || 0) + 1; c.invVer++; log(c, 'loot rare', `${m.n} 的殘骸裡滾出一顆強化石！`); } // 凶地的稀有掉落
  if (Q.onKill(c, m.k, f)) questReady(c);
  F.onKill(c, m);
  H.run('kill', c, m);
}

// 地面的戰鬥：只算魔石和任務，不掉裝備、素材、稀有石，也不算樓層的探索和擊倒數
function surfaceReward(c, m) {
  foldKill(c, m.n, []);
  if (Q.onKill(c, m.k, 0)) questReady(c);
  F.onKill(c, m);
  H.run('kill', c, m);
}
// 安全樓層（里維拉）是冒險者自己的城市，往下的樓梯大家都知道在哪，不用自己找
const safeFloor = (f) => !!(D.FLOORS[f] && D.FLOORS[f].areas.some((a) => a.t === 'safe'));
function safeStair(c) {
  const f = c.maxFloor;
  if (f >= D.MAX_FLOOR || !safeFloor(f) || (F.stairLocked(c, f) && ((c.explore && c.explore[f]) || 0) >= D.exploreNeed(f) - 1)) return;
  explore(c, f, D.exploreNeed(f));
}
// 探索度：在最深的那層狩獵和擊倒怪物會累積，滿了就找到往下的樓梯
function explore(c, f, pts) {
  if (f !== c.maxFloor || f >= D.MAX_FLOOR) return;
  c.explore = c.explore || {};
  pts *= F.wbExplore(c, f); // 世界的祝福（B19 以後）
  { const st = gearSum(c).stairs; if (st > 0) pts *= 1 + Math.min(.5, st); } // R5 飾品：探索
  pts *= H.mul('exploreK', c, f); // 遠征的後援小隊分頭找路（expsquad.js）
  c.explore[f] = (c.explore[f] || 0) + pts;
  if (F.stairLocked(c, f) && c.explore[f] >= D.exploreNeed(f)) {
    c.explore[f] = D.exploreNeed(f) - 1;
    const need = F.needLv(f + 1), seg = { 2: '中層', 3: '更深的地方', 4: '深層', 5: '最深處', 6: '更深淵的無圖地帶' }[need] || '下面';
    if ((c.gateHint || (c.midHint ? 2 : 0)) < need) { c.gateHint = need; c.midHint = true; log(c, 'sys', `你找到了往${seg}的樓梯，但公會規定 Lv.${need} 以上才能下去。`); }
    return;
  }
  // 深層樓層主（全城 raid）：牠還在就過不去——誰打倒都行，重生前都過得去
  const LD = D.LORDS[f];
  if (LD && LD.shared && !PY().passable(f) && c.explore[f] >= D.exploreNeed(f)) {
    c.explore[f] = D.exploreNeed(f) - 1;
    if (!(c.lordHint && c.lordHint[f])) { (c.lordHint = c.lordHint || {})[f] = 1; const a = D.areaOf(f, LD.zone); log(c, 'danger', `你找到了「${a.n}」——樓層主「${D.MON[LD.k].n}」守在那裡：打倒牠（或等別人打倒牠），才過得去。`); }
    return;
  }
  // 舊個人巢（若還有）：沒打倒過，樓梯就在牠身後
  if (LD && !LD.shared && !(c.lords && c.lords[f]) && c.explore[f] >= D.exploreNeed(f)) {
    c.explore[f] = D.exploreNeed(f) - 1;
    if (!(c.lordHint && c.lordHint[f])) { (c.lordHint = c.lordHint || {})[f] = 1; const a = D.areaOf(f, LD.zone); log(c, 'danger', `你找到了「${a.n}」——${D.MON[LD.k].n}的巢。往下的路就在牠身後：打倒牠，才過得去。`); }
    return;
  }
  // B17 的歌利亞：找到的是嘆息大廳；牠還在，就過不去（被誰打倒都行，重生前都過得去）
  if (f === D.BOSS_FLOOR && !PY().passable() && c.explore[f] >= D.exploreNeed(f)) {
    c.explore[f] = D.exploreNeed(f) - 1;
    if (!(c.lordHint && c.lordHint[f])) { (c.lordHint = c.lordHint || {})[f] = 1; log(c, 'danger', '你找到了嘆息大廳。往下的路就在大廳的另一頭——樓層主「歌利亞」守在那裡。不打倒牠，過不去。'); }
    return;
  }
  if (c.explore[f] >= D.exploreNeed(f)) {
    c.maxFloor = f + 1;
    emit(`${c.name} 找到了往 B${f + 1} 的樓梯。`);
    log(c, 'sys', `你找到了往 B${f + 1} 的樓梯。`);
    if (f === D.BOSS_FLOOR && c.lordHint && c.lordHint[f]) log(c, 'sys', '歌利亞倒下了。嘆息大廳的另一頭，往 B18 的路空了出來。');
    if (Q.done(c) && Q.cur(c).g.t === 'reach') questReady(c);
    safeStair(c);
  }
}
// 這一層有樓層主：探索找的是牠的房間（畫面用）。王倒了也要回傳（alive:0），
// 不然側欄會變成一般「找樓梯」，分不清是王不在還是還沒摸清往下的路。
function lordGate(c, f) {
  const LD = D.LORDS[f];
  if (LD && LD.shared) {
    const alive = !PY().passable(f) ? 1 : 0;
    return { n: D.MON[LD.k].n, room: D.areaOf(f, LD.zone).n, found: !!(c.lordHint && c.lordHint[f]), shared: 1, alive };
  }
  if (LD && !LD.shared) {
    const alive = !(c.lords && c.lords[f]) ? 1 : 0;
    if (!alive) return null; // 個人王打完當下就開路，不會停在「王倒了還在探索」
    return { n: D.MON[LD.k].n, room: D.areaOf(f, LD.zone).n, found: !!(c.lordHint && c.lordHint[f]), alive: 1 };
  }
  if (f === D.BOSS_FLOOR) {
    const alive = !PY().passable() ? 1 : 0;
    return { n: '歌利亞', room: '嘆息大廳', found: !!(c.lordHint && c.lordHint[f]), shared: 1, alive };
  }
  return null;
}
// ---------------- 深層的樓層主（個人戰殘件；共用王改走 raidboss）----------------
const lordReady = (c, f) => {
  const L = D.LORDS[f]; if (!L || L.shared) return false;
  const t = c.lords && c.lords[f]; return !t || PY().now() - t >= L.resp;
};
// 原作特色：雙頭紅霧削弱魔法（個人巢殘件；raid 的 mist 在 raidboss）
H.on('dealK', (c, m, o) => {
  if (!m || !m.lord || m.bf || !o || !o.mag) return;
  const L = D.LORDS[m.lord]; return L && L.mist != null ? L.mist : undefined;
});
function lordSummon(c) {
  const L = (c.mons || []).find((m) => m.lord && !m.bf); if (!L) return;
  const conf = D.LORDS[L.lord], S = conf && conf.summon; if (!S) return;
  L._sumAt = (L._sumAt || 0) + TICK;
  const n = (c.mons || []).filter((m) => !m.lord && m.k === S.k).length;
  if (L._sumAt < S.every || n >= S.max || (c.mons || []).length >= 8) return;
  L._sumAt = 0;
  const m = spawn(c, S.k); if (m) { m.fromLord = 1; log(c, 'danger', `${L.n}從地裡喚出了${m.n}！`); }
}
function lordDown(c, m) {
  if (m.bf) return; // 全城 raid 由 raidboss.defeat 結算
  const f = m.lord, first = !Object.hasOwn(c.lords || {}, f);
  (c.lords = c.lords || {})[f] = PY().now();
  const gold = 2 + Math.floor(f / 10); c.bag['金核'] = (c.bag['金核'] || 0) + gold;
  if (rnd() < .2) { c.ws.star = (c.ws.star || 0) + 1; c.invVer++; log(c, 'loot rare', `${m.n} 巨大的魔石旁邊，躺著一顆透著星光的天石。`); }
  const bl = 2 + Math.floor(f / 15); c.ws.bless = (c.ws.bless || 0) + bl; c.invVer++;
  log(c, 'feat', `✦ 樓層主「${m.n}」倒下了。牠的巢裡留下了 ${gold} 顆金核和 ${bl} 顆祝福石。`);
  emit(`${c.name} 討伐了 B${f} 的樓層主「${m.n}」！`);
  c.bossEcho = { day: PY().today(), n: m.n, f, kind: 'solo' }; // 回地面再結一句（只敘事）
  if (first) { F.addExc(c, F.firstVictory(c, F.needLv(f), 6), `首次討伐 B${f} 的樓層主「${m.n}」`, f); if (c.maxFloor === f) { log(c, 'sys', `${m.n}倒下的地方後面，就是往下的路。`); explore(c, f, D.exploreNeed(f)); } } // 打完就能下去
}
// 激流：沖到下一層（下一層要是去不了——等級不夠、樓層主擋著——就只是被沖上岸，嗆了幾口水）
function swept(c) {
  const f = c.loc.f, to = f + 1, p = stats(c);
  c.hp = Math.max(1, c.hp - p.maxhp * .12);
  if (!D.FLOORS[to] || F.stairLocked(c, f) || (D.LORDS[f] && (D.LORDS[f].shared ? !PY().passable(f) : !(c.lords && c.lords[f])))) { log(c, 'danger', '腳下的岩石一滑，你被激流捲走——好不容易抓住岸邊的樹根，爬了回來。'); return false; }
  log(c, 'danger', `腳下的岩石一滑，激流把你整個捲進了瀑布……回過神來，已經在 B${to} 了。`);
  if (to > c.maxFloor) { c.maxFloor = to; emit(`${c.name} 被瀑布沖到了 B${to}。`); log(c, 'sys', `沒想到會用這種方式來到 B${to}。`); }
  foldFlush(c, true);
  enterArea(c, to, D.FLOORS[to].areas[0].k);
  return true;
}
// 目前所在的區域（舊存檔的 safe/danger 會落到該層第一個區域）
function areaHere(c) { return D.areaOf(c.loc.f, c.loc.zone); }

// 輪到玩家：照戰術清單決定要做什麼（arts.js）
function playerAct(c) { AR().playerAct(c, stats(c)); }

// 普攻（含四種武器原本的特色）：短刀閃避後的下一刀、劍每第三下順勢一掃、重武器每第三下橫掃、長槍貫穿
function basicAttack(c, p, tg, o = {}) {
  const t = gw(c).t, w = gw(c).n;
  o = { basic: 1, ...o };
  if (!o.el) { const el = H.first('weaponEl', c); if (el) o.el = el; } // R4 魔劍武器：普攻帶屬性
  c.combo++;
  const third = c.combo % 3 === 0;
  // 波及別隻的傷害不算成長（noGain）：每秒的成長只看主要那一下，四種武器一樣快
  const others = c.mons.filter((m) => m !== tg), side = { ...o, noGain: 1, noAct: 1 };
  if (t === 'heavy' && third && others.length) {
    log(c, 'me hit', `你掄起${w}橫掃一圈！`);
    strike(c, p, tg, 1.15, '的橫掃掃中目標', false, o); tg.atb = Math.max(0, tg.atb - .5);
    for (const m of others) { strike(c, p, m, .9, '的橫掃掃中目標', true, side); m.atb = Math.max(0, m.atb - .5); }
    if (PAS(c, 'quake')) { const st = PASe(c, 'quake2') ? 2.5 : 1.5; for (const m of [...c.mons]) AR().applyM(c, p, m, 'stun', st, null, 1); if (c.mons.length) log(c, 'me hit', '地面被震裂了，怪物們站不穩（震地）！', 1); }
    return;
  }
  // 短刀：只有一隻的時候專心刺（×1.25）；普攻拆成多段（每段獨立結算，好磨硬殼「每一下」上限）
  const solo = t === 'dagger' && !others.length;
  const bowVerb = pick([`拉弓射向 ${tg.n}`, `一箭射向 ${tg.n}`, `瞄準 ${tg.n} 放箭`]);
  const fistVerb = pick([`一拳揍向 ${tg.n}`, `揮拳打向 ${tg.n}`, `朝 ${tg.n} 肘擊`]);
  const fistFin = third && t === 'fist';
  const verb = t === 'bow' ? bowVerb : t === 'fist' ? (fistFin ? `蓄力一記重拳砸向 ${tg.n}` : fistVerb) : pick([`揮出${w}`, `用${w}砍向 ${tg.n}`, `朝 ${tg.n} 出手`]);
  const twinForm = t === 'dagger' && c.eq && c.eq.weapon && c.eq.weapon.form === 'twin';
  const splitN = t === 'dagger' ? (twinForm ? 3 : 2) : ((t === 'fist' && !fistFin) || t === 'bow' ? 2 : 1);
  if (splitN > 1) {
    const total = solo ? 1.25 : 1;
    const seg = total / splitN;
    const follow = t === 'dagger'
      ? (twinForm ? ['左刃補上一劃', '右刃再刺進去'] : ['手腕一轉再刺一下'])
      : t === 'bow' ? ['連射出第二箭'] : ['再補一拳'];
    for (let i = 0; i < splitN; i++) {
      if (i && (tg.hp <= 0 || !c.mons.includes(tg))) break;
      strike(c, p, tg, seg, i ? follow[i - 1] : verb, false, { ...o, gk: 1 / splitN, ...(i ? { noGain: 1 } : {}) });
    }
  } else {
    strike(c, p, tg, fistFin ? 1.35 : 1, verb, false, fistFin ? { ...o, st: { stun: [.5, 1] } } : o);
  }
  const ow = offWeapon(c);
  if (ow && tg.hp > 0 && c.mons.includes(tg) && rnd() < (OFF_HIT[ow.sub] || 0)) strike(c, p, tg, OFF_MUL, `反手用${ow.n}追擊`, false, { ...o, noGain: 1 });
  // 弓手副手「魔石箭袋」：普攻 28% 機率追加一發魔石連射箭
  if (t === 'bow' && offSub(c) === 'quiver' && tg.hp > 0 && c.mons.includes(tg) && rnd() < .28) strike(c, p, tg, .55, '從箭袋抽出魔石箭連射', false, { ...o, noGain: 1, noAct: 1 });
  // 長槍：刺中就把怪往後推（行動條倒退；強敵減半）
  if (t === 'spear' && tg.hp > 0 && c.mons.includes(tg)) tg.atb = Math.max(0, tg.atb - (tg.ext || tg.boss ? .08 : .15));
  // 劍：每下帶到旁邊一隻（×0.45），第三下掃到全部（×0.6）
  if (t === 'sword' && others.length) { if (third) for (const m of others) strike(c, p, m, .6, '順勢一掃', true, side); else strike(c, p, others[0], .5, '順勢帶到', true, side); }
  // 弓：連射旁邊一隻（×0.35，弱於劍），第三下箭雨掃全部（×0.5）——雙手、沒有推條，靠連射換輸出
  if (t === 'bow' && others.length) { if (third) for (const m of others) strike(c, p, m, .5, '的箭雨掃中', true, side); else strike(c, p, others[0], .35, '連射出第二箭，打中', true, side); }
  // 拳：雙手空位補償——每兩下餘波掃旁邊（×0.45），第三下重拳橫掃全場（×0.45）；裝備「震地」神匠拳套也能觸發震地
  if (t === 'fist' && others.length) {
    if (third) for (const m of others) strike(c, p, m, .45, '的重拳氣浪波及', true, side);
    else if (c.combo % 2 === 0) strike(c, p, others[0], .45, '的餘拳掃到', true, side);
  }
  if (fistFin && PAS(c, 'quake') && c.mons.length) { const st = PASe(c, 'quake2') ? 2.5 : 1.5; for (const m of [...c.mons]) AR().applyM(c, p, m, 'stun', st, null, 1); log(c, 'me hit', '地面被震裂了，怪物們站不穩（震地）！', 1); }
  // 大劍：每下的餘勁波及其他全部（×0.4）
  if (t === 'heavy' && others.length) for (const m of others) strike(c, p, m, .4, '的餘勁波及', true, side);
  // 影分身：每第三下（進化：每第二下 ×1.0），影子在另一隻（沒有就同一隻）身上重複一次
  const shEvo = PASe(c, 'shadow2'), shHit = shEvo ? (c.combo % 2 === 0) : third;
  if (shHit && PAS(c, 'shadow') && c.mons.length) { const L = c.mons.filter((m) => m !== tg), m = L.length ? pick(L) : c.mons[0]; strike(c, p, m, shEvo ? 1 : .8, '的影子跟著斬了過去', true, side); }
}

// 高速追擊（疾影連斬）：攻速達軟頂 2／4／7 倍時，多怪場合順勢追加 1～3 擊
// 守住單挑與 8 小時成長紅線：不加額外成長（noGain）、不重複灌爆單體王／強敵
function speedChase(c, p, initTg) {
  const extra = p && p.spdExtra || 0;
  if (!extra || c.state !== 'hunt' || c.loc.town || c.trip || !c.mons.length) return 0;
  const el = H.first('weaponEl', c);
  const hit = new Set();
  let killed = 0;
  if (initTg) {
    hit.add(initTg);
    if (!c.mons.includes(initTg) || initTg.hp <= 0) killed++;
  }
  const isSpecial = (m) => !!(m.boss || m.ext || m.rival || m.lvGate);
  let did = 0;
  for (let i = 0; i < extra; i++) {
    if (c.state !== 'hunt' || c.loc.town || c.trip || !c.mons.length) break;
    let next = c.mons.find((m) => m.hp > 0 && !hit.has(m));
    let same = false;
    if (!next && killed > 0) {
      next = c.mons.find((m) => m.hp > 0 && !isSpecial(m));
      same = !!next;
    }
    if (!next) break;
    hit.add(next);
    const verb = same ? '順勢掠過再補一擊' : '疾影閃身斬向';
    strike(c, p, next, same ? .85 : 1, verb, false, { basic: 1, noGain: 1, noAct: 1, chase: 1, ...(el ? { el } : {}) });
    did++;
    if (!c.mons.includes(next) || next.hp <= 0) killed++;
  }
  return did;
}

// 怪物出手（蓄力、狀態、架式反擊等都在 arts.js）
function monAct(c, m) { AR().monAct(c, m, stats(c)); }

function faint(c, m) {
  c.arenaN = 0;
  if (c.loc.f === 0) { // 地面倒下：被抬去醫務室，背包還在身上
    log(c, 'danger', `你被 ${m.n} 打倒了，眼前一黑……醒來時已經在公會的醫務室，背包還在身邊。`);
    c.sess.faints++; c.faintN = (c.faintN || 0) + 1;
    F.clear(c);
    H.run('faint', c, m);
    toTown(c, true);
    return;
  }
  emit(`${c.name} 在 B${c.loc.f}「${areaHere(c).n}」被「${m.n}」打倒了。`);
  const lostV = c.stones + Object.entries(c.bag).reduce((s, [n, k]) => s + priceOf(n) * k, 0);
  log(c, 'danger', `你被 ${m.n} 打倒了，眼前一黑……`);
  log(c, 'danger', `醒來時已經在公會的醫務室。背包不在身邊——裡面的魔石和素材（約 ${fmt(lostV)} 法利）大概還丟在倒下的地方。`);
  c.sess.faints++; c.faintN = (c.faintN || 0) + 1;
  c._lost = { s: c.stones, n: c.stoneN, b: { ...c.bag } }; // 遺落的背包（world.js）
  c.stones = 0; c.stoneN = 0; c.bag = {};
  F.clear(c);
  H.run('faint', c, m);
  delete c._lost;
  toTown(c, true);
}

function priceOf(name) {
  if (D.RMAT[name]) return D.RMAT[name].v;
  for (const k in D.DROPS) for (const [n, v] of D.DROPS[k]) if (n === name) return Math.max(1, Math.round(v * D.VAL_K));
  return 0;
}

// ---------------- 每 0.5 秒 ----------------
function tickChar(c, now) {
  foldFlush(c);
  safeStair(c);
  if (c.loc && c.loc.town) {
    potRefill(c); deliverGuildGear(c);
    // 在地面就是在家：上限變了（選種族、更新恩惠、換裝）血條也跟著是滿的
    if (!c.trip) { const mh = stats(c).maxhp; if (c.hp !== mh) c.hp = mh; }
  } else supply(c);
  if (c.trip) { tickTrip(c); return; }
  if (c.loc.town) return;
  // 斷線太久：退到安全的角落，不再打怪也不再成長
  if (!c.online && now - c.lastSeen > GRACE * 1000 && c.state !== 'away') {
    log(c, 'sys', '你離開太久了，角色退到安全的角落坐下來休息。');
    c.mons = []; c.state = 'away';
  }
  if (c.state === 'away') return;
  const p = stats(c);
  const campR = (c.loc && c.loc.f === 50 && typeof H.api.b50CampRegen === 'function') ? H.api.b50CampRegen() : 1;
  if (c.state === 'rest') {
    c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .02 * areaHere(c).regen * (1 + p.restK) * campR * TICK);
    AR().restTick(c, p); // 精神力、冷卻、狀態慢慢退掉
    PY().restTick(c, p, .02 * areaHere(c).regen * campR); // 隊友一起休息
    if (areaHere(c).safe) H.run('dungeonTick', c, p); // 安全樓層休息也要結算護衛等到站
    if (c.hp >= p.maxhp && c.hunt && PY().restDone(c)) { c.state = 'hunt'; log(c, 'sys', PY().alive(c).length ? '大家的 HP 都回滿了，繼續狩獵。' : 'HP 回滿了，繼續狩獵。'); }
    return;
  }
  // 沒在狩獵、身邊也沒怪：站著喘口氣；異常事態照樣走完（不然宴會的倒數會卡在 0）
  if (!c.hunt && !c.mons.length) {
    if (c.ev && (c.ev.cur || c.ev.ask)) F.tick(c, p);
    if (!c.mons.length) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .015 * areaHere(c).regen * campR * TICK);
    if (areaHere(c).safe) H.run('dungeonTick', c, p); // 里維拉歇腳也要讓商人護衛結算
    return;
  }
  if (!c.sess) c.sess = newSess(); // 舊存檔或手寫存檔可能沒有 sess
  c.sess.secs += TICK;
  // 引怪
  const z0 = areaHere(c);
  // 全城 raid 巢：走進來就加入共用戰（同歌利亞大廳）
  if (z0.lair && c.hunt && !F.paused(c) && D.LORDS[c.loc.f] && D.LORDS[c.loc.f].shared) {
    try { require('./raidboss').tryJoin(c); } catch (_) { /* */ }
  }
  // 個人巢殘件：主在的話，走進來就會遇上
  else if (z0.lair && c.hunt && !F.paused(c) && !c.mons.length && lordReady(c, c.loc.f)) {
    const m = spawn(c, z0.lord); if (m) { m.lord = c.loc.f; log(c, 'danger', `${(D.LORDS[c.loc.f] || {}).wake || '整個巢都在動。'}樓層主「${m.n}」抬起了頭。`); emit(`${c.name} 在 B${c.loc.f} 挑戰樓層主「${m.n}」。`); }
  }
  // 怪潮：每隔一陣子一整波怪湧過來（不管上限）
  const duel = !!(c.rival && c.rival.on) || !!(c.lvGate && c.lvGate.fight); // 黑角與隱藏關的一對一：旁邊的怪和怪潮不會來湊熱鬧
  if (z0.tide && c.hunt && !duel && c.state === 'hunt' && !F.paused(c)) {
    c.tideIn = (c.tideIn == null ? z0.tide : c.tideIn) - TICK;
    if (c.tideIn <= 0) { c.tideIn = z0.tide * (.7 + rnd() * .6); log(c, 'danger', '地平線上揚起沙塵——怪潮來了！'); for (let i = 0; i < 3; i++) spawn(c); }
  }
  // 紫晶裂縫：每隔一陣子從縫裡再湧出怪
  if (z0.rift && c.hunt && !duel && c.state === 'hunt' && !F.paused(c)) {
    c.riftIn = (c.riftIn == null ? z0.rift : c.riftIn) - TICK;
    if (c.riftIn <= 0) { c.riftIn = z0.rift * (.75 + rnd() * .5); log(c, 'danger', '紫晶裂縫忽然撐大——又湧出怪物！'); for (let i = 0; i < 2; i++) spawn(c); }
  }
  // 激流（瀑布邊）：每分鐘有機會被沖到下一層
  if (z0.falls && c.state === 'hunt' && rnd() < z0.falls * TICK / 60) { const e = swept(c); if (e) return; }
  if (c.hunt && !duel && !F.paused(c) && !z0.noSpawn && PY().CO().canSpawn(c)) { // 真人組隊：只有隊長叫怪
    const z = z0, cap = monCapOf(c, z); // 樓層／遠征／誘蝶；tactic.monCap>0 時再卡同時隻數
    // 身邊沒怪：很快就找到下一隻（SEARCH 秒內）
    if (!c.mons.length) c.spawnIn = Math.min(c.spawnIn, SEARCH);
    c.spawnIn -= TICK;
    if (c.spawnIn <= 0) {
      // 自動挑戰：HP 沒到設定的比例就先不引新的怪（隊友也要）
      const eg = c.tactic.engageAt || 0;
      if (c.mons.length < cap && (F.capAdd(c) || z.arena || (c.hp / p.maxhp * 100 >= eg - 1e-9 && PY().ready(c, eg)))) spawn(c);
      // 已經在打了：第二、三隻要等比較久（EXTRA 倍）才會加進來；組隊時人多，怪也來得快
      c.spawnIn = z.every * EXTRA * (.7 + rnd() * .6) * (1 - p.lure) * F.rateK(c) * PY().rateK(c);
    }
  }
  if ((c.mons || []).some((m) => m.lord)) lordSummon(c);
  // 異常事態（樓層主的房間、安全樓層不會發生）；但 dungeonTick 仍要跑——護衛商人送到里維拉等掛在這裡
  if (!z0.noEv && !duel && (c.hunt || c.ev.ask || c.ev.cur)) { F.tick(c, p); if (c.state !== 'hunt') return; }
  H.run('dungeonTick', c, p);
  if (c.state !== 'hunt' || c.loc.town || c.trip) return;
  // 兩波怪之間喘口氣：每秒回 1.5% HP
  explore(c, c.loc.f, TICK);
  // 稀有怪：太久沒打倒就跑掉
  for (const m of [...c.mons]) {
    if (m.co) { if (m.agk === PY().CO().tk()) continue; m.agk = PY().CO().tk(); } // 共用的怪一個 tick 只算一次
    m.age = (m.age || 0) + TICK;
    const fl = D.MON[m.k] && D.MON[m.k].flee;
    if (fl && m.age >= fl) { m.gone = 1; c.mons = c.mons.filter((x) => x !== m); log(c, 'rare', `${m.n} 飛走了……`); }
  }
  // 外掛模組的戰鬥鉤子（樓層主的房間、安全樓層也會跑；例如 msword.js 的魔劍）
  if (c.mons.length) { H.run('combatTick', c, p); if (c.state !== 'hunt' || c.loc.town || c.trip) return; }
  // 系統 B：狀態、持續傷害、詠唱、精神力、冷卻（可能讓人倒下或打倒怪）
  AR().fightTick(c, p);
  if (c.state !== 'hunt' || c.loc.town || c.trip) return;
  PY().tick(c, p); // 隊友：狀態、冷卻、出手（沒怪時回血）
  if (c.state !== 'hunt' || c.loc.town || c.trip) return;
  if (!c.mons.length) { if (AR().canAct(c)) c.atb = Math.min(1, c.atb + p.spd / 100 * TICK); c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .015 * areaHere(c).regen * (1 + p.idleK) * TICK); return; }
  if (p.regen) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * p.regen * TICK);
  const az = areaHere(c);
  if (az.lava && !(c.mix && c.mix.t.fire > 0)) {
    const VS = (() => { try { return require('./vsets'); } catch (_) { return null; } })();
    const setK = VS ? VS.lavaK(c) : 1;
    const lureK = (PAS(c, 'lure') && !PASe(c, 'lure2')) ? 1.75 : 1; // 未進化誘蝶：多引怪＝多被烤
    if (setK > 0) c.hp = Math.max(1, c.hp - p.maxhp * az.lava * lureK * setK * TICK);
  }
  // 紫晶裂縫：打起來精神力被縫吸走（不會吸成負數）
  if (az.mpDrain && c.arts && p.maxmp && !(() => { try { return require('./smith').mixOn(c, 'rift_tonic'); } catch (_) { return false; } })()) c.arts.mp = Math.max(0, c.arts.mp - p.maxmp * az.mpDrain * TICK);
  // 行動條（詠唱中、暈眩、Mind Down 時不會動）
  if (AR().canAct(c)) {
    const VS = (() => { try { return require('./vsets'); } catch (_) { return null; } })();
    const chillRaw = (c.mix && c.mix.t.cold > 0 ? 0 : az.chill || 0);
    const chill = chillRaw * (VS ? VS.chillK(c) : 1); // 霜紋紫套減免冰原減速
    c.atb += effAtbSpd(p.spd) / 100 * TICK / p.gap * AR().speedK(c) * (1 - chill);
    if (c.atb >= 1) { c.atb = Math.min(1, c.atb - 1); playerAct(c); }
  }
  for (const m of [...c.mons]) {
    if (c.state !== 'hunt' || c.loc.town) break;
    if (!c.mons.includes(m) || m.ext) continue; // 樓層主由 boss.js 統一行動
    if (m.co) { if (m.tk === PY().CO().tk()) continue; m.tk = PY().CO().tk(); } // 真人組隊：共用的怪一個 tick 只動一次
    const k = AR().monSpeedK(c, m); if (!k) continue; // 暈眩
    m.atb += m.spd / 100 * TICK / (MON_GAP * D.deepGapK(c.loc.f || 1)) * k;
    if (m.atb >= 1) { m.atb = Math.min(1, m.atb - 1); monAct(c, m); }
  }
}

function tick(world, now = Date.now()) {
  const CO = PY().CO();
  CO.begin();
  for (const c of Object.values(world.chars)) { CO.pre(c); tickChar(c, now); CO.post(c); } // 真人組隊：共用的怪（coop.js）
  PY().worldTick(); // 樓層主（全伺服器共用，一次 tick 只動一次）
}

// ---------------- 玩家指令 ----------------
function newSess() { return { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; }

// ---------------- 移動：回地面、下樓都要走（每層 TRAVEL_PER_FLOOR 秒）----------------
function travelSecs(c, a, b) { return Math.abs(a - b) * D.TRAVEL_PER_FLOOR * (1 - stats(c).travel); }
// 活著的全城樓層主擋在「L｜L+1」邊界：往下過不去、往上（回家）也過不去（重生後不能再溜過去）
function crossingLord(from, to) {
  if (from == null || to == null || from === to) return null;
  const down = to > from;
  const gates = [];
  if (!PY().passable()) gates.push({ f: D.BOSS_FLOOR, n: '歌利亞', zone: 'main' });
  for (const [lf, LD] of Object.entries(D.LORDS)) {
    if (!LD.shared) continue;
    const L = +lf;
    if (!PY().passable(L)) gates.push({ f: L, n: D.MON[LD.k].n, zone: 'main' });
  }
  const hit = gates.filter((g) => (from <= g.f && to > g.f) || (to <= g.f && from > g.f));
  if (!hit.length) return null;
  hit.sort((a, b) => (down ? a.f - b.f : b.f - a.f));
  return hit[0];
}
function startTrip(c, to, zone) {
  let from = c.loc.town ? 0 : c.loc.f, dest = to, destZone = zone;
  const blk = crossingLord(from, dest);
  if (blk && dest !== blk.f) {
    dest = blk.f; destZone = blk.zone;
    log(c, 'danger', dest < from || to === 0
      ? `樓層主「${blk.n}」擋住了往${to === 0 ? '地面' : ` B${to}`}的路——只能先停在 B${blk.f}。打倒牠才能通過。`
      : `樓層主「${blk.n}」擋在 B${blk.f}——往更深的路過不去，只好先停在這裡。`);
  }
  const secs = travelSecs(c, from, dest);
  c.trip = { from, to: dest, zone: destZone, left: secs, total: secs, want: to };
  c.loc = { trip: true }; c.mons = []; c.state = 'travel'; c.atb = 0;
  log(c, 'sys', dest === 0 ? `往地面走回去……（約 ${Math.round(secs)} 秒）` : `往 B${dest} 移動……（約 ${Math.round(secs)} 秒）`);
}
function tickTrip(c) {
  const p = stats(c);
  c.trip.left -= TICK;
  c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .01 * TICK); // 路上慢慢回一點血
  PY().regen(c, .01);
  // 逐層：每經過一層呼叫 tripFloor（travel.js：樓層播報、路上的小事件）
  { const T = c.trip, fr = 1 - Math.max(0, T.left) / Math.max(1, T.total), cur = Math.round(T.from + (T.to - T.from) * fr);
    if (T.at == null) T.at = T.from;
    while (T.at !== cur && c.trip) { T.at += Math.sign(cur - T.at); if (T.at !== T.to && T.at > 0) H.run('tripFloor', c, T.at, Math.sign(T.to - T.from)); } }
  if (!c.trip) return;
  if (c.trip.left > 0) return;
  const t = c.trip; c.trip = null;
  // 走到一半樓層主重生／仍活著：擋在最近的邊界（往上回家也一樣）
  const blk = crossingLord(t.from, t.want != null ? t.want : t.to);
  if (blk && t.to !== blk.f && (t.want == null || t.want !== blk.f)) {
    log(c, 'danger', t.want === 0 || (t.want != null && t.want < t.from)
      ? `「${blk.n}」擋住了回程——只好先停在 B${blk.f}。`
      : `「${blk.n}」擋住了往下的路——只好先停在 B${blk.f}。`);
    enterArea(c, blk.f, blk.zone); return;
  }
  if (t.to === 0) arriveTown(c); else enterArea(c, t.to, t.zone);
}
function enterArea(c, f, zone) {
  c.arenaN = 0;
  c.loc = { f, zone };
  c.mons = []; c.atb = 0; c.combo = 0; c.spawnIn = 2;
  c.state = 'hunt';
  const a = D.areaOf(f, zone);
  log(c, 'sys', `你來到 B${f}・${a.n}。${a.d ? a.d + '。' : ''}`);
  H.run('enterFloor', c, f, zone);
}
function arriveTown(c, fainted) {
  c.loc = { town: true }; c.mons = []; c.state = 'town'; c.trip = null;
  // 素材收進倉庫（魔石留著拿去公會換）
  c.mats = c.mats || {};
  for (const [n, k] of Object.entries(c.bag)) c.mats[n] = (c.mats[n] || 0) + k;
  c.bag = {};
  if (!fainted) log(c, 'sys', '你回到了地面，素材收進了倉庫。');
  F.onTown(c);
  H.run('town', c, !!fainted);
  c.hp = stats(c).maxhp;
}

function goDungeon(c, f, zone) {
  f = Math.floor(Number(f));
  if (c.trip) return '正在移動中。';
  if (c.lvGate && c.lvGate.fight) return '交手中不能離開這裡（要放棄請直接回地面）。';
  { const blk = H.first('dunBlock', c); if (blk) return blk; }
  if (!(f >= 1 && f <= c.maxFloor)) return '還不能去那一層。';
  if (!D.FLOORS[f].areas.some((a) => a.k === zone)) return '沒有這個區域。';
  const from = c.loc.town ? 0 : (c.loc.f || 0);
  // 歌利亞／深層全城王：往下或往上穿過活著的王都不行（重生後不能再溜回家）
  { const gate = crossingLord(from, f);
    if (gate && f !== gate.f) {
      return `樓層主「${gate.n}」擋在 B${gate.f}，過不去。先討伐牠${D.LORDS[gate.f] ? `（B${gate.f}・${D.areaOf(gate.f, D.LORDS[gate.f].zone).n}）` : ''}，或等牠被打倒。`;
    }
  }
  if (c.hp <= 0) c.hp = stats(c).maxhp;
  if (c.loc.town) PY().depart(c); // 組隊：出發的瞬間把隊友編進來
  if (c.loc.town || !c.sess) c.sess = newSess();
  // 同一層換區域：直接走過去
  if (!c.loc.town && c.loc.f === f) { enterArea(c, f, zone); return null; }
  startTrip(c, f, zone);
  return null;
}

function toTown(c, fainted) {
  foldFlush(c, true);
  if (c.arts) c.arts.king = 0; // 不退之王：回地面歸零
  if (fainted) { arriveTown(c, true); return null; } // 倒下仍可被抬回地面
  if (c.trip) return '正在移動中。';
  if (c.lvGate && c.lvGate.fight) return '交手中不能離開這裡（要放棄請直接回地面）。';
  if (c.loc.town) return '你已經在地面上了。';
  const from = c.loc.f || 0;
  const gate = crossingLord(from, 0);
  if (gate && from === gate.f) return `樓層主「${gate.n}」擋住了往地面的路。打倒牠才能回家。`;
  // 若更深一側有活著的王：行程會停在牠那層（startTrip 改道），不能穿過回家
  startTrip(c, 0);
  return null;
}

// 公會：what = 'stones' 換魔石、'mats' 賣倉庫全部素材、'all' 兩個都賣
function sellAll(c, what = 'all') {
  const k = 1 + stats(c).val;
  let v = 0, n = 0;
  if (what !== 'mats') {
    v += c.stones * k; n += c.stoneN; c.stones = 0; c.stoneN = 0;
    for (const [name, q] of Object.entries(c.bag)) { if (D.RMAT[name]) continue; v += priceOf(name) * q * k * H.mul('priceK', c, name); n += q; delete c.bag[name]; }
  }
  if (what !== 'stones') {
    // 蒼晶、金核留著；訂做清單（到過的樓層做得出來的配方）要用的素材也留一份（PLAYTEST B5）。要賣請單獨賣
    const keep = craftKeep(c);
    for (const [name, q] of Object.entries(c.mats || {})) { if (D.RMAT[name]) continue; const s = Math.max(0, q - (keep[name] || 0)); if (!s) continue; v += priceOf(name) * s * k * H.mul('priceK', c, name); n += s; c.mats[name] -= s; if (!c.mats[name]) delete c.mats[name]; }
  }
  if (!n) return what === 'mats' ? '倉庫沒有素材。' : '沒有魔石。';
  v = Math.round(v);
  c.money += v;
  log(c, 'loot', `【公會】你換掉 ${n} 件${what === 'mats' ? '素材' : what === 'stones' ? '魔石' : '魔石和素材'}，拿到 ${fmt(v)} 法利。`);
  return null;
}
// 稀有素材：蒼晶／金核（見 data.js RDROP）
function rareMat(c, m, f, az) {
  const t = D.rtierOfF(f), i = m.k === 'mino' || m.boss ? 2 : m.elite ? 1 : m.rare ? 0 : az.den ? 3 : -1;
  if (i < 0) return;
  for (const kind of ['gold', 'blue']) if (rnd() < D.RDROP[kind][i]) {
    const n = D.rmatName(kind); c.bag[n] = (c.bag[n] || 0) + t;
    log(c, kind === 'gold' ? 'loot rare q-named' : 'loot rare q-rare', `${m.n} 留下了${t > 1 ? ` ${t} 顆` : ''}「${n}」！${kind === 'gold' ? '金色的光從殘骸裡透出來。' : ''}`);
    return;
  }
}
// 「全部賣」要留下的素材：到過的樓層做得出來的配方，每種素材留最多那一份（正品的量）
function craftKeep(c) {
  const bmax = I.bandOf(c.maxFloor || 1), keep = {};
  for (const g of Object.values(D.GEAR)) if (g.src === 'craft' && g.need && g.b <= bmax) for (const [n, q] of Object.entries(g.need)) keep[n] = Math.max(keep[n] || 0, q);
  const qc = Q.cur(c), qg = qc && qc.g; // 主線任務要收集的東西也留著
  if (qg && qg.t === 'collect') keep[qg.item] = Math.max(keep[qg.item] || 0, qg.n);
  return keep;
}
// 只賣一種素材
function sellMat(c, name) {
  const q = c.mats && Object.hasOwn(c.mats, name) ? Number(c.mats[name]) || 0 : 0; if (!(q > 0)) return '倉庫沒有這個素材。';
  const v = Math.round(priceOf(name) * q * (1 + stats(c).val) * H.mul('priceK', c, name));
  delete c.mats[name]; c.money += v;
  log(c, 'loot', `【公會】賣掉 ${name} ×${q}，拿到 ${fmt(v)} 法利。`);
  return null;
}

// ---------------- 裝備（SAO 式九格）：撿、穿、賣、鎖、篩選 ----------------
// 商店／訂做的裝備：變成一件「正品」實體（商店的不能強化、不能用魔石，照 SAO）
function fromGear(k) {
  const g = D.GEAR[k]; if (!g) return null;
  return { id: I.newId(), gk: k, slot: g.slot, sub: g.sub, band: g.b, q: 'plain', f: 0, n: g.n, fixed: { ...g.fixed },
    lines: [], tries: 0, plus: 0, enh: {}, cost: g.cost, shop: g.src !== 'craft', isNew: false, ...(g.slot === 'weapon' ? { form: g.form || I.formByName(g.sub, g.n) } : {}) };
}
function defFilter() {
  return { grid: Object.fromEntries(I.SLOTS.map((s) => [s, Object.fromEntries(I.QORDER.map((q) => [q, true]))])), minF: 0 };
}
function wants(c, it) {
  const F = c.filter || defFilter();
  if (F.grid[it.slot] && F.grid[it.slot][it.q] === false) return false;
  return !(it.f < (F.minF || 0));
}
function pickUp(c, it, reward = false) {
  // 神匠每層一件：已經有同名的，就化成同一級的金核（專家評測二 B5）
  if (it.q === 'myth' && [...c.inv, ...Object.values(c.eq || {})].some((x) => x && x.n === it.n)) {
    const n = D.rmatName('gold'), box = reward && c.loc.town ? c.mats : c.bag; box[n] = (box[n] || 0) + D.rtierOfF(it.f || 1);
    log(c, 'loot rare q-named', `殘骸裡有件眼熟的東西——「${it.n}」。你已經有一件了，它在手裡碎成了「${n}」。`);
    return 'converted';
  }
  const qn = I.QUALITY[it.q].n;
  if (!reward && !wants(c, it)) { log(c, 'loot skip', `（沒撿：${qn}・${it.n}）`); return 'filtered'; }
  if (c.inv.length >= INV_MAX) {
    const drop = !reward && bagSwap(c, it);
    if (!drop) { if (!reward) log(c, 'danger', `背包滿了，${qn}「${it.n}」撿不起來。`); return 'full'; }
    c.inv.splice(c.inv.indexOf(drop), 1);
    log(c, 'loot', `背包滿了。你把${I.QUALITY[drop.q].n}「${drop.n}」留在原地，騰出位置。`);
  }
  c.inv.push(it); c.invVer++;
  log(c, 'loot q-' + it.q, `撿到 ${qn}「${it.n}」${it.lines.length ? `（${it.lines.length} 條屬性）` : ''}！`);
  if (it.q === 'myth') emit(`${c.name} 在 B${it.f} 撿到了神匠的傳說裝備「${it.n}」！`); else if (it.q === 'named') emit(`${c.name} 在 B${it.f} 撿到了名品「${it.n}」！`);
  return 'bag';
}
// 背包滿時，撿到比包裡最差那件品質更高的：丟下最差的（沒鎖、沒強化；品質低→樓層淺→便宜先丟）。
function bagSwap(c, it) {
  const rk = (x) => I.QORDER.indexOf(x.q), r = rk(it);
  let worst = null;
  for (const x of c.inv) {
    if (x.lock || x.plus > 0 || rk(x) >= r) continue;
    if (!worst || rk(x) < rk(worst) || (rk(x) === rk(worst) && ((x.f || 0) < (worst.f || 0) || ((x.f || 0) === (worst.f || 0) && (x.cost || 0) < (worst.cost || 0))))) worst = x;
  }
  return worst;
}
// 已贏得的獎品與角色一起存檔；結算視窗不是領取憑證，也不會重新擲裝備。
function giveReward(c, it) {
  const status = pickUp(c, it, true);
  if (status !== 'full') return status;
  (c.guildGear || (c.guildGear = [])).push(it);
  log(c, 'loot', `「${it.n}」由公會代保管，回地面空出裝備格便會領回。`);
  return 'held';
}
function deliverGuildGear(c) {
  const q = c.guildGear;
  if (!q || !q.length || !c.loc.town || c.inv.length >= INV_MAX) return;
  while (q.length && c.inv.length < INV_MAX) {
    const it = q[0], status = pickUp(c, it, true);
    q.shift();
    const row = c.wd?.pexpRes?.items?.find(x => x.id === it.id);
    if (row) row.status = status;
    log(c, 'loot', `已領回公會代保管的「${it.n}」${status === 'converted' ? '（重複神匠已換成金核）' : ''}。`);
  }
  if (!q.length) delete c.guildGear;
  H.run('charDirty', c);
}
// 找一件裝備：背包或身上
function findItem(c, id) {
  const i = c.inv.findIndex((x) => x.id === id);
  if (i >= 0) return { it: c.inv[i], i };
  for (const s of I.SLOTS) if (c.eq[s] && c.eq[s].id === id) return { it: c.eq[s], slot: s };
  return null;
}
const inFight = (c) => c.mons.length && !c.loc.town;
const twoHand = (it) => it && it.slot === 'weapon' && I.WEAPON_T[it.sub] && I.WEAPON_T[it.sub].twoHand;
function offhandErr(w, sh) {
  if (!sh || sh.slot !== 'shield') return null;
  const ot = I.OFFHAND_T && I.OFFHAND_T[sh.sub];
  if (ot) return w && w.sub === ot.req ? null : `${ot.noun}必須搭配${(D.WTYPE[ot.req] || {}).n || ot.req}才能裝備。`;
  return twoHand(w) ? '拿著雙手武器，不能再拿盾。' : null;
}
function equip(c, id) {
  if (inFight(c)) return '戰鬥中不能換裝備。';
  const r = findItem(c, id); if (!r || r.slot) return '背包裡沒有這件。';
  const it = r.it;
  if (it.slot === 'shield') { const oe = offhandErr(c.eq.weapon, it); if (oe) return oe; }
  c.inv.splice(r.i, 1);
  const old = c.eq[it.slot]; c.eq[it.slot] = it; it.isNew = false;
  if (old) c.inv.push(old);
  if (it.slot === 'weapon' && !OFF_OK.includes(it.sub) && offWeapon(c)) { c.inv.push(c.eq.shield); log(c, 'sys', `${it.n} 無法雙持，副手的 ${c.eq.shield.n} 收回背包。`); delete c.eq.shield; }
  if (it.slot === 'weapon' && c.eq.shield && c.eq.shield.slot === 'shield' && offhandErr(it, c.eq.shield)) {
    const sh = c.eq.shield; c.inv.push(sh); log(c, 'sys', `${it.n} 與副手 ${sh.n} 不搭，已收回背包。`); delete c.eq.shield;
  }
  c.invVer++;
  const hp = stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  log(c, 'sys', `裝備了 ${itemName(it)}。`);
  if (it.slot === 'weapon') AR().refreshPreset(c);
  if (Q.onAct(c, 'equip')) questReady(c);
  return null;
}
// 換裝預覽：假裝換上背包裡的某件（off 是裝到副手），回傳換之前和之後的戰鬥數值，不改角色
// item：不在角色身上的裝備（商店的商品），用 id 當名字回傳
function previewEquip(c, id, off, item) {
  const r = item ? { it: item } : findItem(c, id); if (!r) return { id, off: !!off, err: '找不到這件。' };
  const it = r.it, before = stats(c), eq0 = c.eq, hp0 = c.hp;
  const eq = { ...eq0 };
  // 副手相容性檢查：拿著雙手武器不能拿盾、魔導書配法杖、箭袋配弓（PLAYTEST D12）
  if (!r.slot && !off && it.slot === 'shield') { const oe = offhandErr(eq0.weapon, it); if (oe) return { id, off: false, err: oe, before, after: before }; }
  if (r.slot) delete eq[r.slot];                       // 身上的：看「卸下」之後
  else if (off) eq.shield = it;
  else {
    eq[it.slot] = it;
    if (it.slot === 'weapon' && eq.shield && eq.shield.slot === 'shield' && offhandErr(it, eq.shield)) delete eq.shield;
    if (it.slot === 'weapon' && !OFF_OK.includes(it.sub) && eq.shield && eq.shield.slot === 'weapon') delete eq.shield;
  }
  c.eq = eq; let after; try { after = stats(c); } finally { c.eq = eq0; c.hp = hp0; }
  return { id, off: !!off, unequip: !!r.slot, before, after };
}
// 把一把單手武器裝到副手（雙持）
function equipOff(c, id) {
  if (inFight(c)) return '戰鬥中不能換裝備。';
  const r = findItem(c, id); if (!r || r.slot) return '背包裡沒有這件。';
  const it = r.it;
  if (it.slot !== 'weapon' || !OFF_OK.includes(it.sub)) return '副手只能拿短刀或單手劍（或盾牌）。';
  const main = c.eq.weapon;
  if (!main || !OFF_OK.includes(main.sub)) return '主手也要是短刀或單手劍才能雙持。';
  c.inv.splice(r.i, 1);
  const old = c.eq.shield; c.eq.shield = it; it.isNew = false;
  if (old) c.inv.push(old);
  c.invVer++;
  const hp = stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  log(c, 'sys', `副手拿起了 ${itemName(it)}，雙持！`);
  if (Q.onAct(c, 'equip')) questReady(c);
  return null;
}
function unequip(c, slot) {
  if (inFight(c)) return '戰鬥中不能換裝備。';
  const it = c.eq[slot]; if (!it) return null;
  if (c.inv.length >= INV_MAX) return '背包滿了。';
  delete c.eq[slot]; c.inv.push(it); c.invVer++;
  const hp = stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  log(c, 'sys', `卸下了 ${itemName(it)}。`);
  if (slot === 'weapon') AR().refreshPreset(c);
  return null;
}
const itemName = (it) => it.n + (it.plus ? ` +${it.plus}` : '');
const sellPrice = (it) => Math.round((it.cost != null ? Math.floor(it.cost / 2) : I.priceOf(it)) * (1 + .15 * it.plus));
function sellItem(c, id) {
  const r = findItem(c, id); if (!r || r.slot) return '背包裡沒有這件（身上的要先卸下）。';
  if (r.it.lock) return '這件鎖住了。';
  const v = sellPrice(r.it);
  c.inv.splice(r.i, 1); c.money += v; c.invVer++;
  log(c, 'loot', `賣掉 ${itemName(r.it)}，拿到 ${fmt(v)} 法利。`);
  return null;
}
// 一次賣掉背包裡沒鎖的某幾種品質
// 高品質（極品、紫裝、名品、神匠）一鍵賣：強化過的不賣；有 ids 時只賣玩家在確認視窗看過的那幾件（防呆）
const SELL_HI = ['rare', 'violet', 'named', 'myth'];
function sellJunk(c, qs, ids, raw) { // raw：模擬器用，照舊全賣
  qs = (Array.isArray(qs) ? qs : []).filter((q) => I.QUALITY[q]);
  const pick = Array.isArray(ids) ? new Set(ids.map(String)) : null;
  if (!raw && !pick && qs.some((q) => SELL_HI.includes(q))) return '高品質的裝備要先確認清單才能賣。';
  const out = c.inv.filter((it) => !it.lock && qs.includes(it.q) && (!pick || pick.has(String(it.id))) && (raw || !(SELL_HI.includes(it.q) && it.plus > 0)));
  if (!out.length) return '沒有可以賣的。';
  const v = out.reduce((a, it) => a + sellPrice(it), 0);
  c.inv = c.inv.filter((it) => !out.includes(it)); c.money += v; c.invVer++;
  log(c, 'loot', `一次賣掉 ${out.length} 件裝備，拿到 ${fmt(v)} 法利。`);
  return null;
}
function lockItem(c, id) {
  const r = findItem(c, id); if (!r) return '找不到這件。';
  r.it.lock = !r.it.lock; c.invVer++;
  return null;
}
function seenAll(c) { let n = 0; for (const it of c.inv) if (it.isNew) { it.isNew = false; n++; } if (n) c.invVer++; return null; }
// 掉落篩選：grid {欄位: {品質: bool}}、minF 不撿幾樓以前的、preset 快速設定
function setFilter(c, o) {
  const F = c.filter = c.filter || defFilter();
  const P = { all: () => true, top: (s, q) => q === 'named' || q === 'set' || q === 'violet' || q === 'myth', noLow: (s, q) => q !== 'plain' && q !== 'fine', acc: (s) => I.ACC.has(s) };
  if (o.preset && P[o.preset]) for (const s of I.SLOTS) for (const q of I.QORDER) F.grid[s][q] = P[o.preset](s, q);
  if (o.grid) for (const s of I.SLOTS) for (const q of I.QORDER) if (o.grid[s] && typeof o.grid[s][q] === 'boolean') F.grid[s][q] = o.grid[s][q];
  if (o.minF !== undefined) F.minF = clamp(Math.floor(Number(o.minF) || 0), 0, D.MAX_FLOOR);
  c.invVer++;
  return null;
}

// 商店、鐵匠：做出來直接放進背包
function buyGear(c, k) {
  const g = D.GEAR[k]; if (!g || g.src !== 'shop') return '沒有賣這個。';
  if (c.money < g.cost) return '法利不夠。';
  if (c.inv.length >= INV_MAX) return '背包滿了。';
  c.money -= g.cost; c.inv.push(fromGear(k)); c.invVer++;
  log(c, 'loot', `【商店】買了 ${g.n}（${fmt(g.cost)} 法利），放進背包了。`);
  return null;
}
// 訂做的品質：q = plain／fine／rare／named（見 data.js CRAFT_Q）。越高級素材越多，還要同一級的蒼晶、金核
function craftNeed(g, q) {
  const Q = D.CRAFT_Q[q] || D.CRAFT_Q.plain, t = D.rtierOfB(g.b), need = {};
  for (const [n, x] of Object.entries(g.need)) need[n] = Math.ceil(x * Q.mk);
  if (Q.blue) need[D.rmatName('blue')] = Q.blue * t; // 深層的配方要更多顆
  if (Q.gold) need[D.rmatName('gold')] = Q.gold * t;
  return { need, cost: Math.round(g.cost * Q.ck) };
}
// 打出一件訂做裝備（c 是打的人：鍛冶的指定屬性、刻名照他算；f 是給誰的最前線；form 可自選武器外型）
function buildCraft(c, k, q, picks, f, form) {
  const SM = require('./smith'), it = fromGear(k);
  if (form && it.slot === 'weapon') {
    const F = I.formsOf(it.sub).find((x) => x.k === form);
    if (F && F.k !== it.form) {
      it.form = F.k;
      if (F.atkK) {
        it.fixed.atk = Math.max(1, Math.round((it.fixed.atk || 1) * F.atkK));
        for (const [ak, av] of Object.entries(F.fx || {})) it.fixed[ak] = (it.fixed[ak] || 0) + (ak === 'dex' ? av * it.band : av);
      }
      if (!it.n.includes(F.n)) it.n = `${it.n}・${F.n}`;
    }
  }
  if (q !== 'plain') {
    it.q = q; it.f = Math.max(1, f || c.maxFloor || 1);
    const L = { fine: [1, 2], rare: [3, 4], named: [4, 4] }[q];
    it.lines = I.rollLines(R, it.slot, it.band, L[0] + Math.floor(rnd() * (L[1] - L[0] + 1)));
    if (q === 'named') { it.n = '名匠・' + it.n; it.d = '鐵匠拿出壓箱的金核，花了好幾天打出來的作品。'; }
    SM.smithLines(c, it, picks);
  }
  SM.smithDone(c, it, q);
  return it;
}
function craftGear(c, k, q = 'plain', picks, form) {
  const g = D.GEAR[k]; if (!g || g.src !== 'craft') return '做不了這個。';
  if (!Object.hasOwn(D.CRAFT_Q, q)) q = 'plain';
  const SM = require('./smith'), { need } = craftNeed(g, q), cost = SM.craftCost(c, craftNeed(g, q).cost);
  for (const [n, x] of Object.entries(need)) if (((c.mats || {})[n] || 0) < x) return `素材不夠：${n} 要 ${x} 個。`;
  if (c.money < cost) return '工錢不夠。';
  if (c.inv.length >= INV_MAX) return '背包滿了。';
  for (const [n, x] of Object.entries(need)) { c.mats[n] -= x; if (!c.mats[n]) delete c.mats[n]; }
  const it = buildCraft(c, k, q, picks, null, form);
  c.money -= cost; c.inv.push(it); c.invVer++;
  log(c, q === 'plain' ? 'loot' : `loot rare q-${q}`, SM.has(c, 'smith') ? `【訂做】你在工坊借了爐子，親手打好了 ${it.n}（${D.CRAFT_Q[q].n}）。` : `【訂做】鐵匠替你做好了 ${it.n}（${D.CRAFT_Q[q].n}），放進背包了。`);
  return null;
}
// 工坊：樓層主靈魂銘刻（附魔）
function engrave(c, id, k) {
  const M = I.SOUL_MARKS && I.SOUL_MARKS[k]; if (!M) return '沒有這種靈魂銘刻。';
  const r = findItem(c, id); if (!r) return '找不到這件裝備。';
  const it = r.it;
  if (!M.slots.includes(it.slot)) return `「${M.n}」只能刻在${M.slots.map((s) => I.SLOTN[s]).join('、')}上。`;
  if (it.soul === k) return `${it.n} 已經刻著「${M.n}」了。`;
  const SM = require('./smith'), cost = SM.craftCost(c, M.cost);
  for (const [n, q] of Object.entries(M.need)) if (((c.mats || {})[n] || 0) < q) return `素材不夠：${n} 要 ${q} 個。`;
  if (c.money < cost) return `銘刻工錢需要 ₣${fmt(cost)}，法利不夠。`;
  for (const [n, q] of Object.entries(M.need)) { c.mats[n] -= q; if (!c.mats[n]) delete c.mats[n]; }
  c.money -= cost;
  it.soul = k; c.invVer++;
  const hp = stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  log(c, 'loot q-named', `【銘刻】爐火映出微光，你為 ${it.n} 刻上了樓層主靈魂銘文「${M.n}」（${M.d}）。`);
  return null;
}

// ---------------- 工坊：強化、魔石（SAO 的規則）----------------
function buyStone(c, k, n) {
  const S = I.STONES[k]; if (!S) return '沒有這種石頭。';
  if (S.cost == null) return `${S.n}買不到。`;
  n = clamp(Math.floor(Number(n)) || 1, 1, 999);
  if (c.money < S.cost * n) return '法利不夠。';
  c.money -= S.cost * n; c.ws[k] = (c.ws[k] || 0) + n; c.invVer++;
  log(c, 'loot', `【工坊】買了 ${S.n} ×${n}（${fmt(S.cost * n)} 法利）。`);
  return null;
}
function enhance(c, id, dir, n, b) {
  const r = findItem(c, id); if (!r) return '找不到這件。';
  const it = r.it, lim = I.enhLimit(it);
  if (!lim) return '這件不能強化（商店貨）。';
  if (it.tries >= lim) return `已經強化 ${lim} 次了，不能再強化。`;
  if (!I.dirsOf(it.slot).includes(dir)) return '這個方向不適用。';
  n = clamp(Math.floor(Number(n)) || 1, 1, 10);
  if ((c.ws.enh || 0) < n) return `強化石不夠（要 ${n} 顆）。`;
  const cost = I.enhCost(it); if (!Number.isFinite(cost)) return '這件不能強化。'; if (c.money < cost) return '工錢不夠。';
  b = Math.max(0, Math.floor(Number(b)) || 0);
  { let nb = 0; while (nb < b && I.enhRate(it, n, nb) < 1 - 1e-9) nb++; b = nb; } // 已經 100% 的話，多放的祝福石不收
  if ((c.ws.bless || 0) < b) return `祝福石不夠（要 ${b} 顆）。`;
  const rate = I.enhRate(it, n, b);
  c.ws.enh -= n; if (b) c.ws.bless -= b; c.money -= cost; it.tries++; c.invVer++;
  if (Q.onAct(c, 'enhance')) questReady(c);
  if (rnd() < rate) {
    it.plus++; it.enh[dir] = (it.enh[dir] || 0) + 1;
    log(c, 'loot q-rare', `【工坊】強化成功！${it.n} +${it.plus}（${I.ENH_DIR[dir].n}）`);
    const ms = I.MILE.indexOf(it.plus);
    if (ms >= 0) log(c, 'loot q-named', [`【工坊】鐵匠放下錘子，盯著${it.n}看了很久。「……這把東西開始聽你的話了。」`, `【工坊】${it.n}在爐火裡發出低沉的嗡鳴。鍛造的紋路連成了一整片。`, `【工坊】${it.n}被鍛透了。拿在手上，輕得像身體的一部分。`][ms]);
    if (it.plus >= 7) emit(`${c.name} 把「${it.n}」強化到了 +${it.plus}！`);
  } else log(c, 'danger', `【工坊】強化失敗。${itemName(it)} 沒有變化（剩 ${lim - it.tries} 次）。`);
  return null;
}
// 2026-12-07 拿掉添石、走石、毛石：照原價退錢
function oldStones(c) {
  const OLD = { remove: ['走石', 1200], value: ['毛石', 1000] }; let v = 0; const got = [];
  for (const [k, [n, p]] of Object.entries(OLD)) if (c.ws[k]) { v += c.ws[k] * p; got.push(`${n} ×${c.ws[k]}`); delete c.ws[k]; }
  if (v) { c.money += v; log(c, 'loot', `工坊不再收${got.join('、')}了，老闆照原價退你 ₣${fmt(v)}。`); }
}
function useStone(c, id, k, li) {
  const r = findItem(c, id); if (!r) return '找不到這件。';
  const S = I.STONES[k]; if (!S || k === 'enh' || k === 'bless') return '沒有這種石頭。';
  const no = I.stoneBlock(r.it); if (no) return no;
  if (!(c.ws[k] > 0)) return `沒有${S.n}。`;
  const out = I.applyStone(R, r.it, k, li);
  if (out && out.err) return out.err;
  c.ws[k]--; c.invVer++;
  log(c, 'loot', `【工坊】${S.n}：${r.it.n} ${out}`);
  const hp = stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  return null;
}

const MWV = (it) => { try { return require('./mwep').view(it); } catch (_) { return null; } };
// 給網頁的裝備資料（有變才送）
function itemView(it, worn, at, pcnt, curF) {
  const lim = I.enhLimit(it), pk = pasKeyOf(it.pas), cnt = pcnt && pk ? (pcnt[pk] || 0) : 0;
  const pp = pk && curF ? itemPasPow(it, curF, cnt) : 1;
  return { id: it.id, slot: it.slot, at: at || it.slot, offOk: it.slot === 'weapon' && OFF_OK.includes(it.sub), sub: it.sub, form: it.slot === 'weapon' ? (I.formOf(it) || {}).k || '' : '', n: it.n, q: it.q, f: it.f, band: it.band, plus: it.plus, tries: it.tries, lim,
    lock: !!it.lock, isNew: !!it.isNew, d: it.d || '', shop: !!it.shop, worn: !!worn, twoHand: !!twoHand(it),
    fixed: Object.entries(I.fixedOf(it)).map(([k, v]) => I.fmtStat(k, v)), pas: it.pas ? I.PASSIVE[it.pas] : null, pasK: pk || null, pasRes: worn && cnt >= 2 ? cnt : 0, willRes: !worn && cnt >= 1 ? cnt + 1 : 0, pasPow: pp < 1 ? Math.round(pp * 100) : 100,
    soul: it.soul && I.SOUL_MARKS[it.soul] ? { k: it.soul, ...I.SOUL_MARKS[it.soul] } : null,
    temper: it.temper ? { by: it.temper.by, d: it.temper.d } : null,
    offhand: it.slot === 'shield' && I.OFFHAND_T[it.sub] ? I.OFFHAND_T[it.sub] : null,
    evo: !!it.evo, evoFrom: it.evoFrom || null, vset: it.vset || null, mile: lim >= 3 ? I.mileView(it).filter((m) => m.at <= lim) : [],
    lines: it.lines.map((l) => ({ t: I.lineText(l), tier: l.tier })),
    enh: Object.entries(it.enh || {}).map(([d, n]) => ({ d, n, t: I.fmtStat(I.ENH_DIR[d].s, I.ENH_DIR[d].v * n) })),
    price: sellPrice(it), cost: lim > it.tries ? I.enhCost(it) : 0,
    rate: lim > it.tries ? Math.round(I.enhRate(it, 1) * 100) : 0, brk: Math.round(I.breakRate(it) * 100),
    dirs: I.dirsOf(it.slot), stone: I.stoneBlock(it), ...(it.mw ? { mw: MWV(it) } : {}),
    st: I.itemStats(it) }; // 原始數值（屬性 key → 數字），給網頁逐條比較用；名稱和單位看目錄的 aff
}
function gearView(c) {
  const pcnt = pasCounts(c), curF = (c.loc && !c.loc.town && c.loc.f) || c.maxFloor || 1;
  const resPairs = Object.entries(pcnt).filter(([, n]) => n >= 2).map(([k, n]) => ({ k, n: (I.PASSIVE[k] || {}).n || k, cnt: n }));
  return { eq: Object.fromEntries(I.SLOTS.map((s) => [s, c.eq[s] ? itemView(c.eq[s], true, s, pcnt, curF) : null])),
    inv: c.inv.map((it) => itemView(it, false, null, pcnt, curF)), filter: c.filter, ws: c.ws, max: INV_MAX, resPairs };
}

// 舊存檔：weapon/armor/acc/owned → 九格＋背包
function migrate(c) {
  F.init(c);
  if (c.falnaSeen == null) c.falnaSeen = c.lv > 1 || Object.values(c.st || {}).some(v => v > 0);
  D.rmatFix(c.mats); D.rmatFix(c.bag); // 蒼晶、金核不再分級
  H.run('init', c);
  F.migrateVictory(c);
  try { require('./lvgate').topUpClearedExc(c); } catch (e) { /* */ } // 已過隱藏關卻卡 soft-cap 的舊存檔
  // 2026-12-05：裝備不要負面詞條，舊的一律拿掉
  const clean = (it) => { if (it) for (const k of Object.keys(it.fixed)) if (it.fixed[k] < 0) delete it.fixed[k]; };
  for (const it of [...Object.values(c.eq || {}), ...(c.inv || [])]) clean(it);
  if (c.eq) { c.inv = c.inv || []; c.ws = c.ws || {}; c.filter = c.filter || defFilter(); c.invVer = c.invVer || 1; oldStones(c); { let n = 0; for (const it of [...Object.values(c.eq), ...c.inv]) n += I.c1Fix(it); } return; }
  c.wt = D.WEAP[c.weapon] ? c.weapon : (D.GEAR[c.weapon] && D.GEAR[c.weapon].sub) || 'dagger';
  c.eq = {}; c.inv = []; c.ws = {}; c.filter = defFilter(); c.invVer = 1;
  const owned = c.owned || { [c.weapon]: 1, none: 1 }, want = [c.weapon, c.armor || 'none', ...(c.acc || [])].filter(Boolean);
  for (const [k, n] of Object.entries(owned)) for (let i = 0; i < n; i++) {
    const it = fromGear(k); if (!it) continue;
    const w = want.indexOf(k);
    if (w >= 0 && !c.eq[it.slot]) { c.eq[it.slot] = it; want.splice(w, 1); } else c.inv.push(it);
  }
  delete c.weapon; delete c.armor; delete c.acc; delete c.owned;
  AR().refreshPreset(c); // 很舊的存檔到這裡才有實際武器
}

// ---------------- 公會任務、天賦 ----------------
function questReady(c) { const q = Q.cur(c); if (q) log(c, 'loot q-named', `公會交代的事——「${q.n}」——辦完了。`); }
function claimQuest(c) {
  const q = Q.cur(c); if (!q) return '任務都做完了。';
  if (!Q.done(c)) return '任務還沒完成。';
  if (q.g.t === 'collect') {
    let need = q.g.n;
    for (const box of [c.mats, c.bag]) { const k = Math.min(need, box[q.g.item] || 0); box[q.g.item] -= k; if (!box[q.g.item]) delete box[q.g.item]; need -= k; }
  }
  const r = q.r;
  c.money += r.money || 0; addPot(c, r.pot || 0); c.tp = (c.tp || 0) + (r.tp || 0);
  for (const [k, n] of Object.entries(r.ws || {})) if (I.STONES[k]) c.ws[k] = (c.ws[k] || 0) + n;
  c.q = { i: c.q.i + 1, p: 0 }; c.invVer++;
  log(c, 'loot', `完成任務「${q.n}」，拿到 ${Q.rewardText(r, I.STONES)}。`);
  const nx = Q.cur(c); if (nx) { log(c, 'sys', `新任務：「${nx.n}」${nx.d}`); if (Q.done(c)) questReady(c); }
  return null;
}
// 天賦改成流派樹（arts.js）：learnTalent 學一個節點、resetTalent 付錢重置
function learnTalent(c, k) { return AR().learnNode(c, k); }
function resetTalent(c) { return AR().resetStyle(c); }

function updateFalna(c) {
  const parts = [], olds = [], st0 = { ...c.st };
  for (const k of STAT_KEYS) {
    const before = Math.floor(c.st[k]);
    c.st[k] = Math.min(999, c.st[k] + c.pend[k]);
    c.pend[k] = 0;
    const up = Math.floor(c.st[k]) - before;
    if (up > 0) parts.push(`${D.STATN[k]} +${up}`);
    const old = F.spillOld(c, k, c.st[k] - st0[k]); if (old >= 1) olds.push(`${D.STATN[k]} +${Math.floor(old)}`);
  }
  log(c, 'sys', parts.length ? `主神替你更新了恩惠：${parts.join('、')}。` : '主神看了看你的背：「這次沒什麼變化呢。」');
  if (olds.length) log(c, 'sys', `恩惠深處，過去刻下的能力也被往上推了一點：${olds.join('、')}。`);
  if (Q.onAct(c, 'update')) questReady(c);
  c.falnaSeen = true;
  F.onUpdate(c);
  H.run('update', c);
  c.hp = stats(c).maxhp;
  return null;
}

// ---------------- 藥水：腰包最多 POT_CAP 瓶，多的放在家裡，回地面自動補（專家評測二 D2）----------------
const POT_CAP = Number(process.env.POT_CAP || 30); // 10 太卡節奏（玩家回饋）；sim 帶 30／60 瓶 8h Σ762／758，紅線內
// 腰包：藥舖賣的大腰包（兩階，各 +5）＋眷族藥房（每級 +2，世界模組用 potCapAdd 加）
const POUCH = [{ n: '皮革腰包', cost: 6000 }, { n: '冒險者的大腰包', cost: 40000 }];
const potCap = (c) => POT_CAP + 5 * (c.pouch || 0) + (H.first('potCapAdd', c) || 0);
function buyPouch(c) {
  const P = POUCH[c.pouch || 0]; if (!P) return '腰包已經是最大的了。';
  if (c.money < P.cost) return '法利不夠。';
  c.money -= P.cost; c.pouch = (c.pouch || 0) + 1; potRefill(c);
  log(c, 'loot', `換上了${P.n}。腰包能多塞五瓶藥了。`);
  return null;
}
function addPot(c, n) {
  const take = Math.max(0, Math.min(n, potCap(c) - c.potions));
  c.potions += take; c.potStash = (c.potStash || 0) + (n - take);
  return take;
}
function potRefill(c) {
  const cap = potCap(c);
  if (c.potions > cap) { c.potStash = (c.potStash || 0) + c.potions - cap; c.potions = cap; } // 舊存檔：身上一百多瓶
  const n = Math.min(c.potStash || 0, cap - c.potions); if (n > 0) { c.potions += n; c.potStash -= n; }
}
// 補給商人：B4、B8、B12、B16 的角落有人擺攤，藥價三倍；腰包快空了、身邊沒有怪時會去補
// 深層（2026-12-07）：B24 食料庫旁、B37 白宮入口有人擺攤（五倍）；B50 深層營地的商人（四倍，在營地休息時腰包少於一半就補）
const SUPPLY = { 4: 3, 8: 3, 12: 3, 16: 3, 24: 5, 37: 5, 50: 4 };
const SUPPLY_TXT = {
  24: (n, v) => `巨樹的根底下，一個滿身樹汁的冒險者守著藥箱。「這裡是五倍價，運下來可不容易。」你付了 ${fmt(v)} 法利，補了 ${n} 瓶。`,
  37: (n, v) => `白宮的入口旁坐著一個老冒險者，面前排著藥瓶。「活著回去再嫌貴吧。」你付了 ${fmt(v)} 法利，補了 ${n} 瓶。`,
  50: (n, v, k) => k <= 2
    ? `藥商帳篷裡的燈亮著。「大家蓋好的，兩倍價。」你付了 ${fmt(v)} 法利，補了 ${n} 瓶。`
    : `深層營地的商人點著燈在帳篷裡等你。「遠征隊剩下來的，四倍價。」你付了 ${fmt(v)} 法利，補了 ${n} 瓶。`,
};
function supply(c) {
  const f = c.loc && c.loc.f;
  let k = f && SUPPLY[f];
  if (f === 50 && typeof H.api.b50PotK === 'function') k = H.api.b50PotK();
  if (!c.loc || c.loc.town || !k || c.mons.length) return;
  if (f === 50 ? c.potions >= potCap(c) / 2 : c.potions > 1 || !c.hunt) return;
  const price = D.POTION.cost * k, n = Math.min(potCap(c) - c.potions, Math.floor(c.money / price));
  if (n <= 0) return;
  c.money -= n * price; c.potions += n;
  if (SUPPLY_TXT[f]) { log(c, 'loot', SUPPLY_TXT[f](n, n * price, k)); return; }
  log(c, 'loot', pick([`岩壁的凹處有個冒險者擺著攤子。你咬著牙用 ${fmt(n * price)} 法利買了 ${n} 瓶藥。`, `「地面的三倍價，不買拉倒。」攤販晃著藥瓶。你付了 ${fmt(n * price)} 法利，補了 ${n} 瓶。`]));
}
function buyPotions(c, n) {
  n = Math.max(1, Math.min(9999, Math.floor(Number(n)) || 1));
  const cost = n * D.POTION.cost;
  if (c.money < cost) return '法利不夠。';
  c.money -= cost; addPot(c, n); potRefill(c);
  log(c, 'loot', `【商店】買了 ${n} 瓶${D.POTION.n}（${fmt(cost)} 法利）。${c.potStash ? '腰包塞不下的放回家裡了。' : ''}`);
  return null;
}

// 生存設定（照 SAO）：喝藥門檻、撤退門檻、自動挑戰門檻、藥用光就停
// 暫緩升級時，自己決定什麼時候升
function levelNow(c) {
  if (!F.canLevel(c)) return '恩惠還沒到能升級的時候。';
  F.levelUp(c); c.hp = stats(c).maxhp; return null;
}
// 場上同時能有幾隻：樓層 cap＋遠征／組隊加碼；戰術 monCap>0 再卡上限（0＝不限，照樓層）
// 怪物宴會是異常事態「湧出來」：不受戰術限隻（不然設 1～2 隻就把宴會卡死）
function monCapOf(c, z) {
  z = z || areaHere(c); if (!z) return 1;
  let cap = (z.cap || 0) + F.capAdd(c) + PY().capAdd(c, z) + (PAS(c, 'lure') && !PASe(c, 'lure2') ? 1 : 0);
  const lim = Math.max(0, (c.tactic && c.tactic.monCap) | 0);
  const feast = !!(c.ev && c.ev.cur && c.ev.cur.k === 'party' && c.ev.cur.t > 0);
  if (lim > 0 && !feast) cap = Math.min(cap, lim);
  return Math.max(1, cap);
}
function setTactic(c, o) {
  const n = (x, d, hi) => x === undefined ? d : clamp(Math.round(Number(x) || 0), 0, hi);
  const t = c.tactic;
  t.potAt = n(o.potAt, t.potAt, 90);
  t.fleeAt = n(o.fleeAt, t.fleeAt, 90);
  if (o.fleeAt !== undefined) AR().refreshPreset(c);
  t.engageAt = n(o.engageAt, t.engageAt || 0, 100);
  if (o.monCap !== undefined) t.monCap = n(o.monCap, t.monCap || 0, 8);
  if (o.stopNoPot !== undefined) t.stopNoPot = !!o.stopNoPot;
  if (o.mino === 'fight' || o.mino === 'flee') t.mino = o.mino;
  if (o.lvHold !== undefined) t.lvHold = !!o.lvHold;
  return null;
}
function afterPotion(c) {
  if (c.potions <= 0 && c.tactic.stopNoPot && c.hunt) { c.hunt = false; log(c, 'sys', '藥水用光了，停止自動狩獵。'); }
}

// 手動喝藥（不管戰術設定）
function drink(c) {
  if (c.loc.town) return '在地面不用喝藥。';
  if (c.potions <= 0) return '沒有藥水了。';
  const p = stats(c);
  if (c.hp >= p.maxhp) return 'HP 是滿的。';
  AR().drinkPotion(c, p, true);
  return null;
}

function setHunt(c, on) {
  c.hunt = !!on;
  if (!c.loc.town) log(c, 'sys', on ? '你開始找怪物打。' : '你不再主動找怪，只打眼前的。');
  return null;
}

// 送給網頁的畫面資料（不含完整紀錄）
function view(c) {
  const p = stats(c);
  return {
    name: c.name, lv: c.lv, weapon: gw(c).n, wtype: D.WTYPE[gw(c).t].n, invVer: c.invVer, invN: c.inv.length, invMax: INV_MAX,
    hp: Math.max(0, Math.round(c.hp)), maxhp: p.maxhp,
    atk: Math.round(p.atk * 10) / 10, def: Math.round(p.def * 10) / 10, spd: Math.round(p.spd),
    spdSoft: Math.round(p.spdSoft), spdOver: Math.round((p.spdOver || 0) * 1000) / 1000, spdExtra: p.spdExtra || 0, gap: p.gap,
    st: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.floor(c.st[k])])),
    pend: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.floor(c.st[k] + c.pend[k]) - Math.floor(c.st[k])])),
    money: c.money, potions: c.potions, potStash: c.potStash || 0, potCap: potCap(c), pouch: POUCH[c.pouch || 0] || null, stoneN: c.stoneN,
    bagL: c.bag,
    bagN: Object.values(c.bag).reduce((a, b) => a + b, 0) + c.stoneN,
    bagV: c.stones + Object.entries(c.bag).reduce((s, [n, k]) => s + priceOf(n) * k, 0),
    loc: c.loc, maxFloor: c.maxFloor, state: c.state, hunt: c.hunt, tactic: c.tactic,
    gone: goneOf(c),
    mons: c.mons.map((m) => ({ id: m.id, n: m.n, lv: m.lv || 1, alv: m.alv || 0, tier: m.tier || 0, rare: !!m.rare, elite: !!m.elite, boss: m.k === 'mino' || !!m.boss, ext: !!m.ext, hp: Math.ceil(m.hp), maxhp: m.maxhp, atb: Math.min(1, m.atb) })),
    stair: c.maxFloor < D.MAX_FLOOR ? { f: c.maxFloor, lord: lordGate(c, c.maxFloor), lock: F.stairLocked(c, c.maxFloor), pct: Math.min(99, Math.floor((c.explore && c.explore[c.maxFloor] || 0) / D.exploreNeed(c.maxFloor) * 100)), map: !!(c.mapFl && c.mapFl[c.maxFloor] && !c.solo) } : null,
    area: c.loc.town || c.trip ? null : (({ n, d, t }) => ({ n, d, t: t || '' }))(areaHere(c)),
    trip: c.trip && { from: c.trip.from, to: c.trip.to, at: c.trip.at == null ? c.trip.from : c.trip.at, left: Math.ceil(c.trip.left), total: Math.round(c.trip.total), ev: c.trip.ev || '' },
    mats: c.mats || {},
    floors: Array.from({ length: Math.min(D.MAX_FLOOR, c.maxFloor + 1) }, (_, i) => {
      const f = i + 1;
      return { f, n: D.FLOORS[f].n, open: f <= c.maxFloor, areas: D.FLOORS[f].areas.map((a) => {
        const z = D.areaOf(f, a.k), lvs = a.mons.map((k) => D.MON[k].lv + z.lv);
        if (!lvs.length) lvs.push(a.lvShow || (D.LORDS[f] && a.k === D.LORDS[f].zone && D.MON[D.LORDS[f].k] ? D.MON[D.LORDS[f].k].lv : 0)); // 樓層主的房間（照樓層主的等級）、里維拉：沒有一般的怪
        return { k: a.k, n: a.n, s: D.TRAITS[a.t || ''].s, d: D.TRAITS[a.t || ''].d, lo: Math.min(...lvs), hi: Math.max(...lvs), rare: !!a.rare, safe: !!z.safe, boss: a.t === 'boss' };
      }) };
    }),
    bookRes: bookResearch(c),
    book: Object.entries(D.MON).filter(([k, m]) => !k.startsWith('w_') && !m.hidden).map(([k, m]) => { const kills = (c.book && c.book[k]) || 0; return { n: m.n, lv: m.lv, rare: !!m.rare, kills, star: bookStar(kills),
      fl: (() => { const a = Object.keys(D.FLOORS).filter((f) => D.FLOORS[f].areas.some((a) => (a.mons || []).includes(k) || (a.rare && a.rare[0] === k))).map(Number);
        return a.length ? a : Object.keys(D.LORDS).filter((f) => D.LORDS[f].k === k).map(Number); })(), // 樓層主寫牠那一層；牛頭人（上層亂入）、異端兒沒有固定樓層
      drops: (D.DROPS[k] || []).map(([n]) => n),
      // 和戰鬥卡同一個條件：打倒 5 隻以上，或學了偵查，冊子上才記得牠的特性和弱點
      ...((kills >= 5 || AR().has(c, 'r_scout')) ? { tags: (m.tags || []).map((t) => AD_().TAGS[t].n), weak: (m.weak || []).map((e) => AD_().ELEM[e]), res: (m.resist || []).map((e) => AD_().ELEM[e]) } : {}) }; }),
    // 每小時收入：狩獵滿 5 分鐘才估（太早估會跳來跳去）
    incH: c.sess && c.sess.secs >= 300 ? Math.round(c.sess.val / c.sess.secs * 3600) : 0,
    potCost: D.POTION.cost, matKeep: craftKeep(c),
    quest: (() => { const q = Q.cur(c); if (!q) return null; const p = Q.progress(c);
      return { i: c.q.i + 1, total: Q.QUESTS.length, n: q.n, d: q.d, goal: Q.goalText(q.g, D.MON), have: p.have, need: p.need, done: p.have >= p.need, reward: Q.rewardText(q.r, I.STONES) }; })(),
    tal: c.tal || {}, tp: Q.tpAll(c) - Q.tpUsed(c), tpUsed: Q.tpUsed(c),
    // gap：給前端估出手間隔；高 SPD 時伺服器 atb 常卡在 1（每 tick 最多出手一次），畫面要自己脈衝
    gap: p.gap, atbLock: !AR().canAct(c),
    atb: Math.min(1, c.atb), sess: c.sess,
    ...F.view(c),
    ...H.merge('view', c),
  };
}

// 剛登錄的冒險者：選完武器、種族後 HP 和精神力是滿的（法杖、精靈的精神力上限比 20 高）
function topUp(c) { const p = stats(c); c.hp = p.maxhp; if (c.arts) c.arts.mp = p.maxmp; }
// 對外公開用的角色 ID（單向雜湊，避免把登入憑證 c.id 透過名冊／組隊／戰報送給其他玩家）
const crypto = require('crypto');
function pubId(x) {
  const raw = x && typeof x === 'object' ? x.id : x;
  return raw ? 'p_' + crypto.createHash('sha256').update('orario_pub:' + String(raw)).digest('hex').slice(0, 12) : '';
}
module.exports = { _explore: (c, f, p) => explore(c, f, p), topUp, pubId, lvGK, addPot, potRefill, POT_CAP, potCap, buyPouch,
  TICK, GRACE, STAT_KEYS, newChar, stats, spdSoftOf, spdOverK, spdExtraOf, effAtbSpd, applyDef, speedChase, tick, tickChar, goDungeon, toTown, crossingLord, sellAll, updateFalna,
  buyPotions, setTactic, setHunt, monCapOf, view, setRandom, log, drink, setEmit, sellMat, buyGear, craftGear, craftNeed, equip, unequip, sellItem, sellJunk, lockItem, seenAll,
  answer: F.answer, pickDev: F.pickDev, H, equipOff, previewEquip,
  command: (c, m) => H.first('command', c, m), // 外掛模組的指令；沒處理回 undefined
  levelNow,
  buildCraft, gearFx, gearView, itemView, explore, pickUp, bagSwap, setFilter, claimQuest, learnTalent, resetTalent, enhance, useStone, buyStone, engrave, fromGear, migrate, INV_MAX, findItem,
  // 系統 B 用的戰鬥工具
  PAS, PASe, PASn, pasPow, SOUL, offSub, bookResearch, strike, playerAct, monAct, basicAttack, kill, reward, faint, gain, potHeal, pow, hitRoll, afterPotion, areaHere, gw, spawn, openSpawn, MON_GAP,
};

// 外部模組（世界事件、求救、里維拉遇襲…）叫怪：黑角一對一時不准別的怪加進來（rival 自己除外）
const spawnK = (c, k, opt) => {
  if (c && c.rival && c.rival.on && k !== 'rival') return null;
  if (c && c.lvGate && c.lvGate.fight && k !== 'lvgate') return null;
  return spawn(c, k, opt);
};
F.bind({ addPot: (c, n) => addPot(c, n), log, emit: (s, k) => emit(s, k), rnd: () => rnd(), R, stats, area: areaHere, spawnK: (c, k, opt) => spawnK(c, k, opt), pickUp,
  crew: (c) => PY().CO().crew(c), follower: (c) => PY().CO().follower(c), // 真人組隊：突發事件由隊長觸發、全隊共享
  onAct: (c, a) => { if (Q.onAct(c, a)) questReady(c); } });
// 給外掛模組用的引擎工具（ARCH.md 第 3 節）
Object.assign(H.api, { addPot: (c, n) => addPot(c, n), log, emit: (s, k) => emit(s, k), rnd: () => rnd(), R, stats, area: areaHere, spawnK: (c, k, opt) => spawnK(c, k, opt), openSpawn, pickUp, giveReward, pubId,
  addExc: F.addExc, toTown, gain, strike, gw, priceOf, fmt, clamp, pick, kill, monAct, playerAct, areaOf: D.areaOf,
  questAct: (c, a) => { if (Q.onAct(c, a)) questReady(c); } });
// 載入外掛模組（各自用 H.on 註冊）
for (const m of ['./race', './expsquad', './wforms', './world', './arts', './party', './market', './travel', './boutique', './smith', './mythevo', './loadouts', './vsets', './msword', './mwep', './accfx', './school', './academy', './cmdexp', './melee', './named', './rival', './priest', './branches', './alfia', './lvgate', './feattp', './npcsig', './chronicle', './mentor', './curio', './bond']) { try { require(m); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND' || !String(e.message).includes(m.slice(2))) throw e; } }
