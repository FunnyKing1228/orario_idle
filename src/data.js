// 歐拉麗・文字掛機版：遊戲資料（純資料，伺服器和模擬器共用）
'use strict';

// 怪物基本值：B1–4 沿用動作版（index.html 的 MON），B5 以下照原作上層的怪物新增
// lv 只是顯示用的強弱標記；實際強度 = 基本值 × 樓層倍率 × 區域倍率
// rare：稀有怪；flee：幾秒內沒打倒就跑掉
// 戰鬥機制（系統 B，見 arts.js）：
//   tele：{ every, k, n, verb, st, el, mag, cast } 每 every 次行動先「蓄力」一回合（n 是蓄力的樣子），下一下 ×k；
//         可以被打斷或暈眩取消。mag：魔法傷害（無視防禦和盾）；cast：詠唱，打中牠有機會打斷。st：附加狀態 { 名稱: [機率, 秒] }
//   weak／resist：屬性弱點（×1.5）和抗性（×0.5）；tags：armored flying swarm caster regen（見 artsdata.js 的 TAGS）
//   hit：普通攻擊打中時的附加狀態 { bleed／poison／burn／slow／stun: [機率, 秒] }，drain: [機率, 精神力]
const MON = {
  goblin:  { n: '哥布林',     lv: 1, hp: 18,  atk: 6,  def: 0,  spd: 34, dex: 18,  val: 12 },
  kobold:  { n: '狗頭人',     lv: 1, hp: 22,  atk: 7,  def: 1,  spd: 48, dex: 40,  val: 16 },
  moth:    { n: '苔蛾',       lv: 2, hp: 14,  atk: 5,  def: 0,  spd: 68, dex: 70,  val: 14, tags: ['flying'], weak: ['fire'] },
  frog:    { n: '青蛙射手',   lv: 2, hp: 20,  atk: 8,  def: 1,  spd: 40, dex: 60,  val: 18, weak: ['ice'] },
  lizard:  { n: '洞窟蜥蜴',   lv: 3, hp: 34,  atk: 9,  def: 3,  spd: 30, dex: 55,  val: 26, weak: ['ice'], resist: ['fire'], tele: { every: 5, k: 1.8, n: '甩尾', verb: '把尾巴狠狠甩了過來' } },
  rabbit:  { n: '針兔',       lv: 3, hp: 26,  atk: 10, def: 1,  spd: 70, dex: 80,  val: 24, hit: { bleed: [.25, 5] } },
  shadow:  { n: '戰爭陰影',   lv: 4, hp: 40,  atk: 14, def: 3,  spd: 60, dex: 90,  val: 40, weak: ['light'], resist: ['dark'], hit: { bleed: [.25, 6] }, tele: { every: 4, k: 2, n: '指刃', verb: '十根指刃一起劃了過來' } },
  ant:     { n: '殺人蟻',     lv: 4, hp: 55,  atk: 12, def: 8,  spd: 40, dex: 60,  val: 40, tags: ['swarm'], weak: ['fire'] },
  pmoth:   { n: '紫蛾',       lv: 4, hp: 30,  atk: 10, def: 1,  spd: 70, dex: 100, val: 34, tags: ['flying'], weak: ['fire'], hit: { poison: [.35, 6] } },
  armored: { n: '硬甲獸',     lv: 5, hp: 60,  atk: 11, def: 10, spd: 28, dex: 50,  val: 50, tags: ['armored'], weak: ['thunder'], tele: { every: 4, k: 2.2, n: '縮成一團', verb: '整個滾過來撞上你' } },
  orc:     { n: '半獸人',     lv: 5, hp: 90,  atk: 18, def: 5,  spd: 30, dex: 60,  val: 60, weak: ['fire'], tele: { every: 3, k: 2, n: '高舉棍棒', verb: '一棍砸了下來', st: { stun: [.5, 1.5] } } },
  imp:     { n: '小惡魔',     lv: 5, hp: 36,  atk: 13, def: 2,  spd: 80, dex: 120, val: 44, tags: ['caster', 'flying'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 1.8, n: '詠唱火球', verb: '放出了火球', el: 'fire', mag: 1, cast: 1, st: { burn: [.5, 5] } } },
  bat:     { n: '壞蝙蝠',     lv: 5, hp: 28,  atk: 11, def: 1,  spd: 90, dex: 130, val: 36, tags: ['flying', 'swarm'], weak: ['wind'], hit: { drain: [1, 3] } },
  silver:  { n: '銀背猩猩',   lv: 6, hp: 120, atk: 22, def: 6,  spd: 45, dex: 80,  val: 90, tags: ['regen'], weak: ['fire'], tele: { every: 3, k: 2.4, n: '捶胸', verb: '整個身體衝撞過來', st: { stun: [.6, 1.5] } } },
  papilio: { n: '藍蝶',       lv: 3, hp: 30,  atk: 2,  def: 0,  spd: 100, dex: 150, val: 60, rare: 1, flee: 12, tags: ['flying'] },
  dragon:  { n: '幼龍',       lv: 8, hp: 320, atk: 30, def: 8,  spd: 40, dex: 90,  val: 400, rare: 1, tags: ['armored'], weak: ['ice'], resist: ['fire'], tele: { every: 3, k: 2.5, n: '深吸一口氣', verb: '噴出了火焰吐息', el: 'fire', mag: 1, st: { burn: [1, 6] } } },
  // 異常事態：跑到上層的牛頭人（fixed：不吃樓層倍率）
  mino:    { n: '牛頭人',     lv: 10, hp: 700, atk: 50, def: 12, spd: 50, dex: 110, val: 600, rare: 1, fixed: 1, tele: { every: 3, k: 2, n: '掄起拳頭', verb: '狠狠砸了下來', st: { stun: [.5, 1.5] } } },
  // 中層（B13 起，Lv.2 才能進）
  almiraj: { n: '一角兔',     lv: 9,  hp: 70,  atk: 20, def: 3,  spd: 95, dex: 150, val: 70, tags: ['swarm'], hit: { bleed: [.2, 4] } },
  hound:   { n: '地獄犬',     lv: 10, hp: 100, atk: 22, def: 6,  spd: 60, dex: 110, val: 100, weak: ['ice'], resist: ['fire'], tele: { every: 4, k: 2.2, n: '吸氣', verb: '張開嘴噴出火焰', el: 'fire', mag: 1, st: { burn: [1, 5] } } },
  lizman:  { n: '蜥蜴人',     lv: 11, hp: 140, atk: 26, def: 9,  spd: 45, dex: 110, val: 120, tags: ['armored', 'regen'], weak: ['thunder'], tele: { every: 4, k: 2, n: '舉起石斧', verb: '一斧劈了下來' } },
  minotaur:{ n: '牛頭人',     lv: 12, hp: 260, atk: 34, def: 14, spd: 45, dex: 110, val: 200, tele: { every: 3, k: 2, n: '掄起拳頭', verb: '狠狠砸了下來', st: { stun: [.5, 1.5] } } },
  // 中層 B16–17（組隊模組 P，2026-12-05）：機制往上疊
  //   tele.aoe：打全隊（自己和所有隊友）；tele.tg 'weak'：撲向 HP 比例最低的人；tele.brk：一定打斷詠唱
  //   tags berserk：HP 30% 以下狂暴（攻擊 ×1.4、行動 ×1.3）；guardian：活著的時候，其他怪受到的傷害 −30%
  bugbear: { n: '熊獸',       lv: 13, hp: 300, atk: 36, def: 15, spd: 40, dex: 110, val: 220, tags: ['berserk'], weak: ['fire'], tele: { every: 4, k: 2.3, n: '張開雙臂', verb: '把人整個抱住勒緊', st: { stun: [.7, 2] } } },
  liger:   { n: '獠牙虎',     lv: 13, hp: 200, atk: 40, def: 8,  spd: 85, dex: 160, val: 200, hit: { bleed: [.3, 5] }, weak: ['ice'], tele: { every: 3, k: 2, n: '伏低身子', verb: '撲向最虛弱的人', tg: 'weak', st: { bleed: [1, 6] } } },
  boar:    { n: '戰鬥野豬',   lv: 12, hp: 280, atk: 34, def: 12, spd: 55, dex: 100, val: 180, weak: ['ice'], tele: { every: 4, k: 2.4, n: '用蹄子刨地', verb: '低著頭猛衝過來', brk: 1, st: { stun: [.5, 1.5] } } },
  fungus:  { n: '暗黑菌菇',   lv: 12, hp: 150, atk: 24, def: 6,  spd: 45, dex: 80,  val: 160, tags: ['caster'], weak: ['fire'], resist: ['dark'], tele: { every: 3, k: 1.3, n: '鼓起菌傘', verb: '噴出一大片毒孢子', aoe: 1, mag: 1, cast: 1, st: { poison: [1, 8] } } },
  lizknight:{ n: '蜥蜴人戰士', lv: 14, hp: 320, atk: 38, def: 18, spd: 45, dex: 120, val: 260, tags: ['armored', 'guardian'], weak: ['thunder'], tele: { every: 4, k: 2.2, n: '舉起骨盾', verb: '用骨盾把人撞飛', st: { stun: [.6, 2] } } },
  mantis:  { n: '水晶螳螂',   lv: 14, hp: 220, atk: 40, def: 10, spd: 75, dex: 170, val: 240, hit: { bleed: [.2, 5] }, weak: ['thunder'], resist: ['ice'], tele: { every: 3, k: 1.6, n: '雙鐮交叉', verb: '鐮刀橫掃整個隊伍', aoe: 1 } },
  // 大樹迷宮 B19–24（DEEP_PLAN A2，Lv.3 起）
  vermis:  { n: '毒妖蛆',     lv: 15, hp: 260, atk: 30, def: 10, spd: 40, dex: 110, val: 280, tags: ['swarm', 'regen'], weak: ['fire'], hit: { poison: [.4, 8] }, tele: { every: 4, k: 1.4, n: '鼓起身體', verb: '吐出一大口腐蝕液', aoe: 1, st: { poison: [.8, 8] } } },
  libellula:{ n: '槍蜻蜓',    lv: 16, hp: 200, atk: 42, def: 8,  spd: 95, dex: 190, val: 300, tags: ['flying'], weak: ['wind'], tele: { every: 3, k: 2.2, n: '尾針對準', verb: '尾巴的長針像槍一樣射了出來', tg: 'weak', st: { bleed: [.5, 6] } } },
  beetle:  { n: '瘋狂甲蟲',   lv: 16, hp: 380, atk: 36, def: 22, spd: 40, dex: 110, val: 320, tags: ['armored'], weak: ['fire'], resist: ['ice'], tele: { every: 4, k: 2.4, n: '張開鞘翅', verb: '全身撞了過來', brk: 1, st: { stun: [.6, 1.5] } } },
  mandrake:{ n: '曼陀羅草',   lv: 17, hp: 240, atk: 30, def: 8,  spd: 50, dex: 120, val: 340, tags: ['caster'], weak: ['fire'], resist: ['dark'], tele: { every: 3, k: 1.3, n: '從土裡探出頭', verb: '發出刺耳的尖叫', aoe: 1, mag: 1, cast: 1, st: { stun: [.5, 1.5] } } },
  treant:  { n: '樹精',       lv: 18, hp: 520, atk: 40, def: 20, spd: 30, dex: 100, val: 380, tags: ['armored', 'regen', 'guardian'], weak: ['fire'], resist: ['ice', 'thunder'], tele: { every: 4, k: 2.5, n: '舉起粗枝', verb: '整根樹枝橫掃過來', aoe: 1 } },
  viola:   { n: '食人花',     lv: 19, hp: 420, atk: 48, def: 12, spd: 70, dex: 160, val: 420, tags: ['berserk'], weak: ['ice'], resist: ['fire'], hit: { drain: [.5, 6] }, tele: { every: 3, k: 2, n: '花瓣張開', verb: '觸手纏上最虛弱的人', tg: 'weak', st: { slow: [.7, 4] } } },
  kbeetle: { n: '金甲蟲王',   lv: 20, hp: 900, atk: 40, def: 30, spd: 40, dex: 120, val: 4000, rare: 1, tags: ['armored'], weak: ['fire'], tele: { every: 3, k: 2.5, n: '金色的鞘翅張開', verb: '整隻撞了過來', st: { stun: [.6, 2] } } },
  // 巨蒼瀑布 B25–27（DEEP_PLAN B）：水棲的怪，雷是共同的弱點
  merman:  { n: '人魚戰士',   lv: 21, hp: 360, atk: 44, def: 14, spd: 60, dex: 160, val: 520, weak: ['thunder'], resist: ['ice'], tele: { every: 3, k: 2.1, n: '把三叉戟往後拉', verb: '三叉戟連刺了過來', st: { bleed: [.4, 6] } } },
  crab:    { n: '鐵甲蟹',     lv: 21, hp: 520, atk: 38, def: 30, spd: 35, dex: 110, val: 540, tags: ['armored', 'guardian'], weak: ['thunder'], resist: ['ice', 'fire'], tele: { every: 4, k: 2.4, n: '舉起大螯', verb: '大螯一把夾了下來', st: { stun: [.5, 1.5] } } },
  serpent: { n: '激流水蛇',   lv: 22, hp: 340, atk: 50, def: 10, spd: 85, dex: 180, val: 560, tags: ['berserk'], weak: ['thunder'], hit: { bleed: [.3, 5] }, tele: { every: 3, k: 2, n: '潛進水裡', verb: '從水底竄出，咬住最虛弱的人', tg: 'weak' } },
  harpy:   { n: '水妖鳥',     lv: 22, hp: 260, atk: 36, def: 8,  spd: 90, dex: 190, val: 560, tags: ['flying', 'caster'], weak: ['thunder', 'wind'], tele: { every: 3, k: 1.3, n: '張嘴吸氣', verb: '唱出讓人手腳發軟的歌', aoe: 1, mag: 1, cast: 1, st: { slow: [.7, 4] } } },
  jelly:   { n: '浮游水母',   lv: 22, hp: 220, atk: 30, def: 4,  spd: 50, dex: 120, val: 500, tags: ['swarm', 'caster'], weak: ['thunder'], resist: ['fire'], hit: { poison: [.5, 8] }, tele: { every: 4, k: 1.4, n: '傘緣發光', verb: '放出一圈麻痺的電流', aoe: 1, mag: 1, st: { stun: [.4, 1.2] } } },
  pearl:   { n: '真珠大貝',   lv: 20, hp: 600, atk: 4,  def: 40, spd: 20, dex: 60,  val: 6500, rare: 1, flee: 20, tags: ['armored'], weak: ['thunder'] },
  // 下層 B28–36（DEEP_PLAN C）：黑曜谷（硬）、晶石荒野（魔法會被晶石彈回）、骸骨迴廊（亡者倒下一次會再站起來，火和光能燒乾淨）
  obsid:   { n: '黑曜石兵',   lv: 23, hp: 560, atk: 46, def: 34, spd: 40, dex: 120, val: 760, tags: ['armored', 'guardian'], weak: ['thunder'], resist: ['fire'], tele: { every: 4, k: 2.4, n: '舉起黑曜石的大刀', verb: '一刀劈了下來', brk: 1, st: { bleed: [.4, 6] } } },
  salam:   { n: '火蜥蜴',     lv: 23, hp: 380, atk: 52, def: 14, spd: 70, dex: 160, val: 760, tags: ['berserk'], weak: ['ice'], resist: ['fire'], hit: { burn: [.3, 5] }, tele: { every: 3, k: 1.6, n: '喉嚨發紅', verb: '吐出一道火舌', aoe: 1, mag: 1, st: { burn: [.7, 6] } } },
  garg:    { n: '石像鬼',     lv: 24, hp: 420, atk: 50, def: 24, spd: 85, dex: 190, val: 800, tags: ['flying', 'armored'], weak: ['thunder'], tele: { every: 3, k: 2.2, n: '從岩頂收起翅膀', verb: '俯衝撞向最虛弱的人', tg: 'weak', st: { stun: [.5, 1.5] } } },
  cgolem:  { n: '晶石魔像',   lv: 25, hp: 720, atk: 48, def: 36, spd: 30, dex: 100, val: 880, tags: ['armored', 'guardian'], weak: ['thunder'], resist: ['ice', 'fire', 'wind'], tele: { every: 4, k: 2.6, n: '晶石拳頭開始發光', verb: '一拳砸在地上，碎晶四散', aoe: 1, st: { bleed: [.4, 6] } } },
  cscorp:  { n: '晶蠍',       lv: 25, hp: 400, atk: 56, def: 22, spd: 75, dex: 180, val: 860, hit: { poison: [.5, 8] }, weak: ['ice'], resist: ['fire'], tele: { every: 3, k: 2, n: '翹起晶尾', verb: '晶尾刺進最虛弱的人', tg: 'weak', st: { poison: [1, 8] } } },
  cwolf:   { n: '晶狼',       lv: 24, hp: 300, atk: 46, def: 16, spd: 95, dex: 190, val: 780, tags: ['swarm'], weak: ['thunder'], resist: ['ice'], tele: { every: 3, k: 1.8, n: '仰頭長嚎', verb: '整群撲了上來', aoe: 1, st: { bleed: [.4, 5] } } },
  skel:    { n: '骸骨戰士',   lv: 26, hp: 460, atk: 54, def: 24, spd: 55, dex: 150, val: 900, undead: 1, tags: ['swarm'], weak: ['fire', 'light'], resist: ['ice', 'dark'], tele: { every: 3, k: 2.2, n: '骨劍拖地', verb: '骨劍橫掃過來', aoe: 1, st: { bleed: [.4, 6] } } },
  ghoul:   { n: '屍食鬼',     lv: 26, hp: 520, atk: 58, def: 14, spd: 65, dex: 150, val: 920, undead: 1, tags: ['berserk'], weak: ['fire', 'light'], resist: ['dark'], hit: { drain: [.4, 6] }, tele: { every: 3, k: 2, n: '張大嘴巴', verb: '撲上來啃咬最虛弱的人', tg: 'weak', st: { poison: [.8, 8] } } },
  wraith:  { n: '亡靈術士',   lv: 27, hp: 380, atk: 44, def: 10, spd: 60, dex: 160, val: 960, undead: 1, tags: ['caster'], weak: ['light', 'fire'], resist: ['dark', 'ice'], tele: { every: 3, k: 1.5, n: '舉起骨杖詠唱', verb: '降下一片冰冷的黑霧', aoe: 1, mag: 1, cast: 1, st: { slow: [.7, 4] } } },
  gemtort: { n: '寶石龜',     lv: 24, hp: 900, atk: 6,  def: 50, spd: 20, dex: 60,  val: 9000, rare: 1, flee: 20, tags: ['armored'], weak: ['thunder'] },
  boneking:{ n: '骸骨王',     lv: 28, hp: 1800, atk: 60, def: 30, spd: 55, dex: 160, val: 9000, rare: 1, undead: 1, tags: ['guardian'], weak: ['fire', 'light'], resist: ['dark', 'ice'], tele: { every: 3, k: 2.5, n: '舉起王冠下的骨杖', verb: '喚起一陣亡者的哀號', aoe: 1, mag: 1, st: { slow: [.6, 4] } } },
  // 白宮 B37（DEEP_PLAN D，Lv.4 起）：白色的大迷宮，競技場裡的怪殺不完
  spartoi: { n: '斯巴達骷髏兵', lv: 30, hp: 560, atk: 60, def: 28, spd: 60, dex: 170, val: 1300, undead: 1, tags: ['swarm', 'guardian'], weak: ['fire', 'light'], resist: ['ice', 'dark'], tele: { every: 3, k: 2.3, n: '骨槍並排對準', verb: '一整排骨槍刺了過來', aoe: 1, st: { bleed: [.5, 6] } } },
  lizelite:{ n: '蜥蜴人精英', lv: 30, hp: 620, atk: 64, def: 26, spd: 75, dex: 190, val: 1350, tags: ['berserk'], weak: ['ice'], resist: ['fire'], tele: { every: 3, k: 2.4, n: '雙刀交錯', verb: '雙刀連斬最虛弱的人', tg: 'weak', st: { bleed: [.6, 6] } } },
  ogre:    { n: '白宮巨人',   lv: 31, hp: 900, atk: 70, def: 30, spd: 35, dex: 120, val: 1450, tags: ['armored'], weak: ['thunder'], resist: ['ice'], tele: { every: 4, k: 2.8, n: '把石柱扛上肩', verb: '整根石柱砸了下來', aoe: 1, brk: 1, st: { stun: [.6, 2] } } },
  pwisp:   { n: '白焰鬼火',   lv: 30, hp: 360, atk: 50, def: 6,  spd: 80, dex: 200, val: 1250, tags: ['flying', 'caster'], weak: ['ice', 'wind'], resist: ['fire', 'light'], tele: { every: 3, k: 1.5, n: '火光轉白', verb: '炸開一團白色的火焰', aoe: 1, mag: 1, cast: 1, st: { burn: [.8, 6] } } },
  pgolem:  { n: '白宮的守門像', lv: 32, hp: 2400, atk: 64, def: 40, spd: 35, dex: 130, val: 14000, rare: 1, tags: ['armored', 'guardian'], weak: ['thunder'], tele: { every: 4, k: 2.6, n: '石像的眼睛亮了', verb: '石戟橫掃整個大廳', aoe: 1, st: { stun: [.6, 2] } } },
  // 深層 B38–48（DEEP_PLAN E，Lv.4）：熔岩層（一直被烤）、冰原（出手變慢）、闇之森（怪先手＋迷霧）
  mslug:   { n: '熔岩蛞蝓',   lv: 32, hp: 820, atk: 58, def: 30, spd: 30, dex: 110, val: 1600, tags: ['armored', 'regen'], weak: ['ice'], resist: ['fire'], hit: { burn: [.4, 6] }, tele: { every: 4, k: 1.6, n: '背上的熔岩鼓了起來', verb: '噴出一片岩漿', aoe: 1, mag: 1, st: { burn: [1, 8] } } },
  firebird:{ n: '火鳥',       lv: 33, hp: 480, atk: 66, def: 12, spd: 95, dex: 210, val: 1650, tags: ['flying'], weak: ['ice', 'wind'], resist: ['fire'], tele: { every: 3, k: 2.2, n: '火焰的翅膀張開', verb: '帶著火焰俯衝向最虛弱的人', tg: 'weak', st: { burn: [.8, 6] } } },
  lgolem:  { n: '熔岩魔像',   lv: 34, hp: 1100, atk: 72, def: 40, spd: 30, dex: 110, val: 1750, tags: ['armored', 'guardian'], weak: ['ice'], resist: ['fire', 'thunder'], tele: { every: 4, k: 2.8, n: '胸口的岩漿發亮', verb: '熔岩的拳頭砸在地上', aoe: 1, brk: 1, st: { burn: [.6, 6], stun: [.4, 1.5] } } },
  hellhnd: { n: '地獄犬',     lv: 33, hp: 560, atk: 68, def: 16, spd: 90, dex: 190, val: 1650, tags: ['swarm', 'berserk'], weak: ['ice'], resist: ['fire'], hit: { burn: [.3, 5] }, tele: { every: 3, k: 1.8, n: '低吼，嘴角冒煙', verb: '整群噴出火焰', aoe: 1, mag: 1, st: { burn: [.6, 6] } } },
  fwyrm:   { n: '赤炎龍',     lv: 36, hp: 3200, atk: 76, def: 38, spd: 60, dex: 180, val: 22000, rare: 1, tags: ['flying', 'armored'], weak: ['ice'], resist: ['fire'], tele: { every: 3, k: 2.4, n: '深吸一口氣，喉嚨發紅', verb: '吐出一整道烈焰', aoe: 1, mag: 1, cast: 1, st: { burn: [1, 8] } } },
  // B40+ 機制怪：比同層一般怪難掛；紫套／進化神匠才比較穩
  ashfiend:{ n: '灰燼惡魔',   lv: 38, hp: 980, atk: 88, def: 22, spd: 85, dex: 210, val: 2400, tags: ['berserk', 'caster'], weak: ['ice'], resist: ['fire'], hit: { burn: [.5, 8] }, tele: { every: 2.8, k: 2.6, n: '灰燼在腳邊旋轉', verb: '整片灰燼爆燃起來', aoe: 1, mag: 1, cast: 1, st: { burn: [1, 10] } } },
  frostward:{ n: '霜看守',   lv: 39, hp: 1100, atk: 82, def: 36, spd: 55, dex: 180, val: 2500, tags: ['armored', 'guardian'], weak: ['fire'], resist: ['ice'], hit: { slow: [.5, 5] }, tele: { every: 3, k: 2.5, n: '舉起結霜的戟', verb: '戟尖刺出一道凍氣', aoe: 1, mag: 1, st: { slow: [1, 6], stun: [.4, 1.5] } } },
  nightreaver:{ n: '夜掠者', lv: 40, hp: 900, atk: 96, def: 18, spd: 110, dex: 240, val: 2700, tags: ['berserk'], weak: ['light'], resist: ['dark'], hit: { bleed: [.5, 8] }, tele: { every: 2.6, k: 2.8, n: '霧裡只剩兩點紅光', verb: '從死角撕開最虛弱的人', tg: 'weak', st: { bleed: [1, 10] } } },
  fwolf:   { n: '霜狼',       lv: 35, hp: 600, atk: 70, def: 18, spd: 95, dex: 200, val: 1800, tags: ['swarm'], weak: ['fire'], resist: ['ice'], tele: { every: 3, k: 1.8, n: '仰頭長嚎，吐出白霧', verb: '整群撲了上來', aoe: 1, st: { slow: [.6, 4] } } },
  yeti:    { n: '冰原巨猿',   lv: 36, hp: 1200, atk: 78, def: 30, spd: 45, dex: 140, val: 1950, tags: ['berserk', 'guardian'], weak: ['fire'], resist: ['ice'], tele: { every: 4, k: 2.8, n: '捶胸咆哮', verb: '舉起冰塊砸了下來', aoe: 1, brk: 1, st: { stun: [.6, 2] } } },
  iwyrm:   { n: '冰晶蛇',     lv: 35, hp: 700, atk: 72, def: 24, spd: 75, dex: 190, val: 1850, weak: ['fire'], resist: ['ice', 'thunder'], hit: { slow: [.3, 3] }, tele: { every: 3, k: 2.2, n: '鱗片豎起', verb: '咬住最虛弱的人，傷口結了霜', tg: 'weak', st: { slow: [.8, 5] } } },
  fwitch:  { n: '冰霧女妖',   lv: 36, hp: 520, atk: 58, def: 10, spd: 65, dex: 180, val: 1900, tags: ['caster', 'flying'], weak: ['fire'], resist: ['ice', 'dark'], tele: { every: 3, k: 1.6, n: '輕聲哼唱', verb: '降下一陣冰雹', aoe: 1, mag: 1, cast: 1, st: { slow: [.8, 5] } } },
  wdeer:   { n: '白霜鹿',     lv: 34, hp: 1200, atk: 8,  def: 44, spd: 40, dex: 120, val: 26000, rare: 1, flee: 15, weak: ['fire'] },
  shade:   { n: '影獸',       lv: 38, hp: 680, atk: 80, def: 16, spd: 100, dex: 220, val: 2100, tags: ['berserk'], weak: ['light'], resist: ['dark'], hit: { bleed: [.4, 6] }, tele: { every: 3, k: 2.4, n: '融進影子裡', verb: '從背後咬住最虛弱的人', tg: 'weak', st: { bleed: [.8, 6] } } },
  dent:    { n: '黑樹精',     lv: 38, hp: 1400, atk: 74, def: 34, spd: 30, dex: 120, val: 2200, tags: ['armored', 'regen', 'guardian'], weak: ['fire', 'light'], resist: ['dark', 'ice'], tele: { every: 4, k: 2.6, n: '黑色的根鑽進地裡', verb: '根從腳下刺穿上來', aoe: 1, st: { slow: [.6, 4] } } },
  nmoth:   { n: '夜蛾',       lv: 37, hp: 480, atk: 60, def: 8,  spd: 85, dex: 200, val: 2000, tags: ['flying', 'caster', 'swarm'], weak: ['fire', 'light'], resist: ['dark'], tele: { every: 3, k: 1.4, n: '翅膀抖落鱗粉', verb: '鱗粉讓人頭暈眼花', aoe: 1, mag: 1, st: { poison: [.8, 8], stun: [.3, 1] } } },
  stalker: { n: '潛伏者',     lv: 39, hp: 760, atk: 86, def: 20, spd: 90, dex: 230, val: 2250, weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.6, n: '霧裡傳來腳步聲', verb: '一刀刺向最虛弱的人', tg: 'weak', st: { bleed: [1, 8] } } },
  dunicorn:{ n: '黑角獸',     lv: 40, hp: 4000, atk: 84, def: 36, spd: 80, dex: 210, val: 30000, rare: 1, tags: ['berserk'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.6, n: '漆黑的角對準你', verb: '整隻衝了過來', brk: 1, st: { stun: [.6, 2] } } },
  // 摩伊特拉大荒野 B49（DEEP_PLAN F，Lv.5）：一望無際的荒野，怪潮一波一波地來
  fomor:   { n: '弗摩爾',     lv: 42, hp: 1100, atk: 92, def: 30, spd: 60, dex: 200, val: 3200, tags: ['berserk', 'guardian'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.6, n: '粗壯的手臂往後拉', verb: '整個身體撞了過來', aoe: 1, brk: 1, st: { stun: [.6, 2] } } },
  wlizard: { n: '荒野巨蜥',   lv: 42, hp: 1400, atk: 84, def: 40, spd: 40, dex: 150, val: 3300, tags: ['armored'], weak: ['ice'], resist: ['fire'], hit: { poison: [.4, 8] }, tele: { every: 4, k: 2.6, n: '尾巴高高舉起', verb: '尾巴橫掃整個隊伍', aoe: 1, st: { poison: [.8, 8] } } },
  wwyvern: { n: '荒野飛龍',   lv: 43, hp: 900, atk: 96, def: 20, spd: 100, dex: 230, val: 3400, tags: ['flying'], weak: ['wind', 'ice'], tele: { every: 3, k: 2.6, n: '在高空盤旋', verb: '俯衝抓起最虛弱的人', tg: 'weak', st: { bleed: [.8, 6] } } },
  hwolf:   { n: '荒野狼群',   lv: 41, hp: 700, atk: 82, def: 16, spd: 105, dex: 220, val: 3100, tags: ['swarm'], weak: ['fire'], tele: { every: 3, k: 1.9, n: '四面八方傳來嚎叫', verb: '整群咬了上來', aoe: 1, st: { bleed: [.5, 6] } } },
  behem:   { n: '古代巨獸',   lv: 45, hp: 6000, atk: 98, def: 44, spd: 40, dex: 160, val: 40000, rare: 1, tags: ['armored', 'regen'], weak: ['thunder'], tele: { every: 4, k: 3, n: '大地開始震動', verb: '整隻踩了下來', aoe: 1, brk: 1, st: { stun: [.8, 2] } } },
  // 無圖地帶 B51–55：回聲迷宮（打倒後有機率留下殘響）；B56–60：紫晶裂縫（精神力流失＋裂縫湧怪）
  echos:   { n: '回聲影',     lv: 46, hp: 900,  atk: 100, def: 18, spd: 105, dex: 240, val: 4200, tags: ['swarm'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.2, n: '影子裂成兩半', verb: '兩道殘影同時撲向最虛弱的人', tg: 'weak', st: { bleed: [.6, 6] } } },
  glassm:  { n: '裂鏡人',     lv: 47, hp: 1400, atk: 96,  def: 40, spd: 55,  dex: 180, val: 4400, tags: ['armored', 'guardian'], weak: ['thunder'], resist: ['ice', 'fire'], tele: { every: 4, k: 2.2, n: '鏡面全身裂開', verb: '碎鏡四散，割傷整隊', aoe: 1, st: { bleed: [.7, 7] } } },
  whisper: { n: '低語者',     lv: 47, hp: 720,  atk: 88,  def: 12, spd: 70,  dex: 210, val: 4300, tags: ['caster', 'flying'], weak: ['light', 'fire'], resist: ['dark'], tele: { every: 3, k: 1.5, n: '牆壁開始重複你的名字', verb: '低語鑽進腦子裡', aoe: 1, mag: 1, cast: 1, st: { slow: [.8, 5], stun: [.25, 1] } } },
  hollow:  { n: '空洞兵',     lv: 48, hp: 1600, atk: 104, def: 34, spd: 45,  dex: 170, val: 4600, tags: ['armored', 'regen', 'berserk'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.8, n: '空洞的胸膛吸進空氣', verb: '整具空殼撞了過來', aoe: 1, brk: 1, st: { stun: [.55, 2] } } },
  echolord:{ n: '迴響之主',   lv: 50, hp: 7000, atk: 110, def: 42, spd: 70,  dex: 220, val: 90000, rare: 1, tags: ['berserk'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 2.8, n: '整條迴廊都在共振', verb: '殘響同時從四面襲來', aoe: 1, mag: 1, st: { stun: [.5, 2] } } },
  riftw:   { n: '裂縫蟲',     lv: 50, hp: 1100, atk: 108, def: 28, spd: 90,  dex: 230, val: 5200, tags: ['swarm', 'regen'], weak: ['fire'], resist: ['dark'], hit: { poison: [.4, 8] }, tele: { every: 3, k: 2, n: '蟲體鑽進裂縫', verb: '從腳下的縫鑽出來咬人', tg: 'weak', st: { poison: [.8, 8] } } },
  voidbat: { n: '虛空蝠',     lv: 51, hp: 820,  atk: 112, def: 14, spd: 110, dex: 250, val: 5300, tags: ['flying', 'swarm'], weak: ['wind', 'light'], resist: ['dark'], hit: { drain: [.6, 8] }, tele: { every: 3, k: 2.4, n: '翅膀捲起沒有聲音的風', verb: '俯衝吸取最虛弱的人', tg: 'weak', st: { drain: [1, 10] } } },
  cryshulk:{ n: '紫晶巨像',   lv: 52, hp: 2000, atk: 118, def: 50, spd: 32,  dex: 150, val: 5600, tags: ['armored', 'guardian'], weak: ['thunder'], resist: ['fire', 'ice', 'dark'], tele: { every: 4, k: 2.9, n: '紫晶核心開始脈動', verb: '巨拳砸裂地面，晶片飛濺', aoe: 1, brk: 1, st: { bleed: [.5, 6], stun: [.4, 1.5] } } },
  riftmage:{ n: '裂縫術士',   lv: 52, hp: 900,  atk: 100, def: 16, spd: 65,  dex: 220, val: 5500, tags: ['caster'], weak: ['light'], resist: ['dark'], tele: { every: 3, k: 1.7, n: '雙手撕開一道縫', verb: '縫裡湧出吞噬的黑光', aoe: 1, mag: 1, cast: 1, st: { slow: [.7, 5], poison: [.4, 6] } } },
  coreg:   { n: '地核守護者', lv: 54, hp: 9000, atk: 120, def: 48, spd: 50,  dex: 200, val: 120000, rare: 1, tags: ['armored', 'regen'], weak: ['thunder'], resist: ['dark', 'fire'], tele: { every: 3, k: 3, n: '地核的熱氣噴出', verb: '紫晶與岩漿一起轟過來', aoe: 1, mag: 1, brk: 1, st: { burn: [.8, 8], stun: [.5, 2] } } },
  // 異端兒（world.js XENOS）：會說話的怪物。被打倒時才會變成這個怪（名字照角色換）
  xenos:   { n: '異端兒',     lv: 26, hp: 700, atk: 50, def: 20, spd: 70, dex: 180, val: 4000, rare: 1, tags: ['berserk'], tele: { every: 3, k: 2, n: '牠哭著舉起了爪子', verb: '拼命地反擊', st: { bleed: [.4, 6] } } },
  // 深層的樓層主（個人戰，DEEP_PLAN）：在主房（lair）裡等你，打倒一次才找得到往下的樓梯；一段時間後會再出現
  // 樓層主（迷宮的孤王）：原作階梯約 Lv4 歌利亞／Lv5–6 雙頭／Lv6 烏戴歐斯／Lv7–8 巴洛爾；個人巢穴不能跟全城 raid 歌利亞比血量，但要比同層怪隔絕、且越深越兇
  balor:   { n: '獨眼巨魔',   lv: 55, hp: 140000, atk: 168, def: 52, spd: 50, dex: 220, val: 200000, lord: 1, tags: ['armored', 'berserk'], weak: ['light'], resist: ['dark', 'fire'], tele: { every: 2.6, k: 3.4, n: '巨大的獨眼開始蓄光', verb: '一道深紅光束掃過整片荒野', aoe: 1, mag: 1, cast: 1, st: { burn: [1, 10] } } },
  voidgaze:{ n: '深淵之瞳',   lv: 62, hp: 220000, atk: 200, def: 58, spd: 52, dex: 240, val: 320000, lord: 1, tags: ['armored', 'berserk', 'regen'], weak: ['light'], resist: ['dark', 'fire', 'ice'], tele: { every: 2.4, k: 3.6, n: '虛空中央睜開一隻沒有瞳孔的眼', verb: '視線壓碎整條裂縫——黑光掃過全場', aoe: 1, mag: 1, cast: 1, st: { slow: [.8, 6], burn: [.6, 8] } } },
  // 沉鐘古城 B61–65：沉進地底的古城。亡者會再站起來（骸骨特性），鐘聲一響就有東西醒來
  drowned: { n: '溺城亡者',   lv: 55, hp: 1300, atk: 118, def: 24, spd: 70,  dex: 240, val: 6200, undead: 1, tags: ['swarm', 'regen'], weak: ['light', 'fire'], resist: ['dark', 'ice'], hit: { poison: [.3, 8] }, tele: { every: 3, k: 2.2, n: '腰間的鏽鈴響了一聲', verb: '整群亡者一起撲上來', aoe: 1, st: { slow: [.5, 4] } } },
  sarcog:  { n: '石棺衛士',   lv: 56, hp: 2300, atk: 124, def: 60, spd: 35,  dex: 170, val: 6600, undead: 1, tags: ['armored', 'guardian'], weak: ['fire', 'light'], resist: ['ice', 'dark'], tele: { every: 4, k: 3, n: '把棺蓋舉過頭頂', verb: '棺蓋整片砸下來', brk: 1, st: { stun: [.6, 2] } } },
  bellcrow:{ n: '鐘樓鴉',     lv: 55, hp: 900,  atk: 120, def: 14, spd: 112, dex: 260, val: 6300, tags: ['flying', 'swarm'], weak: ['wind', 'thunder'], resist: ['dark'], hit: { bleed: [.4, 6] }, tele: { every: 3, k: 2.3, n: '整群鴉從鐘樓上飛起', verb: '黑羽像雨一樣啄下來', tg: 'weak', st: { bleed: [.7, 8] } } },
  tidepriest:{ n: '沉城祭司', lv: 57, hp: 1000, atk: 108, def: 18, spd: 66,  dex: 230, val: 6500, undead: 1, tags: ['caster'], weak: ['light', 'thunder'], resist: ['ice', 'dark'], tele: { every: 3, k: 1.8, n: '舉起長滿水藻的聖印', verb: '冰冷的潮水從腳下湧上來', aoe: 1, mag: 1, cast: 1, st: { slow: [.8, 6] } } },
  bellward:{ n: '沉鐘守',     lv: 59, hp: 10000, atk: 128, def: 55, spd: 45, dex: 210, val: 140000, rare: 1, undead: 1, tags: ['armored', 'guardian'], weak: ['fire'], resist: ['ice', 'dark'], tele: { every: 3, k: 3.1, n: '撞響了背上的大鐘', verb: '鐘聲震得人站不住', aoe: 1, brk: 1, st: { stun: [.7, 2] } } },
  // 墜星之淵 B66–70：很久以前掉進地城的星星。地面還在燒（熔岩特性）
  stardust:{ n: '星屑獸',     lv: 60, hp: 950,  atk: 130, def: 16, spd: 118, dex: 270, val: 7000, tags: ['flying', 'swarm'], weak: ['ice'], resist: ['fire', 'light'], hit: { burn: [.4, 6] }, tele: { every: 3, k: 2.3, n: '身上的星砂開始發亮', verb: '整團星砂炸開', aoe: 1, st: { burn: [.6, 6] } } },
  meteorg: { n: '隕鐵巨人',   lv: 61, hp: 2600, atk: 136, def: 66, spd: 30,  dex: 160, val: 7600, tags: ['armored', 'guardian'], weak: ['thunder', 'ice'], resist: ['fire'], tele: { every: 4, k: 3.1, n: '把隕鐵拳頭高高舉起', verb: '一拳把地面砸出坑', brk: 1, st: { stun: [.6, 2] } } },
  starserp:{ n: '熔星蛇',     lv: 61, hp: 1500, atk: 140, def: 28, spd: 100, dex: 250, val: 7400, tags: ['berserk'], weak: ['ice'], resist: ['fire'], hit: { burn: [.5, 8] }, tele: { every: 3, k: 2.6, n: '鱗片一片片燒紅', verb: '帶著火的身體捲了過來', st: { burn: [.8, 8] } } },
  gazer:   { n: '觀星者',     lv: 62, hp: 1100, atk: 118, def: 18, spd: 68,  dex: 240, val: 7300, tags: ['caster'], weak: ['dark'], resist: ['light', 'fire'], tele: { every: 3, k: 1.9, n: '星盤上的指針開始轉', verb: '一道星光從頭頂直直打下', tg: 'weak', mag: 1, cast: 1, st: { slow: [.6, 5] } } },
  starcore:{ n: '隕核守衛',   lv: 64, hp: 12000, atk: 138, def: 60, spd: 48, dex: 220, val: 160000, rare: 1, tags: ['armored', 'regen'], weak: ['ice'], resist: ['fire', 'light'], tele: { every: 3, k: 3.2, n: '胸口的隕核脈動起來', verb: '熱浪一圈圈往外推', aoe: 1, mag: 1, brk: 1, st: { burn: [.8, 8], stun: [.4, 2] } } },
  fallstar:{ n: '墜星龍',     lv: 72, hp: 300000, atk: 220, def: 64, spd: 56, dex: 260, val: 400000, lord: 1, tags: ['flying', 'armored', 'berserk'], weak: ['ice'], resist: ['fire', 'light', 'dark'], tele: { every: 2.4, k: 3.8, n: '星核在龍的胸口亮成白色', verb: '龍息把整個坑底燒成玻璃', aoe: 1, mag: 1, cast: 1, st: { burn: [.9, 10], stun: [.4, 2] } } },
  udaeus:  { n: '黑骸骨巨人', lv: 42, hp: 70000, atk: 128, def: 42, spd: 48, dex: 200, val: 100000, lord: 1, tags: ['armored', 'berserk'], weak: ['light'], resist: ['dark', 'ice'], tele: { every: 2.8, k: 3, n: '從地面拔出一把漆黑的大劍', verb: '黑劍掃過整個白宮——斬擊撕開空氣', aoe: 1, brk: 1, cast: 1, st: { bleed: [.9, 10] } } },
  amphis:  { n: '雙頭水蛇',   lv: 32, hp: 28000, atk: 108, def: 34, spd: 62, dex: 200, val: 55000, lord: 1, tags: ['regen', 'berserk'], weak: ['thunder'], resist: ['ice', 'fire'], tele: { every: 2.5, k: 2.8, n: '右頭吐出紅霧、左頭燃起藍焰', verb: '紅霧吞掉魔法、藍焰貼著水面燒過來', aoe: 1, mag: 1, cast: 1, st: { slow: [.7, 5], burn: [.5, 6] } } },
  // 樓層主（boss.js 自己生成，不會從牆壁裡出來；hidden：手冊另外列）
  goliath: { n: '歌利亞',     lv: 22, hp: 1, atk: 1, def: 1, spd: 1, dex: 1, val: 0, fixed: 1, hidden: 1 },
  rival:   { n: '黑角',       lv: 1,  hp: 1e15, atk: 1, def: 0, spd: 1, dex: 1, val: 0, fixed: 1, hidden: 1, tele: { every: 4, k: 1.6, n: '把大刀扛上肩，壓低身子', verb: '整個人撞進來，大刀從上劈下' } }, // Y4 宿敵（rival.js 照玩家戰力重算數值）
  lvgate:  { n: '擋路的人',   lv: 1,  hp: 1e15, atk: 1, def: 0, spd: 1, dex: 1, val: 0, fixed: 1, hidden: 1 }, // 升等前隱藏交手（名稱會被覆蓋；占位血要夠厚，避免重算前被開場技秒掉）
};

