'use strict';
// 戰鬥 2.0 重構驗證：平滑防禦減傷、深層防具血防池、統一吸血節流、平滑有效攻速曲線、低層神匠材質壓迫衰減與進化底材補升
const ROOT = require('path').join(__dirname, '..');
const fs = require('fs');
process.env.DATA_DIR = __dirname + '/P_combat2_tmp';
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);

const D = require(ROOT + '/src/data');
const I = require(ROOT + '/src/items');
const E = require(ROOT + '/src/engine');
const A = require(ROOT + '/src/arts');
const H = require(ROOT + '/src/hooks');
const ME = require(ROOT + '/src/mythevo');

let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let seed = 1337;
const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// 1. 平滑防禦減傷：不再二元（高攻時撐防依然有明確減傷，且高防永遠不為 0）
{
  const d0 = E.applyDef(10000, 0, 0, .5);
  const dMid = E.applyDef(10000, 5000, 0, .5);
  const dHi = E.applyDef(10000, 15000, 0, .5);
  t('平滑防禦：0 防受全傷', Math.abs(d0 - 10000) < 1);
  t('平滑防禦：5000 防實質減傷 25–45%（不破防秒殺）', dMid < 7500 && dMid > 5500, dMid);
  t('平滑防禦：15000 防再減更多且有減傷上限（不刮 1 滴）', dHi < dMid && dHi >= 2200, [dMid, dHi]);
  const dPen = E.applyDef(10000, 10000, .5, .5);
  t('平滑防禦：50% 破甲明顯提高傷害', dPen > E.applyDef(10000, 10000, 0, .5) * 1.15, dPen);
}

// 2. 深層實掉防具血防池：B60 實裝血防遠勝 B8 硬殼，且 B1–15 不動紅線
{
  const mk = (lv, f) => {
    const c = E.newChar('c' + lv + f, 'c' + lv + f, 'sword');
    c.lv = lv; c.maxFloor = f; c.loc = { f, zone: 'main' };
    for (const k of Object.keys(c.st)) { c.st[k] = 750; c.base[k] = 750 * (lv - 1); }
    for (const sl of I.SLOTS) {
      const it = I.makeItem(R, { slot: sl, sub: sl === 'weapon' ? 'sword' : sl === 'shield' ? '' : undefined, band: I.bandOf(f), q: 'named', f });
      it.plus = lv >= 5 ? 10 : 0; c.eq[sl] = it;
    }
    return c;
  };
  const c1 = mk(1, 5);
  t('B1–15 新手血量維持原本量級（不動紅線）', E.stats(c1).maxhp < 350, E.stats(c1).maxhp);

  const c60 = mk(6, 60);
  const p60 = E.stats(c60);
  const c60Old = mk(6, 60);
  const b8 = I.makeNamed(R, 8); b8.plus = 10; c60Old.eq.armor = b8;
  const pOld = E.stats(c60Old);
  t('B60 實裝玩家擁有實戰深層血池（≥ 10,000 HP）', p60.maxhp >= 10000, p60.maxhp);
  t('B60 實裝鎧甲實戰血量與等效坦度明顯高於 B8 硬殼', p60.maxhp > pOld.maxhp * 1.15 && (p60.maxhp * (1 + p60.def / 3000)) > (pOld.maxhp * (1 + pOld.def / 3000)) * 1.1, { real: [p60.maxhp, p60.def], old: [pOld.maxhp, pOld.def] });
}

