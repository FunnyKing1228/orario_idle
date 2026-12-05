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
  stun:   { n: '暈眩', bad: 1 },
  bleed:  { n: '流血', bad: 1 },
  burn:   { n: '燃燒', bad: 1 },
  poison: { n: '中毒', bad: 1 },
  slow:   { n: '緩速', bad: 1 },
  sunder: { n: '破甲', bad: 1 },
  // 玩家的增益
  guard:  { n: '防禦姿態' },
  stance: { n: '架式' },
  brace:  { n: '槍陣' },
  wall:   { n: '鐵壁' },
  blur:   { n: '殘影' },
  shield: { n: '護盾' },
  haste:  { n: '疾風' },
  might:  { n: '戰意' },
  infuse: { n: '附魔' },
  roar:   { n: '怒吼' },
  undying:{ n: '不死' },
  stagger:{ n: '卸力' },
  hide:   { n: '隱身' },
  mad:    { n: '狂化' },
  qcast:  { n: '瞬發' },
  circle: { n: '法陣' },
};
// 戰術清單「身上沒有某個增益」可以選的
const BUFFS = ['guard', 'stance', 'brace', 'wall', 'blur', 'shield', 'haste', 'might', 'infuse'];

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
  tgStrong: { n: '目標是強化種／稀有／Boss' },
  tgWeak:   { n: '目標弱', p: 'el' },
  tgStun:   { n: '目標暈眩中' },
  tgTag:    { n: '目標特性是', p: 'tag' },
  ready:    { n: '冷卻好了：', p: 'skill' },
  noBuff:   { n: '身上沒有', p: 'buff' },
  // 組隊（有隊友時才會成立）
  allyHpLt: { n: '有隊友 HP <', p: 'pct' },
  allyHit:  { n: '有怪在打隊友' },
};
// 行動：attack、guard、potion、flee，加上 art:<key>、spell:<key>
const ACTS = {
  attack: { n: '普攻' },
  guard:  { n: '防禦姿態' },
  potion: { n: '喝藥' },
  flee:   { n: '撤退' },
  taunt:  { n: '挑釁' },   // 組隊或樓層主戰：把怪物的注意力全部拉到自己身上（14 秒一次）
};
const GAM_MIN = 4, GAM_MAX = 8; // Lv1 有 4 格，每升一級 +1，最多 8 格

// ---------------- 武技：每種武器 5 招，靠熟練度解鎖 ----------------
// m：要多少熟練度（用那種武器出手一次 +1）；cd：冷卻秒數
// 效果寫在 arts.js 的 ART_FX（同一個 key）
const ARTS = {
  // 短刀：快、單體、暈和背刺
  d_twin:   { w: 'dagger', n: '連刺',   m: 100,   cd: 8,  d: '一口氣刺三下（每下 ×0.5）。' },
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
  // 流派：盾衛的盾牌猛擊（要盾，任何武器）
  g_bash:   { w: 'any',    n: '盾牌猛擊', m: 0,   cd: 14, d: '用盾撞過去（×0.6），暈 2 秒，可以打斷蓄力。要拿盾。', int: 1, node: 'g_bash' },
};
const ART_ORDER = { dagger: ['d_twin', 'd_pin', 'd_back', 'd_rend', 'd_blur'], sword: ['s_iron', 's_whirl', 's_stance', 's_pommel', 's_cross'],
  heavy: ['h_quake', 'h_charge', 'h_sunder', 'h_wall', 'h_crush'], spear: ['p_lunge', 'p_sweep', 'p_brace', 'p_impale', 'p_star'] };

