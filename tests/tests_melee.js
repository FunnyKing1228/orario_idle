'use strict';
// Y5 大亂戰：紅藍分邊、只打對面、贏方祝福石、預告／報名／結算、sim 不辦
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_melee_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), ML = require(ROOT + '/src/melee'), SQ = require(ROOT + '/src/squad');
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

// 1. 找眷族（全城夠格的都進——盛大）＋報名代表
{ let ok = true, sizes = new Set(); for (let i = 0; i < 20; i++) {
    const L = ML.pickFams();
    if (!L || !L.includes(g) || new Set(L).size !== L.length || L.includes('thanatos') || L.length < 4) ok = false;
    if (L) sizes.add(L.length);
  }
  t('玩家的眷族在名單上、全城受邀、不重複、至少四家', ok, [...sizes]);
  t('每次都是同一批夠格眷族（不再抽 4～6）', sizes.size === 1 && [...sizes][0] >= 4, [...sizes]);
  { const reps = ML.pickNpcReps('loki', () => .2); const pool = WM._ml.massUnits('loki');
    t('NPC 代表有上限、少於全家', reps.length >= 1 && reps.length <= ML.ML.perFam && reps.length < pool.length, { n: reps.length, pool: pool.length, per: ML.ML.perFam });
    t('高階優先進代表（Loki 有 Lv.6）', reps.some((u) => (u.lv || 1) >= 6) || !pool.some((u) => (u.lv || 1) >= 6), reps.map((u) => u.lv)); } }
// 1b. 分邊
{ for (let i = 0; i < 20; i++) {
    const L = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 4 + (i % 3));
    const { red, blue } = ML.splitTeams(L, () => Math.random());
    t('分邊：兩邊都有人、合起來是全部', red.length && blue.length && red.length + blue.length === L.length && [...red, ...blue].sort().join() === L.slice().sort().join(), { red, blue, L });
  } }
