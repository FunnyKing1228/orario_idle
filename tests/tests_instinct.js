'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-instinct-'));
const E = require('../src/engine'), A = require('../src/arts'), AD = require('../src/artsdata');
let pass = 0, fail = 0, seq = 0;
const test = (name, f) => {
  try { E.setRandom(() => .55); f(); pass++; }
  catch (e) { console.error('FAIL', name, e.stack); fail++; }
};
const cmd = (c, a, args) => E.command(c, { a, ...args });
const mode = (c, on) => cmd(c, 'instinctMode', {on});
const fav = (c, k) => cmd(c, 'instinctFavorite', {k});
const view = c => E.view(c).ax.instinct;
const mk = (w = 'dagger', mastery = 150000) => {
  const c = E.newChar('instinct' + ++seq, '短刀試行', w);
  c.arts.mastery[w] = mastery; A.refreshPreset(c);
  return c;
};
const sess = () => ({start: 1, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0});
function hunt(c) { c.loc = {f: 1, zone: 'main'}; c.state = 'hunt'; c.hunt = false; c.online = true; c.sess = sess(); }
function foe(c) {
  const m = E.spawn(c, 'goblin'); m.hp = m.maxhp = 5000; m.def = 0; m.dex = 0; m.elite = false; return m;
}
const count = c => Object.values(c.sess.artUses || {}).reduce((a,b) => a+b, 0);
function act(c) {
  const was = count(c); E.playerAct(c);
  assert.ok(count(c) - was <= 1, '一回合不可施展兩招武技');
  return count(c) > was ? c.arts.la.k : null;
}
function fight(mastery) {
  const c = mk('dagger', mastery); hunt(c); const m = foe(c); return {c, m};
}
const reload = c => { const copy = JSON.parse(JSON.stringify(c)); E.migrate(copy); return copy; };

test('新角色與舊預設直接採用短刀本能，不需先自訂、重設或選偏好', () => {
  const c = E.newChar('fresh', '新手', 'dagger');
  assert.deepEqual(view(c), {supported:true, active:true, favorite:null, savedCustom:false});
  c.arts.gam = [{c:'always', a:'guard'}]; const old = reload(c);
  assert.deepEqual(view(old), view(c)); hunt(old); foe(old); act(old);
  assert.equal(old.arts.bc, 1); assert.equal(old.arts.st.guard, undefined);
  assert.deepEqual(E.view(old).sess.artUses, {}); assert.equal(E.view(old).sess.artsMoment, '');
});
test('舊手排不自動切換；自願試用後跨讀檔、解鎖、換武器仍能原樣還原', () => {
  let c = mk();
  const rules = [{c:'always',x:null,a:'art:d_back',off:true},{c:'always',x:null,a:'guard',off:false}];
  // 上一版手排是全武器共用；升版後各自保留一份，不是建一個新版角色假裝舊檔。
  delete c.arts.byWeapon; c.arts.gam = rules; c.arts.custom = true; c = reload(c);
  assert.deepEqual(view(c),{supported:true,active:false,favorite:null,savedCustom:true});
  assert.equal(mode(c,true), null); assert.equal(mode(c,true),null);
  assert.equal(fav(c,'d_finale'),null); c = reload(c); A.refreshPreset(c);
  assert.deepEqual(view(c),{supported:true,active:true,favorite:'d_finale',savedCustom:true});
  const dagger = c.eq.weapon, sw = E.fromGear('sword'); c.inv.push(sw);
  assert.equal(E.equip(c,sw.id),null);
  assert.deepEqual(view(c),{supported:true,active:false,favorite:null,savedCustom:true});
  assert.deepEqual(c.arts.gam,rules); assert.equal(E.equip(c,dagger.id),null);
  assert.equal(view(c).favorite,'d_finale'); assert.equal(mode(c,false),null);
  hunt(c); foe(c); act(c); assert.ok(c.arts.st.guard); assert.deepEqual(c.arts.gam,rules);
  // 舊指令有「明確取代清單」的合約，之後不能復活那份手排。
  cmd(c,'gamreset'); assert.equal(view(c).active,true); mode(c,false);
  assert.equal(view(c).savedCustom,false); assert.deepEqual(c.arts.gam,A.defGam(c));
});
test('清單可以是空的；不合法的更新不能改到模式、偏好、手排，冷卻中仍可指定為偏好', () => {
  const c = mk('dagger',4000);
  assert.equal(fav(c,'d_back'),null); c.arts.cd.d_back=10; assert.equal(fav(c,'d_back'),null);
  for (const k of [null, 0, '__proto__', 'd_finale', 's_iron','g_bash']) assert.equal(typeof fav(c,k),'string');
  assert.equal(view(c).favorite,'d_back'); assert.equal(typeof mode(c,1),'string');
  assert.equal(typeof cmd(c,'gam',{list:[{a:'attack',c:'bogus'}]}),'string'); assert.ok(view(c).active);
  assert.equal(fav(c,''),null); assert.equal(view(c).favorite,null);
  cmd(c,'gam',{list:[]}); mode(c,true); mode(c,false); assert.deepEqual(c.arts.gam,[]);
  assert.equal(view(c).savedCustom,true); assert.equal(view(c).active,false);
});
test('副手短刀不會套用短刀偏好；別的主武器恢復預設不清除短刀偏好', () => {
  const c=mk(), dagger=c.eq.weapon, sw=E.fromGear('sword'); c.inv.push(sw);
  fav(c,'d_throat'); assert.equal(E.equip(c,sw.id),null); assert.equal(E.equipOff(c,dagger.id),null);
  assert.equal(view(c).favorite,null); assert.equal(cmd(c,'gamreset'),null);
  assert.equal(E.unequip(c,'shield'),null); assert.equal(E.equip(c,dagger.id),null);
  assert.equal(view(c).favorite,'d_throat');
});
for (const w of ['sword','spear','heavy','bow','fist','staff']) test('其他主武器一樣有自動戰術，也能用原本的進階清單：'+w, () => {
  const c=mk(w), old=A.defGam(c);
  assert.equal(view(c).supported,true); assert.equal(view(c).active,true);
  assert.equal(mode(c,false),null); assert.equal(typeof fav(c,'d_back'),'string');
  assert.deepEqual(c.arts.gam,old);
  hunt(c); foe(c); act(c);
  assert.ok(c.sess.artUses || c.cnt?.cast || c.arts.bc); // 仍使用原清單
  cmd(c,'gam',{list:[{c:'always',a:'guard'}]}); act(c); assert.ok(c.arts.st.guard);
});

