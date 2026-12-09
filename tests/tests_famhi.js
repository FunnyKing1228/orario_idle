'use strict';
// 加入眷族那一刻，主神說的是迎新的話（不是「回來啦」那種日常台詞）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-famhi-'));
const E = require('../src/engine'), WM = require('../src/world'), WD = require('../src/worlddata');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const F = Object.entries(WD.FAMS);
t('每個眷族都有迎新的話', F.every(([, f]) => typeof f.hi === 'string' && f.hi.length > 5), F.filter(([, f]) => !f.hi).map(([k]) => k).join());
t('迎新的話不在日常台詞裡', F.every(([, f]) => !(f.lines || []).includes(f.hi)));
for (const k of WD.START_FAMS) {
  const c = E.newChar('hi_' + k, 'hi_' + k, 'sword'); world.chars[c.id] = c; c.online = true;
  const r = E.command(c, { a: 'w_pick', fam: k });
  const L = c.log.map((l) => l.s).join('\n');
  t(`加入${WD.FAMS[k].n}：說迎新的話`, r === null && L.includes(WD.FAMS[k].hi), r || L.slice(-200));
}
console.log(`${pass} 通過，${fail} 失敗`);
