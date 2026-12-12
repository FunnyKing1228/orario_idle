// 歐拉麗年代記、眷族據點戰利品陳列牆、主神日常回家小劇場、70 層迷宮垂直斷面圖資料
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('./hooks');
const D = require('./data');
const safeio = require('./safeio');

const WM = () => require('./world');
const BOSS = () => { try { return require('./boss'); } catch (_) { return null; } };
const RBOSS = () => { try { return require('./raidboss'); } catch (_) { return null; } };
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ---------------- 據點戰利品陳列牆目錄 ----------------
const TROPHIES = {
  gol_horn:     { ic: '🪨', n: '歌利亞的碎角標本',    src: '討伐 B17 樓層主「歌利亞」',       d: '從嘆息之壁帶回來的灰岩巨角，敲起來還帶著地城震動。' },
  amphis_scale: { ic: '🐍', n: '雙頭水蛇彩鱗掛毯',    src: '討伐 B27 樓層主「雙頭水蛇」',     d: '遇水會映出虹光的雙色巨鱗，掛在大廳氣勢十足。' },
  udaeus_blade: { ic: '⚔️', n: '黑王斷劍殘片',        src: '討伐 B37 樓層主「黑骸骨巨人」',   d: '烏黑冷冽的巨大斷刃，是深層前線最硬派的勳章。' },
  balor_eye:    { ic: '👁️', n: '獨眼巨魔的炙眼戰徽',  src: '討伐 B49 樓層主「獨眼巨魔」',     d: '封在隔熱晶盒裡的魔眼徽記，夜晚會散出暗紅微光。' },
  void_lamp:    { ic: '🔮', n: '深淵虹膜水晶燈',      src: '討伐 B60 樓層主「深淵之瞳」',     d: '無圖地帶的結晶吊燈，映得整座客廳像星空般幽邃。' },
  star_orrery:  { ic: '✨', n: '墜星龍逆鱗星座盤',    src: '討伐 B70 樓層主「墜星龍」',       d: '以迷宮最深處的逆鱗打造的星盤，整座歐拉麗屈指可數。' },
  rival_tip:    { ic: '🐂', n: '宿敵黑角的折斷角尖',  src: '累積戰勝宿敵黑角 5 次',           d: '死鬥中崩落的一截漆黑角尖，見證你不屈的背影。' },
  war_banner:   { ic: '🚩', n: '戰爭遊戲勝利軍旗',    src: '在戰爭遊戲奪得勝利',              d: '神會認證的勝方軍旗，高掛在據點玄關最顯眼處。' },
  curio_cup:    { ic: '🏆', n: '神代鎏金聖杯',        src: '地城奇遇：開啟神代石棺',          d: '從古老石棺帶回的黃金杯，據說曾屬於某位神明。' },
  xenos_plume:  { ic: '🪶', n: '異端兒的無名羽飾',    src: '地城奇遇：回應深層暗號',          d: '溫熱而潔白的奇異羽毛，只有少數人知道它的來歷。' },
  mentor_crest: { ic: '🌱', n: '歐拉麗引路人徽章',    src: '引領新星門徒晉升 Lv.2',           d: '公會頒發的銀葉徽章，致敬願為後輩提燈的前輩。' },
};

const FLOOR_MARKS = [
  [10, '踏進霧之森（B10）'],
  [18, '抵達翡翠小鎮里維拉（B18）'],
  [27, '抵達水之都大瀑布（B27）'],
  [37, '踏入白宮最深處（B37）'],
  [50, '抵達深層前線營地（B50）'],
  [60, '凝視深淵之瞳（B60）'],
  [70, '踏上星墜之坑最深處（B70）'],
];
const BOSS_TROPHY = { 17: 'gol_horn', 27: 'amphis_scale', 37: 'udaeus_blade', 49: 'balor_eye', 60: 'void_lamp', 70: 'star_orrery' };
const BOSS_NAME = { 17: '歌利亞', 27: '雙頭水蛇', 37: '黑骸骨巨人', 49: '獨眼巨魔', 60: '深淵之瞳', 70: '墜星龍' };

