'use strict';
// 眷族設施（2026-12-07）：捐款每日上限（底數＋家人昨天交來的）、設施總等級里程碑
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_homems_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.loc = { town: true }; c.log = []; c.money = 1e8; world.chars[id] = c; return c; };
const A = mk('ha'), B = mk('hb');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, K = 'hestia'; A.wd.god = K; B.wd.god = K;
const s = W.fam[K]; s.ledger = []; s.fund = 0;
const cmd = (c, m) => H.first('command', c, m);
const my = (c) => WM._pvp.heavyView(c).my;
// 捐款上限
t('沒有家人收入：上限 ₣10,000', my(A).donCap === 10000 && my(A).donLeft === 10000, my(A).donCap);
t('捐 ₣6,000 可以', cmd(A, { a: 'w_donate', n: 6000 }) === null && s.fund === 6000);
t('上限是全眷族一起算', my(B).donLeft === 4000, my(B).donLeft);
t('超過剩下的不行', /最多再捐/.test(cmd(B, { a: 'w_donate', n: 5000 }) || ''), s.fund);
t('剛好捐完', cmd(B, { a: 'w_donate', n: 4000 }) === null && s.fund === 10000);
t('到頂了', /到頂/.test(cmd(A, { a: 'w_donate', n: 100 }) || ''));
s.ledger.push({ dun: 30000, work: 5000 });
t('家人昨天交 ₣35,000：上限 ₣45,000', my(A).donCap === 45000, my(A).donCap);
s.don = { d: -1, v: 0 }; t('隔天重算', my(A).donLeft === 45000, my(A).donLeft);
// 里程碑
const mx = Object.values(WD.HOME).reduce((a, h) => a + h.max, 0);
t('總等級上限 27（本部可蓋到 Lv.9：S／SS 級，12-09）', mx === 27 && my(A).homeMax === 27, mx);
t('五個里程碑', WD.HOME_MS.length === 5 && WD.HOME_MS.map((m) => m.at).join() === '5,10,15,20,25');
t('一開始沒有名號', my(A).homeT === 0 && my(A).ms.every((m) => !m.ok));
// 直接蓋：本部 2 級＋各設施，總等級到 5 的那一下有新聞
s.fund = 1e9; s.pts = 1e6;
const news0 = W.news[W.news.length - 1];
for (const k of ['hall', 'hall', 'storage', 'pharmacy']) t(`蓋 ${k}`, cmd(A, { a: 'w_home', k }) === null, cmd);
t('還沒到 5', my(A).homeT === 4);
cmd(A, { a: 'w_home', k: 'forge' });
t('總等級 5：像樣的家', my(A).homeT === 5 && my(A).ms[0].ok, my(A).homeT);
t('有新聞', W.news.slice(W.news.indexOf(news0) + 1).some((x) => /像樣的家/.test(x.s || x.t || JSON.stringify(x))));
t('戰報寫了好處', A.log.some((l) => /像樣的家/.test(JSON.stringify(l))));
const fv = WM._pvp.heavyView(A).fams.find((f) => f.k === K);
t('名冊上看得到名號', fv && fv.homeN === '像樣的家', fv && fv.homeN);
// 收入加成：同一個家人、同樣亂數，有名號收入比較多（用 kitchen 那行的公式間接看 msIncK）
const src = fs.readFileSync(ROOT + '/src/world.js', 'utf8');
t('收入、點數、稅、招募、找麻煩都接上了', ['FAM_INC * (35', 'FAM_INC * (30', '* msIncK(s) * (.85', 'msIncK(s));', 'hasMs(s, 10)) pts += 10', 'hasMs(s, 20) ? .5 : 1', '(hasMs(s, 10) ? 1 : 0)', 'if (hasMs(s, 15)) p *= .5'].every((x) => src.includes(x)));
console.log(`homems: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
