'use strict';
// 葬禮餘韻：家人／熟人在葬禮當天回地面給一句
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_funeral_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const A = E.newChar('fu', 'fu', 'sword'); A.online = true; A.lastSeen = Date.now(); A.log = []; world.chars.fu = A;
const B = E.newChar('fub', 'fub', 'sword'); B.online = true; B.lastSeen = Date.now(); B.log = []; world.chars.fub = B;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, FU = WM._funer;
const fams = Object.keys(W.fam).filter((k) => k !== 'thanatos' && W.npcs.some((n) => n.fam === k && n.st !== 'dead'));
const mine = fams[0], other = fams[1];
A.wd.god = mine; B.wd.god = other;
const kin = W.npcs.find((n) => n.fam === mine && n.st !== 'dead');
const stranger = W.npcs.find((n) => n.fam === other && n.st !== 'dead');
// 家人葬禮
A.funEcho = { id: kin.id, n: kin.n, fam: kin.fam, day: 1, mine: true };
A.loc = { town: true }; A.log = [];
H.run('town', A, false);
t('家人葬禮餘韻', !A.funEcho && A.log.some((l) => /葬禮|回家了/.test(l.s)), A.log.map((l) => l.s));
const n0 = A.log.length; H.run('town', A, false);
t('餘韻不重複', A.log.length === n0);
// 熟人葬禮
B.wd.aff = B.wd.aff || {}; B.wd.aff[stranger.id] = 40;
B.funEcho = { id: stranger.id, n: stranger.n, fam: stranger.fam, day: 1, mine: false };
B.loc = { town: true }; B.log = [];
FU.funeralEcho(B);
t('熟人葬禮餘韻', !B.funEcho && B.log.some((l) => /葬禮今天辦了|壓低聲音/.test(l.s)), B.log.map((l) => l.s));
// 無關者不唸
const C = E.newChar('fuc', 'fuc', 'sword'); C.online = true; C.lastSeen = Date.now(); C.log = []; world.chars.fuc = C;
C.wd.god = mine; C.loc = { town: true };
H.run('town', C, false);
t('無關者不唸', !C.log.some((l) => /葬禮/.test(l.s)));
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
