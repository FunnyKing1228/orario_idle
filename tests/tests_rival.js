'use strict';
// Y4 宿敵「黑角」：找上門的條件、數值照你算、一擊上限、被放過、打贏得偉業不會死、成長、紀錄
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_rival_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const D = require(ROOT + '/src/data'), E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), RV = require(ROOT + '/src/rival'), AR = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('rv', 'rv', 'spear'); c.online = true; c.lastSeen = Date.now(); c.lv = 2; c.maxFloor = 8; c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
const P = RV.RV, p0 = P.p; P.p = 1;
const hunt = (f) => { c.loc = { f, zone: 'main' }; c.mons = []; c.state = 'hunt'; c.trip = null; c.hp = E.stats(c).maxhp; };
const kill = () => H.run('kill', c, { k: 'goblin', lv: 1 });
const has = () => (c.mons || []).find((m) => m.rival);

// 1. 什麼時候不會來
hunt(2); kill(); t('B2 不會來', !has());
hunt(5); c.hp = E.stats(c).maxhp * .5; kill(); t('血不夠不會來', !has());
hunt(5); c.coop = { id: 'x' }; kill(); t('組隊不會來', !has()); c.coop = null;
c.wd = c.wd || {}; hunt(5); c.wd.pexp = { to: 9 }; kill(); t('遠征中不會來', !has()); c.wd.pexp = null;
hunt(5); c.intern = { ids: [1] }; kill(); t('帶實習生不會來', !has()); c.intern = null;
hunt(5); c.mons = [{ k: 'goblin', hp: 5 }]; kill(); t('還有怪在打不會來', !has());
// 2. 來了：長槍的先手刺不會秒掉牠
hunt(5); kill(); const m = has();
t('一個人在 B5：黑角找上門', !!m && c.rival.on === 1);
t('先手一擊之後還有血（不會開場就倒）', m && m.hp > m.maxhp * .9, m && [m.hp, m.maxhp]);
t('只有牠一隻', c.mons.length === 1);
t('第一次的台詞', c.log.some((l) => (l.s || '').includes('跟我打')));
const st = E.stats(c);
t('牠很耐打（要砍 40 下以上）', m.maxhp / st.atk >= 40, [m.maxhp, st.atk]);
t('危險度不低於你高一級', m.lv >= c.lv + 1, m && m.lv);
t('危險度跟樓層帶對齊（≥ 當地普通怪上限）', m.lv >= 5, m && m.lv); // B5 main 普通怪約 4–5
// 3. 冷卻：同一場不會再來第二隻
kill(); t('不會疊第二隻', c.mons.filter((x) => x.rival).length === 1);
// 4. 一擊上限
{ const a0 = m.atk; m.atk = 1e7; let worst = 0;
  for (let i = 0; i < 30; i++) { c.hp = st.maxhp; c.arts.st = {}; c.arts.md = 0; AR.hitPlayer(c, m, st); worst = Math.max(worst, st.maxhp - c.hp); }
  const n = D.monHitSegs(m, c.loc.f);
  m.atk = a0; t('連斬每一段最多一成五', worst > 0 && worst <= (st.maxhp * P.cap + 1) * n, [worst, st.maxhp, n]); c.hp = st.maxhp; }
// 4b. 連斬（12-10）：普攻 2 段（B20+ 3）、蓄力 3 段（B30+ 4）；段數多總傷更高
{ const rel = { k: 1.6, n: '大刀' };
  t('連斬段數', D.monHitSegs(m, 8) === 2 && D.monHitSegs(m, 8, rel) === 3 && D.monHitSegs(m, 25) === 3 && D.monHitSegs(m, 35, rel) === 4,
    [D.monHitSegs(m, 8), D.monHitSegs(m, 8, rel), D.monHitSegs(m, 25), D.monHitSegs(m, 35, rel)]);
  const dmg = (rv) => { let s = 0; E.setRandom(() => .5); for (let i = 0; i < 20; i++) { c.hp = st.maxhp * 10; c.arts.st = {}; c.arts.md = 0; const h0 = c.hp; const mm = Object.assign({}, m, { rival: rv, hitCap: 9 }); AR.hitPlayer(c, mm, st); s += h0 - c.hp; } E.setRandom(Math.random); return s; };
  const a = dmg(1), b = dmg(0);
  t('連斬總傷比一般怪的同一下重', a > b * 1.15, [a, b]); c.hp = st.maxhp; }