// 2. 預告
c.wd.inbox = []; const n0 = W.news[W.news.length - 1];
const Ev = ML.announce();
t('預告：上新聞（紅藍）', W.news.slice(W.news.indexOf(n0) + 1).some((x) => JSON.stringify(x).includes('紅方') && JSON.stringify(x).includes('藍方')));
t('預告：家人收到信（陣營＋祝福石）', c.wd.inbox.some((i) => /紅方|藍方/.test(i.s) && i.s.includes('祝福石')));
t('預告：紅藍分邊寫進場次', Ev.red && Ev.blue && Ev.red.length && Ev.blue.length && Ev.red.length + Ev.blue.length === Ev.fams.length);
t('預告階段不能上場', typeof ML.go(c) === 'string');
// 3. 報名（thanatos 不在受邀名單 → 客將路徑）
t('預告就抽好各家 NPC 代表', Ev.roster && Object.keys(Ev.roster).length === Ev.fams.length && ML.npcSigned(Ev) >= Ev.fams.length);
t('戰場只用報名代表、不是全家', Ev.fams.every((k) => (Ev.roster[k] || []).length <= Math.min(ML.ML.perFam, Math.max(1, WM._ml.massUnits(k).length))));
t('高階進池（有 Loki／Freya 時含 Lv.6）', (() => { const hi = Ev.fams.reduce((a, k) => a + (Ev.roster[k] || []).filter((u) => (u.lv || 1) >= 6).length, 0); const can = ['loki', 'freya'].some((k) => Ev.fams.includes(k) && WM._ml.massUnits(k).some((u) => (u.lv || 1) >= 6)); return !can || hi >= 1; })());
o2.wd.god = 'thanatos';
o2.wd.rep = {}; for (const k of Ev.fams) o2.wd.rep[k] = -20;
t('不在名單上、也沒有交情：不能報名', /交情/.test(H.first('command', o2, { a: 'ml_sign' }) || ''));
const host = Ev.fams.find((k) => k !== g); o2.wd.rep[host] = 10; o2.loc = { f: 3, zone: 'main' };
t('畫面：可以當客將（交情最好的那家）', H.merge('worldView', o2).melee.cur.host === A.famN(host));
t('客將報名', H.first('command', o2, { a: 'ml_sign' }) === null && Ev.guest[o2.id] === host && o2.log.some((l) => (l.s || '').includes('客將')));
t('地面的公告：有大亂戰、可以報名', (() => { const L = ML.light(c); return L && L.st === 'ann' && L.can && !L.sign && L.n === Ev.fams.length && L.allN >= L.npcN; })());
t('預告信寫了在哪裡報名', c.wd.inbox.some((i) => i.s.includes('報名告示')));
t('報名', H.first('command', c, { a: 'ml_sign' }) === null && Ev.sign[c.id]);
t('地面的公告：已報名', ML.light(c).sign);
t('畫面：預告、參戰眷族、已報名、紅藍、報名人數', (() => { const v = H.merge('worldView', c).melee; return v.cur.st === 'ann' && v.cur.sign && v.cur.fams.length === Ev.fams.length && v.cur.fams.some((f) => f.me) && v.cur.red && v.cur.blue && v.cur.allN >= v.cur.npcN && v.cur.fams.every((f) => f.cnt >= 0); })());
// 4. 集合
W.sec = Ev.at + 1; H.run('worldHour');
t('預告結束：開始集合（還沒開打）', Ev.st === 'gather' && Ev.plan && Object.keys(Ev.plan).length === Ev.fams.length, Ev.st);
t('人在地面：自動報到、還沒進場', Ev.ready[c.id] && !WM._ml.wx(c).arena && c.log.some((l) => /集合地點/.test(l.s || '')));
t('客將還在地下城：收到「回地面報到」', o2.log.some((l) => /集合了！/.test(l.s || '')) && !Ev.ready[o2.id]);
t('畫面：集合中、到了 1/2 人', (() => { const v = H.merge('worldView', c).melee.cur; return v.st === 'gather' && v.ready && v.readyN === 1 && v.signN === 2; })());
t('地面公告：你已報到', ML.light(c).ready && ML.light(c).st === 'gather');
t('集合中不能取消（已報到）', typeof H.first('command', c, { a: 'ml_sign' }) === 'string' && Ev.sign[c.id]);
o2.loc = { town: true }; o2.trip = null; H.run('town', o2);
t('人齊了：出發', Ev.st === 'on');
const ar = WM._ml.wx(c).arena;
t('一起上場（鬥技場、戰爭遊戲的規則）', ar && ar.mode === 'war' && ar.ml === Ev.id && Ev.pcs[c.id] && Ev.pcs[c.id].st === 'in', ar);
t('指揮官帶隊', c.log.some((l) => /跟我走/.test(l.s || '')));
const myTeam = ML.teamOfFam(g, Ev);
t('對手 1–4 個、都是對面陣營', ar.list.length >= 1 && ar.list.length <= 4 && ar.list.every((e) => ML.teamOfFam(e.fam, Ev) && ML.teamOfFam(e.fam, Ev) !== myTeam), ar.list);
t('帶頭的最多高三級、其他最多高一級', ar.list[ar.list.length - 1].lv <= c.lv + ML.ML.lvUp && ar.list.slice(0, -1).every((e) => e.lv <= c.lv + 1), ar.list.map((e) => e.lv));
t('開打時 plan 只有報名代表', Ev.fams.every((k) => Ev.plan[k].units.every((u) => (Ev.roster[k] || []).some((r) => r.id === u.id))));
t('帶頭的排在最後（團長）', ar.list[ar.list.length - 1].cap && ar.list.slice(0, -1).every((e) => !e.cap));
t('不能上第二次', typeof ML.go(c) === 'string');
t('出發後不能再報名', typeof H.first('command', o2, { a: 'ml_sign' }) === 'string');
// 5. 守住那一路
const beatIds = ar.list.map((e) => e.id);
WM._pvp.arenaEnd(c, true);
t('守住了：留在陣裡、打倒的人記下', Ev.pcs[c.id].st === 'won' && beatIds.every((id) => Ev.beat.includes(id)));
{ const a2 = WM._ml.wx(o2).arena; const ht = ML.teamOfFam(host, Ev);
  t('客將上場：對手不是同色', a2 && a2.ml === Ev.id && Ev.pcs[o2.id].k === host && Ev.pcs[o2.id].guest === 1 && a2.list.every((e) => ML.teamOfFam(e.fam, Ev) !== ht), a2 && a2.list.map((e) => e.fam)); }