// ---------------- 魔法（最多 3 格）----------------
// t：hit 單體、aoe 範圍、heal 治療、buff 增益、shield 結界；k：威力（魔法攻擊的倍數）
// ch：詠唱秒數（0 是超短文詠唱，瞬發）；mp：精神力；st：附加狀態；int：打斷蓄力
// aw：覺醒條件（更新恩惠時看）；grim：魔導書價格（沒有就買不到）
const SPELLS = {
  spark:   { n: '火花',     el: 'fire',    t: 'hit',    k: 1.0, ch: 0,   mp: 3,  st: { burn: [.3, 5] }, grim: 6000,
    d: '超短文詠唱。指尖彈出火花（×1.0），30% 燃燒。', chant: '燃。',
    aw: { c: 'kill', need: 3000, hint: '打倒成千的怪物，身體記住了火的溫度……' } },
  lance:   { n: '焰槍',     el: 'fire',    t: 'hit',    k: 2.6, ch: 2.5, mp: 8,  st: { burn: [1, 6] }, grim: 22000,
    d: '火焰凝成長槍（×2.6），燃燒 6 秒。', chant: '紅蓮之芯，貫穿吧——' },
  blaze:   { n: '爆炎陣',   el: 'fire',    t: 'aoe',    k: 1.6, ch: 4,   mp: 14, st: { burn: [.6, 5] }, grim: 70000,
    d: '腳下展開火焰的陣（全體 ×1.6），可能燃燒。', chant: '灰燼之環、焦土之誓，此處化為熔爐——' },
  bolt:    { n: '雷矢',     el: 'thunder', t: 'hit',    k: .8,  ch: 0,   mp: 4,  int: 1, st: { stun: [1, 1] },
    d: '超短文詠唱。一道小小的雷（×0.8），暈 1 秒，可以打斷蓄力。', chant: '迸。',
    aw: { c: 'int', need: 150, hint: '一次又一次打斷怪物的蓄力……' } },
  thunder: { n: '天雷',     el: 'thunder', t: 'aoe',    k: 1.4, ch: 4,   mp: 16, int: 1, st: { stun: [.7, 1.5] }, grim: 90000,
    d: '雷從天花板落下（全體 ×1.4），可能暈 1.5 秒。', chant: '雲在岩之上，雷在雲之上，落下吧——' },
  spike:   { n: '冰棘',     el: 'ice',     t: 'hit',    k: 1.8, ch: 2,   mp: 7,  st: { slow: [1, 5] }, grim: 15000,
    d: '地面竄出冰刺（×1.8），緩速 5 秒。', chant: '凍土啊，刺穿牠——' },
  frost:   { n: '霜環',     el: 'ice',     t: 'aoe',    k: 1.0, ch: 3,   mp: 11, st: { slow: [1, 6] },
    d: '冷氣擴散開來（全體 ×1.0），全部緩速 6 秒。', chant: '冬之吐息，停下牠們的腳——',
    aw: { c: 'hit', need: 6000, hint: '在無數次的攻擊下保持冷靜……' } },
  gale:    { n: '疾風',     el: 'wind',    t: 'buff',   k: 0,   ch: 1.5, mp: 8,  buff: ['haste', 20],
    d: '風纏在身上：20 秒內行動條 +35%。', chant: '風啊，借我腳步——',
    aw: { c: 'ev', need: 1500, hint: '閃過一千次攻擊，身體比風還輕……' } },
  blade:   { n: '風刃',     el: 'wind',    t: 'hit',    k: 1.6, ch: 1.5, mp: 6,  grim: 25000,
    d: '看不見的刀（×1.6），對飛行的怪 ×2。', chant: '割裂吧，無形之刃——' },
  heal:    { n: '治癒之光', el: 'light',   t: 'heal',   k: .4,  ch: 3,   mp: 12, grim: 30000,
    d: '回復 40% HP，清除流血、燃燒、中毒。', chant: '溫柔的光，闔上這道傷口——',
    aw: { c: 'pot', need: 300, hint: '喝了數不清的藥水……身體想要自己痊癒。' } },
  aegis:   { n: '聖盾',     el: 'light',   t: 'shield', k: .25, ch: 2.5, mp: 10, grim: 40000,
    d: '光之結界：擋下 25% 最大 HP 的傷害，20 秒。', chant: '白銀之壁，守護我——' },
  rot:     { n: '闇蝕',     el: 'dark',    t: 'hit',    k: 1.3, ch: 2.5, mp: 9,  st: { sunder: [1, 8] }, drain: .3,
    d: '黑暗啃蝕目標（×1.3），破甲 8 秒，吸取 30% 傷害回復 HP。', chant: '吞噬吧，黑之顎——',
    aw: { c: 'near', need: 5, hint: '一次次在瀕死邊緣活下來……' } },
  bind:    { n: '影縛',     el: 'dark',    t: 'hit',    k: .5,  ch: 1.5, mp: 8,  int: 1, st: { stun: [1, 3] }, grim: 35000,
    d: '影子纏住目標（×0.5），暈 3 秒，可以打斷蓄力。', chant: '影啊，纏住牠的腳——' },
};
const SPELL_MAX = 3;
const MIND_DOWN = 6;     // Mind Down 昏倒幾秒

