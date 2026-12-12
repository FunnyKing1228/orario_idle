// 歐拉麗・文字掛機版（fun 分支）：戰鬥流派的資料（純資料）
// 戰術清單的條件／行動、武技、魔法、流派樹、狀態、屬性。邏輯在 arts.js。
'use strict';

// ---------------- 屬性 ----------------
const ELEM = { fire: '火', thunder: '雷', ice: '冰', wind: '風', light: '光', dark: '闇' };
// 怪物特性
const TAGS = {
  armored: { n: '硬甲', d: '物理傷害 ×0.65，破甲後才打得進去；魔法不受影響。' },
  flying:  { n: '飛行', d: '物理攻擊比較難命中（長槍和魔法不受影響）。' },
  swarm:   { n: '成群', d: '出現時常常帶著同伴。' },
  caster:  { n: '施法', d: '會詠唱魔法：無視防禦和盾，打中牠有機會打斷。' },
  regen:   { n: '再生', d: '每秒回復 HP；燃燒或流血時不會再生。' },
  berserk: { n: '狂暴', d: 'HP 30% 以下時攻擊 ×1.4、動作變快。要嘛一口氣打倒，要嘛小心收尾。' },
  guardian:{ n: '守護', d: '牠活著的時候，其他怪受到的傷害 −30%。先打倒牠。' },
};

// ---------------- 狀態 ----------------
// 怪物和玩家共用的名稱（介面顯示用）；bad：負面
const STATUS = {
  stun:   { n: '暈眩', bad: 1, d: '暫時無法行動。' },
  bleed:  { n: '流血', bad: 1, d: '每秒持續扣血（會壓制再生）。' },
  burn:   { n: '燃燒', bad: 1, d: '火焰灼燒，每秒持續扣血。' },
  poison: { n: '中毒', bad: 1, d: '毒素侵蝕，每秒持續扣血。' },
  slow:   { n: '緩速', bad: 1, d: '行動條累積變慢。' },
  sunder: { n: '破甲', bad: 1, d: '防禦力大幅下降。' },
  marked: { n: '標記', bad: 1, d: '受到攻擊時被暴擊率 +25%。' }, // 弓「標記」：被打時暴擊率 +25%
  // 玩家的增益
  guard:  { n: '防禦姿態', d: '大幅減少受到的傷害，準備格擋或反擊。' },
  stance: { n: '架式', d: '隨時準備反擊敵人攻勢。' },
  brace:  { n: '槍陣', d: '以長槍架起防線，減傷並強化反制。' },
  wall:   { n: '鐵壁', d: '全身防禦硬化，大幅降低承傷。' },
  blur:   { n: '殘影', d: '身形模糊，閃避率大幅上升。' },
  shield: { n: '護盾', d: '吸收接下來受到的傷害。' },
  cover:  { n: '隊友援護', d: '受到隊友或守護光幕庇護，承傷大幅降低。' },
  warden: { n: '守望壁壘', d: '盾牌格擋後的減傷餘韻。' },
  haste:  { n: '疾風', d: '行動速度與閃避顯著加快。' },
  might:  { n: '戰意', d: '攻擊力與傷害提升。' },
  infuse: { n: '附魔', d: '普攻附帶元素屬性，可觸發弱點打擊。' },
  roar:   { n: '怒吼', d: '下幾次攻擊威力大幅提升。' },
  undying:{ n: '不死', d: '期間內不會倒下。' },
  stagger:{ n: '卸力', d: '將承受的部分重擊延後化為平緩扣血。' },
  hide:   { n: '隱身', d: '怪物難以鎖定你，下一擊必暴擊且增傷。' },
  mad:    { n: '狂化', d: '行動加速與爆發提升，但低血前無法撤退。' },
  qcast:  { n: '瞬發', d: '下一次施法無需詠唱立即發動。' },
  circle: { n: '法陣', d: '場上展開殘響法陣，持續灼傷敵人。' },
  holy:   { n: '聖戰', d: '神聖守護中：短暫無敵且魔法瞬發。' },
  shura:  { n: '修羅道', d: '隨連殺疊層提升行動速度與攻勢。' },
  fortc:  { n: '術陣', d: '腳下展開防禦術陣，敵人緩速、全隊減傷。' },
  silent: { n: '無聲', d: '無聲詠唱就緒：下次魔法瞬發且必暴。' },
  watch:  { n: '守望', d: '警戒狀態，準備攔截敵方大招。' },
  // 魔法加深 M2
  mpow:   { n: '魔力增幅', d: '魔法傷害顯著提高。' },
  valor:  { n: '戰歌', d: '鼓舞氣勢，提升輸出與士氣。' },
  regen:  { n: '再生', d: '每秒持續回復生命值。' },
  summon: { n: '召喚', d: '元素召喚物在旁協助作戰或擋傷。' },
  // 分支／祈禱師／隊友專屬增益
  br_rage2: { n: '狂嘯', d: '新的一波怪出現時狂嘯：短時間內造成的傷害大幅提升。' },
  gc_wrath: { n: '怒擊蓄勢', d: '格擋成功後蓄力，下一次出手傷害大幅提升。' },
  as_ghost: { n: '幽影伺機', d: '閃避成功後鎖定破綻，下一次出手傷害大幅提升。' },
  zeal:     { n: '神恩狂熱', d: '祈禱師施放治癒或祈禱後的鼓舞餘韻：輸出提升。' },
  ward:     { n: '光之結界', d: '受到隊友結界守護，承傷大幅降低。' },
  weak:   { n: '虛弱', bad: 1, d: '造成的傷害下降。' },
  curse:  { n: '死之烙印', bad: 1, d: '受到詛咒侵蝕，處境危險。' },
};
// 戰術清單「身上沒有某個增益」可以選的
const BUFFS = ['guard', 'stance', 'brace', 'wall', 'blur', 'shield', 'haste', 'might', 'infuse', 'mpow', 'valor', 'regen', 'summon'];

// ---------------- 戰術清單 ----------------
// p：參數種類 pct（5–95）、n（2–5）、el、tag、buff、skill
const CONDS = {
  always:   { n: '總是' },
  hpLt:     { n: '自己 HP <', p: 'pct' },
  hpGt:     { n: '自己 HP ≥', p: 'pct' },
  mpGt:     { n: '精神力 >', p: 'pct' },
  mpLt:     { n: '精神力 <', p: 'pct' },
  foes:     { n: '敵人數 ≥', p: 'n' },
  tgHpLt:   { n: '目標 HP <', p: 'pct' },
  tgHpGt:   { n: '目標 HP ≥', p: 'pct' },
  tgCharge: { n: '目標正在蓄力／詠唱' },
  tgInterrupt: { n: '目標的蓄力可以打斷' },
  tgNoInt:  { n: '目標的蓄力無法打斷' },
  tgStrong: { n: '目標是強化種／稀有／Boss' },
  tgNotTrash: { n: '目標非小怪（強敵／厚血）' },
  tgWeak:   { n: '目標弱', p: 'el' },
  tgStun:   { n: '目標暈眩中' },
  tgDebuff: { n: '目標身上有異常狀態' },
  tgTag:    { n: '目標特性是', p: 'tag' },
  afterArt: { n: '剛放過武技（連攜窗內）' },
  afterCrit:{ n: '剛打出暴擊（連攜窗內）' },
  ready:    { n: '冷卻好了：', p: 'skill' },
  noBuff:   { n: '身上沒有', p: 'buff' },
  // 組隊（有隊友時才會成立）
  allyHpLt: { n: '有隊友 HP <', p: 'pct' },
  allyHit:  { n: '有怪在打隊友' },
  // 護衛委託人
  escHpLt:  { n: '委託人 HP <', p: 'pct' },
  escHit:   { n: '有怪在打委託人' },
};
// 行動：attack、guard、potion、flee，加上 art:<key>、spell:<key>
const ACTS = {
  attack: { n: '普攻' },
  guard:  { n: '防禦姿態' },
  potion: { n: '喝藥' },
  flee:   { n: '撤退' },
  taunt:  { n: '挑釁' },   // 組隊或樓層主戰：把怪物的注意力全部拉到自己身上（14 秒一次）
};
const GAM_MIN = 4, GAM_MAX = 14; // Lv1 有 4 格，每升一級 +2，最多 14 格

