// 歐拉麗・文字掛機版（fun 分支）：系統 B「戰鬥流派」
// 戰術清單（條件→行動）、武技（熟練度解鎖）、魔法（詠唱、精神力、Mind Down）、流派樹、
// 怪物機制（蓄力、弱點、特性）、雙方的狀態效果。資料在 artsdata.js；規格見 ARCH.md 第 7 節。
// 引擎的 strike／playerAct／monAct 都轉到這裡；數值成長一律走 engine 的 gain()。
'use strict';
const AGI_SPLIT = { dagger: Number(process.env.AGI_D ?? .35), spear: Number(process.env.AGI_S ?? .08), bow: Number(process.env.AGI_B ?? .2), fist: Number(process.env.AGI_F ?? .18) }; // PLAYTEST A1；弓／拳偏敏捷
const D = require('./data');
const AD = require('./artsdata');
const daggerInstinct = require('./daggerinstinct');
const weaponInstinct = require('./weaponinstinct');
const H = require('./hooks');
const Instant = require('./instant');
const Q = require('./quest');
const F = require('./fun');
const E = require('./engine'); // engine 在 module.exports 之後才 require 這裡，拿得到完整的工具
// 組隊（隊友、仇恨）和樓層主：之後才載入，用到時再拿
let PT = null; const PA = () => PT || (PT = require('./party'));
const BO = () => require('./boss');

const TICK = .5;
const GUARD_T = 3.5; // 防禦姿態維持幾秒
const rnd = () => H.api.rnd();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const log = (c, cls, s, merge) => E.log(c, cls, s, merge);
const { ARTS, SPELLS, STYLES, NODE, ELEM, TAGS, STATUS } = AD;

// ---------------- 小工具 ----------------
const has = (c, k) => !!(c.arts && c.arts.sn && c.arts.sn[k]);
// 熟練度：節點從 I（40%）開始，用得越多越強（V＝100%）
function rankOf(c, k) {
  const N = NODE[k], x = (c.arts && c.arts.nm && c.arts.nm[k]) || 0; if (!N) return 0;
  let r = 0; for (let i = 1; i < 5; i++) if (x >= AD.RANK_AT[i] * N.mx) r = i;
  return r;
}
const M = (c, k) => (has(c, k) ? AD.RANK_K[rankOf(c, k)] : 0);
// 節點發動一次：累積熟練度，升階時寫紀錄
function X(c, k, n = 1) {
  if (!has(c, k)) return false;
  const a = c.arts; a.nm = a.nm || {};
  const r0 = rankOf(c, k); a.nm[k] = (a.nm[k] || 0) + n; const r1 = rankOf(c, k);
  if (r1 > r0) log(c, 'feat', r1 === 4 ? `✦ 【${NODE[k].n}】已經完全成了你的東西。` : `✦ 【${NODE[k].n}】越用越順手了。`); // 精確數字在戰技頁
  return true;
}
// 組合技發動：顯眼的紀錄、計次、熟練度
// 頻繁觸發的組合技：次數照算，紀錄 sec 秒最多寫一次
function CBt(c, k, s, sec) { const a = c.arts; if (a.cd['_l' + k] > 0) { a.cc = a.cc || {}; a.cc[k] = (a.cc[k] || 0) + 1; X(c, k); return; } a.cd['_l' + k] = sec; CB(c, k, s); }
function CB(c, k, s) {
  const a = c.arts; a.cc = a.cc || {}; a.cc[k] = (a.cc[k] || 0) + 1;
  log(c, 'combo', `◆ 組合技・${NODE[k].n}！${s || ''}`, 'combo:' + k); // 同一招一分鐘內合併成一行（×N），不洗版
  X(c, k);
}
const on = (o, k) => !!(o && o[k] && o[k].t > 0);
const MONB = (m) => D.MON[m.k] || {};
const tagsOf = (m) => m.tags || MONB(m).tags || [];
const RIVAL_COMBO = .25; // 黑角連斬：每多一段，整套的總傷 +25%
const teleOf = (m) => m.tele || MONB(m).tele || null;
const weakOf = (m) => MONB(m).weak || [];
const resOf = (m) => MONB(m).resist || [];
const isStrong = (m) => !!(m.rare || m.elite || m.k === 'mino' || m.boss);
const mst = (m) => m.st || (m.st = {});
const powOf = (m) => E.pow({ atk: m.atk / (m.gak || 1), def: m.def, maxhp: m.maxhp / (m.pk || 1) / (m.ghk || 1), spd: m.spd }); // pk：組隊加的 HP；ghk/gak：凶地／monK 脫鉤（B30+ 見 data.growStripK 略回饋）
// 成長用的強度比：黑角這類 m.gr 固定（血量是為了決鬥長度灌的，不該把每一下都算成 2.5 倍成長；12-10 使用者）
const gRatio = (m, p) => (m && m.gr != null ? m.gr : powOf(m) / E.pow(p));
const slots = (c) => clamp(AD.GAM_MIN + ((c.lv || 1) - 1) * 2, AD.GAM_MIN, AD.GAM_MAX);
const cnt = (c, k, n = 1) => { c.cnt = c.cnt || {}; c.cnt[k] = (c.cnt[k] || 0) + n; };
const weaponTypes = Object.keys(AD.ART_ORDER);
const knowsArt = (a, t, k) => AD.ART_ORDER[t]?.includes(k) && a.mastery[t] >= ARTS[k].m;
const profile = (c, t = E.gw(c).t) => c.arts.byWeapon[t];
const instinctOn = (c, t = E.gw(c).t) => {
  const b = profile(c, t); return !!b && (b.auto ?? !b.rules);
};
const hybridOn = (c, t = E.gw(c).t) => {
  const b = profile(c, t); return !!b && !instinctOn(c, t) && !!b.hybrid;
};
// 舊版只有一份全武器共用的手排。每種武器繼承獨立副本，包含空清單、順序與暫停的格子。
function initProfiles(a) {
  const legacy = !a.byWeapon || typeof a.byWeapon !== 'object' || Array.isArray(a.byWeapon);
  if (legacy) a.byWeapon = {};
  for (const t of weaponTypes) {
    let b = a.byWeapon[t];
    if (!b || typeof b !== 'object' || Array.isArray(b)) b = a.byWeapon[t] = {};
    if (legacy && a.custom) b.rules = a.gam.map(g => ({...g}));
    if (legacy && t === 'dagger') {
      b.auto = a.daggerMode; b.favorite = a.daggerFavorite;
    }
    if (typeof b.auto !== 'boolean') delete b.auto;
    if (typeof b.hybrid !== 'boolean') delete b.hybrid;
    if (!Array.isArray(b.rules)) delete b.rules;
    if (!knowsArt(a, t, b.favorite)) delete b.favorite;
  }
  delete a.daggerMode; delete a.daggerFavorite;
}
// 只認同一趟、同一個場地和原來那隻怪身上「同一次暈眩」。不把怪物引用寫入存檔。
const pins = new WeakMap();
function takePin(c) {
  const pin = pins.get(c);
  if (!pin) return null;
  pins.delete(c);
  const m = pin.tg;
  return pin.sess === c.sess && pin.loc === c.loc && c.mons.includes(m) && !m.gone && m.hp > 0 &&
    pin.rise === m.rise && // 骸骨區的復生沿用同一隻怪物件，但會消耗 rise
    on(m.st, 'stun') && m.st.stun === pin.stun ? pin : null;
}

// ---------------- 角色資料（新角色和舊存檔都會呼叫，可以重複呼叫）----------------
// 範圍咒：倍率矮的要 3 隻才划算，一般 2 隻起
const aoeMin = (S) => (S && S.k < .85 ? 3 : 2);
// 粗估咒文輸出密度（只排預設清單用；實際傷害另算弱點／暴擊）
const spellPace = (k) => {
  const S = SPELLS[k]; if (!S || !(S.k > 0)) return 0;
  const t = Math.max(S.ch || 0, S.ch === 0 ? .6 : 1);
  return S.k / t;
};
function defGam(c) {
  const a = c.arts || {}, wt = E.gw(c).t;
  const known = (AD.ART_ORDER[wt] || []).filter(k => (a.mastery?.[wt] || 0) >= ARTS[k].m);
  const equipped = (a.spells || []).filter(k => SPELLS[k]);
  const rules = [{ c: 'hpLt', x: c.tactic?.fleeAt ?? 30, a: 'flee' }];
  const interrupt = known.find(k => ARTS[k].int);
  const quickSpell = equipped.find(k => SPELLS[k].int && !SPELLS[k].ch);
  if (interrupt || quickSpell) rules.push({ c: 'tgInterrupt', x: null, a: interrupt ? 'art:' + interrupt : 'spell:' + quickSpell });
  // 已裝備輔助咒：進階清單重設時也顧上（usable 會擋重複）。攻擊咒仍只給法杖預設。
  const heal = equipped.find(k => SPELLS[k].t === 'heal');
  if (heal) rules.push({ c: 'hpLt', x: 55, a: 'spell:' + heal });
  const shield = equipped.find(k => SPELLS[k].t === 'shield');
  if (shield) rules.push({ c: 'hpLt', x: 70, a: 'spell:' + shield });
  for (const k of equipped.filter(k => SPELLS[k].t === 'buff').slice(0, 2)) rules.push({ c: 'always', x: null, a: 'spell:' + k });
  const ench = equipped.find(k => SPELLS[k].t === 'ench');
  if (ench) rules.push({ c: 'always', x: null, a: 'spell:' + ench });
  const regen = equipped.find(k => SPELLS[k].t === 'regen');
  if (regen) rules.push({ c: 'hpLt', x: 85, a: 'spell:' + regen });
  // 法杖：單體（精神力夠）→ 範圍（怪夠多）→ 武技；不替物理武器擅自塞輸出魔法。
  if (wt === 'staff') {
    const hits = equipped.filter(k => SPELLS[k].t === 'hit').sort((a, b) => spellPace(b) - spellPace(a));
    const aoes = equipped.filter(k => SPELLS[k].t === 'aoe').sort((a, b) => spellPace(b) - spellPace(a));
    for (const k of hits.slice(0, 2)) rules.push({ c: 'mpGt', x: 25, a: 'spell:' + k });
    for (const k of aoes.slice(0, 2)) rules.push({ c: 'foes', x: aoeMin(SPELLS[k]), a: 'spell:' + k });
  }
  for (const k of known) if (k !== interrupt) rules.push({ c: ARTS[k].int ? 'tgInterrupt' : 'always', x: null, a: 'art:' + k });
  return [...rules.slice(0, AD.GAM_MAX - 1), { c: 'always', x: null, a: 'attack' }];
}
function refreshPreset(c) {
  if (!c.arts?.byWeapon) return;
  const b = profile(c);
  c.arts.custom = !!b?.rules;
  c.arts.gam = b?.rules || defGam(c);
}
function init(c) {
  const a = c.arts = c.arts || {};
  a.mastery = a.mastery || {};
  for (const w of Object.keys(AD.ART_ORDER)) a.mastery[w] = a.mastery[w] || 0;
  a.cd = a.cd || {};
  a.spells = (a.spells || []).filter((k) => SPELLS[k]);
  a.book = [...new Set([...(a.book || []), ...a.spells])].filter((k) => SPELLS[k]); // 書架：會的魔法（帶在身上的是 a.spells）
  a.mxp = a.mxp || {}; a.pity = a.pity || 0;
  if (typeof a.mp !== 'number' || !isFinite(a.mp)) a.mp = 20;
  a.chant = a.chant || null;
  a.md = a.md || 0;
  a.st = a.st || {};
  a.sn = a.sn || {};
  a.nm = a.nm || {}; a.cc = a.cc || {};   // 節點熟練度、組合技觸發次數（重置流派也留著）
  // 流派樹改版（等級門檻、熟練度）：現在學不起來的節點退回點數（可以重複呼叫，退過就不會再退）
  const lost = pruneNodes(c);
  if (lost.length && c.log) log(c, 'sys', `流派樹改版了：${lost.length} 個節點現在要更高的等級或前置條件（${lost.map((k) => (NODE[k] || { n: k }).n).join('、')}），點數退回來了，到「戰技 › 研究 › 流派」重新分配吧。`);
  if (!Array.isArray(a.gam)) a.gam = defGam(c);
  // 2026-12-06：喝藥不再佔戰術清單的格子，改成生存設定的門檻；舊清單裡的喝藥搬過去
  const pg = a.gam.find((g) => g && g.a === 'potion');
  if (pg) { if (pg.c === 'hpLt' && c.tactic && !pg.off) c.tactic.potAt = pg.x; a.gam = a.gam.filter((g) => g && g.a !== 'potion'); }
  a.gam = a.gam.filter((g) => g && AD.CONDS[g.c] && validAct(g.a)).slice(0, AD.GAM_MAX);
  initProfiles(a);
  a.q = null;
  if (typeof a.res !== 'number') a.res = 15; // 施法後至少留幾 % 精神力（0 就是全力施放，可能 Mind Down）
  // 舊存檔：天賦改成流派樹，點過的退回來（c.tal 清空，所以重複呼叫不會再退）
  const old = Object.values(c.tal || {}).reduce((s, v) => s + (v || 0), 0);
  if (old > 0 && c.log) {
    log(c, 'sys', `天賦改成了「流派樹」：之前點的 ${old} 點全部退回來了。`);
  }
  if (c.tal && Object.keys(c.tal).length) c.tal = {};
  // U3（使用者 12-08「魔法前期很爛」）：拿法杖起家的人，一開始就會一個咒文（火花），戰術清單裡精神力夠就放。只給一次。
  if (!a.starter && c.wt === 'staff') {
    a.starter = 1;
    if (!a.book.length) {
      a.book.push('spark'); a.spells.push('spark');
      if (c.log) log(c, 'sys', '你會的第一個咒文是「火花」——念一個字，指尖就彈出火來。精神力夠的時候，你會順手放出去。');
    }
  }
  refreshPreset(c);
  a.v = 2;
  return c;
}

// ---------------- 狀態 ----------------
// 給怪物上狀態；回傳有沒有生效。src：隊友出的手 { n, key }（沒有就是玩家自己）
function applyM(c, p, m, k, secs, src, quiet) {
  const S = mst(m);
  if (k === 'stun') {
    interrupt(c, m, src);
    if ((m.sti || 0) > 0) return false;          // 剛暈過，3 秒內不會再暈（避免暈到死）；樓層主 12 秒
    if (m.ext) secs = Math.round(secs * .4 * 10) / 10; else if (isStrong(m)) secs *= .5;
    S.stun = { t: secs }; m.sti = secs + (m.ext ? 12 : 3);
    if (!quiet) log(c, src ? 'ally' : 'me', `${m.n} 暈眩了（${secs} 秒）。`);
    return true;
  }
  if (k === 'bleed') {
    const mt = src ? 0 : M(c, 'a_ks_toxin'), mv = src ? 0 : Math.max(M(c, 'a_venom'), mt), max = mt ? 5 : mv ? 3 : 1, cur = S.bleed;
    const n = cur && cur.t > 0 ? Math.min(max, cur.n + 1) : 1;
    if (cur && cur.t > 0 && n > cur.n) X(c, n > 3 ? 'a_ks_toxin' : 'a_venom');
    const dk = (1 + ((p && p.dotDmg) || 0)) * ((c.lv || 1) >= 2 || ((c.loc && c.loc.f) || 0) >= 19 ? 1.4 : 1);
    S.bleed = { t: secs, n, w: 1 + Math.max(0, Math.min(n, 3) - 1) * mv + Math.max(0, n - 3) * mt, d: p.atk * .2 * dk };
  } else if (k === 'burn') {
    const dk = (1 + ((p && p.dotDmg) || 0)) * ((c.lv || 1) >= 2 || ((c.loc && c.loc.f) || 0) >= 19 ? 1.4 : 1);
    S.burn = { t: secs, d: Math.max(p.matk, p.atk * .6) * .28 * dk };
  } else if (k === 'poison') {
    const dk = (1 + ((p && p.dotDmg) || 0)) * ((c.lv || 1) >= 2 || ((c.loc && c.loc.f) || 0) >= 19 ? 1.4 : 1), d = Math.max(1, p.atk * .22 * dk), cur = S.poison;
    S.poison = { t: Math.max(secs, cur && cur.t > 0 ? cur.t : 0), d: Math.max(d, (cur && cur.d) || 0) };
  }
  else S[k] = { t: secs };
  if (m.ext && S[k]) S[k].by = src ? src.key : 'p:' + c.id; // 樓層主：流血、燃燒、中毒的傷害算給上狀態的人
  return true;
}
// 給玩家上狀態
function applyP(c, m, k, secs) {
  const a = c.arts;
  secs *= H.mul('pStatusK', c, k); // R5 飾品：狀態抗性
  if (k === 'stun') {
    secs *= (1 - M(c, 'b_numb')) * (1 - .5 * M(c, 'b_thick'));
    if (has(c, 'b_numb')) X(c, 'b_numb');
    if (secs < .3) return;
    secs = Math.round(secs * 10) / 10;
    a.st.stun = { t: secs };
    if (a.chant) breakChant(c, '你被打暈了');
    log(c, 'danger', `你被打得頭昏眼花（暈眩 ${secs} 秒）。`);
    return;
  }
  const dk = { bleed: .08, poison: .07, burn: .1 }[k];
  if (dk) {
    const cur = a.st[k];
    a.st[k] = { t: Math.max(secs, cur ? cur.t : 0), d: Math.max(m.atk * dk, cur ? cur.d : 0) };
    log(c, 'enemy', `你${{ bleed: '流血了', poison: '中毒了', burn: '身上著火了' }[k]}（${secs} 秒）。`);
  } else a.st[k] = { t: secs };
}
// 打斷怪物的蓄力（src：隊友出的手，不吃玩家的流派節點）
function interrupt(c, m, src) {
  if (!m.ch) return false;
  if (m.ch.noInt) { if (!src) log(c, 'me', `「${m.ch.n}」打斷不了——擺好防禦姿態！`); return false; }
  log(c, src ? 'ally int' : 'me hit int', `${src ? src.n + ' ' : ''}打斷了 ${m.n} 的「${m.ch.n}」！`);
  m.ch = null; m.acts = 0; m.atb = Math.max(0, m.atb - .3);
  if (m.ext) BO().interrupted(c, src ? src.n : c.name);
  if (src) return true;
  cnt(c, 'int'); c.arts.li = 6;
  if (X(c, 'r_pin')) applyM(c, E.stats(c), m, 'stun', Math.round(2 * M(c, 'r_pin') * 10) / 10);
  if (X(c, 'r_tempo')) c.atb = Math.max(c.atb, Math.min(1, c.atb + M(c, 'r_tempo')));
  // 守望：打斷的那隻怪轉過來盯著你（有隊友時拉仇恨），自己幾秒內減傷
  if (has(c, 'x_gr') && c.mons.includes(m)) {
    if (!m.ext && PA().alive(c).length) {
      const ag = PA().agOf(c, m), top = Math.max(0, ...Object.entries(ag).filter(([k]) => k !== '_c').map(([, v]) => v || 0));
      ag.me = top * 1.2 + 30; m.taunt = 6;
    }
    c.arts.st.watch = { t: Math.round(4 * M(c, 'x_gr') * 10) / 10 };
    CB(c, 'x_gr', `${m.n} 轉過來盯著你，你架好了守勢（受到的傷害 −30%）。`);
  }
  return true;
}
// 守護（蜥蜴人戰士）：牠活著的時候，其他怪受到的傷害 −30%
function guardK(c, m) { return c.mons.some((x) => x !== m && x.hp > 0 && tagsOf(x).includes('guardian')) ? .7 : 1; }
// 狂暴：HP 30% 以下攻擊 ×1.4
const zerk = (m) => tagsOf(m).includes('berserk') && m.hp < m.maxhp * .3;
const monAtkK = (m) => (zerk(m) ? 1.4 : 1);
// 玩家的詠唱被打斷：損失一半的精神力
function breakChant(c, why) {
  const a = c.arts; if (!a.chant) return;
  const S = SPELLS[a.chant.k], lost = Math.ceil(S.mp / 2);
  a.mp = Math.max(0, a.mp - lost); a.chant = null;
  log(c, 'danger', `${why}，「${S.n}」的詠唱斷掉了（精神力 −${lost}）。`);
  mindCheck(c, E.stats(c)); // 失控的魔力也可能讓人 Mind Down
}