// ---------------- 主神客廳日常小劇場（依主神與剛發生的事） ----------------
const GOD_TONE = {
  hestia: {
    deep:  '「哇——你真的走到 B{f} 了嗎！來來來，先坐下吃碗炸薯球再說！」',
    faint: '「笨蛋！看到你被人抬回來嚇死我了……下次撐不住就早點往回跑啦！」',
    rival: '「贏過那隻大黑牛了嗎？太好了，我就知道我的眷屬最可靠！」',
    trophy:'「這件戰利品掛在客廳正中央超神氣的！明天一定要拿去跟洛基炫耀！」',
    rich:  '「哇塞，這袋魔石換了這麼多法利！今晚去買塊好肉加菜吧！」',
    safe:  '「歡迎回來！今天地城還順利嗎？熱茶已經泡好了喔。」',
  },
  loki: {
    deep:  '「喔喔，已經摸到 B{f} 啦？不錯嘛，沒丟我們眷族的臉！」',
    faint: '「哎呀呀，狼狽成這樣回來可不好看哪。先去灌瓶酒……不對，去敷藥吧。」',
    rival: '「把那隻纏人的黑角放倒了？哈哈哈，痛快！晚點去醉鹿亭開慶功宴！」',
    trophy:'「喔！這收藏擺在大廳裡夠嗆，等其他神明來串門子肯定眼紅！」',
    rich:  '「今天口袋滿滿的嘛，記得留點買好酒的預算啊。」',
    safe:  '「回來啦？去休息吧，下一趟遠征可還需要你的戰力呢。」',
  },
  freya: {
    deep:  '「B{f} 的深淵……你靈魂的光輝比出發前更加耀眼了呢。」',
    faint: '「就算跌倒也無妨。經過試煉而沒有熄滅的光，才是最迷人的。」',
    rival: '「跨越宿敵的瞬間，真是美得令人屏息啊。」',
    trophy:'「把這份榮光擺在廳堂吧，它與你如今的靈魂十分相稱。」',
    rich:  '「收穫頗豐呢。用這些法利好好打磨你的武裝吧。」',
    safe:  '「歡迎歸來。今天就讓疲憊的靈魂稍微歇息片刻吧。」',
  },
  hephaestus: {
    deep:  '「到了 B{f} 嗎？深層怪物的甲殼很硬，裝備有崩口記得立刻拿去爐邊修。」',
    faint: '「別拿命硬撐。好武器需要能活著揮動它的冒險者。」',
    rival: '「漂亮的一戰。那把武器在你手裡確實發揮了應有的火候。」',
    trophy:'「這東西的質地真不錯……擺在客廳當鎮宅之寶剛剛好。」',
    rich:  '「賺了不少嘛。想訂做更好的裝備時隨時來找我。」',
    safe:  '「辛苦了。把裝備擦乾淨收好，休息夠了再出門。」',
  },
  miach: {
    deep:  '「竟然已經走到 B{f} 了……太厲害了，但請務必多帶幾瓶藥水。」',
    faint: '「傷口還痛嗎？我剛配好新的草藥膏，快坐下讓我幫你包紮。」',
    rival: '「平安戰勝宿敵真是太好了！我一直替你捏把冷汗呢。」',
    trophy:'「客廳一下子變得好氣派，大家看到一定都會很開心。」',
    rich:  '「太好了，這下店裡的藥草資金也能寬裕不少呢。」',
    safe:  '「歡迎回來，藥水庫存還夠嗎？別忘了好好休息。」',
  },
  hermes: {
    deep:  '「B{f} 的第一手見聞啊！歐拉麗的新英雄傳說又多了一頁呢。」',
    faint: '「英雄總得吃點苦頭才有故事講嘛——不過命只有一條，下次機靈點喔。」',
    rival: '「精彩絕倫的決鬥！連我都忍不住想幫你拍手叫好啦。」',
    trophy:'「這件紀念品放進展示櫃，回頭酒館裡肯定會傳遍你的大名！」',
    rich:  '「荷包賺飽飽啦？這可是冒險者最愉快的時刻。」',
    safe:  '「歡迎回城！街上剛傳來不少新鮮消息，休息好就去逛逛吧。」',
  },
  takemikazuchi: {
    deep:  '「已踏足 B{f} 嗎？武道精進一日千里，甚慰吾心！」',
    faint: '「勝負乃兵家常事。養好傷勢，明日再於道場檢討破綻。」',
    rival: '「堂堂正正擊敗宿敵，這正是武者所追求的頂峰！」',
    trophy:'「將此戰利品供於廳堂，可砥礪全家志氣。」',
    rich:  '「收穫豐碩，正可用來添購良兵利甲。」',
    safe:  '「辛苦了，先沐浴歇息吧。張弛有度方能長久。」',
  },
  default: {
    deep:  '「竟然推進到 B{f} 了！整個眷族都為你的腳步感到驕傲。」',
    faint: '「平安回來就好，先在客廳好好養傷，別急著再往深處衝。」',
    rival: '「擊敗宿敵的戰果已經傳回來了，真是令人振奮的一仗！」',
    trophy:'「新的戰利品已經擺上陳列牆了，客廳看起來越來越有傳奇氣氛。」',
    rich:  '「滿載而歸呢，辛苦這一趟了！」',
    safe:  '「歡迎回來，今天也平安歸來真是太好了。」',
  },
};

