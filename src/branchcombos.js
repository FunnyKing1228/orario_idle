'use strict';
// S4（2026-12-08）分支組合技：兩條（或三條）不同流派的「分支」各投入 4 點才打開。祈禱師沒有分支，用本流（priest:0）。
// bn：{ '流派:分支': 點數 }，效果 fx 跟分支節點同一套（branches.js 處理），d 的 {v} 跟著熟練度。
const BN = 4;
const two = (a, b) => ({ [a]: BN, [b]: BN });
const BCOMBOS = {
  y_shadeback: { bn: two('guard:1', 'assassin:2'), n: '影返', k: '閃開→盾擊', d: '你閃開攻擊時，留在原地的影子用盾緣回敬一下（×{0.8}）。', fx: [{ on: 'evaded', hit: .8, say: '影子舉起盾緣回敬了一下' }] },
  y_holywall: { bn: two('guard:2', 'priest:0'), n: '聖盾', k: '開戰護盾＋補隊友', d: '新的一波怪出現時，你張開 {12}% HP 的護盾，隊友回 {5}% HP。', fx: [{ on: 'wave', shield: .12, allyHeal: .05, say: '盾面亮起一層聖光' }] },
  y_venomtrap: { bn: two('assassin:1', 'ranger:2'), n: '毒阱', k: '陷阱上毒', d: '打中踩過陷阱的怪時，讓牠中毒 6 秒（每秒 攻擊×{0.18}）。', fx: [{ on: 'dealt', vs: 'trapped', poison: 6 }] },
  y_bloodprayer: { bn: two('berserk:1', 'priest:0'), n: '血禱', k: '殺怪→全隊回血', d: '打倒怪物時，你回 {4}% HP，隊友回 {3}% HP。', fx: [{ on: 'kill', heal: .04, allyHeal: .03 }] },
  y_hunt: { bn: two('berserk:2', 'ranger:2'), n: '圍獵', k: '打被控住的怪', d: '打暈眩或緩速中的怪，傷害 +{25}%。', fx: [{ deal: .25, vs: 'ctl' }] },
  y_runearrow: { bn: two('blade:1', 'ranger:1'), n: '魔箭', k: '普攻→魔力箭', d: '普攻打中時，{30}% 機率對另一隻怪射出魔力箭（魔攻 ×{0.6}）。', fx: [{ on: 'dealt', f: { basic: 1 }, ch: .3, boltOther: .6 }] },
  y_venomwind: { bn: two('blade:2', 'assassin:1'), n: '毒風', k: '武技→全體中毒', d: '武技打中時，劍氣帶著毒掃過去：全部的怪中毒 4 秒（4 秒一次）。', fx: [{ on: 'dealt', f: { art: 1 }, cd: 4, all: 1, poison: 4, say: '劍氣帶著毒霧散開' }] },
  y_spiritguard: { bn: two('chanter:1', 'guard:2'), n: '精靈守衛', k: '挨打→精靈護盾', d: '被打中時，{25}% 機率由精靈張開 {6}% HP 的護盾。', fx: [{ on: 'taken', ch: .25, shield: .06 }] },
  y_chainedge: { bn: two('chanter:2', 'blade:2'), n: '連鎖劍氣', k: '魔法→跳一道', d: '魔法打中時，跳一道到另一隻怪（魔攻 ×{0.5}，2 秒一次）。', fx: [{ on: 'dealt', f: { mag: 1 }, cd: 2, boltOther: .5 }] },
  y_toxicblood: { bn: two('assassin:1', 'berserk:1'), n: '毒血', k: '打中毒的怪→吸血', d: '打中毒的怪：傷害 +{20}%，吸回造成傷害的 {5}%。', fx: [{ deal: .2, vs: 'poisoned' }, { on: 'dealt', vs: 'poisoned', leech: .05 }] },
  y_marked: { bn: two('ranger:1', 'assassin:2'), n: '獵影', k: '暴擊加傷', d: '暴擊傷害再 +{25}%。', fx: [{ deal: .25, f: { crit: 1 } }] },
  y_warcry: { bn: two('berserk:2', 'guard:1'), n: '震吼', k: '格擋→全體暈', d: '格擋成功時，{30}% 機率大吼一聲，全部的怪暈 1 秒（6 秒一次）。', fx: [{ on: 'taken', f: { blk: 1 }, ch: .3, cd: 6, all: 1, stun: 1, say: '擋下之後一聲大吼' }] },
  y_holyfire: { bn: two('priest:0', 'chanter:2'), n: '聖火', k: '每 3 秒聖火', d: '戰鬥中每 3 秒，聖火落在一隻怪身上（魔攻 ×{0.5}）。', fx: [{ on: 'tick', every: 3, if: 'fight', tgt: 1, bolt: .5 }] },
  y_holyblade: { bn: two('priest:0', 'blade:1'), n: '聖刃', k: '普攻回血', d: '精神力一半以上時普攻 +{15}%；普攻打中時 {20}% 機率回 {2}% HP。', fx: [{ deal: .15, f: { basic: 1 }, if: 'mpHigh' }, { on: 'dealt', f: { basic: 1 }, ch: .2, heal: .02 }] },
  y_stormfield: { bn: two('ranger:2', 'chanter:2'), n: '雷陣', k: '陷阱＋魔法→全體', d: '魔法打中踩過陷阱的怪時，雷光沿著陷阱炸開：全部的怪受到魔攻 ×{0.3} 並緩速 3 秒（5 秒一次）。', fx: [{ on: 'dealt', f: { mag: 1 }, vs: 'trapped', cd: 5, dmgAllM: .3, all: 1, slow: 3, say: '雷光沿著陷阱的線炸開' }] },
  y_unbroken: { bn: two('guard:1', 'berserk:1'), n: '不屈', k: '瀕死減傷', d: 'HP 35% 以下時受到的傷害 −{15}%；被打中時回 {2}% HP（3 秒一次）。', fx: [{ take: -.15, if: 'dying' }, { on: 'taken', if: 'dying', cd: 3, heal: .02 }] },
  y_spiritvolley: { bn: two('chanter:1', 'ranger:1'), n: '精靈箭', k: '精靈一起射', d: '新的一波怪出現時行動條 +{20}%；戰鬥中每 4 秒，精靈射出一箭（魔攻 ×{0.4}）。', fx: [{ on: 'wave', atb: .2 }, { on: 'tick', every: 4, if: 'fight', tgt: 1, bolt: .4 }] },
  y_mirage: { bn: two('assassin:2', 'priest:0'), n: '幻影祈禱', k: '閃開→回血、隊友加速', d: '閃開攻擊時回 {3}% HP，隊友的行動條 +{10}%。', fx: [{ on: 'evaded', heal: .03, allyAtb: .1 }] },
  z_bastion: { bn: { 'guard:2': BN, 'priest:0': BN, 'chanter:1': BN }, lv: 4, n: '堡壘', k: '組隊時全隊守住', d: '有隊友時受到的傷害 −{12}%；新的一波怪出現時張開 {15}% HP 的護盾，隊友回 {8}% HP。', fx: [{ take: -.12, if: 'party' }, { on: 'wave', shield: .15, allyHeal: .08, say: '盾、祈禱和精靈的光疊在一起' }] },
  z_bladestorm: { bn: { 'assassin:1': BN, 'blade:2': BN, 'ranger:2': BN }, lv: 4, n: '千刃風暴', k: '殺怪→全體毒＋流血', d: '3 隻以上時傷害 +{15}%；打倒怪物時，全部的怪中毒、流血 4 秒。', fx: [{ deal: .15, if: 'many' }, { on: 'kill', all: 1, poison: 4, bleed: 4 }] },
};
for (const x of Object.values(BCOMBOS)) { x.ss = [...new Set(Object.keys(x.bn).map((s) => s.split(':')[0]))]; x.lv = x.lv || 3; }
module.exports = { BCOMBOS, BN };
