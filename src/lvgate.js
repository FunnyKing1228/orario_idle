'use strict';
// 升 Lv.5／6／7 前的隱藏挑戰：偉業達 soft-cap 且至少一項能力到 D 才暗示／可開；失敗扣偉業、遊戲內 7 日後才可再戰。不對外稱為「升級試煉」。
const H = require('./hooks');
const F = require('./fun');
const CD_DAYS = 7;
const LOSE_EXC = F.EXC_SOFT_GAP || 100; // 失敗扣偉業；未過關 soft-cap＝need−此值
const GRIND_MSG = '最高能力還不到 D，還需要多磨練。';
const GATES = {
  4: { to: 5, floor: 28, kind: 'bros', title: '賈里巴四兄弟', wait: '有人說，B28 的通道裡站著四個差不多高的小人族，像在等人。', start: '通道裡站著四個差不多高的小人族。長槍、大槌、大斧、大劍同時抬起——賈里巴四兄弟。「四對一。這是規矩。」', win: '四兄弟收起武器。阿爾弗里格點頭：「……過關。回去讓你的主神看看吧。」', lose: '格雷爾收劍：「還早。」四人同時轉身，消失在岔路。' },
  5: { to: 6, floor: 34, kind: 'ryu', title: '琉·璃昂', wait: '風裡有刀聲。有人在 B34 等著。', start: '風聲先到。精靈劍士落地，刀尖朝下：「阿斯特莉亞眷族・琉。來吧。」', win: '琉收刀，輕聲：「……你有資格再往前走。」', lose: '琉停住腳步：「回去練。活著比較重要。」人影被風捲走。' },
  6: { to: 7, floor: 42, kind: 'ottar', title: '奧塔爾', wait: 'B42 的空氣沉得像有頭戰豬在呼吸。', start: '豬人族巨漢扛著大斧擋路。「奧塔爾。芙蕾雅眷族。」斧刃一沉：「上。」', win: '奧塔爾拄斧：「……夠格。去升級。」', lose: '戰豬招來散去。奧塔爾轉身：「下次。」' },
};
const BROS = [
  { id: 'alfrigg', n: '阿爾弗里格', w: '長槍', role: 'lead' },
  { id: 'dvalinn', n: '德瓦林', w: '大槌', role: 'mage' },
  { id: 'berling', n: '貝林', w: '大斧', role: 'scout' },
  { id: 'grer', n: '格雷爾', w: '大劍', role: 'read' },
];
const FIXED = {
  bros: { hp: 780000, atk: 820, def: 190, spd: 88, dex: 255, hitCap: .034, combo: .13, syncAtk: 1.14 },
  // 琉／奧塔爾血量改掛玩家輸出（spawnOne）；這裡留招式參數與底版攻防
  // 戰鬥 2.0 導入 bonusM 軟頂後，實戰 pad 由舊版 ~180 收斂至 ~15（法師）～54（頂配短匕）；
  // 配合 playerOut 依武器型態縮放，並於實戰中以實際 DPS 動態封頂自補／再生，杜絕任何流派卡死。
  ryu: { atk: 980, def: 125, spd: 320, dex: 310, hitCap: .11, wind: .13, heal: .16, healCast: 3, healBreak: .08, healMax: 3, sec: 85, pad: 42 },
  ottar: { atk: 1150, def: 240, spd: 220, dex: 280, hitCap: .12, vini: .22, viniCast: 2.5, regen: .006, sec: 120, pad: 42, regenDps: .07 },
};
// 戰鬥 2.0 各武器相對白字×APS 的實戰倍率權重（法杖受詠唱與精神力循環影響，實測顯著低於短匕連段）
const WT_PAD_K = { staff: .42, sword: .78, heavy: .78, spear: .78, bow: .78, dagger: 1, fist: 1 };
// 跟黑角同型：白字輸出 × 出手軟頂 APS × 依流派暴擊／穿透／武器調整後的有效倍率
function playerOut(c) {
  const p = H.api.stats(c);
  const soft = p.spdSoft != null ? p.spdSoft : 200 * (p.gap || 1);
  const eff = Math.min(p.spd || 40, soft);
  const aps = Math.min(2, Math.max(0.25, eff / 100 / Math.max(0.01, p.gap || 1)));
  const out = Math.max(25, p.atk || 0, p.matk || 0);
  const critM = 1 + Math.min(1, p.crit || 0) * (p.critDmg || .5);
  const penM = 1 + (p.pen || 0) * .6;
  const wt = (H.api.gw && H.api.gw(c) && H.api.gw(c).t) || (c.eq && c.eq.weapon && c.eq.weapon.sub) || c.wt || '';
  const wtK = WT_PAD_K[wt] || .78;
  const critK = Math.min(1, Math.max(.35, (critM * penM - 1) / 2.2 + .35));
  const buildK = Math.max(.2, critK * wtK);
  return { p, out, aps, soft, buildK };
}
const G = (c) => (c.lvGate = c.lvGate || { cleared: {}, hinted: {}, loses: {}, cdDay: 0 });
const cleared = (c, fromLv) => !!(G(c).cleared && G(c).cleared[fromLv]);
const gateOf = (fromLv) => GATES[fromLv] || null;
const live = () => !process.env.ORARIO_SIM || process.env.ORARIO_LVGATE === '1';
const worldDay = () => { try { const t = H.api.worldTime && H.api.worldTime(); if (t && t.day != null) return t.day; } catch (e) {} return 1; };
const night = () => { try { const t = H.api.worldTime && H.api.worldTime(); if (t && t.h != null) return t.h < 6 || t.h >= 20; } catch (e) {} return false; };
const solo = (c) => !c.coop && !c.intern && !(c.wd && c.wd.pexp) && !(c.party && c.party.mem && c.party.mem.some((a) => !a.ko));
const stripPas = (c) => !!(c.lvGate && c.lvGate.fight);
const living = (c) => (c.mons || []).filter((m) => m.lvGate && m.hp > 0);
// 「偉業到了」：未過關看 soft-cap（need−LOSE_EXC），已過關／無門檻看 LV_NEED
const excFull = (c) => { const cap = F.excCap(c); return Number.isFinite(cap) && (c.exc || 0) >= cap; };
const statsOk = (c) => !!(F.statsReady && F.statsReady(c));
const onCd = (c) => { const g = G(c); return !!(g.cdDay && worldDay() < g.cdDay); };
const cdLeft = (c) => { const g = G(c); if (!g.cdDay) return 0; return Math.max(0, g.cdDay - worldDay()); };
// 可挑戰：偉業達適用上限 + 至少一項能力到 D + 不在冷卻
const gateReady = (c) => excFull(c) && statsOk(c) && !onCd(c);
function readyHint(c) {
  if (!live() || (c.lv || 1) < F.LV_GATE_FROM || !F.LV_NEED[c.lv] || cleared(c, c.lv)) return false;
  return gateReady(c);
}
function maybeHint(c) {
  if (!readyHint(c)) return;
  const g = G(c), gate = gateOf(c.lv); if (!gate || g.hinted[c.lv]) return;
  g.hinted[c.lv] = 1;
  const msg = `${gate.wait}（B${gate.floor}）`;
  H.api.log(c, 'feat', msg);
  const d = c.wd || (c.wd = {}); d.inbox = d.inbox || [];
  d.inbox.unshift({ t: Date.now(), s: msg, c: 'feat' }); d.inbox = d.inbox.slice(0, 20); d.ver = (d.ver || 0) + 1;
}
function onExc(c) { maybeHint(c); }
function spawnOne(c, name, kind, extra = {}) {
  const F0 = FIXED[kind]; if (!F0) return null;
  const m = H.api.spawnK(c, 'lvgate'); if (!m) return null;
  m.n = name; m.lv = (c.lv || 1) + 2;
  m.atk = F0.atk * (extra.atkK || 1); m.def = F0.def * (extra.mageResist ? 1.4 : 1);
  m.spd = F0.spd; m.dex = F0.dex; m.hitCap = F0.hitCap;
  m.lvGate = 1; m.gateKind = kind; m.val = 0; m.noFlee = 1; m.boss = 1;
  if (kind === 'ryu' || kind === 'ottar') {
    const { p, out, aps, buildK } = playerOut(c);
    const pad = (F0.pad || 42) * buildK, sec = F0.sec || 85;
    m.hp = m.maxhp = Math.round(out * aps * sec * pad * (extra.hpK || 1));
    // 威脅主要靠 hitCap；底攻至少能蹭到防，並跟玩家血量掛一點鉤
    m.atk = Math.max(F0.atk, (p.maxhp || 1000) * (kind === 'ryu' ? .045 : .055)) * (extra.atkK || 1);
    if (kind === 'ottar') m.regenFlat = Math.max(1, Math.round(out * aps * pad * (F0.regenDps || .07) * .5)); // 每 tick ≈ 估算實戰 DPS 的 7%
    if (kind === 'ryu') m.healFlat = Math.max(1, Math.round(out * aps * pad * 4)); // 一發自補 ≈ 4 秒玩家輸出
  } else {
    m.hp = m.maxhp = Math.round((F0.hp || 780000) * (extra.hpK || 1));
  }
  m.atb = .05 + Math.random() * .15; Object.assign(m, extra); m._atk0 = m.atk; m._spd0 = m.spd;
  if (H.api.openSpawn) H.api.openSpawn(c, m);
  return m;
}
function startBros(c) {
  const L = [];
  for (const b of BROS) {
    const m = spawnOne(c, b.n, 'bros', { bro: b.id, broRole: b.role, mageResist: b.role === 'mage', tele: { every: 5, k: 1.4, n: `${b.n} 舉起${b.w}`, verb: `${b.n} 揮下${b.w}` } });
    if (m) L.push(m);
  }
  return L;
}
function startRyu(c) { const m = spawnOne(c, '琉·璃昂', 'ryu', { mind: 100, mindMax: 100, aero: 1 }); if (m) m.tele = { every: 3.5, k: 1.6, n: '琉踏出疾風步', verb: '琉的斬擊掃過通道' }; return m; }
function startOttar(c) { const m = spawnOne(c, '奧塔爾', 'ottar', { rage: 0, stortus: 1 }); if (m) m.tele = { every: 4, k: 1.9, n: '奧塔爾沉下腰', verb: '大斧橫掃整條通道' }; return m; }
function sayArt(c, who, art, s) { const g = G(c), key = who + ':' + art, t = Date.now() / 1000; g.artCd = g.artCd || {}; if (g.artCd[key] && t - g.artCd[key] < 8) return; g.artCd[key] = t; H.api.log(c, 'danger enemy', `${who}・${art}${s ? '——' + s : ''}`); }
// 王牌招短演出（對齊阿爾霏亞那種詠唱＋招名，但不中斷整場——蓋在畫面上播完）
function queueShow(c, theme, lines) {
  const g = G(c), now = Date.now();
  if (g.showAt && now - g.showAt < 18000) return false; // 同場不疊戲
  g.showAt = now;
  c.lvGateShow = { t: now, theme: theme || 'gate', lines };
  if (c.wd) c.wd.ver = (c.wd.ver || 0) + 1;
  try { H.run('charDirty', c); } catch (e) { /* */ }
  return true;
}
function clearShow(c) { c.lvGateShow = null; if (c.wd) c.wd.ver = (c.wd.ver || 0) + 1; return null; }
function showRyuStar(c, dmg) {
  queueShow(c, 'ryu', [
    { s: '通道深處捲來一陣帶著草木寒氣的疾風，牆上的火把被吹得斜斜倒向一側。', w: 1800 },
    { s: '琉的腳尖點地，長髮被看不見的氣流捲起。', w: 2200 },
    { s: '「疾風啊——」', c: 'al-chant', w: 2000 },
    { s: '「把光帶去她還回不去的地方。」', c: 'al-chant', w: 2400 },
    { s: '「——妖精星唱・光明之風。」', c: 'al-cast', w: 3400 },
    { s: `光彈撕裂整條通道（${dmg}）。`, c: 'al-boom', w: 2400 },
  ]);
}
function showOttarRage(c) {
  queueShow(c, 'ottar', [
    { s: '奧塔爾的呼吸變沉。瞳孔縮成豎縫。', w: 1800 },
    { s: '「……來。」', c: 'al-say', w: 1600 },
    { s: '「——戰豬招來。」', c: 'al-cast', w: 3000 },
    { s: '獸化的氣息炸開，岩壁上的霜都顫了一下。', c: 'al-boom', w: 2400 },
  ]);
}
function showOttarVini(c) {
  queueShow(c, 'ottar', [
    { s: '奧塔爾沉下腰。斧刃一寸一寸亮成金色。', w: 2000 },
    { s: '「希爾帝斯——」', c: 'al-chant', w: 2000 },
    { s: '「——惟尼。」', c: 'al-cast', w: 3200 },
    { s: '下一擊要來了。金色的重量壓進整條通道。', c: 'al-boom', w: 2200 },
  ]);
}
function tickBros(c, p) {
  const L = living(c); if (!L.length) return; const n = L.length; const sync = n >= 4 ? 1.12 : n === 3 ? 1.0 : n === 2 ? .88 : .7;
  for (const m of L) { m.spd = m._spd0 * sync; m.atk = m._atk0 * (n >= 3 ? FIXED.bros.syncAtk : .8); }
  const g = G(c); g.comboT = (g.comboT || 0) + .5;
  if (n >= 3 && g.comboT >= 12) {
    g.comboT = 0; const fin = L.find((m) => m.broRole === 'read') || L[L.length - 1];
    const dmg = Math.min(p.maxhp * .18, Math.round(p.maxhp * FIXED.bros.combo * (n / 4)));
    c.hp = Math.max(1, c.hp - dmg); sayArt(c, '賈里巴四兄弟', '合擊陣型', `${fin.n} 補上致命一擊（${dmg}）`);
  }
}
function liveDpsOf(g) {
  return g && (g.fightSec || 0) >= 8 && (g.dealt || 0) > 0 ? g.dealt / g.fightSec : null;
}
function tickRyu(c, p) {
  const m = living(c)[0]; if (!m) return;
  const g = G(c);
  const ldps = liveDpsOf(g);
  // 詠唱中：扣血夠多就打斷；否則讀完再補（依實戰 DPS 封頂，避免任何流派打不斷或補大於輸出）
  if (g.healCast > 0) {
    const lost = Math.max(0, (g.healHp0 || m.hp) - m.hp);
    g.healDmg = (g.healDmg || 0) + lost;
    g.healHp0 = m.hp;
    const rawHeal = m.healFlat != null ? m.healFlat : Math.round(m.maxhp * FIXED.ryu.heal);
    const effHeal = ldps ? Math.min(rawHeal, Math.max(1, Math.round(ldps * 4.5))) : rawHeal;
    const breakNeed = Math.max(1, Math.round(effHeal * .45));
    if (g.healDmg >= breakNeed) {
      g.healCast = 0; g.healDmg = 0; g.healCd = Date.now() / 1000 + 12;
      if (g.artCd) delete g.artCd['琉:諾亞治癒'];
      sayArt(c, '琉', '諾亞治癒', '詠唱被打斷');
    } else {
      g.healCast -= .5;
      if (g.healCast <= 0) {
        m.hp = Math.min(m.maxhp, m.hp + effHeal);
        g.lastHp = m.hp;
        g.healN = (g.healN || 0) + 1;
        g.healCd = Date.now() / 1000 + 22;
        g.healDmg = 0;
        sayArt(c, '琉', '諾亞治癒', `傷口合攏（+${effHeal}）`);
      }
    }
    m.atk = m._atk0 * .55; m.spd = m._spd0 * .7; // 詠唱時動作變慢
    return;
  }
  const aero = 1 + Math.min(1.2, Math.max(0, (m.spd - (p.spd || 40)) / 200));
  m.spd = m._spd0 * (1 + aero * .08);
  m.atk = m._atk0 * (1 + aero * .38);
  if (!m._mindDry && (m.mind || 0) > 0) {
    m.mind = Math.max(0, m.mind - 5); m.atk *= 1.14;
    if (m.mind <= 0) { m._mindDry = 1; sayArt(c, '琉', '精神裝填', '精神見底，劍勢一滯'); }
  } else {
    m.atk *= .78; m.spd = m._spd0 * .85;
    m.mind = Math.min(m.mindMax || 100, (m.mind || 0) + 7);
    if (m._mindDry && m.mind >= (m.mindMax || 100)) { m._mindDry = 0; sayArt(c, '琉', '精神裝填', '氣息重新灌滿'); }
  }
  g.windT = (g.windT || 0) + .5;
  if (g.windT >= 8) {
    g.windT = 0; const isNight = night(), k = isNight ? 1.45 : 1;
    const dmg = Math.min(p.maxhp * .22, Math.round(p.maxhp * FIXED.ryu.wind * k));
    c.hp = Math.max(1, c.hp - dmg);
    if (isNight && !g.shownStar) { g.shownStar = 1; showRyuStar(c, dmg); }
    else sayArt(c, '琉', isNight ? '妖精星唱・光明之風' : '光明之風', `光彈炸開（${dmg}）`);
  }
  if (m.hp < m.maxhp * .35 && !(g.healCd > Date.now() / 1000) && (g.healN || 0) < (FIXED.ryu.healMax || 3)) {
    g.healCast = FIXED.ryu.healCast; g.healDmg = 0; g.healHp0 = m.hp;
    sayArt(c, '琉', '諾亞治癒', '開始詠唱');
  }
}
function tickOttar(c, p) {
  const m = living(c)[0]; if (!m) return; const g = G(c);
  if (m.stortus) {
    const before = m.hp;
    const rawRegen = m.regenFlat != null ? m.regenFlat : Math.round(m.maxhp * FIXED.ottar.regen);
    const ldps = liveDpsOf(g);
    const regen = ldps ? Math.min(rawRegen, Math.max(1, Math.round(ldps * .12 * .5))) : rawRegen;
    m.hp = Math.min(m.maxhp, m.hp + regen);
    g.lastHp = m.hp;
    g.regenLog = (g.regenLog || 0) + .5;
    if (g.regenLog >= 12 && m.hp > before) { g.regenLog = 0; sayArt(c, '奧塔爾', '我戰我在', '傷口正以可見的速度合攏'); }
  }
  // 惟尼前搖：抬斧期間可喝藥；讀完才砸
  if (g.viniCast > 0) {
    g.viniCast -= .5;
    m.atk = m._atk0 * (g.weakT > 0 ? .55 : .9);
    if (g.viniCast <= 0) {
      const dmg = Math.min(p.maxhp * .34, Math.round(p.maxhp * FIXED.ottar.vini * (m.rage ? 1.15 : 1)));
      c.hp = Math.max(1, c.hp - dmg);
      H.api.log(c, 'danger enemy', `惟尼的一擊砸下（${dmg}）`);
    }
    return;
  }
  if (!m.rage && !(g.weakT > 0) && m.hp < m.maxhp * .55) {
    m.rage = 1; m.rageT = 16; m.atk = m._atk0 * 1.9; m.spd = m._spd0 * 1.35;
    if (!g.shownRage) { g.shownRage = 1; showOttarRage(c); }
    else sayArt(c, '奧塔爾', '戰豬招來', '獸化本能炸開');
  }
  if (m.rage) {
    m.rageT -= .5;
    if (m.rageT <= 0) {
      m.rage = 0; m.atk = m._atk0 * .65; m.spd = m._spd0 * .7;
      sayArt(c, '奧塔爾', '戰豬招來', '餘勁散去，動作一頓');
      g.weakT = 9;
    } else {
      m.atk = m._atk0 * 1.9; m.spd = m._spd0 * 1.35;
    }
  }
  if (g.weakT > 0) { g.weakT -= .5; if (!(m.rage)) { m.atk = m._atk0 * .65; m.spd = m._spd0 * .7; } }
  else if (!m.rage) { m.atk = m._atk0; m.spd = m._spd0; }
  g.viniT = (g.viniT || 0) + .5;
  if (g.viniT >= 11 && !(g.weakT > 0) && !(g.viniCast > 0)) {
    g.viniT = 0; g.viniCast = FIXED.ottar.viniCast;
    if (!g.shownVini) { g.shownVini = 1; showOttarVini(c); }
    else sayArt(c, '奧塔爾', '希爾帝斯・惟尼', '金色纏上斧刃——下一擊要來了');
  }
}
function combatTick(c, p) {
  const g = c.lvGate; if (!g || !g.fight) return;
  const m0 = living(c)[0];
  if (m0 && (g.kind === 'ryu' || g.kind === 'ottar')) {
    g.fightSec = (g.fightSec || 0) + .5;
    if (g.lastHp != null && m0.hp < g.lastHp) g.dealt = (g.dealt || 0) + (g.lastHp - m0.hp);
    g.lastHp = m0.hp;
  }
  if (g.kind === 'bros') tickBros(c, p); else if (g.kind === 'ryu') tickRyu(c, p); else if (g.kind === 'ottar') tickOttar(c, p);
  if (living(c).length && (c.hp <= 0 || c.hp <= p.maxhp * .05)) end(c, 'lose');
}
function begin(c, fromLv) {
  if (!live()) return '現在不行。';
  const gate = gateOf(fromLv); if (!gate) return '沒什麼事。';
  if ((c.lv || 1) !== fromLv) return '等級不對。';
  if (cleared(c, fromLv)) return '對方已經走了。';
  if (!excFull(c)) return '對方還沒現身。';
  if (!statsOk(c)) return GRIND_MSG;
  if (onCd(c)) return `對方暫時不在。再過約 ${cdLeft(c)} 個世界日才會回來。`;
  if (!c.loc || c.loc.town || c.loc.f !== gate.floor) return `要到 B${gate.floor}。`;
  if (!solo(c)) return '這裡擠不下那麼多人。';
  if (c.rival && c.rival.on) return '現在騰不出手。';
  const g = G(c); if (g.fight) return '還在打。';
  c.mons = []; g.fight = 1; g.fromLv = fromLv; g.kind = gate.kind; g.t0 = Date.now() / 1000; g.artCd = {}; g.comboT = 0; g.windT = 0; g.viniT = 0; g.weakT = 0; g.healCast = 0; g.healDmg = 0; g.healN = 0; g.fightSec = 0; g.dealt = 0; g.lastHp = null; g.viniCast = 0; g.regenLog = 0;
  g.showAt = 0; g.shownStar = 0; g.shownRage = 0; g.shownVini = 0; c.lvGateShow = null;
  H.api.log(c, 'danger ev', gate.start);
  H.api.log(c, 'sys', '（交手期間：神匠被動、紫套與戰中吸血暫時失效。）');
  let ok = false; if (gate.kind === 'bros') ok = startBros(c).length >= 4; else if (gate.kind === 'ryu') ok = !!startRyu(c); else ok = !!startOttar(c);
  if (!ok) { end(c, 'flee'); return '對方沒現身。'; }
  try { const p = H.api.stats(c); if (p && p.maxhp) c.hp = Math.min(Math.max(c.hp || p.maxhp, 1), p.maxhp); } catch (e) {}
  return null;
}
function checkWin(c) { const g = c.lvGate; if (!g || !g.fight) return; if (living(c).length) return; end(c, 'win'); }
function penalize(c, fromLv) {
  const g = G(c);
  const before = c.exc || 0;
  c.exc = Math.max(0, Math.round((before - LOSE_EXC) * 100) / 100);
  g.loses[fromLv] = (g.loses[fromLv] || 0) + 1;
  g.cdDay = worldDay() + CD_DAYS;
  g.hinted[fromLv] = 0; // 冷卻結束且偉業再次滿了會再提示
  const lost = Math.round((before - c.exc) * 100) / 100;
  if (lost > 0) H.api.log(c, 'sys', `這場交手沒留下該有的刻痕。（偉業 −${lost}）`);
  H.api.log(c, 'sys', `對方短期內不會再出現。（約 ${CD_DAYS} 個世界日）`);
}
// 已過關卻卡 soft-cap：把偉業補到該級 LV_NEED（舊存檔／勝利當下共用）
function topUpClearedExc(c, fromLv, { silent } = {}) {
  const lv = fromLv != null ? fromLv : c.lv;
  if (!cleared(c, lv)) return false;
  const need = F.LV_NEED[lv];
  if (!need || (c.exc || 0) >= need) return false;
  c.exc = need;
  if (!silent) H.api.log(c, 'feat', '偉業補滿。');
  if (F.canLevel(c) && !c.lvHinted) {
    c.lvHinted = true;
    H.api.log(c, 'feat', '背上的恩惠在發燙。');
  }
  try { H.run('charDirty', c); } catch (e) { /* */ }
  return true;
}
function end(c, how) {
  const g = G(c); if (!g.fight && how !== 'flee') return;
  const fromLv = g.fromLv, gate = gateOf(fromLv);
  g.fight = 0; c.mons = (c.mons || []).filter((m) => !m.lvGate);
  if (how === 'win' && gate) {
    g.cleared[fromLv] = 1; g.cdDay = 0;
    H.api.log(c, 'feat', gate.win);
    topUpClearedExc(c, fromLv); // 清 soft-cap：exc → LV_NEED（四兄弟／琉／奧塔爾共用）
    H.api.log(c, 'feat', '可以回主神那裡看看恩惠了。');
    if (H.api.emit) H.api.emit(`${c.name} 在 B${gate.floor} 打贏了${gate.title}。`);
  } else if (how === 'lose' && gate) {
    H.api.log(c, 'danger', gate.lose);
    penalize(c, fromLv);
  } else if (gate) {
    H.api.log(c, 'sys', '你退出了這場交手。');
    penalize(c, fromLv);
  }
  if (c.wd) c.wd.ver = (c.wd.ver || 0) + 1;
}
function tryAuto(c) {
  if (!live() || !c.loc || c.loc.town || !solo(c)) return;
  maybeHint(c);
  if (c.lvGate && c.lvGate.fight) return;
  if (c.rival && c.rival.on) return;
  if ((c.mons || []).length) return;
  const gate = gateOf(c.lv); if (!gate || c.loc.f !== gate.floor || cleared(c, c.lv)) return;
  if (!gateReady(c)) return;
  begin(c, c.lv);
}
function view(c) {
  topUpClearedExc(c); // 舊存檔：已 cleared 但偉業仍卡 soft-cap → 補滿
  maybeHint(c);
  const g = G(c), gate = gateOf(c.lv), show = c.lvGateShow || null;
  if (!gate && !Object.keys(g.cleared || {}).length && !show) return undefined;
  const pending = !!gate && !cleared(c, c.lv);
  const grind = pending && excFull(c) && !statsOk(c) && !onCd(c);
  // 給 UI 的資料刻意不叫「試煉」；側欄也不要寫系統名
  const out = {
    lvGate: {
      from: c.lv,
      need: pending,
      floor: gate && gate.floor,
      wait: gate && gate.wait,
      hinted: !!(g.hinted && g.hinted[c.lv]),
      // near＝可去挑戰（偉業＋任一項到 D）；grind＝偉業到了但最高能力未到 D，只提示磨練
      near: pending && gateReady(c),
      grind: grind,
      grindMsg: grind ? GRIND_MSG : null,
      cleared: cleared(c, c.lv),
      fight: !!g.fight,
      kind: g.kind || null,
      cdDays: cdLeft(c),
      stripPas: stripPas(c),
    },
  };
  if (show) out.lvGateShow = show;
  return out;
}
H.on('worldLoad', (_dir, world) => {
  if (!world || !world.chars) return;
  for (const c of Object.values(world.chars)) {
    if (c && c.lvGate && c.lvGate.fight && !living(c).length) {
      c.lvGate.fight = 0; c.lvGate.healCast = 0; c.lvGate.viniCast = 0;
    }
  }
});
H.on('combatTick', (c, p) => { if (c.lvGate && c.lvGate.fight) combatTick(c, p); });
H.on('kill', (c, m) => { if (!m || !m.lvGate) return; if (m.gateKind === 'bros') { const left = living(c); H.api.log(c, 'sys', `${m.n} 退到後方。（連攜${left.length >= 3 ? '還在' : '斷了一截'}）`); } checkWin(c); });
H.on('faint', (c) => { if (c.lvGate && c.lvGate.fight) end(c, 'lose'); });
H.on('town', (c) => { if (c.lvGate && c.lvGate.fight) end(c, 'flee'); maybeHint(c); clearShow(c); });
H.on('enterFloor', (c) => { tryAuto(c); });
H.on('view', (c) => view(c));
H.on('command', (c, m) => {
  if (m.a === 'lvgate') return begin(c, c.lv) || null;
  if (m.a === 'lvgate_showok') return clearShow(c);
  return undefined;
});
module.exports = { GATES, BROS, FIXED, G, CD_DAYS, LOSE_EXC, GRIND_MSG, cleared, gateOf, nearHint: readyHint, readyHint, gateReady, onExc, maybeHint, stripPas, begin, end, checkWin, topUpClearedExc, view, live, spawnOne, startBros, startRyu, startOttar, tickBros, tickRyu, tickOttar, living, tryAuto, onCd, cdLeft, excFull, statsOk, playerOut, queueShow, clearShow, showRyuStar, showOttarRage, showOttarVini };