test('同場略過不能打斷者，先影縫、下一次才背刺同一隻；成功證據含招名而非預測', () => {
  const {c,m} = fight(); m.ch={n:'鐵壁',noInt:true};
  const other=foe(c); other.ch={n:'震吼'}; other.hp=20; fav(c,'d_finale');
  assert.equal(act(c),'d_pin'); assert.equal(other.ch,null); assert.ok(m.ch); assert.ok(other.st.stun);
  assert.equal(E.view(c).sess.artsMoment,''); assert.deepEqual(c.sess.artUses,{d_pin:1});
  other.hp=1; assert.equal(act(c),'d_back'); assert.equal(other.hp,0); assert.equal(m.hp,m.maxhp);
  const v=E.view(c); assert.match(v.sess.artsMoment,/影縫.*震吼.*背刺/); assert.ok(v.sess.artsMoment.includes(other.n));
  assert.deepEqual(v.sess.artUses,{d_pin:1,d_back:1});
  c.sess=sess(); assert.equal(E.view(c).sess.artsMoment,''); assert.deepEqual(E.view(c).sess.artUses,{});
});
for (const why of ['影縫落空','影縫擊殺','暈抗','背刺落空','暈已退','換了另一個暈','怪離場','骸骨復生','同怪跨區','換趟',
  '中途喝藥','玩家撤退','中途手動防禦','背刺未學會','背刺在冷卻']) test('不捏造高光：'+why, () => {
  const {c,m}=fight(why==='背刺未學會'?1500:150000);
  m.ch={n:'蓄力'}; if(why==='影縫落空') E.setRandom(()=>.999);
  if(why==='影縫擊殺') m.hp=1;
  if(why==='骸骨復生') m.rise=.5;
  if(why==='暈抗') m.sti=8;
  assert.equal(act(c),'d_pin');
  E.setRandom(()=>why==='背刺落空'?.999:.55);
  if(why==='暈已退') delete m.st.stun;
  if(why==='換了另一個暈') m.st.stun={t:2};
  if(why==='骸骨復生') { m.hp=0; E.kill(c,m); assert.ok(c.mons.includes(m) && m.hp>0); }
  if(why==='怪離場') { c.mons=[]; const n=foe(c); n.id=m.id; n.n=m.n; n.st.stun={t:2.5}; }
  if(why==='同怪跨區') c.loc={...c.loc};
  if(why==='換趟') c.sess=sess();
  if(why==='中途喝藥') { c.hp=1; const left=c.potions; act(c); assert.equal(c.potions,left-1); c.hp=E.stats(c).maxhp; }
  if(why==='玩家撤退') { c.hp=1; c.potions=0; E.setRandom(()=>.1); act(c); assert.equal(c.state,'rest'); c.mons=[]; foe(c); c.hp=E.stats(c).maxhp; }
  if(why==='中途手動防禦') { cmd(c,'use',{k:'guard'}); act(c); assert.ok(c.arts.st.guard); }
  if(why==='背刺在冷卻') c.arts.cd.d_back=8;
  if(!c.mons.length) foe(c);
  act(c); assert.equal(E.view(c).sess.artsMoment,'');
});
test('手動指定仍先於自動，失效的手動行動不消耗武技次數；手排接對也能留下實績', () => {
  const {c,m}=fight(); m.ch={n:'吼'}; cmd(c,'use',{k:'guard'}); act(c);
  assert.ok(c.arts.st.guard); assert.ok(m.ch); assert.equal(count(c),0);
  cmd(c,'use',{k:'art:s_pommel'}); assert.equal(act(c),'d_pin');
  cmd(c,'gam',{list:[{c:'tgStun',a:'art:d_back'}]}); assert.equal(act(c),'d_back');
  assert.match(c.sess.artsMoment,/吼/);
});
test('瞬發打斷沿用已裝備與精神力保留檢查，不詠唱、不硬耗魔；低血仍先喝藥或撤退', () => {
  const {c,m}=fight(100);
  c.arts.spells=['lance','bolt']; m.ch={n:'蓄力'}; c.arts.mp=4; c.arts.res=50;
  act(c); assert.ok(m.ch); assert.equal(c.arts.mp,4);
  c.arts.mp=20; act(c); assert.equal(m.ch,null); assert.equal(c.arts.mp,16); assert.equal(c.arts.chant,null);
  c.arts.mastery.dagger=150000; c.hp=1; m.ch={n:'還在蓄力'}; const left=c.potions;
  act(c); assert.equal(c.potions,left-1); assert.ok(m.ch);
  c.hp=1; c.potions=0; E.setRandom(()=>.05); act(c); assert.ok(m.ch); assert.equal(c.state,'rest');
});
test('偏好背刺：耐打且沒有蓄力的目標才主動造暈；單純暈住並不是打斷高光', () => {
  const {c,m}=fight(); fav(c,'d_back'); m.hp--; m.tele={every:3,n:'重擊'};
  act(c); assert.equal(c.sess.artUses?.d_pin,undefined); // 保留這招應對重擊
  const f=fight(); fav(f.c,'d_back'); f.m.hp--;
  assert.equal(act(f.c),'d_pin'); assert.equal(act(f.c),'d_back'); assert.equal(E.view(f.c).sess.artsMoment,'');
});
test('真的從 149999 練到 150000：Lv.1 四格也能替千刃造機會，中間仍普攻兩次', () => {
  const {c,m}=fight(149999); m.hp--; assert.equal(typeof fav(c,'d_finale'),'string');
  cmd(c,'use',{k:'attack'}); act(c); assert.equal(c.arts.mastery.dagger,150000);
  assert.equal(fav(c,'d_finale'),null); assert.equal(act(c),'d_flurry');
  const basics=c.arts.bc; assert.equal(act(c),null); assert.equal(act(c),null);
  assert.equal(c.arts.bc,basics+2); assert.equal(act(c),'d_finale');
  assert.deepEqual(c.sess.artUses,{d_flurry:1,d_finale:1}); assert.equal(A.slots(c),4);
  assert.ok(!c.arts.gam.some(g=>g.a==='art:d_finale'));
});