// 4c. 成長（12-10）：黑角的血是為了打得久灌的，成長照「跟你一樣強」算，不吃滿 2.5 倍
{ t('黑角固定成長比', m.gr === P.gr && P.gr === 1, m.gr);
  const rOld = AR.powOf(m) / E.pow(st);
  t('以前算成遠強於你（吃滿 2.5 倍）', rOld * rOld >= 2.5, rOld);
  t('現在照一樣強算（1 倍，約以前的四成）', AR.gRatio(m, st) === 1); }
// 5. 血到三成：被放過，不會倒
{ const k0 = c.rival.k; c.hp = st.maxhp * .25; H.run('combatTick', c, st);
  t('三成以下：牠收刀', !has() && c.rival.on === 0 && c.rival.l === 1);
  t('你沒倒下', c.hp > 0);
  t('牠變強了一點', c.rival.k > k0 && c.rival.k < k0 * 1.05, c.rival.k); }
// 6. 冷卻內不再來；冷卻過了再來
hunt(5); kill(); t('冷卻內不會再來', !has());
c.rival.last -= P.cd + 1; hunt(5); kill(); const m2 = has();
t('冷卻過了又來', !!m2);
t('第二次的台詞不一樣', !c.log[c.log.length - 1].s.includes('跟我打') || c.log.some((l) => /找到你了|繼續|你變強了|放你走|還沒完|不會再跪|別跑|逃過一次/.test(l.s || '')));
t('第二次比第一次強', m2.maxhp > m.maxhp, [m2.maxhp, m.maxhp]);
t('被放過後再遇對峙', /放你走|還沒完|起來/.test(RV.meetLine({ n: 1, w: 0, log: [{ res: 'lose' }] })));
t('贏過後再遇對峙', /不會再跪|上次的仇|贏過我/.test(RV.meetLine({ n: 1, w: 1, log: [{ res: 'win' }] })));
t('退開後再遇對峙', /別跑|逃過一次|退開了/.test(RV.meetLine({ n: 1, w: 0, log: [{ res: 'flee' }] })));
t('宿敵對峙', /宿敵|又是你/.test(RV.meetLine({ n: 8, w: 5, log: [{ res: 'win' }] })));
// 7. 打贏：攔下 kill，牠不會死、給偉業
{ const e0 = c.exc || 0, k0 = c.rival.k; c.hp = st.maxhp; m2.hp = 0;
  const r = H.first('rivalDown', c, m2);
  t('rivalDown 攔下（牠不會死）', r === true && !has());
  t('贏了：偉業照等級和牠的強度（Lv2、第一次）', Math.abs((c.exc || 0) - e0 - RV.winExc(2, true, k0)) < .01 && (c.exc || 0) - e0 > P.exc + P.firstExc, [c.exc, e0, RV.winExc(2, true, k0)]);
  t('紀錄：一勝一放過', c.rival.w === 1 && c.rival.l === 1 && c.rival.n === 2, c.rival);
  t('輸了以後牠練得更兇（+8%；一下子就輸的話最多 +24%）', c.rival.k / k0 >= 1 + P.growLose - 1e-9 && c.rival.k / k0 <= 1 + P.growLose * P.fastMax + 1e-9, c.rival.k / k0);
  t('偉業紀錄有寫', (c.excLog || []).some((x) => x.why.includes('黑角')));
  t('首勝稱號', (c.wd.rivalT || []).includes('黑角的對手') && c.log.some((l) => /黑角的對手/.test(l.s))); }
