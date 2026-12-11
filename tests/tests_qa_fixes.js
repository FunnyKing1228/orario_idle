'use strict';
// 遊戲系統設計與 QA 審查修復回歸測試
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-qafix-'));
process.env.DATA_DIR = DIR;
process.env.ORARIO_LVGATE = '1';

const E = require(path.join(ROOT, 'src/engine'));
const D = require(path.join(ROOT, 'src/data'));
const I = require(path.join(ROOT, 'src/items'));
const H = E.H;
const F = require(path.join(ROOT, 'src/fun'));
const AR = require(path.join(ROOT, 'src/arts'));
const BR = require(path.join(ROOT, 'src/branches'));
const PR = require(path.join(ROOT, 'src/priest'));
const SI = require(path.join(ROOT, 'src/spellinstinct'));
const AF = require(path.join(ROOT, 'src/accfx'));
const SM = require(path.join(ROOT, 'src/smith'));
const MK = require(path.join(ROOT, 'src/market'));
const PY = require(path.join(ROOT, 'src/party'));
const BO = require(path.join(ROOT, 'src/boss'));
const CO = require(path.join(ROOT, 'src/coop'));
const LG = require(path.join(ROOT, 'src/lvgate'));
const WM = require(path.join(ROOT, 'src/world'));

let pass = 0, fail = 0;
const t = (name, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', name, info === undefined ? '' : info); } };

const c1 = E.newChar('tok_qaAlpha111', '測甲', 'sword');
const c2 = E.newChar('tok_qaBeta222', '測乙', 'dagger');
c1.online = true; c2.online = true; c1.log = []; c2.log = [];
c1.lv = 6; c2.lv = 6; c1.maxFloor = 70; c2.maxFloor = 70;
c1.money = 2e8; c2.money = 2e8;
const world = { chars: { [c1.id]: c1, [c2.id]: c2 }, chat: [], news: [] };
H.run('worldLoad', DIR, world);

// --- S1: 鍛冶自接單禁止 + 委託成品不帶商店原價（阻斷套利印鈔） ---
{
  MK._reset();
  c1.dev = ['smith']; c1.loc = { town: true }; c2.loc = { town: true };
  const gk = 'meteorsword';
  const need = E.craftNeed(D.GEAR[gk], 'fine');
  c1.mats = { ...need.need }; c2.mats = { ...need.need };
  t('鍛冶可貼單', H.first('command', c1, { a: 'od_post', k: gk, q: 'fine', pay: 1 }) === null);
  const oid1 = MK.M.orders[0].id;
  t('鍛冶不能接自己貼的委託', typeof H.first('command', c1, { a: 'od_take', id: oid1 }) === 'string');
  H.first('command', c1, { a: 'od_cancel', id: oid1 });
  // 雙人成交成品賣價不得為 3,100 萬
  t('他人貼單成功', H.first('command', c2, { a: 'od_post', k: gk, q: 'fine', pay: 1 }) === null);
  const oid2 = MK.M.orders[0].id;
  const inv0 = c2.inv.length;
  t('鍛冶接他人委託成功', H.first('command', c1, { a: 'od_take', id: oid2 }) === null);
  const crafted = c2.inv[inv0];
  t('委託成品移除 cost 不帶商店半價套利', crafted && crafted.cost == null && I.priceOf(crafted) < 1e6, crafted && crafted.cost);
}

// --- S2: 地上暈倒不得複製魔石 ---
{
  c1.wd.god = 'hestia'; c1.stones = 10000; c1.stoneN = 50; c1.bag = {};
  c1.loc = { f: 0, zone: 'philia' }; c1.state = 'hunt'; c1.hp = 1;
  WM._wx(c1).snap = { s: 10000, n: 50, b: {} };
  H.run('faint', c1, { n: '逃出的怪' });
  t('地上暈倒不複製魔石', c1.stones === 10000 && c1.stoneN === 50, [c1.stones, c1.stoneN]);
  c1.loc = { town: true };
}

// --- S4: 真人組隊進 B17 歌利亞不應把 c.mons 洗成空 ---
{
  CO._reset(); BO._reset && BO._reset();
  c1.loc = { f: 17, zone: 'hall' }; c2.loc = { f: 17, zone: 'hall' };
  c1.trip = null; c2.trip = null; c1.state = 'hunt'; c2.state = 'hunt';
  c1.hp = E.stats(c1).maxhp; c2.hp = E.stats(c2).maxhp;
  c1.mons = []; c2.mons = [];
  t('組隊邀請成立', CO.command(c1, { a: 'c_inv', n: c2.name }) === null);
  const gid = CO.view(c2).coInv[0].g;
  t('組隊接受成立', CO.command(c2, { a: 'c_acc', g: gid }) === null);
  CO.begin(); CO.pre(c1); CO.pre(c2); CO.post(c1); CO.post(c2);
  CO.endTick(); BO.tick(); CO.endTick();
  t('組隊進歌利亞後兩人都看得到歌利亞', c1.mons.some((m) => m.ext) && c2.mons.some((m) => m.ext), [c1.mons.length, c2.mons.length]);

  // --- S3: 祈禱師 smite 擊殺共用王走 BO.defeat，不留殭屍王 ---
  const gol = c1.mons.find((m) => m.ext);
  gol.hp = 1;
  c1.arts.sn = { p_sanct: 1, p_judg: 1 }; c1.arts.nm = { p_sanct: 1e7, p_judg: 1e7 };
  c1.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  H.run('combatTick', c1, E.stats(c1));
  t('祈禱師審判打死歌利亞走正常擊殺（不再殭屍復活）', BO.view(c1).bx.alive === false, BO.view(c1).bx.alive);
  CO._reset();
  c1.loc = { town: true }; c2.loc = { town: true }; c1.mons = []; c2.mons = [];
}

// --- S5: Lv.6 在 B61-B70 偉業不再被誤砍成 25% ---
{
  t('B61 門檻為 Lv.6', F.needLv(61) === 6 && F.needLv(70) === 6 && F.needLv(60) === 5);
  const c6 = E.newChar('tok_lv6', '六級', 'sword');
  c6.lv = 6; c6.exc = 0; c6.loc = { f: 65, zone: 'main' }; c6.log = [];
  F.addExc(c6, 100, '測試偉業', 65);
  t('Lv.6 在 B65 拿滿 100% 偉業', c6.exc === 100, c6.exc);
}

// --- S6 & LvGate bugs + Design #4 ---
{
  const g = E.newChar('tok_gate', '試煉', 'sword');
  g.lv = 5; g.online = true; g.log = []; g.maxFloor = 45;
  g.st = { str: 600, end: 300, dex: 300, agi: 300, mag: 100 };
  g.exc = F.LV_NEED[5] - F.EXC_SOFT_GAP;
  g.loc = { f: 34, zone: 'main' }; g.hp = E.stats(g).maxhp;
  t('開琉成功', LG.begin(g, 5) === null && g.lvGate.fight === 1);
  // 不可自動逃跑、不可切區、不可戰中點流派
  g.hp = 10;
  const fleeBefore = g.mons.length;
  AR.playerAct(g, E.stats(g)); // 即使殘血也不能 flee 清場
  t('隱藏關不會自動逃跑清場', g.lvGate.fight === 1 && g.mons.length === fleeBefore || g.hp <= 0);
  g.hp = E.stats(g).maxhp; g.lvGate.fight = 1;
  t('隱藏關中不可換區', typeof E.goDungeon(g, 34, 'bone') === 'string');
  g.tp = 5;
  t('隱藏關中不可臨時點流派', typeof AR.learnNode(g, 'g_block') === 'string');

  // 琉精神歸零應持續回氣直到 100，不再 0->7->2->0
  const ryu = LG.living(g)[0];
  ryu.mind = 5; ryu._mindDry = 0; g.lvGate.healCast = 0; g.lvGate.windT = 0;
  LG.tickRyu(g, E.stats(g)); // 5 -> 0, _mindDry = 1
  const dry1 = ryu._mindDry === 1 && ryu.mind === 0;
  LG.tickRyu(g, E.stats(g)); // 0 -> 7
  LG.tickRyu(g, E.stats(g)); // 7 -> 14（舊 bug 會掉回 2）
  t('琉精神歸零會穩定回氣不震盪', dry1 && ryu.mind === 14 && ryu._mindDry === 1, [ryu.mind, ryu._mindDry]);
  for (let i = 0; i < 20 && ryu._mindDry; i++) LG.tickRyu(g, E.stats(g));
  t('琉氣息可重新灌滿', ryu._mindDry === 0 && ryu.mind === 100, [ryu._mindDry, ryu.mind]);

  // 隱藏關禁飾品吸血、分支吸血與魔吸
  g.eq.ring = { id: 'lr1', slot: 'ring', n: '吸戒', q: 'rare', f: 30, band: 14, fixed: {}, lines: [{ s: 'leech', v: .1, tier: 1 }], enh: {}, plus: 0, tries: 0 };
  g.invVer = (g.invVer || 0) + 1;
  g.hp = 100;
  H.run('dealt', g, ryu, 50000, { p: E.stats(g) });
  t('隱藏關飾品吸血被擋住', g.hp === 100, g.hp);
  LG.end(g, 'win');

  // 奧塔爾：狂暴結束後遵守 9 秒疲勞，不再 0.5 秒後立刻重開狂暴
  g.lv = 6; g.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; g.loc = { f: 42, zone: 'main' }; g.hp = E.stats(g).maxhp;
  t('開奧塔爾成功', LG.begin(g, 6) === null);
  const ot = LG.living(g)[0];
  ot.hp = ot.maxhp * .4; ot.rage = 1; ot.rageT = .5; g.lvGate.viniT = 0; g.lvGate.viniCast = 0;
  LG.tickOttar(g, E.stats(g)); // 進疲勞 weakT = 9
  const afterWeak = ot.rage === 0 && g.lvGate.weakT > 0;
  LG.tickOttar(g, E.stats(g)); // 下一個 tick 不得立刻再狂暴
  t('奧塔爾疲勞期不再立刻重開狂暴', afterWeak && ot.rage === 0 && g.lvGate.weakT > 0 && g.lvGate.weakT < 9, [ot.rage, g.lvGate.weakT]);
  // Design #4：非暴擊坦構築奧塔爾血量低於高暴擊構築
  const hpTank = ot.maxhp;
  LG.end(g, 'win');
  const gCrit = E.newChar('tok_gatec', '暴擊', 'sword');
  gCrit.lv = 6; gCrit.online = true; gCrit.log = []; gCrit.maxFloor = 45;
  gCrit.st = { str: 600, end: 300, dex: 900, agi: 300, mag: 100 };
  gCrit.eq.ring = { id: 'cr1', slot: 'ring', n: '暴戒', q: 'rare', f: 40, band: 20, fixed: {}, lines: [{ s: 'crit', v: .4, tier: 1 }, { s: 'critDmg', v: 1.5, tier: 1 }, { s: 'armorPen', v: .5, tier: 1 }], enh: {}, plus: 0, tries: 0 };
  gCrit.exc = F.LV_NEED[6] - F.EXC_SOFT_GAP; gCrit.loc = { f: 42, zone: 'main' }; gCrit.hp = E.stats(gCrit).maxhp;
  LG.begin(gCrit, 6);
  const hpCrit = LG.living(gCrit)[0].maxhp;
  t('奧塔爾血量依暴擊／穿透構築分級（坦／法較公平）', hpCrit > hpTank * 1.4, [hpTank, hpCrit]);
}

// --- S7: pexpView / esc 公開 ID + Co-op 護送交接 ---
{
  c1.loc = { town: true }; c2.loc = { town: true };
  c1.wd.pexp = { to: 30, from: 25, until: WM._api().W.sec + 3600, sup: 10, sup0: 10, mem: [] };
  c2.wd.pexp = null;
  const pv = WM._pvp.lightView(c2);
  t('pexpView 不含隊長原始 token', !JSON.stringify(pv).includes('tok_qaAlpha111'));
  t('pexpView 用 pubId', pv.pexp.open.some((o) => o.id === E.pubId(c1)), JSON.stringify(pv.pexp.open));
  c1.wd.pexp = null;
}

// --- A3 / C1 / C2 / C4 / Design #2 & #3 ---
{
  // B63-B70 裝備前綴無 undefined
  const names = [63, 65, 68, 70].map((f) => I.makeItem(Math.random, { f, band: I.bandOf(f), q: 'fine' }).n);
  t('B63-70 裝備名稱無 undefined', names.every((n) => n && !n.includes('undefined')), names);

  // accfx 洗石後隨 invVer 立即更新快取
  const ca = E.newChar('tok_acc', '飾測', 'sword');
  ca.eq.ring = { id: 'r1', slot: 'ring', n: '戒', q: 'rare', f: 20, band: 10, fixed: {}, lines: [], enh: {}, plus: 0, tries: 0 };
  t('初始無飾品效果', AF.acc(ca) === null);
  ca.eq.ring.lines.push({ s: 'leech', v: .05, tier: 1 }); ca.invVer++;
  t('洗石後 invVer 更新立刻刷新 accfx', !!(AF.acc(ca) && AF.acc(ca).leech === .05), AF.acc(ca));

  // 連升兩級不丟發展能力
  const cd = E.newChar('tok_dev', '連升', 'sword'); cd.log = [];
  F.levelUp(cd); F.levelUp(cd);
  t('連升兩級可選兩次發展能力', F.pickDev(cd, 'hunter') === null && F.pickDev(cd, 'swift') === null && cd.dev.length === 2, [cd.dev, cd.devPick]);

  // 祈禱師 p_cap 不扣滿血隊友血
  const cp = E.newChar('tok_pr', '祈', 'staff'); cp.log = [];
  cp.arts.sn = { p_cap: 1 }; cp.arts.nm = { p_cap: 0 }; // Rank I -> m = 0.4
  cp.party = { mem: [{ id: 'a1', n: '坦', ko: false, hp: 1000, s: { maxhp: 1000 } }] };
  cp.hp = 0; PR.saveFromDeath(cp, E.stats(cp));
  t('神蹟 Rank I 不把滿血隊友扣到 40%', cp.party.mem[0].hp === 1000, cp.party.mem[0].hp);

  // spellinstinct 會放長詠唱傳說魔導書（judgment）
  const cs = E.newChar('tok_sp', '法', 'staff');
  cs.arts.spells = ['judgment'];
  const sp = E.stats(cs);
  const picked = SI.pickSpell(cs, sp, { hp: 1e6, maxhp: 1e6 }, () => true, 1, 'staff');
  t('預設自動選招會施放審判（judgment）', picked === 'judgment', picked);

  // B68 隕鐵林的鐵拳 quake 震地可觸發
  const cf = E.newChar('tok_fst', '拳', 'fist'); cf.log = []; cf.loc = { f: 10, zone: 'main' }; cf.state = 'hunt';
  cf.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  cf.eq.weapon = { id: 'mf1', slot: 'weapon', sub: 'fist', n: '隕鐵林的鐵拳', q: 'myth', pas: 'quake', f: 68, band: 33, fixed: { atk: 500 }, lines: [], enh: {}, plus: 0, tries: 0 };
  const tm = E.spawn(cf, 'goblin'); tm.hp = tm.maxhp = 1e9;
  cf.combo = 2; // 下一拳是第三拳 fistFin
  E.basicAttack(cf, E.stats(cf), tm);
  t('B68 隕鐵林的鐵拳第三拳觸發震地', cf.log.some((l) => /震地/.test(l.s)), cf.log.map((l) => l.s));

  // Design #3: Lv.2 打倒中層正常牛頭人也能解鎖「英雄願望」
  const ch = E.newChar('tok_hero', '英', 'sword'); ch.log = []; ch.lv = 2; ch.loc = { f: 15, zone: 'main' };
  F.onKill(ch, { k: 'minotaur', n: '牛頭人', hp: 0 });
  t('Lv.2 打中層牛頭人也能解鎖英雄願望', (ch.cnt.mino || 0) >= 1, ch.cnt.mino);

  // Design #2: E.pow 計入 matk
  const pLowAtk = E.pow({ atk: 20, matk: 800, def: 50, maxhp: 400, spd: 80 });
  const pNoMatk = E.pow({ atk: 20, matk: 0, def: 50, maxhp: 400, spd: 80 });
  t('E.pow 正確計入 matk', pLowAtk > pNoMatk + 1000, [pLowAtk, pNoMatk]);
}

fs.rmSync(DIR, { recursive: true, force: true });
console.log(`qa_fixes: ${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
