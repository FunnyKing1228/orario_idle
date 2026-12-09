'use strict';
// 朋友回饋：連鎖升級要變強、導魔能練熟練、自動喝藥不等人、跑地圖加快
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_friend_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts'), D = require(ROOT + '/src/data'), BR = require(ROOT + '/src/branches');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

t('跑地圖：每層 2 秒', D.TRAVEL_PER_FLOOR === 2, D.TRAVEL_PER_FLOOR);
t('連鎖說明用熟練度代換機率', /\{25\}%/.test(AD.NODE.ce_chain.d) && !/\{/.test(AD.fmtD(AD.NODE.ce_chain.d, 1)));

const mk = (w = 'staff') => {
  const c = E.newChar('f' + Math.random(), 'fr', w);
  c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt';
  c.online = true; c.lastSeen = Date.now();
  c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.arts.nm = {}; c.arts.sn = {}; c.potions = 5; c.tactic = { potAt: 50 };
  return c;
};
const mon = (c) => { const m = E.spawn(c, Object.keys(D.MON)[0]); m.hp = m.maxhp = 1e6; return m; };

// 1. 連鎖：熟練越高，跳擊機率越高（說明上的 25%＝V）
{
  const c = mk('staff'); c.arts.sn = { ce_chain: 1 }; c.arts.nm = { ce_chain: 0 };
  t('連鎖 I：熟練倍率 0.4', Math.abs(A.rankK(c, 'ce_chain') - .4) < 1e-9, A.rankK(c, 'ce_chain'));
  c.arts.nm.ce_chain = AD.NODE.ce_chain.mx;
  t('連鎖 V：熟練倍率 1', Math.abs(A.rankK(c, 'ce_chain') - 1) < 1e-9, A.rankK(c, 'ce_chain'));
  const m1 = mon(c), m2 = mon(c);
  let hits = 0;
  for (let i = 0; i < 80; i++) {
    m2.hp = 1e6;
    H.run('dealt', c, m1, 50, { mag: true, p: E.stats(c) });
    if (m2.hp < 1e6) hits++;
  }
  t('連鎖 V：魔法常跳到另一隻', hits >= 10, hits);
}

// 2. 導魔：施法累積熟練，威力跟著長
{
  const c = mk('staff'); c.arts.sn = { be_conduct: 1 }; c.arts.nm = { be_conduct: 0 };
  c.arts.spells = ['spark']; c.arts.book = ['spark']; c.arts.mp = 99;
  const m0 = E.stats(c).matk;
  c.arts.nm.be_conduct = AD.NODE.be_conduct.mx;
  const m1 = E.stats(c).matk;
  t('導魔 V：魔法威力比 I 高', m1 > m0, [m0, m1]);
  c.arts.nm.be_conduct = 0;
  A._cast(c, E.stats(c), 'spark', mon(c));
  t('導魔：施法後熟練 +1', (c.arts.nm.be_conduct || 0) >= 1, c.arts.nm.be_conduct);
  t('導魔是純被動可練', typeof BR.trainPassive === 'function');
}

// 3. 自動喝藥：挨打當下就灌，不等行動條
{
  const c = mk('sword'); const p = E.stats(c); mon(c);
  c.hp = p.maxhp * .2; c.potions = 3; c.atb = 0; c.tactic.potAt = 45;
  const pot0 = c.potions, hp0 = c.hp;
  A.tryAutoPot(c, p);
  t('低血立刻喝藥', c.potions === pot0 - 1 && c.hp > hp0, [c.potions, c.hp]);
  const pot1 = c.potions;
  A.tryAutoPot(c, p);
  t('1 秒內不連灌', c.potions === pot1, c.potions);
}

console.log(`friend: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