// 8. 回城＝退開
c.rival.last -= P.cd + 1; hunt(5); kill(); t('又來了', !!has());
H.run('town', c); t('回城：算退開', c.rival.on === 0 && c.rival.n === 3 && c.rival.log[c.rival.log.length - 1].res === 'flee');
// 9. 畫面
{ const v = H.merge('view', c).rival; t('畫面有紀錄', v && v.n === 3 && v.w === 1 && v.l === 1 && v.log[0].res === 'flee', v);
  t('畫面：牠強了多少（贏 1 次 +8%、被放過 1 次 +3%）', v.grow === Math.round((c.rival.k - 1) * 100) && v.grow >= 11, [v.grow, c.rival.k]); }
// 9b. 一對一：決鬥中旁邊的怪不會加進來
{ c.rival.last = null; hunt(5); c.hunt = true; kill(); const m3 = has();
  let extra = 0; for (let i = 0; i < 240; i++) { if (!has()) break; c.spawnIn = 0; c.hp = E.stats(c).maxhp; E.tickChar(c, Date.now()); extra = Math.max(extra, (c.mons || []).filter((x) => !x.rival).length); }
  t('決鬥中沒有別的怪加進來', !!m3 && extra === 0, extra); if (c.rival.on) RV.end(c, 'flee'); c.mons = []; }
// 9c. 怪潮的樓層：一對一時整波怪也不會湧進來（以前偶爾會多 3 隻）
{ const D = require(ROOT + '/src/data'), ao = D.areaOf; D.areaOf = (f, z) => ({ ...ao(f, z), tide: 1 });
  c.rival.last = null; hunt(5); c.hunt = true; kill(); const m4 = has(); c.tideIn = 0;
  let extra = 0; for (let i = 0; i < 40; i++) { if (!has()) break; c.spawnIn = 99; c.hp = E.stats(c).maxhp; E.tickChar(c, Date.now()); extra = Math.max(extra, (c.mons || []).filter((x) => !x.rival).length); }
  t('怪潮樓層：決鬥中也沒有怪潮', !!m4 && extra === 0, [!!m4, extra]); if (c.rival.on) RV.end(c, 'flee'); c.mons = [];
  c.tideIn = 0; c.hunt = true; E.tickChar(c, Date.now()); t('怪潮樓層：沒決鬥時怪潮照來', c.mons.length >= 3, c.mons.length); c.mons = []; D.areaOf = ao; }
