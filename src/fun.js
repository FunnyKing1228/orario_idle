// 歐拉麗・文字掛機版（fun 分支）：異常事態、偉業與升級、技能覺醒、發展能力
// 引擎在載入時用 bind() 把需要的工具交過來（避免互相 require）
'use strict';
const D = require('./data');
const I = require('./items');

let X = null;
function bind(api) { X = api; }
const TICK = 0.5;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ================= 升級（原作：偉業＋能力夠高，主神才能讓你升級）=================
// LV_NEED：從這一級升到下一級要的偉業；LV_STAT：至少一項能力要到 D（500）
const LV_NEED = { 1: 50, 2: 120, 3: 400, 4: 1200, 5: 3600, 6: 10000 }; // Lv5／6／7：偉業滿後還要過隱藏關卡（lvgate.js）
// Lv3 起：在「比自己等級低的人該待的樓層」（GATE）拿到的偉業只算 1/4——卡等靠的是強敵，不是刷淺層
const WEAK_EXC = .25, WEAK_FROM = 3;
// 未過 lvgate 時偉業 soft-cap＝need−此值（與 lvgate LOSE_EXC 對齊）；過關後才能堆到 need 升級
const EXC_SOFT_GAP = 100;
// 高階偉業縮放（Lv3 起門檻大幅拉開，適正層的強化種／宴會／傳聞／戰爭遊戲適度放大；Lv1–2 維持 1 倍不碰新手節奏）
const EXC_SCALE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 14, 7: 16 };
const excScale = (c) => EXC_SCALE[Math.min(7, Math.max(1, (c && c.lv) | 0))] || 1;
const LV_STAT = 500;
const LV_K = .2;          // 每多一級，攻擊、防禦、HP 再 ×1.2
const MAX_LV = 7;
const LV_GATE_FROM = 4;
const MID_LV = 2;         // 公會規定：Lv2 以上才能進中層（B13 起）

// 發展能力：升級時從還沒有的裡面選一個
const DEV = {
  hunter: { n: '狩人', d: '攻擊 +10%', s: { atkPct: .1 } },
  abnorm: { n: '耐異常', d: '受到的傷害 −6%、HP +5%', s: { dmgTaken: .06, hpPct: .05 } },
  luck:   { n: '幸運', d: '裝備掉落率 +30%、魔石和素材賣價 +10%', s: { dropK: .3, val: .1 } },
  heal:   { n: '治力', d: '藥水回復量 +30%、戰鬥中每秒回 0.2% HP', s: { potionHeal: .3, regenPct: .002 } },
  swift:  { n: '神速', d: '攻速 +6%、迴避 +2%', s: { speedPct: .06, evade: .02 } },
  // 生產職（DEEP_PLAN K4）：不加戰鬥屬性，換來自己打裝、調藥（smith.js）
  smith:    { n: '鍛冶', d: '自己打裝備：訂做工錢半價、能指定屬性（越打越多條）、刻上自己的名字。不加戰鬥屬性', s: {} },
  mix:      { n: '調合', d: '用素材調出地面沒賣的藥：抗火、抗寒、解毒、精神與戰術秘藥，在地城裡自動喝。不加戰鬥屬性', s: {} },
  // 高階擴充發展能力（Lv5–7 升級仍有多元選擇）
  mage:     { n: '魔導', d: '魔法威力 +12%、精神力上限 +15%', s: { magPct: .12, mpPct: .15 } },
  mystery:  { n: '神秘', d: '裝備掉落率 +20%、暴擊傷害 +18%、魔力回復 +0.3%', s: { dropK: .2, critDmg: .18, mpRegen: .003 } },
  fortress: { n: '堅壁', d: '防禦 +12%、格擋率 +5%、減傷 +4%', s: { defPct: .12, block: .05, dmgTaken: .04 } },
};

