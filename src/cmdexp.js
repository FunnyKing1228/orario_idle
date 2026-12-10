'use strict';
// Y2 交給指揮官（使用者 12-08）：「交給指揮官安排」「跟著他走、聽他的安排」「組織大團隊」
// 「交給指揮官判斷這個團隊大概能走到哪，決定要去什麼樓層」
// 遠征頁按「交給指揮官」→ 眷族的指揮官看名單（你、能下去的家人、治療），估這個團隊走得到哪，
// 定目標、補給、後援隊（大團隊），說出理由；你點頭就出發。
// 遠征中：他決定什麼時候往下、在哪一層磨練幾隻、什麼時候圍攻樓層主、什麼時候撤退；抵達目標後帶大家回地面。
// 指揮越高，估得越準（低指揮會太保守或太冒進，性格決定偏哪邊）。每 12 天左右（約現實 6 小時，使用者 12-08）他也會自己召集。
// 遠征本身照 K8／W5 的規則（Lv.3 以後、補給、營地、後援小隊）；這裡不改任何數值。
// 使用者 12-08：Lv.3 以後才能自己找他帶頭；Lv.3 以下只能等他召集（召集的兩天內去找他，跟著他走）。
const H = require('./hooks');
const D = require('./data');
const X = () => require('./world')._api();
const PX = () => require('./world')._pexp;
const CMD = () => require('./command');

// 12-09 使用者：「遠征改成有冷卻，不然錢太好賺」——
// 12-10 澄清：「1 天 CD」＝現實世界連續 24 小時（不是日曆午夜、也不是遊戲世界日）。
//   每現實 24 小時，指揮官主動問一次要不要去（可以拒絕；拒絕或放著不回，隔兩個世界日再問）；
//   另外每現實 24 小時可以自己請指揮官發起一次。除此之外不能自己組團（加入朋友的遠征也算一次）。
let nowMs = () => Date.now();
const CD_MS = 24 * 3600 * 1000;
const rday = () => { const t = new Date(nowMs()); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); };
const onCd = (at) => at != null && nowMs() - at < CD_MS;
const leftMs = (at) => at == null ? 0 : Math.max(0, at + CD_MS - nowMs());
const leftMin = (at) => Math.max(1, Math.round(leftMs(at) / 60000));
function leftTxt(at) {
  const m = leftMin(at);
  return m >= 60 ? `約 ${Math.round(m / 60)} 小時` : `約 ${m} 分鐘`;
}
// 舊存檔：xq = { k: YYYYMMDD, inv, self }（日曆現實日）→ 改成 { invAt, selfAt } 時間戳
function migrateXq(q) {
  if (!q || q.invAt != null || q.selfAt != null) return q;
  if (q.k == null && q.inv == null && q.self == null) return q;
  if (q.k != null) {
    if (q.k === rday()) {
      // 今天用過：把「到午夜剩餘」當成滾動 CD 的剩餘（readyAt = 下一個午夜）
      const t = new Date(nowMs());
      const nextMid = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime();
      const usedAt = nextMid - CD_MS;
      if (q.inv) q.invAt = usedAt;
      if (q.self) q.selfAt = usedAt;
    }
    // 過期的日曆日：當作冷卻已過，不寫 At
  }
  delete q.k; delete q.inv; delete q.self;
  return q;
}
function quota(c) {
  const d = X().wdOf(c);
  if (!d.xq) d.xq = {};
  migrateXq(d.xq);
  return d.xq;
}
const invBusy = (q) => onCd(q.invAt);
const selfBusy = (q) => onCd(q.selfAt);
// 用掉這次：有召集就用召集，沒有就用「自己請」。回 null 或錯誤訊息
function useTurn(c, dry) {
  const d = X().wdOf(c), q = quota(c);
  if (called(c) && !invBusy(q)) { if (!dry) { q.invAt = nowMs(); d.cxCall = null; d.cxNext = null; d.ver++; } return null; }
  if (selfBusy(q)) return `剛才已經請指揮官安排過一次遠征了。${leftTxt(q.selfAt)}後可以再找他，或等他再來問。`;
  if (!dry) { q.selfAt = nowMs(); d.ver++; }
  return null;
}
const CX = { noGap: 2,
  // 戰力→「大概走得到」深度。B1–26 仍照舊；B30+ 經深層壓迫（HP／pack／多段／ATB）後，
  // 舊表（Lv4→38、Lv5→47、Lv6→52）會樂觀過頭、把遠征訂到會全滅／永遠休息的層。
  // 12-10 重校：同 maxAhead／minPush 哲學，只把 B30+ 的 aim 地板下修（例：同戰力舊估 B47→B43）。
  lvDepth: [[1, 8], [2, 16], [3, 26], [4, 34], [5, 43], [6, 48]], errMax: 5, train: 6, gap: 20, call: 12, callKeep: 2, supBase: 15, supPer: 6, flareCmd: 50, cdMs: CD_MS,
  // 12-10 澄清：玩家嫌每次遠征目標只比上次 +1 太龜——不是途中卡一層，是「邀請／出發」訂的 to 每次只深一層。
  // 有空間時至少再深 minPush 層（缺治療略保守用 2）；上限只吃 PEXP.maxAhead，單次不會一路衝到底。
  // 12-10：遠征是練手機會——不再用公會個人等級門檻硬擋目標深度（風險可接受；指揮官仍可口頭提醒）。
  minPush: 3,
  // 不要電梯直達：從上次最深回退 back 層起清。熟路比初探快，但不能快到「跟沒待差不多」（舊 2 隻／10 秒太搶）。
  back: 5, trainKnown: 4, gapKnown: 16 };