// ---------------- 持久化狀態 ----------------
let DIR = null;
let WREF = null;
let ST = { world: [], famTrophies: {}, seen: {}, ver: 1 }; // world: [{ k, day, at, t, cat }]

const fileOf = () => (DIR ? path.join(DIR, 'chronicle.json') : null);
const gameDay = () => { try { return WM().clock().day || 1; } catch (_) { return 1; } };
const realDate = () => new Date().toISOString().slice(0, 10);

function save() {
  const f = fileOf(); if (!f) return;
  try {
    if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak');
    fs.writeFileSync(f + '.tmp', JSON.stringify(ST));
    fs.renameSync(f + '.tmp', f);
  } catch (e) { console.error('chronicle 存檔失敗', e.message); }
}

function recordWorld(k, text, cat = 'mile', day = gameDay()) {
  if (k && ST.seen[k]) return false;
  if (k) ST.seen[k] = 1;
  ST.world.unshift({ k: k || ('e_' + Date.now()), day, date: realDate(), t: text, cat });
  if (ST.world.length > 120) ST.world.length = 120;
  ST.ver++;
  return true;
}

function recordPersonal(c, k, text, cat = 'mile', day = gameDay()) {
  if (!c) return false;
  c.chron = c.chron || [];
  if (k && c.chron.some((x) => x.k === k)) return false;
  c.chron.unshift({ k: k || ('p_' + Date.now()), day, date: realDate(), t: text, cat });
  if (c.chron.length > 80) c.chron.length = 80;
  return true;
}

function famOf(c) { return (c && c.wd && c.wd.fam) || null; }

function awardTrophy(c, k) {
  if (!c || !TROPHIES[k]) return false;
  c.trophies = c.trophies || {};
  const isNewPersonal = !c.trophies[k];
  const rec = { at: Date.now(), day: gameDay(), by: c.name };
  if (isNewPersonal) c.trophies[k] = rec;
  const fk = famOf(c);
  let isNewFam = false;
  if (fk) {
    ST.famTrophies[fk] = ST.famTrophies[fk] || {};
    if (!ST.famTrophies[fk][k]) {
      ST.famTrophies[fk][k] = rec;
      isNewFam = true;
      ST.ver++;
    }
  }
  if (isNewPersonal || isNewFam) {
    c._newTrophy = k;
    const T = TROPHIES[k];
    H.api.log(c, 'feat', `【據點戰利品】帶回了「${T.ic} ${T.n}」，已擺上眷族陳列牆！`);
    recordPersonal(c, 'tr_' + k, `獲得據點戰利品「${T.n}」`, 'trophy');
    return true;
  }
  return false;
}

