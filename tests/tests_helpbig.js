'use strict';
// 同行 NPC 對強敵：照這一層普通怪的血量砍，最後一擊留給你（12-09：以前幾跳就砍倒歌利亞、特別種）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_helpbig_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const rnd0 = H.api.rnd; H.api.rnd = () => 0; // 每跳都出手、傷害取低標（.8）
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const c = E.newChar('hb', 'hb', 'sword'); c.online = true; c.log = []; c.lv = 3; c.maxFloor = 17; world.chars.hb = c; H.run('charLoad', c);
c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
c.loc = { f: 17, zone: D.FLOORS[17].areas[0].k }; c.state = 'hunt'; c.mons = [];
const n = WM.W.npcs.find((x) => x.lv >= 4 && x.st !== 'dead' && x.wt !== 'staff'); n.st = 'dun'; n.f = 17;
const run = (m, ticks) => { c.mons = [m]; WM._help.cohunt(c, n, 999); const h0 = m.hp; for (let i = 0; i < ticks && c.mons.includes(m); i++) WM._help.helpTick(c); return (h0 - m.hp) / m.maxhp; };
E.spawn(c, D.areaOf(17, c.loc.zone).mons[0]); const mob = c.mons[c.mons.length - 1];
t('普通怪：照舊幾跳就倒', run(mob, 20) >= .99 || !c.mons.includes(mob));
const boss = { n: '測王', ext: 'boss', boss: 1, hp: 1e6, maxhp: 1e6, st: {} };
const lost = run(boss, 60);
t('樓層主：六十跳打不到一成', lost > 0 && lost < .1, lost);
const nm = { n: '特別種', named: 'x', hp: 300, maxhp: 300, st: {} };
run(nm, 200); t('特別種：最後一擊留給你（不會被同行的人打倒）', nm.hp >= 1 && c.mons.includes(nm), nm.hp);
for (const k of ['lord', 'rival', 'ecoLord']) { const m = { n: k, [k]: 1, hp: 1e6, maxhp: 1e6, st: {} }; t(`${k} 算強敵`, run(m, 30) < .05); }
{ const r = { n: '稀有', rare: 1, hp: 1e6, maxhp: 1e6, st: {} }; t('稀有怪照舊（前中期成長照這個校準）', run(r, 3) > .1); }
H.api.rnd = rnd0;
console.log(`helpbig: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
