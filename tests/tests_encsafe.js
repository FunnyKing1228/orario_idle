'use strict';
// 沒有怪的區域（樓層主大廳、里維拉、B50 營地）遇到「怪物轉嫁」「求救」不能去生不存在的怪（12-09 8742 errors：spawn 讀 undefined.fixed）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_encsafe_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('es', 'es', 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.lv = 3; c.maxFloor = 50; world.chars.es = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const n = WM.W.npcs.find((x) => x.fam !== 'thanatos');
const empty = [];
for (const [f, F] of Object.entries(D.FLOORS)) for (const a of F.areas || []) if (!(a.mons || []).length) empty.push([+f, a.k]);
t('有沒怪的區域可測', empty.length >= 3, empty);
for (const [f, k] of empty) {
  for (const ev of ['pass', 'rescue']) {
    c.loc = { f, zone: k }; c.mons = []; c.state = 'hunt'; c.hp = E.stats(c).maxhp;
    let err = null; try { WM._enc[ev](c, n); } catch (e) { err = e.message; }
    t(`B${f} ${k}：${ev} 不出錯`, !err, err);
    t(`B${f} ${k}：${ev} 沒生出怪`, c.mons.length === 0, c.mons.length);
  }
}
// 有怪的區域照常會引怪過來
{ const f = 5, k = D.FLOORS[5].areas.find((a) => (a.mons || []).length).k;
  c.loc = { f, zone: k }; c.mons = []; WM._enc.pass(c, n);
  t('一般區域：怪物轉嫁照常引來怪', c.mons.length >= 2, c.mons.length); }
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`encsafe: ${pass} 通過，${fail} 失敗`); if (fail) process.exitCode = 1;