// ================= 技能覺醒：條件達成後，下次更新恩惠時才會出現 =================
// c：看哪個計數；need：要多少；s：加的屬性（underdog 是特別處理）
const SKILLS = {
  underdog:   { n: '逆境之心', d: 'HP 30% 以下時攻擊 +25%', hint: '在瀕死之中獲勝……', c: 'near', need: 3 },
  gale:       { n: '疾風步', d: '迴避 +3%、攻速 +4%', hint: '閃過無數次攻擊……', c: 'ev', need: 1000, s: { evade: .03, speedPct: .04 } },
  iron:       { n: '鋼鐵之軀', d: '受到的傷害 −5%', hint: '承受無數次攻擊……', c: 'hit', need: 5000, s: { dmgTaken: .05 } },
  instinct:   { n: '獵殺本能', d: '暴擊率 +3%、暴擊傷害 +10%', hint: '打倒成千上萬的怪物……', c: 'kill', need: 8000, s: { crit: .03, critDmg: .1 } },
  party:      { n: '宴會生還者', d: '範圍傷害 +20%、防禦 +5%', hint: '從怪物宴會裡活下來……', c: 'party', need: 10, s: { aoeDmg: .2, defPct: .05 } },
  seeker:     { n: '尋寶者', d: '裝備掉落率 +25%', hint: '撿起別人遺落的東西……', c: 'bag', need: 15, s: { dropK: .25 } },
  mercy:      { n: '慈悲之手', d: '藥水回復量 +20%', hint: '把藥水分給需要的人……', c: 'help', need: 8, s: { potionHeal: .2 } },
  slayer:     { n: '強化種殺手', d: '無視防禦 +10%、攻擊 +4%', hint: '打倒強化種……', c: 'elite', need: 25, s: { armorPen: .1, atkPct: .04 } },
  hero:       { n: '英雄願望', d: '攻擊 +8%、HP +6%', hint: '打倒不該出現在這裡的怪物……', c: 'mino', need: 1, s: { atkPct: .08, hpPct: .06 } },
  // 後期高階覺醒技能（Lv4–7 仍有新目標與驚喜）
  lordslayer: { n: '討伐王者', d: '強敵傷害 +10%、減傷 +6%', hint: '親手參與討伐複數樓層主……', c: '_lords', need: 3, s: { vsStrong: .1, dmgTaken: .06 } },
  abysswalk:  { n: '深淵行者', d: 'HP +8%、狀態抗性 +15%', hint: '踏進深層營地與無圖地帶……', c: '_maxF', need: 50, s: { hpPct: .08, stRes: .15 } },
  spellweave: { n: '魔導編織', d: '魔法威力 +10%、精神力上限 +12%', hint: '詠唱過上萬次咒文……', c: 'cast', need: 15000, s: { magPct: .1, mpPct: .12 } },
  duelist:    { n: '孤高決鬥者', d: '暴擊率 +4%、暴擊傷害 +18%', hint: '在無數次一對一中戰勝宿敵……', c: '_rivalW', need: 10, s: { crit: .04, critDmg: .18 } },
};
function skillProg(c, s) {
  if (!c || !s) return 0;
  if (s.c === '_lords') {
    const k = c.cnt || {};
    const sum = (k.goliath || 0) + (k.amphis || 0) + (k.udaeus || 0) + (k.balor || 0) + (k.voidgaze || 0) + (k.fallstar || 0);
    return Math.max(sum, (c.wd && c.wd.cnt && c.wd.cnt.boss) || 0);
  }
  if (s.c === '_maxF') return c.maxFloor || 1;
  if (s.c === '_rivalW') return (c.rival && c.rival.w) || 0;
  return (c.cnt && c.cnt[s.c]) || 0;
}

// ================= 異常事態：狩獵時平均每 6 分鐘一次 =================
const EV_GAP = [240, 480];
const EV = {
  party:  { n: '怪物宴會', d: '牆壁接連裂開，怪物一隻接一隻湧出來！', w: 18, f: 2 },
  elite:  { n: '強化種', d: '吃了同類魔石的強化種出現了。很強。打倒就是偉業。', w: 24, f: 1 },
  bag:    { n: '遺落的背包', d: '', w: 20, f: 1 },
  hurt:   { n: '受傷的冒險者', d: '', w: 14, f: 1 },
  spring: { n: '隱藏的泉水', d: '', w: 10, f: 1 },
  room:   { n: '隱藏房間', d: '', w: 8, f: 19 }, // 深層才有（G 收尾）
  mino:   { n: '牛頭人', d: '不該出現在上層的中層怪物。打倒牠，就是偉業。', w: 6, f: 5, to: 9, maxLv: 1 },
};
const FAMILIA = ['米亞赫眷族', '戈布紐眷族', '迪安凱特眷族', '尼約爾德眷族', '塔納托斯眷族', '甘尼許眷族', '德米特眷族'];

function init(c) {
  c.lv = c.lv || 1;
  c.base = c.base || { str: 0, end: 0, dex: 0, agi: 0, mag: 0 };
  // 各級的舊能力分開存（2026-12-07）：之後練的時候，舊的那幾級也會按比例跟著長
  if (!c.baseL) {
    c.baseL = {}; const n = (c.lv || 1) - 1;
    for (let l = 1; l <= n; l++) c.baseL[l] = Object.fromEntries(Object.entries(c.base).map(([k, v]) => [k, v / n]));
  }
  c.exc = c.exc || 0;
  c.cnt = c.cnt || {};
  c.skills = c.skills || [];
  c.dev = c.dev || [];
  c.ev = c.ev || { cd: 120, cur: null, ask: null, near: 0 };
  c.favor = c.favor || [];
  if (c.tactic && !c.tactic.mino) c.tactic.mino = 'flee';
  if (c.tactic && c.tactic.monCap == null) c.tactic.monCap = 0; // 同時最多幾隻（0＝照樓層）
  clampExc(c);
  return c;
}
const cnt = (c, k, n = 1) => { c.cnt[k] = (c.cnt[k] || 0) + n; };
const stOf = (c, k) => c.st[k] + (c.base ? c.base[k] : 0);
// 舊能力跟著長：現在 Lv.N，往回第 d 級拿這次成長的 25%×d（Lv.2 → Lv.1 拿 25%；Lv.3 → Lv.2 25%、Lv.1 50%），每一級每項最多 999
const SPILL_OLD = .25;
function spillOld(c, k, up) {
  if (!(up > 0) || (c.lv || 1) < 2) return 0;
  let got = 0;
  for (let l = 1; l < c.lv; l++) {
    const b = c.baseL[l] = c.baseL[l] || { str: 0, end: 0, dex: 0, agi: 0, mag: 0 };
    const add = Math.min(999 - (b[k] || 0), up * SPILL_OLD * (c.lv - l));
    if (add > 0) { b[k] = (b[k] || 0) + add; got += add; }
  }
  c.base[k] += got;
  return got;
}
const lvK = (c) => 1 + LV_K * ((c.lv || 1) - 1);
const STAT_KEYS = ['str', 'end', 'dex', 'agi', 'mag'];
const bestStat = (c) => Math.max(...STAT_KEYS.map((k) => (c.st && c.st[k]) || 0));
// 升級／隱藏交手：至少一項能力到 D（500）即可；不要求五圍齊
const statsReady = (c) => bestStat(c) >= LV_STAT;
const allStatsReady = statsReady; // view 相容欄位：語意＝能力門檻已到（任一項）
const need = (c) => LV_NEED[c.lv] || Infinity;
// 偉業上限：無門檻／已過關＝LV_NEED；門檻未清＝need−EXC_SOFT_GAP（例 Lv4：1100/1200）
function excCap(c) {
  const n = need(c);
  if (n === Infinity) return Infinity;
  if ((c.lv || 1) >= LV_GATE_FROM && LV_NEED[c.lv] && !lvGateOk(c)) return Math.max(0, n - EXC_SOFT_GAP);
  return n;
}
function clampExc(c) {
  const cap = excCap(c);
  if (cap !== Infinity && (c.exc || 0) > cap) c.exc = Math.round(cap * 100) / 100;
  return c.exc || 0;
}

