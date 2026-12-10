// 組隊、樓層主、里維拉的機制測試（agent P）：node tests_party.js
const path = (require('path').join(__dirname, '..', 'src') + '/');
const fs = require('fs');
const E = require(path + 'engine'), A = require(path + 'arts'), D = require(path + 'data');
const P = require(path + 'party'), B = require(path + 'boss'), PD = require(path + 'partydata'), H = E.H;
let R = 0.5, rcalls = 0; E.setRandom(() => { rcalls++; return R; });
let T = 1000; P.setClock(() => T);
let ok = 0, bad = 0;
const t = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const last = (c, n = 6) => c.log.slice(-n).map((l) => l.s).join(' / ');
const has = (c, s) => c.log.some((l) => l.s.includes(s));
// 假名單（W 的 partyRoster 在測試裡不一定有）
const ROSTER = [
  { id: 'n1', n: '盾哥', lv: 2, fam: '測試眷族', wt: 'sword', role: 'front', st: { str: 400, end: 300, dex: 150, agi: 50, mag: 0 }, pers: 'serious', line: '「走吧。」' },
  { id: 'n2', n: '槍妹', lv: 2, fam: '測試眷族', wt: 'spear', role: 'back', st: { str: 300, end: 150, dex: 300, agi: 100, mag: 0 }, pers: 'cold' },
  { id: 'n3', n: '奶媽', lv: 2, fam: '測試眷族', wt: 'staff', role: 'heal', st: { str: 50, end: 200, dex: 150, agi: 50, mag: 450 }, pers: 'gentle' },
  { id: 'n4', n: '路人', lv: 1, fam: '別的眷族', wt: 'bow', role: 'back', st: { str: 100, end: 100, dex: 200, agi: 100, mag: 0 } },
];
P.setRoster(() => ROSTER);
const EV = []; H.on('partyEvent', (c, id, type, data) => EV.push({ id, type, data }));
let seq = 0;
const mk = (w = 'sword', lv = 2) => {
  const c = E.newChar('pt' + (++seq), '測試' + seq, w); c.log = []; c.online = true; c.lv = lv;
  c.base = { str: 900, end: 500, dex: 600, agi: 300, mag: 100 }; c.hp = E.stats(c).maxhp; c.potions = 20; c.money = 100000; c.maxFloor = 17;
  c.arts.nm = Object.fromEntries(Object.keys(require('../src/artsdata').NODE).map((k) => [k, 1e9])); // 節點熟練度全滿
  return c;
};
const into = (c, f, zone) => { c.trip = null; c.loc = { f, zone }; c.state = 'hunt'; c.mons = []; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.hunt = false; };
const spawn = (c, k) => { E.spawn(c, k); return c.mons[c.mons.length - 1]; };
const world = { chars: {} };
const tickAll = (n = 1) => { for (let i = 0; i < n; i++) { T += .5; E.tick(world, Date.now()); } };

// ---------------- 1. 舊存檔、init ----------------
{ const c = mk(); const old = JSON.parse(JSON.stringify(c)); delete old.party; old.log = [];
  E.migrate(old); E.migrate(old);
  t('舊存檔沒有 party：補上預設', old.party && Array.isArray(old.party.ids) && Array.isArray(old.party.mem) && old.party.res === null);
  const w = JSON.parse(JSON.stringify(c)); w.party = { ids: ['a', 'b', 'c', 'd', 'e'], mem: [{ bogus: 1 }], down: 5 }; w.loc = { town: true }; E.migrate(w);
  t('壞掉的 party 欄位：修好', w.party.ids.length === 3 && w.party.mem.length === 0 && typeof w.party.down === 'object');
  const g = JSON.parse(JSON.stringify(c)); g.loc = { f: 17, zone: 'hall' }; g.mons = [{ id: -1700, k: 'goliath', ext: 'boss', hp: 5, maxhp: 9 }]; E.migrate(g);
  t('存檔裡的歌利亞複本：載入時拿掉', g.mons.length === 0);
  t('沒有隊友時 view 的 px', !!E.view(c).px && E.view(c).px.mem.length === 0); }