function godGreet(c, reason, extra = {}) {
  if (!c) return;
  const fk = famOf(c);
  if (!fk) return;
  const api = (() => { try { return WM()._api(); } catch (_) { return null; } })();
  const god = api ? api.godN(fk) : '主神';
  const fam = api ? api.famN(fk) : '';
  const bank = GOD_TONE[fk] || GOD_TONE.default;
  const raw = bank[reason] || bank.safe;
  const text = raw.replace('{f}', String(extra.f || c.maxFloor || 1));
  c.godSay = { god, fam, text, reason, at: Date.now(), day: gameDay() };
  if (reason === 'deep' || reason === 'trophy' || reason === 'rival') {
    H.api.log(c, 'sys', `【${god}】${text}`);
  }
}

function backfill(world) {
  const chars = Object.values((world && world.chars) || {});
  if (!chars.length) return;
  // 幫既有存檔補上個人足跡與戰利品
  for (const c of chars) {
    recordPersonal(c, 'born', `${c.name} 在歐拉麗公會完成登錄，踏出冒險第一步。`, 'born', 1);
    const fk = famOf(c);
    if (fk) {
      const api = (() => { try { return WM()._api(); } catch (_) { return null; } })();
      recordPersonal(c, 'fam_' + fk, `加入 ${api ? api.famN(fk) : fk}。`, 'fam', 1);
    }
    if ((c.lv || 1) >= 2) {
      for (let l = 2; l <= c.lv; l++) recordPersonal(c, 'lv_' + l, `神聖恩惠昇華，晉升為 Lv.${l} 冒險者！`, 'lv');
    }
    if (c.wd && c.wd.alias) recordPersonal(c, 'alias_' + c.wd.alias, `神會賜予二つ名『${c.wd.alias}』。`, 'alias');
    for (const [f, lbl] of FLOOR_MARKS) {
      if ((c.maxFloor || 1) >= f) recordPersonal(c, 'f_' + f, lbl, 'floor');
    }
    if (c.rival && (c.rival.w || 0) >= 5) awardTrophy(c, 'rival_tip');
    if (c.cnt) {
      if ((c.cnt.goliath || 0) > 0) awardTrophy(c, 'gol_horn');
      if ((c.cnt.amphis || 0) > 0) awardTrophy(c, 'amphis_scale');
      if ((c.cnt.udaeus || 0) > 0) awardTrophy(c, 'udaeus_blade');
      if ((c.cnt.balor || 0) > 0) awardTrophy(c, 'balor_eye');
      if ((c.cnt.voidgaze || 0) > 0) awardTrophy(c, 'void_lamp');
      if ((c.cnt.fallstar || 0) > 0) awardTrophy(c, 'star_orrery');
    }
    if (!c.godSay && fk) godGreet(c, 'safe');
  }
  // 幫全城年代記補齊目前最高里程碑
  const byF = [...chars].sort((a, b) => (b.maxFloor || 1) - (a.maxFloor || 1));
  for (const [f, lbl] of FLOOR_MARKS) {
    const top = byF.find((c) => (c.maxFloor || 1) >= f);
    if (top) recordWorld('wf_' + f, `${top.name} 寫下全城紀錄：${lbl}`, 'floor');
  }
  const byLv = [...chars].sort((a, b) => (b.lv || 1) - (a.lv || 1));
  for (let l = 2; l <= 7; l++) {
    const top = byLv.find((c) => (c.lv || 1) >= l);
    if (top) recordWorld('wlv_' + l, `${top.name} 成為歐拉麗首位晉升 Lv.${l} 的冒險者！`, 'lv');
  }
}