// ---------------- 出手：對一隻怪打一下（物理或魔法）----------------
// o：el 屬性、mag 魔法、gk 成長倍率、crit 加暴擊、autoCrit、pen 加穿透、int 打斷、st {狀態: [機率, 秒]}、
//    basic 普攻、art 武技、single 單體、spell 魔法（spellMp）、drain 吸血、noAct 不吃這次行動的加成（反擊用）、noGain
// 法杖的普攻（魔力彈）和武技：用魔法攻擊力、不會被閃，成長給魔力（取代力量）。魔法（o.spell）照原本
const staffB = (c, o) => !!((o.basic || o.art) && !o.mag && !o.spell && E.gw(c).t === 'staff');
function strike(c, p, m, mul, verb, aoe, o = {}) {
  if (!o.spell && (o.mag || staffB(c, o) || (o.basic && has(c, 's_ks_magic')))) return Instant.run(c, () => strikeHit(c, p, m, mul, verb, aoe, o));
  return strikeHit(c, p, m, mul, verb, aoe, o);
}
function strikeHit(c, p, m, mul, verb, aoe, o) {
  if (!c.mons.includes(m) || m.hp <= 0) return 0;
  const a = c.arts, S = mst(m), tags = tagsOf(m);
  // 魔劍：普攻改成魔法傷害（成長照普攻）
  const sword = !!(o.basic && !o.mag && has(c, 's_ks_magic')), mag = !!o.mag || sword || staffB(c, o);
  if (sword && !o.noGain) X(c, 's_ks_magic');
  // 狙擊：主要那一下的普攻 ×1.7、必中、可以打斷
  const snipe = !!(o.basic && !aoe && !o.noGain && has(c, 'r_ks_snipe'));
  if (snipe) { mul *= 1 + .7 * M(c, 'r_ks_snipe'); o = { ...o, int: 1 }; X(c, 'r_ks_snipe'); }
  if (aoe) mul *= 1 + p.aoe;
  const r = gRatio(m, p), gk = o.gk == null ? 1 : o.gk;
  if (!mag && !snipe) {
    let mist = E.PAS(c, 'pierce') ? 0 : E.areaHere(c).mist;
    if (!E.PAS(c, 'pierce') && tags.includes('flying') && !['spear', 'bow'].includes(E.gw(c).t)) { if (has(c, 'r_eye')) X(c, 'r_eye'); else mist += .12; }
    if (!E.hitRoll(p.dex, m.dex, mist)) {
      log(c, 'me miss hit', `你${verb}，被 ${m.n} 躲開了。`);
      if (!o.noGain) E.gain(c, 'dex', .15 * gk, r);
      return 0;
    }
  }
  let mult = mul * (o.noAct ? 1 : (a.actK || 1));
  if (c.riposte && !mag) { mult *= 1.5; c.riposte = false; }
  // 屬性：魔法自己的屬性，或附魔的普攻（屬性看破：換成目標弱的、你會的屬性）
  const inf = o.basic && !o.noGain && on(a.st, 'infuse') ? a.st.infuse : null;
  let infEl = inf ? inf.v : null;
  if (inf && has(c, 's_arc')) { const w = a.spells.map((k) => SPELLS[k].el).find((e) => e && weakOf(m).includes(e)); if (w) { if (w !== infEl) X(c, 's_arc'); infEl = w; } }
  if (inf) X(c, 's_infuse');
  const el = o.el || infEl;
  let tag = '', weakHit = false;
  if (el) {
    if (weakOf(m).includes(el)) { mult *= 1.5 + .5 * M(c, 'c_amp'); if (mag) X(c, 'c_amp'); tag = `（${ELEM[el]}・弱點！）`; weakHit = true; }
    else if (resOf(m).includes(el)) { mult *= .5; tag = `（${ELEM[el]}・抗性）`; }
  }
  const reso = !!(inf && weakHit && has(c, 's_cap')); // 元素共鳴：打中弱點不扣附魔次數，追加魔法追擊
  if (inf && !reso && --inf.n <= 0) delete a.st.infuse;
  if (tags.includes('armored') && !on(S, 'sunder') && !mag) { mult *= .65; if (!tag) tag = '（硬甲）'; }
  { const g = guardK(c, m); if (g < 1) { mult *= g; if (!tag) tag = '（被守護）'; } }
  mult *= styleK(c, p, m, o);
  if ((o.art || o.spell) && p.skillDmg > 0) mult *= 1 + p.skillDmg; // 裝備詞條：戰技威力
  if (E.PAS(c, 'swarm')) { const n = (c.mons || []).filter((x) => x.hp > 0).length; if (n > 1) mult *= 1 + (E.PASe(c, 'swarm2') ? .1 : .08) * Math.min(5, n - 1); } // 神匠：蟲群／深層
  if (a.tide > 0 && !o.noAct && E.PAS(c, 'tide')) { mult *= 1 + (E.PASe(c, 'tide2') ? .3 : .25) * a.tide; tag += `（潮汐 ×${a.tide}）`; a.tide = 0; } // 神匠：潮汐／深層
  if (E.PAS(c, 'giant') && (m.elite || m.rare || m.boss || m.ext || m.k === 'mino')) mult *= E.PASe(c, 'giant2') ? 1.55 : 1.4; // 神匠：巨眼／深層
  if (mag && E.PAS(c, 'mana') && a.mp >= p.maxmp * (E.PASe(c, 'mana2') ? .5 : .6)) mult *= E.PASe(c, 'mana2') ? 1.28 : 1.18; // 神匠：秘銀魔源
  if (E.PAS(c, 'frost') && on(S, 'slow')) mult *= E.PASe(c, 'frost2') ? 1.28 : 1.18; // 神匠：霜結領域
  if (!o.noAct && E.PAS(c, 'combo')) {
    const evo = E.PASe(c, 'combo2');
    a.comboN = Math.min(8, (a.comboN || 0) + 1);
    mult *= 1 + (evo ? .06 : .04) * a.comboN;
    if (a.comboN >= 8) { applyM(c, p, m, 'sunder', evo ? 6 : 4, null, 1); a.comboN = 0; tag += '（崩勁碎甲）'; }
  }
  if (E.SOUL(c, 'udaeus') && m.maxhp > 0 && m.hp / m.maxhp < .35) mult *= 1.12; // 靈魂銘刻：黑王殘鋒
  if (E.SOUL(c, 'balor') && (m.elite || m.rare || m.boss || m.ext || m.k === 'mino')) mult *= 1.12; // 靈魂銘刻：獨眼灼瞳
  if (!(c.lvGate && c.lvGate.fight) && E.bookResearch) { const br = E.bookResearch(c); if (br.dmg > 0 && ((c.book && c.book[m.k]) || 0) >= 500) mult *= 1 + br.dmg; } // 公會魔物研究圖鑑：對 ★★ 以上魔物增傷
  let critP = mag ? p.crit * M(c, 'c_crit') : p.crit + (o.crit || 0);
  if (!mag && on(S, 'marked')) critP += .25; // 弓「標記」
  if (o.autoCrit) critP = 1;
  if (has(c, 'a_mark') && (on(S, 'stun') || on(S, 'slow')) && rnd() < M(c, 'a_mark')) { critP = 1; X(c, 'a_mark'); }
  if (has(c, 'a_feint') && !m.acted && !m.ext && rnd() < M(c, 'a_feint')) { critP = 1; X(c, 'a_feint'); } // 虛招：還沒出過手的怪
  if (o.silent) critP = 1;                                           // 無聲詠唱
  if (!m.ext && E.PAS(c, 'ambush') && !(m.co && PA().CO().syncK(c) < 1)) { // 神匠：暗殺／深闇暗殺（吃材質衰減）
    const evo = E.PASe(c, 'ambush2'), awake = !!m.acted, pp = evo ? 1 : E.pasPow(c, 'ambush');
    if (!awake || (evo && rnd() < .5)) {
      critP = 1; if (m.elite || m.rare || m.boss || m.k === 'mino') mult *= 1 + pp; tag += '（暗殺）';
      if (evo && tags.includes('armored')) mult *= 1.25;
    }
  }
  if (!o.noAct) {
    if (on(a.st, 'hide')) { mult *= 1 + .8 * M(c, 'a_cap'); critP = 1; delete a.st.hide; tag += '（從暗處）'; if (has(c, 'x_ac')) a.st.silent = { t: 10 }; } // 無影
    if (a.nc) { critP = 1; mult *= 1 + .3 * M(c, 'x_ar'); a.nc = 0; }  // 伏擊：踩到陷阱後的下一擊
  }
  const crit = rnd() < critP;
  if (crit && !o.noAct) a.lc = 6;
  if (crit && mag && o.spell && has(c, 'c_crit')) X(c, 'c_crit');
  const pPen = crit && !mag && E.PAS(c, 'pierce') ? (E.PASe(c, 'pierce2') ? .4 : .25) : 0;
  const pCdmg = crit && !mag && E.PAS(c, 'pierce') ? (E.PASe(c, 'pierce2') ? .35 : .2) : 0;
  const def = m.def * (on(S, 'sunder') ? .3 : 1), pen = mag ? .75 : Math.min(.92, p.pen + (o.pen || 0) + pPen);
  // 戰鬥 2.0 爆發乘區軟天花板：一般招式與單層弱點（附加倍率 ≤ 4.5×）完全不壓，僅對極致多層疊乘（> 4.5×）做平滑遞減防一刀秒王
  const baseM = Math.max(1, mul), bonusM = mult / baseM;
  const effMult = baseM * (bonusM > 4.5 ? 4.5 + (bonusM - 4.5) * .45 : bonusM);
  const rawAtk = (mag ? p.matk + (o.spell ? spBase(c) : 0) : p.atk) * effMult * (.85 + rnd() * .3);
  let d = E.applyDef(rawAtk, def, pen, .5); // 戰鬥 2.0：平滑減傷防禦（U3 魔法含固定白值）
  if (crit) d *= mag ? (o.silent ? 1 + M(c, 'x_ac') : 1.65 + p.critDmg * .75) : 1 + p.critDmg + pCdmg;
  if (crit && E.SOUL(c, 'fallstar')) { d *= 1.15; tag += '（墜星餘輝）'; }
  // 競技場／戰爭遊戲：對人節奏適度收斂（避免互秒）
  if (c.loc && c.loc.f === 0) d *= .78;
  // 三重奏：同一隻怪踩過陷阱、被打中弱點、被暴擊
  if (has(c, 't_arb') && m.trapped && (weakHit || m.wk) && crit && !o.trio) {
    if (m.ext) { d *= 1 + 2 * M(c, 't_arb'); CB(c, 't_arb', `陷阱、弱點、暴擊——${m.n} 受到 ×${(1 + 2 * M(c, 't_arb')).toFixed(1)} 的一擊！`); }
    else if (rnd() < M(c, 't_arb')) { d = m.hp; CB(c, 't_arb', Instant.limit(c, m, d) < d ? `陷阱、弱點、暴擊——${m.n} 受到重創！` : `陷阱、弱點、暴擊——${m.n} 被一擊處決！`); }
  }
  if (weakHit) m.wk = 1;
  if (o.basic && !aoe && a.rev > 0 && E.gw(c).t === 'spear' && E.PAS(c, 'scale')) { const sk2 = E.PASe(c, 'scale2') ? 2.5 : 2; d += a.rev * sk2; tag += `（逆鱗 +${fmt(a.rev * sk2)}）`; a.rev = 0; } // 神匠：逆鱗／深層
  if (o.art && a.vgo) { X(c, 'g_ks_venge'); d += a.vgo; tag += `（復仇 +${fmt(a.vgo)}）`; a.vgo = 0; } // 復仇：累積的傷害一口氣打出去
  const VS = (() => { try { return require('./vsets'); } catch (_) { return null; } })();
  const SM = (() => { try { return require('./smith'); } catch (_) { return null; } })();
  const ckMul = (VS ? VS.crystalK(c) : 1) * (SM && SM.mixOn(c, 'crystal_ward') ? .5 : 1);
  const cz = mag ? (E.areaHere(c).crystal || 0) * ckMul : 0; // 晶石區：魔法被削弱，一部分彈回自己（紫晶套／晶壁抗反秘藥減半或免疫）
  if (cz > 0) d *= 1 - .3 * ckMul;
  const sk = m.co ? PA().CO().syncK(c) : 1; // 壓等：跟比自己弱很多的人組隊時
  d *= H.mul('dealK', c, m, { crit, basic: !!o.basic, art: !!o.art, mag, aoe: !!aoe, noAct: !!o.noAct, weak: weakHit, el: el || null }); // 流派分支（branches.js）
  // 流血、再生會留下小數 HP。取整的是出手威力，不是目標餘血；最後 0.3 HP 也能被打掉。
  const d0 = Math.min(Math.round(d * sk), m.hp);
  d = Instant.limit(c, m, d0);
  const held = d0 > 0 && d === 0; // 瞬發上限吃光了這一下（12-09 朋友回報「0 點傷害（暗殺）（暴擊！）」）
  m.hp -= d; m.lastEl = el || null;
  if (cz && d > 0) { const rb = Math.min(c.hp - 1, Math.round(d * cz)); if (rb > 0) { c.hp -= rb; tag += `（晶石彈回 ${fmt(rb)}）`; } }
  if (m.hp > 0 && m.hp < m.maxhp * (E.PASe(c, 'exec2') ? .25 : .2 * E.pasPow(c, 'exec')) && !m.ext && !m.boss && sk >= 1 && E.PAS(c, 'exec') && Instant.limit(c, m, m.hp) >= m.hp) { m.hp = 0; tag += '——處刑'; } // 神匠：處刑／深層
  { // 神匠：收割（打倒時）、餘燼（暴擊時）——波及場上其他的怪，但不會因此倒下
    const sp = (m.hp <= 0 && E.PAS(c, 'reap') ? m.maxhp * (E.PASe(c, 'reap2') ? .22 : .15 * E.pasPow(c, 'reap')) : 0) + (crit && E.PAS(c, 'ember') ? d * (E.PASe(c, 'ember2') ? .4 : .3 * E.pasPow(c, 'ember')) : 0);
    if (sp > 0) { let hit = 0; for (const o2 of c.mons || []) if (o2 !== m && o2.hp > 1 && !o2.ext) { o2.hp -= Instant.limit(c, o2, Math.min(o2.hp - 1, Math.round(sp))); hit++; } if (hit) tag += m.hp <= 0 && E.PAS(c, 'reap') ? '（收割）' : '（餘燼）'; }
  }
  c.sess.dealt += d;
  PA().onPlayerHit(c, m, d); // 仇恨、樓層主的傷害紀錄
  if (!o.noAct && !o.br) {
    H.run('dealt', c, m, d, { crit, basic: !!o.basic, art: !!o.art, mag, aoe: !!aoe, weak: weakHit, el: el || null, p });
    if (o.basic) H.run('basicHit', c);
    if (crit) H.run('crit', c);
    if (m.hp > 0) { try { require('./bond').onPlayerAttack(c, p, m, crit); } catch (_) { /* */ } }
  }
  if (held) log(c, 'me hit', `你${verb}，${m.n}硬是撐住了。`);
  else log(c, 'me hit' + (crit ? ' crit' : ''), `你${verb}，${m.n} 受到 ${fmt(d)} 點傷害${tag}${crit ? '（暴擊！）' : ''}。`);
  // 出手慢的武器每下長得多，每秒的成長跟快武器一樣（魔法的成長在施放時另外算）
  // 短刀靠速度：力量的成長分一部分給敏捷（總量不變）；長槍分一點點
  // gk2：敏捷加快出手時每下略收，讓每秒成長大致持平。.12→.09：高敏短刀秒殺被出怪卡住時，別被收到幾乎不長。
  if (staffB(c, o) && !o.noGain) { const gk2 = gk * 40 / (40 + c.st.agi * .09); E.gain(c, 'mag', p.gap * gk2, r); E.gain(c, 'dex', .35 * p.gap * gk2, r); } // 法杖的魔力彈：成長給魔力（取代力量）
  else if ((!mag || sword) && !o.noGain) { const ag = AGI_SPLIT[E.gw(c).t] || 0, gk2 = gk * 40 / (40 + c.st.agi * .09); /* 敏捷帶來的出手速度不多給成長（每秒的成長不變） */ E.gain(c, 'str', (1 - ag) * p.gap * gk2, r); if (ag) E.gain(c, 'agi', ag * p.gap * gk2, r); E.gain(c, 'dex', .35 * p.gap * gk2, r); }
  if (has(c, 'b_ks_thirst') && !(c.lvGate && c.lvGate.fight)) { leechHeal(c, p, d * .08 * M(c, 'b_ks_thirst')); if (!o.noAct) X(c, 'b_ks_thirst'); } // 血之渴望（統一吸血節流）
  if (E.PAS(c, 'blood') && d > 0 && !(c.lvGate && c.lvGate.fight)) {
    const evo = E.PASe(c, 'blood2'), low = c.hp < p.maxhp * (evo ? .5 : .4);
    const bh = Math.min(p.maxhp * (evo ? .06 : .045), d * (evo ? .05 : .035) * (low ? 1.6 : 1));
    leechHeal(c, p, bh);
  }
  if (crit && E.PAS(c, 'frost') && m.hp > 0) applyM(c, p, m, 'slow', E.PASe(c, 'frost2') ? 7 : 5, null, 1);
  if (!o.noAct && E.SOUL(c, 'amphis') && m.hp > 0 && rnd() < .28) applyM(c, p, m, 'poison', 5, null, 1);
  if (!o.noAct && E.SOUL(c, 'voidgaze') && rnd() < .20) a.mp = Math.min(p.maxmp, (a.mp || 0) + p.maxmp * .05);
  if (m.hp > 0) {
    if (o.int) {
      const move = m.ch?.n;
      if (interrupt(c, m) && o.pin) { o.pin.interrupted = true; o.pin.move = move; }
    } else if (m.ch && m.ch.cast && rnd() < .4) interrupt(c, m); // 打中正在詠唱的怪
    for (const [k, [ch, secs]] of Object.entries(o.st || {})) if (rnd() < ch) applyM(c, p, m, k, secs);
    if (crit && !mag && has(c, 'a_rend') && rnd() < M(c, 'a_rend')) { applyM(c, p, m, 'bleed', 6); X(c, 'a_rend'); }
    // 魔毒：附魔的普攻暴擊，附加那個屬性的狀態
    if (crit && infEl && has(c, 'x_as') && rnd() < M(c, 'x_as')) { const [k, t, w] = { fire: ['burn', 5, '燃燒'], thunder: ['stun', 1, '麻痺'], ice: ['slow', 5, '凍住'], dark: ['sunder', 8, '破甲'] }[infEl] || ['bleed', 6, '流血']; applyM(c, p, m, k, t); CB(c, 'x_as', `${m.n} ${w}了。`); }
    // 爆炎刃：殘血時附魔普攻炸開
    if (inf && o.basic && has(c, 'x_bs') && c.hp < p.maxhp * .5 && !o.boom) {
      CB(c, 'x_bs', `劍上的${ELEM[infEl]}炸開了！`);
      for (const x of [...c.mons]) if (x !== m) strike(c, p, x, .5 * M(c, 'x_bs'), '被爆炸波及', true, { mag: 1, el: infEl, noGain: 1, noAct: 1, boom: 1 });
    }
  }
  if (o.basic && !o.noGain && has(c, 's_flow')) { a.mp = Math.min(p.maxmp, a.mp + M(c, 's_flow')); X(c, 's_flow'); }
  if (o.drain && !(c.lvGate && c.lvGate.fight)) leechHeal(c, p, d * o.drain);
  if (reso && m.hp > 0 && c.mons.includes(m)) { X(c, 's_cap'); strike(c, p, m, .8 * M(c, 's_cap'), `劍上的${ELEM[infEl]}共鳴，追擊`, false, { mag: 1, el: infEl, noGain: 1, noAct: 1 }); } // 12-09：以前沒累積熟練度、倍率也沒照熟練度
  if (m.hp <= 0 && c.mons.includes(m)) { // 追擊（共鳴、分支的影子）可能已經先把牠打倒了：不重複結算
    if (o.spell && X(c, 's_echo')) a.mp = Math.min(p.maxmp, a.mp + (o.spellMp || 0) * .5 * M(c, 's_echo'));
    if (m.ext) BO().defeat(c, null); else E.kill(c, m);
  }
  return d;
}
// 流派節點的傷害倍率
function styleK(c, p, m, o) {
  const a = c.arts;
  let k = 1;
  const act = !o.noAct && !o.noGain; // 自己出手的那一下才算熟練度
  if (has(c, 'b_rage')) { const n = Math.floor(clamp(1 - c.hp / p.maxhp, 0, 1) * 10); if (n) { k *= 1 + .07 * n * M(c, 'b_rage'); if (act) X(c, 'b_rage'); } }
  if (has(c, 'a_exec') && m.hp / m.maxhp < .25) { k *= 1 + .5 * M(c, 'a_exec'); if (act) X(c, 'a_exec'); }
  if (o.art && has(c, 's_edge')) { k *= 1 + Math.min(1.2, F.stOf(c, 'mag') / 100 * .12 * M(c, 's_edge')); X(c, 's_edge'); }
  if (o.mag && has(c, 'c_over') && a.mp >= p.maxmp * .7) { k *= 1 + .4 * M(c, 'c_over'); if (o.spell) X(c, 'c_over'); }
  if (has(c, 'r_eye') && tagsOf(m).includes('swarm')) { k *= 1 + .2 * M(c, 'r_eye'); if (act) X(c, 'r_eye'); }
  if (has(c, 'r_prey') && (o.basic || o.single)) { k *= 1 + .15 * M(c, 'r_prey'); if (act) X(c, 'r_prey'); }
  if (has(c, 'r_hunt') && a.hunt && a.hunt.k === m.k) k *= 1 + .05 * Math.min(6, a.hunt.n) * M(c, 'r_hunt');
  if (madOn(c, p)) { k *= 1 + .25 * M(c, 'b_ks_mad'); if (act) X(c, 'b_ks_mad'); } // 狂化
  if (o.mag && has(c, 'x_cr') && (on(m.st, 'stun') || on(m.st, 'slow'))) { k *= 1 + .3 * M(c, 'x_cr'); if (on(m.st, 'slow')) m.st.slow.t += 2; if (o.spell) CB(c, 'x_cr', `${m.n} 被控住了，魔法正中要害。`); } // 陣地
  if (has(c, 'x_br') && (m.trapped || on(m.st, 'slow')) && act) { k *= 1 + .3 * M(c, 'x_br'); c.atb = Math.min(1.2, c.atb + .15 * M(c, 'x_br')); a.brN = (a.brN || 0) + 1; if (a.brN % 10 === 1) CB(c, 'x_br', `${m.n} 被困住了，你越打越快。`); else X(c, 'x_br'); } // 困獸（紀錄每 10 下寫一次）
  if (on(a.st, 'shura')) k *= 1 + .05 * a.st.shura.n * M(c, 't_bab');      // 修羅道
  if (o.gsCast) k *= 1 + .3 * M(c, 'x_gs');                                   // 魔力格擋
  if (o.flood) k *= o.flood;                                                 // 魔力傾注
  if (o.mag && o.spell && on(a.st, 'mpow')) k *= 1.3;                       // 魔力增幅
  if (!o.mag && on(a.st, 'valor')) k *= 1.25;                               // 戰歌
  if (!o.mag && on(a.st, 'might')) k *= 1.15;                               // 戰意（迷宮燉肉／戰意咒文）
  if (on(mst(m), 'curse')) k *= 1.25;                                         // 死之烙印
  return k;
}
const madOn = (c, p) => has(c, 'b_ks_mad') && c.hp < (p || E.stats(c)).maxhp * .5;