// [名稱, 售價, 掉落率]（B1–4 是動作版的 DROPS，去掉重量）
const DROPS = {
  goblin:  [['哥布林的牙', 6, .4], ['哥布林的耳朵', 3, .25]],
  kobold:  [['狗頭人的爪子', 8, .35], ['狗頭人的毛皮', 14, .2]],
  moth:    [['苔蛾的鱗粉', 10, .3], ['苔蛾的翅膀', 12, .15]],
  frog:    [['青蛙射手的舌頭', 12, .3]],
  lizard:  [['蜥蜴的鱗片', 20, .35], ['洞窟蜥蜴的尾巴', 36, .12]],
  rabbit:  [['針兔的角', 22, .3]],
  shadow:  [['戰爭陰影的指刃', 45, .2]],
  ant:     [['殺人蟻的甲殼', 40, .3]],
  pmoth:   [['紫蛾的翅膀', 30, .25]],
  armored: [['硬甲獸的甲片', 55, .3]],
  orc:     [['半獸人的皮', 50, .25], ['半獸人的牙', 70, .1]],
  imp:     [['小惡魔的角', 45, .25]],
  bat:     [['壞蝙蝠的翼膜', 35, .3]],
  silver:  [['銀背猩猩的毛', 110, .25]],
  papilio: [['藍蝶的翅膀', 600, .9]],
  dragon:  [['幼龍的鱗片', 900, .8], ['幼龍的角', 2400, .25]],
  mino:    [['牛頭人的角', 600, 1], ['牛頭人的皮', 400, .6]],
  almiraj: [['一角兔的角', 120, .3]],
  hound:   [['地獄犬的爪', 160, .3], ['地獄犬的火焰袋', 260, .08]],
  lizman:  [['蜥蜴人的鱗皮', 180, .3]],
  minotaur:[['牛頭人的角', 600, .15], ['牛頭人的皮', 400, .25]],
  bugbear: [['熊獸的毛皮', 260, .3], ['熊獸的爪', 380, .1]],
  liger:   [['獠牙虎的牙', 300, .28]],
  boar:    [['戰鬥野豬的獠牙', 240, .3]],
  fungus:  [['暗黑菌菇的孢子', 200, .3]],
  lizknight:[['蜥蜴人的鱗皮', 180, .3], ['蜥蜴人戰士的骨盾', 420, .12]],
  mantis:  [['水晶螳螂的鐮刀', 400, .2]],
  vermis:  [['毒妖蛆的毒囊', 380, .3]],
  libellula:[['槍蜻蜓的尾針', 420, .25], ['槍蜻蜓的翅膀', 300, .2]],
  beetle:  [['瘋狂甲蟲的鞘翅', 460, .3]],
  mandrake:[['曼陀羅草的根', 520, .28]],
  treant:  [['樹精的心材', 600, .25]],
  viola:   [['食人花的花瓣', 650, .3], ['食人花的魔石', 1800, .05]],
  kbeetle: [['金甲蟲王的鞘翅', 6000, .9]],
  merman:  [['人魚戰士的鱗', 640, .3]],
  crab:    [['鐵甲蟹的螯', 700, .28]],
  serpent: [['激流水蛇的皮', 720, .3]],
  harpy:   [['水妖鳥的羽毛', 680, .28]],
  jelly:   [['浮游水母的傘膜', 600, .3]],
  pearl:   [['巨蒼真珠', 12000, .9]],
  obsid:   [['黑曜石', 900, .3]],
  salam:   [['火蜥蜴的鱗', 880, .3]],
  garg:    [['石像鬼的翼石', 950, .28]],
  cgolem:  [['魔像的晶核', 1100, .25]],
  cscorp:  [['晶蠍的尾針', 1000, .28]],
  cwolf:   [['晶狼的牙', 900, .3]],
  skel:    [['亡者的骨片', 950, .3]],
  ghoul:   [['屍食鬼的爪', 1000, .28]],
  wraith:  [['亡靈的骨杖', 1150, .25]],
  gemtort: [['寶石龜的甲', 18000, .9]],
  boneking:[['骸骨王的王冠', 20000, .9]],
  spartoi: [['斯巴達的骨槍', 1500, .28]],
  lizelite:[['精英的雙刀', 1600, .25]],
  ogre:    [['白宮巨人的角', 1800, .25]],
  pwisp:   [['白焰的燈芯', 1500, .28]],
  pgolem:  [['白宮的石戟', 30000, .9]],
  udaeus:  [['黑骸骨巨人的黑劍', 80000, 1], ['黑骸骨巨人的骨', 40000, 1]],
  mslug:   [['熔岩蛞蝓的黏液', 1900, .28]],
  firebird:[['火鳥的羽毛', 2000, .28]],
  lgolem:  [['熔岩魔像的核', 2300, .25]],
  hellhnd: [['地獄犬的牙', 1900, .3]],
  fwyrm:   [['赤炎龍的逆鱗', 44000, .9]],
  ashfiend:[['灰燼惡魔的角', 2800, .35], ['熔岩魔像的核', 2300, .08]],
  frostward:[['霜看守的戟尖', 2900, .35], ['霜狼的毛皮', 2100, .12]],
  nightreaver:[['夜掠者的牙', 3100, .35], ['夜蛾的鱗粉', 2400, .1]],
  fwolf:   [['霜狼的毛皮', 2100, .3]],
  yeti:    [['冰原巨猿的毛', 2400, .25]],
  iwyrm:   [['冰晶蛇的鱗', 2200, .28]],
  fwitch:  [['冰霧女妖的面紗', 2300, .25]],
  wdeer:   [['白霜鹿的角', 50000, .9]],
  shade:   [['影獸的爪', 2500, .28]],
  dent:    [['黑樹精的心材', 2800, .25]],
  nmoth:   [['夜蛾的鱗粉', 2400, .3]],
  stalker: [['潛伏者的短刀', 2700, .25]],
  dunicorn:[['黑角獸的角', 60000, .9]],
  fomor:   [['弗摩爾的角', 3800, .28]],
  wlizard: [['荒野巨蜥的鱗', 4000, .25]],
  wwyvern: [['荒野飛龍的翼膜', 4200, .25]],
  hwolf:   [['荒野狼的毛皮', 3600, .3]],
  behem:   [['古代巨獸的骨', 80000, .9]],
  balor:   [['獨眼巨魔的眼', 200000, 1], ['獨眼巨魔的角', 80000, 1]],
  echos:   [['回聲影的殘片', 4800, .3]],
  glassm:  [['裂鏡人的鏡片', 5200, .28]],
  whisper: [['低語者的聲囊', 5000, .28]],
  hollow:  [['空洞兵的空殼', 5400, .25]],
  echolord:[['迴響之主的核', 160000, .9]],
  riftw:   [['裂縫蟲的甲殼', 6000, .3]],
  voidbat: [['虛空蝠的翼膜', 6200, .28]],
  cryshulk:[['紫晶巨像的核', 6800, .25]],
  riftmage:[['裂縫術士的杖尖', 6500, .25]],
  coreg:   [['地核守護者的碎片', 200000, .9]],
  voidgaze:[['深淵之瞳的虹膜', 400000, 1], ['深淵之瞳的外殼', 160000, 1]],
  drowned: [['溺城亡者的鏽鈴', 6800, .3]],
  sarcog:  [['石棺衛士的棺板', 7400, .25]],
  bellcrow:[['鐘樓鴉的黑羽', 7000, .28]],
  tidepriest:[['沉城祭司的聖印', 7200, .25]],
  bellward:[['沉鐘的鐘舌', 240000, .9]],
  stardust:[['星屑獸的星砂', 7800, .3]],
  meteorg: [['隕鐵巨人的鐵心', 8400, .25]],
  starserp:[['熔星蛇的焰鱗', 8200, .28]],
  gazer:   [['觀星者的星盤', 8000, .25]],
  starcore:[['隕核的碎片', 280000, .9]],
  fallstar:[['墜星龍的逆鱗', 500000, 1], ['墜星龍的星核', 220000, 1]],
  xenos:   [['異端兒的魔石', 30000, 1]],
  amphis:  [['雙頭水蛇的毒牙', 30000, 1], ['雙頭水蛇的鱗', 16000, 1]],
  // 歌利亞：不從擊殺掉落（機率 0），討伐的結算另外發。放在這裡是為了 priceOf 查得到價格
  goliath: [['歌利亞的牙', 24000, 0], ['歌利亞的皮', 12000, 0], ['歌利亞的魔石碎片', 4000, 0]],
};