// ---------------- 2. 編隊 ----------------
{ const c = mk(); c.loc = { town: true };
  t('名單：W 的 wt staff/bow 換成 mage/spear', P.roster(c).find((n) => n.id === 'n3').wt === 'mage' && P.roster(c).find((n) => n.id === 'n4').wt === 'spear');
  t('不在名單上的不能編', E.command(c, { a: 'p_set', ids: ['zzz'] }) !== null);
  t('最多 3 位', E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3', 'n4'] }) !== null);
  t('編隊 OK', E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }) === null && c.party.ids.length === 3, last(c, 1));
  { const n0 = c.log.length, n3n = P.roster(c).find((n) => n.id === 'n3').n;
    t('移出一人', E.command(c, { a: 'p_set', ids: ['n1', 'n2'] }) === null && c.party.ids.length === 2 && !c.party.ids.includes('n3'));
    t('移出有日誌', c.log.slice(n0).some((l) => /移除/.test(l.s || '') && (l.s || '').includes(n3n)), last(c, 2));
    t('再編回三人', E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }) === null && c.party.ids.length === 3); }
  EV.length = 0; E.goDungeon(c, 2, 'main');
  t('出發：隊友編進來（join 事件）', c.party.mem.length === 3 && EV.filter((e) => e.type === 'join').length === 3, last(c, 2));
  t('inParty（給 W 用）', H.api.inParty('n1') === true && H.api.inParty('n4') === false);
  t('地城裡不能編隊', E.command(c, { a: 'p_set', ids: [] }) !== null);
  const s = JSON.parse(JSON.stringify(c)); E.migrate(s); P.CH.set(c.id, c);
  t('存檔來回：隊友的 HP、數值還在', s.party.mem.length === 3 && s.party.mem[0].s.maxhp > 0 && s.party.mem[0].hp === c.party.mem[0].hp);
  c.trip = null; c.loc = { f: 2, zone: 'main' }; c.state = 'hunt';
  EV.length = 0; c.stones = 1000; E.toTown(c); c.trip.left = 0; E.tickChar(c, Date.now());
  t('回地面：隊伍解散（leave 事件），名單留著', c.loc.town && c.party.mem.length === 0 && c.party.ids.length === 3 && EV.filter((e) => e.type === 'leave').length === 3, last(c, 3));
  t('回地面後 inParty false', H.api.inParty('n1') === false); }

// ---------------- 3. 仇恨、目標 ----------------
{ const c = mk(); into(c, 3, 'main');
  const m = spawn(c, 'orc'); const r0 = rcalls; const tg = P.target(c, m, null);
  t('沒有隊友：一定打玩家，而且不吃亂數（單人跟以前完全一樣）', tg === null && rcalls === r0);
  c.loc = { town: true }; E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }); E.goDungeon(c, 3, 'main'); into(c, 3, 'main');
  t('有隊友時新出的怪 HP 比較多（成長照原本的強度）', P.hpK(c) > 1 && (() => { const x = spawn(c, 'orc'); return x.pk > 1 && x.maxhp > 90; })());
  c.mons = []; const m2 = spawn(c, 'orc'); R = 0.9;
  t('前衛的初始仇恨比較高：怪先打前衛', P.target(c, m2, null) && P.target(c, m2, null).role === 'front');
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'taunt' }] }); E.playerAct(c);
  t('玩家挑釁：怪轉向玩家', P.target(c, m2, null) === null && c.arts.cd.taunt > 0, last(c, 1));
  t('怪物卡顯示在打誰', E.view(c).mx[m2.id].tg === '你');
  R = 0.5; const p = E.stats(c); m2.hp = m2.maxhp = 99999; for (let i = 0; i < 40; i++) A.strike(c, p, m2, 1, '測試');
  const fr = c.party.mem.find((a) => a.role === 'front'); for (let i = 0; i < 80; i++) P.strike(c, fr, m2, 1, '測試', {}); m2.taunt = 0;
  R = 0.9; t('前衛打得多 → 仇恨又拉回去', P.target(c, m2, null) === fr);
  const hp0 = fr.hp; R = 0.9; m2.ch = null; m2.acts = 0; E.monAct(c, m2);
  t('怪物打隊友（玩家不扣血）', fr.hp < hp0, last(c, 1));
  // 有坦：亂戰多數砸前衛，不該一直點玩家
  { m2.taunt = 0; m2.ag = null; let me = 0, tank = 0; for (let i = 0; i < 100; i++) { R = (i % 10) / 10; const tg = P.target(c, m2, null); if (!tg) me++; else if (tg.role === 'front') tank++; }
    t('有前衛時亂戰多數打坦', tank >= me * 1.5 && tank + me >= 50, `tank=${tank} me=${me}`); }
  // 隊友打倒怪：玩家拿得到魔石，但能力不會因此成長
  R = 0.5; const m3 = spawn(c, 'goblin'); m3.hp = 1; const pend = JSON.stringify(c.pend), st0 = c.stones;
  P.strike(c, c.party.mem[1], m3, 1, '測試', {});
  t('隊友打倒怪：魔石給玩家、玩家能力不成長', !c.mons.includes(m3) && c.stones > st0 && JSON.stringify(c.pend) === pend, last(c, 2));
  // 有怪在打隊友 → 條件成立
  m2.ag = null; A.setGam(c,[{ c: 'allyHit', a: 'taunt' }]); c.arts.cd = {};
  t('條件「有怪在打隊友」', A.condTarget(c, p, { c: 'allyHit' }) === m2);
  for (const a of c.party.mem) a.hp = a.s.maxhp * .3;
  t('條件「有隊友 HP <」', A.condTarget(c, p, { c: 'allyHpLt', x: 50 }) === null && A.condTarget(c, p, { c: 'allyHpLt', x: 20 }) === false);
  // 護衛委託人條件
  c.wd = c.wd || {}; c.wd.esc = { on: true, who: '學者', hp: 20, max: 100, cd: 0, away: 0 };
  t('條件「委託人 HP <」', A.condTarget(c, p, { c: 'escHpLt', x: 40 }) === null && A.condTarget(c, p, { c: 'escHpLt', x: 10 }) === false);
  c.wd.esc.cd = 3; t('條件「有怪在打委託人」', A.condTarget(c, p, { c: 'escHit' }) === null);
  c.wd.esc = null; }