// ---------------- 戰術清單 ----------------
function validAct(x) {
  if (typeof x !== 'string') return false;
  if (x === 'potion') return false; // 喝藥在生存設定
  if (AD.ACTS[x]) return true;
  const [t, k] = x.split(':');
  return (t === 'art' && !!ARTS[k]) || (t === 'spell' && !!SPELLS[k]);
}
function defTarget(c) {
  if (!c.mons.length) return null;
  if (has(c, 'r_prey')) return c.mons.reduce((b, m) => (m.hp < b.hp ? m : b), c.mons[0]);
  return c.mons[0];
}
const elOfAct = (x) => { const [t, k] = String(x).split(':'); return t === 'spell' && SPELLS[k] ? SPELLS[k].el : null; };
// 條件成立就回傳目標（沒有特定目標回 null），不成立回 false
function condTarget(c, p, g) {
  const a = c.arts, x = Number(g.x), hp = c.hp / p.maxhp * 100, mp = a.mp / Math.max(1, p.maxmp) * 100;
  const find = (f) => c.mons.find(f) || false;
  switch (g.c) {
    case 'always': return null;
    case 'hpLt': return hp < x ? null : false;
    case 'hpGt': return hp >= x ? null : false;
    case 'mpGt': return mp > x ? null : false;
    case 'mpLt': return mp < x ? null : false;
    case 'foes': return c.mons.length >= x ? null : false;
    case 'tgHpLt': return find((m) => m.hp / m.maxhp * 100 < x);
    case 'tgHpGt': return find((m) => m.hp / m.maxhp * 100 >= x);
    case 'tgCharge': return find((m) => !!m.ch);
    case 'tgInterrupt': return find((m) => m.ch && !m.ch.noInt);
    case 'tgNoInt': return find((m) => !!(m.ch && m.ch.noInt));
    case 'tgStrong': return find(isStrong);
    case 'tgNotTrash': return find((m) => isStrong(m) || m.ext || m.maxhp >= p.maxhp * .65);
    case 'tgWeak': { const el = g.x === 'act' ? elOfAct(g.a) : g.x; return el ? find((m) => weakOf(m).includes(el)) : false; }
    case 'tgStun': return find((m) => on(m.st, 'stun'));
    case 'tgDebuff': return find((m) => Object.entries(m.st || {}).some(([k, s]) => s && s.t > 0 && (STATUS[k]?.bad || k === 'marked')));
    case 'tgTag': return find((m) => tagsOf(m).includes(g.x));
    case 'afterArt': return a.la && a.la.t > 0 ? null : false;
    case 'afterCrit': return (a.lc || 0) > 0 ? null : false;
    case 'ready': return ready(c, p, g.x) ? null : false;
    case 'noBuff': return on(a.st, g.x) ? false : null;
    // 組隊：隊友（含同場真人）HP 低、怪物正在打隊友（回傳那隻怪）
    case 'allyHpLt': return (PA().alive(c).some((y) => y.hp / y.s.maxhp * 100 < x) || PA().CO().peers(c).some((y) => y.hp / E.stats(y).maxhp * 100 < x)) ? null : false;
    case 'allyHit': { const al = PA().alive(c); if (!al.length) return false; return find((m) => !m.ext && !!PA().topOf(c, m)); }
    // 護衛：委託人血低／怪正在衝他（escHit 後 cd 表示剛被打）
    case 'escHpLt': { const e = c.wd && c.wd.esc; return e && e.on && e.hp / e.max * 100 < x ? null : false; }
    case 'escHit': { const e = c.wd && c.wd.esc; return e && e.on && (e.cd > 0 || e.away) ? null : false; }
  }
  return false;
}
function artReady(c, k) {
  const A = ARTS[k], a = c.arts; if (!A) return false;
  if (a.cd[k] > 0) return false;
  if (A.node) return has(c, A.node) && !!(c.eq && c.eq.shield && c.eq.shield.slot === 'shield');
  return A.w === E.gw(c).t && (a.mastery[A.w] || 0) >= A.m;
}
function spellReady(c, p, k) {
  const S = SPELLS[k], a = c.arts;
  if (!S || !a.spells.includes(k) || a.cd[k] > 0) return false;
  if (a.cd._mgcd > 0) return false; // 施法後的短共用冷卻，避免瞬發連射／換咒洗版
  if (a.chant) return false; // 詠唱中（並行詠唱）不能再起第二個魔法
  if (has(c, 'c_ks_free')) return true;
  const mp = spMp(c, k);
  return a.mp >= mp && a.mp - mp >= p.maxmp * (a.res || 0) / 100;
}
function ready(c, p, k) { return ARTS[k] ? artReady(c, k) : spellReady(c, p, k); }
function usable(c, p, act, tg) {
  tg = tg || defTarget(c);
  switch (act) {
    case 'attack': return !!tg;
    case 'guard': return !on(c.arts.st, 'guard') && !on(c.arts.st, 'roar') && !has(c, 'b_ks_thirst');
    case 'potion': return c.potions > 0 && c.hp < p.maxhp && !(madOn(c, p) && c.hp >= p.maxhp * .25);
    case 'flee': return !madOn(c, p) && !c.arts.corner && !(c.loc && c.loc.f === 0) && !(c.lvGate && c.lvGate.fight) && !(c.mons || []).some((m) => m && m.noFlee);
    case 'taunt': return !!c.mons.length && !(c.arts.cd.taunt > 0) && (PA().alive(c).length > 0 || c.mons.some((m) => m.ext || m.co) || !!(c.wd && c.wd.esc && c.wd.esc.on));
  }
  const [t, k] = act.split(':');
  if (t === 'art') return !!tg && artReady(c, k);
  if (t === 'spell') {
    if (!spellReady(c, p, k)) return false;
    const S = SPELLS[k];
    if (S.t === 'heal') return c.hp < p.maxhp || PA().CO().peers(c).some((y) => y.hp < E.stats(y).maxhp * .85);
    if (S.t === 'buff') return !on(c.arts.st, S.buff[0]);
    if (S.t === 'shield') return !on(c.arts.st, 'shield');
    if (S.t === 'regen') return !on(c.arts.st, 'regen') && c.hp < p.maxhp;
    if (S.t === 'ench') return !on(c.arts.st, 'infuse') && !!c.mons.length;
    if (S.t === 'summon') return !on(c.arts.st, 'summon') && !!c.mons.length;
    if (S.t === 'debuff') return !!tg && Object.keys(S.st).some((x) => !on(mst(tg), x));
    return !!tg;
  }
  return false;
}
function actName(x) {
  if (AD.ACTS[x]) return AD.ACTS[x].n;
  const [t, k] = String(x).split(':');
  return t === 'art' ? (ARTS[k] ? ARTS[k].n : k) : (SPELLS[k] ? SPELLS[k].n : k);
}

// 輪到玩家
function playerAct(c, p) {
  const a = c.arts;
  const pin = takePin(c); // 就算本回合喝藥、手動插招或撤退，也不把機會延到再下一回合
  a.actK = 1;
  if (a.gr) { a.actK *= 1 + .15 * a.gr * M(c, 'g_grudge'); X(c, 'g_grudge'); a.gr = 0; }
  if (on(a.st, 'roar')) { a.actK *= a.st.roar.k || 1.4; if (--a.st.roar.n <= 0) delete a.st.roar; }
  if (a.feast) { a.actK *= 1.3; a.feast = 0; }
  try {
    // 戰吟：詠唱中照樣普攻，每一下讓詠唱 −1 秒
    if (a.chant && has(c, 's_ks_chant')) {
      const tg = defTarget(c);
      if (tg) doAct(c, p, 'attack', tg);
      if (a.chant && !has(c, 'c_parallel')) { a.chant.t -= M(c, 's_ks_chant'); X(c, 's_ks_chant'); if (a.chant.t <= 0) { const ch = a.chant; a.chant = null; chantDone(c, p, ch); } }
      return;
    }
    // 手動按的：優先
    if (a.q) {
      const q = a.q; a.q = null;
      if (usable(c, p, q, null)) { doAct(c, p, q, defTarget(c), pin); return; }
      log(c, 'sys', `（「${actName(q)}」現在用不了。）`);
    }
    // 生存設定：緊急灌藥多半已在挨打時喝掉；輪到你時再補一次（不佔戰術清單）
    if (tryAutoPot(c, p)) return;
    const runInstinct = () => {
      // Z7：護衛委託人血低時優先挑釁，把怪拉回自己身上
      const esc = c.wd && c.wd.esc;
      if (esc && esc.on && esc.hp < esc.max * .4 && usable(c, p, 'taunt', null)) {
        doAct(c, p, 'taunt', defTarget(c), pin); return true;
      }
      const wt = E.gw(c).t, b = profile(c, wt), target = defTarget(c);
      if (!b) return false;
      const options = { wt, favorite: b.favorite, breaths: b.breaths || 0,
        tags: tagsOf, weak: weakOf,
        sweepOK: (b.beats ?? 16) >= 8 * Math.max(1, c.mons.length - 1),
        ready: k => artReady(c, k), usable: (act, m) => usable(c, p, act, m), tele: teleOf, strong: isStrong,
      };
      const choice = wt === 'dagger' ? daggerInstinct.choose(c, p, target, pin, options)
        : weaponInstinct.choose(c, p, target, options);
      if (choice) { doAct(c, p, choice.a, choice.tg, pin); return true; }
      return false;
    };
    if (instinctOn(c)) { runInstinct(); return; }
    const n = Math.min(slots(c), a.gam.length);
    for (let i = 0; i < n; i++) {
      const g = a.gam[i]; if (!g || g.off) continue;
      const tg = condTarget(c, p, g);
      if (tg === false || !usable(c, p, g.a, tg)) continue;
      doAct(c, p, g.a, tg || defTarget(c), pin);
      return;
    }
    if (hybridOn(c) && runInstinct()) return;
    const tg = defTarget(c);
    if (tg) doAct(c, p, 'attack', tg);
  } finally { a.actK = 1; shura(c, p); }
}
function weaponAct(c, p, magic, action) {
  c.arts.shu = 1;
  if (!magic) return action();
  return Instant.run(c, () => { try { return action(); } finally { shura(c, p); } });
}
function doAct(c, p, act, tg, pin = null) {
  const a = c.arts;
  if (act !== 'flee' && a.corner) a.corner = 0; // 被堵住以後先出手一次，之後才會再找退路
  switch (act) {
    case 'attack': return weaponAct(c, p, E.gw(c).t === 'staff' || has(c, 's_ks_magic'), () => attack(c, p, tg));
    case 'guard':
      if (has(c, 'b_roar')) {
        const n = has(c, 'x_gb') ? 4 : 3, pct = Math.round(40 * M(c, 'b_roar'));
        a.st.roar = { t: 30, n, k: 1 + pct / 100 }; X(c, 'b_roar');
        if (has(c, 'x_gb')) CBt(c, 'x_gb', `你仰天怒吼——接下來 ${n} 次出手 +${pct}%。`, 20); else log(c, 'me', `你仰天怒吼！接下來 ${n} 次出手 +${pct}%。`);
      } else {
        a.st.guard = { t: guardT(c) };
        if (has(c, 'x_gb')) { const pct = Math.round(40 * M(c, 'x_gb')); a.st.roar = { t: 30, n: 2, k: 1 + pct / 100 }; CBt(c, 'x_gb', `你架起武器低吼一聲（防禦姿態＋怒吼：接下來 2 次出手 +${pct}%）。`, 20); }
        else log(c, 'me', '你擺出防禦姿態。');
      }
      if (has(c, 't_grc')) { a.st.fortc = { t: Math.round(6 * M(c, 't_grc') * 10) / 10 }; CBt(c, 't_grc', '腳下展開了術陣：怪物的腳步慢了下來，隊友受到的傷害 −30%。', 20); }
      return;
    case 'potion': return drinkPotion(c, p);
    case 'flee': return flee(c, p);
    case 'taunt': PA().taunt(c, 'me'); if (has(c, 'x_gr') && a.cd.taunt) a.cd.taunt /= 2; return;
  }
  const [t, k] = act.split(':');
  if (t === 'art') return weaponAct(c, p, E.gw(c).t === 'staff', () => { runArt(c, p, k, tg, pin); E.speedChase(c, p, tg); });
  if (t === 'spell') {
    if (E.gw(c).t === 'staff' && ['hit','aoe'].includes(SPELLS[k].t)) basicBeat(c, 'staff');
    return startSpell(c, p, k, tg);
  }
}
function basicBeat(c, wt) {
  const b = profile(c, wt);
  if (!b || wt === 'dagger' || (!instinctOn(c, wt) && !hybridOn(c, wt))) return;
  if (b.breaths > 0) b.breaths--;
  b.beats = Math.min(256, (b.beats ?? 16) + 1);
}
function attack(c, p, tg) {
  const a = c.arts, wt = E.gw(c).t;
  if (wt === 'dagger') {
    if (a.daggerBreaths > 0) a.daggerBreaths--;
    if (a.mastery.dagger >= ARTS.d_storm.m && (instinctOn(c, wt) || hybridOn(c, wt))) a.daggerSweepBeats = daggerInstinct.sweepBeats(a) + 1;
  } else basicBeat(c, wt);
  a.bc = (a.bc || 0) + 1;
  if (has(c, 'b_storm') && a.bc % 4 === 0 && c.mons.length > 1) {
    log(c, 'me hit', '你像暴風一樣把周圍掃了一圈！'); X(c, 'b_storm');
    for (const m of [...c.mons]) strike(c, p, m, M(c, 'b_storm'), '的暴風掃中目標', true, { basic: 1 });
  } else if (has(c, 'r_ks_volley') && c.mons.length > 1) {
    const L = [...c.mons]; // 箭雨：每隻 ×0.5，成長照一下普攻分
    X(c, 'r_ks_volley');
    for (const m of L) strike(c, p, m, .5 * M(c, 'r_ks_volley'), '的連擊掃過', true, { basic: 1, gk: 1 / L.length });
  } else E.basicAttack(c, p, tg);
  if (has(c, 'b_cleave') && rnd() < .3 * M(c, 'b_cleave')) {
    const s = c.mons.find((m) => m !== tg);
    if (s) { X(c, 'b_cleave'); strike(c, p, s, .5, '的豪砍波及到', true, { basic: 1, gk: .5 }); }
  }
  if (has(c, 's_rune') && a.spells[0] && rnd() < .2 * M(c, 's_rune')) {
    const S = SPELLS[a.spells[0]], t2 = c.mons.includes(tg) ? tg : defTarget(c);
    if (S.el && t2) { X(c, 's_rune'); strike(c, p, t2, .6, `劍上浮現${ELEM[S.el]}之符文，追擊`, false, { mag: 1, el: S.el }); }
  }
  // 雙重詠唱：施放屬性魔法後的下一次普攻追擊；每普攻 3 次，下一個魔法不花精神力
  if (has(c, 'x_sc')) {
    const t2 = c.mons.includes(tg) ? tg : defTarget(c);
    if (a.scF && t2) { const el = a.scF; a.scF = 0; CBt(c, 'x_sc', `${ELEM[el]}的餘韻跟著劍追了上去。`, 20); strike(c, p, t2, .6 * M(c, 'x_sc'), `劍後的${ELEM[el]}追擊`, false, { mag: 1, el, noGain: 1, noAct: 1 }); }
    a.scN = (a.scN || 0) + 1; if (a.scN >= 3) { a.scN = 0; a.scFree = 1; }
  }
  if (has(c, 's_quick') && a.qb < 2.4 * M(c, 's_quick')) { a.qb = Math.min(2.4 * M(c, 's_quick'), (a.qb || 0) + .6 * M(c, 's_quick')); X(c, 's_quick'); }
  E.speedChase(c, p, tg);
  addMastery(c, p);
}
function drinkPotion(c, p) {
  const before = c.hp;
  let h = E.potHeal(p);
  c.hp = Math.min(p.maxhp, c.hp + h); c.potions--; X(c, 'r_herb', 20);
  cnt(c, 'pot');
  const k = c.potions > 0 ? `還剩 ${c.potions} 瓶` : '這是最後一瓶';
  const lead = ['你拔開瓶塞一口灌下回復藥，傷口慢慢合了起來', '你退開半步，仰頭喝乾一瓶回復藥', '苦澀的藥水滑進喉嚨，身體輕了一點'][((c.cnt && c.cnt.pot) || 0) % 3]; // 用計數輪替，不動亂數
  log(c, 'me', `${lead}（+${Math.round(c.hp - before)} HP，${k}）。`);
  E.afterPotion(c);
  H.run('potion', c);
}
// 生存設定：HP 低於門檻立刻喝（不用等行動條，挨打／流血當下就灌）
function tryAutoPot(c, p) {
  if (c.hp <= 0 || c.loc && c.loc.town || c.state === 'travel') return false;
  const pa = c.tactic && c.tactic.potAt != null ? c.tactic.potAt : 45;
  if (pa <= 0 || c.hp >= p.maxhp * pa / 100) return false;
  if (!usable(c, p, 'potion', null)) return false;
  const a = c.arts; if (a.cd && a.cd._apot > 0) return false;
  drinkPotion(c, p);
  a.cd = a.cd || {}; a.cd._apot = 1; // 1 秒內不連灌，避免同一下被打兩次灌兩瓶
  return true;
}
function flee(c, p) {
  if ((c.loc && c.loc.f === 0) || (c.lvGate && c.lvGate.fight) || (c.mons || []).some((m) => m && m.noFlee)) return;
  const t = E.areaHere(c).t || '';
  const kite = has(c, 'r_kite') && rnd() < M(c, 'r_kite'); if (kite) X(c, 'r_kite');
  const ok = kite || rnd() < clamp(.45 + ({ spring: .4, '': .3, mist: .2 }[t] ?? .1) + (p.spd - Math.max(...c.mons.map((m) => m.spd), 0)) / 120, .2, .95);
  if (ok) {
    log(c, 'sys', c.potions > 0 ? '你甩開怪物，退到安全的角落休息。' : 'HP 太低又沒有藥水，你甩開怪物，退到安全的角落休息。');
    c.mons = []; c.state = 'rest'; c.atb = 0; c.arts.chant = null;
    if (BO().inHall(c) || require('./raidboss').inRaid(c)) BO().retreat(c); // 大廳／深層巢撤退
  } else { log(c, 'danger', '你想撤退，但被怪物擋住了去路！'); c.arts.corner = 1; } // 下一個動作先打回去（不然沒藥時會一直撤、一直被打）
}