// 區域特性
const TRAITS = {
  '':     { s: '', d: '' },
  spring: { s: '怪少・休息快', d: '有泉水，怪少，休息快', cap: 1, every: 1.6, valK: .8, regen: 2 },
  narrow: { s: '單隻・較強', d: '一次只來一隻，但比較強', cap: 1, hpK: 1.35, atkK: 1.3, valK: 1.5, lv: 1 },
  hall:   { s: '怪多', d: '空間大，怪一次來很多', cap: 3, every: .75, valK: 1.1 },
  dark:   { s: '怪先手', d: '一片漆黑，怪會搶先出手', firstK: 1, valK: 1.2, lv: 1 },
  nest:   { s: '湧出不停', d: '巢穴，怪不斷湧出', cap: 3, every: .5, valK: 1, lv: 1 },
  mist:   { s: '命中低', d: '濃霧，雙方都比較難命中', mist: .15, valK: 1.15 },
  wood:   { s: '怪攻擊高', d: '地城樹林，怪物拿樹幹當武器', atkK: 1.25, valK: 1.25, lv: 1 },
  // 凶地：每 4 層一個。很難掛機（怪又硬又痛、一次來一群），但魔石 ×3.5、裝備掉落 ×2.5、偶爾掉強化石。成長照一般區域算（不會因為怪強就長更快）
  den:    { s: '凶地・魔石豐厚', d: '凶暴的怪物盤據的巢穴。很難掛機，但魔石和掉落都很豐厚', cap: 3, every: .8, hpK: 1.8, atkK: 1.6, valK: 3.5, lv: 3, den: 1, dropK: 2.5 },
  // 食料庫（B24）：怪物圍著石英柱進食，一開始慢半拍；打倒其中一隻，其他的就停下來撲向你（攻擊 ×1.3）。掉落很肥
  pantry: { s: '食料庫・掉落肥', d: '怪物圍著石英柱進食。打擾牠們，整群都會撲上來', cap: 4, every: .6, valK: 1.3, dropK: 1.6, lv: 2, frenzy: 1 },
  // 瀑布邊（B25–27）：腳下一滑就會被激流沖到下一層（每分鐘約 2%）
  falls:  { s: '激流', d: '瀑布邊。腳下一滑，就會被激流沖到下面一層', valK: 1.25, falls: .02, lv: 1 },
  // 晶石區（B31–33）：魔法打在晶石上會減弱，還有一部分彈回施法的人
  crystal:{ s: '晶石・魔法反彈', d: '四面都是晶石。魔法打出去會被削弱，還有一部分彈回自己身上', valK: 1.3, crystal: .25, lv: 1 },
  // 骸骨區（B34–36）：亡者倒下一次會再站起來；最後一擊是火或光就站不起來
  bone:   { s: '骸骨・亡者復生', d: '亡者的迴廊。倒下的骨頭會再拼起來，除非用火或光燒乾淨', valK: 1.3, bone: .5, lv: 1 },
  // 競技場（B37）：怪物無限湧出，連殺越多魔石和掉落越好；硬殼也較難一刀一刀擋完
  arena:  { s: '競技場・連殺', d: '怪物從四面八方不停湧出。連殺越多越好；硬殼也很難一刀一刀擋完', cap: 4, every: .45, regen: .3, lv: 2, arena: 1 },
  // 熔岩層（B38–41）：打起來就一直被烤；未進化誘蝶多引怪＝多被烤
  lava:   { s: '熔岩・持續燒傷', d: '腳下是流動的熔岩。打起來就一直被烤；引怪越多越燙', valK: 1.3, lava: .004, lv: 1 },
  // 冰原（B42–45）：出手慢；踏光會凍住（除非進化或抗寒）
  ice:    { s: '冰原・行動變慢', d: '風雪刺骨，手腳凍得發僵；踏光也會凍住（除非進化或抗寒）', valK: 1.3, chill: .2, lv: 1 },
  // 闇之森（B46–48）：怪先手＋霧；怪一出現就醒著，未進化暗殺吃不到
  dwood:  { s: '闇之森・先手＋迷霧', d: '不見天日的森林。霧裡看不清，怪物總是先醒、先出手', firstK: 1, mist: .15, valK: 1.4, lv: 2, dwood: 1 },
  // B40+ 可選掛機區：較安全、較少機制壓，但魔石與掉落較薄——適合還沒湊齊紫套時
  ashpath:{ s: '灰道・較穩', d: '冷卻過的灰道。幾乎不被烤，怪也比較好打，但魔石較薄', cap: 2, every: 1.1, valK: .85, lava: .001, lv: 0 },
  snowlee:{ s: '雪蔭・較穩', d: '背風的雪蔭。凍得沒那麼僵，適合慢慢掛', cap: 2, every: 1.1, valK: .85, chill: .08, lv: 0 },
  dimedge:{ s: '林緣・較穩', d: '闇之森外緣。霧薄一點，怪不一定先醒', cap: 2, every: 1.05, valK: .9, mist: .05, lv: 0 },
  // 怪潮（B49）：每隔幾分鐘，一整波怪從地平線湧過來（不管上限）
  tide:   { s: '怪潮', d: '荒野的另一頭揚起沙塵。每隔一陣子，就有一整波怪湧過來', valK: 1.2, tide: 180, lv: 2 },
  // 回聲迷宮（B51–55）：打倒後有機率留下殘響（較弱、立刻出現；殘響本身不再殘響）
  echo:   { s: '回聲・殘響', d: '走廊會重複剛才的戰鬥。打倒一隻，有時會留下牠的殘響', valK: 1.35, echo: .38, lv: 2 },
  // 紫晶裂縫（B56–60）：精神力被縫吸走；每隔一陣子裂縫再湧出怪
  rift:   { s: '裂縫・吸精神', d: '紫晶裂縫開著。精神力會被慢慢抽走，偶爾又從縫裡湧出怪物', valK: 1.4, rift: 100, mpDrain: .01, lv: 2 },
  // 深層樓層主的巢：不會冒出一般的怪，主在的時候就在這裡等你
  lair:   { s: '樓層主', d: '樓層主的巢。打倒牠，才找得到往下的樓梯', noSpawn: 1, noEv: 1, cap: 1, lair: 1 },
  // 組隊模組：樓層主的房間（不會自己出怪，異常事態不會發生）、安全樓層（沒有怪物）
  boss:   { s: '樓層主', d: '樓層主的房間。牆壁不會生出一般的怪物', noSpawn: 1, noEv: 1, cap: 0 },
  safe:   { s: '安全樓層', d: '冒險者自己蓋的地下城市，沒有怪物', noSpawn: 1, noEv: 1, safe: 1, cap: 0, regen: 3 },
};