// ---------------- 4. 隊友 AI：治療、打斷、倒下 ----------------
{ const c = mk(); c.loc = { town: true }; E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }); E.goDungeon(c, 5, 'main'); into(c, 5, 'main');
  const p = E.stats(c), m = spawn(c, 'orc'); m.hp = m.maxhp = 99999;
  c.hp = p.maxhp * .2; const healer = c.party.mem.find((a) => a.role === 'heal'); healer.atb = 1; healer.cd = {};
  R = 0.5; P.tick(c, p);
  t('治療：補 HP 最低的人（玩家）', c.hp > p.maxhp * .2 && has(c, '治癒之光'), last(c, 2));
  t('救了快倒下的玩家 → save 事件', EV.some((e) => e.type === 'save' && e.id === 'n3'));
  m.ch = { ...D.MON.orc.tele }; const back = c.party.mem.find((a) => a.role === 'back'); back.atb = 1; back.cd = {}; healer.atb = 0; c.party.mem[0].atb = 0;
  P.tick(c, p);
  t('後衛看到蓄力就打斷（突進）', !m.ch && has(c, '打斷了'), last(c, 2));
  const fr = c.party.mem[0]; fr.hp = 1; EV.length = 0; R = 0.9; m.ag = { _c: c.id, me: 0, [fr.id]: 999 }; m.ch = null; m.acts = 0; E.monAct(c, m);
  t('隊友倒下：撤退休養、down 事件、不會死', fr.ko && c.party.down[fr.id] > T && EV.some((e) => e.type === 'down'), last(c, 2));
  t('倒下的隊友不會再被打', P.alive(c).every((a) => a !== fr));
  c.loc = { town: true }; c.party.mem = [];
  t('養傷中不能編進隊伍', E.command(c, { a: 'p_set', ids: ['n1'] }) !== null);
  T += PD.DOWN_SECS + 1; t('休養完可以再編', E.command(c, { a: 'p_set', ids: ['n1'] }) === null); }