// ---------------- 武技 ----------------
function addMastery(c, p, n = 1) {
  const a = c.arts, t = E.gw(c).t, order = AD.ART_ORDER[t]; if (!order) return;
  const before = a.mastery[t] || 0, after = before + n * (1 + (p.masteryK || 0));
  a.mastery[t] = after;
  for (const k of order) if (before < ARTS[k].m && after >= ARTS[k].m) unlockArt(c, k);
}
function unlockArt(c, k) {
  const A = ARTS[k];
  log(c, 'feat', `✦ 武技熟練：你學會了【${A.n}】——${A.d}`);
  refreshPreset(c);
}
function runArt(c, p, k, tg, pin = takePin(c)) {
  const A = ARTS[k], session = c.sess;
  c.arts.cd[k] = Math.max(1, A.cd * (1 - (p.cdr || 0)));
  if (c.arts.venge > 0) { c.arts.vgo = Math.round(c.arts.venge); c.arts.venge = 0; } // 復仇：這招的第一下帶上累積的傷害
  log(c, 'me art', `【${A.n}】！`);
  if (A.node) X(c, A.node);
  (AFX[k] || genArt)(c, p, tg || defTarget(c), k, pin);
  if (session) {
    const uses = session.artUses || (session.artUses = {});
    uses[k] = (uses[k] || 0) + 1; // 消耗行動、實際施展才算；多段只算一次，並非命中數
  }
  if (A.w === 'dagger' && (instinctOn(c) || hybridOn(c))) {
    c.arts.daggerBreaths = 2;
    if (k === 'd_storm') c.arts.daggerSweepBeats = 0;
  } else if (A.w !== 'any' && (instinctOn(c) || hybridOn(c))) {
    const b = profile(c); b.breaths = 2;
    if (A.g?.all || ['s_whirl','h_quake','p_sweep','p_impale','t_burst','o_rain','o_pierce','f_flurry'].includes(k)) b.beats = 0;
  }
  c.arts.vgo = 0;
  c.arts.la = { k, t: COMBO_T }; // 接招：下一招 8 秒內算「接在這招之後」
  addMastery(c, p);
}
// 修羅：HP 30% 以下，普攻和武技之後多砍一下
function shura(c, p) {
  const a = c.arts; if (!a.shu) return; a.shu = 0;
  if (!has(c, 'b_cap') || c.hp >= p.maxhp * .3 || c.state !== 'hunt') return;
  const t = defTarget(c); if (t) { X(c, 'b_cap'); strike(c, p, t, .6 * M(c, 'b_cap'), '殺紅了眼，又補一刀', false, { gk: .5, noAct: 1 }); }
}
const guardT = (c) => GUARD_T + (has(c, 'g_cover') && !PA().alive(c).length ? 1.5 * M(c, 'g_cover') : 0);
const others = (c, tg) => c.mons.filter((m) => m !== tg);
// S3：第 6–15 招的通用效果（資料在 artsmore.js 的 g）
const COMBO_T = 8;
function artCond(c, p, tg, w) {
  const a = c.arts, S = tg ? mst(tg) : {};
  if (w.startsWith('after:')) return !!(a.la && a.la.t > 0 && a.la.k === w.slice(6));
  switch (w) {
    case 'afterCrit': return (a.lc || 0) > 0;
    case 'afterInt': return (a.li || 0) > 0;
    case 'stun': case 'bleed': case 'sunder': case 'slow': return on(S, w);
    case 'lowT': return !!tg && tg.hp < tg.maxhp * .3;
    case 'blur': return on(a.st, 'blur');
    case 'many': return c.mons.filter((m) => m.hp > 0).length >= 3;
    case 'one': return c.mons.filter((m) => m.hp > 0).length === 1;
  }
  return false;
}
function genArt(c, p, tg, k) {
  const A = ARTS[k], g = A.g || {}, a = c.arts;
  let mul = g.k || 0, hit = false;
  for (const b of g.bonus || []) if (artCond(c, p, tg, b.if)) { mul *= b.x; hit = true; }
  if (hit && g.bonus) log(c, 'me', '——接上了！');
  const o = { art: 1, int: g.int ? 1 : 0, st: g.st || null, pen: g.pen || 0, crit: g.crit || 0, autoCrit: !!(g.autoCrit && hit) };
  if (mul > 0) {
    const n = g.hits || 1, gk = 1 / n, verb = g.verb || '出手';
    if (g.all) { for (const m of [...c.mons]) strike(c, p, m, mul, verb, true, o); }
    else for (let i = 0; i < n && c.mons.length; i++) {
      const t = g.rand ? c.mons[Math.floor(rnd() * c.mons.length)] : c.mons.includes(tg) ? tg : defTarget(c);
      if (!t) break;
      strike(c, p, t, mul, verb, false, { ...o, single: g.rand ? 0 : 1, gk });
    }
  }
  if (g.allSt) for (const m of [...c.mons]) for (const [x, [ch, secs]] of Object.entries(g.allSt)) if (rnd() < ch) applyM(c, p, m, x, secs);
  const f = g.self; if (!f) return;
  const say = [];
  if (f.shield) { const v = p.maxhp * f.shield, cur = on(a.st, 'shield') ? a.st.shield.v : 0; a.st.shield = { t: 20, v: Math.max(cur, v) }; say.push(`護盾 ${Math.round(v)}`); }
  if (f.heal) { c.hp = Math.min(p.maxhp, c.hp + p.maxhp * f.heal); say.push(`HP +${Math.round(p.maxhp * f.heal)}`); }
  if (f.mp) { a.mp = Math.min(p.maxmp, a.mp + p.maxmp * f.mp); say.push(`精神力 +${Math.round(p.maxmp * f.mp)}`); }
  if (f.atb) c.atb = Math.min(1.2, (c.atb || 0) + f.atb);
  if (f.buff) { a.st[f.buff.k] = { t: f.buff.t }; say.push(`${(AD.STATUS[f.buff.k] || {}).n || f.buff.k} ${f.buff.t} 秒`); }
  if (say.length) log(c, 'me', `${A.n}：${say.join('，')}。`);
}
// 每招的效果
const AFX = {
  d_twin: (c, p, tg) => { for (let i = 0; i < 4; i++) { const t = c.mons.includes(tg) ? tg : defTarget(c); if (!t) break; strike(c, p, t, .4, '連刺', false, { art: 1, single: 1, gk: 1 / 4 }); } },
  d_pin: (c, p, tg) => {
    const pin = {}, before = tg?.st?.stun;
    const hit = strike(c, p, tg, .6, '刺進牠的影子', false, { art: 1, single: 1, int: 1, pin, st: { stun: [1, 2.5] } });
    if (hit > 0 && c.mons.includes(tg) && on(tg.st, 'stun') && (pin.interrupted || tg.st.stun !== before))
      pins.set(c, { ...pin, tg, stun: tg.st.stun, sess: c.sess, loc: c.loc, rise: tg.rise });
  },
  d_back: (c, p, tg, k, pin) => {
    const s = on(tg.st, 'stun');
    const hit = strike(c, p, tg, s ? 2.1 : 1.4, s ? '繞到背後一刀刺進要害' : '繞到背後一刀', false, { art: 1, single: 1, autoCrit: s });
    if (s && hit > 0 && pin?.interrupted && pin.tg === tg && c.sess && pin.sess === c.sess)
      c.sess.artsMoment = `影縫打斷了${tg.n}的${pin.move ? `「${pin.move}」` : '蓄力'}，下一次出手趁牠暈眩時接上背刺。`;
  },
  d_rend: (c, p, tg) => strike(c, p, tg, .6, '劃開一道深深的傷口', false, { art: 1, single: 1, st: { bleed: [1, 8] } }),
  d_blur: (c) => { c.arts.st.blur = { t: 8 }; log(c, 'me', '你的身影晃成了好幾個（迴避 +35%，8 秒）。'); },
  s_iron: (c, p, tg) => strike(c, p, tg, 1.8, '一劍斬下', false, { art: 1, single: 1, pen: .5, st: tagsOf(tg).includes('armored') ? { sunder: [1, 8] } : null }),
  s_whirl: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .85, '的迴斬掃中', true, { art: 1 }); },
  s_stance: (c) => { c.arts.st.stance = { t: 8 }; log(c, 'me', '你壓低劍尖擺好架式，等著對方出手。'); },
  s_pommel: (c, p, tg) => strike(c, p, tg, .5, '用劍柄敲下去', false, { art: 1, single: 1, int: 1, st: { stun: [1, 1.5] } }),
  s_cross: (c, p, tg) => { for (let i = 0; i < 2; i++) { const t = c.mons.includes(tg) ? tg : defTarget(c); if (!t) break; strike(c, p, t, 1.1, i ? '再一刀交叉斬下' : '斜斬', false, { art: 1, single: 1, crit: .25, gk: .5 }); } },
  h_quake: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .6, '震裂的地面打中', true, { art: 1, int: 1, st: { stun: [1, 1.5] } }); },
  h_charge: (c, p, tg) => { strike(c, p, tg, 2.8, '把全身的力氣壓進這一斬', false, { art: 1, single: 1 }); c.atb -= .5; },
  h_sunder: (c, p, tg) => strike(c, p, tg, 1, '朝甲殼的接縫砸下', false, { art: 1, single: 1, st: { sunder: [1, 10] } }),
  h_wall: (c) => { c.arts.st.wall = { t: 6 }; log(c, 'me', '你把武器橫在身前，像一面牆（受到的傷害 −50%，6 秒）。'); },
  h_crush: (c, p, tg) => { let k = 1.5; if (on(tg.st, 'stun')) k *= 1.6; if (tg.hp / tg.maxhp < .3) k *= 1.6; strike(c, p, tg, k, '高高舉起武器砸碎', false, { art: 1, single: 1 }); },
  p_lunge: (c, p, tg) => strike(c, p, tg, 1.6, '往前突刺', false, { art: 1, single: 1, int: 1 }),
  p_sweep: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .7, '的槍桿橫掃到', true, { art: 1, st: { slow: [1, 5] } }); },
  p_brace: (c) => { c.arts.st.brace = { t: 8 }; log(c, 'me', '你把槍尾抵住地面，槍尖對著前方（槍陣，8 秒）。'); },
  p_impale: (c, p, tg) => { for (const m of [tg, ...others(c, tg)].slice(0, 2)) strike(c, p, m, 1.2, '一槍貫穿', true, { art: 1, st: { bleed: [1, 6] } }); },
  p_star: (c, p) => { for (let i = 0; i < 5 && c.mons.length; i++) strike(c, p, c.mons[Math.floor(rnd() * c.mons.length)], .45, '的槍尖像流星一樣落下', false, { art: 1, gk: .25 }); },
  // 法杖（R1）：staffHit 讓這些招式用魔法攻擊力、成長給魔力
  t_bolt: (c, p, tg) => strike(c, p, tg, 1.5, '的魔力箭射中', false, { art: 1, single: 1, int: 1 }),
  t_burst: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .7, '杖尖炸開的魔力打中', true, { art: 1 }); },
  t_focus: (c, p) => { const a = c.arts, before = a.mp; a.mp = Math.min(p.maxmp, a.mp + p.maxmp * .25); log(c, 'me', `你閉上眼睛調息（精神力 +${Math.round(a.mp - before)}）。`); },
  t_ward: (c, p) => { c.arts.st.shield = { t: 10, v: p.maxhp * .25 }; log(c, 'me', `杖尖畫了一個圈，一層淡淡的護壁張開了（可以擋 ${Math.round(p.maxhp * .25)} 點傷害）。`); },
  t_nova: (c, p) => { for (let i = 0; i < 6 && c.mons.length; i++) strike(c, p, c.mons[Math.floor(rnd() * c.mons.length)], .4, '的星屑落下，打中', false, { art: 1, gk: .2 }); },
  // 弓
  o_shot: (c, p, tg) => strike(c, p, tg, 1.5, '仔細瞄準後一箭射中', false, { art: 1, single: 1, int: 1 }),
  o_rain: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .65, '的箭雨打中', true, { art: 1 }); },
  o_mark: (c, p, tg) => { strike(c, p, tg, .8, '在牠身上釘下一支記號箭', false, { art: 1, single: 1 }); if (c.mons.includes(tg) && tg.hp > 0) { tg.st = tg.st || {}; tg.st.marked = { t: 8 }; log(c, 'me', `${tg.n} 被標記了（8 秒內打牠暴擊率 +25%）。`); } },
  o_cover: (c) => { c.arts.st.blur = { t: 8 }; log(c, 'me', '你退到掩體後面（迴避 +35%，8 秒）。'); },
  o_pierce: (c, p, tg) => { for (const m of [tg, ...others(c, tg)].slice(0, 2)) strike(c, p, m, 1.15, '的貫穿箭穿過', true, { art: 1, st: { bleed: [1, 5] } }); },
  // 拳
  f_jab: (c, p, tg) => strike(c, p, tg, 1.5, '直拳打中', false, { art: 1, single: 1, int: 1 }),
  f_flurry: (c, p) => { for (const m of [...c.mons]) strike(c, p, m, .6, '的亂拳打中', true, { art: 1 }); },
  f_guard: (c) => { c.arts.st.wall = { t: 8 }; log(c, 'me', '你雙臂護在身前（受到的傷害 −50%，8 秒）。'); },
  f_kick: (c, p, tg) => strike(c, p, tg, 1.1, '迴旋踢踢中', false, { art: 1, single: 1, int: 1, st: { stun: [1, 1.5] } }),
  f_burst: (c, p, tg) => { const k = on(tg.st, 'stun') ? 3.3 : 2.2; strike(c, p, tg, k, '把力氣壓進爆拳', false, { art: 1, single: 1 }); },
  g_bash: (c, p, tg) => strike(c, p, tg, .6, '用盾牌猛撞', false, { art: 1, single: 1, int: 1, st: { stun: [1, 2 * Math.max(.4, M(c, 'g_bash'))] } }),
};