// 樓層：每層 1–3 個區域。mons 是出怪的抽籤袋；rare 是稀有怪和每次出怪的機率
const FLOORS = {
  1:  { n: '起始通道', areas: [
    { k: 'main', n: '通道', mons: ['goblin', 'goblin', 'kobold'] }] },
  2:  { n: '起始通道', areas: [
    { k: 'main', n: '通道', mons: ['goblin', 'kobold', 'moth', 'frog'] },
    { k: 'spring', n: '泉水邊', t: 'spring', mons: ['goblin', 'kobold'] }] },
  3:  { n: '苔光岩洞', areas: [
    { k: 'main', n: '岩洞', mons: ['kobold', 'moth', 'lizard', 'goblin', 'frog'] },
    { k: 'narrow', n: '岩縫', t: 'narrow', mons: ['lizard', 'frog'] }] },
  4:  { n: '苔光岩洞', areas: [
    { k: 'main', n: '岩洞', mons: ['kobold', 'lizard', 'moth', 'frog'] },
    { k: 'hall', n: '大廳', t: 'hall', mons: ['kobold', 'lizard', 'moth', 'frog', 'goblin'] }] },
  5:  { n: '上層・第五層', areas: [
    { k: 'main', n: '通道', mons: ['kobold', 'lizard', 'frog', 'rabbit'] },
    { k: 'dark', n: '暗道', t: 'dark', mons: ['lizard', 'rabbit', 'rabbit'] }] },
  6:  { n: '陰影迴廊', areas: [
    { k: 'main', n: '迴廊', mons: ['rabbit', 'shadow', 'lizard', 'frog'], rare: ['papilio', .01] },
    { k: 'dark', n: '無光區', t: 'dark', mons: ['shadow', 'shadow', 'rabbit'] }] },
  7:  { n: '蟻之層', areas: [
    { k: 'main', n: '通道', mons: ['ant', 'pmoth', 'rabbit', 'shadow'], rare: ['papilio', .02] },
    { k: 'nest', n: '殺人蟻巢', t: 'nest', mons: ['ant', 'ant', 'ant', 'pmoth'] },
    { k: 'spring', n: '泉水邊', t: 'spring', mons: ['pmoth', 'rabbit'], rare: ['papilio', .025] }] },
  8:  { n: '上層・第八層', areas: [
    { k: 'main', n: '通道', mons: ['ant', 'pmoth', 'shadow', 'armored'] },
    { k: 'narrow', n: '窄道', t: 'narrow', mons: ['armored', 'shadow'] }] },
  9:  { n: '上層・第九層', areas: [
    { k: 'main', n: '通道', mons: ['ant', 'armored', 'pmoth', 'shadow'] },
    { k: 'hall', n: '大廳', t: 'hall', mons: ['ant', 'armored', 'pmoth', 'shadow', 'rabbit'] }] },
  10: { n: '霧之森', areas: [
    { k: 'mist', n: '霧原', t: 'mist', mons: ['orc', 'imp', 'bat', 'armored'] },
    { k: 'wood', n: '樹林', t: 'wood', mons: ['orc', 'orc', 'imp'] }] },
  11: { n: '霧之森', areas: [
    { k: 'mist', n: '霧原', t: 'mist', mons: ['orc', 'imp', 'bat', 'silver'], rare: ['dragon', .008] },
    { k: 'narrow', n: '岩縫', t: 'narrow', mons: ['silver', 'orc'] }] },
  12: { n: '霧之森', areas: [
    { k: 'mist', n: '霧原', t: 'mist', mons: ['orc', 'silver', 'imp', 'bat'], rare: ['dragon', .012] },
    { k: 'wood', n: '樹林', t: 'wood', mons: ['orc', 'silver', 'orc'], rare: ['dragon', .008] },
    { k: 'hall', n: '大廳', t: 'hall', mons: ['orc', 'imp', 'bat', 'bat'] }] },
  // 中層：公會規定 Lv.2 以上
  13: { n: '中層・岩窟', areas: [
    { k: 'main', n: '岩窟', mons: ['almiraj', 'almiraj', 'hound'] },
    { k: 'dark', n: '暗窟', t: 'dark', mons: ['hound', 'almiraj'] }] },
  14: { n: '中層・岩窟', areas: [
    { k: 'main', n: '岩窟', mons: ['almiraj', 'hound', 'lizman'] },
    { k: 'hall', n: '大空洞', t: 'hall', mons: ['almiraj', 'almiraj', 'hound', 'lizman'] }] },
  15: { n: '中層・牛頭人的巢', areas: [
    { k: 'main', n: '岩窟', mons: ['hound', 'lizman', 'minotaur'] },
    { k: 'narrow', n: '窄道', t: 'narrow', mons: ['minotaur', 'lizman'] }] },
  16: { n: '中層・獸之迴廊', areas: [
    { k: 'main', n: '迴廊', mons: ['bugbear', 'liger', 'boar', 'fungus'] },
    { k: 'wood', n: '巨木區', t: 'wood', mons: ['bugbear', 'boar', 'boar'] },
    { k: 'dark', n: '獠牙虎的獵場', t: 'dark', mons: ['liger', 'liger', 'fungus'] }] },
  17: { n: '中層・嘆息之壁', areas: [
    { k: 'main', n: '大裂谷', mons: ['lizknight', 'bugbear', 'liger', 'mantis'] },
    { k: 'narrow', n: '壁前窄道', t: 'narrow', mons: ['lizknight', 'mantis'] },
    { k: 'hall', n: '嘆息大廳', t: 'boss', mons: [], lvShow: 22 }] },
  // 安全樓層：冒險者的地下城市
  18: { n: '安全樓層・迷宮的樂園', areas: [
    { k: 'rivira', n: '里維拉', t: 'safe', mons: [] },
    { k: 'forest', n: '中央樹林', t: 'spring', mons: ['boar', 'mantis', 'fungus'] }] },
  // 大樹迷宮（Lv.3）：巨樹的根和枝幹長成的迷宮。B24 是怪物進食的食料庫
  19: { n: '大樹迷宮・根之迴廊', areas: [
    { k: 'main', n: '根之迴廊', mons: ['vermis', 'beetle', 'bugbear', 'liger'] },
    { k: 'narrow', n: '根縫', t: 'narrow', mons: ['beetle', 'liger'] }] },
  20: { n: '大樹迷宮・枝之階梯', areas: [
    { k: 'main', n: '枝之階梯', mons: ['vermis', 'libellula', 'beetle'] },
    { k: 'hall', n: '樹洞大廳', t: 'hall', mons: ['libellula', 'libellula', 'vermis'] }] },
  21: { n: '大樹迷宮・苔之洞', areas: [
    { k: 'main', n: '苔之洞', mons: ['libellula', 'mandrake', 'fungus', 'beetle'], rare: ['kbeetle', .006] },
    { k: 'mist', n: '孢子霧', t: 'mist', mons: ['mandrake', 'fungus', 'vermis'] }] },
  22: { n: '大樹迷宮・樹心', areas: [
    { k: 'main', n: '樹心', mons: ['mandrake', 'treant', 'beetle'], rare: ['kbeetle', .008] },
    { k: 'wood', n: '樹精林', t: 'wood', mons: ['treant', 'treant', 'mandrake'] }] },
  23: { n: '大樹迷宮・深綠', areas: [
    { k: 'main', n: '深綠', mons: ['treant', 'mandrake', 'libellula', 'vermis'] },
    { k: 'dark', n: '不見天日的枝葉下', t: 'dark', mons: ['libellula', 'viola', 'vermis'] }] },
  24: { n: '大樹迷宮・食料庫', areas: [
    { k: 'main', n: '通往食料庫的路', mons: ['treant', 'viola', 'mandrake', 'beetle'], rare: ['kbeetle', .01] },
    { k: 'pantry', n: '石英柱的食料庫', t: 'pantry', mons: ['viola', 'vermis', 'beetle', 'treant', 'libellula'] }] },
  // 巨蒼瀑布：整層都是水。瀑布邊的激流會把人沖到下一層。B27 的深潭住著雙頭水蛇
  25: { n: '巨蒼瀑布・上游', areas: [
    { k: 'main', n: '河岸', mons: ['merman', 'crab', 'serpent'] },
    { k: 'falls', n: '瀑布邊', t: 'falls', mons: ['merman', 'serpent', 'harpy'] }] },
  26: { n: '巨蒼瀑布・水之都', areas: [
    { k: 'main', n: '水之都', mons: ['merman', 'harpy', 'jelly', 'crab'], rare: ['pearl', .008] },
    { k: 'hall', n: '水晶大廳', t: 'hall', mons: ['jelly', 'jelly', 'harpy'] },
    { k: 'falls', n: '瀑布邊', t: 'falls', mons: ['serpent', 'harpy', 'merman'] }] },
  27: { n: '巨蒼瀑布・瀑布潭', areas: [
    { k: 'main', n: '潭邊', mons: ['serpent', 'crab', 'jelly', 'harpy'], rare: ['pearl', .01] },
    { k: 'mist', n: '水霧', t: 'mist', mons: ['harpy', 'jelly', 'merman'] },
    { k: 'lair', n: '雙頭水蛇的深潭', t: 'lair', lord: 'amphis', mons: [] }] },
  // 下層：黑曜谷、晶石荒野、骸骨迴廊
  28: { n: '下層・黑曜谷', areas: [
    { k: 'main', n: '黑曜谷', mons: ['obsid', 'salam', 'garg'] },
    { k: 'narrow', n: '岩縫', t: 'narrow', mons: ['obsid', 'salam'] }] },
  29: { n: '下層・熔岩裂谷', areas: [
    { k: 'main', n: '熔岩裂谷', mons: ['salam', 'garg', 'obsid'] },
    { k: 'dark', n: '黑曜石的陰影', t: 'dark', mons: ['garg', 'salam', 'serpent'] }] },
  30: { n: '下層・石像鬼的懸崖', areas: [
    { k: 'main', n: '懸崖', mons: ['garg', 'obsid', 'salam', 'cwolf'] },
    { k: 'hall', n: '崩落的大廳', t: 'hall', mons: ['garg', 'garg', 'salam'] }] },
  31: { n: '下層・晶石荒野', areas: [
    { k: 'main', n: '晶石荒野', mons: ['cwolf', 'cscorp', 'cgolem'], rare: ['gemtort', .008] },
    { k: 'crystal', n: '晶石林', t: 'crystal', mons: ['cgolem', 'cwolf', 'cscorp'] }] },
  32: { n: '下層・晶石峽谷', areas: [
    { k: 'main', n: '晶石峽谷', mons: ['cscorp', 'cgolem', 'garg', 'cwolf'], rare: ['gemtort', .008] },
    { k: 'crystal', n: '晶石林', t: 'crystal', mons: ['cgolem', 'cscorp', 'cwolf'] }] },
  33: { n: '下層・晶石之心', areas: [
    { k: 'main', n: '晶石之心', mons: ['cgolem', 'cwolf', 'cscorp'], rare: ['gemtort', .01] },
    { k: 'crystal', n: '晶洞', t: 'crystal', mons: ['cgolem', 'cgolem', 'cscorp'] },
    { k: 'mist', n: '晶塵', t: 'mist', mons: ['cwolf', 'cscorp', 'wraith'] }] },
  34: { n: '下層・骸骨迴廊', areas: [
    { k: 'main', n: '骸骨迴廊', mons: ['skel', 'ghoul', 'cscorp'], rare: ['boneking', .006] },
    { k: 'bone', n: '亡者的長廊', t: 'bone', mons: ['skel', 'skel', 'ghoul'] }] },
  35: { n: '下層・亡者之井', areas: [
    { k: 'main', n: '亡者之井', mons: ['skel', 'ghoul', 'wraith'], rare: ['boneking', .008] },
    { k: 'bone', n: '井底', t: 'bone', mons: ['skel', 'wraith', 'ghoul'] },
    { k: 'dark', n: '無光的迴廊', t: 'dark', mons: ['ghoul', 'wraith', 'skel'] }] },
  36: { n: '下層・白宮前庭', areas: [
    { k: 'main', n: '白宮前庭', mons: ['wraith', 'skel', 'ghoul', 'cgolem'], rare: ['boneking', .01] },
    { k: 'bone', n: '骨堆', t: 'bone', mons: ['skel', 'ghoul', 'wraith'] }] },
  // 白宮：Lv.4 才下得來。競技場、黑骸骨巨人
  37: { n: '白宮', areas: [
    { k: 'main', n: '白色的迴廊', mons: ['spartoi', 'lizelite', 'pwisp', 'ogre'], rare: ['pgolem', .008] },
    { k: 'hall', n: '白柱大廳', t: 'hall', mons: ['spartoi', 'pwisp', 'lizelite'] },
    { k: 'arena', n: '競技場', t: 'arena', mons: ['spartoi', 'lizelite', 'ogre', 'pwisp'] },
    { k: 'lair', n: '白宮深處的王座', t: 'lair', lord: 'udaeus', mons: [] }] },
  // 深層：熔岩層、冰原、闇之森
  38: { n: '深層・熔岩之河', areas: [
    { k: 'main', n: '熔岩之河', mons: ['mslug', 'hellhnd', 'firebird'] },
    { k: 'lava', n: '岩漿灘', t: 'lava', mons: ['mslug', 'hellhnd', 'lgolem'] }] },
  39: { n: '深層・火山洞', areas: [
    { k: 'main', n: '火山洞', mons: ['hellhnd', 'firebird', 'lgolem'], rare: ['fwyrm', .006] },
    { k: 'lava', n: '熔岩池', t: 'lava', mons: ['lgolem', 'mslug', 'firebird'] }] },
  40: { n: '深層・灰燼平原', areas: [
    { k: 'main', n: '灰燼平原', mons: ['firebird', 'lgolem', 'hellhnd', 'ashfiend'], rare: ['fwyrm', .008] },
    { k: 'lava', n: '熱灰灘', t: 'lava', mons: ['ashfiend', 'hellhnd', 'lgolem'] },
    { k: 'path', n: '冷卻灰道', t: 'ashpath', mons: ['firebird', 'hellhnd', 'mslug'] }] },
  41: { n: '深層・熔岩瀑布', areas: [
    { k: 'main', n: '熔岩瀑布', mons: ['lgolem', 'firebird', 'ashfiend'], rare: ['fwyrm', .01] },
    { k: 'lava', n: '瀑布底', t: 'lava', mons: ['lgolem', 'ashfiend', 'hellhnd'] },
    { k: 'path', n: '岩架小路', t: 'ashpath', mons: ['hellhnd', 'mslug', 'firebird'] }] },
  42: { n: '深層・冰原', areas: [
    { k: 'main', n: '冰原', mons: ['fwolf', 'iwyrm', 'frostward'] },
    { k: 'ice', n: '暴風雪', t: 'ice', mons: ['frostward', 'fwolf', 'yeti'] },
    { k: 'lee', n: '背風雪蔭', t: 'snowlee', mons: ['fwolf', 'iwyrm', 'yeti'] }] },
  43: { n: '深層・冰河', areas: [
    { k: 'main', n: '冰河', mons: ['iwyrm', 'yeti', 'frostward'], rare: ['wdeer', .006] },
    { k: 'ice', n: '冰河裂縫', t: 'ice', mons: ['frostward', 'fwitch', 'fwolf'] },
    { k: 'lee', n: '裂縫邊', t: 'snowlee', mons: ['iwyrm', 'fwolf', 'yeti'] }] },
  44: { n: '深層・冰之迴廊', areas: [
    { k: 'main', n: '冰之迴廊', mons: ['fwitch', 'frostward', 'fwolf', 'iwyrm'], rare: ['wdeer', .008] },
    { k: 'ice', n: '凍廊', t: 'ice', mons: ['frostward', 'fwitch', 'yeti'] },
    { k: 'lee', n: '迴廊側室', t: 'snowlee', mons: ['fwitch', 'fwolf', 'iwyrm'] }] },
  45: { n: '深層・凍土', areas: [
    { k: 'main', n: '凍土', mons: ['yeti', 'frostward', 'fwitch'], rare: ['wdeer', .01] },
    { k: 'ice', n: '冰窟', t: 'ice', mons: ['yeti', 'frostward', 'fwitch'] },
    { k: 'lee', n: '凍土窪地', t: 'snowlee', mons: ['yeti', 'iwyrm', 'fwolf'] }] },
  46: { n: '深層・闇之森', areas: [
    { k: 'main', n: '森的邊緣', mons: ['nmoth', 'shade', 'nightreaver'] },
    { k: 'dwood', n: '闇之森', t: 'dwood', mons: ['nightreaver', 'shade', 'stalker'] },
    { k: 'edge', n: '林緣小路', t: 'dimedge', mons: ['nmoth', 'shade', 'dent'] }] },
  47: { n: '深層・闇之森深處', areas: [
    { k: 'main', n: '樹海', mons: ['dent', 'nightreaver', 'nmoth', 'shade'], rare: ['dunicorn', .006] },
    { k: 'dwood', n: '霧中', t: 'dwood', mons: ['nightreaver', 'stalker', 'shade'] },
    { k: 'edge', n: '薄霧林緣', t: 'dimedge', mons: ['dent', 'nmoth', 'shade'] }] },
  48: { n: '深層・荒野的入口', areas: [
    { k: 'main', n: '森與荒野的交界', mons: ['nightreaver', 'dent', 'shade', 'stalker'], rare: ['dunicorn', .01] },
    { k: 'dwood', n: '最後的樹林', t: 'dwood', mons: ['nightreaver', 'stalker', 'shade'] },
    { k: 'edge', n: '出口林緣', t: 'dimedge', mons: ['shade', 'nmoth', 'dent'] }] },
  // 摩伊特拉大荒野（Lv.5）、深層營地
  49: { n: '摩伊特拉大荒野', areas: [
    { k: 'main', n: '荒野', mons: ['fomor', 'wlizard', 'wwyvern', 'hwolf'], rare: ['behem', .006] },
    { k: 'tide', n: '怪潮的通道', t: 'tide', mons: ['fomor', 'hwolf', 'wwyvern'] },
    { k: 'lair', n: '荒野的盡頭', t: 'lair', lord: 'balor', mons: [] }] },
  50: { n: '深層營地', areas: [
    { k: 'camp', n: '營地', t: 'safe', mons: [] },
    { k: 'edge', n: '營地外圍', t: 'spring', mons: ['hwolf', 'wlizard', 'fomor'], rare: ['behem', .008] }] },
  // 無圖地帶（B50 以下）：公會地圖到此為止。B50 仍是前線營地；更深沒有第二個安全點。
  51: { n: '無圖・回聲迷宮', areas: [
    { k: 'main', n: '迴廊入口', mons: ['echos', 'hollow', 'whisper'] },
    { k: 'echo', n: '回聲的迴廊', t: 'echo', mons: ['echos', 'echos', 'glassm'] }] },
  52: { n: '無圖・鏡廊', areas: [
    { k: 'main', n: '鏡廊', mons: ['glassm', 'echos', 'hollow'], rare: ['echolord', .006] },
    { k: 'echo', n: '碎鏡廳', t: 'echo', mons: ['glassm', 'whisper', 'echos'] }] },
  53: { n: '無圖・低語井', areas: [
    { k: 'main', n: '低語井', mons: ['whisper', 'hollow', 'echos', 'glassm'], rare: ['echolord', .008] },
    { k: 'echo', n: '井壁', t: 'echo', mons: ['whisper', 'whisper', 'hollow'] }] },
  54: { n: '無圖・空洞兵營', areas: [
    { k: 'main', n: '空洞兵營', mons: ['hollow', 'glassm', 'echos'], rare: ['echolord', .01] },
    { k: 'echo', n: '空殼堆積處', t: 'echo', mons: ['hollow', 'hollow', 'echos'] }] },
  55: { n: '無圖・迷宮底', areas: [
    { k: 'main', n: '迷宮底', mons: ['hollow', 'whisper', 'glassm', 'echos'], rare: ['echolord', .012] },
    { k: 'echo', n: '最吵的迴廊', t: 'echo', mons: ['echos', 'glassm', 'whisper'] }] },
  56: { n: '無圖・紫晶裂縫', areas: [
    { k: 'main', n: '裂縫邊', mons: ['riftw', 'voidbat', 'riftmage'] },
    { k: 'rift', n: '張開的縫', t: 'rift', mons: ['riftw', 'riftw', 'cryshulk'] }] },
  57: { n: '無圖・虛空側廊', areas: [
    { k: 'main', n: '虛空側廊', mons: ['voidbat', 'riftmage', 'riftw'], rare: ['coreg', .006] },
    { k: 'rift', n: '無聲的縫', t: 'rift', mons: ['voidbat', 'voidbat', 'riftmage'] }] },
  58: { n: '無圖・紫晶殿', areas: [
    { k: 'main', n: '紫晶殿', mons: ['cryshulk', 'riftmage', 'riftw', 'voidbat'], rare: ['coreg', .008] },
    { k: 'rift', n: '核心裂隙', t: 'rift', mons: ['cryshulk', 'cryshulk', 'riftw'] }] },
  59: { n: '無圖・地核外緣', areas: [
    { k: 'main', n: '地核外緣', mons: ['cryshulk', 'voidbat', 'riftmage'], rare: ['coreg', .01] },
    { k: 'rift', n: '熱縫', t: 'rift', mons: ['riftw', 'cryshulk', 'voidbat'] }] },
  60: { n: '無圖・深淵之底', areas: [
    { k: 'main', n: '深淵之底', mons: ['cryshulk', 'riftmage', 'voidbat', 'hollow'], rare: ['coreg', .012] },
    { k: 'rift', n: '瞳前的裂縫', t: 'rift', mons: ['cryshulk', 'riftw', 'voidbat'] },
    { k: 'lair', n: '深淵的中央', t: 'lair', lord: 'voidgaze', mons: [] }] },
  // 沉鐘古城 B61–65：深淵之底再往下，是一座整個沉進地底的城
  61: { n: '無圖・沉鐘古城', areas: [
    { k: 'main', n: '城門', mons: ['drowned', 'bellcrow', 'sarcog'] },
    { k: 'bone', n: '淹沒的街道', t: 'bone', mons: ['drowned', 'drowned', 'tidepriest'] }] },
  62: { n: '無圖・淹沒的市集', areas: [
    { k: 'main', n: '市集', mons: ['drowned', 'tidepriest', 'bellcrow'], rare: ['bellward', .006] },
    { k: 'bone', n: '攤位底下', t: 'bone', mons: ['drowned', 'sarcog', 'drowned'] }] },
  63: { n: '無圖・鐘樓', areas: [
    { k: 'main', n: '鐘樓', mons: ['bellcrow', 'bellcrow', 'sarcog', 'tidepriest'], rare: ['bellward', .008] },
    { k: 'bone', n: '鐘樓地窖', t: 'bone', mons: ['sarcog', 'drowned', 'tidepriest'] }] },
  64: { n: '無圖・石棺墓園', areas: [
    { k: 'main', n: '墓園', mons: ['sarcog', 'drowned', 'tidepriest'], rare: ['bellward', .01] },
    { k: 'bone', n: '開著的棺', t: 'bone', mons: ['sarcog', 'sarcog', 'drowned'] }] },
  65: { n: '無圖・沉城大聖堂', areas: [
    { k: 'main', n: '大聖堂', mons: ['tidepriest', 'sarcog', 'bellcrow', 'drowned'], rare: ['bellward', .012] },
    { k: 'bone', n: '祭壇後面', t: 'bone', mons: ['tidepriest', 'drowned', 'sarcog'] }] },
  // 墜星之淵 B66–70：古城的底下是一個大坑，很久以前有顆星星掉在這裡
  66: { n: '無圖・坑緣', areas: [
    { k: 'main', n: '坑緣', mons: ['stardust', 'starserp', 'gazer'] },
    { k: 'lava', n: '還在燒的地', t: 'lava', mons: ['starserp', 'stardust', 'stardust'] }] },
  67: { n: '無圖・星砂斜坡', areas: [
    { k: 'main', n: '星砂斜坡', mons: ['stardust', 'meteorg', 'gazer'], rare: ['starcore', .006] },
    { k: 'lava', n: '熔成玻璃的坡', t: 'lava', mons: ['stardust', 'stardust', 'starserp'] }] },
  68: { n: '無圖・隕鐵林', areas: [
    { k: 'main', n: '隕鐵林', mons: ['meteorg', 'starserp', 'stardust', 'gazer'], rare: ['starcore', .008] },
    { k: 'lava', n: '燒紅的鐵柱間', t: 'lava', mons: ['meteorg', 'meteorg', 'starserp'] }] },
  69: { n: '無圖・觀星台', areas: [
    { k: 'main', n: '觀星台', mons: ['gazer', 'meteorg', 'starserp'], rare: ['starcore', .01] },
    { k: 'lava', n: '台下的火溝', t: 'lava', mons: ['starserp', 'gazer', 'stardust'] }] },
  70: { n: '無圖・墜星之底', areas: [
    { k: 'main', n: '坑底', mons: ['meteorg', 'gazer', 'stardust', 'starserp'], rare: ['starcore', .012] },
    { k: 'lava', n: '星核旁', t: 'lava', mons: ['meteorg', 'starserp', 'stardust'] },
    { k: 'lair', n: '墜星的中心', t: 'lair', lord: 'fallstar', mons: [] }] },
};
// 深層的樓層主：打倒一次才找得到往下的樓梯；resp 是再出現的秒數（世界時間）
// resp：個人打倒後多久可再挑戰（世界秒；一天≈1800）。原作約 1 個月／3 個月／9 個月，這裡縮成可玩的節奏但仍越深越久。
// summon：戰鬥中週期召小怪（烏戴歐斯→斯巴達骷髏、巴洛爾→弗摩爾）；mist：雙頭紅霧削弱魔法傷害。
// shared：全城 raid（同歌利亞）；誰打倒都行，重生前都過得去。戰鬥在 raidboss.js／partydata SHARED_LORDS。
const LORDS = {
  27: { k: 'amphis', zone: 'lair', shared: 1, mist: .55, wake: '水面……不，整個深潭都在動。雙頭的白龍從瀑布潭裡抬起頭。' },
  37: { k: 'udaeus', zone: 'lair', shared: 1, summon: { k: 'spartoi', every: 10, max: 4 }, wake: '王座下的白石裂開，一隻漆黑的骨手伸了出來。骨縫裡湧出士兵的腳步聲。' },
  49: { k: 'balor', zone: 'lair', shared: 1, summon: { k: 'fomor', every: 12, max: 3 }, wake: '地平線盡頭緩緩立起一座黑影般的巨山。山腹正中央睜開了一隻灼紅獨眼，熱風捲著碎石撲面而來。' },
  60: { k: 'voidgaze', zone: 'lair', shared: 1, summon: { k: 'cryshulk', every: 14, max: 3 }, wake: '裂縫中央，一隻沒有瞳孔的眼睛慢慢睜開。公會的地圖，到這裡就畫完了。' },
  70: { k: 'fallstar', zone: 'lair', shared: 1, summon: { k: 'meteorg', every: 14, max: 3 }, wake: '坑底的星核裂開了。一條龍從裡面抬起頭，身上的鱗還在發光。' },
};
// 深層收入壓平（2026-12-07 使用者決定，DEEP_PLAN H）：B19 起魔石和素材每深一層 ×0.975（B37 約 ×0.62、B49 約 ×0.46）。B1–18 不變
const deepK = (f) => f <= 18 ? 1 : Math.pow(.975, f - 18);
{ const first = {}; for (const [f, F] of Object.entries(FLOORS)) for (const a of F.areas) for (const k of [...(a.mons || []), ...(a.rare ? [a.rare[0]] : []), ...(a.lord ? [a.lord] : [])]) first[k] = Math.min(first[k] || 99, +f);
  for (const [k, L] of Object.entries(DROPS)) if (first[k] > 18) for (const d of L) d[1] = Math.round(d[1] * deepK(first[k])); }