// ---------------- 5. B16–17 的怪物機制 ----------------
{ const c = mk(); c.loc = { town: true }; E.command(c, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }); E.goDungeon(c, 16, 'main'); into(c, 16, 'main');
  c.base.end = (c.base.end || 0) + 4000; c.hp = E.stats(c).maxhp; for (const a of c.party.mem) { a.s.maxhp *= 6; a.hp = a.s.maxhp; } // B16 怪變強（R1），測試角色要扛得住一招
  const p = E.stats(c);
  const f = spawn(c, 'fungus'); f.ch = { ...D.MON.fungus.tele }; const hps = [c.hp, ...c.party.mem.map((a) => a.hp)]; R = 0.9;
  E.monAct(c, f);
  t('菌菇的毒孢子打全隊', c.hp < hps[0] && c.party.mem.every((a, i) => a.hp < hps[i + 1]), last(c, 4));
  const lg = spawn(c, 'liger'); const w = c.party.mem[2]; w.hp = w.s.maxhp * .2; lg.ch = { ...D.MON.liger.tele }; const wh = w.hp;
  E.monAct(c, lg); t('獠牙虎撲向最虛弱的人', w.hp < wh || w.ko, last(c, 2));
  c.mons = []; const kn = spawn(c, 'lizknight'), x = spawn(c, 'boar'); x.hp = x.maxhp = 99999; kn.hp = kn.maxhp = 99999; R = 0.5;
  const d1 = A.strike(c, p, x, 1, '測試'); kn.hp = 0; c.mons = c.mons.filter((y) => y !== kn); const d2 = A.strike(c, p, x, 1, '測試');
  t('蜥蜴人戰士的守護：其他怪受到的傷害 −30%', d1 < d2 * .8, `${d1} vs ${d2}`);
  const bb = spawn(c, 'bugbear'); bb.hp = bb.maxhp * .2; t('熊獸狂暴：HP 30% 以下攻擊 ×1.4、更快', A.monAtkK(bb) === 1.4 && A.monSpeedK(c, bb) > 1);
  c.party.mem = []; const bo = spawn(c, 'boar'); c.arts.chant = { k: 'lance', t: 2, total: 2 }; c.arts.sn = { c_parallel: 1 }; bo.ch = { ...D.MON.boar.tele }; R = 0.9;
  E.monAct(c, bo); t('野豬衝撞：並行詠唱也會被撞斷', !c.arts.chant, last(c, 2)); }

// ---------------- 6. 樓層主：歌利亞 ----------------
B._reset(); world.chars = {};
const c1 = mk('sword', 3), c2 = mk('spear', 3);
world.chars[c1.id] = c1; world.chars[c2.id] = c2;
// W 的 world.js 在測試裡也是載入的：讓 P.chars() 用這個 world
H.run('worldLoad', fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'ptest_')), world);
for (const c of [c1, c2]) { c.maxFloor = 18; c.loc = { town: true }; }
{ t('B18 擋住：歌利亞活著', E.goDungeon(c1, 18, 'rivira') !== null && H.api.boss.alive(17) === true);
  t('B17 一般區域可以去', E.goDungeon(c1, 17, 'main') === null);
  E.command(c1, { a: 'p_set', ids: [] });
  c1.loc = { town: true }; c1.trip = null; E.command(c1, { a: 'p_set', ids: ['n1', 'n2', 'n3'] }); E.goDungeon(c1, 17, 'hall'); into(c1, 17, 'hall'); c1.hunt = true;
  tickAll(1);
  const M = B._M();
  t('走進嘆息大廳：歌利亞放進 c.mons 最前面', M && c1.mons[0] === M && has(c1, '樓層主「歌利亞」'), last(c1, 3));
  t('大廳不會自己出一般的怪', c1.mons.length === 1);
  into(c2, 17, 'hall'); c2.hunt = true; tickAll(1);
  t('兩個玩家：同一個怪物物件（HP 共用）', c2.mons[0] === M && c1.mons[0] === M);
  const p1 = E.stats(c1), h0 = M.hp; R = 0.5; A.strike(c1, p1, M, 5, '測試'); A.strike(c2, E.stats(c2), M, 5, '測試');
  t('兩人的傷害都扣在同一條 HP、記在排行', M.hp < h0 && B._state().fight.dmg['p:' + c1.id].d > 0 && B._state().fight.dmg['p:' + c2.id].d > 0);
  t('view：bf 有 HP、排行、在打誰', E.view(c1).bf && E.view(c1).bf.board.length === 2 && E.view(c1).bx.alive);
  // 預告：全體重擊（不能打斷，要防禦）
  M.ch = null; B._state().phase = 0;
  const S = B._state(); const tm = { slam: 0 };
  // 直接讓 slam 準備好
  for (let i = 0; i < 200 && !B._T(); i++) { c1.hp = c2.hp = 1e6; for (const a of c1.party.mem) { a.hp = 1e6; a.ko = false; } tickAll(1); }
  const Tt = B._T();
  t('大招用文字預告（蓄力中顯示在怪物卡）', Tt && M.ch && E.view(c1).mx[M.id].ch === M.ch.n, Tt && Tt.k);
  // 打斷：可以打斷的才斷得掉
  const wasInt = !!G0(Tt.k).int;
  const ok1 = A.interrupt(c1, M);
  t(wasInt ? '可以打斷的大招：打斷了' : '不能打斷的大招：打不斷', wasInt ? ok1 && !B._T() || (tickAll(1), !B._T()) : !ok1 && !!M.ch, last(c1, 1)); }
