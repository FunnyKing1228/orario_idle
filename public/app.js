// 歐拉麗・文字掛機版：網頁端（只負責顯示和送指令，戰鬥都在伺服器）
// 版面照 SAO 的三欄：左角色／隊伍／恩惠，中行動，右聊天＋戰鬥紀錄
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 每秒重畫時，字沒變就不重寫：不然側欄選起來要複製的字（名字、數字）每秒被清掉
if (typeof Node !== 'undefined') { const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  if (d && d.set) Object.defineProperty(Node.prototype, 'textContent', { ...d, set(v) { const f = this.firstChild, s = v == null ? '' : String(v); if (this.nodeType === 1 && f && f === this.lastChild && f.nodeType === 3 && f.data === s) return; d.set.call(this, s); } }); }
const setH = (el, h) => { if (el.innerHTML !== h) el.innerHTML = h; };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
// 停用的按鈕一定要說原因（UI_GUIDE 4.2）：`<button ${dis(不能按, '原因')}>`
const dis = (bad, why) => (bad ? `disabled title="${esc(why)}"` : '');
const RANKS = ['I', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'];
const STATN = { str: '力量', end: '耐久', dex: '靈巧', agi: '敏捷', mag: '魔力' };
const STATE = { town: '在地面', hunt: '自動狩獵中', rest: '休息中', away: '離開太久，停止', travel: '移動中' };
let CAT = null; // 裝備目錄、素材價格

const store = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
// 網址帶 ?token=… 可以沿用原本的角色（換了連接埠，瀏覽器的 localStorage 是分開的）
{ const u = new URLSearchParams(location.search).get('token'); if (u) { keep('oi_token', u.replace(/[^a-zA-Z0-9]/g, '')); history.replaceState(null, '', location.pathname); } }
let token = store('oi_token', '');
if (!token) { token = Math.random().toString(36).slice(2) + Date.now().toString(36); keep('oi_token', token); }

let bagOpen = false;
document.addEventListener('click', (e) => { if (e.target.id === 'bag') { bagOpen = !bagOpen; if (V) renderBag(V); } });
let ws = null, V = null, tab = 'act', weapon = null, retry = 0, prevHp = null;
const keys = {}; // 各區塊上次畫的內容，沒變就不重畫
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; ws.send(JSON.stringify({ t: 'hello', token })); if (document.hidden) ws.send(JSON.stringify({ t: 'vis', h: true })); };
  ws.onmessage = (e) => onMsg(JSON.parse(e.data));
  ws.onclose = () => { $('conn').hidden = false; $('conn').textContent = '連線中斷，重新連線…'; setTimeout(connect, Math.min(8000, 1000 * ++retry)); };
}
const cmd = (a, o = {}) => !!(ws && ws.readyState === 1 && (ws.send(JSON.stringify({ t: 'cmd', a, ...o })), true)); // 送出去了回 true

// 伺服器的前端版本變了（更新過）就自己重新整理；正在打字的話等離開輸入框再重整
// （輸入框留著沒送出的字超過 10 分鐘，也照樣重整，免得一直拿不到更新）
let buildV = null, reloadT0 = 0;
function reloadSoon() {
  reloadT0 = reloadT0 || Date.now();
  const a = document.activeElement, typing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value;
  if (!typing || Date.now() - reloadT0 > 600e3) return location.reload();
  setTimeout(reloadSoon, 2000);
}
function onMsg(m) {
  if (m.t === 'build') { if (buildV && m.v !== buildV) reloadSoon(); else buildV = m.v; return; }
  $('conn').hidden = true;
  if (m.t === 'create') return showCreate(m.weapons, m.races);
  if (m.t === 'err') { if (!$('create').hidden) { $('cErr').textContent = m.s; $('cGo').disabled = false; return; } return toast(m.s); }
  if (m.t === 'chat') return addChat(m.l, m.full);
  if (m.t === 'preview') return onPreview(m);
  if (m.t === 'previewAll') return onPreviewAll(m);
  if (m.t === 'cat') { CAT = m; CAT.byK = Object.fromEntries(m.gear.map((g) => [g.k, g])); for (const k of ['gear', 'shop', 'forge', 'tactic']) delete keys[k]; return; }
  if (m.t === 's') {
    $('create').hidden = true; $('game').hidden = false;
    if (m.full) { $('log').innerHTML = ''; for (const k in keys) delete keys[k]; prevHp = null; monEls.clear(); $('mons').innerHTML = ''; PV.clear(); PVP.clear(); pvSig = ''; }
    if (m.g) G = m.g;
    if (m.full) setTimeout(tabFade);
    V = m.v; addLog(m.log);
    // 外掛的畫面（里維拉、隊伍…）在 renderTab 之後才畫：整輪更新前後都守住目前分頁的捲動位置
    const pg = $('tab-' + tab), top = pg ? pg.scrollTop : 0;
    try { render(m); } catch (e) { // 側欄或行動頁出錯：目前分頁、橫幅、彈窗照樣要畫（不然整頁卡住不動）
      uiErr('render', e);
      try { renderTab(V); } catch (e2) { uiErr('tab', e2); }
      for (const f of EXT.always) try { f(V, m); } catch (e3) { uiErr('always', e3); }
    }
    if (pg && pg.scrollTop !== top && !pg.hidden) pg.scrollTop = top;
  }
}
const once = (k, val, fn) => { const s = typeof val === 'string' ? val : JSON.stringify(val); if (keys[k] === s) return; keys[k] = s; fn(); };

