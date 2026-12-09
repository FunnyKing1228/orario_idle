'use strict';
const assert = require('node:assert/strict'), E=require('../src/engine'), A=require('../src/arts');
let pass=0,fail=0;
const test=(name,fn)=>{try {E.setRandom(()=>.51);fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.stack);}};
for(const w of ['dagger','staff'])for(const hp of [.01,.49,.5,.75])test(`${w}能補最後 ${hp} 點，不超報傷害`,()=>{
  const c=E.newChar('one','冒險者',w);
  c.loc={f:1,zone:'main'};c.state='hunt';c.hunt=false;
  c.sess={secs:0,kills:0,val:0,dealt:0,taken:0,faints:0};
  const m=E.spawn(c,'goblin');m.hp=hp;
  E.command(c,{a:'use',k:'attack'});E.playerAct(c);
  assert.equal(m.hp,0);assert.equal(c.sess.kills,1);assert.equal(c.sess.dealt,hp);
  assert.ok(!c.mons.includes(m));
});
test('流血剛結束、敵人還有小數生命時，再出手可以結束這場戰鬥',()=>{
  const c=E.newChar('two','冒險者','dagger');c.loc={f:1,zone:'main'};c.state='hunt';c.hunt=false;
  c.sess={secs:0,kills:0,val:0,dealt:0,taken:0,faints:0};
  const m=E.spawn(c,'goblin');m.hp=1;m.st.bleed={t:.5,d:1.75,n:1,w:1};
  A.fightTick(c,E.stats(c));assert.equal(m.hp,.125);assert.ok(!m.st.bleed);
  E.command(c,{a:'use',k:'attack'});E.playerAct(c);
  assert.equal(c.sess.kills,1);assert.equal(c.sess.dealt,1);
});
process.exitCode=fail?1:0;console.log(`${pass} 通過，${fail} 失敗`);