function G0(k) { return PD.GOLIATH.moves[k]; }
{ // 全體重擊：防禦姿態的人只受 40%
  const M = B._M(); const mv = { ...PD.GOLIATH.moves.slam };
  c1.party.mem.forEach((a) => { a.hp = a.s.maxhp; }); const p1 = E.stats(c1), p2 = E.stats(c2);
  into(c1, 17, 'hall'); into(c2, 17, 'hall'); c1.hunt = c2.hunt = true; c1.arts.st = {}; c2.arts.st = {}; c1.hp = c2.hp = 1e5; c1.arts.st.guard = { t: 5 };
  R = 0.9; const rel = { n: mv.n, verb: mv.verb, k: mv.k, st: {}, aoe: 1 };
  A.hitPlayer(c1, M, p1, rel); A.hitPlayer(c2, M, p2, rel);
  const l1 = 1e5 - c1.hp, l2 = 1e5 - c2.hp;
  t('全體重擊：防禦姿態減傷', l1 < l2 * .7, `防禦 ${Math.round(l1)} / 沒防禦 ${Math.round(l2)}`);
  c1.hp = p1.maxhp; c2.hp = p2.maxhp; delete c1.arts.st.guard; }
{ // 分階段、再生
  const M = B._M(); M.st = {}; M.hp = M.maxhp * .59; c1.hp = E.stats(c1).maxhp; c2.hp = E.stats(c2).maxhp; tickAll(1);
  t('HP 60% 以下：第二階段', B._state().phase === 1 && has(c1, '第二階段'), last(c1, 2));
  const before = M.hp; M.st = {}; B._reset(Object.assign(B._state(), {})); }
{ // 再生：沒有流血時 HP 會回；流血時不會
  const M = B.getM(); tickAll(1); const M2 = B._M(); M2.hp = M2.maxhp * .5; M2.st = {}; const h1 = M2.hp; T += .5; B.tick();
  t('歌利亞會再生', B._M().hp > h1, `${Math.round(h1)} → ${Math.round(B._M().hp)}`);
  const p = E.stats(c1); M2.sti = 0; A.applyM(c1, p, M2, 'bleed', 10); const h2 = M2.hp; T += .5; B.tick();
  t('流血時不再生，流血傷害算給上狀態的人', B._M().hp < h2 && M2.st.bleed.by === 'p:' + c1.id);
  A.applyM(c1, p, M2, 'stun', 5); t('樓層主的暈眩很短（×0.4）而且 12 秒內不能再暈', M2.st.stun.t <= 2 && A.applyM(c1, p, M2, 'stun', 5) === false); M2.st = {}; }
{ // 撤退：在大廳撤退成功 → 退到大裂谷
  into(c1, 17, 'hall'); into(c2, 17, 'hall'); c1.hunt = c2.hunt = true; c1.hp = c2.hp = 1e5; tickAll(1);
  c2.hp = 10; c2.tactic.potAt = 0; A.setGam(c2,[{ c: 'always', a: 'flee' }]); c2.arts.sn = { r_kite: 1 }; E.playerAct(c2);
  t('在大廳撤退：退到 B17 大裂谷', c2.loc.zone === 'main' && !c2.mons.includes(B._M()), last(c2, 1));
  // 全部離開：這一場結束，歌利亞快速再生
  const M = B._M(); M.hp = M.maxhp * .5; c1.state = 'rest'; c1.mons = []; c1.hp = c2.hp = 1; tickAll(40);
  t('沒人在打：結束這一場、快速回血', !B._state().fight && M.hp > M.maxhp * .6, `${Math.round(M.hp / M.maxhp * 100)}% fight=${!!B._state().fight} c1=${c1.loc.zone} c2=${c2.loc.zone}`); }
{ // 倒下：被抬回地面，歌利亞從他身上拿掉
  into(c1, 17, 'hall'); c1.hunt = true; c1.loc = { f: 17, zone: 'hall' }; tickAll(1);
  const M = B._M(); c1.hp = 1; R = 0.9; A.hitPlayer(c1, M, E.stats(c1), { n: '測試', verb: '打下來', k: 50, st: {} });
  t('在大廳倒下：回地面、身上沒有歌利亞', c1.loc.town && !c1.mons.includes(M), last(c1, 2)); }
{ // 存檔、重開
  const dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'pboss_'));
  into(c1, 17, 'hall'); c1.hunt = true; c1.hp = E.stats(c1).maxhp; tickAll(1);
  const M = B._M(); M.hp = M.maxhp * .4; R = 0.5; A.strike(c1, E.stats(c1), M, 3, '測試');
  B.save(dir); const hpSaved = B._state().hp;
  const S0 = JSON.parse(fs.readFileSync(dir + '/boss.state', 'utf8'));
  t('boss.state：HP 和這一場的傷害都存下來', Math.abs(S0.hp - hpSaved) < 1 && S0.fight && Object.keys(S0.fight.dmg).length > 0);
  // 模擬重開：角色存檔裡的歌利亞是複本
  const copy = JSON.parse(JSON.stringify(c1)); B._reset(); B.load(dir); E.migrate(copy);
  t('重開：HP 接得上、存檔裡的複本拿掉', Math.abs(B._state().hp - hpSaved) < 1 && !copy.mons.some((m) => m.ext));
  world.chars[c1.id] = copy; tickAll(1);
  t('重開後回到大廳：重新放進共用的物件', copy.mons[0] === B._M());
  world.chars[c1.id] = c1; copy.loc = { town: true }; }
{ // 打倒：結算
  into(c1, 17, 'hall'); c1.hunt = true; into(c2, 17, 'hall'); c2.hunt = true; c1.hp = E.stats(c1).maxhp; c2.hp = E.stats(c2).maxhp;
  c1.party.mem = c1.party.mem.length ? c1.party.mem : [P.mkAlly(P.roster(c1)[0])]; for (const a of c1.party.mem) { a.ko = false; a.hp = a.s.maxhp; }
  tickAll(1); const M = B._M();
  R = 0.5; for (let i = 0; i < 5; i++) A.strike(c2, E.stats(c2), M, 3, '測試');
  for (let i = 0; i < 2; i++) P.strike(c1, c1.party.mem[0], M, 3, '測試', {});
  M.hp = 5; EV.length = 0; const exc0 = c1.exc, exc2 = c2.exc;
  A.strike(c1, E.stats(c1), M, 5, '最後一擊');
  const S = B._state();
  t('打倒歌利亞：全伺服器狀態變成死亡、兩人身上都拿掉', !S.alive && !c1.mons.includes(M) && !c2.mons.includes(M));
  t('結算：最後一擊和參加的人都有偉業，最後一擊比較多', c1.exc > exc0 && c2.exc > exc2 && c1.party.res && c1.party.res.lastMe && c1.party.res.exc > G1().exc.join, `${c1.exc - exc0} / ${c2.exc - exc2}`);
  t('結算：歌利亞的素材進背包', (c1.bag['歌利亞的魔石碎片'] || 0) >= 1 && (c1.bag['歌利亞的牙'] || 0) >= 1 && (c2.bag['歌利亞的魔石碎片'] || 0) >= 1);
  t('結算彈窗資料：排行、最後一擊', c1.party.res.board.length >= 2 && c1.party.res.board.some((b) => b.mine) && c2.party.res && !c2.party.res.lastMe);
  t('partyEvent boss：玩家（id null）和隊友都有', EV.some((e) => e.type === 'boss' && e.id == null) && EV.some((e) => e.type === 'boss' && e.id === c1.party.mem[0].id));
  t('重生倒數約 14 個世界日', Math.abs(S.respawnAt - T - 14 * 1800) < 2 && H.api.boss.info(17).respawnDay > 0);
  t('打倒後可以去 B18', E.goDungeon(c1, 18, 'rivira') === null);
  E.command(c1, { a: 'p_resok' }); t('看過結算就清掉', c1.party.res === null);
  t('killByNpc：已經死了回 false', H.api.boss.killByNpc(17, '洛基眷族') === false);
  T = S.respawnAt + 1; tickAll(1);
  t('時間到：歌利亞重生', H.api.boss.alive(17) === true);
  t('剛重生 4 天內，NPC 遠征打不倒牠（給玩家的窗口）', H.api.boss.killByNpc(17, '洛基眷族') === false);
  T += 4 * 1800 + 10; c1.loc = { town: true }; c2.loc = { town: true }; c1.mons = []; c2.mons = [];
  R = 0.1; t('窗口過後：40% 機率被遠征打倒', H.api.boss.killByNpc(17, '洛基眷族') === true && H.api.boss.info(17).lastKiller === '洛基眷族');
  R = 0.5; }