// ---------------- 創角 ----------------
let race = 'human';
const RACE_ST = { str: '力', end: '耐', dex: '靈', agi: '敏', mag: '魔' };
const raceGrow = (g) => Object.entries(g).filter(([, v]) => v !== 1).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${RACE_ST[k]}${v > 1 ? '↑' : '↓'}`).join(' ') || '五項平均';
function showCreate(weapons, races) {
  $('game').hidden = true; $('create').hidden = false;
  $('cWeapons').innerHTML = weapons.map((w) => `<button class="btn" data-w="${w.k}" role="radio" aria-checked="${weapon === w.k}"><b>${esc(w.type)}</b><span class="dim small">${esc(w.n)}</span><small>${esc(w.d)}</small></button>`).join('');
  const pickW = (b) => { weapon = b.dataset.w; for (const x of $('cWeapons').children) { x.classList.toggle('sel', x === b); x.setAttribute('aria-checked', x === b); } $('cErr').textContent = ''; };
  $('cWeapons').onclick = (e) => { const b = e.target.closest('[data-w]'); if (b) pickW(b); };
  $('cRaces').innerHTML = (races || []).map((r) => `<button class="btn${race === r.k ? ' sel' : ''}" data-r="${r.k}" role="radio" aria-checked="${race === r.k}"><b>${esc(r.n)}</b><span class="dim small">${esc(raceGrow(r.g))}</span><small>${esc(r.d)}</small></button>`).join('');
  $('cRaces').onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; race = b.dataset.r; for (const x of $('cRaces').children) { x.classList.toggle('sel', x === b); x.setAttribute('aria-checked', x === b); } };
  const go = () => {
    const name = $('cName').value.trim();
    if (!name) { $('cName').focus(); return ($('cErr').textContent = '先取個名字。'); }
    if (/\s|[<>&"']/.test(name)) { $('cName').focus(); return ($('cErr').textContent = '名字不能有空白和 < > & " \' 這些符號。'); }
    if (!weapon) return ($('cErr').textContent = '選一種武器。');
    $('cErr').textContent = ''; $('cGo').disabled = true; setTimeout(() => { $('cGo').disabled = false; }, 1500);
    ws.send(JSON.stringify({ t: 'create', name, weapon, race }));
  };
  $('cGo').onclick = go;
  $('cName').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  $('cName').oninput = () => { $('cErr').textContent = ''; };
  setTimeout(() => $('cName').focus());
}
// ---------------- 聊天與廣播 ----------------
// 聊天室的開關：聊天／冒險者動態／神會／世界（關掉的那類不顯示，上方跑馬燈也不跟著跳）
const chatF = { chat: true, adv: true, den: true, w: true, ...JSON.parse(store('oi_chatf', '{}')) };
function setChatF() {
  for (const b of $('chatTabs').querySelectorAll('[data-cf]')) { b.classList.toggle('on', !!chatF[b.dataset.cf]); b.setAttribute('aria-pressed', !!chatF[b.dataset.cf]); }
  for (const k in chatF) $('chat').classList.toggle('no-' + k, !chatF[k]);
}
$('chatTabs').onclick = (e) => {
  const b = e.target.closest('[data-cf]'); if (!b) return;
  chatF[b.dataset.cf] = !chatF[b.dataset.cf]; keep('oi_chatf', JSON.stringify(chatF)); setChatF();
  $('chat').scrollTop = $('chat').scrollHeight;
};
setChatF();
// 聊天室分享的裝備：點了開一個小視窗看數值
const chatIt = {};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-chit]');
  if (b) { const it = chatIt[b.dataset.chit]; if (!it || !CAT) return; let md = $('chitModal'); if (!md) { md = document.createElement('div'); md.id = 'chitModal'; md.className = 'modal'; document.body.appendChild(md); }
    md.innerHTML = `<div class="mbox chitbox" role="dialog" aria-label="${esc(it.n)}">${itemCard({ lines: [], fixed: [], enh: [], mile: [], ...it })}<div class="row"><button class="btn small" data-chitx>關閉</button></div></div>`; md.hidden = false; return; }
  const md = $('chitModal'); if (md && !md.hidden && (e.target.closest('[data-chitx]') || e.target === md)) md.hidden = true;
});
function addChat(list, full) {
  const box = $('chat');
  if (full) box.innerHTML = '';
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  for (const m of list) {
    const d = document.createElement('div');
    if (m.k === 'news') { const c = m.c || 'adv'; d.className = 'news cf-' + c; d.textContent = '【廣播】' + m.s; if (chatF[c]) { $('ticker').textContent = '【廣播】' + m.s; $('ticker').title = m.s; } }
    else { d.className = 'chat cf-chat'; if (m.it) chatIt[m.i] = m.it; d.innerHTML = `<span class="who">${esc(m.from)}</span>：${esc(m.s)}${m.it ? `${m.s ? ' ' : ''}<button class="chit q-${esc(m.it.q)}" data-chit="${m.i}" title="點開看數值">[${esc(m.it.n)}${m.it.plus ? ' +' + m.it.plus : ''}]</button>` : ''}`; }
    box.appendChild(d);
  }
  while (box.children.length > 120) box.firstChild.remove();
  if (stick || full) box.scrollTop = box.scrollHeight;
}
$('sayForm').onsubmit = (e) => {
  e.preventDefault();
  const s = $('sayIn').value.trim(); if (!s) return;
  ws.send(JSON.stringify({ t: 'say', s })); $('sayIn').value = '';
};

// ---------------- 戰鬥紀錄（篩選照 SAO：我方／敵方／戰利品／系統）----------------
// 隊友（ally）預設顯示；隊友普攻（ab）預設收起來，不然會洗版
const logF = { me: false, enemy: false, loot: true, sys: true, combo: true, ally: store('oi_logally', '1') === '1', ab: store('oi_logab', '0') === '1', ...JSON.parse(store('oi_logf', '{}')) };
function setLogF() {
  for (const b of $('logTabs').querySelectorAll('[data-f]')) { b.classList.toggle('on', !!logF[b.dataset.f]); b.setAttribute('aria-pressed', !!logF[b.dataset.f]); }
  for (const k of ['me', 'enemy', 'loot', 'sys', 'combo', 'ally']) $('log').classList.toggle('no-' + k, !logF[k]);
  $('log').classList.toggle('show-ab', !!logF.ab);
}
$('logTabs').onclick = (e) => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  logF[b.dataset.f] = !logF[b.dataset.f]; keep('oi_logf', JSON.stringify(logF)); setLogF();
  $('log').scrollTop = $('log').scrollHeight;
};
setLogF();
function addLog(list) {
  if (!list || !list.length) return;
  const box = $('log'), stick = !box.children.length || box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  const frag = document.createDocumentFragment();
  for (const l of list) { if (l.rep) { const o = box.querySelector(`[data-i="${l.rep}"]`); if (o) o.remove(); } const d = document.createElement('div'); d.className = l.c; d.textContent = l.s; d.dataset.i = l.i; frag.appendChild(d); } // rep：同一句合併成（×N），舊的那行拿掉
  box.appendChild(frag);
  while (box.children.length > 400) box.firstChild.remove();
  if (stick) box.scrollTop = box.scrollHeight;
}

// ---------------- 跳數字 ----------------
function float(el, text, cls = '') {
  if (document.hidden) return; // 沒在看：計時器被暫停，數字會一直卡在畫面上
  const f = document.createElement('span');
  f.className = 'float ' + cls; f.textContent = text;
  el.appendChild(f); setTimeout(() => f.remove(), 950);
}

// ---------------- 怪物卡片（照 id 保留元素，數字才跳得起來）----------------
const monEls = new Map(), goneSeen = new Map(); // goneSeen：id → 時間（只留最近 30 秒）
// 倒下：血條掉到 0，停一下再淡出（太快會看不到）
// 背景分頁的計時器會被暫停：另外記下倒下的時間，每次更新時把過期的卡片清掉
function syncMonEmpty(box) {
  if (!box) return;
  const msg = box.dataset.emptyMsg || '';
  const hasCard = !!box.querySelector('.mon');
  let none = box.querySelector('.none');
  if (msg && !hasCard) {
    if (!none) { none = document.createElement('div'); none.className = 'none'; box.appendChild(none); }
    none.textContent = msg;
  } else if (none) none.remove();
}
function die(el) {
  if (document.hidden) { const b = el.parentElement; el.remove(); syncMonEmpty(b); return; } // 沒在看就不演倒下（計時器被暫停，卡片會一直堆著）
  el.querySelector('.hpbar i').style.width = '0%';
  el.classList.add('dying'); el.dataset.dieAt = Date.now();
  setTimeout(() => el.classList.add('dead'), 550);
  setTimeout(() => { const b = el.parentElement; el.remove(); syncMonEmpty(b); }, 1000);
}
function renderMons(v) {
  const box = $('mons'), alive = new Set();
  const party = !!(v.px && v.px.mem && v.px.mem.length);
  for (const m of v.mons) {
    if (m.ext && v.bf) continue; // 樓層主（全伺服器共用）畫在怪物區上面的大血條（party_ui.js），不畫小卡
    alive.add(m.id);
    let e = monEls.get(m.id);
    if (!e) {
      e = { el: document.createElement('div'), hp: m.hp };
      e.el.className = 'mon' + (m.boss ? ' boss' : m.elite ? ' elite' : m.rare ? ' rare' : '');
      e.el.dataset.id = m.id;
      e.el.innerHTML = `<div class="top"><b>${esc(m.n)}</b>${m.alv ? lvb(m.alv, m.tier) : `<span class="lv" >危險度 ${m.lv}</span>`}<span class="hpn"></span></div><div class="hpbar"><i></i></div><div class="tb"><i></i></div><div class="mch"></div><div class="mst"></div><div class="mtg small"></div>`;
      monEls.set(m.id, e); box.appendChild(e.el);
    }
    if (m.hp < e.hp) float(e.el, '-' + (e.hp - m.hp));
    e.hp = m.hp;
    e.el.querySelector('.hpn').textContent = `${m.hp}/${m.maxhp}`;
    e.el.querySelector('.hpbar i').style.width = (m.hp / m.maxhp * 100) + '%';
    e.el.querySelector('.tb i').style.width = (m.atb * 100) + '%';
    // 系統 B：蓄力、狀態、特性與弱點（看過 5 隻以上或學了偵查才看得到）
    const x = (v.mx || {})[m.id];
    if (x) {
      const ch = x.ch ? `${x.cast ? '詠唱中' : '蓄力中'}：${x.ch}` : '';
      if (e.ch !== ch) { e.ch = ch; e.el.querySelector('.mch').textContent = ch; e.el.classList.toggle('charging', !!ch); }
      const st = [...x.st.map((s) => `<span class="ms">${esc(s.n)} ${s.t}</span>`), ...x.tags.map((t) => `<span class="mt">${esc(t)}</span>`),
        x.weak.length ? `<span class="mw">弱${esc(x.weak.join(''))}</span>` : '', x.res.length ? `<span class="mr">抗${esc(x.res.join(''))}</span>` : ''].join('');
      if (e.st !== st) { e.st = st; e.el.querySelector('.mst').innerHTML = st; }
      // 組隊時：牠在打誰（單人時一定是你，不用寫）
      const tg = x.tg && (x.tg !== '你' || party) ? `→ ${x.tg}` : '';
      if (e.tg !== tg) { e.tg = tg; e.el.querySelector('.mtg').textContent = tg; }
      e.el.classList.toggle('zerk', !!x.zerk);
    }
  }
  for (const [id, e] of monEls) if (!alive.has(id)) {
    monEls.delete(id); goneSeen.set(id, Date.now());
    if (e.hp > 0) float(e.el, '-' + e.hp);
    die(e.el);
  }
  // 出現跟倒下都在同一次更新之間的怪：補一張卡，讓人看到牠倒下
  for (const g of document.hidden ? [] : v.gone || []) {
    if (goneSeen.has(g.id) || monEls.has(g.id)) continue;
    goneSeen.set(g.id, Date.now());
    const el = document.createElement('div');
    el.className = 'mon' + (g.boss ? ' boss' : g.elite ? ' elite' : g.rare ? ' rare' : '');
    el.innerHTML = `<div class="top"><b>${esc(g.n)}</b>${g.alv ? lvb(g.alv, g.tier) : `<span class="lv">危險度 ${g.lv}</span>`}<span class="hpn">0/${g.maxhp}</span></div><div class="hpbar"><i style="width:100%"></i></div>`;
    box.appendChild(el); float(el, '-' + g.maxhp);
    setTimeout(() => die(el), 30);
  }
  const now = Date.now();
  for (const [id, t] of goneSeen) if (now - t > 30000) goneSeen.delete(id);
  for (const el of box.querySelectorAll('.mon.dying')) if (now - (+el.dataset.dieAt || 0) > 1200) el.remove();
  const bossGone = v.area && v.area.t === 'boss' && v.bx && !v.bx.alive;
  const msg = v.mons.length ? '' : bossGone ? `${v.bx.n}已經被討伐了，大廳裡空蕩蕩的。往第 18 層的路是通的。` : v.state === 'rest' ? '在角落休息，HP 回滿就繼續。' : v.state === 'away' ? '你離開太久，角色停下來了。' : v.hunt ? '尋找怪物中…' : '沒有在狩獵。';
  box.dataset.emptyMsg = msg;
  syncMonEmpty(box);
  // 預留位子：同一個區域裡，怪物欄只長高、不縮回去（怪一出一倒，下面的普攻條、路線才不會跟著跳）；換區域才重算
  const ak = v.loc ? `${v.loc.f}:${v.loc.zone}` : '';
  if (monArea !== ak) { monArea = ak; monMinH = 0; box.style.minHeight = ''; }
  // 還有卡片在淡出時先不量（一次倒一堆時位子會被撐到很大、縮不回來）
  // 一大群打完後，20 秒都用不到那麼高就縮回現在需要的高度（只縮這一次，不會一直跳）
  if (!box.querySelector('.mon.dying') && !(v.gone && v.gone.length)) {
    box.style.minHeight = ''; const h = box.offsetHeight;
    if (h >= monMinH) { monMinH = h; monNeed = now; } else if (now - monNeed > 20000) { monMinH = h; monNeed = now; }
    box.style.minHeight = monMinH + 'px';
  }
}
let monArea = '', monMinH = 0, monNeed = 0;
// 切回這個分頁：清掉背景期間沒演完的倒下卡片，預留的高度重新量
document.addEventListener('visibilitychange', () => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'vis', h: document.hidden })); // 背景時伺服器少推一點
  if (document.hidden) return;
  for (const f of document.querySelectorAll('.float')) f.remove(); // 背景期間沒飄完的數字
  const box = $('mons'); if (!box) return;
  for (const el of box.querySelectorAll('.mon.dying')) el.remove();
  syncMonEmpty(box);
  monMinH = 0; box.style.minHeight = '';
});

// ---------------- 畫面 ----------------
function renderBag(v) {
  $('bag').textContent = v.bagN ? `背包 ${v.bagN} 件 ≈ ₣${fmt(v.bagV)} ${bagOpen ? '▴' : '▾'}` : '背包是空的';
  { const L = Object.entries(v.bagL || {}).filter(([, q]) => q > 0), el = $('bagL'); el.hidden = !bagOpen || !v.bagN;
    const h = (v.stoneN ? `魔石 ×${v.stoneN}` : '') + (L.length ? (v.stoneN ? '・' : '') + L.map(([n, q]) => `${esc(n)} ×${q}`).join('・') : '');
    if (el.innerHTML !== h) el.innerHTML = h; }
  { const P = (v.world && v.world.packs) || [], el = $('packs'); el.hidden = !P.length;
    const h = P.map((p) => p.by ? `<div class="gold">✦ ${p.mine && p.carrier ? `${esc(p.carrier)} 背著你的背包` : p.mine ? '背著你自己的背包' : p.coop ? `背著隊友 ${esc(p.on)} 的背包` : `背著 ${esc(p.on)} 的背包`}（B${p.f}）・回地面結算</div>` : `<div class="dim">⚑ B${p.f}「${esc(p.zn)}」的背包 ≈ ₣${fmt(p.v)}<span class="small">・${p.left > 60 ? Math.round(p.left / 60) + ' 小時' : p.left + ' 分'}</span></div>`).join('');
    if (el.innerHTML !== h) el.innerHTML = h; }
}
// 加成標籤：滑過去或點一下，下面那行就寫出效果（點了會一直開著，再點一次收起）
let buffPin = null;
function buffShow(k) {
  const el = k && $('buffs').querySelector(`[data-bf="${k}"]`), tip = $('buffTip');
  for (const b of $('buffs').children) b.classList.toggle('on', b.dataset.bf === buffPin);
  tip.hidden = !el; if (el) tip.innerHTML = `<b>${esc(el.firstChild.textContent.trim())}</b>：${esc(el.dataset.d)}`;
}
document.addEventListener('mouseover', (e) => { const b = e.target.closest && e.target.closest('[data-bf]'); if (b) buffShow(b.dataset.bf); });
document.addEventListener('mouseout', (e) => { const b = e.target.closest && e.target.closest('[data-bf]'); if (b && !b.contains(e.relatedTarget)) buffShow(buffPin); });
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-bf]'); if (!b) return; buffPin = buffPin === b.dataset.bf ? null : b.dataset.bf; buffShow(buffPin || b.dataset.bf); });
// 高 SPD：引擎每 0.5s 最多出手一次，atb 扣完仍常 ≥1 → 畫面永遠 100%。戰鬥中改為每次更新從 0 脈衝到滿，讓節奏看得見。
const ATB_TICK = 0.5;
function atbItv(v) { return (v.gap || 1) * 100 / Math.max(1, v.spd || 1); }
function atbNeedsPulse(v) {
  return !v.atbLock && v.state === 'hunt' && (v.mons || []).length > 0 && v.atb >= 0.95 && atbItv(v) <= ATB_TICK + 0.05;
}
function paintAtb(v, town, trip, safe) {
  const bar = $('atbBar'), lab = $('atbLab');
  if (!bar) return;
  if (town || trip || safe) {
    bar.style.transition = ''; bar.style.width = (v.atb * 100) + '%';
    if (lab) lab.textContent = '普攻';
    return;
  }
  const itv = atbItv(v);
  if (!atbNeedsPulse(v)) {
    bar.style.transition = ''; bar.style.width = (v.atb * 100) + '%';
    if (lab) lab.textContent = '普攻';
    return;
  }
  // 實際出手節奏被 tick 卡住：標有效間隔，條從空拉到滿
  const ms = Math.round(Math.max(itv, ATB_TICK) * 1000);
  if (lab) lab.textContent = `普攻 ${ms}ms`;
  const dur = Math.min(0.42, Math.max(0.28, Math.max(itv, ATB_TICK) * 0.84));
  bar.style.transition = 'none';
  bar.style.width = '0%';
  void bar.offsetWidth;
  bar.style.transition = `width ${dur}s linear`;
  bar.style.width = '100%';
}
let lastAtm = '';
function syncAtmosphere(v) {
  if (!v || !v.loc) return;
  const f = v.loc.f || 0;
  const band = v.loc.town ? 'town' : f === 0 ? 'arena' : f === 18 ? 'rivira' : f === 50 ? 'camp'
    : f <= 12 ? 'upper' : f <= 17 ? 'mid' : f <= 27 ? 'water' : f <= 37 ? 'palace'
    : f <= 49 ? 'deep' : f <= 60 ? 'abyss' : 'starfall';
  const mons = v.mons || [];
  const boss = mons.some((m) => m.rival) ? 'rival'
    : mons.some((m) => m.boss || m.ext) ? 'lord'
    : (v.loc.zone === 'arena' && mons.length) ? 'arena' : '';
  const key = band + '|' + boss;
  if (key === lastAtm) return;
  lastAtm = key;
  document.body.dataset.band = band;
  if (boss) document.body.dataset.boss = boss; else delete document.body.dataset.boss;
}
function render(m) {
  const v = V, town = !!v.loc.town, trip = v.trip;
  syncAtmosphere(v);
  // 頂端
  once('w', m.w, () => { $('wstat').innerHTML = `在線 <b>${m.w.online}</b> ・ 狩獵中 <b>${m.w.hunting}</b> ・ 冒險者 <b>${m.w.total}</b><span class="front">最前線：B ${m.w.deepest}</span>`; });

  // 左：角色卡
  $('name').textContent = v.name; $('wtype').textContent = `「${v.wtype}」${v.raceN ? '・' + v.raceN : ''}`; $('lv').textContent = v.lv;
  const pct = v.hp / v.maxhp;
  $('hpBar').style.width = (pct * 100) + '%';
  $('hpWrap').classList.toggle('low', pct < .3);
  $('hpPct').textContent = Math.round(pct * 100) + '%';
  $('hpTxt').textContent = `${fmt(v.hp)}/${fmt(v.maxhp)}`;
  if (prevHp != null && v.hp !== prevHp && !town) float($('hpWrap'), (v.hp > prevHp ? '+' : '-') + Math.abs(v.hp - prevHp), v.hp > prevHp ? 'heal' : 'hurt');
  prevHp = v.hp;
  // 精神力、詠唱、狀態（系統 B）
  const ax = v.ax;
  if (ax) {
    $('mpBar').style.width = (ax.mp / Math.max(1, ax.maxmp) * 100) + '%';
    $('mpWrap').classList.toggle('low', ax.mp <= ax.maxmp * .1);
    $('mpTxt').textContent = `MP ${ax.mp}/${ax.maxmp}`;
    $('mdTxt').textContent = ax.md ? `Mind Down ${ax.md} 秒` : '';
    $('chantWrap').hidden = !ax.chant;
    if (ax.chant) { $('chantBar').style.width = (ax.chant.pct * 100) + '%'; $('chantTxt').textContent = `詠唱「${ax.chant.n}」 ${ax.chant.left}s`; }
    once('pst', ax.st, () => {
      $('pSt').innerHTML = ax.st.map((s) => {
        const ic = s.bad ? '☠' : (s.k === 'shield' || s.k === 'cover' || s.k === 'guard' || s.k === 'wall' || s.k === 'warden' || s.k === 'fortc') ? '🛡' : (s.k === 'regen' || s.k === 'holy') ? '💚' : '✨';
        return `<span class="${s.bad ? 'bad' : 'buff'}" title="${esc(s.d || (s.bad ? '負面狀態' : '增益效果'))}">${ic} ${esc(s.n)}${s.t != null ? ' ' + s.t + 's' : ''}</span>`;
      }).join('');
    });
  }
  const st = v.stair;
  $('expBar').style.width = (st ? st.pct : 100) + '%';
  {
    const mapP = st && st.map && st.pct < 99 ? '照著遠征的地圖・' : '';
    const walk = st && (st.pct < 30 ? '大半還沒走過' : st.pct < 70 ? '摸熟了一半' : null);
    let expS = '整座地下城都走遍了。';
    if (st && st.lord && st.lord.alive === 0) {
      // 全城王已倒：講清楚「王不在了」，別跟「還要找樓梯／還要打王」混在一起
      expS = st.pct >= 99
        ? (st.lock ? `B${st.f} ${st.lord.n}已倒下，往下的路找到了，但公會不准 Lv.1 進中層。` : `B${st.f} ${st.lord.n}已倒下，往下的路通了。`)
        : `B${st.f} ${st.lord.n}已被打倒（現在不在）；還得摸清往下的路${walk ? `——${walk}` : '——快找到了'}。`;
    } else if (st && st.lord) {
      expS = st.lord.found
        ? `B${st.f} 找到了${st.lord.room}。${st.lord.n}擋在往下的路上——打倒牠才能下去。`
        : `B${st.f} ${walk || `快找到${st.lord.room}了`}`;
    } else if (st) {
      expS = st.pct >= 99
        ? (st.lock ? `B${st.f} 往下的樓梯找到了，但公會不准 Lv.1 進中層。` : `B${st.f} 往下的樓梯找到了。`)
        : `B${st.f} ${walk || '快找到往下的樓梯了'}`;
    }
    $('expTxt').textContent = mapP + expS;
  }
  $('expTxt').title = st ? `探索 ${st.pct}%` : '';
  $('incH').textContent = v.incH ? `+₣${fmt(v.incH)}/h` : '';
  // 偉業：夠＋至少一項能力到 D；Lv.4 起還要過隱藏關卡；顯示永不超過分母
  if (v.excNeed) {
    const excShow = Math.min(v.exc, v.excNeed);
    const softNeed = v.excCap != null ? v.excCap : v.excNeed;
    const a = Math.min(1, excShow / v.excNeed), softFull = excShow >= softNeed;
    const b = Math.min(1, v.best / v.lvStat);
    const ready = !!(v.statsReady || b >= 1);
    $('excBar').style.width = (Math.min(a, b) * 100) + '%';
    $('excBar').parentNode.classList.toggle('ready', v.canLv);
    setH($('excTxt'), (() => {
      const g = v.lvGate;
      if (v.canLv) return v.tactic && v.tactic.lvHold ? '<span class="gold">★ 恩惠已經可以升級了。你請主神再等等。</span>' : '<span class="gold">★ 背上的恩惠在發燙，該回去讓主神看看了。</span>';
      if (g && g.need && !g.cleared && g.near) {
        const go = g.floor ? ` <button type="button" class="btn small" data-go="${g.floor}:main">前往</button>` : '';
        return `${lvb(v.lv, v.tier || 0)} <span class="dim">偉業 ${excShow}/${v.excNeed}・${esc(g.wait || '有人在等你')}${g.floor ? `（B${g.floor}）` : ''}${go}</span>`;
      }
      if (g && g.need && !g.cleared && g.grind) {
        return `${lvb(v.lv, v.tier || 0)} <span class="dim">偉業 ${excShow}/${v.excNeed}・${esc(g.grindMsg || '最高能力還不到 D，還需要多磨練。')}</span>`;
      }
      const gateLv = (v.lv || 1) >= 4;
      const needLine = gateLv
        ? (softFull ? (ready ? '，還差過關' : '，還差一項能力到 D') : (ready ? '，還差偉業' : '，還差偉業與能力'))
        : (a >= 1 ? '，再鍛鍊一項能力到 D' : b >= 1 ? '，還差偉業' : '');
      return `${lvb(v.lv, v.tier || 0)} <span class="dim">偉業 ${excShow}/${v.excNeed}・最高能力 ${v.best}/${v.lvStat}${needLine}</span>`;
    })());
    $('excTxt').title = `偉業 ${excShow}/${v.excNeed}・最高能力 ${v.best}/${v.lvStat}（D）`;
  } else { $('excBar').style.width = '100%'; $('excTxt').textContent = '已經到最高等級。'; }
  // Y1：點側欄的恩惠，看最近刻下的偉業
  { const L = v.excLog || [], el = $('excLog'); $('excTxt').style.cursor = 'pointer';
    const rv = v.rival, lg = v.lvGate, key = JSON.stringify([L, rv && rv.n, rv && rv.grow, lg && lg.cleared, lg && lg.near, lg && lg.grind, lg && lg.fight, lg && lg.cdDays]); if (el.dataset.k !== key) { el.dataset.k = key;
      const gateLine = (() => {
        if (!lg || !lg.need || lg.cleared) return '';
        if (lg.fight) return `<div class="dim mt">交手中${lg.stripPas ? '・被動關閉中' : ''}</div>`;
        if (lg.cdDays) return `<div class="dim mt">對方暫時不在（約 ${lg.cdDays} 個世界日）</div>`;
        if (lg.grind) return `<div class="dim mt">${esc(lg.grindMsg || '最高能力還不到 D，還需要多磨練。')}</div>`;
        if (!lg.near) return '';
        const go = lg.floor ? ` <button type="button" class="btn small" data-go="${lg.floor}:main">前往</button>` : '';
        return `<div class="dim mt">${esc(lg.wait || '有人在等你')}${lg.floor ? `（B${lg.floor}）` : ''}${go}${lg.stripPas ? '・被動關閉中' : ''}</div>`;
      })();
      el.innerHTML = '<div class="dim">最近刻在恩惠上的事蹟</div>' + (L.length ? L.map((e) => `<div class="${e.weak ? 'dim' : ''}">${e.weak ? '☆' : '★'} ${esc(e.why)}${Number.isFinite(e.n) ? `（+${e.n}）` : ''}<span class="dim">${new Date(e.t).toTimeString().slice(0, 5)}</span></div>`).join('') : '<div class="dim small pempty">還沒有。打贏稀有怪、強化種、樓層主或參加戰爭遊戲等，會刻在這裡（手冊「偉業」有各種拿法）。</div>')
        + gateLine
        + (rv ? `<div class="dim mt">黑角：交手 ${rv.n} 次・贏 ${rv.w}・被放過 ${rv.l}${rv.grow > 0 ? `・比初次交手時強了 ${rv.grow}%` : ''}${rv.titles && rv.titles.length ? `・${rv.titles.map(esc).join('、')}` : ''}</div>` + rv.log.slice(0, 4).map((e) => `<div class="dim">${{ win: '★ 贏了', lose: '☆ 被放過', flee: '・退開' }[e.res] || e.res}（Lv${e.lv}・B${e.f}・${Math.round(e.dur / 60) || 1} 分鐘）</div>`).join('') : '') + '<div class="dim">（手冊「偉業」有各種拿法）</div>'; } }
  $('money').textContent = fmt(v.money); $('potions').textContent = v.potions; $('potions').title = v.potStash ? `家裡還有 ${v.potStash} 瓶` : '';
  renderBag(v);
  // 隊伍（現在只有自己）
  // 隊伍卡：組隊模組（party_ui.js）設了 OI.ownsParty 就交給它畫
  if (!window.OI || !OI.ownsParty) {
  $('mName').textContent = v.name;
  $('mSub').textContent = `Lv${v.lv} ・ ${STATE[v.state] || v.state}`;
  $('mHp').style.width = (pct * 100) + '%';
  $('mHpTxt').textContent = `HP ${fmt(v.hp)} / ${fmt(v.maxhp)}`;
  }
  // 恩惠
  once('st', [v.st, v.pend, v.atk, v.def, v.spd, v.spdExtra], () => {
    let h = '', sum = 0;
    for (const k of Object.keys(STATN)) {
      const s = v.st[k], p = v.pend[k]; sum += p;
      h += `<span>${STATN[k]}</span><span class="rank">${RANKS[Math.min(9, Math.floor(s / 100))]}</span><span>${s}</span><span>${p ? `<span class="up">+${p}</span>` : ''}</span>`;
    }
    $('stats').innerHTML = h;
    $('pendSum').textContent = sum ? `待更新 +${sum}` : '';
    const overParts = [];
    if (v.spdOver > 0.005) overParts.push(`+${Math.round(v.spdOver * 100)}%`);
    if (v.spdExtra > 0) overParts.push(`連斬+${v.spdExtra}`);
    const over = overParts.length ? ` <span class="dim small" title="超過出手軟頂的速度：攻擊／魔攻 +${Math.round((v.spdOver || 0) * 100)}%${v.spdExtra ? `；多怪時同瞬間額外疾影連斬 +${v.spdExtra} 擊` : ''}">(${overParts.join('・')})</span>` : '';
    $('combat').innerHTML = `<span>攻擊<b>${Math.round(v.atk)}</b></span><span>防禦<b>${Math.round(v.def)}</b></span><span>速度<b>${v.spd}</b>${over}</span>`;
  });
  once('skills', [v.skills, v.dev, v.lv, v.base], () => {
    let h = '';
    if (v.lv > 1) h += `<div class="dim small carry">升級前累積：${Object.keys(STATN).map((k) => STATN[k][0] + v.base[k]).join(' ')}</div>`;
    if (v.dev.length) h += `<div class="cardh small">發展能力</div>` + v.dev.map((d) => `<div class="skill on"><b>${esc(d.n)}</b> <span class="dim small">${esc(d.d)}</span></div>`).join('');
    const on = v.skills.filter((s) => s.on), off = v.skills.filter((s) => !s.on);
    h += `<div class="cardh small">技能 <span class="dim">${on.length}/${v.skills.length}</span></div>`;
    h += on.map((s) => `<div class="skill on"><b>【${esc(s.n)}】</b> <span class="dim small">${esc(s.d)}</span></div>`).join('');
    if (off.length) {
      const hasReady = off.some((s) => s.ready), skOpen = store('oi_sklock', '0') === '1';
      h += `<details class="sk-locked" data-keep="oi_sklock" ${skOpen ? 'open' : ''}><summary class="dim small">未解鎖技能（${off.length}）${hasReady ? ' <span class="gold">★ 可更新看看</span>' : ''} <span class="chev"></span></summary>` +
        off.map((s) => `<div class="skill off"><span>？？？</span> <span class="dim small">${esc(s.hint)}</span>${s.ready ? '<span class="gold small"> 更新恩惠看看</span>' : s.pct >= 50 ? `<span class="dim small"> ${s.pct}%</span>` : ''}</div>`).join('') +
        '</details>';
    }
    $('skills').innerHTML = h;
  });
  renderEv(v);
  renderDev(v);

  // 中：行動頁
  const fn = (f) => f ? `B${f}` : '地面';
  setH($('where'), trip ? `<span class="fl">移動中</span> ・ <span class="an">${fn(trip.from)} → ${fn(trip.to)}</span>`
    : town ? '<span class="fl">地面</span> ・ <span class="an">巴別塔廣場</span>' : `<span class="fl">${v.loc.f === 0 ? '地面' : `第 ${v.loc.f} 層`}</span> ・ <span class="an">${esc(v.area.n)}</span>`);
  $('trait').textContent = trip ? `${trip.at > 0 && trip.at !== trip.from ? `正經過 B${trip.at}。` : ''}${trip.ev ? trip.ev : trip.to > trip.from ? '沿著樓梯往下走。' : '背著戰利品往上走。'}` : town ? '巴別塔下人來人往，冒險者的喧鬧聲從四面八方湧來。' : (v.area.d || '一般的地下城通道。') + (v.world && v.world.eco ? ' ' + v.world.eco : '') + (v.world && v.world.xenos && v.world.xenos.room ? ` ${v.world.xenos.room.who}說過：B${v.world.xenos.room.f}「${v.world.xenos.room.zn}」後面有縫。` : '') + (v.world && v.world.carry && v.world.carry.length ? ` 帶著：${v.world.carry.map((x) => `${x.n}×${x.q}`).join('、')}。` : '');
  const at = !town && !trip ? v.area.t : null, safe = at === 'safe';
  $('danger').textContent = trip ? '' : town ? '安全' : at === 'safe' ? '安全樓層' : at === 'boss' ? (v.bx && !v.bx.alive ? '樓層主（已討伐）' : '樓層主') : at === 'spring' ? '較安全' : at ? '危險' : '一般';
  $('danger').className = 'dtag small ' + (trip ? '' : town || safe || at === 'spring' ? 'safe' : at === 'boss' || (at && at !== 'spring') ? 'risk' : '');
  $('trip').hidden = !trip;
  if (trip) { $('tripTxt').textContent = `還要 ${trip.left >= 60 ? `${Math.floor(trip.left / 60)} 分 ${String(Math.round(trip.left % 60)).padStart(2, '0')} 秒` : `${Math.round(trip.left)} 秒`}`; $('tripBar').style.width = ((1 - trip.left / Math.max(1, trip.total)) * 100) + '%'; }
  $('state').textContent = safe && v.state === 'hunt' ? `在${v.area.n}歇腳` : STATE[v.state] || v.state;
  // 樓層主戰只有牠一隻時：大血條（party_ui.js）就夠了，怪物區不要留一塊空白
  $('mons').hidden = town || !!trip || safe || !!(v.bf && !v.mons.some((m) => !m.ext) && !monEls.size); $('town').hidden = !town;
  if (town) renderTown(v); else if (!trip && !safe) renderMons(v);
  paintAtb(v, town, trip, safe);
  $('drinkN').textContent = v.potions;
  $('actBar').hidden = town || !!trip; // 地面、移動中沒有戰鬥：普攻條和戰鬥按鈕整列藏起來
  // 安全樓層（里維拉）沒有怪：只留「回地面」
  $('actBar').classList.toggle('safe', !!safe);
  $('drinkBtn').disabled = town || !!trip || !v.potions || v.hp >= v.maxhp;
  $('townBtn').disabled = town || !!trip;
  $('huntBtn').hidden = town || !!trip;
  $('huntBtn').textContent = v.hunt ? '▶ 自動狩獵中' : '▷ 自動狩獵：關';
  $('huntBtn').classList.toggle('on', v.hunt);
  // 身上的加成：即時戰鬥增益、世界的祝福、吃過的餐點、秘藥、奇遇、眷族與羈絆光環（滑過或點擊看詳細效果）
  { const w = v.world || {}, B = [];
    // 即時戰鬥 Buff（自己開的／隊友套的護盾、援護、戰意、再生…）醒目標示在行動列
    for (const s of (v.ax && v.ax.st) || []) {
      if (s.bad) continue;
      const ic = (s.k === 'shield' || s.k === 'cover' || s.k === 'guard' || s.k === 'wall' || s.k === 'warden' || s.k === 'fortc') ? '🛡' : (s.k === 'regen' || s.k === 'holy') ? '💚' : '✨';
      B.push(['cb_' + s.k, `${ic} ${s.n}`, s.t != null ? `${s.t}s` : '', s.d || '戰鬥增益中。']);
    }
    if (w.wb) B.push(['wb', `✦ 世界的祝福${w.wb.m > 1 ? '・強' : ''}`, w.wb.min >= 60 ? `${Math.floor(w.wb.min / 60)} 時 ${w.wb.min % 60} 分` : `${w.wb.min} 分`, w.wb.d]);
    if (w.meal) B.push(['meal', `🍲 ${w.meal}`, '', w.mealD]);
    for (const mx of v.mixOn || []) B.push(['mix_' + mx.k, `🧪 ${mx.n}`, `${mx.min} 分`, mx.d]);
    if (v.curio && v.curio.buff) B.push(['curio', `🕯 ${v.curio.buff.n}`, `${v.curio.buff.left} 分`, '迷宮奇遇帶來的限時祝福效果。']);
    if (w.perk) B.push(['perk', `🏛 ${w.perk.n}`, '', w.perk.d]);
    if (w.sq && w.sq.buff) B.push(['sqbuff', `⚑ ${w.sq.buff.n}`, w.sq.buff.t, w.sq.buff.d]);
    if (w.sq && w.sq.fieldBuff) B.push(['sqfield', `⚑ ${w.sq.fieldBuff.n}`, '', w.sq.fieldBuff.d]);
    // 誓約戀人／過命隊友隨行中光環提示
    if (!town && v.px && v.px.mem && v.px.mem.length && OI.bondOf) {
      const lov = v.px.mem.find((a) => !a.ko && (OI.bondOf(a.id) || {}).isLover);
      if (lov) B.push(['blov', `💍 ${lov.n} 同行`, '', '誓約戀人隨行中：攻防血量默契加成，且每趟觸發一次「誓約守護」擋下致命一擊！']);
      else {
        const sw = v.px.mem.find((a) => !a.ko && ((OI.bondOf(a.id) || {}).tierLv || 0) >= 3);
        if (sw) B.push(['bsw', `✨ 過命連攜`, '', `${sw.n} 與你為過命之交，戰鬥中可自動觸發雙人合體連攜技！`]);
      }
    }
    once('buffs', B, () => {
      $('buffs').innerHTML = B.map(([k, n, t, d]) => {
        const cls = k.startsWith('cb_') ? 'cbuff' : k.startsWith('mix_') ? 'mixb' : k;
        return `<span class="bf ${cls}${buffPin === k ? ' on' : ''}" data-bf="${k}" data-d="${esc(d || '')}" tabindex="0">${esc(n)}${t ? ` <small>${esc(t)}</small>` : ''}</span>`;
      }).join('');
      if (buffPin && !B.some(([k]) => k === buffPin)) buffPin = null;
      buffShow(buffPin); });
    // 地面、移動中：沒有戰鬥按鈕，但身上有加成的話還是留著這一列給標籤
    if (town || trip) $('actBar').hidden = !B.length;
    $('actBar').classList.toggle('calm', !!(town || trip)); }
  once('route', [v.loc, v.floors, v.stair && v.stair.pct, v.stair && v.stair.lord && v.stair.lord.alive, v.bx ? v.bx.alive : null], () => renderRoute(v));
  once('here', m.here, () => {
    $('hereN').textContent = m.here.length;
    $('here').innerHTML = m.here.length ? m.here.map((p) => `<div class="person"${p.tip ? ` title="${esc(p.tip)}"` : ''}><span>${esc(p.n)}</span><span class="sp"></span><span class="dim">${esc(p.sub || STATE[p.st] || '')}</span></div>`).join('') : '<div class="dim small pempty">這一層現在沒有其他人。邀請真人要同層（或都在地面）；家人可在「編組」帶下去。</div>';
  });
  try { renderTab(v); } catch (e) { uiErr('tab:' + tab, e); }
  for (const f of EXT.always) try { f(v, m); } catch (e) { uiErr('always', e); }
}
// 畫面出錯：印在主控台，也告訴伺服器（伺服器記錄看得到朋友的瀏覽器哪裡壞了；同一種錯只回報一次）
const uiErrSeen = new Set();
function uiErr(where, e) {
  console.error(e);
  const s = `${where}: ${e && e.stack || e}`.slice(0, 1200), k = s.split('\n').slice(0, 2).join('|');
  if (uiErrSeen.has(k)) return; uiErrSeen.add(k);
  try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'cerr', s })); } catch (_) { /* */ }
}

// 異常事態的橫幅：牛頭人要選迎戰／逃跑
function renderEv(v) {
  const e = v.ev, box = $('evBox');
  box.hidden = !e || !!v.loc.town || !!v.trip;
  if (box.hidden) { keys.ev = ''; return; }
  // 倒數另外更新，按鈕才不會每秒被換掉（點不到）
  once('ev', { ...e, t: e.t != null, kills: null }, () => {
    box.className = 'evbox' + (e.ask ? ' ask' : '');
    box.innerHTML = `<div class="evh"><b>【異常事態】${esc(e.n)}</b><span class="sp"></span>${e.t != null ? '<span class="evt"></span>' : ''}</div>
      <div class="small">${esc(e.d)}<span class="evk"></span></div>
      ${e.ask ? `<div class="row"><button class="btn danger-b" data-act="evans" data-ans="fight">迎戰</button><button class="btn" data-act="evans" data-ans="flee">逃跑</button><span class="dim small">沒選的話自動：${e.def === 'fight' ? '迎戰' : '逃跑'}</span></div>` : ''}`;
  });
  const t = box.querySelector('.evt'); if (t) t.textContent = e.t + ' 秒';
  const k = box.querySelector('.evk'); if (k) k.textContent = e.kills != null ? ` ・ 已打倒 ${e.kills} 隻` : '';
}
// 升級：選一個發展能力
function renderDev(v) {
  $('devModal').hidden = !v.devPick;
  if (!v.devPick) { keys.dev = ''; return; }
  once('dev', v.devPick, () => {
    const god = (v.world && v.world.godN) || '主神';
    $('devModal').innerHTML = `<div class="mbox devbox" role="dialog" aria-label="升級：選一個發展能力"><div class="dim small">恩惠更新・升級</div><div class="lvbig">Lv.${v.lv}</div>
      <div>${esc(god)}：「恭喜你，升級了！新的發展能力，選一個吧。」</div><div class="dim small">一旦選了，就沒有回頭路。</div>
      <div class="devs">${v.devPick.map((d) => `<button class="btn" data-act="dev" data-k="${d.k}"><b>${esc(d.n)}</b><small>${esc(d.d)}</small></button>`).join('')}</div></div>`;
    setTimeout(() => { const b = $('devModal').querySelector('button'); if (b) b.focus(); });
  });
}

let potQty = 10;
function renderTown(v) {
  const pendN = Object.values(v.pend).reduce((a, b) => a + b, 0), c = v.potCost;
  const matN = Object.values(v.mats).reduce((a, b) => a + b, 0), matV = CAT ? Object.entries(v.mats).reduce((a, [n, q]) => a + (CAT.rmat && CAT.rmat[n] ? 0 : (CAT.matPrice[n] || 0) * Math.max(0, q - ((v.matKeep || {})[n] || 0))), 0) : 0;
  once('town', [v.money, v.bagN, v.bagV, pendN, v.mats, !!CAT, v.quest, v.canLv, !!(v.tactic && v.tactic.lvHold)], () => {
    const focused = document.activeElement && document.activeElement.id === 'potN';
    $('town').innerHTML = `
      <div class="tile shop guild"><span class="ic">⚖</span><b>公會</b><small>魔石 ${v.stoneN} 個・倉庫素材 ${matN} 個</small>
        <div class="row"><button class="btn" data-sell="stones" ${v.stoneN ? '' : 'disabled title="身上沒有魔石"'}>換魔石 ₣${fmt(v.bagV)}</button><button class="btn" data-sell="mats" ${matV ? '' : `disabled title="${matN ? '剩下的都是訂做要用的素材' : '倉庫沒有素材'}"`}>賣素材 ₣${fmt(matV)}</button></div>
        ${v.quest ? `<div class="row"><small>任務「${esc(v.quest.n)}」${v.quest.have}/${v.quest.need}</small>${v.quest.done ? '<button class="btn" data-act="quest">領獎勵</button>' : ''}</div>` : ''}</div>
      <button class="tile" data-tabgo="shop"><span class="ic">⚒</span><b>商店</b><small>九格裝備・訂做</small></button>
      <button class="tile" data-tabgo="forge"><span class="ic">✧</span><b>工坊</b><small>強化・神匠進化</small></button>
      <button class="tile ${pendN || v.canLv ? 'hot' : ''}" data-a="update" ${pendN || (v.canLv && !v.tactic?.lvHold) ? '' : 'disabled'}><span class="ic">✦</span><b>主神</b><small>${v.canLv && !v.tactic?.lvHold ? `更新恩惠，升到 Lv.${v.lv + 1}` : pendN ? `更新恩惠 +${pendN}` : '沒有待更新的能力'}</small></button>${v.canLv && v.tactic && v.tactic.lvHold ? `<button class="tile hot" data-a="lvup"><span class="ic">★</span><b>升級</b><small>請主神現在替你升到 Lv.${v.lv + 1}</small></button>` : ''}
      <div class="tile shop"><span class="ic">⚗</span><b>藥舖</b><small>回復藥水 ₣${c}</small>
        <form class="row" id="buyForm"><input type="number" id="potN" min="1" max="9999" value="${potQty}"><button class="btn">買</button><button type="button" class="btn" id="potMax">最多</button></form>
        <small id="potCost"></small>${v.pouch ? `<div class="row"><small>${esc(v.pouch.n)}，能多塞五瓶。</small><button type="button" class="btn" data-a="pouch">₣${fmt(v.pouch.cost)}</button></div>` : ''}</div>
      <button class="tile" data-go="${v.maxFloor}:${v.floors[v.maxFloor - 1].areas[0].k}"><span class="ic">⇣</span><b>下地下城</b><small>直接去 B${v.maxFloor}</small></button>`;
    const inp = $('potN');
    const cost = () => { const n = Math.max(0, Math.floor(+inp.value || 0)); potQty = n || potQty; $('potCost').textContent = n ? `共 ₣${fmt(n * c)}${n * c > V.money ? '（不夠）' : ''}` : ''; };
    inp.oninput = cost; cost();
    $('potMax').onclick = () => { inp.value = Math.max(1, Math.floor(V.money / c)); cost(); };
    $('buyForm').onsubmit = (e) => { e.preventDefault(); const n = Math.floor(+inp.value || 0); if (n > 0) cmd('buy', { n }); };
    if (focused) { inp.focus(); inp.select(); }
  });
}

// 路線：照 SAO 的文字路線，一層一層列出區域、等級範圍、特性
// 樓層按段落收合：目前位置和最前線所在的段落預設打開，其他收起來；自己開關過的就照你的
const SEGS = [[1, 12, '上層'], [13, 18, '中層'], [19, 24, '大樹迷宮'], [25, 27, '巨蒼瀑布'], [28, 36, '下層'], [37, 37, '白宮'], [38, 48, '深層'], [49, 50, '摩伊特拉・深層營地'], [51, 55, '無圖・回聲迷宮'], [56, 60, '無圖・紫晶裂縫'], [61, 65, '無圖・沉鐘古城'], [66, 70, '無圖・墜星之淵']];
const segOpen = {}; let routeH = '';
function renderRoute(v) {
  let h = '';
  const segOf = (f) => SEGS.find(([lo, hi]) => f >= lo && f <= hi) || [f, f, ''];
  const top = Math.max(...v.floors.map((F) => F.f)), hereF = v.loc.town ? 0 : v.loc.f;
  let cur = null;
  // 深的在上面（未解鎖的下一層在最上面），跟 SAO 一樣目前位置附近一眼看得到
  for (const F of [...v.floors].reverse()) {
    const S = segOf(F.f), key = S[0] + '-' + S[1];
    if (cur !== key) {
      if (cur) h += '</details>';
      cur = key;
      const auto = (hereF >= S[0] && hereF <= S[1]) || (top >= S[0] && top <= S[1]);
      const open = segOpen[key] ?? auto;
      h += `<details class="rseg" data-seg="${key}" ${open ? 'open' : ''}><summary class="rsegh">B${S[0]}${S[1] > S[0] ? '–' + Math.min(S[1], top) : ''}　${esc(S[2])}${hereF >= S[0] && hereF <= S[1] ? '<span class="cur">⌂</span>' : ''}</summary>`;
    }
    if (!F.open) {
      h += `<div class="rt lock"><span class="mk">×</span><span class="an">B${F.f} ${esc(F.n)}</span><span class="cur">${(() => {
        const L = v.stair && v.stair.lord;
        if (L && L.alive === 0) return `${esc(L.n)}已倒下；還要探索往下的路。`;
        if (L) return L.found ? `${esc(L.n)}擋在路上。` : `還沒找到${esc(L.room)}。`;
        if (v.stair && v.stair.lock && v.stair.pct >= 99) return '公會不准 Lv.1 進中層。';
        return '還沒找到下去的樓梯。';
      })()}</span></div>`;
      continue;
    }
    h += `<div class="rfloor">B${F.f}<small>${esc(F.n)}</small></div>`;
    for (const a of F.areas) {
      const here = !v.loc.town && v.loc.f === F.f && v.loc.zone === a.k;
      // 安全樓層沒有怪，不寫 Lv；樓層主的房間標出牠現在的狀態
      const lv = a.safe ? '' : `<span class="lvr" >危險度 ${a.lo === a.hi ? a.lo : a.lo + '–' + a.hi}</span>`;
      const tag = a.safe ? '<span class="tr safe">安全樓層・沒有怪物</span>' : a.boss ? `<span class="tr risk">樓層主${v.bx ? v.bx.alive ? `・${esc(v.bx.n)}` : '（已討伐）' : ''}</span>` : a.s ? `<span class="tr">${esc(a.s)}</span>` : '';
      h += `<div class="rt ${here ? 'here' : ''} ${a.rare ? 'rare' : ''}" data-go="${F.f}:${a.k}" title="${esc(a.d || '')}" tabindex="0" role="button"><span class="mk">${here ? '⌂' : a.rare ? '✧' : '·'}</span><span class="an">${esc(a.n)}</span>${lv}${tag}${here ? '<span class="cur">← 目前位置</span>' : ''}</div>`;
    }
  }
  if (cur) h += '</details>';
  if (h === routeH) return; // 沒變就不重畫（開關狀態、捲動都不會被打斷）
  routeH = h;
  $('route').innerHTML = h;
}
document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.matches && d.matches('details.rseg')) { segOpen[d.dataset.seg] = d.open; routeH = ''; } }, true);

// ---------------- 裝備（SAO 式九格）、背包、比較、角色數值 ----------------
const stoneLi = {}; // 磨石這類要挑屬性的：記住你上次挑的那一條（用完不要跳回第一條）
let G = null, sel = null, invSlot = 'all', enhN = 1, enhB = 0, invSort = store('oi_isort', 'q'), cmpOff = false, statOpen = null;
// 等級徽章：Lv.N ＋ 同一級裡的成熟度（0 白 → 1 綠 → 2 藍 → 3 紫 → 4 金，星星 1–5）
const TIERN = ['剛升上這一級', '開始站穩', '這一級的中堅', '這一級的好手', '這一級的頂尖'];
const lvb = (lv, t = 0) => `<span class="lvb t${t}" title="Lv.${lv}・${TIERN[t] || ''}">Lv.${lv}<i>${'★'.repeat(t + 1)}</i></span>`;
const QN = (q) => (CAT && CAT.quality[q] ? CAT.quality[q].n : q);
const SN = (s) => (CAT ? CAT.slotN[s] : s);
const iname = (it) => esc(it.n) + (it.plus ? ` <span class="plus">+${it.plus}</span>` : '');
const allItems = () => (G ? [...Object.values(G.eq).filter(Boolean), ...G.inv] : []);
const findIt = (id) => allItems().find((x) => x.id === id);
// 武器：非基本型寫「細劍（劍）」（R2）
const formN = (it) => { const L = (CAT.wform || {})[it.sub] || [], f = it.form && L.find(([k]) => k === it.form); return f && f !== L[0] ? `${f[1]}（${CAT.wtype[it.sub]}）` : CAT.wtype[it.sub]; };
const subN = (it) => (it.slot === 'weapon' && CAT.wtype[it.sub] ? formN(it) + (it.twoHand ? '・雙手' : '') : SN(it.slot));
const srcN = (it) => (it.f ? `B${it.f} 掉落` : it.shop ? '商店貨' : '訂做');
// 數字格式（UI_GUIDE.md 第 6 節）：整數千分位、百分比一位小數、差值一律帶正負號，減號用「−」
const sgn = (d, s) => (d > 0 ? '+' : d < 0 ? '−' : '±') + s;
const NF = {
  i: { v: (x) => fmt(x), d: (x) => fmt(Math.abs(x)), eps: .5 },
  f1: { v: (x) => (Math.round(x * 10) / 10).toFixed(1), d: (x) => Math.abs(Math.round(x * 10) / 10).toFixed(1), eps: .05 },
  p: { v: (x) => (Math.round(x * 1000) / 10).toFixed(1) + '%', d: (x) => (Math.abs(Math.round(x * 1000) / 10)).toFixed(1) + '%', eps: .0005 },
  p2: { v: (x) => (Math.round(x * 10000) / 100).toFixed(2) + '%', d: (x) => (Math.abs(Math.round(x * 10000) / 100)).toFixed(2) + '%', eps: .00005 },
  s: { v: (x) => x.toFixed(2) + ' 秒', d: (x) => Math.abs(x).toFixed(2) + ' 秒', eps: .005 },
};
// 角色數值的定義：[key, 名稱, 格式, 一定顯示, 越低越好, 說明]
const SGROUPS = [
  ['攻擊', [['dps', '每秒傷害', 'f1', 1, 0, '估計值：攻擊 ÷ 出手間隔 × 暴擊期望，不含武技、副手追擊'], ['atk', '攻擊', 'f1', 1, 0, '每一下的基本傷害（已含武器的出手間隔倍率）'],
    ['matk', '魔攻', 'f1', 1, 0, '魔法的傷害'], ['spd', '速度', 'i', 1, 0, '行動條累積的快慢（140 以上平滑漸近以保留武器節奏）；超過軟頂會轉成攻擊／魔攻、精準暴率、身法迴避與群怪疾影連斬'], ['itv', '出手間隔', 's', 1, 1, '依有效攻速與武器節奏估算的出手間隔（最短 0.5 秒）'], ['dex', '命中', 'i', 1, 0, '打中怪的機率跟這個有關'],
    ['crit', '暴擊率', 'p', 1, 0, ''], ['critDmg', '暴擊傷害', 'p', 1, 0, '暴擊時多打的比例'], ['pen', '無視防禦', 'p', 0, 0, ''], ['aoe', '範圍傷害', 'p', 0, 0, '']]],
  ['防禦', [['def', '防禦', 'f1', 1, 0, '平滑比例減傷（最高減傷 78%，高攻深層下依然穩定有效；高防防具同步撐高深層血池）'], ['block', '格擋率', 'p', 0, 0, ''], ['dr', '減傷', 'p', 0, 0, ''], ['ev', '迴避加成', 'p', 0, 0, '裝備給的迴避；實際迴避還看速度和命中']]],
  ['生存', [['maxhp', 'HP', 'i', 1, 0, '體力與防具防禦共同撐起（深層防具會額外補齊實戰血池）'], ['maxmp', '精神力', 'i', 1, 0, '剩不到 10% 會 Mind Down'], ['regen', '自然回復', 'p2', 0, 0, '戰鬥中每秒回復最大 HP 的比例'], ['kheal', '擊殺回復', 'i', 0, 0, ''], ['potK', '藥水回復量', 'p', 0, 0, '']]],
  ['輔助', [['travel', '移動速度', 'p', 0, 0, '上下樓梯的時間縮短'], ['lure', '引怪', 'p', 0, 0, '怪出現得比較快'], ['val', '賣價', 'p', 0, 0, ''], ['restK', '休息回復', 'p', 0, 0, ''], ['idleK', '閒置回復', 'p', 0, 0, ''], ['masteryK', '熟練度', 'p', 0, 0, '武器熟練度成長加快']]],
];
const SDEF = Object.fromEntries(SGROUPS.flatMap(([, L]) => L.map((d) => [d[0], d])));
// 衍生數值：每秒傷害、出手間隔、戰力
// 戰力只是比較用的參考值：每秒傷害 ×1.1 ＋ 防禦 ×2 ＋ HP ×0.15（用每秒傷害而不是每下的攻擊，大劍才不會被高估）
const POW_TIP = '戰力＝每秒傷害×1.1＋防禦×2＋HP×0.15，只是方便比較的參考值；暴擊、速度算在每秒傷害裡，輔助類的不算。';
function derive(s) {
  if (!s) return null;
  const gap = s.gap || 1, spd = Math.max(1, s.spd || 1);
  const soft = s.spdSoft != null ? s.spdSoft : 200 * gap;
  const spdCurve = s.effSpd != null ? s.effSpd : (spd <= 140 ? spd : 140 + 70 * Math.log2(1 + (spd - 140) / 140));
  const spdEff = Math.min(spdCurve, soft);
  const dps = s.atk / gap * spdEff / 100 * (1 + Math.min(1, s.crit || 0) * (s.critDmg || 0));
  return { ...s, dps, itv: Math.max(.5, gap * 100 / Math.max(1, spdEff)), pow: dps * 1.1 + s.def * 2 + s.maxhp * .15 };
}
const diffOf = (k, a, b) => { const f = NF[SDEF[k] ? SDEF[k][2] : 'i'], d = (b[k] || 0) - (a[k] || 0); return Math.abs(d) < f.eps ? 0 : d; };
const better = (k, d) => (SDEF[k] && SDEF[k][4] ? d < 0 : d > 0);

// ---- 換裝預覽：跟伺服器要「換上／卸下之後」的完整戰鬥數值 ----
const PV = new Map(), PVP = new Map(); // 結果、還在等的（key → 送出時的版本）
let pvSig = '', pvInv = -1, pvAt = 0, pvLive = 0;
const pvKey = (id, off) => id + (off ? '|o' : '');
function pvSync(v) {
  if ((tab !== 'gear' && tab !== 'shop') || !G || !CAT || !ws || ws.readyState !== 1) return;
  shopPv = tab === 'shop';
  const now = Date.now(), sig = JSON.stringify([v.invVer, v.st, v.lv, v.maxhp, Math.round(v.def), v.spd, v.ax && v.ax.sn]);
  // 換裝備立刻重算；只有能力值、buff 變了，最快 4 秒一次
  if (sig !== pvSig && (v.invVer !== pvInv || now - pvAt > 4000)) { pvSig = sig; pvInv = v.invVer; pvAt = now; }
  const want = [...Object.values(G.eq).filter(Boolean).map((it) => [it.id, false]), ...G.inv.map((it) => [it.id, false])];
  const s = sel && findIt(sel), offs = s && !s.worn && s.offOk ? [s.id] : [];
  for (const id of offs) want.push([id, true]);
  if (shopPv) for (const g of CAT.gear) if (g.src === 'shop' || g.src === 'craft') want.push(['g:' + g.k, false]);
  // 有任何一件還沒算（或是舊的）→ 一次要全部（previewAll），同一個版本只要一次
  if (!want.some(([id, off]) => { const h = PV.get(pvKey(id, off)); return !h || h.sig !== pvSig; })) return;
  const req = JSON.stringify([pvSig, offs, shopPv]);
  if (pvReq === req && now - pvReqAt < 6000) return;
  pvReq = req; pvReqAt = now; pvReqSig = pvSig;
  cmd('previewAll', { off: offs, shop: shopPv });
}
let pvReq = '', pvReqAt = 0, pvReqSig = '', shopPv = false;
function onPreviewAll(m) {
  for (const p of m.list || []) if (p.id && !p.err) PV.set(pvKey(p.id, p.off), { before: derive(p.before), after: derive(p.after), unequip: p.unequip, sig: pvReqSig });
  pvReq = '';
  if (!pvLive) pvLive = requestAnimationFrame(() => { pvLive = 0; if (!V) return; if (tab === 'gear') gearLive(V, true); else if (tab === 'shop') shopLive(); });
}
function onPreview(m) {
  if (!m.id || m.err) return;
  const k = pvKey(m.id, m.off);
  PV.set(k, { before: derive(m.before), after: derive(m.after), unequip: m.unequip, sig: PVP.get(k) || '' });
  PVP.delete(k);
  if (!pvLive) pvLive = requestAnimationFrame(() => { pvLive = 0; if (tab === 'gear' && V) gearLive(V, true); });
}
const pvGet = (id, off) => PV.get(pvKey(id, off));
// 目前的完整數值：任何一筆預覽的 before（最新的優先）
function baseStats() {
  let best = null;
  for (const p of PV.values()) { if (p.sig === pvSig) return p.before; best = best || p.before; }
  return best;
}
// 來源：每件身上裝備「卸下會少多少」（近似值，乘法的部分不會剛好相加）
function gearSrc(k) {
  const L = [];
  for (const it of Object.values(G.eq)) {
    if (!it) continue;
    const p = pvGet(it.id); if (!p) continue;
    const d = (p.before[k] || 0) - (p.after[k] || 0);
    if (Math.abs(d) >= NF[SDEF[k][2]].eps) L.push([it, d]);
  }
  return L.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

// ---- 裝備本身的屬性：伺服器給原始數字 it.st（key → 值），名稱和單位看目錄的 CAT.aff ----
function attrsOf(it, k0 = 1) {
  const o = new Map();
  if (!it || !it.st) return o;
  for (const [k, val] of Object.entries(it.st)) {
    const a = (CAT.aff || {})[k] || { n: k, pct: false };
    const key = a.n + (a.pct ? '%' : ''), x = o.get(key) || { n: a.n, pct: a.pct, v: 0 };
    x.v += (a.pct ? val * 100 : val) * k0; o.set(key, x);
  }
  return o;
}
const attrFmt = (x, v) => (Math.round(v * 10) / 10) + (x.pct ? '%' : '');
// 這件要比的對象：裝到主手（同部位）或副手
function cmpTarget(it, off) {
  if (it.worn) return { slot: it.at, cur: it };
  if (off) return { slot: 'shield', cur: G.eq.shield };
  return { slot: it.slot, cur: G.eq[it.slot] };
}
// 換上這件時會連帶被卸下的東西、不能換的原因
// 手冊的「冒險者須知」：畫面上只寫敘述，規則細節都收在這裡
const RULES = '<section class="gsec rules"><div class="sech"><b>冒險者須知</b><span class="sp"></span><input id="rulesQ" type="search" class="winp" placeholder="找條目…" aria-label="搜尋冒險者須知" style="width:10em"></div><div id="rulesNone" class="dim small" hidden>沒有寫到這個的條目。</div>' + [
  ['傳聞中的個體', '每一段樓層（六層一段）偶爾會出現一隻有名字的個體，例如「獨眼」的某種怪物：比同類強上一截，有的遠遠超出那一層。出現時城裡會傳開（新聞、懸賞板），大約兩個世界日（現實約一小時）沒人打倒，牠就會不見。在懸賞板點「去找牠」，會直接往那一層那一區走，之後遇到牠的機會大很多（到過那一層才行）；平常在那一區打獵也可能碰上。牠很耐打，一場要打上一陣子；但牠的一擊再重，也打不掉你太多血（比同類強一截的最多一成五，遠遠超出的最多兩成多），不會一下就被秒掉。打倒牠是偉業：強一截的 3，遠遠超出的 6；整個城裡只有第一個打倒的人拿得到，之後要等下一隻。打倒當下會有懸賞板結案的一句；板上最近紀錄會標「你結案了」。你個人打倒 1／5 隻分別拿到稱號「追傳聞的人」「特別種的剋星」。'],
  ['大亂戰', '每隔十天左右，神會在城外的古戰場辦一場大亂戰：歐拉麗裡凡是有人能上場的眷族幾乎都會受邀，隨機拆成紅方與藍方（每次重抽；同眷族同一邊）。同色是隊友，只打對面；時間到或一方倒光，剩下較多的那一色贏。這不是全員強制——只有報名的人才會進去：各家會派代表（自願／自動報名的家人），你也要自己報名才上場；畫面會顯示已報名人數、有哪些眷族，以及有沒有 Lv.6 等高階。高階對手會進池，帶頭的對手最多可比你高三級（Lv.3 起就有機會跟 Lv.6 過招）。贏方每位上場的冒險者各得祝福石 5 顆，輸方沒有；另外有法利賞金和贏方眷族點數。你的眷族不在名單上的話，可以替參戰眷族裡跟你交情最好的那一家以客將身分助陣。預告半天後開始集合。在地面的公告、世界頁或城市頁「戰爭遊戲」裡的「大亂戰」都能報名／取消報名；有大亂戰找上你、還沒報名或還沒報到時，「世界」分頁會亮紅點。集合時間內報了名的人要回到地面報到；人到齊了（或時間到）指揮官才帶隊出發——開打時只拉報名者。出發後有「大亂戰・現場」：三路小隊血條與交火；指揮官把你派到最吃緊的那一路，對面衝過來的人（最多四個）要你親手打。打倒比你高等級的人就是偉業（陣裡最多再算 3）。倒下的家人要躺幾個小時。結束後世界頁仍可重播上一場。'],
  ['黑角', '在 B3 以下一個人狩獵時，偶爾會有一隻拿大刀、會說話的怪物找上你，只想跟你一對一。組隊時牠不會來；剛打完一場、血還沒回來時牠也不會來；牠來過以後，要隔上好一段時間才會再來（比一般稀有事件稀）。牠的強度照你現在的實力算（用魔法的人，牠看的是你的魔力），總是比你高上一截，血也夠厚，而且每交手一次都會變得更強；輸給你輸得越快，牠回去練得越兇。一起狩獵的冒險者看到是一對一，會退到一旁不插手。決鬥會打很久：牠的一擊最多打掉你一成五的血；你的血掉到三成以下，牠就收刀離開，不會殺你。把牠打到跪下就是偉業（Lv.1 是 4、第一次多 2；Lv.2 起大約一級的 4%，牠越強給得多一點、最多再 ×1.25；跨樓層宿敵，無論在哪一層打贏都不會被砍偉業）；牠不會死，下次會帶著更強的刀回來。贏過 1／5／10 次分別拿到稱號「黑角的對手」「黑角認定的人」「黑角的宿敵」。回城或退開，決鬥就算結束。點側欄的恩惠可以看跟牠交手的紀錄。'],
  ['偉業', '本級最高能力要到 D（500），還要累積足夠偉業；點側欄恩惠看每筆點數。在適合本級的深度，並且距離你最深紀錄不超過兩層，打贏稀有怪或強化種，若這一擊殺沒有其他偉業，就有升級所需的 0.1%（0.05／0.12／0.4／1.2 點）；地面和淺層弱怪不算。強化種每小時頭兩次仍給原本的 1 點。'
    + '同階段的代表首勝是這一級門檻的 20%，不是再疊加：Lv.1 上層牛頭人 10、Lv.2 歌利亞 24、Lv.3 雙頭水蛇 80、Lv.4 黑骸骨巨人 240。歌利亞要有實際貢獻（隊伍傷害至少 2%、最後一擊或成功打斷）；重複討伐仍依參與給獎。上層牛頭人再勝 6 點；深層樓層主（全城戰）跟歌利亞一樣看貢獻發首勝，重複討伐仍依參與給獎。'
    + '其他：怪物宴會生還 1；幼龍 2；瀕死獲勝 1（十分鐘一次）；打倒會說話的怪物 1（兩個世界日一次）；黑角 Lv.1 初勝 6、再勝 4（之後約一級 4%，強度最多再 ×1.25，跨樓層不吃淺層折扣）；傳聞個體 3 或 6，整座城第一個打倒才算；戰爭遊戲越級 3 或 6，亂戰每位高等級對手 1、一場最多 3。Lv.3 起舊樓層的一般偉業只算四分之一。'],
  ['恩惠與升級', '打怪累積的能力要回地面找主神更新恩惠才會加上去。升級要偉業夠多，且至少一項能力到 D（500）。偉業在過關前會卡在差一截的軟上限（例如 Lv.4 的 1100／1200）；能力也到了，才會聽到 B28／B34／B42 有人在等，一個人去才碰得到。交手期間裝備被動與紫套加成暫時失效；打輸或逃跑會扣一截偉業，對方一陣子不會再出現。過關後偉業才能堆滿再升級。最高等級到 Lv.7。城裡的家人升到 Lv.6／Lv.7 前也一樣會卡最後 100 點偉業，過幾天後才突破。'],
  ['戰術清單', '條件由上往下檢查，第一個成立的就執行。「目標正在蓄力／詠唱」可以接能打斷的武技或「防禦姿態」；「敵人數 ≥ 2」適合範圍武技；「自己 HP &lt; 45%」適合喝藥。目標類的條件會讓行動打向符合條件的那隻怪。「手動使用」會插隊成為下一次出手。「撤退」被怪物擋住時，下一次出手會先照清單打回去（撤退那條暫時跳過），之後才再找退路。'],
  ['自動出招', '七種主武器（短刀、劍、大劍、長槍、弓、拳套、法杖）都能在「角色 › 戰技與流派 › ○○出招」讓角色憑已學武技出招。例如短刀學會影縫後，遇到能打斷的蓄力就有機會釘住敵人；弓會優先瞄準打斷，法杖則看魔法欄和精神力。「我的拿手技」可以不指定，也可以從已學會的主手招式挑一招，在合適的時機優先用。每種武器各自記住自動／進階和手排清單；換武器不會洗掉另一把的設定。「冒險 › 本趟」會記下這趟發生的戰況，也能展開看各招用了幾次。'],
  ['指揮', '每個冒險者都有「指揮」：會不會帶人。等級越高、性格越冷靜認真（狡猾的人也很會）越會帶；膽小、懶散的人不太會。小人族天生就會帶人。眷族裡指揮最高的家人就是指揮官（你自己不會是——你是在前面打的人）。指揮官每帶一次隊（戰爭遊戲、遠征），不論輸贏都會多懂一點，越往後長得越慢；眷族總覽可以看到指揮官和他最近帶過的隊。'],
  ['種族', '冒險者生下來就有種族，登錄時選，之後不能換（尚未選擇的冒險者，可在「設定手冊 › 戰鬥生存」的恩惠區塊補選一次）。種族決定身體往哪裡長：五項能力的成長倍率加起來一樣，只是偏重不同（最多 ±15%），不會讓誰練得比較快。另外每個種族有一點天生的長處。人類：五項平均，HP +3%。精靈：魔力 ↑、耐久 ↓，精神力 +10%。半精靈：偏魔力，精神力 +5%、HP +1%。矮人：耐久、力量 ↑，敏捷 ↓，HP +6%、防禦 +2。獸人：敏捷 ↑、魔力 ↓，速度 +2%。小人族：靈巧、敏捷 ↑，力量 ↓，迴避 +2%。亞馬遜：力量、敏捷 ↑，耐久、魔力 ↓，攻擊 +2%。其他冒險者也各有種族，名冊上看得到。'],
  ['探索與樓梯', '在你到過最深的那層狩獵、打倒怪物，探索度會累積（側欄的「探索 %」），滿了就找到往下的樓梯。遠征畫過地圖的樓層，自己找起來快一倍（側欄會寫「照著遠征的地圖」）；遠征時，後援的小隊在 B19 以後也會分頭幫忙找。有些樓梯公會規定要到某個等級才准下去，找到了也要等升級。B18 的安全樓層是冒險者自己的城市，往下的路大家都知道：一到里維拉就算找到了。有樓層主的樓層（B17、B27、B37、B49、B60）找的不是普通樓梯，是樓層主的房間：牠擋在往下的路上，打倒牠才能下去。樓層主全城共用，誰打倒都算；大眷族的遠征隊路過時也會順手打。王還活著（含重生後）時，往下過不去，從更深的地方回家也過不去——會被擋在牠那層，不能再溜過去。若別人已經把王打倒了、你還沒摸清這一層，側欄會寫「已被打倒（現在不在）；還得摸清往下的路」——不是王還卡著，是你自己的探索還沒滿。越深的王越久才重生（歌利亞約 14 天、雙頭 21 天、烏戴歐斯 30 天、巴洛爾 50 天、深淵之瞳約 70 天）。B17 的歌利亞是大家一起打的（約冒險者 Lv.4），被誰打倒都行，牠重生之前都過得去。樓層主的血／攻跟同層小怪曲線走、明顯比小怪兇，並會連擊；更深的也是全城共用戰、越深越兇：B27 雙頭水蛇（約 Lv.5～6；紅霧削弱魔法）、B37 黑骸骨巨人（約 Lv.6，會喚斯巴達骷髏兵）、B49 獨眼巨魔（約 Lv.7～8，會喚弗摩爾）、B60 深淵之瞳（無圖地帶盡頭，會喚紫晶巨像）。誰打倒都行，重生前大家都過得去；打倒後過一段世界日會再來。'],
  ['無圖地帶', '公會的正式地圖畫到 B50 深層營地為止。B50 仍是前線營地（補給、捐建、遠征終點之一）；再往下沒有第二個安全點。B51–55 是回聲迷宮：走廊會重複剛才的戰鬥，打倒後有時留下較弱的殘響。B56–60 是紫晶裂縫：打起來精神力會被縫吸走，偶爾又從縫裡湧出怪物。B60 有樓層主「深淵之瞳」。B61–65 是沉鐘古城：沉進地底的城，倒下的亡者會再站起來，除非用火或光燒乾淨。B66–70 是墜星之淵：地面還在燒，打越久越燙。B70 有樓層主「墜星龍」。這一段仍要 Lv.5（過 B49 的門檻），難度靠機制與怪物強度，不是再開新等級。'],
  ['身上的加成', '行動列「⚙」旁邊會列出現在身上的加成：世界的祝福（還剩多久）、吃過的餐點、眷族的加成。滑鼠移上去可以看到內容。戰鬥中的狀態（戰意、中毒…）在左邊的角色卡上。'],
  ['速度與出手', '戰鬥每 0.5 秒最多出手一次，速度堆到「武器節奏軟頂」（約 200×武器間隔）後，溢出速度會帶來兩項好處：① 轉成額外攻擊／魔攻（遞減，最多 +25%）；② 達到軟頂 2 倍／4 倍／7 倍時，解鎖「疾影連斬 +1／+2／+3」——場上有多隻怪時，會在同一次出手順勢閃身追加斬擊清怪（不額外刷成長、也不重複灌爆單體樓層主）。面板速度旁會標出補償％與連斬數；迴避、逃跑仍看完整速度。'],
  ['武技熟練度', '用某種武器出手一次，那種武器的熟練度 +1，到了門檻就學會新招。換武器類型，招式和流派都要重練。短刀／拳／弓偏多段：普攻會拆成好幾下，連刺、亂舞、連擊、三連射之類也是一段一段結算——神匠「硬殼」是「每一下」封頂，拆得越細越磨得動。'],
  ['魔法', '咒文威力＝（基礎威力＋魔法攻擊）× 咒文倍率 × 熟練 × 詠唱補償（詠唱越長單發越痛，最多約 ×2.4；瞬發不變）。基礎威力隨等級成長（Lv.1 約 8、Lv.2 約 20、Lv.3 約 33），剛入門也打得動，後期主要看魔力、法杖與「詠唱者」流派（超載、傾注、縮詠等）。「角色 › 戰技與流派 › 魔法」看得到每發咒文的估計傷害；「出招」頁可設精神力保留線並把咒文排進戰術。法杖起家一開始就會「火花」。精神力上限跟魔力掛鉤，施法能鍛鍊魔力；耗魔隨咒文倍率、詠唱、稀有度與等級提高，熟練會略減消耗。施放後有個別冷卻與約 1 秒共用間隔；詠唱中挨打可能斷詠並損失一半精神力；施法後精神力跌破 10% 會 Mind Down 昏倒幾秒。學會的魔法都收在書架，隨身攜帶格數為 Lv.1–2 三格、Lv.3 四格、Lv.4 以上五格，須在地面更換。魔導書店分元素、光、闇、輔助、召喚與雜學全書，裝幀越貴越容易翻出稀有與傳說大咒（古代魔導書十本內必出傳說）；強敵偶爾也會掉落魔導書，另有少數魔法會隨經歷在更新恩惠時覺醒。每個魔法有獨立熟練（I–V），施放或重複翻書都會累積，每升一階威力 +5%、詠唱 −5%、耗魔 −5%。'],
  ['流派樹', '點數從公會任務拿，每升一級再 +2；殊勳銘刻（眷族頁）最多再額外 +5。每個節點 1 點；越下面的層要在那個流派投入越多點：第 1、2 層 Lv.1 就能學，第 3 層要 Lv.2，第 4 層「關鍵」（改規則、二選一）要 Lv.3，第 5 層「頂點」要 Lv.4。學會的節點從熟練度 I（效果 40%）開始，用得越多越強，到 V 是 100%；重置流派不會清掉熟練度。只想換掉一個節點：點開它按「退這一點」，花一點份的重置費（要在地面；有別的節點靠它撐著，要先退那個）。Lv.2 起，兩個流派各投入足夠點數可以學它們之間的組合技；Lv.3 起有三流派組合技（組合不算進任何流派的點數）。祈禱師以外，每個流派在本流下面還有兩條分支（各 13 個節點，門檻比本流深，點數算進同一個流派）。兩條不同流派的分支各投入 4 點，Lv.3 起可以學它們之間的「分支組合」（祈禱師算本流）；三條分支各 4 點、Lv.4 起有三分支組合。「角色 › 戰技與流派 › 流派」用顏色分開本流（金）、第一條分支（青）、第二條分支（紫），點上方標籤就能快速切換。'],
  ['地下城裡的冒險者', '城裡的冒險者也會自己下地城。上層多半一個人逛，越往下越常結伴：同眷族的人最常一起走，常一起下去的人會越來越有默契、下次也比較會找彼此。結伴的人比較不容易受傷。高傲的人很少找伴，少數獨來獨往的人從不結伴——在深層看到一個人單挑的，多半是他們。在地城碰到結伴的人，同伴也會一起出手。名冊上會寫他跟誰結伴。'],
  ['隊友', '前衛會吸引怪物的注意，後排專心打，治療會補血、解毒。治療 Lv.2 起，兩人以上傷得重時放「群體治癒」，全隊一起回血。拿法杖的後排 Lv.2 起替隊友「援護」（15 秒內受傷 −20%），Lv.3 起在誰快撐不住時張「結界」：給你的是一層護盾，給隊友的是 10 秒內受傷 −40%。這些都只管防守，不會讓你變強。隊友打倒的怪不會讓你的能力成長，成長只來自你自己的戰鬥。'],
  ['個性技', '家人升到 Lv.5 時，恩惠會亮起一招個性技：依性格、職責、武器、種族、到過最深、指揮等現有痕跡從效果池裡固定抽一招（具名角色有專屬覆寫）。名冊與人物卡看得到招名與一句來歷；身邊隊員真打、遠征小隊抽象戰會帶薄加成，主力仍是等級／職責／人數。'],
  ['真人組隊', '隊長決定去哪裡、要不要狩獵。只能邀請在線上、跟你在同一層（或都在地面）的人。最多 4 人，加上 NPC 隊友最多 6 人。實力差很多的時候，強的人打共用的怪會收斂力道（壓等）。擊倒的收穫由有出手的人平分。'],
  ['眷族與聲望', '聲望靠懸賞、救人、怪物祭、交易累積；被你檢舉或在戰爭遊戲打敗的眷族會記恨。和某個眷族變好，他們的盟友也會對你有好感，仇家則相反。改宗後 30 個世界日內不能再改。本部擴建和招募從眷族資金扣，設施最高等級＝本部等級 +1。眷族等級看點數（家人每天在外面拚、捐錢、擴建、遠征、戰爭遊戲），但公會升階還要看家人的實力：F 要 1 位 Lv.2、E 要 3 位 Lv.2、D 要 1 位 Lv.3、C 要 3 位 Lv.3、B 要 1 位 Lv.4 加 5 位 Lv.3、A 要 2 位 Lv.4 或 1 位 Lv.5、S 要 1 位 Lv.5 加 3 位 Lv.4、SS 要 1 位 Lv.6 加 3 位 Lv.5（你自己也算，Lv 以上都算）。SS 是歐拉麗的頂點，現在只有洛基和芙蕾雅兩家；等級越高點數越難累積（A 以上打六折、S 以上打四折）。點數夠但人不夠時，等級停在原地；本部第 5～9 級要眷族 C、B、A、S、SS 才准蓋（A 最多 120 人、S 200、SS 320，另加客房），家人上限也就卡住了。洛基和芙蕾雅的本部是 SS 級巨型本營，團員約兩百人。眷族資金主要靠家人一起賺：所有冒險者加起來，一天最多捐 ₣10,000＋家人昨天交來的錢。本部和設施的總等級到 5、10、15、20、25 時，全家各有好處（收入、點數、招募、少被找麻煩、稅減半），名冊上也會掛著名號。'],
  ['交情', '請客和送禮會提升好感（每人每天各一次，看個性喜歡哪一種）。好感 30 可以約好一起下地城，60 可以邀請他加入你的眷族（只限小眷族、Lv.3 以下）。'],
  ['懸賞與收購價', 'NPC 冒險者也在搶懸賞，先完成的拿獎金。打怪型的完成時自動登記，回到地面領錢；素材型的在地面交。素材收購價每個世界小時都在變：某一層被大量獵就跌、遠征回來會崩、有人大量收購就漲，倍率 0.6～1.6。'],
  ['跟冒險者交手', '決鬥、鬥技場、戰爭遊戲、外國的戰場和切磋大會，對手都是冒險者：雙方都比打怪物耐打得多（對手的血量是同強度怪物的 4 倍，你受到的傷害只有 1/4），一場要打上一陣子。等級差很明顯：對手每高一級，血量 ×1.7、攻擊 ×1.35（最多算 4 級）；每低一級，血量 ×0.7、攻擊 ×0.8。'],
  ['眷族的開銷', '眷族資金除了蓋設施，還要付兩種錢（都寫在眷族頁的「資金」）：① 設施維護費：每個世界日，每項設施收「蓋到現在總共花的錢」的 1%，所以越高級越貴（本部蓋滿約 ₣30 萬／天）；資金不夠就先欠著，欠款期間藥房、鍛冶場的每日配給會停，設施不會降級，資金夠了下一個世界日先補上。② 公會週稅：每 7 個世界日收一次眷族資金的 3–8%（看眷族等級，G 以下免稅；設施總等級 20 的「歐拉麗的名門」減半）。大眷族的帳由團長管，不用你付。另外有兩種自己決定要不要花的：宴會（每 7 天一次，在醉鹿亭包場，全家對你的好感 +6，₣3,000×人數、至少 ₣1 萬）、治療院（受傷的家人馬上康復，₣400×等級×還要躺幾小時）。都先從眷族資金付，不夠再從你身上。'],
  ['戰爭遊戲', '眷族之間的緊張升高到極限時就會開打。全城開放下注（最多 ₣10,000），結果由雙方實力加運氣決定。冒險者之間也能打：Lv.2 以後，在城鎮的「戰爭遊戲」頁向有冒險者的眷族宣戰（同一個眷族 7 天一次）。對方一天內決定接受或拒絕，拒絕要付一半賭注；接受的話半天後開戰。開戰時會留下雙方最強的 5 個人（冒險者照到過最深的樓層算強度，家人照等級），一個世界日內，每個人可以在地面點「出陣」一次，在鬥技場連打對方的 5 個人。雙方各取最好的一次，打倒越多人的贏，同分看誰先打完。輸的一方從眷族資金付賭注，不夠的由成員補。開戰前全城都能下注；開戰後，鬥技場裡的每一場都會出現在戰爭遊戲頁的直播上。自己眷族的戰爭遊戲，準備中或開戰時可以先「報名」（人在地下城也行）：開戰後一回到地面就會走進鬥技場。出陣 1／5 次（含外國戰爭、大亂戰）分別拿到稱號「走過鬥技場的人」「戰爭遊戲的常客」。被神宣戰時，眷族的家人也會出戰：最強的三個人先上，替出陣的冒險者打掉團長以外的對手；也可以直接「派家人出戰」，交給眷族最強的家人帶頭、連團長一起打；一整天都沒有冒險者出陣的話，家人也會代為出戰。上場的家人要夠格：Lv.2 以上（對方最強的也只有 Lv.1 時不在此限），受傷躺著的不算；家人都不夠格才算棄權。是誰去打的，新聞和信裡都會寫。攻城戰和殲滅戰是全員參戰：雙方所有能上場的家人都會出來，分成左翼、中央、右翼三路，前衛擋在前面、後衛從後面打、治療補同一路的人。陣怎麼排、打什麼策略（集中突破、兩翼包圍、死守、誘敵、斬首），由眷族的指揮官決定；指揮越高，越容易看穿對方的布陣、選到克制的打法。某一路的人倒光了，就會從側面殺進別路；攻城戰裡打通的一路會直衝城上的旗子。戰場上的人都比平常耐打得多，常常是拉鋸戰。你出陣的話，會被排在某一路，衝著你來的人（通常是那一路最強的）要在鬥技場裡親手打倒，打完以後整場再接著打。打倒比自己高等級的人是偉業（高一級 3、高兩級以上 6）。出陣時畫面上會出現現場戰場：三路都能看到敵我血條與站位（前衛／後衛／治療）、補師光罩範圍、有人從側面殺過去的移動，以及誰攻了誰；你自己的位置會標出來。打完自己那一路後還會留在陣裡看整場收束。上一場的戰報也可以在眷族總覽裡一回合一回合重播。家人上場的代表戰也一樣：眷族總覽的「上一場代表戰」看得到誰在場上、交手了幾下、誰打中了誰。'],
  ['分享裝備', '裝備頁點一件裝備，按「分享」就會貼到聊天室（輸入框裡打的字會一起送出）。別人點聊天室裡的［裝備名］，就看得到它的品質、屬性、詞條和強化。'],
  ['寄賣所、二手攤', '都在「商業」分頁上方切換（街區店家、素材行情也在這一排）。寄賣所：自己定價，別人用法利買，成交收一點手續費，錢在你回到地面時入帳（離線也能成交）。掛太久沒賣掉會退回；定價不能低於賣給商店的價格。二手攤照你到過最深的樓層擺貨：一把你現在用的武器、一件防具、一件飾品，外加一件極品，定時換一批。'],
  ['異端兒', 'B19 以下，偶爾會遇到不攻擊你、甚至開口說話的怪物。你可以放過牠、帶牠離開（擋住追來的怪一分鐘），或者打倒牠。牠們記得對牠們好的人：信任夠了，會送你東西、告訴你樓梯在哪，偶爾還會湊到耳邊說某個地方「後面有縫」；也可以在店家買乾糧／花／圖畫書帶下去交換（蒼晶、祝福石、金核），換到第 3 次牠們會認出你，第 8 次拿到稱號「帶禮物下來的人」。樓層主戰時也會從暗處幫忙。個人信任曾達 5／10 會拿到稱號「地下的朋友」「縫隙那邊的人」（看過的最高信任算）。地面上有人在收購牠們的情報——賣了錢很好，但你提過的那些樓層會安靜兩天（幾乎遇不到牠們）。信任或出賣跨過門檻時，歐拉麗會傳出新聞；見過牠們的人回到地面，偶爾會被找上（包庇會面／協助轉移／拒絕）。當信任或出賣衝到很高時，牠們可能被逼上東區——你要幫忙藏匿、協助圍捕，或袖手旁觀；結局看全城選邊的人數，只動信任／出賣與敘事，不會變成成長捷徑。'],
  ['遠征', '遠征交給眷族的指揮官安排：每現實約 24 小時，他會主動來問一次要不要去（寄信來，兩天內回地面找他；可以說「這次不去」，他會過兩個世界日再問）；另外每現實約 24 小時，你也可以自己去請他安排一次。除此之外不能自己組團，加入朋友的遠征也算這次的額度（有召集就算召集那次，沒有就算自己請的那次）。眷族裡沒有能帶隊的人時，才由你自己組（算自己請的那次）。冷卻是連續 24 小時，不是遊戲世界日、也不是到午夜就重置。Lv.3 以後可以在眷族頁帶隊遠征：有指揮官時由他依隊伍戰力訂目標——會往戰力估得到的深度推，且每次至少再深數層（不會每次只多一層；單次最多再深 5 層）。遠征不吃個人公會等級門檻（可往更深練手，風險自負；指揮官最多口頭提醒），自己一個人走樓梯時門檻照舊。出發不會一步直跳最深：從上次最深回退約 5 層起清熟路（已知層停留較短），再一層層推到新目標。沒有指揮官、改自己組時，目標仍是比你（或你的遠征）到過最深再深 1–5 層。帶上補給（每份 ₣120，10–200 份）。遠征中藥水用完會從補給拿；補給每個世界小時照隊伍人數吃掉一點（離開太久坐在角落時不吃）。自己回到地面，會在最後到的樓層留下營地（B18、B50 免費，其他地方花 5 份搭臨時營地），下次可以花補給直接回營地。找到目標樓層的樓梯就算抵達：拿到報酬、眷族聲望和兩件裝備（滿包由公會代保管，回地面有空格就會領回），第一個抵達的人名字會留在到達紀錄上。成功抵達 1／5 次分別拿到稱號「遠征的腳印」「遠征課認得的人」。'
    + '期限是 3 個世界日，約現實 90 分鐘；有延長許可則是 120 分鐘。離線退到安全處後不吃補給，但期限繼續倒數。倒下或逾期，遠征就失敗，剩下的補給拿不回來。遠征的進度跟你自己的進度分開算：遠征時可以直接下到以前遠征到過的最深處，目標也從那裡往下算；遠征結束後，你自己的最深層和探索度照舊，但遠征找到樓梯的那幾層會成為你的地圖，自己一個人走的時候那幾層的樓梯好找一倍。沒到目標但比出發時往下推進過的話，逾期或自己回地面解散時，公會會照推進的層數付一半的報酬（倒下被抬回來的沒有）。'
    + '朋友可以在眷族頁加入你的遠征（最多 4 個人，要到過目標起點往上兩層以內）：補給和營地共用，誰先找到目標的樓梯，全隊一起成功，每個人都拿一份報酬。隊員倒下只有自己離隊；隊長倒下，整支遠征就結束了。前線最多 3 位家人跟你一起打；另外可以帶一支後援隊（人數上限＝4＋眷族家人數的一半，最多 100；出發預設帶滿，名單依等級把高手排前面）：每人補給上限 +10、每小時只吃前線的一半；4 人以上會替你紮營（不花補給）；身邊隊員倒下，等級不比你高超過 1 的後援馬上補上。帶多少人、有多高等級／治療，會直接寫成「戰力約撐到 Bx」並影響小隊數、擋傷與 B19 以後分頭找路。遠征期間他們不在城裡；成功時每人好感 +5，失敗時有人會帶傷回來。出發前還可以選配：乾糧（補給消耗 −25%）、搬運工（補給上限 +50）、帳篷（紮營不花補給）、公會的測繪圖（回營地的補給減半）、信號彈（第一次倒下不算失敗）、延長許可（期限 +1 個世界日）；價錢照目標樓層變貴（約 ×(1＋樓層/15)）。補給和選配的錢先從眷族資金出，不夠再從你身上。帶了後援隊的話，第一次在地下城戰鬥時，後援隊裡指揮最高的人會當指揮官，把大家分成四人一組的小隊，並把你編進其中一隊（優先主攻）。畫面上會標「★你在這」；先鋒小隊擋在前面（約少一半；身邊有前衛時怪也比較少點你），你依所在小隊職責分攤壓力——身邊沒前衛時先鋒會再多擋一截。主攻清周圍的怪（戰果加總；遠征時場上怪也會比較多）、支援邊打邊補所有小隊的血、後備待命換班。指揮夠高、治療有餘韻時，指揮官會讓後備裡的後輩也上去「遊擊」清怪（前線一緊就收回）；編隊時也會依指揮與治療人數多派幾隊主攻，少留乾等的後備。血掉到撤退線時先靠支援撐著回；掉得更深（或沒治療）才叫後備上去喘口氣（指揮越高，抓得越準）；沒人能換就只能硬撐。每個治療都會出手：支援隊的照看全體，其他隊的先補自己隊、自己隊沒事就去幫最危險的那隊。治療的招看等級：急救；Lv.2 起兩隊以上受傷時放群體治癒；支援隊有 Lv.3 以上的治療會展開領域，你也一直回血；Lv.4 起能把倒下的小隊拉起來（復甦）。法師：全體攻擊和防禦提高（看等級最高的那位和指揮，不疊加）；Lv.3 起先鋒快撐不住時張開結界替他擋幾輪。先鋒倒下時，指揮官會叫後備頂上。小隊卡上會寫誰放了什麼招。打樓層主時，先鋒會擋在王前面、主攻從側面砍。所有小隊的狀況在地下城的畫面上一次看得到。第 19 層以後，還站得住的小隊會分頭去找往下的樓梯：每一隊算一個你，小隊越多，找到樓梯越快（第 18 層以前照舊）。第 25 層以後的怪物更兇：出手更快、更常衝著你來、打得更痛——那裡要靠家人的治療把血拉回來。也可以「交給指揮官」：眷族的指揮官看名單（後援的家人、他們的等級、治療有幾個，加上你），判斷這個隊伍大概走得到哪，定好目標、補給和選配，告訴你他的理由；你點頭就出發。他會帶上眷族能下去的人，但人數上限還看他的指揮（越強能帶越多，再被眷族後援上限卡住）；全隊從上次最深回退幾層起清，再推到目標。之後什麼時候往下（每一層先磨練一陣子）、什麼時候圍攻擋路的樓層主、什麼時候撤退，都聽他的；抵達目標後他會帶大家回地面。指揮越高，能帶的人越多、判斷越準；指揮低的人有的太保守、有的太冒進。公會的等級門檻照樣算。指揮官來問的那兩天，上方的「眷族」分頁會亮紅點。Lv.3 以前不能自己帶隊、也不能請指揮官帶頭，但他召集時可以報名跟著走——去哪一層照樣由他判斷，公會的等級門檻也照樣算。'],
  ['神意', '主神每週（7 天）會給你一個任性的要求，在眷族頁看得到：不准倒下、強化種、一趟打很多隻、換不熟的武器、不靠藥水、帶素材回來、幫助受傷的冒險者……每個主神的口味不一樣。失敗了從頭來過，不會被罰；做不完也沒關係，下週換新的。「一趟」和「帶回來」的要回到地面才算數。幫助受傷者：你自己分藥／賣藥都算，家人在地城狩獵時也會幫忙湊；眷族人越多，要幫的人數也越高（約 3～12）。完成拿神意點；同眷族的人在同一層或同遠征一起時，完成多 1 點。累積完成 3 次拿到稱號「聽懂神意的人」，10 次「神意的常客」。點數可換眷族資金、主神給的稱號、刻著主神名字的飾品，或重選最近一個發展能力（鍛冶／調合已做的成品不回收）。'],
  ['地城的生態', '地城會記得你在哪裡獵了多少（所有人一起算）。同一個區域（B3 以下）被獵得越兇，地上的魔石越容易被吃掉：稀有怪物最多變成兩倍，異常事態裡的強化種也變多（其他事態跟著變少）。獵到頂，會出現吃太多魔石的「區域之主」——比強化種強很多，打倒會掉兩件裝備，這一帶也會恢復平靜。區域之主出現時，公會會貼討伐懸賞（只算打倒牠的人；別的眷族也可能搶先）。打倒 1／5 隻分別拿到稱號「趕走過區域之主的人」「壓力的剋星」。酒館裡偶爾會聽到哪裡被獵得太兇；赫爾墨斯眷族每天會收到最熱的幾個區域。不去獵，大約每小時退三分之一。強化種的完整偉業每小時最多 2 次；之後打贏前線的強化種仍能累積少量歷練（見「偉業」）。'],
  ['護衛委託', '歐拉麗 › 城市導覽 › 懸賞板偶爾會有護衛委託：學者要到某一層記錄 10 分鐘再帶回地面；商人要到指定層守攤趕怪約 6 分鐘（就地完成，不必押貨送到里維拉）；救援是到那層找到受傷的冒險者再帶回地面。委託人跟在你身邊，不會打架，怪物有時候會衝向對方（膽小的人更容易被盯上）。守攤／記錄／救援回程時怪更常盯上委託人，對方也更容易緊張亂跑——亂跑時進度變慢、風險更高。戰術清單可設「委託人 HP <」「有怪在打委託人」；挑釁的怪不會去打委託人，血低時本能也會優先挑釁（單人護衛也能挑釁）。防禦姿態也能替對方擋一部分。正在跟你纏鬥的怪很少轉頭，有隊友一起看著又更少；委託人挨了一下之後，你會擋到前面一陣子。要是哪一下會致命，而你還站得穩，你會撲過去替對方挨（每趟一次）。委託人血少了，你會分藥水過去。同層的組隊／同遠征朋友可以把護衛交接過去（隊伍卡與橫幅都有按鈕）。委託人倒下或你倒下就算失敗，公會的評價會掉；平安完成除了錢與評價，學者會給一頁怪物筆記（解鎖弱點）、商人給里維拉熟客木牌（三天九折）、被救的人會塞一瓶高等藥。累積完成 5 趟拿到稱號「可靠的護衛」，15 趟「公會指名的護衛」。一次只能接一個。護衛日委託最多 3 張。'],
  ['一週節奏', '世界日曆每七天輪一圈軟主題，頂部「現在」與日曆會寫「今天偏××」與具體好處：護衛日委託最多 3 張；鍛冶委託日公會委託較勤；傳聞日特別種較常出現；里維拉日捐款進度多算一成；神意日完成多 1 點；遠征日補給單價九折；休養日治療院八五折、宴會冷卻少一天。不鎖死玩法，只是今天比較划算做什麼。'],
  ['鍛冶與調合', '升級時的發展能力裡有兩個生產用的：「鍛冶」和「調合」。選了不會變強，但能做別人做不到的事。鍛冶：在商店訂做時改成自己打，工錢只要一半；精品以上能指定屬性（一開始一條，越打越熟能指定更多條），成品刻上你的名字。沒有鍛冶的人也能在訂做時「貼委託」：素材和工錢先交給公會，有鍛冶的人接單打好，東西會轉交給你（兩天沒人接就退回）。接完委託 3／10 張分別拿到稱號「接過委託的鍛冶」「公會指名的鍛冶」。調合：用倉庫裡的素材調藥（抗火藥、抗寒藥、解毒藥、精神藥），帶在身上，到了熔岩層、冰原，或中毒、精神力見底時會自己喝。調過 5／20 次分別拿到稱號「調過藥的人」「迪安凱特認得的藥師」。'],
  ['里維拉的建設', '安全樓層的里維拉是冒險者自己蓋的城鎮。城市頁的「里維拉」可以捐錢、捐素材蓋設施（在地面由公會代收，或人在里維拉）：藥草屋、旅店的新棟、收購站的新秤、倉庫、瞭望塔、懸賞板，蓋好大家都用得到。蓋好的設施在城市頁有營業氣氛；人走進里維拉時也會看到一句現況。每隔幾天，怪物會從嘆息之壁湧上來：這段時間在 B16–18 打倒的怪都算守城；附近的 NPC 冒險者和里維拉的老闆們也會一起擋，中層人多的時候常常守得住，人少時就靠你。守住了有謝禮；沒守住，設施會被毀掉一部分，要再蓋一次。有參與且守住 1／5 次分別拿到稱號「守過里維拉的人」「里維拉信得過的人」。'],
  ['深層營地的建設', 'B50 的安全區是遠征隊留下來的帳篷，也是無圖地帶的前線據點（再往下沒有安全樓層）。第一次走進 B50（或遠征目標設為 B50 並成功抵達）會拿到稱號「深層營地的旅人」、公會評價，全服第一個抵達的人會上新聞。城市頁的「深層營地」可以捐錢、捐深層素材蓋設施（地面公會代收，或人在 B50 營地）：藥商帳篷（營地藥水改兩倍價）、休息帳（在營地休息／站著喘口氣時回復快一倍）。蓋好的設施在城市頁有營業氣氛；人走進營地時也會看到一句現況。效果都是方便，不加攻防經驗。'],
  ['遺落的背包', '倒下時，背包會留在倒下的地方（眷族保住的那一份除外）。回到那一層、那一區打一陣子就找得到，回地面時拿回全部。別人撿到也會交給公會轉還：你拿八成，撿到的人拿兩成當謝禮。真人組隊時，還站著的隊友會當場把你的背包背起來——回地面全數還給你，不收謝禮。背著別人的背包又倒下，背包會掉回原地。放太久的話，會被路過的人撿走。在地城裡偶爾也會找到殉職冒險者的遺品，送回他的眷族會收到謝禮。成功把背包送回地面 1／5 次分別拿到稱號「找回背包的人」「公會認得的拾荒者」（倒下又掉不算）。'],
  ['背包滿了', '背包最多放 100 件裝備。滿了之後在地下城撿到品質更高的，會把包裡最差的一件（品質低的先、同品質樓層淺的先）留在原地換上；上鎖或強化過的不會被丟下。同品質或更差的就撿不起來。'],
  ['找人', '眷族頁的「找人」花錢請人去打聽正在找眷族的冒險者，當場就知道找到誰。越貴的門路越有機會遇到高手；赫爾墨斯的門路十次之內必定遇到 Lv.4 以上。找到的人要你收下才會入團，本部要住得下。等級比你高很多的家人不會跟你組隊，但會幫眷族打獵、賺錢。'],
  ['強化石與祝福石', '工錢看裝備的階：越深的裝備越貴（第 6 階約是第 3 階的兩倍多，第 12 階四倍半），+ 越高也越貴。強化失手不會讓裝備壞掉，只是用掉一次機會。多放強化石成功率會升，但有上限；祝福石放在旁邊，每顆再 +5%，放幾顆都行，可以疊到十成。祝福石商店買不到——一般怪不會掉，只有強化種、稀有怪、樓層主、凶地偶爾會有；打倒樓層主一定掉幾顆。'],
  ['強化與鍛造的境界', '強化到 +3、+6、+9 時，整件裝備會「磨合」「共鳴」「鍛透」：固定數值各 +8%，另外依部位多一條特別加成（裝備詳細裡看得到）。'],
  ['訂做與品階', '商店的「訂做」拿素材和法利請鐵匠打，打出來的可以強化。品階只差附加的屬性，基本數值都一樣：正品沒有、上品 1–2 條、極品 3–4 條、名匠 4 條並刻上名號；品階越高素材越多，極品、名匠還要蒼晶、金核。附加的屬性和數值隨機（鍛冶能指定幾條），越深的配方能出的數值越高。B19 以後的怪物素材能訂做更強的武器、鎧甲、盾和飾品，大約每 8 層一批。'],
  ['蒼晶與金核', '稀有怪、強化種、凶地的怪會留下蒼晶，強化種和牛頭人偶爾留下金核。越深的層一次掉越多顆；訂做極品、名匠品要用，越深的配方要越多顆。'],
  ['神匠裝備', '紅色的傳說裝備。B1–12 每層一件；深層 B19–50 幾乎每層也各藏一件（對應該層的怪和風景）。每件都有改變打法的獨特被動，外加 4 條依流派搭配好的詞條，不能用魔石重洗。同一件已經有了，再撿到會碎成金核。一般怪約 0.04%、稀有怪約 0.2%；掛哪層就刷哪層的神匠。全部紅裝都能進化（見「神匠進化」）。B19 起詞條池也多了魔法威力、精神力、熟練、休息回復，以及暴擊傷害／無視防禦／攻速／減傷能出現的部位。「硬殼」效果限制單擊最多削掉 12% 最大 HP（進化後 10%；競技場較寬），能有效防住單發重擊，但短刀／拳／弓的多段普攻與連擊武技會一段一段磨穿；樓層主也吃這套硬殼規則，同樣會靠連擊削血。'],
  ['神匠進化', '到過 B40 後，工房才開放神匠（紅裝）的深層重鍛：用金核／蒼晶／深層素材進化，工錢從千萬起跳（更深來源更貴；鍛冶發展能力半價）。進化後被動改名並解鎖深層效果：暗殺在闇之森仍能半機率觸發、踏光不怕冰原、誘蝶改成選蝶（不塞普通怪、熔岩不多燙）、硬殼在競技場較穩、不退之王疊得更深、斷尾回血更多等。深層區域也會壓未進化的萬用被動——熔岩多烤引怪的人、冰原凍住踏光、闇之森的怪一出現就醒著、競技場潮湧硬殼較難擋完——所以換裝／進化才有動力。'],
  ['換裝方案', '裝備頁可「記住這套」：把現在身上穿的存成方案（最多 6 套）。同一件裝可以掛在多套裡；在地面一鍵「換上」會先卸光再穿回方案裡還在身上或背包的件。戰鬥中不能換。'],
  ['紫裝套裝', 'B40 起會掉「紫裝」（熔灰／霜紋／暮影）：對應熔岩、冰原、闇之森。湊齊二件／四件才有區域答案（減烤、減凍、闇之森怪較不預醒等）。B40+ 也有較穩的灰道／雪蔭／林緣可掛，魔石較薄。'],
  ['殊勳銘刻', '偏後期的一次性故事成就，全部列在眷族頁總覽。拿齊最多額外 +5 流派點（一般稱號仍不加點）。五條：① 歌利亞討伐傷害貢獻最高；② 第一次走到 B50；③ 一對一贏黑角 5 次；④ 單挑打倒任一深層樓層主（B27／37／49／60：這場只有你進巢、沒有組隊家人、不在遠征）；⑤ 單挑打倒 B60 深淵之瞳（可與④疊加）。已達成 B50 或黑角 5 勝的冒險者，回地面即會自動刻上。'],
  ['稱號', '稱號是別人記住你的方式，不加能力、不加成長，只是一個名字（殊勳銘刻那幾條例外：各給 1 點流派點，見「殊勳銘刻」）。全部列在眷族頁的總覽。拿法：第一次走到 B50；平安送完 5／15 趟護衛；異端兒對你的信任夠高、或常帶東西下去給牠們；在一對一裡贏黑角 1／5／10 次；神意完成 3／10 次，或用神意點跟主神換一個只有祂會給的稱號；學術交流祭拿第一、參加 3 次；學區的實戰指導打贏老兵、學區祭當 3 次主人、聽過一次發表、平安帶完實習 3／10 趟；里維拉遇襲時有參與且守住 1／5 次；遠征抵達目標 1／5 次；打倒傳聞中的特別種 1／5 隻；把遺落的背包送回地面 1／5 次；鍛冶接完委託 3／10 張；打倒區域之主 1／5 隻；調合 5／20 次；戰爭遊戲／外國戰爭／大亂戰出陣 1／5 次。Lv 升級時神會給的『二つ名』另外列。'],
  ['二つ名與神會', '每 7 個世界日的中午，眾神在巴別塔頂樓開神會，替這段時間升上 Lv.2 以上的冒險者取二つ名（城市的日曆看得到下一次）。從外面來的老手早就有名字；你的眷族裡要是有 Lv.2 以上卻沒名字的人，下一次神會會補上。'],
  ['歐拉麗的冒險者', '城市的日曆看得到全城冒險者的人數和平均等級；名冊的「排行」把冒險者和所有家人一起排（同一級看這一級的偉業進度；剛升級、偉業還很少的人不會靠舊樓層擠到前面），也看得到你前面的人是誰。等級越高，城裡的人看你的眼神也會不一樣。城裡的冒險者也一直在長：點開認識的人看得到他這一級的偉業進度和升級紀錄，三天內升過級的名字旁有「↑升級」；你熟的人（好感 30 以上）快升級時，酒館會先傳出風聲。'],
  ['世界', '歐拉麗以外還有四個國家（上面的「世界」分頁）：各有人口、平均等級、國力，以及對歐拉麗的態度，會因為使節、通商、切磋、摩擦慢慢改變。歐拉麗有地下城，是最強的；但各國的國力大約是歐拉麗的三成半到五成半，而且會追趕——歐拉麗越強，他們練得越兇，被歐拉麗打敗也會更拚，國力旁邊的箭頭是最近幾天的消長；名次一有變動就會上新聞，每週還有一則世界排名。每一國都有叫得出名字的高手（世界頁看得到），國力追上來時高手也會升級。外國也會主動出手：挖角城裡 Lv.3 以上的冒險者去當教官或客將（有真人玩家的眷族不會被挖），半個月到一個月後回來，帶著外國的經驗；商人多的國家會在懸賞板貼高價收購單（照平常的 1.6 倍），城裡的冒險者也會搶，到期沒人交，商隊就去別的城市收；外國的高手偶爾也會下歐拉麗的地下城獵傳聞中的個體——被盯上的個體待不了多久，晚一步就被帶回國了。'],
  ['野外大討伐', '大約每 5 個世界日一次，預告 6 個世界小時，打 2 個世界日（現實約 1 小時）：各國比誰清掉的野外怪物多。這段時間你在地下城打倒的怪都算歐拉麗的戰果，越深的怪越算數。各國的國力不輸歐拉麗太多，沒人出力的話歐拉麗大約一半會輸：冒險者打得越多越有利，但一個人刷再久，加的也越來越少，要大家一起上；哪國輸了，下一次會派出更多人；歐拉麗要是贏得太輕鬆，下一次城裡有些人覺得「反正會贏」懶得出門，輸了又會回來——所以真正拉開差距的是肯出力的冒險者。歐拉麗拿第一，全城的冒險者得到「世界的祝福」（現實 2 小時）：裝備掉落 +30%、收入 +20%、移動 +30%、藥水回復 +20%、B19 以後的探索 +30%。個人戰果的排行裡也有城裡其他的冒險者，越強、越深的人算得越多；前三名的真人不管輸贏都有祝福（現實 3 小時；贏了效果 ×1.5，輸了要至少兩個人參加才算）。眷族之間也比出力：你打倒的怪記在自己的眷族上，城裡其他眷族的成員也一直在出力（大眷族人多、底子厚）。出力前三名的眷族，公會送謝禮給每個成員、眷族點數也會漲；小眷族要擠進前三，得全家一起拚。'],
  ['學術交流祭', '學術與魔法的國度阿爾提納，大約每兩週（現實約 7 小時）派學者團來歐拉麗，在公會前的廣場辦兩天的交流祭（前一天有消息；跟歐拉麗鬧得太僵的話就不來）。人在地面時可以去三個攤位，各一次：學術答辯（二十題，答對一題 5 分：十四題問怪物，你打過的優先，答完學者會講解那隻怪物從哪一層出現、怕什麼、抗什麼、會用什麼招；六題問魔法，你會的優先，問屬性、詠唱、是哪一類的魔法）；魔法展示（看你會幾個魔法、熟練多高、魔攻多強，最多 100 分）；研究協力（倉庫裡不同種類的素材各捐一個，挑存量最多、有兩個以上的；蒼晶、金核這類訂做用的不會拿，一種 10 分，最多 10 種）。阿爾提納的學者和城裡的魔導士也會參加。結束時照總分排名：110 分以上送一本普通本魔導書、200 分以上送精裝本，全場第一送古代魔導書和稱號「阿爾提納的客座講師」；參加三次以上有「學術交流祭的常客」。魔導書翻開就學會（已經會的就變成熟練），能力值不會因此變化。參加的人越多，阿爾提納對歐拉麗越友好。'],
  ['外國的戰爭、切磋大會', '跟歐拉麗不對盤的國家（拉基亞最常）會宣戰，交情好的國家會辦切磋大會；在野外大討伐被歐拉麗搶走第一、或是贏了歐拉麗的國家，都會更不對盤。預告半天、打一天；每個人可以在地面「出陣」一次，連打 5 場：戰爭時前面是那一國的兵（等級照他們訓練過的水準），最後是那一國叫得出名字的高手；切磋大會則會照你到過的最深層加厚、一場比一場兇，最後還是那國的高手。沒有人出陣的話，歐拉麗大約四成會輸；每打倒一個敵人，城外的士氣就高一點。人在地下城的話，可以先在「世界」分頁報名：開打後一回到地面就會出陣。打倒越多，公會發的報酬越多；戰爭時冒險者打得越好，歐拉麗越容易守住，輸了魔石會被搶、收購價低迷一陣子。城裡其他眷族的冒險者也會陸續出陣；每個眷族打倒的人數加起來比出力，前三名的眷族公會送謝禮給每個成員、眷族點數也會漲。還沒出陣也沒報名的時候，上方的「世界」分頁會亮紅點（戰爭遊戲還沒報名時則是「城市」分頁）。外國軍隊打完以後，世界頁可以觀看城外的戰況：各眷族最強的家人和出陣的冒險者，對上那個國家的軍隊。'],
  ['人口', '外國的冒險者會陸續搬來歐拉麗，國力和野外大討伐的名次越前面，來的人越多。人口每多一截，城裡會冒出新的小眷族；偶爾整個眷族會從外國搬過來。'],
  ['喝藥', 'HP 低於生存設定的門檻就會在出手時喝藥，不佔戰術清單的格子。'],
  ['同時最多幾隻', '生存設定可以限定場上同時有幾隻怪（含會叫同伴的）。設 1 就是單挑；0＝照樓層／遠征／誘蝶的上限。不用再開一下自動狩獵再關掉來變相卡隻數。異常事態「怪物宴會」是牆壁湧怪，不受這個上限；宴會結束後再照你的設定。'],
  ['法杖', '法杖的普攻是魔力彈：看「魔力」、不會被閃開、打得到飛行的怪，成長也長在魔力上。魔法威力 ×1.25、精神力上限 ×1.2，但身子骨弱。商店和訂做都有法杖；地城裡要到 B19 以後才撿得到。武技有魔力箭、魔力爆發、冥想、魔力護壁、星屑。'],
  ['武器的型', '每種武器底下有幾種型：短刀（雙刀、刺刀）、劍（細劍、彎刀）、重武器（戰斧、戰鎚）、長槍（戟、長矛）、法杖（短杖、長杖）。武技和熟練度照武器種類算，換型不用重練。雙刀普攻拆成三段刺（一般短刀兩段），更擅長磨硬殼。B19 以後撿到的型各有一點特色（攻擊少一點，換成攻速、暴擊、破甲、範圍、命中或精神力），訂做也有各型的款式。'],
  ['學區', '公會出資的海上學園，每 30 個世界日（現實約 15 小時）停靠歐拉麗一次，停 7 天（現實約 3.5 小時），靠岸前兩天會有消息。船上下來 12 個 Lv.1–2 的學生，各有潛力（早熟、大器晚成、天才……），每天挑一個眷族去參訪。在城市「學區」頁可以接待：帶看本部（只有那天來你們家的學生）、示範戰鬥（等級要比學生高，用同一種武器更有好感）、請吃飯送小東西（₣3,000×Lv）；每個學生一天一次。開船時，對你好感 40 以上的學生會來你的眷族應徵；學區出身的家人練得比一般新人快。其他學生有的會留下來加入別的眷族。停靠期間也可以帶學生去實習（只能帶當天來你家參訪的學生；Lv.1 的到 B5、Lv.2 的到 B7，每個學生一天一次；出發前可以一個一個加，也可以一次全帶）：回到地面時照打倒的數量評分（S 150 隻、A 80、B 30），加好感和學區點數，學生也會學你的武器；走得比學生能去的更深，學生會自己折返（好感 −10），你倒下的話學生也受傷（好感 −15、公會評價 −3）。平安結算 3／10 趟分別拿到稱號「帶過實習生的人」「學區的實習老師」。模擬戰：三個學生組隊挑戰你，一天一次，練習用、不影響成長，贏輸都有好感和學區點數。老師的課（付學區點數或法利）：迷宮學（移動 +20%、藥水 +15%）、商學（賣價 +8%），效果現實 1 小時；流派理論讓下一次流派重置或退一點半價。退役老兵「鐵壁」葛倫的實戰指導（5 點、一天一次）：打得過他就拿到稱號「學區教官認可」，等級越高越有機會。停靠的最後一天是學區祭：可以去聽學生的成果發表（每屆一次，學區點與好感；第一次有稱號「聽過發表的人」），也可以用 6 點換紀念胸針（每次學區祭一個）；那次停靠接待過 3 次以上的人，開船時拿到稱號「學區祭的常客」。沒有去處的學生，下一次會長大一級回來（最多 6 個），之前的好感都還在。實習的學生會編進你的隊伍，照自己的職責出手、也會挨打（被打倒就退到牆邊、好感 −5）。打倒的數量算整隊的。今天來你家參訪的學生，可以一次全部帶下去實習，不限人數：樓層照隊裡最低的上限，結算時每個人都加好感，學區點數照人數多給。實習中，行動頁會顯示現在的評分、離下一個評分還差幾隻。'],
  ['深層的飾品', 'B19 以後掉的項鍊、耳環、戒指，額外屬性裡多了幾種：吸血（打出的傷害回一部分 HP，最多 10%）、反擊（被打時有機會回敬一下，最多 35%）、魔力回復（戰鬥中每秒回精神力，最多 2%）、掉落率、探索（找樓梯更快，最多 +50%）、強敵傷害（稀有怪、強化種、樓層主、異端兒，最多 +40%）、狀態抗性（中毒、流血、灼燒、暈眩、緩速的時間變短，最多 60%）。添石、鍛冶也加得到。'],
  ['魔劍武器', '同一個工房的架子最上面，也有拿在手上用的魔劍：七種武器（含弓、拳套、法杖）都有，基本數值是同種訂做品的 85%（魔劍 ₣120 萬起，照 B13 以內的訂做品；上等魔劍 ₣1,800 萬，照深層的）。裝在主手時，普攻帶屬性（炎、雷、冰；弱點 ×1.5、抗性 ×0.5），戰鬥中每 15 秒自己放出一發整片的屬性魔法（攻擊力 ×4／上等 ×6，對強敵最多削掉最大 HP 的 15%）。每放一發扣一點耐久（魔劍 300、上等 600），用完劍身就裂了：還是能當普通武器，但屬性和魔法都沒了，要在地面送修（整把修好：魔劍 ₣30 萬、上等 ₣300 萬；只用掉一部分就照比例）。'],
  ['魔劍', '赫菲斯托斯眷族的工房賣一次性的魔劍（炎、雷、冰）：魔劍 ₣20,000 整片約 2,000 點、上等魔劍 ₣90,000 約 8,000 點，打中弱點 ×1.5、抗性 ×0.5，最多帶 3 把。場上有強敵（稀有怪、強化種、樓層主、歌利亞……）或同時 4 隻以上的怪時自動揮出，揮完就碎。不用你的魔力，也不會讓能力成長；對強敵最多只削掉牠最大 HP 的三成，剩下的要靠自己。'],
  ['高等回復藥', '迪安凱特治療院的藥：HP 掉到 25% 以下時自動喝，一次回 60%，最多帶 10 瓶。成員 ₣1,200、聲望 40 以上的熟客 ₣2,400，其他人 ₣6,000。'],
  ['藥水', '腰包一開始塞得下 30 瓶，藥舖賣更大的腰包，眷族本部的藥房也能讓你多帶幾瓶。多買的放在家裡，每次回到地面會自動補滿腰包。B4、B8、B12、B16 的角落有冒險者擺攤，藥價是地面的三倍；腰包快空、身邊沒有怪的時候會自己去買。深層也有：B24 和 B37 是五倍；B50 深層營地的商人原本四倍，蓋好藥商帳篷後改兩倍，在營地休息時腰包少於一半就會補。'],
  ['料理、時間', '料理吃了之後，下一趟下地城有效，回到地面就消化掉。世界的一天比現實快得多；伺服器關著的時候，世界的時間也停著。'],
].map(([t, d]) => `<details><summary>${t}</summary><div class="small">${d}</div></details>`).join('') + '</section>';
// 搜尋：標題或內容有關鍵字的才留下，並展開；清空就全部收回
let bookSub = store('oi_booksub', 'rules'), bookBand = 'all', bookQ = '';
document.addEventListener('input', (e) => {
  if (e.target.id === 'shopQ') { shopQ = e.target.value; if (V) renderTab(V); return; }
  if (e.target.id === 'bookQ') { bookQ = e.target.value; if (V) renderTab(V); return; }
  if (e.target.id !== 'rulesQ') return;
  const q = e.target.value.trim().toLowerCase(), box = e.target.closest('.rules'); let n = 0;
  for (const d of box.querySelectorAll('details')) {
    const hit = !q || d.textContent.toLowerCase().includes(q);
    d.hidden = !hit; d.open = !!q && hit; if (hit) n++;
  }
  $('rulesNone').hidden = n > 0;
});
function equipNotes(it, off) {
  const n = [], main = G.eq.weapon, sh = G.eq.shield;
  if (off) { n.push(!main || !main.offOk ? ['bad', '主手要是短刀或單手劍，才能拿第二把武器。'] : ['info', `雙持：普攻後有機率用副手追擊（${it.sub === 'dagger' ? '短刀約一半' : '單手劍約三分之一'}的機會），追擊不算在「每秒傷害」裡。`]); return n; }
  const ot = it.slot === 'shield' && CAT && CAT.offhand && CAT.offhand[it.sub];
  if (ot) {
    if (!main || main.sub !== ot.req) n.push(['bad', `${ot.noun}必須搭配${(CAT.wtype && CAT.wtype[ot.req]) || ot.req}才能裝備。`]);
    else n.push(['info', ot.d]);
  } else if (it.slot === 'shield' && main && main.twoHand) n.push(['bad', `雙手握著${main.n}，騰不出手拿盾。`]);
  // 換武器類型：熟練度、流派、戰術清單的武技都跟著武器走（PLAYTEST C6）
  const curT = main ? main.sub : (V && V.wt);
  if (it.slot === 'weapon' && curT && it.sub && it.sub !== curT) n.push(['bad', `換成${CAT.wtype[it.sub] || it.sub}，用${CAT.wtype[curT] || curT}練出來的招式就得從頭來過。`]);
  if (it.slot === 'weapon' && sh) {
    const sht = sh.slot === 'shield' && CAT && CAT.offhand && CAT.offhand[sh.sub];
    if (sht) { if (it.sub !== sht.req) n.push(['warn', `${sh.n} 得收起來。`]); }
    else if (it.twoHand) n.push(['warn', `${sh.n} 得收起來。`]);
    else if (!it.offOk && sh.slot === 'weapon') n.push(['warn', `${sh.n} 得收起來。`]);
  }
  return n;
}

function itemCard(it, acts) {
  if (!it) return '<div class="dim small pempty">點一件裝備看詳細、強化或分享到聊天。</div>';
  let h = `<div class="icard q-${it.q}"><div class="ihead"><b>${iname(it)}</b><span class="sp"></span><span class="qtag">${QN(it.q)}</span></div>
    <div class="dim small">${esc(subN(it))}・${srcN(it)}${it.lock ? '・已鎖' : ''}${it.worn ? '・裝備中' : ''}</div>`;
  if (it.d) h += `<div class="idesc">${esc(it.d)}</div>`;
  h += attrBlock(it) + mwBox(it);
  h += `<div class="dim small">${it.lim ? `強化 ${it.tries}/${it.lim} 次` : '不能強化'}・賣 ₣${fmt(it.price)}</div>`;
  return h + (acts ? `<div class="row iacts">${acts}</div>` : '') + '</div>';
}
// 魔劍武器（R4）：屬性、自己放的魔法、耐久
const mwBox = (it) => (it.mw ? `<div class="ist mwb"><div class="isth">魔劍<span class="dim">${it.mw.dur > 0 ? `還能放 ${it.mw.dur}/${it.mw.max} 發` : '劍身裂了'}</span></div><div>普攻帶${esc(it.mw.el)}屬性</div><div>戰鬥中約每 ${it.mw.cd} 秒自己放出攻擊力 ×${it.mw.k} 的整片${esc(it.mw.el)}魔法</div>${it.mw.dur > 0 ? '' : '<div class="down">裂了：屬性和魔法都沒了，要回工房送修。</div>'}</div>` : '');
// 紫裝套裝詳細卡片（裝備詳情與裝備頁總覽共用）
function vsetCard(k, compact) {
  const VS = V && V.vsets; if (!VS || !VS.sets || !VS.sets[k]) return '';
  const S = VS.sets[k], worn = (VS.worn && VS.worn[k]) || 0;
  const flTxt = S.floors && S.floors.length ? `B${S.floors[0]}–${S.floors[S.floors.length - 1]}` : '';
  const slotsHtml = (S.slots || []).map((sl) => {
    const has = G && G.eq && G.eq[sl] && G.eq[sl].vset === k;
    const nm = (S.names && S.names[sl]) || SN(sl);
    return `<span class="vset-sl${has ? ' on' : ''}">${has ? '✓ ' : ''}${esc(SN(sl))}・${esc(nm)}</span>`;
  }).join('');
  const bLine = (need) => {
    const b = S.bonus && S.bonus[need]; if (!b) return '';
    const on = worn >= need;
    return `<div class="vset-line${on ? ' on' : ' dim'}"><span class="vset-badge${on ? ' on' : ''}">${need} 件${on ? '・已啟動' : ''}</span> ${esc(b.d)}</div>`;
  };
  return `<div class="ist vsetb"><div class="q-violet qn"><b>🟣 紫套【${esc(S.n)}】</b> <span class="vset-cnt">目前 ${worn}/4 件</span>${flTxt ? ` <span class="dim small">${flTxt}</span>` : ''}</div>`
    + (compact ? '' : `<div class="dim small">${esc(S.d)}</div>`)
    + bLine(2) + bLine(4)
    + (slotsHtml ? `<div class="vset-slots">${slotsHtml}</div>` : '')
    + '</div>';
}
// 神匠被動、被動共鳴、樓層主靈魂銘刻、職業副手、紫裝套裝：卡片和詳細頁共用
const pasBox = (it) =>
  (it.pas ? `<div class="ist pas"><div class="q-myth qn"><b>被動【${esc(it.pas.n)}】</b>${it.evo ? ' <span class="dim small">已進化</span>' : ''}${it.pasRes >= 2 ? ` <span class="res-tag">✦ 共鳴 ×${it.pasRes}（升格進階＋全屬性）</span>` : it.willRes >= 2 ? ' <span class="res-tag dim">✦ 換上後觸發被動共鳴</span>' : ''}${it.pasPow && it.pasPow < 100 ? ` <span class="red small">⚠ 材質落後當前樓層（威能 ${it.pasPow}%，建議換深層裝或重鍛進化）</span>` : ''}</div><div>${esc(it.pas.d)}</div></div>` : '')
  + (it.soul ? `<div class="ist soul"><div class="gold qn"><b>✨ 靈魂銘刻【${esc(it.soul.n)}】</b> <span class="dim small">${esc(it.soul.lord)}</span></div><div class="small">${esc(it.soul.d)}</div></div>` : '')
  + (it.temper ? `<div class="ist soul"><div class="gold qn"><b>🔨 神匠淬鍊</b> <span class="dim small">「${esc(it.temper.by)} 淬鍊」</span></div><div class="small">${esc(it.temper.d)}</div></div>` : '')
  + (it.offhand ? `<div class="ist offh"><div class="cyan qn"><b>職業副手【${esc(it.offhand.noun)}】</b></div><div class="small">${esc(it.offhand.d)}</div></div>` : '')
  + (it.vset ? vsetCard(it.vset, false) : '');
function attrBlock(it) {
  const hd = (t, n) => `<div class="isth">${t}${n ? `<span class="dim">${n}</span>` : ''}</div>`;
  let h = it.fixed.length ? `<div class="ist">${hd(it.q === 'myth' ? '神匠固定屬性' : `基本屬性${CAT && CAT.qbase && CAT.qbase[it.q] > 1 ? `（${esc(CAT.quality[it.q].n)} ×${CAT.qbase[it.q]}）` : ''}`, '')}${it.fixed.map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : '';
  h += pasBox(it);
  if (it.lines.length) h += `<div class="ist lines">${hd(it.q === 'myth' ? '神匠詞條（固定・不能洗）' : '附加詞條', it.q === 'myth' ? `${it.lines.length} 條・依被動流派配好` : `${it.lines.length} 條・T1 最好、T5 最差`)}${it.lines.map((l) => `<div>${esc(l.t)} <span class="tier t${l.tier}">T${l.tier}</span></div>`).join('')}</div>`;
  if (it.mile && it.mile.length) h += `<div class="ist enh">${hd('鍛造的境界', '')}${it.mile.map((m) => `<div class="${m.on ? 'q-rare' : 'dim'}">+${m.at}【${esc(m.n)}】${esc(m.t)}</div>`).join('')}</div>`;
  if (it.enh.length) h += `<div class="ist enh">${hd('強化', '')}${it.enh.map((e) => `<div>${esc(CAT.dirs[e.d].n)} ×${e.n}：${esc(e.t)}</div>`).join('')}</div>`;
  return h;
}
// 詳細卡的按鈕：主要動作在最前面，一步到位
function itemActs(it, town) {
  if (!it) return '';
  let a = '';
  if (it.worn) a += `<button class="btn small" data-act="unequip" data-slot="${it.at || it.slot}">卸下</button>`;
  else {
    const bad = equipNotes(it, false).some(([t]) => t === 'bad');
    a += `<button class="btn small ${it.offOk && cmpOff ? '' : 'primary'}" data-act="equip" data-id="${it.id}" ${dis(bad, (equipNotes(it, false).find(([t]) => t === 'bad') || [, ''])[1])}>${it.offOk ? '裝到主手' : '裝備'}</button>`;
    if (it.offOk) a += `<button class="btn small ${cmpOff ? 'primary' : ''}" data-act="equipoff" data-id="${it.id}" ${G.eq.weapon && G.eq.weapon.offOk ? '' : 'disabled title="主手要是短刀或單手劍"'}>裝到副手</button>`;
  }
  a += '<span class="acts2">';
  a += `<button class="btn small" data-act="lock" data-id="${it.id}">${it.lock ? '解鎖' : '上鎖'}</button>`;
  a += `<button class="btn small" data-act="shareit" data-id="${it.id}" title="貼到聊天室，別人點開看得到數值（輸入框裡的字會一起送出）">分享</button>`;
  if (!it.worn) a += `<button class="btn small" data-act="sellitem" data-id="${it.id}" ${town && !it.lock ? '' : 'disabled'} title="${it.lock ? '上鎖的不能賣' : town ? '' : '要回到地面才能賣'}">賣 ₣${fmt(it.price)}</button>`;
  if (it.mw && it.mw.dur < it.mw.max) a += `<button class="btn small" data-act="mwfix" data-id="${it.id}" ${town ? '' : 'disabled title="要回到地面才能送修"'}>送修 ₣${fmt(it.mw.fix)}</button>`;
  if (it.lim > it.tries || !it.stone) a += `<button class="btn small" data-act="toshop" data-id="${it.id}">強化 ›</button>`;
  return a + '</span>';
}
// 選中的裝備：詳細＋比較（比較的數字由 gearLive 另外填，按鈕不會被換掉）
function gearDetail(it, town) {
  const t = cmpTarget(it, cmpOff && it.offOk && !it.worn);
  let h = `<div class="gdet q-${it.q}">
    <div class="ihead"><b>${iname(it)}</b><span class="qtag">${QN(it.q)}</span><span class="sp"></span><button class="x" data-act="desel" title="收起（Esc）" aria-label="收起">×</button></div>
    <div class="dim small">${esc(subN(it))}・${srcN(it)}${it.lim ? `・強化 ${it.tries}/${it.lim}` : '・不能強化'}${it.lock ? '・<span class="gold">已鎖</span>' : ''}${it.worn ? '・裝備中' : ''}</div>
    <div class="row iacts">${itemActs(it, town)}</div>`;
  if (it.offOk && !it.worn) h += `<div class="seg" role="tablist"><span class="dim small">比較：</span>
    <button class="${cmpOff ? '' : 'on'}" data-cmpoff="0">主手${G.eq.weapon ? '（' + esc(G.eq.weapon.n) + '）' : ''}</button><button class="${cmpOff ? 'on' : ''}" data-cmpoff="1">副手${G.eq.shield ? '（' + esc(G.eq.shield.n) + '）' : '（空）'}</button></div>`;
  for (const [k, s] of equipNotes(it, cmpOff && it.offOk && !it.worn)) h += `<div class="note ${k}">${esc(s)}</div>`;
  h += pasBox(it) + mwBox(it);
  h += `<div class="gcmp"><div class="cmpsec"><div class="cmph">${it.worn ? '卸下會少掉' : t.cur ? `屬性 <span class="dim">vs 身上的${esc(SN(t.slot))}「${esc(t.cur.n)}」</span>` : `屬性 <span class="dim">（${esc(SN(t.slot))}目前是空的）</span>`}</div>${attrCmp(it, t)}</div>
    <div class="cmpsec"><div class="cmph">${it.worn ? '卸下後的戰鬥數值' : '換上後的戰鬥數值'}</div><div class="fcmp" data-pvid="${it.id}"><div class="dim small">計算中…</div></div></div></div>`;
  if (it.d) h += `<div class="idesc">${esc(it.d)}</div>`;
  return h + '</div>';
}
// 裝備屬性逐條比較：名稱｜身上｜這件｜差
function attrCmp(it, t) {
  const offK = (x, slot) => (x && slot === 'shield' && x.slot === 'weapon' ? .5 : 1);
  const A = attrsOf(it, it.worn ? 1 : offK(it, t.slot)), C = it.worn ? new Map() : attrsOf(t.cur, offK(t.cur, t.slot));
  // 同名的放在一起（防禦、防禦%）；同名又同時有平的和百分比的，百分比那條標「%」
  const keys = [...new Set([...A.keys(), ...C.keys()])], nm = (k) => (A.get(k) || C.get(k)).n;
  keys.sort((a, b) => keys.findIndex((k) => nm(k) === nm(a)) - keys.findIndex((k) => nm(k) === nm(b)) || a.length - b.length);
  const dup = new Set(keys.filter((k) => !k.endsWith('%') && keys.includes(k + '%')).map((k) => k + '%'));
  if (!keys.length) return '<div class="dim small pempty">這件沒有額外屬性。強化或神匠詞條會出現在這裡。</div>';
  let h = `<div class="dtab"><span></span><span class="dim">${it.worn ? '' : '身上'}</span><span class="dim">${it.worn ? '現在' : '這件'}</span><span></span>`;
  for (const k of keys) {
    const a = A.get(k), c = C.get(k), x = a || c, va = a ? a.v : 0, vc = c ? c.v : 0;
    const d = it.worn ? -va : va - vc, dd = Math.abs(d) < .05 ? 0 : d;
    h += `<span>${esc(x.n)}${dup.has(k) ? '%' : ''}</span><span class="dim">${it.worn ? '' : c ? attrFmt(x, vc) : '—'}</span><span>${a ? attrFmt(x, va) : '—'}</span>` +
      `<span class="${dd > 0 ? 'up' : dd < 0 ? 'down' : 'same'}">${dd ? sgn(dd, attrFmt(x, Math.abs(dd))) : '不變'}</span>`;
  }
  h += '</div>';
  if (t.slot === 'shield' && ((it.slot === 'weapon' && !it.worn) || (t.cur && t.cur.slot === 'weapon'))) h += '<div class="dim small">副手的武器屬性算一半（上面已經折半）。</div>';
  return h;
}
// 戰鬥數值的差：只列有變的，戰力和每秒傷害放最前面
function finalCmp(p) {
  if (!p) return '<div class="dim small">計算中…</div>';
  const a = p.before, b = p.after, keys = ['pow', ...SGROUPS.flatMap(([, L]) => L.map((d) => d[0]))];
  const rows = keys.filter((k) => diffOf(k, a, b));
  if (!rows.length) return '<div class="same small">戰鬥數值完全不變。</div>';
  let h = '<div class="dtab f">';
  for (const k of rows) {
    const f = NF[k === 'pow' ? 'i' : SDEF[k][2]], d = diffOf(k, a, b), up = k === 'pow' ? d > 0 : better(k, d);
    h += `<span class="${k === 'pow' ? 'b' : ''}" ${k === 'pow' ? `title="${POW_TIP}"` : ''}>${k === 'pow' ? '戰力' : SDEF[k][1]}</span><span class="dim">${f.v(a[k] || 0)}</span><span>→ ${f.v(b[k] || 0)}</span><span class="${up ? 'up' : 'down'}">${sgn(d, f.d(d))}</span>`;
  }
  const same = keys.length - rows.length;
  return h + `</div><div class="same small">其餘 ${same} 項不變。</div>`;
}
// 背包每一列右邊的小記號：戰力變化（金色＝變強）
function pvMark(it) {
  const p = pvGet(it.id); if (!p) return '';
  const d = diffOf('pow', p.before, p.after) && p.after.pow - p.before.pow;
  if (Math.abs(d) >= .5) return `<span class="${d > 0 ? 'gold' : 'down'}" title="換上後戰力 ${d > 0 ? '增加' : '減少'}">${d > 0 ? '▲' : '▼'}${fmt(Math.abs(d))}</span>`;
  const ks = Object.keys(SDEF).filter((k) => diffOf(k, p.before, p.after));
  if (ks.length && ks.every((k) => better(k, diffOf(k, p.before, p.after)))) return '<span class="gold" title="沒有任何數值變差">▲</span>';
  return ks.length ? '<span class="same" title="有增有減">±</span>' : '<span class="same" title="戰鬥數值不變">＝</span>';
}
function invRow(it) {
  return `<div class="irow q-${it.q} ${sel === it.id ? 'sel' : ''}" data-item="${it.id}" tabindex="0"><span class="qtag">${QN(it.q)}</span><span class="in">${iname(it)}</span>` +
    `${it.lock ? '<span class="lk" title="已鎖">鎖</span>' : ''}${it.isNew ? '<span class="new">新</span>' : ''}<span class="meta">${esc(SN(it.slot))}${it.f ? '・B' + it.f : ''}</span><span class="pvm" data-pvm="${it.id}"></span></div>`;
}
function irow(it) { // 工坊頁的清單
  return `<div class="irow q-${it.q} ${sel === it.id ? 'sel' : ''}" data-item="${it.id}"><span class="qtag">${QN(it.q)}</span><span class="in">${iname(it)}</span>` +
    `${it.lock ? '<span class="lk">鎖</span>' : ''}${it.isNew ? '<span class="new">新</span>' : ''}<span class="meta">${esc(SN(it.slot))}${it.f ? '・B' + it.f : ''}${it.worn ? '・裝備中' : ''}</span></div>`;
}
const SORTS = { q: '品質', new: '最新', f: '樓層', slot: '部位', pow: '戰力變化' };
function sortInv(L) {
  const qo = (x) => CAT.qorder.indexOf(x.q), so = (x) => CAT.slots.indexOf(x.slot);
  const pw = (x) => { const p = pvGet(x.id); return p ? p.after.pow - p.before.pow : -1e9; };
  const by = { q: (a, b) => qo(b) - qo(a) || b.band - a.band || b.plus - a.plus, new: (a, b) => (b.isNew - a.isNew) || G.inv.indexOf(b) - G.inv.indexOf(a),
    f: (a, b) => (b.f || 0) - (a.f || 0) || qo(b) - qo(a), slot: (a, b) => so(a) - so(b) || qo(b) - qo(a), pow: (a, b) => pw(b) - pw(a) || qo(b) - qo(a) }[invSort] || ((a, b) => 0);
  return L.sort(by);
}
const SELL_HI = ['rare', 'violet', 'named', 'myth'];
function junkInfo(qs) { const L = G.inv.filter((x) => !x.lock && qs.includes(x.q) && !(SELL_HI.includes(x.q) && x.plus > 0)); return { n: L.length, v: L.reduce((a, x) => a + x.price, 0), L }; }
function renderGearTab(v) {
  const town = !!v.loc.town;
  once('gear', [v.invVer, sel, invSlot, invSort, cmpOff, town, !!CAT, !!G, JSON.stringify(v.loadouts && v.loadouts.list), JSON.stringify(v.vsets && v.vsets.worn), JSON.stringify(v.vsets && v.vsets.active)], () => {
    if (!G || !CAT) { $('tab-gear').innerHTML = '<div class="empty-s">讀取裝備中…</div>'; return; }
    const cur = sel && findIt(sel);
    if (sel && !cur) sel = null;
    const eqN = CAT.slots.filter((s) => G.eq[s]).length;
    let h = `<section class="gsec"><div class="sech"><b>裝備中</b><span class="dim small">${eqN}/${CAT.slots.length}</span><span class="sp"></span><button class="btn small" data-tabgo="forge">工坊：強化・進化 ›</button></div>
      <div class="eqgrid">` + CAT.slots.map((s) => {
      const it = G.eq[s], on = it && sel === it.id;
      return `<div class="eqslot ${it ? 'q-' + it.q : 'empty'} ${on ? 'sel' : ''} ${invSlot === s ? 'flt' : ''}" data-eqslot="${s}" ${it ? `data-item="${it.id}"` : ''} tabindex="0" title="${it ? '看詳細，背包只列這個部位' : '背包只列這個部位'}">` +
        `<span class="sl">${esc(SN(s))}${it && it.slot === 'weapon' && s === 'shield' ? '・武器' : ''}</span><b>${it ? iname(it) : '—'}</b></div>`;
    }).join('') + `</div>${cur && cur.worn ? gearDetail(cur, town) : ''}`;
    const LO = v.loadouts || { list: [], max: 6 };
    h += `<details class="gsec-sub" data-keep="oi_gloadout" ${store('oi_gloadout', '0') === '1' ? 'open' : ''}><summary class="sech"><b>換裝方案</b><span class="dim small">${(LO.list || []).length}/${LO.max || 6}</span><span class="sp"></span>
      <button class="btn small" data-a="loadoutSave" ${dis(!town, '要在地面')} title="記住現在身上這套">記住這套</button><span class="dim small chev"></span></summary>`;
    if ((LO.list || []).length) {
      h += `<div class="ilist">` + LO.list.map((x) => `<div class="srow2 irow"><div class="in2"><b>${esc(x.n)}</b> <span class="dim small">${x.have}/${x.nSlot} 件在</span></div>
        <span class="gact"><button class="btn small primary" data-a="loadoutApply" data-i="${x.i}" ${dis(!town || x.have < 1, !town ? '要在地面' : '一件都不在')}>換上</button>
        <button class="btn small" data-a="loadoutDel" data-i="${x.i}">刪</button></span></div>`).join('') + `</div>`;
    } else {
      h += '<div class="dim small pempty">還沒有換裝方案。地面穿好一套後點「記住這套」，之後可一鍵換上。</div>';
    }
    h += '</details>';
    if (v.vsets && v.vsets.worn) {
      const wk = Object.keys(v.vsets.worn).filter((k) => v.vsets.worn[k] > 0);
      if (wk.length) {
        h += `<details class="gsec-sub vset-panel" data-keep="oi_gvsets" ${store('oi_gvsets', '1') === '1' ? 'open' : ''}><summary class="sech"><b class="q-violet">🟣 紫裝套裝效果</b><span class="dim small">${v.vsets.active && v.vsets.active.length ? `已啟動 ${v.vsets.active.length} 項` : '湊滿 2 件或 4 件啟動效果'}</span><span class="sp"></span><span class="dim small chev"></span></summary>${wk.map((k) => vsetCard(k, true)).join('')}</details>`;
      }
    }
    h += `</section>`;
    // 角色數值（內容由 gearLive 填，這裡只放外框；收合狀態記在 localStorage）
    const open = store('oi_gstats', innerWidth > 700 ? '1' : '0') === '1';
    h += `<details class="gsec gstats" data-keep="oi_gstats" ${open ? 'open' : ''}><summary class="sech"><b>角色數值</b><span class="dim small" id="gHead"></span><span class="sp"></span><span class="dim small chev"></span></summary><div id="gStats"></div></details>`;
    // 背包
    const cnt = (s) => G.inv.filter((x) => s === 'all' || x.slot === s).length;
    const list = sortInv(G.inv.filter((x) => invSlot === 'all' || x.slot === invSlot));
    const newN = G.inv.filter((x) => x.isNew).length;
    h += `<section class="gsec"><div class="sech"><b>背包</b><span class="dim small ${G.inv.length >= G.max ? 'down' : G.inv.length >= G.max * .9 ? 'warn-t' : ''}">${G.inv.length}/${G.max}</span>${newN ? `<span class="new">新 ${newN}</span>` : ''}<span class="sp"></span>${newN ? '<button class="btn small" data-act="seen">全部看過</button>' : ''}
      <label class="sort dim small">排序<select id="iSort">${Object.entries(SORTS).map(([k, n]) => `<option value="${k}" ${invSort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="chips">${['all', ...CAT.slots].map((s) => { const n = cnt(s); return `<button class="chip ${invSlot === s ? 'on' : ''}" data-islot="${s}" ${dis(!(n || s === 'all' || invSlot === s), `背包裡沒有${s === 'all' ? '' : SN(s)}`)}>${s === 'all' ? '全部' : esc(SN(s))}<i>${n}</i></button>`; }).join('')}</div>
      <div class="ilist">`;
    h += list.length ? list.map((it) => invRow(it) + (cur && cur.id === it.id ? gearDetail(it, town) : '')).join('')
      : `<div class="dim small pempty">${G.inv.length ? `背包裡沒有${esc(SN(invSlot))}。<button class="btn small" data-islot="all">看全部</button>` : '背包是空的。打怪會掉裝備，商店也買得到。'}</div>`;
    const j1 = junkInfo(['plain']), j2 = junkInfo(['plain', 'fine']);
    h += `</div><div class="row junk"><span class="dim small">一次賣掉沒上鎖的：</span>
      <button class="btn small" data-act="junk" data-qs="plain" ${dis(!town || !j1.n, !town ? '要回到地面才能賣' : '背包裡沒有沒上鎖的正品')}>正品 ${j1.n} 件 ₣${fmt(j1.v)}</button>
      <button class="btn small" data-act="junk" data-qs="plain,fine" ${dis(!town || !j2.n, !town ? '要回到地面才能賣' : '背包裡沒有沒上鎖的正品、上品')}>正品＋上品 ${j2.n} 件 ₣${fmt(j2.v)}</button>
      ${[['rare', '藍'], ['violet', '紫'], ['named', '金'], ['myth', '紅']].map(([q, cn]) => { const j = junkInfo([q]); return j.n ? `<button class="btn small q-${q} sellhi" data-act="junk" data-qs="${q}" ${dis(!town, '要回到地面才能賣')}>${QN(q)}（${cn}）${j.n} 件 ₣${fmt(j.v)}</button>` : ''; }).join('')}
      ${town ? '' : '<span class="dim small">（要回到地面才能賣）</span>'}</div></section>`;
    // 倉庫的素材（收合）
    const mats = Object.entries(v.mats), matN = mats.reduce((a, [, q]) => a + q, 0);
    h += `<details class="gsec" data-keep="oi_gmats" ${store('oi_gmats', '0') === '1' ? 'open' : ''}><summary class="sech"><b>倉庫的素材</b><span class="dim small">${matN} 個</span><span class="sp"></span><span class="dim small chev"></span></summary>`;
    h += mats.length ? mats.map(([n, q]) => `<div class="grow"><div>${esc(n)} <span class="dim">×${q}</span></div><div class="gact"><span class="dim small">單價 ₣${CAT.matPrice[n] || 0}</span>${town ? `<button class="btn small" data-sellmat="${esc(n)}">全部賣掉 ₣${fmt((CAT.matPrice[n] || 0) * q)}</button>` : ''}</div></div>`).join('')
      : '<div class="dim small pempty">素材倉庫是空的。回到地面時會自動收進這裡，可以拿去商店訂做裝備。</div>';
    h += '</details>';
    const page = $('tab-gear'), top = page.scrollTop;
    page.innerHTML = h; page.scrollTop = top;
    gearLive(v, true);
  });
  gearLive(v, false);
}
// 每次更新：只改數字和按鈕的可用狀態，不重建
let liveSig = '';
function gearLive(v, force) {
  if (!G || !CAT || !$('gStats')) return;
  const fight = !!(v.mons.length && !v.loc.town);
  for (const b of $('tab-gear').querySelectorAll('[data-act=equip],[data-act=equipoff],[data-act=unequip]')) {
    if (b.dataset.why == null) { b.dataset.why = b.disabled ? '1' : ''; b.dataset.t0 = b.title; }
    b.disabled = !!b.dataset.why || fight; b.title = fight ? '戰鬥中不能換裝備' : b.dataset.t0;
  }
  // 提示一直留著（只換顏色），怪一下出現一下消失時版面才不會跳
  for (const e of $('tab-gear').querySelectorAll('.fighthint')) e.classList.toggle('on', fight);
  const s = JSON.stringify([pvSig, PV.size, sel, cmpOff, statOpen]);
  if (!force && s === liveSig) return;
  liveSig = s;
  // 背包的戰力記號
  for (const e of $('tab-gear').querySelectorAll('[data-pvm]')) { const it = findIt(e.dataset.pvm); const h = it ? pvMark(it) : ''; if (e.innerHTML !== h) e.innerHTML = h; }
  // 比較
  const cur = sel && findIt(sel), p = cur && pvGet(cur.id, cmpOff && cur.offOk && !cur.worn);
  const fc = $('tab-gear').querySelector('.fcmp'); if (fc) fc.innerHTML = finalCmp(p);
  $('gStats').innerHTML = statPanel(baseStats(), p && p.after, cur);
  const B = baseStats();
  $('gHead').textContent = B ? `戰力 ${fmt(B.pow)}・每秒傷害 ${NF.f1.v(B.dps)}・HP ${fmt(B.maxhp)}` : '';
  $('gHead').title = POW_TIP;
}
// 角色數值面板：四組，點一列看來源；選了裝備時，有變的數值旁邊直接標「→ 新值」
function statPanel(B, A, cur) {
  if (!B) return '<div class="empty-s">計算中…</div>';
  let h = '<div class="sgrid">';
  for (const [gn, L] of SGROUPS) {
    const rows = L.filter(([k, , , must]) => must || Math.abs(B[k] || 0) >= NF[SDEF[k][2]].eps || (A && Math.abs(A[k] || 0) >= NF[SDEF[k][2]].eps));
    h += `<div class="sgrp"><div class="sgh">${gn}</div>`;
    if (!rows.length) h += '<div class="dim small pempty">現在沒有額外加成。眷族設施、餐食、學區課等會列在這裡。</div>';
    for (const [k, n, f, , , tip] of rows) {
      const F = NF[f], d = A ? diffOf(k, B, A) : 0, open = statOpen === k;
      h += `<div class="srow ${open ? 'open' : ''}" data-stat="${k}" title="${esc(tip || '')}"><span class="sn">${n}</span><span class="sv">${F.v(B[k] || 0)}</span>` +
        (d ? `<span class="sd ${better(k, d) ? 'up' : 'down'}">→ ${F.v(A[k] || 0)}</span>` : '<span class="sd"></span>') + '</div>';
      if (open) h += `<div class="ssrc">${srcText(k, B)}</div>`;
    }
    h += '</div>';
  }
  h += '</div>';
  h += `<div class="dim small shint">${cur ? `「→」是${cur.worn ? '卸下' : '換上'}「${esc(cur.n)}」之後的數值。` : ''}點一列看數值從哪裡來。</div>`;
  return h;
}
function srcText(k, B) {
  const tip = SDEF[k][5];
  if (k === 'dps' || k === 'itv') return esc(tip);
  const L = gearSrc(k), F = NF[SDEF[k][2]], g = L.reduce((a, [, d]) => a + d, 0), rest = (B[k] || 0) - g;
  let h = L.length ? `<span>裝備 <b class="${g >= 0 ? 'up' : 'down'}">${sgn(g, F.d(g))}</b>（${L.map(([it, d]) => `${esc(it.n)} ${sgn(d, F.d(d))}`).join('、')}）</span>` : '<span class="dim">裝備：沒有加成</span>';
  if (Math.abs(rest) >= F.eps) h += `<span>能力值・流派・技能・眷族 <b>${F.v(rest)}</b></span>`;
  return h + (tip ? `<span class="dim">${esc(tip)}</span>` : '');
}
// 強化成功率（跟 items.js 同一條公式）
function enhRateC(it, n, b = 0) {
  const pen = ['rare', 'named', 'set', 'myth'].includes(it.q) ? .24 : it.q === 'fine' ? .12 : 0, p = it.plus;
  return Math.min(1, Math.min(Math.max(.6, .97 - .045 * p), Math.max(.3, .92 - .07 * p - pen) + .4 * (1 - Math.pow(.8, Math.max(1, n) - 1))) + .05 * b);
}
// 放到 100% 要幾顆祝福石（多放的只是浪費）
function needB(it, n) { let b = 0; while (b < 40 && enhRateC(it, n, b) < 1 - 1e-9) b++; return b; }
let forgeFilter = store('oi_fslot', 'all');
const FORGE_CATS = [['all', '全部'], ['worn', '裝備中'], ['weapon', '武器'], ['armor', '防具'], ['acc', '飾品']];
const forgeMatch = (x, f) => f === 'all' ? true : f === 'worn' ? !!x.worn : f === 'weapon' ? (x.slot === 'weapon' || x.slot === 'shield') : f === 'acc' ? ['neck', 'ear', 'ring'].includes(x.slot) : !['weapon', 'shield', 'neck', 'ear', 'ring'].includes(x.slot);
function renderForge(v) {
  once('forge', [v.invVer, sel, enhN, enhB, forgeFilter, v.money, !!v.loc.town, !!CAT, !!(v.mythevo && v.mythevo.open), JSON.stringify(v.mythevo && v.mythevo.list)], () => {
    if (!G || !CAT) { $('tab-forge').innerHTML = '<div class="empty-s">讀取裝備中…</div>'; return; }
    const town = !!v.loc.town, ws = G.ws || {};
    let h = town ? '' : '<div class="note warn">鐵匠的爐火在地面上。</div>';
    // 強化石快買列：直接放頂端，不再強化到一半捲到底
    const enhS = CAT.stones && CAT.stones.enh;
    const stoneOpen = store('oi_fstones', '0') === '1';
    h += `<section class="gsec forge-top"><div class="row small"><b>強化石</b> <b class="gold">${ws.enh || 0}</b>` +
      (enhS ? [1, 5, 10].map((n) => `<button class="btn small" data-act="buystone" data-k="enh" data-n="${n}" ${dis(!town || v.money < enhS.cost * n, !town ? '要回到地面才能買' : '法利不夠')}>+${n}（₣${fmt(enhS.cost * n)}）</button>`).join('') : '') +
      `<span class="dim">祝福石 <b>${ws.bless || 0}</b></span><span class="sp"></span><span class="dim">₣${fmt(v.money)}</span></div>` +
      `<details data-keep="oi_fstones" ${stoneOpen ? 'open' : ''}><summary class="dim small">買其他石頭（屬性石／洗石／祝福石一覽） <span class="chev"></span></summary>` +
      Object.entries(CAT.stones).filter(([, s]) => s.cost != null).map(([k, s]) => `<div class="grow"><div><b>${esc(s.n)}</b> <span class="dim small">有 ${ws[k] || 0}</span><div class="dim small">${esc(s.d)}</div></div><div class="gact">` +
        [1, 5].map((n) => `<button class="btn small" data-act="buystone" data-k="${k}" data-n="${n}" ${dis(!town || v.money < s.cost * n, !town ? '要回到地面才能買' : '法利不夠')}>${n} 顆 ₣${fmt(s.cost * n)}</button>`).join('') + `</div></div>`).join('') +
      `</details></section>`;
    // 魔劍武器修復：有魔劍就直接在工坊就能保養，不必回裝備頁找手風琴
    const mws = allItems().filter((x) => x.mw);
    if (mws.length) {
      h += `<section class="gsec"><div class="sech"><b>魔劍保養</b><span class="dim small">${mws.length} 把</span></div><div class="ilist">` +
        mws.map((x) => {
          const m = x.mw, full = m.dur >= m.max;
          const why = !town ? '要回到地面才能修' : full ? '耐久還是滿的' : v.money < m.fix ? `法利不夠（要 ₣${fmt(m.fix)}）` : '';
          return `<div class="srow2 irow"><div class="in2"><b class="q-${x.q} qn">${iname(x)}</b> <span class="dim small">${x.worn ? '裝備中・' : ''}耐久 ${m.dur}/${m.max}${m.dur <= 0 ? '（已裂）' : ''}</span></div>` +
            `<span class="gact">${full ? '<span class="dim small">完好</span>' : `<button class="btn small gold" data-act="mwfix" data-id="${x.id}" ${why ? `disabled title="${esc(why)}"` : ''}>修理 ₣${fmt(m.fix)}</button>`}</span></div>`;
        }).join('') + '</div></section>';
    }
    const MEo = v.mythevo || {};
    const ME = MEo.list || [];
    const gate = MEo.gate || 40;
    if (!MEo.open) {
      h += `<section class="gsec"><div class="sech"><b>神匠進化</b><span class="dim small">B${gate} 後開放</span></div>
        <div class="note">工房的匠人還不肯動手：「到過 B${gate} 再說。那下面的神匠，跟上面不是同一回事——重鍛從千萬起跳。」</div></section>`;
    } else if (ME.length) {
      const evoOpen = store('oi_fevo', '1') === '1';
      const evoReady = ME.filter((e) => !e.done && e.ok && town).length;
      h += `<details class="gsec" data-keep="oi_fevo" ${evoOpen ? 'open' : ''}><summary class="sech"><b>神匠進化</b><span class="dim small">${MEo.n ? `能重鍛的紅裝 ${MEo.n} 種` : ''}${MEo.smith ? '・你會鍛冶，工錢減半' : ''}${evoReady ? `・現在就能鍛 ${evoReady} 件` : ''}</span><span class="sp"></span><span class="dim small chev"></span></summary><div class="ilist">`;
      h += ME.map((e) => {
        const up = e.up || (e.pas && e.pas.up) || (e.pas && e.pas.d) || '';
        if (e.done) return `<div class="srow2 irow"><div class="in2"><b class="q-myth qn">${esc(e.n)}</b> <span class="dim small">${e.worn ? '裝備中・' : ''}已進化【${esc(e.pas.n)}】</span><div class="small">${esc(up)}</div></div></div>`;
        const needs = Object.entries(e.need || {});
        let lack = 0;
        const need = needs.map(([n, q]) => {
          const have = (v.mats && v.mats[n] || 0) + (v.bagL && v.bagL[n] || 0);
          if (have < q) lack++;
          return `<span class="${have >= q ? 'ok' : 'lack'}">${esc(n)} ${have}/${q}</span>`;
        }).join('、');
        const why = !town ? '要先回歐拉麗地面（頂部「回地面」）' : (e.why || (!e.ok ? '條件不足' : ''));
        const matSum = lack ? `素材・缺 ${lack}` : '素材・齊了';
        return `<div class="srow2 irow"><div class="in2"><b class="q-myth qn">${esc(e.n)}</b> → <b class="q-myth qn">${esc(e.to)}</b> <span class="dim small">${e.worn ? '裝備中・' : ''}B${e.minF}+・【${esc(e.pas0.n)}】→【${esc(e.pas.n)}】</span>
          <div class="small">${esc(up)}</div>
          <details class="evo-need"><summary class="dim small">${matSum}</summary><div class="need small">${need}</div></details>
          ${why ? `<div class="small down">${esc(why)}</div>` : ''}</div>
          <span class="gact"><button class="btn small gold" data-mythevo="${e.id}" ${why ? `disabled title="${esc(why)}"` : ''}>進化 ₣${fmt(e.cost)}</button></span></div>`;
      }).join('');
      h += '</div></details>';
    }
    const candAll = allItems().filter((x) => !x.shop || x.lim > x.tries || !x.stone);
    const cand = candAll.filter((x) => forgeMatch(x, forgeFilter));
    const it = sel && candAll.find((x) => x.id === sel);
    h += `<section class="gsec"><div class="sech"><b>可以處理的裝備</b><span class="dim small">${cand.length}/${candAll.length}（含強化・魔石・靈魂銘刻）</span></div>`;
    h += `<div class="chips">${FORGE_CATS.map(([k, n]) => { const c = candAll.filter((x) => forgeMatch(x, k)).length; return `<button class="chip ${forgeFilter === k ? 'on' : ''}" data-fslot="${k}" ${!c && k !== 'all' ? 'disabled' : ''}>${n}<i>${c}</i></button>`; }).join('')}</div>`;
    h += `<div class="ilist">`;
    h += cand.length ? cand.map((x) => irow(x) + (it && it.id === x.id ? forgeDetail(x, v, town, ws) : '')).join('') : `<div class="dim small pempty">${candAll.length ? '這個分類沒有可強化的裝備。' : '現在沒有能強化的裝備。商店貨不能強化；訂做和打怪掉的才行。'}</div>`;
    h += `</div></section>`;
    const page = $('tab-forge'), top = page.scrollTop;
    page.innerHTML = h; page.scrollTop = top;
  });
}
function forgeDetail(it, v, town, ws) {
  let h = `<div class="gdet q-${it.q}"><div class="ihead"><b>${iname(it)}</b><span class="qtag">${QN(it.q)}</span><span class="sp"></span><button class="x" data-act="desel" title="收起（Esc）" aria-label="收起">×</button></div>
    <div class="dim small">${esc(subN(it))}・${srcN(it)}${it.worn ? '・裝備中' : ''}</div>${attrBlock(it)}`;
  if (it.lim > it.tries) {
    const hb = ws.bless || 0, nb = needB(it, enhN); if (enhB > hb) enhB = hb; if (enhB > nb) enhB = nb; const r = Math.round(enhRateC(it, enhN, enhB) * 100), okN = (ws.enh || 0) >= enhN, okM = v.money >= it.cost;
    const shortN = Math.max(0, enhN - (ws.enh || 0)), enhCost = (CAT.stones && CAT.stones.enh && CAT.stones.enh.cost) || 0;
    h += `<div class="cmph">強化 <span class="dim">第 ${it.tries + 1}/${it.lim} 次・工錢 ₣${fmt(it.cost)}</span></div>
      <div class="row"><span class="small">放幾顆強化石</span><button class="btn small" data-enhn="-1" ${dis(enhN <= 1, '最少 1 顆')}>−</button><b>${enhN}</b><button class="btn small" data-enhn="1" ${dis(enhN >= 10, '最多 10 顆')}>＋</button><span class="dim small">有 ${ws.enh || 0}</span><span class="sp"></span><span>成功率 <b class="${r >= 80 ? 'up' : r < 50 ? 'down' : ''}">${r}%</b></span></div>
      ${hb ? `<div class="row"><span class="small">放幾顆祝福石</span><button class="btn small" data-enhb="-1" ${dis(enhB <= 0, '已經是 0 顆')}>−</button><b>${enhB}</b><button class="btn small" data-enhb="1" ${dis(enhB >= hb || enhB >= nb, enhB >= nb ? '已經 100% 了' : '祝福石不夠')}>＋</button><button class="btn small" data-enhb="all" ${dis(enhB >= Math.min(hb, nb), enhB >= nb ? '已經 100% 了' : '祝福石不夠')}>${hb >= nb ? '放到 100%' : '全放'}</button><span class="dim small">有 ${hb}・每顆 +5%</span></div>` : ''}
      ${!okN ? `<div class="note warn row"><span>強化石還差 ${shortN} 顆。</span>${enhCost ? `<button class="btn small" data-act="buystone" data-k="enh" data-n="${shortN}" ${dis(!town || v.money < enhCost * shortN, !town ? '要回到地面才能買' : '法利不夠')}>立刻補買 ${shortN} 顆（₣${fmt(enhCost * shortN)}）</button>` : ''}</div>` : !okM ? '<div class="note warn">工錢不夠。</div>' : ''}
      <div class="dirs">${it.dirs.map((d) => `<button class="btn" data-act="enhance" data-id="${it.id}" data-dir="${d}" ${dis(!town || !okN || !okM, !town ? '要回到地面才能強化' : !okN ? '強化石不夠' : '工錢不夠')}><b>${esc(CAT.dirs[d].n)}</b><small>${esc(CAT.dirs[d].t)}</small></button>`).join('')}</div>`;
  } else h += '<div class="dim small">強化次數用完了。</div>';
  h += '<div class="cmph">魔石</div>';
  if (it.stone) h += `<div class="dim small">${esc(it.stone)}</div>`;
  else h += Object.entries(CAT.stones).filter(([k, s]) => k !== 'enh' && k !== 'bless' && (s.cost != null || ws[k] > 0)).map(([k, s]) => `<div class="grow"><div><b>${esc(s.n)}</b> <span class="dim small">有 ${ws[k] || 0}</span><div class="dim small">${esc(s.d)}</div>${s.pick && it.lines.length ? `<select class="small" data-stoneli="${k}" data-sid="${it.id}">${it.lines.map((l, i) => `<option value="${i}" ${stoneLi[it.id + ':' + k] === i ? 'selected' : ''}>${esc(l.t)}</option>`).join('')}</select>` : ''}</div><div class="gact"><button class="btn small" data-act="stone" data-id="${it.id}" data-k="${k}" ${dis(!town || !(ws[k] > 0) || (s.pick && !it.lines.length), !town ? '要回到地面才能用' : !(ws[k] > 0) ? `沒有${s.n}${s.cost != null ? '（上方可展開買石頭）' : ''}` : '沒有額外屬性')}>用</button></div></div>`).join('');
  if (CAT.soulMarks) {
    const marks = Object.values(CAT.soulMarks).filter((M) => M.slots.includes(it.slot));
    if (marks.length) {
      h += `<div class="cmph">✨ 樓層主靈魂銘刻 <span class="dim">（替裝備刻上附魔銘文，隨時可重刻覆蓋${v.smith ? '・鍛冶工錢減半' : ''}）</span></div>`;
      h += marks.map((M) => {
        const cur = it.soul && it.soul.k === M.k;
        const cost = v.smith ? Math.round(M.cost * .5) : M.cost;
        const needs = Object.entries(M.need || {});
        const okMat = needs.every(([n, q]) => ((v.mats && v.mats[n]) || 0) >= q);
        const why = !town ? '要回到地面才能銘刻' : cur ? '已刻上此銘文' : !okMat ? '樓層主素材不足' : v.money < cost ? `工錢不夠（要 ₣${fmt(cost)}）` : '';
        const needTxt = needs.map(([n, q]) => `<span class="${((v.mats && v.mats[n]) || 0) >= q ? 'ok' : 'lack'}">${esc(n)} ${(v.mats && v.mats[n]) || 0}/${q}</span>`).join('、');
        return `<div class="grow"><div><b class="gold">${esc(M.n)}</b> <span class="dim small">${esc(M.lord)}${cur ? '・目前銘刻中' : ''}</span><div class="small">${esc(M.d)}</div><div class="dim small">素材：${needTxt}</div></div><div class="gact"><button class="btn small ${cur ? '' : 'gold'}" data-engrave="${it.id}:${M.k}" ${why ? `disabled title="${esc(why)}"` : ''}>${cur ? '已銘刻' : `銘刻 ₣${fmt(cost)}`}</button></div></div>`;
      }).join('');
    }
  }
  if (v.smith && (!it.shop || it.mw)) {
    const tCost = Math.max(20000, Math.round((it.band || 1) * 150000 * .5));
    const doneMe = it.temper && it.temper.by === v.name;
    const why = !town ? '要在地面爐邊才能淬鍊' : doneMe ? '已經過你的淬鍊' : v.money < tCost ? `工錢不夠（要 ₣${fmt(tCost)}）` : '';
    h += `<div class="cmph">🔨 鍛冶專屬・神匠淬鍊 <span class="dim">（可套用於神匠紅裝、紫套、名匠與魔劍，永久烙印鍛造者落款）</span></div>
      <div class="grow"><div><b>神匠淬鍊</b> <span class="dim small">${it.temper ? `目前：${esc(it.temper.by)} 淬鍊（${esc(it.temper.d)}）` : '武器 +8% 攻/魔威與暴傷／防具 +8% 血防／飾品 +6% 攻魔與暴傷'}</span></div>
      <div class="gact"><button class="btn small gold" data-temper="${it.id}" ${why ? `disabled title="${esc(why)}"` : ''}>${doneMe ? '已淬鍊' : `淬鍊 ₣${fmt(tCost)}`}</button></div></div>`;
  }
  return h + '</div>';
}
function filterHtml() {
  if (!G || !CAT) return '';
  const F = G.filter;
  return `<section class="gsec"><div class="sech"><b>掉落篩選</b><span class="dim small">沒勾的不會撿</span></div>
    <div class="row">${[['all', '全部撿'], ['top', '只撿名品、珍品'], ['noLow', '不撿正品、上品'], ['acc', '只撿飾品']].map(([k, n]) => `<button class="btn small" data-act="fpreset" data-k="${k}">${n}</button>`).join('')}</div>
    <div class="fwrap"><table class="fgrid"><tr><th></th>${CAT.qorder.map((q) => `<th class="q-${q}">${QN(q)}</th>`).join('')}</tr>` +
    CAT.slots.map((s) => `<tr><td>${esc(SN(s))}</td>${CAT.qorder.map((q) => `<td><input type="checkbox" data-fs="${s}" data-fq="${q}" aria-label="${esc(SN(s))}・${QN(q)}" ${F.grid[s][q] !== false ? 'checked' : ''}></td>`).join('')}</tr>`).join('') +
    `</table></div><label class="row small">不撿 B<input type="number" id="fMin" class="ninp" min="0" max="${CAT.maxFloor}" value="${F.minF || 0}"> 以前樓層掉的裝備（0＝都撿）</label></section>`;
}
function gearRow(g, right) {
  return `<div class="grow"><div><b>${esc(g.n)}</b><div class="dim small">${esc(g.line || '')}</div></div><div class="gact">${right}</div></div>`;
}
// ---------------- 商店：跟身上的比較（跟裝備頁同一套比較表；戰鬥數值由 previewAll 的 shop 一起算）----------------
let shopSel = null, shopSlot = store('oi_sslot', 'weapon'), shopSub = store('oi_ssub', 'all'), shopForm = store('oi_sform', 'all'), shopQ = '', shopReady = store('oi_sready', '0') === '1'; // 預設只列武器，不再一次吐 156 行
const craftQ = {}; // 每件配方選的品質
const craftP = {}; // 鍛冶：每件配方指定的屬性
const craftF = {}; // 工坊訂做：自選武器外型
document.addEventListener('change', (e) => { const s = e.target.closest && e.target.closest('[data-spk]'); if (!s) return; const a = craftP[s.dataset.spk] || (craftP[s.dataset.spk] = []); a[+s.dataset.spi] = s.value; if (V) renderTab(V); });
document.addEventListener('click', (e) => { // 訂做的品質／外型切換（capture：不要順便展開那一列）
  const f = e.target.closest && e.target.closest('[data-cf]');
  if (f) { e.stopPropagation(); e.preventDefault(); const [k, fk] = f.dataset.cf.split(':'); craftF[k] = fk; if (V) renderTab(V); return; }
  const b = e.target.closest && e.target.closest('[data-cq]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const [k, q] = b.dataset.cq.split(':'); craftQ[k] = q; if (V) renderTab(V);
}, true);
const OFF_OK_C = ['dagger', 'sword'];
// 訂做的品質：基本數值 ×（上品 1.1、極品 1.25、名匠 1.4），比較表照選的品質算
const shopIt = (g, cq = 'plain') => { const k = (CAT.qbase && CAT.qbase[cq]) || 1; return { id: 'g:' + g.k, n: g.n, slot: g.slot, sub: g.sub, st: k === 1 ? g.st : Object.fromEntries(Object.entries(g.st).map(([a, v]) => [a, v * k])), worn: false, twoHand: g.twoHand, offOk: g.slot === 'weapon' && OFF_OK_C.includes(g.sub), q: cq }; };
// 訂做清單照素材的樓層排（12-08 使用者）：要的素材裡最深的那一層（「B25–27」取 25）；商店貨排前面
const matFl = (n) => { const s = CAT.matFrom && CAT.matFrom[n]; const m = s && /B(\d+)/.exec(s); return m ? +m[1] : 0; };
const gearFl = (g) => (g.src === 'craft' && g.need ? Math.max(0, ...Object.keys(g.need).map(matFl)) : 0);
function shopRow(g, v, town) {
  const it = shopIt(g, g.src === 'craft' ? craftQ[g.k] || 'plain' : 'plain'), on = shopSel === g.k;
  let act, need = '';
  if (g.src === 'shop') {
    const why = !town ? '要回到地面才能買' : v.money < g.cost ? `法利不夠（還差 ₣${fmt(g.cost - v.money)}）` : G && G.inv.length >= G.max ? '背包滿了' : '';
    act = `<button class="btn small" data-buygear="${g.k}" ${why ? `disabled title="${why}"` : ''}>買 ₣${fmt(g.cost)}</button>`;
  } else {
    const cq = craftQ[g.k] || 'plain', CN = (CAT.craftNeed && CAT.craftNeed[g.k] && CAT.craftNeed[g.k][cq]) || { need: g.need, cost: g.cost };
    const needs = Object.entries(CN.need), ok = needs.every(([n, q]) => (v.mats[n] || 0) >= q), cost = v.smith ? Math.round(CN.cost * .5) : CN.cost;
    let sp = '';
    if (cq !== 'plain' && CAT.affSlots) {
      const opts = Object.keys(CAT.affSlots).filter((k) => CAT.affSlots[k].includes(g.slot)), P = craftP[g.k] || [];
      sp = `<div class="small">指定屬性${v.smith ? `（親手打能指定 ${v.smith.picks} 條）` : '（貼委託給鍛冶的人）'}：${Array.from({ length: 3 }, (_, i) => `<select data-spk="${g.k}" data-spi="${i}"><option value="">（隨機）</option>${opts.map((k) => `<option value="${k}" ${P[i] === k ? 'selected' : ''}>${esc(CAT.aff[k] ? CAT.aff[k].n : k)}</option>`).join('')}</select>`).join(' ')}</div>`;
    }
    const qs = CAT.craftQ ? Object.entries(CAT.craftQ).map(([q, n]) => `<button class="chip q-${q} qn ${cq === q ? 'on' : ''}" data-cq="${g.k}:${q}">${n}</button>`).join('') : '';
    const forms = g.slot === 'weapon' && CAT.wform && CAT.wform[g.sub];
    const cf = craftF[g.k] || g.form || (forms && forms[0] && forms[0][0]) || '';
    const fchips = forms && forms.length > 1 ? `<div class="small chips cqs"><span class="dim">外型：</span>${forms.map(([fk, fn]) => `<button class="chip ${cf === fk ? 'on' : ''}" data-cf="${g.k}:${fk}">${esc(fn)}</button>`).join('')}</div>` : '';
    need = fchips + sp + `<div class="need small">${qs ? `<span class="chips cqs">${qs}</span>` : ''}訂做素材：${needs.map(([n, q]) => `<span class="${(v.mats[n] || 0) >= q ? 'ok' : 'lack'}${CAT.rmat && CAT.rmat[n] ? ` q-${CAT.rmat[n].kind === 'gold' ? 'named' : 'rare'} qn` : ''}" ${CAT.rmat && CAT.rmat[n] ? `title="${esc(CAT.rmat[n].d)}"` : ''}>${esc(n)} ${v.mats[n] || 0}/${q}</span>${CAT.matFrom && CAT.matFrom[n] && (v.mats[n] || 0) < q ? `<span class="dim">（${CAT.matFrom[n]}）</span>` : ''}`).join('、')}</div>`;
    const why = !town ? '要回到地面才能找鐵匠' : !ok ? '素材不夠' : v.money < cost ? `法利不夠（還差 ₣${fmt(cost - v.money)}）` : G && G.inv.length >= G.max ? '背包滿了' : '';
    act = `<button class="btn small" data-craft="${g.k}" data-cq2="${cq}" ${why ? `disabled title="${why}"` : ''}>${v.smith ? '自己打' : '訂做'} ₣${fmt(cost)}</button>`;
    if (cq !== 'plain' && v.od) { const mc = Math.round(CN.cost * .5), w2 = !town ? '要在地面' : !ok ? '素材不夠' : v.money < mc ? '法利不夠' : ''; act += `<button class="btn small" data-odpost="${g.k}" data-cq2="${cq}" data-min="${mc}" ${w2 ? `disabled title="${w2}"` : ''}>貼委託</button>`; }
  }
  let h = `<div class="srow2 irow ${on ? 'sel' : ''}" data-sg="${g.k}" tabindex="0"><div class="in2"><b>${esc(g.n)}</b><span class="dim small">${esc((g.lineQ && g.lineQ[craftQ[g.k] || 'plain']) || g.line || '')}</span>${need}</div>` +
    `<span class="pvm" data-pvm="${it.id}"></span><span class="gact">${act}</span></div>`;
  if (on) {
    const t = cmpTarget(it, false), cq = g.src === 'craft' ? craftQ[g.k] || 'plain' : 'plain';
    const QL = { fine: '1–2', rare: '3–4', named: '4' }[cq];
    h += `<div class="gdet q-${cq}"><div class="ihead"><b>${cq === 'named' ? '名匠・' : ''}${esc(g.n)}</b><span class="qtag q-${cq} qn">${esc((CAT.craftQ && CAT.craftQ[cq]) || '正品')}</span><span class="sp"></span><button class="x" data-sg="${g.k}" title="收起（Esc）" aria-label="收起">×</button></div>
      <div class="dim small">${esc(subN(it))}・${g.src === 'shop' ? '商店貨（不能強化）' : '訂做（可以強化）'}</div>`;
    for (const [k, s2] of equipNotes(it, false)) h += `<div class="note ${k}">${esc(s2)}</div>`;
    // 上品以上：基本數值一樣，另外隨機附加幾條屬性（極品、名匠還能從蒼晶、金核拿到更高的階）
    if (QL && CAT.affSlots) {
      const opts = Object.keys(CAT.affSlots).filter((k) => CAT.affSlots[k].includes(g.slot)).map((k) => (CAT.aff && CAT.aff[k] ? CAT.aff[k].n : k));
      h += `<div class="note q-${cq}">${esc(CAT.craftQ[cq])}：基本數值 ×${(CAT.qbase && CAT.qbase[cq]) || 1}（上面已經照這個品質算），另外隨機附加 <b>${QL}</b> 條屬性${cq === 'named' ? '，並刻上名匠的名號' : ''}${v.smith ? `（親手打能指定 ${v.smith.picks} 條）` : ''}。</div>`;
      h += `<div class="dim small">這個部位可能出現：${opts.map(esc).join('、')}</div>`;
    }
    h += `<div class="gcmp"><div class="cmpsec"><div class="cmph">${t.cur ? `屬性 <span class="dim">vs 身上的${esc(SN(t.slot))}「${esc(t.cur.n)}」</span>` : `屬性 <span class="dim">（${esc(SN(t.slot))}目前是空的）</span>`}</div>${attrCmp(it, t)}</div>
      <div class="cmpsec"><div class="cmph">換上後的戰鬥數值${QL ? ' <span class="dim">（照正品算，不含品質加成和隨機屬性）</span>' : ''}</div><div class="fcmp" data-pvid="${it.id}"><div class="dim small">計算中…</div></div></div></div></div>`;
  }
  return h;
}
function shopCanMake(g, v) {
  if (g.src === 'shop') return v.money >= g.cost;
  const cq = craftQ[g.k] || 'plain', CN = (CAT.craftNeed && CAT.craftNeed[g.k] && CAT.craftNeed[g.k][cq]) || { need: g.need, cost: g.cost };
  const cost = v.smith ? Math.round(CN.cost * .5) : CN.cost;
  return v.money >= cost && Object.entries(CN.need).every(([n, q]) => (v.mats[n] || 0) >= q);
}
function renderShop(v) {
  const town = !!v.loc.town;
  once('shop', [v.money, v.mats, town, G && G.inv.length, v.invVer, shopSel, shopSlot, shopSub, shopForm, shopQ, shopReady, !!CAT, !!G, JSON.stringify(craftQ), JSON.stringify(craftP), JSON.stringify(craftF), v.smith, v.mixv, v.od], () => {
    if (!CAT || !G) { $('tab-shop').innerHTML = '<div class="empty-s">讀取商品中…</div>'; return; }
    const qLow = shopQ.trim().toLowerCase();
    const L = CAT.gear.filter((x) => (x.src === 'shop' || x.src === 'craft')
      && (!shopReady || shopCanMake(x, v))
      && (!qLow || x.n.toLowerCase().includes(qLow) || (x.line || '').toLowerCase().includes(qLow) || Object.keys(x.need || {}).some((m) => m.toLowerCase().includes(qLow))));
    const cnt = (s) => L.filter((x) => s === 'all' || x.slot === s).length;
    let h = town ? '' : '<div class="note warn">店都在地面上。</div>';
    if (v.smith) h += `<div class="small dim">鍛冶：打過 ${v.smith.n} 件・能指定 ${v.smith.picks} 條${v.smith.next ? `（打到 ${v.smith.next} 件能多一條）` : ''}。工錢只要一半。</div>`;
    if (v.od && (v.od.list.length || v.od.can)) {
      h += `<section class="gsec"><div class="sech"><b>公會的打造委託</b><span class="dim small">${v.od.can ? '你有鍛冶，可以接單' : '只有恩惠上有鍛冶的人能接'}</span></div>`;
      if (v.od.titles && v.od.titles.length) h += `<div class="dim small">你的稱號：${v.od.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}${v.od.odN ? `・接完 ${v.od.odN} 張` : ''}</div>`;
      h += `<div class="ilist">` + (v.od.list.length ? v.od.list.map((o) => `<div class="srow2 irow"><div class="in2"><b class="q-${o.q} qn">${esc(o.n)}</b> <span class="dim small">${esc(o.bn)}${o.picks.length ? `・指定 ${o.picks.map(esc).join('、')}` : ''}・還有 ${o.left} 小時</span></div>
        <span class="gact">${o.mine ? `<button class="btn small" data-od="od_cancel" data-id="${o.id}">撤下</button>` : v.od.can ? `<button class="btn small gold" data-od="od_take" data-id="${o.id}" ${town ? '' : 'disabled title="要在地面"'}>接單 ₣${fmt(o.pay)}</button>` : `<span class="dim small">₣${fmt(o.pay)}</span>`}</span></div>`).join('') : '<div class="dim small pempty">布告欄上還沒有委託。訂做時可「貼委託」等有鍛冶的人來接；有鍛冶的人過一陣子再來看。</div>') + '</div></section>';
    }
    if (v.mixv) {
      const M = v.mixv;
      h += `<section class="gsec"><div class="sech"><b>調合</b><span class="dim small">${M.on ? `調過 ${M.n} 次` : '（你沒有調合，只剩手上的藥）'}</span></div>`;
      if (M.titles && M.titles.length) h += `<div class="dim small">你的稱號：${M.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}</div>`;
      h += `<div class="ilist">` + M.list.map((R) => {
        const ok = Object.entries(R.need).every(([n, q]) => (v.mats[n] || 0) >= q), why = !M.on ? '恩惠上沒有調合' : !town ? '要在地面才能調' : !ok ? '素材不夠' : v.money < R.cost ? '法利不夠' : '';
        return `<div class="srow2 irow"><div class="in2"><b>${esc(R.n)}</b> <span class="dim small">${esc(R.d)}</span><div class="need small">手上 ${M.st[R.k] || 0} 瓶・素材：${Object.entries(R.need).map(([n, q]) => `<span class="${(v.mats[n] || 0) >= q ? 'ok' : 'lack'}">${esc(n)} ${v.mats[n] || 0}/${q}</span>`).join('、')}</div></div>
          <span class="gact"><button class="btn small" data-mix="${R.k}" ${why ? `disabled title="${why}"` : ''}>調 ${R.out} 瓶 ₣${fmt(R.cost)}</button></span></div>`;
      }).join('') + '</div></section>';
    }
    h += `<div class="row small"><input id="shopQ" type="search" class="winp" placeholder="找裝備名／素材…" value="${esc(shopQ)}" aria-label="搜尋商店裝備"><button class="chip ${shopReady ? 'on' : ''}" data-sready="1">只看買得起／做得出來</button></div>`;
    h += `<div class="chips">${['weapon', ...CAT.slots.filter((s) => s !== 'weapon'), 'all'].map((s) => `<button class="chip ${shopSlot === s ? 'on' : ''}" data-sslot="${s}">${s === 'all' ? '全部' : esc(SN(s))}<i>${cnt(s)}</i></button>`).join('')}</div>`;
    // 武器：再按種類分（短刀、短劍、大劍、長槍）
    const WO = Object.keys(CAT.wtype || {}), subs = [...new Set(L.filter((x) => x.slot === 'weapon').map((x) => x.sub))].filter(Boolean).sort((a, b) => WO.indexOf(a) - WO.indexOf(b)); // 照武器種類的順序（法杖最後）
    if (shopSlot === 'weapon' && subs.length > 1) h += `<div class="chips subchips">${['all', ...subs].map((s) => `<button class="chip ${shopSub === s ? 'on' : ''}" data-ssub="${s}">${s === 'all' ? '全部武器' : esc(CAT.wtype[s] || s)}<i>${L.filter((x) => x.slot === 'weapon' && (s === 'all' || x.sub === s)).length}</i></button>`).join('')}</div>`;
    // 型（R2）：選了某種武器才出現；只列有東西的型
    const FL = shopSlot === 'weapon' && shopSub !== 'all' ? ((CAT.wform || {})[shopSub] || []).filter(([k]) => L.some((x) => x.slot === 'weapon' && x.sub === shopSub && x.form === k)) : [];
    if (FL.length > 1) h += `<div class="chips subchips formchips">${[['all', '全部'], ...FL].map(([k, n]) => `<button class="chip ${shopForm === k ? 'on' : ''}" data-sform="${k}">${esc(n)}<i>${L.filter((x) => x.slot === 'weapon' && x.sub === shopSub && (k === 'all' || x.form === k)).length}</i></button>`).join('')}</div>`;
    let shown = 0;
    for (const slot of CAT.slots) {
      if (shopSlot !== 'all' && shopSlot !== slot) continue;
      const S = L.filter((x) => x.slot === slot && (slot !== 'weapon' || shopSlot !== 'weapon' || shopSub === 'all' || (x.sub === shopSub && (shopForm === 'all' || x.form === shopForm)))); if (!S.length) continue;
      shown += S.length;
      const cur = G.eq[slot];
      h += `<section class="gsec"><div class="sech"><b>${esc(SN(slot))}</b><span class="dim small">身上：${cur ? `<span class="q-${cur.q} qn">${iname(cur)}</span>` : '（空）'}</span></div><div class="ilist">`;
      h += S.map((g, i) => [g, i]).sort((a, b) => gearFl(a[0]) - gearFl(b[0]) || a[1] - b[1]).map(([g]) => shopRow(g, v, town)).join('') + '</div></section>';
    }
    if (!shown) h += `<div class="empty-s">這個條件下沒有商品。${shopReady || shopQ ? '<button class="btn small" data-sreset="1">清除篩選</button>' : ''}</div>`;
    const page = $('tab-shop'), top = page.scrollTop, foc = document.activeElement && document.activeElement.id === 'shopQ';
    page.innerHTML = h; page.scrollTop = top;
    if (foc && $('shopQ')) { const q = $('shopQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    shopLive(true);
  });
}
function shopLive() {
  const page = $('tab-shop'); if (!page || page.hidden) return;
  for (const e of page.querySelectorAll('[data-pvm]')) { const p = pvGet(e.dataset.pvm); const h = p ? pvMark({ id: e.dataset.pvm }) : ''; if (e.innerHTML !== h) e.innerHTML = h; }
  const fc = page.querySelector('.fcmp'); if (fc) fc.innerHTML = finalCmp(pvGet(fc.dataset.pvid));
}
// 分頁重畫時保留捲動位置（整頁換掉 innerHTML 會讓捲軸跳回最上面）：分頁本身和整個視窗都記下來再放回去
function renderTab(v) {
  const pg = $('tab-' + tab), top = pg ? pg.scrollTop : 0, wy = window.scrollY;
  // 展開的段落（<details>）重畫後會收起來，頁面一變短捲軸就掉回最上面：照標題記下來，畫完再打開
  // 同一個標題可能出現很多次（例如每個眷族的「加成與主神」）：用 data-dk，沒有的話用「標題＋第幾個」分開記
  const dkeys = (root) => { const seen = {}, out = []; for (const d of root.querySelectorAll('details')) { const sm = d.querySelector(':scope > summary'); if (!sm) continue; const t = sm.textContent; seen[t] = (seen[t] || 0) + 1; out.push([d, d.dataset.dk || `${t}#${seen[t]}`]); } return out; };
  const open = pg ? new Set(dkeys(pg).filter(([d]) => d.open).map(([, k]) => k)) : new Set();
  renderTab0(v);
  if (open.size) for (const [d, k] of dkeys(pg)) if (open.has(k)) d.open = true;
  if (pg && pg.scrollTop !== top) pg.scrollTop = top;
  if (window.scrollY !== wy) window.scrollTo(0, wy);
}
function sessionArts(s) {
  const moment = typeof s.artsMoment === 'string' ? s.artsMoment.trim() : '';
  const uses = Object.entries(s.artUses || {}).filter(([, n]) => Number.isSafeInteger(n) && n > 0)
    .map(([k, n]) => [OI.artName?.(k), n]).filter(([name]) => name).sort((a, b) => b[1] - a[1]);
  if (!moment && !uses.length) return '';
  return `<section class="gsec"><div class="sech"><b>本趟戰技</b></div>${moment ? `<div class="small">${esc(moment)}</div>` : ''}
    ${uses.length ? `<details data-dk="sess-art-uses"><summary>出招次數</summary><div class="kv num">${uses.map(([name, n]) => `<span>${esc(name)}</span><span>${fmt(n)} 次</span>`).join('')}</div></details>` : ''}</section>`;
}
function renderTab0(v) {
  if (EXT.tabs[tab]) { const el = $('tab-' + tab); try { EXT.tabs[tab].fn(v, el); } catch (e) { uiErr('tab:' + tab, e);
    // 畫到一半壞掉時不要整頁空白：把錯誤留在頁面上（使用者 12-09：眷族頁整個空白）
    if (el && !el.textContent.trim()) el.innerHTML = `<div class="card"><b class="red">這一頁畫不出來</b><div class="dim small">${esc(String(e && e.message || e))}（${esc(((e && e.stack) || '').split('\n')[1] || '').trim().slice(0, 120)}）</div></div>`; } return; }
  if (tab === 'gear') { renderGearTab(v); pvSync(v); }
  else if (tab === 'forge') renderForge(v);
  else if (tab === 'shop') { renderShop(v); pvSync(v); }
  if (tab === 'tactic') once('tactic', [v.tactic, v.potCost, v.race], () => {
    const t = v.tactic, page = $('tab-tactic'), top = page.scrollTop;
    const mc = t.monCap | 0;
    page.innerHTML = `<section class="gsec"><div class="sech"><b>生存設定</b></div>
      <div class="slider"><label for="tPot">HP 低於 <b id="tPotV">${t.potAt ?? 45}%</b> 就喝藥</label><input type="range" min="0" max="90" step="5" id="tPot" value="${t.potAt ?? 45}"></div>
      <label class="check"><input type="checkbox" id="tStop" ${t.stopNoPot ? 'checked' : ''}><span></span>藥水用光時停止自動狩獵</label>
      <div class="slider"><label for="tEng">自動挑戰：HP <b id="tEngV">${t.engageAt || 0}%</b> 以上才引新的怪</label><input type="range" min="0" max="100" step="5" id="tEng" value="${t.engageAt || 0}"></div>
      <div class="dim small">血不夠就先喘口氣，不急著引下一波。</div>
      <div class="slider"><label for="tMon">同時最多 <b id="tMonV">${mc ? mc + ' 隻' : '不限'}</b></label><input type="range" min="0" max="6" step="1" id="tMon" value="${mc}"></div>
      <div class="dim small">限制場上怪的數量（含叫同伴）。0＝照樓層／遠征；開著自動狩獵也能單挑或少隻打。異常事態「怪物宴會」不受此限。</div>
      <div class="slider"><label for="tMino">遇到牛頭人（異常事態）來不及決定時</label><select id="tMino"><option value="flee" ${t.mino !== 'fight' ? 'selected' : ''}>逃跑</option><option value="fight" ${t.mino === 'fight' ? 'selected' : ''}>迎戰</option></select></div></section>
      <section class="gsec"><div class="sech"><b>恩惠</b></div>
      <label class="check"><input type="checkbox" id="tHold" ${t.lvHold ? 'checked' : ''}><span></span>暫緩升級</label>
      <div class="dim small">更新恩惠時只加能力、不升級。想升的時候再到主神那裡說一聲。</div>${v.races ? `
      <div class="slider"><label for="tRace">種族</label><select id="tRace">${v.races.map((r) => `<option value="${r.k}">${esc(r.n)}（${esc(raceGrow(r.g))}）</option>`).join('')}</select> <button class="btn" id="tRaceGo">就是這個</button></div>
      <div class="dim small" id="tRaceD">${esc(v.races[0].d)}</div>` : `<div class="dim small">種族：${esc(v.raceN || '')}</div>`}</section>
      <section class="gsec"><div class="sech"><b>戰術與篩選</b></div>
      <div class="small">每次輪到你出手要做什麼（撤退、武技、魔法…）在「戰術清單」裡排；裝備自動拾取規則在「掉落篩選」。</div>
      <div class="row"><button class="btn" data-tabgo="arts" data-axgo="gam">編輯戰術清單 ›</button><button class="btn" data-tabgo="lootf">掉落篩選 ›</button></div></section>`;
    page.scrollTop = top;
    const upd = () => { $('tEngV').textContent = $('tEng').value + '%'; const n = +$('tMon').value; $('tMonV').textContent = n ? n + ' 隻' : '不限'; };
    const commit = () => cmd('tactic', { potAt: +$('tPot').value, engageAt: +$('tEng').value, monCap: +$('tMon').value, stopNoPot: $('tStop').checked, mino: $('tMino').value });
    $('tMino').onchange = commit;
    $('tHold').onchange = () => cmd('tactic', { lvHold: $('tHold').checked });
    if ($('tRace')) { $('tRace').onchange = () => { const r = v.races.find((x) => x.k === $('tRace').value); $('tRaceD').textContent = r ? r.d : ''; }; $('tRaceGo').onclick = () => { const r = v.races.find((x) => x.k === $('tRace').value); if (r && confirm(`${r.n}：${r.d}\n種族選了就不能換。確定？`)) cmd('race', { k: r.k }); }; }
    $('tEng').oninput = upd; $('tEng').onchange = commit;
    $('tMon').oninput = upd; $('tMon').onchange = commit;
    $('tPot').oninput = () => { $('tPotV').textContent = $('tPot').value + '%'; }; $('tPot').onchange = commit;
    $('tStop').onchange = commit;
  });
  else if (tab === 'lootf') once('lootf', [G && G.filter, !!CAT], () => {
    const page = $('tab-lootf'), top = page.scrollTop;
    page.innerHTML = filterHtml() || '<div class="empty-s">讀取篩選設定中…</div>';
    page.scrollTop = top;
    for (const x of page.querySelectorAll('[data-fs]')) x.onchange = () => cmd('filter', { grid: { [x.dataset.fs]: { [x.dataset.fq]: x.checked } } });
    if ($('fMin')) $('fMin').onchange = () => cmd('filter', { minF: Math.max(0, Math.min(CAT.maxFloor, Math.floor(+$('fMin').value || 0))) });
  });
  else if (tab === 'quest' && CAT) once('quest', [v.quest, v.tp, v.tpUsed, !!v.loc.town], () => {
    const q = v.quest, town = !!v.loc.town;
    let h = `<section class="gsec"><div class="sech"><b>公會任務</b>${q ? `<span class="dim small">第 ${q.i}/${q.total} 個</span>` : ''}</div>`;
    h += q ? `<div class="icard q-${q.done ? 'named' : 'plain'}"><div class="ihead"><b>${esc(q.n)}</b><span class="sp"></span>${q.done ? '<span class="gold small">完成了！</span>' : ''}</div>
      <div class="idesc">${esc(q.d)}</div>
      <div class="qprog"><span>${esc(q.goal)}</span><span class="sp"></span><b class="${q.done ? 'gold' : ''}">${fmt(Math.min(q.have, q.need))}/${fmt(q.need)}</b></div><div class="qbar"><i style="width:${Math.min(100, q.have / Math.max(1, q.need) * 100)}%"></i></div>
      <div class="small">獎勵：<span class="gold">${esc(q.reward)}</span></div>
      <div class="row"><button class="btn ${q.done && town ? 'gold' : ''}" data-act="quest" ${q.done && town ? '' : `disabled title="${q.done ? '要回到地面才能領' : '還沒完成'}"`}>${q.done ? (town ? '領獎勵' : '回地面才能領獎勵') : '進行中'}</button></div></div>`
      : '<div class="dim small pempty">公會的任務都做完了。城市分頁的懸賞板每天都有新的委託；也可以去做護衛或神意。</div>';
    h += `</section><section class="gsec"><div class="sech"><b>流派點數</b><span class="dim small">剩 <b class="${v.tp > 0 ? 'gold' : ''}">${v.tp}</b> 點・已用 ${v.tpUsed} 點</span></div>
      <div class="small">任務給的點數、每次升級的 2 點，以及殊勳銘刻（最多 +5），拿去點「流派樹」：盾衛、刺客、狂戰士、魔法劍士、詠唱者、遊俠、祈禱師（回血、加速、聖域，組隊時最有用）。節點會改變打法，不只是加數字。</div>
      <div class="row"><button class="btn ${v.tp > 0 ? 'gold' : ''}" data-tabgo="arts" data-axgo="sty">點流派 ›</button><button class="btn" data-tabgo="city" data-wsub="bounty">公會懸賞・護衛・求救 ›</button></div></section>`;
    $('tab-quest').innerHTML = h;
  });
  else if (tab === 'sess') once('sess', [Math.floor(Date.now() / 2000), !!v.sess, v.sess?.artsMoment, v.sess?.artUses], () => {
    const s = v.sess;
    if (!s) { $('tab-sess').innerHTML = '<div class="dim small pempty">還沒下過地下城。從地面出發後，這一頁會記這趟的擊倒、撿到的價值和倒下次數。</div>'; return; }
    const h = Math.max(1 / 60, s.secs / 3600);
    $('tab-sess').innerHTML = `<section class="gsec"><div class="sech"><b>這趟下潛</b><span class="dim small">每小時是用這趟的速度估的</span></div><div class="kv num">
      <span>戰鬥時間</span><span>${Math.floor(s.secs / 60)} 分 ${Math.floor(s.secs % 60)} 秒</span>
      <span>擊倒</span><span>${fmt(s.kills)} 隻<i>每小時 ${fmt(s.kills / h)}</i></span>
      <span>撿到的價值</span><span>₣${fmt(s.val)}<i>每小時 ₣${fmt(s.val / h)}</i></span>
      <span>造成傷害</span><span>${fmt(s.dealt)}<i>每秒 ${(s.dealt / Math.max(1, s.secs)).toFixed(1)}</i></span>
      <span>受到傷害</span><span>${fmt(s.taken)}<i>每秒 ${(s.taken / Math.max(1, s.secs)).toFixed(1)}</i></span>
      <span>倒下</span><span class="${s.faints ? 'down' : ''}">${s.faints} 次</span></div></section>` + sessionArts(s);
  });
  else if (tab === 'book') once('book', [v.book, v.bookRes, bookSub, bookBand, bookQ], () => {
    // 特性和弱點：打倒 5 隻以上才寫得出來（樣式和戰鬥卡一樣）
    const bookTr = (b) => !b.tags ? (b.kills ? '<span class="dim">？</span>' : '') : (b.tags.length + b.weak.length + b.res.length ? '' : '<span class="dim">—</span>') + '<span class="btr">' + [...b.tags.map((t) => `<span>${esc(t)}</span>`),
      b.weak.length ? `<span class="mw">弱${esc(b.weak.join(''))}</span>` : '', b.res.length ? `<span class="mr">抗${esc(b.res.join(''))}</span>` : ''].join('') + '</span>';
    const starHtml = (s) => s >= 3 ? '<span class="mstar s3" title="金星研究（2,000+ 擊殺・享生態增傷）">★★★</span>' : s === 2 ? '<span class="mstar s2" title="銀星研究（500+ 擊殺・享生態增傷）">★★</span>' : s === 1 ? '<span class="mstar s1" title="銅星研究（50+ 擊殺）">★</span>' : '';
    const seen = v.book.filter((b) => b.kills).length, fl = (b) => !b.fl.length ? '不定' : `B${b.fl[0]}${b.fl.length > 1 ? '–' + b.fl.at(-1) : ''}`;
    if (!$('bookNav')) $('tab-book').innerHTML = `<div id="bookNav" class="chips book-bar"></div><div id="bookRules">${RULES}</div><div id="bookMon" hidden></div>`;
    $('bookNav').innerHTML = `<button class="chip ${bookSub === 'rules' ? 'on' : ''}" data-bsub="rules">冒險者須知</button><button class="chip ${bookSub === 'mon' ? 'on' : ''}" data-bsub="mon">怪物手冊<i>${seen}/${v.book.length}</i></button>`;
    $('bookRules').hidden = bookSub !== 'rules';
    $('bookMon').hidden = bookSub !== 'mon';
    if (bookSub === 'mon') {
      const BANDS = [['all', '全部'], ['up', '上層 B1–12'], ['mid', '中層 B13–24'], ['low', '下層 B25–36'], ['deep', '深層 B37–50'], ['unmap', '無圖 B51–70'], ['rare', '稀有・樓層主'], ['seen', '已見過']];
      const inBand = (b, k) => {
        if (k === 'all') return true;
        if (k === 'seen') return b.kills > 0;
        if (k === 'rare') return !!b.rare || !b.fl.length;
        const f0 = b.fl[0] || 0;
        if (k === 'up') return f0 >= 1 && f0 <= 12;
        if (k === 'mid') return f0 >= 13 && f0 <= 24;
        if (k === 'low') return f0 >= 25 && f0 <= 36;
        if (k === 'deep') return f0 >= 37 && f0 <= 50;
        if (k === 'unmap') return f0 >= 51;
        return true;
      };
      const q = bookQ.trim().toLowerCase();
      const rows = v.book.filter((b) => inBand(b, bookBand) && (!q || (b.kills && (b.n.toLowerCase().includes(q) || b.drops.some((d) => d.toLowerCase().includes(q)))) || fl(b).toLowerCase().includes(q)));
      const foc = document.activeElement && document.activeElement.id === 'bookQ';
      const br = v.bookRes;
      const brFx = br && (br.dmg || br.drop || br.val)
        ? `對 ★★+ 魔物增傷 <b>+${Math.round(br.dmg * 100)}%</b>・掉落率 <b>+${Math.round(br.drop * 100)}%</b>・魔石賣價 <b>+${Math.round(br.val * 100)}%</b>`
        : '尚未啟用研究加成（累積滿 15 ★ 啟動第一階）';
      const brBox = br ? `<div class="book-res"><div class="row"><b class="gold">📖 公會魔物生態研究：${esc(br.n)}</b><span class="sp"></span><span class="mstar s3">★ ${br.stars}</span></div>
        <div class="small">${brFx}</div>
        <div class="dim small">${br.next ? `下一階【${esc(br.next.n)}】需 ${br.next.at} ★（還差 ${Math.max(0, br.next.at - br.stars)} ★）` : '已達公會最高生態研究階級！'}・評星門檻：★ 50 / ★★ 500 / ★★★ 2,000 隻</div></div>` : '';
      $('bookMon').innerHTML = `<section class="gsec"><div class="sech"><b>怪物手冊</b><span class="dim small">見過 ${seen}/${v.book.length} 種・顯示 ${rows.length}</span><span class="sp"></span><input id="bookQ" type="search" class="winp" placeholder="找怪名／素材／層…" value="${esc(bookQ)}" aria-label="搜尋怪物手冊"></div>
        ${brBox}
        <div class="chips">${BANDS.map(([k, n]) => `<button class="chip ${bookBand === k ? 'on' : ''}" data-bband="${k}">${n}</button>`).join('')}</div>
        <div class="dim small">沒打倒過的怪，冊子上只有一團影子；打倒五隻以上記清弱點，累積 50／500／2,000 隻可獲公會研究評星。</div>
        <div class="fwrap"><table class="book"><thead><tr><th>怪物</th><th class="n">危險度</th><th>出沒</th><th class="n">擊倒／研究</th><th>特性</th><th>素材</th></tr></thead><tbody>` +
        (rows.length ? rows.map((b) => b.kills
          ? `<tr><td class="${b.rare ? 'rare' : ''}">${b.rare ? '✧ ' : ''}${esc(b.n)}</td><td class="n">${b.lv}</td><td>${fl(b)}</td><td class="n">${fmt(b.kills)} ${starHtml(b.star)}</td><td>${bookTr(b)}</td><td class="dim">${esc(b.drops.join('、'))}</td></tr>`
          : `<tr class="unk"><td>？？？</td><td class="n">${b.lv}</td><td>${fl(b)}</td><td class="n">0</td><td></td><td>？？？</td></tr>`).join('') : '<tr><td colspan="6" class="dim small">這個條件下沒有符合的怪物。</td></tr>') + `</tbody></table></div></section>`;
      if (foc && $('bookQ')) { const inp = $('bookQ'); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  });
}

// 分頁列放不下時可以左右捲：兩端加漸層提示還有分頁
function tabFade() { const n = $('tabs'); n.classList.toggle('more-l', n.scrollLeft > 4); n.classList.toggle('more-r', n.scrollLeft + n.clientWidth < n.scrollWidth - 4); }
$('tabs').addEventListener('scroll', tabFade, { passive: true });
window.addEventListener('resize', tabFade);
$('tabs').onclick = (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  tab = b.dataset.tab;
  for (const x of $('tabs').children) x.classList.toggle('active', x === b || x.dataset.tab === tabHead(tab));
  subtabs();
  { const n = $('tabs'), l = b.offsetLeft - n.offsetLeft; if (l < n.scrollLeft || l + b.offsetWidth > n.scrollLeft + n.clientWidth) n.scrollTo({ left: l - 24, behavior: 'smooth' }); }
  for (const p of document.querySelectorAll('.tabpage')) p.hidden = p.id !== 'tab-' + tab;
  for (const k of ['tactic', 'lootf', 'sess', 'book', 'gear', 'shop', 'forge', 'quest']) delete keys[k];
  for (const k in keys) if (k.startsWith('x_')) delete keys[k];
  if (V) renderTab(V);
};
document.body.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tabgo]');
  if (t) { $('tabs').querySelector(`[data-tab=${t.dataset.tabgo}]`).click(); if (t.dataset.axgo) axGo(t.dataset.axgo); return; }
  // 裝備頁：點格子＝看那件＋背包只列這個部位；再點一次收起
  const es = e.target.closest('[data-eqslot]');
  if (es) { const id = es.dataset.item || null; invSlot = sel === id && invSlot === es.dataset.eqslot ? 'all' : es.dataset.eqslot; sel = sel === id ? null : id; cmpOff = false; if (V) renderTab(V); return; }
  const ii = e.target.closest('[data-item]'); if (ii && !e.target.closest('button')) { pickItem(ii.dataset.item); return; }
  const sb = e.target.closest('[data-ssub]'); if (sb) { shopSub = sb.dataset.ssub; keep('oi_ssub', shopSub); shopForm = 'all'; keep('oi_sform', 'all'); shopSel = null; if (V) renderTab(V); return; }
  const sf = e.target.closest('[data-sform]'); if (sf) { shopForm = sf.dataset.sform; keep('oi_sform', shopForm); shopSel = null; if (V) renderTab(V); return; }
  const fs_ = e.target.closest('[data-fslot]'); if (fs_) { forgeFilter = fs_.dataset.fslot; keep('oi_fslot', forgeFilter); if (V) renderTab(V); return; }
  const bs_ = e.target.closest('[data-bsub]'); if (bs_) { bookSub = bs_.dataset.bsub; keep('oi_booksub', bookSub); if (V) renderTab(V); return; }
  const bb_ = e.target.closest('[data-bband]'); if (bb_) { bookBand = bb_.dataset.bband; if (V) renderTab(V); return; }
  const sr_ = e.target.closest('[data-sready]'); if (sr_) { shopReady = !shopReady; keep('oi_sready', shopReady ? '1' : '0'); if (V) renderTab(V); return; }
  const srs = e.target.closest('[data-sreset]'); if (srs) { shopReady = false; keep('oi_sready', '0'); shopQ = ''; shopSlot = 'all'; keep('oi_sslot', 'all'); if (V) renderTab(V); return; }
  const ss = e.target.closest('[data-sslot]'); if (ss) { shopSlot = ss.dataset.sslot; keep('oi_sslot', shopSlot); shopSel = null; if (V) renderTab(V); return; }
  const sg = e.target.closest('[data-sg]'); if (sg && (!e.target.closest('button') || e.target.closest('.x'))) { shopSel = shopSel === sg.dataset.sg ? null : sg.dataset.sg; if (V) renderTab(V); return; }
  const ch = e.target.closest('[data-islot]'); if (ch) { invSlot = ch.dataset.islot; if (V) renderTab(V); return; }
  const co = e.target.closest('[data-cmpoff]'); if (co) { cmpOff = co.dataset.cmpoff === '1'; if (V) renderTab(V); return; }
  const sr = e.target.closest('[data-stat]'); if (sr) { statOpen = statOpen === sr.dataset.stat ? null : sr.dataset.stat; if (V) gearLive(V, true); return; }
  const eb = e.target.closest('[data-enhb]'); if (eb) { const hb = (G && G.ws && G.ws.bless) || 0; const it = sel && allItems().find((x) => x.id === sel), nb = it ? needB(it, enhN) : hb; enhB = eb.dataset.enhb === 'all' ? Math.min(hb, nb) : Math.max(0, Math.min(hb, nb, enhB + +eb.dataset.enhb)); if (V) renderTab(V); return; }
  const en = e.target.closest('[data-enhn]'); if (en) { enhN = Math.max(1, Math.min(10, enhN + +en.dataset.enhn)); if (V) renderTab(V); return; }
  const ac = e.target.closest('[data-act]');
  if (ac && !ac.disabled) {
    const d = ac.dataset;
    switch (d.act) {
      case 'desel': sel = null; if (V) renderTab(V); return;
      // 換上之後收起詳細卡：換下來的那件會留在清單裡（同部位的篩選不變），一眼看得到差
      case 'equip': sel = null; return cmd('equip', { id: d.id });
      case 'equipoff': sel = null; return cmd('equipoff', { id: d.id });
      case 'unequip': return cmd('unequip', { slot: d.slot });
      case 'lock': return cmd('lock', { id: d.id });
      case 'mwfix': return cmd('mw_fix', { id: d.id });
      case 'shareit': ws.send(JSON.stringify({ t: 'say', s: $('sayIn').value.trim(), item: d.id })); $('sayIn').value = ''; ac.textContent = '已分享'; ac.disabled = true; return;
      case 'sellitem': if (sel === d.id) sel = null; return cmd('sellitem', { id: d.id });
      case 'junk': { const qs = d.qs.split(','), j = junkInfo(qs);
        if (qs.some((q) => SELL_HI.includes(q))) { // 高品質：列出每一件；神匠還要打字確認
          if (!j.n) return;
          const names = j.L.map((x) => `・${x.n}（₣${fmt(x.price)}）`), q = qs[0];
          const msg = `賣掉背包裡沒上鎖、沒強化過的${qs.map(QN).join('、')} ${j.n} 件，拿到 ₣${fmt(j.v)}：\n${names.slice(0, 15).join('\n')}${names.length > 15 ? `\n……還有 ${names.length - 15} 件` : ''}\n\n（身上穿的、上鎖的、強化過的不會賣。賣掉就拿不回來了）`;
          if (!confirm(msg)) return;
          if (q === 'myth' && (prompt(`神匠裝備每一件都是獨一無二的。\n確定要賣，請輸入「賣出」：`) || '').trim() !== '賣出') return;
          return cmd('selljunk', { qs, ids: j.L.map((x) => x.id) });
        }
        if (confirm(`賣掉背包裡沒上鎖的${qs.map(QN).join('、')}，共 ${j.n} 件，拿到 ₣${fmt(j.v)}？\n（身上穿的和上鎖的不會賣）`)) cmd('selljunk', { qs }); return; }
      case 'seen': return cmd('seen');
      case 'toshop': { sel = d.id; $('tabs').querySelector('[data-tab=forge]').click(); const r = document.querySelector(`#tab-forge [data-item="${sel}"]`); if (r) r.scrollIntoView({ block: 'start' }); return; }
      case 'enhance': { const b = enhB; enhB = 0; return cmd('enhance', { id: d.id, dir: d.dir, n: enhN, b }); }
      case 'stone': { const ls = document.querySelector(`select[data-stoneli="${d.k}"]`); if (ls) stoneLi[d.id + ':' + d.k] = +ls.value; return cmd('stone', { id: d.id, k: d.k, li: ls ? +ls.value : null }); }
      case 'buystone': return cmd('buystone', { k: d.k, n: +d.n });
      case 'fpreset': return cmd('filter', { preset: d.k });
      case 'quest': return cmd('quest');
      case 'talent': return cmd('talent', { k: d.k });
      case 'talreset': if (confirm('重置天賦？')) cmd('talreset'); return;
      case 'evans': return cmd('evans', { ans: d.ans });
      case 'dev': { const n = ac.querySelector('b'); if (confirm(`選「${n ? n.textContent : d.k}」當新的發展能力？\n一旦選了，就沒有回頭路。`)) cmd('dev', { k: d.k }); return; }
    }
  }
  const b = e.target.closest('[data-go],[data-buy],[data-a],[data-sell],[data-buygear],[data-craft],[data-sellmat],[data-mix],[data-odpost],[data-od],[data-mythevo],[data-engrave],[data-temper]'); if (!b || b.disabled || !V) return;
  if (b.dataset.temper) {
    if (!confirm('進行鍛冶專屬「神匠淬鍊」，替這件裝備打上永久淬鍊加成與你的鍛造落款？')) return;
    return cmd('smith_temper', { id: b.dataset.temper });
  }
  if (b.dataset.engrave) {
    const [id, k] = b.dataset.engrave.split(':');
    const M = CAT && CAT.soulMarks && CAT.soulMarks[k];
    if (!confirm(M ? `要替這件裝備刻上樓層主靈魂銘文「${M.n}」嗎？\n效果：${M.d}` : '確定進行靈魂銘刻？')) return;
    return cmd('engrave', { id, k });
  }
  if (b.dataset.mythevo) {
    const row = (V.mythevo && V.mythevo.list || []).find((x) => x.id === b.dataset.mythevo);
    if (!confirm(row ? `把「${row.n}」進化成「${row.to}」？\n被動【${row.pas0.n}】→【${row.pas.n}】\n工錢 ₣${fmt(row.cost)}` : '進化這件神匠？')) return;
    return cmd('mythevo', { id: b.dataset.mythevo });
  }
  if (b.dataset.odpost) { const mn = +b.dataset.min, s = prompt(`工錢要給多少？（至少 ₣${fmt(mn)}；素材從你的倉庫出，貼了就先交給公會保管）`, mn); if (s == null) return; return cmd('od_post', { k: b.dataset.odpost, q: b.dataset.cq2, pay: Math.max(mn, +s || 0), p: (craftP[b.dataset.odpost] || []).filter(Boolean) }); }
  if (b.dataset.od) return cmd(b.dataset.od, { id: +b.dataset.id });
  if (b.dataset.mix) return cmd('mix', { k: b.dataset.mix });
  if (b.dataset.sell) return cmd('sell', { what: b.dataset.sell });
  if (b.dataset.buygear) return cmd('buygear', { k: b.dataset.buygear });
  if (b.dataset.craft) return cmd('craft', { k: b.dataset.craft, q: b.dataset.cq2 || 'plain', p: (craftP[b.dataset.craft] || []).filter(Boolean), form: craftF[b.dataset.craft] || '' });
  if (b.dataset.sellmat) return cmd('sellmat', { n: b.dataset.sellmat });
  if (b.dataset.go) { const [f, zone] = b.dataset.go.split(':'); cmd('go', { f: +f, zone }); }
  else if (b.dataset.buy) cmd('buy', { n: +b.dataset.buy });
  else if (b.dataset.a === 'loadoutSave') { e.preventDefault(); cmd('loadoutSave', {}); }
  else if (b.dataset.a === 'loadoutApply') cmd('loadoutApply', { i: +b.dataset.i });
  else if (b.dataset.a === 'loadoutDel') { if (confirm('刪掉這套換裝方案？')) cmd('loadoutDel', { i: +b.dataset.i }); }
  else if (b.dataset.a) cmd(b.dataset.a);
});
$('townBtn').onclick = () => cmd('town');
$('drinkBtn').onclick = () => cmd('drink');
$('gearBtn').onclick = () => $('tabs').querySelector('[data-tab=tactic]').click();
// 選一件裝備（再點一次收起），選了就把那一列捲到看得到的地方
function pickItem(id) {
  sel = sel === id ? null : id; cmpOff = false;
  if (!V) return;
  renderTab(V);
  const r = sel && document.querySelector(`#tab-${tab} [data-item="${sel}"]`);
  if (r) { const d = r.nextElementSibling && r.nextElementSibling.classList.contains('gdet') ? r.nextElementSibling : r; d.scrollIntoView({ block: 'nearest' }); }
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'iSort') { invSort = e.target.value; keep('oi_isort', invSort); if (V) renderTab(V); }
});
// <details data-keep="…">：記住展開或收合
document.addEventListener('toggle', (e) => { const k = e.target.dataset && e.target.dataset.keep; if (k) keep(k, e.target.open ? '1' : '0'); }, true);
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openQJ(); return; }
  if (e.key === 'Escape' && $('qjModal') && !$('qjModal').hidden) { closeQJ(); return; }
  if (e.key === 'Escape' && sel && (tab === 'gear' || tab === 'forge')) { sel = null; if (V) renderTab(V); return; }
  if (e.key === 'Escape' && shopSel && tab === 'shop') { shopSel = null; if (V) renderTab(V); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-item],[data-eqslot],[data-sg],.rt[data-go]')) { e.preventDefault(); e.target.click(); return; }
  if (e.target.closest('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'w' || e.key === 'W') cmd('drink');
});
$('huntBtn').onclick = () => V && cmd('hunt', { on: !V.hunt });

