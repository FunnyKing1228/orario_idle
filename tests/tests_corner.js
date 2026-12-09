'use strict';
// 被堵住的撤退：沒藥、HP 低時，撤退失敗的下一個動作先打回去（以前會一直撤、一直被打，滿滿的精神力用不到）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_corner_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AR = require(ROOT + '/src/arts'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const rnd0 = H.api.rnd;
const setup = (wt) => {
  const c = E.newChar('cn' + wt, 'cn' + wt, wt); c.online = true; c.lastSeen = Date.now(); c.maxFloor = 5; c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.loc = { f: 5, zone: D.FLOORS[5].areas[0].k }; c.state = 'hunt'; c.hunt = true; c.trip = null; c.mons = []; c.log = [];
  E.spawn(c, D.areaOf(5, c.loc.zone).mons[0]); c.mons[0].hp = c.mons[0].maxhp = 1e6;
  const p = E.stats(c); c.hp = Math.round(p.maxhp * .1); c.potions = 0;
  return [c, p];
};
const last = (c) => c.log.slice(-3).map((l) => l.s).join('／');
const fled = (c, n0) => c.log.slice(n0).some((l) => /你想撤退，但被怪物擋住了去路/.test(l.s));

for (const wt of ['staff', 'sword']) {
  const [c, p] = setup(wt);
  H.api.rnd = () => .999; // 撤退一定失敗
  let n0 = c.log.length; AR.playerAct(c, p);
  t(`${wt}：沒藥又低血，先試著撤退`, fled(c, n0) && c.arts.corner === 1, last(c));
  n0 = c.log.length; AR.playerAct(c, p);
  t(`${wt}：被堵住以後，下一個動作不是再撤退`, !fled(c, n0) && !c.arts.corner, last(c));
  n0 = c.log.length; AR.playerAct(c, p);
  t(`${wt}：打過一次以後，又會再找退路`, fled(c, n0), last(c));
  H.api.rnd = () => 0; // 撤退一定成功
  c.arts.corner = 0; n0 = c.log.length; AR.playerAct(c, p);
  t(`${wt}：撤退成功就退開休息`, c.state === 'rest' && !c.mons.length, [c.state, c.mons.length]);
}
// 有藥的時候照舊：不會因為這個改動多撤退或少喝藥
{ const [c, p] = setup('sword'); c.potions = 3; H.api.rnd = () => .999; const n0 = c.log.length; AR.playerAct(c, p);
  t('有藥：不受影響（不會留下被堵住的標記）', !c.arts.corner, [c.arts.corner, last(c), c.log.length - n0]); }
H.api.rnd = rnd0;

// 角落休息：低於喝藥門檻時仍會自動灌藥加速回滿
{
  const c = E.newChar('cnrest', 'cnrest', 'sword');
  c.online = true; c.lastSeen = Date.now();
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.loc = { f: 5, zone: D.FLOORS[5].areas[0].k }; c.state = 'rest'; c.hunt = true; c.trip = null; c.mons = []; c.log = [];
  const p = E.stats(c); c.hp = Math.round(p.maxhp * .2); c.potions = 3; c.tactic.potAt = 45;
  const world = { chars: { [c.id]: c } };
  const now = Date.now(); const pot0 = c.potions; const hp0 = c.hp;
  E.tick(world, now);
  t('角落休息：低血會自動喝藥', c.potions === pot0 - 1 && c.hp > hp0, [c.potions, c.hp, hp0]);
  const pot1 = c.potions;
  E.tick(world, now + E.TICK * 1000);
  t('角落休息：喝藥冷卻內不連灌', c.potions === pot1, c.potions);
}
console.log(`corner: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
