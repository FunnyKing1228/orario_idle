'use strict';
// 新聞欄不被「某某受傷」洗版：NPC 受傷上新聞的機率看名氣（Lv.3+ 35%、Lv.2 15%、Lv.1 5%）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_hurtnews_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), Wm = require(ROOT + '/src/world'), PY = require(ROOT + '/src/party');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let s = 5; E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
let tt = 0; PY.setClock(() => tt);
Wm.ensure();
const world = { chars: {} }; const K = {}; let seen = 0, total = 0;
while (tt < 12 * 3600) { tt += E.TICK; E.tick(world, 0); H.run('worldTick', world, 0);
  for (const x of Wm.W.news) if (x.i > seen) { seen = x.i; total++; K[x.k] = (K[x.k] || 0) + 1; } }
const share = (K.hurt || 0) / Math.max(1, total);
t('跑出足夠的新聞', total > 300, total);
t(`受傷新聞不到兩成（${K.hurt}/${total}）`, share < .2, share.toFixed(2));
console.log('  受傷新聞', K.hurt, '/', total);
t('受傷新聞還是有', (K.hurt || 0) > 0);
const src = fs.readFileSync(ROOT + '/src/world.js', 'utf8');
t('機率看等級', /n\.lv >= 3 \? \.35 : n\.lv === 2 \? \.15 : \.05/.test(src));
E.setRandom(Math.random);
console.log(`hurtnews: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
