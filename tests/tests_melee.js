'use strict';
// Y5 大亂戰：找眷族、預告、報名、上場（對手的等級上限）、守住那一路、整場打完的名次、報酬、偉業、受傷、sim 不辦
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_melee_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world'), ML = require(ROOT + '/melee'), SQ = require(ROOT + '/squad');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('ml', 'ml', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = 2; c.maxFloor = 12; world.chars.ml = c;
const o2 = E.newChar('ml2', 'ml2', 'sword'); o2.online = true; o2.lastSeen = Date.now(); o2.loc = { town: true }; world.chars.ml2 = o2;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api();
const g = 'hestia'; c.wd.god = g;
for (const n of W.npcs) if (n.fam === g) n.fam = 'miach';
const fam = W.npcs.filter((n) => n.fam !== g && n.st !== 'dead' && n.fam !== 'miach').slice(0, 6);
fam.forEach((n, i) => { n.fam = g; n.lv = i < 2 ? 3 : 2; n.st = 'town'; n.trap = 0; n.role = i % 3 === 2 ? 'heal' : 'front'; });

// 1. 找眷族
{ let ok = true, sizes = new Set(); for (let i = 0; i < 30; i++) { const L = ML.pickFams(); if (!L || !L.includes(g) || new Set(L).size !== L.length || L.includes('thanatos') || L.some((k) => WM._ml.massUnits(k).length < 3)) ok = false; if (L) sizes.add(L.length); }
  t('玩家的眷族在名單上、三到四家、不重複、人數夠', ok);
  t('有時三家有時四家', sizes.has(3) && sizes.has(4), [...sizes]); }
