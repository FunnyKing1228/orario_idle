// 歐拉麗・文字掛機版：伺服器（一個伺服器就是一個世界）
// node server.js [埠，預設 8740]
// 給朋友連：HOST=127.0.0.1,$(tailscale ip -4) node server.js（自己用 127.0.0.1＋token，朋友用 Tailscale IP）
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { WebSocketServer } = require('ws');
const E = require('./src/engine');
const D = require('./src/data');
const H = E.H;

const PORT = Number(process.argv[2] || process.env.PORT || 8742); // fun 分支用 8742，跟原版 8740 分開
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'saves');
const PUB = process.env.PUB_DIR || path.join(__dirname, 'public'); // PUB_DIR：測試用另一份前端
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------- 存檔 ----------------
const world = { chars: {}, chat: [], news: [] };  // 角色、聊天、廣播（聊天和廣播只放記憶體）
let chatSeq = 0;
const dirty = new Set();
H.on('charDirty', (c) => { dirty.add(c.id); }); // 離線待在城裡的隊員也可能收到遠征／討伐獎品
const fileOf = (key) => path.join(DATA_DIR, key.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
for (const f of fs.readdirSync(DATA_DIR)) {
  // 只讀角色存檔：檔名一定是 tok_xxx.json（瀏覽器 token）或 ts_xxx.json（Tailscale），world.json 之類的世界狀態不是角色
  if (!/^(tok|ts)_[a-zA-Z0-9_-]+\.json$/.test(f)) continue;
  try {
    const c = require('./src/safeio').readJSON(path.join(DATA_DIR, f), f, (x) => { if (!x || !x.loc || !x.id) throw new Error('內容不完整'); }); // 主檔壞了用 .bak
    if (!c) continue;
    c.online = false;
    // 舊存檔：safe/danger 改成新的區域代號
    if (c.loc.trip && !c.trip) c.loc = { town: true };
    if (c.loc.f) c.loc.zone = D.areaOf(c.loc.f, c.loc.zone).k;
    c.explore = c.explore || {};
    // 舊存檔：補上裝備欄和倉庫
    c.mats = c.mats || {};
    E.migrate(c);
    if (!c.tactic.v2) { if (!c.tactic.engageAt) c.tactic.engageAt = 30; c.tactic.v2 = true; } // 2026-12-05：自動挑戰預設 30%
    if (!c.tactic.v3) { if (c.tactic.engageAt === 60) c.tactic.engageAt = 30; c.tactic.v3 = true; }
    if (c.loc.trip && !c.trip) c.loc = { town: true };
    // 2026-12-06：每層一件的名品升為「神匠」（紅），帶被動
    if (!Number.isFinite(c.money)) { const v = ({ PINGU: 78000 })[c.name] || 0; console.log(`修復：${c.name} 的法利壞掉了（${c.money}），補回 ₣${v}`); c.money = v; } // 神匠強化工錢 NaN 的 bug（2026-12-06）；PINGU 照專家早上 9 點的複本補回
    for (const it of [...(c.inv || []), ...Object.values(c.eq || {})]) { if (!it || it.q !== 'named') continue; const N = require('./src/items').NAMED.find((x) => x.n === it.n); if (N) { it.q = 'myth'; it.pas = N.pas; } }
    world.chars[c.id] = c;
  } catch (e) { console.error('讀不到存檔', f, e.message); }
}
function save(key) {
  const c = world.chars[key]; if (!c) return;
  const file = fileOf(key);
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    const out = { ...c, online: false, log: c.log.slice(-60) };
    fs.writeFileSync(file + '.tmp', JSON.stringify(out));
    fs.renameSync(file + '.tmp', file);
    return true;
  } catch (e) { console.error('存檔失敗', key, e.message); }
}
function saveAll(closing) {
  for (const k of dirty) if (!world.chars[k] || save(k)) dirty.delete(k);
  try { H.run('worldSave', DATA_DIR, world, !!closing); } catch (e) { console.error('世界存檔出錯', e && e.stack || e); errLog(`[世界存檔出錯] ${e && e.stack || e}`); } // 一個模組存檔出錯，不影響角色存檔
}
setInterval(() => { try { for (const c of Object.values(world.chars)) if (!c.loc.town || c.online) dirty.add(c.id); saveAll(false); } catch (e) { console.error('定時存檔出錯', e && e.stack || e); errLog(`[定時存檔出錯] ${e && e.stack || e}`); } }, 30000);

