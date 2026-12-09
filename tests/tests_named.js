'use strict';
// Y3 樓層的特別種：傳聞、去找牠、出現、不會被秒、打倒得偉業、過期離開
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_named_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), NM = require(ROOT + '/src/named'), D = require(ROOT + '/src/data'), AR = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('nm', 'nm', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.maxFloor = 12; world.chars.nm = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api(), sc = NM.S();
c.wd.god = 'hestia';

// 1. 出生：每段一隻，只在有人到得了的段落
let hrs = 0; for (; hrs < 400; hrs++) { W.sec += A.HOUR; NM.hour(); const b = sc.list.map((N) => NM.bandOf(N.f)); if (b.includes(0) && b.includes(1)) break; }
t('一兩天內會出現', hrs < 80, hrs);
const bands = sc.list.map((N) => NM.bandOf(N.f));
t('有人到得了的段落有傳聞', bands.includes(0) && bands.includes(1), sc.list.map((N) => N.f));
t('每段最多一隻', new Set(bands).size === bands.length);
t('到不了的段落沒有', !bands.some((b) => b > NM.bandOf(12)), bands);
t('名字有綽號、樓層區域合法', sc.list.every((N) => /^「.+」/.test(N.n) && D.areaOf(N.f, N.z) && D.MON[N.k] && !D.MON[N.k].rare));
t('上新聞', W.news.some((n) => JSON.stringify(n).includes('【傳聞】')));

// 2. 去找牠
const N = sc.list.find((x) => NM.bandOf(x.f) === 0);
{ const deep = { id: 'x', f: 30, z: 'main', k: N.k, n: '「測試」x', up: 1, until: W.sec + 1e6 }; sc.list.push(deep);
  t('沒到過那一層不能去', /還沒到過/.test(H.first('command', c, { a: 'nm_hunt', id: 'x' }) || '')); sc.list = sc.list.filter((x) => x !== deep); }
t('去找牠', H.first('command', c, { a: 'nm_hunt', id: N.id }) === null && c.nmHunt === N.id && c.trip && c.trip.to === N.f, c.trip);
{ const v = H.merge('worldView', c).named; t('畫面：懸賞板列出、標示正在找', v.list.some((x) => x.id === N.id && x.hunt && x.can), v.list); }

// 3. 出現：在那一區生怪時換成牠
c.trip = null; c.loc = { f: N.f, zone: N.z }; c.mons = []; c.state = 'hunt';
const p0 = NM.NM.pHunt; NM.NM.pHunt = 1;
const base = H.api.spawnK(c, N.k); const hp1 = base.maxhp; c.mons = [];
const m = H.api.spawnK(c, N.k); NM.spawned(c, m);
NM.NM.pHunt = p0;
t('換成牠了', m.named === N.id && m.n === N.n, m.n);
t('血量是同類的 6 倍以上', m.maxhp >= hp1 * 6 * .9, [m.maxhp, hp1]);
t('有一擊上限', m.hitCap === NM.NM.cap[N.up]);
t('同時只會有一隻', (() => { const m2 = H.api.spawnK(c, N.k); NM.NM.pHunt = 1; NM.spawned(c, m2); NM.NM.pHunt = p0; c.mons = c.mons.filter((x) => x !== m2); return !m2.named; })());
t('別的區域不會出現', (() => { const L = c.loc; c.loc = { f: N.f, zone: 'zzz' }; const m3 = H.api.spawnK(c, N.k); NM.NM.pHunt = 1; NM.spawned(c, m3); NM.NM.pHunt = p0; c.loc = L; c.mons = c.mons.filter((x) => x !== m3); return !m3.named; })());

// 4. 不會被秒：攻擊力再高，一擊也只掉上限那麼多
{ const p = E.stats(c); c.hp = p.maxhp; const atk0 = m.atk; m.atk = 1e6; let worst = 0;
  for (let i = 0; i < 40; i++) { c.hp = p.maxhp; c.arts.st = {}; c.arts.md = 0; AR.hitPlayer(c, m, p); worst = Math.max(worst, p.maxhp - c.hp); }
  m.atk = atk0;
  t('一擊最多掉上限的血', worst > 0 && worst <= p.maxhp * m.hitCap + 1, [worst, p.maxhp]); c.hp = p.maxhp; }
// 你也秒不掉牠：普通一擊遠低於牠的血
{ const p = E.stats(c); t('牠很耐打（要砍 15 下以上）', m.maxhp / p.atk >= 15, [p.atk, m.maxhp]); }

// 5. 打倒：偉業、新聞、換下一隻
{ const e0 = c.exc || 0; c.mons = c.mons.filter((x) => x !== m); H.run('kill', c, m);
  t('偉業 +' + NM.NM.exc[N.up], Math.abs((c.exc - e0) - NM.NM.exc[N.up]) < .01, c.exc - e0);
  t('最近的偉業有記', (c.excLog || []).some((x) => x.why.includes(N.n)));
  t('牠不在了、留下紀錄', !sc.list.includes(N) && sc.hist.some((h) => h.by === c.name && h.n === N.n));
  t('新聞寫誰打倒的', W.news.some((n) => JSON.stringify(n).includes(`被${c.name}`)));
  t('懸賞板結算餘韻', c.log.some((l) => /【懸賞】/.test(l.s) && /告示|結案|畫掉|膠水/.test(l.s)), c.log.map((l) => l.s));
  t('畫面：你結案了', (() => { const v = H.merge('worldView', c).named; return v.me === c.name && v.hist.some((h) => h.by === c.name && h.n === N.n); })());
  t('不再找牠', c.nmHunt == null);
  t('段落進入冷卻', sc.next[NM.bandOf(N.f)] > W.sec);
  t('第 1 隻特別種稱號', c.wd.nmN === 1 && (c.wd.nmT || []).includes('追傳聞的人') && c.log.some((l) => /追傳聞的人/.test(l.s))); }
// 再殺一次（同一隻）不會再給
{ const e0 = c.exc, n0 = c.wd.nmN; H.run('kill', c, { named: N.id }); t('同一隻不會給第二次', c.exc === e0 && c.wd.nmN === n0); }

// 6. 過期：離開＋傳聞
{ const L = sc.list[0]; L.until = W.sec - 1; const n0 = W.news[W.news.length - 1]; NM.hour();
  t('兩天沒人打倒就離開', !sc.list.includes(L));
  t('離開有傳聞', W.news.slice(W.news.indexOf(n0) + 1).some((n) => JSON.stringify(n).includes('【傳聞】'))); }
// 第 5 隻特別種稱號（模擬累積）
{ c.wd.nmN = 4; c.wd.nmT = ['追傳聞的人']; c.log = [];
  const fake = { id: 'nm5', f: 3, z: 'main', k: 'goblin', n: '「測試」五號', up: 1, until: W.sec + 1e6 };
  sc.list.push(fake); H.run('kill', c, { named: fake.id, n: fake.n });
  t('第 5 隻特別種稱號', c.wd.nmN === 5 && (c.wd.nmT || []).includes('特別種的剋星') && c.log.some((l) => /特別種的剋星/.test(l.s)));
  const nTitle = c.log.filter((l) => /特別種的剋星/.test(l.s)).length;
  c.wd.nmN = 4; const fake2 = { id: 'nm6', f: 3, z: 'main', k: 'goblin', n: '「測試」六號', up: 1, until: W.sec + 1e6 };
  sc.list.push(fake2); H.run('kill', c, { named: fake2.id, n: fake2.n });
  t('特別種稱號不重複', c.wd.nmT.filter((x) => x === '特別種的剋星').length === 1 && c.log.filter((l) => /特別種的剋星/.test(l.s)).length === nTitle);
  const v = H.merge('worldView', c).named; t('畫面有稱號', (v.titles || []).includes('特別種的剋星') && v.nmN >= 5, v);
}
console.log(`named: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