// ---------------- 流派樹：6 個流派 × 13 個節點，加上 10 個「組合」節點 ----------------
// 每個節點 1 點。t：層（1–5）；col：排在哪一欄（a 左、c 中、b 右）；req：要先學會其中一個（任一）
// x：同一組只能選一個（二選一）；ks：關鍵節點（改規則，常有代價）；cap：頂點（要 Lv.2）；k：一句話（組合摘要用）
// 層的門檻：在那個流派投入的點數（TIER_NEED[t]）。組合節點（s: 'combo'）：need 是兩個流派各要幾點，不算進任何流派。
const TIER_NEED = [0, 0, 2, 4, 6, 8];
const CAP_LV = 2;
const STYLES = {
  guard: { n: '盾衛', d: '擋下、承受、還手；組隊時替大家扛。', k: '扛傷害的前衛', nodes: {
    g_block:   { t: 1, col: 'a', n: '盾反',       k: '格擋反擊', d: '格擋率 +4%；格擋成功時反擊（×0.6）並打斷蓄力。' },
    g_wall:    { t: 1, col: 'c', n: '不動如山',   k: '姿態反彈', d: '防禦姿態的減傷從 60% 變 80%，姿態中被打會反彈 30% 傷害。' },
    g_brace:   { t: 1, col: 'b', n: '硬撐',       k: '硬吃蓄力', d: '蓄力重擊和魔法對你的傷害 −35%。' },
    g_bash:    { t: 2, col: 'a', n: '盾牌猛擊',   k: '盾擊打斷', req: ['g_block'], d: '學會武技「盾牌猛擊」：要拿盾，暈 2 秒、打斷蓄力。' },
    g_vigor:   { t: 2, col: 'c', n: '鐵壁之軀',   k: '姿態回血', req: ['g_wall', 'g_brace'], x: 'g2', d: '防禦姿態、架式、槍陣、鐵壁期間每秒回 2% HP。' },
    g_cover:   { t: 2, col: 'c', n: '掩護',       k: '替隊友挨打', req: ['g_wall', 'g_block'], x: 'g2', d: '怪物要打 HP 不到 50% 的隊友時，你衝過去替他挨這一下（吃你的防禦和姿態）。一個人時：防禦姿態多撐 1.5 秒。' },
    g_auto:    { t: 2, col: 'b', n: '本能防禦',   k: '自動防禦', req: ['g_brace'], d: 'HP 掉到 35% 以下時自動擺出防禦姿態（20 秒一次）。' },
    g_grudge:  { t: 3, col: 'a', n: '以牙還牙',   k: '挨打蓄力', req: ['g_bash', 'g_vigor'], d: '每被打中一次，下一次出手 +15%（最多 5 層）。' },
    g_last:    { t: 3, col: 'c', n: '最後防線',   k: '免死一次', req: ['g_cover', 'g_auto'], d: '致命的一擊改成剩 1 HP，並得到 30% HP 的護盾（每 5 分鐘一次）。' },
    g_stagger: { t: 3, col: 'b', n: '卸力',       k: '傷害分攤', req: ['g_auto', 'g_vigor'], d: '受到的傷害有 30% 改成 4 秒內慢慢扣。' },
    g_ks_fort: { t: 4, col: 'a', n: '要塞',       k: '不閃，全部用擋的', ks: 1, x: 'g4', req: ['g_grudge', 'g_last', 'g_stagger'], d: '你不再閃避：原本的迴避率全部變成格擋率（沒拿盾也能用武器架開，最多 75%），格擋擋下的傷害從 70% 變 85%。魔法照樣擋不了。' },
    g_ks_venge:{ t: 4, col: 'b', n: '復仇',       k: '挨的打→武技爆發', ks: 1, x: 'g4', req: ['g_grudge', 'g_last', 'g_stagger'], d: '受到的傷害累積起來（最多 60% 最大 HP，防禦姿態中累積加倍）；下一次武技把累積的全部當成額外傷害打出去。' },
    g_cap:     { t: 5, col: 'c', n: '不落',       k: '姿態彈反蓄力', cap: 1, req: ['g_ks_fort', 'g_ks_venge'], d: '防禦姿態中被蓄力攻擊打中：傷害 −80%，反擊（×1.5）並讓牠暈 2 秒（樓層主也會硬直一下）。' },
  } },
  assassin: { n: '刺客', d: '閃開、找空隙、一刀斃命。', k: '閃避和暴擊', nodes: {
    a_slip:    { t: 1, col: 'a', n: '閃身',       k: '閃避反擊', d: '閃避後立刻白打一下（×0.5）。' },
    a_ambush:  { t: 1, col: 'c', n: '先制',       k: '開場搶攻', d: '新的怪出現時，你的行動條 +30%。' },
    a_rend:    { t: 1, col: 'b', n: '割傷',       k: '暴擊流血', d: '暴擊會讓目標流血。' },
    a_shadow:  { t: 2, col: 'a', n: '影步',       k: '更會閃', req: ['a_slip'], d: '迴避 +6%，但被打中時傷害 +10%。' },
    a_exec:    { t: 2, col: 'c', n: '處決',       k: '收尾', req: ['a_rend', 'a_ambush'], x: 'a2', d: '目標 HP 低於 25% 時傷害 +50%。' },
    a_feint:   { t: 2, col: 'c', n: '虛招',       k: '開場必暴', req: ['a_ambush', 'a_slip'], x: 'a2', d: '對還沒出過手的怪（剛出現的）必定暴擊。' },
    a_venom:   { t: 2, col: 'b', n: '淬毒',       k: '流血疊層', req: ['a_rend'], d: '流血可以疊到 3 層。' },
    a_vanish:  { t: 3, col: 'a', n: '消失',       k: '瀕死必閃', req: ['a_shadow'], d: 'HP 低於 25% 時，下一次攻擊必定閃開（30 秒一次）。' },
    a_chain:   { t: 3, col: 'c', n: '連殺',       k: '殺了再動', req: ['a_exec', 'a_feint'], d: '打倒怪物時行動條立刻充滿。' },
    a_mark:    { t: 3, col: 'b', n: '看破',       k: '控場必暴', req: ['a_venom', 'a_exec'], d: '對暈眩、緩速中的目標必定暴擊。' },
    a_ks_dance:{ t: 4, col: 'a', n: '死之舞',     k: '閃避流', ks: 1, x: 'a4', req: ['a_vanish', 'a_chain', 'a_mark'], d: '迴避上限從 50% 變 75%；每次閃避，行動條 +15%。代價：被打中時傷害 +30%。' },
    a_ks_toxin:{ t: 4, col: 'b', n: '毒師',       k: '流血流', ks: 1, x: 'a4', req: ['a_vanish', 'a_chain', 'a_mark'], d: '流血最多疊 5 層（淬毒是 3 層）。代價：被打中時傷害 +15%（毒的味道讓怪物更兇）。' },
    a_cap:     { t: 5, col: 'c', n: '無影',       k: '殺→隱身', cap: 1, req: ['a_ks_dance', 'a_ks_toxin'], d: '打倒怪物後隱身 3 秒：這段時間怪物打不到你，下一次攻擊 ×1.8 而且必定暴擊。' },
  } },
  berserk: { n: '狂戰士', d: '用血換傷害。', k: '殘血爆發', nodes: {
    b_thick:   { t: 1, col: 'a', n: '厚皮',       k: '耐打', d: 'HP +12%，暈眩時間減半。' },
    b_cleave:  { t: 1, col: 'c', n: '豪砍',       k: '波及', d: '普攻有 30% 機率波及第二隻怪（×0.5）。' },
    b_frenzy:  { t: 1, col: 'b', n: '狂亂',       k: '挨打加速', d: '被打中時行動條 +20%。' },
    b_lust:    { t: 2, col: 'a', n: '嗜血',       k: '殺怪回血', req: ['b_thick'], d: '打倒怪物回 5% HP。' },
    b_roar:    { t: 2, col: 'c', n: '怒吼',       k: '防禦→怒吼', req: ['b_cleave', 'b_frenzy'], x: 'b2', d: '「防禦姿態」變成怒吼：接下來 3 次出手 +40%，但這段期間受到的傷害 +20%。' },
    b_charge:  { t: 2, col: 'c', n: '衝鋒',       k: '開場衝撞', req: ['b_cleave', 'b_thick'], x: 'b2', d: '新的怪出現時，你衝上去先砍一下（×0.8），30% 機率把牠撞暈 1 秒。' },
    b_rage:    { t: 2, col: 'b', n: '血怒',       k: '殘血高傷', req: ['b_frenzy'], d: '每少 10% HP 傷害 +7%，但藥水效果減半。' },
    b_undying: { t: 3, col: 'a', n: '不死',       k: '倒下前反撲', req: ['b_lust'], d: 'HP 歸零時以 1 HP 撐 5 秒，這段時間打倒怪物就回 30% HP（每 3 分鐘一次）。' },
    b_storm:   { t: 3, col: 'c', n: '暴風',       k: '定期全體', req: ['b_roar', 'b_charge'], d: '每第 4 次普攻變成全體攻擊。' },
    b_numb:    { t: 3, col: 'b', n: '痛覺麻痺',   k: '不怕異常', req: ['b_rage'], d: '暈眩無效；流血、燃燒、中毒的傷害減半。' },
    b_ks_thirst:{ t: 4, col: 'a', n: '血之渴望',  k: '吸血', ks: 1, x: 'b4', req: ['b_undying', 'b_storm', 'b_numb'], d: '你打出的所有傷害回復 8% 給自己。代價：不能擺防禦姿態（也不能怒吼），藥水效果 −50%。' },
    b_ks_mad:  { t: 4, col: 'b', n: '狂化',       k: '殘血狂化', ks: 1, x: 'b4', req: ['b_undying', 'b_storm', 'b_numb'], d: 'HP 50% 以下狂化：行動條 +30%、傷害 +25%。代價：狂化中戰術清單的「撤退」無效，「喝藥」要 HP 25% 以下才會喝。' },
    b_cap:     { t: 5, col: 'c', n: '修羅',       k: '殘血連擊', cap: 1, req: ['b_ks_thirst', 'b_ks_mad'], d: 'HP 30% 以下時，每次普攻和武技都多砍一下（×0.6）。不死的冷卻從 3 分鐘變 90 秒。' },
  } },
  blade: { n: '魔法劍士', d: '劍和魔法交替，互相加速。', k: '劍與魔法交替', nodes: {
    s_infuse:  { t: 1, col: 'a', n: '附魔',       k: '魔法→屬性普攻', d: '施放屬性魔法後，接下來 3 次普攻帶那個屬性（吃弱點和抗性）。' },
    s_quick:   { t: 1, col: 'c', n: '劍速詠唱',   k: '砍→快詠唱', d: '每次普攻讓下一個魔法的詠唱 −0.6 秒（最多 −2.4 秒）。' },
    s_flow:    { t: 1, col: 'b', n: '魔力循環',   k: '砍→回魔', d: '普攻命中回 1 點精神力。' },
    s_edge:    { t: 2, col: 'a', n: '魔刃',       k: '魔力加武技', req: ['s_infuse'], x: 's2', d: '武技傷害加上魔力（每 100 魔力 +12%）。' },
    s_arc:     { t: 2, col: 'a', n: '屬性看破',   k: '附魔追弱點', req: ['s_infuse'], x: 's2', d: '附魔時，普攻自動換成目標弱的屬性（從你會的魔法裡挑）；附魔次數 +2。' },
    s_echo:    { t: 2, col: 'c', n: '餘韻',       k: '魔法殺→回魔', req: ['s_quick', 's_flow'], d: '魔法打倒怪物時退回一半精神力。' },
    s_ward:    { t: 2, col: 'b', n: '魔力盾',     k: '用魔力擋', req: ['s_flow'], d: '被打中時用精神力擋傷害（1 點擋 3 點，最多擋一半）。' },
    s_rune:    { t: 3, col: 'a', n: '符文劍',     k: '普攻帶魔法', req: ['s_edge', 's_arc'], d: '普攻有 20% 機率觸發第一格魔法的屬性追擊（×0.6，不花精神力）。' },
    s_double:  { t: 3, col: 'c', n: '雙重施法',   k: '瞬發＋普攻', req: ['s_quick', 's_echo'], d: '超短文魔法放完後立刻再普攻一次。' },
    s_burn:    { t: 3, col: 'b', n: '精神燃燒',   k: '不會 Mind Down', req: ['s_ward'], d: 'Mind Down 時不會昏倒，改成扣 20% 最大 HP。' },
    s_ks_magic:{ t: 4, col: 'a', n: '魔劍',       k: '普攻變魔法', ks: 1, x: 's4', req: ['s_rune', 's_double', 's_burn'], d: '普攻改成魔法傷害：用魔法攻擊算、無視硬甲和大部分防禦（能力照樣長力量和靈巧）。代價：普攻不會暴擊（有「魔法暴擊」就會）。' },
    s_ks_chant:{ t: 4, col: 'b', n: '戰吟',       k: '邊砍邊詠唱', ks: 1, x: 's4', req: ['s_rune', 's_double', 's_burn'], d: '詠唱中照樣普攻。詠唱不會自己前進，改成每次普攻讓詠唱 −1 秒（被打照樣可能斷）。' },
    s_cap:     { t: 5, col: 'c', n: '元素共鳴',   k: '弱點連鎖', cap: 1, req: ['s_ks_magic', 's_ks_chant'], d: '附魔的普攻打中弱點時，追加一次魔法追擊（×0.8，不花精神力），而且那次不扣附魔次數。' },
  } },
  chanter: { n: '詠唱者', d: '長詠唱、大魔法，前提是不被打斷。', k: '大魔法', nodes: {
    c_focus:   { t: 1, col: 'a', n: '專注',       k: '不容易斷', d: '詠唱被打斷的機率減半。' },
    c_short:   { t: 1, col: 'c', n: '縮詠',       k: '詠唱快', d: '詠唱時間 −25%。' },
    c_well:    { t: 1, col: 'b', n: '精神之泉',   k: '精神力多', d: '精神力上限 +30%、回復 ×2。' },
    c_parallel:{ t: 2, col: 'a', n: '並行詠唱',   k: '詠唱不斷', req: ['c_focus'], x: 'c2', d: '詠唱不會被打斷，詠唱中的迴避也不會降低。' },
    c_ultra:   { t: 2, col: 'a', n: '超短文',     k: '短詠唱瞬發', req: ['c_focus', 'c_short'], x: 'c2', d: '詠唱 2 秒以內的魔法變成瞬發（縮詠算進去）。代價：這些魔法威力 −25%。' },
    c_crit:    { t: 2, col: 'c', n: '魔法暴擊',   k: '魔法會暴擊', req: ['c_short'], d: '魔法可以暴擊（暴擊 ×2）。' },
    c_amp:     { t: 2, col: 'b', n: '增幅',       k: '弱點更痛', req: ['c_well', 'c_short'], d: '打中弱點的傷害從 ×1.5 變 ×2。' },
    c_ward:    { t: 3, col: 'a', n: '法陣',       k: '詠唱中減傷', req: ['c_parallel', 'c_ultra'], d: '詠唱中受到的傷害 −40%。' },
    c_chain:   { t: 3, col: 'c', n: '連鎖詠唱',   k: '機率免費重放', req: ['c_crit', 'c_ultra'], d: '詠唱完成時 25% 機率免費再放一次。' },
    c_over:    { t: 3, col: 'b', n: '超載',       k: '滿魔高傷', req: ['c_amp'], d: '精神力 70% 以上時魔法傷害 +40%。' },
    c_ks_free: { t: 4, col: 'a', n: '無盡詠唱',   k: '魔法改冷卻', ks: 1, x: 'c4', req: ['c_ward', 'c_chain', 'c_over'], d: '魔法不花精神力、不會 Mind Down；改成每個魔法各自冷卻（詠唱秒數 ×4 ＋ 精神力 ×0.75 秒，最少 4 秒）。' },
    c_ks_flood:{ t: 4, col: 'b', n: '魔力傾注',   k: '灌魔力加威力', ks: 1, x: 'c4', req: ['c_ward', 'c_chain', 'c_over'], d: '施法時把「保留量」以上的精神力灌一半進去：威力 ×√(灌入 ÷ 消耗)，最多 ×2。保留量設太低會 Mind Down。' },
    c_cap:     { t: 5, col: 'c', n: '殘響法陣',   k: '留下法陣', cap: 1, req: ['c_ks_free', 'c_ks_flood'], d: '詠唱 2 秒以上的魔法放完後，原地留下法陣 6 秒：每秒對全部的怪造成魔法攻擊 ×0.3（同屬性，吃弱點）。' },
  } },
  ranger: { n: '遊俠', d: '看穿、設陷阱、打斷節奏。', k: '控場和打斷', nodes: {
    r_scout:   { t: 1, col: 'a', n: '偵查',       k: '看穿弱點', d: '一眼看出怪物的弱點和特性；怪物的蓄力時間 +30%。' },
    r_trap:    { t: 1, col: 'c', n: '陷阱',       k: '陷阱暈', d: '新的怪出現時 30% 機率踩到陷阱（暈 2 秒）。' },
    r_herb:    { t: 1, col: 'b', n: '野外求生',   k: '藥效好', d: '藥水回復 +25%，兩波之間回血 ×2。' },
    r_eye:     { t: 2, col: 'a', n: '獵人之眼',   k: '打飛行和成群', req: ['r_scout'], d: '打飛行的怪命中不降；對成群的怪傷害 +20%。' },
    r_pin:     { t: 2, col: 'c', n: '釘住',       k: '打斷→暈', req: ['r_trap', 'r_scout'], x: 'r2', d: '打斷蓄力時讓牠暈 2 秒。' },
    r_snare:   { t: 2, col: 'c', n: '連環陷阱',   k: '陷阱必中', req: ['r_trap'], x: 'r2', d: '陷阱改成每一隻新出現的怪都會踩到，但只緩速 5 秒（不會暈）。' },
    r_kite:    { t: 2, col: 'b', n: '游擊',       k: '撤退必成', req: ['r_herb'], d: '撤退必定成功，休息回血 ×2。' },
    r_prey:    { t: 3, col: 'a', n: '掠食者',     k: '先殺殘血', req: ['r_eye'], d: '普攻和單體武技改打 HP 最低的怪，傷害 +15%。' },
    r_tempo:   { t: 3, col: 'c', n: '節奏',       k: '打斷→再動', req: ['r_pin', 'r_snare'], d: '打斷蓄力時行動條立刻充滿。' },
    r_hunt:    { t: 3, col: 'b', n: '獵人標記',   k: '同種越打越痛', req: ['r_kite', 'r_eye'], d: '連續打倒同一種怪，每隻傷害 +5%（最多 +30%，換種類就重來）。' },
    r_ks_volley:{ t: 4, col: 'a', n: '箭雨',      k: '普攻打全體', ks: 1, x: 'r4', req: ['r_prey', 'r_tempo', 'r_hunt'], d: '普攻改成打全部的怪（每隻 ×0.5）。武技不受影響。' },
    r_ks_snipe:{ t: 4, col: 'b', n: '狙擊',       k: '慢而準', ks: 1, x: 'r4', req: ['r_prey', 'r_tempo', 'r_hunt'], d: '行動條慢 30%；普攻 ×1.7、必定命中，而且可以打斷蓄力。' },
    r_cap:     { t: 5, col: 'c', n: '先讀',       k: '自動打斷', cap: 1, req: ['r_ks_volley', 'r_ks_snipe'], d: '怪物開始蓄力的瞬間，你自動打斷牠（每 15 秒一次；樓層主的大招也算，打斷不了的除外）。' },
  } },
};
// 組合節點：兩個流派各投入 need 點才能學（不算進任何流派的點數）
const COMBO_NEED = 3;
const COMBOS = {
  x_gb: { a: 'guard', b: 'berserk', n: '狂戰之盾', k: '防禦帶怒吼', d: '擺防禦姿態時同時怒吼（接下來 2 次出手 +30%）；怒吼不再讓你多受傷害。' },
  x_gs: { a: 'guard', b: 'blade', n: '魔力格擋', k: '擋下→瞬發魔法', d: '格擋、架式或槍陣擋下攻擊時，下一個魔法瞬發（不用詠唱，10 秒內有效）。' },
  x_gr: { a: 'guard', b: 'ranger', n: '守望', k: '打斷就拉仇恨', d: '打斷蓄力時順便把那隻怪的注意力拉到自己身上；挑釁的冷卻 −50%。' },
  x_cg: { a: 'chanter', b: 'guard', n: '聖壁', k: '詠唱自帶姿態', d: '開始詠唱時自動擺出防禦姿態，撐到詠唱結束。代價：詠唱時間 +20%。' },
  x_ar: { a: 'assassin', b: 'ranger', n: '伏擊', k: '踩陷阱→搶攻暴擊', d: '有怪踩到你的陷阱時，你的行動條立刻充滿，下一擊必定暴擊。' },
  x_as: { a: 'assassin', b: 'blade', n: '魔毒', k: '屬性暴擊上狀態', d: '附魔的普攻暴擊時，附加那個屬性的狀態：火→燃燒、雷→暈 1 秒、冰→緩速、闇→破甲、風／光→流血。' },
  x_ab: { a: 'assassin', b: 'berserk', n: '血宴', k: '殺流血怪回血', d: '打倒流血中的怪：回 8% HP，下一次出手 +30%。' },
  x_bc: { a: 'berserk', b: 'chanter', n: '狂詠', k: '殘血快詠唱', d: 'HP 每少 10%，詠唱快 6%；詠唱中受到的傷害有 25% 改扣精神力（1 點擋 2 點）。' },
  x_cr: { a: 'chanter', b: 'ranger', n: '陣地', k: '控住的怪吃魔法', d: '對暈眩、緩速中的怪，魔法傷害 +30%；緩速中的怪打中你不會打斷詠唱。' },
  x_sr: { a: 'blade', b: 'ranger', n: '元素陷阱', k: '陷阱帶屬性', d: '陷阱帶上第一格魔法的屬性：怪踩到時追加一次魔法傷害（×1.0，吃弱點，不花精神力）。' },
};
const NODE = {}; // 節點 key → { s: 流派（組合是 'combo'）, ...}
for (const [s, S] of Object.entries(STYLES)) for (const [k, x] of Object.entries(S.nodes)) NODE[k] = { ...x, s };
for (const [k, x] of Object.entries(COMBOS)) NODE[k] = { ...x, s: 'combo', t: 0, need: { [x.a]: COMBO_NEED, [x.b]: COMBO_NEED } };
// 舊存檔的節點 key 改名時寫在這裡（舊 → 新）；目前 54 個舊節點都保留
const NODE_RENAME = {};
const STYLE_RESET = 1000; // 重置每點的法利

module.exports = { ELEM, TAGS, STATUS, BUFFS, CONDS, ACTS, GAM_MIN, GAM_MAX, ARTS, ART_ORDER, SPELLS, SPELL_MAX, MIND_DOWN, TIER_NEED, CAP_LV, STYLES, COMBOS, COMBO_NEED, NODE, NODE_RENAME, STYLE_RESET };