// ---------------- 外掛介面（world_ui.js、arts_ui.js 用；見 ARCH.md 第 4 節）----------------
// OI.tab(k, 名稱, fn(v, el))：加一個分頁；OI.always(fn(v, m))：每次更新都呼叫（橫幅、彈窗）
// once 的 key 請用 'x_' 開頭，換分頁時會清掉
const EXT = { tabs: {}, always: [] };
// 6 個精簡主分頁：冒險｜角色｜商業｜眷族｜歐拉麗｜設定手冊
const TAB_GROUPS = {
  act: [['act', '現場'], ['dmap', '迷宮斷面圖'], ['sess', '本趟'], ['quest', '任務']],
  gear: [['gear', '裝備'], ['forge', '工坊'], ['arts', '戰技與流派']],
  shop: [['shop', '裝備訂做'], ['cshop', '街區店家'], ['bt', '二手攤'], ['mk', '寄賣所'], ['cmkt', '素材行情']],
  world: [['world', '世界動態'], ['city', '城市導覽'], ['bond', '羈絆冊'], ['chron', '歐拉麗年代記'], ['mentor', '引路人契約']],
  tactic: [['tactic', '戰鬥生存'], ['lootf', '掉落篩選'], ['book', '手冊圖鑑']],
};
const tabHead = (k) => Object.keys(TAB_GROUPS).find((g) => TAB_GROUPS[g].some(([x]) => x === k)) || k;
function subtabs() {
  const el = $('subtabs'), g = TAB_GROUPS[tabHead(tab)];
  for (const b of $('tabs').children) { const h = tabHead(b.dataset.tab); b.hidden = h !== b.dataset.tab; }
  el.hidden = !g; if (!g) return;
  el.innerHTML = g.filter(([k]) => $('tabs').querySelector(`[data-tab=${k}]`)).map(([k, n]) => `<button class="chip ${k === tab ? 'on' : ''}" data-subtab="${k}">${n}</button>`).join('');
}
document.addEventListener('click', (e) => { const s = e.target.closest('[data-subtab]'); if (!s) return; const b = $('tabs').querySelector(`[data-tab=${s.dataset.subtab}]`); if (b) b.click(); });
window.OI = {
  uiErr: (w, e) => uiErr(w, e), lvb, $, esc, fmt, dis, cmd, once, keys, RANKS, STATN, STATE, junkInfo, tabHead, toast: (s) => toast(s), float,
  // 給其他分頁用：一件裝備（itemView 的格式）跟身上同欄位的比較表
  cmpBox(it) { if (!G || !CAT) return ''; const t = cmpTarget(it, false); return `<div class="gcmp"><div class="cmpsec"><div class="cmph">${t.cur ? `屬性 <span class="dim">vs 身上的${esc(SN(t.slot))}「${esc(t.cur.n)}」</span>` : `屬性 <span class="dim">（${esc(SN(t.slot))}目前是空的）</span>`}</div>${attrCmp(it, t)}</div></div>` + equipNotes(it, false).map(([k, s2]) => `<div class="note ${k}">${esc(s2)}</div>`).join(''); },
  get V() { return V; }, get CAT() { return CAT; }, get G() { return G; }, get curTab() { return tab; },
  tab(k, n, fn, before) {
    setTimeout(tabFade);
    EXT.tabs[k] = { n, fn };
    const b = document.createElement('button'); b.dataset.tab = k; b.textContent = n;
    const nav = $('tabs'), ref = before && nav.querySelector(`[data-tab=${before}]`);
    nav.insertBefore(b, ref || null);
    const pg = document.createElement('div'); pg.id = 'tab-' + k; pg.className = 'tabpage'; pg.hidden = true;
    $('tab-act').parentNode.appendChild(pg);
    return pg;
  },
  always(fn) { EXT.always.push(fn); },
  rerender() { if (V) renderTab(V); },
};