function G1() { return PD.GOLIATH; }

// ---------------- 7. 里維拉 ----------------
{ const c = mk(); world.chars[c.id] = c; c.maxFloor = 18; into(c, 18, 'rivira'); c.hunt = true;
  const v = E.view(c).rv;
  t('里維拉的介面資料', v && v.shop.length >= 4 && v.inn && v.deal && v.rumors.length >= 1);
  t('藥水 ×3.5', v.shop.find((x) => x.k === 'pot').price === Math.round(D.POTION.cost * 3.5));
  const m0 = c.money, p0 = c.potions + (c.potStash || 0); E.command(c, { a: "rv_buy", k: "pot" });
  t('買藥', c.potions + (c.potStash || 0) === p0 + 1 && m0 - c.money === v.shop[0].price);
  c.stones = 1000; c.stoneN = 10; c.bag = { '熊獸的毛皮': 2 }; const m1 = c.money; E.command(c, { a: 'rv_sell' });
  const gv = Math.round(1000 * (1 + E.stats(c).val));
  t('收購 ×0.6（魔石和素材）', c.stones === 0 && !Object.keys(c.bag).length && c.money - m1 < gv && c.money - m1 > gv * .5, `${c.money - m1}`);
  c.bag = { '歌利亞的牙': 1, '熊獸的毛皮': 1 }; E.command(c, { a: 'rv_sell' });
  t('里維拉不收歌利亞的戰利品（留著打造）', c.bag['歌利亞的牙'] === 1 && !c.bag['熊獸的毛皮'], JSON.stringify(c.bag));
  c.hp = 1; const m2 = c.money; E.command(c, { a: 'rv_inn' }); t('旅店：付錢回滿', c.hp === E.stats(c).maxhp && c.money < m2);
  t('不用住的時候不收錢', E.command(c, { a: 'rv_inn' }) !== null);
  const d = E.view(c).rv.deal; c.bag[d.m] = d.n; const m3 = c.money; E.command(c, { a: 'rv_deal' });
  t('布告欄的委託：×2 收購', c.money > m3 && !c.bag[d.m]);
  t('一天只能做一次', (c.bag[d.m] = d.n, E.command(c, { a: 'rv_deal' }) !== null));
  for (let i = 0; i < 20; i++) tickAll(1);
  t('里維拉沒有怪物', c.mons.length === 0);
  c.loc = { f: 18, zone: 'forest' }; t('不在里維拉不能用設施', E.command(c, { a: 'rv_buy', k: 'pot' }) !== null);
  delete world.chars[c.id]; }

// ---------------- 8. 引擎：沒有隊友時跟以前一樣 ----------------
{ const c = mk('dagger', 1); into(c, 3, 'main');
  t('沒有隊友：出怪上限、間隔、HP 倍率都是 1', P.capAdd(c) === 0 && P.rateK(c) === 1 && P.hpK(c) === 1 && P.gainK(c, 'end') === 1);
  c.hunt = true; for (let i = 0; i < 400; i++) E.tickChar(c, Date.now());
  t('單人照常狩獵', c.sess.kills > 0, `打倒 ${c.sess.kills}`); }

console.log(`\n${ok} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