// ---------------- 身分：Tailscale 查連進來的裝置；本機測試用瀏覽器的 token ----------------
const TS = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'tailscale'];
const isLoopback = (ip) => /^(127\.|::1$|::ffff:127\.)/.test(ip || '');
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return isLoopback(req.socket && req.socket.remoteAddress);
  try {
    const u = new URL(o);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch (_) { return false; }
}
function whois(ip, cb, i = 0) {
  if (i >= TS.length || isLoopback(ip)) return cb(null);
  execFile(TS[i], ['whois', '--json', ip], { timeout: 4000 }, (e, out) => {
    if (e) return whois(ip, cb, i + 1);
    try { cb('ts_' + JSON.parse(out).Node.StableID); } catch (_) { cb(null); }
  });
}

// ---------------- 網頁 ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const handler = (req, res) => {
  // 網址裡格式錯的 %（例如 /%E0%A4%A）會讓 decodeURIComponent 丟錯——沒接住的話整台伺服器會掛掉
  let p; try { p = decodeURIComponent(String(req.url || '/').split('?')[0]); } catch (_) { res.writeHead(400); return res.end('bad request'); }
  if (p === '/') p = '/index.html';
  const file = path.join(PUB, path.normalize(p));
  // 一定要在 public/ 裡面（只比字頭的話，public2/ 之類的兄弟資料夾也會過）
  if (!file.startsWith(PUB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
};

// ---------------- 連線 ----------------
// 開啟 WebSocket perMessageDeflate 壓縮（JSON 可壓縮 85–90%，大幅降低 Tailscale 遠端頻寬與延遲）
const wss = new WebSocketServer({ noServer: true, perMessageDeflate: { threshold: 1024 } });
// HOST 可以用逗號列多個位址，例如 HOST=127.0.0.1,100.x.y.z：自己用 localhost＋token，朋友用 Tailscale
const servers = String(HOST).split(',').map((h) => h.trim()).filter(Boolean).map((h) => {
  const sv = http.createServer(handler);
  sv.on('upgrade', (req, sock, head) => {
    if (req.url.split('?')[0] !== '/ws' || !originOk(req)) { sock.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return sock.destroy(); }
    wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req));
  });
  return { h, sv };
});
const socks = new Set();
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
// 前端版本：public/ 的檔案改了，已連線的瀏覽器自動重新整理（玩家不用自己按 F5）。
// 每 5 秒看一次檔名＋修改時間＋大小；改完後要安靜 60 秒（BUILD_SETTLE_MS）才通知，連續改好幾個檔案只重整一次。
const pubSig = () => { try { return fs.readdirSync(PUB).sort().map((f) => { const st = fs.statSync(path.join(PUB, f)); return st.isFile() ? `${f}:${st.mtimeMs}:${st.size}` : ''; }).join('|'); } catch (_) { return ''; } };
const sigHash = (s) => require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 10);
let BUILD = sigHash(pubSig()), buildCand = null, buildT = 0;
const BUILD_SETTLE = +process.env.BUILD_SETTLE_MS || 60000;
setInterval(() => {
  const h = sigHash(pubSig());
  if (h === BUILD) { buildCand = null; return; }
  if (h !== buildCand) { buildCand = h; buildT = Date.now(); return; }
  if (Date.now() - buildT < BUILD_SETTLE) return;
  BUILD = h; buildCand = null;
  for (const ws of socks) send(ws, { t: 'build', v: BUILD });
}, +process.env.BUILD_POLL_MS || 5000).unref();
// 聊天和廣播：存最後 60 句，新連線補給他
// 廣播的分類 c（聊天室上方的開關）：adv 冒險者的動態、den 神會、w 世界和城市的事件
function say(kind, from, s, c, it) {
  const m = { i: ++chatSeq, k: kind, from, s, t: Date.now(), ...(kind === 'news' ? { c: c || 'adv' } : {}), ...(it ? { it } : {}) };
  world.chat.push(m); if (world.chat.length > 60) world.chat.shift();
  for (const ws of socks) if (ws.key) send(ws, { t: 'chat', l: [m] });
}
E.setEmit((s, c) => say('news', '', s, c));
H.api.say = say; // 外掛模組可以發聊天／廣播：say('news', '', 文字) 或 say('chat', 名字, 文字)
H.run('worldLoad', DATA_DIR, world);
// 裝備目錄和素材價格（不會變，連線時給一次）
const I = require('./src/items');
const CATALOG = { t: 'cat',
  gear: Object.entries(D.GEAR).map(([k, g]) => ({ k, n: g.n, slot: g.slot, src: g.src, cost: g.cost, need: g.need || null, sub: g.sub, form: g.slot === 'weapon' ? g.form || I.formByName(g.sub, g.n) : '', st: { ...g.fixed }, twoHand: !!(g.slot === 'weapon' && I.WEAPON_T[g.sub] && I.WEAPON_T[g.sub].twoHand),
    line: [g.sub && D.WTYPE[g.sub] ? (() => { const F = g.slot === 'weapon' && I.formsOf(g.sub).find((x) => x.k === (g.form || I.formByName(g.sub, g.n))); return F && F !== I.formsOf(g.sub)[0] ? `${F.n}（${D.WTYPE[g.sub].n}）` : D.WTYPE[g.sub].n; })() : '', ...Object.entries(g.fixed).map(([a, v]) => I.fmtStat(a, v))].filter(Boolean).join('・'),
    // 訂做的品質會乘上基本數值（items.fixedOf：上品 ×1.1、極品 ×1.25、名匠 ×1.4）：每個品質各給一行
    ...(g.src === 'craft' ? { lineQ: Object.fromEntries(Object.keys(D.CRAFT_Q).map((q) => [q, [g.sub && D.WTYPE[g.sub] ? (() => { const F = g.slot === 'weapon' && I.formsOf(g.sub).find((x) => x.k === (g.form || I.formByName(g.sub, g.n))); return F && F !== I.formsOf(g.sub)[0] ? `${F.n}（${D.WTYPE[g.sub].n}）` : D.WTYPE[g.sub].n; })() : '', ...Object.entries(g.fixed).map(([a, v]) => I.fmtStat(a, v * ((I.QUALITY[q] || {}).base || 1)))].filter(Boolean).join('・')])) } : {}) })),
  slots: I.SLOTS, slotN: I.SLOTN, quality: Object.fromEntries(I.QORDER.map((q) => [q, { n: I.QUALITY[q].n, enh: I.QUALITY[q].enh }])), qorder: I.QORDER, qbase: Object.fromEntries(I.QORDER.map((q) => [q, I.QUALITY[q].base])),
  dirs: Object.fromEntries(Object.entries(I.ENH_DIR).map(([k, d]) => [k, { n: d.n, t: I.fmtStat(d.s, d.v) }])),
  // 裝備屬性的名稱和單位（itemView 的 st 是原始數字）：pct 的要 ×100 顯示成 %
  aff: Object.fromEntries([...Object.keys(I.AFFIX), 'atk', 'def', 'dex', 'hp', 'block'].map((k) => { const t = I.fmtStat(k, 1); return [k, { n: t.replace(/ [+-][\d.]+%?$/, ''), pct: t.endsWith('%') }]; })),
  stones: Object.fromEntries(Object.entries(I.STONES).map(([k, x]) => [k, { n: x.n, d: x.d, cost: x.cost, pick: !!x.pick }])),
  talent: (() => { const Q = require('./src/quest'); return { list: Object.fromEntries(Object.entries(Q.TALENT).map(([k, t]) => [k, { n: t.n, d: t.d, max: t.max, per: I.fmtStat(t.s === 'dropK' ? 'lure' : t.s, t.v).replace(/^\S+ /, '') }])), reset: Q.TALENT_RESET }; })(),
  wtype: Object.fromEntries(Object.entries(D.WTYPE).map(([k, w]) => [k, w.n])), wform: Object.fromEntries(Object.entries(I.WFORM).map(([k, L]) => [k, L.map((F) => [F.k, F.n])])), maxFloor: D.MAX_FLOOR,
  matPrice: Object.fromEntries(Object.values(D.DROPS).flat().map(([n, v]) => [n, Math.max(1, Math.round(v * D.VAL_K))])),
  // 訂做品質：每件配方各品質要的素材和工錢
  craftQ: Object.fromEntries(Object.entries(D.CRAFT_Q).map(([q, x]) => [q, x.n])),
  craftNeed: Object.fromEntries(Object.entries(D.GEAR).filter(([, g]) => g.src === 'craft').map(([k, g]) => [k, Object.fromEntries(Object.keys(D.CRAFT_Q).map((q) => [q, E.craftNeed(g, q)]))])),
  // 素材在哪幾層掉（訂做配方旁邊寫；樓層主的素材寫那一層）
  matFrom: (() => {
    const fl = {}; for (let f = 1; f <= D.MAX_FLOOR; f++) for (const a of (D.FLOORS[f] || { areas: [] }).areas) for (const m of [...(a.mons || []), ...(a.rare ? [a.rare[0]] : [])]) (fl[m] = fl[m] || []).push(f);
    fl.goliath = [D.BOSS_FLOOR]; for (const [f, L] of Object.entries(D.LORDS)) fl[L.k] = [+f];
    const o = {}; for (const [k, dr] of Object.entries(D.DROPS)) { if (!fl[k]) continue; for (const x of dr) { const n = x[0] || x.n; o[n] = [...(o[n] || []), ...fl[k]]; } }
    return Object.fromEntries(Object.entries(o).map(([n, a]) => { const lo = Math.min(...a), hi = Math.max(...a); return [n, lo === hi ? `B${lo}` : `B${lo}–${hi}`]; }));
  })(),
  rmat: D.RMAT, affSlots: Object.fromEntries(Object.entries(I.AFFIX).map(([k, a]) => [k, a.slots])),
  soulMarks: Object.fromEntries(Object.entries(I.SOUL_MARKS).map(([k, M]) => [k, { k, n: M.n, lord: M.lord, slots: M.slots, need: M.need, cost: M.cost, d: M.d }])),
  offhand: I.OFFHAND_T };