// ---------------- 武技：每種武器 5 招，靠熟練度解鎖 ----------------
// m：要多少熟練度（用那種武器出手一次 +1）；cd：冷卻秒數
// 效果寫在 arts.js 的 ART_FX（同一個 key）
const ARTS = {
  // 短刀：快、單體、暈和背刺
  d_twin:   { w: 'dagger', n: '連刺',   m: 100,   cd: 8,  d: '一口氣刺四下（每下 ×0.4）；多段各自結算，比較能磨穿硬殼。' },
  d_pin:    { w: 'dagger', n: '影縫',   m: 1500,  cd: 14, d: '刺進影子裡把牠釘住（×0.6），暈 2.5 秒，可以打斷蓄力。', int: 1 },
  d_back:   { w: 'dagger', n: '背刺',   m: 4000,  cd: 10, d: '×1.4；對暈眩中的目標必定暴擊，再 +50%。' },
  d_rend:   { w: 'dagger', n: '裂傷',   m: 8000,  cd: 12, d: '×0.6，讓目標流血 8 秒。' },
  d_blur:   { w: 'dagger', n: '殘影',   m: 14000, cd: 25, d: '8 秒內迴避 +35%。' },
  // 劍：攻守平均、架式反擊
  s_iron:   { w: 'sword',  n: '斬鐵',   m: 100,   cd: 10, d: '×1.8，無視一半防禦；對硬甲的怪會破甲 8 秒。' },
  s_whirl:  { w: 'sword',  n: '迴斬',   m: 1500,  cd: 12, d: '轉身一圈，打全部的怪（×0.85）。' },
  s_stance: { w: 'sword',  n: '架式',   m: 4000,  cd: 15, d: '擺好架式 8 秒：下一次受到的攻擊完全擋下並反擊（×1.3）。' },
  s_pommel: { w: 'sword',  n: '柄擊',   m: 8000,  cd: 12, d: '用劍柄敲下去（×0.5），暈 1.5 秒，可以打斷蓄力。', int: 1 },
  s_cross:  { w: 'sword',  n: '十字斬', m: 14000, cd: 18, d: '兩刀交叉（×1.1 兩下），暴擊率 +25%。' },
  // 重武器：範圍暈、蓄力斬、破甲
  h_quake:  { w: 'heavy',  n: '震地',   m: 100,   cd: 18, d: '砸地板，全部的怪 ×0.6 並暈 1.5 秒，可以打斷蓄力。', int: 1 },
  h_charge: { w: 'heavy',  n: '蓄力斬', m: 1500,  cd: 12, d: '×2.8，但下一次出手要多等半拍。' },
  h_sunder: { w: 'heavy',  n: '破甲',   m: 4000,  cd: 10, d: '×1.0，破甲 10 秒（防禦 ×0.3、硬甲失效）。' },
  h_wall:   { w: 'heavy',  n: '鐵壁',   m: 8000,  cd: 20, d: '6 秒內受到的傷害 −50%。' },
  h_crush:  { w: 'heavy',  n: '粉碎',   m: 14000, cd: 14, d: '×1.5；對暈眩中的目標 +60%，HP 30% 以下的目標再 ×1.6。' },
  // 長槍：突進打斷、橫掃緩速、槍陣反擊
  p_lunge:  { w: 'spear',  n: '突進',   m: 100,   cd: 10, d: '×1.6 的突刺，可以打斷蓄力。', int: 1 },
  p_sweep:  { w: 'spear',  n: '橫掃',   m: 1500,  cd: 12, d: '掃過全部的怪（×0.7），緩速 5 秒。' },
  p_brace:  { w: 'spear',  n: '槍陣',   m: 4000,  cd: 18, d: '架起長槍 8 秒：每次被攻擊都先反刺一下（×0.6）。' },
  p_impale: { w: 'spear',  n: '穿刺',   m: 8000,  cd: 12, d: '貫穿前兩隻（×1.2），讓牠們流血。' },
  p_star:   { w: 'spear',  n: '流星',   m: 14000, cd: 16, d: '連刺五下（每下 ×0.45），隨機打到眼前的怪。' },
  // 弓（2026-12-09）：遠程連射、打斷、箭雨
  o_shot:   { w: 'bow',    n: '瞄準',   m: 100,   cd: 8,  d: '仔細瞄準一箭（×1.5），可以打斷蓄力。', int: 1 },
  o_rain:   { w: 'bow',    n: '箭雨',   m: 1500,  cd: 14, d: '往天上連射，打全部的怪（×0.65）。' },
  o_mark:   { w: 'bow',    n: '標記',   m: 4000,  cd: 16, d: '在目標身上做記號（×0.8）：8 秒內打牠暴擊率 +25%。' },
  o_cover:  { w: 'bow',    n: '掩護',   m: 8000,  cd: 22, d: '退到掩體後 8 秒：迴避 +35%。' },
  o_pierce: { w: 'bow',    n: '貫穿箭', m: 14000, cd: 14, d: '貫穿前兩隻（×1.15），流血 5 秒。' },
  // 拳套（2026-12-09）：近身連打、暈眩、破甲
  f_jab:    { w: 'fist',   n: '直拳',   m: 100,   cd: 8,  d: '紮實的一拳（×1.5），可以打斷蓄力。', int: 1 },
  f_flurry: { w: 'fist',   n: '亂拳',   m: 1500,  cd: 14, d: '亂拳打全部的怪（×0.6）。' },
  f_guard:  { w: 'fist',   n: '鐵臂',   m: 4000,  cd: 18, d: '雙臂護身 8 秒：受到的傷害 −50%。' },
  f_kick:   { w: 'fist',   n: '迴旋踢', m: 8000,  cd: 12, d: '迴旋踢（×1.1），暈 1.5 秒，可以打斷蓄力。', int: 1 },
  f_burst:  { w: 'fist',   n: '爆拳',   m: 14000, cd: 16, d: '把力氣壓進一拳（×2.2）；目標暈眩中：×1.5。' },
  // 法杖（2026-12-08 R1）：魔力打出去的招式，都算魔法傷害
  t_bolt:   { w: 'staff',  n: '魔力箭', m: 100,   cd: 8,  d: '把魔力凝成一支箭射出去（魔法 ×1.5），可以打斷蓄力。', int: 1 },
  t_burst:  { w: 'staff',  n: '魔力爆發', m: 1500, cd: 14, d: '杖尖炸開一圈魔力，打到全部的怪（魔法 ×0.7）。' },
  t_focus:  { w: 'staff',  n: '冥想',   m: 4000,  cd: 24, d: '閉眼調息，精神力回復 25%。' },
  t_ward:   { w: 'staff',  n: '魔力護壁', m: 8000, cd: 20, d: '張開一層護壁，10 秒內擋下最多 25% 最大 HP 的傷害。' },
  t_nova:   { w: 'staff',  n: '星屑',   m: 14000, cd: 16, d: '灑出六顆光點（每顆魔法 ×0.4），隨機打到眼前的怪。' },
  // 流派：盾衛的盾牌猛擊（要盾，任何武器）
  g_bash:   { w: 'any',    n: '盾牌猛擊', m: 0,   cd: 14, d: '用盾撞過去（×0.6），暈 2 秒，可以打斷蓄力。要拿盾。', int: 1, node: 'g_bash' },
};
const ART_ORDER = { dagger: ['d_twin', 'd_pin', 'd_back', 'd_rend', 'd_blur'], sword: ['s_iron', 's_whirl', 's_stance', 's_pommel', 's_cross'],
  heavy: ['h_quake', 'h_charge', 'h_sunder', 'h_wall', 'h_crush'], spear: ['p_lunge', 'p_sweep', 'p_brace', 'p_impale', 'p_star'],
  bow: ['o_shot', 'o_rain', 'o_mark', 'o_cover', 'o_pierce'],
  fist: ['f_jab', 'f_flurry', 'f_guard', 'f_kick', 'f_burst'],
  staff: ['t_bolt', 't_burst', 't_focus', 't_ward', 't_nova'] };
// S3：第 6–15 招（artsmore.js）
{ const AM = require('./artsmore'); Object.assign(ARTS, AM.ARTS2); for (const [w, L] of Object.entries(AM.ORDER2)) ART_ORDER[w] = [...ART_ORDER[w], ...L]; }

