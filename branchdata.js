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
module.exports = { BRS, guard };