// ---------------- 魔法 ----------------
function startSpell(c, p, k, tg) {
  const S = SPELLS[k], a = c.arts;
  let t = S.ch * (1 - .25 * M(c, 'c_short')) * spCut(c, k), ultra = false;
  if (t > 0 && E.offSub(c) === 'tome') t *= .88; // 魔導書副手：詠唱時間 −12%
  if (t > 0 && p.castSpd > 0) t *= 1 - Math.min(.5, p.castSpd); // 裝備／種族：詠唱加速
  if (S.ch > 0) X(c, 'c_short');
  if (t > 0 && t <= 2 * M(c, 'c_ultra')) { t = 0; ultra = true; X(c, 'c_ultra'); }  // 超短文
  if (t > 0 && on(a.st, 'holy')) t = 0;                                              // 聖戰：魔法瞬發
  a.gsc = 0; a.sil = 0;
  if (on(a.st, 'silent') && has(c, 'x_ac') && S.t !== 'heal') { t = 0; delete a.st.silent; a.sil = 1; CB(c, 'x_ac', '你從死角無聲地完成了詠唱——'); } // 無聲詠唱
  else if (t > 0 && on(a.st, 'qcast')) { t = 0; delete a.st.qcast; a.gsc = 1; CB(c, 'x_gs', '擋下的那股力道還在手上——魔法瞬間成形！'); } // 魔力格擋
  if (t > 0 && a.qb) { t = Math.max(.5, t - a.qb); a.qb = 0; }
  if (t > 0 && has(c, 'x_bc')) { const n = Math.floor(clamp(1 - c.hp / p.maxhp, 0, 1) * 10); if (n) { t *= 1 - .06 * n * M(c, 'x_bc'); CBt(c, 'x_bc', `傷越重，咒文唸得越快（詠唱 −${Math.round(6 * n * M(c, 'x_bc'))}%）。`, 30); } } // 狂詠
  if (t <= 0) {
    log(c, 'me spell', `「${S.chant}」`);
    return Instant.run(c, () => {
      resolveCast(c, p, k, tg, false, ultra);
      if (has(c, 's_double') && c.mons.length && a.md <= 0 && rnd() < M(c, 's_double')) { X(c, 's_double'); E.basicAttack(c, p, defTarget(c), {}); }
    });
  }
  if (S.t === 'hit' || S.t === 'aoe') t = Math.max(t, Instant.REACTION_SECONDS);
  if (has(c, 'x_cg')) a.st.guard = { t: t + 1 }; // 聖壁：詠唱中擺著防禦姿態
  a.chant = { k, t, total: t, elapsed: 0, tg: tg ? tg.id : null, cg: has(c, 'x_cg') ? 1 : 0 };
  log(c, 'me spell', `你開始詠唱「${S.n}」：「${S.chant}」`);
}
// 詠唱完成（聖壁：完成時回血）
function chantDone(c, p, ch) {
  const type = SPELLS[ch.k].t;
  if ((type === 'hit' || type === 'aoe') && (ch.elapsed ?? ch.total) < Instant.REACTION_SECONDS) {
    ch.t = Instant.REACTION_SECONDS - (ch.elapsed ?? ch.total); c.arts.chant = ch; return;
  }
  resolveCast(c, p, ch.k, c.mons.find((m) => m.id === ch.tg) || defTarget(c));
  if (ch.cg && has(c, 'x_cg') && c.hp > 0) { const h = p.maxhp * .05 * M(c, 'x_cg'); c.hp = Math.min(p.maxhp, c.hp + h); CBt(c, 'x_cg', `詠唱完成，光包住了你（+${Math.round(h)} HP）。`, 20); }
}
function cast(c, p, k, tg, free, ultra) {
  return Instant.run(c, () => resolveCast(c, p, k, tg, free, ultra));
}
function resolveCast(c, p, k, tg, free, ultra) {
  const S = SPELLS[k], a = c.arts;
  if ((S.t === 'hit' || S.t === 'aoe' || S.t === 'debuff') && !c.mons.length) { log(c, 'sys', `「${S.n}」沒有目標，魔力散掉了。`); return; }
  const endless = has(c, 'c_ks_free');
  let flood = 0;
  let scFree = false;
  const paid = (!free && !endless && !(a.scFree && has(c, 'x_sc'))) ? spMp(c, k) : 0;
  if (!free && endless) { a.cd[k] = Math.min(36, Math.max(4, (S.ch * 3 + Math.min(30, spMp(c, k)) * .5) / M(c, 'c_ks_free') * (1 - (p.cdr || 0)))); X(c, 'c_ks_free'); }   // 無盡詠唱：不花精神力，改冷卻（最終封頂 36 秒防高階破百秒）
  else if (!free && a.scFree && has(c, 'x_sc')) { a.scFree = 0; scFree = true; CBt(c, 'x_sc', `劍招的節奏帶著咒文——「${S.n}」不花精神力。`, 20); }
  else if (!free) {
    a.mp -= paid; X(c, 'c_well');
    if (has(c, 'c_ks_flood') && (S.t === 'hit' || S.t === 'aoe')) {    // 魔力傾注：保留量以上全部灌進去
      const extra = Math.max(0, a.mp - p.maxmp * (a.res || 0) / 100) / 2;
      if (extra >= 1) { a.mp -= extra; X(c, 'c_ks_flood'); flood = Math.min(1 + M(c, 'c_ks_flood'), Math.sqrt((paid + extra) / Math.max(1, paid))); log(c, 'me spell', `你把 ${Math.round(extra)} 點精神力全部灌進「${S.n}」（威力 ×${flood.toFixed(2)}）。`); }
    }
  }
  if (!free) {
    // 單咒冷卻＋短共用冷卻（無盡詠唱已寫入單咒 CD）
    if (!endless) a.cd[k] = Math.max(a.cd[k] || 0, Math.max(1, spCd(c, k) * (1 - (p.cdr || 0))));
    a.cd._mgcd = Math.max(a.cd._mgcd || 0, SP_GCD);
  }
  cnt(c, 'cast');
  if (!free) { spGain(c, k, 1 + Math.floor(S.ch / 2)); H.run('spellCast', c); }
  const pk = spK(c, k), ck = (S.t === 'hit' || S.t === 'aoe') ? spChantK(S.ch) : 1;
  // 施法會成長魔力（一次施法算一次；長詠唱略多但有頂，魔力高了會收斂）
  const ref = tg && c.mons.includes(tg) ? tg : c.mons[0];
  E.gain(c, 'mag', castMagGain(c, S.ch), ref ? gRatio(ref, p) : .6);
  const o = { mag: 1, el: S.el, spell: 1, spellMp: paid || spMp(c, k), int: S.int, st: S.st, drain: S.drain, ultra, flood, gsCast: !free && a.gsc, silent: !free && a.sil };
  if (!free) { a.gsc = 0; a.sil = 0; }
  switch (S.t) {
    case 'hit': {
      const t = tg && c.mons.includes(tg) ? tg : defTarget(c);
      strike(c, p, t, pk * S.k * ck * (k === 'blade' && tagsOf(t).includes('flying') ? 2 : 1), `的「${S.n}」打中`, false, o);
      break;
    }
    case 'aoe': for (const m of [...c.mons]) strike(c, p, m, pk * S.k * ck, `的「${S.n}」波及`, true, o); break;
    case 'heal': {
      const hk = 1 + (p.healPow || 0);
      const before = c.hp; c.hp = Math.min(p.maxhp, c.hp + p.maxhp * S.k * pk * hk);
      for (const x of ['bleed', 'burn', 'poison']) delete a.st[x];
      const peers = PA().CO().peers(c), healed = [];
      for (const y of peers) {
        const yp = E.stats(y);
        if (y.hp < yp.maxhp) {
          const yb = y.hp; y.hp = Math.min(yp.maxhp, y.hp + yp.maxhp * S.k * pk * hk * .55);
          if (y.arts && y.arts.st) for (const x of ['bleed', 'burn', 'poison']) delete y.arts.st[x];
          healed.push(y.name);
          log(y, 'ally heal', `${c.name} 的「${S.n}」餘光也照到了你（+${Math.round(y.hp - yb)} HP）。`);
        }
      }
      log(c, 'me heal', `「${S.n}」包住了你（+${Math.round(c.hp - before)} HP${healed.length ? `，並順帶治癒 ${healed.join('、')}` : ''}）。`);
      break;
    }
    case 'buff': a.st[S.buff[0]] = { t: S.buff[1] }; log(c, 'me', `「${S.n}」：${S.d}`); break;
    case 'shield': a.st.shield = { t: 20, v: p.maxhp * S.k * pk }; if (S.regen) a.st.regen = { t: 20, v: S.regen }; log(c, 'me', `「${S.n}」：光之結界張開了（可以擋 ${Math.round(p.maxhp * S.k)} 點傷害）。`); break;
    case 'regen': a.st.regen = { t: S.dur, v: S.k }; log(c, 'me heal', `「${S.n}」：溫暖的光留在傷口上。`); break;
    case 'ench': a.st.infuse = { t: 30, v: S.el, n: S.k }; log(c, 'me', `「${S.n}」：武器纏上了${ELEM[S.el]}。`); break;
    case 'debuff': {
      const t = tg && c.mons.includes(tg) ? tg : defTarget(c);
      for (const [x, [ch, secs]] of Object.entries(S.st)) if (rnd() < ch) applyM(c, p, t, x, secs);
      log(c, 'me spell', `「${S.n}」纏上了 ${t.n}。`);
      break;
    }
    case 'summon': {
      const U = S.sum;
      a.st.summon = { t: U.t, k, kind: U.kind, n: U.n, el: S.el, v: S.k * pk, cd: 1, hp: U.kind === 'tank' ? p.maxhp * S.k * pk : 0, drain: U.drain || 0 };
      log(c, 'me spell', `${U.n}回應了你的呼喚。`);
      break;
    }
  }
  if (S.el && S.t !== 'heal' && has(c, 's_infuse')) a.st.infuse = { t: 30, v: S.el, n: Math.max(1, Math.round(3 * M(c, 's_infuse'))) + (has(c, 's_arc') ? Math.max(1, Math.round(2 * M(c, 's_arc'))) : 0) };
  if (S.el && S.t !== 'heal' && has(c, 'x_sc') && !free) a.scF = S.el;
  if (S.ch >= 2 && (S.t === 'hit' || S.t === 'aoe') && has(c, 'c_cap') && c.mons.length) { a.st.circle = { t: Math.round(6 * M(c, 'c_cap') * 10) / 10, v: S.el }; X(c, 'c_cap'); log(c, 'me spell', '魔法的殘響在地上留下了法陣。'); }
  if (free) return;
  if (!endless && !scFree) mindCheck(c, p);
  if (has(c, 'c_chain') && a.md <= 0 && rnd() < .25 * M(c, 'c_chain') && (c.mons.length || S.t === 'heal')) {
    X(c, 'c_chain');
    log(c, 'me spell', '魔力在體內迴響——連鎖詠唱！');
    cast(c, p, k, defTarget(c), true);
  }
  if ((S.t === 'hit' || S.t === 'aoe') && E.PAS(c, 'echo') && a.md <= 0 && c.mons.length && rnd() < (E.PASe(c, 'echo2') ? .35 : .22)) {
    const t2 = defTarget(c);
    if (t2) strike(c, p, t2, E.PASe(c, 'echo2') ? .65 : .45, '的魔導殘響追擊', false, { mag: 1, el: S.el, noGain: 1, noAct: 1 });
  }
  if (E.SOUL(c, 'voidgaze') && rnd() < .20) a.mp = Math.min(p.maxmp, (a.mp || 0) + p.maxmp * .05);
}
// 精神力見底（施放後剩不到 10%）：Mind Down
function mindCheck(c, p) {
  const a = c.arts;
  a.mp = Math.max(0, a.mp);
  if (a.mp > p.maxmp * .1) return;
  cnt(c, 'md');
  if (has(c, 's_burn') && rnd() < M(c, 's_burn')) {
    X(c, 's_burn');
    c.hp = Math.max(1, c.hp - p.maxhp * .2);
    log(c, 'danger', '精神力見底了——你燒掉自己的體力撐住意識（−20% HP）。');
    return;
  }
  a.md = AD.MIND_DOWN; a.chant = null;
  log(c, 'danger', `Mind Down！精神力見底，你眼前一黑倒在地上……（${AD.MIND_DOWN} 秒什麼都不能做）`);
}

// ---------------- 怪物出手 ----------------
function monAct(c, m, p) {
  const T = teleOf(m);
  let rel = null;
  m.acted = 1;
  if (m.ch) { rel = { ...m.ch, warned: !m.ch.noInt && m.ch.atAge != null && m.age - m.ch.atAge >= Instant.REACTION_SECONDS }; m.ch = null; }
  else if (T) {
    m.acts = (m.acts || 0) + 1;
    if (m.acts >= T.every) {
      m.acts = 0; m.ch = { ...T, atAge: m.age || 0 };
      if (has(c, 'r_scout')) { m.atb -= .3 * M(c, 'r_scout'); X(c, 'r_scout'); }
      for (const x of PA().aoeOf(c, m)) log(x, 'danger tele', `${m.n} ${T.cast ? '開始詠唱' : '開始'}「${T.n}」……（蓄力中${T.aoe ? '・全隊' : T.tg === 'weak' ? '・瞄準最虛弱的人' : ''}）`);
      return;
    }
  }
  if (zerk(m) && !m.zerk) { m.zerk = 1; log(c, 'danger', `${m.n} 受了重傷，狂暴了！（攻擊 ×1.4、動作變快）`); }
  // 組隊：範圍攻擊打全隊；其他照仇恨挑目標（沒有隊友時一定打玩家，而且不吃亂數，跟單人完全一樣）
  if (rel && rel.aoe) {
    for (const x of PA().aoeOf(c, m)) { hitPlayer(x, m, x === c ? p : E.stats(x), rel); if (x.state === 'hunt' && !x.loc.town) PA().hitAllies(x, m, rel); } // 真人組隊：同場每個人
    return;
  }
  if (H.api.escHit && H.api.escHit(c, m, rel)) return; // 護衛委託：怪物改打委託人
  const tg = PA().target(c, m, rel);
  if (m._tgC) { const o = m._tgC; m._tgC = null; if (o !== c) { c = o; p = E.stats(c); } } // 真人組隊：怪物轉向別的玩家
  // 掩護：要打殘血的隊友時，你衝過去替他挨
  if (tg && has(c, 'g_cover') && tg.hp < tg.s.maxhp * .5 * M(c, 'g_cover') && c.hp > p.maxhp * .25 && !on(c.arts.st, 'stun') && !(c.arts.md > 0)) {
    log(c, 'me', `你衝到 ${tg.n} 前面，替他擋下 ${m.n} 的${rel ? `「${rel.n}」` : '攻擊'}！`);
    PA().addThreat(c, m, 'me', 20); X(c, 'g_cover');
    hitPlayer(c, m, p, rel); return;
  }
  if (tg) {
    const h0 = tg.hp;
    PA().hitAlly(c, m, tg, rel);
    if (on(c.arts.st, 'fortc') && tg.hp > 0 && tg.hp < h0) tg.hp = Math.min(tg.s.maxhp, tg.hp + (h0 - tg.hp) * .3); // 要塞術陣：隊友受到的傷害 −30%
    return;
  }
  // 真人組隊掩護：當同場真人隊友殘血被攻擊時，學了「掩護」的盾衛衝上前替真人擋刀
  if (m.co) {
    const cov = PA().CO().peers(c).find((y) => {
      if (!has(y, 'g_cover') || !y.arts || on(y.arts.st, 'stun') || (y.arts.md || 0) > 0) return false;
      const yp = E.stats(y);
      return c.hp < p.maxhp * .5 * M(y, 'g_cover') && y.hp > yp.maxhp * .25;
    });
    if (cov) {
      const cp = E.stats(cov);
      log(cov, 'me', `你衝到 ${c.name} 前面，擋下 ${m.n} 的${rel ? `「${rel.n}」` : '攻擊'}！`);
      log(c, 'ally', `${cov.name} 衝到你面前，擋下 ${m.n} 的${rel ? `「${rel.n}」` : '攻擊'}！`);
      PA().addThreat(cov, m, 'me', 20); X(cov, 'g_cover');
      hitPlayer(cov, m, cp, rel); return;
    }
  }
  hitPlayer(c, m, p, rel);
}
// 怪物的一下打在玩家身上（rel：蓄力的那一下；樓層主也用這個）
// o.segs／o.si：多段連擊（總傷拆成 N 段再各自結算；硬殼／魔力盾每段獨立，瞬發九成額度整段共用）
function hitPlayer(c, m, p, rel, o) {
  o = o || {};
  if (!o.segs) {
    const n = D.monHitSegs(m, (c.loc && c.loc.f) || 1, rel);
    if (n > 1) {
      // 同一下的亂數／暴擊／瞬發／硬殼額度只 roll 一次，再均分到各段（避免每段滿傷 ×N）
      const swing = {
        roll: .85 + rnd() * .3,
        crit: !rel && rnd() < .05,
        magBudget: (rel && rel.mag && !m.ext && !rel.warned) ? { left: Math.floor(p.maxhp * .9) } : null,
        shellLeft: null, // 第一段落到硬殼時依段數灌入共用桶
      };
      for (let i = 0; i < n; i++) {
        if (c.hp <= 0 || c.state !== 'hunt') break;
        const ok = hitPlayer(c, m, p, rel, { segs: n, si: i, swing });
        if (i === 0 && ok === false) break; // 第一下閃過／卸掉 → 整段連擊取消
      }
      return;
    }
  }
  const segs = o.segs || 1, si = o.si || 0, first = si === 0, follow = si > 0;
  const swing = o.swing || null;
  const a = c.arts, b = MONB(m);
  const mag = !!(rel && rel.mag), r = gRatio(m, p);
  const dance = has(c, 'a_ks_dance'), fort = has(c, 'g_ks_fort');
  if (on(a.st, 'holy')) { if (first) log(c, 'me hit', `聖光擋下了 ${m.n} 的${rel ? `「${rel.n}」` : '攻擊'}。`); return false; } // 聖戰：無敵
  let ev = clamp(.05 + (p.spd - m.spd) / 400 + (p.dex - m.dex) / 2000 + ((E.areaHere(c) || {}).mist || 0) * .8 + p.ev, .02, dance ? .5 + .25 * M(c, 'a_ks_dance') : .5);
  if (E.gw(c).t === 'dagger' && c.mons.length >= 3) ev *= .5; // 短刀被圍住就閃不開
  if (on(a.st, 'blur')) ev += .35;
  if (a.chant) ev *= .5 + .5 * M(c, 'c_parallel');
  if (on(a.st, 'slow')) ev *= .5;
  if (mag) ev *= .5;
  if (a.md > 0 || on(a.st, 'stun')) ev = 0;
  // 要塞：不閃，迴避率全部變成格擋率
  let blockP = p.block;
  if (fort) { if (!mag) blockP = Math.min(.75, blockP + ev * M(c, 'g_ks_fort')); ev = 0; }
  let vanish = false;
  if (first && has(c, 'a_vanish') && c.hp / p.maxhp < .25 && !(a.cd._vanish > 0) && a.md <= 0) { vanish = true; a.cd._vanish = 30 / M(c, 'a_vanish'); X(c, 'a_vanish'); }
  const what = rel ? `「${rel.n}」` : (segs > 1 ? '連擊' : '攻擊');
  const hide = on(a.st, 'hide');
  // 連擊：只在第一下檢閃；後段視為掃中
  if (first && (vanish || hide || rnd() < ev)) {
    log(c, 'me hit', vanish ? `你的身影一晃就消失了，${m.n} 的${what}撲了空。` : hide ? `${m.n} 找不到你，${what}落了空。` : `你閃開了 ${m.n} 的${what}。`);
    if (hide) return false;
    E.gain(c, 'agi', 1, r); F.onEvade(c);
    if (E.gw(c).t === 'dagger') c.riposte = true;
    X(c, 'a_shadow');
    if (has(c, 'x_ac')) a.st.silent = { t: 10 };
    if (dance) { c.atb = Math.min(1.2, c.atb + .15 * M(c, 'a_ks_dance')); X(c, 'a_ks_dance'); }
    if (has(c, 'a_slip')) { X(c, 'a_slip'); strike(c, p, m, .5 * M(c, 'a_slip'), '閃身反手一刀', false, { gk: .3, noAct: 1 }); }
    if (E.PAS(c, 'chrono')) { const s = E.PASe(c, 'chrono2') ? 2 : 1.2; for (const ck of Object.keys(a.cd || {})) if (!ck.startsWith('_')) { a.cd[ck] -= s; if (a.cd[ck] <= 0) delete a.cd[ck]; } }
    H.run('evaded', c, m, p);
    return false;
  }
  if (first && on(a.st, 'stance')) {
    delete a.st.stance;
    log(c, 'me hit', `你用架式卸開了 ${m.n} 的${what}——`);
    if (has(c, 'x_gs') && a.spells.length) a.st.qcast = { t: 10 };
    strike(c, p, m, 1.3, '順勢反擊', false, { noAct: 1 });
    return false;
  }
  if (first && on(a.st, 'brace')) { if (has(c, 'x_gs') && a.spells.length) a.st.qcast = { t: 10 }; strike(c, p, m, .6, '的槍陣先刺中迎上來的牠', false, { gk: .5, noAct: 1 }); if (!c.mons.includes(m)) return false; }
  const guard = on(a.st, 'guard');
  const parry = !!(first && rel && guard && has(c, 'g_cap')); // 不落：姿態彈反蓄力（只算第一下）
  const crit = swing ? !!swing.crit : (!rel && rnd() < .05);
  const roll = swing ? swing.roll : (.85 + rnd() * .3);
  // 蓄力吃防較重（以前一律 def×0.5，深層 atk×k 破萬時防禦等於沒作用 → 逼人綁硬殼）
  // 對手為高階冒險者時會附帶破甲 m.pen（對齊真實玩家實戰裝備破甲，避免高階團長只打 1 滴）
  const defMul = (mag ? 0 : (rel ? 1.15 : .5));
  const rawIn = m.atk * (rel ? rel.k : 1) * monAtkK(m) * roll;
  let d = mag ? Math.max(1, rawIn) : E.applyDef(rawIn, p.def, m.pen || 0, defMul);
  if (rel && !mag) {
    const f = (c.loc && c.loc.f) || 1;
    // 深層蓄力略收斂，AoE 再散開
    if (f >= 50) d *= .72;
    else if (f >= 40) d *= .8;
    else if (f >= 30) d *= .88;
    if (rel.aoe) d *= .82;
  }
  if (segs > 1) { // 總傷均分：各段之和 ≈ 單下；硬殼仍各段獨立封頂
    const total = Math.max(1, Math.round(d * (m.rival ? 1 + RIVAL_COMBO * (segs - 1) : 1))); // 黑角：每多一段總傷再 +25%
    const base = Math.floor(total / segs), rem = total - base * segs;
    d = Math.max(1, base + (si < rem ? 1 : 0));
  }
  if (crit) d *= 1.5;
  // hitCap 先卡毛傷，再乘格擋／姿態——不然樓層主這種高攻會讓防禦姿態完全沒差（兩邊都貼滿 cap）
  if (m.hitCap) d = Math.min(d, p.maxhp * m.hitCap); // Y3 特別種／黑角／樓層主
  const blk = !mag && rnd() < blockP, pre = d;
  if (blk) { d *= fort ? .15 : .3; if (fort) X(c, 'g_ks_fort'); if (has(c, 'x_gs') && a.spells.length) a.st.qcast = { t: 10 }; }
  let k = 1 - p.dr;
  if (guard) { k *= has(c, 'g_wall') ? .4 - .2 * M(c, 'g_wall') : .4; X(c, 'g_wall'); }
  if (on(a.st, 'cover')) k *= .8; // 法師援護：罩住你（對齊 partydata.GUARD.k）
  if (parry) k *= .2;
  if (on(a.st, 'wall')) k *= .5;
  if (on(a.st, 'warden')) k *= 1 - (a.st.warden.v || .12); // 神匠：聖壁守護堅壁減傷
  if (on(mst(m), 'weak')) k *= .7;                 // 虛弱詛咒
  if (on(a.st, 'watch')) k *= .7;                        // 獵人之盾：打斷後的守勢
  if (dance) k *= 1.3;
  if (has(c, 'a_ks_toxin')) k *= 1.15;
  if (first && rel && has(c, 'g_brace')) { k *= 1 - .35 * M(c, 'g_brace'); X(c, 'g_brace'); }
  if (first && has(c, 'c_ward')) { k *= a.chant ? (1 - .4 * M(c, 'c_ward')) : (1 - .14 * M(c, 'c_ward')); X(c, 'c_ward'); }
  d = Math.max(1, d * k);
  const raw = d;
  let note = '';
  if (on(a.st, 'summon') && a.st.summon.kind === 'tank' && a.st.summon.hp > 0 && rnd() < .4) { // 冰之守衛
    const U = a.st.summon, s = Math.min(d, U.hp); U.hp -= s; d -= s; note += `（${U.n}擋下 ${Math.round(s)}）`;
    if (!m.ext && m.st) m.st.slow = { t: 3 };
    if (U.hp <= 0) { delete a.st.summon; log(c, 'me', `${U.n}碎掉了。`); }
  }
  if (on(a.st, 'shield')) {
    const s = Math.min(d, a.st.shield.v); a.st.shield.v -= s; d -= s; note += `（護盾擋下 ${Math.round(s)}）`;
    if (a.st.shield.v <= 0) delete a.st.shield;
  }
  // 魔力盾：被動減傷（不耗精神）。擋量跟魔力＋熟練；擋下後短時間戰鬥回魔變慢（非法職池小也不會被盾抽乾）。
  if (has(c, 's_ward') && d > 0) {
    if (first) X(c, 's_ward');
    const wm = M(c, 's_ward');
    const mag = F.stOf(c, 'mag') || 0;
    const magK = Math.min(1, mag / 500); // 500 魔力視為滿貢獻
    const pct = Math.min(0.40 * wm, wm * (0.08 + 0.32 * magK));
    const s = d * pct;
    if (s > 0) { d -= s; note += `（魔力盾擋下 ${Math.round(s)}）`; a.wardSlow = Math.max(a.wardSlow || 0, 4); }
  }
  if (a.chant && has(c, 'x_bc') && a.mp >= 1 && d > 0) { const s = Math.min(d * .25 * M(c, 'x_bc'), a.mp * 2); a.mp -= s / 2; d -= s; }
  if (has(c, 'g_ks_venge') && d > 0) a.venge = Math.min(p.maxhp * .6 * M(c, 'g_ks_venge'), (a.venge || 0) + d * (guard ? 2 : 1));
  if (has(c, 'g_stagger') && d > 0) { X(c, 'g_stagger'); const s = d * .3 * M(c, 'g_stagger'); d -= s; const st = a.st.stagger || (a.st.stagger = { t: 4, v: 0 }); st.v += s; st.t = 4; }
  if (E.PAS(c, 'giant') && (m.elite || m.rare || m.boss || m.ext || m.k === 'mino')) d *= E.PASe(c, 'giant2') ? .7 : .8; // 神匠：巨眼／深層
  d *= H.mul('takenK', c, m, { blk, guard, crit, mag, rel: !!rel, p });
  d = Math.round(d);
  // 瞬發九成：整段連擊共用額度（不可每段各吃 90%）
  if (mag && !(rel && rel.warned) && !m.ext) {
    if (swing && swing.magBudget) {
      const take = Math.min(d, Math.max(0, swing.magBudget.left));
      swing.magBudget.left -= take;
      d = take;
    } else d = Instant.single(p.maxhp, d);
  }
  // 神匠硬殼：受材質樓層壓迫（未進化低層硬殼在深層封頂放寬，避免 B8 破甲穿到 B70）；進化版／深層重鍛不衰減
  if (E.PAS(c, 'shell')) {
    const evo = E.PASe(c, 'shell2'), az = E.areaHere(c) || {};
    const pp = evo ? 1 : E.pasPow(c, 'shell');
    const baseCap = evo ? (az.arena ? .12 : .10) : (az.arena ? .18 : .12);
    const capPct = Math.min(.42, baseCap / pp);
    const cap = Math.round(p.maxhp * capPct);
    if (segs > 1 && swing) {
      if (swing.shellLeft == null) swing.shellLeft = Math.round(cap * Math.min(2.4, 1 + .45 * (segs - 1))); // 2→1.45×、3→1.9×、4→2.35×
      const take = Math.min(d, Math.max(0, swing.shellLeft));
      swing.shellLeft -= take;
      d = take;
    } else d = Math.min(d, cap);
  }
  if (E.PAS(c, 'tide') && d > 0) a.tide = Math.min(E.PASe(c, 'tide2') ? 4 : 3, (a.tide || 0) + 1); // 神匠：潮汐／深層（存起來）
  if (E.PAS(c, 'mirror') && d > 0 && !m.ext && c.mons.includes(m) && m.hp > 0) { const rf = Math.min(m.hp, Math.round(d * (E.PASe(c, 'mirror2') ? .22 : .15))); m.hp -= rf; note += `（鏡晶彈回 ${fmt(rf)}）`; if (m.hp <= 0) E.kill(c, m); } // 神匠：鏡晶／深層
  if (E.PAS(c, 'scale') && d > 0) a.rev = Math.min(p.maxhp * (E.PASe(c, 'scale2') ? 2 : 1.5), (a.rev || 0) + d); // 神匠：逆鱗／深層（存起來）
  if (E.PAS(c, 'king') && d >= p.maxhp * .1 && a.king) { a.king = Math.max(0, a.king - (E.PASe(c, 'king2') ? 3 : 5)); log(c, 'danger', `被重擊打亂了氣勢（不退之王剩 ${a.king} 層）。`, 1); }
  if (blk && E.PAS(c, 'guard') && c.mons.includes(m)) { const evo = E.PASe(c, 'guard2'); const rf = Math.round((pre - pre * (fort ? .15 : .3)) * (evo ? 2.5 : 2)); m.hp -= rf; log(c, 'me hit', `守門盾把 ${fmt(rf)} 點傷害撞了回去！`); applyM(c, p, m, 'stun', evo ? 1.5 : 1, null, 1); if (m.hp <= 0) { if (m.ext) BO().defeat(c, null); else E.kill(c, m); } }
  if (blk && E.PAS(c, 'warden')) { const evo = E.PASe(c, 'warden2'); a.st.warden = { t: evo ? 4 : 3, v: evo ? .18 : .12 }; if (!(c.lvGate && c.lvGate.fight)) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * (evo ? .05 : .03)); }
  if (blk && E.SOUL(c, 'goliath') && !(c.lvGate && c.lvGate.fight)) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .025);
  // 遠征先鋒護衛：深層致命或重擊落下時，由 Lv.5/6 先鋒搶身擋刀
  if (d > 0 && first) {
    try {
      const sq = require('./expsquad');
      const blkSq = sq.interceptHit ? sq.interceptHit(c, m, d, p) : 0;
      if (blkSq > 0) { d = Math.max(1, d - blkSq); note += `（先鋒擋下 ${fmt(blkSq)}）`; }
    } catch (_) { /* */ }
  }
  // 絆之物語：摯友危急救援＋誓約戀人每趟一次擋下致命一擊
  if (d > 0) {
    try { d = require('./bond').interceptPlayerDmg(c, p, m, d); } catch (_) { /* */ }
  }
  c.hp -= d; c.sess.taken += d; a.lastHit = m.n;
  H.run('taken', c, m, d, { blk, guard, crit, mag, rel: !!rel, p, raw: pre });
  F.onHit(c); X(c, 'b_thick');
  if (on(a.st, 'shura') && d > 0) { a.st.shura.n = Math.floor(a.st.shura.n / 2); if (!a.st.shura.n) delete a.st.shura; } // 修羅道：被打中層數掉一半
  if (first && rel) log(c, 'danger', `${m.n} ${rel.verb}${segs > 1 ? '（連擊）' : ''}！`);
  else if (first && segs > 1) log(c, 'enemy', `${m.n}${segs === 2 ? '連續撲擊兩下' : segs === 3 ? '連續狂襲三下' : '發動猛烈連擊'}！`, 1);
  if (follow) {
    log(c, 'enemy hit' + (crit ? ' crit' : ''), blk ? `又一下被盾擋下，只受到 ${fmt(d)} 點傷害。${note}`
      : `又一下，你受到 ${fmt(d)} 點傷害${crit ? '（暴擊！）' : ''}${note}。`);
  } else {
    log(c, 'enemy hit' + (crit ? ' crit' : ''), blk ? `你用盾擋下了 ${m.n} 的攻擊，只受到 ${fmt(d)} 點傷害。${note}`
      : `${rel ? '' : m.n + ' ' + ['撲了上來', '咬了過來', '狠狠一擊'][Math.floor(rnd() * 3)] + '，'}你受到 ${fmt(d)} 點傷害${crit ? '（暴擊！）' : ''}${guard ? '（防禦姿態）' : ''}${note}。`);
  }
  if (m.co) PA().CO().echo(c, 'ally ah', `${m.n}${rel ? `的「${rel.n}」` : ''}${segs > 1 && follow ? '又一下' : ''} 打中 ${c.name}${blk ? '（盾擋）' : ''}，${fmt(d)} 點傷害${crit ? '（暴擊）' : ''}。（HP ${fmt(Math.max(0, c.hp))}/${fmt(p.maxhp)}）`); // 真人組隊：隊友看得到
  if (first) E.gain(c, 'end', 1, r);
  // 反擊、反彈（連擊只在第一下觸發，避免刷爆）
  if (first && guard && has(c, 'g_wall') && c.mons.includes(m)) {
    const rf = Math.min(m.hp, Math.round(raw / k * .3 * M(c, 'g_wall')));
    if (rf > 0) {
      m.hp -= rf; PA().onPlayerHit(c, m, rf);
      log(c, 'me hit', `姿態把 ${fmt(rf)} 點傷害彈回給 ${m.n}。`);
      if (m.hp <= 0) { if (m.ext) BO().defeat(c, null); else E.kill(c, m); }
    }
  }
  if (first && blk && has(c, 'g_block') && c.mons.includes(m)) { X(c, 'g_block'); strike(c, p, m, .6 * M(c, 'g_block'), '用盾頂回去', false, { gk: .5, int: 1, noAct: 1 }); }
  // 影盾：格擋成功 → 閃到背後刺一刀（3 秒一次）
  if (first && blk && has(c, 'x_ga') && c.mons.includes(m) && m.hp > 0 && !(a.cd._xga > 0)) { a.cd._xga = 3; CBt(c, 'x_ga', `盾一放下，你已經在 ${m.n} 背後了——`, 15); strike(c, p, m, M(c, 'x_ga'), '從背後刺進去', false, { gk: .3, noAct: 1, autoCrit: 1 }); }
  if (parry && c.mons.includes(m) && m.hp > 0) {
    log(c, 'me hit feat', `你用姿態彈開了「${rel.n}」！`); X(c, 'g_cap');
    strike(c, p, m, 1.5 * M(c, 'g_cap'), '順勢反擊', false, { gk: .5, noAct: 1 });
    if (c.mons.includes(m)) applyM(c, p, m, 'stun', 2 * M(c, 'g_cap'));
  }
  // 附加狀態：只算第一下，避免連擊把出血／毒機率乘段數
  if (first) {
    for (const [sk, [ch, secs]] of Object.entries((rel && rel.st) || {})) if (rnd() < ch) applyP(c, m, sk, secs);
    for (const [sk, [ch, v]] of Object.entries(b.hit || {})) {
      if (rnd() >= ch) continue;
      if (sk === 'drain') { const x = Math.min(a.mp, v); if (x >= 1) { a.mp -= x; log(c, 'enemy', `${m.n} 的超音波刺進腦袋，精神力 −${Math.round(x)}。`); } }
      else applyP(c, m, sk, v);
    }
  }
  // 詠唱被打斷
  if (first && a.chant && rel && rel.brk) breakChant(c, `${m.n} 的衝撞把你撞飛`);
  else if (first && a.chant && !(has(c, 'x_cr') && on(m.st, 'slow'))) {
    if (has(c, 'c_parallel')) X(c, 'c_parallel'); if (has(c, 'c_focus')) X(c, 'c_focus');
    if (rnd() < (rel ? 1 : .5) * (1 - .5 * M(c, 'c_focus')) * (1 - M(c, 'c_parallel'))) breakChant(c, `${m.n} 的攻擊打中你`);
  }
  if (first && has(c, 'b_frenzy')) { c.atb = Math.min(1.2, c.atb + .2 * M(c, 'b_frenzy')); X(c, 'b_frenzy'); }
  if (first && has(c, 'g_grudge')) a.gr = Math.min(5, (a.gr || 0) + 1);
  if (first && has(c, 'g_auto') && c.hp > 0 && c.hp < p.maxhp * .35 * M(c, 'g_auto') && !(a.cd._auto > 0) && !guard) {
    a.st.guard = { t: GUARD_T }; a.cd._auto = 20 / M(c, 'g_auto'); X(c, 'g_auto'); log(c, 'me', '身體自己動了——你擺出防禦姿態。');
  }
  if (on(a.st, 'undying')) c.hp = Math.max(1, c.hp);
  if (c.hp > 0) tryAutoPot(c, p);
  if (c.hp <= 0 && !saveFromDeath(c, p)) E.faint(c, m);
  return true;
}
function saveFromDeath(c, p) {
  const a = c.arts;
  if (E.PAS(c, 'tail') && !(a.cd._tail > 0)) {
    const evo = E.PASe(c, 'tail2');
    c.hp = Math.round(p.maxhp * (evo ? .5 : .4)); a.cd._tail = evo ? 150 : 180;
    log(c, 'feat', evo ? '再生斷尾！墜飾一陣發燙，你撐了回來（HP 一半）。' : '斷尾！蜥蜴之心一陣發燙，你在倒下前硬是撐了回來。');
    return true;
  } // 神匠：斷尾／再生斷尾
  if (has(c, 'g_last') && !(a.cd._last > 0)) {
    c.hp = 1; a.st.shield = { t: 20, v: p.maxhp * .3 * M(c, 'g_last') }; a.cd._last = 300 / M(c, 'g_last'); X(c, 'g_last');
    log(c, 'feat', '最後防線！你咬牙撐住了，身上浮起一層護盾。');
    return true;
  }
  { const PR = require('./priest'); if (PR.saveFromDeath(c, p)) return true; } // 祈禱師：神蹟、復甦
  if (has(c, 't_gbc') && !a.holyUsed) {   // 不滅聖戰
    a.holyUsed = 1; c.hp = 1; const t = Math.round(5 * M(c, 't_gbc') * 10) / 10; a.st.holy = { t }; a.chant = null;
    CB(c, 't_gbc', `你沒有倒下——聖戰 ${t} 秒：無敵、魔法瞬發！`);
    return true;
  }
  if (has(c, 'b_undying') && !(a.cd._undy > 0)) {
    c.hp = 1; a.st.undying = { t: 5 }; a.cd._undy = (has(c, 'b_cap') ? 90 : 180) / M(c, 'b_undying'); X(c, 'b_undying');
    log(c, 'danger', '不死——倒下之前還有 5 秒。打倒一隻怪就能活下來！');
    return true;
  }
  return false;
}

