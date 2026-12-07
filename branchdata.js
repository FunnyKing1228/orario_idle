'use strict';
// S2 流派分支（2026-12-08）：每個流派另外兩條分支，各 13 個節點（5 層：3／4／3／2 關鍵／1 頂點）。
// 節點的說明 d 跟本流一樣用 {v} 跟著熟練度換算；效果 fx 是資料，由 branches.js 統一處理（數值是熟練度 V 時的量）：
//   { p: 屬性, v, if }                         常駐加成（屬性名跟裝備一樣：atkPct、defPct、hpPct、block、evade、speedPct…）
//   { deal: +x, f, if, use }                   你造成的傷害 ×(1+x)；f 篩選（crit、basic、art、mag），use：用掉一層 buff
//   { take: −x, f, if }                        你受到的傷害 ×(1+x)
//   { on: 時機, f, if, ch, cd, every, …動作 }  時機：taken 被打中、dealt 打中、evaded 閃開、kill 打倒、wave 新的一波、tick 每 every 秒
//     動作：heal 回自己 %、allyHeal 隊友 %、lowAlly 最危險的隊友 %、atb、allyAtb、shield 護盾 %、reflect 彈回受到傷害的 %、
//           hit 反擊（×攻擊）、stun／slow／bleed 秒數、buff:{k,t,n} 給自己一個狀態、mp %、hurt 扣自己 %、say 紀錄
//   if：fight 戰鬥中、low HP<50%、dying HP<35%、party 有隊友、solo 一個人、guard 防禦姿態中、one 只有一隻怪、many 3 隻以上、
//       allyLow 有隊友 HP<35%、buff:名字、shield 拿著盾
const BRS = {
  guard: [{ k: 1, n: '反擊流', d: '擋下來，然後打回去。' }, { k: 2, n: '守護流', d: '站在隊友前面，讓大家都活著回去。' }],
  assassin: [{ k: 1, n: '毒', d: '刀上抹毒，讓牠們慢慢倒下。' }, { k: 2, n: '影分身', d: '閃開的地方留下影子，影子也會出刀。' }],
  berserk: [{ k: 1, n: '嗜血續戰', d: '越打越有精神，血是從敵人身上拿回來的。' }, { k: 2, n: '怒吼控場', d: '吼一聲，整群怪都停下來。' }],
};
const guard = {
  // ---- 反擊流 ----
  gc_riposte: { br: 1, t: 1, col: 'a', n: '回擊',     k: '格擋反擊', u: '回擊', d: '格擋成功時，順手回敬一下（×{0.5}）。', fx: [{ on: 'taken', f: { blk: 1 }, hit: .5, say: '擋開之後順手回敬了一下' }] },
  gc_read:    { br: 1, t: 1, col: 'c', n: '看穿',     k: '格擋率', u: '格擋', d: '格擋率 +{4}%。', fx: [{ p: 'block', v: .04 }] },
  gc_steel:   { br: 1, t: 1, col: 'b', n: '鋼筋',     k: '防禦', u: '被打中', d: '防禦 +{8}%。', fx: [{ p: 'defPct', v: .08 }] },
  gc_spite:   { br: 1, t: 2, col: 'a', n: '怨念',     k: '挨打加速', u: '被打中', req: ['gc_riposte'], d: '被打中時，行動條 +{8}%。', fx: [{ on: 'taken', atb: .08 }] },
  gc_parry:   { br: 1, t: 2, col: 'c', n: '招架',     k: '格擋暈', u: '暈', req: ['gc_read'], x: 'gc2', d: '格擋成功時，{25}% 機率讓牠暈 1 秒。', fx: [{ on: 'taken', f: { blk: 1 }, ch: .25, stun: 1 }] },
  gc_thorn:   { br: 1, t: 2, col: 'c', n: '荊棘',     k: '彈回傷害', u: '彈回', req: ['gc_read', 'gc_steel'], x: 'gc2', d: '受到的物理傷害，{15}% 彈回去。', fx: [{ on: 'taken', f: { notMag: 1 }, reflect: .15 }] },
  gc_bulwark: { br: 1, t: 2, col: 'b', n: '磐石',     k: '姿態減傷', u: '姿態中被打', req: ['gc_steel'], d: '防禦姿態中受到的傷害再 −{15}%。', fx: [{ take: -.15, if: 'guard' }] },
  gc_wrath:   { br: 1, t: 3, col: 'a', n: '怒擊',     k: '擋下→重擊', u: '重擊', req: ['gc_spite', 'gc_parry'], d: '格擋成功後，下一次出手 +{40}%。', fx: [{ on: 'taken', f: { blk: 1 }, buff: { k: 'gc_wrath', t: 8 } }, { deal: .4, if: 'buff:gc_wrath', use: 'gc_wrath' }] },
  gc_echo:    { br: 1, t: 3, col: 'c', n: '回音',     k: '擋下回血', u: '回血', req: ['gc_parry', 'gc_thorn'], d: '格擋成功時回 {3}% HP。', fx: [{ on: 'taken', f: { blk: 1 }, heal: .03 }] },
  gc_spikes:  { br: 1, t: 3, col: 'b', n: '尖刺盾',   k: '格擋彈回', u: '彈回', req: ['gc_thorn', 'gc_bulwark'], d: '格擋成功時，把擋下之前那一下的 {30}% 彈回去。', fx: [{ on: 'taken', f: { blk: 1 }, reflectRaw: .3 }] },
  gc_ks_duel: { br: 1, t: 4, col: 'a', n: '決鬥者',   k: '單挑', u: '單挑', ks: 1, x: 'gc4', req: ['gc_wrath', 'gc_echo', 'gc_spikes'], d: '只有一隻怪時，你造成的傷害 +{30}%。代價：3 隻以上時受到的傷害 +15%。', fx: [{ deal: .3, if: 'one' }, { take: .15, if: 'many', fixed: 1 }] },
  gc_ks_iron: { br: 1, t: 4, col: 'b', n: '鐵處女',   k: '全部彈回', u: '彈回', ks: 1, x: 'gc4', req: ['gc_wrath', 'gc_echo', 'gc_spikes'], d: '受到的物理傷害 {40}% 彈回去。代價：你造成的傷害 −15%。', fx: [{ on: 'taken', f: { notMag: 1 }, reflect: .4 }, { deal: -.15, fixed: 1 }] },
  gc_cap:     { br: 1, t: 5, col: 'c', n: '千刃返',   k: '格擋→重反擊', u: '千刃返', cap: 1, req: ['gc_ks_duel', 'gc_ks_iron'], d: '格擋成功時重重反擊（×{1.5}）並讓牠暈 1 秒（4 秒一次）。', fx: [{ on: 'taken', f: { blk: 1 }, cd: 4, hit: 1.5, stun: 1, say: '盾一翻，把力道整個推了回去' }] },
  // ---- 守護流 ----
  gp_watch:   { br: 2, t: 1, col: 'a', n: '看顧',     k: 'HP', u: '被打中', d: 'HP +{8}%。', fx: [{ p: 'hpPct', v: .08 }] },
  gp_rally:   { br: 2, t: 1, col: 'c', n: '鼓舞',     k: '開戰加速', u: '鼓舞', d: '新的一波怪出現時，你的行動條 +{10}%、隊友 +{20}%。', fx: [{ on: 'wave', atb: .1, allyAtb: .2 }] },
  gp_oath:    { br: 2, t: 1, col: 'b', n: '誓言',     k: '組隊減傷', u: '組隊時被打', d: '有隊友時，你受到的傷害 −{8}%。', fx: [{ take: -.08, if: 'party' }] },
  gp_bond:    { br: 2, t: 2, col: 'a', n: '羈絆',     k: '殺怪補隊友', u: '補隊友', req: ['gp_watch'], d: '打倒怪物時，隊友回 {4}% HP。', fx: [{ on: 'kill', if: 'party', allyHeal: .04 }] },
  gp_aegis:   { br: 2, t: 2, col: 'c', n: '庇護',     k: '開戰護盾', u: '張開', req: ['gp_rally'], x: 'gp2', d: '新的一波怪出現時，你張開 {10}% HP 的護盾，隊友回 {5}% HP。', fx: [{ on: 'wave', shield: .1, allyHeal: .05 }] },
  gp_taunt:   { br: 2, t: 2, col: 'c', n: '吸引',     k: '組隊加防', u: '組隊時被打', req: ['gp_rally', 'gp_oath'], x: 'gp2', d: '有隊友時，防禦 +{15}%、格擋率 +{3}%。', fx: [{ p: 'defPct', v: .15, if: 'party' }, { p: 'block', v: .03, if: 'party' }] },
  gp_endure:  { br: 2, t: 2, col: 'b', n: '堅守',     k: '姿態回血', u: '姿態中每秒', req: ['gp_oath'], d: '防禦姿態中每秒回 {0.8}% HP。', fx: [{ on: 'tick', every: 1, if: 'guard', heal: .008 }] },
  gp_lifeline:{ br: 2, t: 3, col: 'a', n: '生命線',   k: '救危險的隊友', u: '救援', req: ['gp_bond', 'gp_aegis'], d: '隊友 HP 掉到 35% 以下時，你把藥塞給他：回 {15}% HP（12 秒一次）。', fx: [{ on: 'tick', every: .5, if: 'allyLow', cd: 12, lowAlly: .15, say: '你把一瓶藥塞進隊友手裡' }] },
  gp_banner:  { br: 2, t: 3, col: 'c', n: '戰旗',     k: '組隊加攻', u: '組隊時出手', req: ['gp_aegis', 'gp_taunt'], d: '有隊友時，攻擊 +{8}%；隊友的行動條每秒 +{3}%。', fx: [{ p: 'atkPct', v: .08, if: 'party' }, { on: 'tick', every: 1, if: 'party', allyAtb: .03 }] },
  gp_stand:   { br: 2, t: 3, col: 'b', n: '不退',     k: '殘血減傷', u: '殘血被打', req: ['gp_endure', 'gp_taunt'], d: 'HP 35% 以下時，受到的傷害 −{20}%。', fx: [{ take: -.2, if: 'dying' }] },
  gp_ks_martyr:{ br: 2, t: 4, col: 'a', n: '殉道',    k: '用血換隊友', u: '分血', ks: 1, x: 'gp4', req: ['gp_lifeline', 'gp_banner', 'gp_stand'], d: '每 2 秒把自己 1.5% 的 HP 分給最危險的隊友（回他 {6}% HP）。代價：一個人時沒有用，而且會一直扣血。', fx: [{ on: 'tick', every: 2, if: 'party', lowAlly: .06, hurt: .015, fixedHurt: 1 }] },
  gp_ks_fort: { br: 2, t: 4, col: 'b', n: '移動要塞', k: '大減傷', u: '被打中', ks: 1, x: 'gp4', req: ['gp_lifeline', 'gp_banner', 'gp_stand'], d: '受到的傷害 −{25}%。代價：出手速度 −15%。', fx: [{ take: -.25 }, { p: 'speedPct', v: -.15, fixed: 1 }] },
  gp_cap:     { br: 2, t: 5, col: 'c', n: '守護神',   k: '瀕危→全隊回復', u: '守護', cap: 1, req: ['gp_ks_martyr', 'gp_ks_fort'], d: 'HP 掉到 30% 以下時，全隊回 {25}% HP，你張開 20% HP 的護盾（60 秒一次）。', fx: [{ on: 'tick', every: .5, if: 'hp30', cd: 60, heal: .25, allyHeal: .25, shield: .2, say: '你把盾插進地面，光從盾上擴散開來' }] },
};
const assassin = {
  // ---- 毒 ----
  ap_coat:   { br: 1, t: 1, col: 'a', n: '塗毒',     k: '普攻上毒', u: '上毒', d: '普攻有 30% 機率讓目標中毒 {6} 秒（每秒扣攻擊 ×0.18）。', fx: [{ on: 'dealt', f: { basic: 1 }, ch: .3, poison: 6 }] },
  ap_needle: { br: 1, t: 1, col: 'c', n: '毒針',     k: '打中毒的怪', u: '打中毒的怪', d: '對中毒的目標傷害 +{10}%。', fx: [{ deal: .1, vs: 'poisoned' }] },
  ap_lungs:  { br: 1, t: 1, col: 'b', n: '抗毒體質', k: 'HP', u: '被打中', d: 'HP +{6}%。', fx: [{ p: 'hpPct', v: .06 }] },
  ap_spread: { br: 1, t: 2, col: 'a', n: '擴散',     k: '毒會傳染', u: '傳染', req: ['ap_coat'], d: '打倒中毒的怪時，毒霧散開：其他的怪中毒 {4} 秒。', fx: [{ on: 'kill', vs: 'poisoned', all: 'others', poison: 4 }] },
  ap_numb:   { br: 1, t: 2, col: 'c', n: '麻痺毒',   k: '毒→暈', u: '暈', req: ['ap_needle'], x: 'ap2', d: '打中中毒的怪時 15% 機率讓牠暈 {1} 秒。', fx: [{ on: 'dealt', vs: 'poisoned', ch: .15, stun: 1 }] },
  ap_rot:    { br: 1, t: 2, col: 'c', n: '腐蝕',     k: '毒→破甲', u: '破甲', req: ['ap_needle', 'ap_coat'], x: 'ap2', d: '打中中毒的怪時 25% 機率讓牠破甲 {4} 秒。', fx: [{ on: 'dealt', vs: 'poisoned', ch: .25, sunder: 4 }] },
  ap_antidote:{ br: 1, t: 2, col: 'b', n: '解毒劑',  k: '定時回血', u: '喝', req: ['ap_lungs'], d: '戰鬥中每 10 秒喝一口自己調的藥：回 {5}% HP。', fx: [{ on: 'tick', every: 10, if: 'fight', heal: .05 }] },
  ap_plague: { br: 1, t: 3, col: 'a', n: '瘟疫',     k: '暴擊毒全體', u: '瘟疫', req: ['ap_spread', 'ap_numb'], d: '暴擊時，全部的怪中毒 {4} 秒。', fx: [{ on: 'dealt', f: { crit: 1 }, all: 1, poison: 4 }] },
  ap_toxic:  { br: 1, t: 3, col: 'c', n: '劇毒',     k: '武技打毒', u: '武技', req: ['ap_numb', 'ap_rot'], d: '武技對中毒的目標傷害 +{25}%。', fx: [{ deal: .25, f: { art: 1 }, vs: 'poisoned' }] },
  ap_venomblood:{ br: 1, t: 3, col: 'b', n: '毒血',  k: '咬我就中毒', u: '反毒', req: ['ap_antidote', 'ap_rot'], d: '被物理攻擊打中時，50% 機率讓牠中毒 {4} 秒。', fx: [{ on: 'taken', f: { notMag: 1 }, ch: .5, poison: 4 }] },
  ap_ks_alch:{ br: 1, t: 4, col: 'a', n: '煉金師',   k: '只打中毒的', u: '打中毒的怪', ks: 1, x: 'ap4', req: ['ap_plague', 'ap_toxic', 'ap_venomblood'], d: '對中毒的目標傷害 +{40}%。代價：對沒中毒也沒流血的目標 −20%。', fx: [{ deal: .4, vs: 'poisoned' }, { deal: -.2, vs: 'clean', fixed: 1 }] },
  ap_ks_viper:{ br: 1, t: 4, col: 'b', n: '蝮蛇',    k: '每刀都毒', u: '上毒', ks: 1, x: 'ap4', req: ['ap_plague', 'ap_toxic', 'ap_venomblood'], d: '普攻一定讓目標中毒 {6} 秒。代價：受到的傷害 +10%。', fx: [{ on: 'dealt', f: { basic: 1 }, poison: 6 }, { take: .1, fixed: 1 }] },
  ap_cap:    { br: 1, t: 5, col: 'c', n: '毒霧',     k: '身邊的毒霧', u: '毒霧', cap: 1, req: ['ap_ks_alch', 'ap_ks_viper'], d: '戰鬥中你身邊一直飄著毒霧：每秒讓全部的怪中毒 2 秒，並受到攻擊 ×{0.1} 的傷害。', fx: [{ on: 'tick', every: 1, if: 'fight', all: 1, poison: 2, dmgAll: .1 }] },
  // ---- 影分身 ----
  as_after:  { br: 2, t: 1, col: 'a', n: '殘像',     k: '閃避→影子出刀', u: '影子出刀', d: '閃開時，留在原地的殘像砍牠一下（×{0.4}）。', fx: [{ on: 'evaded', hit: .4, say: '留在原地的殘像' }] },
  as_step:   { br: 2, t: 1, col: 'c', n: '疾步',     k: '出手速度', u: '出手', d: '出手速度 +{5}%。', fx: [{ p: 'speedPct', v: .05 }] },
  as_dark:   { br: 2, t: 1, col: 'b', n: '暗處',     k: '迴避', u: '閃避', d: '迴避 +{3}%。', fx: [{ p: 'evade', v: .03 }] },
  as_twin:   { br: 2, t: 2, col: 'a', n: '雙影',     k: '普攻→影子追擊', u: '影子追擊', req: ['as_after'], d: '普攻時 20% 機率影子跟著砍一下（×{0.5}）。', fx: [{ on: 'dealt', f: { basic: 1 }, ch: .2, hit: .5, say: '影子跟著' }] },
  as_mirror: { br: 2, t: 2, col: 'c', n: '鏡影',     k: '閃避→加速', u: '閃避', req: ['as_step'], x: 'as2', d: '閃開時，行動條 +{15}%。', fx: [{ on: 'evaded', atb: .15 }] },
  as_ghost:  { br: 2, t: 2, col: 'c', n: '幽影',     k: '閃避→下一刀加重', u: '加重', req: ['as_step', 'as_dark'], x: 'as2', d: '閃開後，下一次出手 +{30}%。', fx: [{ on: 'evaded', buff: { k: 'as_ghost', t: 6 } }, { deal: .3, if: 'buff:as_ghost', use: 'as_ghost' }] },
  as_veil:   { br: 2, t: 2, col: 'b', n: '薄紗',     k: '開戰護盾', u: '張開', req: ['as_dark'], d: '新的一波怪出現時，影子替你擋：{6}% HP 的護盾。', fx: [{ on: 'wave', shield: .06 }] },
  as_legion: { br: 2, t: 3, col: 'a', n: '群影',     k: '暴擊→影子補刀', u: '補刀', req: ['as_twin', 'as_mirror'], d: '暴擊時，影子補一刀（×{0.8}）。', fx: [{ on: 'dealt', f: { crit: 1 }, hit: .8, say: '影子從背後補了' }] },
  as_flicker:{ br: 2, t: 3, col: 'c', n: '閃爍',     k: '閃避回血', u: '閃避', req: ['as_mirror', 'as_ghost'], d: '閃開時回 {2}% HP。', fx: [{ on: 'evaded', heal: .02 }] },
  as_shroud: { br: 2, t: 3, col: 'b', n: '影衣',     k: '殘血減傷', u: '殘血被打', req: ['as_veil', 'as_ghost'], d: 'HP 50% 以下時，受到的傷害 −{12}%。', fx: [{ take: -.12, if: 'low' }] },
  as_ks_army:{ br: 2, t: 4, col: 'a', n: '影之軍團', k: '影子一直出刀', u: '影子出刀', ks: 1, x: 'as4', req: ['as_legion', 'as_flicker', 'as_shroud'], d: '普攻時 35% 機率影子一起砍（×{0.6}）。代價：HP −10%（分了一部分給影子）。', fx: [{ on: 'dealt', f: { basic: 1 }, ch: .35, hit: .6, say: '影子們一起' }, { p: 'hpPct', v: -.1, fixed: 1 }] },
  as_ks_one: { br: 2, t: 4, col: 'b', n: '獨影',     k: '暴擊更痛', u: '暴擊', ks: 1, x: 'as4', req: ['as_legion', 'as_flicker', 'as_shroud'], d: '影子收回身上：暴擊傷害 +{40}%。代價：受到的傷害 +10%。', fx: [{ deal: .4, f: { crit: 1 } }, { take: .1, fixed: 1 }] },
  as_cap:    { br: 2, t: 5, col: 'c', n: '千影',     k: '閃避→影子群襲', u: '千影', cap: 1, req: ['as_ks_army', 'as_ks_one'], d: '閃開時，影子群一起撲上去（×{1.2}），你的行動條 +30%（3 秒一次）。', fx: [{ on: 'evaded', cd: 3, hit: 1.2, atb: .3, say: '千百道影子一起撲了上去' }] },
};
const berserk = {
  // ---- 嗜血續戰 ----
  bs_leech:  { br: 1, t: 1, col: 'a', n: '吸血',     k: '普攻吸血', u: '吸血', d: '普攻造成的傷害，{3}% 回到你身上。', fx: [{ on: 'dealt', f: { basic: 1 }, leech: .03 }] },
  bs_hide:   { br: 1, t: 1, col: 'c', n: '鞣皮',     k: 'HP', u: '被打中', d: 'HP +{8}%。', fx: [{ p: 'hpPct', v: .08 }] },
  bs_pain:   { br: 1, t: 1, col: 'b', n: '疼痛',     k: '挨打加速', u: '被打中', d: '被打中時行動條 +{6}%。', fx: [{ on: 'taken', atb: .06 }] },
  bs_gorge:  { br: 1, t: 2, col: 'a', n: '暴食',     k: '殺怪回血', u: '打倒怪物', req: ['bs_leech'], d: '打倒怪物回 {4}% HP。', fx: [{ on: 'kill', heal: .04 }] },
  bs_second: { br: 1, t: 2, col: 'c', n: '第二口氣', k: '殘血回一大口', u: '觸發', req: ['bs_hide'], x: 'bs2', d: 'HP 掉到 35% 以下時，猛吸一口氣：回 {20}% HP（90 秒一次）。', fx: [{ on: 'tick', every: .5, if: 'dying', cd: 90, heal: .2, say: '你猛吸一口氣，又站穩了' }] },
  bs_grit:   { br: 1, t: 2, col: 'c', n: '咬牙',     k: '殘血減傷', u: '殘血被打', req: ['bs_hide', 'bs_pain'], x: 'bs2', d: 'HP 35% 以下時，受到的傷害 −{15}%。', fx: [{ take: -.15, if: 'dying' }] },
  bs_fury:   { br: 1, t: 2, col: 'b', n: '憤怒回復', k: '挨打回血', u: '回血', req: ['bs_pain'], d: '被打中時 30% 機率回 {1.5}% HP。', fx: [{ on: 'taken', ch: .3, heal: .015 }] },
  bs_feast:  { br: 1, t: 3, col: 'a', n: '盛宴',     k: '殘血殺怪大回', u: '打倒怪物', req: ['bs_gorge', 'bs_second'], d: 'HP 50% 以下時打倒怪物，再回 {6}% HP。', fx: [{ on: 'kill', if: 'low', heal: .06 }] },
  bs_marathon:{ br: 1, t: 3, col: 'c', n: '持久戰',  k: '戰鬥中再生', u: '戰鬥中每秒', req: ['bs_second', 'bs_grit'], d: '戰鬥中每秒回 {0.4}% HP。', fx: [{ on: 'tick', every: 1, if: 'fight', heal: .004 }] },
  bs_scar:   { br: 1, t: 3, col: 'b', n: '傷疤',     k: '殘血加防', u: '殘血被打', req: ['bs_fury', 'bs_grit'], d: 'HP 50% 以下時，防禦 +{10}%。', fx: [{ p: 'defPct', v: .1, if: 'low' }] },
  bs_ks_vamp:{ br: 1, t: 4, col: 'a', n: '吸血鬼',   k: '全部吸血', u: '吸血', ks: 1, x: 'bs4', req: ['bs_feast', 'bs_marathon', 'bs_scar'], d: '普攻、武技、魔法造成的傷害，{10}% 回到你身上。代價：HP 上限 −15%。', fx: [{ on: 'dealt', leech: .1 }, { p: 'hpPct', v: -.15, fixed: 1 }] },
  bs_ks_imm: { br: 1, t: 4, col: 'b', n: '不屈',     k: '殘血硬撐', u: '殘血被打', ks: 1, x: 'bs4', req: ['bs_feast', 'bs_marathon', 'bs_scar'], d: 'HP 35% 以下時，受到的傷害 −{30}%。代價：你造成的傷害 −10%。', fx: [{ take: -.3, if: 'dying' }, { deal: -.1, fixed: 1 }] },
  bs_cap:    { br: 1, t: 5, col: 'c', n: '永戰',     k: '殺怪回血加速', u: '永戰', cap: 1, req: ['bs_ks_vamp', 'bs_ks_imm'], d: '打倒怪物時回 {10}% HP、行動條 +20%。', fx: [{ on: 'kill', heal: .1, atb: .2 }] },
  // ---- 怒吼控場 ----
  br_shout:  { br: 2, t: 1, col: 'a', n: '戰吼',     k: '開戰緩速', u: '戰吼', d: '新的一波怪出現時大吼一聲：全部的怪緩速 {3} 秒。', fx: [{ on: 'wave', all: 1, slow: 3 }] },
  br_glare:  { br: 2, t: 1, col: 'c', n: '瞪視',     k: '開戰搶攻', u: '開戰', d: '新的一波怪出現時，行動條 +{15}%。', fx: [{ on: 'wave', atb: .15 }] },
  br_bulk:   { br: 2, t: 1, col: 'b', n: '蠻力',     k: '攻擊', u: '出手', d: '攻擊 +{5}%。', fx: [{ p: 'atkPct', v: .05 }] },
  br_quake:  { br: 2, t: 2, col: 'a', n: '震地',     k: '武技→全體緩速', u: '震地', req: ['br_shout'], d: '武技打中時 30% 機率震得全部的怪緩速 {3} 秒。', fx: [{ on: 'dealt', f: { art: 1 }, ch: .3, all: 1, slow: 3 }] },
  br_intim:  { br: 2, t: 2, col: 'c', n: '威嚇',     k: '被圍減傷', u: '被圍住', req: ['br_glare'], x: 'br2', d: '3 隻以上的怪時，受到的傷害 −{10}%。', fx: [{ take: -.1, if: 'many' }] },
  br_rage2:  { br: 2, t: 2, col: 'c', n: '狂嘯',     k: '開戰加攻', u: '狂嘯', req: ['br_glare', 'br_shout'], x: 'br2', d: '新的一波怪出現時狂嘯：6 秒內傷害 +{30}%。', fx: [{ on: 'wave', buff: { k: 'br_rage2', t: 6 } }, { deal: .3, if: 'buff:br_rage2' }] },
  br_stomp:  { br: 2, t: 2, col: 'b', n: '踐踏',     k: '普攻暈', u: '暈', req: ['br_bulk'], d: '普攻 15% 機率讓目標暈 {1} 秒。', fx: [{ on: 'dealt', f: { basic: 1 }, ch: .15, stun: 1 }] },
  br_terror: { br: 2, t: 3, col: 'a', n: '恐懼',     k: '開戰全體暈', u: '恐懼', req: ['br_quake', 'br_intim'], d: '新的一波怪出現時，50% 機率嚇得全部的怪暈 {1} 秒。', fx: [{ on: 'wave', ch: .5, all: 1, stun: 1 }] },
  br_howl:   { br: 2, t: 3, col: 'c', n: '長嚎',     k: '定時全隊加速', u: '長嚎', req: ['br_intim', 'br_rage2'], d: '戰鬥中每 8 秒長嚎一聲：你和隊友的行動條 +{20}%。', fx: [{ on: 'tick', every: 8, if: 'fight', atb: .2, allyAtb: .2 }] },
  br_crush:  { br: 2, t: 3, col: 'b', n: '碾壓',     k: '打被控的怪', u: '打被控的怪', req: ['br_stomp', 'br_rage2'], d: '對暈眩、緩速中的目標傷害 +{25}%。', fx: [{ deal: .25, vs: 'ctl' }] },
  br_ks_warlord:{ br: 2, t: 4, col: 'a', n: '戰爭領主', k: '殺→全體暈', u: '震懾', ks: 1, x: 'br4', req: ['br_terror', 'br_howl', 'br_crush'], d: '打倒怪物時，剩下的怪暈 {1} 秒。代價：受到的傷害 +10%。', fx: [{ on: 'kill', all: 1, stun: 1 }, { take: .1, fixed: 1 }] },
  br_ks_titan:{ br: 2, t: 4, col: 'b', n: '巨人',     k: '普攻波及', u: '波及', ks: 1, x: 'br4', req: ['br_terror', 'br_howl', 'br_crush'], d: '普攻的餘勁掃到其他所有的怪（×{0.4}）。代價：出手速度 −10%。', fx: [{ on: 'dealt', f: { basic: 1 }, splash: .4 }, { p: 'speedPct', v: -.1, fixed: 1 }] },
  br_cap:    { br: 2, t: 5, col: 'c', n: '天崩',     k: '被圍→震地', u: '天崩', cap: 1, req: ['br_ks_warlord', 'br_ks_titan'], d: '被 3 隻以上圍住時，每 10 秒砸一次地：全部的怪受到攻擊 ×{1} 的傷害並暈 1 秒。', fx: [{ on: 'tick', every: 10, if: 'many', dmgAll: 1, all: 1, stun: 1, say: '你把武器砸進地面，整片地都裂開了' }] },
};
module.exports = { BRS, guard, assassin, berserk };