// 2. 預告
c.wd.inbox = []; const n0 = W.news.length;
const Ev = ML.announce();
t('預告：上新聞', W.news.slice(n0).some((x) => JSON.stringify(x).includes('【大亂戰】')));
t('預告：家人收到信', c.wd.inbox.some((i) => i.s.includes('【大亂戰】')));
t('預告階段不能上場', typeof ML.go(c) === 'string');
// 3. 報名（不在名單上的人不行）
o2.wd.god = Object.keys(require(ROOT + '/worlddata').FAMS).find((k) => k !== 'thanatos' && !Ev.fams.includes(k));
o2.wd.rep = {}; for (const k of Ev.fams) o2.wd.rep[k] = -20;
t('不在名單上、也沒有交情：不能報名', /交情/.test(H.first('command', o2, { a: 'ml_sign' }) || ''));
const host = Ev.fams.find((k) => k !== g); o2.wd.rep[host] = 10; o2.loc = { f: 3, zone: 'main' };
t('畫面：可以當客將（交情最好的那家）', H.merge('worldView', o2).melee.cur.host === A.famN(host));
t('客將報名', H.first('command', o2, { a: 'ml_sign' }) === null && Ev.guest[o2.id] === host && o2.log.some((l) => (l.s || '').includes('客將')));
t('地面的公告：有大亂戰、可以報名', (() => { const L = ML.light(c); return L && L.st === 'ann' && L.can && !L.sign && L.n === Ev.fams.length; })());
t('預告信寫了在哪裡報名', c.wd.inbox.some((i) => i.s.includes('地面的公告')));
t('報名', H.first('command', c, { a: 'ml_sign' }) === null && Ev.sign[c.id]);
t('地面的公告：已報名', ML.light(c).sign);
t('畫面：預告、參戰眷族、已報名', (() => { const v = H.merge('worldView', c).melee; return v.cur.st === 'ann' && v.cur.sign && v.cur.fams.length === Ev.fams.length && v.cur.fams.some((f) => f.me); })());
// 4. 集合（使用者 12-08：時間內要回到地面，人集齊了才由指揮官帶隊去打）
W.sec = Ev.at + 1; H.run('worldHour');
t('預告結束：開始集合（還沒開打）', Ev.st === 'gather' && Ev.plan && Object.keys(Ev.plan).length === Ev.fams.length, Ev.st);
t('人在地面：自動報到、還沒進場', Ev.ready[c.id] && !WM._ml.wx(c).arena && c.log.some((l) => /集合地點/.test(l.s || '')));
t('客將還在地下城：收到「回地面報到」', o2.log.some((l) => /集合了！/.test(l.s || '')) && !Ev.ready[o2.id]);
t('畫面：集合中、到了 1/2 人', (() => { const v = H.merge('worldView', c).melee.cur; return v.st === 'gather' && v.ready && v.readyN === 1 && v.signN === 2; })());
t('地面公告：你已報到', ML.light(c).ready && ML.light(c).st === 'gather');
t('集合中不能取消（已報到）', typeof H.first('command', c, { a: 'ml_sign' }) === 'string' && Ev.sign[c.id]);
// 客將也回到地面 → 人齊了 → 指揮官帶隊出發，兩個人一起進場
o2.loc = { town: true }; o2.trip = null; H.run('town', o2);
t('人齊了：出發', Ev.st === 'on');
const ar = WM._ml.wx(c).arena;
t('一起上場（鬥技場、戰爭遊戲的規則）', ar && ar.mode === 'war' && ar.ml === Ev.id && Ev.pcs[c.id] && Ev.pcs[c.id].st === 'in', ar);
t('指揮官帶隊', c.log.some((l) => /跟我走/.test(l.s || '')));
t('對手 1–4 個、都是別的眷族', ar.list.length >= 1 && ar.list.length <= 4 && ar.list.every((e) => e.fam !== g && Ev.fams.includes(e.fam)), ar.list);
t('帶頭的最多高兩級、其他最多高一級', ar.list[ar.list.length - 1].lv <= c.lv + 2 && ar.list.slice(0, -1).every((e) => e.lv <= c.lv + 1), ar.list.map((e) => e.lv));
t('帶頭的排在最後（團長）', ar.list[ar.list.length - 1].cap && ar.list.slice(0, -1).every((e) => !e.cap));
t('不能上第二次', typeof ML.go(c) === 'string');
t('出發後不能再報名', typeof H.first('command', o2, { a: 'ml_sign' }) === 'string');
// 5. 守住那一路
const beatIds = ar.list.map((e) => e.id);
WM._pvp.arenaEnd(c, true);
t('守住了：留在陣裡、打倒的人記下', Ev.pcs[c.id].st === 'won' && beatIds.every((id) => Ev.beat.includes(id)));
{ const a2 = WM._ml.wx(o2).arena; t('客將上場：對手不是助陣的那一家', a2 && a2.ml === Ev.id && Ev.pcs[o2.id].k === host && Ev.pcs[o2.id].guest === 1 && a2.list.every((e) => e.fam !== host), a2 && a2.list.map((e) => e.fam)); }
WM._pvp.arenaEnd(o2, false);
t('客將倒下', Ev.pcs[o2.id].st === 'down');
// 6. 時間到：還有人在鬥技場就等一下
const c3 = E.newChar('ml3', 'ml3', 'bow'); c3.online = true; c3.loc = { town: true }; world.chars.ml3 = c3; c3.wd = c3.wd || {}; // 名單外的人不影響
Ev.pcs.fake = { n: 'x', k: g, lane: 1, st: 'in', beat: 0 };
W.sec = Ev.at + 1; H.run('worldHour');
t('還有人在打：多等一小時', ML.S().cur === Ev && Ev.wait === 1);
delete Ev.pcs.fake;
// 7. 結算
const mo2 = o2.money, r2 = o2.wd.rep[host]; o2.wd.inbox = [];
const m0 = c.money, p0 = A.famState(g).pts || 0, e0 = c.exc || 0; c.wd.inbox = [];
const fams = Ev.fams.slice();
W.sec = Ev.at + 1; H.run('worldHour');
const last = ML.S().last;
t('整場打完', !ML.S().cur && last && last.id === Ev.id);
t('名次：每家一個', last.rank.length === fams.length && fams.every((k) => last.rank.includes(k)), last.rank);
t('賞金', c.money > m0, [m0, c.money]);
{ const pl = last.rank.indexOf(g); t('眷族點數照名次', pl === 3 || (A.famState(g).pts || 0) > p0, [pl, p0, A.famState(g).pts]); }
t('戰報寄到', c.wd.inbox.some((i) => i.s.includes('【大亂戰・')));
t('上新聞（名次）', W.news.some((x) => JSON.stringify(x).includes('1. ')));
t('客將：賞金、交情、戰報', o2.money > mo2 && o2.wd.rep[host] > r2 && o2.wd.inbox.some((i) => i.s.includes(A.famN(host))), [o2.money - mo2, o2.wd.rep[host], r2]);
t('偉業最多 +3', (c.exc || 0) - e0 <= 3.01);
t('倒下的家人在養傷', Ev.res.units.filter((u) => u.down && !u.pc).every((u) => { const n = WM._ml.npcById(u.id); return !n || n.st === 'hurt' || n.st === 'dead'; }));
t('下一場排好了', ML.S().next > A.clock().day);
t('畫面：上一場的名次', (() => { const v = H.merge('worldView', c).melee; return v.last && v.last.rank.length === fams.length && v.next != null; })());
const scOk = (S) => S && Array.isArray(S.u) && S.u.length > 0 && S.f.length >= 2 && S.f.every((F) => F.h.length === S.u.length && F.l.length === S.u.length && F.l.every((x) => x >= 0 && x <= 2) && F.a.every(([a, b, k]) => a >= 0 && a < S.u.length && b >= 0 && b < S.u.length && k >= 0 && k <= 2)) && S.f.slice(1).some((F) => F.a.length) && S.f[0].a.length === 0 && S.f[S.f.length - 1].h.some((h) => h === 0);
{ const v = H.merge('worldView', c).melee.last; t('大亂戰重播：每家都在場上', scOk(v.scene) && fams.every((k) => v.scene.u.some((u) => u.s === k)) && fams.every((k) => v.names[k]), v.scene && v.scene.f.length);
  t('大亂戰重播：知道我是哪一家', v.mine === g, v.mine); }