// 技能和發展能力的屬性，加到裝備加總裡
function bonus(c, o) {
  const add = (s, m = 1) => { for (const [k, v] of Object.entries(s || {})) o[k] = (o[k] || 0) + v * m; };
  for (const k of c.skills || []) if (SKILLS[k]) add(SKILLS[k].s);
  for (const k of c.dev || []) if (DEV[k]) add(DEV[k].s);
  const b = wbuff(c); if (b) add(WB.s, b.m);
  return o;
}
// 世界的祝福（N2 野外大討伐的獎勵）：現實時間計時；m 是倍數（國家第一 1、個人前三名 1.5）
// growth：經驗／恩惠的加成，預設 0（紅線：不加快前中期成長；等使用者決定）
const WB = { s: { dropK: .3, val: .2, travel: .3, potionHeal: .2 }, explore: .3, growth: 0 };
const wbuff = (c) => (c.wbuff && c.wbuff.until > Date.now() ? c.wbuff : null);
const wbExplore = (c, f) => { const b = wbuff(c); return b && (f || 0) > 18 ? 1 + WB.explore * b.m : 1; }; // 探索只在 B19 以後加（紅線：B1–18 的進度不變）
// 逆境之心：HP 低時攻擊加成
const lowHpK = (c, maxhp) => (c.skills || []).includes('underdog') && c.hp > 0 && c.hp / maxhp < .3 ? 1.25 : 1;

