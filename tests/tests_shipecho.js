'use strict';
// 里維拉託運後回地面：倉庫口一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-shipecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks'), PY = require('../src/party');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, RV = WM._rv;
delete W.rv; RV.rvView && null;
// 觸發建檔後開倉庫
{ const tmp = E.newChar('tmp', 'tmp', 'sword'); world.chars.tmp = tmp; tmp.loc = { town: true }; }
W.rv = W.rv || { fac: {}, next: W.sec + 99999 };
for (const k of ['apoth', 'inn', 'buy', 'store', 'tower', 'board']) {
  W.rv.fac[k] = W.rv.fac[k] || { m: 0, mats: {}, done: false };
}
W.rv.fac.store.done = true;

const c = E.newChar('sh', 'sh', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 18, zone: 'rivira' }; c.log = [];
c.stones = 500; c.stoneN = 5; c.bag = { '熊獸的毛皮': 2 }; c.mats = {};
const money0 = c.money || 0;
const r = PY.rivira(c, { a: 'rv_ship' });
t('託運寫入 shipEcho', r === null && c.shipEcho && c.shipEcho.mat === 2 && c.shipEcho.stone === 5, [r, c.shipEcho, H.api.rvMods()]);
t('貨當場入帳', c.mats['熊獸的毛皮'] === 2 && c.stoneN === 0 && (c.money || 0) > money0);
const money1 = c.money || 0, mats1 = c.mats['熊獸的毛皮'];

c.loc = { town: true }; c.log = [];
PY.shipEcho(c);
t('回地面餘韻', !c.shipEcho && c.log.some((l) => /【里維拉】/.test(l.s) && /倉庫|木箱|到了/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不重發貨／不加錢', c.mats['熊獸的毛皮'] === mats1 && (c.money || 0) === money1);
const n0 = c.log.filter((l) => /【里維拉】/.test(l.s) && /倉庫|木箱|到了/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【里維拉】/.test(l.s) && /倉庫|木箱|到了/.test(l.s)).length === n0);

c.shipEcho = { day: PY.today() - 2, mat: 1, stone: 1 }; c.log = [];
PY.shipEcho(c);
t('過期清掉不唸', !c.shipEcho && !c.log.some((l) => /【里維拉】/.test(l.s)));

c.shipEcho = { day: PY.today(), mat: 1, stone: 0 }; c.loc = { f: 18, zone: 'rivira' }; c.log = [];
PY.shipEcho(c);
t('地城內不唸', !!c.shipEcho && !c.log.some((l) => /【里維拉】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