function setOnline(key) {
  const c = world.chars[key]; if (!c) return;
  const on = [...socks].some((s) => s.key === key);
  if (c.online && !on) c.lastSeen = Date.now();
  c.online = on;
  if (on) { c.lastSeen = Date.now(); if (c.state === 'away') { c.state = 'rest'; E.log(c, 'sys', '你回來了，先在角落把 HP 補滿。'); } }
}

// 程式出錯：記下來（同一種錯一分鐘只印一次），伺服器繼續跑——一個指令的 bug 不該讓所有人斷線
const oopsT = new Map(), BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']);
// 錯誤也記一份到 logs/errors-<埠>.log（終端機關掉或捲走也查得到；超過 256KB 留後半）。ERR_LOG=0 關掉
const ERR_LOG = process.env.ERR_LOG === '0' ? null : process.env.ERR_LOG || path.join(__dirname, 'logs', `errors-${PORT}.log`);
function errLog(s) {
  if (!ERR_LOG) return;
  try {
    fs.mkdirSync(path.dirname(ERR_LOG), { recursive: true });
    try { if (fs.statSync(ERR_LOG).size > 256 * 1024) { const t = fs.readFileSync(ERR_LOG, 'utf8'); fs.writeFileSync(ERR_LOG, t.slice(t.length >> 1).replace(/^[^\n]*\n/, '')); } } catch (_) { /* 還沒有檔案 */ }
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    fs.appendFileSync(ERR_LOG, `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${s}\n`);
  } catch (_) { /* 記不了就算了，不能讓記錯誤本身出錯 */ }
}
function oops(where, e) {
  const k = where + ':' + (e && e.message), now = Date.now();
  if (now - (oopsT.get(k) || 0) < 60000) return;
  oopsT.set(k, now); console.error(`[出錯] ${where}：`, e && e.stack || e);
  errLog(`[出錯] ${where}：${e && e.stack || e}`);
}
wss.on('connection', (ws, req) => {
  const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  ws.key = null; ws.lastLog = 0;
  const tsReady = new Promise((res) => whois(ip, res));
  socks.add(ws);
  ws.on('error', (e) => oops('ws', e)); // 壞掉的封包：沒有人接的話整台伺服器會掛掉
  ws.on('message', (buf) => onMsg(buf).catch((e) => { oops('msg', e); send(ws, { t: 'err', s: '這個動作出了點問題，沒有執行。' }); }));
  const onMsg = async (buf) => {
    let m; try { m = JSON.parse(String(buf)); } catch (_) { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    // 指令裡的字串會拿去查表（FAMS[k]、MEALS[k]…）：__proto__ 這類名字會查到物件原型、繞過「沒有這個」的檢查
    if (m.t === 'cmd' && Object.values(m).some((x) => typeof x === 'string' && BAD_KEY.has(x))) return send(ws, { t: 'err', s: '沒有這個。' });
    if (m.t === 'hello') {
      send(ws, { t: 'build', v: BUILD });
      const ts = await tsReady;
      const tok = String(m.token || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
      if (!ts && !tok) return send(ws, { t: 'err', s: '沒有身分。' });
      const old = ws.key;
      ws.key = ts || 'tok_' + tok;
      if (old && old !== ws.key) setOnline(old); // 同一條連線換了身分：舊的角色要標成離線
      setOnline(ws.key);
      const c = world.chars[ws.key];
      if (!c) return send(ws, { t: 'create', weapons: Object.entries(D.WEAP).map(([k, w]) => ({ k, n: w.n, type: D.WTYPE[w.t].n, d: D.WEAP_DESC[k] })), races: require('./src/race').list() });
      ws.lastLog = 0;
      send(ws, { t: 'chat', l: world.chat, full: true });
      send(ws, CATALOG);
      return push(ws, true);
    }
    if (!ws.key) return;
    if (m.t === 'create') {
      if (world.chars[ws.key]) return push(ws, true);
      const name = String(m.name || '').trim().replace(/[<>&"'\s]/g, '').slice(0, 12);
      if (!name) return send(ws, { t: 'err', s: '名字不能是空的。' });
      if (Object.values(world.chars).some((c) => c.name === name)) return send(ws, { t: 'err', s: '這個名字已經有人用了。' });
      const c = E.newChar(ws.key, name, m.weapon);
      if (m.race) E.command(c, { a: 'race', k: String(m.race) }); // W2 開局選的種族
      E.topUp(c);
      c.online = true; c.lastSeen = Date.now();
      E.log(c, 'sys', `${name}，歡迎來到迷宮都市歐拉麗。先去地下城的第 1 層看看吧。`);
      world.chars[ws.key] = c; save(ws.key);
      console.log('新角色', name, ws.key);
      send(ws, { t: 'chat', l: world.chat, full: true });
      send(ws, CATALOG); // 剛創好的角色也要有裝備目錄，不然裝備、工坊、商店分頁會一直「讀取中」
      return push(ws, true);
    }
    if (m.t === 'say') {
      const c = world.chars[ws.key]; if (!c) return;
      const txt = String(m.s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
      const now = Date.now();
      // 分享裝備：伺服器自己照背包／身上的那件做一份快照（數值不能從網頁端偽造）
      const f = m.item ? E.findItem(c, String(m.item)) : null;
      const it = f ? (({ n, q, slot, sub, form, plus, tries, lim, d, fixed, pas, soul, vset, offhand, mile, lines, enh, price, shop, f: fl, twoHand }) => ({ n, q, slot, sub, form, plus, tries, lim, d, fixed, pas, soul, vset, offhand, mile, lines, enh, price, shop, f: fl, twoHand }))(E.itemView(f.it, !!f.slot, f.slot)) : null;
      if ((!txt && !it) || now - (ws.lastSay || 0) < 800) return;
      ws.lastSay = now;
      return say('chat', c.name, txt, undefined, it);
    }
    // 瀏覽器分頁切到背景／切回來：背景時每 5 秒才推一次畫面（紀錄照游標補，不會漏），切回來馬上補一次
    // 瀏覽器畫面出錯：記在伺服器記錄（同一種一分鐘一次），方便看朋友那邊哪裡壞了
    if (m.t === 'cerr') { const c = world.chars[ws.key]; return oops('瀏覽器' + (c ? `（${c.name}）` : ''), { message: String(m.s || '').slice(0, 1200).split('\n')[0], stack: String(m.s || '').slice(0, 1200) }); }
    if (m.t === 'vis') { ws.hid = !!m.h; if (!ws.hid && ws.key) push(ws); return; }
    if (m.t === 'cmd') {
      const c = world.chars[ws.key]; if (!c) return;
      if (m.a === 'preview') return send(ws, { t: 'preview', ...E.previewEquip(c, String(m.id), !!m.off) }); // 換裝預覽（給裝備頁比較用）
      if (m.a === 'previewAll') { // 一次算完身上和背包每一件的換裝預覽（off 另外要求的也一起算）
        const ids = [...Object.values(c.eq).filter(Boolean), ...c.inv].map((it) => [it.id, false]);
        const offs = Array.isArray(m.off) ? m.off.slice(0, 200).map(String) : [];
        for (const id of offs) ids.push([id, true]);
        const list = ids.map(([id, off]) => E.previewEquip(c, id, off)).filter((p) => !p.err);
        // shop: true → 商店和訂做的每一件也算（id 是「g:目錄 key」）
        if (m.shop) for (const [k, g] of Object.entries(D.GEAR)) if (g.src === 'shop' || g.src === 'craft') list.push(E.previewEquip(c, 'g:' + k, false, E.fromGear(k)));
        return send(ws, { t: 'previewAll', list, shop: !!m.shop });
      }
      const err = command(c, m);
      if (err) send(ws, { t: 'err', s: err });
      dirty.add(c.id);
      for (const s of socks) if (s.key === ws.key) push(s);
    }
  };
  ws.on('close', () => { socks.delete(ws); try { if (ws.key) { setOnline(ws.key); dirty.add(ws.key); } } catch (e) { oops('close', e); } });
});

function command(c, m) {
  const inTown = !!c.loc.town;
  { const r = E.command(c, m); if (r !== undefined) return r; } // 外掛模組先處理（回 null 成功、字串是錯誤）
  switch (m.a) {
    case 'go': return E.goDungeon(c, m.f, m.zone);
    case 'town': return E.toTown(c);
    case 'sell': return inTown ? E.sellAll(c, ['stones', 'mats', 'all'].includes(m.what) ? m.what : 'all') : '要回到地面才能換錢。';
    case 'sellmat': return inTown ? E.sellMat(c, String(m.n)) : '要回到地面才能賣素材。';
    case 'buygear': return inTown ? E.buyGear(c, String(m.k)) : '要回到地面才能買東西。';
    case 'craft': return inTown ? E.craftGear(c, String(m.k), String(m.q || 'plain'), Array.isArray(m.p) ? m.p.map(String).slice(0, 3) : null, m.form ? String(m.form) : null) : '要回到地面才能找鐵匠。';
    case 'sellitem': return inTown ? E.sellItem(c, String(m.id)) : '要回到地面才能賣裝備。';
    case 'selljunk': return inTown ? E.sellJunk(c, m.qs, m.ids) : '要回到地面才能賣裝備。';
    case 'equip': return E.equip(c, String(m.id));
    case 'equipoff': return E.equipOff(c, String(m.id));
    case 'unequip': return E.unequip(c, String(m.slot));
    case 'lock': return E.lockItem(c, String(m.id));
    case 'seen': return E.seenAll(c);
    case 'filter': return E.setFilter(c, m);
    case 'enhance': return inTown ? E.enhance(c, String(m.id), String(m.dir), m.n, m.b) : '要回到地面才能去工坊。';
    case 'stone': return inTown ? E.useStone(c, String(m.id), String(m.k), m.li) : '要回到地面才能去工坊。';
    case 'engrave': return inTown ? E.engrave(c, String(m.id), String(m.k)) : '要回到地面才能去工坊銘刻。';
    case 'quest': return inTown ? E.claimQuest(c) : '要回到地面才能去公會。';
    case 'talent': return E.learnTalent(c, String(m.k));
    case 'talreset': return inTown ? E.resetTalent(c) : '要回到地面才能重置天賦。';
    case 'buystone': return inTown ? E.buyStone(c, String(m.k), m.n) : '要回到地面才能去工坊。';
    case 'update': return inTown ? E.updateFalna(c) : '要回到地面找主神更新恩惠。';
    case 'lvup': return inTown ? E.levelNow(c) : '要回到地面找主神。';
    case 'pouch': return inTown ? E.buyPouch(c) : '要回到地面才能買東西。';
    case 'buy': return inTown ? E.buyPotions(c, m.n) : '要回到地面才能買東西。';
    case 'tactic': return E.setTactic(c, m);
    case 'hunt': return E.setHunt(c, m.on);
    case 'drink': return E.drink(c);
    case 'evans': return E.answer(c, m.ans === 'fight' ? 'fight' : 'flee');
    case 'dev': return E.pickDev(c, String(m.k));
  }
  return '不知道要做什麼。';
}

function push(ws, full) {
  const c = world.chars[ws.key]; if (!c) return;
  const log = c.log.filter((l) => l.i > ws.lastLog);
  if (log.length) ws.lastLog = log[log.length - 1].i;
  const all = Object.values(world.chars);
  const here = all.filter((o) => o.online && o !== c && (c.loc.town ? o.loc.town : !c.trip && !o.trip && o.loc.f === c.loc.f && o.loc.zone === c.loc.zone)) // 路上的人不算「在這裡」
    .map((o) => ({ n: o.name, st: o.state, tip: E.H.api.plate ? E.H.api.plate(o) : '' }))
    .concat(H.run('here', c, world) || []); // NPC 冒險者等：[{ n, st, sub? }]
  const w = { online: all.filter((o) => o.online).length, hunting: all.filter((o) => o.online && !o.loc.town).length,
    total: all.length, deepest: Math.max(1, ...all.map((o) => o.maxFloor || 1)) };
  const g = full || ws.invVer !== c.invVer ? E.gearView(c) : undefined;
  ws.invVer = c.invVer;
  send(ws, { t: 's', v: E.view(c), g, log, full: !!full, here, w, now: Date.now() });
}

// ---------------- 世界時間 ----------------
setInterval(() => {
  const now = Date.now();
  for (const c of Object.values(world.chars)) if (c.online) c.lastSeen = now;
  try { E.tick(world, now); } catch (e) { oops('tick', e); }
  try { H.run('worldTick', world, now); } catch (e) { oops('worldTick', e); }
  for (const ws of socks) if (ws.key && (!ws.hid || (ws.hk = (ws.hk || 0) + 1) % 10 === 0)) {
    // 遠端連線網路擁塞時跳過定期推播，避免舊幀堆出十幾秒延遲（指令回覆與重連仍立即送出）
    if (ws.bufferedAmount > 128 * 1024) continue;
    try { push(ws); } catch (e) { oops('push', e); }
  } // 一個人的畫面出錯，不影響其他人
}, E.TICK * 1000);

for (const { h, sv } of servers) sv.listen(PORT, h, () => console.log(`歐拉麗・文字掛機版：http://${h}:${PORT}/  （存檔：${DATA_DIR}）`));
const bye = (code = 0) => { try { for (const c of Object.values(world.chars)) dirty.add(c.id); saveAll(true); } catch (e) { console.error('關機存檔出錯', e && e.stack || e); } process.exit(code); };
process.on('SIGINT', () => bye(0)); process.on('SIGTERM', () => bye(0));
// 最後一道保險：還是有沒接住的錯，先把所有人存檔再結束（不然最多丟 30 秒的進度）
let dying = false;
const fatal = (e) => { console.error('[伺服器出了沒接住的錯，存檔後結束]', e && e.stack || e); errLog(`[沒接住的錯] ${e && e.stack || e}`); if (dying) process.exit(1); dying = true; bye(1); };
process.on('uncaughtException', fatal); process.on('unhandledRejection', fatal);