// 高難首勝看挑戰本身的適正等級，不隨回來打舊王的人一起膨脹。
function firstVictory(c, challengeLv, base) {
  return c.lv === challengeLv && LV_NEED[challengeLv] ? Math.max(base, LV_NEED[challengeLv] / 5) : base;
}
// 只補已能證明的同階首勝差額。高一級的舊偉業已結算過，不帶到下一級；
// 歌利亞舊參戰計數也包含旁觀，只有未關閉且足以證明首場貢獻的戰報可補。
function migrateVictory(c) {
  const rev = Number(c.featRev) || 0;
  if (rev >= 2) return;
  c.featRev = 2;
  if (rev < 1) {
    let diff = 0, name = '', floor = 0;
    if (c.lv === 1 && c.cnt?.mino > 0) { diff = firstVictory(c, 1, 6) - 6; name = '上層牛頭人'; }
    if (c.lv === 2 && c.cnt?.goliath === 1) {
      const r = c.party?.res, { n, exc } = require('./partydata').GOLIATH;
      if (r?.n === n && Number.isFinite(r.exc) && r.exc >= exc.join && r.exc <= exc.join + exc.share + exc.last) {
        // 戰報百分比只留一位，顯示 2.0% 可能其實只有 1.96%，不能當作確切證據。
        if (r.lastMe || r.share > exc.minShare * 100) {
          diff = firstVictory(c, 2, r.exc) - r.exc; name = r.n; floor = 17;
        } else if (r.share === 0 && !r.lastInterrupt) c.goliathFeat = false;
      }
    }
    for (const f of [27, 37]) if (Object.hasOwn(c.lords || {}, f) && needLv(f) === c.lv) {
      diff = firstVictory(c, c.lv, 6) - 6; name = D.MON[D.LORDS[f].k].n; floor = f;
    }
    if (diff > 0) { addExc(c, diff, `主神認出過去的首勝：${name}（補差額）`, floor); require('./hooks').run('charDirty', c); }
  }
  // rev 2（2026-12-12）：黑角改為跨樓層不吃淺層 1/4 折扣，補回當前等級在淺層戰勝黑角時被扣掉的 75% 差額
  if (rev < 2 && (c.lv || 1) >= WEAK_FROM && LV_NEED[c.lv] && c.rival && Array.isArray(c.rival.st)) {
    const RV = require('./rival');
    let winsBefore = 0, diff = 0, count = 0;
    for (const rec of c.rival.st) {
      if (!rec || rec.how !== 'win') continue;
      const first = winsBefore === 0;
      winsBefore++;
      if (rec.lv === c.lv && rec.f > 0 && needLv(rec.f) < c.lv) {
        const estK = Math.min(c.rival.k || 1, 1 + 0.08 * Math.max(0, winsBefore - 1));
        diff += RV.winExc(c.lv, first, estK) * (1 - WEAK_EXC);
        count++;
      }
    }
    diff = Math.round(diff * 100) / 100;
    if (diff > 0) {
      addExc(c, diff, `主神重審跨樓層戰勝黑角的 ${count} 場紀錄（補回折扣差額）`, 0);
      require('./hooks').run('charDirty', c);
    }
  }
}
function addExc(c, n, why, f = c.loc && c.loc.f) {
  const weak = (c.lv || 1) >= WEAK_FROM && f && needLv(f) < c.lv; if (weak) n *= WEAK_EXC;
  clampExc(c); // 舊存檔溢位先壓回 soft-cap／need
  const before = c.exc || 0, cap = excCap(c);
  const room = cap === Infinity ? n : Math.max(0, cap - before);
  const got = Math.round(Math.min(Math.max(0, n), room) * 100) / 100;
  if (got <= 0) {
    try { require('./lvgate').onExc(c); } catch (e) { /* */ }
    return 0;
  }
  c.exc = Math.round((before + got) * 100) / 100;
  // Y1：最近的偉業（側欄點開看得到）
  c.excLog = [...(c.excLog || []), { t: Date.now(), n: got, why, weak: !!weak }].slice(-12);
  X.log(c, weak ? 'sys' : 'feat', weak ? `☆ ${why}——在這種深度，對現在的你算不上什麼偉業。（+${got}）` : `★ 偉業 +${got}：${why}`);
  try { require('./lvgate').onExc(c); } catch (e) { /* */ }
  if (canLevel(c) && !c.lvHinted) { c.lvHinted = true; X.log(c, 'feat', '背上的恩惠在發燙。'); }
  return got;
}
// 同一級裡的成熟度（0–4）：剛升級是白色，越練越往綠、藍、紫、金走（升級後重新從白色開始）
const tierOf = (x) => (x < .15 ? 0 : x < .35 ? 1 : x < .6 ? 2 : x < .85 ? 3 : 4);
function tier(c) { const v = ['str', 'end', 'dex', 'agi', 'mag'].map((k) => (c.st && c.st[k]) || 0).sort((a, b) => b - a); return tierOf((v[0] + v[1] + v[2]) / 3 / 550); }
function lvGateOk(c) {
  if ((c.lv || 1) < LV_GATE_FROM || !LV_NEED[c.lv]) return true;
  try { return !!require('./lvgate').cleared(c, c.lv); } catch (e) { return true; }
}
const canLevel = (c) => c.lv < MAX_LV && c.exc >= need(c) && statsReady(c) && lvGateOk(c);

// ---------------- 狩獵中每 0.5 秒 ----------------
// 真人組隊：同場的人都看得到（不在隊伍裡就是自己）
const crew = (c) => (X.crew ? X.crew(c) : [c]);
const tell = (c, cls, s) => { for (const x of crew(c)) X.log(x, cls, s); };
function tick(c, p) {
  const e = c.ev;
  if (e.near > 0) e.near -= TICK;
  // 真人組隊：隊員不自己觸發，跟著隊長的（自己的倒數停著，離隊後接著算）
  if (X.follower && X.follower(c)) { e.cur = null; e.ask = null; return; }
  if (e.ask) {
    e.ask.t -= TICK;
    if (e.ask.t <= 0) answer(c, c.tactic.mino || 'flee', true);
    return;
  }
  if (e.cur) {
    const k = e.cur.k;
    e.cur.t -= TICK;
    if (k === 'party') {
      if (e.cur.t <= 0 && !c.mons.length) endParty(c);
    } else if (k === 'elite') {
      if (!e.cur.spawned) c.spawnIn = Math.min(c.spawnIn, 1);
      else if (!c.mons.some((m) => m.elite)) e.cur = null; // 逃走或已打倒
      if (e.cur && e.cur.t < -120) e.cur = null;
    } else if (k === 'mino') {
      if (!c.mons.some((m) => m.k === 'mino')) e.cur = null;
    } else if (e.cur.t <= 0) e.cur = null;
    return;
  }
  e.cd -= TICK;
  if (e.cd > 0) return;
  e.cd = EV_GAP[0] + X.rnd() * (EV_GAP[1] - EV_GAP[0]);
  fire(c, p);
}