// ---------------- 魔法（最多 3 格）----------------
// t：hit 單體、aoe 範圍、heal 治療、buff 增益、shield 結界；k：威力（魔法攻擊的倍數）
// ch：詠唱秒數（0 是超短文詠唱，瞬發）；mp：精神力；st：附加狀態；int：打斷蓄力
// aw：覺醒條件（更新恩惠時看）；grim：魔導書價格（沒有就買不到）。2026-12-06 全部 ×8：魔導書本來就該很貴，也是中後期花錢的地方
const SPELLS = {
  spark:   { n: '火花',     el: 'fire',    t: 'hit',    k: 1.0, ch: 0,   mp: 3,  st: { burn: [.3, 5] }, grim: 48000,
    d: '超短文詠唱。指尖彈出火花（×1.0），30% 燃燒。', chant: '燃。',
    aw: { c: 'kill', need: 3000, hint: '打倒成千的怪物，身體記住了火的溫度……' } },
  lance:   { n: '焰槍',     el: 'fire',    t: 'hit',    k: 2.6, ch: 2.5, mp: 8,  st: { burn: [1, 6] }, grim: 176000,
    d: '火焰凝成長槍（×2.6），燃燒 6 秒。', chant: '紅蓮之芯，貫穿吧——' },
  blaze:   { n: '爆炎陣',   el: 'fire',    t: 'aoe',    k: 1.6, ch: 4,   mp: 14, st: { burn: [.6, 5] }, grim: 560000,
    d: '腳下展開火焰的陣（全體 ×1.6），可能燃燒。', chant: '灰燼之環、焦土之誓，此處化為熔爐——' },
  bolt:    { n: '雷矢',     el: 'thunder', t: 'hit',    k: .8,  ch: 0,   mp: 4,  int: 1, st: { stun: [1, 1] },
    d: '超短文詠唱。一道小小的雷（×0.8），暈 1 秒，可以打斷蓄力。', chant: '迸。',
    aw: { c: 'int', need: 150, hint: '一次又一次打斷怪物的蓄力……' } },
  thunder: { n: '天雷',     el: 'thunder', t: 'aoe',    k: 1.4, ch: 4,   mp: 16, int: 1, st: { stun: [.7, 1.5] }, grim: 720000,
    d: '雷從天花板落下（全體 ×1.4），可能暈 1.5 秒。', chant: '雲在岩之上，雷在雲之上，落下吧——' },
  spike:   { n: '冰棘',     el: 'ice',     t: 'hit',    k: 1.8, ch: 2,   mp: 7,  st: { slow: [1, 5] }, grim: 120000,
    d: '地面竄出冰刺（×1.8），緩速 5 秒。', chant: '凍土啊，刺穿牠——' },
  frost:   { n: '霜環',     el: 'ice',     t: 'aoe',    k: 1.0, ch: 3,   mp: 11, st: { slow: [1, 6] },
    d: '冷氣擴散開來（全體 ×1.0），全部緩速 6 秒。', chant: '冬之吐息，停下牠們的腳——',
    aw: { c: 'hit', need: 6000, hint: '在無數次的攻擊下保持冷靜……' } },
  gale:    { n: '疾風',     el: 'wind',    t: 'buff',   k: 0,   ch: 1.5, mp: 8,  buff: ['haste', 20],
    d: '風纏在身上：20 秒內行動條 +35%。', chant: '風啊，借我腳步——',
    aw: { c: 'ev', need: 1500, hint: '閃過一千次攻擊，身體比風還輕……' } },
  blade:   { n: '風刃',     el: 'wind',    t: 'hit',    k: 1.6, ch: 1.5, mp: 6,  grim: 200000,
    d: '看不見的刀（×1.6），對飛行的怪 ×2。', chant: '割裂吧，無形之刃——' },
  heal:    { n: '治癒之光', el: 'light',   t: 'heal',   k: .4,  ch: 3,   mp: 12, grim: 240000,
    d: '回復 40% HP，清除流血、燃燒、中毒。', chant: '溫柔的光，闔上這道傷口——',
    aw: { c: 'pot', need: 300, hint: '喝了數不清的藥水……身體想要自己痊癒。' } },
  aegis:   { n: '聖盾',     el: 'light',   t: 'shield', k: .25, ch: 2.5, mp: 10, grim: 320000,
    d: '光之結界：擋下 25% 最大 HP 的傷害，20 秒。', chant: '白銀之壁，守護我——' },
  rot:     { n: '闇蝕',     el: 'dark',    t: 'hit',    k: 1.3, ch: 2.5, mp: 9,  st: { sunder: [1, 8] }, drain: .3,
    d: '黑暗啃蝕目標（×1.3），破甲 8 秒，吸取 30% 傷害回復 HP。', chant: '吞噬吧，黑之顎——',
    aw: { c: 'near', need: 5, hint: '一次次在瀕死邊緣活下來……' } },
  bind:    { n: '影縛',     el: 'dark',    t: 'hit',    k: .5,  ch: 1.5, mp: 8,  int: 1, st: { stun: [1, 3] }, grim: 280000,
    d: '影子纏住目標（×0.5），暈 3 秒，可以打斷蓄力。', chant: '影啊，纏住牠的腳——' },
  // ---- 魔法加深 M2：瞬發、強化、召喚、詛咒（只能在書店翻到；cat＝書店分類）----
  // 瞬發
  fang:    { n: '火牙',     el: 'fire',    t: 'hit',    k: 1.3, ch: 0,   mp: 6,  st: { burn: [.5, 4] }, d: '超短文詠唱。火焰咬住目標（×1.3），50% 燃燒。', chant: '咬。' },
  static:  { n: '靜電',     el: 'thunder', t: 'hit',    k: .6,  ch: 0,   mp: 3,  int: 1, st: { stun: [.3, 1] }, d: '超短文詠唱。指尖的電（×0.6），可以打斷蓄力。', chant: '刺。' },
  shard:   { n: '冰片',     el: 'ice',     t: 'hit',    k: 1.1, ch: 0,   mp: 5,  st: { slow: [.5, 3] }, d: '超短文詠唱。射出冰片（×1.1），50% 緩速。', chant: '凍。' },
  cutter:  { n: '鐮鼬',     el: 'wind',    t: 'aoe',    k: .6,  ch: 0,   mp: 7,  d: '超短文詠唱。旋風割過所有的怪（全體 ×0.6）。', chant: '旋。' },
  smite:   { n: '聖光彈',   el: 'light',   t: 'hit',    k: 1.0, ch: 0,   mp: 5,  d: '超短文詠唱。一團白光（×1.0）。', chant: '照。' },
  // 範圍、大魔法
  chain:   { n: '連鎖雷',   el: 'thunder', t: 'aoe',    k: 1.0, ch: 2,   mp: 12, int: 1, d: '雷在怪物之間跳（全體 ×1.0），打斷所有蓄力。', chant: '一而二，二而眾，跳躍吧——' },
  tempest: { n: '暴風',     el: 'wind',    t: 'aoe',    k: 1.8, ch: 4.5, mp: 18, st: { slow: [.6, 4] }, d: '整條通道颳起暴風（全體 ×1.8），可能緩速。', chant: '天之息、地之嘯，捲走一切吧——' },
  miasma:  { n: '瘴霧',     el: 'dark',    t: 'aoe',    k: .4,  ch: 3,   mp: 14, st: { burn: [1, 8], weak: [1, 10] }, d: '黑霧籠罩（全體 ×0.4），燃燒 8 秒、虛弱 10 秒（攻擊 −30%）。', chant: '腐朽之息，沉澱下來——' },
  // 強化
  flamecoat:{ n: '炎纏',    el: 'fire',    t: 'ench',   k: 8,   ch: 1,   mp: 7,  d: '武器纏上火焰：接下來 8 次普攻帶火屬性。', chant: '火啊，宿於刃上——' },
  mirage:  { n: '幻影',     el: 'wind',    t: 'buff',   k: 0,   ch: 1,   mp: 8,  buff: ['blur', 12], d: '身影晃成好幾個：12 秒迴避 +35%。', chant: '虛像啊，替我挨打——' },
  icewall: { n: '冰壁',     el: 'ice',     t: 'buff',   k: 0,   ch: 1.5, mp: 10, buff: ['wall', 8], d: '身前立起冰牆：8 秒受到的傷害 −50%。', chant: '冰之壁，豎起——' },
  valor:   { n: '戰歌',     el: 'light',   t: 'buff',   k: 0,   ch: 2,   mp: 10, buff: ['valor', 30], d: '30 秒內普攻和武技 ×1.25。', chant: '鼓動吧，戰士之血——' },
  mpow:    { n: '魔力增幅', el: 'dark',    t: 'buff',   k: 0,   ch: 2,   mp: 12, buff: ['mpow', 25], d: '25 秒內魔法 ×1.3。', chant: '深淵啊，借我力量——' },
  bless:   { n: '祝福',     el: 'light',   t: 'regen',  k: .03, ch: 2,   mp: 11, dur: 15, d: '15 秒內每秒回復 3% HP。', chant: '願你的傷，在光裡癒合——' },
  sanct:   { n: '聖域',     el: 'light',   t: 'shield', k: .4,  ch: 5,   mp: 22, regen: .02, d: '光之聖域：擋下 40% 最大 HP 的傷害，20 秒內每秒回復 2% HP。', chant: '天上的門啊，在此敞開，護佑跪地之人——' },
  // 詛咒
  hex:     { n: '虛弱詛咒', el: 'dark',    t: 'debuff', k: 0,   ch: 1,   mp: 7,  st: { weak: [1, 12] }, d: '目標虛弱 12 秒（攻擊 −30%）。', chant: '萎縮吧。' },
  mark:    { n: '死之烙印', el: 'dark',    t: 'debuff', k: 0,   ch: 2,   mp: 10, st: { curse: [1, 15] }, d: '目標身上烙下印記：15 秒受到的傷害 +25%。', chant: '刻下吧，終焉之印——' },
  // 召喚（同時只能有一隻；v：每 2 秒打一下的倍率、護衛的 HP 比例、治療量）
  sprite:  { n: '火精',     el: 'fire',    t: 'summon', k: .7,  ch: 3,   mp: 14, sum: { kind: 'atk', t: 25, n: '火精' }, d: '召喚火精 25 秒：每 2 秒朝怪物吐火（×0.7）。', chant: '小小的火，來我身邊——' },
  guardian:{ n: '冰之守衛', el: 'ice',     t: 'summon', k: .5,  ch: 4,   mp: 18, sum: { kind: 'tank', t: 30, n: '冰之守衛' }, d: '召喚冰之守衛 30 秒：替你擋下 40% 的攻擊（守衛有你 50% 最大 HP），碰到牠的怪會緩速。', chant: '冰原的騎士，以你的盾守住我——' },
  wisp:    { n: '光精靈',   el: 'light',   t: 'summon', k: .4,  ch: 3,   mp: 15, sum: { kind: 'heal', t: 30, n: '光精靈' }, d: '召喚光精靈 30 秒：每 2 秒射光（×0.4），每秒替你回復 1.5% HP。', chant: '迷途的光，跟著我——' },
  shade:   { n: '影之僕',   el: 'dark',    t: 'summon', k: 1.0, ch: 4,   mp: 20, sum: { kind: 'atk', t: 25, n: '影之僕', drain: .2 }, d: '召喚影之僕 25 秒：每 2 秒撕咬（×1.0），吸取 20% 傷害回復你的 HP。', chant: '影中之影，聽從我的名——' },
  // ---- 2026-12-10 池子加深：屬性分化／輔助／強化，避免幾抽就集滿 ----
  ember:   { n: '餘火',     el: 'fire',    t: 'hit',    k: 1.15, ch: 0,  mp: 4,  st: { burn: [.4, 4] }, d: '超短文詠唱。指尖的餘燼（×1.15），40% 燃燒。', chant: '燼。' },
  drip:    { n: '寒露',     el: 'ice',     t: 'hit',    k: .95,  ch: 0,  mp: 3,  st: { slow: [.4, 3] }, d: '超短文詠唱。一滴寒露打中目標（×0.95），可能緩速。', chant: '露。' },
  puff:    { n: '微風',     el: 'wind',    t: 'hit',    k: .95,  ch: 0,  mp: 3,  d: '超短文詠唱。一陣微風割過（×0.95）。', chant: '拂。' },
  glow:    { n: '光塵',     el: 'light',   t: 'hit',    k: .85,  ch: 0,  mp: 3,  d: '超短文詠唱。灑出光塵（×0.85）。', chant: '塵。' },
  needle:  { n: '影針',     el: 'dark',    t: 'hit',    k: 1.05, ch: 0,  mp: 4,  d: '超短文詠唱。影子凝成細針（×1.05）。', chant: '刺。' },
  veil:    { n: '薄紗',     el: 'wind',    t: 'buff',   k: 0,    ch: 1,  mp: 6,  buff: ['blur', 8], d: '風紗覆身：8 秒迴避 +35%。', chant: '紗啊，遮住我——' },
  mend:    { n: '癒合',     el: 'light',   t: 'heal',   k: .22,  ch: 1.5, mp: 8, d: '回復 22% HP。', chant: '合上吧——' },
  warcry:  { n: '戰意',     el: 'light',   t: 'buff',   k: 0,    ch: 1.5, mp: 9,  buff: ['might', 18], d: '18 秒內普攻和武技 ×1.15。', chant: '燃起吧，戰意——' },
  iceedge: { n: '霜刃',     el: 'ice',     t: 'ench',   k: 8,    ch: 1,  mp: 7,  d: '武器纏上寒氣：接下來 8 次普攻帶冰屬性。', chant: '霜啊，宿於刃上——' },
  stormcoat:{ n: '雷纏',    el: 'thunder', t: 'ench',   k: 8,    ch: 1,  mp: 7,  d: '武器纏上雷光：接下來 8 次普攻帶雷屬性。', chant: '雷啊，宿於刃上——' },
  darkcoat:{ n: '闇纏',     el: 'dark',    t: 'ench',   k: 8,    ch: 1,  mp: 8,  d: '武器纏上闇氣：接下來 8 次普攻帶闇屬性。', chant: '闇啊，宿於刃上——' },
  flare:   { n: '閃焰',     el: 'fire',    t: 'aoe',    k: 1.15, ch: 2.5, mp: 12, st: { burn: [.45, 4] }, d: '一瞬間的閃焰掃過全場（全體 ×1.15），可能燃燒。', chant: '閃光與熱——' },
  arc:     { n: '弧雷',     el: 'thunder', t: 'hit',    k: 2.0,  ch: 2,  mp: 9,  int: 1, st: { stun: [.6, 1.2] }, d: '弧狀的雷擊（×2.0），可能暈眩並打斷蓄力。', chant: '弧光，落下——' },
  glacier: { n: '冰槍',     el: 'ice',     t: 'hit',    k: 2.2,  ch: 2.5, mp: 10, st: { slow: [1, 5] }, d: '凝結成槍的冰（×2.2），緩速 5 秒。', chant: '凍土之槍，貫穿——' },
  shear:   { n: '風剪',     el: 'wind',    t: 'aoe',    k: .95,  ch: 2,  mp: 10, d: '隱形的風刃掃過全場（全體 ×0.95）。', chant: '剪斷吧——' },
  radiant: { n: '聖輝',     el: 'light',   t: 'aoe',    k: .85,  ch: 2.5, mp: 11, d: '聖光擴散開來（全體 ×0.85）。', chant: '光啊，遍照——' },
  nightfall:{ n: '夜幕',    el: 'dark',    t: 'aoe',    k: .75,  ch: 2.5, mp: 11, st: { weak: [.7, 8] }, d: '夜色落下（全體 ×0.75），可能虛弱。', chant: '夜，降臨——' },
  purify:  { n: '淨化',     el: 'light',   t: 'heal',   k: .12,  ch: 1.5, mp: 9,  d: '回復 12% HP，並清除流血、燃燒、中毒。', chant: '穢汚退去——' },
  wardlight:{ n: '光幕',    el: 'light',   t: 'shield', k: .18,  ch: 2,  mp: 11, d: '薄薄的光幕：擋下 18% 最大 HP 的傷害，20 秒。', chant: '幕啊，張開——' },
  windwalk:{ n: '風行',     el: 'wind',    t: 'buff',   k: 0,    ch: 2,  mp: 11, buff: ['haste', 28], d: '28 秒內行動條 +35%。', chant: '風啊，載我遠行——' },
  ironveil:{ n: '鐵膚',     el: 'ice',     t: 'buff',   k: 0,    ch: 2,  mp: 12, buff: ['wall', 10], d: '皮膚覆上一層寒鐵：10 秒受到的傷害 −50%。', chant: '鐵與冰，覆於肌膚——' },
  dread:   { n: '畏縮',     el: 'dark',    t: 'debuff', k: 0,    ch: 1.5, mp: 8,  st: { weak: [1, 14] }, d: '目標虛弱 14 秒（攻擊 −30%）。', chant: '跪吧。' },
  brand:   { n: '烙印',     el: 'fire',    t: 'debuff', k: 0,    ch: 2,  mp: 10, st: { curse: [1, 12], burn: [1, 6] }, d: '烙下火印：12 秒受到的傷害 +25%，並燃燒。', chant: '烙下吧——' },
  inferno: { n: '煉獄',     el: 'fire',    t: 'aoe',    k: 2.0,  ch: 5,  mp: 24, st: { burn: [1, 8] }, grim: 880000, d: '通道化作煉獄（全體 ×2.0），必定燃燒。', chant: '深淵之火，吞沒此處——' },
  judgment:{ n: '天罰',     el: 'light',   t: 'hit',    k: 2.8,  ch: 4,  mp: 20, grim: 800000, d: '從天而降的審判（×2.8）。', chant: '天上之秤，裁定吧——' },
  abyss:   { n: '深淵',     el: 'dark',    t: 'hit',    k: 2.4,  ch: 4,  mp: 20, drain: .35, grim: 800000, d: '深淵撕咬目標（×2.4），吸取 35% 傷害回復 HP。', chant: '深淵啊，張開嘴——' },
  cataclysm:{ n: '災風',    el: 'wind',    t: 'aoe',    k: 2.15, ch: 5,  mp: 22, st: { slow: [.8, 5] }, grim: 860000, d: '災厄之風席捲全場（全體 ×2.15），可能緩速。', chant: '災之息，捲走一切——' },
  phoenix: { n: '鳳翼',     el: 'fire',    t: 'regen',  k: .045, ch: 3,  mp: 18, dur: 20, grim: 720000, d: '20 秒內每秒回復 4.5% HP。', chant: '鳳凰之翼，覆我——' },
};
const SPELL_MAX = 3;
// 魔法加深 M1（2026-12-07 使用者：改成在書店抽）：會的魔法收在書架，帶在身上的格數照等級（Lv1–2：3、Lv3：4、Lv4+：5）
const SPELL_SLOTS = (lv) => (lv >= 4 ? 5 : lv >= 3 ? 4 : 3);
// 稀有度：1 普通、2 稀有、3 傳說
const SPELL_R = { spark: 1, bolt: 1, spike: 1, blade: 1, gale: 1, frost: 2, lance: 2, heal: 2, rot: 2, bind: 2, aegis: 2, blaze: 3, thunder: 3,
  static: 1, shard: 1, smite: 1, mirage: 1, hex: 1, flamecoat: 1, bless: 1,
  fang: 2, cutter: 2, chain: 2, miasma: 2, icewall: 2, valor: 2, mark: 2, sprite: 2, wisp: 2,
  tempest: 3, mpow: 3, sanct: 3, guardian: 3, shade: 3,
  // 12-10 擴充
  ember: 1, drip: 1, puff: 1, glow: 1, needle: 1, veil: 1, mend: 1, warcry: 1, iceedge: 1, stormcoat: 1, darkcoat: 1,
  flare: 2, arc: 2, glacier: 2, shear: 2, radiant: 2, nightfall: 2, purify: 2, wardlight: 2, windwalk: 2, ironveil: 2, dread: 2, brand: 2,
  inferno: 3, judgment: 3, abyss: 3, cataclysm: 3, phoenix: 3 };