// 8. 戰況：打得久、有來有往（不會一兩回合就結束）
{ const mk = (k, n, lv) => Array.from({ length: n }, (_, i) => ({ id: k + i, n: k + i, lv: lv + (i === 0 ? 1 : 0), role: i % 4 === 3 ? 'heal' : i % 3 === 2 ? 'back' : 'front', cmd: i === 0 }));
  let R = 0; const won = {}, N = 80;
  for (let i = 0; i < N; i++) { const r = SQ.royal({ sides: ['a', 'b', 'c', 'd'].map((k) => ({ k, units: mk(k, 8, 2) })) }); R += r.rounds; won[r.rank[0]] = (won[r.rank[0]] || 0) + 1; }
  t('平均要打 10 回合以上', R / N >= 10, R / N);
  t('實力一樣時誰都可能贏（沒有固定的贏家）', ['a', 'b', 'c', 'd'].every((k) => won[k] > 0 && won[k] < N * .5), won);
  // 排在名單前面的眷族不吃虧（12-08 查到：舊的洗牌和同分挑目標偏向後面兩家，c、d 拿走 77%）
  { const w2 = {}; for (let i = 0; i < 400; i++) { const r = SQ.royal({ sides: ['a', 'b', 'c', 'd'].map((k) => ({ k, units: mk(k, 8, 2) })) }); w2[r.rank[0]] = (w2[r.rank[0]] || 0) + 1; }
    t('四家一樣強：每家都贏 15%–35%', ['a', 'b', 'c', 'd'].every((k) => w2[k] > 60 && w2[k] < 140), w2); } }