function fire(c, p) {
  const f = c.loc.f, z = X.area(c);
  // 異端兒說過「後面有縫」：人到位就一定找到（K2→G-2）
  const tip = c.wd && c.wd.xen && c.wd.xen.room;
  if (tip && tip.f === f && tip.zone === (c.loc && c.loc.zone) && f >= 19) { room(c, f, D.floorK(f), tip); return; }
  const ok = Object.entries(EV).filter(([k, v]) => f >= v.f && (!v.to || f <= v.to) && (!v.maxLv || c.lv <= v.maxLv)
    && !(k === 'party' && z.cap <= 1) && !(k === 'mino' && c.cnt.minoSeen && X.rnd() < .5));
  const H_ = require('./hooks'), ep = H_.api.ecoP ? H_.api.ecoP(c) : 0; // 地城的生態：壓力高，強化種的比例變高（事件總頻率不變）
  const lure2 = !!(c.eq && Object.values(c.eq).some((it) => it && it.pas === 'lure2'));
  const wOf = (kk, v) => v.w * (kk === 'elite' ? (1 + ep / 100) * (lure2 ? 1.6 : 1) : 1); // 選蝶：強化種較常出現
  let r = X.rnd() * ok.reduce((a, [kk, v]) => a + wOf(kk, v), 0), k = ok[0][0];
  for (const [kk, v] of ok) { r -= wOf(kk, v); if (r <= 0) { k = kk; break; } }
  const fk = D.floorK(f);
  switch (k) {
    case 'party':
      c.ev.cur = { k, t: 30, kills: 0 };
      tell(c, 'danger ev', '【異常事態】怪物宴會！牆壁接連裂開，怪物一隻接一隻湧了出來！');
      c.spawnIn = 0;
      break;
    case 'elite':
      c.ev.cur = { k, t: 60, spawned: false };
      tell(c, 'rare ev', '【異常事態】空氣變得沉重……附近有吃了同類魔石的「強化種」。');
      break;
    case 'bag': for (const x of crew(c)) bag(x, f, fk); break; // 組隊：每個人各撿到一份
    case 'hurt': {
      // 神意「幫助」進行中：有藥就分；平常仍要腰包 ≥3 瓶才自動分（留點自用）
      const helpWhim = c.wd && c.wd.whim && c.wd.whim.t === 'help' && !c.wd.whim.done;
      const need = helpWhim ? 1 : 3;
      if (c.potions >= need) {
        c.potions--; cnt(c, 'help');
        const fam = FAMILIA[Math.floor(X.rnd() * FAMILIA.length)];
        c.favor.push({ fam, v: Math.round(f * 70 * fk) });
        X.log(c, 'sys ev', `【相遇】${fam}的冒險者受了傷靠在牆邊。你分了一瓶藥水過去。「謝了……回到地面一定答謝你。」`);
        if (H_.api.whimOnHelp) H_.api.whimOnHelp(c);
      } else X.log(c, 'sys ev', '【相遇】一個受傷的冒險者靠在牆邊。你沒有多的藥水，只能指給對方往上的路。');
      break;
    }
    case 'spring':
      for (const x of crew(c)) {
        if (x.hp <= 0) continue;
        const mx = X.stats(x).maxhp, before = x.hp; x.hp = mx;
        X.log(x, 'loot ev', `【發現】岩壁後面藏著一小池泉水，${x === c ? '' : '大家輪流'}喝了之後全身都輕了（+${Math.round(x.hp - before)} HP）。`);
      }
      break;
    case 'room': room(c, f, fk); break;
    case 'mino':
      c.cnt.minoSeen = (c.cnt.minoSeen || 0) + 1;
      c.ev.ask = { k, t: 20 };
      tell(c, 'danger ev', '【異常事態】地面在震動……一頭牛頭人出現在通道的另一頭！牠是中層的怪物，不該在這裡。');
      X.log(c, 'danger ev', `要迎戰還是逃跑？（20 秒後照設定自動：${c.tactic.mino === 'fight' ? '迎戰' : '逃跑'}）`);
      for (const x of crew(c)) if (x !== c) X.log(x, 'danger ev', `隊長 ${c.name} 正在決定要迎戰還是逃跑……`);
      X.emit(`${c.name} 在 B${f} 遇到了不該出現在上層的牛頭人！`);
      break;
  }
}

