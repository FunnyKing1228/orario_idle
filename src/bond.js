// 歐拉麗・文字掛機版（fun 分支）：絆之物語核心引擎
// 涵蓋：四段羈絆階級、三段多回合互動長談、五大地標歐拉麗約會、完整告白與戀人日常、
// 汰換裝備親手贈予、共同記憶、地城小隊雙人閒聊、高羈絆戰場默契救援／雙人合體連攜技／誓約守護。
'use strict';

const H = require('./hooks');
const D = require('./data');
const WD = require('./worlddata');
const BD = require('./bonddata');

const W = () => require('./world');
const WA = () => W()._api();
const E = () => require('./engine');
const PA = () => require('./party');
const AR = () => require('./arts');
const CHR = () => { try { return require('./chronicle'); } catch (_) { return null; } };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rnd = () => H.api.rnd();
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const log = (c, cls, s) => H.api.log(c, cls, s);

function ensure(c) {
  if (!c) return null;
  if (!c.bonds || typeof c.bonds !== 'object') c.bonds = { map: {}, lover: null, scene: null, children: [] };
  if (!c.bonds.map || typeof c.bonds.map !== 'object') c.bonds.map = {};
  if (c.bonds.lover === undefined) c.bonds.lover = null;
  if (c.bonds.scene === undefined) c.bonds.scene = null;
  if (!Array.isArray(c.bonds.children)) c.bonds.children = [];
  return c.bonds;
}
function bump(c) {
  const b = ensure(c);
  if (b) b._ver = (b._ver || 0) + 1;
}

function recOf(c, nid) {
  const b = ensure(c); if (!b || !nid) return null;
  const k = String(nid);
  if (!b.map[k]) {
    b.map[k] = {
      runs: 0, coKills: 0, kills: 0, lords: [], savedMe: 0, iSaved: 0,
      heart: 0, stories: [], dates: [], dateCount: 0, lastDateDay: 0,
      tags: [], gifts: { weapon: null, armor: null, acc: null }, keepsake: null,
    };
  }
  const r = b.map[k];
  if (!Array.isArray(r.lords)) r.lords = [];
  if (!Array.isArray(r.stories)) r.stories = [];
  if (!Array.isArray(r.dates)) r.dates = [];
  if (!Array.isArray(r.tags)) r.tags = [];
  if (!r.gifts || typeof r.gifts !== 'object') r.gifts = { weapon: null, armor: null, acc: null };
  return r;
}

function npcById(id) {
  try { return W()._ml.npcById(String(id)); } catch (_) { return null; }
}
function isAliveNpc(n) { return !!(n && n.st !== 'dead'); }
function affOf(c, n) {
  if (!c || !n) return 0;
  try {
    const api = WA();
    if (api && api.affOf) return Math.round(api.affOf(c, n));
  } catch (_) { /* */ }
  return Math.round((c.wd && c.wd.aff && c.wd.aff[n.id]) || 0);
}
function addAff(c, n, dv) {
  if (!c || !n || !dv) return;
  try {
    const api = WA();
    if (api && api.addAff) { api.addAff(c, n, dv); return; }
  } catch (_) { /* */ }
  if (c.wd) { c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = clamp(Math.round((c.wd.aff[n.id] || 0) + dv), -100, 100); c.wd.ver = (c.wd.ver || 0) + 1; }
}
function curDay() { try { return W().clock().day; } catch (_) { return 1; } }
function famN(k) { try { return WA().famN(k); } catch (_) { return (WD.FAMS[k] && WD.FAMS[k].n) || '無所屬'; } }

function tierOf(c, n) {
  const b = ensure(c);
  const a = affOf(c, n);
  const isLover = !!(b && b.lover && String(b.lover.id) === String(n.id));
  let t = BD.TIERS[0];
  for (const x of BD.TIERS) if (a >= x.min) t = x;
  return { ...t, isLover, aff: a, label: isLover ? '誓約戀人' : t.n };
}