// ---------------- 70 層迷宮垂直斷面圖即時資料 ----------------
const MAP_BANDS = [
  { id: 'town',     lo: 0,  hi: 0,  n: '巴別塔與歐拉麗地面', tag: '地面都市',     d: '冒險起點：公會、工坊、酒館、眷族本部。' },
  { id: 'upper1',   lo: 1,  hi: 7,  n: '上層・洞窟迷宮',     tag: 'B1–B7',       d: '藍白磷光洞窟，新手冒險者累積經驗的起點。' },
  { id: 'upper2',   lo: 8,  hi: 12, n: '上層・霧之森',       tag: 'B8–B12',      d: '濃霧瀰漫的樹海前廊，幼龍偶現。' },
  { id: 'mid1',     lo: 13, hi: 16, n: '中層・迷宮深廊',     tag: 'B13–B16',     d: '地獄犬與牛頭人徘徊的險峻中層。' },
  { id: 'goliath',  lo: 17, hi: 17, n: '嘆息之壁（大廳）',   tag: 'B17・樓層主',  d: '歌利亞坐鎮的大廳，中層的終極門檻。', bossF: 17 },
  { id: 'rivira',   lo: 18, hi: 18, n: '翡翠都市・里維拉',   tag: 'B18・安全層',  d: '迷宮裡的綠洲小鎮，遠征必經據點。', safe: true },
  { id: 'tree',     lo: 19, hi: 24, n: '下層・大樹迷宮',     tag: 'B19–B24',     d: '巨樹根系交錯的垂直迷宮，毒與伏擊四伏。' },
  { id: 'water',    lo: 25, hi: 27, n: '水之都・大瀑布',     tag: 'B25–B27',     d: '瀑聲轟鳴的水下洞穴，B27 潛伏雙頭水蛇。', bossF: 27 },
  { id: 'palace',   lo: 28, hi: 37, n: '深層・白宮',         tag: 'B28–B37',     d: '純白石殿與骸骨軍團，B37 鎮守黑骸骨巨人。', bossF: 37 },
  { id: 'extreme',  lo: 38, hi: 48, n: '深層・極端三域',     tag: 'B38–B48',     d: '熔岩、冰原與闇之森，紫裝套裝的淬鍊場。' },
  { id: 'camp50',   lo: 49, hi: 50, n: '荒野與深層營地',     tag: 'B49–B50',     d: 'B49 獨眼巨魔荒野與 B50 前線營火營地。', bossF: 49, safeF: 50 },
  { id: 'crystal',  lo: 51, hi: 60, n: '無圖地帶・紫晶深淵', tag: 'B51–B60',     d: '公會未繪的魔晶地帶，B60 盤踞深淵之瞳。', bossF: 60 },
  { id: 'bell',     lo: 61, hi: 65, n: '沉鐘古城',           tag: 'B61–B65',     d: '深淵底部的失落石城，鐘聲迴盪不絕。' },
  { id: 'starfall', lo: 66, hi: 70, n: '墜星之淵',           tag: 'B66–B70',     d: '星核閃爍的最深絕境，B70 沉睡墜星龍。', bossF: 70 },
];

function bossStatus(f) {
  if (f === 17) {
    const B = BOSS(); if (!B || !B._state) return null;
    const s = B._state();
    return s ? { n: '歌利亞', alive: !!s.alive, pct: s.maxhp ? Math.round(s.hp / s.maxhp * 100) : 100, left: s.alive ? 0 : Math.max(0, Math.round((s.respawnAt - Date.now()) / 60000)) } : null;
  }
  const RB = RBOSS(); if (!RB || !RB.info) return null;
  const x = RB.info(f);
  if (x) return { n: x.n || BOSS_NAME[f], alive: !!x.alive, pct: x.maxhp ? Math.round((x.hp || 0) / x.maxhp * 100) : 100, left: x.alive ? 0 : Math.max(0, Math.round((x.left || 0) / 60)) };
  if (BOSS_NAME[f]) return { n: BOSS_NAME[f], alive: true, pct: 100, left: 0 };
  return null;
}