// 全部 15 招在適合的局勢都可自行選中，不依賴偏好、任意亂數或把競爭的技能全鎖起來。
const cases = {
  d_twin(c,m,p){m.maxhp=p.atk*3;m.hp=p.atk*2;},
  d_pin(c,m){m.ch={n:'重擊'};},
  d_back(c,m){m.st.stun={t:1};}, d_shadow(c,m){m.st.stun={t:1};c.arts.cd.d_back=5;},
  d_rend(c,m){m.hp--;}, d_venom(c,m){m.hp--;m.st.bleed={t:2,n:1,w:1,d:1};},
  d_blur(c,m){m.elite=true;c.hp*=.7;}, d_mirage(c){c.hp*=.5;},
  d_flurry(c,m){foe(c);m.hp--;}, d_feint(c,m,p){m.maxhp=p.atk*5;m.hp=p.atk*4;m.atb=.9;},
  d_throat(c,m){m.hp=m.maxhp*.2;}, d_cross(c,m){m.hp--;c.arts.lc=2;},
  d_storm(c,m){foe(c);foe(c);m.hp--;}, d_assassin(c,m){m.hp--;c.arts.st.blur={t:4};},
  d_finale(c,m){m.hp--;c.arts.la={k:'d_flurry',t:3};},
};
for (const id of AD.ART_ORDER.dagger) test('無偏好、Lv.1，也能因應戰況選到 '+AD.ARTS[id].n, () => {
  const {c,m}=fight(); cases[id](c,m,E.stats(c)); assert.equal(act(c),id);
});
test('全招解鎖後不靠堆招開場；長戰保留多數普攻，熟練度不按命中段數翻倍', () => {
  const {c,m}=fight(); const p=E.stats(c); const turns=100, start=c.arts.mastery.dagger;
  m.hp=m.maxhp=1e6;
  assert.equal(act(c),null); assert.equal(c.arts.bc,1);
  for (let i=1;i<turns;i++) {
    for(let n=0;n<4;n++) A.fightTick(c,p);
    act(c);
  }
  assert.ok(c.arts.bc>=66); assert.ok(count(c)>0 && count(c)<=34);
  assert.equal(c.arts.bc+count(c),turns); assert.equal(c.arts.mastery.dagger-start,turns);
});
test('實際行動條：即使第一隻不是被打斷者，B1 短刀也能在下一次出手時接中背刺', () => {
  const {c}=fight(), dog=foe(c); dog.ch={n:'吼叫'}; c.atb=1;
  E.tickChar(c,1000); assert.deepEqual(c.sess.artUses,{d_pin:1}); assert.equal(E.view(c).sess.artsMoment,'');
  for(let i=1;i<=5 && !c.sess.artUses.d_back;i++) E.tickChar(c,1000+500*i);
  assert.deepEqual(c.sess.artUses,{d_pin:1,d_back:1}); assert.ok(c.sess.artsMoment.includes(dog.n));
});
// 同角色、同舊預設、固定命中及同樣 200 個行動。有意給耐打的對手，讓範圍招可以持續
// 打滿每一隻；若改回 CD 一好就對人潮出刃風，12 隻時待刻入能力會接近舊版的兩倍。
for (const n of [1,3,12]) test(`${n} 隻持續在場：真傷害與待刻入能力對照舊清單，不隨怪數失控`, () => {
  function run(automatic) {
    const c=mk(); hunt(c); if (!automatic) mode(c,false);
    for(let i=0;i<n;i++) { const m=foe(c); m.hp=m.maxhp=1e6; }
    const p=E.stats(c);
    for(let i=0;i<200;i++) { for(let t=0;t<4;t++) A.fightTick(c,p); act(c); }
    return {dmg:c.sess.dealt,growth:Object.values(c.pend).reduce((a,b)=>a+b,0),basics:c.arts.bc};
  }
  const base=run(false), pilot=run(true);
  assert.ok(base.dmg>0 && base.growth>0);
  assert.ok(pilot.dmg <= base.dmg*1.25, JSON.stringify({base,pilot}));
  assert.ok(pilot.growth <= base.growth*1.15, JSON.stringify({base,pilot}));
  assert.ok(pilot.basics >= 132);
});
fs.rmSync(dir,{recursive:true,force:true});
process.exitCode=fail ? 1 : 0;
console.log(`${pass} 通過，${fail} 失敗`);