// 10. sim 裡預設不出現（紅線數字不變）
{ process.env.ORARIO_SIM = '1'; c.rival.last = null; hunt(5); kill(); t('sim 預設不出現', !has()); delete process.env.ORARIO_SIM; }
P.p = p0;
// 偉業的算法（12-08 照提案）：Lv1 照舊；Lv2 起 × 門檻比例 × 牠的成長（最多 ×2）
t('Lv1：第一次 6、之後 4，不受牠的強度影響', RV.winExc(1, true, 1) === 6 && RV.winExc(1, false, 1.8) === 4);
t('Lv3：基準 16、第一次 24', RV.winExc(3, false, 1) === 16 && RV.winExc(3, true, 1) === 24);
t('牠越強給越多，最多 ×1.25', RV.winExc(3, false, 1.25) === 20 && RV.winExc(3, false, 5) === 20);
t('Lv4 約一級的 4%', RV.winExc(4, false, 1) === 48);
t('超過表的等級照最高一級算', RV.winExc(8, false, 1) === RV.winExc(6, false, 1));
t('冷卻與出現率收緊', P.cd >= 10000 && P.p <= 1 / 60);
t('血量係數加厚', P.hp >= 200);
// 累積勝場稱號（放最後，不打亂前面的交手計數）
{ const d = E.newChar('rv2', 'rv2', 'spear'); d.online = true; d.lastSeen = Date.now(); d.lv = 2; d.maxFloor = 8; d.loc = { f: 5, zone: 'main' }; d.wd = {}; d.log = [];
  d.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; d.hp = E.stats(d).maxhp;
  d.rival = { n: 4, w: 4, l: 0, k: 1.2, on: 1, log: [] }; d.mons = [RV.make(d)]; d.mons[0].hp = 0;
  H.first('rivalDown', d, d.mons[0]);
  t('第 5 勝稱號', d.rival.w === 5 && (d.wd.rivalT || []).includes('黑角認定的人'));
  d.rival.w = 9; d.rival.on = 1; d.mons = [RV.make(d)]; d.mons[0].hp = 0;
  H.first('rivalDown', d, d.mons[0]);
  t('第 10 勝稱號', d.rival.w === 10 && (d.wd.rivalT || []).includes('黑角的宿敵'));
  const n10 = d.log.filter((l) => /黑角的宿敵/.test(l.s)).length;
  d.rival.w = 9; d.rival.on = 1; d.mons = [RV.make(d)]; d.mons[0].hp = 0;
  H.first('rivalDown', d, d.mons[0]);
  t('黑角稱號不重複', d.wd.rivalT.filter((x) => x === '黑角的宿敵').length === 1 && d.log.filter((l) => /黑角的宿敵/.test(l.s)).length === n10); }
// 12-09：贏得慢（照目標時間打）只 +8%；秒殺 +24%
{ const r = c.rival; r.on = 1; r.t0 = RV.now() - P.target - 5; const k0 = r.k; RV.end(c, 'win', null); t('照目標時間打贏：只 +8%', Math.abs(r.k / k0 - (1 + P.growLose)) < 1e-6, r.k / k0);
  r.on = 1; r.t0 = RV.now(); const k1 = r.k; RV.end(c, 'win', null); t('一下子打贏：+24%', Math.abs(r.k / k1 - (1 + P.growLose * P.fastMax)) < 1e-6, r.k / k1); }
// 12-09：法師看魔力
{ const st0 = E.stats; const fake = (o) => () => Object.assign({ atk: 10, matk: 0, maxhp: 500, def: 5, spd: 100, dex: 100 }, o);
  E.H.api.stats = fake({ atk: 10, matk: 300 }); const a = RV.make(c).maxhp; E.H.api.stats = fake({ atk: 300, matk: 10 }); const b = RV.make(c).maxhp;
  E.H.api.stats = st0; t('法杖：HP 照魔力算（跟同樣攻擊力的劍一樣耐打）', a === b && a > 10000, [a, b]); }
// 12-09：同行的 NPC 不插手一對一
{ const src = require('fs').readFileSync(ROOT + '/src/world.js', 'utf8'); t('helpTick：黑角一對一時同行的人不出手', /function helpTick[\s\S]{0,800}c\.rival && c\.rival\.on/.test(src)); }
// 12-10：深層危險度跟樹海帶對齊，不再卡在冒險者 Lv+1（使用者：血幾千萬還寫危險度 5）
{ const deep = E.newChar('rvD', 'rvD', 'sword'); deep.lv = 4; deep.maxFloor = 50; deep.loc = { f: 47, zone: 'main' };
  deep.rival = { n: 3, w: 2, l: 1, k: 1.5, last: null, log: [] }; deep.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; deep.hp = E.stats(deep).maxhp;
  const md = RV.make(deep), band = RV.dangerLv(deep);
  t('B47 危險度遠高於冒險者 Lv+1', md.lv >= 40 && md.lv === band && md.lv > deep.lv + 1, [md.lv, band, deep.lv + 1]);
  t('B47 危險度 ≥ 樹海普通怪上限 +2', md.lv >= 40, md.lv); }