function fillTxt(tpl, c, n, rec) {
  const vars = {
    n: n ? n.n : '',
    fam: n ? famN(n.fam) : '',
    wt: n ? (WD.WEAPN[n.wt] || '武器') : '武器',
    best: n ? (n.best || 1) : 1,
    me: c ? c.name : '冒險者',
    runs: Math.max(1, (rec && rec.runs) || 1),
    lord: (rec && rec.lords && rec.lords[rec.lords.length - 1]) || '樓層主',
  };
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

function pushTag(rec, tag) {
  if (!tag) return;
  if (!rec.tags.includes(tag)) {
    rec.tags.push(tag);
    if (rec.tags.length > 6) rec.tags.shift();
  }
}

const NEED_KILLS = { s2: 150, s3: 1500, confess: 10000 };

function nextStoryStage(c, n) {
  const rec = recOf(c, n.id);
  const a = affOf(c, n);
  const ck = rec.coKills || 0;
  const isLover = !!(c.bonds && c.bonds.lover && String(c.bonds.lover.id) === String(n.id));
  if (a >= 30 && !rec.stories.includes('s1')) return 's1';
  if (a >= 60 && ck >= NEED_KILLS.s2 && rec.stories.includes('s1') && !rec.stories.includes('s2')) return 's2';
  if (a >= 85 && ck >= NEED_KILLS.s3 && rec.stories.includes('s2') && !rec.stories.includes('s3')) return 's3';
  if (isLover && rec.stories.includes('s3') && !rec.stories.includes('s4')) return 's4';
  return null;
}

function canDate(c, n) {
  if (!c || !n || !isAliveNpc(n)) return { ok: false, why: '對方現在不在。' };
  if (['exp', 'hurt', 'abroad', 'sos'].includes(n.st)) return { ok: false, why: '對方現在沒空赴約。' };
  const a = affOf(c, n);
  if (a < 60) return { ok: false, why: '好感度達 60（摯友）才能邀約約會。' };
  const rec = recOf(c, n.id);
  if (!rec.stories.includes('s1')) return { ok: false, why: '先完成第一段深度長談，彼此更熟絡後再邀約吧。' };
  const ck = rec.coKills || 0;
  if (ck < NEED_KILLS.s2) return { ok: false, why: `先一起打倒至少 ${fmt(NEED_KILLS.s2)} 隻怪物（目前 ${fmt(ck)}/${fmt(NEED_KILLS.s2)}）。` };
  if (rec.lastDateDay === curDay()) return { ok: false, why: '今天已經一起約會過了，留點期待給明天吧。' };
  return { ok: true };
}

function canConfess(c, n) {
  const b = ensure(c);
  if (!n || !isAliveNpc(n)) return { ok: false, why: '對象不存在。' };
  if (b.lover) return { ok: false, why: String(b.lover.id) === String(n.id) ? '你們已經是誓約戀人了。' : '你身邊已經有誓約戀人了。' };
  const a = affOf(c, n);
  if (a < 90) return { ok: false, why: `需要好感度 90 以上（目前 ${a}）。` };
  const rec = recOf(c, n.id);
  if (!rec.stories.includes('s2')) return { ok: false, why: '先完成前兩段深度長談，好好聽聽對方的心聲。' };
  const ck = rec.coKills || 0;
  if (ck < NEED_KILLS.confess) return { ok: false, why: `至少一起打倒 ${fmt(NEED_KILLS.confess)} 隻怪物（目前 ${fmt(ck)}/${fmt(NEED_KILLS.confess)}）。` };
  if ((rec.dateCount || 0) < 4) return { ok: false, why: `至少一起約會 4 次（目前 ${rec.dateCount || 0}/4）。` };
  if ((rec.dates || []).length < 3) return { ok: false, why: `需去過至少 3 個不同約會地標（目前 ${(rec.dates || []).length}/3）。` };
  if ((rec.heart || 0) < 80) return { ok: false, why: `心動值需達 80（目前 ${rec.heart || 0}/80，透過長談與約會慢慢累積）。` };
  return { ok: true };
}

// ---------------- 1. 深度長談（三段＋戀人誓約之夜） ----------------
function startStory(c, nid, reqStage) {
  if (!c.loc || !c.loc.town) return '回到歐拉麗地面再靜下心來長談吧。';
  const n = npcById(nid); if (!isAliveNpc(n)) return '找不到這位冒險者。';
  if (['exp', 'abroad', 'sos'].includes(n.st)) return `${n.n} 目前不在城裡，等歸來再聊吧。`;
  const rec = recOf(c, n.id);
  const avail = nextStoryStage(c, n);
  const stage = reqStage || avail;
  if (!stage) return '目前沒有新的深度長談可觸發，多一起打怪並提升好感度試試。';
  const a = affOf(c, n), ck = rec.coKills || 0;
  const isLover = !!(c.bonds.lover && String(c.bonds.lover.id) === String(n.id));
  if (stage === 's1' && a < 30) return '好感度 30（熟識）解鎖第一段深度長談。';
  if (stage === 's2' && (a < 60 || ck < NEED_KILLS.s2 || !rec.stories.includes('s1'))) return `需好感度 60、完成第一段長談，並一起打倒 ${fmt(NEED_KILLS.s2)} 隻怪物（目前 ${fmt(ck)}/${fmt(NEED_KILLS.s2)}）。`;
  if (stage === 's3' && (a < 85 || ck < NEED_KILLS.s3 || !rec.stories.includes('s2'))) return `需好感度 85、完成第二段長談，並一起打倒 ${fmt(NEED_KILLS.s3)} 隻怪物（目前 ${fmt(ck)}/${fmt(NEED_KILLS.s3)}）。`;
  if (stage === 's4' && !isLover) return '成為誓約戀人後才可開啟「誓約之夜」。';
  const pack = BD.STORIES[n.pers] || BD.STORIES.friendly;
  const sc = pack[stage]; if (!sc) return '找不到對應劇本。';
  const b = ensure(c);
  b.scene = {
    kind: 'story', nid: String(n.id), n: n.n, pers: WD.PERS[n.pers] ? WD.PERS[n.pers].n : '',
    stage, title: sc.title, place: sc.place, step: 1,
    replay: rec.stories.includes(stage),
    lines: [{ who: 'scene', text: fillTxt(sc.open, c, n, rec) }],
    opts: sc.q1.map((o) => ({ k: o.k, label: o.label })),
  };
  return null;
}

// ---------------- 2. 歐拉麗約會 ----------------
function startDate(c, nid, venueKey) {
  if (!c.loc || !c.loc.town) return '回歐拉麗地面才能赴約。';
  const n = npcById(nid);
  const chk = canDate(c, n); if (!chk.ok) return chk.why;
  const venue = BD.DATES.find((v) => v.k === venueKey) || BD.DATES[0];
  if (c.money < venue.cost) return `這趟約會需要 ₣${fmt(venue.cost)}，法利不夠。`;
  c.money -= venue.cost;
  const rec = recOf(c, n.id);
  rec.lastDateDay = curDay();
  const b = ensure(c);
  b.scene = {
    kind: 'date', nid: String(n.id), n: n.n, pers: WD.PERS[n.pers] ? WD.PERS[n.pers].n : '',
    venue: venue.k, title: `${venue.ic} ${venue.n}`, place: venue.n, step: 1,
    matched: venue.bestPers.includes(n.pers),
    lines: [{ who: 'scene', text: fillTxt(venue.open, c, n, rec) }],
    opts: venue.s1.map((o) => ({ k: o.k, label: o.label })),
  };
  return null;
}

// ---------------- 3. 正式告白 ----------------
function startConfess(c, nid) {
  if (!c.loc || !c.loc.town) return '回到歐拉麗地面再慎重地向對方開口吧。';
  const n = npcById(nid);
  const chk = canConfess(c, n); if (!chk.ok) return chk.why;
  const rec = recOf(c, n.id);
  const cf = BD.CONFESS[n.pers] || BD.CONFESS.friendly;
  const b = ensure(c);
  b.scene = {
    kind: 'confess', nid: String(n.id), n: n.n, pers: WD.PERS[n.pers] ? WD.PERS[n.pers].n : '',
    title: '💍 巴別塔下的告白', place: '歐拉麗・星光與燈火之下', step: 1,
    lines: [{ who: 'scene', text: fillTxt(cf.prelude, c, n, rec) }],
    opts: [
      { k: 'direct', label: '「不只是戰友——我喜歡你，想以戀人的身分陪在你身邊。」' },
      { k: 'steady', label: '「走過這麼多層迷宮，我最想每天並肩回去的人就是你。」' },
      { k: 'vow', label: '「把今後的日子交給我吧，無論迷宮多深，我都想守著你。」' },
    ],
  };
  return null;
}

// ---------------- 推進互動劇場選項 ----------------
function replyScene(c, ch) {
  const b = ensure(c), s = b && b.scene;
  if (!s) return '目前沒有進行中的對話。';
  const n = npcById(s.nid); if (!isAliveNpc(n)) { b.scene = null; return '對方已不在。'; }
  const rec = recOf(c, n.id);

  if (s.kind === 'story') {
    const pack = BD.STORIES[n.pers] || BD.STORIES.friendly;
    const sc = pack[s.stage]; if (!sc) { b.scene = null; return null; }
    if (s.step === 1) {
      const opt = sc.q1.find((o) => o.k === ch) || sc.q1[0];
      s.lines.push({ who: 'me', text: opt.label });
      s.lines.push({ who: 'npc', text: fillTxt(opt.reply, c, n, rec) });
      s.lines.push({ who: 'scene', text: fillTxt(sc.mid, c, n, rec) });
      if (!s.replay) {
        addAff(c, n, Math.max(2, Math.round((opt.aff || 5) * 0.45)));
        rec.heart = clamp((rec.heart || 0) + Math.max(2, Math.round((opt.heart || 5) * 0.45)), 0, 100);
        pushTag(rec, opt.tag);
      }
      s.step = 2;
      s.opts = sc.q2.map((o) => ({ k: o.k, label: o.label }));
      return null;
    }
    if (s.step === 2) {
      const opt = sc.q2.find((o) => o.k === ch) || sc.q2[0];
      s.lines.push({ who: 'me', text: opt.label });
      s.lines.push({ who: 'npc', text: fillTxt(opt.reply, c, n, rec) });
      if (!s.replay) {
        addAff(c, n, Math.max(2, Math.round((opt.aff || 5) * 0.45)));
        rec.heart = clamp((rec.heart || 0) + Math.max(3, Math.round((opt.heart || 6) * 0.45)), 0, 100);
        pushTag(rec, opt.tag);
        if (!rec.stories.includes(s.stage)) rec.stories.push(s.stage);
        let rewardMsg = `與 ${n.n} 完成了深度長談〈${sc.title}〉（好感 ${affOf(c, n)}・心動 ${rec.heart}）`;
        // 完成 s3 過命之交長談：解鎖羈絆信物與雙人連攜
        if (s.stage === 's3') {
          const cf = BD.CONFESS[n.pers] || BD.CONFESS.friendly;
          if (!rec.keepsake) rec.keepsake = { ...cf.keepsake };
          rewardMsg += `，解鎖雙人合體連攜技並收到羈絆信物「${rec.keepsake.n}」`;
          const chr = CHR();
          if (chr) chr.recordPersonal(c, 'bond_s3_' + n.id, `與 ${n.n} 結為過命之交，收下信物「${rec.keepsake.n}」。`, 'bond');
        }
        s.lines.push({ who: 'sys', text: rewardMsg });
        log(c, 'feat', `【絆之物語】${rewardMsg}。`);
      } else {
        s.lines.push({ who: 'sys', text: `（回憶重溫：〈${sc.title}〉）` });
      }
      s.step = 'done';
      s.opts = [];
      return null;
    }
  }

  if (s.kind === 'date') {
    const venue = BD.DATES.find((v) => v.k === s.venue) || BD.DATES[0];
    if (s.step === 1) {
      const opt = venue.s1.find((o) => o.k === ch) || venue.s1[0];
      s.lines.push({ who: 'me', text: opt.label });
      s.lines.push({ who: 'npc', text: fillTxt(opt.ok, c, n, rec) });
      const bonus = s.matched ? 2 : 0;
      addAff(c, n, Math.max(1, Math.round((opt.aff || 4) * 0.4)));
      rec.heart = clamp((rec.heart || 0) + Math.max(3, Math.round((opt.heart || 8) * 0.5)) + bonus, 0, 100);
      s.step = 2;
      s.opts = venue.s2.map((o) => ({ k: o.k, label: o.label }));
      return null;
    }
    if (s.step === 2) {
      const opt = venue.s2.find((o) => o.k === ch) || venue.s2[0];
      s.lines.push({ who: 'me', text: opt.label });
      s.lines.push({ who: 'npc', text: fillTxt(opt.ok, c, n, rec) });
      const bonus = s.matched ? 2 : 0;
      addAff(c, n, Math.max(1, Math.round((opt.aff || 4) * 0.4)));
      rec.heart = clamp((rec.heart || 0) + Math.max(4, Math.round((opt.heart || 9) * 0.5)) + bonus, 0, 100);
      rec.dateCount = (rec.dateCount || 0) + 1;
      if (!rec.dates.includes(venue.k)) rec.dates.push(venue.k);
      const mood = s.matched ? '對方似乎非常喜歡這個地點！' : '兩人度過了難忘的一段時光。';
      const summary = `與 ${n.n} 在「${venue.n}」約會結束——${mood}（好感 ${affOf(c, n)}・心動 ${rec.heart}）`;
      s.lines.push({ who: 'sys', text: summary });
      log(c, 'sys npc', `【歐拉麗約會】${summary}`);
      s.step = 'done';
      s.opts = [];
      return null;
    }
  }

  if (s.kind === 'confess') {
    const cf = BD.CONFESS[n.pers] || BD.CONFESS.friendly;
    const chosen = (s.opts || []).find((o) => o.k === ch) || (s.opts && s.opts[0]);
    if (chosen) s.lines.push({ who: 'me', text: chosen.label });
    s.lines.push({ who: 'npc', text: fillTxt(cf.accept, c, n, rec) });
    const day = curDay();
    rec.heart = 100;
    addAff(c, n, 15);
    if (!rec.keepsake) rec.keepsake = { ...cf.keepsake };
    b.lover = {
      id: String(n.id),
      n: n.n,
      sinceDay: day,
      keepsake: { ...rec.keepsake },
      lastLetterDay: day,
      lastHomeDay: 0,
      godReacted: false,
    };
    pushTag(rec, '誓約戀人');
    const summary = `你與 ${n.n} 正式結為誓約戀人！收下定情信物「${rec.keepsake.n}」，解鎖戀人專屬「誓約之夜」長談、歸來迎候與戰場「誓約守護」。`;
    s.lines.push({ who: 'sys', text: summary });
    log(c, 'loot ev', `【誓約戀人】${summary}`);
    // 寫入年代記與眷族主神驚喜反應
    const chr = CHR();
    if (chr) chr.recordPersonal(c, 'lover_' + n.id + '_' + day, `在巴別塔的星光下與 ${n.n} 結為誓約戀人，收下「${rec.keepsake.n}」。`, 'bond');
    const godKey = (c.wd && c.wd.god) || '';
    if (godKey && WD.FAMS[godKey]) {
      const gLine = (BD.GOD_REACT[godKey] || BD.GOD_REACT._def).replace(/\{ln\}/g, n.n);
      log(c, 'sys npc', `【${WD.FAMS[godKey].god}】${gLine}`);
      b.lover.godReacted = true;
    }
    s.step = 'done';
    s.opts = [];
    return null;
  }
  return null;
}

function closeScene(c) {
  const b = ensure(c);
  if (b) b.scene = null;
  return null;
}

function breakup(c, nid) {
  if (!c.loc || !c.loc.town) return '回到地面再好好當面道別吧。';
  const b = ensure(c);
  if (!b.lover || String(b.lover.id) !== String(nid)) return '目前沒有與對方訂下戀人誓約。';
  const n = npcById(nid);
  const rec = recOf(c, nid);
  const cf = n ? (BD.CONFESS[n.pers] || BD.CONFESS.friendly) : BD.CONFESS.friendly;
  b.lover = null;
  if (rec) rec.heart = Math.max(25, (rec.heart || 60) - 35);
  if (n) log(c, 'sys npc', `【道別】${fillTxt(cf.breakup, c, n, rec)}`);
  else log(c, 'sys', '你們平靜地道別，各自回到原本的步伐。');
  return null;
}

// ---------------- 4. 親手贈予「汰換裝備」給 NPC（真正穿上並強化實戰） ----------------
const GIFT_CAT = { weapon: 'weapon', armor: 'armor', helm: 'armor', shield: 'armor', boots: 'armor', gloves: 'armor', ring: 'acc', amulet: 'acc', cloak: 'acc' };
const Q_SCORE = { common: 1, good: 1.25, rare: 1.6, fine: 2.1, named: 2.7, violet: 3.1, myth: 3.6 };

function itemGiftScore(it) {
  if (!it) return 0;
  const band = Math.max(1, it.band || Math.ceil((it.f || 1) / 2));
  const qk = Q_SCORE[it.q] || 1;
  const plus = 1 + (it.plus || 0) * 0.06;
  return Math.round(band * 10 * qk * plus);
}

function giftEquip(c, nid, itemId) {
  if (!c.loc || !c.loc.town) return '回歐拉麗地面再把裝備親手交給對方吧。';
  const n = npcById(nid); if (!isAliveNpc(n)) return '找不到這位冒險者。';
  if (['exp', 'abroad', 'sos'].includes(n.st)) return `${n.n} 目前不在城裡。`;
  if (affOf(c, n) < 30) return '好感度 30（熟識）以上對方才好意思收下你的裝備。';
  const idx = (c.inv || []).findIndex((x) => x && String(x.id) === String(itemId));
  if (idx < 0) return '背包裡找不到這件裝備。';
  const it = c.inv[idx];
  if (it.locked) return '這件裝備已上鎖，先解鎖再贈送。';
  const cat = GIFT_CAT[it.slot];
  if (!cat) return '這類物品無法裝備給隊友。';
  const npcWt = n.wt === 'mage' ? 'staff' : n.wt;
  if (cat === 'weapon' && it.sub && it.sub !== npcWt) {
    return `${n.n} 慣用${WD.WEAPN[n.wt] || n.wt}，這把武器用不順手。`;
  }
  const rec = recOf(c, n.id);
  const sc = itemGiftScore(it);
  const prev = rec.gifts[cat];
  const upgraded = !prev || sc >= (prev.score || 0);
  c.inv.splice(idx, 1);
  if (upgraded) {
    rec.gifts[cat] = {
      n: it.name || '裝備',
      q: it.q || 'common',
      band: it.band || Math.ceil((it.f || 1) / 2),
      plus: it.plus || 0,
      slot: it.slot,
      score: sc,
    };
  }
  const isHigh = it.q === 'myth' || it.q === 'violet' || it.q === 'named';
  const affGain = isHigh ? 5 : it.q === 'fine' || it.q === 'rare' ? 3 : 2;
  const heartGain = isHigh ? 4 : it.q === 'fine' || it.q === 'rare' ? 2 : 1;
  addAff(c, n, affGain);
  rec.heart = clamp((rec.heart || 0) + heartGain, 0, 100);
  const react = isHigh
    ? `「這、這可是連公會拍賣場都搶破頭的好傢伙……你真的送我？我一定會用它替你開出深層的路！」`
    : upgraded
      ? `「手感真順！比我原本那件趁手多了，下次下地城就靠它了！」`
      : `「你的心意我收下了，我會好好收著保養！」`;
  log(c, 'loot ev', `【贈裝】你將「${it.name}${it.plus ? ' +' + it.plus : ''}」親手送給 ${n.n}。${react}（好感 ${affOf(c, n)}・心動 ${rec.heart}）`);
  return null;
}

// 計算某位 NPC 隊友因「贈裝＋戀人光環」獲得的實戰加成（平和可控，上限 +18% 裝備 + 5% 戀人）
function allyBondBonus(c, nid, npcObj) {
  if (!c || !nid || !c.bonds) return { atkK: 1, defK: 1, hpK: 1, items: [], isLover: false, aff: 0 };
  const rec = c.bonds.map && c.bonds.map[String(nid)];
  const isLover = !!(c.bonds.lover && String(c.bonds.lover.id) === String(nid));
  const n = npcObj || npcById(nid);
  const aff = n ? affOf(c, n) : 0;
  let atkB = 0, defB = 0, hpB = 0;
  const items = [];
  if (rec && rec.gifts) {
    for (const [cat, g] of Object.entries(rec.gifts)) {
      if (!g) continue;
      items.push(g);
      const mag = clamp((g.score || 10) / 1400, 0.02, 0.08); // 單格最多 +8%
      if (cat === 'weapon') atkB += mag;
      else if (cat === 'armor') { defB += mag; hpB += mag; }
      else { atkB += mag * 0.5; defB += mag * 0.5; hpB += mag * 0.5; }
    }
  }
  const lovB = isLover ? 0.05 : (aff >= 85 ? 0.03 : 0);
  return {
    atkK: 1 + Math.min(0.18, atkB) + lovB,
    defK: 1 + Math.min(0.18, defB) + lovB,
    hpK: 1 + Math.min(0.18, hpB) + lovB,
    items,
    isLover,
    aff,
  };
}

// ---------------- 5. 共同記憶、戀人歸來迎候與酒館對話增強 ----------------
function onPartyEnter(c) {
  if (!c || !c.party || !c.party.mem) return;
  const b = ensure(c);
  b._vowUsed = false;
  b._banterCd = 55 + Math.floor(rnd() * 40);
  b._comboCd = 12;
  b._chaseCd = 0;
  b._rescueCd = 0;
  for (const a of c.party.mem) {
    const rec = recOf(c, a.id);
    if (rec) rec.runs = (rec.runs || 0) + 1;
  }
  bump(c);
}

function onPartyKill(c, m) {
  if (!c || !m || !c.party || !c.party.mem || !c.party.mem.length) return;
  const strong = !!(m.elite || m.rare || m.boss || m.ext || m.k === 'mino');
  let needBump = strong;
  for (const a of c.party.mem) {
    if (a.ko) continue;
    const rec = recOf(c, a.id);
    if (!rec) continue;
    rec.coKills = (rec.coKills || 0) + 1;
    if (rec.coKills === NEED_KILLS.s2 || rec.coKills === NEED_KILLS.s3 || rec.coKills === NEED_KILLS.confess || rec.coKills % 20 === 0) needBump = true;
    if (strong) {
      rec.kills = (rec.kills || 0) + 1;
      if ((m.ext || m.boss) && m.n && !rec.lords.includes(m.n)) {
        rec.lords.push(m.n);
        if (rec.lords.length > 8) rec.lords.shift();
      }
    }
  }
  if (needBump) bump(c);
}

function onAllySavedMe(c, a) {
  if (!c || !a) return;
  const rec = recOf(c, a.id);
  if (rec) {
    rec.savedMe = (rec.savedMe || 0) + 1;
    rec.heart = clamp((rec.heart || 0) + 1, 0, 100);
    bump(c);
  }
}

function onTownReturn(c, statsBefore) {
  if (!c || !c.bonds || !c.bonds.lover) return;
  const lov = c.bonds.lover;
  const n = npcById(lov.id);
  if (!isAliveNpc(n)) return;
  const day = curDay();
  const cf = BD.CONFESS[n.pers] || BD.CONFESS.friendly;
  const rec = recOf(c, n.id);
  const p = E().stats(c);
  const hurt = (statsBefore && statsBefore.hpRatio < 0.55) || (c.hp < p.maxhp * 0.55);
  const bigWin = !!(statsBefore && statsBefore.kills >= 20);
  if (lov.lastHomeDay !== day || hurt) {
    lov.lastHomeDay = day;
    const line = hurt ? cf.home[1] : bigWin ? cf.home[2] : cf.home[0];
    log(c, 'sys npc', `【戀人迎候】回到地面時，${n.n} 早已等在街口迎上來：${fillTxt(line, c, n, rec)}`);
    if (hurt && c.hp < p.maxhp) c.hp = Math.min(p.maxhp, Math.round(c.hp + p.maxhp * 0.15));
  }
  // 每隔 3 個世界日偶發收到戀人手箋＋小補藥
  if (day - (lov.lastLetterDay || 0) >= 3 && rnd() < 0.45) {
    lov.lastLetterDay = day;
    c.potions = (c.potions || 0) + 1;
    log(c, 'loot ev', `【戀人手箋】${fillTxt(cf.letter, c, n, rec)}（獲得回復藥 ×1）`);
  }
  // 孩子自然成長推進＋溫馨回家互動
  syncChildGrowth(c);
  const young = (c.bonds.children || []).find((ch) => !ch.grown);
  if (young && rnd() < 0.45) {
    const line = pick(BD.CHILD_HOME).replace(/\{child\}/g, young.n).replace(/\{lov\}/g, n.n).replace(/\{me\}/g, c.name);
    log(c, 'sys love', `【小家庭】${line}`);
  }
}

// ---------------- 5B. 歐拉麗下一代養育系統（迎來新生命 → 親子陪伴成長 → 成年禮成為可組隊活體 NPC！） ----------------
const CHILD_WTS = ['sword', 'dagger', 'spear', 'heavy', 'bow', 'staff', 'fist'];

function childStageOf(pts) {
  let st = BD.CHILD_STAGES[0];
  for (const s of BD.CHILD_STAGES) if ((pts || 0) >= s.need) st = s;
  return st;
}

function canHaveChild(c) {
  const b = ensure(c);
  if (!b.lover) return { ok: false, why: '需要先與心愛之人結為誓約戀人。' };
  const n = npcById(b.lover.id);
  if (!isAliveNpc(n)) return { ok: false, why: '戀人目前不在。' };
  if (b.children.length >= 2) return { ok: false, why: '家裡已經有兩位孩子了，先把心思留給現在的家人吧。' };
  const days = Math.max(1, curDay() - (b.lover.sinceDay || curDay()) + 1);
  const rec = recOf(c, b.lover.id);
  const hasVow = !!(rec && rec.stories && rec.stories.includes('s4'));
  if (days < 3 && !hasVow) return { ok: false, why: `需與戀人相伴滿 3 天或完成「誓約之夜」（目前第 ${days} 天）。` };
  if (b.children.some((x) => !x.grown)) return { ok: false, why: '等現在的小寶貝長大成人、獨當一面後，再考慮迎接第二胎吧。' };
  return { ok: true };
}

function graduateChild(c, ch) {
  if (!c || !ch || ch.grown) return null;
  const api = WA(), Wobj = W().W;
  const day = curDay();
  const lovNpc = npcById(ch.parentId);
  const famKey = (c.wd && c.wd.god) || (lovNpc && lovNpc.fam) || 'hestia';
  const nid = `pcch_${c.id}_${ch.seq || Date.now().toString(36)}`;
  const startLv = clamp(Math.floor(((c.lv || 1) + ((lovNpc && lovNpc.lv) || 1)) / 4), 1, 3);
  const alias = `${c.name}與${ch.parentN}之子`;
  const style = `在歐拉麗長大、繼承了 ${c.name} 與 ${ch.parentN} 意志的新世代冒險者`;
  const intro = `終於能和你們並肩踏進地下城了！看我這身本事！`;
  let npc = null;
  try {
    npc = api.mkNpc([nid, ch.n, famKey, startLv, ch.wt || 'sword', ch.pers || 'friendly', style, intro, alias, 'Next Generation']);
    npc.gq = Math.round((1.18 + Math.min(0.45, (ch.trainN || 0) * 0.08)) * 100) / 100;
    npc.isChildOf = String(c.id);
    npc.parentId = String(ch.parentId);
    npc.childParents = `${c.name} × ${ch.parentN}`;
    if (Wobj && Array.isArray(Wobj.npcs)) {
      if (!Wobj.npcs.some((x) => String(x.id) === nid)) Wobj.npcs.push(npc);
      Wobj.ver = (Wobj.ver || 0) + 1;
    }
    if (c.wd) {
      c.wd.met = c.wd.met || {}; c.wd.aff = c.wd.aff || {};
      c.wd.met[nid] = 1; c.wd.aff[nid] = 100;
      c.wd.ver = (c.wd.ver || 0) + 1;
    }
    if (api.addNews) api.addNews(`【新世代】${c.name} 與 ${ch.parentN} 撫養長大的孩子「${ch.n}」今日在公會登錄成為正式冒險者（${famN(famKey)}・Lv.${startLv}）！`, 'fam', true);
  } catch (_) { /* */ }

  ch.grown = true;
  ch.pts = 9;
  ch.npcId = nid;
  ch.gradDay = day;
  ch.diary.push(`第 ${day} 天：通過公會登錄成為正式冒險者（Lv.${startLv}），終於能跟雙親並肩下地城！`);
  if (ch.diary.length > 8) ch.diary.shift();
  const chr = CHR();
  if (chr) chr.recordPersonal(c, 'child_grad_' + ch.id, `孩子「${ch.n}」正式在歐拉麗成年登錄成為冒險者，繼承了雙親的意志！`, 'bond');
  log(c, 'loot ev', `【新世代成年禮】你的孩子「${ch.n}」正式領受恩惠、在公會登錄成為 ${famN(famKey)} 的正式冒險者（Lv.${startLv}・${WD.WEAPN[ch.wt] || ch.wt}）！現在已可在「隊伍 › 編組」邀孩子一家三口同闖迷宮！`);
  bump(c);
  return npc;
}

function syncChildGrowth(c) {
  const b = ensure(c);
  if (!b || !b.children.length) return;
  const day = curDay();
  let changed = false;
  for (const ch of b.children) {
    if (ch.grown) continue;
    const gap = Math.floor((day - (ch.lastAutoDay || ch.bornDay || day)) / 2);
    if (gap > 0) {
      ch.lastAutoDay = (ch.lastAutoDay || ch.bornDay || day) + gap * 2;
      ch.pts = Math.min(9, (ch.pts || 0) + gap);
      changed = true;
      if (ch.pts >= 9) graduateChild(c, ch);
    }
  }
  if (changed) bump(c);
}

function startChild(c, rawName, reqWt) {
  if (!c.loc || !c.loc.town) return '回到歐拉麗地面再與戀人商量新生命的事吧。';
  const chk = canHaveChild(c); if (!chk.ok) return chk.why;
  const name = String(rawName || '').trim().replace(/\s+/g, '');
  if (!name || name.length > 10) return '幫孩子取個 1～10 字的好名字吧（不可含空白）。';
  const b = ensure(c);
  const lov = b.lover, lovNpc = npcById(lov.id);
  const myWt = (E().gw(c) && E().gw(c).t) || 'sword';
  const lovWt = lovNpc ? (lovNpc.wt === 'mage' ? 'staff' : lovNpc.wt) : myWt;
  const wt = CHILD_WTS.includes(reqWt) ? reqWt : pick([myWt, lovWt]);
  const day = curDay();
  const seq = b.children.length + 1;
  const ch = {
    id: `ch_${c.id}_${seq}_${day}`,
    seq,
    n: name,
    parentId: String(lov.id),
    parentN: lov.n,
    wt,
    pers: (lovNpc && lovNpc.pers) || 'friendly',
    persScore: {},
    bornDay: day,
    pts: 0,
    trainN: 0,
    lastCareDay: 0,
    lastAutoDay: day,
    diary: [`第 ${day} 天：${c.name} 與 ${lov.n} 在歐拉麗迎來了新生命「${name}」！`],
    grown: false,
    npcId: null,
  };
  b.children.push(ch);
  const chr = CHR();
  if (chr) chr.recordPersonal(c, 'child_born_' + ch.id, `與 ${lov.n} 在歐拉麗迎來了孩子「${name}」。`, 'bond');
  log(c, 'loot love', `【新生命誕生】你與 ${lov.n} 在歐拉麗迎來了孩子「${name}」（預期武器：${WD.WEAPN[wt] || wt}）！快去「歐拉麗 › 💞 羈絆冊」陪伴孩子成長吧！`);
  const godKey = (c.wd && c.wd.god) || '';
  if (godKey && WD.FAMS[godKey]) {
    const gLine = (BD.GOD_CHILD_REACT[godKey] || BD.GOD_CHILD_REACT._def).replace(/\{child\}/g, name).replace(/\{lov\}/g, lov.n);
    log(c, 'sys npc', `【${WD.FAMS[godKey].god}】${gLine}`);
  }
  bump(c);
  return null;
}

function careChild(c, childId, act) {
  if (!c.loc || !c.loc.town) return '回地面才能陪伴孩子喔。';
  const b = ensure(c);
  const ch = b.children.find((x) => x.id === String(childId));
  if (!ch) return '找不到這位孩子。';
  if (ch.grown) return `${ch.n} 已經長大成人成為正式冒險者了，可以直接編進隊伍一起下地城！`;
  const day = curDay();
  if (ch.lastCareDay === day) return `今天已經陪過 ${ch.n} 了，明天再繼續吧。`;
  const cfg = BD.CHILD_CARE[act];
  if (!cfg) return '沒有這種親子互動。';
  ch.lastCareDay = day;
  ch.pts = Math.min(9, (ch.pts || 0) + 1);
  if (act === 'train') ch.trainN = (ch.trainN || 0) + 1;
  ch.persScore = ch.persScore || {};
  ch.persScore[act] = (ch.persScore[act] || 0) + 1;
  const topAct = Object.entries(ch.persScore).sort((a, z) => z[1] - a[1])[0][0];
  const pool = (BD.CHILD_CARE[topAct] && BD.CHILD_CARE[topAct].persPool) || ['friendly'];
  ch.pers = pool[(ch.pts + ch.seq) % pool.length];
  const line = pick(cfg.lines).replace(/\{child\}/g, ch.n).replace(/\{lov\}/g, ch.parentN).replace(/\{me\}/g, c.name);
  ch.diary.push(`第 ${day} 天：${line}`);
  if (ch.diary.length > 8) ch.diary.shift();
  log(c, 'sys love', `【親子時光】${line}（成長進度 ${ch.pts}/9）`);
  if (ch.pts >= 9) graduateChild(c, ch);
  bump(c);
  return null;
}

function memoryChatLines(c, n) {
  if (!c || !n || !c.bonds) return [];
  const rec = c.bonds.map && c.bonds.map[String(n.id)];
  const isLover = !!(c.bonds.lover && String(c.bonds.lover.id) === String(n.id));
  const out = [];
  if (isLover) {
    out.push(`今晚不用急著散場吧？剛才一直在想你今天在迷宮裡順不順利。`);
    out.push(`身上一直戴著我們之間的那份約定——每次看到你推開酒館門，心裡就穩了。`);
  }
  if (rec) {
    if (rec.lords && rec.lords.length) {
      const ld = rec.lords[rec.lords.length - 1];
      out.push(`上次一起扛下「${ld}」那一仗，現在回想起來手心都還在發熱呢。`);
    }
    if ((rec.coKills || 0) >= 1000) out.push(`算一算我們已經聯手斬了 ${fmt(rec.coKills)} 隻怪物了吧？你的出手節奏我閉著眼都接得上。`);
    else if ((rec.coKills || 0) >= 150) out.push(`一起清了 ${fmt(rec.coKills)} 隻怪，最近跟你下地城越來越順手了，下次出發記得叫我一聲。`);
    const g = rec.gifts && (rec.gifts.weapon || rec.gifts.armor || rec.gifts.acc);
    if (g) out.push(`你上次送我的「${g.n}」我每天都有好好擦油保養，在深層幫了大忙！`);
    if (rec.savedMe >= 2) out.push(`算上之前那幾回，我已經從怪堆裡把你拉出來 ${rec.savedMe} 次囉——記得請我吃燉肉。`);
  }
  return out;
}

// ---------------- 6. 高羈絆戰場質變：一家三口閒聊、戀人打情罵俏、熟識鬥嘴、默契追擊、危急救援、雙人合體連攜技、誓約守護 ----------------
function banterTick(c, dt) {
  if (!c || !c.party || !c.party.mem) return;
  const mem = c.party.mem.filter((a) => !a.ko);
  if (!mem.length) return;
  const b = ensure(c);
  if (b._banterCd == null) b._banterCd = 45;
  b._banterCd -= dt;
  if (b._banterCd > 0) return;
  b._banterCd = 55 + Math.floor(rnd() * 40);

  const lovId = b.lover ? String(b.lover.id) : null;
  const lovA = lovId ? mem.find((a) => String(a.id) === lovId) : null;
  const childIds = new Set((b.children || []).filter((x) => x.grown && x.npcId).map((x) => String(x.npcId)));
  const childA = mem.find((a) => childIds.has(String(a.id)));

  // 1) 一家三口（你＋戀人＋成年孩子）同隊專屬溫馨彩蛋！
  if (lovA && childA && rnd() < 0.5) {
    const fb = pick(BD.FAMILY_BANTER);
    const rep = (s) => s.replace(/\{child\}/g, childA.n).replace(/\{lov\}/g, lovA.n).replace(/\{me\}/g, c.name);
    log(c, 'ally love', `🏡 ${rep(fb[0])}`);
    log(c, 'ally love', `🏡 ${rep(fb[1])}`);
    return;
  }

  // 2) 戀人在隊中：優先觸發「你 × 戀人打情罵俏」或「其他隊友吐槽放閃」
  if (lovA && rnd() < (mem.length === 1 ? 0.72 : 0.48)) {
    const otherA = mem.find((a) => a !== lovA);
    if (otherA && rnd() < 0.35) {
      const lb = pick(BD.LOVER_BANTER);
      log(c, 'ally', `${otherA.n}：${lb.a.replace(/\{lov\}/g, lovA.n).replace(/\{me\}/g, c.name)}`);
      log(c, 'ally love', `${lovA.n}：${lb.b.replace(/\{lov\}/g, lovA.n).replace(/\{me\}/g, c.name)}`);
      return;
    }
    const flPool = BD.PC_FLIRT[lovA.pers] || BD.PC_FLIRT.friendly;
    const fl = pick(flPool);
    log(c, 'ally love', `💕 ${lovA.n}：${fl[0].replace(/\{me\}/g, c.name)}`);
    log(c, 'ally love', `💕 ${fl[1].replace(/\{me\}/g, c.name)}`);
    return;
  }

  // 3) 你 × 熟識以上隊友（好感 ≥ 30）自動鬥嘴互動（只帶 1 位隊友也能觸發！）
  const familiar = mem.filter((a) => affOf(c, a) >= 30);
  if (familiar.length && (mem.length === 1 || rnd() < 0.55)) {
    const a = pick(familiar);
    const pbPool = BD.PC_BANTER[a.pers] || BD.PC_BANTER.friendly;
    const pb = pick(pbPool);
    log(c, 'ally', `💬 ${a.n}：${pb[0].replace(/\{me\}/g, c.name)}`);
    log(c, 'ally', `💬 ${pb[1].replace(/\{me\}/g, c.name)}`);
    return;
  }

  // 4) 兩名以上隊友互嗆／照應
  if (mem.length < 2) return;
  const a1 = mem[Math.floor(rnd() * mem.length)];
  const rest = mem.filter((x) => x !== a1);
  const a2 = rest[Math.floor(rnd() * rest.length)];
  const matched = BD.BANTER.filter((x) => (x.p1 === a1.pers && x.p2 === a2.pers) || (x.p1 === a2.pers && x.p2 === a1.pers));
  const row = matched.length ? pick(matched) : pick(BD.BANTER.filter((x) => x.any));
  const first = (row.p1 && row.p1 === a2.pers) ? a2 : a1;
  const second = first === a1 ? a2 : a1;
  log(c, 'ally', `${first.n}：${row.a.replace(/\{a\}/g, first.n).replace(/\{b\}/g, second.n).replace(/\{me\}/g, c.name)}`);
  log(c, 'ally', `${second.n}：${row.b.replace(/\{a\}/g, first.n).replace(/\{b\}/g, second.n).replace(/\{me\}/g, c.name)}`);
}

function tickCombat(c, dt) {
  if (!c || !c.bonds) return;
  if (c.bonds._comboCd > 0) c.bonds._comboCd = Math.max(0, c.bonds._comboCd - dt);
  if (c.bonds._chaseCd > 0) c.bonds._chaseCd = Math.max(0, c.bonds._chaseCd - dt);
  if (c.bonds._rescueCd > 0) c.bonds._rescueCd = Math.max(0, c.bonds._rescueCd - dt);
  banterTick(c, dt);
}

// 摯友（60+）默契追擊 + 過命之交（85+）雙人合體連攜技
function onPlayerAttack(c, p, m, isCrit) {
  if (!c || !m || !(m.hp > 0) || !c.party || !c.party.mem || !c.party.mem.length) return;
  const b = ensure(c);
  const aliveM = c.party.mem.filter((a) => !a.ko);
  if (!aliveM.length) return;

  // 1) 過命之交（85+）雙人合體連攜技（45 秒冷卻）
  if (!(b._comboCd > 0)) {
    const sworn = aliveM.filter((a) => affOf(c, a) >= 85);
    if (sworn.length && (m.elite || m.rare || m.boss || m.ext || (c.mons && c.mons.length >= 2) || rnd() < 0.25)) {
      const a = sworn.sort((x, y) => affOf(c, y) - affOf(c, x))[0];
      b._comboCd = 45;
      const myWt = (E().gw(c) && E().gw(c).t) || 'sword';
      let kind = 'cross';
      if (a.role === 'heal') kind = 'sanctuary';
      else if (myWt === 'staff' || a.wt === 'staff') kind = 'arcane';
      else if (a.role === 'front' && (myWt === 'bow' || myWt === 'dagger')) kind = 'bulwark';
      const cb = BD.COMBOS[kind];
      const line = pick(cb.lines).replace(/\{me\}/g, c.name);
      log(c, 'combo', `◆ 羈絆連攜・【${cb.n}】！${a.n}：${line}`);
      if (kind === 'sanctuary') {
        const healAmt = Math.round(p.maxhp * 0.24);
        c.hp = Math.min(p.maxhp, c.hp + healAmt);
        for (const k of ['poison', 'bleed', 'burn']) if (c.arts && c.arts.st) delete c.arts.st[k];
        if (c.arts && c.arts.st) c.arts.st.cover = { t: 6 };
        for (const u of aliveM) u.hp = Math.min(u.s.maxhp, Math.round(u.hp + u.s.maxhp * 0.24));
        log(c, 'ally heal', `聖光誓約展開——全隊大幅回復（你 +${fmt(healAmt)} HP）並披上守護光幕！`);
      } else if (kind === 'bulwark') {
        if (c.arts && c.arts.st) c.arts.st.shield = { t: 8, v: Math.round(p.maxhp * 0.22) };
        const tgts = (c.mons || []).filter((x) => x.hp > 0).slice(0, 3);
        for (const t of tgts) PA().strike(c, a, t, 1.35, '鐵壁反擊陣', { pen: 0.35 });
      } else if (kind === 'arcane') {
        const tgts = (c.mons || []).filter((x) => x.hp > 0).slice(0, 3);
        for (const t of tgts) PA().strike(c, a, t, 1.45, '魔導共鳴砲', { mag: 1, pen: 0.75 });
      } else {
        if (m.hp > 0) {
          AR().applyM(c, p, m, 'sunder', 6, { n: a.n, key: `a:${c.id}:${a.id}` });
          PA().strike(c, a, m, 1.85, '雙星交叉斬', { pen: 0.45 });
        }
      }
      return;
    }
  }

  // 2) 摯友（60+）暴擊默契追擊（18 秒冷卻）
  if (isCrit && !(b._chaseCd > 0) && m.hp > 0) {
    const close = aliveM.filter((a) => affOf(c, a) >= 60);
    if (close.length && rnd() < 0.5) {
      const a = close.sort((x, y) => affOf(c, y) - affOf(c, x))[0];
      b._chaseCd = 18;
      PA().strike(c, a, m, 0.85, '默契追擊', { basic: 1, side: 1 });
    }
  }
}

// 摯友危急救援（35 秒冷卻）＋ 戀人「誓約守護」（每趟一次硬扛致命一擊）
function interceptPlayerDmg(c, p, m, dmg) {
  if (!c || !(dmg > 0) || !c.party || !c.party.mem || !c.party.mem.length) return dmg;
  const b = ensure(c);
  const aliveM = c.party.mem.filter((a) => !a.ko);
  if (!aliveM.length) return dmg;

  // 1) 戀人「誓約守護」：致命一擊瞬間替你硬扛下來（每趟一次）
  if (b.lover && !b._vowUsed && c.hp - dmg <= 0) {
    const lovA = aliveM.find((a) => String(a.id) === String(b.lover.id));
    if (lovA) {
      b._vowUsed = true;
      const cf = BD.CONFESS[lovA.pers] || BD.CONFESS.friendly;
      const keepHp = Math.max(1, Math.round(p.maxhp * 0.15));
      const newDmg = Math.max(0, c.hp - keepHp);
      if (c.arts && c.arts.st) c.arts.st.cover = { t: 3 };
      const rec = recOf(c, lovA.id);
      if (rec) rec.savedMe = (rec.savedMe || 0) + 1;
      log(c, 'combo', `◆ 誓約守護！${lovA.n} 飛身衝到你身前硬生生擋下致命一擊！${cf.vowSave.replace(/\{me\}/g, c.name)}`);
      return newDmg;
    }
  }

  // 2) 摯友（60+）危急救援：血量跌破 35% 時主動擋減 30% 或補師急拉一口血（35 秒冷卻）
  if (!(b._rescueCd > 0) && c.hp < p.maxhp * 0.35) {
    const helpers = aliveM.filter((a) => affOf(c, a) >= 60);
    if (helpers.length) {
      const tank = helpers.find((a) => a.role === 'front');
      const healer = helpers.find((a) => a.role === 'heal');
      if (tank) {
        b._rescueCd = 35;
        const cut = Math.round(dmg * 0.3);
        const rec = recOf(c, tank.id);
        if (rec) rec.savedMe = (rec.savedMe || 0) + 1;
        log(c, 'ally', `✦ 默契救援！${tank.n} 箭步橫擋在你身前卸去三成力道：「撐住，有我在！」`);
        return Math.max(1, dmg - cut);
      }
      if (healer) {
        b._rescueCd = 35;
        const healAmt = Math.round(p.maxhp * 0.12);
        c.hp = Math.min(p.maxhp, c.hp + healAmt);
        const rec = recOf(c, healer.id);
        if (rec) rec.savedMe = (rec.savedMe || 0) + 1;
        log(c, 'ally heal', `✦ 默契急癒！${healer.n} 搶先拋出微光替你穩住氣息（+${fmt(healAmt)} HP）！`);
      }
    }
  }
  return dmg;
}

// ---------------- 7. 前端視圖（輕重分離＋版本快取，避免每 0.5 秒重算與重傳） ----------------
const VENUES_VIEW = BD.DATES.map((v) => ({ k: v.k, n: v.n, ic: v.ic, cost: v.cost, d: v.d, bestPers: v.bestPers }));
const VIEW_CACHE = new WeakMap();
const PUSH_STATE = new WeakMap();

function giftableBag(c) {
  return (c.inv || [])
    .filter((it) => it && !it.locked && GIFT_CAT[it.slot])
    .slice(0, 40)
    .map((it) => ({
      id: it.id, n: it.name || '裝備', slot: it.slot, sub: it.sub || '',
      cat: GIFT_CAT[it.slot], q: it.q || 'common', plus: it.plus || 0,
      band: it.band || Math.ceil((it.f || 1) / 2),
      score: itemGiftScore(it),
    }));
}

function viewVerOf(c) {
  const b = ensure(c);
  const wdVer = (c.wd && c.wd.ver) || 0;
  const invVer = c.invVer || 0;
  const inTown = (c.loc && c.loc.town) ? 1 : 0;
  let day = 1;
  try { day = curDay(); } catch (_) { /* */ }
  const scSig = b.scene ? `${b.scene.kind}:${b.scene.step}:${(b.scene.lines || []).length}` : '0';
  return `${b._ver || 0}:${wdVer}:${invVer}:${day}:${inTown}:${scSig}`;
}

function buildView(c) {
  const b = ensure(c);
  const ver = viewVerOf(c);
  const cached = VIEW_CACHE.get(c);
  if (cached && cached.ver === ver) return cached.out;

  let npcs = [];
  const inTown = !!(c.loc && c.loc.town);
  const day = curDay();
  try {
    const Wobj = W().W;
    const d = c.wd || { met: {}, god: null };
    const lovId = b.lover ? String(b.lover.id) : null;
    const raw = (Wobj && Wobj.npcs) || [];
    for (let i = 0; i < raw.length; i++) {
      const n = raw[i];
      if (!n || n.st === 'dead') continue;
      if (!(d.met[n.id] || (d.god && n.fam === d.god) || (lovId && lovId === String(n.id)))) continue;
      const rec = b.map[String(n.id)] || { runs: 0, kills: 0, lords: [], savedMe: 0, heart: 0, stories: [], dates: [], dateCount: 0, lastDateDay: 0, tags: [], gifts: {}, keepsake: null };
      const ti = tierOf(c, n);
      const nextSt = nextStoryStage(c, n);
      const dateChk = canDate(c, n);
      const confChk = canConfess(c, n);
      const bonus = allyBondBonus(c, n.id, n);
      npcs.push({
        id: String(n.id),
        n: n.n,
        alias: n.alias || '',
        fam: famN(n.fam),
        mine: !!(d.god && n.fam === d.god),
        lv: n.lv || 1,
        lvTier: (H.api.npcLive && H.api.npcLive(n.id) ? H.api.npcLive(n.id).tier : 0),
        wt: WD.WEAPN[n.wt] || n.wt,
        wtK: n.wt === 'mage' ? 'staff' : n.wt,
        pers: (WD.PERS[n.pers] && WD.PERS[n.pers].n) || '',
        persK: n.pers || 'friendly',
        role: n.role || 'front',
        rn: WD.ROLEN[n.role] || '',
        stK: n.st,
        aff: ti.aff,
        tierLv: ti.lv,
        tierN: n.isChildOf === String(c.id) ? '你的孩子' : ti.label,
        isLover: ti.isLover,
        isChild: n.isChildOf === String(c.id),
        heart: rec.heart || 0,
        runs: rec.runs || 0,
        coKills: rec.coKills || 0,
        kills: rec.kills || 0,
        lords: rec.lords || [],
        savedMe: rec.savedMe || 0,
        stories: rec.stories || [],
        nextStory: nextSt,
        dates: rec.dates || [],
        dateCount: rec.dateCount || 0,
        datedToday: rec.lastDateDay === day,
        canDate: dateChk.ok,
        dateWhy: dateChk.why || '',
        canConfess: confChk.ok,
        confessWhy: confChk.why || '',
        tags: rec.tags || [],
        gifts: rec.gifts || {},
        bonusPct: Math.round(((bonus.atkK - 1) + (bonus.defK - 1)) * 50),
        keepsake: rec.keepsake || null,
      });
    }
    npcs.sort((a, z) => (z.isLover ? 1 : 0) - (a.isLover ? 1 : 0) || (z.isChild ? 1 : 0) - (a.isChild ? 1 : 0) || z.aff - a.aff || (z.coKills || 0) - (a.coKills || 0) || z.lv - a.lv);
    // 超過 120 人時只保留戀人、孩子、實質互動過或高好感的前 120 名，避免千人老世界把封包膨脹到數百 KB
    if (npcs.length > 120) {
      const keep = [], rest = [];
      for (const x of npcs) {
        if (x.isLover || x.isChild || x.coKills > 0 || x.runs > 0 || (x.stories && x.stories.length) || x.keepsake || Object.values(x.gifts || {}).some(Boolean)) keep.push(x);
        else rest.push(x);
      }
      npcs = keep.concat(rest.slice(0, Math.max(0, 120 - keep.length))).slice(0, 150);
    }
  } catch (_) { /* */ }

  const lov = b.lover ? {
    ...b.lover,
    days: Math.max(1, day - (b.lover.sinceDay || day) + 1),
  } : null;

  const chChk = canHaveChild(c);
  const children = (b.children || []).map((ch) => {
    const st = childStageOf(ch.pts);
    return {
      id: ch.id, n: ch.n, parentN: ch.parentN, wt: WD.WEAPN[ch.wt] || ch.wt, wtK: ch.wt,
      pers: (WD.PERS[ch.pers] && WD.PERS[ch.pers].n) || '',
      pts: ch.pts || 0, stageLv: st.lv, stageN: st.n, stageD: st.d,
      caredToday: ch.lastCareDay === day, diary: (ch.diary || []).slice(-4),
      grown: !!ch.grown, npcId: ch.npcId || null,
    };
  });

  let unread = 0;
  for (let i = 0; i < npcs.length; i++) if (npcs[i].nextStory) unread++;

  const out = {
    bond: {
      ver,
      lover: lov,
      children,
      canChild: chChk.ok,
      childWhy: chChk.why || '',
      careActs: Object.entries(BD.CHILD_CARE).map(([k, v]) => ({ k, n: v.n, d: v.d })),
      scene: b.scene || null,
      list: npcs,
      venues: VENUES_VIEW,
      giftBag: inTown ? giftableBag(c) : [],
      unread,
      inTown,
    },
  };
  VIEW_CACHE.set(c, { ver, out });
  return out;
}

H.on('init', (c) => ensure(c));
H.on('kill', (c, m) => onPartyKill(c, m));
H.on('town', (c, fainted) => {
  const p = E().stats(c);
  const hpRatio = fainted ? 0 : (p.maxhp > 0 ? c.hp / p.maxhp : 1);
  onTownReturn(c, { hpRatio, kills: (c.sess && c.sess.kills) || 0 });
  bump(c);
});
H.on('view', (c) => {
  const full = buildView(c).bond;
  let ps = PUSH_STATE.get(c);
  if (!ps) { ps = { ver: '', left: 0, tick: 0 }; PUSH_STATE.set(c, ps); }
  ps.tick++;
  if (ps.ver !== full.ver) { ps.ver = full.ver; ps.left = 1; }
  // 僅在變動、對話劇場開啟中或每 30 次（15 秒）送完整名單；平常僅送極輕量摘要（~150 bytes）
  if (ps.left > 0 || full.scene || ps.tick % 30 === 1) {
    if (ps.left > 0) ps.left--;
    return { bond: full };
  }
  return { bondLite: { ver: full.ver, unread: full.unread, inTown: full.inTown, scene: full.scene, lover: full.lover, children: full.children } };
});
H.on('command', (c, m) => {
  if (!m || !m.a) return undefined;
  let res;
  switch (m.a) {
    case 'bond_story_start': res = startStory(c, m.id, m.stage); break;
    case 'bond_date_start': res = startDate(c, m.id, m.venue); break;
    case 'bond_confess_start': res = startConfess(c, m.id); break;
    case 'bond_reply': res = replyScene(c, String(m.ch || 'a')); break;
    case 'bond_close': res = closeScene(c); break;
    case 'bond_gift_eq': res = giftEquip(c, m.id, m.itemId); break;
    case 'bond_breakup': res = breakup(c, m.id); break;
    case 'bond_child_new': res = startChild(c, m.name, m.wt); break;
    case 'bond_child_care': res = careChild(c, m.childId, m.act); break;
    default: return undefined;
  }
  if (res === null) bump(c);
  return res;
});

module.exports = {
  ensure, recOf, tierOf, nextStoryStage, canDate, canConfess, canHaveChild,
  startStory, startDate, startConfess, replyScene, closeScene, breakup, giftEquip,
  startChild, careChild, graduateChild, syncChildGrowth,
  allyBondBonus, onPartyEnter, onPartyKill, onAllySavedMe, onTownReturn,
  memoryChatLines, tickCombat, onPlayerAttack, interceptPlayerDmg, buildView,
};
