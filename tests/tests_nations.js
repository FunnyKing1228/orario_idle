'use strict';
// 外國有競爭力（使用者 12-09「其他國家跟雜魚一樣」）：國力照歐拉麗的幾成、會追趕、有高手、戰爭的帶頭者是高手、挖角、收購單、搶特別種
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_nations_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata'), NM = require(ROOT + '/src/named');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let seed = 3; E.setRandom(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648));
const world = { chars: {} };
const c = E.newChar('na', 'na', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.na = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const W = WM.W, N2 = WM._nat2, S = WM._nat.natW(), ks = Object.keys(WD.NATIONS), O = N2.orPower();
// 1. 國力
t('每一國的國力約是歐拉麗的 R 成（不再是十分之一）', ks.every((k) => Math.abs(N2.natPower(k) / O - WD.NAT_POWER[k].R) < .05), ks.map((k) => (N2.natPower(k) / O).toFixed(2)));
t('歐拉麗仍是第一', ks.every((k) => N2.natPower(k) < O));
const V = WM._nat.natView ? WM._nat.natView() : null;
// 2. 追趕：國力被打低，會慢慢追回來；R 自己慢慢長、有上限
{ const s = S.kaios, k0 = s.k; s.k = k0 * .5; const p0 = N2.natPower('kaios'); for (let d = 0; d < 20; d++) N2.natGrow();
  t('落後了會追趕', N2.natPower('kaios') > p0 * 1.3, [p0, N2.natPower('kaios')]);
  for (let d = 0; d < 400; d++) N2.natGrow(); t('R 慢慢長、不超過上限', s.R <= WD.NAT_POWER.kaios.Rmax + 1e-9 && s.R > WD.NAT_POWER.kaios.R, s.R); }
// 3. 高手跟著國力長
{ const s = S.rakia, lv0 = N2.natElites('rakia')[0].lv; s.R = WD.NAT_POWER.rakia.R + .31; t('國力目標高了，高手升級（每 0.15 一級）', N2.natElites('rakia')[0].lv === Math.min(7, lv0 + 2), [lv0, N2.natElites('rakia')[0].lv]);
  s.R = 2; t('高手最多 Lv.7', N2.natElites('rakia').every((e) => e.lv <= 7)); s.R = WD.NAT_POWER.rakia.R; }
// 4. 戰爭的對手：最後一個是叫得出名字的高手
{ const foes = N2.nwFoes('rakia', false);
  const cap = foes[foes.length - 1] || {}, top = Math.max(...N2.natElites('rakia').map((e) => e.lv));
  t('帶頭的是高手（有稱號、名字、等級＝最強的高手）', cap.elite === 1 && /「.+」/.test(cap.n) && cap.lv === top, cap);
  t('兵的等級照「訓練過的平均」（拉基亞不再是 Lv.1）', foes.slice(0, 4).every((e) => e.lv >= 2), foes.map((e) => e.lv)); }
// 4b. 切磋：名號遞增、強度跟玩家最深走（不能卡在國家淺層）
{ const foes = N2.nwFoes('altena', true);
  t('切磋對手名號不重複一串戰士', foes.slice(0, 4).map((e) => e.n).every((n, i, a) => a.indexOf(n) === i) && foes.slice(0, 4).every((e) => /新銳|精銳|猛將|宿將/.test(e.n)), foes.map((e) => e.n));
  t('切磋最後一場是高手', foes[4].elite === 1 && /「.+」/.test(foes[4].n), foes[4]);
  const Foe = WM._foe, mk = () => ({ k: 'w_foe', n: 'x', hp: 100, maxhp: 100, atk: 10, ghk: 1, gak: 1, def: 1, dex: 1, lv: 1 });
  // 補一個假怪物基底給 warToughen（MON.w_foe）
  const D = require(ROOT + '/src/data');
  if (!D.MON.w_foe) D.MON.w_foe = { hp: 100, atk: 10, def: 5, dex: 5 };
  c.maxFloor = 55; c.lv = 5;
  const floors = [0, 1, 2, 3, 4].map((i) => Foe.cupFloor(c, i, 5, foes[i]));
  t('切磋樓層跟最深走且遞增', floors[0] >= Math.round(55 * 0.88) - 1 && floors[4] > floors[0] && floors[4] >= 55, floors);
  const hps = [];
  for (let i = 0; i < 5; i++) {
    const m = mk(), e = { ...foes[i], cup: 1, f: floors[i] };
    Foe.scaleFoe(c, m, { ...e, adv: true }); Foe.warToughen(c, m, i, 5, e); Foe.pvpBuff(m);
    const k = 1.35 + 0.2 * i; m.hp = m.maxhp = Math.round(m.maxhp * k);
    hps.push(m.maxhp);
  }
  const shallow = mk(), se = { ...foes[0], cup: 0 }; // 舊邏輯：不帶 f／cup → 卡國家淺層
  Foe.scaleFoe(c, shallow, { ...se, adv: true }); Foe.warToughen(c, shallow, 0, 5, se); Foe.pvpBuff(shallow);
  t('切磋血量一場比一場厚', hps.every((h, i) => i === 0 || h > hps[i - 1]), hps);
  t('切磋比卡國家淺層硬得多', hps[0] > shallow.maxhp * 1.5, [hps[0], shallow.maxhp]);
}
// 5. 挖角：只挖沒有真人玩家的眷族；人不在城裡；回來會變強
{ const R0 = E.H ? null : null; WD.NAT_POWER.altena.poach = 1e9; const rnd0 = H.api.rnd;
  for (const n of W.npcs) if (n.st === 'abroad') { n.st = 'town'; n.abroad = null; }
  W.npcs.filter((n) => n.lv >= 3 && n.st !== 'dead').slice(0, 30).forEach((n) => { n.st = 'town'; });
  N2.poachDaily(); const ab = W.npcs.filter((n) => n.st === 'abroad');
  t('挖走了一個 Lv.3 以上', ab.length === 1 && ab[0].lv >= 3, ab.map((n) => [n.n, n.lv]));
  const n = ab[0];
  if (n) {
    t('不是玩家的眷族', n.fam !== 'hestia');
    t('人不在城裡（不算眷族成員）', !W.npcs.filter((x) => x.fam === n.fam && x.st !== 'dead' && x.st !== 'abroad').includes(n));
    t('上新聞', W.news.some((x) => x.s.includes(n.n) && /挖角/.test(x.s)));
    c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 40; c.wd.inbox = [];
    const lv0 = n.lv, e0 = n.exc; n.abroad.back = 0; N2.poachDaily();
    t('到期回來：回到城裡、偉業多了一截', n.st === 'town' && !n.abroad && (n.lv > lv0 || n.exc > e0), [n.st, lv0, n.lv, e0, n.exc]);
    t('回來通知有交情的人', (c.wd.inbox || []).some((m) => /回來了|路上學了不少/.test(m.s) && m.s.includes(n.n)), c.wd.inbox);
  }
  WD.NAT_POWER.altena.poach = .35; }
// 6. 收購單：在懸賞板上、價錢 ×1.6、到期有新聞
{ W.bounties = W.bounties.filter((b) => !b.nat); WD.NAT_POWER.kaios.buy = 1e9; N2.natBuyDaily(); WD.NAT_POWER.kaios.buy = .5;
  const b = W.bounties.find((x) => x.nat && !x.done);
  t('外國收購單貼在懸賞板', b && b.kind === 'mat' && b.who === WD.NATIONS[b.nat].n && /收購/.test(b.goal), b);
  if (b) { b.until = W.sec - 1; WM._hourly(); t('到期沒人交：上新聞', W.news.some((x) => /收購單到期/.test(x.s))); } }
// 7. 外國高手搶特別種
{ const A = WM._api(); const sc = NM.S(); sc.list = [];
  const api = WM._api; WM._api = () => ({ ...api(), natHunter: () => ({ k: 'telskyura', nat: '特爾斯庫拉', n: '娜爾・梵蒂', title: '迦梨的雙刃', lv: 6 }) });
  const N = NM.birth(0); WM._api = api;
  t('特別種被外國高手盯上：寫在傳聞、時間變短', N && N.rival && N.until <= W.sec + 1800 + 1 && W.news.some((x) => /娜爾・梵蒂/.test(x.s)), N);
  if (N) { NM.gone(N, null); t('沒人搶到：被外國高手搶先打倒', W.news.some((x) => /搶先打倒/.test(x.s) && x.s.includes('特爾斯庫拉'))); } }
// 8. 世界排名上新聞：每 7 天快報；名次互換一則
{ W.natRank = null; W.natRankDay = null; const n0 = W.news.length; N2.natRankNews();
  t('第一次：排名快報（歐拉麗第一，外國寫幾成）', W.news.slice(n0).some((x) => /【世界排名】1\. 歐拉麗/.test(x.s) && /%）/.test(x.s)), W.news.slice(n0).map((x) => x.s));
  const n1 = W.news.length; N2.natRankNews(); t('同一天不重複快報', W.news.length === n1);
  const R = N2.natRanking(), last = R[R.length - 1].k, second = R[1].k; S[last].k *= (N2.natPower(second) / N2.natPower(last)) * 1.05;
  const n2 = W.news.length; N2.natRankNews();
  t('最後一名衝到第二：上新聞', W.news.slice(n2).some((x) => x.s.includes(WD.NATIONS[last].n) && /升上世界第 2/.test(x.s)), W.news.slice(n2).map((x) => x.s)); }
// 9. 名次有黏性：只多 1% 不算超過；世界頁的順序跟新聞一致
{ const R = N2.natRanking().filter((x) => x.k !== 'orario'), a = R[0].k, b = R[1].k; S[b].k *= (N2.natPower(a) / N2.natPower(b)) * 1.01;
  const n0 = W.news.length; N2.natRankNews();
  t('只多 1%：不換名次、不上新聞', !W.news.slice(n0).some((x) => /國力超過了/.test(x.s)) && W.natRank.indexOf(a) < W.natRank.indexOf(b));
  const V = WM._nat.natView().list.map((x) => x.k); t('世界頁照新聞的名次排', V.indexOf(a) < V.indexOf(b), V); }
// 10. 人在國外：不會出現在城外的戰況（替歐拉麗出戰）
{ const top = W.npcs.filter((n) => WM._inCity(n) && n.st !== 'exp' && n.st !== 'hurt' && !n.trap && n.fam && n.fam !== 'thanatos').sort((x, y) => (y.lv || 1) - (x.lv || 1))[0];
  const st0 = top.st; top.st = 'abroad'; top.abroad = { k: 'rakia', back: 1e9, from: 0 };
  t('人在國外不算在城裡', !WM._inCity(top));
  const sc = WM._nwScene({ k: 'rakia' }, [], true);
  t('外國戰爭的戰況裡沒有人在國外的人', sc && !JSON.stringify(sc).includes(top.n), top.n);
  top.st = st0; top.abroad = null; t('回來了又算', WM._inCity(top)); }
console.log(`nations: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