// 隱藏房間（B19 以後）：寶箱、強化種的巢、古代冒險者的遺物
const ROOM_LOOK = { 19: '巨樹的根縫', 25: '瀑布後面', 28: '骸骨堆的後面', 37: '白色牆壁的裂縫', 38: '岩壁深處', 49: '荒野的岩洞' };
const roomLook = (f) => { let s = '岩壁後面'; for (const [k, v] of Object.entries(ROOM_LOOK)) if (f >= +k) s = v; return s; };
function room(c, f, fk, tip) {
  tip = tip || (c.wd && c.wd.xen && c.wd.xen.room && c.wd.xen.room.f === f && c.wd.xen.room.zone === (c.loc && c.loc.zone) ? c.wd.xen.room : null);
  cnt(c, 'room');
  const guided = !!tip, who = tip && tip.who, r = X.rnd(), where = guided && tip.zn ? tip.zn : roomLook(f);
  if (guided && c.wd && c.wd.xen) { c.wd.xen.room = null; if (c.wd.ver != null) c.wd.ver++; }
  const lead = guided ? `照著${who}說的，你摸到了「${where}」後面的縫——` : `${where}有一個隱藏的房間`;
  if (!guided && r < .3) { // 強化種的巢：直接引出強化種（打倒照一般強化種算）；照提示來的不當陷阱
    c.ev.cur = { k: 'elite', t: 60, spawned: false };
    tell(c, 'rare ev', `【發現】${lead}——地上堆滿了啃過的魔石。裡面的東西抬起了頭。`);
    return;
  }
  for (const x of crew(c)) {
    if (guided ? r < .7 : r < .8) { // 寶箱（照提示：錢稍好、比較常有裝備）
      const v = Math.round(f * 300 * fk * (1 + X.rnd()) * (guided ? 1.35 : 1)); x.money += v;
      X.log(x, 'loot ev', `【發現】${lead}${guided ? '裡面' : '，角落'}放著一個生鏽的寶箱。裡面有 ₣${fmt(v)}。`);
      if (X.rnd() < (guided ? .7 : .5)) { const it = I.makeItem(X.R, { band: I.bandOf(f), q: X.rnd() < (guided ? .35 : .25) ? 'named' : 'rare', f }); X.pickUp(x, it); }
    } else { // 古代冒險者的遺物
      const n = D.rmatName('gold'), q = D.rtierOfF(f); x.bag[n] = (x.bag[n] || 0) + q; x.invVer++;
      X.log(x, 'loot ev', `【發現】${lead}${guided ? '裡面' : '，裡面'}躺著一副很久以前的冒險者的骨骸。手裡握著一塊「${n}」。你替這位前輩闔上了頭盔的面罩。`);
    }
  }
  if (guided) tell(c, 'sys ev', `${who}沒有說錯。縫隙在你身後合上了。`);
}

// 遺落的背包（組隊時每個人各一份）
function bag(c, f, fk) {
  cnt(c, 'bag');
  const r2 = X.rnd();
  if (r2 < .4) { const n = 1 + Math.floor(X.rnd() * 3); const got = X.addPot(c, n); X.log(c, 'loot ev', `【發現】岩縫裡有個被丟下的背包，裡面有 ${n} 瓶回復藥水。${got < n ? '腰包塞不下，你只拿了幾瓶。' : ''}`); }
  else if (r2 < .75) { const v = Math.round(f * 40 * fk * (1 + X.rnd())); c.money += v; X.log(c, 'loot ev', `【發現】一個沾滿灰塵的錢袋，裡面有 ₣${fmt(v)}。`); }
  else { const sk = X.rnd() < .8 ? 'enh' : 'reroll'; c.ws[sk] = (c.ws[sk] || 0) + 1; c.invVer++; X.log(c, 'loot ev', `【發現】被丟下的背包裡有一顆${I.STONES[sk].n}。`); }
}

// 牛頭人：迎戰或逃跑
function answer(c, a, auto) {
  const e = c.ev; if (!e.ask) return '現在沒有要決定的事。';
  e.ask = null;
  const p = X.stats(c);
  if (a !== 'fight') {
    const ok = X.rnd() < clamp(.45 + (p.spd - 50) / 150, .25, .9);
    const cr = crew(c), team = cr.length > 1;
    if (ok) {
      tell(c, 'sys ev', `${auto ? '（自動）' : ''}${team ? `隊長 ${c.name} 喊了一聲「撤！」，大家` : '你'}轉身拚命地跑，牛頭人的咆哮在身後越來越遠……逃掉了。`);
      for (const m of c.mons) if (m) m.gone = 1; // 組隊：共用的怪一起甩掉
      for (const x of cr) { x.mons = []; x.state = 'rest'; }
      return null;
    }
    tell(c, 'danger ev', team ? `${c.name} 想帶大家逃，但牛頭人比你們快——退路被擋住了！只能打了！` : '你想逃，但牛頭人比你快——退路被擋住了！只能打了！');
  } else tell(c, 'danger ev', `${auto ? '（自動）' : ''}${crew(c).length > 1 ? `隊長 ${c.name} 決定迎戰！大家握緊武器，` : '你握緊武器，'}朝牛頭人衝了過去。`);
  e.cur = { k: 'mino', t: 999 };
  X.spawnK(c, 'mino');
  return null;
}

function endParty(c) {
  const e = c.ev, k = e.cur.kills, f = c.loc.f;
  e.cur = null;
  const cr = crew(c), team = cr.length > 1;
  // 組隊時怪比較多比較硬：照人數換算成「一個人打倒的量」來判斷生還偉業和獎勵
  const kk = team ? k / cr.length * 1.5 : k;
  for (const x of cr) {
    if (x.hp <= 0) continue;
    cnt(x, 'party');
    X.log(x, 'loot ev', team ? `怪物宴會結束了。隊伍在宴會中打倒了 ${k} 隻怪物。` : `怪物宴會結束了。你在宴會中打倒了 ${k} 隻怪物。`);
    if (kk >= 6) addExc(x, 1 * excScale(x), '從怪物宴會中生還');
    const v = Math.round(f * 30 * D.floorK(f) * (1 + kk / 6));
    x.money += v;
    X.log(x, 'loot ev', `在怪物留下的殘骸裡找到 ₣${fmt(v)}。`);
    const it = I.rollDrop(X.R, f, true, 1);
    if (it) X.pickUp(x, it);
  }
}

