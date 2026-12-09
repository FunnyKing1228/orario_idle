'use strict';
const assert = require('node:assert/strict');
const E = require('../src/engine'), A = require('../src/arts'), D = require('../src/artsdata');
const P = require('../src/party'), MS = require('../src/msword'), I = require('../src/instant');
let pass = 0, fail = 0;
const test = (name, f) => {
  try { E.setRandom(() => .55); f(); pass++; }
  catch (e) { console.error('FAIL', name, e.message); fail++; }
};
function setup(weapon = 'staff') {
  const c = E.newChar('magic', '試法', weapon);
  c.online = true; c.loc = { f: 1, zone: 'main' }; c.state = 'hunt'; c.hunt = false;
  c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.st.mag = 900; c.arts.mp = 999;
  return c;
}
function foe(c) {
  const m = E.spawn(c, 'goblin'); m.hp = m.maxhp = 20;
  return m;
}
function learn(c, ...nodes) {
  for (const n of nodes) { c.arts.sn[n] = 1; c.arts.nm[n] = 1e9; }
}
for (const [k,s] of Object.entries(D.SPELLS).filter(([,s]) => !s.ch && ['hit','aoe'].includes(s.t))) {
  test(s.n + '：滿血不會倒，下一發能補刀', () => {
    const c = setup(), m = foe(c), p = E.stats(c);
    A.startSpell(c,p,k,m); assert.equal(m.hp,2); assert.equal(c.sess.kills,0);
    A.startSpell(c,p,k,m); assert.equal(c.sess.kills,1);
  });
}
test('暴擊、處刑、法術迴響、全體追擊及追加普攻：每個目標各算一次', () => {
  const c = setup(), m = foe(c), side = foe(c), wounded = foe(c);
  wounded.hp = 5; c.eq.weapon.pas = 'exec';
  learn(c,'c_crit','c_chain','s_double','be_storm','ce_ks_cascade');
  E.setRandom(() => .001);
  A.startSpell(c,E.stats(c),'cutter',m);
  assert.equal(m.hp,2); assert.equal(side.hp,2); assert.equal(c.sess.kills,1);
  assert.equal(c.sess.dealt,41);
  assert.ok(c.log.some(l => l.s.includes('連鎖詠唱')));
});
test('滿血外的傷害也按一次結算，不是永遠鎖最後一滴', () => {
  const c = setup(), m = foe(c); m.hp = 19;
  A.startSpell(c,E.stats(c),'spark',m); assert.equal(m.hp,1);
  A.startSpell(c,E.stats(c),'spark',m); assert.equal(c.sess.kills,1);
});
test('用魔力格擋跳過焰槍詠唱，不能滿血秒殺', () => {
  const c = setup(), m = foe(c); c.arts.st.qcast = {t:5};
  A.startSpell(c,E.stats(c),'lance',m); assert.equal(m.hp,2); assert.equal(c.arts.chant,null);
});
test('直接放出重咒也不能跳過詠唱門檻', () => {
  const c = setup(), m = foe(c);
  A.cast(c,E.stats(c),'lance',m); assert.equal(m.hp,2);
});
test('魔力彈與魔劍普攻：修羅的立即追擊仍屬同一次出手', () => {
  for (const weapon of ['staff','sword']) {
    const c = setup(weapon), m = foe(c);
    learn(c,'b_cap'); if (weapon === 'sword') learn(c,'s_ks_magic');
    c.hp = 5; c.potions = 0; assert.equal(E.command(c,{a:'gam',list:[{c:'always',a:'attack'}]}),null);
    E.playerAct(c); assert.ok(c.log.some(l => l.s.includes('殺紅了眼'))); assert.equal(m.hp,2);
  }
});
test('加速後的重咒至少留下兩個 tick，第一個 tick 不會扣血或燒死', () => {
  const c = setup(), m = foe(c), p = E.stats(c); c.arts.qb = 10;
  A.startSpell(c,p,'lance',m); assert.equal(c.arts.chant.t,1);
  A.fightTick(c,p);
  assert.ok(c.arts.chant); assert.equal(m.hp,20); assert.equal(c.sess.kills,0);
  A.fightTick(c,p); assert.equal(c.arts.chant,null); assert.equal(c.sess.kills,1);
});
test('實際唱完焰槍仍能秒殺，中途挨到打斷技則不放出', () => {
  for (const interrupted of [false,true]) {
    const c = setup(), m = foe(c), p = E.stats(c);
    A.startSpell(c,p,'lance',m); assert.ok(c.arts.chant); assert.equal(m.hp,20);
    A.fightTick(c,p); assert.equal(m.hp,20);
    if (interrupted) A.hitPlayer(c,m,p,{n:'衝撞',verb:'撞上來',k:.1,brk:1});
    for (let i=0;i<8;i++) A.fightTick(c,p);
    assert.equal(c.arts.chant,null);
    assert.equal(c.sess.kills,interrupted ? 0 : 1);
  }
});
test('對玩家：無預告的魔法不能秒；可打斷的蓄力放完仍可致命', () => {
  const c = setup(), m = foe(c), p = E.stats(c), rel = {mag:1,n:'火球',verb:'放出火球',k:99};
  c.potions = 0; // 只量傷害上限；挨打當下灌藥（d1f1331）另外測
  m.atk = 1e5; c.hp = p.maxhp; A.hitPlayer(c,m,p,rel);
  assert.equal(c.hp,p.maxhp-Math.floor(p.maxhp*.9));
  m.tele = {...rel,cast:1,every:1}; m.age = 5;
  for (const [seconds,canInterrupt,lethal] of [[.5,true,false],[2,false,false],[2,true,true]]) {
    c.hp = p.maxhp; m.tele.noInt = !canInterrupt; E.monAct(c,m); assert.ok(m.ch); assert.equal(c.hp,p.maxhp);
    m.age += seconds; E.monAct(c,m);
    if (lethal) assert.equal(c.faintN,1); else assert.equal(c.hp,p.maxhp-Math.floor(p.maxhp*.9));
  }
});
test('敵方法師真的能被打斷，讀舊存檔也不把未知蓄力時間當作可秒', () => {
  const c = setup(), m = foe(c), p = E.stats(c); c.potions = 0;
  m.tele = {mag:1,cast:1,n:'重咒',verb:'施法',k:99,every:1}; m.atk=1e5; m.age=3;
  c.hp=p.maxhp; E.monAct(c,m); assert.ok(A.interrupt(c,m)); E.monAct(c,m); assert.ok(m.ch); assert.equal(c.hp,p.maxhp);
  delete m.ch.atAge; E.monAct(c,m); assert.equal(c.hp,p.maxhp-Math.floor(p.maxhp*.9));
});
test('有藥時：被打到剩一成會當下灌藥，不會停在殘血', () => {
  const c = setup(), m = foe(c), p = E.stats(c); c.potions = 3; c.hp = p.maxhp; m.atk = 1e5;
  A.hitPlayer(c,m,p,{mag:1,n:'火球',verb:'放出火球',k:99});
  assert.equal(c.potions,2); assert.ok(c.hp > p.maxhp-Math.floor(p.maxhp*.9));
});
test('NPC 法師、敵方打隊友、魔劍的魔法釋放也有上限', () => {
  const c = setup(), m = foe(c), ally = {id:'m',n:'隊友',role:'back',wt:'mage',fx:{},s:{...E.stats(c),matk:1e4},dmg:0};
  P.strike(c,ally,m,99,'雷矢',{mag:1}); assert.equal(m.hp,2);
  ally.hp = ally.s.maxhp; m.atk=1e5; P.hitAlly(c,m,ally,{mag:1,n:'雷',verb:'放雷',k:9});
  assert.equal(ally.hp,ally.s.maxhp-Math.floor(ally.s.maxhp*.9));
  c.msw=[{el:'fire',g:'hi'}]; m.hp=m.maxhp; MS._swing(c,0); assert.equal(m.hp,2);
});
test('結算遇錯不影響之後的施法，也不留下存檔狀態', () => {
  const c={}, m={hp:20,maxhp:20};
  assert.throws(()=>I.run(c,()=>{m.hp-=I.limit(c,m,99);throw Error('test');}));
  assert.deepEqual(c,{}); assert.equal(I.run(c,()=>I.limit(c,m,m.hp)),2);
});
test('B1 實戰：200 名預設戰術的法杖新手，沒有一發帶走滿血哥布林', () => {
  const original = Math.random;
  try {
    let wins = 0, answered = 0;
    for (let i=0; i<200; i++) {
      let seed = 29011+i*7919;
      const rnd = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
      Math.random=rnd; E.setRandom(rnd);
      const c=E.newChar('sample','樣本','staff');
      c.loc={f:1,zone:'main'}; c.state='hunt'; c.online=true; c.spawnIn=c.ev.cd=1e9;
      c.sess={secs:0,kills:0,val:0,dealt:0,taken:0,faints:0};
      const m=E.spawn(c,'goblin');
      for (let tick=0; tick<600 && c.state==='hunt' && c.mons.includes(m); tick++) {
        const full=m.hp===m.maxhp; E.tickChar(c,0);
        assert.ok(!full || m.hp>0, `第 ${i+1} 場從滿血倒下`);
      }
      if (m.hp<=0) wins++; if (m.acted) answered++;
    }
    assert.ok(wins>0 && answered>0, '戰鬥必須有分出勝負，哥布林也有機會還手');
  } finally { Math.random=original; }
});
process.exitCode = fail ? 1 : 0;
console.log(`${pass} 通過，${fail} 失敗`);