WM._pvp.arenaEnd(o2, false);
t('客將倒下', Ev.pcs[o2.id].st === 'down');
// 6. 時間到：還有人在鬥技場就等一下
const c3 = E.newChar('ml3', 'ml3', 'bow'); c3.online = true; c3.loc = { town: true }; world.chars.ml3 = c3; c3.wd = c3.wd || {};
Ev.pcs.fake = { n: 'x', k: g, lane: 1, st: 'in', beat: 0, team: myTeam };
W.sec = Ev.at + 1; H.run('worldHour');
t('還有人在打：多等一小時', ML.S().cur === Ev && Ev.wait === 1);
delete Ev.pcs.fake;
// 7. 結算（祝福石）
const mo2 = o2.money, r2 = o2.wd.rep[host]; o2.wd.inbox = [];
const m0 = c.money, p0 = A.famState(g).pts || 0, e0 = c.exc || 0; c.wd.inbox = [];
c.ws = c.ws || {}; const b0 = c.ws.bless || 0;
o2.ws = o2.ws || {}; const b02 = o2.ws.bless || 0;
const fams = Ev.fams.slice();
W.sec = Ev.at + 1; H.run('worldHour');
const last = ML.S().last;
t('整場打完', !ML.S().cur && last && last.id === Ev.id);
t('名次：每家一個', last.rank.length === fams.length && fams.every((k) => last.rank.includes(k)), last.rank);
t('結算有 winTeam／紅藍', last.winTeam && last.red && last.blue, last);
t('賞金', c.money > m0, [m0, c.money]);
{ const won = last.winTeam === ML.teamOfFam(g, { red: last.red, blue: last.blue });
  t('贏方眷族點數＋、輸方不變', won ? (A.famState(g).pts || 0) > p0 : (A.famState(g).pts || 0) === p0, [won, p0, A.famState(g).pts]);
  t('贏方上場祝福石 +5、輸方不變', won ? (c.ws.bless || 0) === b0 + 5 : (c.ws.bless || 0) === b0, [won, b0, c.ws.bless]);
  const o2Won = last.winTeam === ML.teamOfFam(host, { red: last.red, blue: last.blue });
  t('客將祝福石跟助陣同邊', o2Won ? (o2.ws.bless || 0) === b02 + 5 : (o2.ws.bless || 0) === b02, [o2Won, b02, o2.ws.bless]);
}
t('戰報寄到', c.wd.inbox.some((i) => i.s.includes('【大亂戰・')));
t('上新聞（陣營勝）', W.news.some((x) => /紅方獲勝|藍方獲勝/.test(JSON.stringify(x))));
t('客將：賞金、交情、戰報', o2.money > mo2 && o2.wd.rep[host] > r2 && o2.wd.inbox.some((i) => i.s.includes(A.famN(host))), [o2.money - mo2, o2.wd.rep[host], r2]);
t('偉業最多 +3', (c.exc || 0) - e0 <= 3.01);
t('倒下的家人在養傷', Ev.res.units.filter((u) => u.down && !u.pc).every((u) => { const n = WM._ml.npcById(u.id); return !n || n.st === 'hurt' || n.st === 'dead'; }));
t('下一場排好了', ML.S().next > A.clock().day);
t('落幕設 echo', last.echo === 1, last);
{ const L = ML.S().last, day = A.clock().day, snap = { echo: L.echo, day: L.day, winTeam: L.winTeam, pcs: L.pcs };
  c.loc = { town: true }; c.mlEchoId = 0; c.log = []; H.run('town', c);
  t('上場餘韻', c.mlEchoId === L.id && c.log.some((l) => /古戰場的煙散了|古戰場收兵了|守得漂亮|下次再來/.test(l.s)), c.log.map((l) => l.s).filter((s) => /大亂戰/.test(s)).slice(-2));
  const n = c.log.filter((l) => /古戰場的煙散了|古戰場收兵了|守得漂亮|下次再來/.test(l.s)).length; H.run('town', c);
  t('大亂戰餘韻不重複', c.log.filter((l) => /古戰場的煙散了|古戰場收兵了|守得漂亮|下次再來/.test(l.s)).length === n);
  const c5 = E.newChar('ml5', 'ml5', 'dagger'); c5.online = true; c5.loc = { town: true }; world.chars.ml5 = c5; c5.wd = A.wdOf(c5); c5.wd.god = 'hestia'; c5.log = [];
  H.run('town', c5);
  t('路過餘韻', c5.mlEchoId === L.id && c5.log.some((l) => /廣場上有人在傳/.test(l.s)), c5.log.map((l) => l.s));
  L.day = day - 2; c5.mlEchoId = 0; c5.log = []; H.run('town', c5);
  t('大亂戰過期不唸', !c5.mlEchoId && !c5.log.some((l) => /廣場上有人在傳|古戰場/.test(l.s)));
  Object.assign(L, snap);
}
t('畫面：上一場的名次', (() => { const v = H.merge('worldView', c).melee; return v.last && v.last.rank.length === fams.length && v.next != null; })());
const scOk = (S) => S && Array.isArray(S.u) && S.u.length > 0 && S.f.length >= 2 && S.f.every((F) => F.h.length === S.u.length && F.l.length === S.u.length && F.l.every((x) => x >= 0 && x <= 2) && F.a.every(([a, b, k]) => a >= 0 && a < S.u.length && b >= 0 && b < S.u.length && k >= 0 && k <= 2)) && S.f.slice(1).some((F) => F.a.length) && S.f[0].a.length === 0 && S.f[S.f.length - 1].h.some((h) => h === 0);
{ const v = H.merge('worldView', c).melee.last; t('大亂戰重播：每家都在場上', scOk(v.scene) && fams.every((k) => v.scene.u.some((u) => u.s === k)) && fams.every((k) => v.names[k]), v.scene && v.scene.f.length);
  t('大亂戰重播：知道我是哪一家', v.mine === g, v.mine); }
