'use strict';
const H = require('./hooks');
const F = require('./fun');
const CD = 3600;
const GATES = {
  4: { to: 5, floor: 28, kind: 'bros', title: '賈里巴四兄弟', wait: '芙蕾雅眷族的四位小人族，在 B28 等著丈量你。', start: '通道裡站著四個差不多高的小人族。長槍、大槌、大斧、大劍同時抬起——賈里巴四兄弟。「四對一。這是規矩。」', win: '四兄弟收起武器。阿爾弗里格點頭：「……過關。回去讓你的主神看看吧。」', lose: '格雷爾收劍：「還早。」四人同時轉身，消失在岔路。' },
  5: { to: 6, floor: 34, kind: 'ryu', title: '琉·璃昂', wait: '傳聞「疾風」在 B34 等人。升到 Lv.6 之前，躲不掉。', start: '風聲先到。精靈劍士落地，刀尖朝下：「阿斯特莉亞眷族・琉。來吧。」', win: '琉收刀，輕聲：「……你有資格再往前走。」', lose: '琉停住腳步：「回去練。活著比較重要。」人影被風捲走。' },
  6: { to: 7, floor: 42, kind: 'ottar', title: '奧塔爾', wait: '都市最強在 B42 等你。戰豬的氣息壓得走廊發沉。', start: '豬人族巨漢扛著大斧擋路。「奧塔爾。芙蕾雅眷族。」斧刃一沉：「上。」', win: '奧塔爾拄斧：「……夠格。去升級。」', lose: '戰豬招來散去。奧塔爾轉身：「下次。」' },
};
const BROS = [
  { id: 'alfrigg', n: '阿爾弗里格', w: '長槍', role: 'lead' },
  { id: 'dvalinn', n: '德瓦林', w: '大槌', role: 'mage' },
  { id: 'berling', n: '貝林', w: '大斧', role: 'scout' },
  { id: 'grer', n: '格雷爾', w: '大劍', role: 'read' },
];
const MUL = {
  bros: { hp: 300, hit: .05, spd: .28, dex: 1.15, hitCap: .028, combo: .13 },
  ryu: { hp: 420, hit: .095, spd: 1.1, dex: 1.35, hitCap: .11, wind: .12 },
  ottar: { hp: 580, hit: .105, spd: .85, dex: 1.2, hitCap: .13, vini: .2, regen: .006 },
};
// 關卡強度下限（照 Lv）：弱機體不會遇到「跟著變弱」的對手；超過下限只吃 OVER 比例
const FLOOR = {
  4: { out: 15500, hp: 10000, spd: 240, dex: 200 },
  5: { out: 24000, hp: 15000, spd: 280, dex: 240 },
  6: { out: 38000, hp: 24000, spd: 320, dex: 280 },
};
const G = (c) => (c.lvGate = c.lvGate || { cleared: {}, hinted: {}, loses: {}, cdUntil: 0 });
const cleared = (c, fromLv) => !!(G(c).cleared && G(c).cleared[fromLv]);
const gateOf = (fromLv) => GATES[fromLv] || null;
const live = () => !process.env.ORARIO_SIM || process.env.ORARIO_LVGATE === '1';
const now = () => { try { const t = H.api.worldTime && H.api.worldTime(); if (t && isFinite(t.sec)) return t.sec; } catch (e) {} return Date.now() / 1000; };
const solo = (c) => !c.coop && !c.intern && !(c.wd && c.wd.pexp) && !(c.party && c.party.mem && c.party.mem.some((a) => !a.ko));
const stripPas = (c) => !!(c.lvGate && c.lvGate.fight);
const living = (c) => (c.mons || []).filter((m) => m.lvGate && m.hp > 0);
const night = () => { try { const t = H.api.worldTime && H.api.worldTime(); if (t && t.h != null) return t.h < 6 || t.h >= 20; } catch (e) {} return false; };
function nearHint(c) { const need = F.LV_NEED[c.lv]; if (!need || (c.lv || 1) < F.LV_GATE_FROM) return false; return (c.exc || 0) >= need - F.LV_GATE_HINT; }
function onExc(c) {
  if (!live() || !nearHint(c) || cleared(c, c.lv)) return;
  const g = G(c), gate = gateOf(c.lv); if (!gate || g.hinted[c.lv]) return;
  g.hinted[c.lv] = 1; const msg = `【升級試煉】偉業只差最後一截。${gate.wait}（前往 B${gate.floor}）`;
  H.api.log(c, 'feat', msg); const d = c.wd || (c.wd = {}); d.inbox = d.inbox || []; d.inbox.unshift({ t: Date.now(), s: msg, c: 'feat' }); d.inbox = d.inbox.slice(0, 20); d.ver = (d.ver || 0) + 1;
}
// 下限保底；超過下限只吃一部分超額（OVER），否則越練對手越強、永遠 0%
const OVER = .28;
function blend(raw, floor) { return floor + Math.max(0, raw - floor) * OVER; }
function scaleBase(c) {
  const p = H.api.stats(c);
  const raw = Math.max(80, p.atk, p.matk || 0) * Math.max(1, Math.min(2.4, (p.spd || 100) / 200));
  const fl = FLOOR[c.lv] || FLOOR[4];
  return {
    p, out: blend(raw, fl.out), fl,
    refHp: blend(p.maxhp, fl.hp),
    refSpd: blend(p.spd || 40, fl.spd),
    refDex: blend(p.dex || 40, fl.dex),
  };
}
function spawnOne(c, name, kind, mul, extra = {}) {
  const { p, out, fl, refHp, refSpd, refDex } = scaleBase(c); const m = H.api.spawnK(c, 'lvgate'); if (!m) return null;
  m.n = name; m.lv = (c.lv || 1) + 2; m.hp = m.maxhp = Math.round(out * mul.hp * (extra.hpK || 1));
  m.atk = refHp * mul.hit * (extra.atkK || 1) + Math.max(p.def, fl.hp * .02) * .55;
  m.def = extra.mageResist ? Math.max(p.matk, 80) * .025 : Math.max(p.def, 40) * .05;
  m.spd = refSpd * (mul.spd || 1); m.dex = refDex * (mul.dex || 1.05); m.lvGate = 1; m.gateKind = kind; m.val = 0; m.noFlee = 1; m.boss = 1;
  m.hitCap = mul.hitCap || .1; m.atb = .05 + Math.random() * .15; Object.assign(m, extra); m._atk0 = m.atk; m._spd0 = m.spd; return m;
}
function startBros(c) { const mul = MUL.bros, L = []; for (const b of BROS) { const m = spawnOne(c, b.n, 'bros', mul, { bro: b.id, broRole: b.role, mageResist: b.role === 'mage', tele: { every: 5, k: 1.4, n: `${b.n} 舉起${b.w}`, verb: `${b.n} 揮下${b.w}` } }); if (m) L.push(m); } return L; }
function startRyu(c) { const m = spawnOne(c, '琉·璃昂', 'ryu', MUL.ryu, { mind: 100, mindMax: 100, aero: 1 }); if (m) m.tele = { every: 3.5, k: 1.6, n: '琉踏出疾風步', verb: '琉的斬擊掃過通道' }; return m; }
function startOttar(c) { const m = spawnOne(c, '奧塔爾', 'ottar', MUL.ottar, { rage: 0, stortus: 1 }); if (m) m.tele = { every: 4, k: 1.9, n: '奧塔爾沉下腰', verb: '大斧橫掃整條通道' }; return m; }
function sayArt(c, who, art, s) { const g = G(c), key = who + ':' + art, t = now(); g.artCd = g.artCd || {}; if (g.artCd[key] && t - g.artCd[key] < 8) return; g.artCd[key] = t; H.api.log(c, 'danger enemy', `${who}・${art}${s ? '——' + s : ''}`); }
function tickBros(c, p) {
  const L = living(c); if (!L.length) return; const n = L.length; const sync = n >= 4 ? 1.1 : n === 3 ? 1.0 : n === 2 ? .88 : .7;
  for (const m of L) { m.spd = m._spd0 * sync; m.atk = m._atk0 * (n >= 3 ? 1.1 : .8); if (m.broRole === 'mage') m.def = Math.max(m.def, p.matk * .05); }
  const g = G(c); g.comboT = (g.comboT || 0) + .5;
  if (n >= 3 && g.comboT >= 12) { g.comboT = 0; const fin = L.find((m) => m.broRole === 'read') || L[L.length - 1]; const dmg = Math.min(p.maxhp * .18, Math.round(p.maxhp * MUL.bros.combo * (n / 4))); c.hp = Math.max(1, c.hp - dmg); sayArt(c, '賈里巴四兄弟', '合擊陣型', `${fin.n} 補上致命一擊（${dmg}）`); }
}
function tickRyu(c, p) {
  const m = living(c)[0]; if (!m) return; const aero = 1 + Math.min(1.4, (m.spd / Math.max(40, p.spd)) * .65); m.atk = m._atk0 * aero;
  if ((m.mind || 0) > 0) { m.mind = Math.max(0, m.mind - 5); m.atk *= 1.12; if (m.mind <= 0) sayArt(c, '琉', '精神裝填', '精神見底，劍勢一滯'); } else { m.atk *= .8; m.mind = Math.min(m.mindMax || 100, (m.mind || 0) + 7); }
  const g = G(c); g.windT = (g.windT || 0) + .5;
  if (g.windT >= 8) { g.windT = 0; const k = night() ? 1.4 : 1; const dmg = Math.min(p.maxhp * .2, Math.round(p.maxhp * MUL.ryu.wind * k)); c.hp = Math.max(1, c.hp - dmg); sayArt(c, '琉', night() ? '妖精星唱・光明之風' : '光明之風', `光彈炸開（${dmg}）`); }
  if (m.hp < m.maxhp * .35 && !(g.healCd > now())) { g.healCd = now() + 18; const heal = Math.round(m.maxhp * .2); m.hp = Math.min(m.maxhp, m.hp + heal); sayArt(c, '琉', '諾亞治癒', `傷口合攏（+${heal}）`); }
}
function tickOttar(c, p) {
  const m = living(c)[0]; if (!m) return; const g = G(c);
  if (m.stortus) m.hp = Math.min(m.maxhp, m.hp + Math.round(m.maxhp * MUL.ottar.regen));
  if (!m.rage && m.hp < m.maxhp * .55) { m.rage = 1; m.rageT = 16; m.atk = m._atk0 * 1.85; m.spd = m._spd0 * 1.3; sayArt(c, '奧塔爾', '戰豬招來', '獸化本能炸開'); }
  if (m.rage) { m.rageT -= .5; if (m.rageT <= 0) { m.rage = 0; m.atk = m._atk0 * .7; m.spd = m._spd0 * .75; sayArt(c, '奧塔爾', '戰豬招來', '餘勁散去，動作一頓'); g.weakT = 8; } }
  if (g.weakT > 0) g.weakT -= .5; g.viniT = (g.viniT || 0) + .5;
  if (g.viniT >= 10 && !(g.weakT > 0)) { g.viniT = 0; sayArt(c, '奧塔爾', '希爾帝斯・惟尼', '金色纏上斧刃'); const dmg = Math.min(p.maxhp * .32, Math.round(p.maxhp * MUL.ottar.vini)); c.hp = Math.max(1, c.hp - dmg); H.api.log(c, 'danger enemy', `惟尼的一擊砸下（${dmg}）`); }
}
function combatTick(c, p) { const g = c.lvGate; if (!g || !g.fight) return; if (g.kind === 'bros') tickBros(c, p); else if (g.kind === 'ryu') tickRyu(c, p); else if (g.kind === 'ottar') tickOttar(c, p); if (living(c).length && (c.hp <= 0 || c.hp <= p.maxhp * .05)) end(c, 'lose'); }
function begin(c, fromLv) {
  if (!live()) return '試煉未開放。'; const gate = gateOf(fromLv); if (!gate) return '這一級沒有試煉。';
  if ((c.lv || 1) !== fromLv) return '等級不對。'; if (cleared(c, fromLv)) return '這一關你已經過了。';
  if (!nearHint(c) && (c.exc || 0) < (F.LV_NEED[fromLv] || 0) * .5) return '偉業還早，對方不會現身。';
  if (!c.loc || c.loc.town || c.loc.f !== gate.floor) return `要到 B${gate.floor} 才找得到人。`;
  if (!solo(c)) return '試煉是一個人的事。'; if (c.rival && c.rival.on) return '現在騰不出手。';
  const g = G(c); if (g.fight) return '試煉進行中。'; if (g.cdUntil && now() < g.cdUntil) return `對方還不在。約 ${Math.ceil(g.cdUntil - now())} 秒後再來。`;
  c.mons = []; g.fight = 1; g.fromLv = fromLv; g.kind = gate.kind; g.t0 = now(); g.artCd = {}; g.comboT = 0; g.windT = 0; g.viniT = 0; g.weakT = 0;
  H.api.log(c, 'danger ev', gate.start); H.api.log(c, 'sys', '（試煉中：神匠被動、紫套與戰中吸血暫時失效。）');
  let ok = false; if (gate.kind === 'bros') ok = startBros(c).length >= 4; else if (gate.kind === 'ryu') ok = !!startRyu(c); else ok = !!startOttar(c);
  if (!ok) { end(c, 'flee'); return '對方沒現身。'; }
  try { const p = H.api.stats(c); if (p && p.maxhp) c.hp = Math.min(Math.max(c.hp || p.maxhp, 1), p.maxhp); } catch (e) {}
  return null;
}
function checkWin(c) { const g = c.lvGate; if (!g || !g.fight) return; if (living(c).length) return; end(c, 'win'); }
function end(c, how) {
  const g = G(c); if (!g.fight && how !== 'flee') return; const fromLv = g.fromLv, gate = gateOf(fromLv); g.fight = 0; c.mons = (c.mons || []).filter((m) => !m.lvGate);
  if (how === 'win' && gate) { g.cleared[fromLv] = 1; H.api.log(c, 'feat', gate.win); H.api.log(c, 'feat', `【升級試煉】通過「${gate.title}」。可以回主神那裡升級了（偉業與能力仍要夠）。`); const need = F.LV_NEED[fromLv] || 0; if ((c.exc || 0) < need) { const prize = Math.min(need * .025, Math.max(0, need - (c.exc || 0) - 1)); if (prize > 0) H.api.addExc(c, Math.round(prize * 10) / 10, `通過升級試煉：${gate.title}`); } if (H.api.emit) H.api.emit(`${c.name} 通過了升級試煉「${gate.title}」！`); }
  else if (how === 'lose' && gate) { g.loses[fromLv] = (g.loses[fromLv] || 0) + 1; g.cdUntil = now() + CD; H.api.log(c, 'danger', gate.lose); }
  else { g.cdUntil = now() + CD * .5; if (gate) H.api.log(c, 'sys', '你退出了試煉。'); }
  if (c.wd) c.wd.ver = (c.wd.ver || 0) + 1;
}
function tryAuto(c) { if (!live() || !c.loc || c.loc.town || !solo(c)) return; if (c.lvGate && c.lvGate.fight) return; if (c.rival && c.rival.on) return; if ((c.mons || []).length) return; const gate = gateOf(c.lv); if (!gate || c.loc.f !== gate.floor || cleared(c, c.lv)) return; if (!nearHint(c)) return; const g = G(c); if (g.cdUntil && now() < g.cdUntil) return; begin(c, c.lv); }
function view(c) { const g = G(c), gate = gateOf(c.lv); if (!gate && !Object.keys(g.cleared || {}).length) return undefined; return { lvGate: { from: c.lv, need: !!gate, title: gate && gate.title, floor: gate && gate.floor, wait: gate && gate.wait, hinted: !!(g.hinted && g.hinted[c.lv]), near: nearHint(c), cleared: cleared(c, c.lv), allCleared: { ...g.cleared }, fight: !!g.fight, kind: g.kind || null, cd: g.cdUntil && g.cdUntil > now() ? Math.ceil(g.cdUntil - now()) : 0, stripPas: stripPas(c) } }; }
H.on('combatTick', (c, p) => { if (c.lvGate && c.lvGate.fight) combatTick(c, p); });
H.on('kill', (c, m) => { if (!m || !m.lvGate) return; if (m.gateKind === 'bros') { const left = living(c); H.api.log(c, 'sys', `${m.n} 退到後方。（連攜${left.length >= 3 ? '還在' : '斷了一截'}）`); } checkWin(c); });
H.on('faint', (c) => { if (c.lvGate && c.lvGate.fight) end(c, 'lose'); });
H.on('town', (c) => { if (c.lvGate && c.lvGate.fight) end(c, 'flee'); });
H.on('enterFloor', (c) => { tryAuto(c); });
H.on('view', (c) => view(c));
H.on('command', (c, m) => (m.a === 'lvgate' ? (begin(c, c.lv) || null) : undefined));
module.exports = { GATES, BROS, MUL, G, CD, cleared, gateOf, nearHint, onExc, stripPas, begin, end, checkWin, view, live, scaleBase, spawnOne, startBros, startRyu, startOttar, tickBros, tickRyu, tickOttar, living, tryAuto };