// 家人只有兩個也行：眷族裡的冒險者也算人數
{ const keep = fam.slice(0, 2); for (const n of fam.slice(2)) n.fam = 'miach'; for (const n of keep) n.st = 'town';
  t('家人 2＋冒險者 1：會被找', ML.pickFams().includes(g));
  for (const n of keep) n.fam = 'miach'; t('只剩冒險者 1 個：不會被找', !(ML.pickFams() || []).includes(g)); }
// 8b. 集合時間到還沒回來：隊伍照樣出發，沒趕上的人不能上場
{ const E2 = { id: 99, fams: fams.slice(), st: 'ann', at: W.sec, sign: {}, pcs: {}, beat: [], wait: 0 }; ML.S().cur = E2; if (E2.fams.includes(g)) { c.loc = { f: 4, zone: 'main' }; c.wd.ver = 0; H.first('command', c, { a: 'ml_sign' });
    W.sec = E2.at + 1; H.run('worldHour'); t('集合中：人在地下城沒報到', E2.st === 'gather' && !E2.ready[c.id]);
    W.sec = E2.at + 1; H.run('worldHour'); t('時間到：隊伍出發', E2.st === 'on');
    t('沒趕上：不能上場、有通知', !E2.pcs[c.id] && !E2.sign[c.id] && c.log.some((l) => /沒趕上集合/.test(l.s || '')));
    c.loc = { town: true }; H.run('town', c); t('出發後才回來也不會進場', !E2.pcs[c.id] && !WM._ml.wx(c).arena); }
  else t('第二場有找到玩家的眷族', false, E2 && E2.fams);
  ML.S().cur = null; }
// 9. sim 裡不辦
{ process.env.ORARIO_SIM = '1'; ML.S().next = 0; H.run('worldDay', A.clock().day + 50); t('sim 不辦', !ML.S().cur); delete process.env.ORARIO_SIM; }
// 10. 上場即有現場（小隊幀）；守住後留陣觀戰
{ process.env.DATA_DIR = __dirname + '/P_melee_live'; fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
  const world2 = { chars: {} }; const c4 = E.newChar('ml4', 'ml4', 'sword'); c4.online = true; c4.lastSeen = Date.now(); c4.loc = { town: true }; c4.lv = 2; c4.maxFloor = 12; world2.chars.ml4 = c4;
  H.run('worldLoad', process.env.DATA_DIR, world2); WM.ensure();
  const W2 = WM.W; c4.wd.god = 'hestia';
  for (const n of W2.npcs) if (n.fam === 'hestia') n.fam = 'miach';
  W2.npcs.filter((n) => n.fam !== 'hestia' && n.st !== 'dead' && n.fam !== 'miach').slice(0, 6).forEach((n, i) => { n.fam = 'hestia'; n.lv = i < 2 ? 3 : 2; n.st = 'town'; n.trap = 0; n.role = i % 3 === 2 ? 'heal' : 'front'; });
  const Ev2 = ML.announce(); H.first('command', c4, { a: 'ml_sign' }); W2.sec = Ev2.at + 1; H.run('worldHour');
  t('上場即有現場局', Ev2.st === 'on' && Ev2.live && Ev2.live.R && Ev2.pcs[c4.id] && Ev2.pcs[c4.id].st === 'in');
  const fr = ML.liveFrame(c4);
  t('現場幀：三路都有小隊卡', !!(fr && fr.lanes && fr.lanes.length === 3 && fr.lanes.every((L) => L.squads && L.squads.length)));
  t('公告標 live', ML.light(c4).live === true);
  const r0 = Ev2.live.R.r; WM._pvp.arenaEnd(c4, true);
  t('守住後留陣觀戰', WM._wx(c4).mlWatch === Ev2.id && Ev2.live && Ev2.live.phase === 'field');
  for (let i = 0; i < 6; i++) { if (!Ev2.live) break; Ev2.live.nextAt = 0; ML.tickLive(); }
  t('觀戰會推進', !Ev2.live || Ev2.live.R.r > r0 || Ev2.st === 'done');
}
console.log(`melee: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
