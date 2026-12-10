'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'falna-journey-'));
const E = require('../src/engine'), F = require('../src/fun'), D = require('../src/data'), B = require('../src/boss');
const world = {chars:{}};
E.H.run('worldLoad',dir,world); E.setRandom(()=>.51);
let pass=0, fail=0, seq=0;
const test=(n,f)=>{try {f();pass++;}catch(e){fail++;console.error('FAIL',n,e.stack);}};
function char(lv,f) {
  const c=E.newChar('journey'+(++seq),'冒險者'+seq,'sword'); world.chars[c.id]=c;
  c.lv=lv;c.maxFloor=f;c.loc={f,zone:'main'};c.state='hunt';c.hunt=false;
  c.sess={secs:0,kills:0,val:0,dealt:0,taken:0,faints:0};
  return c;
}
const kill=(c,k,tags={})=>{const m=E.spawn(c,k);Object.assign(m,tags);m.hp=0;E.kill(c,m);};
test('上層牛頭人首勝 10、之後仍 6；舊存檔擊殺計數不能再領一次',()=>{
  const c=char(1,7);kill(c,'mino');assert.equal(c.exc,10);
  const old=JSON.parse(JSON.stringify(c));E.migrate(old);kill(old,'mino');assert.equal(old.exc,16);
});
test('舊存檔：只補本級可證明的首勝差額；再讀、再更新不重領',()=>{
  for(const [lv,f,was,expected] of [[1,7,6,10],[2,17,8,24],[3,27,6,80],[4,37,6,240],[4,27,6,6]]){
    const c=char(lv,f);delete c.featRev;c.exc=was;
    if(f===7)c.cnt.mino=1;else if(f===17){c.cnt.goliath=1;c.party.res={n:'歌利亞',lastMe:true,exc:was};}
    else c.lords={[f]:12345};
    E.migrate(c);const copy=JSON.parse(JSON.stringify(c));E.migrate(copy);E.updateFalna(copy);
    assert.equal(copy.exc,expected,`B${f}／Lv.${lv}`);
  }
  const c=char(2,17);delete c.featRev;c.cnt.goliath=1;c.exc=3;c.party.res={n:'歌利亞',lastMe:false,share:0,exc:3};
  E.migrate(c);assert.equal(c.exc,3);assert.equal(c.goliathFeat,false);
});
for(const [lv,f,amount] of [[3,27,80],[4,37,240],[5,49,720],[4,27,1.5]]) test(`Lv.${lv}／B${f} 個人首勝 ${amount}；重打不複領`,()=>{
  const c=char(lv,f);c.loc.zone=D.LORDS[f].zone;
  kill(c,D.LORDS[f].k,{lord:f});assert.equal(c.exc,amount);
  const copy=JSON.parse(JSON.stringify(c));E.migrate(copy);kill(copy,D.LORDS[f].k,{lord:f});assert.equal(copy.exc,amount);
});
for (const [lv,f,v] of [[1,6,.05],[2,14,.12],[3,25,.4],[4,40,1.2]]) test(`Lv.${lv} 前線每勝 ${v}，兩層內有效且能精確保存小數`,()=>{
  const c=char(lv,f);c.maxFloor=f+2;
  kill(c,'goblin',{rare:true});assert.equal(E.view(c).exc,v);
  const copy=JSON.parse(JSON.stringify(c));E.migrate(copy);kill(copy,'goblin',{rare:true});
  assert.equal(copy.exc,v*2);assert.equal(copy.excLog.at(-1).n,v);
  copy.maxFloor++;kill(copy,'goblin',{rare:true});assert.equal(copy.exc,v*2);
});
test('初期不失速：普通怪、錯等級的樓層、鬥技場、滿級不發歷練',()=>{
  const c=char(2,7);kill(c,'goblin',{rare:true});c.maxFloor=c.loc.f=14;kill(c,'goblin');
  c.arena={};kill(c,'goblin',{rare:true});delete c.arena;
  c.lv=F.MAX_LV;c.maxFloor=c.loc.f=49;kill(c,'goblin',{rare:true});assert.equal(c.exc,0);
});
test('強化種頭兩場照舊、再勝仍有進度，幼龍與瀕死獲勝不疊小額',()=>{
  const c=char(1,11);
  for(let i=0;i<3;i++)kill(c,'goblin',{elite:true});
  assert.equal(c.exc,2.05);kill(c,'dragon');assert.equal(c.exc,4.05);
  c.hp=1;c.ev.near=0;c.mons=[];F.onKill(c,{k:'goblin',n:'前線稀有種',rare:true});
  assert.equal(c.exc,5.05);assert.equal(c.excLog.at(-1).why,'在瀕死之中獲勝');
});
test('Lv.4 未過關卡 soft-cap；過關後堆滿且任一項到 D 才可升',()=>{
  const c=char(4,37);c.loc.zone=D.LORDS[37].zone;kill(c,D.LORDS[37].k,{lord:37});
  const mon={k:'goblin',n:'前線稀有種',rare:true};
  for(let i=0;i<800;i++)F.onKill(c,mon);
  assert.equal(c.exc,1100); // soft-cap＝1200−100
  c.st={str:450,end:156,dex:277,agi:502,mag:192}; // 任一項到 D 即可
  assert.equal(F.canLevel(c),false); // 還要過關＋堆滿
  c.lvGate={cleared:{4:1},hinted:{},loses:{}};
  F.addExc(c,200,'補');
  assert.equal(c.exc,1200);
  assert.equal(F.canLevel(c),true);
  c.st.agi=499;assert.equal(F.canLevel(c),false); // 五項都不到 D
  c.st.agi=500;assert.equal(F.canLevel(c),true);
});
test('歌利亞：有效參戰者首勝 24，觀戰不消耗首勝，之後可用實際出力補得',()=>{
  const a=char(2,17),b=char(2,17),old=char(2,17);
  old.cnt.goliath=1;
  for(const c of [a,b,old]){c.loc.zone='hall';c.hp=1e6;}
  B._reset();B.tick();B.credit(a,null,100);B.credit(old,null,30);B.defeat(a,null);
  assert.equal(a.exc,24);assert.equal(a.party.res.earnedExc,24);
  assert.equal(b.exc,3);assert.equal(b.goliathFeat,false);assert.ok(old.exc<24);
  const restored=JSON.parse(JSON.stringify(b));E.migrate(restored);world.chars[b.id]=restored;
  const ea=a.exc;B._reset();B.tick();B.credit(a,null,90);B.credit(restored,null,30);B.defeat(a,null);
  assert.ok(a.exc-ea<24);assert.equal(restored.exc,27);
});
test('替隊伍打斷後撤回地面，不靠尾刀或傷害也有個人首勝',()=>{
  const a=char(2,17), support=char(2,17);
  for(const c of [a,support]){c.loc.zone='hall';c.online=true;}
  B._reset();let stopped=false;
  for(let i=0;i<250&&!stopped;i++){
    a.hp=support.hp=1e6;B.tick();const m=B._M();
    if(m?.ch&&!m.ch.noInt)stopped=require('../src/arts').interrupt(support,m);
  }
  assert.equal(stopped,true);support.loc={town:true};support.state='town';
  B.credit(a,null,100);B.defeat(a,null);
  assert.equal(support.party.res.share,0);assert.equal(support.party.res.earnedExc,24);
});
test('達標不必等新能力才可按，暫緩升級不受影響：渲染真正的地面面板',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
  const render=src.slice(src.indexOf('function renderTown(v)'),src.indexOf('\n// 路線：',src.indexOf('function renderTown(v)')));
  const c=char(1,1);c.loc={town:true};c.state='town';c.st.mag=500;c.exc=50;
  function panel(){
    const v=E.view(c),els={};const ctx={V:v,CAT:null,potQty:10,fmt:String,esc:String,document:{},$:k=>(els[k]??={}),once:(k,s,f)=>f()};
    require('node:vm').runInNewContext(render+'\nrenderTown(V);',ctx);
    return els.town.innerHTML;
  }
  assert.match(panel(),/data-a="update" (?!disabled)[^>]*>[\s\S]*?升到 Lv\.2/);
  E.setTactic(c,{lvHold:true});assert.match(panel(),/data-a="lvup"/);E.updateFalna(c);assert.equal(c.lv,1);
  E.setTactic(c,{lvHold:false});E.updateFalna(c);assert.equal(c.lv,2);
});
fs.rmSync(dir,{recursive:true,force:true});process.exitCode=fail?1:0;
console.log(`${pass} 通過，${fail} 失敗`);