// ---------------- 每 0.5 秒（在地城、狩獵或戰鬥中）----------------
// 戰鬥 2.0 統一吸血節流：單擊上限 4.5% MaxHP、每秒總額 10% MaxHP（B1 新手底線 40/80 保留既有測試相容）
function leechHeal(c, p, raw) {
  if (!c || !p || !(raw > 0) || c.hp <= 0 || (c.lvGate && c.lvGate.fight)) return 0;
  const a = c.arts || (c.arts = {});
  const hitCap = Math.max(40, p.maxhp * .045);
  const secCap = Math.max(80, p.maxhp * .10);
  if (a._lcBud == null) a._lcBud = secCap;
  const gain = Math.min(raw, hitCap, Math.max(0, a._lcBud));
  if (!(gain > 0)) return 0;
  a._lcBud -= gain;
  const before = c.hp;
  c.hp = Math.min(p.maxhp, c.hp + gain);
  return c.hp - before;
}
function fightTick(c, p) {
  const a = c.arts;
  const secCap = Math.max(80, p.maxhp * .10);
  a._lcBud = Math.min(secCap, (a._lcBud ?? secCap) + secCap * TICK); // 每秒恢復 10% MaxHP 吸血額度
  for (const k of Object.keys(a.cd)) { a.cd[k] -= TICK; if (a.cd[k] <= 0) delete a.cd[k]; }
  if (a.la && (a.la.t -= TICK) <= 0) a.la = null; // 接招的計時
  if (a.lc > 0) a.lc -= TICK;
  if (a.li > 0) a.li -= TICK;
  if (a.md > 0) { a.md -= TICK; if (a.md <= 0) { a.md = 0; log(c, 'sys', '你搖搖晃晃地站了起來。'); } }
  const fight = c.mons.length > 0;
  // 戰鬥中回魔收斂（.006→.0035）；魔力盾剛擋過則再打折（代價，不耗當前精神）
  let mpR = (fight ? .0035 : .022) * (1 + M(c, 'c_well'));
  if (fight && (a.wardSlow || 0) > 0) { mpR *= 0.4; a.wardSlow = Math.max(0, a.wardSlow - TICK); }
  a.mp = Math.min(p.maxmp, a.mp + p.maxmp * mpR * TICK);
  // 玩家身上的狀態
  let undyEnd = false;
  for (const [k, s] of Object.entries(a.st)) {
    if (s.d && (k === 'bleed' || k === 'burn' || k === 'poison')) { const d = s.d * TICK * (1 - .5 * M(c, 'b_numb')); c.hp -= d; c.sess.taken += d; }
    if (k === 'stagger') { const d = s.v * TICK / Math.max(TICK, s.t); s.v -= d; c.hp -= d; }
    s.t -= TICK;
    if (s.t <= 0) {
      delete a.st[k]; if (k === 'undying') undyEnd = true;
      if (k === 'holy') { c.hp = Math.max(c.hp, 1) + p.maxhp * .3; c.hp = Math.min(p.maxhp, c.hp); log(c, 'feat', '聖戰結束，殘留的光替你補回了 30% HP。'); }
    }
  }
  if (has(c, 'g_vigor') && (on(a.st, 'guard') || on(a.st, 'stance') || on(a.st, 'brace') || on(a.st, 'wall'))) { c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .02 * M(c, 'g_vigor') * TICK); X(c, 'g_vigor', TICK); }
  if (on(a.st, 'undying') || on(a.st, 'holy')) c.hp = Math.max(1, c.hp);
  if (on(a.st, 'fortc')) for (const m of c.mons) if (!m.ext && m.st) m.st.slow = { t: Math.max(1, (m.st.slow && m.st.slow.t) || 0) }; // 要塞術陣：怪物緩速
  if (c.hp > 0) tryAutoPot(c, p);
  if (undyEnd || (c.hp <= 0 && !saveFromDeath(c, p))) {
    if (undyEnd) log(c, 'danger', '撐不住了……');
    E.faint(c, { n: a.lastHit || '傷勢', k: '', hp: 0, maxhp: 1 });
    return;
  }
  // 詠唱
  if (a.chant) a.chant.elapsed = (a.chant.elapsed ?? Math.max(0, (a.chant.total || 0) - a.chant.t)) + TICK;
  if (a.chant && a.md <= 0 && !on(a.st, 'stun') && (!has(c, 's_ks_chant') || has(c, 'c_parallel'))) {
    a.chant.t -= TICK * speedK(c);
    if (a.chant.t <= 0) {
      const ch = a.chant; a.chant = null;
      chantDone(c, p, ch);
      if (c.state !== 'hunt') return;
    }
  }
  // 先讀：怪物一開始蓄力就自動打斷（15 秒一次）
  if (has(c, 'r_cap')) for (const m of [...c.mons]) {
    if (!m.ch || m.ch._rd) continue;
    m.ch._rd = 1;
    if (m.ch.noInt || a.cd._read > 0) continue;
    a.cd._read = 15 / M(c, 'r_cap'); X(c, 'r_cap'); log(c, 'me', `你早就看穿了 ${m.n} 的動作——`); interrupt(c, m);
  }
  // 殘響法陣：每秒對全部的怪 魔法攻擊 ×0.3（吃弱點、抗性；樓層主也算）
  if (on(a.st, 'circle')) {
    const el = a.st.circle.v;
    for (const m of [...c.mons]) {
      if (!c.mons.includes(m) || m.hp <= 0) continue;
      const ek = el && weakOf(m).includes(el) ? (1.5 + .5 * M(c, 'c_amp')) : el && resOf(m).includes(el) ? .5 : 1;
      const d = Math.min(m.hp, p.matk * .3 * ek * TICK);
      m.hp -= d; c.sess.dealt += d; PA().onPlayerHit(c, m, d);
      if (m.hp <= 0) { log(c, 'me hit', `${m.n} 倒在法陣裡。`); if (m.ext) BO().defeat(c, null); else E.kill(c, m); if (c.state !== 'hunt') return; }
    }
  }
  // 再生（祝福、聖域、光精靈）
  if (on(a.st, 'regen')) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * a.st.regen.v * TICK);
  // 召喚：每 2 秒出手一次
  if (on(a.st, 'summon') && c.mons.length) {
    const U = a.st.summon;
    if (U.kind === 'heal') c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .015 * TICK);
    if (U.kind !== 'tank' && (U.cd -= TICK) <= 0) {
      U.cd = 2;
      const m = c.mons[Math.floor(rnd() * c.mons.length)];
      const d = strike(c, p, m, U.v, `的${U.n}撲向`, false, { mag: 1, el: U.el, noGain: 1, noAct: 1, summon: 1 });
      if (U.drain && d > 0) leechHeal(c, p, d * U.drain);
      if (c.state !== 'hunt') return;
    }
  }
  // 怪物身上的狀態：流血、燃燒、再生
  for (const m of [...c.mons]) {
    if (!c.mons.includes(m) || m.ext) continue; // 樓層主的狀態由 boss.js 統一處理（不然幾個人就扣幾次）
    if (m.co) { if (m.stk === PA().CO().tk()) continue; m.stk = PA().CO().tk(); } // 真人組隊：共用的怪也一樣
    const S = mst(m);
    if (m.sti > 0) m.sti -= TICK;
    let dot = 0;
    if (on(S, 'bleed')) dot += S.bleed.d * (S.bleed.w || S.bleed.n);
    if (on(S, 'burn')) dot += S.burn.d;
    if (on(S, 'poison') && S.poison.d) dot += S.poison.d;
    if (dot) {
      // 深層 DoT 彈性成長（Lv.2+ 或 B19+）：吃異常增傷，並依目標最大生命補一段封頂比例傷，避免深層變刮痧且不破 B1-18 成長紅線
      const deepDot = (c.lv || 1) >= 2 || ((c.loc && c.loc.f) || 0) >= 19;
      const pctCap = deepDot ? (isStrong(m) ? Math.min(dot * 2.5, m.maxhp * .0025) : Math.min(dot * 2.8, m.maxhp * .012)) : 0;
      const d = Math.min(m.hp, (dot + pctCap) * (1 + (p.dotDmg || 0) * .5) * TICK); m.hp -= d; c.sess.dealt += d;
      if (m.hp <= 0) { if (on(S, 'burn')) m.lastEl = 'fire'; log(c, 'me hit', `${m.n} 撐不住${on(S, 'burn') ? '火焰' : '傷口'}倒下了。`); E.kill(c, m); continue; }
    } else if (tagsOf(m).includes('regen') && m.hp < m.maxhp) m.hp = Math.min(m.maxhp, m.hp + m.maxhp * .015 * (m.regK || 1) * TICK); // regK：跟冒險者打時血量加倍，回血照原本的量
    for (const k of Object.keys(S)) { S[k].t -= TICK; if (S[k].t <= 0) delete S[k]; }
  }
}
// 休息中：精神力照戰鬥外的速度回，冷卻和狀態照常退掉（流血這類不再扣血）
function restTick(c, p) {
  const a = c.arts;
  for (const k of Object.keys(a.cd)) { a.cd[k] -= TICK; if (a.cd[k] <= 0) delete a.cd[k]; }
  for (const [k, s] of Object.entries(a.st)) { s.t -= TICK; if (s.t <= 0 || k === 'undying') delete a.st[k]; }
  a.md = Math.max(0, a.md - TICK); a.chant = null;
  if (c.hp < p.maxhp) { X(c, 'r_herb', TICK); X(c, 'r_kite', TICK); } // 兩波之間回血：草藥學、游擊的熟練度
  a.mp = Math.min(p.maxmp, a.mp + p.maxmp * .022 * (1 + M(c, 'c_well')) * TICK);
  // 角落休息也照生存門檻自動喝藥，別只靠自然回血磨滿
  if (c.hp > 0) tryAutoPot(c, p);
}
const canAct = (c) => (!c.arts.chant || has(c, 's_ks_chant') || has(c, 'c_parallel')) && !(c.arts.md > 0) && !on(c.arts.st, 'stun');
const speedK = (c) => (on(c.arts.st, 'haste') ? 1.35 : 1) * (on(c.arts.st, 'slow') ? .7 : 1) * (madOn(c) ? 1 + .3 * M(c, 'b_ks_mad') : 1) * (has(c, 'r_ks_snipe') ? .7 : 1) * (on(c.arts.st, 'shura') ? 1 + .03 * c.arts.st.shura.n : 1);
const monSpeedK = (c, m) => on(m.st, 'stun') ? 0 : (on(m.st, 'slow') ? .6 : 1) * (zerk(m) ? 1.3 : 1) * (c.loc && c.loc.f >= 25 && !m.pvp ? 1.15 : 1); // W5：25 層以後怪物出手更快