// 3. 統一吸血節流：即使單擊打出 500,000 傷害，單次最多回 4.5% MaxHP、每秒最多 10% MaxHP
{
  const c = E.newChar('lc', 'lc', 'sword');
  c.lv = 6; c.maxFloor = 60; c.loc = { f: 60, zone: 'main' }; c.state = 'hunt'; c.hunt = true;
  for (const k of Object.keys(c.st)) { c.st[k] = 800; c.base[k] = 4000; }
  for (const sl of I.SLOTS) {
    const it = I.makeItem(R, { slot: sl, sub: sl === 'weapon' ? 'sword' : sl === 'shield' ? '' : undefined, band: 30, q: 'named', f: 60 });
    it.plus = 10; c.eq[sl] = it;
  }
  const p = E.stats(c);
  c.hp = Math.round(p.maxhp * .2);
  const h0 = c.hp;
  const g1 = A.leechHeal(c, p, 50000);
  t('吸血節流：單擊上限 ≤ 4.5% MaxHP（不再一口吸滿）', g1 <= p.maxhp * .045 + 1 && c.hp < p.maxhp * .3, { g1, cap: p.maxhp * .045, hp: c.hp, maxhp: p.maxhp });
  // 連吸 5 次同秒內仍受 10% MaxHP 每秒總額限制
  let tot = g1;
  for (let i = 0; i < 5; i++) tot += A.leechHeal(c, p, 50000);
  t('吸血節流：同秒總回血 ≤ 10% MaxHP', tot <= p.maxhp * .10 + 2, { tot, secCap: p.maxhp * .10 });
}

// 4. 平滑有效攻速曲線：140 以下線性、高敏不再無腦撞天花板且附帶精準暴率／身法迴避
{
  t('有效攻速：≤140 保持線性（B1–18 不變）', E.effAtbSpd(80) === 80 && E.effAtbSpd(140) === 140);
  t('有效攻速：高敏平滑漸近（600→~288、1200→~357）', E.effAtbSpd(600) < 310 && E.effAtbSpd(1200) > E.effAtbSpd(600) && E.effAtbSpd(1200) < 380, [E.effAtbSpd(600), E.effAtbSpd(1200)]);
  const c = E.newChar('sp', 'sp', 'sword');
  c.st = { str: 400, end: 400, dex: 400, agi: 50, mag: 50 };
  const lo = E.stats(c);
  c.st.agi = 6000;
  const hi = E.stats(c);
  t('高溢出攻速回饋精準暴率與身法迴避', hi.crit > lo.crit + .03 && hi.ev > lo.ev + .02, { lo: [lo.crit, lo.ev], hi: [hi.crit, hi.ev] });
}

// 5. 低層神匠材質壓迫衰減＋進化底材補升
{
  const c = E.newChar('ms', 'ms', 'sword');
  c.lv = 6; c.maxFloor = 65; c.loc = { f: 65, zone: 'main' }; c.state = 'hunt';
  const b8 = I.makeNamed(R, 8); // B8 硬甲獸的背殼
  c.eq.armor = b8;
  const pow65 = E.pasPow(c, 'shell');
  t('B8 未進化硬殼在 B65 威能衰減至 35–45%', pow65 >= .35 && pow65 <= .45, pow65);
  c.loc = { f: 25, zone: 'main' };
  t('B8 硬殼在 B25（32 層保護期內）維持 100% 威能', E.pasPow(c, 'shell') === 1, E.pasPow(c, 'shell'));
  // 進化後威能恢復 100% 且固定防禦／血量補升
  c.loc = { town: true }; c.money = 5e7;
  c.mats = { '金核': 50, '蒼晶': 100, '硬甲獸的甲片': 50, '熔岩魔像的核': 20 };
  const defBefore = b8.fixed.def || 0, hpBefore = b8.fixed.hp || 0;
  const err = ME.evolve(c, b8.id);
  c.loc = { f: 65, zone: 'main' };
  t('B8 硬殼進化為深層玄甲後，B65 恢復 100% 威能且基礎血量補升', err === null && E.pasPow(c, 'shell') === 1 && (b8.fixed.hp || 0) > hpBefore * 1.3, { err, pow: E.pasPow(c, 'shell'), hpBefore, hpAfter: b8.fixed.hp, defBefore });
}