// 交手後回地面餘韻（只敘事）
{ const p1 = P.p; P.p = 1;
  c.rival.on = 1; c.rival.echo = null; c.log = []; RV.end(c, 'win', null);
  t('贏了先記 echo', c.rival.echo === 'win' && c.rival.on === 0, c.rival.echo);
  c.loc = { town: true }; H.run('town', c);
  t('贏了回地面餘韻', !c.rival.echo && c.log.some((l) => /【黑角】/.test(l.s) && /酒館|肩還酸/.test(l.s)), c.log.map((l) => l.s).filter((s) => /黑角/.test(s)).slice(-2));
  const n0 = c.log.filter((l) => /【黑角】/.test(l.s) && /酒館|肩還酸/.test(l.s)).length;
  H.run('town', c); t('餘韻不重複', c.log.filter((l) => /【黑角】/.test(l.s) && /酒館|肩還酸/.test(l.s)).length === n0);
  c.rival.on = 1; c.log = []; RV.end(c, 'lose', null); c.loc = { town: true }; H.run('town', c);
  t('被放過回地面餘韻', !c.rival.echo && c.log.some((l) => /【黑角】/.test(l.s) && /脖子|壓力/.test(l.s)), c.log.map((l) => l.s).slice(-2));
  c.rival.last -= P.cd + 1; hunt(5); kill(); t('又來了（測退開餘韻）', !!has());
  c.log = []; c.loc = { town: true }; H.run('town', c);
  t('退開回地面餘韻', !c.rival.echo && c.log.some((l) => /【黑角】/.test(l.s) && /提早回來|黑影/.test(l.s)), c.log.map((l) => l.s).filter((s) => /黑角/.test(s)).slice(-2));
  P.p = p1; }
// 12-12：黑角為跨樓層宿敵，Lv.4 在淺層（如 B6）打贏仍拿全額偉業（不吃淺層 1/4 懲罰）
{ const sh = E.newChar('rvSh', 'rvSh', 'spear'); sh.lv = 4; sh.maxFloor = 48; sh.loc = { f: 6, zone: 'main' };
  sh.exc = 0; sh.excLog = []; sh.log = []; sh.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  sh.rival = { n: 5, w: 5, l: 0, k: 2.0, on: 1, t0: RV.now() - 200, log: [] };
  const expect = RV.winExc(4, false, 2.0);
  RV.end(sh, 'win', null);
  t('Lv.4 在 B6 打贏黑角拿全額偉業（不打 25 折）', Math.abs(sh.exc - expect) < 0.01 && expect === 60, { got: sh.exc, expect });
  t('偉業紀錄不標 weak', sh.excLog.length === 1 && sh.excLog[0].weak === false, sh.excLog);
  // featRev 1→2 一次性補發：只補當前等級淺層贏黑角的 75% 差額，重跑不重複給
  const F = require(ROOT + '/src/fun');
  const old = E.newChar('rvMig', 'rvMig', 'spear'); old.lv = 4; old.exc = 500; old.featRev = 1; old.log = []; old.excLog = [];
  old.rival = { n: 10, w: 10, l: 0, k: 5, st: [
    { how: 'win', lv: 3, f: 10 }, { how: 'win', lv: 3, f: 12 }, { how: 'win', lv: 3, f: 15 }, { how: 'win', lv: 3, f: 18 },
    { how: 'win', lv: 4, f: 23 }, { how: 'win', lv: 4, f: 37 }, { how: 'win', lv: 4, f: 6 },
  ] };
  F.migrateVictory(old);
  t('舊存檔補發當前等級淺層黑角差額（2 場 × 45 = +90）', Math.abs(old.exc - 590) < 0.01 && old.featRev === 2, { exc: old.exc, rev: old.featRev });
  F.migrateVictory(old);
  t('補發只執行一次（重跑不重複加）', Math.abs(old.exc - 590) < 0.01, old.exc); }
console.log(`rival: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