// 書店分類（M2）：攻擊魔法照屬性；強化、治療、守護是輔助；召喚另一類
const SPELL_CAT = (k, S) => (S.t === 'summon' ? 'summon' : ['buff', 'ench', 'regen'].includes(S.t) ? 'aid' : S.t === 'heal' || S.t === 'shield' ? 'light' : S.t === 'debuff' || S.el === 'dark' ? 'dark' : S.el === 'light' ? 'light' : 'elem');
const R_N = ['', '普通', '稀有', '傳說'];
// 書的分類（看魔法的屬性）和裝幀（價錢、稀有度的機率）
const BOOK_CAT = {
  elem: { n: '元素之書', d: '火、雷、冰、風的攻擊魔法。', k: 1 },
  light: { n: '光之書', d: '治癒、守護、聖光。', k: 1 },
  dark: { n: '闇之書', d: '侵蝕、束縛、詛咒。', k: 1 },
  aid: { n: '輔助之書', d: '強化自己的魔法。', k: 1 },
  summon: { n: '召喚之書', d: '叫出替你作戰的東西。', k: 1.2 },
  all: { n: '雜學全書', d: '什麼都有，翻到哪頁算哪頁。', all: 1, k: .8 },
};
const BOOK_TIER = {
  plain: { n: '普通本', d: '書店架上的抄本。', cost: 50000, w: { 1: 85, 2: 15, 3: 0 } },
  fine: { n: '精裝本', d: '皮革封面，學區的教本。', cost: 300000, w: { 1: 30, 2: 58, 3: 12 } },
  ancient: { n: '古代魔導書', d: '來歷不明的手抄本。十本之內必定有一本是傳說。', cost: 1500000, w: { 1: 0, 2: 60, 3: 40 }, pity: 10 },
};
const DUP_MXP = [0, 30, 60, 120];
// 魔法熟練度 M3：每施放一次 +1（詠唱越長多一點），I–V；每升一級威力 +5%、詠唱 −5%、精神力 −5%
const SPELL_RANK = [0, 40, 150, 400, 1000];
const SPELL_RANK_K = .05; // 抽到已經會的：變成那個魔法的熟練（M3 用）
const MIND_DOWN = 6;     // Mind Down 昏倒幾秒

