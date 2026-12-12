// 歐拉麗・文字掛機版（fun 分支）：組隊、樓層主、里維拉的資料（純資料）
// 邏輯在 party.js（隊友、仇恨、里維拉）和 boss.js（歌利亞）。規格見 ARCH2.md 第 1、2 節。
'use strict';

// ---------------- 隊伍 ----------------
const PARTY_MAX = 3;            // 玩家以外最多 3 位隊友
// 職責：threat 仇恨倍率（造成傷害、治療換算成仇恨時乘上去）、start 初始仇恨、hpK／defK／atkK 數值傾向
const ROLE = {
  front: { n: '前衛', d: '站在最前面吸引怪物，會挑釁、會保護被打的隊友。', threat: 2.2, start: 18, hpK: 1.3, defK: 1.35, atkK: .9 },
  back:  { n: '後衛', d: '從後面收拾殘血的怪，看到蓄力就打斷。', threat: 1, start: 6, hpK: 1, defK: 1, atkK: 1.1 },
  heal:  { n: '治療', d: '補血、解毒。治療也會引起怪物的注意。', threat: .9, start: 4, hpK: .95, defK: 1, atkK: .6 },
};
const ME_START = 10;            // 玩家的初始仇恨
// 隊友的武器（W 的 wt 可能有 staff／bow／fist，換成最接近的）
const WT = {
  dagger: { n: '短刀', dmg: 1.10, gap: .78 },
  sword:  { n: '劍',   dmg: 1.12, gap: 1 },
  heavy:  { n: '重武器', dmg: .95, gap: 1.35 },
  spear:  { n: '長槍', dmg: 1.08, gap: 1.08 },
  mage:   { n: '法杖', dmg: .7,  gap: 1.15, magic: 1 },
};
const WT_ALIAS = { staff: 'mage', wand: 'mage', bow: 'spear', fist: 'dagger', axe: 'heavy' };
// 隊友沒有實體裝備格：用等級×品級換算「身上的裝」，再丟進跟玩家同一套 engine.stats
// q=1 ≈ 同級良品；q 由 world.npcGearQ／找人門路決定。曲線對齊「該級中段冒險者會穿的量」，無 NPC 專用暗修。
// 高等級旅裝要像「打過深層的人」：曲率加陡、件數補齊（仍 plain、無神匠被動）
const GEAR_LVK = (lv) => (lv >= 6 ? 1.22 : lv >= 5 ? 1.14 : lv >= 4 ? 1.08 : 1);
const GEAR_ATK = (lv, q = 1) => Math.round((16 + 26 * (lv - 1) + 5 * (lv - 1) * (lv - 1)) * q * GEAR_LVK(lv));
const GEAR_DEF = (lv, q = 1) => Math.round((8 + 22 * (lv - 1) + 7 * (lv - 1) * (lv - 1)) * q * GEAR_LVK(lv));
const GEAR_HP = (lv, q = 1) => Math.round((80 + 140 * (lv - 1) + 48 * (lv - 1) * (lv - 1)) * q * GEAR_LVK(lv));
// 歷史欄位：戰鬥已改走 engine.stats，不再乘 ALLY_K（避免「隊友光環／減傷特權」）
const ALLY_K = 1;
// 單下最多扣最大 HP 的比例（物理）。隊友沒有玩家的格擋／姿態／硬殼操作，保留薄薄一層防秒退。
const ALLY_HIT_CAP = { front: .45, back: .4, heal: .35 };
const ALLY_AOE_K = .85; // 全體攻擊略散（玩家可姿態／硬殼，隊友不能）
// Lv≥4 前衛／後衛薄硬殼（比 HIT_CAP 緊）。Lv6 再收一點，比較像有防的人。
const ALLY_SHELL_LV = 4;
const ALLY_SHELL = { front: .16, back: .18 };
// 無治療時，前衛／後衛自己清 DoT（不當主回復）
const ALLY_BANDAGE = { cd: 14, p: .55, lv: 4 };
// 戰鬥輸出／治療倍率：反映同級真實玩家流派樹＋熟練度的實戰強度（Lv5/6 第一級冒險者不再像雜魚）
const ALLY_POWER = { 1: 1, 2: 1.08, 3: 1.22, 4: 1.42, 5: 1.72, 6: 2.08, 7: 2.38 };
const allyPowerK = (a) => ALLY_POWER[Math.min(7, Math.max(1, (a && a.lv) | 0))] || 1;
// 各級實戰詞條池（對齊真實玩家的上品／極品／名匠／神匠詞條，放進 lines 避免被 fixedOf 品質倍率重複放大）
const GEAR_TIER = {
  1: { q: 'plain', plus: 0, hpPct: 0,   atkPct: 0,   defPct: 0,   spd: 0,   crit: 0,   cdmg: 0,   pen: 0,   dr: 0,   blk: .08, leech: 0,   reg: 0 },
  2: { q: 'fine',  plus: 0, hpPct: .08, atkPct: .10, defPct: .08, spd: .06, crit: .04, cdmg: .08, pen: .05, dr: .03, blk: .12, leech: 0,   reg: 0 },
  3: { q: 'rare',  plus: 3, hpPct: .18, atkPct: .22, defPct: .16, spd: .14, crit: .08, cdmg: .18, pen: .12, dr: .06, blk: .16, leech: .01, reg: .001 },
  4: { q: 'rare',  plus: 3, hpPct: .32, atkPct: .38, defPct: .28, spd: .24, crit: .14, cdmg: .34, pen: .20, dr: .11, blk: .20, leech: .03, reg: .002 },
  5: { q: 'named', plus: 6, hpPct: .50, atkPct: .62, defPct: .42, spd: .36, crit: .20, cdmg: .58, pen: .30, dr: .16, blk: .24, leech: .05, reg: .004 },
  6: { q: 'named', plus: 6, hpPct: .72, atkPct: .88, defPct: .58, spd: .50, crit: .26, cdmg: .88, pen: .40, dr: .22, blk: .28, leech: .06, reg: .006 },
  7: { q: 'myth',  plus: 9, hpPct: .92, atkPct: 1.12,defPct: .74, spd: .62, crit: .32, cdmg: 1.15,pen: .48, dr: .26, blk: .32, leech: .08, reg: .008 },
};
/** 合成該級實戰裝備（基底在 fixed、詞條在 lines，跟真實玩家裝備同結構）——給 allyStats／對照模擬共用 */
function synthGear(lv, q, wt, role) {
  lv = Math.max(1, Math.min(7, lv | 0)); q = q > 0 ? q : 1;
  const T = GEAR_TIER[lv] || GEAR_TIER[1];
  const atk = GEAR_ATK(lv, q), def = GEAR_DEF(lv, q), hp = GEAR_HP(lv, q);
  const sub = wt === 'mage' || wt === 'staff' ? 'staff' : (wt || 'sword');
  const isFront = role === 'front', isMag = sub === 'staff' || role === 'heal';
  const atkKey = isMag ? 'magPct' : 'atkPct';
  const mk = (id, slot, n, fixed, lines, extra) => ({
    id, slot, n, fixed, lines: lines.filter((l) => l.v > 0), enh: {}, plus: T.plus, q: T.q, ...(extra || {}),
  });
  const blk = Math.min(.32, T.blk + (isFront ? .06 : 0));
  const g = {
    weapon: mk('_aw', 'weapon', '實戰武器', { atk }, [
      { s: atkKey, v: T.atkPct * .55 }, { s: 'crit', v: T.crit * .5 }, { s: 'armorPen', v: T.pen },
    ], { sub }),
    armor: mk('_aa', 'armor', '實戰鎧甲', { def: Math.round(def * .55), hp: Math.round(hp * .45) }, [
      { s: 'hpPct', v: T.hpPct * .55 }, { s: 'defPct', v: T.defPct * .55 }, { s: 'dmgTaken', v: T.dr * (isFront ? 1.15 : .9) },
    ]),
    shield: mk('_as', 'shield', '實戰盾具', { def: Math.round(def * .24), block: blk }, [
      { s: 'defPct', v: T.defPct * .35 },
    ]),
    head: mk('_ah', 'head', '實戰頭盔', { hp: Math.round(hp * .20), def: Math.round(def * .10) }, [
      { s: 'hpPct', v: T.hpPct * .25 }, { s: 'crit', v: T.crit * .25 },
    ]),
    hands: mk('_agd', 'hands', '實戰護手', { atk: Math.round(atk * .14), def: Math.round(def * .07) }, [
      { s: atkKey, v: T.atkPct * .25 }, { s: 'critDmg', v: T.cdmg * .55 },
    ]),
    feet: mk('_aft', 'feet', '實戰長靴', { hp: Math.round(hp * .14) }, [
      { s: 'speedPct', v: T.spd }, { s: 'evade', v: lv >= 3 ? .02 * (lv - 2) : 0 },
    ]),
    neck: mk('_an', 'neck', '實戰護符', { hp: Math.round(hp * .16), atk: Math.round(atk * .08) }, [
      { s: 'regenPct', v: T.reg },
    ]),
  };
  if (lv >= 3) {
    g.ear = mk('_ae', 'ear', '實戰耳飾', { atk: Math.round(atk * .07) }, [
      { s: 'crit', v: T.crit * .25 }, { s: 'critDmg', v: T.cdmg * .45 },
    ]);
    g.ring = mk('_ar', 'ring', '實戰指環', {}, [
      { s: 'hpPct', v: T.hpPct * .20 }, { s: 'defPct', v: T.defPct * .10 }, { s: atkKey, v: T.atkPct * .20 },
    ]);
  }
  return g;
}
// 隊友倒下後回地面休養幾秒（世界時間；1 世界日 = 1800 秒）
const DOWN_SECS = 900;

