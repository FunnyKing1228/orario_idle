'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-player-flow-'));
const E = require('../src/engine'), A = require('../src/arts'), WM = require('../src/world'), B = require('../src/boss'), Q = require('../src/quest');
const X = WM._pexp, world = {chars:{}};
E.H.run('worldLoad', dir, world); WM.ensure();
const dirty = new Set(); E.H.on('charDirty', c => { dirty.add(c.id); });
let pass = 0, fail = 0, seq = 0;
const test = (n, fn) => { try { fn(); pass++; } catch (e) { console.error('FAIL', n, e.stack); fail++; } };
function char(w = 'sword') {
  const id = 'flow'+(++seq), c = E.newChar(id,id,w); world.chars[id] = c;
  c.online = true; c.lv = 3; c.maxFloor = 20; c.money = 1e6;
  return c;
}
const fill = (c, n = E.INV_MAX) => { while (c.inv.length < n) c.inv.push(E.fromGear('buckler')); };
const log = (c) => c.log.map(l => l.s).join('\n');
const cmd = (c,a,more) => E.command(c,{a,...more});
function hunt(c,f,zone) {
  c.loc={f,zone}; c.trip=null; c.hunt=false; c.state='hunt';
  c.sess={secs:0,kills:0,val:0,dealt:0,taken:0,faints:0};
}
for (const mode of ['full','filtered','normal']) test('兌換主神禮物：'+mode, () => {
  const c=char(), d=WM._api().wdOf(c); d.god='hestia'; d.whimPts=3;
  if(mode==='full') fill(c);
  if(mode==='filtered') for(const slot of ['ear','neck','ring']) c.filter.grid[slot].rare=false;
  const size=c.inv.length, res=cmd(c,'w_whim',{k:'gift'});
  if(mode==='full') { assert.match(res,/沒有扣除/); assert.equal(d.whimPts,3); assert.equal(c.inv.length,size); }
  else { assert.equal(res,null); assert.equal(d.whimPts,0); assert.equal(c.inv.length,size+1); assert.match(c.inv.at(-1).n,/赫斯緹雅/); }
});
test('遠征：一格、兩件獎品；關閉結算、存讀及重複領取都不丟失或複製', () => {
  let c=char(); fill(c,E.INV_MAX-1); c.filter.minF=999;
  assert.equal(cmd(c,'w_pexp',{to:21,sup:20}),null);
  E.setRandom(()=>.51); hunt(c,21,'main'); c.maxFloor=21; X.pexpKill(c);
  const rows=c.wd.pexpRes.items; assert.deepEqual(rows.map(x=>x.status),['bag','held']);
  const original=JSON.stringify(c.guildGear[0]);
  assert.equal(c.guildGear[0].id,rows[1].id); assert.equal(c.inv.length,E.INV_MAX);
  assert.equal(X.pexpView(c).heldGear,1);
  X.pexpKill(c); assert.equal(c.guildGear.length,1);
  cmd(c,'w_pexpok'); cmd(c,'w_pexpok'); assert.equal(c.wd.pexpRes,null);
  c=JSON.parse(JSON.stringify(c)); E.migrate(c); world.chars[c.id]=c;
  c.loc={town:true}; c.state='town'; E.tickChar(c,Date.now()); assert.equal(c.guildGear.length,1);
  c.inv.shift(); E.tickChar(c,Date.now()); E.tickChar(c,Date.now());
  assert.equal(c.guildGear,undefined); assert.equal(c.inv.length,E.INV_MAX);
  assert.deepEqual(c.inv.filter(i=>i.id===rows[1].id),[JSON.parse(original)]);
});
test('多人遠征：離線留城的隊員滿包仍分到兩件；隊長收自己的兩件',()=>{
  const c=char(), member=char(); fill(member); c.filter.minF=999;
  assert.equal(cmd(c,'w_pexp',{to:21,sup:20}),null);
  assert.equal(cmd(member,'w_pexpj',{id:c.id,sup:0}),null); member.online=false;
  E.setRandom(()=>.51); hunt(c,21,'main'); c.maxFloor=21; X.pexpKill(c);
  assert.deepEqual(c.wd.pexpRes.items.map(i=>i.id),c.inv.map(i=>i.id));
  assert.deepEqual(member.wd.pexpRes.items.map(i=>i.id),member.guildGear.map(i=>i.id));
  assert.deepEqual(member.wd.pexpRes.items.map(i=>i.status),['held','held']); assert.ok(dirty.has(member.id));
  E.tickChar(member,Date.now()); assert.equal(member.guildGear.length,2);
  dirty.delete(member.id); member.inv.splice(0,2); E.tickChar(member,Date.now());
  assert.ok(dirty.has(member.id)); assert.deepEqual(member.wd.pexpRes.items.map(i=>i.status),['bag','bag']);
});
test('野外拾取仍尊重篩選；已持有的神匠獎品仍按既有規則換金核', () => {
  const c=char(), it=E.fromGear('buckler'); c.filter.grid[it.slot][it.q]=false;
  assert.equal(E.H.api.pickUp(c,it),'filtered'); assert.equal(c.inv.length,0);
  const myth={...it,id:'myth-1',q:'myth',n:'重複神匠',f:7}; c.inv.push(myth);
  assert.equal(E.H.api.giveReward(c,{...myth,id:'myth-2'}),'converted');
  assert.ok(c.mats['金核']>0); assert.equal(c.inv.length,1);
});
test('自動清單：打斷地獄犬優於火花，不浪費在不可打斷的第一隻；低血仍先求生', () => {
  const c=char('staff'); c.lv=1; hunt(c,13,'main'); E.setRandom(()=>.55);
  const stone=E.spawn(c,'hound'), dog=E.spawn(c,'hound');
  c.arts.mastery.staff=99; c.arts.mp=0; E.playerAct(c);
  c.arts.mp=E.stats(c).maxmp; stone.ch={n:'蓄力',noInt:true}; dog.acts=A.teleOf(dog).every-1; E.monAct(c,dog);
  assert.ok(dog.ch); E.playerAct(c); assert.equal(dog.ch,null); assert.ok(stone.ch);
  assert.match(log(c),/打斷了.*吸氣/);
  dog.ch={n:'吸氣'}; c.arts.cd={}; c.hp=1; c.potions=2; E.playerAct(c);
  assert.equal(c.potions,1); assert.ok(dog.ch);
});
test('讀舊檔、換主武器與重設會重建預設，但不覆寫手排規則', () => {
  const c=char('staff'); c.arts.mastery.staff=100; c.arts.gam=[{c:'always',a:'attack'}];
  E.migrate(c); const acts=()=>c.arts.gam.map(g=>g.a);
  assert.ok(acts().indexOf('art:t_bolt') < acts().indexOf('spell:spark')); assert.ok(acts().includes('art:t_bolt'));
  const sw=E.fromGear('sword'); c.inv.push(sw); E.equip(c,sw.id); assert.ok(!acts().includes('art:t_bolt'));
  cmd(c,'gam',{list:[{c:'always',a:'guard'}]}); const manual=JSON.stringify(c.arts.gam);
  delete c.arts.byWeapon; E.migrate(c); // 模擬改版前的全武器共用手排
  const staff=c.inv.find(it=>it.sub==='staff'); E.equip(c,staff.id); E.migrate(c);
  assert.equal(JSON.stringify(c.arts.gam),manual);
  assert.equal(cmd(c,'gamreset'),null); assert.deepEqual(acts(),['flee','art:t_bolt','spell:spark','attack']);
  cmd(c,'forget',{k:'spark'}); assert.ok(!acts().includes('spell:spark')); cmd(c,'spequip',{k:'spark'}); assert.ok(acts().includes('spell:spark'));
});
for (const [w,k] of Object.entries({dagger:'d_pin',sword:'s_pommel',heavy:'h_quake',spear:'p_lunge'})) test('恢復預設：'+w+'保留已學會的打斷，不替玩家改玩法',()=>{
  const c=char(w); c.arts.mastery[w]=8000; c.arts.spells=['spark']; cmd(c,'gamreset');
  assert.deepEqual(c.arts.gam.slice(0,2).map(g=>[g.c,g.a]),[['hpLt','flee'],['tgInterrupt','art:'+k]]);
  assert.ok(!c.arts.gam.some(g=>g.a==='spell:spark'));
});
for(const permit of [false,true]) test('期限、實際分鐘、過期結算：'+(permit?'有延長許可':'一般'),()=>{
  const c=char(), minutes=permit?120:90;
  assert.equal(cmd(c,'w_pexp',{to:21,sup:20,kit:permit?['permit']:[]}),null);
  assert.equal(X.pexpView(c).on.left,minutes); assert.match(log(c),new RegExp(`現實 ${minutes} 分鐘`));
  const friend=char(); assert.equal(X.pexpView(friend).open.find(e=>e.id===E.pubId(c)).left,minutes);
  hunt(c,20,'main'); c.online=false; c.lastSeen=0; E.tickChar(c,121000); assert.equal(c.state,'away');
  const before=c.wd.pexp.sup; X.pexpHour(); assert.equal(c.wd.pexp.sup,before);
  WM.W.sec=c.wd.pexp.until+1; X.pexpHour(); assert.equal(c.wd.pexpRes.ok,false); assert.match(c.wd.pexpRes.why,/期限/);
});
test('首次回城：舊角色有刻入的能力即可回認，待刻入能力不算，領完不重發',()=>{
  for(const updated of [false,true]) {
    const c=char(); c.lv=1; c.q={i:1,p:0}; c.st.str=updated?2:0; c.pend.str=updated?0:2;
    delete c.falnaSeen; E.migrate(c); E.migrate(c); assert.equal(Q.done(c),updated);
    if(updated){assert.equal(E.claimQuest(c),null); const wallet=c.money; assert.notEqual(E.claimQuest(c),null); assert.equal(c.money,wallet);}
  }
});
test('歌利亞戰報只記成功的打斷，分得出隊友，不影響獎勵或帶到下一場',()=>{
  const c=char(), observer=char(), allyName='測試隊友'; hunt(c,17,'hall'); hunt(observer,17,'hall'); B._reset(); E.setRandom(()=>.55);
  let move, hits=0, protectedMove=false;
  for(let i=0;i<250&&hits<2;i++) {
    c.hp=observer.hp=1e6; B.tick(); const m=B._M(); if(!m?.ch) continue;
    if(m.ch.noInt){ const was=B._state().fight.lastInterrupt; assert.equal(A.interrupt(c,m),false); assert.equal(B._state().fight.lastInterrupt,was); protectedMove=true; }
    else { move=m.ch.n; assert.ok(A.interrupt(c,m,hits?{n:allyName}:null)); assert.equal(B._state().fight.lastInterrupt.who,hits?allyName:c.name); hits++; }
  }
  assert.ok(protectedMove); assert.equal(hits,2); B.credit(c,null,5); B.defeat(c,null);
  assert.deepEqual(c.party.res.lastInterrupt,{who:allyName,move}); const exc=c.party.res.exc;
  assert.deepEqual(observer.party.res.lastInterrupt,c.party.res.lastInterrupt);
  B._reset(); c.hp=1e6; B.tick(); B.credit(c,null,5); B.defeat(c,null);
  assert.equal(c.party.res.lastInterrupt,null); assert.equal(c.party.res.exc,exc);
});
fs.rmSync(dir,{recursive:true,force:true});
process.exitCode=fail?1:0;
console.log(`${pass} 通過，${fail} 失敗`);
