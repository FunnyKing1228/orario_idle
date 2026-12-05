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
// 隊友沒有裝備：用等級換算一份「看不見的裝備」（Lv.2 的隊友大約是剛升 Lv.2 的玩家）
const GEAR_ATK = (lv) => 10 + 18 * (lv - 1);
const GEAR_DEF = (lv) => 4 + 12 * (lv - 1);
const GEAR_HP = (lv) => 60 * lv;
const ALLY_K = Number(process.env.ALLY_K || .5); // 隊友的整體傷害（sim 校準：太強會讓怪在碰到玩家之前就死光，玩家的耐久、敏捷長不起來）
// 隊友倒下後回地面休養幾秒（世界時間；1 世界日 = 1800 秒）
const DOWN_SECS = 900;

// 隊友的招式：每種武器兩招（名字沿用 artsdata 的武技／魔法，效果簡化）
// mul 倍率、aoe 全體、int 打斷蓄力、st 狀態 {名稱: [機率, 秒]}、mag 魔法（無視大半防禦）、el 屬性、hits 連擊
const ASK = {
  dagger: [
    { k: 'twin', n: '連刺', cd: 9, mul: .5, hits: 3 },
    { k: 'pin',  n: '影縫', cd: 14, mul: .6, int: 1, st: { stun: [1, 2] } },
  ],
  sword: [
    { k: 'iron',   n: '斬鐵', cd: 10, mul: 1.8, pen: .5 },
    { k: 'pommel', n: '柄擊', cd: 13, mul: .5, int: 1, st: { stun: [1, 1.5] } },
  ],
  heavy: [
    { k: 'quake',  n: '震地',   cd: 18, mul: .6, aoe: 1, int: 1, st: { stun: [1, 1.5] } },
    { k: 'charge', n: '蓄力斬', cd: 12, mul: 2.6 },
  ],
  spear: [
    { k: 'lunge', n: '突進', cd: 10, mul: 1.6, int: 1 },
    { k: 'sweep', n: '橫掃', cd: 13, mul: .7, aoe: 1, st: { slow: [1, 5] } },
  ],
  mage: [
    { k: 'bolt',  n: '雷矢', cd: 9,  mul: .9, mag: 1, el: 'thunder', int: 1, st: { stun: [1, 1] } },
    { k: 'lance', n: '焰槍', cd: 12, mul: 2.4, mag: 1, el: 'fire', st: { burn: [1, 6] } },
  ],
};
const TAUNT = { n: '挑釁', cd: 14 };            // 前衛（和玩家）用：把怪物的注意力全部拉過來
const HEAL = { n: '治癒之光', cd: 5, k: .3, magK: 1.6, at: .6 };  // 治療：回 30% 最大 HP＋魔法攻擊 ×1.6；HP 低於 60% 才補
const CURE = { n: '解毒', cd: 12 };               // 治療：清掉中毒、流血、燃燒

// 隊友的台詞（W 沒給 line 時的備用）；{n} 是名字
const LINES = {
  join:  ['「走吧，我會跟緊你。」', '「今天也拜託了。」', '「別逞強喔。」', '「後面交給我。」'],
  down:  ['「抱歉……先撤了……」', '「可惡……腳不聽使喚……」', '「我、我還能……不行了。」'],
  save:  ['「危險！」', '「我來擋！」', '「撐住，換我上！」'],
  heal:  ['「別動，馬上好。」', '「傷口給我看。」', '「呼吸，慢慢來。」'],
  win:   ['「……贏了。我們贏了！」', '「這下可以吹一整年了。」', '「手還在發抖。」'],
};

// ---------------- 歌利亞（B17 嘆息大廳的樓層主）----------------
// 全伺服器共用一隻；HP 共用，傷害累加。數值是「Lv.2～3 的四人隊伍」的強度（sim 校準）
const GOLIATH = {
  n: '歌利亞', lv: 22, title: '嘆息之壁的巨人',
  hp: 60000, atk: 105, def: 40, spd: 60, dex: 200,
  respawnDays: 14,          // 被打倒後幾個世界日重生
  // 回血：每秒回最大 HP 的比例。戰鬥中（有人在打）、沒人在打（撤退或全滅之後）、第三階段的蒸氣再生
  regen: { fight: .0015, idle: .02, steam: .1 },
  atkGap: 3.2,              // 一般攻擊間隔（秒）
  phases: [
    { at: 1,   n: '第一階段', gapK: 1,   atkK: 1 },
    { at: .6,  n: '第二階段・激怒', gapK: .8, atkK: 1.15 },
    { at: .25, n: '第三階段・狂暴', gapK: .65, atkK: 1.35 },
  ],
  // 大招：t 預告秒數、every 間隔（秒，依階段）、int 可以打斷、k 傷害倍率
  moves: {
    slam:   { n: '高舉雙拳', tell: '歌利亞高舉雙拳——（{t} 秒後全體重擊，擺出防禦姿態！）', verb: '雙拳砸碎了地面', t: 3, k: 2.4, aoe: 1, int: 0, st: { stun: [.4, 1.5] }, every: [22, 18, 15] },
    roar:   { n: '吸氣・咆哮', tell: '歌利亞深深吸氣，胸口鼓得像要裂開——（{t} 秒後咆哮：全場暈眩，打斷牠！）', verb: '咆哮震動了整個大廳', t: 3, k: .5, aoe: 1, int: 1, mag: 1, st: { stun: [1, 2.5] }, every: [0, 26, 20] },
    summon: { n: '召喚', tell: '大廳的牆壁出現裂痕……（{t} 秒後牆壁湧出怪物）', t: 2.5, int: 0, every: [0, 40, 34] },
    howl:   { n: '咆哮砲', tell: '歌利亞張開大嘴對準後排——（{t} 秒後咆哮砲，打 HP 最低的人）', verb: '從嘴裡轟出咆哮砲', t: 2.5, k: 3, mag: 1, tg: 'weak', int: 1, every: [30, 24, 0] },
    steam:  { n: '蒸氣再生', tell: '歌利亞的傷口冒出白色蒸氣，肉在蠕動——（{t} 秒內打斷，否則大量再生！）', t: 5, int: 1, every: [0, 0, 28] },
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
    '往下的樓梯就在樹林的另一頭——不過公會還沒開放，下去了也沒人救你。',
    '歌利亞的牙拿到地面鐵匠那裡，可以打出不得了的武器。',
    '別在旅店裡打架，上次打架的人被丟進湖裡了。',
    '有人說這裡的冒險者比怪物還難纏。這不是謠言。',
  ],
  deeper: '前方的樓梯通往更深處……（尚未開放）',
};

// 模擬器的假隊友（sim.js --party N；沒有 W 的名單時也用來測試）
const SIM_ALLIES = [
  { id: 'sim_a', n: '模擬前衛', wt: 'sword', role: 'front', pers: 'serious' },
  { id: 'sim_b', n: '模擬後衛', wt: 'spear', role: 'back', pers: 'cold' },
  { id: 'sim_c', n: '模擬治療', wt: 'mage', role: 'heal', pers: 'gentle' },
];

module.exports = { PARTY_MAX, ROLE, ME_START, WT, WT_ALIAS, GEAR_ATK, GEAR_DEF, GEAR_HP, ALLY_K, DOWN_SECS, ASK, TAUNT, HEAL, CURE, LINES, GOLIATH, RIVIRA, SIM_ALLIES };
