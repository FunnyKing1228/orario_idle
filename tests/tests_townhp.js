'use strict';
// 人在地面：HP 永遠是滿的（上限因種族、恩惠、換裝改變時也一樣）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-townhp-'));
const E = require('../src/engine');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('th1', 'th1', 'sword'); world.chars[c.id] = c; c.online = true; c.lastSeen = Date.now();
let now = Date.now();
const tick = () => { now += E.TICK * 1000; c.lastSeen = now; E.tick(world, now); };
const mh = () => E.stats(c).maxhp;
t('剛登錄就是滿的', c.hp === mh(), c.hp + '/' + mh());
c.hp = 5; tick(); t('地面上少了血：下一刻補滿', c.hp === mh(), c.hp);
E.command(c, { a: 'race', k: 'dwarf' }); tick(); t('選了血厚的種族：跟著新上限滿血', c.hp === mh(), c.hp + '/' + mh());
c.hp = mh() + 50; tick(); t('超過上限：壓回上限', c.hp === mh(), c.hp);
c.loc = { f: 1, zone: E.areaHere ? (require('../src/data').areaOf(1).k) : 'main' }; c.state = 'rest'; c.hunt = false; c.hp = 5; tick();
t('在地下城不會瞬間補滿', c.hp < mh(), c.hp);
console.log(`${pass} 通過，${fail} 失敗`);