// 新的怪出現時：如果正在等強化種，就把這隻變成強化種
function decorate(c, m) {
  const e = c.ev;
  if (!e.cur || e.cur.k !== 'elite' || e.cur.spawned || m.rare || (D.MON[m.k] && D.MON[m.k].lord)) return;
  e.cur.spawned = true;
  m.elite = true;
  m.hp = m.maxhp = Math.round(m.maxhp * 3);
  m.atk *= 1.4; m.def *= 1.3; m.dex *= 1.1; m.val *= 5; m.lv += 2;
  m.n = '強化種・' + m.n;
  tell(c, 'rare ev', `${m.n} 出現了！眼睛泛著紅光，體型比同類大了一圈。`);
}

// 強化種的偉業：每小時最多 ELITE_EXC_H 次（地城的生態讓強化種變多，偉業不能跟著變快；單人平常一小時 2–3 隻）
const ELITE_EXC_H = 2; // 2026-12-07：使用者回饋強化種給太多（原本 4）
function eliteExcOk(c) {
  const wt = require('./hooks').api.worldTime; let now = Date.now() / 1000;
  if (typeof wt === 'function') { try { const t = wt(); if (t && isFinite(t.sec)) now = t.sec; } catch (e) { /* */ } }
  const L = (c.ev.eex = (c.ev.eex || []).filter((t) => now - t < 3600));
  if (L.length >= ELITE_EXC_H) return false;
  L.push(now); return true;
}
function onKill(c, m) {
  const e = c.ev, f = c.loc.f, before = c.exc;
  cnt(c, 'kill');
  if (e.cur && e.cur.k === 'party' && !m._cok) e.cur.kills++; // 組隊的怪由 coop.kill 算在隊長身上（一隻只算一次）
  if (m.elite) {
    cnt(c, 'elite');
    if (eliteExcOk(c)) addExc(c, 1 * excScale(c), `打倒強化種（${m.n.replace('強化種・', '')}）`);
    const it = I.rollDrop(X.R, f, true, 1); if (it) X.pickUp(c, it);
  }
  if (m.k === 'mino') {
    cnt(c, 'mino');
    const first = c.cnt.mino === 1 && f >= 5 && f <= 9 && c.lv === 1;
    addExc(c, first ? firstVictory(c, 1, 6) : 6, first ? '首次在上層打倒了牛頭人' : '在上層打倒了牛頭人');
    X.emit(`${c.name} 在 B${f} 打倒了牛頭人！`);
  }
  // 補救：若 Lv1 沒改逃跑設定就升級，打倒中層正常牛頭人也能解鎖「英雄願望」（不再永久錯過）
  if (m.k === 'minotaur' && !(c.cnt.mino >= 1)) cnt(c, 'mino');
  if (m.k === 'dragon') addExc(c, 2, '打倒幼龍');
  // 瀕死獲勝：打倒最後一隻時 HP 不到 15%（10 分鐘最多一次）
  const p = X.stats(c);
  if (!c.mons.length && c.hp > 0 && c.hp / p.maxhp < .15 && e.near <= 0) {
    e.near = 600; cnt(c, 'near');
    addExc(c, 1, '在瀕死之中獲勝');
  }
  // 沒拿到本場的大筆偉業，前線上的硬仗也會留下一點痕跡。只認地城真怪，
  // 不靠脫裝或殘血判斷難度；同場的真人照原本的組隊結算，各看自己的前線。
  if (c.exc === before && LV_NEED[c.lv] && f > 0 && needLv(f) === c.lv &&
      f <= c.maxFloor && f >= c.maxFloor - 2 && !c.arena && (m.rare || m.elite) &&
      !m.boss && !m.ext && !m.ecoLord && !m.lord && !m.named && !m.rival) {
    addExc(c, LV_NEED[c.lv] / 1000, `前線歷練：打倒${m.n}`);
  }
}

function onEvade(c) { cnt(c, 'ev'); }
function onHit(c) { cnt(c, 'hit'); }
function clear(c) { c.ev.cur = null; c.ev.ask = null; }

// 出怪上限和速度：怪物宴會時大增；遠征小隊在場也多塞、出得密一點
function capAdd(c) {
  let n = c.ev.cur && c.ev.cur.k === 'party' && c.ev.cur.t > 0 ? 3 : 0;
  try { n += require('./expsquad').capAdd(c) || 0; } catch (e) { /* */ }
  return n;
}
function rateK(c) {
  let k = c.ev.cur && c.ev.cur.k === 'party' && c.ev.cur.t > 0 ? .15 : 1;
  try { const r = require('./expsquad').rateK(c); if (r != null && r !== 1) k *= r; } catch (e) { /* */ }
  return k;
}
// 正在等玩家決定的時候不出新的怪
const paused = (c) => !!c.ev.ask || (c.ev.cur && c.ev.cur.k === 'mino');

// ---------------- 回到地面：答謝 ----------------
function onTown(c) {
  for (const x of c.favor) { c.money += x.v; X.log(c, 'loot', `${x.fam}的人在公會等你：「謝謝你救了我們的人。」收下了謝禮 ₣${fmt(x.v)}。`); }
  c.favor = [];
}

