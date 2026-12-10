// 多人連線測試：開一個測試伺服器（8795，DATA_DIR=P_saves2），8 個 ws 用戶端同時掛幾分鐘
// node tests_mp.js [秒數，預設 150]
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = require('path').join(__dirname, '..');
const WS = require(ROOT + '/node_modules/ws');
const DIR = path.join(__dirname, 'P_saves2'), PORT = Number(process.env.ORARIO_MP_TEST_PORT || 8795), DUR = Number(process.argv[2] || 150);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (name, ok, info) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || info === undefined ? '' : '  ' + info}`); };

// ---------------- 存檔：兩個在嘆息大廳的老手（測歌利亞共用）----------------
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
{
  process.env.DATA_DIR = DIR;
  const E = require(ROOT + '/src/engine');
  for (const [k, w] of [['mpg1', 'sword'], ['mpg2', 'spear']]) {
    const c = E.newChar('tok_' + k, k.toUpperCase(), w);
    c.lv = 3; c.maxFloor = 18; for (const s of E.STAT_KEYS) c.st[s] = 900;
    // 歌利亞變強了（2026-12-07）：穿一套 B18 的稀有裝備，像真的 Lv3 一樣挨得住幾拳
    const I = require(ROOT + '/src/items'); for (const sl of ['weapon', 'armor', 'head', 'hands', 'feet', 'shield', 'neck', 'ear', 'ring']) c.eq[sl] = I.makeItem(Math.random, { slot: sl, band: I.bandOf(18), q: 'rare', f: 18, wt: w });
    c.loc = { f: 17, zone: 'hall' }; c.state = 'hunt'; c.hunt = true; c.potions = 50; c.hp = E.stats(c).maxhp;
    fs.writeFileSync(path.join(DIR, 'tok_' + k + '.json'), JSON.stringify({ ...c, online: false }));
  }
}

// ---------------- 伺服器 ----------------
const srvLog = [];
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
srv.stdout.on('data', (d) => srvLog.push(String(d))); srv.stderr.on('data', (d) => srvLog.push('ERR ' + String(d)));

// ---------------- 用戶端 ----------------
function client(tok, name, weapon) {
  const o = { tok, name, v: null, logs: [], chat: [], errs: [], views: 0, open: false };
  o.connect = () => new Promise((res) => {
    const ws = o.ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('open', () => { o.open = true; ws.send(JSON.stringify({ t: 'hello', token: tok })); });
    ws.on('message', (b) => {
      const m = JSON.parse(b);
      if (m.t === 'create') ws.send(JSON.stringify({ t: 'create', name, weapon }));
      else if (m.t === 'err') o.errs.push(m.s);
      else if (m.t === 'chat') o.chat.push(...m.l);
      else if (m.t === 's') { o.v = m.v; if (m.v.wh) o.wh = m.v.wh; o.views++; o.logs.push(...(m.log || []).map((l) => l.s)); res(); }
    });
    ws.on('close', () => { o.open = false; });
  });
  o.cmd = (a, x = {}) => o.ws.send(JSON.stringify({ t: 'cmd', a, ...x }));
  o.say = (s) => o.ws.send(JSON.stringify({ t: 'say', s }));
  o.err = async (a, x) => { const n = o.errs.length; o.cmd(a, x); await sleep(700); return o.errs.slice(n).join('｜'); };
  o.close = () => o.ws.close();
  return o;
}
const sig = (v) => (v && v.mons ? v.mons.map((m) => `${m.n}:${m.hp}/${m.maxhp}`).sort().join(',') : '');
// 同一群怪：只比種類和最大 HP（三個用戶端收到畫面的時間不同，當下血量可能差一刀）
const grp = (v) => (v && v.mons ? v.mons.map((m) => `${m.n}/${m.maxhp}`).sort().join(',') : '');
const findNpc = (x, id, out = []) => { if (x && typeof x === 'object') { if (x.id === id && 'inp' in x) out.push(x); for (const y of Object.values(x)) findNpc(y, id, out); } return out; };

(async () => {
  await sleep(1500);
  const A = client('mpa', '阿亞', 'sword'), B = client('mpb', '貝兒', 'dagger'), C = client('mpc', '小希', 'spear'),
    D = client('mpd', '大地', 'heavy'), Ee = client('mpe', '艾瑪', 'dagger'), Fs = client('mpf', '芙蘭', 'sword'),
    G1 = client('mpg1', 'MPG1', 'sword'), G2 = client('mpg2', 'MPG2', 'spear');
  const all = [A, B, C, D, Ee, Fs, G1, G2];
  await Promise.all(all.map((x) => x.connect()));
  await sleep(1000);
  t('8 個用戶端都拿到自己的畫面', all.every((x) => x.v && x.v.name === x.name), all.map((x) => x.v && x.v.name).join(','));

  await sleep(2500);
  // 歌利亞：兩個不同的人共用同一隻（HP 容許 2% 差：兩邊收到畫面的時間不同，中間可能被砍幾刀）
  const b1 = G1.v.bf, b2 = G2.v.bf;
  t('歌利亞：兩個人看到同一隻（HP 一樣）', b1 && b2 && b1.id === b2.id && Math.abs(b1.hp - b2.hp) <= .02 * (b1.maxhp || b1.max || 150000), JSON.stringify([b1 && b1.hp, b2 && b2.hp, G1.v.loc, G1.v.state, G1.v.hp, G1.logs.slice(-4)]));
  t('歌利亞：傷害排行有兩個人', b1 && b1.board.filter((x) => !x.ally).length >= 2, JSON.stringify(b1 && b1.board));
  // 眷族：A、D 同一個眷族；錢不會互相影響
  A.cmd('w_pick', { fam: 'takemikazuchi' }); D.cmd('w_pick', { fam: 'takemikazuchi' }); B.cmd('w_pick', { fam: 'hestia' });
  await sleep(1200);
  const dm0 = D.v.money, am0 = A.v.money;
  A.cmd('buy', { n: 2 });
  for (let i = 0; i < 25 && !(A.v.money < am0); i++) await sleep(200); // 畫面推送可能被歌利亞／其他指令擠到後面
  t('A 買藥只扣 A 的錢', A.v.money < am0 && D.v.money === dm0, `${am0}->${A.v.money} D ${dm0}->${D.v.money} errs=${A.errs.slice(-3).join('|')}`);
  // A 帶一位 NPC（同眷族），D 的畫面不該顯示成「跟你同行」
  A.cmd('p_roster'); await sleep(900);
  const npc = (A.v.px.roster || [])[0];
  if (npc) A.cmd('p_set', { ids: [npc.id] });
  await sleep(700);

  // 組隊：A 邀 B、C；D 邀 E
  t('邀請不在的人：錯誤', /找不到/.test(await A.err('c_inv', { n: '沒這個人' })));
  A.cmd('c_inv', { n: B.name }); A.cmd('c_inv', { n: C.name }); D.cmd('c_inv', { n: Ee.name });
  await sleep(900);
  t('B 看到邀請', (B.v.px.coInv || []).some((x) => x.from === A.name), JSON.stringify(B.v.px.coInv));
  B.cmd('c_acc', { g: B.v.px.coInv[0].g }); C.cmd('c_acc', { g: C.v.px.coInv[0].g }); Ee.cmd('c_acc', { g: Ee.v.px.coInv[0].g });
  await sleep(1000);
  t('A 的隊伍 3 人、A 是隊長', A.v.px.co && A.v.px.co.mem.length === 3 && A.v.px.co.me, JSON.stringify(A.v.px.co && A.v.px.co.mem.map((x) => x.n)));
  t('D、E 是另一隊', D.v.px.co && Ee.v.px.co && D.v.px.co.id === Ee.v.px.co.id && D.v.px.co.id !== A.v.px.co.id);
  t('芙蘭不在任何隊伍', !Fs.v.px.co);
  t('聊天：加入隊伍的通知', Fs.chat.some((m) => /加入了/.test(m.s)));
  t('隊員不能自己決定去哪裡', /隊長/.test(await B.err('go', { f: 1, zone: 'main' })));
  t('隊員不能切換狩獵', /隊長/.test(await B.err('hunt', { on: false })));
  t('已在隊伍的人不能再被邀請', /已經在/.test(await D.err('c_inv', { n: B.name })));

  // 出發：B、C 跟著 A 一起走（路上的秒數一樣；三個用戶端收到畫面的時間可能跨過一秒，剩餘秒數差 1 以內都算）
  A.cmd('go', { f: 1, zone: 'main' }); D.cmd('go', { f: 1, zone: 'main' }); Fs.cmd('go', { f: 1, zone: 'main' });
  await sleep(900);
  for (let i = 0; i < 20 && !(A.v.trip && B.v.trip && C.v.trip); i++) await sleep(100); // 三個用戶端收到畫面的時間不同
  t('B、C 跟著 A 出發，秒數對齊', B.v.trip && C.v.trip && A.v.trip && [B, C].every((X) => X.v.trip.total === A.v.trip.total && X.v.trip.to === A.v.trip.to && Math.abs(X.v.trip.left - A.v.trip.left) <= 1), JSON.stringify([A.v.trip, B.v.trip, C.v.trip]));
  t('E 跟著 D 出發', !!Ee.v.trip);
  if (npc) {
    D.wh = null; for (let i = 0; i < 16 && !D.wh; i++) await sleep(500);
    const seen = findNpc(D.wh, npc.id);
    t('同眷族的 D 不會看到 A 的 NPC「跟你同行」', seen.length > 0 && seen.every((x) => !x.inp), JSON.stringify(seen.map((x) => [x.inp, x.inpO])));
  }
  // 聊天
  A.say('大家好');
  await sleep(800);
  t('聊天：每個人都收到', all.every((x) => x.chat.some((m) => m.s === '大家好' && m.from === A.name)));

  // 掛機一段時間：同一隊看到的怪一模一樣
  let same = 0, n = 0, diffD = 0, nD = 0, kills0 = null, faintCo = 0;
  const end = Date.now() + DUR * 1000;
  let did2tab = false, didRe = false, didGo = false;
  while (Date.now() < end) {
    await sleep(1500);
    const L = [A, B, C].filter((x) => x.v.loc && x.v.loc.f === 1 && !x.v.trip && x.v.state === 'hunt');
    if (L.length >= 2 && L[0].v.mons.length) { n++; if (L.every((x) => grp(x.v) === grp(L[0].v))) same++; }
    if (D.v.state === 'hunt' && Ee.v.state === 'hunt' && D.v.mons.length) { nD++; if (sig(D.v) === sig(Ee.v)) diffD++; }
    const left = end - Date.now();
    // 兩個分頁開同一個角色
    if (!did2tab && left < DUR * 750) {
      did2tab = true;
      const A2 = client('mpa', A.name, 'sword'); await A2.connect(); await sleep(800);
      t('第二個分頁：同一個角色', A2.v.name === A.name && A2.v.px.co && A2.v.px.co.me);
      A2.cmd('hunt', { on: false }); await sleep(900);
      t('第二個分頁的指令，第一個分頁也看得到', A.v.hunt === false && A2.v.hunt === false);
      A.cmd('hunt', { on: true }); await sleep(900);
      A2.close(); await sleep(1200);
      t('關掉第二個分頁：角色還在線上', A.v.px.co.mem.find((x) => x.me).on && Fs.v && (Fs.v && true));
      t('隊員跟著隊長的狩獵開關', B.v.hunt === true);
    }
    // 斷線重連
    if (!didRe && left < DUR * 500) {
      didRe = true;
      C.close(); await sleep(2500);
      t('C 斷線：隊伍顯示離線', A.v.px.co.mem.some((x) => x.n === C.name && !x.on));
      await C.connect(); await sleep(1500);
      t('C 重連：還在隊伍裡、回到線上', C.v.px.co && A.v.px.co.mem.some((x) => x.n === C.name && x.on));
    }
    // 換區域：隊長帶大家一起走
    if (!didGo && left < DUR * 300) {
      didGo = true;
      A.cmd('go', { f: 1, zone: (A.v.loc && A.v.loc.zone === 'main') ? (A.v.floors ? (A.v.floors[0].areas[1] || {}).k : 'main') : 'main' });
      await sleep(1200);
      t('換區域：隊員一起過去', B.v.loc.zone === A.v.loc.zone || !!B.v.trip || B.v.state !== 'hunt', `${JSON.stringify(A.v.loc)} ${JSON.stringify(B.v.loc)}`);
    }
    if (kills0 === null && B.v.loc && B.v.loc.f === 1) kills0 = B.v.money;
  }
  t(`同一隊看到同一群怪（${same}/${n} 次取樣）`, n >= 5 && same / n >= .9, `${same}/${n}`);
  t(`另一隊也共用（${diffD}/${nD}）`, nD >= 3 && diffD / nD >= .9, `${diffD}/${nD}`);
  const got = (x) => x.logs.filter((s) => /^擊倒 /.test(s)).length;
  t('每個隊員都有自己的擊倒收穫', got(A) > 0 && got(B) > 0 && got(C) > 0, `${got(A)}/${got(B)}/${got(C)}`);
  t('隊伍分配不再洗版（沒有「隊伍分配」那行）', ![A, B, C].some((x) => x.logs.some((s) => /隊伍分配/.test(s))));
  t('芙蘭單人照常打怪', got(Fs) > 0, got(Fs));
  // 踢人、離開、回地面
  const cid = A.v.px.co.mem.find((x) => x.n === C.name).id;
  A.cmd('c_kick', { id: cid }); await sleep(1500);
  t('踢掉 C：C 不在隊伍、A 剩 2 人', !C.v.px.co && A.v.px.co.mem.length === 2);
  await sleep(1500);
  t('C 被踢後怪物不再跟 A 共用', C.v.loc.f !== A.v.loc.f || C.v.loc.zone !== A.v.loc.zone || sig(C.v) !== sig(A.v) || !A.v.mons.length);
  A.cmd('town'); await sleep(1000);
  t('隊長回地面：B 一起走', B.v.trip && B.v.trip.to === 0, JSON.stringify(B.v.trip));
  Ee.cmd('c_leave'); await sleep(1000);
  t('E 離開：只剩 D 一個人，隊伍解散', !D.v.px.co && !Ee.v.px.co);
  // 伺服器
  const errs = srvLog.join('').split('\n').filter((l) => /ERR|Error|TypeError|at /.test(l));
  t('伺服器沒有錯誤', !errs.length, errs.slice(0, 5).join(' / '));
  for (const x of all) if (x.open) x.close();
  srv.kill('SIGTERM'); await sleep(800);
  console.log(`\n${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill('SIGTERM'); process.exit(1); });