let toastT = 0;
function toast(s) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2500); }

// ---------------- 全域快速搜尋跳轉（Ctrl+K / 🔍）----------------
const QJ_DESTS = [
  { n: '冒險 › 現場', k: '戰鬥 行動 回城 路線 藥水 魔石 主神 下地城', go: () => goTab('act') },
  { n: '冒險 › 巴別塔 70 層迷宮斷面圖', k: '斷面圖 地圖 巴別塔 70層 朋友位置 樓層主', go: () => goTab('dmap') },
  { n: '冒險 › 本趟統計', k: '本趟 傷害 收益 每小時 倒下 戰技統計', go: () => goTab('sess') },
  { n: '冒險 › 公會任務', k: '任務 主線 流派點數', go: () => goTab('quest') },
  { n: '角色 › 裝備與倉庫', k: '裝備 背包 換裝 方案 素材 倉庫 能力 數值', go: () => goTab('gear') },
  { n: '角色 › 鍛造工坊', k: '工坊 強化 祝福石 屬性石 神匠 進化 魔劍 修理 保養', go: () => goTab('forge') },
  { n: '角色 › 戰技：出招戰術', k: '戰術 出招 清單 保留 精神力 自動施法', go: () => { goTab('arts'); axGo('gam'); } },
  { n: '角色 › 戰技：武技', k: '武技 熟練 招式', go: () => { goTab('arts'); axGo('art'); } },
  { n: '角色 › 戰技：魔法與魔導書店', k: '魔法 魔導書 書架 咒文 抽書 詠唱', go: () => { goTab('arts'); axGo('mag'); } },
  { n: '角色 › 戰技：流派樹與組合', k: '流派 天賦 分支 組合技 重置 盾衛 刺客 狂戰士 魔劍士 詠唱 遊俠 祈禱師', go: () => { goTab('arts'); axGo('sty'); } },
  { n: '商業 › 裝備訂做與調合', k: '商店 裝備 買 武器 防具 飾品 訂做 鍛冶 委託 調合', go: () => goTab('shop') },
  { n: '商業 › 街區店家（料理／高等藥／魔劍／鍛冶神）', k: '店家 料理 吃飯 豐饒的女主人 迪安凱特 高等回復藥 赫菲斯托斯 魔劍 鍛冶', go: () => goTab('cshop') },
  { n: '商業 › 二手攤', k: '二手攤 撿漏 裝備', go: () => goTab('bt') },
  { n: '商業 › 寄賣所', k: '寄賣 拍賣 玩家交易 掛單', go: () => goTab('mk') },
  { n: '商業 › 素材行情（直接賣出）', k: '市場 行情 素材 漲價 賣素材 收購價', go: () => goTab('cmkt') },
  { n: '眷族 › 總覽與客廳日常', k: '眷族 主神 客廳 捐款 指揮官 概況', go: () => OI.goWorld?.('fam', 'home') },
  { n: '眷族 › 神意與異端兒', k: '神意 神意點 重選 發展能力 異端兒', go: () => OI.goWorld?.('fam', 'whim') },
  { n: '眷族 › 榮譽廳（戰利品陳列牆／殊勳／稱號／二つ名）', k: '榮譽廳 戰利品 陳列牆 串門子 稱號 二つ名 殊勳銘刻', go: () => OI.goWorld?.('fam', 'hall') },
  { n: '眷族 › 家人與招募', k: '家人 成員 招募 找人 應徵 分配工作 編組', go: () => OI.goWorld?.('fam', 'mem') },
  { n: '眷族 › 本部設施', k: '本部 擴建 訓練場 藥房 鍛冶場 倉庫', go: () => OI.goWorld?.('fam', 'base') },
  { n: '眷族 › 資金、家計簿、治療院與倉庫', k: '資金 稅 維護 治療院 傷兵 宴會 眷族倉庫 搬回', go: () => OI.goWorld?.('fam', 'fund') },
  { n: '眷族 › 遠征', k: '遠征 補給 後援 帶隊', go: () => OI.goWorld?.('fam', 'exp') },
  { n: '眷族 › 各眷族聲望與改宗', k: '聲望 改宗 入團考驗 洛基 芙蕾雅 赫斯緹雅', go: () => OI.goWorld?.('fam', 'rep') },
  { n: '歐拉麗 › 世界動態（大亂戰／大討伐／外國／交流祭）', k: '世界 大亂戰 野外大討伐 外國 城外 切磋 學術交流祭', go: () => goTab('world') },
  { n: '歐拉麗 › 歐拉麗年代記（編年史／個人足跡）', k: '年代記 編年史 歷史 足跡 首殺 紀錄', go: () => goTab('chron') },
  { n: '歐拉麗 › 羈絆冊（深度對話／約會／贈裝／戀人）', k: '羈絆 對話 長談 約會 告白 戀人 贈裝 信物 連攜 好感', go: () => goTab('bond') },
  { n: '歐拉麗 › 引路人契約（老手帶新朋友）', k: '引路人 師徒 新手 門徒 朋友 賀禮', go: () => goTab('mentor') },
  { n: '歐拉麗 › 城市日曆與緊張度', k: '日曆 時間 神會 怪物祭 緊張度', go: () => OI.goWorld?.('city', 'cal') },
  { n: '歐拉麗 › 新聞與信箱', k: '新聞 信箱 通知 公告', go: () => OI.goWorld?.('city', 'news') },
  { n: '歐拉麗 › 公會懸賞、護衛與求救', k: '懸賞 護衛 委託 求救 特別種 檢舉 怪轉嫁', go: () => OI.goWorld?.('city', 'bounty') },
  { n: '歐拉麗 › 冒險者名冊與排行', k: '名冊 排行 好感 NPC 認識 殉職 冒險者', go: () => OI.goWorld?.('city', 'roster') },
  { n: '歐拉麗 › 醉鹿亭酒館', k: '酒館 醉鹿亭 傳聞 請客 送禮 邀請 約下地城', go: () => OI.goWorld?.('city', 'tavern') },
  { n: '歐拉麗 › 戰爭遊戲', k: '戰爭遊戲 宣戰 下注 賠率 鬥技場', go: () => OI.goWorld?.('city', 'war') },
  { n: '歐拉麗 › 里維拉（B18 建設）', k: '里維拉 B18 建設 安全樓層 歌利亞', go: () => OI.goWorld?.('city', 'rv') },
  { n: '歐拉麗 › 深層營地（B50 建設）', k: '深層營地 B50 摩伊特拉 建設', go: () => OI.goWorld?.('city', 'b50') },
  { n: '歐拉麗 › 學區', k: '學區 實習 學生 船 停靠 胸針 上課', go: () => OI.goWorld?.('city', 'school') },
  { n: '設定手冊 › 戰鬥生存與恩惠設定', k: '設定 喝藥 自動狩獵 暫緩升級 牛頭人 怪數 種族', go: () => goTab('tactic') },
  { n: '設定手冊 › 掉落篩選', k: '掉落 篩選 撿裝備 自動撿 過濾', go: () => goTab('lootf') },
  { n: '設定手冊 › 冒險者須知（遊戲規則）', k: '手冊 規則 須知 說明 偉業 稱號 成長', go: () => { bookSub = 'rules'; keep('oi_booksub', 'rules'); goTab('book'); } },
  { n: '設定手冊 › 怪物手冊（圖鑑／弱點）', k: '怪物 圖鑑 弱點 抗性 樓層主 掉落素材', go: () => { bookSub = 'mon'; keep('oi_booksub', 'mon'); goTab('book'); } },
];
const QJ_RULES = [...RULES.matchAll(/<summary>([^<]+)<\/summary>/g)].map((m) => m[1]);
function goTab(k) { const b = $('tabs').querySelector(`[data-tab=${k}]`); if (b) b.click(); }
let qjHits = [], qjIdx = 0;
function openQJ() {
  const m = $('qjModal'); if (!m) return;
  m.hidden = false; qjIdx = 0;
  m.innerHTML = `<div class="mbox qjbox" role="dialog" aria-label="快速跳轉"><div class="row"><input id="qjIn" type="search" class="winp" placeholder="找功能、規則、認識的 NPC…（例：魔劍、大亂戰、強化、名冊）" autocomplete="off"><button class="btn small" id="qjClose" type="button">Esc</button></div><div id="qjList" class="qjlist"></div></div>`;
  renderQJ('');
  setTimeout(() => { const i = $('qjIn'); if (i) i.focus(); });
}
function closeQJ() { const m = $('qjModal'); if (m) m.hidden = true; }
function renderQJ(qRaw) {
  const q = (qRaw || '').trim().toLowerCase(), list = $('qjList'); if (!list) return;
  const out = [];
  for (const d of QJ_DESTS) {
    if (!q || d.n.toLowerCase().includes(q) || d.k.toLowerCase().includes(q)) out.push({ tag: '功能', label: d.n, go: d.go });
  }
  if (q) {
    for (const rt of QJ_RULES) {
      if (rt.toLowerCase().includes(q)) out.push({
        tag: '規則', label: `冒險者須知：${rt}`,
        go: () => { bookSub = 'rules'; keep('oi_booksub', 'rules'); goTab('book'); setTimeout(() => { const r = $('rulesQ'); if (r) { r.value = rt; r.dispatchEvent(new Event('input', { bubbles: true })); r.focus(); } }); },
      });
    }
    const roster = OI.getRoster ? OI.getRoster() : [];
    for (const n of roster) {
      if (!n.known && !n.pc) continue;
      if ((n.n && n.n.toLowerCase().includes(q)) || (n.alias && n.alias.toLowerCase().includes(q))) {
        out.push({ tag: n.pc ? '冒險者' : '名冊', label: `${n.n}${n.alias ? `『${n.alias}』` : ''}（${n.fam || ''} Lv.${n.lv}）`, go: () => OI.goWorld?.('npc', n.id) });
        if (out.length >= 24) break;
      }
    }
  }
  qjHits = out.slice(0, 18);
  if (qjIdx >= qjHits.length) qjIdx = 0;
  list.innerHTML = qjHits.length ? qjHits.map((x, i) => `<button type="button" class="qjrow${i === qjIdx ? ' on' : ''}" data-qji="${i}"><span class="qtag">${esc(x.tag)}</span><span>${esc(x.label)}</span></button>`).join('')
    : '<div class="dim small pempty">找不到符合的功能、規則或名冊對象。</div>';
}
if ($('qjBtn')) $('qjBtn').onclick = openQJ;
if ($('qjModal')) {
  $('qjModal').addEventListener('click', (e) => {
    if (e.target === $('qjModal') || e.target.id === 'qjClose') { closeQJ(); return; }
    const r = e.target.closest('[data-qji]'); if (!r) return;
    const hit = qjHits[+r.dataset.qji]; closeQJ(); if (hit) hit.go();
  });
  $('qjModal').addEventListener('input', (e) => { if (e.target.id === 'qjIn') { qjIdx = 0; renderQJ(e.target.value); } });
  $('qjModal').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (qjHits.length) { qjIdx = (qjIdx + 1) % qjHits.length; renderQJ($('qjIn')?.value || ''); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (qjHits.length) { qjIdx = (qjIdx - 1 + qjHits.length) % qjHits.length; renderQJ($('qjIn')?.value || ''); } }
    else if (e.key === 'Enter' && qjHits[qjIdx]) { e.preventDefault(); const hit = qjHits[qjIdx]; closeQJ(); hit.go(); }
  });
}

// 外掛腳本載入完才連線
window.addEventListener('load', () => { subtabs(); tabFade(); connect(); });
// Y1：點側欄的恩惠文字，展開／收起最近的偉業
document.getElementById('excTxt').addEventListener('click', (ev) => { if (ev.target.closest('button')) return; const e = document.getElementById('excLog'); e.hidden = !e.hidden; });
document.addEventListener('change', (e) => { const ls = e.target.closest && e.target.closest('select[data-stoneli]'); if (ls) stoneLi[ls.dataset.sid + ':' + ls.dataset.stoneli] = +ls.value; });
// 跳到戰技的某一頁：gam＝出招；art／mag／sty＝武技／魔法／流派
function axGo(k) {
  const b = document.querySelector(`[data-axsub=${k}]`) || document.querySelector(`[data-axtop=${k}]`);
  if (b && !b.classList.contains('on')) b.click();
}
