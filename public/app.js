// 歐拉麗・文字掛機版：網頁端（只負責顯示和送指令，戰鬥都在伺服器）
// 版面照 SAO 的三欄：左角色／隊伍／恩惠，中行動，右聊天＋戰鬥紀錄
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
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

let ws = null, V = null, tab = 'act', weapon = null, retry = 0, prevHp = null;
const keys = {}; // 各區塊上次畫的內容，沒變就不重畫
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; ws.send(JSON.stringify({ t: 'hello', token })); };
  ws.onmessage = (e) => onMsg(JSON.parse(e.data));
  ws.onclose = () => { $('conn').hidden = false; $('conn').textContent = '連線中斷，重新連線…'; setTimeout(connect, Math.min(8000, 1000 * ++retry)); };
}
const cmd = (a, o = {}) => ws && ws.readyState === 1 && ws.send(JSON.stringify({ t: 'cmd', a, ...o }));

function onMsg(m) {
  $('conn').hidden = true;
  if (m.t === 'create') return showCreate(m.weapons);
  if (m.t === 'err') return toast(m.s);
  if (m.t === 'chat') return addChat(m.l, m.full);
  if (m.t === 'cat') { CAT = m; CAT.byK = Object.fromEntries(m.gear.map((g) => [g.k, g])); for (const k of ['gear', 'shop', 'forge', 'tactic']) delete keys[k]; return; }
  if (m.t === 's') {
    $('create').hidden = true; $('game').hidden = false;
    if (m.full) { $('log').innerHTML = ''; for (const k in keys) delete keys[k]; prevHp = null; monEls.clear(); $('mons').innerHTML = ''; }
    if (m.g) G = m.g;
    V = m.v; addLog(m.log); render(m);
  }
}
const once = (k, val, fn) => { const s = typeof val === 'string' ? val : JSON.stringify(val); if (keys[k] === s) return; keys[k] = s; fn(); };

// ---------------- 創角 ----------------
function showCreate(weapons) {
  $('game').hidden = true; $('create').hidden = false;
  $('cWeapons').innerHTML = weapons.map((w) => `<button class="btn" data-w="${w.k}">${esc(w.type)}<small>${esc(w.d)}</small></button>`).join('');
  $('cWeapons').onclick = (e) => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    weapon = b.dataset.w;
    for (const x of $('cWeapons').children) x.classList.toggle('sel', x === b);
  };
  $('cGo').onclick = () => {
    const name = $('cName').value.trim();
    if (!name) return ($('cErr').textContent = '先取個名字。');
    if (!weapon) return ($('cErr').textContent = '選一種武器。');
    $('cErr').textContent = '';
    ws.send(JSON.stringify({ t: 'create', name, weapon }));
  };
}