// ---------------- 更新恩惠時：覺醒技能、升級 ----------------
function onUpdate(c) {
  const out = [];
  for (const [k, s] of Object.entries(SKILLS)) {
    if (c.skills.includes(k) || skillProg(c, s) < s.need) continue;
    c.skills.push(k);
    X.log(c, 'feat', `✦ 主神盯著你的背看了很久：「……出現了新的技能。」【${s.n}】${s.d}`);
    X.emit(`${c.name} 覺醒了技能「${s.n}」。`);
    out.push(k);
  }
  if (canLevel(c) && !(c.tactic && c.tactic.lvHold)) levelUp(c); // 暫緩升級：留在這一級多練（2026-12-07）
  return out;
}
function levelUp(c) {
  c.baseL[c.lv] = {};
  for (const k of Object.keys(c.base)) { c.base[k] += c.st[k]; c.baseL[c.lv][k] = c.st[k]; c.st[k] = 0; c.pend[k] = 0; }
  c.exc = 0; c.lv++; c.lvHinted = false;
  c.devPick = (c.devPick === true ? 1 : (Number(c.devPick) || 0)) + 1;
  X.log(c, 'feat lvup', `✦✦ 主神的手停了下來。「……恭喜你。升級了——Lv.${c.lv}。」`);
  X.log(c, 'feat', '能力值歸零。練過的都還在身上（攻擊、防禦、HP ×1.2）。選一個發展能力。');
  X.emit(`${c.name} 升到了 Lv.${c.lv}！`);
  if (X.onAct) X.onAct(c, 'levelup');
  require('./hooks').run('levelUp', c);
}
function pickDev(c, k) {
  const left = c.devPick === true ? 1 : (Number(c.devPick) || 0);
  if (left <= 0) return '現在不能選發展能力。';
  if (!DEV[k] || c.dev.includes(k)) return '不能選這個。';
  c.dev.push(k); c.devPick = left > 1 ? left - 1 : false;
  X.log(c, 'feat', `發展能力「${DEV[k].n}」出現在你的恩惠上。（${DEV[k].d}）`);
  return null;
}

// 中層的關口：Lv 不夠找不到往 B13 的樓梯（自己一個人走）
// 公會的等級門檻（DEEP_PLAN.md）：B13 要 Lv2、B19 要 Lv3、B37 要 Lv4、B49 要 Lv5
// 遠征中（c.solo）：不硬擋——給低等新人練手機會；結束後 soloBack 還原個人進度
const GATE = [[61, 6], [49, 5], [37, 4], [19, 3], [13, MID_LV]];
const needLv = (f) => (GATE.find(([g]) => f >= g) || [0, 1])[1];
const stairLocked = (c, f) => !c.solo && (c.lv || 1) < needLv(f + 1);

function view(c) {
  const e = c.ev;
  clampExc(c);
  const needN = need(c), shown = needN === Infinity ? c.exc : Math.min(c.exc || 0, needN);
  return {
    lv: c.lv, exc: shown, excLog: (c.excLog || []).slice().reverse(), excNeed: needN === Infinity ? null : needN, lvStat: LV_STAT, best: Math.floor(bestStat(c)), canLv: canLevel(c), maxLv: MAX_LV,
    lvGateOk: lvGateOk(c), lvGateNeed: (c.lv || 1) >= LV_GATE_FROM && !!LV_NEED[c.lv],
    excCap: excCap(c) === Infinity ? null : excCap(c), allStatsReady: allStatsReady(c), statsReady: statsReady(c),
    base: Object.fromEntries(Object.entries(c.base).map(([k, v]) => [k, Math.floor(v)])),
    skills: Object.entries(SKILLS).map(([k, s]) => c.skills.includes(k)
      ? { n: s.n, d: s.d, on: true }
      : { hint: s.hint, pct: Math.min(99, Math.floor(skillProg(c, s) / s.need * 100)), ready: skillProg(c, s) >= s.need }),
    dev: c.dev.map((k) => ({ n: DEV[k].n, d: DEV[k].d })),
    devPick: c.devPick ? Object.entries(DEV).filter(([k]) => !c.dev.includes(k)).map(([k, d]) => ({ k, n: d.n, d: d.d })) : null,
    ev: e.ask ? { ask: true, n: EV[e.ask.k].n, d: EV[e.ask.k].d, t: Math.ceil(e.ask.t), def: c.tactic.mino }
      : e.cur ? { n: EV[e.cur.k].n, d: EV[e.cur.k].d, t: e.cur.k === 'party' ? Math.max(0, Math.ceil(e.cur.t)) : null, kills: e.cur.kills } : null,
    favor: c.favor.length, tier: tier(c),
  };
}

module.exports = { WB, wbuff, wbExplore, _room: (c, f) => room(c, f, D.floorK(f)), EV, bind, init, bonus, lowHpK, stOf, lvK, tick, decorate, onKill, onEvade, onHit, clear, capAdd, rateK, paused,
  onTown, onUpdate, pickDev, spillOld, levelUp, answer, view, stairLocked, needLv, canLevel, lvGateOk, firstVictory, migrateVictory, addExc, excCap, clampExc, excScale, skillProg, allStatsReady, statsReady, tier, tierOf, SKILLS, DEV, LV_NEED, EXC_SOFT_GAP, LV_STAT, MID_LV, MAX_LV, LV_GATE_FROM };