function dmapView(c) {
  const chars = Object.values((WREF && WREF.chars) || {});
  const players = chars.map((x) => {
    const f = x.loc && x.loc.town ? 0 : (x.trip ? x.trip.at : (x.loc && x.loc.f) || 0);
    return {
      n: x.name, lv: x.lv || 1, f, me: x.id === c.id,
      on: !!x.online, trip: !!x.trip, alias: (x.wd && x.wd.alias) || '',
    };
  });
  // NPC 大眷族正在進行的遠征
  const exps = [];
  try {
    const W = WM().W, api = WM()._api();
    for (const [k, f] of Object.entries((W && W.fams) || {})) {
      if (f && f.exp && f.exp.target) exps.push({ n: api.famN(k), f: f.exp.target });
    }
  } catch (_) { /* */ }
  const maxF = c.maxFloor || 1;
  const curF = c.loc && c.loc.town ? 0 : (c.trip ? c.trip.at : (c.loc && c.loc.f) || 0);
  const bands = MAP_BANDS.map((b) => {
    const ppl = players.filter((p) => p.f >= b.lo && p.f <= b.hi);
    const npcExps = exps.filter((e) => e.f >= b.lo && e.f <= b.hi);
    const boss = b.bossF ? bossStatus(b.bossF) : null;
    const unlocked = b.lo === 0 || maxF >= b.lo;
    // 點下去要去的代表樓層：優先這個區段你最深到過的樓層（或安全層 B18 / B50）
    const goF = b.lo === 0 ? 0 : b.safeF && maxF >= b.safeF ? b.safeF : Math.min(b.hi, Math.max(b.lo, maxF));
    const goZone = goF > 0 ? ((D.FLOORS[goF] && D.FLOORS[goF].areas && D.FLOORS[goF].areas[0] && D.FLOORS[goF].areas[0].k) || 'main') : '';
    return { ...b, unlocked, here: curF >= b.lo && curF <= b.hi, goF, goZone, ppl, npcExps, boss };
  });
  return { maxF, curF, tod: (() => { try { return WM().clock().part; } catch (_) { return '午'; } })(), bands };
}

function trophiesView(c) {
  const fk = famOf(c);
  const famMap = (fk && ST.famTrophies[fk]) || {};
  const ownMap = (c && c.trophies) || {};
  const merged = { ...famMap, ...ownMap };
  const list = Object.entries(TROPHIES).map(([k, T]) => ({
    k, ic: T.ic, n: T.n, src: T.src, d: T.d,
    got: !!merged[k], meta: merged[k] || null,
  }));
  const gotN = list.filter((x) => x.got).length;
  // 其他眷族陳列室預覽（讓朋友能串門子看對方牆上掛了什麼！）
  const api = (() => { try { return WM()._api(); } catch (_) { return null; } })();
  const others = Object.entries(ST.famTrophies)
    .filter(([k, m]) => k !== fk && Object.keys(m).length > 0)
    .map(([k, m]) => ({
      k, n: api ? api.famN(k) : k,
      items: Object.keys(m).filter((tk) => TROPHIES[tk]).map((tk) => ({ ic: TROPHIES[tk].ic, n: TROPHIES[tk].n, by: m[tk].by })),
    }));
  return { gotN, total: list.length, list, others, godSay: c.godSay || null };
}

// ---------------- Hooks ----------------
H.on('worldLoad', (dir, world) => {
  DIR = dir; WREF = world;
  const loaded = safeio.readJSON(fileOf(), 'chronicle.json', (x) => { if (!x || !Array.isArray(x.world)) throw new Error('格式錯'); });
  ST = loaded ? { world: loaded.world || [], famTrophies: loaded.famTrophies || {}, seen: loaded.seen || {}, ver: (loaded.ver || 0) + 1 } : { world: [], famTrophies: {}, seen: {}, ver: 1 };
  backfill(world);
});
H.on('worldSave', () => save());

H.on('init', (c) => {
  c.chron = c.chron || [];
  c.trophies = c.trophies || {};
  recordPersonal(c, 'born', `${c.name} 在歐拉麗公會完成登錄，踏出冒險第一步。`, 'born');
});

H.on('enterFloor', (c, f) => {
  if (!c || !f) return;
  if (f > (c._peakF || 0)) c._peakF = f;
  for (const [mf, lbl] of FLOOR_MARKS) {
    if (f >= mf) {
      if (recordPersonal(c, 'f_' + mf, lbl, 'floor')) c._newDeep = mf;
      recordWorld('wf_' + mf, `${c.name} 寫下全城紀錄：${lbl}`, 'floor');
    }
  }
});