// ---------------- 聊天與廣播 ----------------
function addChat(list, full) {
  const box = $('chat');
  if (full) box.innerHTML = '';
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  for (const m of list) {
    const d = document.createElement('div');
    if (m.k === 'news') { d.className = 'news'; d.textContent = '【廣播】' + m.s; $('ticker').textContent = '【廣播】' + m.s; }
    else { d.className = 'chat'; d.innerHTML = `<span class="who">${esc(m.from)}</span>：${esc(m.s)}`; }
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
const logF = JSON.parse(store('oi_logf', '{"me":false,"enemy":false,"loot":true,"sys":true}'));
function setLogF() {
  for (const b of $('logTabs').querySelectorAll('[data-f]')) b.classList.toggle('on', !!logF[b.dataset.f]);
  for (const k of ['me', 'enemy', 'loot', 'sys']) $('log').classList.toggle('no-' + k, !logF[k]);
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
  for (const l of list) { const d = document.createElement('div'); d.className = l.c; d.textContent = l.s; frag.appendChild(d); }
  box.appendChild(frag);
  while (box.children.length > 400) box.firstChild.remove();
  if (stick) box.scrollTop = box.scrollHeight;
}

// ---------------- 跳數字 ----------------
function float(el, text, cls = '') {
  const f = document.createElement('span');
  f.className = 'float ' + cls; f.textContent = text;
  el.appendChild(f); setTimeout(() => f.remove(), 950);
}

// ---------------- 怪物卡片（照 id 保留元素，數字才跳得起來）----------------
const monEls = new Map();
function renderMons(v) {
  const box = $('mons'), alive = new Set();
  for (const m of v.mons) {
    alive.add(m.id);
    let e = monEls.get(m.id);
    if (!e) {
      e = { el: document.createElement('div'), hp: m.hp };
      e.el.className = 'mon' + (m.boss ? ' boss' : m.elite ? ' elite' : m.rare ? ' rare' : '');
      e.el.innerHTML = `<div class="top"><b>${esc(m.n)}</b><span class="lv">Lv${m.lv}</span><span class="hpn"></span></div><div class="hpbar"><i></i></div><div class="tb"><i></i></div><div class="mch"></div><div class="mst"></div>`;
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
    }
  }
  for (const [id, e] of monEls) if (!alive.has(id)) {
    monEls.delete(id);
    if (e.hp > 0) float(e.el, '-' + e.hp);
    e.el.querySelector('.hpbar i').style.width = '0%';
    e.el.classList.add('dead'); setTimeout(() => e.el.remove(), 450);
  }
  let none = box.querySelector('.none');
  const msg = v.mons.length ? '' : v.state === 'rest' ? '在角落休息，HP 回滿就繼續。' : v.state === 'away' ? '你離開太久，角色停下來了。' : v.hunt ? '尋找怪物中…' : '沒有在狩獵。';
  if (msg && !none) { none = document.createElement('div'); none.className = 'none'; box.appendChild(none); }
  if (none) { if (msg) none.textContent = msg; else none.remove(); }
}

// ---------------- 畫面 ----------------
function render(m) {
  const v = V, town = !!v.loc.town, trip = v.trip;
  // 頂端
  once('w', m.w, () => { $('wstat').innerHTML = `在線 <b>${m.w.online}</b> ・ 狩獵中 <b>${m.w.hunting}</b> ・ 冒險者 <b>${m.w.total}</b><span class="front">最前線：B ${m.w.deepest}</span>`; });

  // 左：角色卡
  $('name').textContent = v.name; $('wtype').textContent = `「${v.wtype}」`; $('lv').textContent = v.lv;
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
    once('pst', ax.st, () => { $('pSt').innerHTML = ax.st.map((s) => `<span class="${s.bad ? 'bad' : 'buff'}">${esc(s.n)}${s.t != null ? ' ' + s.t : ''}</span>`).join(''); });
  }
  const st = v.stair;
  $('expBar').style.width = (st ? st.pct : 100) + '%';
  $('expTxt').textContent = st ? (st.lock && st.pct >= 99 ? `B${st.f} 的樓梯找到了（中層要 Lv.2）` : `B${st.f} 探索 ${st.pct}%`) : '全部探索完畢';
  $('incH').textContent = v.incH ? `+₣${fmt(v.incH)}/h` : '';
  // 偉業：兩個條件都要（偉業夠、至少一項能力到 D）
  if (v.excNeed) {
    const a = Math.min(1, v.exc / v.excNeed), b = Math.min(1, v.best / v.lvStat);
    $('excBar').style.width = (Math.min(a, b) * 100) + '%';
    $('excBar').parentNode.classList.toggle('ready', v.canLv);
    $('excTxt').innerHTML = v.canLv ? '<span class="gold">★ 可以升級了！回地面找主神更新恩惠</span>'
      : `<span class="${a >= 1 ? 'gold' : 'dim'}">偉業 ${v.exc}/${v.excNeed}</span> ・ <span class="${b >= 1 ? 'gold' : 'dim'}">最高能力 ${v.best}/${v.lvStat}（D）</span> <span class="dim">→ Lv.${v.lv + 1}</span>`;
  } else { $('excBar').style.width = '100%'; $('excTxt').textContent = '已經到最高等級。'; }
  $('money').textContent = fmt(v.money); $('potions').textContent = v.potions;
  $('bag').textContent = v.bagN ? `背包 ${v.bagN} 件 ≈ ₣${fmt(v.bagV)}` : '背包是空的';
  // 隊伍（現在只有自己）
  // 隊伍卡：組隊模組（party_ui.js）設了 OI.ownsParty 就交給它畫
  if (!window.OI || !OI.ownsParty) {
  $('mName').textContent = v.name;
  $('mSub').textContent = `Lv${v.lv} ・ ${STATE[v.state] || v.state}`;
  $('mHp').style.width = (pct * 100) + '%';
  $('mHpTxt').textContent = `HP ${fmt(v.hp)} / ${fmt(v.maxhp)}`;
  }
  // 恩惠
  once('st', [v.st, v.pend, v.atk, v.def, v.spd], () => {
    let h = '', sum = 0;
    for (const k of Object.keys(STATN)) {
      const s = v.st[k], p = v.pend[k]; sum += p;
      h += `<span>${STATN[k]}</span><span class="rank">${RANKS[Math.min(9, Math.floor(s / 100))]}</span><span>${s}</span><span>${p ? `<span class="up">+${p}</span>` : ''}</span>`;
    }
    $('stats').innerHTML = h;
    $('pendSum').textContent = sum ? `待更新 +${sum}` : '';
    $('combat').innerHTML = `<span>攻擊<b>${Math.round(v.atk)}</b></span><span>防禦<b>${Math.round(v.def)}</b></span><span>速度<b>${v.spd}</b></span>`;
  });
  once('skills', [v.skills, v.dev, v.lv, v.base], () => {
    let h = '';
    if (v.lv > 1) h += `<div class="dim small carry">升級前累積：${Object.keys(STATN).map((k) => STATN[k][0] + v.base[k]).join(' ')}</div>`;
    if (v.dev.length) h += `<div class="cardh small">發展能力</div>` + v.dev.map((d) => `<div class="skill on"><b>${esc(d.n)}</b> <span class="dim small">${esc(d.d)}</span></div>`).join('');
    const on = v.skills.filter((s) => s.on), off = v.skills.filter((s) => !s.on);
    h += `<div class="cardh small">技能 <span class="dim">${on.length}/${v.skills.length}</span></div>`;
    h += on.map((s) => `<div class="skill on"><b>【${esc(s.n)}】</b> <span class="dim small">${esc(s.d)}</span></div>`).join('');
    h += off.map((s) => `<div class="skill off" title="條件達成後，下次更新恩惠時覺醒"><span>？？？</span> <span class="dim small">${esc(s.hint)}</span>${s.ready ? '<span class="gold small"> 更新恩惠看看</span>' : s.pct >= 50 ? `<span class="dim small"> ${s.pct}%</span>` : ''}</div>`).join('');
    $('skills').innerHTML = h;
  });
  renderEv(v);
  renderDev(v);

  // 中：行動頁
  const fn = (f) => f ? `B${f}` : '地面';
  $('where').innerHTML = trip ? `<span class="fl">移動中</span> ・ <span class="an">${fn(trip.from)} → ${fn(trip.to)}</span>`
    : town ? '<span class="fl">地面</span> ・ <span class="an">巴別塔廣場</span>' : `<span class="fl">${v.loc.f === 0 ? '地面' : `第 ${v.loc.f} 層`}</span> ・ <span class="an">${esc(v.area.n)}</span>`;
  $('trait').textContent = trip ? (trip.to ? '沿著樓梯往下走。' : '背著戰利品往地面走。') : town ? '迷宮都市歐拉麗的中心。公會、主神、商店都在這裡。' : (v.area.d || '一般的地下城通道。');
  $('danger').textContent = trip ? '' : town ? '安全' : (v.area.t ? v.area.t === 'spring' ? '較安全' : '危險' : '一般');
  $('trip').hidden = !trip;
  if (trip) { $('tripTxt').textContent = `還要 ${trip.left} 秒`; $('tripBar').style.width = ((1 - trip.left / Math.max(1, trip.total)) * 100) + '%'; }
  $('state').textContent = STATE[v.state] || v.state;
  $('mons').hidden = town || !!trip; $('town').hidden = !town;
  if (town) renderTown(v); else if (!trip) renderMons(v);
  $('atbBar').style.width = (v.atb * 100) + '%';
  $('drinkN').textContent = v.potions;
  $('drinkBtn').disabled = town || !!trip || !v.potions || v.hp >= v.maxhp;
  $('townBtn').disabled = town || !!trip;
  $('huntBtn').hidden = town || !!trip;
  $('huntBtn').textContent = v.hunt ? '▶ 自動狩獵中' : '▷ 自動狩獵：關';
  $('huntBtn').classList.toggle('on', v.hunt);
  once('route', [v.loc, v.floors, v.stair && v.stair.pct], () => renderRoute(v));
  once('here', m.here, () => {
    $('hereN').textContent = m.here.length;
    $('here').innerHTML = m.here.length ? m.here.map((p) => `<div class="person"><span>${esc(p.n)}</span><span class="sp"></span><span class="dim">${esc(p.sub || STATE[p.st] || '')}</span></div>`).join('') : '<div class="dim small">沒有其他人。</div>';
  });
  renderTab(v);
  for (const f of EXT.always) try { f(v, m); } catch (e) { console.error(e); }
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
    $('devModal').innerHTML = `<div class="mbox"><div class="lvbig">Lv.${v.lv}</div><div>主神：「恭喜你，升級了。新的發展能力可以選一個。」</div>
      <div class="devs">${v.devPick.map((d) => `<button class="btn" data-act="dev" data-k="${d.k}"><b>${esc(d.n)}</b><small>${esc(d.d)}</small></button>`).join('')}</div></div>`;
  });
}