const MAX_FLOOR = Math.max(...Object.keys(FLOORS).map(Number)); // 照 FLOORS 最深的一層（現 B70 墜星之淵；B50 仍是前線營地）
const BOSS_FLOOR = 17, SAFE_FLOOR = 18; // 歌利亞在 B17 的嘆息大廳；活著的時候往 B18 的路被擋住
// 凶地：B4、B8、B12、B16 各一個（怪從同一層抽）
for (const [f, n] of [[4, '狗頭人的巢窟'], [8, '鎧甲蟲的墓場'], [12, '半獸人的血池'], [16, '獠牙虎的王座'], [20, '毒妖蛆的溫床'], [24, '食人花的花圃'], [28, '黑曜石兵的刑場'], [32, '晶蠍的晶窟'], [36, '亡者的大墓'], [40, '地獄犬的火窟'], [44, '冰原巨猿的雪洞'], [48, '影獸的獵場'], [52, '裂鏡人的鏡塚'], [56, '裂縫蟲的溫床'], [60, '紫晶巨像的祭壇'], [64, '石棺衛士的墓室'], [68, '隕鐵巨人的熔爐']]) {
  const F = FLOORS[f]; if (!F || F.areas.some((a) => a.t === 'den')) continue;
  F.areas.push({ k: 'den', n, t: 'den', mons: [...new Set(F.areas.flatMap((a) => a.mons || []))] });
}
const BASE_AREA = { cap: 3, every: 4.5, hpK: 1, atkK: 1, valK: 1, lv: 0, regen: 1, mist: 0 };
// 深層出怪壓迫（2026-03-10）：B1–15 不變；B30+ 多一隻、出得較勤；B40+ 再加一隻／更快。
// 2026-12-11：B50–54 不再 +cap（遠征已多塞，鏡廊／低語井會堆到七八隻）；B50 只加速，+cap 改到 B55／B60。
// 窄道／泉水等 cap≤1 不加隻數。
function deepPack(f) {
  let cap = 0, every = 1;
  if (f >= 30) { cap += 1; every *= .82; }
  if (f >= 40) { cap += 1; every *= .78; }
  if (f >= 50) every *= .9;
  if (f >= 55) { cap += 1; every *= .88; }
  if (f >= 60) { cap += 1; every *= .92; }
  return { cap, every };
}
// 區域的實際數值：一般值蓋上特性
function areaOf(f, k) {
  const F = FLOORS[f]; if (!F) return null;
  const a = F.areas.find((x) => x.k === k) || F.areas[0];
  const t = TRAITS[a.t || ''];
  const dp = deepPack(f);
  // every 在特性裡是倍率；深層再乘 every 壓迫
  const out = { ...BASE_AREA, ...t, ...a, every: BASE_AREA.every * (t.every || 1) * dp.every, f, floorN: F.n };
  const rawCap = a.cap != null ? a.cap : (t.cap != null ? t.cap : BASE_AREA.cap);
  if (!t.noSpawn && dp.cap && rawCap >= 2) out.cap = rawCap + (rawCap <= 2 ? Math.ceil(dp.cap / 2) : dp.cap);
  return out;
}
// 樓層倍率：B1–4 跟動作版一樣每層 +15%；B5 以下怪物本身就比較強，倍率長得慢一點
const floorK = (f) => f <= 4 ? 1 + .15 * (f - 1) : 1.45 + .05 * (f - 4);
// 找樓梯：在這層狩獵的秒數 + 每隻 2 點；B1 大約 20 分鐘（含戰鬥間的空檔），越深越久
const EXPLORE_PER_KILL = 2;
const exploreNeed = (f) => Math.round(1600 * (1 + .25 * (f - 1)));

// 武器類型：dmg 傷害係數（動作版的類型平衡）、gap 出手間隔倍率
const WTYPE = {
  // 2026-12-06 職業重做：短刀單挑強、怕被圍；劍每下帶到旁邊一隻；大劍每下波及全部但慢；長槍打退怪的行動條
  dagger: { n: '短刀',   dmg: 1.10, gap: .78, gk: .78 },
  sword:  { n: '劍',     dmg: 1.05, gap: 1, gk: .99, block: .18 }, // block：劍可以架開攻擊（.1→.18；專家評測二 D6）
  heavy:  { n: '重武器', dmg: 1.12, gap: 1.4, hpK: 1.15, gk: 1.38 },
  spear:  { n: '長槍',   dmg: 1.0,  gap: 1.08, gk: .8 },
  // 2026-12-09：弓。遠程連射、打得到飛行的怪、暴擊偏高；雙手不能拿盾。gk 經 sim 校準（.85→.63，8h Σ≈槍／劍）
  bow:    { n: '弓',     dmg: 1.0,  gap: .95, gk: .63, twoHand: true },
  // 2026-12-09：拳套。近身連打、第三下重拳可暈；雙手不能拿盾（補雙手體格補償 hpK 1.08、dmg 1.24）
  fist:   { n: '拳套',   dmg: 1.24, gap: .88, gk: .76, hpK: 1.08, twoHand: true },
  // 2026-12-08 R1：法杖。普攻是魔力彈（用魔法攻擊力、不會被閃、成長給魔力）；魔法 ×1.25、精神力上限 ×1.2（12-10 從 1.3 收斂）
  staff:  { n: '法杖',   dmg: .75,  gap: 1.1, gk: .98, magK: 1.25, mpK: 1.2, twoHand: true },
};
// 第一階段只有起始武器，創角時選
const WEAP = {
  dagger: { n: '新手短刀',   t: 'dagger', atk: 3, spd: .05, crit: .03 },
  sword:  { n: '練習用短劍', t: 'sword',  atk: 4 },
  heavy:  { n: '練習用大劍', t: 'heavy',  atk: 8 },
  spear:  { n: '練習用長槍', t: 'spear',  atk: 5, dex: 25 },
  bow:    { n: '練習用弓',   t: 'bow',    atk: 4, crit: .04, dex: 20 },
  fist:   { n: '練習用拳套', t: 'fist',   atk: 4, spd: .04 },
  staff:  { n: '見習法杖',   t: 'staff',  atk: 2, mag: .05 },
};
const WEAP_DESC = {
  dagger: '單挑最強：只剩一隻怪時傷害 ×1.25；普攻拆成兩段刺（雙刀三下），每段獨立結算，比較能磨穿硬殼。閃開攻擊後的下一刀特別重。怕被圍：三隻以上時閃避減半。',
  sword: '範圍型：每一下都會順勢帶到旁邊一隻，第三下掃到全部；能架開一部分攻擊。單挑普通。',
  heavy: '又慢又重，人也比較耐打（HP +15%）：每一下的餘勁波及所有怪，第三下橫掃全場並打亂牠們的節奏。',
  spear: '控場型：刺中就把怪往後推（牠的行動條倒退），新的怪一出現就先刺一下。單挑普通、沒有範圍。',
  bow: '遠程型：打得到飛行的怪、新怪一出現就先射一箭；普攻對同一目標連射兩箭（每段獨立結算），再連射旁邊一隻，第三下箭雨掃場。暴擊偏高，雙手拿弓不能拿盾。',
  fist: '近身型：出手快，普攻拆兩拳（第三下改成單下重拳 ×1.35，一半機率暈 1 秒）。雙手空著不能拿盾；硬甲怪比較難受，要靠破甲招。',
  staff: '魔法型：普攻是魔力彈（看魔力、不會被閃、打得到飛行的怪），魔法威力 ×1.25、精神力上限 ×1.2。身子骨弱，要靠魔法和隊友。',
};