// 8. 戰況：FFA 仍公平；紅藍只打對面
{ const mk = (k, n, lv) => Array.from({ length: n }, (_, i) => ({ id: k + i, n: k + i, lv: lv + (i === 0 ? 1 : 0), role: i % 4 === 3 ? 'heal' : i % 3 === 2 ? 'back' : 'front', cmd: i === 0 }));
  let R = 0; const won = {}, N = 80;
  for (let i = 0; i < N; i++) { const r = SQ.royal({ sides: ['a', 'b', 'c', 'd'].map((k) => ({ k, units: mk(k, 8, 2) })) }); R += r.rounds; won[r.rank[0]] = (won[r.rank[0]] || 0) + 1; }
  t('平均要打 10 回合以上', R / N >= 10, R / N);
  t('實力一樣時誰都可能贏（沒有固定的贏家）', ['a', 'b', 'c', 'd'].every((k) => won[k] > 0 && won[k] < N * .5), won);
  { const w2 = {}; for (let i = 0; i < 400; i++) { const r = SQ.royal({ sides: ['a', 'b', 'c', 'd'].map((k) => ({ k, units: mk(k, 8, 2) })) }); w2[r.rank[0]] = (w2[r.rank[0]] || 0) + 1; }
    t('四家一樣強：每家都贏 15%–35%', ['a', 'b', 'c', 'd'].every((k) => w2[k] > 60 && w2[k] < 140), w2); }
  // 紅藍：同隊不互打、有 winTeam
  { let bad = 0, ok = 0; for (let i = 0; i < 40; i++) {
      const r = SQ.royal({ sides: [
        { k: 'a', team: 'red', units: mk('a', 6, 2) }, { k: 'b', team: 'red', units: mk('b', 6, 2) },
        { k: 'c', team: 'blue', units: mk('c', 6, 2) }, { k: 'd', team: 'blue', units: mk('d', 6, 2) },
      ] });
      if (r.winTeam !== 'red' && r.winTeam !== 'blue') bad++;
      else ok++;
      // 擊殺紀錄：打死的人必須異隊
      for (const u of r.units) for (const kid of u.kills) {
        const tU = r.units.find((x) => x.id === kid);
        if (tU && tU.team === u.team) bad++;
      }
    }
    t('紅藍戰：有 winTeam、不打同色', bad === 0 && ok === 40, { bad, ok }); }
}
// 小家也能受邀：有人能上場就算；空家才排除
{ const keep = fam.slice(0, 1); for (const n of fam.slice(1)) n.fam = 'miach'; for (const n of keep) n.st = 'town';
  t('家人 1＋冒險者 1：會被找', ML.pickFams().includes(g));
  for (const n of keep) n.fam = 'miach'; t('只剩冒險者 1 個：仍會被找（報名制）', (ML.pickFams() || []).includes(g));
  const bak = A.chars().map((o) => ({ o, god: A.wdOf(o).god }));
  for (const o of A.chars()) if (A.wdOf(o).god === g) A.wdOf(o).god = 'miach';
  for (const n of W.npcs) if (n.fam === g) n.fam = 'miach';
  t('眷族空了：不會被找', !(ML.pickFams() || []).includes(g));
  for (const x of bak) x.o.wd.god = x.god;
  for (const n of fam) { n.fam = g; n.st = 'town'; } }
// 8b. 集合時間到還沒回來
{ const E2 = { id: 99, fams: fams.slice(), red: fams.slice(0, Math.ceil(fams.length / 2)), blue: fams.slice(Math.ceil(fams.length / 2)), st: 'ann', at: W.sec, sign: {}, pcs: {}, beat: [], wait: 0 }; ML.S().cur = E2; if (E2.fams.includes(g)) { c.loc = { f: 4, zone: 'main' }; c.wd.ver = 0; H.first('command', c, { a: 'ml_sign' });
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
  t('現場幀：有 ally／team', !!(fr && fr.sides && fr.sides.some((s) => s.ally) && fr.sides.some((s) => s.team === 'red' || s.team === 'blue')));
  t('公告標 live', ML.light(c4).live === true);
  const r0 = Ev2.live.R.r; WM._pvp.arenaEnd(c4, true);
  t('守住後留陣觀戰', WM._wx(c4).mlWatch === Ev2.id && Ev2.live && Ev2.live.phase === 'field');
  for (let i = 0; i < 6; i++) { if (!Ev2.live) break; Ev2.live.nextAt = 0; ML.tickLive(); }
  t('觀戰會推進', !Ev2.live || Ev2.live.R.r > r0 || Ev2.st === 'done');
}
console.log(`melee: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
