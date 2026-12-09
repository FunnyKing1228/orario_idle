'use strict';
// 眷族等級（2026-12-07）：點數＋家人實力門檻；點數來源減少
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_frank_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('fr', 'fr', 'sword'); c.online = true; c.loc = { town: true }; c.log = []; world.chars.fr = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, K = 'hestia'; c.wd.god = K;
for (const n of W.npcs) if (n.fam === K) n.fam = 'loki'; // 清掉原本的家人

const st = W.fam[K] || (WM.ensure(), W.fam[K]);
const my = () => WM._pvp.heavyView(c).my;
const addNpc = (lv) => { const n = { ...W.npcs.find((x) => x.alive !== false && !x.dead) }; n.id = 'fx' + Math.random(); n.fam = K; n.lv = lv; n.dead = false; n.hp = 1; W.npcs.push(n); return n; };
st.pts = 13000; // 點數夠 B
t('只有自己 Lv1：點數夠 B 也只有 H… 實際停在 G', my().rank === 'G', my().rank);
t('會寫還差什麼', /1 位 Lv\.2 以上（現在 0）/.test(my().gate || ''), my().gate);
c.lv = 2; t('自己 Lv2 → F', my().rank === 'F', my().rank);
addNpc(2); addNpc(2); t('3 位 Lv2 → E', my().rank === 'E', my().rank);
addNpc(3); t('1 位 Lv3 → D', my().rank === 'D', my().rank);
addNpc(3); addNpc(3); t('3 位 Lv3 → C', my().rank === 'C', my().rank);
t('B 的條件寫出來', /Lv\.4/.test(my().gate || '') && /Lv\.3/.test(my().gate || ''), my().gate);
addNpc(4); addNpc(3); t('1 Lv4＋5 位 Lv3 以上 → B（點數只到 B）', my().rank === 'B', my().rank);
t('點數不夠下一階時不寫人', my().gate === null || my().next > st.pts, my().gate);
st.pts = 30000; t('點數到 A，人不夠 → 還是 B', my().rank === 'B', my().rank);
addNpc(5); t('1 位 Lv5 → A', my().rank === 'A', my().rank);
t('進度條從這一階的點數算起', my().prev === 24000 && my().next === 50000, my().prev + '/' + my().next);
st.pts = 100; t('點數少就照點數', my().rank === 'H', my().rank);
// 大眷族不受家人門檻
const big = Object.keys(WD.FAMS).find((k) => WD.FAMS[k].big);
if (big) { const v = WM._pvp.heavyView(c); const f = (v.fams || []).find((x) => x.k === big); t('大眷族照點數', !f || f.rank, f && f.rank); }
// 點數來源：捐錢 ₣2000 一點、擴建 ₣800 一點
const src = fs.readFileSync(ROOT + '/src/world.js', 'utf8');
t('捐錢 ₣2000 一點', src.includes('famPts(d.god, v / 2000)'));
t('擴建 ₣800 一點', src.includes('famPts(d.god, cost / 800)'));
console.log(`frank: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