// ---------------- 裝備（沿用動作版 index.html 的 WEAP / ARMOR / ACC，杖和法袍先不做）----------------
// slot：w 武器、a 防具、x 飾品（兩格）。src：start 起始、shop 商店買、craft 拿素材找鐵匠訂做（cost 是工錢）
// 武器：atk 攻擊、spd 速度%、crit 暴擊、dex 命中；防具：def 防禦、spd、dex；飾品的效果見 GEAR_FX
const GEAR = {
  // 起始武器（創角選）
  dagger:      { slot: 'w', n: '新手短刀',   t: 'dagger', atk: 3, spd: .05, crit: .03, cost: 0, src: 'start' },
  sword:       { slot: 'w', n: '練習用短劍', t: 'sword',  atk: 4, cost: 0, src: 'start' },
  heavy:       { slot: 'w', n: '練習用大劍', t: 'heavy',  atk: 8, cost: 0, src: 'start' },
  spear:       { slot: 'w', n: '練習用長槍', t: 'spear',  atk: 5, dex: 25, cost: 0, src: 'start' },
  bow:         { slot: 'w', n: '練習用弓',   t: 'bow',    atk: 4, crit: .04, dex: 20, cost: 0, src: 'start' },
  fist:        { slot: 'w', n: '練習用拳套', t: 'fist',   atk: 4, spd: .04, cost: 0, src: 'start' },
  staff:       { slot: 'w', n: '見習法杖',   t: 'staff',  atk: 2, mag: .05, cost: 0, src: 'start' },
  // 法杖（2026-12-08 R1）：mag 魔法威力、mp 精神力上限
  oakstaff:    { slot: 'w', n: '橡木法杖', t: 'staff', atk: 4, mag: .08, cost: 3500, src: 'shop' },
  silverstaff: { slot: 'w', n: '銀紋法杖', t: 'staff', atk: 8, mag: .14, mp: .1, cost: 14000, src: 'shop' },
  mothstaff:   { slot: 'w', n: '苔蛾鱗杖',   t: 'staff', atk: 5, mag: .1, cost: 2000, src: 'craft', need: { '苔蛾的鱗粉': 6 } },
  impstaff:    { slot: 'w', n: '惡魔角杖',   t: 'staff', atk: 14, mag: .2, mp: .1, cost: 55000, src: 'craft', need: { '小惡魔的角': 8, '藍蝶的翅膀': 1 } },
  dragonstaff: { slot: 'w', n: '幼龍角杖',   t: 'staff', atk: 16, mag: .26, mp: .15, cost: 120000, src: 'craft', need: { '幼龍的角': 1, '幼龍的鱗片': 2 } },
  golstaff:    { slot: 'w', n: '巨人骨杖',   t: 'staff', atk: 26, mag: .32, mp: .2, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '藍蝶的翅膀': 3 } },
  amphistaff:  { slot: 'w', n: '雙頭蛇杖',   t: 'staff', atk: 45, mag: .45, mp: .25, cost: 2000000, b: 13, src: 'craft', need: { '雙頭水蛇的毒牙': 2, '雙頭水蛇的鱗': 4 } },
  fwyrmstaff:  { slot: 'w', n: '赤炎龍杖',   t: 'staff', atk: 90, mag: .6, mp: .3, cost: 5000000, b: 19, src: 'craft', need: { '赤炎龍的逆鱗': 2, '地獄犬的牙': 3 } },
  wyvernstaff: { slot: 'w', n: '飛龍骨杖',   t: 'staff', atk: 160, mag: .75, mp: .35, cost: 12000000, b: 24, src: 'craft', need: { '荒野飛龍的翼膜': 4, '黑角獸的角': 2 } },
  // 弓（2026-12-09）：crit／dex 偏高，雙手；商店 2、訂做 7（B1–18 掉落池不動，前期靠商店／訂做）
  yewbow:      { slot: 'w', n: '紫杉木弓', t: 'bow', atk: 5, crit: .05, dex: 25, cost: 3500, src: 'shop' },
  compbow:     { slot: 'w', n: '複合長弓', t: 'bow', atk: 9, crit: .07, dex: 40, cost: 14000, src: 'shop' },
  mothbow:     { slot: 'w', n: '苔蛾翅弓',   t: 'bow', atk: 6, crit: .05, dex: 30, cost: 2000, src: 'craft', need: { '苔蛾的翅膀': 6 } },
  hornbow:     { slot: 'w', n: '針兔角弓',   t: 'bow', atk: 14, crit: .07, dex: 55, cost: 24000, src: 'craft', need: { '針兔的角': 8 } },
  impbow:      { slot: 'w', n: '惡魔角弓',   t: 'bow', atk: 18, crit: .08, dex: 70, cost: 55000, src: 'craft', need: { '小惡魔的角': 8, '藍蝶的翅膀': 1 } },
  dragonbow:   { slot: 'w', n: '幼龍骨弓',   t: 'bow', atk: 22, crit: .09, dex: 90, cost: 120000, src: 'craft', need: { '幼龍的角': 1, '幼龍的鱗片': 2 } },
  golbow:      { slot: 'w', n: '巨人骨弓',   t: 'bow', atk: 34, crit: .1, dex: 120, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '戰鬥野豬的獠牙': 3 } },
  amphibow:    { slot: 'w', n: '雙頭蛇鱗弓', t: 'bow', atk: 58, crit: .11, dex: 180, cost: 2000000, b: 13, src: 'craft', need: { '雙頭水蛇的毒牙': 2, '雙頭水蛇的鱗': 4 } },
  fwyrmbow:    { slot: 'w', n: '赤炎龍翼弓', t: 'bow', atk: 118, crit: .13, dex: 260, cost: 5000000, b: 19, src: 'craft', need: { '赤炎龍的逆鱗': 2, '地獄犬的牙': 3 } },
  wyvernbow:   { slot: 'w', n: '飛龍翼弓',   t: 'bow', atk: 210, crit: .15, dex: 340, cost: 12000000, b: 24, src: 'craft', need: { '荒野飛龍的翼膜': 4, '黑角獸的角': 2 } },
  // 拳套（2026-12-09）：出手偏快，雙手；B1–18 掉落池不動
  leatherfist: { slot: 'w', n: '皮拳套', t: 'fist', atk: 5, spd: .05, cost: 3200, src: 'shop' },
  ironfist:    { slot: 'w', n: '鐵拳套', t: 'fist', atk: 9, spd: .04, crit: .03, cost: 13000, src: 'shop' },
  clawfist:    { slot: 'w', n: '獸牙拳套',   t: 'fist', atk: 7, spd: .06, cost: 2200, src: 'craft', need: { '狗頭人的爪子': 6 } },
  hornfist:    { slot: 'w', n: '針兔角拳套', t: 'fist', atk: 15, spd: .05, crit: .04, cost: 24000, src: 'craft', need: { '針兔的角': 8 } },
  impfist:     { slot: 'w', n: '惡魔角拳套', t: 'fist', atk: 20, spd: .05, crit: .05, cost: 55000, src: 'craft', need: { '小惡魔的角': 8, '半獸人的牙': 2 } },
  dragonfist:  { slot: 'w', n: '幼龍骨拳套', t: 'fist', atk: 24, spd: .06, crit: .06, cost: 120000, src: 'craft', need: { '幼龍的角': 1, '幼龍的鱗片': 2 } },
  golfist:     { slot: 'w', n: '巨人骨拳套', t: 'fist', atk: 38, spd: .05, crit: .07, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '熊獸的爪': 3 } },
  amphifist:   { slot: 'w', n: '雙頭蛇鱗拳套', t: 'fist', atk: 62, spd: .06, crit: .08, cost: 2000000, b: 13, src: 'craft', need: { '雙頭水蛇的毒牙': 2, '雙頭水蛇的鱗': 4 } },
  fwyrmfist:   { slot: 'w', n: '赤炎龍爪拳套', t: 'fist', atk: 125, spd: .06, crit: .1, cost: 5000000, b: 19, src: 'craft', need: { '赤炎龍的逆鱗': 2, '地獄犬的牙': 3 } },
  wyvernfist:  { slot: 'w', n: '飛龍翼拳套', t: 'fist', atk: 220, spd: .07, crit: .12, cost: 12000000, b: 24, src: 'craft', need: { '荒野飛龍的翼膜': 4, '黑角獸的角': 2 } },
  // 商店武器
  steeldagger: { slot: 'w', n: '鋼製短刀', t: 'dagger', atk: 5, spd: .08, crit: .06, cost: 2300, src: 'shop' },
  shortsword:  { slot: 'w', n: '短劍',     t: 'sword',  atk: 6, cost: 3800, src: 'shop' },
  broad:       { slot: 'w', n: '闊劍',     t: 'sword',  atk: 9, spd: -.04, cost: 7500, src: 'shop' },
  ironspear:   { slot: 'w', n: '長槍',     t: 'spear',  atk: 8, dex: 25, cost: 8000, src: 'shop' },
  axe:         { slot: 'w', n: '戰斧',     t: 'heavy',  atk: 15, spd: -.18, crit: .05, cost: 12000, src: 'shop' },
  long:        { slot: 'w', n: '長劍',     t: 'heavy',  atk: 12, spd: -.1, cost: 13000, src: 'shop' },
  // 訂做武器
  fangknife:   { slot: 'w', n: '哥布林牙短刀', t: 'dagger', atk: 7, spd: .08, crit: .08, cost: 1500, src: 'craft', need: { '哥布林的牙': 6 } },
  clawblade:   { slot: 'w', n: '狗爪短劍',     t: 'sword',  atk: 10, dex: 20, cost: 3000, src: 'craft', need: { '狗頭人的爪子': 5, '哥布林的牙': 4 } },
  scalespear:  { slot: 'w', n: '鱗紋槍',       t: 'spear',  atk: 12, dex: 45, cost: 5500, src: 'craft', need: { '蜥蜴的鱗片': 4, '狗頭人的爪子': 3 } },
  tailblade:   { slot: 'w', n: '蜥尾大劍',     t: 'heavy',  atk: 18, spd: -.08, cost: 6000, src: 'craft', need: { '洞窟蜥蜴的尾巴': 3, '蜥蜴的鱗片': 3 } },
  hornspear:   { slot: 'w', n: '針兔角槍',     t: 'spear',  atk: 16, dex: 60, cost: 24000, src: 'craft', need: { '針兔的角': 8 } },
  shadowknife: { slot: 'w', n: '戰影短刀',     t: 'dagger', atk: 12, spd: .1, crit: .1, cost: 20000, src: 'craft', need: { '戰爭陰影的指刃': 5 } },
  antsword:    { slot: 'w', n: '蟻殼劍',       t: 'sword',  atk: 15, dex: 20, cost: 26000, src: 'craft', need: { '殺人蟻的甲殼': 6 } },
  armorhammer: { slot: 'w', n: '硬甲戰鎚',     t: 'heavy',  atk: 26, spd: -.1, cost: 30000, src: 'craft', need: { '硬甲獸的甲片': 6 } },
  orcblade:    { slot: 'w', n: '半獸人大刀',   t: 'heavy',  atk: 32, spd: -.12, crit: .04, cost: 60000, src: 'craft', need: { '半獸人的牙': 4, '半獸人的皮': 4 } },
  impspear:    { slot: 'w', n: '惡魔角槍',     t: 'spear',  atk: 20, dex: 80, cost: 55000, src: 'craft', need: { '小惡魔的角': 8, '半獸人的牙': 2 } },
  silversword: { slot: 'w', n: '銀鬃劍',       t: 'sword',  atk: 21, dex: 30, crit: .04, cost: 70000, src: 'craft', need: { '銀背猩猩的毛': 2, '小惡魔的角': 4 } },
  dragonknife: { slot: 'w', n: '幼龍牙短刀',   t: 'dagger', atk: 18, spd: .12, crit: .12, cost: 120000, src: 'craft', need: { '幼龍的角': 1, '幼龍的鱗片': 2 } },
  // B16–17 與歌利亞的素材（組隊模組）
  ligerknife:  { slot: 'w', n: '獠牙虎短刀',   t: 'dagger', atk: 24, spd: .12, crit: .12, cost: 150000, src: 'craft', need: { '獠牙虎的牙': 6 } },
  mantisblade: { slot: 'w', n: '晶鐮劍',       t: 'sword',  atk: 28, dex: 40, crit: .06, cost: 160000, src: 'craft', need: { '水晶螳螂的鐮刀': 4, '蜥蜴人的鱗皮': 2 } },
  bearaxe:     { slot: 'w', n: '熊爪戰斧',     t: 'heavy',  atk: 42, spd: -.12, crit: .05, cost: 160000, src: 'craft', need: { '熊獸的爪': 3, '熊獸的毛皮': 3 } },
  boarspear:   { slot: 'w', n: '野豬牙槍',     t: 'spear',  atk: 27, dex: 100, cost: 150000, src: 'craft', need: { '戰鬥野豬的獠牙': 6 } },
  golknife:    { slot: 'w', n: '巨人牙短刀',   t: 'dagger', atk: 32, spd: .14, crit: .14, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '獠牙虎的牙': 4 } },
  golsword:    { slot: 'w', n: '巨人骨劍',     t: 'sword',  atk: 37, dex: 50, crit: .08, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '水晶螳螂的鐮刀': 3 } },
  golhammer:   { slot: 'w', n: '巨人牙大劍',   t: 'heavy',  atk: 56, spd: -.1, crit: .06, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '熊獸的爪': 2 } },
  golspear:    { slot: 'w', n: '巨人牙槍',     t: 'spear',  atk: 36, dex: 130, cost: 380000, src: 'craft', need: { '歌利亞的牙': 1, '戰鬥野豬的獠牙': 4 } },
  // 深層訂做武器（2026-12-07 使用者：新樓層要有新武器）：攻擊照「素材實際掉落那層」的掉落正品×武器種類的比例（重武器 ≈ 1、劍 .64、槍 .62、短刀 .55，和巨人牙系列一樣），b 照那層給
  crabknife:   { slot: 'w', n: '鐵螯短刀',     t: 'dagger', atk: 51, spd: .15, crit: .15, cost: 800000, b: 12, src: 'craft', need: { '鐵甲蟹的螯': 6, '人魚戰士的鱗': 2 } },
  mermsword:   { slot: 'w', n: '人魚鱗劍',     t: 'sword',  atk: 60, dex: 70, crit: .09, cost: 800000, b: 12, src: 'craft', need: { '人魚戰士的鱗': 6, '激流水蛇的皮': 2 } },
  salamblade:  { slot: 'w', n: '火蜥蜴大劍',   t: 'heavy',  atk: 97, crit: .07, cost: 800000, b: 13, src: 'craft', need: { '火蜥蜴的鱗': 5, '黑曜石': 3 } },
  serpspear:   { slot: 'w', n: '激流蛇槍',     t: 'spear',  atk: 58, dex: 170, cost: 800000, b: 12, src: 'craft', need: { '激流水蛇的皮': 4, '鐵甲蟹的螯': 3 } },
  cwolfknife:  { slot: 'w', n: '晶狼牙短刀',   t: 'dagger', atk: 69, spd: .16, crit: .16, cost: 2000000, b: 15, src: 'craft', need: { '晶狼的牙': 6, '晶蠍的尾針': 2 } },
  bonekingsw:  { slot: 'w', n: '骸骨王之劍',   t: 'sword',  atk: 95, dex: 95, crit: .1, cost: 2000000, b: 16, src: 'craft', need: { '骸骨王的王冠': 1, '亡者的骨片': 6 } },
  ghoulaxe:    { slot: 'w', n: '屍鬼爪戰斧',   t: 'heavy',  atk: 145, crit: .08, cost: 2000000, b: 16, src: 'craft', need: { '屍食鬼的爪': 6, '亡者的骨片': 3 } },
  amphispear:  { slot: 'w', n: '雙頭蛇毒槍',   t: 'spear',  atk: 65, dex: 220, cost: 2000000, b: 13, src: 'craft', need: { '雙頭水蛇的毒牙': 2, '雙頭水蛇的鱗': 4 } },
  hellknife:   { slot: 'w', n: '地獄犬牙短刀', t: 'dagger', atk: 97, spd: .17, crit: .17, cost: 5000000, b: 18, src: 'craft', need: { '地獄犬的牙': 6, '火鳥的羽毛': 2 } },
  iwyrmsword:  { slot: 'w', n: '冰晶蛇鱗劍',   t: 'sword',  atk: 163, dex: 130, crit: .11, cost: 5000000, b: 21, src: 'craft', need: { '冰晶蛇的鱗': 6, '冰霧女妖的面紗': 1 } },
  udaeusblade: { slot: 'w', n: '黑骸骨大劍',   t: 'heavy',  atk: 181, crit: .09, cost: 5000000, b: 18, src: 'craft', need: { '黑骸骨巨人的黑劍': 1, '黑骸骨巨人的骨': 4 } },
  fwyrmspear:  { slot: 'w', n: '赤炎龍逆鱗槍', t: 'spear',  atk: 126, dex: 290, cost: 5000000, b: 19, src: 'craft', need: { '赤炎龍的逆鱗': 2, '地獄犬的牙': 3 } },
  stalkblade:  { slot: 'w', n: '潛伏者的影刃', t: 'dagger', atk: 156, spd: .18, crit: .18, cost: 12000000, b: 22, src: 'craft', need: { '潛伏者的短刀': 4, '影獸的爪': 4 } },
  fomorsword:  { slot: 'w', n: '弗摩爾角劍',   t: 'sword',  atk: 230, dex: 170, crit: .12, cost: 12000000, b: 24, src: 'craft', need: { '弗摩爾的角': 4, '荒野巨蜥的鱗': 4 } },
  behemhammer: { slot: 'w', n: '古代巨獸骨鎚', t: 'heavy',  atk: 348, crit: .1, cost: 12000000, b: 24, src: 'craft', need: { '古代巨獸的骨': 3, '獨眼巨魔的角': 1 } },
  wyvernspear: { slot: 'w', n: '飛龍翼槍',     t: 'spear',  atk: 227, dex: 380, cost: 12000000, b: 24, src: 'craft', need: { '荒野飛龍的翼膜': 4, '黑角獸的角': 2 } },
  // 無圖地帶訂做（B51+）：帶數接在 B50 後面
  echoknife:   { slot: 'w', n: '殘響短刀',     t: 'dagger', atk: 210, spd: .19, crit: .19, cost: 28000000, b: 26, src: 'craft', need: { '回聲影的殘片': 6, '裂鏡人的鏡片': 3 } },
  glasssword:  { slot: 'w', n: '裂鏡長劍',     t: 'sword',  atk: 310, dex: 200, crit: .13, cost: 28000000, b: 26, src: 'craft', need: { '裂鏡人的鏡片': 5, '迴響之主的核': 1 } },
  hollowaxe:   { slot: 'w', n: '空洞戰斧',     t: 'heavy',  atk: 470, crit: .11, cost: 28000000, b: 26, src: 'craft', need: { '空洞兵的空殼': 5, '迴響之主的核': 1 } },
  riftspear:   { slot: 'w', n: '裂縫刺槍',     t: 'spear',  atk: 305, dex: 420, cost: 32000000, b: 28, src: 'craft', need: { '裂縫蟲的甲殼': 5, '紫晶巨像的核': 2 } },
  voidstaff:   { slot: 'w', n: '深淵瞳杖',     t: 'staff',  atk: 220, mag: .9, mp: .4, cost: 36000000, b: 29, src: 'craft', need: { '深淵之瞳的虹膜': 1, '裂縫術士的杖尖': 4 } },
  // 防具
  none:      { slot: 'a', n: '布衣',       def: 0, cost: 0, src: 'start' },
  coat:      { slot: 'a', n: '冒險者外套', def: 1, dex: 5, cost: 400, src: 'shop' },
  leather:   { slot: 'a', n: '皮甲',       def: 3, cost: 1200, src: 'shop' },
  light:     { slot: 'a', n: '輕鎧',       def: 6, spd: -.04, dex: -5, cost: 9500, src: 'shop' },
  plate:     { slot: 'a', n: '鐵板甲',     def: 11, spd: -.18, dex: -40, cost: 16300, src: 'shop' },
  furcoat:   { slot: 'a', n: '毛皮外套',   def: 4, dex: 5, cost: 1800, src: 'craft', need: { '狗頭人的毛皮': 4 } },
  scalemail: { slot: 'a', n: '鱗甲',       def: 9, spd: -.08, dex: -15, cost: 6300, src: 'craft', need: { '蜥蜴的鱗片': 6, '狗頭人的毛皮': 2 } },
  antmail:   { slot: 'a', n: '蟻殼甲',     def: 12, spd: -.05, cost: 30000, src: 'craft', need: { '殺人蟻的甲殼': 8 } },
  armormail: { slot: 'a', n: '硬甲鎧',     def: 16, spd: -.12, dex: -20, cost: 45000, src: 'craft', need: { '硬甲獸的甲片': 8 } },
  silvercoat:{ slot: 'a', n: '銀背皮甲',   def: 14, dex: 10, hpP: .08, cost: 80000, src: 'craft', need: { '銀背猩猩的毛': 3, '半獸人的皮': 3 } },
  bearcoat:  { slot: 'a', n: '熊獸皮甲',   def: 19, dex: 10, hpP: .1, cost: 140000, src: 'craft', need: { '熊獸的毛皮': 5, '蜥蜴人戰士的骨盾': 1 } },
  golmail:   { slot: 'a', n: '巨人皮鎧',   def: 26, hpP: .14, cost: 360000, src: 'craft', need: { '歌利亞的皮': 2, '熊獸的毛皮': 3 } },
  // 飾品（兩格）
  charm:      { slot: 'x', n: '旅人的護身符', travel: .25, cost: 4000, src: 'shop' },
  whistle:    { slot: 'x', n: '獵人的哨子',   lure: .15, cost: 12000, src: 'shop' },
  fangneck:   { slot: 'x', n: '牙項鍊',       kheal: .03, cost: 1200, src: 'craft', need: { '哥布林的牙': 8 } },
  clawring:   { slot: 'x', n: '狗爪手環',     ev: .03, cost: 2000, src: 'craft', need: { '狗頭人的爪子': 6 } },
  mossdrop:   { slot: 'x', n: '苔光墜飾',     regen: .004, cost: 2500, src: 'craft', need: { '苔蛾的鱗粉': 5, '苔蛾的翅膀': 2 } },
  tailcharm:  { slot: 'x', n: '蜥尾護符',     regen: .007, cost: 3000, src: 'craft', need: { '洞窟蜥蜴的尾巴': 2 } },
  antguard:   { slot: 'x', n: '蟻殼護腕',     defP: .06, cost: 40000, src: 'craft', need: { '殺人蟻的甲殼': 6 } },
  papiliodrop:{ slot: 'x', n: '藍蝶鱗墜',     val: .1, cost: 50000, src: 'craft', need: { '藍蝶的翅膀': 2 } },
  shadowring: { slot: 'x', n: '戰影指環',     crit: .05, cost: 90000, src: 'craft', need: { '戰爭陰影的指刃': 5 } },
  silverbelt: { slot: 'x', n: '銀背腰帶',     hpP: .1, cost: 120000, src: 'craft', need: { '銀背猩猩的毛': 1, '半獸人的皮': 2 } },
  batcloak:   { slot: 'x', n: '蝙蝠翼斗篷',   ev: .05, cost: 150000, src: 'craft', need: { '壞蝙蝠的翼膜': 6 } },
};
// 舊表 → 新的九格裝備（SAO 式）：商店和訂做的都是「正品」，飾品分到項鍊／耳環／戒指等欄位
const OLD_SLOT = { charm: 'ear', whistle: 'neck', fangneck: 'neck', clawring: 'ring', mossdrop: 'neck', tailcharm: 'ear', antguard: 'hands', papiliodrop: 'ear', shadowring: 'ring', silverbelt: 'neck', batcloak: 'armor' };
const KEYMAP = { atk: 'atk', def: 'def', spd: 'speedPct', dex: 'dex', crit: 'crit', hpP: 'hpPct', defP: 'defPct', ev: 'evade', regen: 'regenPct', kheal: 'killHeal', travel: 'travel', lure: 'lure', val: 'val', mag: 'magPct', mp: 'mpPct' };
const bandOfCost = (c) => c < 3000 ? 1 : c < 8000 ? 2 : c < 20000 ? 3 : c < 40000 ? 4 : c < 80000 ? 5 : 6;
for (const [k, g] of Object.entries(GEAR)) {
  const fixed = {};
  for (const [a, b] of Object.entries(KEYMAP)) if (g[a] > 0) fixed[b] = a === 'kheal' ? Math.round(g[a] * 100) : g[a];
  GEAR[k] = { k, slot: g.slot === 'w' ? 'weapon' : g.slot === 'a' ? 'armor' : OLD_SLOT[k], sub: g.t || '', n: g.n, fixed, cost: g.cost, src: g.src, need: g.need || null, b: g.b || bandOfCost(g.cost) };
}
// 新欄位的商店基本款
Object.assign(GEAR, {
  buckler:    { slot: 'shield', n: '木製圓盾', fixed: { def: 1, block: .05 }, cost: 400, src: 'shop' },
  ironshield: { slot: 'shield', n: '鐵盾',     fixed: { def: 3, block: .07 }, cost: 7000, src: 'shop' },
  leathercap: { slot: 'head',   n: '皮帽',     fixed: { def: .6, hp: 4 }, cost: 300, src: 'shop' },
  ironhelm:   { slot: 'head',   n: '鐵盔',     fixed: { def: 2, hp: 12 }, cost: 6000, src: 'shop' },
  gloves:     { slot: 'hands',  n: '皮手套',   fixed: { atk: 1 }, cost: 300, src: 'shop' },
  gauntlet:   { slot: 'hands',  n: '鐵護手',   fixed: { atk: 2, def: 1 }, cost: 6000, src: 'shop' },
  boots:      { slot: 'feet',   n: '皮靴',     fixed: { def: .4, speedPct: .02 }, cost: 300, src: 'shop' },
  ironboots:  { slot: 'feet',   n: '鐵靴',     fixed: { def: 1.5, speedPct: .02 }, cost: 6000, src: 'shop' },
});
// 深層訂做的防具、盾、飾品（2026-12-07）：照素材掉落那層的掉落正品再高 20–25%（和巨人皮鎧一樣），沒有負屬性
Object.assign(GEAR, {
  crabmail:    { slot: 'armor',  n: '鐵甲蟹殼鎧',   fixed: { def: 39, hpPct: .15 },  cost: 600000,   b: 12, src: 'craft', need: { '鐵甲蟹的螯': 4, '金甲蟲王的鞘翅': 2 } },
  tortmail:    { slot: 'armor',  n: '寶石龜甲鎧',   fixed: { def: 56, hpPct: .16 },  cost: 1600000,  b: 15, src: 'craft', need: { '寶石龜的甲': 4, '魔像的晶核': 2 } },
  yetimail:    { slot: 'armor',  n: '冰原巨猿毛皮鎧', fixed: { def: 102, hpPct: .17 }, cost: 4000000,  b: 20, src: 'craft', need: { '冰原巨猿的毛': 6, '霜狼的毛皮': 3 } },
  wlizmail:    { slot: 'armor',  n: '荒野巨蜥鱗鎧', fixed: { def: 159, hpPct: .18 }, cost: 10000000, b: 24, src: 'craft', need: { '荒野巨蜥的鱗': 6, '古代巨獸的骨': 1 } },
  pearlshield: { slot: 'shield', n: '真珠貝盾',     fixed: { def: 28, block: .14 },  cost: 600000,   b: 12, src: 'craft', need: { '巨蒼真珠': 2, '鐵甲蟹的螯': 3 } },
  boneshield:  { slot: 'shield', n: '骸骨大盾',     fixed: { def: 43, block: .16 },  cost: 1600000,  b: 16, src: 'craft', need: { '亡者的骨片': 6, '石像鬼的翼石': 2 } },
  lavashield:  { slot: 'shield', n: '熔岩魔像盾',   fixed: { def: 54, block: .17 },  cost: 4000000,  b: 18, src: 'craft', need: { '熔岩魔像的核': 2, '熔岩蛞蝓的黏液': 4 } },
  hornshield:  { slot: 'shield', n: '黑角獸角盾',   fixed: { def: 107, block: .18 },  cost: 10000000, b: 24, src: 'craft', need: { '黑角獸的角': 3, '弗摩爾的角': 2 } },
  mermring:    { slot: 'ring',   n: '人魚鱗戒',     fixed: { evade: .06 },          cost: 600000,   b: 12, src: 'craft', need: { '人魚戰士的鱗': 4, '浮游水母的傘膜': 2 } },
  bonecharm:   { slot: 'neck',   n: '骸骨王的護符', fixed: { hpPct: .14 },          cost: 1600000,  b: 16, src: 'craft', need: { '骸骨王的王冠': 1, '亡靈的骨杖': 1 } },
  birdear:     { slot: 'ear',    n: '火鳥羽耳飾',   fixed: { regenPct: .012 },      cost: 4000000,  b: 18, src: 'craft', need: { '火鳥的羽毛': 4, '白焰的燈芯': 2 } },
  balorring:   { slot: 'ring',   n: '獨眼巨魔之眼', fixed: { crit: .09 },           cost: 10000000, b: 24, src: 'craft', need: { '獨眼巨魔的眼': 1, '夜蛾的鱗粉': 4 } },
  echomail:    { slot: 'armor',  n: '殘響鏡甲',     fixed: { def: 210, hpPct: .19 }, cost: 26000000, b: 26, src: 'craft', need: { '裂鏡人的鏡片': 6, '空洞兵的空殼': 3 } },
  cryoshield:  { slot: 'shield', n: '紫晶裂盾',     fixed: { def: 140, block: .19 }, cost: 30000000, b: 28, src: 'craft', need: { '紫晶巨像的核': 3, '地核守護者的碎片': 1 } },
  voidring:    { slot: 'ring',   n: '深淵虹膜戒',   fixed: { crit: .11, magPct: .08 }, cost: 36000000, b: 29, src: 'craft', need: { '深淵之瞳的虹膜': 1, '虛空蝠的翼膜': 4 } },
  // 無圖地帶補齊（12-10）：B51–55 回聲迷宮（帶 26）、B56–60 紫晶裂縫（帶 28–29），每種武器都有
  echospear:    { slot: 'weapon', sub: 'spear', n: '迴廊刺槍', fixed: { atk: 301, dex: 347 }, cost: 28000000, b: 26, src: 'craft', need: { '空洞兵的空殼': 4, '回聲影的殘片': 3 } },
  echobow:      { slot: 'weapon', sub: 'bow', n: '低語長弓', fixed: { atk: 282, crit: 0.15, dex: 411 }, cost: 28000000, b: 26, src: 'craft', need: { '低語者的聲囊': 5, '回聲影的殘片': 3 } },
  echofist:     { slot: 'weapon', sub: 'fist', n: '空殼拳套', fixed: { atk: 296, speedPct: 0.07, crit: 0.12 }, cost: 28000000, b: 26, src: 'craft', need: { '空洞兵的空殼': 5, '低語者的聲囊': 2 } },
  whisperstaff: { slot: 'weapon', sub: 'staff', n: '低語井的杖', fixed: { atk: 249, magPct: 0.84, mpPct: 0.38 }, cost: 31000000, b: 27, src: 'craft', need: { '低語者的聲囊': 5, '迴響之主的核': 1 } },
  glassshield:  { slot: 'shield', n: '鏡廊大盾', fixed: { def: 120, block: 0.178 }, cost: 28000000, b: 26, src: 'craft', need: { '裂鏡人的鏡片': 5, '空洞兵的空殼': 2 } },
  whisperneck:  { slot: 'neck', n: '低語封喉墜', fixed: { hpPct: 0.12, atkPct: 0.06 }, cost: 28000000, b: 26, src: 'craft', need: { '低語者的聲囊': 4, '迴響之主的核': 1 } },
  riftknife:    { slot: 'weapon', sub: 'dagger', n: '虛空蝠牙短刀', fixed: { atk: 280, speedPct: 0.19, crit: 0.19 }, cost: 35000000, b: 28, src: 'craft', need: { '虛空蝠的翼膜': 5, '裂縫蟲的甲殼': 3 } },
  cryosword:    { slot: 'weapon', sub: 'sword', n: '紫晶長劍', fixed: { atk: 410, dex: 251, crit: 0.13 }, cost: 35000000, b: 28, src: 'craft', need: { '紫晶巨像的核': 3, '裂縫術士的杖尖': 3 } },
  coreaxe:      { slot: 'weapon', sub: 'heavy', n: '地核巨斧', fixed: { atk: 715, crit: 0.11 }, cost: 39000000, b: 29, src: 'craft', need: { '地核守護者的碎片': 1, '紫晶巨像的核': 4 } },
  voidbow:      { slot: 'weapon', sub: 'bow', n: '虛空翼弓', fixed: { atk: 429, crit: 0.15, dex: 548 }, cost: 39000000, b: 29, src: 'craft', need: { '虛空蝠的翼膜': 5, '深淵之瞳的外殼': 1 } },
  riftfist:     { slot: 'weapon', sub: 'fist', n: '裂縫蟲殼拳套', fixed: { atk: 392, speedPct: 0.07, crit: 0.12 }, cost: 35000000, b: 28, src: 'craft', need: { '裂縫蟲的甲殼': 5, '地核守護者的碎片': 1 } },
  riftmail:     { slot: 'armor',  n: '紫晶殼鎧', fixed: { def: 319, hpPct: 0.205 }, cost: 39000000, b: 29, src: 'craft', need: { '紫晶巨像的核': 4, '深淵之瞳的外殼': 1 } },
  // 沉鐘古城 B61–65（帶 30–32）
  bellknife:    { slot: 'weapon', sub: 'dagger', n: '鏽鈴短刀', fixed: { atk: 425, speedPct: 0.215, crit: 0.215 }, cost: 49000000, b: 31, src: 'craft', need: { '溺城亡者的鏽鈴': 6, '鐘樓鴉的黑羽': 3 } },
  bellsword:    { slot: 'weapon', sub: 'sword', n: '沉城騎士劍', fixed: { atk: 624, dex: 352, crit: 0.155 }, cost: 49000000, b: 31, src: 'craft', need: { '石棺衛士的棺板': 4, '溺城亡者的鏽鈴': 4 } },
  sarcoaxe:     { slot: 'weapon', sub: 'heavy', n: '棺板巨斧', fixed: { atk: 945, crit: 0.135 }, cost: 49000000, b: 31, src: 'craft', need: { '石棺衛士的棺板': 5, '沉鐘的鐘舌': 1 } },
  tidespear:    { slot: 'weapon', sub: 'spear', n: '退潮之槍', fixed: { atk: 605, dex: 559 }, cost: 49000000, b: 31, src: 'craft', need: { '溺城亡者的鏽鈴': 5, '石棺衛士的棺板': 3 } },
  crowbow:      { slot: 'weapon', sub: 'bow', n: '鐘樓鴉羽弓', fixed: { atk: 567, crit: 0.175, dex: 663 }, cost: 49000000, b: 31, src: 'craft', need: { '鐘樓鴉的黑羽': 6, '沉城祭司的聖印': 2 } },
  sarcofist:    { slot: 'weapon', sub: 'fist', n: '棺釘拳套', fixed: { atk: 596, speedPct: 0.085, crit: 0.145 }, cost: 49000000, b: 31, src: 'craft', need: { '石棺衛士的棺板': 4, '鐘樓鴉的黑羽': 3 } },
  sealstaff:    { slot: 'weapon', sub: 'staff', n: '沉城聖印杖', fixed: { atk: 500, magPct: 0.99, mpPct: 0.43 }, cost: 55000000, b: 32, src: 'craft', need: { '沉城祭司的聖印': 5, '沉鐘的鐘舌': 1 } },
  sarcomail:    { slot: 'armor',  n: '棺板重鎧', fixed: { def: 422, hpPct: 0.215 }, cost: 49000000, b: 31, src: 'craft', need: { '石棺衛士的棺板': 6, '溺城亡者的鏽鈴': 3 } },
  bellshield:   { slot: 'shield', n: '大鐘盾', fixed: { def: 190, block: 0.214 }, cost: 55000000, b: 32, src: 'craft', need: { '沉鐘的鐘舌': 1, '石棺衛士的棺板': 4 } },
  crowear:      { slot: 'ear', n: '黑羽耳墜', fixed: { speedPct: 0.06, crit: 0.06 }, cost: 49000000, b: 31, src: 'craft', need: { '鐘樓鴉的黑羽': 5, '沉城祭司的聖印': 1 } },
  // 墜星之淵 B66–70（帶 32–34）；最頂的幾件要 B70 墜星龍的素材
  starknife:    { slot: 'weapon', sub: 'dagger', n: '星砂短刀', fixed: { atk: 563, speedPct: 0.225, crit: 0.225 }, cost: 62000000, b: 33, src: 'craft', need: { '星屑獸的星砂': 6, '熔星蛇的焰鱗': 3 } },
  meteorsword:  { slot: 'weapon', sub: 'sword', n: '隕鐵長劍', fixed: { atk: 825, dex: 442, crit: 0.165 }, cost: 62000000, b: 33, src: 'craft', need: { '隕鐵巨人的鐵心': 3, '觀星者的星盤': 2 } },
  meteorhammer: { slot: 'weapon', sub: 'heavy', n: '隕鐵巨鎚', fixed: { atk: 1250, crit: 0.145 }, cost: 62000000, b: 33, src: 'craft', need: { '隕鐵巨人的鐵心': 4, '隕核的碎片': 1 } },
  starspear:    { slot: 'weapon', sub: 'spear', n: '熔星蛇槍', fixed: { atk: 800, dex: 676 }, cost: 62000000, b: 33, src: 'craft', need: { '熔星蛇的焰鱗': 5, '隕鐵巨人的鐵心': 2 } },
  starbow:      { slot: 'weapon', sub: 'bow', n: '流星弓', fixed: { atk: 750, crit: 0.185, dex: 802 }, cost: 62000000, b: 33, src: 'craft', need: { '星屑獸的星砂': 5, '觀星者的星盤': 2 } },
  meteorfist:   { slot: 'weapon', sub: 'fist', n: '隕鐵拳套', fixed: { atk: 788, speedPct: 0.091, crit: 0.155 }, cost: 62000000, b: 33, src: 'craft', need: { '隕鐵巨人的鐵心': 3, '熔星蛇的焰鱗': 3 } },
  gazerstaff:   { slot: 'weapon', sub: 'staff', n: '觀星杖', fixed: { atk: 575, magPct: 1.02, mpPct: 0.44 }, cost: 62000000, b: 33, src: 'craft', need: { '觀星者的星盤': 5, '隕核的碎片': 1 } },
  meteormail:   { slot: 'armor',  n: '隕鐵鎧', fixed: { def: 559, hpPct: 0.225 }, cost: 62000000, b: 33, src: 'craft', need: { '隕鐵巨人的鐵心': 5, '星屑獸的星砂': 3 } },
  starshield:   { slot: 'shield', n: '隕核盾', fixed: { def: 206, block: 0.22 }, cost: 62000000, b: 33, src: 'craft', need: { '隕核的碎片': 1, '隕鐵巨人的鐵心': 4 } },
  starring:     { slot: 'ring', n: '星核指環', fixed: { atkPct: 0.1, critDmg: 0.25 }, cost: 62000000, b: 33, src: 'craft', need: { '隕核的碎片': 1, '觀星者的星盤': 3 } },
  fallblade:    { slot: 'weapon', sub: 'heavy', n: '墜星龍牙大劍', fixed: { atk: 1438, crit: 0.15 }, cost: 69000000, b: 34, src: 'craft', need: { '墜星龍的逆鱗': 2, '隕鐵巨人的鐵心': 3 } },
  fallstaff:    { slot: 'weapon', sub: 'staff', n: '墜星龍心杖', fixed: { atk: 661, magPct: 1.05, mpPct: 0.45 }, cost: 69000000, b: 34, src: 'craft', need: { '墜星龍的星核': 1, '觀星者的星盤': 3 } },
  fallmail:     { slot: 'armor',  n: '墜星龍鱗鎧', fixed: { def: 642, hpPct: 0.23 }, cost: 69000000, b: 34, src: 'craft', need: { '墜星龍的逆鱗': 2, '熔星蛇的焰鱗': 4 } },
  // 職業專屬副手（法師配魔導書、弓手配魔石箭袋；中層起可於工坊打造）
  tome_mid:     { slot: 'shield', sub: 'tome',   n: '學徒魔導書', fixed: { def: 6, magPct: 0.14, mpPct: 0.14, mpRegen: 0.006 }, cost: 18000, b: 7, src: 'craft', need: { '曼陀羅草的根': 3, '暗黑菌菇的孢子': 4 } },
  quiv_mid:     { slot: 'shield', sub: 'quiver', n: '疾風箭袋',   fixed: { def: 5, crit: 0.05, critDmg: 0.22, armorPen: 0.10 }, cost: 18000, b: 7, src: 'craft', need: { '槍蜻蜓的翅膀': 4, '獠牙虎的牙': 3 } },
  tome_deep:    { slot: 'shield', sub: 'tome',   n: '水晶秘典',   fixed: { def: 22, magPct: 0.24, mpPct: 0.22, mpRegen: 0.009 }, cost: 480000, b: 14, src: 'craft', need: { '魔像的晶核': 3, '水妖鳥的羽毛': 4 } },
  quiv_deep:    { slot: 'shield', sub: 'quiver', n: '晶狼骨箭袋', fixed: { def: 18, crit: 0.07, critDmg: 0.34, armorPen: 0.16 }, cost: 480000, b: 14, src: 'craft', need: { '晶狼的牙': 4, '白宮巨人的角': 2 } },
  tome_abyss:   { slot: 'shield', sub: 'tome',   n: '虛空星界書', fixed: { def: 58, magPct: 0.34, mpPct: 0.30, mpRegen: 0.011 }, cost: 28000000, b: 26, src: 'craft', need: { '低語者的聲囊': 4, '裂縫術士的杖尖': 3 } },
  quiv_abyss:   { slot: 'shield', sub: 'quiver', n: '裂鏡魔石箭袋', fixed: { def: 48, crit: 0.09, critDmg: 0.44, armorPen: 0.22 }, cost: 28000000, b: 26, src: 'craft', need: { '虛空蝠的翼膜': 5, '裂鏡人的鏡片': 4 } },
  tome_star:    { slot: 'shield', sub: 'tome',   n: '觀星者原典', fixed: { def: 96, magPct: 0.42, mpPct: 0.36, mpRegen: 0.012 }, cost: 62000000, b: 33, src: 'craft', need: { '觀星者的星盤': 4, '隕核的碎片': 1 } },
  quiv_star:    { slot: 'shield', sub: 'quiver', n: '流星魔石箭袋', fixed: { def: 80, crit: 0.11, critDmg: 0.54, armorPen: 0.26 }, cost: 62000000, b: 33, src: 'craft', need: { '星屑獸的星砂': 5, '熔星蛇的焰鱗': 3 } },
});
for (const [k, g] of Object.entries(GEAR)) { g.k = k; g.sub = g.sub || ''; g.b = g.b || bandOfCost(g.cost); g.need = g.need || null; }
// 移動：每層要走幾秒（回地面、下樓都要走）。2026-12-09：15→8→2（掛機少等）
const TRAVEL_PER_FLOOR = 2;