// ---------------- 新的怪出現 ----------------
let spawning = false;
function onSpawn(c, m) {
  m.st = {};
  // 神匠：踏光——冰原會凍住（除非進化破霜、抗寒藥或霜紋四件）
  if (E.PAS(c, 'first') && !(PA().CO().syncK(c) < 1)) {
    const z = E.areaHere(c) || {};
    let chillOn = !!(z.chill && !(c.mix && c.mix.t.cold > 0));
    if (chillOn) {
      try { const VS = require('./vsets'); if (VS.chillK(c) === 0) chillOn = false; } catch (_) { /* */ }
    }
    const iced = chillOn && !E.PASe(c, 'first2');
    if (!iced) c.atb = Math.max(c.atb, 1);
  }
  if (m.elite && !teleOf(m) && c.loc.f >= 3) m.tele = { every: 4, k: 2.2, n: '低吼蓄力', verb: '全力撲了上來', st: { stun: [.4, 1.5] } };
  const z = E.areaHere(c);
  if (!spawning && tagsOf(m).includes('swarm') && z && c.mons.length < E.monCapOf(c, z) && rnd() < .35) {
    spawning = true;
    try { E.spawn(c, m.k); const b = c.mons[c.mons.length - 1]; if (b && b !== m) { b.buddy = true; log(c, 'enemy', `${m.n} 叫來了同伴！`, 1); } }
    finally { spawning = false; }
  }
  if (m.ext || !c.mons.includes(m)) return;
  // 陷阱（連環陷阱：每隻都踩到，只緩速）
  const snare = has(c, 'r_snare');
  if (snare || (has(c, 'r_trap') && rnd() < .3 * M(c, 'r_trap'))) {
    const p = E.stats(c);
    m.trapped = 1;
    let ok;
    if (snare) { ok = applyM(c, p, m, 'slow', 5 * M(c, 'r_snare'), null, 1); X(c, 'r_snare'); } else { ok = applyM(c, p, m, 'stun', 2, null, 1); X(c, 'r_trap'); }
    log(c, 'me', `${m.n} 踩到了你設的陷阱${ok === false ? '' : snare ? '，腳步慢了下來' : '，暈了過去'}！`, 1); // 一行就好（PLAYTEST D10）
    if (has(c, 'x_ar')) { c.atb = Math.max(c.atb, 1); c.arts.nc = 1; CBt(c, 'x_ar', `${m.n} 一踩進陷阱，你就撲了上去。`, 10); }
    const el = c.arts.spells.map((k) => SPELLS[k].el).find(Boolean);
    if (has(c, 'x_sr') && el && c.mons.includes(m)) { CBt(c, 'x_sr', `陷阱裡的${ELEM[el]}之力炸開了！`, 10); strike(c, p, m, M(c, 'x_sr'), `陷阱裡的${ELEM[el]}之力炸開，`, false, { mag: 1, el, noGain: 1, noAct: 1 }); }
  }
  if (has(c, 'a_ambush')) { c.atb = Math.min(1, c.atb + .3 * M(c, 'a_ambush')); X(c, 'a_ambush'); }
  // 衝鋒：一出現就衝上去先砍一下
  if (has(c, 'b_charge') && c.hp > 0 && c.mons.includes(m)) {
    const p = E.stats(c); X(c, 'b_charge');
    strike(c, p, m, .8 * M(c, 'b_charge'), '衝上去先砍', false, { gk: .5, noAct: 1, st: { stun: [.3 * M(c, 'b_charge'), 1] } });
  }
}

// ---------------- 魔法的取得 ----------------
const smaxOf = (c) => AD.SPELL_SLOTS(c.lv || 1);
// 魔法熟練度（I–V）
const spRank = (c, k) => { const x = ((c.arts && c.arts.mxp) || {})[k] || 0; let r = 1; for (let i = 1; i < AD.SPELL_RANK.length; i++) if (x >= AD.SPELL_RANK[i]) r = i + 1; return r; };
// U3（使用者 12-08「像英雄聯盟那樣的固定白值」）：咒文的威力＝（固定白值＋魔法攻擊）× 咒文倍率。
// 白值跟著等級長（Lv1 8、Lv2 約 20、Lv3 約 33、Lv5 約 65），前期沒練魔力也打得痛；後期主要還是靠魔力。
const SP_BASE = 8;
// 施法魔力成長（2026-12-09 砍）：舊 CAST_GK=2.2 × 詠唱秒線性，精靈法杖狂噴咒文會把當級魔力練到 500+（Lv.1–3 連續頂 999）。
// 前期（魔力薄）仍略補（U3 白值讓怪早倒、耐久少長）；魔力起來後收斂。長詠唱成長有頂，不再跟 ch 線性爆。
const CAST_GK_LO = .85, CAST_GK_HI = 1.85, CAST_GK_SOFT = 280;
const castMagGain = (c, ch) => {
  const cur = ((c.st && c.st.mag) || 0) + ((c.pend && c.pend.mag) || 0);
  const early = Math.max(0, 1 - cur / CAST_GK_SOFT);
  const gk = CAST_GK_LO + (CAST_GK_HI - CAST_GK_LO) * early;
  return (.45 + Math.min(Math.max(0, ch || 0), 3) * .18) * gk;
};
// 詠唱補償（2026-12-09）：長詠唱單發太弱，對「一秒多刀」站不住。瞬發不變；詠唱秒數折進威力（上限 ×2.4）
const SP_CHANT_K = .35, SP_CHANT_CAP = 4;
const spChantK = (ch) => 1 + Math.min(SP_CHANT_CAP, Math.max(0, ch || 0)) * SP_CHANT_K;
const spBase = (c) => SP_BASE * Math.pow(c.lv || 1, 1.3);
const spK = (c, k) => 1 + AD.SPELL_RANK_K * (spRank(c, k) - 1);        // 威力
const spCut = (c, k) => 1 - AD.SPELL_RANK_K * (spRank(c, k) - 1);      // 詠唱、精神力
// 2026-12-10：消耗隨倍率／詠唱／稀有度／冒險者等級成長；熟練仍略減耗（最多 −20%）
const SP_MP = { powExtra: .45, powBase: .8, healExtra: 1.1, healBase: .2, ch: .12, tier: { 1: 1, 2: 1.28, 3: 1.6 }, lv: .12 };
const SP_GCD = 1.0; // 施法後共用軟冷卻（秒）
const spPowTerm = (S) => {
  if (S.t === 'hit' || S.t === 'aoe' || S.t === 'debuff') return Math.max(0, (S.k || 0) - SP_MP.powBase) * SP_MP.powExtra;
  if (S.t === 'heal' || S.t === 'shield') return Math.max(0, (S.k || 0) - SP_MP.healBase) * SP_MP.healExtra;
  if (S.t === 'summon') return .2;
  return 0; // buff／ench／regen：靠底耗＋詠唱＋稀有＋等級
};
const spMpMul = (c, k) => {
  const S = SPELLS[k], tier = AD.SPELL_R[k] || 1, lv = c.lv || 1;
  return (1 + spPowTerm(S) + (S.ch || 0) * SP_MP.ch) * (SP_MP.tier[tier] || 1) * (1 + Math.max(0, lv - 1) * SP_MP.lv);
};
const spMp = (c, k) => Math.max(1, Math.round(SPELLS[k].mp * spMpMul(c, k) * spCut(c, k)));
// 單咒冷卻：瞬發要有感；長詠唱已花時間，收招後略短但仍隨強度／稀有度拉長
const spCd = (c, k) => {
  const S = SPELLS[k], tier = AD.SPELL_R[k] || 1;
  const base = (S.ch || 0) <= 0 ? 3.2 : Math.max(2, 1.2 + (S.ch || 0) * .55);
  const pow = 1 + Math.max(0, (S.t === 'hit' || S.t === 'aoe' ? (S.k || 0) : 0) - 1) * .3 + (tier - 1) * .7;
  return Math.round(base * pow * 10) / 10;
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
function spGain(c, k, x) {
  const a = c.arts; a.mxp = a.mxp || {};
  const r0 = spRank(c, k); a.mxp[k] = (a.mxp[k] || 0) + x; const r1 = spRank(c, k);
  if (r1 > r0) log(c, 'feat', `「${SPELLS[k].n}」用得更順手了（熟練 ${ROMAN[r1]}）。`);
}
function learnSpell(c, k, why) {
  const a = c.arts, S = SPELLS[k];
  if (!a.book.includes(k)) a.book.push(k);
  const on = !a.spells.includes(k) && a.spells.length < smaxOf(c);
  if (on) { a.spells.push(k); refreshPreset(c); }
  log(c, 'feat', `✦ ${why}魔法【${S.n}】（${ELEM[S.el]}）：${S.d}${on || a.spells.includes(k) ? '' : '（魔法欄滿了，先收在書架上）'}`);
  H.api.emit(`${c.name} 學會了魔法「${S.n}」。`);
}
function grimDrop(c) {
  const list = Object.keys(SPELLS).filter((k) => SPELLS[k].grim);
  const k = list[Math.floor(rnd() * list.length)], S = SPELLS[k], a = c.arts;
  if (a.book.includes(k)) {
    const x = AD.DUP_MXP[AD.SPELL_R[k] || 1]; spGain(c, k, x);
    log(c, 'loot', `【發現】怪物的殘骸裡有一本魔導書「${S.n}」。你早就會了，但頁邊的筆記讓你對它更熟了（熟練 +${x}）。`);
    return;
  }
  log(c, 'loot rare', `【發現】怪物的殘骸裡有一本魔導書！你翻開它——`);
  learnSpell(c, k, '讀了魔導書，學會了');
}

// ---------------- 魔導書店（抽）----------------
const bookPool = (cat) => { const C = AD.BOOK_CAT[cat]; return C ? Object.keys(SPELLS).filter((k) => AD.SPELL_R[k] && (C.all || AD.SPELL_CAT(k, SPELLS[k]) === cat)) : []; };
// 這一類要有那種裝幀最常出的稀有度才賣（召喚之書沒有普通的魔法，就沒有普通本）
const tierOk = (cat, tier) => { const T = AD.BOOK_TIER[tier]; if (!T) return false; const mode = [1, 2, 3].reduce((b, x) => (T.w[x] > T.w[b] ? x : b), 1); return bookPool(cat).some((k) => AD.SPELL_R[k] === mode); };
function drawBook(c, cat, tier, free) {
  const a = c.arts, C = AD.BOOK_CAT[cat], T = AD.BOOK_TIER[tier];
  if (!C || !T) return '沒有這種書。';
  if (!free && (!c.loc.town || c.trip)) return '書店在地面上。';
  const cost = Math.round(T.cost * C.k); if (!free && c.money < cost) return `要 ₣${fmt(cost)}。`;
  const pool = bookPool(cat);
  if (!pool.length || !tierOk(cat, tier)) return '這一類的書沒有這種裝幀。';
  if (!free) c.money -= cost;
  // 稀有度：照裝幀的機率；這一類沒有那個稀有度就往下找（再往上）
  // 稀有度：只在這一類有的稀有度之間照裝幀的比例抽
  const has_ = (q) => pool.some((k) => AD.SPELL_R[k] === q);
  const qs = [1, 2, 3].filter((x) => has_(x) && T.w[x] > 0), tot = qs.reduce((s, x) => s + T.w[x], 0);
  let q = qs[0]; { let x = rnd() * tot; for (const y of qs) { if ((x -= T.w[y]) < 0) { q = y; break; } } }
  if (T.pity && has_(3)) { a.pity++; if (a.pity >= T.pity) q = 3; if (q === 3) a.pity = 0; }
  const L = pool.filter((k) => AD.SPELL_R[k] === q), k = L[Math.floor(rnd() * L.length)], S = SPELLS[k];
  const rn = AD.R_N[q], cls = q >= 3 ? 'loot q-named' : q === 2 ? 'loot q-rare' : 'loot';
  log(c, cls, free ? `${free}：一本${C.n}（${T.n}）。翻開一看——【${rn}】「${S.n}」！` : `在書店買了一本${C.n}（${T.n}，₣${fmt(cost)}）。翻開一看——【${rn}】「${S.n}」！`);
  if (q >= 3) H.api.emit(free ? `${c.name} 得到了傳說的魔導書「${S.n}」！` : `${c.name} 在書店翻到了傳說的魔導書「${S.n}」！`);
  if (a.book.includes(k)) { const x = AD.DUP_MXP[q]; log(c, 'loot', `你已經會「${S.n}」了。不過書上的註解和你學的版本不太一樣，對它更熟了（熟練 +${x}）。`); spGain(c, k, x); }
  else learnSpell(c, k, '書頁上的文字燒進腦子裡，學會了');
  c.invVer = (c.invVer || 0) + 1;
  return null;
}

// ---------------- 流派樹 ----------------
// 每個節點 1 點。條件：層的門檻（在那個流派投入的點數）、req（任一個學過）、x（同組只能一個）、頂點要 Lv、組合要兩個流派各 N 點
const ptsAll = (c) => Q.tpAll(c);
const ptsUsed = (c) => Object.keys(c.arts.sn).length;
const inStyleOf = (sn, s) => Object.keys(sn).filter((k) => NODE[k] && NODE[k].s === s).length;
const inStyle = (c, s) => inStyleOf(c.arts.sn, s);
// 分支的點數（'流派:分支'，分支 0＝本流）
const inBranchOf = (sn, sb) => { const [s, b] = sb.split(':'); return Object.keys(sn).filter((k) => NODE[k] && NODE[k].s === s && (NODE[k].br || 0) === +b).length; };
const brName = (sb) => { const [s, b] = sb.split(':'), S = STYLES[s]; const B = (S.brs || []).find((x) => x.k === +b); return B ? `${S.n}・${B.n}` : S.n; };
// 在 sn（已經學會的）之上，學 k 缺什麼；回傳原因（null＝可以）。不看剩幾點
function nodeWhy(c, sn, k) {
  const N = NODE[k]; if (!N) return '沒有這個節點。';
  if ((c.lv || 1) < N.lv) return `Lv.${N.lv} 才能學。`;
  if (N.s === 'combo' && N.bn) { // S4 分支組合：指定的分支各 BN 點
    const miss = Object.entries(N.bn).filter(([sb, n]) => inBranchOf(sn, sb) < n);
    if (miss.length) return `要在${Object.keys(N.bn).map((sb) => `「${brName(sb)}」`).join('、')}各投入 ${Object.values(N.bn)[0]} 點（${miss.map(([sb]) => `${brName(sb)}目前 ${inBranchOf(sn, sb)} 點`).join('、')}）。`;
    return null;
  }
  if (N.s === 'combo') {
    const miss = Object.entries(N.need).filter(([s, n]) => inStyleOf(sn, s) < n);
    if (miss.length) return `要在${N.ss.map((s) => `「${STYLES[s].n}」`).join('、')}各投入 ${AD.COMBO_NEED} 點（${miss.map(([s]) => `${STYLES[s].n}目前 ${inStyleOf(sn, s)} 點`).join('、')}）。`;
    return null;
  }
  const need = N.tneed != null ? N.tneed : AD.TIER_NEED[N.t] || 0, got = inStyleOf(sn, N.s) - (sn[k] ? 1 : 0);
  if (got < need) return `要先在「${STYLES[N.s].n}」投入 ${need} 點（目前 ${got} 點）。`;
  if (N.req && !N.req.some((r) => sn[r])) return `要先學會${N.req.map((r) => `「${NODE[r].n}」`).join('或')}。`;
  if (N.x) { const o = Object.keys(sn).find((x) => x !== k && NODE[x] && NODE[x].x === N.x); if (o) return `跟「${NODE[o].n}」只能選一個（要換就得重置流派）。`; }
  return null;
}
function learnNode(c, k) {
  if (c.lvGate && c.lvGate.fight) return '交手中不能臨時更動流派。';
  const N = NODE[k]; if (!N) return '沒有這個節點。';
  const a = c.arts;
  if (a.sn[k]) return '已經學會了。';
  if (ptsAll(c) - ptsUsed(c) <= 0) return '沒有流派點數了（公會任務給，升級也會給 2 點；殊勳銘刻最多再 +5）。';
  const why = nodeWhy(c, a.sn, k); if (why) return why;
  a.sn[k] = 1;
  log(c, 'sys', `${N.s === 'combo' ? '組合' : '流派「' + STYLES[N.s].n + '」'}：學會了【${N.n}】（熟練度 ${AD.RANK_N[rankOf(c, k)]}）——${AD.fmtD(N.d, M(c, k))}`);
  const hp = E.stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  return null;
}
// 舊存檔、改版：留下「照某個順序學得起來」的最大集合，其他的退回（可以重複呼叫）
function pruneNodes(c) {
  const a = c.arts, old = a.sn, keep = {};
  for (const [o, n] of Object.entries(AD.NODE_RENAME)) if (old[o]) { delete old[o]; old[n] = 1; }
  const want = Object.keys(old).filter((k) => NODE[k]).sort((x, y) => (NODE[x].t || 9) - (NODE[y].t || 9));
  let grew = true;
  while (grew) {
    grew = false;
    for (const k of want) if (!keep[k] && !nodeWhy(c, keep, k)) { keep[k] = 1; grew = true; }
  }
  const lost = Object.keys(old).filter((k) => !keep[k]);
  a.sn = keep;
  return lost;
}
function resetStyle(c) {
  const used = ptsUsed(c); if (!used) return '還沒點任何流派節點。';
  const disc = H.first('resetDisc', c), cost = Math.round(used * AD.STYLE_RESET * (disc || 1)); if (c.money < cost) return `重置要 ₣${fmt(cost)}。`; // 學區的流派理論課：半價
  c.money -= cost; c.arts.sn = {}; if (disc) H.run('resetUsed', c);
  log(c, 'sys', `流派重置了（₣${fmt(cost)}），${used} 點退回來了。`);
  const hp = E.stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  return null;
}
// 只退一個節點（12-08 使用者的朋友：「技能只重置一點就好」）：花一點的重置費；別的節點靠它撐著就不能退
function unlearnNode(c, k) {
  const a = c.arts; if (!a.sn[k]) return '還沒學這個節點。';
  const disc = H.first('resetDisc', c), cost = Math.round(AD.STYLE_RESET * (disc || 1)); if (c.money < cost) return `退一點要 ₣${fmt(cost)}。`;
  const sn = { ...a.sn }; delete sn[k];
  for (const o of Object.keys(sn)) if (NODE[o] && nodeWhy(c, sn, o)) return `「${NODE[o].n}」要靠它才學得了——先退掉「${NODE[o].n}」。`;
  c.money -= cost; a.sn = sn; if (disc) H.run('resetUsed', c);
  log(c, 'sys', `退掉了「${NODE[k].n}」（₣${fmt(cost)}），1 點退回來了。熟練度還留著。`);
  const hp = E.stats(c).maxhp; if (c.hp > hp) c.hp = hp;
  return null;
}

// ---------------- 戰術清單的設定 ----------------
function setGam(c, list) {
  if (!Array.isArray(list) || list.length > AD.GAM_MAX) return '戰術清單的格式不對。';
  const out = [];
  for (const g of list) {
    if (!g || typeof g !== 'object') return '戰術清單的格式不對。';
    const C = AD.CONDS[g.c]; if (!C) return '沒有這個條件。';
    if (!validAct(g.a)) return '沒有這個行動。';
    let x = null;
    switch (C.p) {
      case 'pct': x = clamp(Math.round((Number(g.x) || 0) / 5) * 5, 0, 100); break;
      case 'n': x = clamp(Math.floor(Number(g.x) || 2), 1, 6); break;
      case 'el': x = ELEM[g.x] || g.x === 'act' ? g.x : 'fire'; break;
      case 'tag': x = TAGS[g.x] ? g.x : 'armored'; break;
      case 'buff': x = AD.BUFFS.includes(g.x) ? g.x : 'guard'; break;
      case 'skill': x = ARTS[g.x] || SPELLS[g.x] ? g.x : Object.keys(ARTS)[0]; break;
    }
    out.push({ c: g.c, x, a: g.a, off: !!g.off });
  }
  const b = profile(c); b.rules = out; b.auto = false;
  c.arts.gam = out; c.arts.custom = true;
  return null;
}

// ---------------- 介面資料 ----------------
const catWant = new Set(); // 要目錄的角色（下一次 view 送出去）
const CATALOG = {
  conds: Object.fromEntries(Object.entries(AD.CONDS).map(([k, v]) => [k, { n: v.n, p: v.p || null }])),
  acts: Object.fromEntries(Object.entries(AD.ACTS).map(([k, v]) => [k, v.n])),
  elem: ELEM, tags: TAGS, buffs: AD.BUFFS.map((k) => [k, STATUS[k].n]),
  arts: Object.fromEntries(Object.entries(ARTS).map(([k, A]) => [k, { n: A.n, d: A.d, w: A.w, m: A.m, cd: A.cd, int: !!A.int, node: A.node || null }])),
  order: AD.ART_ORDER,
  spells: Object.fromEntries(Object.entries(SPELLS).map(([k, S]) => [k, { n: S.n, el: S.el, t: S.t, k: S.k, d: S.d, mp: S.mp, ch: S.ch, cd: spCd({ lv: 1 }, k), grim: S.grim || 0, aw: !!S.aw, r: AD.SPELL_R[k] || 1 }])),
  rank: AD.SPELL_RANK, spRankK: AD.SPELL_RANK_K, // 不能叫 rankK：下面流派節點的 rankK 會蓋掉它
  spChantK: SP_CHANT_K, spChantCap: SP_CHANT_CAP, spMpScale: SP_MP, spGcd: SP_GCD,
  books: { cat: AD.BOOK_CAT, tier: AD.BOOK_TIER, rn: AD.R_N, ok: Object.fromEntries(Object.keys(AD.BOOK_CAT).map((ck) => [ck, Object.keys(AD.BOOK_TIER).filter((tk) => tierOk(ck, tk))])) },
  styles: Object.fromEntries(Object.entries(STYLES).map(([k, S]) => [k, { n: S.n, d: S.d, k: S.k, brs: S.brs || null, nodes: Object.fromEntries(Object.entries(S.nodes).map(([nk, N]) => [nk, { ...N, fx: undefined }])) }])),
  combos: Object.fromEntries(Object.entries(AD.COMBOS).map(([k, x]) => [k, { ...x, fx: undefined }])), comboNeed: AD.COMBO_NEED, tierLv: AD.TIER_LV, rankK: AD.RANK_K, rankAt: AD.RANK_AT, rankN: AD.RANK_N,
  lv: Object.fromEntries(Object.entries(NODE).map(([k, N]) => [k, N.lv])), mx: Object.fromEntries(Object.entries(NODE).map(([k, N]) => [k, N.mx])), u: Object.fromEntries(Object.entries(NODE).map(([k, N]) => [k, N.u])),
  tier: AD.TIER_NEED, tierBr: AD.TIER_NEED_BR, tierLvBr: AD.TIER_LV_BR, gmin: AD.GAM_MIN, gmax: AD.GAM_MAX, smax: AD.SPELL_MAX, slots: [3, 3, 3, 4, 5], reset: AD.STYLE_RESET, md: AD.MIND_DOWN,
  wtype: Object.fromEntries(Object.entries(D.WTYPE).map(([k, w]) => [k, w.n])),
};
const stList = (st) => Object.entries(st || {}).filter(([, s]) => s.t > 0)
  .map(([k, s]) => {
    const N = NODE[k];
    const S = STATUS[k] || (N ? { n: N.n, d: String(N.d || '').replace(/\{([^}]+)\}/g, '$1') } : { n: k });
    let n = S.n + (s.n > 1 && (k === 'bleed' || k === 'shura') ? '×' + s.n : '');
    let d = S.d || '';
    if (k === 'shield' && s.v > 0) { n += `(${fmt(s.v)})`; d = `剩餘吸收傷害 ${fmt(s.v)} 點。`; }
    return { k, n, t: Math.ceil(s.t), bad: !!S.bad, d };
  });