// 6. B70 怪物曲線不再出現 1780 萬血沙包，且深層樓層主具合理討伐血量
{
  t('B70 目標血量收斂於合理區間（50 萬～150 萬，不再破千萬）', D.MON_HP(70) >= 500000 && D.MON_HP(70) <= 1500000, Math.round(D.MON_HP(70)));
  t('B37／B49 樓層主血量對齊新曲線（不會被一隊秒溶）', D.lordStats(37).hp >= 3000000 && D.lordStats(49).hp >= 10000000, [D.lordStats(37).hp, D.lordStats(49).hp]);
}

// 7. 爆發乘區軟頂＋黑角與隊友全面對齊戰鬥 2.0
{
  const RV = require(ROOT + '/src/rival');
  const P = require(ROOT + '/src/party');
  const c = E.newChar('rv2', 'rv2', 'sword');
  c.lv = 5; c.maxFloor = 49; c.loc = { f: 49, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true; c.log = [];
  for (const k of Object.keys(c.st)) { c.st[k] = 750; c.base[k] = 3000; }
  for (const sl of I.SLOTS) { const it = I.makeItem(R, { slot: sl, sub: sl === 'weapon' ? 'sword' : sl === 'shield' ? '' : undefined, band: 24, q: 'named', f: 49 }); it.plus = 9; c.eq[sl] = it; }
  c.hp = E.stats(c).maxhp; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  const m = RV.meet(c);
  t('黑角對齊戰鬥 2.0（含破甲與有效攻速血量）', m && m.pen === .25 && m.spd <= E.effAtbSpd(E.stats(c).spd), { pen: m.pen, spd: m.spd });
  // 極端多層疊乘（附加倍率 > 4.5×）受軟天花板收斂
  m.hp = m.maxhp = 1e9; m.def = 0; m.elite = true; c.mons = [m];
  c.arts.sn = { a_cap: 1, x_ar: 1 }; c.arts.nm = { a_cap: 1e6, x_ar: 1e6 };
  c.arts.actK = 1;
  const p = E.stats(c);
  E.setRandom(() => .5);
  const dBase = A.strike(c, p, m, 2, '試砍基準', false, { noGain: 1, autoCrit: 1 });
  // 疊加 actK × 1.5、riposte × 1.5、hide × 1.8、nc × 1.3、giant × 1.4 = 7.37× 附加倍率
  c.arts.actK = 1.5; c.riposte = true; c.arts.st.hide = { t: 5 }; c.arts.nc = 1;
  c.eq.ring.pas = 'giant';
  const dStack = A.strike(c, p, m, 2, '試砍極限疊乘', false, { noGain: 1, autoCrit: 1 });
  E.setRandom(Math.random);
  t('爆發乘區軟天花板：多層疊乘（7.37× 附加）平滑收斂至 ~5.8× 防秒殺', dStack > dBase * 5.2 && dStack < dBase * 6.3, { dBase, dStack, ratio: (dStack / dBase).toFixed(2) });
  // 隊友承傷走平滑防禦減傷
  const ally = P.mkAlly({ id: 'a_c2', n: '鐵壁', lv: 5, fam: '測', wt: 'sword', role: 'front', st: { str: 3000, end: 2500, dex: 1500, agi: 800, mag: 100 }, gq: 1.4 });
  c.party = { ids: ['a_c2'], mem: [ally], gone: [], down: {} };
  const hpA0 = ally.hp;
  E.setRandom(() => .99);
  P.hitAlly(c, { id: 9, k: 'fomor', n: '弗摩爾', atk: 5000, def: 100, spd: 50, dex: 100, hp: 99999, maxhp: 99999, st: {}, ag: {} }, ally, null);
  E.setRandom(Math.random);
  t('隊友承傷對齊平滑防禦減傷（受實質傷害且不會被一掌拍死）', ally.hp < hpA0 && ally.hp > hpA0 * .6, { before: hpA0, after: ally.hp });
}

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`combat2: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