H.on('update', (c) => {
  if (!c) return;
  const lv = c.lv || 1;
  if (lv >= 2) {
    recordPersonal(c, 'lv_' + lv, `神聖恩惠昇華，晉升為 Lv.${lv} 冒險者！`, 'lv');
    recordWorld('wlv_' + lv, `${c.name} 成為歐拉麗首位晉升 Lv.${lv} 的冒險者！`, 'lv');
  }
  if (c.wd && c.wd.fam) {
    const api = (() => { try { return WM()._api(); } catch (_) { return null; } })();
    recordPersonal(c, 'fam_' + c.wd.fam, `加入 ${api ? api.famN(c.wd.fam) : c.wd.fam}。`, 'fam');
  }
  if (c.wd && c.wd.alias) recordPersonal(c, 'alias_' + c.wd.alias, `神會賜予二つ名『${c.wd.alias}』。`, 'alias');
});

H.on('kill', (c, m) => {
  if (!c || !m) return;
  if (m.k === 'goliath') awardTrophy(c, 'gol_horn');
  if (m.k === 'amphis') awardTrophy(c, 'amphis_scale');
  if (m.k === 'udaeus') awardTrophy(c, 'udaeus_blade');
  if (m.k === 'balor') awardTrophy(c, 'balor_eye');
  if (m.k === 'voidgaze') awardTrophy(c, 'void_lamp');
  if (m.k === 'fallstar') awardTrophy(c, 'star_orrery');
  if (c.rival && (c.rival.w || 0) >= 5) awardTrophy(c, 'rival_tip');
});

H.on('bossDown', (f) => {
  const bn = BOSS_NAME[f];
  if (bn) recordWorld('wboss_' + f, `全城冒險者合力討伐了 B${f} 樓層主「${bn}」！`, 'boss');
  const tk = BOSS_TROPHY[f];
  if (tk && WREF && WREF.chars) {
    for (const c of Object.values(WREF.chars)) {
      if (c && c.loc && !c.loc.town && c.loc.f === f) awardTrophy(c, tk);
    }
  }
});

H.on('town', (c, fainted) => {
  if (!c) return;
  const now = Date.now();
  const hadTrip = (c.sess && (c.sess.kills > 0 || c.sess.secs > 30)) || fainted || c._newDeep || c._newTrophy;
  if (!hadTrip && c.godSay && now - c.godSay.at < 5 * 60000) return;
  let reason = 'safe', extra = {};
  if (fainted) reason = 'faint';
  else if (c._newTrophy) { reason = 'trophy'; c._newTrophy = null; }
  else if (c._newDeep) { reason = 'deep'; extra.f = c._newDeep; c._newDeep = null; }
  else if (c.rival && c.rival.w > (c._seenRivalW || 0)) { reason = 'rival'; c._seenRivalW = c.rival.w; }
  else if (c.sess && c.sess.val >= 20000) reason = 'rich';
  godGreet(c, reason, extra);
});

H.on('command', (c, m) => {
  if (m.a === 'chron_open') { c._chron = Date.now(); c._chronK = null; return null; }
  if (m.a === 'dmap_open') { c._dmap = Date.now(); c._dmapK = null; return null; }
  return undefined;
});

H.on('view', (c) => {
  const out = {};
  // 戰利品與主神客廳語：輕量，隨時可供眷族頁顯示
  out.hq = trophiesView(c);
  if (c._chron && Date.now() - c._chron < 5 * 60000) {
    const key = `${ST.ver}:${(c.chron || []).length}`;
    if (c._chronK !== key) {
      c._chronK = key;
      out.chron = { world: ST.world.slice(0, 60), mine: (c.chron || []).slice(0, 50) };
    }
  }
  if (c._dmap && Date.now() - c._dmap < 5 * 60000) {
    const dm = dmapView(c);
    const key = `${dm.maxF}:${dm.curF}:${dm.tod}:${dm.bands.map((b) => b.ppl.length + (b.boss ? b.boss.pct : '')).join(',')}`;
    c._dmapN = (c._dmapN || 0) + 1;
    if (c._dmapK !== key || c._dmapN % 6 === 1) {
      c._dmapK = key;
      out.dmap = dm;
    }
  }
  return out;
});

module.exports = {
  TROPHIES, MAP_BANDS, recordWorld, recordPersonal, awardTrophy, godGreet, dmapView, trophiesView,
  _state: () => ST,
};