function monView(c, m) {
  const known = has(c, 'r_scout') || ((c.book && c.book[m.k]) || 0) >= 5;
  return {
    ch: m.ch ? m.ch.n : null, cast: !!(m.ch && m.ch.cast), st: stList(m.st), tg: PA().tgName(c, m), zerk: zerk(m),
    tags: known ? tagsOf(m).map((t) => TAGS[t].n) : [], weak: known ? weakOf(m).map((e) => ELEM[e]) : [], res: known ? resOf(m).map((e) => ELEM[e]) : [],
  };
}
function view(c) {
  const a = c.arts; if (!a) return {};
  const p = E.stats(c), t = E.gw(c).t;
  const out = {
    ...(c.sess && { sess: { artsMoment: '', artUses: {}, ...c.sess } }),
    ax: {
      instinct: { supported: !!profile(c,t), active: instinctOn(c,t), favorite: profile(c,t)?.favorite || null, savedCustom: !!a.custom },
      hybrid: hybridOn(c,t),
      mp: Math.floor(a.mp), maxmp: p.maxmp, md: Math.ceil(a.md),
      chant: a.chant ? { n: SPELLS[a.chant.k].n, pct: clamp(1 - a.chant.t / a.chant.total, 0, 1), left: Math.max(0, a.chant.t).toFixed(1) } : null,
      st: madOn(c, p) ? [...stList(a.st), { k: 'mad', n: '狂化', t: null, bad: false }] : stList(a.st), gam: a.gam, res: a.res, slots: slots(c), custom: !!a.custom, q: a.q,
      wt: t, mastery: Object.fromEntries(Object.entries(a.mastery).map(([k, v]) => [k, Math.floor(v)])),
      cd: Object.fromEntries(Object.entries(a.cd).filter(([k]) => k[0] !== '_').map(([k, v]) => [k, Math.ceil(v)])),
      nr: Object.fromEntries(Object.keys(a.sn).map((k) => [k, rankOf(c, k)])), nx: Object.fromEntries(Object.keys(a.sn).map((k) => [k, Math.floor((a.nm && a.nm[k]) || 0)])), cc: a.cc || {}, lv: c.lv || 1,
      spells: a.spells, book: a.book, smax: smaxOf(c), mxp: a.mxp, matk: Math.round(E.stats(c).matk * 10) / 10, spb: Math.round(spBase(c)), pity: a.pity, sn: Object.keys(a.sn), pts: ptsAll(c) - ptsUsed(c), used: ptsUsed(c), shield: !!(c.eq && c.eq.shield && c.eq.shield.slot === 'shield'),
      // 場上第一隻怪的弱點／抗性（魔法欄對目前目標標預估用；沒認過也給，反正怪物卡已看得到）
      foe: (() => { const m = (c.mons || []).find((x) => x.hp > 0); if (!m) return null; return { n: m.n, weak: weakOf(m).slice(), res: resOf(m).slice() }; })(),
      aw: Object.entries(SPELLS).filter(([k, S]) => S.aw && !a.book.includes(k)).map(([k, S]) => ({ hint: S.aw.hint, pct: Math.min(99, Math.floor(((c.cnt || {})[S.aw.c] || 0) / S.aw.need * 100)) })),
    },
    mx: Object.fromEntries(c.mons.map((m) => [m.id, monView(c, m)])),
  };
  if (catWant.has(c.id)) { catWant.delete(c.id); out.artsCat = CATALOG; }
  return out;
}

// ---------------- 指令 ----------------
function command(c, m) {
  const a = c.arts, town = !!c.loc.town;
  if (m.wt !== undefined && ['gam','gamreset','instinctMode','instinctHybrid','instinctFavorite'].includes(m.a) && m.wt !== E.gw(c).t)
    return '主手武器已更換，請在目前的武器戰術頁重試。';
  switch (m.a) {
    case 'artscat': catWant.add(c.id); return null;
    case 'gam': return setGam(c, m.list);
    case 'gamreset': {
      const b = profile(c); delete b.rules; delete b.auto; delete b.hybrid; delete b.favorite; refreshPreset(c);
      return null;
    }
    case 'instinctMode':
      if (typeof m.on !== 'boolean') return '請指定開啟或關閉。';
      profile(c).auto = m.on; return null;
    case 'instinctHybrid':
      if (typeof m.on !== 'boolean') return '請指定開啟或關閉。';
      profile(c).hybrid = m.on; return null;
    case 'instinctFavorite':
      if (m.k === '') { delete profile(c).favorite; return null; }
      if (!knowsArt(a, E.gw(c).t, m.k)) return '只能指定已學會的主手武技。';
      profile(c).favorite = m.k; return null;
    case 'mpres': a.res = clamp(Math.round((Number(m.v) || 0) / 5) * 5, 0, 60); return null;
    case 'style': case 'talent': return learnNode(c, String(m.k));
    case 'styreset': case 'talreset': return town ? resetStyle(c) : '要回到地面才能重置流派。';
    case 'unlearn': return town ? unlearnNode(c, String(m.k)) : '要回到地面才能退點。';
    case 'use': {
      const x = String(m.k || '');
      if (!validAct(x)) return '沒有這個行動。';
      if (town || c.trip) return '要在地下城裡才能用。';
      a.q = x; return null;
    }
    case 'grim': {
      const k = String(m.k), S = SPELLS[k];
      if (!S || !S.grim) return '沒有這本魔導書。';
      if (!town) return '要回到地面才能買魔導書。';
      if (a.book.includes(k)) return '已經會這個魔法了。';
      if (c.money < S.grim) return '法利不夠。';
      c.money -= S.grim;
      log(c, 'loot', `在書店買了魔導書「${S.n}」（₣${fmt(S.grim)}）。翻開的瞬間，文字像火一樣燒進腦子裡——`);
      learnSpell(c, k, '學會了');
      return null;
    }
    case 'forget': { // 放回書架（還是會，只是不帶在身上）
      const k = String(m.k);
      if (!a.spells.includes(k)) return '這個魔法沒有帶在身上。';
      if (!town) return '要回到地面才能換魔法。';
      a.spells = a.spells.filter((x) => x !== k);
      for (const b of Object.values(a.byWeapon)) if (b.rules) b.rules = b.rules.filter(g => g.a !== 'spell:' + k);
      refreshPreset(c);
      log(c, 'sys', `你把「${SPELLS[k].n}」收回書架。魔法欄空出一格。`);
      return null;
    }
    case 'spequip': {
      const k = String(m.k);
      if (!a.book.includes(k)) return '你不會這個魔法。';
      if (a.spells.includes(k)) return '已經帶在身上了。';
      if (!town) return '要回到地面才能換魔法。';
      if (a.spells.length >= smaxOf(c)) return `魔法欄只有 ${smaxOf(c)} 格，先收一個回書架。`;
      a.spells.push(k); refreshPreset(c); log(c, 'sys', `你把「${SPELLS[k].n}」帶在身上了。`);
      return null;
    }
    case 'grimdraw': return drawBook(c, String(m.cat), String(m.tier));
  }
  return undefined;
}

// ---------------- 鉤子 ----------------
H.on('init', init);
// 升級：列出這一級解鎖的流派節點（先列你有投點的流派）
H.on('levelUp', (c) => {
  const a = c.arts; if (!a) return;
  const L = Object.entries(NODE).filter(([, N]) => N.lv === c.lv);
  if (!L.length) return;
  const mine = L.filter(([, N]) => (N.s === 'combo' ? N.ss.every((s) => inStyle(c, s) > 0) : inStyle(c, N.s) > 0)).map(([, N]) => N.n);
  const rest = L.length - mine.length;
  log(c, 'feat', `✦ 新的流派節點解鎖了：${mine.length ? mine.slice(0, 10).join('、') + (mine.length > 10 ? ` 等 ${mine.length} 個` : '') + (rest ? `；其他流派還有 ${rest} 個` : '') : `${L.length} 個（Lv.${c.lv} 的節點）`}。到「戰技 › 研究 › 流派」看看。`);
});
H.on('stats', (c, o) => {
  if (!c.arts) return;
  const add = (k, v) => { o[k] = (o[k] || 0) + v; };
  if (has(c, 'g_block')) add('block', .04 * M(c, 'g_block'));
  if (has(c, 'b_thick')) add('hpPct', .12 * M(c, 'b_thick'));
  if (has(c, 'a_shadow')) add('evade', .06 * M(c, 'a_shadow'));
  if (has(c, 'r_herb')) { add('potionHeal', .25 * M(c, 'r_herb')); add('idleK', M(c, 'r_herb')); }
  if (has(c, 'r_kite')) add('restK', M(c, 'r_kite'));
  if (has(c, 'c_well')) add('mpPct', .3 * M(c, 'c_well'));
});
H.on('kill', (c, m) => {
  const a = c.arts; if (!a) return;
  if (E.PAS(c, 'exec')) c.atb = Math.max(c.atb, 1); // 處刑：收掉之後下一刀立刻出手
  if (E.PAS(c, 'king')) a.king = Math.min(20, (a.king || 0) + 1); // 深王仍 20 層（每層 2% → +40%）
  if (E.PAS(c, 'chrono')) { const s = E.PASe(c, 'chrono2') ? 2 : 1.2; for (const ck of Object.keys(a.cd || {})) if (!ck.startsWith('_')) { a.cd[ck] -= s; if (a.cd[ck] <= 0) delete a.cd[ck]; } }
  const p = E.stats(c);
  if (E.PAS(c, 'mana')) a.mp = Math.min(p.maxmp, (a.mp || 0) + p.maxmp * (E.PASe(c, 'mana2') ? .14 : .08));
  if (has(c, 'a_chain')) { c.atb = Math.min(1.2, Math.max(c.atb, c.atb + M(c, 'a_chain'))); X(c, 'a_chain'); }
  if (has(c, 'b_lust') && !(c.lvGate && c.lvGate.fight)) { c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .05 * M(c, 'b_lust')); X(c, 'b_lust'); }
  if (has(c, 'a_cap') && c.state === 'hunt') { a.st.hide = { t: Math.round(3 * M(c, 'a_cap') * 10) / 10 }; X(c, 'a_cap'); }
  if (has(c, 'x_ab') && on(m.st, 'bleed')) { const h = p.maxhp * .08 * M(c, 'x_ab'); c.hp = Math.min(p.maxhp, c.hp + h); a.feast = 1; CBt(c, 'x_ab', `${m.n} 流乾了血，你吸回 ${Math.round(h)} HP，下一擊 +30%。`, 15); }
  if (on(a.st, 'undying')) { delete a.st.undying; c.hp = Math.max(c.hp, p.maxhp * .3 * M(c, 'b_undying')); log(c, 'feat', '你在倒下前打倒了牠——活下來了！'); }
  if (has(c, 'r_hunt') && a.hunt && a.hunt.k === m.k) X(c, 'r_hunt');
  a.hunt = a.hunt && a.hunt.k === m.k ? { k: m.k, n: a.hunt.n + 1 } : { k: m.k, n: 0 };
  if (has(c, 't_bab') && c.state === 'hunt') { const s = a.st.shura || (a.st.shura = { t: 60, n: 0 }); s.n = Math.min(10, s.n + 1); s.t = 60; CBt(c, 't_bab', `修羅道 ${s.n} 層——殺意越來越濃。`, 20); }
  if ((m.elite || m.rare) && rnd() < .015) grimDrop(c);
});
// 回到地面、倒下：狀態清掉，精神力回滿
const rest = (c) => { const a = c.arts; if (!a) return; a.st = {}; a.chant = null; a.md = 0; a.gr = 0; a.q = null; a.qb = 0; a.cd = {}; a.venge = 0; a.vgo = 0; a.nc = 0; a.feast = 0; a.gsc = 0; a.sil = 0; a.scF = 0; a.scN = 0; a.scFree = 0; a.brN = 0; };
H.on('town', (c) => { rest(c); c.arts.holyUsed = 0; c.arts.miracle = 0; c.arts.mp = E.stats(c).maxmp; });
H.on('faint', (c) => rest(c));
// 更新恩惠：魔法覺醒（一次最多一個）
H.on('update', (c) => {
  const a = c.arts;
  for (const [k, S] of Object.entries(SPELLS)) {
    if (!S.aw || a.book.includes(k) || ((c.cnt || {})[S.aw.c] || 0) < S.aw.need) continue;
    learnSpell(c, k, '主神盯著你的背：「……出現了。」覺醒了');
    break;
  }
  a.mp = E.stats(c).maxmp;
});
H.on('view', view);
H.on('command', command);

// 送的書（學術交流祭的謝禮）：這一類沒有那種裝幀就換「雜學全書」
function freeBook(c, cat, tier, why) { const e = drawBook(c, cat, tier, why || '你收到了'); return e ? drawBook(c, 'all', tier, why || '你收到了') : null; }
module.exports = { gRatio, powOf, spBase, spChantK, SP_CHANT_K, SP_CHANT_CAP, _cast: cast, _freeBook: freeBook,
  hitPlayer, monAtkK, guardK, STATUS, init, strike, playerAct, monAct, fightTick, restTick, canAct, speedK, monSpeedK, onSpawn, drinkPotion: (c, p) => drinkPotion(c, p), tryAutoPot,
  learnNode, resetStyle, unlearnNode, setGam, defGam, refreshPreset, slots, condTarget, usable, interrupt, applyM, applyP, cast, startSpell, has, tagsOf, teleOf,
  CATALOG, spRank, spMp, spCd, spMpMul, SP_MP, SP_GCD, rankK: M, use: X, runArt, artReady, artCond, spellReady, leechHeal,
};