// 個人走樓梯的公會門檻（fun.js GATE；遠征訂目標／途中不硬擋，只當指揮官勸告用）
const GATE = [[49, 5], [37, 4], [19, 3], [13, 2]];
const gateMax = (lv) => { let m = D.MAX_FLOOR; for (const [f, need] of GATE) if (lv < need) m = Math.min(m, f - 1); return m; };
const BOLD = { proud: 1, hot: 1, greedy: .6, cunning: .3, friendly: 0, gentle: -.3, serious: -.2, cold: 0, lazy: -.6, timid: -1 };
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
function depthOf(lv) {
  const T = CX.lvDepth; if (lv <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (lv <= T[i][0]) { const [a, fa] = T[i - 1], [b, fb] = T[i]; return fa + (fb - fa) * (lv - a) / (b - a); }
  return T[T.length - 1][1];
}
// 選遠征目標樓層：戰力估得深就往 aim 推（受 hi 卡住）；估到貼近／落後最深時，也不准只訂 mf+1。
function targetOf(mf, aim, hi, heal) {
  if (!(hi > mf)) return mf;
  const room = hi - mf;
  const minP = Math.min(heal ? CX.minPush : Math.min(2, CX.minPush), room);
  const want = Math.max(Math.round(aim), mf + minP);
  return Math.min(hi, Math.max(mf + 1, want));
}
// 出發樓層：上次最深回退 back 層（至少 B1），避免一開局站在最深／電梯直達。
function startOf(mf) { return Math.max(1, (mf || 1) - CX.back); }
// 已知層（f < 出發時最深 from）磨練較少；新深度仍要完整磨練。
function trainNeed(f, from) { return f < (from || 0) ? CX.trainKnown : CX.train; }
function gapNeed(f, from) { return f < (from || 0) ? CX.gapKnown : CX.gap; }

// 指揮官的判斷：回 { err } 或計畫
const called = (c) => { const d = X().wdOf(c); return !!(d.cxCall && d.cxCall >= X().clock().day); };
const low = (c) => (c.lv || 1) < PX().PEXP.minLv;
function judge(c) {
  const A = X(), P = PX(), d = A.wdOf(c), g = d.god;
  if (!g) return { err: '要先加入眷族。' };
  if (low(c) && !called(c)) return { err: `Lv.${P.PEXP.minLv} 以後才能請指揮官帶頭；在那之前，要等他召集。` };
  if (!called(c) && selfBusy(quota(c))) return { err: `剛才已經請指揮官安排過一次遠征了。${leftTxt(quota(c).selfAt)}後可以再找他，或等他再來問。` };
  const cm = CMD().commander(g); if (!cm) return { err: '眷族裡沒有能帶隊的人。' };
  const pool = P.corpsPool(c);
  if (!pool.some((n) => n.id === cm.id)) return { err: `指揮官${cm.n}現在沒辦法帶隊（${cm.st === 'hurt' ? '在養傷' : cm.st === 'exp' ? '在遠征' : '不在城裡'}）。` };
  // 指揮越高能帶越多；仍受眷族後援上限卡住。池已按等級排序＝先帶高手。
  const famCap = P.corpsCap(c), cmd = CMD().cmdOf(cm), cap = CMD().leadCap(cmd, famCap);
  const team = [cm, ...pool.filter((n) => n.id !== cm.id)].slice(0, cap);
  if (team.length < 2) return { err: `${cm.n}看了看名單，搖頭：「人太少了。」` };
  const lvs = team.map((n) => n.lv || 1).sort((a, b) => b - a), top = lvs.slice(0, 6), avg = top.reduce((a, b) => a + b, 0) / top.length;
  const heal = team.filter((n) => n.role === 'heal').length;
  const teamLv = .5 * lvs[0] + .5 * avg + .15 * Math.log2(team.length + 1) + .1 * Math.min(3, heal);
  const realLv = .6 * (c.lv || 1) + .4 * teamLv, real = depthOf(realLv);
  // 指揮越高，誤差越小；偏哪邊看性格（每個人固定）
  const err = CX.errMax * (1 - Math.min(90, cmd) / 90);
  const bold = (BOLD[cm.pers] || 0) * .6 + (hash(cm.id + 'bold') - .5) * .8;
  const est = Math.round(real + bold * err + (A.rnd() - .5) * err);
  const mf = P.expDepth(c), hi = Math.min(D.MAX_FLOOR, mf + P.PEXP.maxAhead);
  if (hi <= mf) return { err: `${cm.n}：「再往下已經是地圖盡頭了。」` };
  // 沒有治療：指揮官會明顯保守，並說出來（仍走 targetOf，不會退化成只 +1）
  let aim = est;
  if (heal === 0) aim = Math.min(aim, Math.max(mf + 1, Math.round(real - Math.max(1, err * .6))));
  const to = targetOf(mf, aim, hi, heal > 0);
  const start = startOf(mf);
  // 補給：照要推進的層數和人數；指揮 50 以上會多帶信號彈（付得起的話）、人多帶乾糧
  let sup = Math.min(P.PEXP.supMax + team.length * P.CORPS.sup, CX.supBase + CX.supPer * (to - start + 1) + Math.ceil(team.length / 2));
  const KIT = require('./world')._kit;
  const kit = [];
  if (team.length >= 8) kit.push('ration');
  if (cmd >= CX.flareCmd) kit.push('flare');
  const costOf = (s, K) => s * P.PEXP.supCost + K.reduce((a, k) => a + KIT.kitCost(k, to), 0);
  const fund = g && A.famState(g) ? Math.floor(A.famState(g).fund || 0) : 0, can = fund + (c.money || 0);
  while (kit.length && costOf(sup, kit) > can) kit.pop();
  while (sup > 10 && costOf(sup, kit) > can) sup -= 5;
  sup = Math.max(10, sup);
  const cost = costOf(sup, kit);
  if (cost > can) return { err: `${cm.n}算了算帳：「這次的補給要 ₣${A.fmt(cost)}，眷族現在付不出來。」` };
  // 他說的話（個人公會門檻只勸告，不擋遠征練手）
  const lvTxt = lvs[0] === lvs[lvs.length - 1] ? `清一色 Lv.${lvs[0]}` : `主力 Lv.${Math.round(avg)}、最高 Lv.${lvs[0]}`;
  const read = to - Math.round(real), mood = heal === 0 ? '「名單上沒有治療。這次不能推太深，靠換班硬撐。」' : read >= 2 ? '「這次一次多推幾層。」' : read <= -2 ? '「保險起見，這次不要太深。」' : '「差不多就是這樣。」';
  const route = start < mf
    ? `「不直達最深——從 B${start} 起清熟路（比初探快一點，仍要過層），再一層層推到 B${to}。」`
    : `「從 B${start} 往下推，目標 B${to}。」`;
  const guildCap = gateMax(c.lv || 1);
  const pace = aim > hi || to < Math.round(aim) ? `「不過補給節奏這次只訂到 B${hi}。」` : '';
  const risk = to > guildCap ? `「一個人的話公會卡在 B${guildCap}，遠征練手我還是帶過——危險自己掂量。」` : '';
  const lim = cap < famCap
    ? `「以我現在的指揮，穩妥能帶 ${cap} 人——眷族還能再塞，但我顧不過來。」`
    : `「這次帶 ${cap} 人（指揮夠，照眷族上限裝滿）。」`;
  const why = `${cm.n}（指揮 ${cmd}・能帶 ${cap}）攤開名單：後援 ${team.length} 人，${lvTxt}，治療 ${heal} 人，加上 Lv.${c.lv || 1} 的你。${lim}「這個隊伍，大概走得到 B${Math.max(mf + 1, Math.round(aim))}。」${route}${pace}${risk}${mood}`;
  return { via: called(c) ? 'inv' : 'self', low: low(c) ? 1 : 0, cm: cm.id, cmN: cm.n, cmd, cap, famCap, to, start, sup, kit, cost, ids: team.map((n) => n.id), n: team.length, heal, why, mf, day: A.clock().day };
}

function ask(c) {
  const A = X(), d = A.wdOf(c);
  if (!c.loc || !c.loc.town || c.trip) return '要在地面才能找指揮官商量。';
  if (d.pexp) return '已經有一支遠征了。';
  const J = judge(c); if (J.err) return J.err;
  d.cxPlan = J; d.ver++;
  H.api.log(c, 'sys', `【遠征】${J.why}從 B${J.start} 清到目標 B${J.to}，補給 ${J.sup} 份${J.kit.length ? `，帶${J.kit.map((k) => require('./world')._kit.PEXP_KIT[k].n).join('、')}` : ''}（₣${A.fmt(J.cost)}）。`);
  return null;
}
function go(c) {
  const A = X(), d = A.wdOf(c), J = d.cxPlan;
  if (!J) return '先找指揮官商量。';
  if (J.day !== A.clock().day) { d.cxPlan = null; d.ver++; return '那是昨天的計畫了，再問一次。'; }
  if (J.low && !called(c)) { d.cxPlan = null; d.ver++; return '召集已經結束了。'; }
  { const e = useTurn(c, true); if (e) { d.cxPlan = null; d.ver++; return e; } }
  const e = PX().pexpStart(c, J.to, J.sup, J.ids.length, J.kit, J.ids, !!J.low); if (e) return e;
  useTurn(c);
  const x = PX().pexpOf(c); x.cmd = { id: J.cm, n: J.cmN, fk: {}, t: 0 };
  d.cxPlan = null;
  // 不電梯直達最深：從上次最深回退後的 start 進場，再一層層清上去（x.from＝出發時最深，lead 用來分辨熟路）
  const start = J.start != null ? J.start : startOf(J.mf);
  H.api.log(c, 'feat', `【遠征】${J.cmN}：「出發。跟緊我。」——全隊先往 B${start}，熟路仍要清過，再推到 B${J.to}。`);
  const E = require('./engine'), f = Math.min(c.maxFloor || 1, start), z = huntZone(f);
  let er = E.goDungeon(c, f, z);
  if (er && f > D.BOSS_FLOOR && !require('./boss').passable()) {
    H.api.log(c, 'danger', `【遠征】${J.cmN}：「歌利亞還在嘆息大廳擋路——不打倒牠誰都過不去。全員，先去大廳！」`);
    er = E.goDungeon(c, D.BOSS_FLOOR, 'hall');
  }
  if (er) H.api.log(c, 'sys', `【遠征】${J.cmN}：「……先等等。」（${er}）`);
  else if (!c.trip && !(c.loc && c.loc.f)) H.api.log(c, 'sys', `【遠征】${J.cmN}：「……先等等。」（沒走出巴別塔）`);
  A.W.ver++; d.ver++; return null;
}
// 拒絕指揮官的邀請：隔兩個世界日再問
function decline(c) {
  const A = X(), d = A.wdOf(c);
  if (!called(c)) return '指揮官現在沒有在問。';
  const cm = CMD().commander(d.god), day = A.clock().day;
  d.cxCall = null; d.cxPlan = null; d.cxNext = day + CX.noGap; d.ver++;
  H.api.log(c, 'sys', `【遠征】你跟${cm ? cm.n : '指揮官'}說這次先不去。${cm ? `${cm.n}點點頭：「好。過兩天我再問你。」` : ''}`);
  return null;
}
function cancel(c) {
  const A = X(), d = A.wdOf(c);
  if (!d.cxPlan) return null;
  const cmN = d.cxPlan.cmN || '指揮官';
  d.cxPlan = null; d.ver++;
  H.api.log(c, 'sys', `【遠征】你把${cmN}的計畫先擱下來了。`);
  return null;
}

// 往下一層要去能刷怪的區：B18 areas[0] 是里維拉（safe／noSpawn），若走進那裡就再也沒有 kill 觸發 lead，遠征會只多走一層就停死。
function huntZone(f) {
  const areas = D.FLOORS[f] && D.FLOORS[f].areas; if (!areas || !areas.length) return 'main';
  const a = areas.find((x) => !(D.TRAITS[x.t || ''] || {}).noSpawn) || areas[0];
  return a.k;
}
function pushDown(c, E, say, n, why) {
  say(why);
  E.goDungeon(c, n, huntZone(n));
}

// 遠征中：每打倒一隻怪看一次（戰鬥中不動）
// 樓層主戰走 boss.js／raidboss.defeat，不發 kill；巢穴又 noSpawn——打完若不主動下令就永遠卡在房間裡。
// 安全層／空巢同理：沒有 kill 就不會再進 lead，所以抵達後也要主動接一次。
function lead(c) {
  const P = PX(), x = P.pexpOf(c); if (!x || !x.cmd || !c.loc || c.loc.town || c.trip || !c.loc.f) return;
  if ((c.mons || []).length) return;
  const A = X(), sec = A.W.sec || 0;
  const f = c.loc.f, say = (s) => { H.api.log(c, 'ev', `【${x.cmd.n}】${s}`); x.cmd.t = sec; };
  const E = require('./engine'), hp = E.stats(c).maxhp;
  const LD = D.LORDS[f];
  const inBossNest = (LD && c.loc.zone === LD.zone) || (f === D.BOSS_FLOOR && c.loc.zone === 'hall');
  const nestClear = inBossNest && (LD
    ? (LD.shared ? require('./boss').passable(f) : !!(c.lords && c.lords[f]))
    : require('./boss').passable());
  const az = D.areaOf(f, c.loc.zone) || {};
  const canDown = f < c.maxFloor && f < x.to;
  const known = f < (x.from || 0); // 出發時已到過的深度以下＝熟路，加速清圖
  // 不能磨練卻還能往下：樓層主巢打通、或里維拉／營地這種 noSpawn——立刻推進（不吃 gap；否則沒有 kill 永遠卡死）
  // 巢裡王還在：不能跳過，等討伐（defeat → bossDown 再進 lead）
  if (canDown && az.noSpawn && (!inBossNest || nestClear)) {
    const n = f + 1;
    const why = nestClear
      ? (n >= (x.to || n) ? `「路通了。下一層就是 B${n}——最後一段。」` : `「路通了。往 B${n}。」`)
      : (n >= (x.to || n) ? `「這裡沒怪可練。下一層就是 B${n}——最後一段。」` : `「這裡沒怪可練。往 B${n}。」`);
    pushDown(c, E, say, n, why);
    return;
  }
  if (sec - (x.cmd.t || 0) < gapNeed(f, x.from)) return;
  x.cmd.fk[f] = (x.cmd.fk[f] || 0) + 1;
  // 撤退：補給見底、你也撐不住
  if (x.sup < 1 && (c.potions || 0) <= 0 && c.hp < hp * .4) { say('「撤退！營地留著，下次再來。」'); E.toTown(c); return; }
  // 深層的樓層主擋路：全隊圍上去（全城 raid：看 passable）
  const lordBlock = LD && f === c.maxFloor && c.lordHint && c.lordHint[f] && c.loc.zone !== LD.zone
    && (LD.shared ? !require('./boss').passable(f) : !(c.lords && c.lords[f]));
  if (lordBlock) { say(`「${D.MON[LD.k].n}就在前面。前衛擋住牠，其他人跟我上！」`); E.goDungeon(c, f, LD.zone); return; }
  // B17 的歌利亞擋在嘆息大廳：全隊進大廳討伐（使用者 12-08：樓層主擋在路上，打完才能下去）
  if (f === D.BOSS_FLOOR && f === c.maxFloor && c.lordHint && c.lordHint[f] && !require('./boss').passable() && c.loc.zone !== 'hall') { say('「歌利亞擋在大廳裡。不打倒牠，誰都過不去——全員，進大廳！」'); E.goDungeon(c, f, 'hall'); return; }
  // 往下：磨練夠了（熟路較少隻）且樓梯已開 → 只推進一層，不跳層
  if (canDown && x.cmd.fk[f] >= trainNeed(f, x.from)) {
    const n = f + 1;
    const why = n >= (x.to || n) ? `「下一層就是 B${n}。最後一段了。」`
      : known ? `「熟路，往 B${n}。」` : `「這一層夠了。往 B${n}。」`;
    pushDown(c, E, say, n, why);
  }
}
H.on('kill', (c) => { try { lead(c); } catch (e) { /* 遠征結束的瞬間 */ } });
// 全城樓層主倒下：開路後讓遠征隊接續（defeat 不發 kill；順便讓 pexpKill 認目標是否已到）
H.on('bossDown', (f) => {
  try {
    const A = X(), P = PX(), fl = Number(f);
    for (const c of A.chars()) {
      if (!c.loc || c.loc.town || c.loc.f !== fl) continue;
      try { P.pexpKill(c); } catch (e) { /* */ }
      try { lead(c); } catch (e) { /* */ }
    }
  } catch (e) { /* */ }
});
// 抵達／停在 noSpawn：沒有 kill 觸發，要主動再下一次令（救「只多走一層就停在里維拉」）；有刷怪的區仍只靠 kill，避免進門灌 fk）
function leadIfNoSpawn(c) {
  try {
    if (!c.loc || c.loc.town || !c.loc.f || c.trip) return;
    const az = D.areaOf(c.loc.f, c.loc.zone);
    if (!az || !az.noSpawn) return;
    lead(c);
  } catch (e) { /* */ }
}
H.on('enterFloor', (c) => { leadIfNoSpawn(c); });
H.on('dungeonTick', (c) => { leadIfNoSpawn(c); });
// 抵達目標：指揮官帶大家回去
H.on('pexpDone', (L, x, all) => {
  if (!x.cmd) return;
  for (const o of all) { H.api.log(o, 'feat', `【${x.cmd.n}】「到了。今天就到這裡——全員，回家。」`); if (!o.loc.town && !o.trip) require('./engine').toTown(o); }
});

// 指揮官主動來問：每現實 24 小時一次；拒絕（或兩天沒回）就隔兩個世界日再問；邀請冷卻中就等
H.on('worldDay', (day) => {
  const A = X();
  for (const c of A.chars()) {
    const d = A.wdOf(c), g = d.god; if (!g || d.pexp) continue;
    if (d.cxCall && day > d.cxCall) { d.cxCall = null; d.cxPlan = null; d.cxNext = day + CX.noGap; d.ver++; } // 放著沒回＝這次不去
    if (d.cxCall) continue;
    const q = quota(c);
    if (invBusy(q) || (d.cxNext != null && day < d.cxNext)) continue;
    const cm = CMD().commander(g); if (!cm) continue;
    d.cxCall = day + CX.callKeep; d.ver++;
    A.inbox(c, low(c) ? `【遠征】${cm.n}：「這次的遠征，你也來。跟緊我就好——兩天內回到地面來找我。」` : `【遠征】${cm.n}：「我在整理遠征的名單，你要一起去嗎？回到地面來找我——要去哪裡，我來判斷。」`, 'sys ev');
  }
});

function view(c) {
  const A = X(), d = A.wdOf(c), g = d.god; if (!g) return null;
  const cm = CMD().commander(g), x = PX().pexpOf(c), day = A.clock().day;
  const q = quota(c), inv = invBusy(q) ? 1 : 0, self = selfBusy(q) ? 1 : 0;
  const waitMs = Math.max(leftMs(q.invAt), leftMs(q.selfAt));
  const cmdV = cm ? CMD().cmdOf(cm) : 0, famCap = PX().corpsCap(c), leadN = cm ? CMD().leadCap(cmdV, famCap) : 0;
  const o = { cm: cm ? `${cm.n}（指揮 ${cmdV}・能帶 ${leadN}）` : null, call: !!(d.cxCall && d.cxCall >= day), low: low(c) ? 1 : 0, minLv: PX().PEXP.minLv,
    leadN, famCap, reset: waitMs > 0 ? Math.max(1, Math.round(waitMs / 60000)) : 0, inv, self, next: !inv && d.cxNext != null && d.cxNext > day ? d.cxNext - day : 0 };
  const J = d.cxPlan; if (J && J.day === day) o.plan = { to: J.to, start: J.start, sup: J.sup, n: J.n, heal: J.heal, cost: J.cost, why: J.why, kit: J.kit.map((k) => require('./world')._kit.PEXP_KIT[k].n), cap: J.cap, famCap: J.famCap };
  if (x && x.cmd) o.on = { n: x.cmd.n };
  return o;
}
H.on('command', (c, m) => (m.a === 'cx_ask' ? ask(c) : m.a === 'cx_go' ? go(c) : m.a === 'cx_no' ? cancel(c) : m.a === 'cx_decline' ? decline(c) : undefined));

module.exports = { quota, useTurn, decline, setNow: (f) => { nowMs = f; }, CX, CD_MS, judge, ask, go, lead, huntZone, view, depthOf, gateMax, targetOf, startOf, trainNeed, gapNeed, onCd, migrateXq };