let potQty = 10;
function renderTown(v) {
  const pendN = Object.values(v.pend).reduce((a, b) => a + b, 0), c = v.potCost;
  const matN = Object.values(v.mats).reduce((a, b) => a + b, 0), matV = CAT ? Object.entries(v.mats).reduce((a, [n, q]) => a + (CAT.matPrice[n] || 0) * q, 0) : 0;
  once('town', [v.money, v.bagN, v.bagV, pendN, v.mats, !!CAT, v.quest], () => {
    const focused = document.activeElement && document.activeElement.id === 'potN';
    $('town').innerHTML = `
      <div class="tile"><span class="ic">⚖</span><b>公會</b><small>魔石 ${v.stoneN} 個・倉庫素材 ${matN} 個</small>
        <div class="row"><button class="btn" data-sell="stones" ${v.stoneN ? '' : 'disabled'}>換魔石 ₣${fmt(v.bagV)}</button><button class="btn" data-sell="mats" ${matN ? '' : 'disabled'}>賣素材 ₣${fmt(matV)}</button></div>
        ${v.quest ? `<div class="row"><small>任務「${esc(v.quest.n)}」${v.quest.have}/${v.quest.need}</small>${v.quest.done ? '<button class="btn" data-act="quest">領獎勵</button>' : ''}</div>` : ''}</div>
      <button class="tile" data-tabgo="shop"><span class="ic">⚒</span><b>商店</b><small>九格裝備・訂做</small></button>
      <button class="tile" data-tabgo="forge"><span class="ic">✧</span><b>工坊</b><small>強化・魔石</small></button>
      <button class="tile" data-a="update" ${pendN ? '' : 'disabled'}><span class="ic">✦</span><b>主神</b><small>${pendN ? `更新恩惠 +${pendN}` : '沒有可以更新的'}</small></button>
      <div class="tile shop"><span class="ic">⚗</span><b>藥舖</b><small>回復藥水 ₣${c}・最多買得起 ${Math.floor(v.money / c)} 瓶</small>
        <form class="row" id="buyForm"><input type="number" id="potN" min="1" max="9999" value="${potQty}"><button class="btn">買</button><button type="button" class="btn" id="potMax">最多</button></form>
        <small id="potCost"></small></div>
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
function renderRoute(v) {
  let h = '';
  // 深的在上面（未解鎖的下一層在最上面），跟 SAO 一樣目前位置附近一眼看得到
  for (const F of [...v.floors].reverse()) {
    if (!F.open) {
      h += `<div class="rt lock"><span class="mk">⌂</span><span class="an">B${F.f} ${esc(F.n)}</span><span class="cur">（未解鎖・B${F.f - 1} 探索 ${v.stair ? v.stair.pct : 0}%）</span></div>`;
      continue;
    }
    h += `<div class="rfloor">B${F.f}<small>${esc(F.n)}</small></div>`;
    for (const a of F.areas) {
      const here = !v.loc.town && v.loc.f === F.f && v.loc.zone === a.k;
      h += `<div class="rt ${here ? 'here' : ''} ${a.rare ? 'rare' : ''}" data-go="${F.f}:${a.k}" title="${esc(a.d)}"><span class="mk">${here ? '⌂' : a.rare ? '✧' : '·'}</span><span class="an">${esc(a.n)}</span><span class="lvr">Lv${a.lo === a.hi ? a.lo : a.lo + '-' + a.hi}</span>${a.s ? `<span class="tr">${esc(a.s)}</span>` : ''}${here ? '<span class="cur">← 目前位置</span>' : ''}</div>`;
    }
  }
  $('route').innerHTML = h;
}

// ---------------- 裝備（SAO 式九格）、背包、工坊 ----------------
let G = null, sel = null, invSlot = 'all', enhN = 1;
const QN = (q) => (CAT && CAT.quality[q] ? CAT.quality[q].n : q);
const SN = (s) => (CAT ? CAT.slotN[s] : s);
const iname = (it) => esc(it.n) + (it.plus ? ` <span class="plus">+${it.plus}</span>` : '');
const allItems = () => (G ? [...Object.values(G.eq).filter(Boolean), ...G.inv] : []);
const findIt = (id) => allItems().find((x) => x.id === id);
function itemCard(it, acts) {
  if (!it) return '<div class="dim small">點一件裝備看詳細。</div>';
  const sub = it.slot === 'weapon' && CAT.wtype[it.sub] ? CAT.wtype[it.sub] + (it.twoHand ? '・雙手' : '') : SN(it.slot);
  let h = `<div class="icard q-${it.q}"><div class="ihead"><b>${iname(it)}</b><span class="sp"></span><span class="qtag">${QN(it.q)}</span></div>
    <div class="dim small">${esc(sub)}${it.f ? `・B${it.f} 掉落` : it.shop ? '・商店貨' : ''}${it.lock ? '・已鎖' : ''}${it.worn ? '・裝備中' : ''}</div>`;
  if (it.d) h += `<div class="idesc">${esc(it.d)}</div>`;
  h += `<div class="ist">${it.fixed.map((t) => `<div>${esc(t)}</div>`).join('')}</div>`;
  if (it.lines.length) h += `<div class="ist lines">${it.lines.map((l) => `<div>${esc(l.t)} <span class="tier t${l.tier}">T${l.tier}</span></div>`).join('')}</div>`;
  if (it.enh.length) h += `<div class="ist enh">${it.enh.map((e) => `<div>${esc(CAT.dirs[e.d].n)} ×${e.n}：${esc(e.t)}</div>`).join('')}</div>`;
  h += `<div class="dim small">${it.lim ? `強化 ${it.tries}/${it.lim} 次` : '不能強化'}・賣 ₣${fmt(it.price)}</div>`;
  return h + (acts ? `<div class="row iacts">${acts}</div>` : '') + '</div>';
}
function itemActs(it, town) {
  if (!it) return '';
  let a = it.worn ? `<button class="btn small" data-act="unequip" data-slot="${it.at || it.slot}">卸下</button>` : `<button class="btn small" data-act="equip" data-id="${it.id}">${it.offOk ? '裝到主手' : '裝備'}</button>`;
  if (!it.worn && it.offOk) a += `<button class="btn small" data-act="equipoff" data-id="${it.id}">裝到副手</button>`;
  a += `<button class="btn small" data-act="lock" data-id="${it.id}">${it.lock ? '解鎖' : '上鎖'}</button>`;
  if (!it.worn) a += `<button class="btn small" data-act="sellitem" data-id="${it.id}" ${town && !it.lock ? '' : 'disabled'}>賣 ₣${fmt(it.price)}</button>`;
  if (it.lim > it.tries || !it.stone) a += `<button class="btn small" data-act="toshop" data-id="${it.id}">工坊</button>`;
  return a;
}
function irow(it) {
  return `<div class="irow q-${it.q} ${sel === it.id ? 'sel' : ''}" data-item="${it.id}"><span class="qtag">${QN(it.q)}</span><span class="in">${iname(it)}</span>` +
    `<span class="dim small">${esc(SN(it.slot))}${it.f ? '・B' + it.f : ''}</span>${it.lock ? '<span class="lk">鎖</span>' : ''}${it.isNew ? '<span class="new">新</span>' : ''}${it.worn ? '<span class="dim small">裝備中</span>' : ''}</div>`;
}
function renderGearTab(v) {
  once('gear', [v.invVer, sel, invSlot, !!v.loc.town, !!CAT], () => {
    if (!G || !CAT) return;
    const town = !!v.loc.town;
    let h = `<div class="eqgrid">` + CAT.slots.map((s) => {
      const it = G.eq[s];
      return `<div class="eqslot ${it ? 'q-' + it.q : 'empty'} ${it && sel === it.id ? 'sel' : ''}" ${it ? `data-item="${it.id}"` : ''}><span class="dim small">${esc(SN(s))}</span><b>${it ? iname(it) : '（空）'}</b></div>`;
    }).join('') + `</div>`;
    const cur = sel && findIt(sel), worn = cur && !cur.worn && G.eq[cur.slot];
    h += `<div class="gsplit"><div class="ilist">`;
    h += `<div class="cardh">背包 <span class="dim small">${G.inv.length}/${G.max}</span><span class="sp"></span>${G.inv.some((x) => x.isNew) ? '<button class="btn small" data-act="seen">全部看過</button>' : ''}</div>`;
    h += `<div class="chips">${['all', ...CAT.slots].map((s) => `<button class="chip ${invSlot === s ? 'on' : ''}" data-islot="${s}">${s === 'all' ? '全部' : esc(SN(s))}</button>`).join('')}</div>`;
    const list = G.inv.filter((x) => invSlot === 'all' || x.slot === invSlot)
      .sort((a, b) => CAT.qorder.indexOf(b.q) - CAT.qorder.indexOf(a.q) || b.band - a.band || b.plus - a.plus);
    h += list.length ? list.map(irow).join('') : '<div class="dim small">沒有東西。打怪會掉裝備，商店也有賣。</div>';
    h += `<div class="row junk"><span class="dim small">賣掉沒鎖的：</span><button class="btn small" data-act="junk" data-qs="plain" ${town ? '' : 'disabled'}>正品</button><button class="btn small" data-act="junk" data-qs="plain,fine" ${town ? '' : 'disabled'}>正品＋上品</button></div>`;
    h += `</div><div class="idetail">${itemCard(cur, itemActs(cur, town))}${worn ? `<div class="cardh small" style="margin-top:10px">身上的${esc(SN(cur.slot))}</div>${itemCard(worn)}` : ''}</div></div>`;
    const mats = Object.entries(v.mats);
    h += `<div class="cardh" style="margin-top:14px">倉庫的素材 <span class="dim small">${mats.reduce((a, [, q]) => a + q, 0)}</span></div>`;
    h += mats.length ? mats.map(([n, q]) => `<div class="grow"><div>${esc(n)} <span class="dim">×${q}</span></div><div class="gact"><span class="dim small">單價 ₣${CAT.matPrice[n] || 0}</span>${town ? `<button class="btn small" data-sellmat="${esc(n)}">全部賣掉</button>` : ''}</div></div>`).join('')
      : '<div class="dim small">素材回到地面時會自動收進倉庫，可以拿去訂做裝備。</div>';
    $('tab-gear').innerHTML = h;
  });
}
// 強化成功率（跟 items.js 同一條公式）
function enhRateC(it, n) {
  const pen = ['rare', 'named', 'set'].includes(it.q) ? .24 : it.q === 'fine' ? .12 : 0, p = it.plus;
  return Math.min(Math.max(.6, .97 - .045 * p), Math.max(.3, .92 - .07 * p - pen) + .4 * (1 - Math.pow(.8, Math.max(1, n) - 1)));
}
function renderForge(v) {
  once('forge', [v.invVer, sel, enhN, v.money, !!v.loc.town, !!CAT], () => {
    if (!G || !CAT) return;
    const town = !!v.loc.town, ws = G.ws || {};
    let h = town ? '' : '<div class="warn">要回到地面才能用工坊。</div>';
    const cand = allItems().filter((x) => x.lim > x.tries || !x.stone);
    h += `<div class="gsplit"><div class="ilist"><div class="cardh">可以處理的裝備 <span class="dim small">${cand.length}</span></div>`;
    h += cand.length ? cand.map(irow).join('') : '<div class="dim small">商店貨不能強化；訂做和打怪掉的才行。</div>';
    h += `</div><div class="idetail">`;
    const it = sel && cand.find((x) => x.id === sel);
    if (!it) h += '<div class="dim small">左邊選一件裝備。</div>';
    else {
      h += itemCard(it);
      if (it.lim > it.tries) {
        const r = Math.round(enhRateC(it, enhN) * 100);
        h += `<div class="cardh" style="margin-top:10px">強化 <span class="dim small">第 ${it.tries + 1}/${it.lim} 次・工錢 ₣${fmt(it.cost)}</span></div>
          <div class="row"><span class="small">強化石</span><button class="btn small" data-enhn="-1">−</button><b>${enhN}</b><button class="btn small" data-enhn="1">＋</button><span class="dim small">（有 ${ws.enh || 0}）</span><span class="sp"></span><span>成功率 <b>${r}%</b></span></div>
          ${it.brk ? `<div class="danger small">失敗時有 ${it.brk}% 機率碎掉</div>` : ''}
          <div class="row">${it.dirs.map((d) => `<button class="btn" data-act="enhance" data-id="${it.id}" data-dir="${d}" ${town && (ws.enh || 0) >= enhN && v.money >= it.cost ? '' : 'disabled'}>${esc(CAT.dirs[d].n)}<small>${esc(CAT.dirs[d].t)}</small></button>`).join('')}</div>`;
      } else h += '<div class="dim small" style="margin-top:8px">強化次數用完了。</div>';
      h += `<div class="cardh" style="margin-top:10px">魔石</div>`;
      if (it.stone) h += `<div class="dim small">${esc(it.stone)}</div>`;
      else h += Object.entries(CAT.stones).filter(([k]) => k !== 'enh').map(([k, s]) => `<div class="grow"><div><b>${esc(s.n)}</b> <span class="dim small">有 ${ws[k] || 0}</span><div class="dim small">${esc(s.d)}</div></div><div class="gact"><button class="btn small" data-act="stone" data-id="${it.id}" data-k="${k}" ${town && ws[k] > 0 ? '' : 'disabled'}>用</button></div></div>`).join('');
    }
    h += `</div></div><div class="cardh" style="margin-top:14px">買石頭</div>`;
    h += Object.entries(CAT.stones).map(([k, s]) => `<div class="grow"><div><b>${esc(s.n)}</b> <span class="dim small">有 ${ws[k] || 0}</span><div class="dim small">${esc(s.d)}</div></div><div class="gact">` +
      [1, 5].map((n) => `<button class="btn small" data-act="buystone" data-k="${k}" data-n="${n}" ${town && v.money >= s.cost * n ? '' : 'disabled'}>${n} 顆 ₣${fmt(s.cost * n)}</button>`).join('') + `</div></div>`).join('');
    $('tab-forge').innerHTML = h;
  });
}
function filterHtml() {
  if (!G || !CAT) return '';
  const F = G.filter;
  return `<div class="pill" style="margin-top:14px">⚙ 掉落篩選</div>
    <div class="row">${[['all', '全部撿'], ['top', '只撿名品、珍品'], ['noLow', '不撿正品、上品'], ['acc', '只撿飾品']].map(([k, n]) => `<button class="btn small" data-act="fpreset" data-k="${k}">${n}</button>`).join('')}</div>
    <table class="fgrid"><tr><th></th>${CAT.qorder.map((q) => `<th class="q-${q}">${QN(q)}</th>`).join('')}</tr>` +
    CAT.slots.map((s) => `<tr><td>${esc(SN(s))}</td>${CAT.qorder.map((q) => `<td><input type="checkbox" data-fs="${s}" data-fq="${q}" ${F.grid[s][q] !== false ? 'checked' : ''}></td>`).join('')}</tr>`).join('') +
    `</table><div class="row small">不撿 B<input type="number" id="fMin" min="0" max="${CAT.maxFloor}" value="${F.minF || 0}" style="width:4em"> 以前樓層掉的裝備（0 = 都撿）</div>
    <div class="dim small">沒勾的不會撿起來（紀錄會寫「沒撿」）。背包最多 ${G.max} 件，滿了就撿不起來。</div>`;
}
function gearRow(g, right) {
  return `<div class="grow"><div><b>${esc(g.n)}</b><div class="dim small">${esc(g.line || '')}</div></div><div class="gact">${right}</div></div>`;
}
function renderTab(v) {
  if (EXT.tabs[tab]) { try { EXT.tabs[tab].fn(v, $('tab-' + tab)); } catch (e) { console.error(e); } return; }
  if (tab === 'gear') renderGearTab(v);
  else if (tab === 'forge') renderForge(v);
  else if (tab === 'shop' && CAT) once('shop', [v.money, v.mats, !!v.loc.town, G && G.inv.length], () => {
    const town = !!v.loc.town;
    let h = town ? '' : '<div class="warn">要回到地面才能買東西和訂做。</div>';
    h += '<div class="dim small">商店和鐵匠做的都是「正品」。商店貨不能強化；訂做的可以拿去工坊強化。打怪會掉更好的。</div>';
    for (const slot of CAT.slots) {
      const L = CAT.gear.filter((x) => x.slot === slot && x.src !== 'start');
      if (!L.length) continue;
      h += `<div class="cardh" style="margin-top:8px">${esc(SN(slot))}</div>`;
      for (const g of L) {
        if (g.src === 'shop') h += gearRow(g, `<button class="btn small" data-buygear="${g.k}" ${town && v.money >= g.cost ? '' : 'disabled'}>買 ₣${fmt(g.cost)}</button>`);
        else {
          const needs = Object.entries(g.need), ok = needs.every(([n, q]) => (v.mats[n] || 0) >= q);
          const need = needs.map(([n, q]) => `<span class="${(v.mats[n] || 0) >= q ? '' : 'lack'}">${esc(n)} ${v.mats[n] || 0}/${q}</span>`).join('、');
          h += gearRow(g, `<button class="btn small" data-craft="${g.k}" ${town && ok && v.money >= g.cost ? '' : 'disabled'}>訂做 ₣${fmt(g.cost)}</button>`).replace('</div></div><div class="gact">', `</div><div class="need small">訂做：${need}</div></div><div class="gact">`);
        }
      }
    }
    $('tab-shop').innerHTML = h;
  });
  if (tab === 'tactic') once('tactic', [v.tactic, v.potCost, G && G.filter], () => {
    const t = v.tactic;
    $('tab-tactic').innerHTML = `<div class="subtabs"><b>戰鬥</b></div>
      <div class="pill">⚙ 生存設定</div>
      <label class="check"><input type="checkbox" id="tStop" ${t.stopNoPot ? 'checked' : ''}><span></span>藥水用光時停止自動狩獵</label>
      <div class="slider"><span>自動挑戰：HP <b id="tEngV">${t.engageAt || 0}%</b> 以上才進攻</span><input type="range" min="0" max="100" step="5" id="tEng" value="${t.engageAt || 0}"></div>
      <div class="slider"><span>遇到牛頭人（異常事態）來不及決定時</span><select id="tMino"><option value="flee" ${t.mino !== 'fight' ? 'selected' : ''}>逃跑</option><option value="fight" ${t.mino === 'fight' ? 'selected' : ''}>迎戰</option></select></div>
      <div class="dim small">「自動挑戰」是 HP 不夠時先不引新的怪，等兩波之間自然回血。</div>
      <div class="pill">⚔ 戰術清單</div>
      <div class="small">每次輪到你出手要做什麼（喝藥、撤退、武技、魔法…）改成在「戰術清單」裡排：從上往下檢查，第一條成立的就做。</div>
      <div><button class="btn" data-tabgo="arts">到「戰技」分頁編輯戰術清單</button></div>` + filterHtml();
    for (const x of document.querySelectorAll('[data-fs]')) x.onchange = () => cmd('filter', { grid: { [x.dataset.fs]: { [x.dataset.fq]: x.checked } } });
    if ($('fMin')) $('fMin').onchange = () => cmd('filter', { minF: +$('fMin').value });
    const upd = () => { $('tEngV').textContent = $('tEng').value + '%'; };
    const commit = () => cmd('tactic', { engageAt: +$('tEng').value, stopNoPot: $('tStop').checked, mino: $('tMino').value });
    $('tMino').onchange = commit;
    for (const id of ['tEng']) { $(id).oninput = upd; $(id).onchange = commit; }
    $('tStop').onchange = commit;
  });
  else if (tab === 'quest' && CAT) once('quest', [v.quest, v.tp, v.tpUsed, !!v.loc.town], () => {
    const q = v.quest, town = !!v.loc.town;
    let h = '<div class="cardh">公會任務</div>';
    h += q ? `<div class="icard q-${q.done ? 'named' : 'plain'}"><div class="ihead"><b>${esc(q.n)}</b><span class="sp"></span><span class="dim small">${q.i}/${q.total}</span></div>
      <div class="idesc">${esc(q.d)}</div><div>${esc(q.goal)}：<b>${q.have}/${q.need}</b></div><div class="dim small">獎勵：${esc(q.reward)}</div>
      <div class="row"><button class="btn" data-act="quest" ${q.done && town ? '' : 'disabled'}>${q.done ? (town ? '領獎勵' : '回地面領獎勵') : '進行中'}</button></div></div>`
      : '<div class="dim">任務都做完了。</div>';
    // 天賦改成流派樹（戰技分頁）
    h += `<div class="cardh" style="margin-top:14px">流派點數 <span class="dim small">剩 <b class="${v.tp > 0 ? 'gold' : ''}">${v.tp}</b> 點・已用 ${v.tpUsed} 點</span></div>
      <div class="small">任務給的點數和每次升級的 2 點，拿去點「流派樹」：盾衛、刺客、狂戰士、魔法劍士、詠唱者、遊俠。節點會改變打法，不只是加數字。</div>
      <div><button class="btn" data-tabgo="arts">到「戰技」分頁點流派</button></div>`;
    $('tab-quest').innerHTML = h;
  });
  else if (tab === 'sess') once('sess', Math.floor(Date.now() / 2000), () => {
    const s = v.sess;
    if (!s) { $('tab-sess').innerHTML = '<div class="dim">還沒下過地下城。</div>'; return; }
    const h = Math.max(1 / 60, s.secs / 3600);
    $('tab-sess').innerHTML = `<div class="cardh">這趟下潛</div><div class="kv">
      <span>戰鬥時間</span><span>${Math.floor(s.secs / 60)} 分 ${Math.floor(s.secs % 60)} 秒</span>
      <span>擊倒</span><span>${s.kills}（每小時 ${fmt(s.kills / h)}）</span>
      <span>撿到的價值</span><span>₣${fmt(s.val)}（每小時 ₣${fmt(s.val / h)}）</span>
      <span>造成傷害</span><span>${fmt(s.dealt)}（每秒 ${(s.dealt / Math.max(1, s.secs)).toFixed(1)}）</span>
      <span>受到傷害</span><span>${fmt(s.taken)}（每秒 ${(s.taken / Math.max(1, s.secs)).toFixed(1)}）</span>
      <span>倒下</span><span>${s.faints} 次</span></div>`;
  });
  else if (tab === 'book') once('book', v.book, () => {
    const seen = v.book.filter((b) => b.kills).length;
    $('tab-book').innerHTML = `<div class="cardh">怪物手冊 <span class="dim">${seen}/${v.book.length}</span></div><table class="book"><tr><th>怪物</th><th>Lv</th><th>出沒</th><th>擊倒</th><th>素材</th></tr>` +
      v.book.map((b) => b.kills
        ? `<tr><td class="${b.rare ? 'rare' : ''}">${b.rare ? '✧ ' : ''}${esc(b.n)}</td><td>${b.lv}</td><td>B${b.fl[0]}${b.fl.length > 1 ? '–' + b.fl.at(-1) : ''}</td><td>${fmt(b.kills)}</td><td class="dim">${esc(b.drops.join('、'))}</td></tr>`
        : `<tr class="unk"><td>？？？</td><td>${b.lv}</td><td>B${b.fl[0]}${b.fl.length > 1 ? '–' + b.fl.at(-1) : ''}</td><td>0</td><td>？？？</td></tr>`).join('') + `</table>`;
  });
}

$('tabs').onclick = (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  tab = b.dataset.tab;
  for (const x of $('tabs').children) x.classList.toggle('active', x === b);
  for (const p of document.querySelectorAll('.tabpage')) p.hidden = p.id !== 'tab-' + tab;
  for (const k of ['tactic', 'sess', 'book', 'gear', 'shop', 'forge', 'quest']) delete keys[k];
  for (const k in keys) if (k.startsWith('x_')) delete keys[k];
  if (V) renderTab(V);
};
document.body.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tabgo]'); if (t) return $('tabs').querySelector(`[data-tab=${t.dataset.tabgo}]`).click();
  const ii = e.target.closest('[data-item]'); if (ii && !e.target.closest('button')) { sel = sel === ii.dataset.item ? null : ii.dataset.item; if (V) renderTab(V); return; }
  const ch = e.target.closest('[data-islot]'); if (ch) { invSlot = ch.dataset.islot; if (V) renderTab(V); return; }
  const en = e.target.closest('[data-enhn]'); if (en) { enhN = Math.max(1, Math.min(10, enhN + +en.dataset.enhn)); if (V) renderTab(V); return; }
  const ac = e.target.closest('[data-act]');
  if (ac && !ac.disabled) {
    const d = ac.dataset;
    switch (d.act) {
      case 'equip': return cmd('equip', { id: d.id });
      case 'equipoff': return cmd('equipoff', { id: d.id });
      case 'unequip': return cmd('unequip', { slot: d.slot });
      case 'lock': return cmd('lock', { id: d.id });
      case 'sellitem': if (sel === d.id) sel = null; return cmd('sellitem', { id: d.id });
      case 'junk': if (confirm('賣掉背包裡沒鎖的' + d.qs.split(',').map(QN).join('、') + '？')) cmd('selljunk', { qs: d.qs.split(',') }); return;
      case 'seen': return cmd('seen');
      case 'toshop': sel = d.id; return $('tabs').querySelector('[data-tab=forge]').click();
      case 'enhance': return cmd('enhance', { id: d.id, dir: d.dir, n: enhN });
      case 'stone': return cmd('stone', { id: d.id, k: d.k });
      case 'buystone': return cmd('buystone', { k: d.k, n: +d.n });
      case 'fpreset': return cmd('filter', { preset: d.k });
      case 'quest': return cmd('quest');
      case 'talent': return cmd('talent', { k: d.k });
      case 'talreset': if (confirm('重置天賦？')) cmd('talreset'); return;
      case 'evans': return cmd('evans', { ans: d.ans });
      case 'dev': return cmd('dev', { k: d.k });
    }
  }
  const b = e.target.closest('[data-go],[data-buy],[data-a],[data-sell],[data-buygear],[data-craft],[data-sellmat]'); if (!b || b.disabled || !V) return;
  if (b.dataset.sell) return cmd('sell', { what: b.dataset.sell });
  if (b.dataset.buygear) return cmd('buygear', { k: b.dataset.buygear });
  if (b.dataset.craft) return cmd('craft', { k: b.dataset.craft });
  if (b.dataset.sellmat) return cmd('sellmat', { n: b.dataset.sellmat });
  if (b.dataset.go) { const [f, zone] = b.dataset.go.split(':'); cmd('go', { f: +f, zone }); }
  else if (b.dataset.buy) cmd('buy', { n: +b.dataset.buy });
  else if (b.dataset.a) cmd(b.dataset.a);
});
$('townBtn').onclick = () => cmd('town');
$('drinkBtn').onclick = () => cmd('drink');
$('gearBtn').onclick = () => $('tabs').querySelector('[data-tab=tactic]').click();
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'w' || e.key === 'W') cmd('drink');
});
$('huntBtn').onclick = () => V && cmd('hunt', { on: !V.hunt });

// ---------------- 外掛介面（world_ui.js、arts_ui.js 用；見 ARCH.md 第 4 節）----------------
// OI.tab(k, 名稱, fn(v, el))：加一個分頁；OI.always(fn(v, m))：每次更新都呼叫（橫幅、彈窗）
// once 的 key 請用 'x_' 開頭，換分頁時會清掉
const EXT = { tabs: {}, always: [] };
window.OI = {
  $, esc, fmt, cmd, once, keys, RANKS, STATN, STATE, toast: (s) => toast(s), float,
  get V() { return V; }, get CAT() { return CAT; }, get G() { return G; }, get curTab() { return tab; },
  tab(k, n, fn, before) {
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

// 外掛腳本載入完才連線
window.addEventListener('load', connect);