const POTION = { n: "回復藥水", cost: 40, flat: 12, pct: .22 }; // 原本 30＋35%：一瓶回三分之二條，太強（2026-12-06）
// 魔石與素材的價格倍率：掛機打得到的怪比動作版多，單價要壓低（用 sim.js 對照動作版的每小時收入 incH）
const VAL_K = .35;
// 上層前幾層魔石加價：B1 ×3，每層少 0.4，B6 以後 ×1（新手才買得起藥和第一批裝備）
const earlyK = (f) => Math.max(1, 3 - .4 * (f - 1));

// 能力值等級（顯示用）
const RANKS = ['I', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'];
const rankOf = (v) => RANKS[Math.min(9, Math.floor(Math.max(0, v) / 100))];
const STATN = { str: '力量', end: '耐久', dex: '靈巧', agi: '敏捷', mag: '魔力' };

// ---------------- 怪物的戰鬥強度（2026-12-06 重做）----------------
// 照「剛到這層時玩家該有的戰力」對齊（sim --arrive 1 量的：每深一層玩家輸出約 ×1.3、HP 約 ×1.22、防禦約 +2.6）。
// 目標：剛到新樓層時，一隻普通怪要打 5 秒多，每下打掉你大約 9% HP（要喝藥、要調戰術）；在這層練一陣子就會變輕鬆。
// 每層的倍率 = 目標 ÷ 這層普通怪的平均基礎值（不同怪之間的強弱照舊）。魔石價值還是照 floorK。
// B19 以後（DEEP_PLAN.md）：接在 B18 後面，每層 HP ×1.08、攻擊 ×1.06（初值，各段再用 scratchpad/deep 校準），進入新的一段（B25、B37、B49、B51）再跳一階
// 深層的怪出手比較快（2026-12-07）：B19 起每層 +3%，B1–18 不變。
// 2026-03-10：B31 起再疊一層加速度（速度封頂角色仍會被群攻追到手）——B1–30 的 SPD 倍率與舊版相同。
// 2026-03-10 再校：B48 起第三段加速度，避免 B47→B60 出手節奏貼平。
const MON_SPD_K = (f) => {
  if (f <= 18) return 1;
  let k = 1 + .03 * (f - 18);
  if (f > 30) k *= 1 + .025 * (f - 30);
  if (f > 47) k *= 1 + .015 * (f - 47);
  return k;
};
// 怪物普攻／蓄力拆成幾段（硬殼以「一整下」共用額度封頂，多段總傷仍高於單下、可磨穿）
// 淺層幾乎不拆；B30+／高敏／swarm／精英較容易連擊；樓層主跟同層精英一樣拆（連擊磨硬殼）。
function monHitSegs(m, f, rel) {
  f = Math.max(1, f | 0);
  if (!m) return 1;
  // 黑角：大刀連斬（12-10 使用者：加強連擊）。普攻 2 段（B20+ 3 段），蓄力劈 3 段（B30+ 4 段）
  if (m.rival) return rel ? (f >= 30 ? 4 : 3) : (f >= 20 ? 3 : 2);
  if (m.ext || m.boss) {
    // 樓層主：至少不輸同層精英；深層四連，讓硬殼／hitCap 真的要靠連擊磨
    if (f >= 40) return 4;
    if (f >= 27) return 3;
    if (f >= 17) return 2;
    return 2;
  }
  if (m.rare && !m.elite && !m.named) return 1;
  const tags = m.tags || (MON[m.k] && MON[m.k].tags) || [];
  const spd = m.spd || 0;
  const swarm = tags.includes('swarm');
  const fast = spd >= 85 || swarm;
  const elite = !!(m.elite || m.named);
  let n = 1;
  if (f >= 50) n = 3;
  else if (f >= 40) n = 3;
  else if (f >= 30) n = 2;
  else if (f >= 20) n = fast ? 2 : 1;
  else if (fast && spd >= 90) n = 2; // 淺層：只有超快才兩連
  if (f >= 30 && fast) n = Math.max(n, 3);
  if (f >= 45 && (fast || elite)) n = Math.max(n, 4);
  if (elite && f >= 20) n = Math.max(n, f >= 30 ? 3 : 2);
  if (tags.includes('berserk') && f >= 30) n = Math.max(n, 2);
  return Math.min(4, n);
}
// 同層普通怪的目標強度（對齊 monK 的 mid／deep 倍率）；樓層主以此為底再加碼
function trashTarget(f) {
  f = Math.max(1, f | 0);
  const deep = { 16: [2.2, 1.2], 17: [2.8, 1.35], 18: [3.5, 1.5] }[f] || (f >= 19 ? [3.5 * .55, 1.5] : [1, 1]);
  const mid = f >= 13 ? 1.08 : 1;
  const rh = [.45, .62, .82][f - 1] || 1, ra = [.6, .75, .9][f - 1] || 1;
  return { hp: MON_HP(f) * rh * mid * deep[1], atk: MON_ATK(f) * ra * deep[0] };
}
// 樓層主數值：血／攻跟同層小怪曲線走，單下攻至少約 3× 小怪，血量維持 raid 壓倒性（以前深層王攻／血被小怪反超）
function lordStats(f) {
  f = Math.max(1, f | 0);
  const t = trashTarget(f);
  const hpK = f <= 17 ? 100 : f <= 27 ? 95 : f <= 37 ? 135 : f <= 49 ? 145 : f <= 60 ? 55 : 42;
  const atkK = 3.25;
  return {
    hp: Math.round(t.hp * hpK),
    atk: Math.round(t.atk * atkK * 10) / 10,
    def: Math.round(55 * floorK(f) * deepDefK(f)),
    hitCap: .12, // 跟黑角同套：單段封頂，連擊才能磨硬殼
  };
}
const STRATA_JUMP = (f) => (f >= 25 ? 1.15 : 1) * (f >= 37 ? 1.2 : 1) * (f >= 49 ? 1.2 : 1) * (f >= 51 ? 1.18 : 1);
const ATK_JUMP = (f) => (f >= 25 ? 1.15 : 1) * (f >= 37 ? 1.18 : 1) * (f >= 49 ? 1.15 : 1) * (f >= 51 ? 1.12 : 1);
// 戰鬥 2.0 目標 HP：B1–30 維持原線；B31–47 ×1.075、B48–60 ×1.16、B61–70 ×1.085（消除千萬血沙包，同時保留層間壓迫）
const MON_HP = (f) => {
  if (f <= 18) return 34 * Math.pow(1.3, f - 1);
  let hp = 34 * Math.pow(1.3, 17) * Math.pow(1.08, Math.min(f, 30) - 18);
  if (f > 30) hp *= Math.pow(1.075, Math.min(f, 47) - 30);
  if (f > 47) hp *= Math.pow(1.16, Math.min(f, 60) - 47);
  if (f > 60) hp *= Math.pow(1.085, f - 60);
  return hp * STRATA_JUMP(f);
};
// 戰鬥 2.0 攻擊：B1–52 維持原壓迫曲線（由平滑減傷防禦吸收破防秒殺），B53–70 收斂增速讓單刷與組隊皆有發揮空間
const MON_ATK = (f) => {
  if (f <= 18) return .075 * 48 * Math.pow(1.22, f - 1) + (3 + 2.6 * (f - 1)) / 2;
  let atk = MON_ATK(18) * Math.pow(1.06, Math.min(f, 30) - 18);
  if (f > 30) atk *= Math.pow(1.075, Math.min(f, 52) - 30);
  if (f > 52) atk *= Math.pow(1.045, f - 52);
  return atk * STRATA_JUMP(f);
};
// 深層防禦／蓄力節奏：輕抗爆發、技能較勤（B1–29 為 1）；B50／B55 再跳，避免 B40–60 同檔。
const deepDefK = (f) => (f >= 55 ? 1.55 : f >= 50 ? 1.45 : f >= 40 ? 1.35 : f >= 30 ? 1.18 : 1);
const deepTeleK = (f) => (f >= 55 ? .55 : f >= 50 ? .6 : f >= 40 ? .68 : f >= 30 ? .85 : 1);
// 深層怪物 ATB 間隔倍率（疊在 engine MON_GAP 上；越小出手越勤）
// B31–47 照舊滑；B48 起繼續壓、地板降到 .60，避免 B55 就貼 .72 封頂。
const deepGapK = (f) => {
  if (f <= 30) return 1;
  const mid = 1 - .012 * (f - 30);
  if (f <= 47) return Math.max(.72, mid);
  return Math.max(.6, .796 - .015 * (f - 47));
};
// 成長脫鉤指數（engine 的 ghk／gak）：1＝monK 超出 floorK 全不進恩惠。
// B1–29 維持全脫鉤（前中期 sim 校準）；B30+ 放寬，讓刷自己最高層時能力有感。
// 2026-12-10：B40+ 再放寬；2026-12-13：B50–65 配合深層怪膨脹再放寬（原 .48 在 B65 仍把怪物戰力剝掉 90%，Lv6 貼死 0.05 地板）。
const growStripK = (f) => (f < 30 ? 1 : f < 40 ? .78 : f < 50 ? .55 : f < 60 ? .42 : .28);
const MONK = {};
// 老面孔往深處走會變強：每比牠第一次出現的樓層深一層 ×1.12（樓層平均照舊對到目標；專家評測二 D4）
const NATIVE = {};
function monAge(k, f) {
  if (NATIVE[k] == null) { NATIVE[k] = Infinity; for (const [ff, fl] of Object.entries(FLOORS)) if (fl.areas.some((a) => (a.mons || []).includes(k))) NATIVE[k] = Math.min(NATIVE[k], Number(ff)); }
  return NATIVE[k] === Infinity ? 1 : Math.pow(1.12, Math.max(0, f - NATIVE[k]));
}
function monK(f) {
  if (MONK[f]) return MONK[f];
  const fl = FLOORS[f], ks = fl ? [...new Set(fl.areas.filter((a) => !TRAITS[a.t || ''] || (!TRAITS[a.t || ''].den && !TRAITS[a.t || ''].noSpawn)).flatMap((a) => a.mons || []))].filter((k) => MON[k] && !MON[k].rare && !MON[k].fixed) : [];
  if (!ks.length) return (MONK[f] = { hp: floorK(f), atk: floorK(f) });
  const h = ks.reduce((s, k) => s + MON[k].hp * monAge(k, f), 0) / ks.length, a = ks.reduce((s, k) => s + MON[k].atk * monAge(k, f), 0) / ks.length;
  // 新手緩衝：B1–3 的人剛創角，還沒有裝備和流派，打得慢，所以前三層放軟一點
  const rh = [.45, .62, .82][f - 1] || 1, ra = [.6, .75, .9][f - 1] || 1;
  // 中層（B13 起，要 Lv.2）：舊能力會跟著長（fun.js spillOld），sim 量到剛到 B13–16 時輸出多約 8%，怪的 HP 跟著 ×1.08（2026-12-07）
  const mid = f >= 13 ? 1.08 : 1;
  // 最深三層（2026-12-07 專家評測三 R1）：原本照「Lv2 剛到」校，Lv3 帶什麼裝都穩掛。
  // 改成隨便搞的裝很快倒、頂裝（+7 名品）還能穩掛：攻擊多乘、HP 少乘
  const deep = { 16: [2.2, 1.2], 17: [2.8, 1.35], 18: [3.5, 1.5] }[f] || (f >= 19 ? [3.5 * .55, 1.5] : [1, 1]); // B19 以後：攻擊從 B18 的倍率往回收一點（換了一段，牠們不再是頂峰）
  return (MONK[f] = { hp: MON_HP(f) / h * rh * mid * deep[1], atk: MON_ATK(f) / a * ra * deep[0] });
}

// ---------------- 稀有素材（訂做高品質用）----------------
// 蒼晶（藍）、金核（金）照樓層分級：B1–4 一級、B5–8 二級、B9–12 三級、B13–16 四級、B17 以後五級。
// 訂做要用跟配方同一級的（配方等級 = ⌈帶數/2⌉）。不會被「全部賣掉」賣掉。
const RTIER_N = ['', '一級', '二級', '三級', '四級', '五級'];
const rtierOfF = (f) => Math.min(5, Math.max(1, Math.ceil(f / 4)));
const rtierOfB = (b) => Math.min(5, Math.max(1, Math.ceil(b / 2)));
// 2026-12-06：不再分級（玩家搞不清楚幾級在哪裡打）。越深的層一次掉越多顆，越深的配方也要越多顆。
const RMAT = {
  蒼晶: { kind: 'blue', t: 1, v: 150, d: '稀有怪、強化種、凶地才會掉的藍色結晶，越深的層一次掉越多。訂做極品要用。' },
  金核: { kind: 'gold', t: 1, v: 1200, d: '強化種、牛頭人、凶地偶爾留下的金色魔核，越深的層一次掉越多。訂做名匠品要用。' },
};
const rmatName = (kind) => (kind === 'blue' ? '蒼晶' : '金核');
// 舊的分級名稱 → 換成顆數（三級蒼晶 1 顆 = 蒼晶 3 顆）
function rmatFix(box) {
  if (!box) return box;
  for (let t = 1; t <= 5; t++) for (const kind of ['blue', 'gold']) {
    const o = RTIER_N[t] + rmatName(kind), q = box[o];
    if (q) { box[rmatName(kind)] = (box[rmatName(kind)] || 0) + q * t; }
    if (o in box) delete box[o];
  }
  return box;
}
const rmatOld = (name) => { for (let t = 1; t <= 5; t++) for (const kind of ['blue', 'gold']) if (name === RTIER_N[t] + rmatName(kind)) return [rmatName(kind), t]; return null; };
// 掉率：[稀有怪, 強化種, 牛頭人／樓層主, 凶地的怪]
const RDROP = { blue: [.08, .5, .6, .012], gold: [.005, .08, .35, .0012] };
// 訂做品質：素材倍數、工錢倍數、要幾個蒼晶／金核
const CRAFT_Q = {
  plain: { n: '正品', mk: 1, ck: 1, blue: 0, gold: 0 },
  fine:  { n: '上品', mk: 1.5, ck: 2, blue: 0, gold: 0 },
  rare:  { n: '極品', mk: 2, ck: 4, blue: 2, gold: 0 },
  named: { n: '名匠', mk: 3, ck: 8, blue: 3, gold: 1 },
};

module.exports = { MON_SPD_K, monHitSegs, trashTarget, lordStats, deepK, deepPack, deepDefK, deepTeleK, deepGapK, growStripK, LORDS, monAge, MON_HP, MON_ATK, monK, RMAT, RTIER_N, rtierOfF, rtierOfB, rmatName, rmatFix, rmatOld, RDROP, CRAFT_Q, BOSS_FLOOR, SAFE_FLOOR, VAL_K, earlyK, MON, MAX_FLOOR, DROPS, TRAITS, FLOORS, areaOf, floorK, EXPLORE_PER_KILL, exploreNeed, WTYPE, WEAP, WEAP_DESC, POTION, RANKS, rankOf, STATN, GEAR, TRAVEL_PER_FLOOR };