// ---------------- 流派樹：7 個流派 × 13 個節點（第 7 個祈禱師 S1），15 個雙流派組合、4 個三流派組合 ----------------
// 每個節點 1 點。t：層（1–5）；col：欄（a 左、c 中、b 右）；req：要先學會其中一個；x：同組只能選一個
// ks：關鍵（改規則，只有關鍵可以帶代價）；cap：頂點；k：一句話（組合摘要用）
// 門檻：層要的等級 TIER_LV[t]，加上在那個流派投入的點數 TIER_NEED[t]
// 熟練度（I–V）：節點從部分威力開始，用得越多越強。說明裡的 {6} 會乘上 RANK_K（I 是 40%、V 是 100%）；
// {/20} 反過來除（冷卻這類越小越好的）；{#3} 乘完四捨五入、至少 1（次數、層數）。mx：升到 V 要累積多少次
const TIER_NEED = [0, 0, 2, 4, 6, 8];
const TIER_LV = [0, 1, 1, 2, 3, 4];
// S2 分支（2026-12-08）：每個流派另外兩條分支，門檻比本流深——要的點數算整個流派（本流＋兩條分支）的投入，等級也更高
const TIER_NEED_BR = [0, 5, 7, 10, 13, 16];
const TIER_LV_BR = [0, 2, 2, 3, 4, 5];
const RANK_K = [.4, .55, .7, .85, 1];
const RANK_AT = [0, .08, .25, .5, 1];   // 升到 II、III、IV、V 要 mx 的幾成
const RANK_N = ['I', 'II', 'III', 'IV', 'V'];
const STYLES = {
  guard: { n: '盾衛', d: '擋下、承受、還手；組隊時替大家扛。', k: '扛傷害的前衛', brs: require('./branchdata').BRS.guard, nodes: {
    g_block:   { t: 1, col: 'a', n: '盾反',       k: '格擋反擊', u: '格擋', d: '格擋率 +{4}%；格擋成功時反擊（×{0.6}）並打斷蓄力。' },
    g_wall:    { t: 1, col: 'c', n: '不動如山',   k: '姿態反彈', u: '姿態中被打', d: '防禦姿態的減傷再 +{20}%（60% → 80%）；姿態中被打，反彈 {30}% 傷害。' },
    g_brace:   { t: 1, col: 'b', n: '硬撐',       k: '硬吃蓄力', u: '被蓄力或魔法打中', d: '蓄力重擊和魔法對你的傷害 −{35}%。' },
    g_bash:    { t: 2, col: 'a', n: '盾牌猛擊',   k: '盾擊打斷', u: '使用', req: ['g_block'], d: '學會武技「盾牌猛擊」：要拿盾，×0.6、暈 {2} 秒、打斷蓄力。' },
    g_vigor:   { t: 2, col: 'c', n: '鐵壁之軀',   k: '姿態回血', u: '姿態中每秒', req: ['g_wall', 'g_brace'], x: 'g2', d: '防禦姿態、架式、槍陣、鐵壁期間每秒回 {2}% HP。' },
    g_cover:   { t: 2, col: 'c', n: '掩護',       k: '替隊友挨打', u: '掩護', req: ['g_wall', 'g_block'], x: 'g2', d: '怪物要打 HP 不到 {50}% 的隊友時，你衝過去替他挨這一下。一個人時：防禦姿態多撐 {1.5} 秒。' },
    g_auto:    { t: 2, col: 'b', n: '本能防禦',   k: '自動防禦', u: '觸發', req: ['g_brace'], d: 'HP 掉到 {35}% 以下時自動擺出防禦姿態（{/20} 秒一次）。' },
    g_grudge:  { t: 3, col: 'a', n: '以牙還牙',   k: '挨打蓄力', u: '被打中', req: ['g_bash', 'g_vigor'], d: '每被打中一次，下一次出手 +{15}%（最多 5 層）。' },
    g_last:    { t: 3, col: 'c', n: '最後防線',   k: '免死一次', u: '觸發', req: ['g_cover', 'g_auto'], d: '致命的一擊改成剩 1 HP，並得到 {30}% HP 的護盾（{/300} 秒一次）。' },
    g_stagger: { t: 3, col: 'b', n: '卸力',       k: '傷害分攤', u: '被打中', req: ['g_auto', 'g_vigor'], d: '受到的傷害有 {30}% 改成 4 秒內慢慢扣。' },
    g_ks_fort: { t: 4, col: 'a', n: '要塞',       k: '不閃，全部用擋的', u: '格擋', ks: 1, x: 'g4', req: ['g_grudge', 'g_last', 'g_stagger'], d: '你不再閃避：迴避率的 {100}% 變成格擋率（沒拿盾也能用武器架開，最多 75%），格擋擋下的傷害從 70% 變 85%。魔法照樣擋不了。' },
    g_ks_venge:{ t: 4, col: 'b', n: '復仇',       k: '挨的打→武技爆發', u: '爆發', ks: 1, x: 'g4', req: ['g_grudge', 'g_last', 'g_stagger'], d: '受到的傷害累積起來（最多 {60}% 最大 HP，防禦姿態中累積加倍）；下一次武技把累積的全部當成額外傷害打出去。' },
    ...require('./branchdata').guard,
    g_cap:     { t: 5, col: 'c', n: '不落',       k: '姿態彈反蓄力', u: '彈反', cap: 1, req: ['g_ks_fort', 'g_ks_venge'], d: '防禦姿態中被蓄力攻擊打中：傷害 −80%，反擊（×{1.5}）並讓牠暈 {2} 秒（樓層主也會硬直）。' },
  } },
  assassin: { n: '刺客', d: '閃開、找空隙、一刀斃命。', k: '閃避和暴擊', brs: require('./branchdata').BRS.assassin, nodes: {
    a_slip:    { t: 1, col: 'a', n: '閃身',       k: '閃避反擊', u: '閃避', d: '閃避後立刻白打一下（×{0.5}）。' },
    a_ambush:  { t: 1, col: 'c', n: '先制',       k: '開場搶攻', u: '新的怪出現', d: '新的怪出現時，你的行動條 +{30}%。' },
    a_rend:    { t: 1, col: 'b', n: '割傷',       k: '暴擊流血', u: '讓怪流血', d: '暴擊時 {100}% 機率讓目標流血 6 秒。' },
    a_shadow:  { t: 2, col: 'a', n: '影步',       k: '更會閃', u: '閃避', req: ['a_slip'], d: '迴避 +{6}%。' },
    a_exec:    { t: 2, col: 'c', n: '處決',       k: '收尾', u: '打殘血的怪', req: ['a_rend', 'a_ambush'], x: 'a2', d: '目標 HP 低於 25% 時傷害 +{50}%。' },
    a_feint:   { t: 2, col: 'c', n: '虛招',       k: '開場必暴', u: '觸發', req: ['a_ambush', 'a_slip'], x: 'a2', d: '對還沒出過手的怪（剛出現的）{100}% 機率必定暴擊。' },
    a_venom:   { t: 2, col: 'b', n: '淬毒',       k: '流血疊層', u: '疊層', req: ['a_rend'], d: '流血可以疊到 3 層，多疊的每層傷害 {100}%。' },
    a_vanish:  { t: 3, col: 'a', n: '消失',       k: '瀕死必閃', u: '觸發', req: ['a_shadow'], d: 'HP 低於 25% 時，下一次攻擊必定閃開（{/30} 秒一次）。' },
    a_chain:   { t: 3, col: 'c', n: '連殺',       k: '殺了再動', u: '打倒怪物', req: ['a_exec', 'a_feint'], d: '打倒怪物時行動條 +{100}%。' },
    a_mark:    { t: 3, col: 'b', n: '看破',       k: '控場必暴', u: '觸發', req: ['a_venom', 'a_exec'], d: '對暈眩、緩速中的目標 {100}% 機率必定暴擊。' },
    a_ks_dance:{ t: 4, col: 'a', n: '死之舞',     k: '閃避流', u: '閃避', ks: 1, x: 'a4', req: ['a_vanish', 'a_chain', 'a_mark'], d: '迴避上限從 50% 提高 {25}%；每次閃避，行動條 +{15}%。代價：被打中時傷害 +30%。' },
    a_ks_toxin:{ t: 4, col: 'b', n: '毒師',       k: '流血流', u: '疊層', ks: 1, x: 'a4', req: ['a_vanish', 'a_chain', 'a_mark'], d: '流血最多疊 5 層，第 4、5 層的傷害 {100}%。代價：被打中時傷害 +15%。' },
    ...require('./branchdata').assassin,
    a_cap:     { t: 5, col: 'c', n: '無影',       k: '殺→隱身', u: '隱身', cap: 1, req: ['a_ks_dance', 'a_ks_toxin'], d: '打倒怪物後隱身 {3} 秒：怪物打不到你，下一次攻擊 +{80}% 而且必定暴擊。' },
  } },
  berserk: { n: '狂戰士', d: '用血換傷害。', k: '殘血爆發', brs: require('./branchdata').BRS.berserk, nodes: {
    b_thick:   { t: 1, col: 'a', n: '厚皮',       k: '耐打', u: '被打中', d: 'HP +{12}%，暈眩時間 −{50}%。' },
    b_cleave:  { t: 1, col: 'c', n: '豪砍',       k: '波及', u: '波及', d: '普攻有 {30}% 機率波及第二隻怪（×0.5）。' },
    b_frenzy:  { t: 1, col: 'b', n: '狂亂',       k: '挨打加速', u: '被打中', d: '被打中時行動條 +{20}%。' },
    b_lust:    { t: 2, col: 'a', n: '嗜血',       k: '殺怪回血', u: '打倒怪物', req: ['b_thick'], d: '打倒怪物回 {5}% HP。' },
    b_roar:    { t: 2, col: 'c', n: '怒吼',       k: '防禦→怒吼', u: '怒吼', req: ['b_cleave', 'b_frenzy'], x: 'b2', d: '「防禦姿態」變成怒吼：接下來 3 次出手 +{40}%。' },
    b_charge:  { t: 2, col: 'c', n: '衝鋒',       k: '開場衝撞', u: '衝鋒', req: ['b_cleave', 'b_thick'], x: 'b2', d: '新的怪出現時，你衝上去先砍一下（×{0.8}），{30}% 機率把牠撞暈 1 秒。' },
    b_rage:    { t: 2, col: 'b', n: '血怒',       k: '殘血高傷', u: '殘血時出手', req: ['b_frenzy'], d: '每少 10% HP，傷害 +{7}%。' },
    b_undying: { t: 3, col: 'a', n: '不死',       k: '倒下前反撲', u: '觸發', req: ['b_lust'], d: 'HP 歸零時以 1 HP 撐 5 秒，這段時間打倒怪物就回 {30}% HP（{/180} 秒一次）。' },
    b_storm:   { t: 3, col: 'c', n: '暴風',       k: '定期全體', u: '暴風', req: ['b_roar', 'b_charge'], d: '每第 4 次普攻變成全體攻擊（×{1}）。' },
    b_numb:    { t: 3, col: 'b', n: '痛覺麻痺',   k: '不怕異常', u: '擋下異常', req: ['b_rage'], d: '暈眩時間 −{100}%；流血、燃燒、中毒的傷害 −{50}%。' },
    b_ks_thirst:{ t: 4, col: 'a', n: '血之渴望',  k: '吸血', u: '出手', ks: 1, x: 'b4', req: ['b_undying', 'b_storm', 'b_numb'], d: '你打出的所有傷害回復 {8}% 給自己。代價：不能擺防禦姿態（也不能怒吼），藥水效果 −50%。' },
    b_ks_mad:  { t: 4, col: 'b', n: '狂化',       k: '殘血狂化', u: '狂化中出手', ks: 1, x: 'b4', req: ['b_undying', 'b_storm', 'b_numb'], d: 'HP 50% 以下狂化：行動條 +{30}%、傷害 +{25}%。代價：狂化中「撤退」無效，「喝藥」要 HP 25% 以下才會喝。' },
    ...require('./branchdata').berserk,
    b_cap:     { t: 5, col: 'c', n: '修羅',       k: '殘血連擊', u: '補刀', cap: 1, req: ['b_ks_thirst', 'b_ks_mad'], d: 'HP 30% 以下時，每次普攻和武技都多砍一下（×{0.6}）。不死的冷卻減半。' },
  } },
  blade: { n: '魔法劍士', d: '劍和魔法交替，互相加速。', k: '劍與魔法交替', brs: require('./branchdata').BRS.blade, nodes: {
    s_infuse:  { t: 1, col: 'a', n: '附魔',       k: '魔法→屬性普攻', u: '附魔普攻', d: '施放屬性魔法後，接下來 {#3} 次普攻帶那個屬性（吃弱點和抗性）。' },
    s_quick:   { t: 1, col: 'c', n: '劍速詠唱',   k: '砍→快詠唱', u: '縮短詠唱', d: '每次普攻讓下一個魔法的詠唱 −{0.6} 秒（最多累積 4 次）。' },
    s_flow:    { t: 1, col: 'b', n: '魔力循環',   k: '砍→回魔', u: '普攻命中', d: '普攻命中回 {1} 點精神力。' },
    s_edge:    { t: 2, col: 'a', n: '魔刃',       k: '魔力加武技', u: '武技', req: ['s_infuse'], x: 's2', d: '武技傷害加上魔力（每 100 魔力 +{12}%）。' },
    s_arc:     { t: 2, col: 'a', n: '屬性看破',   k: '附魔追弱點', u: '換成弱點', req: ['s_infuse'], x: 's2', d: '附魔時，普攻自動換成目標弱的屬性（從你會的魔法裡挑）；附魔次數 +{#2}。' },
    s_echo:    { t: 2, col: 'c', n: '餘韻',       k: '魔法殺→回魔', u: '觸發', req: ['s_quick', 's_flow'], d: '魔法打倒怪物時退回 {50}% 精神力。' },
    s_ward:    { t: 2, col: 'b', n: '魔力盾',     k: '用魔力擋', u: '擋傷害', req: ['s_flow'], d: '被動：被打中時依魔力擋傷（魔力越高、熟練越高擋越多，最多約 {40}%）。不消耗精神力；擋下後短時間戰鬥回魔變慢。' },
    s_rune:    { t: 3, col: 'a', n: '符文劍',     k: '普攻帶魔法', u: '觸發', req: ['s_edge', 's_arc'], d: '普攻有 {20}% 機率觸發第一格魔法的屬性追擊（×0.6，不花精神力）。' },
    s_double:  { t: 3, col: 'c', n: '雙重施法',   k: '瞬發＋普攻', u: '觸發', req: ['s_quick', 's_echo'], d: '瞬發魔法放完後，{100}% 機率立刻再普攻一次。' },
    s_burn:    { t: 3, col: 'b', n: '精神燃燒',   k: '不會 Mind Down', u: '觸發', req: ['s_ward'], d: 'Mind Down 時 {100}% 機率不會昏倒，改成扣 20% 最大 HP。' },
    s_ks_magic:{ t: 4, col: 'a', n: '魔劍',       k: '普攻變魔法', u: '普攻', ks: 1, x: 's4', req: ['s_rune', 's_double', 's_burn'], d: '普攻改成魔法傷害：用魔法攻擊算、無視硬甲和 {75}% 防禦（能力照樣長力量和靈巧）。代價：普攻不會暴擊（有「魔法暴擊」就會）。' },
    s_ks_chant:{ t: 4, col: 'b', n: '戰吟',       k: '邊砍邊詠唱', u: '詠唱中出手', ks: 1, x: 's4', req: ['s_rune', 's_double', 's_burn'], d: '詠唱中照樣普攻，每次普攻讓詠唱 −{1} 秒。代價：詠唱不會自己前進（被打照樣可能斷）。' },
    ...require('./branchdata').blade,
    s_cap:     { t: 5, col: 'c', n: '元素共鳴',   k: '弱點連鎖', u: '觸發', cap: 1, req: ['s_ks_magic', 's_ks_chant'], d: '附魔的普攻打中弱點時，追加一次魔法追擊（×{0.8}，不花精神力），而且那次不扣附魔次數。' },
  } },
  chanter: { n: '詠唱者', d: '長詠唱、大魔法，前提是不被打斷。', k: '大魔法', brs: require('./branchdata').BRS.chanter, nodes: {
    c_focus:   { t: 1, col: 'a', n: '專注',       k: '不容易斷', u: '詠唱中被打', d: '詠唱被打斷的機率 −{50}%。' },
    c_short:   { t: 1, col: 'c', n: '縮詠',       k: '詠唱快', u: '施法', d: '詠唱時間 −{25}%。' },
    c_well:    { t: 1, col: 'b', n: '精神之泉',   k: '精神力多', u: '施法', d: '精神力上限 +{30}%、回復 +{100}%。' },
    c_ultra:   { t: 2, col: 'a', n: '超短文',     k: '短詠唱瞬發', u: '瞬發', req: ['c_focus', 'c_short'], d: '詠唱 {2} 秒以內的魔法變成瞬發（縮詠算進去）。' },
    c_crit:    { t: 2, col: 'c', n: '魔法暴擊',   k: '魔法會暴擊', u: '魔法暴擊', req: ['c_short'], d: '魔法可以暴擊（暴擊率是你的 {100}%，暴擊 ×2）。' },
    c_amp:     { t: 2, col: 'b', n: '增幅',       k: '弱點更痛', u: '打中弱點', req: ['c_well', 'c_short'], d: '打中弱點的傷害從 ×1.5 再 +{0.5}。' },
    c_ward:    { t: 3, col: 'a', n: '法陣',       k: '詠唱中減傷', u: '詠唱中被打', req: ['c_focus', 'c_ultra'], d: '詠唱中受到的傷害 −{40}%。' },
    c_chain:   { t: 3, col: 'c', n: '連鎖詠唱',   k: '機率免費重放', u: '觸發', req: ['c_crit', 'c_ultra'], d: '詠唱完成時 {25}% 機率免費再放一次。' },
    c_over:    { t: 3, col: 'b', n: '超載',       k: '滿魔高傷', u: '滿魔施法', req: ['c_amp'], d: '精神力 70% 以上時魔法傷害 +{40}%。' },
    c_ks_free: { t: 4, col: 'a', n: '無盡詠唱',   k: '魔法改冷卻', u: '施法', ks: 1, x: 'c4', req: ['c_ward', 'c_chain', 'c_over'], d: '魔法不花精神力、不會 Mind Down，改成各自冷卻：詠唱秒數 ×{/4} ＋ 精神力 ×{/0.75} 秒（最少 4 秒）。代價：精神力相關的節點（超載、餘韻）都用不到了。' },
    c_ks_flood:{ t: 4, col: 'b', n: '魔力傾注',   k: '灌魔力加威力', u: '灌注', ks: 1, x: 'c4', req: ['c_ward', 'c_chain', 'c_over'], d: '施法時把「保留量」以上的精神力灌一半進去：威力 ×√(灌入 ÷ 消耗)，最多 +{100}%。代價：精神力掉得很快，保留量設太低會 Mind Down。' },
    // 2026-12-07 使用者：並行詠唱太好拿、效果不對。原作是「邊動邊詠唱」的高等技術：改到第 4 層，詠唱中照樣出手
    c_parallel:{ t: 4, col: 'c', n: '並行詠唱',   k: '邊打邊詠唱', u: '詠唱中出手', req: ['c_ward', 'c_chain', 'c_over'], d: '詠唱時不用站著不動：照樣普攻、用武技（不能再放別的魔法），被打也不容易斷（−{100}%），迴避不降低。' },
    ...require('./branchdata').chanter,
    c_cap:     { t: 5, col: 'c', n: '殘響法陣',   k: '留下法陣', u: '法陣', cap: 1, req: ['c_ks_free', 'c_ks_flood'], d: '詠唱 2 秒以上的魔法放完後，原地留下法陣 {6} 秒：每秒對全部的怪造成魔法攻擊 ×0.3（同屬性，吃弱點）。' },
  } },
  ranger: { n: '遊俠', d: '看穿、設陷阱、打斷節奏。', k: '控場和打斷', brs: require('./branchdata').BRS.ranger, nodes: {
    r_scout:   { t: 1, col: 'a', n: '偵查',       k: '看穿弱點', u: '看到蓄力', d: '一眼看出怪物的弱點和特性；怪物的蓄力時間 +{30}%。' },
    r_trap:    { t: 1, col: 'c', n: '陷阱',       k: '陷阱暈', u: '踩到陷阱', d: '新的怪出現時 {30}% 機率踩到陷阱（暈 2 秒）。' },
    r_herb:    { t: 1, col: 'b', n: '野外求生',   k: '藥效好', u: '喝藥', d: '藥水回復 +{25}%，兩波之間回血 +{100}%。' },
    r_eye:     { t: 2, col: 'a', n: '獵人之眼',   k: '打飛行和成群', u: '打飛行或成群的怪', req: ['r_scout'], d: '打飛行的怪命中不降；對成群的怪傷害 +{20}%。' },
    r_pin:     { t: 2, col: 'c', n: '釘住',       k: '打斷→暈', u: '觸發', req: ['r_trap', 'r_scout'], x: 'r2', d: '打斷蓄力時讓牠暈 {2} 秒。' },
    r_snare:   { t: 2, col: 'c', n: '連環陷阱',   k: '陷阱必中', u: '踩到陷阱', req: ['r_trap'], x: 'r2', d: '陷阱改成每一隻新出現的怪都會踩到，但只緩速 {5} 秒（不會暈）。' },
    r_kite:    { t: 2, col: 'b', n: '游擊',       k: '撤退必成', u: '撤退', req: ['r_herb'], d: '撤退成功率 +{100}%（最多必定成功），休息回血 +{100}%。' },
    r_prey:    { t: 3, col: 'a', n: '掠食者',     k: '先殺殘血', u: '出手', req: ['r_eye'], d: '普攻和單體武技改打 HP 最低的怪，傷害 +{15}%。' },
    r_tempo:   { t: 3, col: 'c', n: '節奏',       k: '打斷→再動', u: '觸發', req: ['r_pin', 'r_snare'], d: '打斷蓄力時行動條 +{100}%。' },
    r_hunt:    { t: 3, col: 'b', n: '獵人標記',   k: '同種越打越痛', u: '打倒怪物', req: ['r_kite', 'r_eye'], d: '連續打倒同一種怪，每隻傷害 +{5}%（最多 6 隻，換種類就重來）。' },
    r_ks_volley:{ t: 4, col: 'a', n: '箭雨',      k: '普攻打全體', u: '箭雨', ks: 1, x: 'r4', req: ['r_prey', 'r_tempo', 'r_hunt'], d: '普攻改成打全部的怪（每隻 ×{0.5}）。' },
    r_ks_snipe:{ t: 4, col: 'b', n: '狙擊',       k: '慢而準', u: '狙擊', ks: 1, x: 'r4', req: ['r_prey', 'r_tempo', 'r_hunt'], d: '普攻傷害 +{70}%、必定命中，而且可以打斷蓄力。代價：行動條慢 30%。' },
    ...require('./branchdata').ranger,
    r_cap:     { t: 5, col: 'c', n: '先讀',       k: '自動打斷', u: '觸發', cap: 1, req: ['r_ks_volley', 'r_ks_snipe'], d: '怪物開始蓄力的瞬間，你自動打斷牠（{/15} 秒一次；樓層主的大招也算，打斷不了的除外）。' },
  } },
  // S1（2026-12-08 使用者：「應該也有支援型的職業？回血呀、加速呀」）：祈禱師。效果寫在 priest.js
  priest: { n: '祈禱師', d: '回血、加速、張開聖域；走神罰審判能單刷，走聖域祈禱是團隊定海神針。', k: '治癒和聖光', brs: require('./branchdata').BRS.priest, nodes: {
    p_mend:    { t: 1, col: 'a', n: '祈癒',       k: '殘血自動治療', u: '治療', d: '你或隊友 HP 低於 60% 時，祈禱回復 {12}% 最大 HP（每 {/8} 秒一次，挑最危險的人）。' },
    p_haste:   { t: 1, col: 'c', n: '迅捷祈禱',   k: '全隊加速', u: '祈禱', d: '戰鬥中每 {/20} 秒祈禱一次：你和隊友的行動條 +{25}%。' },
    p_sanct:   { t: 1, col: 'b', n: '聖域',       k: '戰鬥中再生', u: '聖域中每秒', d: '戰鬥中腳下張開聖域：你和隊友每秒回 {0.8}% 最大 HP。' },
    p_purge:   { t: 2, col: 'a', n: '淨化',       k: '治療順便解異常', u: '淨化', req: ['p_mend'], d: '祈癒的時候，順便除掉對方身上的異常（暈眩、流血、燃燒、中毒、緩速、破甲），每次最多 {#2} 種。' },
    p_bless:   { t: 2, col: 'c', n: '祝福',       k: '攻擊加成', u: '戰鬥中每秒', req: ['p_haste'], x: 'p2', d: '戰鬥中你的攻擊、魔法攻擊 +{10}%；隊友的行動條每秒 +{4}%。' },
    p_zeal:    { t: 2, col: 'c', n: '熱誠',       k: '治療→加攻', u: '觸發', req: ['p_haste', 'p_mend'], x: 'p2', d: '每次祈癒之後 {6} 秒內，你的攻擊、魔法攻擊 +20%。' },
    p_ward:    { t: 2, col: 'b', n: '光之帳',     k: '開戰護盾', u: '張開', req: ['p_sanct'], d: '新的一波怪出現時，張開能擋 {12}% 最大 HP 的護盾。' },
    p_revive:  { t: 3, col: 'a', n: '復甦',       k: '拉起倒下的隊友', u: '復甦', req: ['p_purge', 'p_zeal'], d: '隊友倒下時，把他拉回戰場（{30}% HP，每 {/180} 秒一次）。一個人時：致命的一擊改成剩 1 HP、回 {15}% HP（每 {/600} 秒一次）。' },
    p_choir:   { t: 3, col: 'c', n: '聖歌',       k: '祈禱回血', u: '觸發', req: ['p_bless', 'p_zeal'], d: '迅捷祈禱的時候，你和隊友回 {6}% 最大 HP，精神力回 {4}%。' },
    p_judg:    { t: 3, col: 'b', n: '審判',       k: '聖域灼燒怪物', u: '聖域中每秒', req: ['p_ward'], d: '聖域裡的怪物每秒受到你魔法攻擊 ×{0.12} 的光屬性傷害。' },
    p_ks_saint:{ t: 4, col: 'a', n: '聖者',       k: '治療加倍', u: '治療', ks: 1, x: 'p4', req: ['p_revive', 'p_choir', 'p_judg'], d: '祈癒的冷卻減半、回復量 +{50}%，而且 HP 低於 80% 就會治療。代價：你的攻擊、魔法攻擊 −20%。' },
    p_ks_crus: { t: 4, col: 'b', n: '聖戰士',     k: '治療同時打全體', u: '聖光', ks: 1, x: 'p4', req: ['p_revive', 'p_choir', 'p_judg'], d: '祈癒的時候，聖光同時打中全部的怪（魔法攻擊 ×{1}，光屬性）。代價：祈癒的回復量 −30%。' },
    ...require('./branchdata').priest,
    p_cap:     { t: 5, col: 'c', n: '神蹟',       k: '倒下→全隊回滿', u: '神蹟', cap: 1, req: ['p_ks_saint', 'p_ks_crus'], d: '你倒下的瞬間，奇蹟降臨：你和隊友回 {100}% HP、全隊張開 30% 的護盾（每趟下地城一次）。' },
  } },
};
// 組合技：ss 是要的流派（每個 COMBO_NEED 點），lv 是要的等級。觸發時紀錄寫「◆ 組合技・名字！」並計次
const COMBO_NEED = 3;
const COMBOS = {
  x_gb: { ss: ['guard', 'berserk'], n: '狂戰之盾', k: '擺姿態→怒吼', d: '你擺出防禦姿態 → 同時怒吼：接下來 2 次出手 +{40}%（有「怒吼」節點的話，怒吼延長到 4 次）。' },
  x_ga: { ss: ['guard', 'assassin'], n: '影盾', k: '格擋→背刺', d: '你格擋成功 → 立刻閃到牠背後刺一刀（×{1}，必定暴擊）。' },
  x_gs: { ss: ['guard', 'blade'], n: '魔力格擋', k: '擋下→瞬發魔法', d: '你用格擋、架式或槍陣擋下攻擊 → 下一個魔法瞬發，威力 +{30}%（10 秒內）。' },
  x_gr: { ss: ['guard', 'ranger'], n: '守望', k: '打斷→拉仇恨＋減傷', d: '你打斷怪物的蓄力 → 牠轉過來盯著你（組隊時拉仇恨），你接下來 {4} 秒受到的傷害 −30%。挑釁的冷卻 −50%。' },
  x_cg: { ss: ['chanter', 'guard'], n: '聖壁', k: '詠唱→自帶姿態', d: '你開始詠唱 → 自動擺出防禦姿態撐到詠唱結束；詠唱完成時回 {5}% HP。' },
  x_ab: { ss: ['assassin', 'berserk'], n: '血宴', k: '殺流血怪→回血', d: '你打倒流血中的怪 → 回 {8}% HP，下一次出手 +30%。' },
  x_as: { ss: ['assassin', 'blade'], n: '魔毒', k: '屬性暴擊→上狀態', d: '你的附魔普攻暴擊 → {100}% 機率附加那個屬性的狀態：火燃燒、雷暈 1 秒、冰緩速、闇破甲、風／光流血。' },
  x_ac: { ss: ['assassin', 'chanter'], n: '無聲詠唱', k: '閃避→瞬發暴擊魔法', d: '你閃避或從隱身出手 → 下一個魔法瞬發而且必定暴擊（暴擊傷害 {100}%，10 秒內）。' },
  x_ar: { ss: ['assassin', 'ranger'], n: '伏擊', k: '踩陷阱→搶攻暴擊', d: '怪物踩到你的陷阱 → 你的行動條立刻充滿，下一擊必定暴擊（傷害 +{30}%）。' },
  x_bs: { ss: ['berserk', 'blade'], n: '爆炎刃', k: '殘血附魔→爆炸', d: '你 HP 50% 以下時，附魔的普攻打中 → 炸開，波及全部的怪（×{0.5}，同屬性）。' },
  x_bc: { ss: ['berserk', 'chanter'], n: '狂詠', k: '殘血→快詠唱', d: '你 HP 每少 10% → 詠唱快 {6}%；詠唱中被打，{25}% 的傷害改扣精神力（1 點擋 2 點）。' },
  x_br: { ss: ['berserk', 'ranger'], n: '困獸', k: '打被困的怪→加速', d: '你打中踩過陷阱或緩速中的怪 → 傷害 +{30}%，行動條 +{15}%。' },
  x_sc: { ss: ['blade', 'chanter'], n: '雙重詠唱', k: '施法→普攻追擊', d: '你施放屬性魔法 → 下一次普攻追加同屬性追擊（魔攻 ×{0.6}）；每普攻 3 次 → 下一個魔法不花精神力。' },
  x_sr: { ss: ['blade', 'ranger'], n: '元素陷阱', k: '陷阱→屬性爆炸', d: '怪物踩到你的陷阱 → 陷阱爆出第一格魔法的屬性（魔攻 ×{1}，吃弱點，不花精神力）。' },
  x_cr: { ss: ['chanter', 'ranger'], n: '陣地', k: '控住的怪吃魔法', d: '你的魔法打中暈眩或緩速中的怪 → 傷害 +{30}%，緩速延長 2 秒；緩速中的怪打中你不會打斷詠唱。' },
  // 三流派
  t_gbc: { ss: ['guard', 'berserk', 'chanter'], n: '不滅聖戰', k: '倒下→聖戰', d: 'HP 歸零時 → 不會倒下，進入 {5} 秒「聖戰」：無敵、魔法瞬發；結束時回 30% HP。每趟下地城一次。' },
  t_arb: { ss: ['assassin', 'ranger', 'blade'], n: '三重奏', k: '陷阱＋弱點＋暴擊→處決', d: '同一隻怪：踩過你的陷阱、被你打中弱點、又被你暴擊 → 一般的怪 {100}% 機率直接處決；樓層主那一擊 ×{3}。' },
  t_grc: { ss: ['guard', 'ranger', 'chanter'], n: '要塞術陣', k: '擺姿態→術陣', d: '你擺出防禦姿態 → 腳下展開術陣 {6} 秒：怪物緩速，隊友受到的傷害 −30%。' },
  t_bab: { ss: ['berserk', 'assassin', 'blade'], n: '修羅道', k: '連殺疊層', d: '你打倒怪物 → 修羅道 +1 層（最多 10）：每層傷害 +{5}%、行動條 +3%；被打中 → 層數掉一半。' },
};
Object.assign(COMBOS, require('./branchcombos').BCOMBOS); // S4 分支組合技
const NODE = {}; // 節點 key → { s: 流派（組合是 'combo'）, ...}
for (const [s, S] of Object.entries(STYLES)) for (const [k, x] of Object.entries(S.nodes)) NODE[k] = { ...x, s, lv: (x.br ? TIER_LV_BR : TIER_LV)[x.t], tneed: (x.br ? TIER_NEED_BR : TIER_NEED)[x.t] };
for (const [k, x] of Object.entries(COMBOS)) NODE[k] = { ...x, s: 'combo', t: 0, u: '觸發', lv: x.lv || (x.ss.length > 2 ? 3 : 2), need: x.bn ? {} : Object.fromEntries(x.ss.map((s) => [s, COMBO_NEED])) };
// 熟練度：升到 V 要累積的次數（依觸發頻率分；見 sim 的計數）
const MX_DEF = 3000;
// 熟練度：觸發幾次（或幾秒）到 V。大約是「一直用它」16 小時的量（sim 量出來的每小時次數 ×16）；很少觸發的保命節點用次數算
const MX = {
  // S4 分支組合技
  y_shadeback: 600, y_holywall: 600, y_venomtrap: 3000, y_bloodprayer: 3000, y_hunt: 5000, y_runearrow: 3000, y_venomwind: 600, y_spiritguard: 600, y_chainedge: 3000, y_toxicblood: 6000,
  y_marked: 3000, y_warcry: 300, y_holyfire: 3000, y_holyblade: 5000, y_stormfield: 300, y_unbroken: 1500, y_spiritvolley: 3000, y_mirage: 600, z_bastion: 1500, z_bladestorm: 1500,
  // 每一下、每一隻都會算的
  a_ambush: 28000, a_cap: 32000, a_chain: 32000, a_feint: 32000, b_charge: 27000, b_lust: 24000, r_prey: 20000, r_snare: 25000,
  s_flow: 23000, s_ks_magic: 22000, b_ks_thirst: 20000, r_ks_snipe: 15000, s_ward: 3600, r_hunt: 10000, r_eye: 6500, g_stagger: 6400,
  g_grudge: 5000, s_edge: 5000, x_br: 5000, g_vigor: 5000, b_thick: 4000, b_frenzy: 4000, s_quick: 3000, s_infuse: 3000, a_exec: 3000,
  // 施法、武技、擋下
  c_ks_flood: 3500, c_ks_free: 2800, s_rune: 2500, c_parallel: 2200, c_ward: 2200, c_short: 2000, r_trap: 5000, g_ks_venge: 2000,
  c_over: 1600, c_well: 1600, g_wall: 1600, g_bash: 1600, c_amp: 1500, c_focus: 1500, s_arc: 1500, c_cap: 1400, a_rend: 1400, r_herb: 1400,
  g_ks_fort: 1800, r_ks_volley: 500, b_rage: 1000, x_cr: 1000, x_ar: 30000, t_bab: 13000, s_ks_chant: 3000, c_ultra: 1500, b_roar: 600,
  // 比較少觸發的
  g_block: 1800, a_shadow: 600, a_ks_dance: 600, x_ab: 600, x_sc: 600, x_bs: 600, x_sr: 600, s_cap: 600, x_ga: 500, a_slip: 400, c_crit: 400,
  b_ks_mad: 600, b_storm: 400, a_venom: 1200, a_mark: 300, a_ks_toxin: 300, b_cap: 300, g_brace: 300, g_cover: 300, r_kite: 300,
  s_echo: 300, s_double: 300, x_gb: 300, x_cg: 300, x_bc: 300, x_as: 300, c_chain: 250, b_numb: 200, b_cleave: 200, t_grc: 200,
  x_gs: 150, x_gr: 150, x_ac: 150, r_pin: 120, r_tempo: 120, r_cap: 120, r_scout: 120, t_arb: 100,
  // 祈禱師（S1）：祈癒、聖域這類每秒或每幾秒的照時間算
  p_sanct: 20000, p_bless: 20000, p_judg: 20000, p_haste: 2500, p_choir: 2500, p_mend: 3000, p_purge: 800, p_zeal: 3000, p_ward: 3000, p_ks_saint: 3000, p_ks_crus: 3000, p_revive: 60, p_cap: 30,
  // 保命：一趟最多一兩次
  g_cap: 60, g_last: 40, b_undying: 40, a_vanish: 40, g_auto: 40, s_burn: 40, t_gbc: 30,
};
for (const k of Object.keys(NODE)) NODE[k].mx = MX[k] || MX_DEF;
// 說明的數字照熟練度換算：{v} ×m、{/v} ÷m、{#v} 取整數（至少 1）
const fnum = (x) => (Math.abs(x) >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10));
function fmtD(d, m) {
  return String(d).replace(/\{([\/#]?)([\d.]+)\}/g, (_, t, v) => (t === '/' ? fnum(+v / m) : t === '#' ? String(Math.max(1, Math.round(+v * m))) : fnum(+v * m)));
}
const NODE_RENAME = {};
const STYLE_RESET = 1000; // 重置每點的法利

module.exports = { TIER_NEED_BR, TIER_LV_BR, SPELL_RANK, SPELL_RANK_K, SPELL_CAT, SPELL_SLOTS, SPELL_R, R_N, BOOK_CAT, BOOK_TIER, DUP_MXP, ELEM, TAGS, STATUS, BUFFS, CONDS, ACTS, GAM_MIN, GAM_MAX, ARTS, ART_ORDER, SPELLS, SPELL_MAX, MIND_DOWN, TIER_NEED, TIER_LV, RANK_K, RANK_AT, RANK_N, STYLES, COMBOS, COMBO_NEED, NODE, MX, NODE_RENAME, STYLE_RESET, fmtD };