// 隊友的招式：每種武器兩招（名字沿用 artsdata 的武技／魔法，效果簡化）
// mul 倍率、aoe 全體、int 打斷蓄力、st 狀態 {名稱: [機率, 秒]}、mag 魔法（無視大半防禦）、el 屬性、hits 連擊
const ASK = {
  dagger: [
    { k: 'twin', n: '連刺', cd: 8, mul: .45, hits: 4 },
    { k: 'pin',  n: '影縫', cd: 12, mul: .75, int: 1, st: { stun: [1, 2] } },
  ],
  sword: [
    { k: 'iron',   n: '斬鐵', cd: 9, mul: 2.15, pen: .5 },
    { k: 'pommel', n: '柄擊', cd: 11, mul: .65, int: 1, st: { stun: [1, 1.5] } },
  ],
  heavy: [
    { k: 'quake',  n: '震地',   cd: 15, mul: .75, aoe: 1, int: 1, st: { stun: [1, 1.5] } },
    { k: 'charge', n: '蓄力斬', cd: 11, mul: 3.0 },
  ],
  spear: [
    { k: 'lunge', n: '突進', cd: 9, mul: 1.9, int: 1 },
    { k: 'sweep', n: '橫掃', cd: 12, mul: .85, aoe: 1, st: { slow: [1, 5] } },
  ],
  mage: [
    { k: 'bolt',  n: '雷矢', cd: 8,  mul: 1.15, mag: 1, el: 'thunder', int: 1, st: { stun: [1, 1] } },
    { k: 'lance', n: '焰槍', cd: 10, mul: 2.9, mag: 1, el: 'fire', st: { burn: [1, 6] } },
    { k: 'starfall', n: '星落炎雨', cd: 14, mul: 1.65, mag: 1, el: 'fire', aoe: 1, minLv: 4 },
  ],
};
const TAUNT = { n: '挑釁', cd: 14 };            // 前衛（和玩家）用：把怪物的注意力全部拉過來
const HEAL = { n: '治癒之光', cd: 5, k: .3, magK: 1.6, at: .6, meAt: .78 };  // 治療：回 30%＋魔攻×1.6；隊友低於 60%、你低於 78% 就補
const CURE = { n: '解毒', cd: 12 };               // 治療：清掉中毒、流血、燃燒
// 隊友的支援（12-09 使用者：「支援技能很少，每次都只看到同一招」）——只給防守：補血、護盾、減傷，不加攻擊（不動成長）
const MASS = { n: '群體治癒', cd: 14, k: .15, magK: .8, at: .7, lv: 2 };   // 治療 Lv.2：兩人以上低於 70% 時，全隊各回 15%＋魔攻 ×0.8
const WARD = { n: '結界', cd: 20, k: .2, at: .45, meAt: .6, lv: 3, t: 10 }; // 法師 Lv.3：你低於 60%、隊友低於 45% 時張護盾
const GUARD = { n: '援護', cd: 30, k: .8, lv: 2, t: 15 };                 // 法師 Lv.2：開戰時替你和隊友加護，15 秒內受傷 −20%

// ---------------- 精簡套裝（不掛玩家流派樹）----------------
// tier：1＝底招（ASK）、2＝Lv≥3、3＝Lv≥5。hash(id) 在同職責主題裡固定選一個。
const ALLY_KITS = {
  front: [
    {
      k: 'ironwall', n: '鐵壁',
      extras: [
        { k: 'brace', n: '鐵壁架勢', cd: 16, selfGuard: 1, tier: 2 },
        { k: 'bash', n: '盾擊', cd: 7, mul: .7, int: 1, st: { stun: [1, 1.2] }, tier: 3 },
      ],
    },
    {
      k: 'breaker', n: '柄擊流',
      extras: [
        { k: 'bash', n: '急柄擊', cd: 6, mul: .65, int: 1, st: { stun: [1, 1.4] }, tier: 2 },
        { k: 'brace', n: '硬擋', cd: 16, selfGuard: 1, tier: 3 },
      ],
    },
  ],
  back: [
    {
      k: 'shadow', n: '影縫',
      extras: [
        { k: 'pin2', n: '封喉', cd: 9, mul: .8, int: 1, st: { stun: [1, 1.5] }, tier: 2 },
        { k: 'finish', n: '追擊', cd: 9, mul: 2.6, exec: .4, tier: 3 },
      ],
    },
    {
      k: 'reaper', n: '收割',
      extras: [
        { k: 'finish', n: '收割', cd: 9, mul: 2.8, exec: .35, tier: 2 },
        { k: 'pin2', n: '斷招', cd: 8, mul: .7, int: 1, tier: 3 },
      ],
    },
  ],
  heal: [
    { k: 'light', n: '光癒', extras: [] },
    {
      k: 'serene', n: '慈光',
      extras: [
        { k: 'gleam', n: '慈光彈', cd: 9, mul: 1.4, mag: 1, el: 'thunder', tier: 3 },
      ],
    },
  ],
};
function kitHash(id) {
  let h = 7;
  for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
function kitTier(lv) {
  lv = Math.max(1, lv | 0);
  return lv >= 5 ? 3 : lv >= 3 ? 2 : 1;
}
function kitOf(n) {
  const role = (n && ROLE[n.role]) ? n.role : 'back';
  const L = ALLY_KITS[role] || ALLY_KITS.back;
  const pick = L[kitHash(n && n.id) % L.length];
  return { k: pick.k, n: pick.n, role, extras: pick.extras || [] };
}
function skillsOf(a) {
  const wt = (a && WT[a.wt]) ? a.wt : (WT_ALIAS[a && a.wt] || 'sword');
  const lv = (a && a.lv) || 1;
  const base = (ASK[wt] || ASK.sword).filter((s) => !s.minLv || lv >= s.minLv);
  const kit = (a && a.kit) || kitOf(a || {});
  const tier = kitTier(lv);
  for (const s of kit.extras || []) if ((s.tier || 2) <= tier) base.push(s);
  return base;
}
function allyShellPct(a) {
  if (!a || (a.lv | 0) < ALLY_SHELL_LV) return 0;
  if (a.role === 'heal') return 0;
  return ALLY_SHELL[a.role] || 0;
}

// 隊友的台詞（W 沒給 line 時的備用）；{n} 是名字，嚴守無「他／她」、零 AI 雞湯
const LINES = {
  join:  ['「走吧，我會跟緊你。」', '「今天也拜託了。」', '「別逞強喔。」', '「後面交給我。」'],
  down:  ['「抱歉，先撤了……」', '「可惡，腳不聽使喚了。」', '「先退半步，別管我！」'],
  save:  ['「危險！」', '「我來擋！」', '「撐住，換我上！」'],
  heal:  ['「別動，馬上好。」', '「傷口給我看。」', '「呼吸，慢慢來。」'],
  win:   ['「贏了！這下能吹一整年！」', '「總算放倒這傢伙了。」', '「手還在發麻，真硬的仗。」'],
};
// 單機也有人味：隊友喝自備藥、神扛格擋、見你殘血、戰間喘息的個性台詞（節流觸發，不洗版）
const BANTER = {
  pot: {
    _: ['「先灌一瓶藥水，還能再戰！」', '「還撐得住，再喝一口。」'],
    hot: ['「哈啊！藥灌下去了，放馬過來！」', '「苦得要命，但力氣回來了！」'],
    cold: ['「喝了一瓶，血線穩住了。」', '「別分心，我補過藥了。」'],
    serious: ['「回復藥已飲用，戰線維持。」', '「腰包還夠，繼續推進。」'],
    greedy: ['「嘖，又燒掉一瓶藥錢，回城得多撿幾顆魔石。」', '「這瓶算公費吧？先喝再說！」'],
    proud: ['「只是稍作補給，別大驚小怪。」', '「這種傷灌一瓶就夠了。」'],
    gentle: ['「我先補一口氣，不用替我擔心。」', '「喝過藥好多了，你那邊沒事吧？」'],
    friendly: ['「呼，好險有先塞藥水在腰包裡！」', '「喝完這瓶又是一條好漢！」'],
    lazy: ['「好痛好痛……還好出門有帶藥。」', '「先喝一口，別打那麼猛啦……」'],
    timid: ['「嗚、手都在抖，先喝瓶藥壓壓驚……」', '「差點以為要倒了，好險還有藥！」'],
    cunning: ['「留得青山在，先灌一瓶保本。」', '「藥水省不得，活著才有錢分。」'],
  },
  block: [
    '「這點力道可掀不翻我！」',
    '「盾架穩了，儘管往後打！」',
    '「哼，刮漆都算不上！」',
    '「正面交給我扛著，別管那隻！」',
  ],
  worry: [
    '「喂，你臉色都發白了，快喝藥！」',
    '「別硬撐啊，退半步我先頂著！」',
    '「血線太低了，先顧好自己！」',
  ],
  rest: {
    _: ['「前面通道的魔石味變濃了，補給還夠吧？」', '「剛才那波配合得挺順，回醉鹿亭喝一杯吧。」', '「靴子沾滿泥了，回地面肯定得刷半天。」'],
    hot: ['「熱身完畢！下一波來多少都不怕！」', '「哈哈，跟你並肩打起來就是痛快！」'],
    cold: ['「呼吸調勻，下一個轉角怪會更密。」', '「刀口沒捲，可以繼續走。」'],
    serious: ['「目前消耗在預期內，保持隊形。」', '「藥水與裝備都確認過了，隨時出發。」'],
    greedy: ['「剛剛掉的魔石成色不錯，這趟穩賺。」', '「等會回城先去瞄一眼素材行情吧。」'],
    friendly: ['「跟你一起下地城安心多了，下次也約我喔！」', '「剛才那一刀超帥的，教教我嘛！」'],
    gentle: ['「趁現在喘口氣吧，別把自己逼太緊。」', '「有哪裡擦傷嗎？趁空檔讓我看看。」'],
    lazy: ['「呼……可以就地坐五分鐘嗎？」', '「這層的怪怎麼打不完啊，好想回去吃熱湯。」'],
    proud: ['「還算跟得上我的節奏，不錯。」', '「雜魚清乾淨了，往更深處走吧。」'],
    timid: ['「剛、剛才沒拖你後腿吧？」', '「呼……還好大家都在，一個人來我早腿軟了。」'],
    cunning: ['「這帶剛清過，說不定轉角會撞見好貨。」', '「剛剛那波省了不少藥，划算。」'],
  },
};

// ---------------- 深層樓層主（全城 raid，同歌利亞）----------------
// B27／37／49／60：共用 HP、誰打倒都行、重生前全城可過。
// 2026-12-10：固定表已被同層小怪曲線反超（深層王攻／血輸小怪）→ 載入時用 data.lordStats 重算。
// 血／攻跟 MON 曲線走且明顯高過同層小怪；hitCap＋連擊磨硬殼（壓力至少不輸黑角）。
const AMPHIS_RAID = {
  f: 27, zone: 'lair', k: 'amphis', feat: 'amphis',
  n: '雙頭水蛇', lv: 32, title: '大瀑布的雙頭',
  hp: 450000, atk: 340, def: 90, spd: 62, dex: 200,
  respawnDays: 21, mist: .55, // 越深越久才重生：歌利亞 14 → 雙頭 21 → 烏戴歐斯 30 → 巴洛爾 50（使用者 12-09）
  regen: { fight: .0015, idle: .02, steam: .08 }, // 同歌利亞：流血／燃燒會停再生
  atkGap: 1.0,
  phases: [
    { at: 1, n: '第一階段', gapK: 1, atkK: 1 },
    { at: .55, n: '第二階段・雙頭齊鳴', gapK: .72, atkK: 1.22 },
    { at: .22, n: '第三階段・紅霧沸騰', gapK: .52, atkK: 1.45 },
  ],
  sig: { k: 'acidmist', n: '雙頭毒霧潭', d: '法術受紅霧削弱；未打斷「劇毒瀑流」會讓中毒／緩速中的對手替雙頭回血。' },
  moves: {
    slam: { n: '雙頭撕咬', tell: '雙頭同時張開大口——（{t} 秒後全體撕咬！）', verb: '兩排毒牙同時咬下來', t: 2.2, k: 2.4, aoe: 1, int: 0, st: { bleed: [.55, 6] }, every: [14, 11, 8] },
    venom: { n: '劇毒瀑流', tell: '雙頭昂起吐出深紫毒霧——（{t} 秒內打斷，否則劇毒瀑流侵蝕全場並吸取毒血再生！）', verb: '腐蝕毒瀑吞沒整個深潭', t: 2.3, k: 1.5, aoe: 1, int: 1, mag: 1, st: { poison: [1, 10], slow: [.8, 5] }, every: [0, 16, 12] },
    roar: { n: '紅霧吐息', tell: '右頭鼓起腮幫，紅霧湧出——（{t} 秒後魔法削弱的紅霧席捲全場，打斷牠！）', verb: '紅霧吞掉了魔力', t: 2.5, k: .75, aoe: 1, int: 1, mag: 1, st: { slow: [.85, 4] }, every: [0, 18, 13] },
    howl: { n: '藍焰急襲', tell: '左頭燃起藍焰，對準血最少的人——（{t} 秒後藍焰急襲）', verb: '藍焰貼著水面燒過來', t: 2.0, k: 3.0, mag: 1, tg: 'weak', int: 1, every: [20, 15, 0] },
    steam: { n: '深潭再生', tell: '雙頭的傷口滲出黑色的水——（{t} 秒內打斷，否則大量再生！）', t: 4.2, int: 1, every: [0, 0, 20] },
  },
  exc: { join: 4, share: 6, last: 3, minShare: .02 },
  loot: { shard: '雙頭水蛇的鱗', fang: '雙頭水蛇的毒牙', hide: '雙頭水蛇的鱗' },
  lines: {
    wake: '水面……不，整個深潭都在動。雙頭的白龍從瀑布潭裡抬起頭。',
    enter: '你踏進雙頭水蛇的深潭。水聲很大，霧氣裡有兩雙眼睛。',
    idle: '深潭安靜下來，只剩瀑布聲。雙頭水蛇已經被打倒了。',
    flee: '你們退出了深潭。身後紅霧還在水面打轉……',
    regen: '沒有人在戰鬥——雙頭的傷口滲著黑水癒合了。',
  },
  nextN: '往 B28 的路',
};
const UDAEUS_RAID = {
  f: 37, zone: 'lair', k: 'udaeus', feat: 'udaeus',
  n: '黑骸骨巨人', lv: 42, title: '白宮的骨王',
  hp: 900000, atk: 400, def: 110, spd: 48, dex: 200,
  respawnDays: 30,
  regen: { fight: .0015, idle: .02, steam: .08 },
  atkGap: 1.05,
  phases: [
    { at: 1, n: '第一階段', gapK: 1, atkK: 1 },
    { at: .6, n: '第二階段・黑劍高舉', gapK: .7, atkK: 1.2 },
    { at: .25, n: '第三階段・骨海', gapK: .5, atkK: 1.42 },
  ],
  sig: { k: 'blacksword', n: '黑王喚劍・破陣', d: '二階段拔出漆黑王劍；面對無法打斷的「漆黑王劍・裂空」時擺出防禦姿態，可彈返傷害並破甲！' },
  moves: {
    slam: { n: '黑劍橫掃', tell: '黑骸骨巨人拔出漆黑大劍——（{t} 秒後全體橫掃！）', verb: '黑劍掃過整個白宮', t: 2.4, k: 2.7, aoe: 1, int: 0, brk: 1, st: { bleed: [.75, 8] }, every: [15, 12, 9] },
    bslash: { n: '漆黑王劍・裂空', tell: '黑骸骨巨人雙手高舉漆黑王劍，劍鋒裂開空間——（{t} 秒後無法打斷的裂空斬！快架起防禦！）', verb: '漆黑王劍斬裂白宮', t: 2.5, k: 3.1, aoe: 1, int: 0, brk: 1, st: { sunder: [1, 6] }, every: [0, 18, 13] },
    roar: { n: '骨牆崩落', tell: '王座上的白石開始裂開——（{t} 秒後骨牆砸下，打斷牠！）', verb: '白石與骨片砸向全場', t: 2.5, k: .65, aoe: 1, int: 1, st: { stun: [.75, 2] }, every: [0, 20, 14] },
    summon: { n: '喚出斯巴達', tell: '骨縫裡湧出士兵的腳步聲……（{t} 秒後斯巴達骷髏兵湧出）', t: 2.0, int: 0, every: [0, 26, 20] },
    howl: { n: '點名斬', tell: '黑劍對準血最少的人——（{t} 秒後點名斬）', verb: '黑劍直直劈了下來', t: 2.0, k: 3.3, tg: 'weak', int: 1, every: [22, 16, 0] },
    steam: { n: '骨殖再生', tell: '散落的骨片自己爬回來——（{t} 秒內打斷，否則大量再生！）', t: 4.2, int: 1, every: [0, 0, 22] },
  },
  summonMons: ['spartoi', 'spartoi', 'wraith'],
  exc: { join: 5, share: 7, last: 4, minShare: .02 },
  loot: { shard: '黑骸骨巨人的骨', fang: '黑骸骨巨人的黑劍', hide: '黑骸骨巨人的骨' },
  lines: {
    wake: '王座下的白石裂開，一隻漆黑的骨手伸了出來。骨縫裡湧出士兵的腳步聲。',
    enter: '你踏進白宮深處的王座。白石冰冷，空氣裡有骨灰的味道。',
    idle: '王座空了。黑骸骨巨人已經被打倒了。',
    flee: '你們退出了白宮。身後骨片還在地上顫動……',
    regen: '沒有人在戰鬥——散落的骨片自己拼了回去。',
  },
  nextN: '往 B38 的路',
};
const BALOR_RAID = {
  f: 49, zone: 'lair', k: 'balor', feat: 'balor',
  n: '獨眼巨魔', lv: 55, title: '荒野的獨眼',
  hp: 1800000, atk: 520, def: 130, spd: 50, dex: 220,
  respawnDays: 50,
  regen: { fight: .0012, idle: .018, steam: .07 },
  atkGap: 1.1,
  phases: [
    { at: 1, n: '第一階段', gapK: 1, atkK: 1 },
    { at: .55, n: '第二階段・獨眼蓄光', gapK: .68, atkK: 1.25 },
    { at: .2, n: '第三階段・末日之瞳', gapK: .48, atkK: 1.5 },
  ],
  sig: { k: 'evileye', n: '灼熱魔眼威壓', d: '「灼熱魔眼・直視」會灼燒並破甲全場；舉盾或張開防禦姿態／護盾可大幅偏折魔眼視線。' },
  moves: {
    slam: { n: '山崩撞擊', tell: '獨眼巨魔整座山般的身體往前傾——（{t} 秒後全體撞擊！）', verb: '整座山砸了下來', t: 2.6, k: 2.8, aoe: 1, int: 0, st: { stun: [.55, 2] }, every: [16, 12, 9] },
    gaze: { n: '灼熱魔眼・直視', tell: '獨眼瞳孔劇烈收縮，炙熱紅光籠罩整片荒野——（{t} 秒內打斷或架起防禦！）', verb: '灼熱魔眼的直射貫穿荒野', t: 2.4, k: 2.4, aoe: 1, int: 1, mag: 1, st: { burn: [1, 10], sunder: [1, 6] }, every: [18, 14, 10] },
    roar: { n: '深紅光束', tell: '巨大的獨眼開始蓄光——（{t} 秒後深紅光束掃過荒野，打斷牠！）', verb: '一道深紅光束掃過整片荒野', t: 2.6, k: .85, aoe: 1, int: 1, mag: 1, st: { burn: [1, 8] }, every: [0, 18, 13] },
    summon: { n: '喚出弗摩爾', tell: '荒野的風捲起沙塵……（{t} 秒後弗摩爾湧出）', t: 2.1, int: 0, every: [0, 28, 22] },
    howl: { n: '點名凝視', tell: '獨眼對準血最少的人——（{t} 秒後凝視轟擊）', verb: '獨眼的視線燒穿了空氣', t: 2.1, k: 3.5, mag: 1, tg: 'weak', int: 1, every: [22, 16, 0] },
    steam: { n: '荒野再生', tell: '傷口冒出焦黑的煙——（{t} 秒內打斷，否則大量再生！）', t: 4.5, int: 1, every: [0, 0, 24] },
  },
  summonMons: ['fomor', 'fomor', 'fwolf'],
  exc: { join: 6, share: 8, last: 4, minShare: .02 },
  loot: { shard: '獨眼巨魔的角', fang: '獨眼巨魔的眼', hide: '獨眼巨魔的角' },
  lines: {
    wake: '地平線盡頭緩緩立起一座黑影般的巨山。山腹正中央睜開了一隻灼紅獨眼，熱風捲著碎石撲面而來。',
    enter: '你走到荒野的盡頭。地平線上那座山……在看著你。',
    idle: '荒野空了。獨眼巨魔已經被打倒了。',
    flee: '你們退出了荒野。身後那隻眼睛還半睜著……',
    regen: '沒有人在戰鬥——焦黑的煙裡，傷口慢慢合起來。',
  },
  nextN: '往 B50 的路',
};
const VOIDGAZE_RAID = {
  f: 60, zone: 'lair', k: 'voidgaze', feat: 'voidgaze',
  n: '深淵之瞳', lv: 62, title: '無圖地帶的監視者',
  hp: 2800000, atk: 620, def: 150, spd: 52, dex: 240,
  respawnDays: 70,
  regen: { fight: .001, idle: .016, steam: .06 },
  atkGap: 1.05,
  phases: [
    { at: 1, n: '第一階段', gapK: 1, atkK: 1 },
    { at: .55, n: '第二階段・裂縫睜眼', gapK: .65, atkK: 1.28 },
    { at: .2, n: '第三階段・深淵凝視', gapK: .45, atkK: 1.55 },
  ],
  sig: { k: 'siphon', n: '虛空吸魔', d: '「虹膜虹吸」會抽走全場精神力並轉化為深淵之瞳的生命；打斷或飲用「裂隙凝神藥」可有效抵抗。' },
  moves: {
    slam: { n: '裂縫塌陷', tell: '紫晶裂縫開始往內塌——（{t} 秒後全體砸落！）', verb: '整條裂縫砸了下來', t: 2.7, k: 2.9, aoe: 1, int: 0, st: { stun: [.55, 2] }, every: [16, 12, 9] },
    drain: { n: '虹膜虹吸', tell: '無瞳之眼逆向旋轉，空氣裡的魔力被抽成漩渦——（{t} 秒內打斷，否則全場精神力被抽乾！）', verb: '虛空漩渦強行抽走精神力', t: 2.4, k: 1.6, aoe: 1, int: 1, mag: 1, every: [16, 13, 10] },
    roar: { n: '無瞳視線', tell: '虛空中央的眼睛對準全場——（{t} 秒後黑光掃過，打斷牠！）', verb: '沒有瞳孔的視線壓碎空氣', t: 2.7, k: .9, aoe: 1, int: 1, mag: 1, st: { slow: [.8, 6], burn: [.5, 8] }, every: [0, 18, 12] },
    summon: { n: '喚出紫晶巨像', tell: '裂縫深處有東西在爬……（{t} 秒後紫晶巨像湧出）', t: 2.2, int: 0, every: [0, 30, 22] },
    howl: { n: '點名凝視', tell: '眼睛盯上血最少的人——（{t} 秒後凝視轟擊）', verb: '視線像釘子一樣釘了下去', t: 2.1, k: 3.6, mag: 1, tg: 'weak', int: 1, every: [22, 15, 0] },
    steam: { n: '深淵再生', tell: '虹膜的裂紋自己合上——（{t} 秒內打斷，否則大量再生！）', t: 4.6, int: 1, every: [0, 0, 24] },
  },
  summonMons: ['cryshulk', 'cryshulk', 'riftw'],
  exc: { join: 7, share: 9, last: 5, minShare: .02 },
  loot: { shard: '深淵之瞳的外殼', fang: '深淵之瞳的虹膜', hide: '深淵之瞳的外殼' },
  lines: {
    wake: '裂縫中央，一隻沒有瞳孔的眼睛慢慢睜開。公會的地圖，到這裡就畫完了。',
    enter: '你走到深淵的中央。腳下的紫晶在跳——有什麼東西在看著你。',
    idle: '深淵空了。那隻眼睛已經閉上。',
    flee: '你們退出了深淵。背後那道縫，還是半開著……',
    regen: '沒有人在戰鬥——虹膜上的裂紋自己合了起來。',
  },
  nextN: '往 B61 的路',
};
const FALLSTAR_RAID = {
  f: 70, zone: 'lair', k: 'fallstar', feat: 'fallstar',
  n: '墜星龍', lv: 72, title: '星墜之坑的主人',
  hp: 3600000, atk: 760, def: 170, spd: 56, dex: 260,
  respawnDays: 80,
  regen: { fight: .001, idle: .016, steam: .06 },
  atkGap: 1.05,
  phases: [
    { at: 1, n: '第一階段', gapK: 1, atkK: 1 },
    { at: .55, n: '第二階段・星核發亮', gapK: .65, atkK: 1.3 },
    { at: .2, n: '第三階段・墜星', gapK: .45, atkK: 1.6 },
  ],
  sig: { k: 'meteor', n: '星核過載', d: '二階段起發動無法打斷的「星墜・天火焚原」；撐過星墜的冒險者可趁星核裂開（破甲）全力反攻！' },
  moves: {
    slam: { n: '墜星', tell: '頭頂的岩壁開始發紅——（{t} 秒後星火砸落全場！）', verb: '燒紅的星屑整片砸了下來', t: 2.7, k: 3, aoe: 1, int: 0, st: { stun: [.55, 2], burn: [.6, 8] }, every: [16, 12, 9] },
    nova: { n: '星墜・天火焚原', tell: '墜星龍振翼直衝穹頂，整顆星核過載發白——（{t} 秒後無法打斷的星火墜落！快架起防禦！）', verb: '沸騰的星核火雨吞沒整座隕坑', t: 3.0, k: 3.3, aoe: 1, int: 0, mag: 1, st: { burn: [1, 10] }, every: [0, 20, 14] },
    roar: { n: '龍息', tell: '龍張開嘴，喉嚨裡的星核越來越亮——（{t} 秒後龍息掃過，打斷牠！）', verb: '白色的龍息把地面燒成玻璃', t: 2.7, k: .95, aoe: 1, int: 1, mag: 1, st: { burn: [.9, 10] }, every: [18, 14, 10] },
    summon: { n: '喚出隕鐵巨人', tell: '坑壁上的隕鐵在動……（{t} 秒後隕鐵巨人站起來）', t: 2.2, int: 0, every: [0, 30, 22] },
    howl: { n: '點名俯衝', tell: '龍盯上血最少的人——（{t} 秒後俯衝）', verb: '整條龍從上面撞了下來', t: 2.1, k: 3.8, tg: 'weak', int: 1, every: [22, 15, 0] },
    steam: { n: '星核再燃', tell: '龍胸口的星核重新燒起來——（{t} 秒內打斷，否則大量再生！）', t: 4.6, int: 1, every: [0, 0, 24] },
  },
  summonMons: ['meteorg', 'meteorg', 'starserp'],
  exc: { join: 8, share: 10, last: 6, minShare: .02 },
  loot: { shard: '墜星龍的逆鱗', fang: '墜星龍的星核', hide: '墜星龍的逆鱗' },
  lines: {
    wake: '坑底的星核裂開了。一條龍從裡面抬起頭，身上的鱗還在發光。',
    enter: '你走到坑的正中央。腳下的玻璃很燙——上面有東西在看著你。',
    idle: '坑底空了。墜星龍已經倒下。',
    flee: '你們退出了坑底。背後的星核，還在發光……',
    regen: '沒有人在戰鬥——龍鱗上的裂痕被星火燒合了。',
  },
  nextN: '未知深淵的盡頭，再往下已無公會紀錄',
};
const SHARED_LORDS = { 27: AMPHIS_RAID, 37: UDAEUS_RAID, 49: BALOR_RAID, 60: VOIDGAZE_RAID, 70: FALLSTAR_RAID };

// ---------------- 歌利亞（B17 嘆息大廳的樓層主）----------------
// 全伺服器共用一隻；HP 共用，傷害累加。hp／atk／def 在檔案末用 lordStats(17) 覆寫。
const GOLIATH = {
  n: '歌利亞', lv: 22, title: '嘆息之壁的巨人',
  hp: 150000, atk: 280, def: 100, spd: 60, dex: 200, // 佔位；載入後 lordStats 覆寫
  respawnDays: 14,          // 被打倒後幾個世界日重生
  // 回血：每秒回最大 HP 的比例。戰鬥中（有人在打）、沒人在打（撤退或全滅之後）、第三階段的蒸氣再生
  regen: { fight: .0015, idle: .02, steam: .1 },
  atkGap: 1.15,             // 2026-12-09：硬殼扛得住單下 → 加快出手頻率（原本 1.8）
  phases: [
    { at: 1,   n: '第一階段', gapK: 1,   atkK: 1 },
    { at: .6,  n: '第二階段・激怒', gapK: .75, atkK: 1.18 },
    { at: .25, n: '第三階段・狂暴', gapK: .55, atkK: 1.4 },
  ],
  // 大招：t 預告秒數、every 間隔（秒，依階段）、int 可以打斷、k 傷害倍率
  moves: {
    slam:   { n: '高舉雙拳', tell: '歌利亞高舉雙拳——（{t} 秒後全體重擊，擺出防禦姿態！）', verb: '雙拳砸碎了地面', t: 2.6, k: 2.6, aoe: 1, int: 0, st: { stun: [.45, 1.5] }, every: [16, 13, 10] },
    roar:   { n: '吸氣・咆哮', tell: '歌利亞深深吸氣，胸口鼓得像要裂開——（{t} 秒後咆哮：全場暈眩，打斷牠！）', verb: '咆哮震動了整個大廳', t: 2.6, k: .55, aoe: 1, int: 1, mag: 1, st: { stun: [1, 2.5] }, every: [0, 20, 15] },
    summon: { n: '召喚', tell: '大廳的牆壁出現裂痕……（{t} 秒後牆壁湧出怪物）', t: 2.2, int: 0, every: [0, 32, 26] },
    howl:   { n: '咆哮砲', tell: '歌利亞張開大嘴對準後排——（{t} 秒後咆哮砲，打 HP 最低的人）', verb: '從嘴裡轟出咆哮砲', t: 2.2, k: 3.2, mag: 1, tg: 'weak', int: 1, every: [22, 17, 0] },
    steam:  { n: '蒸氣再生', tell: '歌利亞的傷口冒出白色蒸氣，肉在蠕動——（{t} 秒內打斷，否則大量再生！）', t: 4.5, int: 1, every: [0, 0, 22] },
  },
  summonMons: ['lizknight', 'liger', 'bugbear'],
  // 結算：偉業依貢獻（參加 +3，傷害比例最多再 +5，最後一擊 +3）
  exc: { join: 3, share: 5, last: 3, minShare: .02 },
  // 素材（進背包）：每個人都有碎片；貢獻第一名和最後一擊拿牙；前三名拿皮
  loot: { shard: '歌利亞的魔石碎片', fang: '歌利亞的牙', hide: '歌利亞的皮' },
  // 戰鬥紀錄文字
  lines: {
    wake:  '嘆息大廳的牆壁裂開了。灰色的巨人從裂縫裡站起來——樓層主「歌利亞」。',
    enter: '你踏進嘆息大廳。天花板高得看不見，空氣裡都是石灰的味道。',
    idle:  '大廳空蕩蕩的，只剩牆上巨大的裂痕。歌利亞已經被打倒了。',
    flee:  '你們退出了嘆息大廳。身後傳來歌利亞的咆哮，牠的傷口正冒著蒸氣慢慢合起來……',
    regen: '沒有人在戰鬥——歌利亞的傷口冒著蒸氣癒合了。',
  },
};

// ---------------- 里維拉（B18 安全樓層）----------------
// 冒險者自己蓋的地下城市。東西都貴得離譜（原作的「里維拉價格」），收購也壓得很低
const RIVIRA = {
  n: '里維拉', d: '盤踞在安全樓層的岩壁上、由冒險者自己蓋起來的「世界最美的無法地帶」。',
  buyK: .6,                 // 收購：魔石和素材 ×0.6
  shop: [
    { k: 'pot',   n: '回復藥水', d: '地面賣 ₣{base} 的那瓶。', mul: 3.5, base: 'potion' },
    { k: 'pot5',  n: '回復藥水（五瓶裝）', d: '老闆說「多買多貴」，但其實是一樣的價錢。', mul: 3.5, base: 'potion', qty: 5 },
    { k: 'enh',   n: '強化石', d: '地面工坊賣的同一顆，只是走了 18 層。', mul: 3, base: 'stone' },
    { k: 'mind',  n: '精神藥', d: '當場喝掉：精神力回滿。', price: 1800 },
    { k: 'meal',  n: '迷宮特製燉肉', d: '當場吃掉：HP 回滿，下次出手前心情很好。', price: 2400 },
  ],
  inn: { n: '「沉睡的獨角獸」旅店', base: 3000, perAlly: 1200, d: '一晚的床位。HP、精神力回滿，隊友也是。' },
  // 布告欄：謠言（隨機）＋收購委託（每個世界日換一次：某種 B16–17 素材用 ×2 收）
  dealK: 2, dealMats: ['熊獸的毛皮', '獠牙虎的牙', '戰鬥野豬的獠牙', '暗黑菌菇的孢子', '水晶螳螂的鐮刀', '蜥蜴人戰士的骨盾', '熊獸的爪'],
  dealN: 5,
  shops: ['獨眼的道具屋', '「水晶亭」雜貨', '不問來歷的收購站', '「骨頭與麵包」食堂'],
  rumors: [
    '聽說嘆息大廳的巨人，被打倒以後兩週又會從牆壁裡長出來。',
    '有人在 B18 的湖邊看到會發光的魚。吃了會怎樣？沒人敢試。',
    '這裡的藥水為什麼這麼貴？因為搬下來的人也要吃飯啊。',
    '里維拉已經被怪物毀掉三百多次了，每次都在一週內重建。',
    '店名都是隨便取的，老闆也會換人，別問上一個老闆去哪了。',
    '天花板的水晶會隨時間變亮變暗，這裡也有「白天」和「晚上」。',
    '有個傢伙在旅店睡了三天，醒來的時候帳單比他的劍還貴。',
    '在這裡賒帳？可以啊，抵押你的武器。',
    '往下的樓梯就在樹林的另一頭——公會還不准人下去。',
    '歌利亞的牙拿到地面鐵匠那裡，可以打出不得了的武器。',
    '別在旅店裡打架，上次打架的人被丟進湖裡了。',
    '有人說這裡的冒險者比怪物還難纏。這不是謠言。',
  ],
  deeper: '公會的地圖只畫到這裡。',
  // 前線營地（DEEP_PLAN K3）：全伺服器一起捐錢捐素材蓋設施；效果都是「方便」，不加攻防經驗
  fac: [
    { k: 'apoth', n: '藥草屋', d: '藥水只賣地面的兩倍（原本三倍半）。', mood: '藥草的味道從門縫飄出來。老闆揮了揮手：「新蓋的屋，價錢也公道一點。」', m: 800000, mats: { '獠牙虎的牙': 30, '曼陀羅草的根': 15 } },
    { k: 'inn', n: '旅店的新棟', d: '旅店半價。', mood: '新棟的床鋪乾乾淨淨，櫃檯的人把價錢劃掉一半：「感謝各位捐的木頭。」', m: 600000, mats: { '熊獸的毛皮': 30, '樹精的心材': 15 } },
    { k: 'buy', n: '收購站的新秤', d: '收購改成地面的七成半（原本六成）。', mood: '新秤晃了晃，收購的人咂嘴：「這回算得公道一點了。」', m: 500000, mats: { '蜥蜴人戰士的骨盾': 20, '鐵甲蟹的螯': 15 } },
    { k: 'store', n: '倉庫', d: '背包可以託運回地面的倉庫（抽一成運費），不用自己扛上去。', mood: '倉庫門口堆著往上搬的箱子。搬運工朝你點頭：「東西放這裡就好。」', m: 1000000, mats: { '戰鬥野豬的獠牙': 30, '黑曜石': 20 } },
    { k: 'tower', n: '瞭望塔', d: '遇襲提早一天知道；看得到深層樓層主什麼時候再出現。', mood: '瞭望塔上有人在望遠。風一吹，旗子啪地一響。', m: 1200000, mats: { '水晶螳螂的鐮刀': 30, '石像鬼的翼石': 15 } },
    { k: 'board', n: '懸賞板', d: '布告欄的收購委託改成地面的三倍。', mood: '懸賞板上的字寫得密密麻麻，價錢比以前好看多了。', m: 400000, mats: { '暗黑菌菇的孢子': 30, '槍蜻蜓的翅膀': 15 } },
  ],
  raid: { gap: [4, 7], len: 1, need: 40, npcMax: 32, npcHr: 4, townEvery: 2, pay: 1500, lose: .4 }, // 間隔（世界日）、持續（世界日）、要擋下幾隻、NPC 冒險者最多幫幾隻、每小時最多幾隻、里維拉的人每幾小時自己擋下一隻、每隻謝禮、被毀的設施剩幾成（使用者 12-09：NPC 多幫忙）
};

// B50 深層營地建設（最小版）：全伺服器捐錢捐深層素材；效果只做方便，不加攻防經驗
const DEEPCAMP = {
  n: '深層營地', d: 'B50 的安全區。遠征隊留下來的帳篷，大家一起把它蓋成第二個前線補給基地。',
  fac: [
    { k: 'apot',   n: '藥商帳篷', d: '營地藥水改賣地面的兩倍（原本四倍）。', mood: '燈亮著，藥瓶在架子上叮噹響。商人朝你點頭：「進來的都是自己人。」', m: 800000, mats: { '弗摩爾的角': 20, '荒野狼的毛皮': 25 } },
    { k: 'rest',   n: '休息帳', d: '在營地休息、站著喘口氣時，回復快一倍。', mood: '帳裡鋪了厚毯子，營火的熱氣從縫裡透進來。', m: 600000, mats: { '荒野巨蜥的鱗': 20, '荒野飛龍的翼膜': 12 } },
    { k: 'ship',   n: '深層託運站', d: '可在 B50 把背包魔石與素材託運回地面倉庫（抽 12% 運費），推無圖地帶免一直跑回城。', mood: '搬運隊把木箱綁上魔石滑索，工頭拍拍箱蓋：「放心，東西一定送到地面倉庫。」', m: 1500000, mats: { '荒野狼的毛皮': 30, '弗摩爾的角': 25 } },
    { k: 'kettle', n: '營火燉肉鍋', d: '在 B50 花 ₣6,000 喝一碗深層熱湯：全隊 HP／精神力回滿、解狀態，並獲得 3 分鐘戰意。', mood: '大鐵鍋裡滾著辛辣的濃湯，連剛從無圖地帶爬回來的人聞到都露出笑容。', m: 1000000, mats: { '荒野巨蜥的鱗': 25, '荒野飛龍的翼膜': 15 } },
    { k: 'anvil',  n: '野戰打鐵棚', d: '在 B50 就能就地檢修磨損或裂開的魔劍武器，不必爬五十層回地面。', mood: '炭火在風裡呼呼響著，隨隊鐵匠敲了敲鐵砧：「劍裂了就拿過來，這裡照樣修。」', m: 1800000, mats: { '弗摩爾的角': 30, '獨眼巨魔的角': 5 } },
  ],
};

// 模擬器的假隊友（sim.js --party N；沒有 W 的名單時也用來測試）
const SIM_ALLIES = [
  { id: 'sim_a', n: '模擬前衛', wt: 'sword', role: 'front', pers: 'serious' },
  { id: 'sim_b', n: '模擬後衛', wt: 'spear', role: 'back', pers: 'cold' },
  { id: 'sim_c', n: '模擬治療', wt: 'mage', role: 'heal', pers: 'gentle' },
];

// 套用同層小怪曲線的樓層主強度（含 hitCap）；存檔 maxhp 會在 boss／raidboss.norm 對齊
(function applyLordCurve() {
  const D = require('./data');
  const patch = (G, f) => { const s = D.lordStats(f); G.hp = s.hp; G.atk = s.atk; G.def = s.def; G.hitCap = s.hitCap; G.f = G.f || f; };
  patch(GOLIATH, 17);
  for (const G of Object.values(SHARED_LORDS)) patch(G, G.f);
})();

module.exports = {
  PARTY_MAX, ROLE, ME_START, WT, WT_ALIAS, GEAR_ATK, GEAR_DEF, GEAR_HP, GEAR_LVK, GEAR_TIER, synthGear,
  ALLY_K, ALLY_HIT_CAP, ALLY_AOE_K, ALLY_SHELL_LV, ALLY_SHELL, ALLY_BANDAGE, ALLY_POWER, ALLY_KITS,
  kitOf, kitTier, kitHash, skillsOf, allyShellPct, allyPowerK,
  DOWN_SECS, ASK, TAUNT, HEAL, CURE, MASS, WARD, GUARD, LINES, BANTER,
  GOLIATH, AMPHIS_RAID, UDAEUS_RAID, BALOR_RAID, VOIDGAZE_RAID, FALLSTAR_RAID, SHARED_LORDS, RIVIRA, DEEPCAMP, SIM_ALLIES,
};
