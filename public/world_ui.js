// 活的世界：神、眷族、NPC 冒險者、世界時間線的介面（見 ARCH.md 第 6.5 節）
// 伺服器每次送 v.world（輕量：時鐘、彈窗、橫幅）；每幾秒或世界有變化時送 v.wh（重的：新聞、名冊、市場…），這裡快取起來
'use strict';
(() => {
  const { $, esc, fmt, cmd } = OI;
  let WH = null, lastCharV = null; // 重的資料（快取）＋ 最新角色狀態（給傳奇名片用）
  // 新聞分類（城市 › 新聞的篩選）：沒列到的種類都算「大事」
  const NEWS_G = { adv: ['lvup', 'rookie', 'hurt', 'deep', 'fight', 'fam'], mkt: ['mkt', 'bounty'] };
  const newsG = (k) => (NEWS_G.adv.includes(k) ? 'adv' : NEWS_G.mkt.includes(k) ? 'mkt' : 'big');
  let newsF = (() => { try { return localStorage.getItem('oi_newsf') || 'all'; } catch (_) { return 'all'; } })();
  let citySub = (() => { try { const s = localStorage.getItem('oi_citysub') || 'cal'; return s === 'shop' || s === 'market' ? 'cal' : s; } catch (_) { return 'cal'; } })(), rosterF = 'known', rosterQ = '', rosterFam = 'all', rosterPage = 0, selNpc = null, mktHave = false;
  let memSub = 'list', worldSub = 'live', bountySub = 'all', cshopSub = (() => { try { return localStorage.getItem('oi_cshopsub') || 'food'; } catch (_) { return 'food'; } })();
  let lastMeal = (() => { try { return localStorage.getItem('oi_lastmeal') || ''; } catch (_) { return ''; } })();
  const mine = {};               // 這個模組自己的 once（彈窗、橫幅不受換分頁影響）
  const own = (k, val, fn) => { const s = JSON.stringify(val); if (mine[k] === s) return; mine[k] = s; fn(); };
  const bar = (x, lo = -100, hi = 100) => { // lo < 0：從中間往兩邊長（好感）；lo ≥ 0：從左邊長（緊張度）
    if (lo >= 0) return `<span class="wbar"><i style="left:0;width:${Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100))}%"></i></span>`;
    const p = (x - lo) / (hi - lo) * 100; return `<span class="wbar ${x < 0 ? 'neg' : ''}"><i style="left:${x < 0 ? p : 50}%;width:${Math.abs(x) / (hi - lo) * 100}%"></i></span>`; };
  const affTxt = (a) => a >= 60 ? '信賴' : a >= 30 ? '友好' : a >= 10 ? '點頭之交' : a > -10 ? '普通' : a > -40 ? '不爽' : '敵視';
  const repTxt = (a) => a >= 60 ? '崇敬' : a >= 30 ? '友好' : a >= 10 ? '好感' : a > -10 ? '中立' : a > -40 ? '冷淡' : '敵對';
  // 停用的按鈕一定要說原因（UI_GUIDE 4.2）：dis(不能按, 原因)
  const dis = (bad, why) => bad ? `disabled title="${esc(why)}"` : '';
  const NT = 'disabled title="要在地面才能做"';
  const mins = (m) => { m = Math.max(0, Math.round(m)); return m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分鐘`; };
  // 重畫時保留輸入框的內容和焦點
  function keepInputs(el, fn) {
    const vals = {}, foc = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : null;
    for (const i of el.querySelectorAll('input[id], select[id]')) vals[i.id] = i.type === 'checkbox' ? { ck: i.checked } : i.value;
    fn();
    for (const [id, val] of Object.entries(vals)) { const i = document.getElementById(id); if (val && typeof val === 'object') { if (i) i.checked = val.ck; } else if (i && (i.tagName !== 'SELECT' || [...i.options].some((o) => o.value === val))) i.value = val; }
    if (foc && document.getElementById(foc)) document.getElementById(foc).focus();
  }

  // 工房魔劍架：選的武器種類（重畫時保留）和那一把的價錢、基本屬性
  let mwSub = 'sword', mwV = null;
  const mwLine = (G) => `₣${fmt(G.cost[mwSub] || 0)}・${esc((G.st || {})[mwSub] || '')}`;
  document.addEventListener('change', (e) => {
    if (e.target.id === 'wRosterFam') { rosterFam = e.target.value; rosterPage = 0; OI.rerender(); return; }
    if (e.target.id !== 'wMwSub') return; mwSub = e.target.value;
    const M = mwV; if (!M) return;
    for (const el of document.querySelectorAll('[data-mwg]')) el.innerHTML = mwLine(M.g[el.dataset.mwg]);
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'wRosterQ') { rosterQ = e.target.value; rosterPage = 0; OI.rerender(); }
  });

  // ---------------- 頂端的世界時鐘＋「現在該做什麼」----------------
  const clk = document.createElement('span'); clk.className = 'wclock';
  const tb = document.querySelector('.topbar'); if (tb) tb.insertBefore(clk, $('ticker'));
  const nowEl = document.createElement('button'); nowEl.className = 'wnow'; nowEl.type = 'button'; nowEl.hidden = true;
  { const tabs = $('tabs'); if (tabs && tabs.parentNode) tabs.parentNode.insertBefore(nowEl, tabs); else if (tb) tb.appendChild(nowEl); }
  nowEl.addEventListener('click', () => {
    const tab = nowEl.dataset.tab; if (!tab) return;
    if (tab === 'act') { const b = document.querySelector('#tabs [data-tab="act"], [data-subtab="act"]'); if (b) b.click(); return; }
    if (tab === 'city' && nowEl.dataset.sub === 'shop') { const b = document.querySelector('#tabs [data-tab="cshop"]'); if (b) b.click(); return; }
    if (tab === 'city' && nowEl.dataset.sub === 'market') { const b = document.querySelector('#tabs [data-tab="cmkt"]'); if (b) b.click(); return; }
    if (tab === 'city' && nowEl.dataset.sub) { citySub = nowEl.dataset.sub; try { localStorage.setItem('oi_citysub', citySub); } catch (_) {} }
    const b = document.querySelector(`#tabs [data-tab="${tab}"], [data-subtab="${tab}"]`); if (b) b.click();
    if (tab === 'fam') { try { localStorage.setItem('oi_famsub', nowEl.dataset.fsub || 'home'); } catch (_) {} }
  });
  // 彈窗（選神、神會、宣戰）
  const modal = document.createElement('div'); modal.className = 'modal wmodal'; modal.hidden = true; document.body.appendChild(modal);
  // 行動頁的橫幅（相遇、決鬥、鬥技場）、地面的城市面板
  const ban = document.createElement('section'); ban.className = 'wban'; ban.hidden = true;
  const twn = document.createElement('section'); twn.className = 'wtown'; twn.hidden = true;
  const twnHot = document.createElement('section'); twnHot.className = 'wtown whot'; twnHot.hidden = true; // 正在發生的事（遇襲、大亂戰、戰爭遊戲…）放在設施上面，不用往下捲（使用者 12-08）
  const qStrip = document.createElement('section'); qStrip.className = 'qstrip'; qStrip.hidden = true; // 回城一條龍快捷列
  { const ev = $('evBox'); if (ev) { ev.after(ban); const t = $('town'); (t || ev).after(twn); if (t) { t.before(twnHot); t.before(qStrip); } else { twn.before(twnHot); twn.before(qStrip); } } }
  // W5 遠征小隊：所有小隊一次看到（地下城裡、有後援隊的時候）
  const sqp = document.createElement('div'); sqp.className = 'wsq'; sqp.hidden = true; ban.after(sqp);
  const inp = document.createElement('div'); inp.className = 'wint small'; inp.hidden = true; sqp.after(inp); // 學區實習（行動頁）
  function renderIntern(v, w) {
    const I = w.intern; inp.hidden = !I; if (!I) return;
    const deep = v.loc && v.loc.f > I.cap;
    inp.innerHTML = `<b class="gold">【實習】</b>${esc(I.n)}跟著你${I.hurt ? `<span class="red">（${I.hurt} 人倒下）</span>` : ''}・一起打倒 <b>${I.kills}</b> 隻・評分 <b>${I.g}</b>${I.next ? `（再 <b>${I.next.left}</b> 隻到 ${I.next.g}）` : ''}・<span class="${deep ? 'red' : 'dim'}">B${I.cap} 以內</span>${v.loc && v.loc.town ? '' : '・回到地面就結算'}`;
  }
  const wfp = document.createElement('div'); wfp.className = 'wfield'; wfp.hidden = true; sqp.after(wfp);
  const ROLE_N = { front: '前', back: '後', heal: '補' };
  const ROLE_I = { front: '🛡', back: '✦', heal: '✚' };
  // 用名字／id 做出穩定但不整齊的座標（同一個人每回合不會亂跳）
  const wfHash = (s) => { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return Math.abs(h); };
  function wfLayout(F) {
    // 每路內各自排開：左我右敵，避免芯片疊成一團
    const placed = [];
    const out = [];
    const place = (u, foe, laneI) => {
      const h = wfHash((u.id || u.n) + ':' + laneI);
      const row = u.row != null ? u.row : (u.role === 'heal' ? 2 : u.role === 'back' ? 1 : 0);
      const band = laneI * 33.3;
      let x = foe ? (54 + row * 8 + (h % 7) - 2) : (2 + (2 - Math.min(row, 2)) * 7 + (h % 7));
      if (u.me) x = Math.min(42, x + 4);
      let y = band + 8 + (h % 10) + row;
      if (u.pool) y += 4;
      // 同側同路若太近就往下錯開
      for (let t = 0; t < 8; t++) {
        const hit = placed.some((p) => p.lane === laneI && p.foe === foe && Math.abs(p.x - x) < 11 && Math.abs(p.y - y) < 11);
        if (!hit) break;
        y = Math.min(band + 26, y + 9);
        x += foe ? 2 : -1;
      }
      x = Math.max(1, Math.min(88, x));
      y = Math.max(2, Math.min(88, y));
      placed.push({ x, y, lane: laneI, foe });
      const rot = ((h % 5) - 2) * 0.5;
      const delay = ((h % 13) * 0.15).toFixed(2) + 's';
      out.push({ u, foe, laneI, left: x + '%', top: y + '%', rot: rot + 'deg', animationDelay: delay });
    };
    for (const L of F.lanes) {
      for (const u of L.b.cards) place(u, false, L.i);
      for (const u of L.a.cards) place(u, true, L.i);
    }
    return out;
  }
  function wfEnt(slot, flash) {
    const { u, foe, left, top, rot, animationDelay } = slot;
    const cls = ['wfent', foe ? 'foe' : 'ally', u.me ? 'me' : '', u.hold ? 'hold' : '', u.cmd ? 'cmd' : '', u.pool ? 'pool' : '', u.role === 'heal' ? 'heal' : '', flash || ''].filter(Boolean).join(' ');
    const dots = u.pool && u.n ? `<div class="dots" style="color:${foe ? 'var(--red,#d9534f)' : 'var(--cyan,#5bc0de)'}">${'<i></i>'.repeat(Math.min(6, Math.max(2, parseInt(String(u.n).replace(/\D/g, ''), 10) || 3)))}</div>` : '';
    const mark = (u.me ? '★' : '') + (u.cmd ? '★' : '') + (u.hold ? '⚔' : '') + (ROLE_I[u.role] || (u.pool ? '群' : ''));
    return `<div class="${cls}" style="left:${left};top:${top};--wfrot:${rot};animation-delay:${animationDelay}" data-id="${esc(u.id || u.n)}" title="${esc(u.n)} Lv.${u.lv || '?'} ${u.hp}/${u.maxhp}">
      <div class="nm"><b>${esc(u.n)}</b><span class="meta">${mark}</span></div>
      <div class="hpbar"><i style="width:${u.pct || 0}%"></i></div>${dots}</div>`;
  }
  const SIDE_TONE = ['ml-c0', 'ml-c1', 'ml-c2', 'ml-c3'];
  function renderMeleeLive(F) {
    const si = (k) => Math.max(0, (F.sides || []).findIndex((s) => s.k === k));
    const phase = F.phase === 'field' ? '陣中觀戰' : '你正在交手';
    const legend = (F.sides || []).map((s) => `<span class="${SIDE_TONE[s.i % 4]}"><i></i>${esc(s.n)}${s.team === 'red' || s.team === 'blue' ? `・${s.team === 'red' ? '紅' : '藍'}` : ''}${s.ally || s.mine ? '（我方）' : ''}</span>`).join('');
    const sqCard = (q) => {
      const tone = SIDE_TONE[si(q.k) % 4];
      const who = (q.top || []).map((t) => `${t.me ? '★' : ''}${esc(t.n)}`).join('・') || '—';
      return `<div class="mlsq ${tone}${q.mine ? ' mine' : ''}${q.me ? ' me' : ''}${q.hold ? ' hold' : ''}${q.out ? ' out' : ''}" data-mlk="${esc(q.k)}" data-mll="${q.lane}">
        <div class="mlsqh"><b>${esc(q.n)}</b><span class="dim">${q.cnt} 人</span></div>
        <div class="mlbar"><i style="width:${q.pct || 0}%"></i></div>
        <div class="dim small mlsqn">${who}</div></div>`;
    };
    const laneRow = (L) => {
      const mine = (L.squads || []).filter((q) => q.ally || q.mine);
      const foes = (L.squads || []).filter((q) => !(q.ally || q.mine));
      const clash = (L.clashes || []).slice(0, 3).map((c) => {
        const kill = c.kill ? ' kill' : '';
        return `<div class="mlclash${kill}" title="${c.n} 下"><span class="${SIDE_TONE[si(c.a) % 4]}">◆</span><i></i><span class="${SIDE_TONE[si(c.b) % 4]}">◆</span>${c.kill ? '<b>!</b>' : ''}</div>`;
      }).join('');
      return `<div class="mllane${F.me && F.me.lane === L.i ? ' mine' : ''}"><div class="mlln">${esc(L.n)}</div>
        <div class="mlside mine">${mine.map(sqCard).join('') || '<span class="dim small">—</span>'}</div>
        <div class="mlmid">${clash || '<span class="mlvoid"></span>'}</div>
        <div class="mlside foe">${foes.map(sqCard).join('') || '<span class="dim small">—</span>'}</div></div>`;
    };
    const feed = [
      ...(F.moves || []).slice(0, 2).map((m) => `<div class="move">${esc(m.n)} 殺進${['左翼', '中央', '右翼'][m.to] || ''}</div>`),
      ...(F.clashes || []).filter((c) => !c.heal).slice(0, 5).map((c) => `<div class="${c.kill ? 'hot' : ''}">【${['左翼', '中央', '右翼'][c.lane]}】${esc(F.names[c.a] || c.a)}小隊 → ${esc(F.names[c.b] || c.b)}小隊${c.kill ? `（打倒 ${c.kill}）` : `（${c.n} 下）`}</div>`),
      ...(F.feed || []).slice(-2).map((l) => `<div class="${l.c === 'hot' ? 'hot' : ''}">${l.r ? `<span class="dim">${l.r}</span> ` : ''}${esc(l.s)}</div>`),
    ].join('') || '<div class="dim">戰線正在成形…</div>';
    wfp.className = 'wfield mlfield';
    wfp.innerHTML = `<div class="wfieldh"><b>大亂戰・現場</b><span class="dim small">第 ${F.r}/${F.maxR} 回合・${phase}</span><span class="sp"></span>
      ${F.me ? `<span class="gold small">你在${['左翼', '中央', '右翼'][F.me.lane] || ''}${F.me.hold ? '（對決中）' : ''}</span>` : ''}</div>
      <div class="mllegend small">${legend}</div>
      <div class="mlarena">${(F.lanes || []).map(laneRow).join('')}</div>
      <div class="wffeed small">${feed}</div>`;
  }
  function renderWarLive(v, w) {
    const M = w && w.meleeLive, F = w && w.warLive;
    if (M) { wfp.hidden = false; renderMeleeLive(M); return; }
    wfp.className = 'wfield'; wfp.hidden = !F; if (!F) return;
    const meLane = F.me && F.me.lane;
    const phase = F.phase === 'field' ? '陣中觀戰' : '你正在交手';
    const atkN = new Set((F.acts || []).map((a) => a.an));
    const hitN = new Set((F.acts || []).map((a) => a.bn));
    const killN = new Set((F.acts || []).filter((a) => a.kill).map((a) => a.bn));
    const flashOf = (u) => killN.has(u.n) ? 'killed' : atkN.has(u.n) ? 'atk' : hitN.has(u.n) ? 'hit' : '';
    const ents = wfLayout(F).map((s) => wfEnt(s, flashOf(s.u))).join('');
    wfp.innerHTML = `<div class="wfieldh"><b>戰場・現場</b><span class="dim small">${esc(F.ruleN || '')}・第 ${F.r}/${F.maxR} 回合・${phase}</span><span class="sp"></span>
      <span class="small">我方「${esc((F.strat.b && F.strat.b.n) || '')}」對 對方「${esc((F.strat.a && F.strat.a.n) || '')}」</span>
      ${F.me ? `<span class="gold small">你在${esc((F.lanes[F.me.lane] || {}).n || '')}${F.me.hold ? '（對決中）' : ''}</span>` : ''}
      ${F.flag != null ? `<span class="dim small">旗子 ${F.flag}%</span>` : ''}</div>
      <div class="wfarena">
        <div class="clash"></div>
        <div class="wflanes">${F.lanes.map((L) => {
          const mine = meLane === L.i;
          return `<div class="wflane${mine ? ' mine' : ''}${L.healB ? ' healB' : ''}${L.healA ? ' healA' : ''}" style="top:${L.i * 33.333}%"><span class="tag">${esc(L.n)}</span></div>`;
        }).join('')}</div>
        <div class="wffloor">${ents}</div>
      </div>
      <div class="wffeed small">${[
        ...(F.moves || []).map((m) => `<div class="move">移動：${esc(m.n)} 殺進${['左翼','中央','右翼'][m.to] || ''}</div>`),
        ...(F.heals || []).slice(0, 4).map((h) => `<div class="heal">【${['左翼','中央','右翼'][h.lane]}】${esc(h.an)} 治療 ${esc(h.bn)}（+${h.h}）</div>`),
        ...(F.acts || []).slice(0, 8).map((a) => `<div class="${a.kill ? 'hot' : ''}">【${['左翼','中央','右翼'][a.lane]}】${esc(a.an)} ${a.kill ? '打倒了' : '攻向'} ${esc(a.bn)}</div>`),
        ...(F.feed || []).slice(-3).map((l) => `<div class="${l.c === 'hot' ? 'hot' : ''}">${l.r ? `<span class="dim">${l.r}</span> ` : ''}${esc(l.s)}</div>`),
      ].join('') || '<div class="dim">戰線正在成形…</div>'}</div>`;
  }

  const SQ_CLS = { van: 'red', atk: 'orange', jr: 'gold', sup: 'green', res: 'dim', back: 'cyan', down: 'red' };
  const sqOpen = () => { try { return localStorage.getItem('oi_wsq') !== '0'; } catch (_) { return true; } };
  function renderSq(v, w) {
    const S = w.sq, show = !!S && !v.loc.town && !v.trip;
    sqp.hidden = !show; if (!show) return;
    const me = S.me || {}, healTxt = S.healN > 0 ? `治療 ${S.healN} 人` : '⚠沒有治療', tags = [];
    if (S.boss) tags.push(`樓層主剩 ${S.boss.hp}%`);
    if (S.buff) tags.push(`${S.buff.n} +${S.buff.pct}%`);
    if (S.field) tags.push('晨曦聖域');
    if (S.hold) tags.push('靠治療撐著');
    if (S.hard) tags.push('沒人能換');
    if (S.downs) tags.push(`${S.downs} 隊倒下`);
    const lo = Math.min(100, ...((S.squads || []).filter((q) => q.dk !== 'down').map((q) => q.hp).concat([100])));
    if (lo < 40) tags.push(`有一隊只剩 ${lo}%`);
    const seatTxt = me.seat || (me.q ? `${me.q}${me.duty ? '・' + me.duty : ''}` : '');
    const sum = `${healTxt}・換班 ${S.swaps}${me.cover ? `・${esc(me.cover)}擋前` : ''}${tags.length ? `・${tags.join('・')}` : ''}`;
    const crisis = !!(S.boss || S.hard || S.downs || S.hold || (S.healN === 0 && lo < 50));
    const open = crisis || sqOpen();
    const marks = (q) => [
      q.you ? `<span class="gold small">★你・${esc(q.n)}・${esc(q.duty)}</span>` : '',
      q.cover && !q.you ? '<span class="gold small">先鋒</span>' : '',
      q.healFlash && !q.cast ? '<span class="healmark small">剛補過血</span>' : '',
      q.healHold ? '<span class="holdmark small">靠治療撐著</span>' : '',
      q.mageBuff ? '<span class="buffmark small">魔導附刃</span>' : '',
      q.cast ? `<span class="healmark small">${esc(q.cast)}</span>` : '',
      q.fieldOn ? '<span class="fieldmark small">聖域展開</span>' : '',
    ].join('');
    const auras = (S.auras && S.auras.length) ? S.auras : [
      ...(S.buff ? [{ k: 'mage', ic: '🔥', n: S.buff.n, t: S.buff.t, d: S.buff.d }] : []),
      ...(S.fieldBuff ? [{ k: 'field', ic: '✨', n: S.fieldBuff.n, t: '', d: S.fieldBuff.d }] : []),
    ];
    const auraHtml = auras.length ? `<div class="wsqbuffs small">${auras.map((a) => `<span class="bf sqa-${esc(a.k)}" title="${esc(a.d)}">${a.ic ? esc(a.ic) + ' ' : ''}${esc(a.n)}${a.t ? ` <small>${esc(a.t)}</small>` : ''}</span>`).join('')}</div>` : '';
    const spotHtml = S.spot ? `<div class="wsqspot sp-${esc(S.spot.kind)} small">${esc(S.spot.txt)}</div>` : '';
    const memHtml = (m) => {
      const hi = !m.you && m.lv >= 5;
      const al = hi && m.alias ? `<span class="walias">『${esc(m.alias)}』</span>` : '';
      return `<span class="sqmem${hi ? ' ace lv' + Math.min(6, m.lv) : ''}"${m.sig ? ` title="個性技：${esc(m.sig)}"` : ''}>${m.you ? '★' : (ROLE_I[m.r] || '')}${al}${esc(m.n)}<b class="smlv">Lv${m.lv}</b></span>`;
    };
    const statLine = (q) => {
      const p = [];
      if (S.boss && q.bd) p.push(`王傷 ${fmt(q.bd)}`);
      if (q.tank > 0 && q.dk === 'van') p.push(`扛傷 ${fmt(q.tank)}`);
      if (q.heal > 0) p.push(`治療 ${fmt(q.heal)}`);
      if (q.kills) p.push(`斬殺 ${fmt(q.kills)}`);
      return p.length ? `<div class="dim small">${p.join('・')}</div>` : '';
    };
    // 編席、奇幻光環與即時高光固定在摺疊外：一眼感受第一級冒險者與治療聖域的壓陣氣勢
    sqp.innerHTML = `<div class="wsqwrap">
      <div class="wsqme"><b class="gold">你：${seatTxt ? esc(seatTxt) : '尚未編隊'}</b><span class="dim small">${esc(me.tip || '')}</span></div>
      ${auraHtml}
      ${spotHtml}
      <details class="wsq" data-keep="oi_wsq"${open ? ' open' : ''}>
      <summary class="wsqsum"><b>遠征陣線</b>${seatTxt ? `<span class="gold small">你・${esc(seatTxt)}</span>` : ''}<span class="small dim">${sum}</span><span class="sp"></span><span class="dim small chev"></span></summary>
      <div class="wsqbody">
      <div class="wsqh">${S.cmdr ? `<span class="dim small">指揮官 ${esc(S.cmdr.n)}（指揮 ${S.cmdr.r} ${S.cmdr.cmd}）</span>` : ''}<span class="sp"></span><span class="dim small">打倒 ${fmt(S.kills)}・換班 ${S.swaps}</span></div>
      ${S.how ? `<div class="small">${esc(S.how)}</div>` : ''}
      ${S.healN === 0 ? '<div class="small gold">沒有治療。受傷只能換班。</div>' : '<div class="small dim">先鋒在前硬扛、聖域在後兜底，撐不住由後備接班。</div>'}
      ${S.scout ? `<div class="small">🧭 ${S.scout.n} 個小隊分頭找往 B${S.scout.to} 的樓梯・已摸清 ${S.scout.pct}%</div>` : ''}
      ${S.boss ? `<div class="small"><b class="red">${esc(S.boss.n)}</b> ${pbar(S.boss.hp, 'r')}</div>` : ''}
      <div class="wsqg">${S.squads.map((q) => `<div class="wsqc sq-${q.dk}${q.cover ? ' cover' : ''}${q.you ? ' you' : ''}${q.healFlash ? ' healflash' : ''}${q.healHold ? ' healhold' : ''}${q.mageBuff ? ' magebuff' : ''}"><div class="wch"><b>${esc(q.n)}</b>${marks(q)}<span class="sp"></span><span class="${SQ_CLS[q.dk] || ''} small">${esc(q.duty)}${q.hard ? '・硬撐著' : ''}</span></div>
        <div class="wmbar me"><i style="width:${q.hp}%;left:0;right:auto"></i></div>
        <div class="sqmlist small">${q.mem.map(memHtml).join(' ')}</div>${statLine(q)}</div>`).join('')}</div>
      ${S.log.length ? `<div class="wsqlog small">${S.log.slice(-3).map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
      </div></details></div>`;
  }
  sqp.addEventListener('toggle', (e) => {
    const d = e.target.closest('details.wsq'); if (!d) return;
    try { localStorage.setItem('oi_wsq', d.open ? '1' : '0'); } catch (_) { /* */ }
  });

  // ---------------- 阿爾霏亞的戰爭遊戲（一次性事件）：一行一行播，播完才能關 ----------------
  const alm = document.createElement('div'); alm.className = 'modal pmodal almodal'; alm.hidden = true; document.body.appendChild(alm);
  let alShown = null;
  function renderAlfia(w) {
    const A = w.alfia; if (!A) { if (alShown !== 'closing') alm.hidden = true; return; }
    if (A.t === alShown) return; alShown = A.t;
    alm.innerHTML = '<div class="modal-card al-card"><div class="al-lines"></div><button class="btn primary al-ok" hidden>……</button></div>';
    alm.hidden = false;
    const box = alm.querySelector('.al-lines'), ok = alm.querySelector('.al-ok'), card = alm.querySelector('.al-card');
    let i = 0;
    const next = () => {
      if (i >= A.lines.length) { ok.hidden = false; return; }
      const L = A.lines[i++], p = document.createElement('div'); p.className = 'al-l ' + (L.c || ''); p.textContent = L.s; box.appendChild(p);
      if (L.c === 'al-cast') card.classList.add('al-dark');
      if (L.c === 'al-boom') { card.classList.remove('al-dark'); card.classList.add('al-shake'); alm.classList.add('al-flash'); setTimeout(() => { card.classList.remove('al-shake'); alm.classList.remove('al-flash'); }, 1600); }
      box.scrollTop = box.scrollHeight; setTimeout(next, L.w || 2400);
    };
    setTimeout(next, 600);
  }
  alm.addEventListener('click', (e) => { if (!e.target.closest('.al-ok')) return; alShown = 'closing'; alm.hidden = true; cmd('w_alfiaok'); setTimeout(() => { alShown = null; }, 3000); });

  // ---------------- 升級關王牌招短演出（琉／奧塔爾；戰鬥繼續）----------------
  const gsm = document.createElement('div'); gsm.className = 'modal pmodal almodal lgmodal'; gsm.hidden = true; document.body.appendChild(gsm);
  let gsShown = null;
  function renderGateShow(v) {
    const A = v && v.lvGateShow;
    if (!A) { if (gsShown !== 'closing') gsm.hidden = true; return; }
    if (A.t === gsShown) return; gsShown = A.t;
    const theme = A.theme === 'ottar' ? 'lg-ottar' : A.theme === 'ryu' ? 'lg-ryu' : '';
    gsm.innerHTML = `<div class="modal-card al-card ${theme}"><div class="al-lines"></div><button class="btn primary al-ok" hidden>……</button></div>`;
    gsm.hidden = false;
    const box = gsm.querySelector('.al-lines'), ok = gsm.querySelector('.al-ok'), card = gsm.querySelector('.al-card');
    let i = 0;
    const next = () => {
      if (i >= A.lines.length) { ok.hidden = false; setTimeout(() => { if (!gsm.hidden && gsShown === A.t) ok.click(); }, 2200); return; }
      const L = A.lines[i++], p = document.createElement('div'); p.className = 'al-l ' + (L.c || ''); p.textContent = L.s; box.appendChild(p);
      if (L.c === 'al-cast') card.classList.add('al-dark');
      if (L.c === 'al-boom') { card.classList.remove('al-dark'); card.classList.add('al-shake'); gsm.classList.add('al-flash'); setTimeout(() => { card.classList.remove('al-shake'); gsm.classList.remove('al-flash'); }, 1600); }
      box.scrollTop = box.scrollHeight; setTimeout(next, L.w || 2200);
    };
    setTimeout(next, 400);
  }
  gsm.addEventListener('click', (e) => { if (!e.target.closest('.al-ok')) return; gsShown = 'closing'; gsm.hidden = true; cmd('lvgate_showok'); setTimeout(() => { gsShown = null; }, 2000); });

  // ---------------- 遠征結算（12-08）----------------
  const pxm = document.createElement('div'); pxm.className = 'modal pmodal pres'; pxm.hidden = true; document.body.appendChild(pxm);
  let pxShown = null;
  function renderPexpRes(w) {
    const r = w.pexpRes; if (!r) { pxm.hidden = true; return; }
    if (r.t === pxShown || !pxm.hidden) return;
    const QC = { plain: '', fine: 'q-fine', rare: 'q-rare', set: 'q-set', named: 'q-named', myth: 'q-myth' };
    const cps = r.corps && r.corps.n ? `後援隊 ${r.corps.n} 人${r.corps.hurt.length ? `，帶傷回來：${r.corps.hurt.map(esc).join('、')}` : '，全員平安回來'}${r.subs ? `・補位 ${r.subs} 次` : ''}` : '';
    pxm.innerHTML = `<div class="mbox rbox${r.ok ? '' : ' fail'}">
      <div class="rsub">B${r.from} → B${r.to}</div>
      <div class="rh1">${r.ok ? '遠征成功' : '遠征失敗'}</div>
      <div class="rname">${esc(r.mem.join('、'))}${r.ok && r.by && r.mem.length > 1 ? `・${esc(r.by)} 找到了樓梯` : ''}${r.ok ? '' : `・${esc(r.why)}`}</div>
      <div class="rgrid">
        <div><small>抵達</small><b>B${r.at}</b></div>
        <div><small>擊倒</small><b>${fmt(r.kills)}</b></div>
        <div><small>經過</small><b>${r.hours >= 24 ? `${Math.floor(r.hours / 24)} 天 ${r.hours % 24} 時` : `${r.hours} 小時`}</b></div>
        <div><small>補給</small><b>${r.sup}<em> / ${r.sup0}</em></b></div>
      </div>
      ${r.ok ? `<div class="rloot"><div class="small dim">報酬</div><span class="gold">₣${fmt(r.v)}</span>${r.items.map((i) => `<span class="${QC[i.q] || ''}">${esc(i.n)}${i.status === 'held' ? '（公會代保管，回地面空出裝備格後領回）' : i.status === 'converted' ? '（已換為金核）' : i.status === 'bag' ? '（已入袋）' : ''}</span>`).join('')}</div>
      <div class="rexc">${r.fam ? `眷族點數 +${fmt(r.fam)}` : ''}${r.first ? `${r.fam ? '　・　' : ''}<span class="gold">B${r.to} 的第一個到達紀錄</span>` : ''}</div>` : `${r.v ? `<div class="rloot"><div class="small dim">推進的報酬（比出發時深了 ${r.gain} 層）</div><span class="gold">₣${fmt(r.v)}</span></div>` : ''}<div class="rexc">剩下的補給拿不回來了。</div>`}
      ${r.map ? `<div class="small">🗺 畫下了 B${r.map[0]}${r.map[1] > r.map[0] ? `–B${r.map[1]}` : ''} 的地圖：自己走的時候，這幾層的樓梯好找得多。</div>` : ''}
      <div class="small dim">${r.pot ? `從補給拿了 ${r.pot} 瓶藥水` : ''}${r.pot && cps ? '　・　' : ''}${cps}</div>
      ${r.sq ? `<div class="small">小隊一起打倒了 <b>${fmt(r.sq.kills)}</b> 隻・換班 ${r.sq.swaps} 次${r.sq.downs ? `・<span class="red">${r.sq.downs} 隊倒下</span>` : ''}${r.sq.best ? `・扛最多的是${esc(r.sq.best)}` : ''}</div>` : ''}
      ${(() => {
        const m = r.sq && r.sq.mvp; if (!m || (!m.tank && !m.heal && !m.ace)) return '';
        const row = (ic, title, x, desc) => x ? `<div class="mvprow"><span>${ic} <b>${title}</b></span><span>${x.alias ? `<span class="walias">『${esc(x.alias)}』</span>` : ''}<b>${esc(x.n)}</b> <span class="dim">Lv.${x.lv}</span></span><span class="dim">${desc}</span></div>` : '';
        return `<div class="wsqmvp small"><div class="dim">遠征功臣榜</div>`
          + row('🛡', '最扛之盾', m.tank, `累計扛傷 ${fmt(m.tank.v)}${m.tank.guardN ? `・替你擋致命傷 ${m.tank.guardN} 次` : ''}`)
          + row('✚', '救命之光', m.heal, `累計治療 ${fmt(m.heal.v)}${m.heal.saveN ? `・危急救命 ${m.heal.saveN} 次` : ''}`)
          + row('⚡', '全場王牌', m.ace, `馳援傷害 ${fmt(m.ace.v)}${m.ace.kills ? `・斬殺 ${m.ace.kills} 隻` : ''}${m.ace.breakN ? `・破招 ${m.ace.breakN} 次` : ''}`)
          + `</div>`;
      })()}
      ${r.sq && r.sq.hi && r.sq.hi.length ? `<div class="wsqhi small"><div class="dim">本趟遠征名場面</div>${r.sq.hi.map((s) => `<div>${esc(s)}</div>`).join('')}</div>` : ''}
      <button class="btn primary" data-pxok>關閉戰報</button></div>`;
    pxm.hidden = false;
  }
  pxm.addEventListener('click', (e) => { if (!e.target.closest('[data-pxok]')) return; const r = OI.V && OI.V.world && OI.V.world.pexpRes; pxShown = r ? r.t : pxShown; pxm.hidden = true; cmd('w_pexpok'); });

  // ---------------- 每次更新 ----------------
  OI.always((v) => {
    const w = v.world; if (!w) return;
    if (v.wh) WH = v.wh;
    // 重要的事要看得見（使用者 12-08）：要你出手的事還沒處理 → 那個分頁亮紅點（滑過去看是什麼事）
    { const al = { world: [], city: [], fam: [] }, M = w.mlOn, N = w.nwOn, Wr = w.war, PX = w.pexp;
      if (M && M.can && !M.went && M.st !== 'on' && (!M.sign || (M.st === 'gather' && !M.ready))) al.world.push(M.sign ? '大亂戰：集合中，回到地面報到' : '大亂戰：還沒報名');
      if (N && !N.went && !N.signed) al.world.push(N.kind === 'war' ? `城外戰場：${N.n}軍來了，還沒出陣` : `切磋大會：${N.n}，還沒出陣`);
      if (PX && PX.cx && PX.cx.call && !PX.on) al.fam.push(`遠征：${PX.cx.cm ? PX.cx.cm.replace(/（.*$/, '') : '指揮官'}在問要不要去遠征，回到地面找他`);
      if (Wr && !Wr.went && !Wr.signed && (Wr.phase === 'fight' || Wr.phase === 'prep')) al.city.push(`戰爭遊戲：對 ${Wr.aN}，還沒報名`);
      for (const [k, L] of Object.entries(al)) for (const b of document.querySelectorAll(`#tabs [data-tab=${k}], [data-subtab=${k}]`)) { b.classList.toggle('tab-alert', L.length > 0); b.title = L.join('\n'); }
      // 子頁有紅點時，同步讓頂部群組主分頁亮起來
      const worldAll = [...al.world, ...al.city];
      const wb = document.querySelector('#tabs [data-tab=world]');
      if (wb) { wb.classList.toggle('tab-alert', worldAll.length > 0); wb.title = worldAll.join('\n'); } }
    renderPexpRes(w);
    renderAlfia(w);
    renderGateShow(v);
    renderSq(v, w);
    renderWarLive(v, w);
    renderIntern(v, w);
    setH(clk, w.day == null ? '' : `第 <b>${w.day}</b> 天・${esc(w.part)} ${String(w.h).padStart(2, '0')}時`);
    { const tod = ({ '晨': 'dawn', '午': 'day', '暮': 'dusk', '夜': 'night' })[w.part] || 'day'; if (document.body.dataset.tod !== tod) document.body.dataset.tod = tod; }
    lastCharV = v;
    { const N = w.now; nowEl.hidden = !N; if (N) { nowEl.dataset.tab = N.tab || ''; nowEl.dataset.sub = N.sub || ''; nowEl.dataset.fsub = N.fsub || (N.tab === 'fam' && /召集|遠征/.test(N.t) ? 'exp' : 'home'); setH(nowEl, `<span class="gold">現在</span> ${esc(N.t)}`); } }
    renderModal(w);
    renderBanner(v, w);
    renderTownPanel(v, w);
    // 名字旁邊加上二つ名和眷族
    // 名字旁邊：有二つ名就顯示二つ名（武器和眷族放到提示）
    const t = $('wtype'); if (t) { if (w.alias) { t.textContent = `『${w.alias}』`; t.title = [w.ruby, w.famN, v.wtype].filter(Boolean).join('・'); } else if (w.famN) t.title = w.famN; }
  });

  function renderModal(w) {
    if (!w.god && w.pick) {
      modal.hidden = false;
      own('modal', ['pick', w.pick.map((f) => f.k)], () => {
        modal.innerHTML = `<div class="mbox wbox"><div class="wh1">選擇你的主神</div>
          <div class="dim small">在歐拉麗，沒有神的恩惠就當不了冒險者。現在肯收你的，只有小眷族。</div>
          <div class="wpick">${w.pick.map((f) => `<button class="wcard" data-wa="w_pick" data-wk="${f.k}">
            <div class="wch"><b>${esc(f.god)}</b><span class="dim small">${esc(f.dom)}</span><span class="sp"></span><span class="wrank ${f.rank === 'SS' ? 'ss' : ''}">${f.rank}</span></div>
            <div class="small">${esc(f.n)}・${esc(f.loc)}</div>
            <div class="wq">「${esc(f.line)}」</div>
            <div class="dim small">${esc(f.pers)}</div>
            <div class="wperk"><b>${esc(f.perk.n)}</b>：${esc(f.perk.d)}</div></button>`).join('')}</div></div>`;
      });
      return;
    }
    if (w.title) {
      modal.hidden = false;
      own('modal', ['title', w.title.title], () => {
        const t = w.title;
        modal.innerHTML = `<div class="mbox wbox wden"><div class="dim small">巴別塔頂樓・神會</div>
          <div class="wh1">二つ名的命名</div>
          <div class="small">主持人${esc(t.host)}敲了敲桌子：「下一個——Lv.${t.lv} 的孩子。」</div>
          <div class="wjokes">${t.jokes.map((j) => `<div class="dim small">✕ ${esc(j)}　<span class="wno">（否決）</span></div>`).join('')}</div>
          ${t.godLine ? `<div class="small">${esc(t.god)}：「${esc(t.godLine)}」</div>` : ''}
          <div class="wtitle">『${esc(t.title)}』</div><div class="wruby">${esc(t.ruby)}</div>
          <div class="dim small">${esc(t.react)}</div>
          <div class="row mrow"><button class="btn primary" data-wa="w_seen" data-wk="title">……收下了</button></div></div>`;
      });
      return;
    }
    if (w.war && w.war.phase === 'ask') {
      modal.hidden = false;
      own('modal', ['war', w.war.id], () => {
        const x = w.war;
        modal.innerHTML = `<div class="mbox wbox wwarbox"><div class="wh1 red">宣戰</div>
          <div>${esc(x.god)}向你的眷族提出了<b>戰爭遊戲</b>。</div>
          <div class="small">理由：「${esc(x.cause)}」・規則：${esc(x.rule)}（${esc(x.ruleD)}）</div>
          <div class="small">賭注：<b class="gold">₣${fmt(x.prize)}</b>。贏了對方付錢；輸了要賠，還可能被帶走一位家人。</div>
          <div class="small">接受的話：半天後開戰，到時候在地面點「出陣」，在鬥技場連打 5 場（最後一場是團長）。倒下就輸。</div>
          <div class="dim small">拒絕要付一半的賠款。不回應的話，<span class="wleft"></span>後神會會強行通過。</div>
          <div class="row mrow"><button class="btn danger-b" data-wa="w_war" data-wk="accept">接受挑戰</button><button class="btn" data-wa="w_war" data-wk="refuse">拒絕（賠款）</button><button class="btn" data-wa="hide">之後再說</button></div></div>`;
      });
      const l = modal.querySelector('.wleft'); if (l) l.textContent = mins(Math.ceil(w.war.left / 60));
      if (hidden.war === w.war.id) modal.hidden = true;
      return;
    }
    modal.hidden = true; mine.modal = '';
  }
  const hidden = {};
  const famName = (k) => { const f = WH && WH.fams.find((x) => x.k === k); return f ? f.n : '這個眷族'; };
  // 目前的分頁（OI.tab 這個名字被「加分頁」的函式蓋掉了，所以自己看按鈕）
  const curTab = () => { const b = document.querySelector('#tabs .active'); return b ? b.dataset.tab : ''; };

  // 地下城裡的橫幅
  let banArea = '';
  function renderBanner(v, w) {
    const inDun = !v.loc.town && !v.trip;
    const k = w.offer ? 'offer' : w.xesc ? 'xesc' : w.arena ? 'arena' : w.duel ? 'duel' : w.rescue ? 'rescue' : w.help ? 'help' : w.philia && w.philia.here ? 'philia' : w.esc && (w.esc.on || w.esc.st === 'find') ? 'esc' : w.intel != null ? 'intel' : '';
    const show = !!k && (inDun || !!(w.offer && (w.offer.k === 'ikelos' || w.offer.k === 'xenosG' || w.offer.k === 'xenosRaid')));
    // 地下城裡事件結束時：同一個區域內保留橫幅的位子（看不見但還佔著），下面的怪物欄才不會往上跳
    const ak = v.loc ? `${v.loc.f}:${v.loc.zone}` : '';
    if (!show) { const keep = inDun && banArea === ak && ban.innerHTML; ban.hidden = !keep; ban.style.visibility = keep ? 'hidden' : ''; if (!keep) banArea = ''; mine.ban = ''; return; }
    ban.hidden = false; ban.style.visibility = ''; banArea = ak;
    own('ban', [k, w.offer && w.offer.k, w.offer && w.offer.n, w.offer && w.offer.trade, w.arena && w.arena.i, (w.help || w.rescue || w.duel || {}).n, w.esc && k === 'esc' && [w.esc.hp, w.esc.st, w.esc.away, Math.floor(w.esc.t / 10), (w.esc.friends || []).map((f) => f.id).join(',')]], () => {
      ban.className = 'wban ' + k;
      if (k === 'offer' && w.offer.k === 'xenos') ban.innerHTML = `<div><b class="gold">【異端兒】</b>${esc(w.offer.n)}縮在角落看著你。<span class="wt"></span></div>
        <div class="row"><button class="btn" data-wa="w_offer" data-wk="1" data-wch="spare">放過牠</button><button class="btn" data-wa="w_offer" data-wk="1" data-wch="help">帶牠離開</button>${w.offer.trade ? '<button class="btn" data-wa="w_offer" data-wk="1" data-wch="trade">給牠東西</button>' : ''}<button class="btn danger-b" data-wa="w_offer" data-wk="1" data-wch="kill">打倒牠</button></div>`;
      else if (k === 'offer' && w.offer.k === 'ikelos') ban.innerHTML = `<div><b class="red">【伊可洛斯眷族】</b>眼罩男想用 <b class="gold">₣${fmt(w.offer.p)}</b> 買異端兒的情報。<span class="wt"></span></div>
        <div class="row"><button class="btn danger-b" data-wa="w_offer" data-wk="1">賣</button><button class="btn" data-wa="w_offer" data-wk="0">不賣</button></div>`;
      else if (k === 'offer' && w.offer.k === 'xenosG') ban.innerHTML = `<div><b class="gold">【異端兒・地上】</b>${esc(w.offer.line || '有人為了深層的「會說話的存在」來找你。')}<span class="wt"></span></div>
        <div class="row"><button class="btn" data-wa="w_offer" data-wk="1" data-wch="shelter" title="信任上升・₣800">包庇會面</button><button class="btn" data-wa="w_offer" data-wk="1" data-wch="move" title="信任上升較多">協助轉移</button><button class="btn" data-wa="w_offer" data-wk="0" data-wch="refuse" title="可能扣公會評價">拒絕</button></div>`;
      else if (k === 'offer' && w.offer.k === 'xenosRaid') ban.innerHTML = `<div><b class="gold">【異端兒・東區】</b>倉庫外圍在圍捕會說話的怪物。你要選邊站。<span class="wt"></span></div>
        <div class="row"><button class="btn" data-wa="w_offer" data-wk="1" data-wch="shelter" title="信任上升">幫忙藏匿</button><button class="btn danger-b" data-wa="w_offer" data-wk="1" data-wch="catch" title="₣25000・出賣上升">協助圍捕</button><button class="btn" data-wa="w_offer" data-wk="0" data-wch="refuse">袖手旁觀</button></div>`;
      else if (k === 'xesc') ban.innerHTML = `<div><b class="gold">【護送】</b>擋住怪物，讓${esc(w.xesc.n)}逃走！<span class="wt"></span></div>`;
      else if (k === 'offer' && w.offer.k === 'trade') ban.innerHTML = `<div><b>【交易】</b>${esc(w.offer.n)} 想用 <b class="gold">₣${w.offer.p}</b> 跟你買一瓶藥水。<span class="wt"></span></div>
        <div class="row"><button class="btn" data-wa="w_offer" data-wk="1">賣給他</button><button class="btn" data-wa="w_offer" data-wk="0">不賣</button></div>`;
      else if (k === 'offer') ban.innerHTML = `<div><b class="red">【挑戰】</b>${esc(w.offer.n)} 要跟你決鬥（HP 掉到 30% 就算輸，不會倒下）。<span class="wt"></span></div>
        <div class="row"><button class="btn danger-b" data-wa="w_offer" data-wk="1">接受</button><button class="btn" data-wa="w_offer" data-wk="0">拒絕</button><span class="dim small">沒選就當拒絕</span></div>`;
      else if (k === 'arena') ban.innerHTML = `<div><b class="red">【${w.arena.mode === 'nat' ? (w.arena.cup ? '切磋大會' : '城外戰場') : w.arena.mode === 'war' ? (w.arena.ml ? '大亂戰' : '戰爭遊戲') : '入團考驗'}】</b>對手：${esc(w.arena.fam)}　第 <b>${Math.min(w.arena.i + 1, w.arena.n)}</b>/${w.arena.n} 戰</div><div class="dim small">倒下或離開就算輸。</div>`;
      else if (k === 'duel') ban.innerHTML = `<div><b class="red">【決鬥中】</b>對手：${esc(w.duel.n)}。HP 掉到 30% 以下就算輸。</div>`;
      else if (k === 'rescue') ban.innerHTML = `<div><b class="red">【求救】</b>把圍住 ${esc(w.rescue.n)} 的怪物打完！<span class="wt"></span></div>`;
      else if (k === 'help') ban.innerHTML = `<div><b>【共同狩獵】</b>${esc(w.help.n)} 正在跟你一起打。<span class="wt"></span></div>`;
      else if (k === 'philia') ban.innerHTML = `<div><b class="gold">【怪物祭】</b>在東大街制伏逃走的怪物！已制伏 <b class="wk">0</b> 隻（離開時結算獎金）</div>`;
      else if (k === 'esc') {
        const e = w.esc;
        const hand = (e.friends || []).length ? `<div class="row small">${e.friends.map((f) => `<button class="btn small" data-wa="w_eschand" data-wid="${esc(f.id)}" data-wn="${esc(f.n)}">交給${esc(f.n)}</button>`).join('')}</div>` : '';
        const stayLbl = e.kind === 'merchant' || /守攤/.test(e.goal || '') ? '守攤中' : '記錄中';
        const stayProg = e.st === 'go' && e.stay > 0 && e.t != null ? `${stayLbl} ${Math.floor(e.t / 60)}/${Math.round(e.stay / 60)} 分鐘・` : '';
        ban.innerHTML = e.st === 'find' ? `<div><b class="gold">【護衛】</b>${esc(e.goal)}。</div>` : `<div><b class="gold">【護衛】</b>${esc(e.who)} HP ${e.hp}/${e.max} ${bar(e.hp, 0, e.max)}${e.away ? ' <span class="red small">亂跑中</span>' : ''}</div><div class="dim small">${e.st === 'back' ? '帶他回地面。' : stayProg}${e.st === 'back' ? '' : esc(e.goal)}${e.away ? '・他鑽到旁邊去了，風險較高' : ''}</div>${hand}`;
      }
      else if (k === 'intel') ban.innerHTML = `<div class="dim small">【赫爾墨斯的情報】下一次異常事態大約在 <span class="wi"></span> 後。</div>`;
    });
    const t = ban.querySelector('.wt'), x = w.offer || w.xesc || w.rescue || w.help;
    if (t && x) t.textContent = `（${x.t} 秒）`;
    const kk = ban.querySelector('.wk'); if (kk && w.philia) kk.textContent = w.philia.k;
    const wi = ban.querySelector('.wi'); if (wi) wi.textContent = w.intel >= 60 ? `${Math.round(w.intel / 60)} 分鐘` : `${w.intel} 秒`;
  }

  // 回城一條龍：只列現在有事可做的動作，留在行動頁幾下搞定日常
  function renderQuickStrip(v, w) {
    if (!v.loc || !v.loc.town) { qStrip.hidden = true; mine.qstrip = ''; return; }
    const pendN = Object.values(v.pend || {}).reduce((a, b) => a + b, 0);
    const junk = OI.junkInfo ? OI.junkInfo(['plain']) : { n: 0, v: 0 };
    const my = WH && WH.my;
    const storeN = my && my.store ? my.store.reduce((a, x) => a + x.q, 0) : 0;
    const hurt = my && my.expn && my.expn.hurt ? my.expn.hurt : [];
    const hurtV = hurt.reduce((a, n) => a + n.v, 0);
    const bReady = (WH && WH.bounties ? WH.bounties : []).filter((b) => !b.done && b.kind === 'mat' && b.have >= b.n);
    const potNeed = Math.max(0, Math.min((v.potCap || 30) - (v.potions || 0), Math.floor((v.money || 0) / Math.max(1, v.potCost || 100))));
    const meal = !w.meal && lastMeal && WH && WH.meals ? WH.meals.find((m) => m.k === lastMeal && m.ok && v.money >= m.cost) : null;
    const hiMats = (WH && WH.market ? WH.market : []).filter((r) => r.f && r.k >= 1.15 && r.have > 0);
    const hiVal = hiMats.reduce((a, r) => a + r.p * r.have, 0);
    const sig = [pendN, !!v.canLv, !!(v.tactic && v.tactic.lvHold), v.stoneN, v.bagV, !!(v.quest && v.quest.done), junk.n, junk.v, storeN, hurt.length, hurtV, bReady.map((b) => b.id), potNeed, meal && meal.k, hiMats.length, hiVal];
    own('qstrip', sig, () => {
      const btns = [];
      if (v.canLv && v.tactic && v.tactic.lvHold) btns.push(`<button class="btn small gold" data-a="lvup">★ 升級 Lv.${v.lv + 1}</button>`);
      else if (pendN > 0 || v.canLv) btns.push(`<button class="btn small gold" data-a="update">✦ 更新恩惠${pendN ? ` +${pendN}` : ''}</button>`);
      if (v.stoneN > 0) btns.push(`<button class="btn small" data-sell="stones">⚖ 換魔石 ₣${fmt(v.bagV)}</button>`);
      if (v.quest && v.quest.done) btns.push(`<button class="btn small gold" data-act="quest">🎁 領任務獎勵</button>`);
      for (const b of bReady.slice(0, 2)) btns.push(`<button class="btn small gold" data-wa="w_bclaim" data-wid="${b.id}">📜 交懸賞「${esc(b.goal)}」</button>`);
      if (storeN > 0) btns.push(`<button class="btn small" data-wa="w_store">📦 搬眷族倉庫（${storeN}）</button>`);
      if (hurt.length > 0) btns.push(`<button class="btn small" data-wa="w_heal">🩹 治傷兵 ${hurt.length}人 ₣${fmt(hurtV)}</button>`);
      if (junk.n > 0) btns.push(`<button class="btn small" data-act="junk" data-qs="plain">🗑 賣正品雜裝 ${junk.n}件 ₣${fmt(junk.v)}</button>`);
      if (potNeed > 0) btns.push(`<button class="btn small" data-buy="${potNeed}">⚗ 補藥 +${potNeed}（₣${fmt(potNeed * v.potCost)}）</button>`);
      if (meal) btns.push(`<button class="btn small" data-wa="w_meal" data-wk="${esc(meal.k)}">🍖 ${esc(meal.n)} ₣${fmt(meal.cost)}</button>`);
      if (hiMats.length > 0) btns.push(`<button class="btn small" data-tabgo="cmkt">📈 漲價素材 ${hiMats.length}種（₣${fmt(hiVal)}）›</button>`);
      qStrip.hidden = !btns.length;
      qStrip.innerHTML = btns.length ? `<div class="qstrip-h"><b class="small">回城快辦</b><span class="dim small">現在可做 ${btns.length} 項</span></div><div class="qstrip-b">${btns.join('')}</div>` : '';
    });
  }

  // 地面：城市的捷徑（怪物祭參戰、戰爭遊戲出陣、眷族、城市）
  function renderTownPanel(v, w) {
    renderQuickStrip(v, w);
    twn.hidden = !v.loc.town;
    if (twn.hidden) { twnHot.hidden = true; mine.town = ''; return; }
    const war = w.war && w.war.phase === 'fight', prep = w.war && w.war.phase === 'prep';
    own('town', [w.mlOn && [w.mlOn.st, w.mlOn.sign, w.mlOn.went, w.mlOn.left, w.mlOn.host, w.mlOn.live], !!w.meleeLive, !!w.acOn, w.nwOn && [w.nwOn.went, w.nwOn.left, w.nwOn.signed], w.war && w.war.signed, w.wb && w.wb.min, w.whOn && [w.whOn.left, w.whOn.me], w.god, w.philia && w.philia.on, w.xenos && w.xenos.raid && [w.xenos.raid.left, w.xenos.raid.did], w.raid && [w.raid.st, w.raid.kills, w.raid.left, (v.maxFloor || 0) >= 16], war, prep, w.meal, w.hipot, w.war && w.war.phase === 'ask' && hidden.war === w.war.id, w.war && [w.war.phase, w.war.went, JSON.stringify(w.war.score)]], () => {
      let h = '';
      if (w.raid && w.raid.st === 'on' && (v.maxFloor || 0) < 16) h += `<div class="wtile"><b class="dim">【里維拉遇襲】</b><span class="dim small">廣場上有人在說：B18 的冒險者城鎮被怪物圍了，中層的冒險者都趕下去守（剩約 ${mins(w.raid.left)}）。</span></div>`; // 還到不了中層：只是聽說
      else if (w.raid && w.raid.st === 'on') h += `<div class="wtile hot"><b class="red">【里維拉遇襲】擋下 ${w.raid.kills}/${w.raid.need} 隻</b><span class="dim small">怪物湧上了 B18。在 B16–18 打倒的怪都算守城（剩約 ${mins(w.raid.left)}）。</span></div>`;
      if (w.philia && w.philia.on) h += `<div class="wtile hot"><b class="gold">【怪物祭】怪物逃到東大街了！</b><span class="dim small">甘尼許眷族在街上吆喝，懸賞每一隻逃出來的怪物。</span><button class="btn" data-wa="w_philia">參戰</button></div>`;
      if (w.xenos && w.xenos.raid && !w.xenos.raid.did) h += `<div class="wtile hot"><b class="gold">【異端兒】東區倉庫在圍捕</b><span class="dim small">約 ${mins(w.xenos.raid.left)}・藏匿或圍捕，你選邊</span></div>`;
      else if (w.xenos && w.xenos.raid) h += `<div class="wtile"><b class="gold">【異端兒】東區的一夜</b><span class="dim small">你已選過邊・約 ${mins(w.xenos.raid.left)}</span></div>`;
      if (w.nwOn) h += `<div class="wtile hot"><b class="${w.nwOn.kind === 'war' ? 'red' : 'gold'}">${w.nwOn.kind === 'war' ? `【城外戰場】${esc(w.nwOn.n)}軍來了` : `【切磋大會】${esc(w.nwOn.n)}`}</b><span class="dim small">剩 ${mins(w.nwOn.left)}</span>${w.nwOn.went ? '<span class="dim small">你已經出陣過了</span>' : `<button class="btn danger-b" data-wa="w_nwgo">出陣</button><button class="btn" data-wa="w_nwsign">${w.nwOn.signed ? '取消報名' : '報名'}</button>`}</div>`;
      if (w.whOn) h += `<button class="wtile hot" data-tabgo="world"><b class="gold">【野外大討伐】進行中</b><span class="dim small">剩 ${mins(w.whOn.left)}・你的戰果 ${fmt(w.whOn.me)}</span></button>`;
      if (w.mlOn) { const M = w.mlOn;
        h += `<div class="wtile ${M.st === 'on' || (M.can && !M.went && M.st !== 'on' && !M.ready) ? 'hot' : ''}"><b class="red">【大亂戰】全城 ${M.n} 眷族・紅藍</b><span class="dim small">${M.st === 'on' ? `開打中・剩 ${mins(M.left)}${M.live || w.meleeLive ? '・現場交戰中' : ''}` : M.st === 'gather' ? `集合中・剩 ${mins(M.left)}・到了 ${M.readyN}/${M.signN} 人${M.ready ? '・你已報到' : ''}` : `${mins(M.left)}後集合`}・報名 ${M.allN != null ? M.allN : M.signN} 人${M.hi ? `・Lv.6×${M.hi}` : ''}${M.team ? `・${esc(M.team)}` : ''}${M.went ? `・${M.went === 'in' ? '你正在場上' : M.went === 'won' ? '你守住了那一路' : '你已經上過場了'}` : M.sign ? `・已報名${M.host ? `（${esc(M.host)}的客將）` : ''}` : ''}・贏方祝福石×5</span>${!M.went && M.can && M.st !== 'on' && !M.ready ? `<button class="btn ${M.sign ? '' : 'danger-b'}" data-wa="ml_sign">${M.sign ? '取消報名' : M.host ? `替${esc(M.host)}助陣` : '報名上場'}</button>` : ''}<button class="btn" data-mlfocus="1">${M.live || w.meleeLive ? '看現場' : '戰況'}</button></div>`; }
      if (w.acOn) h += `<button class="wtile" data-tabgo="world"><b class="gold">📜 學術交流祭</b><span class="dim small">公會前的廣場・答辯、魔法展示、研究協力</span></button>`;
      if (w.schOn) h += `<button class="wtile" data-tabgo="city" data-wsub="school"><b class="gold">⚓ ${w.schOn.fest ? '學區祭' : '學區停靠中'}</b><span class="dim small">${w.schOn.fest ? '港邊大街擠滿了人' : `還有 ${w.schOn.left} 天開船・接待學生、實習、上課`}</span></button>`;
      if (w.wb) h += `<div class="wtile"><b class="gold">✦ 世界的祝福${w.wb.m > 1 ? '（強）' : ''}</b><span class="dim small">現實時間還有 ${w.wb.min} 分</span></div>`;
      const sc = w.war && w.war.score, S = (x) => (x ? `${x.n}/5` : '—');
      if (war) h += `<div class="wtile hot"><b class="red">【戰爭遊戲】對 ${esc(w.war.aN)}</b><span class="dim small">${esc(w.war.rule)}・剩 <span class="wl"></span>${w.war.pvp && sc ? `・我方 ${S(sc.me)} 對方 ${S(sc.foe)}` : ''}</span>${w.war.went ? '<span class="dim small">你已經出陣過了</span>' : `<button class="btn danger-b" data-wa="w_wargo">出陣</button>${w.war.ace ? `<button class="btn" data-wa="w_warsend" data-ace="${esc(w.war.ace)}">派${esc(w.war.ace)}出戰</button>` : ''}<button class="btn" data-wa="w_warsign">${w.war.signed ? '取消報名' : '報名'}</button>`}</div>`;
      if (w.war && w.war.phase === 'wait') h += `<div class="wtile"><b class="red">【宣戰】對 ${esc(w.war.aN)}</b><span class="dim small">等待對方回應・<span class="wl"></span></span></div>`;
      if (prep) h += `<div class="wtile"><b class="red">【戰爭遊戲】對 ${esc(w.war.aN)}</b><span class="dim small">準備中・<span class="wl"></span>後開戰${w.war.signed ? '・已報名' : ''}</span><button class="btn" data-wa="w_warsign">${w.war.signed ? '取消報名' : '報名'}</button></div>`;
      if (w.war && w.war.phase === 'ask' && hidden.war === w.war.id) h += `<div class="wtile hot"><b class="red">【宣戰】${esc(w.war.god)}的戰爭遊戲</b><button class="btn" data-wa="unhide">回應</button></div>`;
      twnHot.innerHTML = h; twnHot.hidden = !h; h = '';
      h += `<button class="wtile" data-tabgo="fam"><b>⚑ ${w.godN ? esc(w.godN) + '的眷族' : '眷族'}</b><span class="dim small">本部・聲望・改宗</span></button>`;
      h += `<button class="wtile" data-tabgo="city" data-wsub="tavern"><b>☕ 醉鹿亭</b><span class="dim small">傳聞・請客・招募</span></button>`;
      h += `<button class="wtile" data-tabgo="city" data-wsub="bounty"><b>✎ 懸賞板</b><span class="dim small">公會的委託</span></button>`;
      h += `<button class="wtile" data-tabgo="cshop"><b>⚕ 街區店家</b><span class="dim small">${w.meal ? '已吃：' + esc(w.meal) : '料理・高等藥・魔劍'}${w.hipot ? `・高等藥 ${w.hipot}` : ''}</span></button>`;
      twn.innerHTML = h;
    });
    const l = twnHot.querySelector('.wl') || twn.querySelector('.wl'); if (l && w.war) l.textContent = mins(Math.ceil(w.war.left / 60));
  }

  // ---------------- 「眷族」分頁 ----------------
  OI.tab('fam', '眷族', (v, el) => {
    if (!WH) { el.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    OI.once('x_fam', [famSub, memSub, WH.ver, !!v.loc.town, v.money, v.lv, JSON.stringify(v.world && v.world.whim), v.world && v.world.whimPts, v.invN >= v.invMax, JSON.stringify(v.world && v.world.pexp), JSON.stringify(v.world && v.world.sos), JSON.stringify(v.px && v.px.ids), ((v.px && v.px.roster) || []).length, v.hq && v.hq.gotN, v.hq && v.hq.godSay && v.hq.godSay.at, v.hq && v.hq.others && v.hq.others.length], () => keepInputs(el, () => {
      // 畫不出來時不要整頁空白：留下錯誤（也回報伺服器），其他分頁照常
      let h; try { h = famHtml(v); } catch (e) { OI.uiErr('fam:' + famSub, e); h = `<div class="wtile"><b class="red">這一頁畫不出來</b><div class="dim small">${esc(String(e && e.message || e))}（${esc(((e && e.stack) || '').split('\n')[1] || '').trim().slice(0, 120)}）</div></div>`; }
      el.innerHTML = h; }));
  }, 'tactic');

  const JOB_ORDER = ['dun', 'gather', 'work', 'guard', 'train'];
  const JOB_ICON = { dun: '⚔', gather: '✿', work: '☕', guard: '⛨', train: '◎' };
  const ROLE_CLS = { front: 'rf', back: 'rb', heal: 'rh' };
  const pbar = (pct, cls = '') => `<span class="wpb ${cls}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`;
  // 玩家的遠征（Lv3 以後）
  function deadline(P, permit) {
    const days = (P?.days ?? 3) + (permit ? 1 : 0);
    return `期限 ${days} 個世界日（約現實 ${days * (P?.dayMinutes ?? 30)} 分鐘）。離線退到安全處後不耗補給，期限照走。`;
  }
  function cxBody(CX, town, ask) {
    if (CX.plan) { const J = CX.plan;
      return `<div class="small">${esc(J.why)}</div><div class="small">${J.start != null && J.start < J.to ? `從 <b>B${J.start}</b> 清到` : ''}目標 <b>B${J.to}</b>・後援 <b>${J.n}</b> 人${J.cap ? `（指揮上限 ${J.cap}` : ''}${J.cap && CX.famCap && J.cap < CX.famCap ? `／眷族 ${CX.famCap}` : ''}${J.cap ? '）' : ''}（治療 ${J.heal}）・補給 ${J.sup} 份${J.kit.length ? `・${J.kit.map(esc).join('、')}` : ''}・<b class="gold">₣${fmt(J.cost)}</b><span class="dim">（先從眷族資金付）</span></div>
        <div class="dim small">${deadline(OI.V?.world?.pexp, J.kit.includes('延長許可'))}</div><div class="row"><button class="btn small primary" data-wa="cx_go" ${dis(!town, '要在地面')}>照他的安排出發</button><button class="btn small" data-wa="cx_no">再想想</button></div>`; }
    const can = CX.call || (!CX.self && !CX.low);
    const rs = CX.reset ? `現實時間約 ${CX.reset >= 60 ? `${Math.round(CX.reset / 60)} 小時` : `${CX.reset} 分鐘`}後可再出發。` : '';
    const st = CX.call ? '' : `<div class="dim small">${CX.inv ? '這 24 小時內已經跟他去過了。' : CX.next ? `你上次說先不去，他大約 ${CX.next} 個世界日後再來問。` : '他大約每 24 小時會來問一次。'}${CX.low ? '' : CX.self ? '自己請他安排的那一次也還在冷卻。' : '也可以自己去請他安排一次。'}${CX.inv || CX.self ? rs : ''}</div>`;
    return `<div class="dim small">去哪、帶多少補給、什麼時候撤，他說了算。</div>${st}<div class="row">${can ? `<button class="btn small primary" data-wa="cx_ask" ${dis(!town, '要在地面')}>${ask}</button>` : ''}${CX.call ? '<button class="btn small" data-wa="cx_decline">這次不去</button>' : ''}</div>`;
  }
  function pexpHtml(v, town) {
    const P = v.world && v.world.pexp; if (!P) return '';
    let h = `<div class="cardh">遠征 <span class="dim small">${P.can ? (P.self && P.self < P.mf ? `遠征到過 B${P.mf}・自己到過 B${P.self}` : `到過最深 B${P.mf}`) : `Lv.${P.minLv} 以後才能帶隊`}</span></div>`;
    if (P.heldGear) h += `<div class="small gold">公會替你保管 ${P.heldGear} 件獎品；回地面空出裝備格後自動領回。</div>`;
    const CX = P.cx;
    if (P.on) {
      const o = P.on;
      if (CX && CX.on) h += `<div class="small gold">全隊跟著${esc(CX.on.n)}走：往下、磨練、圍攻樓層主、撤退，都聽他的。</div>`;
      h += `<div class="wbnt"><div class="wch"><b>目標 B${o.to}</b><span class="sp"></span><span class="dim small">期限剩約現實 ${o.left} 分鐘（離線照走）</span></div>
        <div class="row small"><span>補給 <b>${o.sup}</b>/${o.sup0}</span>${pbar(o.sup / o.sup0 * 100, 'o')}<span class="dim">${o.camp ? `・營地 B${o.camp}` : o.at ? `・最遠到 B${o.at}` : ''}</span></div>
        <div class="row">${o.camp ? `<button class="btn small primary" data-wa="w_pexpgo" ${dis(!town || o.sup < o.go, !town ? '要在地面' : '補給不夠')}>回營地（補給 −${o.go}）</button>` : ''}<button class="btn small" data-wa="w_pexpq" data-wk="${o.lead ? 1 : 0}" ${dis(!town, '要在地面')}>${o.lead ? '解散' : '退出'}</button></div>
        ${o.power ? `<div class="small gold">這支後援戰力：${o.power.n} 人・最高 Lv.${o.power.top}・精銳均 Lv.${o.power.avg}・治療 ${o.power.heal}・約 ${o.power.sq} 小隊</div>` : ''}
        ${o.corps && o.corps.length ? `<div class="small">後援隊 <b>${o.corps.filter((n) => n.st === '後援' || n.st === '前線').length}</b>/${o.corps.length} 人：<span class="dim">${o.corps.map((n) => `${esc(n.n)}（Lv.${n.lv}${n.st ? '・' + esc(n.st) : ''}）`).join('、')}</span></div>` : ''}
        ${o.kit && o.kit.length ? `<div class="dim small">帶著：${o.kit.map(esc).join('、')}${o.flare ? `（信號彈${esc(o.flare)}）` : ''}</div>` : ''}
        ${o.mem && o.mem.length > 1 ? `<div class="dim small">隊伍：${o.mem.map(esc).join('、')}${o.lead ? '' : `（隊長 ${esc(o.leadN)}）`}</div>` : ''}</div>`;
    } else if (!P.can) {
      if (CX && CX.cm) h += `<div class="wbnt wcx"><div class="wch"><b>跟著指揮官</b><span class="dim small">${esc(CX.cm)}</span>${CX.call ? '<span class="gold small">在問你要不要去</span>' : ''}</div>` + (CX.call ? cxBody(CX, town, '報名，跟他走') : `<div class="dim small">Lv.${CX.minLv} 以前不能自己帶隊。他大約每現實 24 小時會來問一次。</div>`) + '</div>';
    } else if (P.can) {
      if (CX && CX.cm) {
        h += `<div class="wbnt wcx"><div class="wch"><b>交給指揮官</b><span class="dim small">${esc(CX.cm)}</span>${CX.call ? '<span class="gold small">在問你要不要去</span>' : ''}</div>` + cxBody(CX, town, CX.call ? '跟他商量' : '請他安排一次') + '</div>';
      }
      if (!(CX && CX.cm)) {
      const px = v.px || {}, R = px.roster || [], ids = px.ids || [];
      const who = ids.map((id) => { const n = R.find((r) => r.id === id); return n ? `${n.n}（Lv.${n.lv}・${n.rn || ''}）` : ''; }).filter(Boolean);
      h += `<div class="row small"><span>隊員：${who.length ? `<b>${esc(who.join('、'))}</b>` : '<span class="warn-t">只有你一個人</span>'}</span><span class="sp"></span><button class="btn small" data-wa="w_party" ${dis(!town, '要在地面')}>身邊隊員（${ids.length}/${px.max || 3}）</button></div>
        ${P.corpsCap ? `<div class="row small"><span>後援隊</span><input id="wPxCorps" type="number" min="0" max="${Math.min(P.corpsCap, P.corpsFree)}" value="${P.corpsDef != null ? P.corpsDef : Math.min(P.corpsCap, P.corpsFree)}" class="winp" style="width:4em"><span class="dim">人（最多 ${P.corpsCap}，能下去 ${P.corpsFree}；預設帶滿，高手先排）</span></div>
        <div class="small gold" id="wPxCorpsTip">${esc((P.corpsPrev && P.corpsPrev.tip) || '')}</div>` : ''}
        ${WH && WH.my && WH.my.comp && WH.my.comp.needHeal ? '<div class="small gold">眷族沒有治療。</div>' : ''}
        ${P.themePexp ? '<div class="dim small">遠征日：補給單價九折。</div>' : ''}
        <div class="dim small">身邊隊員 ${px.max || 3} 位跟你一起打；後援隊搬補給（每人 +${P.corpsSup || 10} 補給上限）、${P.corpsCamp || 4} 人以上紮營，有人倒下就補上。人數／等級／治療越多，小隊越強（擋傷、補血、B19+ 分頭找路）。求救中的外族人也能跟。朋友遠征在下面加入。</div>`;
      const sug = P.corpsPrev && P.corpsPrev.depth ? Math.min(P.maxTo, Math.max(P.mf + 1, P.corpsPrev.depth)) : P.mf + 1;
      let opt = ''; for (let f = P.mf + 1; f <= P.maxTo; f++) opt += `<option value="${f}"${f === sug ? ' selected' : ''}>B${f}${f === sug ? '（依後援戰力）' : ''}</option>`;
      h += `<div class="dim small">帶著補給往下推。補給吃完就只能靠自己；回到地面會在最後到的樓層留營地，下次直接從那裡出發。</div>
        <div class="row"><span class="small">目標</span><select id="wPxTo">${opt}</select><span class="small">補給</span><input id="wPxSup" type="number" min="10" max="${P.supMax + (P.corpsCap || 0) * (P.corpsSup || 10)}" value="40" class="winp" style="width:5em"><span class="dim small">每份 ₣${fmt(P.supCost)}</span>
        </div>
        <div class="dim small">選配（價錢照目標樓層，越深越貴）：</div>
        ${(P.kit || []).map((K) => `<label class="row small wkit"><input type="checkbox" id="wPxK_${K.k}" data-kit="${K.k}"><b>${esc(K.n)}</b><span class="dim">${esc(K.d)}</span><span class="sp"></span><span class="gold" data-kitc="${K.k}"></span></label>`).join('')}
        <div id="wPxDeadline" class="dim small">${deadline(P, false)}</div>
        <div class="row small"><span>合計 <b class="gold" id="wPxTot"></b></span><span class="dim" id="wPxPay"></span><span class="sp"></span><button class="btn small primary" data-wa="w_pexp" ${dis(!town, '要在地面')}>出發</button></div>`;
      setTimeout(pxCalc, 0);
      }
      if (P.open && P.open.length) h += `<div class="dim small">朋友的遠征（共用補給和期限，離線也照走）：</div>` + P.open.map((e) => `<div class="row small"><span><b>${esc(e.n)}</b>・目標 B${e.to}・${e.n2} 人・補給 ${e.sup}${e.left != null ? `・剩約現實 ${e.left} 分鐘` : ''}</span><span class="sp"></span>
        <input id="wPxJ${esc(e.id)}" type="number" min="0" max="${P.supMax}" value="0" class="winp" style="width:4em" title="多帶幾份補給"><button class="btn small" data-wa="w_pexpj" data-wid="${esc(e.id)}" ${dis(!town || !e.ok, !town ? '要在地面' : '跟不上這支遠征，或人滿了')}>加入</button></div>`).join('');
    }
    if (P.rec && P.rec.length) h += `<div class="dim small">到達紀錄：${P.rec.map((r) => `B${r.f} ${esc(r.n)}${r.fam ? `（${esc(r.fam)}）` : ''}`).join('・')}</div>`;
    if (P.titles && P.titles.length) h += `<div class="dim small">你的稱號：${P.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}${P.pexpN ? `・抵達 ${P.pexpN} 次` : ''}</div>`;
    return h;
  }
  // 遠征選配的價錢：目標、補給、勾選一變就重算
  const kitCost = (base, to) => Math.round(base * (1 + (to || 1) / 15) / 1000) * 1000;
  function pxCalc() {
    const P = OI.V && OI.V.world && OI.V.world.pexp, tot = $('wPxTot'); if (!P || !tot) return;
    const to = +($('wPxTo') || {}).value || P.mf + 1, sup = +($('wPxSup') || {}).value || 0; let v = sup * P.supCost;
    for (const K of P.kit || []) { const c2 = kitCost(K.base, to), on = ($('wPxK_' + K.k) || {}).checked; const sp = document.querySelector(`[data-kitc="${K.k}"]`); if (sp) sp.textContent = `₣${fmt(c2)}`; if (on) v += c2; }
    tot.textContent = `₣${fmt(v)}`;
    $('wPxDeadline').textContent = deadline(P, $('wPxK_permit')?.checked);
    const f = Math.min(P.fund || 0, v), me = v - f, money = (OI.V && OI.V.money) || 0;
    $('wPxPay').innerHTML = `（眷族資金 ₣${fmt(f)}${me ? ` ＋ 你 ₣${fmt(me)}` : ''}${me > money ? ' <span class="red">不夠</span>' : ''}）`;
    const tip = $('wPxCorpsTip'), cn = +($('wPxCorps') || {}).value;
    if (tip && P.corpsTips) {
      const t = P.corpsTips[cn] || P.corpsTips[String(cn)];
      tip.textContent = (t && t.tip) || '';
    }
    return v;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'wPxSup' || e.target.id === 'wPxTo' || e.target.id === 'wPxCorps' || (e.target.dataset && e.target.dataset.kit)) pxCalc(); });
  document.addEventListener('change', (e) => { if (e.target.id === 'wPxTo' || e.target.id === 'wPxCorps' || (e.target.dataset && e.target.dataset.kit)) pxCalc(); });
  // 受困求救（12-08）
  function sosHtml(v) {
    const L = (v.world && v.world.sos) || [];
    if (!L.length) return '<div class="cardh">公會的求救單</div><div class="dim small pempty">現在沒有求救單。有人受困時，公會會貼在這裡。</div>';
    return `<div class="cardh">公會的求救單 <span class="dim small">${L.length} 張</span></div>` + L.map((s) => `<div class="row small"><span><b>${esc(s.n)}</b>（Lv.${s.lv}・${esc(s.fam)}）在 <b>B${s.f}</b> 受困</span><span class="sp"></span><span class="dim">${s.mine ? '自家人' : s.help ? '他們眷族的人願意跟你下去' : ''}・還撐得了約 ${s.h} 小時</span></div>`).join('')
      + '<div class="dim small">下到那一層狩獵，就有機會找到人。要帶人一起去，在「招募隊員」裡選。</div>';
  }
  // 神意（主神每週的要求）
  function whimHtml(v, town) {
    const w = v.world || {}, x = w.whim, S = WH.whimShop || {};
    if (!x && !w.whimPts) return '<div class="cardh">神意</div><div class="dim small pempty">本週神意還沒來。主神過幾天會再出新的要求；做完能換神意點。</div>';
    let h = `<div class="cardh">神意 <span class="dim small">神意點 ${w.whimPts || 0}</span></div>`;
    if (x) h += `<div class="wbnt ${x.done ? 'done' : ''}"><div class="wq">「${esc(x.line)}」</div>
      <div class="row small">${x.done ? `<span class="green">${esc(x.god)}很滿意。下週還會有新的要求。</span>` : `<span>${x.trip ? '這一趟 ' : x.mat ? '手上 ' : ''}<b>${x.prog}/${x.n}</b></span>${pbar(x.prog / x.n * 100, 'o')}<span class="dim">・這週還剩 ${x.left} 天</span>`}</div></div>`;
    if (w.whimCoop) h += '<div class="dim small">同眷族的人在附近——完成神意會多 1 點。</div>';
    h += `<div class="row">${Object.entries(S).map(([k, s]) => { const last = w.devLast || (OI.V && OI.V.devLast); const why = !town ? '要在地面' : k === 'gift' && v.invN >= v.invMax ? '請先空出一格裝備背包，不扣點' : k === 'redev' && !last && !(OI.V && OI.V.dev && OI.V.dev.length) ? '還沒有發展能力' : (w.whimPts || 0) < s.cost ? '神意點不夠' : ''; const lab = k === 'redev' && last ? `重選「${last}」` : s.n; return `<button class="btn small" data-wa="w_whim" data-wk="${k}" ${why ? dis(true, why) : `title="${esc(s.d)}"`}>${esc(lab)}（${s.cost} 點）</button>`; }).join('')}</div>`;
    if (w.whimT && w.whimT.length) h += `<div class="dim small">主神給的稱號：${w.whimT.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}</div>`;
    if (w.whimDT && w.whimDT.length) h += `<div class="dim small">神意累積：${w.whimDT.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}${w.whimN ? ` <span class="dim">（完成 ${w.whimN} 次）</span>` : ''}</div>`;
    return h;
  }
  // 眷族頁分成子分頁（分類清爽、免長距離滾動）
  const FSUBS = [['home', '總覽'], ['whim', '神意'], ['hall', '榮譽廳'], ['mem', '家人'], ['base', '本部'], ['fund', '資金'], ['exp', '遠征'], ['rep', '各眷族']];
  let famSub = (() => { try { return localStorage.getItem('oi_famsub') || 'home'; } catch (_) { return 'home'; } })();
  function famHtml(v) {
    const my = WH.my, town = !!v.loc.town;
    if (!my) return '<div class="warn">你還沒有主神。</div>' + repHtml(v, my, town);
    if (!FSUBS.some(([k]) => k === famSub)) famSub = 'home';
    const whimOn = v.world && v.world.whim && !v.world.whim.done;
    const badge = {
      whim: whimOn ? '●' : '',
      hall: v.hq && v.hq.gotN ? v.hq.gotN : '',
      exp: (v.world && v.world.sos && v.world.sos.length) || my.exp ? '●' : '',
      mem: (my.apps || []).length ? (my.apps || []).length : '',
    };
    const PX = v.world && v.world.pexp, CXc = PX && PX.cx && PX.cx.call && !PX.on ? PX.cx : null; // 指揮官在召集遠征
    const cxWho = CXc ? (CXc.cm ? CXc.cm.replace(/（.*$/, '') : '指揮官') : '';
    let h = `<div class="chips wsubs">${FSUBS.map(([k, n]) => `<button class="chip ${famSub === k ? 'on' : ''}${k === 'exp' && CXc ? ' tab-alert' : ''}" ${k === 'exp' && CXc ? `title="${esc(cxWho)}在問你要不要去遠征"` : ''} data-fsub="${k}">${n}${badge[k] ? `<sup class="gold">${badge[k]}</sup>` : ''}</button>`).join('')}</div>`;
    if (famSub === 'home') {
      if (CXc) h += `<button class="wtile hot" data-fsub="exp"><b class="red">【遠征】${esc(cxWho)}在問你要不要去遠征</b><span class="dim small">${town ? '去「遠征」商量，或回絕這次。' : '回到地面，到「遠征」查看。'}</span></button>`;
      { const Mc = WH.melee && WH.melee.cur; if (Mc && (Mc.in || Mc.host) && Mc.st !== 'done') h += `<button class="wtile hot" data-tabgo="world"><b class="red">【大亂戰】${Mc.in ? '眷族被神會點名了' : `可以替${esc(Mc.host)}助陣`}</b><span class="dim small">${Mc.st === 'on' ? '開打中' : Mc.st === 'gather' ? `集合中・剩 ${mins(Mc.left)}・到了 ${Mc.readyN}/${Mc.signN} 人` : `${mins(Mc.left)}後集合`}${Mc.ready ? '・你已報到' : Mc.sign ? (Mc.st === 'gather' ? '・快回地面報到' : '・已報名') : Mc.st === 'on' ? '' : '・到「世界」頁報名'}</span></button>`; }
      h += `<div class="wgod"><div class="wch"><span class="wgodn">${esc(my.god)}</span><span class="dim">${esc(my.dom)}之神</span><span class="sp"></span><span class="wrank big ${my.rank === 'SS' ? 'ss' : ''}">${my.rank}</span></div>
        <div class="wq">「${esc(my.line)}」</div><div class="dim small">${esc(my.pers)}</div>
        <div class="wperk"><b>【${esc(my.perk.n)}】</b>${esc(my.perk.d)}</div>
        ${v.hq && v.hq.godSay ? `<div class="god-say small"><b class="gold">🏠 客廳日常・${esc(v.hq.godSay.god)}：</b>${esc(v.hq.godSay.text)}</div>` : ''}</div>`;
      // 眷族概況
      const prev = my.prev || 0;
      const rpct = my.next ? Math.min(100, (my.pts - prev) / (my.next - prev) * 100) : 100;
      const today = my.today.dun + my.today.work;
      h += `<div class="cardh">${esc(my.n)}</div>
        <div class="wfsum">
          <div class="wst"><span class="dim small">眷族等級</span><b class="orange">${my.rank}</b><span class="small">${pbar(rpct, 'o')} ${fmt(my.pts)}${my.next ? `<span class="dim">/${fmt(my.next)}</span>` : ''}</span>${my.gate ? `<span class="dim small">${my.next && my.pts >= my.next ? '點數夠了，' : ''}公會還要看到：${esc(my.gate)}</span>` : ''}</div>
          <div class="wst"><span class="dim small">眷族資金</span><b class="gold">₣${fmt(my.fund)}</b><span class="dim small">${my.big ? '大眷族的帳由團長管' : `今天家人交來 ₣${fmt(today)}${my.upkeep && my.upkeep.tot ? `・維護 ₣${fmt(my.upkeep.tot)}／天` : ''}${my.upkeep && my.upkeep.due ? `・<span class="red">欠 ₣${fmt(my.upkeep.due)}</span>` : ''}`}</span></div>
          <div class="wst"><span class="dim small">家人</span><b>${my.npcs.length}${my.big ? '' : `<span class="dim">/${my.cap}</span>`}</b><span class="dim small">${my.pcs.length} 位冒險者${my.big ? '' : `・駐守 ${my.guards}`}</span></div>
          <div class="wst"><span class="dim small">本部</span><b>${my.big ? esc(my.loc) : esc(my.home[0].lvN)}</b><span class="dim small">${my.big ? '' : esc(my.loc)}</span></div>
        </div>
        ${my.comp ? `<div class="small">組成：前衛 <b>${my.comp.front}</b>・後排 <b>${my.comp.back}</b>・治療 <b class="${my.comp.heal ? '' : 'red'}">${my.comp.heal}</b>${my.comp.tip ? ` <span class="gold">· ${esc(my.comp.tip)}</span>` : ''}</div>` : ''}
        <div class="row"><input id="wDon" type="number" min="100" step="100" placeholder="金額" class="winp"><button class="btn small" data-wa="donate">捐給眷族資金</button><span class="dim small">${my.donCap ? `今天還能捐 ₣${fmt(my.donLeft)}／₣${fmt(my.donCap)}・眷族的錢，大家一起賺。` : '眷族的錢，大家一起出。'}</span></div>`;
      if (my.cmdr) { const C = my.cmdr; // W3 指揮官與成長紀錄
        h += `<div class="cardh">指揮官</div><div class="wcmd"><div class="wch"><b class="wfn" data-wnpc="${C.id}">${esc(C.n)}</b><span class="sp"></span><span class="dim small">指揮</span> <b class="wrank">${C.cmdR}</b> <b>${C.cmd}</b>${C.leadN ? `<span class="dim small">・遠征約能帶 ${C.leadN} 人</span>` : ''}</div>
          <div class="dim small">${C.led ? `帶過 ${C.led} 次隊` : '<span class="pempty">還沒帶過隊。眷族遠征或大亂戰上場後，這裡會留下指揮紀錄。</span>'} 指揮越高，交給指揮官安排時能帶的後援越多、目標估得越準。</div>${C.log.length >= 2 ? (() => { const vs = C.log.map((e) => e.v), lo = Math.min(...vs) - 1, hi = Math.max(...vs); return `<div class="wcspark" title="最近 ${vs.length} 次帶隊後的指揮">${vs.map((x) => `<i style="height:${Math.round(15 + 85 * (x - lo) / Math.max(1, hi - lo))}%"></i>`).join('')}<span class="small dim">${vs[0]} → <b>${vs[vs.length - 1]}</b></span></div>`; })() : ''}${C.log.length ? `<details class="gsec-sub"><summary class="dim small">最近 ${Math.min(6, C.log.length)} 次帶隊紀錄</summary><div class="wcmdlog small">${C.log.slice(-6).reverse().map((e) => `<div>第 ${e.d} 天・${esc(e.k)}<span class="${e.ok ? 'green' : 'red'}">${e.ok ? '成功' : '失利'}</span><span class="sp"></span>指揮 <b>${e.v}</b></div>`).join('')}</div></details>` : ''}</div>`;
      }
      if (my.lastMass) h += `<details class="gsec-sub"><summary class="small">⚔ 上一場大規模戰況重播</summary>${massHtml(my.lastMass)}</details>`;
      if (my.lastDuel && my.lastDuel.scene) { const Dl = my.lastDuel; h += `<details class="gsec-sub"><summary class="small">⚔ 上一場代表戰（第 ${Dl.day} 天・對 ${esc(Dl.aN)}）</summary>` + sceneHtml('dl' + Dl.id.replace(/\W/g, '_'), Dl.scene, { a: Dl.aN, b: Dl.bN }, 'b', '家人一個接一個上場：誰對上誰、誰打中了誰') + '</details>'; }
    } else if (famSub === 'whim') {
      h += whimHtml(v, town);
      if (v.world && v.world.xenos) {
        h += `<div class="cardh mt">異端兒動向</div><div class="small">${esc(v.world.xenos.tip)}${v.world.xenos.room ? `・${esc(v.world.xenos.room.who)}提過 B${v.world.xenos.room.f}「${esc(v.world.xenos.room.zn)}」` : ''}${v.world.xenos.quiet && v.world.xenos.quiet.length ? `・${v.world.xenos.quiet.map((f) => `B${f}`).join('、')}近來很安靜` : ''}${v.world.xenos.pend ? '・<b class="gold">有人在地面找你</b>' : ''}</div>`;
      }
    } else if (famSub === 'hall') {
      if (v.hq && v.hq.list) {
        const H = v.hq;
        h += `<div class="cardh">🏆 據點戰利品陳列牆 <span class="dim small">已收藏 ${H.gotN}/${H.total} 件</span></div>`;
        h += `<div class="trophy-wall">${H.list.map((tr) => `<div class="tr-tile${tr.got ? ' got' : ''}" title="${esc(tr.got ? `${tr.d}（由 ${tr.meta.by} 於第 ${tr.meta.day} 天帶回）` : `取得方式：${tr.src}`)}">
          <div class="tr-ic">${tr.got ? esc(tr.ic) : '？'}</div>
          <div class="tr-n">${tr.got ? esc(tr.n) : '未解鎖展示位'}</div>
          <div class="dim small tr-s">${tr.got ? esc(tr.meta.by) : esc(tr.src)}</div></div>`).join('')}</div>`;
        if (H.others && H.others.length) {
          h += `<details class="tr-visit"><summary class="dim small">🚪 串門子：參觀其他眷族的戰利品陳列室（${H.others.length} 個眷族）</summary><div class="tr-olist">`
            + H.others.map((o) => `<div class="small"><b>${esc(o.n)}</b>：${o.items.map((x) => `<span class="tr-chip" title="${esc(x.by)}帶回">${esc(x.ic)} ${esc(x.n)}</span>`).join(' ')}</div>`).join('')
            + '</div></details>';
        }
      }
      { const Ft = v.featTp || (OI.V && OI.V.featTp); if (Ft) {
        h += `<div class="cardh">✨ 殊勳銘刻 <span class="dim small">額外流派點 ${Ft.n}/${Ft.max}</span></div>`;
        h += `<div class="small">${(Ft.list || []).map((x) => x.got ? `<b class="gold">「${esc(x.title || x.n)}」</b>` : `<span class="dim">？ ${esc(x.tip)}</span>`).join('・')}</div>`;
        if (!Ft.n) h += '<div class="dim small pempty">偏後期的故事成就；拿齊最多 +5 流派點。手冊「殊勳銘刻」。</div>';
      } }
      if (WH.allT) h += `<div class="cardh">👑 稱號 <span class="dim small">${WH.allT.length}</span></div>` + (WH.allT.length ? `<div class="small">${WH.allT.map((x) => `<b class="gold">「${esc(x.t)}」</b><span class="dim">${esc(x.n)}</span>`).join('・')}</div>` : '<div class="dim small pempty">還沒有稱號。手冊「稱號」寫了各種拿法（遠征、護衛、黑角、失物招領等）。</div>');
      if (WH.titles && WH.titles.length) h += `<div class="cardh">📜 你的二つ名</div>` + WH.titles.map((t) => `<div class="small">Lv.${t.lv}：<b class="gold">『${esc(t.t)}』</b><span class="dim">（${esc(t.r)}）第 ${t.day} 天的神會</span></div>`).join('');
      else h += '<div class="cardh">📜 你的二つ名</div><div class="dim small pempty">還沒有。神會時升級的冒險者會拿到二つ名。</div>';
    } else if (famSub === 'mem') {
      if (!my.big) {
        const appN = (my.apps || []).length;
        h += `<div class="chips" style="margin-bottom:6px"><button class="chip ${memSub === 'list' ? 'on' : ''}" data-memsub="list">👥 現有家人<i>${my.npcs.length}/${my.cap}</i></button>
          <button class="chip ${memSub === 'rec' ? 'on' : ''}" data-memsub="rec">📣 招募與應徵${appN ? `<i class="gold">${appN}</i>` : ''}</button></div>`;
        h += memSub === 'rec' ? recruitHtml(my, v) : membersHtml(v, my, town);
      } else {
        h += membersHtml(v, my, town);
      }
    } else if (famSub === 'base') {
      h += `<div class="cardh">本部 ${my.big ? '<span class="dim small">（大眷族的本部早就蓋好了，你只能捐錢）</span>' : '<span class="dim small">本部越大，塞得下的設施就越多。</span>'}</div><div class="whome">`;
      if (!my.big && my.ms) {
        const nx = my.ms.find((m) => !m.ok), got = my.ms.filter((m) => m.ok);
        h += `<div class="small">設施總等級 <b class="gold">${my.homeT}</b><span class="dim">/${my.homeMax}</span>${got.length ? `・「<b class="gold">${esc(got[got.length - 1].n)}</b>」` : ''}</div>`;
        h += got.map((m) => `<div class="small green">✓ ${m.at}：${esc(m.n)}——${esc(m.d)}</div>`).join('');
        if (nx) h += `<div class="dim small">總等級 ${nx.at}：${esc(nx.n)}——${esc(nx.d)}</div>`;
      }
      for (const x of my.home) {
        const short = !x.can || x.cost == null ? 0 : Math.max(0, x.cost - my.fund);
        h += `<div class="whrow"><div><b>${esc(x.n)}</b> <span class="dim small">${esc(x.lvN)}</span><div class="small">${esc(x.d)}</div>${x.nd ? `<div class="dim small">下一級：<span class="green">${esc(x.nd)}</span></div>` : ''}${my.big ? '' : `<div class="dim small">維護費 ${x.up ? `<b class="orange">₣${fmt(x.up)}</b>／天` : '—'}${x.upN != null ? `・蓋到下一級變 ₣${fmt(x.upN)}／天` : ''}</div>`}</div>
          <div class="gact">${x.cost != null ? `<button class="btn small" data-wa="w_home" data-wk="${x.k}" ${dis(!x.can || my.fund < x.cost || my.big, my.big ? '大眷族的本部不用你蓋' : x.rk ? `公會要眷族升到 ${x.rk} 級才准蓋` : x.lock ? '要先擴建本部' : !x.can ? '已經是現在能蓋的最高級' : '眷族資金不夠')}>${x.lock ? '要先擴建本部' : x.rk ? `要 ${x.rk} 級眷族` : `擴建 ₣${fmt(x.cost)}`}</button>${short && !my.big && !x.lock && !x.rk ? `<div class="dim small">還差 ₣${fmt(short)}</div>` : ''}` : '<span class="dim small">最高級</span>'}</div></div>`;
      }
      h += '</div>';
    } else if (famSub === 'fund') {
      h += ledgerHtml(my, town);
    } else if (famSub === 'exp') {
      if (my.exp) h += `<div class="wtile hot"><b>【遠征】${esc(my.n)}明天出發，目標第 ${my.exp.target} 層</b>${my.exp.done ? '<span class="green small">已登記後援</span>' : `<button class="btn small" data-wa="w_exp" ${dis(!my.exp.ok || !town, !town ? '要在地面才能做' : '要 Lv.2 以上，身上有 10 瓶藥水')}>出 10 瓶藥水當後援</button>`}<span class="dim small">Lv.2 以上・回來分戰利品</span></div>`;
      const px = pexpHtml(v, town);
      h += px; // 公會的求救單搬到城市的懸賞板（使用者 12-08）
      if (!px && !my.exp) h += '<div class="dim small pempty">眷族最近沒有遠征的計畫。大眷族會自己募集；小眷族可在眷族頁看遠征／帶隊。</div>';
    } else if (famSub === 'rep') h += repHtml(v, my, town);
    return h;
  }
  function repHtml(v, my, town) {
    let h = '';
    h += `<div class="cardh">對各眷族的聲望 <span class="dim small">公會評價 ${Math.round(WH.guild)}</span></div><div class="wrep">`;
    // 自己的眷族最上面，其他照眷族等級（點數）由高到低
    const FRK = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    for (const f of [...WH.fams].sort((a, b) => (my && b.k === my.k) - (my && a.k === my.k) || FRK.indexOf(a.rank) - FRK.indexOf(b.rank) || b.pts - a.pts)) {
      const me = my && f.k === my.k;
      const act = me ? '<span class="green small">你的眷族</span>'
        : f.why == null ? `<button class="btn small" data-wa="w_convert" data-wk="${f.k}" ${town ? '' : NT}>改宗</button>`
        : f.trial && !f.passed && f.why === '要先通過入團考驗' ? `<button class="btn small danger-b" data-wa="w_trial" data-wk="${f.k}" ${town ? '' : NT}>入團考驗</button>`
        : `<span class="dim small">${esc(f.why)}</span>`;
      h += `<div class="wrrow ${me ? 'me' : ''}"><div class="wrn"><b>${esc(f.n)}</b> <span class="wrank ${f.rank === 'SS' ? 'ss' : ''}">${f.rank}</span>${f.rank === 'SS' ? ' <b class="gold small wtop">都市最強</b>' : ''}${f.homeN ? ` <span class="gold small">「${esc(f.homeN)}」</span>` : ''}<div class="dim small">${esc(f.god)}・${esc(f.dom)}・${esc(f.spec)}・${f.size} 人${f.exp === 'away' ? '・遠征中' : ''}</div>${f.pcs && f.pcs.length ? `<div class="small">${f.pcs.map((p) => `<b>${esc(p.n)}</b><span class="dim"> Lv.${p.lv}${p.on ? '・在線' : ''}</span>`).join('、')}</div>` : ''}</div>
        <div class="wrv">${bar(f.rep)}<span class="small ${f.rep < 0 ? 'red' : f.rep >= 30 ? 'green' : ''}">${f.rep} ${repTxt(f.rep)}</span>${f.rel <= -30 ? '<span class="red small">（主神交惡）</span>' : f.rel >= 30 ? '<span class="green small">（主神交好）</span>' : ''}</div>
        <div class="wra"><div class="dim small">條件：${esc(f.join)}</div>${act}</div>
        <details class="wdet" data-dk="fam:${esc(f.k)}"><summary class="dim small">加成與主神</summary><div class="small"><b>【${esc(f.perk.n)}】</b>${esc(f.perk.d)}</div><div class="dim small">${esc(f.pers)}</div><div class="dim small">本部：${esc(f.loc)}</div></details></div>`;
    }
    h += '</div><div class="dim small">人情和恩怨，這座城市都記得。</div>';
    return h;
  }
  // 家人：卡片＋工作切換（小型管理遊戲）
  function membersHtml(v, my, town) {
    let h = `<div class="cardh">家人 <span class="dim small">${my.npcs.length}${my.big ? '' : `/${my.cap}`} 人</span>${my.mng && my.npcs.length ? `<span class="sp"></span><button class="btn small" data-wa="w_jobauto" title="依個性和職責自動分配工作">交給${esc(my.god)}安排</button>` : ''}</div>`;
    if (my.comp) h += `<div class="small">組成：前衛 ${my.comp.front}・後排 ${my.comp.back}・治療 <b class="${my.comp.heal ? '' : 'red'}">${my.comp.heal}</b>${my.comp.tip ? ` <span class="gold">· ${esc(my.comp.tip)}</span>` : ''}</div>`;
    if (my.pcs.length > 1 || !my.npcs.length) h += `${my.npcs.length ? '<div class="dim small">冒險者</div>' : ''}<div class="wmem">${my.pcs.map((p) => `<div class="wnpc known"><b>${esc(p.n)}</b>${p.alias ? ` <span class="walias">『${esc(p.alias)}』</span>` : ''}<span class="dim small"> Lv.${p.lv}${p.me ? '（你）' : p.on ? '・在線' : ''}</span></div>`).join('')}</div>`;
    if (!my.npcs.length) {
      h += my.big
        ? '<div class="dim small pempty">現在沒有其他成員在本部。大眷族的人多半在地城或遠征；傍晚回本部比較容易碰到。</div>'
        : '<div class="dim small pempty">家裡還沒有其他人。點上方「招募與應徵」貼招募告示，或花「找人」請人去打聽。</div>';
      return h;
    }
    if (my.mng) {
      const cnt = {}; for (const n of my.npcs) cnt[n.job] = (cnt[n.job] || 0) + 1;
      h += `<div class="wjobsum small">${JOB_ORDER.map((k) => `<span class="wjs ${cnt[k] ? '' : 'dim'}" title="${esc(my.jobs[k].d)}">${JOB_ICON[k]} ${esc(my.jobs[k].n)} <b>${cnt[k] || 0}</b></span>`).join('')}
        <details class="wjhelp"><summary class="dim">工作說明</summary>${JOB_ORDER.map((k) => `<div><b>${JOB_ICON[k]} ${esc(my.jobs[k].n)}</b>：<span class="dim">${esc(my.jobs[k].d)}</span></div>`).join('')}
        <div class="dim">跟你組隊時工作會暫停。前衛當駐守比較能打；治療和溫柔、膽小的人適合採集。</div></details></div>`;
    }
    const order = { party: 0, dun: 1, work: 2, guard: 2, train: 2, tav: 3, town: 3, hurt: 4, exp: 5 };
    const L = [...my.npcs].sort((a, b) => (order[a.stK] ?? 3) - (order[b.stK] ?? 3) || b.lv - a.lv || b.pw - a.pw);
    h += '<div class="wfam">';
    for (const n of L) {
      const hurt = n.stK === 'hurt';
      h += `<div class="wfm ${hurt ? 'hurt' : ''} ${n.inp ? 'inp' : ''}">
        <div class="wch"><b class="wfn" data-wnpc="${n.id}">${esc(n.n)}</b><span class="wrole ${ROLE_CLS[n.role] || ''}">${esc(n.rn)}</span><span class="sp"></span>${OI.lvb(n.lv, n.tier || 0)}</div>
        ${n.alias ? `<div class="walias small">『${esc(n.alias)}』</div>` : ''}
        ${n.sig ? `<div class="small gold" title="${esc(n.sigD || '')}">個性技「${esc(n.sig)}」</div>` : ''}
        <div class="dim small">${n.race ? esc(n.race) + '・' : ''}${esc(n.wt)}・${esc(n.pers)}・<span class="${hurt ? 'red' : n.inp ? 'cyan' : n.trap ? 'orange' : ''}">${esc(n.st)}</span></div>
        <div class="small wfst" title="力/耐/靈/敏/魔 ${n.st6.str}/${n.st6.end}/${n.st6.dex}/${n.st6.agi}/${n.st6.mag}">能力 Σ${fmt(n.pw)} <span class="dim">指揮</span> ${n.cmdR || ''}${n.cmd != null ? `<span class="dim">${n.cmd}</span>` : ''}${my.cmdr && my.cmdr.id === n.id ? ' <span class="gold">★指揮官</span>' : ''} ${n.nlv != null ? `<span class="dim">偉業</span>${pbar(n.nlv, 'g')}${n.nlv >= 90 ? ' <span class="gold small" title="酒館裡大概很快會有人提起這名字">快升級了</span>' : ''}` : ''}</div>
        ${my.mng ? `<div class="wjobs">${JOB_ORDER.map((k) => `<button class="wjb ${n.job === k ? 'on' : ''}" data-wa="w_job" data-wid="${n.id}" data-wk="${k}" ${k === 'train' && !my.training ? 'disabled title="要先蓋訓練場"' : `title="${esc(my.jobs[k].d)}"`}>${esc(my.jobs[k].n)}</button>`).join('')}</div>` : ''}
        <div class="small wfp">${n.inp ? '<span class="cyan">正跟你同行</span>' : n.pwhy ? `<span class="dim">組隊：${esc(n.pwhy)}</span>` : '<span class="green">可以組隊</span>'}${my.mng && town && !n.inp ? `<span class="sp"></span><button class="wlink" data-wa="w_dismiss" data-wid="${n.id}" data-wk="${esc(n.n)}">送走</button>` : ''}</div>
      </div>`;
    }
    return h + '</div>';
  }
  function recruitHtml(my, v) {
    const full = my.npcs.length >= my.cap;
    let h = `<div class="cardh">招募 <span class="dim small">在公會貼張告示，過不久就會有人上門。</span></div>`;
    h += `<div class="row">${my.rec ? `<span class="small">告示已經貼出去了（${esc(my.rec.by)}），大約 <b>${mins(my.rec.left)}</b>後會有人來。</span>`
      : `<button class="btn small" data-wa="w_recruit" data-wk="${my.recCost}" ${dis(full || my.fund + v.money < my.recCost, full ? '本部住不下了' : '眷族資金加你的錢都不夠')}>貼招募告示 ₣${fmt(my.recCost)}</button><span class="dim small">${full ? '本部住不下了：擴建本部或客房' : '先從眷族資金扣，不夠的自己出'}</span>`}</div>`;
    if (my.scout) {
      const full2 = my.npcs.length + my.apps.length >= my.cap;
      h += `<div class="cardh">找人 <span class="dim small">花錢請人去打聽正在找眷族的冒險者，當場就知道找到誰。${my.comp && my.comp.needHeal ? '<span class="gold">缺治療——先找治療。</span>' : ''}</span></div><div class="wscout">`;
      for (const t of my.scout) {
        const odds = Object.entries(t.w).map(([l, w]) => `Lv.${l} ${w}%`).join('・');
        h += `<div class="grow"><div><b>${esc(t.n)}</b> <span class="small">₣${fmt(t.cost)}</span><div class="dim small">${esc(t.d)}</div><div class="dim small">${odds}${t.pity ? `・再 ${t.pity} 次內必有 Lv.4 以上` : ''}</div></div>
          <div class="gact"><button class="btn small" data-wa="w_scout" data-wk="${t.k}" data-wc="${t.cost}" data-wn="${esc(t.n)}" ${dis(full2 || my.fund + v.money < t.cost, full2 ? '本部住不下了（應徵的人也算）' : '眷族資金加你的錢都不夠')}>找一次</button><button class="btn small" data-wa="w_scout10" data-wk="${t.k}" data-wc="${t.cost}" data-wn="${esc(t.n)}" ${dis(full2 || my.fund + v.money < t.cost, full2 ? '本部住不下了（應徵的人也算）' : '眷族資金加你的錢都不夠')}>找10次</button></div></div>`;
      }
      h += '</div>';
    }
    if (my.apps.length) {
      h += `<div class="row"><button class="btn small" data-wa="w_reject_all" data-wk="${my.apps.length}">一次婉拒</button><span class="dim small">把現在 ${my.apps.length} 位應徵者全部打發走</span></div><div class="wfam">`;
      for (const a of my.apps) h += `<div class="wfm app${a.lv >= 3 ? ' hi' : ''}"><div class="wch">${a.scout ? `<span class="gold">${'★'.repeat(a.lv)}</span> ` : ''}${a.sch ? `<span class="gold small">［學區・${esc(a.sch)}］</span> ` : ''}${a.alias ? `<span class="gold">「${esc(a.alias)}」</span>` : ''}<b>${esc(a.n)}</b><span class="wrole ${ROLE_CLS[a.role] || ''}">${esc(a.rn)}</span><span class="sp"></span><span class="small">Lv.<b>${a.lv}</b></span></div>
        <div class="dim small">${esc(a.wt)}・${esc(a.pers)}・能力 Σ${fmt(a.pw)}</div><div class="wq">「${esc(a.intro)}」</div><div class="dim small">${esc(a.style)}</div>
        <div class="row"><button class="btn small" data-wa="w_hire" data-wid="${a.id}" ${dis(full, '本部住不下了：擴建本部或客房')}>收下</button><button class="btn small" data-wa="w_reject" data-wid="${a.id}">婉拒</button><span class="dim small">剩 ${mins(a.left)}</span></div></div>`;
      h += '</div>';
    } else if (!my.rec) {
      h += '<div class="dim small pempty">現在沒有人在應徵。貼告示等半天，或用上面的「找人」當場請人來。</div>';
    }
    return h;
  }
  function ledgerHtml(my, town) {
    let h = '';
    // V2 開銷：設施維護費、公會週稅
    if (my.upkeep) {
      const U = my.upkeep, T = my.tax;
      h += `<div class="cardh">開銷 <span class="dim small">都從眷族資金付</span></div><div class="wledger">`;
      h += `<div class="wlrow now"><span>設施維護費</span><span class="sp"></span><b class="orange">₣${fmt(U.tot)}</b><span class="dim">／每個世界日</span></div>`;
      h += U.list.length ? U.list.map((x) => `<div class="wlrow small"><span class="dim">${esc(x.n)} Lv.${x.lv}</span><span class="sp"></span><span>₣${fmt(x.v)}</span></div>`).join('') : '<div class="dim small pempty">還沒蓋任何設施。上面可捐建訓練場、廚房、倉庫等；蓋好會改日常。</div>';
      if (U.due) h += `<div class="wlrow red"><span>欠著的維護費</span><span class="sp"></span><b>₣${fmt(U.due)}</b><span class="small">（藥房、鍛冶場的配給停了；資金夠了，下一個世界日會先補上）</span></div>`;
      if (U.last) h += `<div class="wlrow small dim"><span>第 ${U.last.d} 天</span><span class="sp"></span><span>實際付了 ₣${fmt(U.last.paid)}</span></div>`;
      if (T) {
        h += `<div class="wlrow now"><span>公會週稅</span><span class="sp"></span><b class="orange">${T.r ? `資金的 ${Math.round(T.r * 1000) / 10}%` : '免稅'}</b>${T.half ? '<span class="green small">（名門減半）</span>' : ''}</div>`;
        h += `<div class="wlrow small"><span class="dim">下次：第 ${T.next} 天（${T.inD} 天後）</span><span class="sp"></span><span>照現在的資金約 ₣${fmt(T.est)}</span></div>`;
        if (T.last) h += `<div class="wlrow small dim"><span>第 ${T.last.d} 天</span><span class="sp"></span><span>收了 ₣${fmt(T.last.v)}</span></div>`;
      }
      h += '</div>';
    }
    // V4 其他開銷：治療院、宴會（自己決定要不要花）
    if (my.expn) {
      const X = my.expn, tot = X.hurt.reduce((a, n) => a + n.v, 0);
      h += `<div class="cardh">其他開銷 <span class="dim small">先從眷族資金付，不夠再從你身上</span></div>`;
      h += `<div class="grow"><div><b>宴會</b> <span class="dim small">在醉鹿亭包下整層樓，全家對你的好感 +${X.feastAff}。每 7 天一次。</span></div><div class="gact"><button class="btn small" data-wa="w_feast" ${dis(!town || X.feastIn > 0 || !my.npcs.length, !town ? '要在地面' : !my.npcs.length ? '家裡還沒有人' : `${X.feastIn} 天後才能再辦`)}>辦宴會 ₣${fmt(X.feast)}</button></div></div>`;
      h += `<div class="grow"><div><b>治療院</b> <span class="dim small">把受傷的家人送去迪安凱特的治療院，馬上康復。價錢看等級和還要躺多久。</span>${X.hurt.length ? X.hurt.map((n) => `<div class="row small"><span>${esc(n.n)}（Lv.${n.lv}・還要躺 ${n.rest} 小時）</span><span class="sp"></span><button class="btn small" data-wa="w_heal" data-wid="${esc(n.id)}" ${dis(!town, '要在地面')}>₣${fmt(n.v)}</button></div>`).join('') : '<div class="dim small pempty">現在沒有人受傷。家人在地城倒下或遠征帶傷回來時，會出現在這裡。</div>'}</div>${X.hurt.length > 1 ? `<div class="gact"><button class="btn small" data-wa="w_heal" ${dis(!town, '要在地面')}>全部 ₣${fmt(tot)}</button></div>` : ''}</div>`;
      if (X.spent.length) h += `<div class="dim small">最近：${X.spent.map((e) => `第 ${e.d} 天 ${esc(e.k)} ₣${fmt(e.v)}`).join('・')}</div>`;
    }
    if (!my.big && (my.ledger.length || my.npcs.length)) {
      h += `<div class="cardh">家計簿 <span class="dim small">每個世界日結算一次</span></div><div class="wledger">`;
      h += `<div class="wlrow now"><span class="dim">今天</span><span>狩獵 <b class="gold">₣${fmt(my.today.dun)}</b></span><span>打工 <b class="gold">₣${fmt(my.today.work)}</b></span><span>素材 <b>${my.today.mats}</b></span></div>`;
      for (const e of my.ledger.slice(0, 5)) {
        h += `<div class="wlrow"><span class="dim">第 ${e.d} 天</span><span>狩獵 ₣${fmt(e.dun)}</span><span>打工 ₣${fmt(e.work)}</span><span>素材 ${e.mats}${e.full ? '<span class="red">（倉庫滿了）</span>' : ''}</span><span class="dim">點數 +${e.pts}</span>`
          + (e.lv.length ? `<span class="green">${esc(e.lv.join('、'))}</span>` : '') + (e.hurt.length ? `<span class="red">受傷：${esc(e.hurt.join('、'))}</span>` : '')
          + (e.harass ? `<span class="${e.harass.ok ? 'green' : 'red'} wlh">${e.harass.ok ? '⛨' : '⚠'} ${esc(e.harass.s)}</span>` : '') + '</div>';
      }
      h += '</div>';
    }
    const tot = my.store.reduce((a, x) => a + x.q, 0);
    h += `<div class="cardh">眷族倉庫 <span class="dim small">${tot}/${my.storeCap}・家人帶回來的素材</span>${tot ? `<span class="sp"></span><button class="btn small" data-wa="w_store" ${town ? '' : NT}>全部搬回去</button>` : ''}</div>`;
    h += tot ? `<div class="wstore small">${my.store.map((x) => `<span>${esc(x.m)} ×${x.q}</span>`).join('')}</div><div class="dim small">家人帶回來的東西堆在本部。${town ? '' : '（人在地下城，搬不了）'}</div>`
      : '<div class="dim small pempty">倉庫是空的。家人狩獵／打工帶回來的素材會堆在這裡；回到地面後可全部搬回自己的倉庫。</div>';
    return h;
  }

  // ---------------- 「歐拉麗：世界動態／城市導覽」與「商業：街區店家／素材行情」----------------
  const SUBS = [['cal', '日曆'], ['news', '新聞'], ['bounty', '懸賞'], ['roster', '名冊'], ['tavern', '酒館'], ['war', '戰爭遊戲'], ['rv', '里維拉'], ['b50', '深層營地'], ['school', '學區']];
  OI.tab('world', '歐拉麗', (v, el) => {
    if (!WH) { el.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    OI.once('x_world', [WH.ver, worldSub, !!v.loc.town], () => keepInputs(el, () => { el.innerHTML = cityHtml(v, 'world'); }));
  }, 'tactic');
  OI.tab('city', '城市', (v, el) => {
    if (!WH) { el.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    if (citySub === 'shop' || citySub === 'market') citySub = 'cal';
    const extra = citySub === 'rv' || citySub === 'b50' ? [v.money, v.loc.f, v.loc.zone, v.stoneN, v.bagV, v.mats] : citySub === 'tavern' ? [v.money, v.potions] : citySub === 'bounty' ? [bountySub, v.mats] : citySub === 'roster' ? [rosterQ, rosterFam, rosterPage] : [];
    OI.once('x_city', [WH.ver, citySub, rosterF, newsF, selNpc, !!v.loc.town, extra], () => keepInputs(el, () => {
      el.innerHTML = `<div class="chips wsubs">${SUBS.map(([k, n]) => `<button class="chip ${citySub === k ? 'on' : ''}" data-wsub="${k}">${n}${k === 'news' && WH.inbox.length ? `<sup class="gold">${WH.inbox.length}</sup>` : ''}${k === 'war' && WH.wars.some((w) => w.phase !== 'done') ? '<sup class="red">●</sup>' : ''}</button>`).join('')}</div>` + cityHtml(v);
    }));
  }, 'tactic');
  OI.tab('cshop', '街區店家', (v, el) => {
    if (!WH) { el.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    OI.once('x_cshop', [WH.ver, cshopSub, !!v.loc.town, v.money, v.potions], () => keepInputs(el, () => { el.innerHTML = cityHtml(v, 'shop'); }));
  }, 'tactic');
  OI.tab('cmkt', '素材行情', (v, el) => {
    if (!WH) { el.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    OI.once('x_cmkt', [WH.ver, !!v.loc.town, v.mats, mktHave], () => keepInputs(el, () => { el.innerHTML = cityHtml(v, 'market'); }));
  }, 'tactic');
  OI.getRoster = () => (WH && WH.roster) || [];
  OI.goWorld = (kind, target) => {
    if (kind === 'fam') {
      if (target) { famSub = target; try { localStorage.setItem('oi_famsub', famSub); } catch (_) {} }
      const b = document.querySelector('#tabs [data-tab=fam]'); if (b) b.click();
      return;
    }
    if (kind === 'city') {
      if (target === 'shop') { const b = document.querySelector('#tabs [data-tab=cshop]'); if (b) b.click(); return; }
      if (target === 'market') { const b = document.querySelector('#tabs [data-tab=cmkt]'); if (b) b.click(); return; }
      if (target) { citySub = target; try { localStorage.setItem('oi_citysub', citySub); } catch (_) {} }
      const b = document.querySelector('#tabs [data-tab=city]'); if (b) b.click();
      return;
    }
    if (kind === 'npc' && target) {
      citySub = 'roster'; rosterF = 'known'; rosterQ = ''; rosterFam = 'all'; rosterPage = 0; selNpc = target;
      try { localStorage.setItem('oi_citysub', 'roster'); } catch (_) {}
      const b = document.querySelector('#tabs [data-tab=city]'); if (b) b.click();
    }
  };

  // U4 學術交流祭（academy.js）
  // Y5 大亂戰
  // 收合的戰況：畫面重畫時記得開著的那幾個（各場的 id）
  const BSOPEN = new Set();
  document.addEventListener('toggle', (e) => { const k = e.target.dataset && e.target.dataset.bsopen; if (!k) return; if (e.target.open) { BSOPEN.add(k); requestAnimationFrame(() => { for (const id of Object.keys(SCN)) sceneArrows(id); }); } else BSOPEN.delete(k); }, true);
  function meleeHtml(Ml, town) {
    if (!Ml) return '';
    let h = '<div class="cardh">大亂戰 <span class="dim small">全城眷族・報名制・紅藍陣營・贏方祝福石 ×5</span></div>';
    if (!Ml.cur && !Ml.last && Ml.next == null) {
      h += '<div class="dim small pempty">還沒辦過大亂戰。神會隔一陣子會點名眷族上場；預告出現後，到「世界」頁報名。</div>';
      return h;
    }
    const C = Ml.cur;
    if (C) {
      h += `<div class="small">${C.st === 'ann' ? `<b>預告中</b>・約 ${mins(C.left)} 後開始集合` : C.st === 'gather' ? `<b class="warn-t">集合中</b>・約 ${mins(C.left)} 內要回到地面報到・到了 ${C.readyN}/${C.signN} 人（人到齊就出發）` : `<b class="warn-t">開打中</b>・約 ${mins(C.left)} 後整場打完`}${C.team ? `・你在 <b>${esc(C.team)}</b>` : ''}</div>`;
      h += `<div class="small">已報名 <b>${C.allN != null ? C.allN : C.signN}</b> 人${C.npcN != null ? `（家人代表 ${C.npcN}＋冒險者 ${C.signN}）` : ''}${C.hi ? `・其中 Lv.6 以上 <b class="gold">${C.hi}</b> 人` : ''}・${C.fams.length} 個眷族</div>`;
      if (C.red && C.blue) h += `<div class="small"><span class="red">紅方</span> ${C.red.map(esc).join('、')}　<span class="gold">藍方</span> ${C.blue.map(esc).join('、')}</div>`;
      h += C.fams.map((f) => `<div class="row small"><b class="${f.me ? 'gold' : ''}">${esc(f.n)}</b>${f.team ? `<span class="dim small">・${esc(f.team)}</span>` : ''}<span class="sp"></span><span class="dim">${f.cnt ? `報名 ${f.cnt} 人${f.pool && f.pool > f.cnt ? `／池 ${f.pool}` : ''}・平均 Lv.${f.avg}・最高 Lv.${f.top}${f.hi ? `・Lv.6×${f.hi}` : ''}` : '還沒有人報名'}</span></div>`).join('');
      if (C.live) h += `<div class="small gold">現場交戰中：行動頁上方可看三路小隊血條與交手。</div>`;
      if (C.me) h += `<div class="small">${C.me.st === 'in' ? `你正在${esc(C.me.lane)}奮戰${C.me.team ? `（${esc(C.me.team)}）` : ''}。` : C.me.st === 'won' ? `你守住了${esc(C.me.lane)}（打倒 ${C.me.beat} 人），留在陣裡看收束。` : `你在${esc(C.me.lane)}打倒 ${C.me.beat} 人後倒下了。`}</div>`;
      else if (C.st === 'on') h += '<div class="dim small">隊伍已經出發了，這一場趕不上了。</div>';
      else if (C.ready) h += `<div class="small green">你已經在古戰場外的集合地點了。人到齊（或集合時間到）就由指揮官帶隊出發。</div>`;
      else if (C.in || C.host) h += `<div class="row"><button class="btn ${C.sign ? '' : 'danger-b'}" data-wa="ml_sign">${C.sign ? '取消報名' : C.in ? '報名上場' : `以客將身分助陣（${esc(C.host)}）`}</button><span class="dim small">${C.sign ? `${C.host ? `以客將身分站在${esc(C.host)}那邊。` : ''}${C.st === 'gather' ? '<b class="red">集合中：回到地面就算報到。</b>' : '集合時間內回到地面報到，人到齊了由指揮官帶隊出發。'}` : C.in ? '只有報名的人會上場。贏方各得祝福石 5 顆。' : '你的眷族不在名單上，但跟你有交情的眷族願意讓你一起上場。'}</span></div>`;
      else h += '<div class="dim small pempty">你的眷族這次不在名單上，參戰的眷族裡也沒有跟你有交情的。平時多幫忙別家（護衛、救援、遺品），下次也許能以客將身分上場。</div>';
      if (C.ppl.length) h += `<div class="dim small">上過場的冒險者：${C.ppl.map((p) => `${esc(p.n)}${p.team ? '・' + esc(p.team) : ''}（${p.beat}）`).join('、')}</div>`;
    } else if (Ml.next != null) h += `<div class="dim small">下一場大約 ${Ml.next} 天後。</div>`;
    if (Ml.last && Ml.last.scene) h += `<details class="mt" ${BSOPEN.has('ml') ? 'open' : ''} data-bsopen="ml"><summary class="small">觀看上一場的戰況</summary>${sceneHtml('ml' + Ml.last.id, Ml.last.scene, Ml.last.names, Ml.last.mine, '')}</details>`;
    if (Ml.last) h += `<div class="small mt">上一場（第 ${Ml.last.day} 天）${Ml.last.winTeam ? `・<b>${esc(Ml.last.winTeam)}勝</b>` : ''}：${Ml.last.rank.map((r) => `<span class="${r.me ? 'gold' : ''}">${esc(r.n)}${r.team ? `<span class="dim">（${esc(r.team)}）</span>` : ''}</span>`).join('　')}${Ml.last.mvp ? `<span class="dim">・最亮眼：${esc(Ml.last.mvp)}</span>` : ''}</div>`;
    return h;
  }
  function acadHtml(Ac, town) {
    const dm = (WH.cal && WH.cal.dayMin) || 30;
    if (Ac.st !== 'on') {
      let h = `<div class="dim small mt">${esc(Ac.n)}的學術交流祭：${Ac.st === 'ann' ? `<span class="gold">明天開始</span>` : `下一次約 ${mins(Ac.in * dm)}後`}</div>`;
      if (Ac.hist) h += `<div class="dim small">上一次（第 ${Ac.hist.d} 天）：${Ac.hist.top.map((x, i) => `${i + 1}. ${esc(x.n)} ${x.v}`).join('　')}</div>`;
      return h;
    }
    const M = Ac.me || {};
    let h = `<div class="wnat wacad"><div class="cardh">${esc(Ac.n)}的學術交流祭 <span class="dim small">進行中・剩 ${mins(Ac.left * dm)}</span></div>`;
    h += `<div class="dim small">公會前的廣場搭滿了帳篷。三個攤位各去一次；比的是知識和魔法。</div>`;
    // 學術答辯
    h += `<div class="small mt"><b>學術答辯</b>　<span class="dim">二十題，答對一題 5 分</span></div>`;
    if (!M.q) h += `<div class="row"><button class="btn small" data-wa="ac_open" ${dis(!town, '要在地面')}>走進答辯的帳篷</button></div>`;
    else h += M.q.map((Q, i) => `<div class="wacq"><div class="small">${i + 1}. ${esc(Q.q)}</div>${Q.ans
      ? `<div class="small"><span class="${Q.ans.ok ? 'green' : 'red'}">${Q.ans.ok ? '✓' : '✗'} ${esc(Q.opts[Q.ans.pick])}</span>${Q.ans.ok ? '' : `<span class="dim">（正解：${esc(Q.opts[Q.ans.a])}）</span>`}</div><div class="dim small">${esc(Q.ans.note)}</div>`
      : `<div class="row">${Q.opts.map((o, j) => `<button class="btn small" data-wa="ac_quiz" data-wid="${i}" data-wk="${j}" ${dis(!town, '要在地面')}>${esc(o)}</button>`).join('')}</div>`}</div>`).join('');
    // 魔法展示
    h += `<div class="small mt"><b>魔法展示</b>　<span class="dim">會的魔法、熟練、魔攻，最多 100 分</span></div>`;
    h += M.demo ? `<div class="small">展示 <b>${M.demo.v}</b> 分<span class="dim">（${M.demo.n} 個魔法・魔攻 ${M.demo.matk}）</span></div>` : `<div class="row"><button class="btn small" data-wa="ac_demo" ${dis(!town, '要在地面')}>上台展示</button></div>`;
    // 研究協力
    h += `<div class="small mt"><b>研究協力</b>　<span class="dim">不同種類的素材各捐一個，一種 10 分（最多 10 種）</span></div>`;
    h += M.res ? `<div class="small">研究 <b>${M.res.v}</b> 分<span class="dim">（${M.res.L.map(esc).join('、')}）</span></div>` : `<div class="row"><button class="btn small" data-wa="ac_res" data-wk="${Ac.mats || 0}" ${dis(!town || !Ac.mats, !town ? '要在地面' : '倉庫沒有素材')}>捐研究素材（${Math.min(10, Ac.mats || 0)} 種）</button></div>`;
    h += `<div class="small mt">你的總分 <b class="gold">${M.tot || 0}</b>　<span class="dim">${Ac.prize.map((x) => `${x.n} 分以上：${esc(x.b)}`).join('・')}・第一名：${esc(Ac.top)}</span></div>`;
    if (Ac.rank && Ac.rank.length) h += '<div class="small mt">目前的排名</div>' + Ac.rank.map((x, i) => `<div class="row small"><span class="wrkp">${i + 1}</span><b class="${x.me ? 'gold' : ''}">${esc(x.n)}</b><span class="sp"></span><span>${x.v}</span></div>`).join('');
    if (Ac.titles && Ac.titles.length) h += `<div class="dim small mt">稱號：${Ac.titles.map(esc).join('、')}</div>`;
    return h + '</div>';
  }
  function cityHtml(v, sub = citySub) {
    const town = !!v.loc.town, C = WH.cal;
    switch (sub) {
      case 'cal': {
        let h = `<div class="wcal"><div class="wday">第 ${C.day} 天<span class="dim">・${esc(C.part)} ${String(C.h).padStart(2, '0')}時</span>${C.theme ? `<span class="gold small">・今天偏${esc(C.theme.n)}${C.theme.tip ? `（${esc(C.theme.tip)}）` : ''}</span>` : ''}</div></div>`;
        h += `<div class="kv"><span>神會</span><span>第 ${C.den} 天中午（約 ${mins(C.denIn)}後）・升級的冒險者會拿到二つ名</span>
          <span>怪物祭</span><span>第 ${C.philia} 天（約 ${mins(C.philiaIn)}後）・甘尼許眷族主辦，中午怪物會逃到街上</span>`;
        for (const e of C.exps) h += `<span>${esc(e.n)}</span><span>${e.st === 'idle' ? `下次遠征：第 ${e.at} 天左右${e.last ? `（上次抵達第 ${e.last.reached} 層）` : ''}` : e.st === 'gather' ? `募集後援中・明天出發（目標第 ${e.target} 層）` : `遠征中（${e.n2} 人，目標第 ${e.target} 層，第 ${e.at} 天左右回來）`}${e.sup ? ' <span class="green">你有出補給</span>' : ''}</span>`;
        { const Sc = WH.sch; if (Sc) h += `<span>學區</span><span>${Sc.st === 'dock' ? `<span class="gold">停靠中</span>・還有 ${Sc.left} 天開船${Sc.fest ? '・今天是學區祭' : ''}` : `第 ${C.day + Sc.in} 天靠岸（約 ${mins(Sc.in * C.dayMin)}後）・停 ${Sc.stay} 天，最後一天辦學區祭`}</span>`; }
        { const Ac = WH.acad; if (Ac) h += `<span>學術交流祭</span><span>${Ac.st === 'on' ? `<span class="gold">進行中</span>・公會前的廣場` : Ac.st === 'ann' ? '明天開始' : `第 ${C.day + Ac.in} 天左右（約 ${mins(Ac.in * C.dayMin)}後）`}・${esc(Ac.n)}的學者團</span>`; }
        { const L = (C.lords && C.lords.length) ? C.lords : (C.gol ? [Object.assign({ f: 17 }, C.gol)] : []);
          if (L.length) h += `<span>樓層主</span><span>${L.map((x) => {
            const st = x.alive
              ? (x.f === 17 ? '<span class="red">活著，B18 以下過不去</span>' : '<span class="red">活著，往下過不去</span>')
              : `已被${x.by ? esc(x.by) : '某人'}打倒${x.day ? `，第 ${x.day} 天左右重生` : ''}`;
            const trap = x.trap ? `・<span class="orange">${x.trap} 人被困在 B18 以下</span>` : '';
            return `${esc(x.n || '樓層主')}（B${x.f}）：${st}${trap}`;
          }).join('<br>')}</span>`; }
        if (C.anom) h += `<span>地城現象</span><span class="${C.anom.st === 'on' ? 'gold' : 'dim'}">${esc(C.anom.n)}：${esc(C.anom.d)}${C.anom.st === 'on' ? '（進行中）' : '（赫爾墨斯的情報：快來了）'}</span>`;
        h += `</div>`;
        if (WH.tension.length) h += `<div class="cardh">眷族之間的緊張</div>` + WH.tension.map((t) => `<div class="wtens"><span>${esc(t.a)} × ${esc(t.b)}</span>${bar(Math.min(100, t.t), 0, 100)}<span class="dim small">${t.t >= 80 ? '一觸即發' : t.t >= 50 ? '火藥味很重' : '有摩擦'}</span></div>`).join('');
        else h += '<div class="cardh">眷族之間的緊張</div><div class="dim small pempty">各眷族相安無事。摩擦拉高後，全城會吵著開戰爭遊戲。</div>';
        if (C.pop) h += `<div class="small mt">歐拉麗的冒險者 ${C.pop.n} 人・平均 Lv.${C.pop.avg.toFixed(2)}・最高 Lv.${C.pop.top}${C.pop.hi ? `・第一級冒險者（Lv.5 以上）${C.pop.hi} 人` : ''}</div>`;
        if (C.stat) h += `<div class="dim small mt">這個世界到現在：${C.stat.lvups} 次升級・${C.stat.deaths} 人殉職・公會登錄了 ${C.stat.rookies} 位新人。</div>`;
        return h;
      }
      case 'rv': {
        const R = WH.rv; if (!R) return '<div class="dim">讀取中…</div>';
        const can = town || v.loc.f === 18;
        let h = `<div class="dim small">安全樓層的冒險者城鎮。設施是大家一起捐錢、捐素材蓋起來的；被怪物踏平過 ${300 + R.n} 次，這幾次守住了 ${R.held} 次。${can ? '' : '<br>捐獻要在地面（公會代收）或里維拉。'}</div>`;
        if (R.vibe) h += `<div class="small">${esc(R.vibe)}</div>`;
        else h += '<div class="dim small pempty">什麼都還沒蓋。下面可捐錢或素材蓋第一間；蓋好會有氣氛文字。</div>';
        if (R.titles && R.titles.length) h += `<div class="dim small">你的稱號：${R.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}${R.holdN ? `・守過 ${R.holdN} 次` : ''}</div>`;
        if (R.raid) h += `<div class="wtile hot"><b class="red">${R.raid.st === 'on' ? `【遇襲中】擋下 ${R.raid.kills}/${R.raid.need} 隻・你 ${R.raid.me} 隻・剩約 ${mins(R.raid.left)}` : `【快來了】嘆息之壁那頭有地鳴（約 ${mins(R.raid.left)}後）`}</b><span class="dim small">在 B16–18 打倒的怪都算守城。沒守住的話，設施會被毀掉一部分。</span></div>`;
        for (const f of R.fac) {
          const ok = f.done, mOk = f.m >= f.need, matOk = f.mats.every((x) => x.got >= x.q), give = f.mats.some((x) => x.got < x.q && x.have > 0);
          h += `<div class="card rvfac"><div class="row"><b>${esc(f.n)}</b>${ok ? ' <span class="green small">營業中</span>' : ''}<span class="sp"></span>${f.by.length ? `<span class="dim small">由 ${f.by.map(esc).join('、')} 捐建</span>` : ''}</div>
            <div class="small dim">${esc(f.d)}</div>
            ${ok && f.mood ? `<div class="dim small">${esc(f.mood)}</div>` : ''}
            ${ok ? '' : `<div class="small">法利 ${bar(f.m, 0, f.need)} ₣${fmt(f.m)} / ₣${fmt(f.need)}</div>
            <div class="small">${f.mats.map((x) => `<span class="${x.got >= x.q ? 'green' : ''}">${esc(x.n)} ${x.got}/${x.q}</span>${x.got < x.q ? `<span class="dim">（有 ${x.have}）</span>` : ''}`).join('・')}</div>
            <div class="row">${mOk ? '' : [10000, 100000, 1000000].filter((n) => n <= f.need - f.m || n === 10000).map((n) => `<button class="btn small" data-wa="w_build" data-wk="${f.k}" data-wn="${Math.min(n, f.need - f.m)}" ${!can ? 'disabled title="要在地面（公會代收）或里維拉才能捐"' : v.money < Math.min(n, f.need - f.m) ? `disabled title="手上的法利不夠（有 ₣${fmt(v.money)}）"` : ''}>捐 ₣${fmt(Math.min(n, f.need - f.m))}</button>`).join('')}
              ${matOk ? '' : `<button class="btn small gold" data-wa="w_build" data-wk="${f.k}" data-wm="1" ${!can ? 'disabled title="要在地面（公會代收）或里維拉才能捐"' : !give ? 'disabled title="手上沒有這裡還缺的素材"' : ''}>捐出手上的素材</button>`}</div>`}</div>`;
        }
        return h;
      }
      case 'b50': {
        const R = WH.b50; if (!R) return '<div class="dim">讀取中…</div>';
        const can = town || v.loc.f === 50;
        let h = `<div class="dim small">B50 遠征隊留下來的帳篷。大家一起捐錢、捐深層素材擴建前線基地：藥商帳篷讓藥水變便宜，休息帳加速回血，另有深層託運站、營火燉肉鍋與野戰打鐵棚可就地補給。${can ? '' : '<br>捐獻要在地面（公會代收）或人在 B50 營地。'}</div>`;
        if (R.vibe) h += `<div class="small">${esc(R.vibe)}</div>`;
        else h += '<div class="dim small pempty">帳篷還是空的。下面可捐錢或深層素材蓋藥商／休息帳與前線設施；蓋好會有氣氛。</div>';
        if (R.first) h += `<div class="small">第一個抵達的人：<b class="gold">${esc(R.first.n)}</b><span class="dim">（第 ${R.first.day} 天）</span></div>`;
        if (R.titles && R.titles.length) h += `<div class="dim small">你的稱號：${R.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}</div>`;
        if (R.svc && (R.svc.ship || R.svc.kettle || R.svc.anvil)) {
          const S = R.svc, here = !!R.inCamp;
          h += `<div class="card b50-svc"><div class="row"><b class="gold">⛺ 深層營地現場服務</b><span class="sp"></span><span class="dim small">${here ? '你正在 B50 安全營地' : '抵達 B50 安全營地後可使用'}</span></div><div class="row mt">`;
          if (S.ship) h += `<button class="btn small primary" data-wa="w_b50ship" ${dis(!here || !S.bagN, !here ? '人要在 B50 深層營地才能託運' : '背包是空的')}>📦 深層託運（${S.bagN} 件・運費 12%）</button>`;
          if (S.kettle) h += `<button class="btn small gold" data-wa="w_b50meal" ${dis(!here || v.money < S.mealCost, !here ? '人要在 B50 深層營地才能喝湯' : `法利不夠（要 ₣${fmt(S.mealCost)}）`)}>🍲 營火燉肉湯 ₣${fmt(S.mealCost)}</button>`;
          if (S.anvil) h += `<button class="btn small" data-wa="w_b50fix" ${dis(!here || !S.mwHurt, !here ? '人要在 B50 深層營地才能檢修' : '身上沒有待修魔劍')}>⚒ 野戰修魔劍（${S.mwHurt} 把）</button>`;
          h += '</div></div>';
        }
        for (const f of R.fac) {
          const ok = f.done, mOk = f.m >= f.need, matOk = f.mats.every((x) => x.got >= x.q), give = f.mats.some((x) => x.got < x.q && x.have > 0);
          h += `<div class="card rvfac"><div class="row"><b>${esc(f.n)}</b>${ok ? ' <span class="green small">營業中</span>' : ''}<span class="sp"></span>${f.by.length ? `<span class="dim small">由 ${f.by.map(esc).join('、')} 捐建</span>` : ''}</div>
            <div class="small dim">${esc(f.d)}</div>
            ${ok && f.mood ? `<div class="dim small">${esc(f.mood)}</div>` : ''}
            ${ok ? '' : `<div class="small">法利 ${bar(f.m, 0, f.need)} ₣${fmt(f.m)} / ₣${fmt(f.need)}</div>
            <div class="small">${f.mats.map((x) => `<span class="${x.got >= x.q ? 'green' : ''}">${esc(x.n)} ${x.got}/${x.q}</span>${x.got < x.q ? `<span class="dim">（有 ${x.have}）</span>` : ''}`).join('・')}</div>
            <div class="row">${mOk ? '' : [10000, 100000, 1000000].filter((n) => n <= f.need - f.m || n === 10000).map((n) => `<button class="btn small" data-wa="w_b50" data-wk="${f.k}" data-wn="${Math.min(n, f.need - f.m)}" ${!can ? 'disabled title="要在地面（公會代收）或 B50 營地才能捐"' : v.money < Math.min(n, f.need - f.m) ? `disabled title="手上的法利不夠（有 ₣${fmt(v.money)}）"` : ''}>捐 ₣${fmt(Math.min(n, f.need - f.m))}</button>`).join('')}
              ${matOk ? '' : `<button class="btn small gold" data-wa="w_b50" data-wk="${f.k}" data-wm="1" ${!can ? 'disabled title="要在地面（公會代收）或 B50 營地才能捐"' : !give ? 'disabled title="手上沒有這裡還缺的素材"' : ''}>捐出手上的素材</button>`}</div>`}</div>`;
        }
        return h;
      }
      case 'world': {
        const N = WH.nat; if (!N) return '';
        const Nw = WH.nw, Wh = WH.wh;
        const liveHot = !!((Nw && Nw.st !== 'done') || (WH.melee && WH.melee.cur && WH.melee.cur.st !== 'done') || (Wh && Wh.st === 'on') || (WH.acad && WH.acad.st === 'on'));
        let h = `<div class="chips wsubs"><button class="chip ${worldSub === 'live' ? 'on' : ''}" data-worldsub="live">🔥 賽事與活動${liveHot ? '<sup class="red">●</sup>' : ''}</button>
          <button class="chip ${worldSub === 'nations' ? 'on' : ''}" data-worldsub="nations">🌍 列國與國力</button>
          <button class="chip ${worldSub === 'news' ? 'on' : ''}" data-worldsub="news">🗞 外域消息<i>${(N.news || []).length}</i></button></div>`;
        if (worldSub === 'live') {
          if (Nw) {
            const war = Nw.kind === 'war';
            h += `<div class="wnat ${war ? 'wwarbox' : ''}"><div class="cardh">${war ? `${esc(Nw.n)}的進攻` : `${esc(Nw.n)}的切磋大會`} <span class="dim small">${Nw.st === 'ann' ? `${mins(Nw.left)}後開始` : Nw.st === 'on' ? `進行中・剩 ${mins(Nw.left)}` : '已結束'}</span></div>`;
            h += `<div class="dim small">對手：${Nw.foes.map((e) => `${esc(e.n)} Lv.${e.lv}`).join('、')}</div>`;
            if (Nw.st === 'on' && Nw.went) h += `<div class="small">你打倒了 ${Nw.my}/5 個對手。</div>`;
            else if (Nw.st === 'on' || Nw.st === 'ann') h += `<div class="row">${Nw.st === 'on' ? `<button class="btn danger-b" data-wa="w_nwgo" ${dis(!town)}>出陣</button>` : ''}<button class="btn" data-wa="w_nwsign">${Nw.signed ? '取消報名' : '報名'}</button><span class="dim small">${Nw.signed ? '已報名：開打後回到地面就會出陣。' : `每個人一次，連打 5 場（最後是${war ? '將領' : '冠軍'}）`}</span></div>`;
            if (Nw.ppl.length) h += `<div class="dim small">出陣的人：${Nw.ppl.map((p) => `${esc(p.n)} ${p.best}/5`).join('、')}</div>`;
            if (Nw.fam && Nw.fam.length) {
              h += `<div class="small mt">${Nw.st === 'done' ? '出力最多的眷族' : '眷族的出力（打倒的人數）'}</div>` + Nw.fam.map((x, i) => `<div class="row small"><span class="wrkp">${i + 1}</span><b class="${x.me ? 'gold' : ''}">${esc(x.n)}</b><span class="sp"></span><span>${x.v}</span></div>`).join('');
              if (Nw.st !== 'done' && Nw.myFam && Nw.myFam.pos > 5) h += `<div class="row small"><span class="wrkp">${Nw.myFam.pos}</span><b class="gold">${esc(Nw.myFam.n)}</b><span class="sp"></span><span>${Nw.myFam.v}</span></div>`;
            }
            if (Nw.res) h += `<div class="small gold">${war ? (Nw.res.win ? '歐拉麗守住了！' : '歐拉麗吃了敗仗……') : Nw.res.champ ? `第一名：${esc(Nw.res.champ)}` : '沒有人參加。'}</div>`;
            if (Nw.scene && Nw.scene.scene) h += `<details class="mt" ${BSOPEN.has('nw') ? 'open' : ''} data-bsopen="nw"><summary class="small">觀看城外的戰況</summary>${sceneHtml('nw' + String(Nw.scene.id).replace(/\W/g, '_'), Nw.scene.scene, { a: Nw.scene.aN, b: '歐拉麗' }, 'b', '')}</details>`;
            h += '</div>';
          }
          if (WH.acad) h += acadHtml(WH.acad, town);
          if (WH.melee) h += meleeHtml(WH.melee, town);
          if (Wh) {
            if (Wh.st === 'on') {
              const mx = Math.max(1, ...Wh.rank.map((x) => x.v));
              h += `<div class="cardh">野外大討伐 <span class="dim small">剩 ${mins(Wh.left)}・地下城裡打倒的怪都算歐拉麗的（越深越算數）</span></div>`;
              h += Wh.rank.map((x, i) => `<div class="row small"><span class="wrkp">${i + 1}</span><b class="${x.k === 'orario' ? 'gold' : ''}">${esc(x.n)}</b><span class="sp"></span>${pbar(x.v / mx * 100)}<span>${fmt(x.v)}</span></div>`).join('');
              h += `<div class="small mt">冒險者們的戰果 ${fmt(Wh.pc)}${Wh.me ? `・你第 <b class="gold">${Wh.me.pos}</b> 名（${fmt(Wh.me.v)}）` : '・你還沒有戰果'}</div>`;
              if (Wh.top.length) h += `<div class="dim small">${Wh.top.map((x, i) => `${i + 1}. ${esc(x.n)} ${fmt(x.v)}`).join('　')}</div>`;
              if (Wh.fam && Wh.fam.length) {
                h += '<div class="cardh mt">眷族的貢獻</div>';
                h += Wh.fam.map((x, i) => `<div class="row small"><span class="wrkp">${i + 1}</span><b class="${x.me ? 'gold' : ''}">${esc(x.n)}</b><span class="sp"></span><span>${fmt(x.v)}</span></div>`).join('');
                if (Wh.myFam && Wh.myFam.pos > 5) h += `<div class="row small"><span class="wrkp">${Wh.myFam.pos}</span><b class="gold">${esc(Wh.myFam.n)}</b><span class="sp"></span><span>${fmt(Wh.myFam.v)}</span></div>`;
              }
              h += '<div class="dim small">歐拉麗拿第一：全城的冒險者得到「世界的祝福」（現實 2 小時）。貢獻前三名不管輸贏都有祝福，贏了更強（現實 3 小時）。出力前三名的眷族，公會另外送謝禮。</div>';
            } else if (Wh.st === 'ann') h += `<div class="cardh">野外大討伐 <span class="gold small">${mins(Wh.left)}後開始</span></div>`;
            else h += `<div class="dim small mt">下一次野外大討伐：約 ${mins(Wh.left)}後</div>`;
            if (Wh.last && Wh.st !== 'on') h += `<div class="small">上一次（第 ${Wh.last.d} 天）：${Wh.last.rank.map((x, i) => `${i + 1}. ${esc(x.n)}`).join('　')}${Wh.last.fam && Wh.last.fam.length ? `<div class="dim small">眷族：${Wh.last.fam.map((x, i) => `${i + 1}. ${esc(x.n)}`).join('　')}</div>` : ''}${Wh.last.top.length ? `<div class="dim small">歐拉麗貢獻：${Wh.last.top.map((x) => esc(x.n)).join('、')}</div>` : ''}</div>`;
          }
        } else if (worldSub === 'nations') {
          h += '<div class="dim small">地下城只在歐拉麗。外面的國家也有神明和恩惠，只是沒有地下城可以練。</div>';
          h += `<div class="wnats">${N.list.map((x, i) => `<div class="wnat ${x.me ? 'me' : ''}"><div class="wch"><span class="wrkp">${i + 1}</span><b>${esc(x.n)}</b><span class="dim small">${esc(x.god)}</span><span class="sp"></span>${x.me ? '<span class="gold small">我們的城市</span>' : `<span class="small ${x.rel >= 10 ? 'green' : x.rel <= -20 ? 'red' : ''}">${esc(x.relN)}</span>`}</div>
            <div class="small">有恩惠的人 ${fmt(x.pop)}・平均 Lv.${x.avg.toFixed(2)}・國力 ${fmt(x.pow)}${x.trend ? ` <span class="${x.trend > 0 ? 'red' : 'green'} small">${x.trend > 0 ? '▲' : '▼'}${Math.abs(x.trend)}%</span>` : ''}</div>${x.el && x.el.length ? `<div class="small">高手：${x.el.map((e) => `「${esc(e.t)}」${esc(e.n)} <b>Lv.${e.lv}</b>`).join('・')}</div>` : ''}${x.abroad && x.abroad.length ? `<div class="dim small">從歐拉麗請去的：${x.abroad.map(esc).join('、')}</div>` : ''}<div class="dim small">${esc(x.d)}</div></div>`).join('')}</div>`;
        } else {
          if (N.news.length) h += '<div class="cardh">外面的消息</div>' + N.news.map((n) => `<div class="wnews k-nat"><span class="dim small">第 ${n.d} 天</span> ${esc(n.s)}</div>`).join('');
          else h += '<div class="cardh">外面的消息</div><div class="dim small pempty">外面沒有新消息。外國的動靜、切磋或進攻預告會出現在這裡。</div>';
        }
        return h;
      }
      case 'school': {
        const Sc = WH.sch; if (!Sc) return '';
        let h = '<div class="dim small">公會出資的海上學園。學生在船上環遊世界，每個月停靠歐拉麗一次。</div>';
        if (Sc.st === 'idle') h += `<div class="small mt">下一次靠岸：約 ${Sc.in} 天後（${mins(Sc.in * (WH.cal ? WH.cal.dayMin : 30))}）</div>`;
        else if (Sc.st === 'ann') h += `<div class="small gold mt">學區的船 ${Sc.in} 天後靠岸。</div>`;
        else {
          h += `<div class="cardh">學區停靠中 <span class="dim small">第 ${Sc.yr} 次・還有 ${Sc.left} 天開船</span></div>`;
          h += `<div class="dim small">接待：${Object.values(Sc.host).map((T) => esc(T.n)).join('、')}（每個學生一天一次）。學區點數 ${Sc.pts}</div>`;
          h += `<div class="small">實習：帶學生下地城一起打——學生會編進你的隊伍（隊伍欄看得到血條），照自己的職責出手、也會挨打；被打倒的學生這趟就退到牆邊。<b>在 B${Sc.intern ? Sc.intern.cap : '5–7'} 以內打怪</b>（走更深學生會折返），<b>回到地面就結算</b>：打倒越多評分越高（C／B 30 隻／A 80 隻／S 150 隻），好感和學區點數也越多。你倒下的話學生會受傷。</div>`;
          if (Sc.intern) { const I = Sc.intern; h += `<div class="small gold">實習中：${esc(I.n)} 跟著你・打倒 <b>${I.kills}</b> 隻・現在評分 <b>${I.g}</b>${I.next ? `，再 <b>${I.next.left}</b> 隻到 ${I.next.g}` : '（最高了）'}。在 B${I.cap} 以內繼續打，回地面結算。</div>`; }
          if (Sc.wantN) h += `<div class="row"><button class="btn small primary" data-wa="sch_intern" data-wid="all" ${dis(!town, '要在地面')}>${Sc.intern ? `把其他來參訪的也帶上（${Sc.wantN} 人）` : `帶今天來參訪的學生一起去（${Sc.wantN} 人）`}</button><span class="dim small">出發前還可以一個一個加</span></div>`;
          else if (!Sc.intern && !Sc.visN) h += `<div class="dim small pempty">今天沒有學生來你家參訪。實習只能帶來你家參訪的學生；可先去接待別家來的學生，或等明天再看。</div>`;
          h += `<div class="row"><button class="btn small" data-wa="sch_mock" ${dis(!town || Sc.mockDone, !town ? '要在地面' : '今天比過了')}>模擬戰（三個學生挑戰你）</button></div>`;
          if (Sc.fest) h += `<div class="cardh gold">學區祭 <span class="dim small">今天是停靠的最後一天</span></div>
            <div class="row"><span class="small">學生的成果發表</span><span class="sp"></span><button class="btn small" data-wa="sch_show" ${dis(!town || (Sc.show && Sc.show.got), !town ? '要在地面' : '這次聽過了')}>${Sc.show && Sc.show.got ? '聽過了' : '去聽'}</button></div>
            <div class="row"><span class="small">${esc(Sc.pin.n)}（項鍊）</span><span class="sp"></span><button class="btn small" data-wa="sch_pin" ${dis(!town || Sc.pin.got || Sc.pts < Sc.pin.p, !town ? '要在地面' : Sc.pin.got ? '今年買過了' : '學區點數不夠')}>學區點數 ${Sc.pin.p}</button></div>`;
          h += `<div class="cardh">老師的課 ${Sc.buff ? `<span class="gold small">${esc(Sc.buff.n)}的效果還有 ${Sc.buff.min} 分</span>` : ''}${Sc.reset ? `<span class="gold small">${Sc.buff ? '・' : ''}下一次流派重置半價</span>` : ''}</div>`;
          h += Sc.teach.map((T) => `<div class="grow"><div><b>${esc(T.n)}</b> <span class="dim small">${esc(T.who)}・${esc(T.d)}</span></div><div class="gact"><button class="btn small" data-wa="sch_lesson" data-wk="${T.k}" data-wid="p" ${dis(!town || Sc.pts < T.p, !town ? '要在地面' : '學區點數不夠')}>點數 ${T.p}</button><button class="btn small" data-wa="sch_lesson" data-wk="${T.k}" data-wid="m" ${dis(!town, '要在地面')}>₣${fmt(T.m)}</button></div></div>`).join('');
          h += `<div class="grow"><div><b>實戰指導</b> <span class="dim small">${esc(Sc.vet.n)}・${esc(Sc.vet.d)}</span></div><div class="gact"><button class="btn small" data-wa="sch_vet" ${dis(!town || Sc.vet.done || Sc.pts < Sc.vet.p, !town ? '要在地面' : Sc.vet.done ? '今天上過了' : '學區點數不夠')}>點數 ${Sc.vet.p}</button></div></div>`;
          h += Sc.stu.map((s) => `<div class="wfm"><div class="wch"><b>${esc(s.n)}</b><span class="dim small">Lv.${s.lv}・${esc(s.wt)}・${esc(s.pers)}${s.back ? '・上次也來過' : ''}</span><span class="sp"></span><span class="gold small" title="${esc(s.potD)}">${esc(s.pot)}</span></div>
            <div class="row small"><span class="dim">今天在${esc(s.vis)}參訪${s.mine ? '（你們家！）' : ''}</span><span class="sp"></span>${pbar(s.aff)}<span class="${s.aff >= Sc.need ? 'gold' : ''}">好感 ${s.aff}</span></div>
            <div class="row">${s.inMine ? '<span class="gold small">在你的隊上</span>' : s.canInt ? `<button class="btn small primary" data-wa="sch_intern" data-wid="${s.id}" ${dis(!town, '要在地面')}>${Sc.intern ? '也帶上' : '帶去實習'}（B${s.cap} 以內）</button>` : ''}${s.done ? '<span class="dim small">今天陪過了。</span>' : Object.entries(Sc.host).map(([k, T]) => `<button class="btn small" data-wa="sch_host" data-wid="${s.id}" data-wk="${k}" ${dis(!town || (k === 'tour' && !s.mine) || (k === 'demo' && ((OI.V && OI.V.lv) || 1) <= s.lv), !town ? '要在地面' : k === 'tour' ? '只有今天來你們家參訪的學生' : '等級要比學生高')}>${esc(T.n)}${T.cost ? ` ₣${fmt(T.cost * s.lv)}` : ''}</button>`).join('')}</div></div>`).join('');
        }
        if (Sc.titles && Sc.titles.length) h += `<div class="dim small mt">學區給的稱號：${Sc.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}</div>`;
        if (Sc.hist) h += `<div class="cardh mt">上一次的學生（第 ${Sc.hist.yr} 次）</div><div class="dim small">${Sc.hist.stu.map((s) => `${esc(s.n)}${s.gone ? `→${esc(s.gone)}` : ''}`).join('、')}</div>`;
        return h;
      }
      case 'news': {
        let h = '';
        if (WH.inbox.length) h += `<div class="cardh">給你的消息 <button class="btn small" data-wa="w_seen" data-wk="inbox">清除</button></div>` + WH.inbox.map((n) => `<div class="wnews me"><span class="dim small">第 ${n.d} 天</span> ${esc(n.s)}</div>`).join('');
        else h += '<div class="cardh">給你的消息</div><div class="dim small pempty">沒有你的信。大事、救援、活動結算會送到這裡。</div>';
        const NF = [['all', '全部'], ['big', '大事'], ['adv', '冒險者'], ['mkt', '市場・懸賞']], cnt = (g) => (g === 'all' ? WH.news.length : WH.news.filter((n) => newsG(n.k) === g).length);
        const L = newsF === 'all' ? WH.news : WH.news.filter((n) => newsG(n.k) === newsF);
        h += `<div class="cardh">歐拉麗新聞</div><div class="chips">${NF.map(([k, n]) => `<button class="chip ${newsF === k ? 'on' : ''}" data-nf="${k}">${n}<i>${cnt(k)}</i></button>`).join('')}</div>`
          + (L.length ? L.map((n) => `<div class="wnews k-${n.k}"><span class="dim small">第 ${n.d} 天 ${String(n.h).padStart(2, '0')}時</span> ${esc(n.s)}</div>`).join('') : '<div class="dim small pempty">最近沒有這類的消息。換一個分類，或過一陣子再來看。</div>');
        return h;
      }
      case 'bounty': {
        const Nm = WH.named, nmN = (Nm && Nm.list.length) || 0;
        const sosN = (OI.V && OI.V.world && OI.V.world.sos && OI.V.world.sos.length) || 0;
        const escN = (WH.escs && WH.escs.length) || 0;
        const bntN = (WH.bounties && WH.bounties.filter((x) => !x.done).length) || 0;
        let h = `<div class="chips" style="margin-bottom:6px"><button class="chip ${bountySub === 'all' ? 'on' : ''}" data-bntsub="all">全部</button>
          <button class="chip ${bountySub === 'bnt' ? 'on' : ''}" data-bntsub="bnt">📜 懸賞<i>${bntN}</i></button>
          <button class="chip ${bountySub === 'esc' ? 'on' : ''}" data-bntsub="esc">🛡 護衛・求救<i>${escN + sosN}</i></button>
          <button class="chip ${bountySub === 'nm' ? 'on' : ''}" data-bntsub="nm">✧ 傳聞個體<i>${nmN}</i></button></div>`;
        if (bountySub === 'all' || bountySub === 'nm') {
          if (Nm && Nm.list.length) h += `<div class="cardh">傳聞中的個體</div>` + Nm.list.map((N) => `<div class="wbnt"><div class="wch"><b class="${N.up >= 2 ? 'red' : 'gold'}">${esc(N.n)}</b><span class="dim small">B${N.f}「${esc(N.zn)}」${N.up >= 2 ? '・遠遠超出這一層' : '・比同類強上一截'}</span><span class="sp"></span><span class="dim small">剩約 ${mins(N.left)}</span></div>${N.rival ? `<div class="small red">${esc(N.rival)}</div>` : ''}
            <div class="row">${N.hunt ? '<span class="gold small">你正在找牠</span>' : ''}<button class="btn small ${N.hunt ? '' : 'primary'}" data-wa="nm_hunt" data-wid="${N.id}" ${dis(!N.can, `還沒到過 B${N.f}`)}>${N.hunt ? '回到那裡' : '去找牠'}</button></div></div>`).join('');
          else if (Nm) h += '<div class="cardh">傳聞中的個體</div><div class="dim small pempty">最近沒有傳聞。公會偶爾會貼特別強的個體；有名字時可去找牠。</div>';
          if (Nm && Nm.hist.length) h += `<div class="dim small">${Nm.hist.map((x) => {
            const mine = x.by && Nm.me && x.by === Nm.me;
            return `B${x.f} ${esc(x.n)}${mine ? '：<b class="gold">你結案了</b>' : x.by ? `：${esc(x.by)}打倒` : '：不見了'}`;
          }).join('・')}</div>`;
          if (Nm && Nm.titles && Nm.titles.length) h += `<div class="dim small">你的稱號：${Nm.titles.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}${Nm.nmN ? `・打倒 ${Nm.nmN} 隻` : ''}</div>`;
        }
        if (bountySub === 'all' || bountySub === 'esc') {
          if (OI.V) h += sosHtml(OI.V); // 公會的求救單（受困的冒險者）
          const me = OI.V && OI.V.world && OI.V.world.esc;
          if (me) h += `<div class="wbnt"><div class="wch"><b>護衛中：${esc(me.who)}</b>${me.away ? '<span class="red small">亂跑中</span>' : ''}<span class="sp"></span><button class="btn small" data-wa="w_escq" ${town ? '' : NT}>放棄</button></div><div class="dim small">${esc(me.goal)}</div>${!town && (me.friends || []).length ? `<div class="row small">${me.friends.map((f) => `<button class="btn small" data-wa="w_eschand" data-wid="${esc(f.id)}" data-wn="${esc(f.n)}">交給${esc(f.n)}</button>`).join('')}</div>` : ''}</div>`;
          if (WH.escs && WH.escs.length) h += `<div class="cardh">護衛委託${WH.cal && WH.cal.theme && WH.cal.theme.k === 'esc' ? '<span class="gold small">・今日較多</span>' : ''}</div>` + WH.escs.map((e) => `<div class="wbnt"><div class="wch"><b>【${esc(e.kn)}】${esc(e.goal)}</b><span class="sp"></span><b class="gold">₣${fmt(e.rew)}</b></div>
            <div class="row small"><span class="dim">委託人：${esc(e.who)}（${esc(e.pers)}）${e.mem ? '・上次被丟下過，看你的眼神有點怕' : ''}・剩約 ${mins(e.left)}</span><span class="sp"></span><button class="btn small" data-wa="w_esc" data-wid="${e.id}" ${dis(!town || !!me || (v.maxFloor || 1) < e.f, !town ? '要在地面才能接' : me ? '一次只能接一個' : `還沒到過 B${e.f}`)}>接下</button></div></div>`).join('');
          else if (!me) h += '<div class="cardh">護衛委託</div><div class="dim small pempty">板上暫時沒有護衛委託。過一陣子再來；護衛日會比較多。</div>';
          { const et = WH.escT || (OI.V && OI.V.world && OI.V.world.escT); if (et && et.length) h += `<div class="dim small mt">護衛稱號：${et.map((t) => `<b class="gold">${esc(t)}</b>`).join('、')}</div>`; }
        }
        if (bountySub === 'all' || bountySub === 'bnt') {
          if (WH.bounties && WH.bounties.length) {
            h += '<div class="cardh">公會懸賞</div>';
            for (const b of [...WH.bounties].sort((a, b2) => !!a.done - !!b2.done)) {
              h += `<div class="wbnt ${b.done ? 'done' : ''}"><div class="wch"><b>${esc(b.goal)}</b><span class="sp"></span><b class="gold">₣${fmt(b.rew)}${b.stone ? `＋強化石×${b.stone}` : ''}</b></div><div class="dim small">${esc(b.txt)}</div>
                <div class="row small">${b.done ? `<span class="dim">${esc(b.done)}</span>` : `<span>你的進度 <b>${b.have}/${b.n}</b></span><span class="dim">・剩約 ${mins(b.left)}</span>${b.rival ? `<span class="red">・${esc(b.rival.n)} 也在追（${b.rival.pct}%）</span>` : ''}
                ${b.kind === 'mat' ? `<span class="sp"></span><button class="btn small" data-wa="w_bclaim" data-wid="${b.id}" ${dis(!town || b.have < b.n, !town ? '要在地面才能交' : '素材還不夠')}>交出</button>` : ''}`}</div></div>`;
            }
          } else h += '<div class="cardh">公會懸賞</div><div class="dim small pempty">板子上空了。公會每天換一批，明天再來。</div>';
          if (WH.passed.length) h += `<div class="cardh">可以檢舉的怪物轉嫁</div>` + WH.passed.map((p) => `<div class="row small"><span>${esc(p.n)} 在 B${p.f} 把怪物引到你身上</span><button class="btn small" data-wa="w_report" data-wid="${p.id}" ${town ? '' : NT}>向公會檢舉</button></div>`).join('');
        }
        return h;
      }
      case 'market': {
        const hi = WH.market.filter((r) => r.f && r.k >= 1.15 && r.have > 0);
        const hiVal = hi.reduce((a, r) => a + r.p * r.have, 0);
        const rows = mktHave ? WH.market.filter((r) => r.have > 0) : WH.market;
        let h = `<div class="row small"><span class="dim">收購價每天都在變，可直接這裡賣出。</span><span class="sp"></span>` +
          `<button class="chip ${mktHave ? 'on' : ''}" data-mkhave="1">只看倉庫有的</button>` +
          (hi.length ? `<button class="btn small gold" data-wa="w_sellhi" ${town ? '' : NT}>賣漲價素材 ${hi.length}種（₣${fmt(hiVal)}）</button>` : '') +
          `</div><div class="fwrap"><table class="book wmk"><tr><th>素材</th><th>層</th><th class="n">行情</th><th class="n">收購價</th><th class="n">倉庫</th><th></th></tr>`;
        for (const r of rows) {
          const pct = Math.round((r.k - 1) * 100);
          const sellBtn = r.have ? `<button class="btn small${pct >= 15 ? ' gold' : ''}" data-sellmat="${esc(r.m)}" ${town ? '' : NT}>賣 ₣${fmt(r.p * r.have)}</button>` : '';
          h += `<tr><td>${esc(r.m)}</td><td class="dim">${r.f ? 'B' + r.f : '稀有'}</td><td class="n ${pct > 4 ? 'green' : pct < -4 ? 'red' : 'dim'}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '－'}${Math.abs(pct)}%</td><td class="n">₣${fmt(r.p)} <span class="dim small">原 ₣${fmt(r.base)}</span></td><td class="n">${r.have ? fmt(r.have) : '<span class="same">—</span>'}</td><td class="n">${sellBtn}</td></tr>`;
        }
        if (!rows.length) h += '<tr><td colspan="6" class="dim small">倉庫裡目前沒有素材。</td></tr>';
        return h + '</table></div>';
      }
      case 'roster': {
        const myK = (WH.my || {}).k;
        const cntKnown = WH.roster.filter((n) => n.known && !n.dead).length;
        const cntFam = WH.roster.filter((n) => n.known && n.famK === myK).length;
        const cntPc = WH.roster.filter((n) => n.pc).length;
        const cntDead = WH.roster.filter((n) => n.dead).length;
        let h = `<div class="row small"><span>冒險者名冊 <b>${cntKnown}</b>/${WH.roster.length} 認識</span><span class="sp"></span>${[['known', '認識的', cntKnown], ['fam', '家人', cntFam], ['pc', '冒險者', cntPc], ['rank', '排行', null], ['all', '全部', WH.roster.length], ['dead', '殉職', cntDead]].map(([k, n, c]) => `<button class="chip ${rosterF === k ? 'on' : ''}" data-wrf="${k}">${n}${c != null ? `<i>${c}</i>` : ''}</button>`).join('')}</div>`;
        if (rosterF === 'rank' && WH.rank) {
          const K = WH.rank, me = K.me;
          h += '<div class="cardh">歐拉麗冒險者排行</div>';
          if (me) {
            const who = (e) => `${e.alias ? `『${esc(e.alias)}』` : ''}${esc(e.n)}（Lv.${e.lv}）`;
            let tip = '';
            if (!me.above) tip = '<div class="gold small">歐拉麗最強的冒險者。</div>';
            else if (me.peer && me.peer.pos === me.above.pos) tip = `<div class="dim small">前面一名：${who(me.above)}</div>`;
            else if (me.peer) tip = `<div class="dim small">同級前面：第 ${me.peer.pos} 名 ${who(me.peer)}</div><div class="dim small">總排名前面一名：${who(me.above)}</div>`;
            else tip = `<div class="dim small">前面一名：${who(me.above)}——你已是 Lv.${me.lv} 裡排最前的。</div>`;
            if (me.nextLv) tip += `<div class="dim small">升上 Lv.${me.lv + 1} 後，會靠近目前該級最後一名（第 ${me.nextLv.pos} 名 ${esc(me.nextLv.n)}）。</div>`;
            h += `<div class="wrankme">你是第 <b class="gold">${me.pos}</b> 名（共 ${K.n} 人・${me.pct <= 50 ? `前 ${me.pct}%` : `後 ${Math.max(1, 101 - me.pct)}%`}）${tip}</div>`;
          }
          h += `<div class="wranks">${K.top.map((e) => `<div class="wrk ${e.me ? 'me' : ''}"><span class="wrkp">${e.pos}</span><span><b>${esc(e.n)}</b>${e.alias ? ` <span class="walias small">『${esc(e.alias)}』</span>` : ''}${e.pc ? ' <span class="green small">冒險者</span>' : ''}</span><span class="sp"></span><span class="dim small">${esc(e.fam)}</span><b>Lv.${e.lv}</b></div>`).join('')}</div>`;
          return h;
        }
        const fams = [...new Map(WH.roster.filter((n) => n.fam).map((n) => [n.famK || n.fam, n.fam])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
        h += `<div class="row small roster-bar"><input id="wRosterQ" type="search" class="winp" placeholder="找名字／稱號／眷族…" value="${esc(rosterQ)}" aria-label="搜尋冒險者名冊"><select id="wRosterFam" class="winp" aria-label="篩選眷族"><option value="all">所有眷族</option>${fams.map(([k, n]) => `<option value="${esc(k)}" ${rosterFam === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
        const q = rosterQ.trim().toLowerCase();
        const L = WH.roster.filter((n) => {
          if (rosterF === 'known' && !(n.known && !n.dead)) return false;
          if (rosterF === 'dead' && !n.dead) return false;
          if (rosterF === 'fam' && !(n.known && n.famK === myK)) return false;
          if (rosterF === 'pc' && !n.pc) return false;
          if (rosterFam !== 'all' && (n.famK || n.fam) !== rosterFam) return false;
          if (q) {
            const hay = `${n.known || n.pc ? n.n : ''} ${n.alias || ''} ${n.fam || ''} ${n.wt || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        const PER = 36, pages = Math.max(1, Math.ceil(L.length / PER));
        if (rosterPage >= pages) rosterPage = pages - 1;
        const slice = L.slice(rosterPage * PER, (rosterPage + 1) * PER);
        if (L.length) {
          h += `<div class="wroster">${slice.map((n) => {
            const card = n.pc
              ? `<div class="wnpc known wpc ${n.me ? 'me' : ''}"><div><b>${esc(n.n)}</b> ${OI.lvb(n.lv, 0)} <span class="green small">${n.me ? '你' : '冒險者'}</span></div>${n.alias ? `<div class="walias small">『${esc(n.alias)}』</div>` : ''}<div class="dim small">${esc(n.fam)}・${esc(n.wt)}・${esc(n.st)}</div><div class="dim small">最深 B${n.best}</div></div>`
              : n.known
              ? `<div class="wnpc known ${n.dead ? 'dead' : ''} ${selNpc === n.id ? 'sel' : ''}" data-wnpc="${n.id}" tabindex="0"><div><b>${esc(n.n)}</b> ${OI.lvb(n.lv, n.tier || 0)}${n.upNew != null && !n.dead ? ` <span class="gold small" title="${n.upNew ? `${n.upNew} 天前` : '今天'}升上 Lv.${n.lv}">↑升級</span>` : ''}</div>${n.alias ? `<div class="walias small">『${esc(n.alias)}』</div>` : ''}<div class="dim small">${esc(n.fam)}・${n.race ? esc(n.race) + '・' : ''}${esc(n.wt)}・${esc(n.st)}</div><div class="small">${bar(n.aff)} <span class="${n.aff < 0 ? 'red' : 'dim'}">${affTxt(n.aff)}</span></div></div>`
              : `<div class="wnpc ${n.dead ? 'dead' : ''}"><div><b class="dim">？？？</b></div><div class="dim small">${esc(n.fam)}・${esc(n.wt)}${n.dead ? '・' + esc(n.st) : ''}</div></div>`;
            return card + (!n.pc && n.known && selNpc === n.id ? npcCard(n, town, false, true) : '');
          }).join('')}</div>`;
          if (pages > 1) h += `<div class="row small"><button class="btn small" data-wrp="-1" ${dis(rosterPage <= 0, '已經是第一頁')}>上一頁</button><span class="dim">第 ${rosterPage + 1} / ${pages} 頁（共 ${L.length} 人）</span><button class="btn small" data-wrp="1" ${dis(rosterPage >= pages - 1, '已經是最後一頁')}>下一頁</button></div>`;
        } else {
          const tip = q || rosterFam !== 'all' ? '找不到符合條件的人。換個關鍵字或切換分頁試試。'
            : rosterF === 'known' ? '還沒認識誰。地下城碰面、酒館聊幾句，名字就會出現在這裡（或點「全部」看全城名冊）。'
            : rosterF === 'dead' ? '名冊上還沒有殉職的紀錄。'
            : rosterF === 'fam' ? '這個分類目前沒有家人。先招募或邀請，再回來看看。'
            : '這個分類目前沒有人。換一個標籤試試看。';
          h += `<div class="dim small pempty">${tip}</div>`;
        }
        return h + '<div class="dim small">點認識的人可直接原地展開詳細與邀請；在地下城碰面或酒館請喝一杯就能結識新朋友。</div>';
      }
      case 'tavern': {
        const T = WH.tavN, guests = WH.tavern || [], part = (WH.cal && WH.cal.part) || '午';
        const sceneByPart = {
          '晨': guests.length ? '晨光斜照進木窗，烤麵包混著麥芽香，幾位早起的冒險者正邊吃早餐邊檢查腰包。' : '剛開門不久，吧台還飄著剛擦過的木香與熱湯味。',
          '午': guests.length >= 4 ? '中午的酒館座無虛席，剛從上層回來的人把戰利品攤在木桌上互相炫耀。' : '午後陽光懶洋洋地灑在木地板上，零星幾桌低聲聊著樓層行情。',
          '暮': guests.length >= 4 ? '黃昏一到，醉鹿亭最熱鬧的時刻來了——木杯相碰的聲音此起彼落，笑聲幾乎掀翻屋頂。' : '夕陽把窗櫺染成暖橘色，剛收工的冒險者陸陸續續推門進來。',
          '夜': guests.length >= 3 ? '夜燈晃著暖黃火光，老手們聚在角落壓低聲音講著深層裡遇見的怪事。' : '深夜的酒館安靜下來，只剩油燈微響與木杯輕碰的聲音。',
        };
        const roundCost = Math.min(2000, guests.length * 80);
        const chatted = new Set(WH.tavChatted || []);
        let h = `<div class="wtav"><b>☕ ${esc(T.n)}</b><div class="dim small">${esc(T.d)}</div><div class="tav-scene small">${esc(sceneByPart[part] || sceneByPart['午'])}</div></div>`;
        if (!town) return h + '<div class="warn">要在地面才能去酒館。</div>';
        h += `<div class="row">`
          + `<button class="btn" data-wa="w_rumor" ${dis(v.money < 30, '法利不夠')}>點一杯麥酒、聽聽傳聞（₣30）</button>`
          + `<button class="btn gold" data-wa="w_round" ${dis(guests.length < 2 || WH.tavRoundDone || v.money < roundCost, guests.length < 2 ? '至少要兩位客人在店裡' : WH.tavRoundDone ? '今天已經請過全場了' : `需要 ₣${fmt(roundCost)}`)}>🍻 這輪我請全場！${guests.length >= 2 ? `（₣${fmt(roundCost)}）` : ''}</button>`
          + `</div>`;
        if (WH.rumor) h += `<div class="wq">「${esc(WH.rumor.s)}」</div>`;
        if (WH.tavToast && WH.tavToast.lines && WH.tavToast.lines.length) {
          h += `<div class="tav-toast"><div class="small"><b class="gold">🍻 今日乾杯時刻</b> <span class="dim">你包下了全場 ${WH.tavToast.n} 人的酒錢（₣${fmt(WH.tavToast.cost)}）</span></div>`
            + WH.tavToast.lines.map((x) => `<div class="small tav-q"><b class="gold">${esc(x.n)}</b> <span class="dim">Lv.${x.lv}・${esc(x.fam)}</span>：「${esc(x.text)}」</div>`).join('')
            + `</div>`;
        }
        if (WH.tavChat) {
          h += `<div class="tav-chat small"><b class="cyan">💬 ${esc(WH.tavChat.n)}</b> <span class="dim">Lv.${WH.tavChat.lv}・${esc(WH.tavChat.fam)}</span>：「${esc(WH.tavChat.text)}」</div>`;
        }
        if (WH.date) h += `<div class="small green">已經跟 ${esc(WH.date)} 約好——會編進隊伍一起出發；隊伍滿或暫時不能編隊時，下去後會在地城會合一起打一陣子。</div>`;
        h += `<div class="cardh">現在在店裡的人 <span class="dim small">${guests.length}</span></div>`;
        if (!guests.length) h += '<div class="dim small pempty">現在沒什麼人。傍晚（暮）之後比較熱鬧。</div>';
        h += guests.map((n) => n.known ? npcCard(n, true, true, false, chatted.has(String(n.id))) : `<div class="wnpc"><b class="dim">陌生的${esc(n.wt)}使</b> <span class="dim small">${esc(n.fam)}</span><div class="row"><button class="btn small" data-wa="w_treat" data-wid="${n.id}">請對方喝一杯（₣80）</button></div></div>`).join('');
        return h + '<div class="dim small">請喝一杯、坐下來聊兩句近況，或豪爽請全場乾杯——歐拉麗的交情就是這樣慢慢喝出來的。</div>';
      }
      case 'war': {
        let h = '<div class="dim small">眷族之間的火藥味濃到極點，就會打起戰爭遊戲。全城都在下注。</div>';
        if (WH.melee && WH.melee.cur) {
          const C = WH.melee.cur;
          h += `<div class="wtile hot"><b class="red">【大亂戰】進行中（${C.st === 'ann' ? '預告中' : C.st === 'gather' ? '集合中' : '開打中'}・剩 ${mins(C.left)}）</b><span class="sp"></span><button class="btn small" data-tabgo="world">前往世界動態參戰 ›</button></div>`;
        }
        if (!WH.wars.length) h += '<div class="dim small pempty">現在沒有戰爭遊戲。眷族之間的緊張拉高後，全城會吵著下注。</div>';
        if (WH.pvp && WH.pvp.length) {
          const cd = WH.pvpCd > 0;
          h += `<div class="cardh">向其他眷族宣戰 <span class="dim small">${cd ? `下一次要等到第 ${WH.pvpCd} 天` : '每個人出陣一次，打倒對方越多人的一方贏'}</span></div>`;
          for (const t of WH.pvp) h += `<div class="row"><b>${esc(t.n)}</b><span class="dim small">${t.pcs.map(esc).join('、')}</span><span class="sp"></span><button class="btn small danger-b" data-wa="w_pvp" data-wk="${esc(t.k)}" ${dis(!town || cd || t.busy)}>宣戰</button></div>`;
        }
        for (const w of WH.wars) {
          h += `<div class="wwar ${w.phase}"><div class="wch"><b>${esc(w.aN)}</b><span class="dim">vs</span><b>${esc(w.bN)}</b><span class="sp"></span><span class="small">${esc(w.rule)}</span></div><div class="dim small">${esc(w.cause)}・${esc(w.ruleD)}</div>`;
          if (w.phase === 'done') h += w.win ? `<div class="small">結果：<b class="gold">${esc(w.win)}</b> 獲勝</div>` : '<div class="small dim">不分勝負</div>';
          else if (w.pc) h += `<div class="small red">${w.mine ? '你的眷族的戰爭！' : '牽涉到冒險者的戰爭遊戲'}・${{ ask: '等待回應', prep: '準備中', fight: '開戰中' }[w.phase]}・剩 ${mins(w.left)}・賭注 ₣${fmt(w.prize)}</div>`;
          if (w.canSign) h += `<div class="row"><button class="btn small" data-wa="w_warsign">${w.signed ? '取消報名' : '報名'}</button><span class="dim small">${w.signed ? '已報名：開戰後回到地面就會走進鬥技場。' : '人在地下城也能先報名，開戰後回到地面就會出陣。'}</span></div>`;
          if (w.pvp && w.phase !== 'done') {
            if (w.score) h += `<div class="small">比分：${esc(w.aN)} <b>${w.score.a == null ? '—' : w.score.a + '/5'}</b> ／ ${esc(w.bN)} <b>${w.score.b == null ? '—' : w.score.b + '/5'}</b></div>`;
            if (w.phase !== 'fight' && w.odds) {
              h += `<div class="small">賠率：${esc(w.aN)} <b>${w.odds.a}</b> ／ ${esc(w.bN)} <b>${w.odds.b}</b>${w.pa != null ? `<span class="gold">（赫爾墨斯的內幕：${esc(w.aN)} 勝率 ${w.pa}%）</span>` : ''}・開戰就截止</div>`;
              if (w.bet) h += `<div class="small green">你押了 ${esc(w.bet.side === 'a' ? w.aN : w.bN)} ₣${fmt(w.bet.n)}（賠率 ${w.bet.odds}）</div>`;
              else h += `<div class="row"><input id="wBet${w.id}" type="number" min="100" max="10000" step="100" placeholder="₣" class="winp"><button class="btn small" data-wa="bet" data-wid="${w.id}" data-wk="a">押 ${esc(w.aN)}</button><button class="btn small" data-wa="bet" data-wid="${w.id}" data-wk="b">押 ${esc(w.bN)}</button></div>`;
            } else if (w.bet) h += `<div class="small green">你押了 ${esc(w.bet.side === 'a' ? w.aN : w.bN)} ₣${fmt(w.bet.n)}</div>`;
          }
          if (w.live && w.live.length) h += `<div class="wlive small">${w.live.slice().reverse().map((e) => `<div><span class="dim">${String(e.t).padStart(2, '0')}時</span> ${esc(e.s)}</div>`).join('')}</div>`;
          if (!w.pc && w.phase !== 'done') {
            h += `<div class="small">賠率：${esc(w.aN)} <b>${w.odds.a}</b> ／ ${esc(w.bN)} <b>${w.odds.b}</b>${w.pa != null ? `<span class="gold">（赫爾墨斯的內幕：${esc(w.aN)} 勝率 ${w.pa}%）</span>` : ''}・${mins(w.left)}後開打</div>`;
            if (w.bet) h += `<div class="small green">你押了 ${esc(w.bet.side === 'a' ? w.aN : w.bN)} ₣${fmt(w.bet.n)}（賠率 ${w.bet.odds}）</div>`;
            else h += `<div class="row"><input id="wBet${w.id}" type="number" min="100" max="10000" step="100" placeholder="₣" class="winp"><button class="btn small" data-wa="bet" data-wid="${w.id}" data-wk="a">押 ${esc(w.aN)}</button><button class="btn small" data-wa="bet" data-wid="${w.id}" data-wk="b">押 ${esc(w.bN)}</button></div>`;
          }
          h += '</div>';
        }
        return h;
      }
      case 'shop': {
        const S = WH.shop;
        let h = `<div class="chips wsubs"><button class="chip ${cshopSub === 'food' ? 'on' : ''}" data-cshopsub="food">🍲 料理與藥水</button>
          <button class="chip ${cshopSub === 'mw' ? 'on' : ''}" data-cshopsub="mw">⚔️ 魔劍專櫃</button>
          <button class="chip ${cshopSub === 'forge' ? 'on' : ''}" data-cshopsub="forge">🔨 眷族訂做工房</button></div>`;
        if (!town) h += '<div class="warn">要在地面才能去店家。</div>';
        if (cshopSub === 'food') {
          h += `<div class="cardh">料理 <span class="dim small">吃飽了再下去，撐得到回來為止。</span></div>`;
          h += WH.meals.map((m) => `<div class="grow"><div><b>${esc(m.n)}</b><div class="dim small">${esc(m.d)}${m.fam ? '・限德米特眷族' : ''}</div></div><div class="gact"><button class="btn small" data-wa="w_meal" data-wk="${m.k}" ${dis(!town || !m.ok || v.money < m.cost, !town ? '要在地面才能吃' : !m.ok ? '只有德米特眷族的成員能點' : '法利不夠')}>吃 ₣${fmt(m.cost)}</button></div></div>`).join('');
          if (WH.xenosGifts) {
            h += `<div class="cardh">帶下去的小禮物 <span class="dim small">給地城深處認得你的朋友。每種最多 3 份。</span></div>`;
            h += WH.xenosGifts.map((g) => `<div class="grow"><div><b>${esc(g.n)}</b>${g.have ? ` <span class="gold small">×${g.have}</span>` : ''}<div class="dim small">${esc(g.d)}</div></div><div class="gact"><button class="btn small" data-wa="w_carry" data-wk="${g.k}" ${dis(!town || v.money < g.cost || g.have >= 3, !town ? '要在地面才能買' : g.have >= 3 ? '最多帶 3 份' : '法利不夠')}>買 ₣${fmt(g.cost)}</button></div></div>`).join('');
          }
          h += `<div class="cardh">米亞赫藥草堂</div>` + (S.pot ? `<div class="grow"><div><b>回復藥水</b> <span class="dim small">₣${S.pot}（一般店 ₣40）</span></div><div class="gact"><input id="wPotN" type="number" min="1" value="10" class="winp"><button class="btn small" data-wa="pot" ${town ? '' : NT}>買</button></div></div>` : '<div class="dim small">只賣給米亞赫眷族的成員和聲望 40 以上的熟客。</div>');
          h += `<div class="cardh">迪安凱特治療院</div>` + (S.hipot ? `<div class="grow"><div><b>高等回復藥</b> <span class="dim small">₣${fmt(S.hipot)}${S.hipotK === 'm' ? '（成員價）' : S.hipotK === 'f' ? '（熟客價）' : ''}・HP 25% 以下自動喝、回 60%・最多帶 10 瓶</span></div><div class="gact"><button class="btn small" data-wa="w_hipot" data-wk="1" ${town ? '' : 'disabled title="要在地面才能買"'}>買 1 瓶 ₣${fmt(S.hipot)}</button><button class="btn small" data-wa="w_hipot" data-wk="3" ${town ? '' : 'disabled title="要在地面才能買"'}>3 瓶 ₣${fmt(S.hipot * 3)}</button></div></div>` : '<div class="dim small">高等回復藥只賣給迪安凱特眷族的成員和聲望 40 以上的熟客。</div>');
        } else if (cshopSub === 'mw') {
          h += '<div class="cardh">赫菲斯托斯魔劍專櫃</div>';
          if (S.msw) { const M = S.msw, full = M.have.length >= M.max;
            h += `<div class="dim small">工房角落的架子上擺著幾把刻了紋路的劍。「魔劍。揮一下就會碎，價錢可不會。」${M.have.length ? `身上：${esc(M.have.join('、'))}` : ''}</div>`;
            h += Object.entries(M.g).map(([g, G]) => `<div class="grow"><div><b>${esc(G.n)}</b> <span class="dim small">₣${fmt(G.cost)}・一次性・整片 ${fmt(G.dmg)} 點屬性傷害</span></div><div class="gact">${Object.entries(M.el).map(([el, n]) => `<button class="btn small" data-wa="msw_buy" data-wk="${g}" data-wid="${el}" ${dis(!town || full || v.money < G.cost, !town ? '要在地面才能買' : full ? `最多帶 ${M.max} 把` : '法利不夠')}>${n}</button>`).join('')}</div></div>`).join(''); }
          if (S.mw) { const M = S.mw; mwV = M;
            h += `<div class="cardh mt">可反覆修理的魔劍武器</div><div class="dim small">架子最上面一層掛著幾把劍柄纏了紅布的劍。「這些是拿來用的魔劍——好好用，裂了拿回來修。」</div><div class="grow"><div class="dim small">武器種類</div><div class="gact"><select id="wMwSub" class="winp">${M.subs.map((x) => `<option value="${x.k}"${x.k === mwSub ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select></div></div>`;
            h += Object.entries(M.g).map(([g, G]) => `<div class="grow"><div><b>${esc(G.n)}（武器）</b> <span class="dim small">普攻帶屬性・每 ${G.cd} 秒左右放一發攻擊力 ×${G.k} 的整片魔法・${G.dur} 發後要送修</span><div class="small" data-mwg="${g}">${mwLine(G)}</div></div><div class="gact">${Object.entries(M.el).map(([el, n]) => `<button class="btn small" data-wa="mw_buy" data-wk="${g}" data-wid="${el}" ${dis(!town, '要在地面才能買')}>${n}</button>`).join('')}</div></div>`).join(''); }
        } else {
          const forge = (src, k, q, base) => k ? `<div class="dim small">${q}・第 ${S.band} 帶・每件 ₣${fmt(base * S.band * k * (1 - S.disc))}${S.disc ? `（本部鍛冶場折扣 ${S.disc * 100}%）` : ''}${src === 'heph' ? '・8% 機率打出名品' : ''}</div><div class="wforge">${S.slots.map((s) => `<button class="btn small" data-wa="w_forge" data-wk="${s}" data-wid="${src}" data-wl="${esc(`${S.slotN[s]}（${q}）・₣${fmt(base * S.band * k * (1 - S.disc))}`)}" ${dis(!town || v.money < base * S.band * k * (1 - S.disc), !town ? '要在地面才能訂做' : '法利不夠')}>${esc(S.slotN[s])}</button>`).join('')}</div>` : '';
          h += `<div class="cardh">赫菲斯托斯眷族的工房</div>` + (S.heph ? forge('heph', S.heph, '訂做極品', 3000) : '<div class="dim small">只替成員和聲望 50 以上的人打造（外人價格加倍）。</div>');
          h += `<div class="cardh mt">戈布紐眷族的老工房</div>` + (S.goib ? forge('goib', S.goib, '訂做上品', 1200) : '<div class="dim small">只替成員和聲望 30 以上的人打造。</div>');
        }
        return h;
      }
    }
    return '';
  }
  // ---------------- 戰場重播（兩方的戰爭遊戲、三到四方的大亂戰共用）----------------
  // 使用者 12-08：「要看得到打鬥過程的場景，這時誰在哪處跟對方戰鬥、誰攻擊了誰」
  // SC：{ u: [{ n, s 陣營, lv, r 位置, c 指揮官, p 冒險者 }], f: [{ h 血量%, l 哪一路, a: [[出手, 對象, 0 攻擊／1 打倒／2 治療]] }] }
  const SCN = {}, SIDE_C = ['bs-c0', 'bs-c1', 'bs-c2', 'bs-c3'];
  function sceneHtml(id, SC, names, mine, title) {
    if (!SC || !SC.f || !SC.f.length) return '';
    const st = SCN[id] && SCN[id].SC === SC ? SCN[id] : (SCN[id] = { SC, names, mine, f: 0, t: null, sides: [...new Set(SC.u.map((u) => u.s))].sort((x, y) => (x === mine ? -1 : y === mine ? 1 : 0)) });
    st.names = names; st.mine = mine;
    return `<div class="bscene" id="bs-${id}">${title ? `<div class="small dim">${esc(title)}</div>` : ''}<div class="bslegend small">${st.sides.map((k, i) => `<span class="${SIDE_C[i]}">■ ${esc(names[k] || k)}${k === mine ? '（我方）' : ''}</span>`).join('')}</div>
      <div class="bsfield" data-bsf="${id}">${sceneField(st)}</div>
      <div class="row bsctl"><button class="btn small" data-bsc="${id}:first" title="開戰">⏮</button><button class="btn small" data-bsc="${id}:prev">◀</button><button class="btn small primary" data-bsc="${id}:play">${st.t ? '⏸' : '▶'}</button><button class="btn small" data-bsc="${id}:next">▶|</button><button class="btn small" data-bsc="${id}:last" title="結果">⏭</button>
        <input type="range" min="0" max="${SC.f.length - 1}" value="${st.f}" data-bsr="${id}" class="bsrange"><span class="dim small" data-bsn="${id}">${st.f ? `第 ${st.f} / ${SC.f.length - 1} 回合` : '布陣'}</span></div>
      <div class="bstick small" data-bst="${id}">${sceneTick(st)}</div></div>`;
  }
  function sceneField(st) {
    const SC = st.SC, F = SC.f[st.f], LN = SC.ln || ['左翼', '中央', '右翼'];
    const act = new Map(), hit = new Map();
    for (const [a, b, k] of F.a) { act.set(a, Math.max(act.get(a) || 0, k === 2 ? .5 : 1)); hit.set(b, Math.max(hit.get(b) || 0, k)); }
    let h = '';
    for (let ln = 0; ln < 3; ln++) {
      h += `<div class="bslane"><div class="bsln">${LN[ln]}</div><div class="bssides">`;
      st.sides.forEach((k, si) => {
        const us = SC.u.map((u, i) => i).filter((i) => SC.u[i].s === k && F.l[i] === ln).sort((x, y) => (F.h[y] > 0) - (F.h[x] > 0) || (SC.u[y].lv - SC.u[x].lv));
        h += `<div class="bsside ${SIDE_C[si]}">${us.map((i) => { const u = SC.u[i], hp = F.h[i], dn = hp <= 0, hk = hit.get(i);
          return `<div class="bsu ${dn ? 'down' : ''} ${act.has(i) ? 'atk' : ''} ${hk === 1 ? 'killed' : hk === 2 ? 'healed' : hk === 0 ? 'hit' : ''} ${u.p ? 'pc' : ''}" data-bsi="${i}" title="${esc(u.n)} Lv.${u.lv}${u.c ? '・指揮官' : ''}"><span class="bsn">${u.c ? '★' : ''}${esc(u.n)}</span><span class="bslv">${u.lv}</span><i style="width:${hp}%"></i></div>`; }).join('') || '<span class="dim small">—</span>'}</div>`;
      });
      h += '</div></div>';
    }
    return h + '<svg class="bsarrows"></svg>';
  }
  function sceneTick(st) {
    const SC = st.SC, F = SC.f[st.f], LN = SC.ln || ['左翼', '中央', '右翼'];
    if (!st.f) return `<div class="dim">${SC.ln ? '雙方的代表在場邊等著上場。' : `雙方在${st.sides.length > 2 ? '古戰場上' : '戰場兩端'}排好了陣。`}</div>`;
    const sn = (k) => { const si = st.sides.indexOf(k); return `<span class="${SIDE_C[si]}">${esc(st.names[k] || k)}</span>`; };
    const nm = (i) => { const u = SC.u[i], si = st.sides.indexOf(u.s); return `<span class="${SIDE_C[si]}">${u.c ? '★' : ''}${esc(u.n)}</span>`; };
    const L = [...F.a].sort((x, y) => y[2] % 2 - x[2] % 2);
    const kills = L.filter((x) => x[2] === 1), hits = L.filter((x) => x[2] === 0), heals = L.filter((x) => x[2] === 2);
    // 交手改小隊彙總；擊殺仍點名
    let h = kills.slice(0, 6).map(([a, b]) => `<div class="bsk">【${LN[F.l[a]]}】${nm(a)} 打倒了 ${nm(b)}！</div>`).join('');
    const sq = new Map();
    for (const [a, b] of hits) {
      const ua = SC.u[a], ub = SC.u[b], key = `${ua.s}|${F.l[a]}|${ub.s}`;
      const cur = sq.get(key) || { a: ua.s, b: ub.s, lane: F.l[a], n: 0 }; cur.n++; sq.set(key, cur);
    }
    h += [...sq.values()].sort((x, y) => y.n - x.n).slice(0, 6).map((g) => `<div>【${LN[g.lane]}】${sn(g.a)}小隊 → ${sn(g.b)}小隊（${g.n} 下）</div>`).join('');
    if (heals.length) h += `<div class="dim">${heals.slice(0, 3).map(([a, b]) => `${nm(a)} 治療了 ${nm(b)}`).join('、')}${heals.length > 3 ? ' 等' : ''}</div>`;
    const alive = st.sides.map((k, si) => `<span class="${SIDE_C[si]}">${esc(st.names[k] || k)} ${SC.u.filter((u, i) => u.s === k && F.h[i] > 0).length}</span>`).join('・');
    return h + `<div class="dim">還站著：${alive}</div>`;
  }
  // 箭頭：同路小隊→對方小隊合併成一條粗線（不再一人一條蜘蛛網）
  function sceneArrows(id) {
    const st = SCN[id], box = document.querySelector(`[data-bsf="${id}"]`); if (!st || !box) return;
    const svg = box.querySelector('.bsarrows'); if (!svg) return;
    const R0 = box.getBoundingClientRect(), F = st.SC.f[st.f];
    const pos = (i) => { const e = box.querySelector(`[data-bsi="${i}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - R0.left, r.top + r.height / 2 - R0.top]; };
    const mid = (ids) => {
      const P = ids.map(pos).filter(Boolean); if (!P.length) return null;
      return [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
    };
    svg.setAttribute('width', R0.width); svg.setAttribute('height', R0.height);
    let h = '<defs><marker id="bsm0" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="currentColor"/></marker></defs>';
    const G = new Map();
    for (const [a, b, k] of F.a || []) {
      if (k === 2) continue; // 治療不畫線，交給文字列
      const ua = st.SC.u[a], ub = st.SC.u[b]; if (!ua || !ub) continue;
      const key = `${ua.s}|${F.l[a]}|${ub.s}|${F.l[b]}`;
      const cur = G.get(key) || { as: ua.s, bs: ub.s, al: F.l[a], bl: F.l[b], ai: [], bi: [], kill: 0, n: 0 };
      cur.ai.push(a); cur.bi.push(b); cur.n++; if (k === 1) cur.kill++; G.set(key, cur);
    }
    const rows = [...G.values()].sort((x, y) => y.kill - x.kill || y.n - x.n).slice(0, 12);
    for (const g of rows) {
      const p = mid(g.ai), q = mid(g.bi); if (!p || !q) continue;
      const si = st.sides.indexOf(g.as);
      h += `<line class="bsa bsa-sq ${SIDE_C[si]} ${g.kill ? 'k' : ''}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" marker-end="url(#bsm0)"/>`;
    }
    svg.innerHTML = h;
  }
  function sceneDraw(id) {
    const st = SCN[id]; if (!st) return;
    const f = document.querySelector(`[data-bsf="${id}"]`); if (!f) { clearInterval(st.t); st.t = null; return; }
    f.innerHTML = sceneField(st);
    const t = document.querySelector(`[data-bst="${id}"]`); if (t) t.innerHTML = sceneTick(st);
    const r = document.querySelector(`[data-bsr="${id}"]`); if (r) r.value = st.f;
    const n = document.querySelector(`[data-bsn="${id}"]`); if (n) n.textContent = st.f ? `第 ${st.f} / ${st.SC.f.length - 1} 回合` : '布陣';
    const pb = document.querySelector(`[data-bsc="${id}:play"]`); if (pb) pb.textContent = st.t ? '⏸' : '▶';
    requestAnimationFrame(() => sceneArrows(id));
  }
  function sceneStep(id, how) {
    const st = SCN[id]; if (!st) return; const N = st.SC.f.length - 1;
    if (how === 'play') { if (st.t) { clearInterval(st.t); st.t = null; } else { if (st.f >= N) st.f = 0; st.t = setInterval(() => { st.f++; if (st.f >= N) { st.f = N; clearInterval(st.t); st.t = null; } sceneDraw(id); }, 1100); } }
    else { clearInterval(st.t); st.t = null; st.f = how === 'first' ? 0 : how === 'last' ? N : how === 'prev' ? Math.max(0, st.f - 1) : how === 'next' ? Math.min(N, st.f + 1) : Math.max(0, Math.min(N, +how)); }
    sceneDraw(id);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-bsc]'); if (!b) return; const [id, how] = b.dataset.bsc.split(':'); sceneStep(id, how); });
  document.addEventListener('input', (e) => { const r = e.target.closest && e.target.closest('[data-bsr]'); if (r) sceneStep(r.dataset.bsr, r.value); });
  // 畫面重畫之後補上箭頭
  new MutationObserver(() => { for (const id of Object.keys(SCN)) { const f = document.querySelector(`[data-bsf="${id}"]`); if (f && !f.dataset.drawn) { f.dataset.drawn = 1; requestAnimationFrame(() => sceneArrows(id)); } } }).observe(document.body, { childList: true, subtree: true });
  OI.sceneHtml = sceneHtml;

  // ---------------- W4 全員戰的戰報（三路同時看，可以一回合一回合重播）----------------
  let massR = null, massT = null, massId = null;
  function massBody(M, r) {
    const S = M.snaps[Math.max(0, Math.min(M.snaps.length - 1, r - 1))] || { lanes: [{ a: 0, b: 0 }, { a: 0, b: 0 }, { a: 0, b: 0 }] };
    const LN = ['左翼', '中央', '右翼'], A0 = M.units.filter((u) => u.side === 'a'), B0 = M.units.filter((u) => u.side === 'b');
    const tot = (L, i) => L.filter((u) => u.lane === i).reduce((x, u) => x + u.maxhp, 0) || 1;
    let h = `<div class="wmlanes">${S.lanes.map((l, i) => {
      const ha = r ? Math.round((l.ah || 0) / tot(A0, i) * 100) : 100, hb = r ? Math.round((l.bh || 0) / tot(B0, i) * 100) : 100;
      const aWho = (l.aWho || []).map(esc).join('、') || '（無人）';
      const bWho = (l.bWho || []).map(esc).join('、') || '（無人）';
      return `<div class="wmlane"><div class="wml"><span class="dim small">${LN[i]}</span><div class="wmbar me"><i style="width:${hb}%"></i></div><b class="${l.b < l.a / 2 ? 'red' : ''}">${r ? l.b : B0.filter((u) => u.lane === i).length}</b><span class="dim">對</span><b class="${l.a < l.b / 2 ? 'green' : ''}">${r ? l.a : A0.filter((u) => u.lane === i).length}</b><div class="wmbar foe"><i style="width:${ha}%"></i></div></div>
        <div class="wmwho"><span class="me">我方：${bWho}</span><span class="foe">對方：${aWho}</span></div></div>`;
    }).join('')}</div>`;
    if (M.mode === 'siege') h += `<div class="small dim">城堡的旗子 ${pbar(S.flag == null ? 100 : S.flag, 'o')}</div>`;
    // 這一回合誰打了誰（優先用 acts；舊戰報沒有就從 log 抽）
    const acts = (M.acts || []).filter((a) => a.r === r);
    if (acts.length) {
      h += `<div class="wmscene small">${acts.map((a) => {
        const verb = a.kill ? '打倒了' : '攻向';
        const who = a.side === 'b'
          ? `<b>${esc(a.an)}</b> ${verb} ${esc(a.bn)}`
          : `${esc(a.an)} ${verb} <b>${esc(a.bn)}</b>`;
        return `<div class="wmact ${a.kill ? 'kill' : 'hit'}">【${LN[a.lane] || ''}】${who}${a.kill ? '！' : '。'}</div>`;
      }).join('')}</div>`;
    } else {
      const scene = (M.log || []).filter((l) => l.r === r && (l.c === 'hit' || l.c === 'hot' || /攻向|打倒/.test(l.s || '')));
      h += `<div class="wmscene small">${scene.length
        ? scene.map((l) => `<div class="wmact ${l.c === 'hot' ? 'kill' : 'hit'}">${esc(l.s)}</div>`).join('')
        : '<div class="dim">這一回合雙方在對峙，還沒打出決定性的一擊。</div>'}</div>`;
    }
    const L = (M.log || []).filter((l) => l.r === r);
    const fall = L.length ? L : (M.log || []).filter((l) => l.r <= r).slice(-8);
    h += `<div class="wmlog small">${fall.map((l) => `<div class="${l.c === 'hot' ? 'gold' : l.c === 'cmd' ? 'cyan' : l.c === 'hit' ? 'hit' : ''}">${l.r ? `<span class="dim">${l.r}</span> ` : ''}${esc(l.s)}</div>`).join('') || '<div class="dim">這一回合沒有特別戰況。</div>'}</div>`;
    return h;
  }
  function massHtml(M) {
    if (massId !== M.id) { massId = M.id; massR = M.rounds; }
    return `<div class="cardh">上一場戰爭遊戲 <span class="dim small">第 ${M.day} 天・${esc(M.ruleN)}・對 ${esc(M.aN)}</span><span class="sp"></span><b class="${M.won ? 'green' : 'red'}">${M.won ? '勝利' : '敗北'}</b></div>
      <div class="wmass"><div class="small">我方「${esc(M.strat.b.n)}」對 對方「${esc(M.strat.a.n)}」・${M.rounds} 回合${M.mvp ? `・MVP <b class="gold">${esc(M.mvp.n)}</b>（打倒 ${M.mvp.kills} 人）` : ''}</div>
      <div class="small dim wmhead"><span>我方 ${esc(M.bN)}</span><span class="sp"></span><span>${esc(M.aN)}</span></div>
      ${M.scene ? sceneHtml('mass' + M.id, M.scene, { a: M.aN, b: M.bN }, 'b', '戰場重播：每一回合誰在哪一路、誰打了誰') + '<details class="small"><summary>文字戰報</summary>' : ''}<div id="wMassBody">${massBody(M, massR)}</div>
      <div class="row"><button class="btn small" data-mass="play">▶ 重播</button><button class="btn small" data-mass="end">看結果</button><span class="dim small" id="wMassR">第 ${massR} / ${M.rounds} 回合</span></div>${M.scene ? '</details>' : ''}</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-mass]'); if (!b) return;
    const M = WH && WH.my && WH.my.lastMass; if (!M) return;
    clearInterval(massT);
    const draw = () => { const el = document.getElementById('wMassBody'); if (el) el.innerHTML = massBody(M, massR); const t = document.getElementById('wMassR'); if (t) t.textContent = `第 ${massR} / ${M.rounds} 回合`; };
    if (b.dataset.mass === 'end') { massR = M.rounds; draw(); return; }
    massR = 0; draw();
    massT = setInterval(() => { massR++; draw(); if (massR >= M.rounds) clearInterval(massT); }, 700);
  });
  function npcCard(n, town, tav, inline, didChat) {
    const br = OI.bondOf ? OI.bondOf(n.id) : null;
    const hasSt = br && br.nextStory;
    return `<div class="wncard ${n.dead ? 'dead' : ''} ${inline ? 'inline' : ''}"><div class="wch"><b>${br && br.isLover ? '💍 ' : ''}${esc(n.n)}</b>${n.alias ? `<span class="walias">『${esc(n.alias)}』<span class="dim small">${esc(n.ruby || '')}</span></span>` : ''}${br && br.isLover ? '<span class="bpill pink">誓約戀人</span>' : br && br.tierLv >= 2 ? `<span class="bpill ${br.tierLv >= 3 ? 'gold' : 'ok'}">${esc(br.tierN)}</span>` : ''}<span class="sp"></span>${OI.lvb(n.lv, n.tier || 0)}${inline ? '<button class="x" data-wnpc-close="1" title="收起" aria-label="收起">×</button>' : ''}</div>
      <div class="dim small">${esc(n.fam)}・${n.race ? esc(n.race) + '・' : ''}${esc(n.wt)}${n.rn ? `（${esc(n.rn)}）` : ''}・${esc(n.pers)}・${esc(n.st)}・最深 B${n.best}${n.cmd != null ? `・指揮 ${n.cmdR}` : ''}</div>
      ${n.sig ? `<div class="small gold">個性技「${esc(n.sig)}」</div><div class="dim small">${esc(n.sigD || '')}</div>` : ''}
      <div class="small">${esc(n.style)}</div><div class="wq">「${esc(n.intro)}」</div>
      ${n.dead ? '' : `<div class="small">偉業 ${n.prog == null ? '<span class="dim">已到頂</span>' : `${pbar(n.prog, 'o')} <span class="dim">${n.prog}%（到 Lv.${n.lv + 1}）</span>${n.prog >= 90 ? ' <span class="gold small" title="酒館裡大概很快會有人提起這名字">快升級了</span>' : ''}`}${n.upNew != null ? ` <span class="gold">${n.upNew ? `${n.upNew} 天前` : '今天'}剛升上 Lv.${n.lv}</span>` : ''}</div>`}
      ${n.lvHist && n.lvHist.length ? `<div class="dim small">升級紀錄：${n.lvHist.map(([lv, d]) => `第 ${d} 天 Lv.${lv}`).join('・')}</div>` : ''}
      <div class="small">好感度 ${bar(n.aff)} <b class="${n.aff < 0 ? 'red' : n.aff >= 60 ? 'green' : ''}">${n.aff}</b> ${affTxt(n.aff)}${n.mine ? ' <span class="green">家人</span>' : ''}${br && br.heart > 0 ? `・<span class="pink-t">心動 ${br.heart}</span>` : ''}</div>
      ${n.dead ? '' : `<div class="row">${tav ? `<button class="btn small" data-wa="w_chat" data-wid="${n.id}" ${dis(didChat, '今天已經聊過近況了')}>💬 聊兩句</button><button class="btn small" data-wa="w_treat" data-wid="${n.id}">請喝一杯（₣80）</button><button class="btn small" data-wa="w_treat" data-wid="${n.id}" data-wk="gift">送禮（₣600）</button><button class="btn small" data-wa="w_invite" data-wid="${n.id}" ${dis(n.aff < 60 || n.mine, n.mine ? '已經是家人了' : '好感度 60 以上才能邀請')}>邀請入團</button>` : ''}
        ${hasSt ? `<button class="btn small primary b-glow" data-wa="bond_story" data-wid="${n.id}" data-wk="${hasSt}" ${dis(!town, '回地面再靜心長談')}>✨ 深度長談</button>` : ''}
        ${br && n.aff >= 30 ? `<button class="btn small" data-wa="bond_open" data-wid="${n.id}">💞 羈絆</button>` : ''}
        <button class="btn small" data-wa="w_date" data-wid="${n.id}" ${dis(n.aff < 30 || n.stK === 'hurt' || n.stK === 'exp', n.aff < 30 ? '好感度 30 以上才約得到' : n.stK === 'hurt' ? '對方在養傷' : '對方在遠征')}>約一起下地城</button></div>`}</div>`;
  }

  // ---------------- 按鈕 ----------------
  document.body.addEventListener('click', (e) => {
    if (e.target.closest('[data-mlfocus]')) {
      const panel = document.querySelector('.mlfield, .wfield');
      if (panel && !panel.hidden) { panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); panel.classList.add('mlflash'); setTimeout(() => panel.classList.remove('mlflash'), 900); }
      else { const tb = document.querySelector('#tabs [data-tab=world]'); if (tb) tb.click(); }
      return;
    }
    const nf = e.target.closest('[data-nf]'); if (nf) { newsF = nf.dataset.nf; try { localStorage.setItem('oi_newsf', newsF); } catch (_) { /* */ } OI.rerender(); return; }
    const sub = e.target.closest('[data-wsub]');
    if (sub) {
      if (sub.dataset.wsub === 'shop') { const b = document.querySelector('#tabs [data-tab=cshop]'); if (b) b.click(); return; }
      if (sub.dataset.wsub === 'market') { const b = document.querySelector('#tabs [data-tab=cmkt]'); if (b) b.click(); return; }
      citySub = sub.dataset.wsub; try { localStorage.setItem('oi_citysub', citySub); } catch (_) {} OI.rerender(); return;
    }
    const fs_ = e.target.closest('[data-fsub]');
    if (fs_) { famSub = fs_.dataset.fsub; try { localStorage.setItem('oi_famsub', famSub); } catch (_) { /* */ } OI.rerender(); return; }
    const ms_ = e.target.closest('[data-memsub]'); if (ms_) { memSub = ms_.dataset.memsub; OI.rerender(); return; }
    const ws_ = e.target.closest('[data-worldsub]'); if (ws_) { worldSub = ws_.dataset.worldsub; OI.rerender(); return; }
    const bs_ = e.target.closest('[data-bntsub]'); if (bs_) { bountySub = bs_.dataset.bntsub; OI.rerender(); return; }
    const cs_ = e.target.closest('[data-cshopsub]'); if (cs_) { cshopSub = cs_.dataset.cshopsub; try { localStorage.setItem('oi_cshopsub', cshopSub); } catch (_) {} OI.rerender(); return; }
    const rf = e.target.closest('[data-wrf]'); if (rf) { rosterF = rf.dataset.wrf; rosterPage = 0; OI.rerender(); return; }
    const rp = e.target.closest('[data-wrp]'); if (rp && !rp.disabled) { rosterPage = Math.max(0, rosterPage + +rp.dataset.wrp); OI.rerender(); return; }
    const mh = e.target.closest('[data-mkhave]'); if (mh) { mktHave = !mktHave; OI.rerender(); return; }
    if (e.target.closest('[data-wnpc-close]')) { selNpc = null; OI.rerender(); return; }
    const np = e.target.closest('[data-wnpc]');
    if (np && !e.target.closest('button')) {
      selNpc = selNpc === np.dataset.wnpc && citySub === 'roster' ? null : np.dataset.wnpc;
      citySub = 'roster';
      if (rosterF === 'rank') rosterF = 'known';
      if (curTab() !== 'city') { const tb2 = document.querySelector('#tabs [data-tab=city]'); if (tb2) tb2.click(); }
      OI.rerender(); return;
    }
    const b = e.target.closest('[data-wa]'); if (!b || b.disabled) return;
    const d = b.dataset, a = d.wa;
    switch (a) {
      case 'hide': if (OI.V && OI.V.world.war) hidden.war = OI.V.world.war.id; modal.hidden = true; mine.town = ''; return;
      case 'unhide': hidden.war = null; mine.modal = ''; return;
      case 'donate': { const n = +($('wDon') || {}).value || 0; if (n > 0 && confirm(`捐 ₣${fmt(n)} 給眷族資金？\n捐了就拿不回來。`)) cmd('w_donate', { n }); return; }
      case 'pot': return cmd('w_pot', { n: +($('wPotN') || {}).value || 1 });
      case 'bet': { const n = +(document.getElementById('wBet' + d.wid) || {}).value || 0; if (n >= 100) cmd('w_bet', { war: d.wid, side: d.wk, n }); else OI.toast('至少押 ₣100。'); return; }
      case 'w_pick': { const f = ((OI.V && OI.V.world && OI.V.world.pick) || []).find((x) => x.k === d.wk); if (confirm(`加入${f ? f.n : '這個眷族'}，接受${f ? f.god : '主神'}的恩惠？\n之後可以改宗，但改宗會讓原本的主神難過（聲望下降）。`)) cmd('w_pick', { fam: d.wk }); return; }
      case 'w_convert': if (confirm(`改宗到${famName(d.wk)}？\n原本的主神會很難過（對原眷族聲望 −20），3 個世界日內不能再改。`)) cmd('w_convert', { fam: d.wk }); return;
      case 'w_trial': if (confirm(`挑戰${famName(d.wk)}的入團考驗？\n在鬥技場連戰 3 場，對手是他們的成員。倒下就失敗（會被抬回去）。`)) cmd('w_trial', { fam: d.wk }); return;
      case 'w_home': return cmd('w_home', { k: d.wk });
      case 'w_whim': { const last = (OI.V && OI.V.world && OI.V.world.devLast) || (OI.V && OI.V.devLast); if (d.wk === 'redev' && !confirm(`花 5 點神意點重選${last ? `「${last}」` : '最近一個發展能力'}？\n鍛冶／調合已做的成品不會回收。`)) return; return cmd('w_whim', { k: d.wk }); }
      case 'w_party': if (OI.openPartyForm) OI.openPartyForm(); return;
      case 'w_pexp': { const to = +($('wPxTo') || {}).value, sup = +($('wPxSup') || {}).value || 0, corps = +($('wPxCorps') || {}).value || 0; const P = OI.V && OI.V.world && OI.V.world.pexp;
        const kit = [...document.querySelectorAll('[data-kit]')].filter((i) => i.checked).map((i) => i.dataset.kit), tot = pxCalc() || 0;
        const kn = kit.map((k) => ((P && P.kit) || []).find((K) => K.k === k)).filter(Boolean).map((K) => K.n);
        if (confirm(`成立遠征：目標 B${to}，補給 ${sup} 份${kn.length ? `，帶${kn.join('、')}` : ''}，合計 ₣${fmt(tot)}（先從眷族資金付）？\n${((OI.V.px || {}).ids || []).length ? `隊員 ${(OI.V.px.ids || []).length} 位一起出發。` : '現在只有你一個人——要帶眷族的人，先按「招募隊員」。'}\n${corps ? `後援隊 ${corps} 人跟在後面。\n` : ''}${deadline(P, kit.includes('permit'))}倒下就失敗${kit.includes('flare') ? '（信號彈可以救一次）' : ''}，補給拿不回來。`)) cmd('w_pexp', { to, sup, corps, kit }); return; }
      case 'w_pexpq': if (confirm(d.wk === '1' ? '解散遠征？大家的遠征都會結束，剩下的補給拿不回來。' : '退出這支遠征？')) cmd('w_pexpq'); return;
      case 'w_pexpj': { const sup = +(document.getElementById('wPxJ' + d.wid) || {}).value || 0, e = OI.V?.world?.pexp?.open?.find(x => String(x.id) === d.wid);
        if (confirm(`加入這支遠征${sup ? `，多帶 ${sup} 份補給` : ''}？${e?.left != null ? `\n期限剩約現實 ${e.left} 分鐘，離線也照走。` : ''}`)) cmd('w_pexpj', { id: d.wid, sup }); return; }
      case 'w_job': return cmd('w_job', { id: d.wid, job: d.wk });
      case 'w_hire': case 'w_reject': return cmd(a, { id: d.wid });
      case 'w_reject_all': if (confirm(`一次婉拒現在所有應徵者（${d.wk} 人）？`)) cmd('w_reject_all'); return;
      case 'w_dismiss': if (confirm(`請 ${d.wk} 離開眷族？\n他會改宗到別的小眷族，對你的好感度會下降。`)) cmd('w_dismiss', { id: d.wid }); return;
      case 'w_scout': if (confirm(`花 ₣${fmt(+d.wc)} 透過「${d.wn}」找人？\n先從眷族資金扣，不夠的自己出。`)) cmd('w_scout', { k: d.wk }); return;
      case 'w_scout10': if (confirm(`最多花 ₣${fmt(+d.wc * 10)} 透過「${d.wn}」找 10 次？\n先從眷族資金扣，不夠的自己出。中途錢不夠或住滿會停，並一次彙整結果。`)) cmd('w_scout10', { k: d.wk }); return;
      case 'w_recruit': if (confirm(`花 ₣${fmt(+d.wk)} 在公會貼招募告示？\n先從眷族資金扣，不夠的自己出。半天內會有人來應徵。`)) cmd('w_recruit'); return;
      case 'w_war': if (d.wk === 'refuse' && !confirm(`拒絕戰爭遊戲，賠 ₣${fmt(Math.round(((OI.V && OI.V.world.war) || {}).prize / 2 || 0))}？\n拒絕要付一半的賭注當賠款。`)) return; return cmd('w_war', { ans: d.wk });
      case 'w_nwsign': cmd('w_nwsign'); return;
      case 'w_warsign': cmd('w_warsign'); return;
      case 'w_nwgo': if (confirm('出陣？\n連打 5 場，倒下或離開就結束。每個人一場只能出陣一次。')) cmd('w_nwgo'); return;
      case 'w_pvp': if (confirm('代表眷族宣戰？\n對方可以拒絕（付一半賭注給你）。開戰後雙方每個人出陣一次，打倒對方越多人的一方贏，輸的一方付賭注。')) cmd('w_pvp', { k: d.wk }); return;
      case 'w_warsend': if (confirm(`派${b.dataset.ace}出戰？\n眷族最強的三個家人會依序上場，連團長一起打。你自己這一場就不上了。`)) cmd('w_warsend'); return;
      case 'w_wargo': if (confirm('出陣？\n在鬥技場連打 5 場（最後一場是團長），倒下或離開就算輸。')) cmd('w_wargo'); return;
      case 'w_offer': return cmd('w_offer', { yes: d.wk === '1', ch: d.wch });
      case 'w_seen': return cmd('w_seen', { k: d.wk });
      case 'w_meal': lastMeal = d.wk || ''; try { localStorage.setItem('oi_lastmeal', lastMeal); } catch (_) {} return cmd(a, { k: d.wk, n: +d.wk || 1 });
      case 'w_sellhi': {
        const hi = (WH && WH.market ? WH.market : []).filter((r) => r.f && r.k >= 1.15 && r.have > 0);
        if (!hi.length) return;
        const tot = hi.reduce((s, r) => s + r.p * r.have, 0);
        if (!confirm(`賣掉目前漲價（≥+15%）的 ${hi.length} 種一般素材，共拿到 ₣${fmt(tot)}？\n（稀有素材不會動）`)) return;
        for (const r of hi) cmd('sellmat', { n: r.m });
        return;
      }
      case 'w_hipot': case 'w_carry': return cmd(a, { k: d.wk, n: +d.wk || 1 });
      case 'msw_buy': return cmd(a, { g: d.wk, el: d.wid });
      case 'sch_host': return cmd(a, { id: d.wid, k: d.wk });
      case 'sch_intern': if (d.wid === 'all') { if (confirm('帶今天來你家參訪的學生一起去實習？\n樓層照隊裡最低的上限；走得更深學生會折返，你倒下的話學生都會受傷。回到地面時結算。')) cmd('sch_intern', { id: 'all' }); return; } if ((OI.V && OI.V.world && OI.V.world.intern) || confirm('帶這個學生去實習？\n學生只能到指定的樓層；走得更深學生會折返，你倒下的話學生也會受傷。回到地面時結算。')) cmd(a, { id: d.wid }); return;
      case 'sch_mock': case 'sch_vet': case 'sch_pin': case 'sch_show': return cmd(a);
      case 'nm_hunt': return cmd(a, { id: d.wid });
      case 'cx_go': if (confirm('照指揮官的安排出發？\n費用先從眷族資金付，不夠的自己出。出發後全隊直接下到到過最深的樓層（遠征到過的也算）。')) cmd(a); return;
      case 'ac_quiz': return cmd(a, { i: +d.wid, pick: +d.wk });
      case 'ac_res': if (confirm(`把倉庫裡 ${Math.min(10, +d.wk || 0)} 種素材各捐一個給阿爾提納的學院？\n挑存量最多的那幾種，捐了就拿不回來。`)) cmd(a); return;
      case 'sch_lesson': return cmd(a, { k: d.wk, how: d.wid });
      case 'mw_buy': { const sub = mwSub, G = mwV; const cost = G ? G.g[d.wk].cost[sub] : 0; if (!confirm(`買一把${G ? G.el[d.wid] : ''}之${G ? G.g[d.wk].n : '魔劍'}（${sub && G ? G.subs.find((x) => x.k === sub).n : ''}）？₣${fmt(cost)}`)) return; return cmd(a, { g: d.wk, el: d.wid, sub }); }
      case 'w_forge': if (confirm(`訂做${d.wl || '一件裝備'}？`)) cmd('w_forge', { slot: d.wk, src: d.wid }); return;
      case 'w_treat': return cmd('w_treat', { id: d.wid, gift: d.wk === 'gift' });
      case 'w_round': return cmd('w_round');
      case 'w_chat': return cmd('w_chat', { id: d.wid });
      case 'bond_story': return OI.openBondStory && OI.openBondStory(d.wid, d.wk);
      case 'bond_open': { const tb = document.querySelector('#tabs [data-tab=bond]'); if (tb) tb.click(); return; }
      case 'w_invite': case 'w_date': case 'w_report': return cmd(a, { id: d.wid });
      case 'w_bclaim': return cmd('w_bclaim', { id: d.wid });
      case 'w_esc': return cmd('w_esc', { id: d.wid });
      case 'w_escq': if (confirm('放棄這個護衛委託？公會的評價會掉一點。')) cmd('w_escq'); return;
      case 'w_eschand': if (confirm(`把護衛交給${d.wn || '對方'}？\n委託人會跟上他。`)) cmd('w_eschand', { id: d.wid }); return;
      case 'w_build': return cmd('w_build', d.wm ? { k: d.wk, mat: 1 } : { k: d.wk, n: +d.wn });
      case 'w_b50': return cmd('w_b50', d.wm ? { k: d.wk, mat: 1 } : { k: d.wk, n: +d.wn });
      case 'w_heal': return cmd(a, d.wid ? { id: d.wid } : {});
      default: return cmd(a);
    }
  });

  // ---------------- 冒險者傳奇名片（公會登錄證＋一鍵複製戰績）----------------
  function buildLegendText(v, L, allT) {
    const alias = L.alias ? `『${L.alias}』` : '';
    const fam = L.famN ? `${L.famN}${L.godN ? `（主神：${L.godN}）` : ''}` : '無所屬冒險者';
    const wep = [v.wtype, v.raceN].filter(Boolean).join('・');
    const lines = [
      `═══ 歐拉麗公會登錄證 ═══`,
      `${v.name} ${alias}｜Lv.${v.lv}（${wep}）`,
      `所屬：${fam}`,
      `最深紀錄：B${L.maxF}｜總擊殺：${fmt(L.kills)}`,
      `宿敵黑角：${L.rivalW} 勝 ${L.rivalL} 敗｜覺醒技能：${L.skillsN}/${L.skillsMax}`,
      `樓層主討伐：${L.bosses}｜傳聞特別種：${L.nmN}｜戰爭遊戲：${L.wars}`,
    ];
    const bf = OI.bondFull && OI.bondFull();
    if (bf && bf.lover) lines.push(`💕 誓約戀人：${bf.lover.n}（相伴第 ${bf.lover.days} 天）`);
    if (bf && bf.children && bf.children.length) lines.push(`🏡 下一代：${bf.children.map((x) => `${x.n}（${x.stageN}）`).join('、')}`);
    if (allT.length) lines.push(`稱號：${allT.slice(0, 6).map((x) => `「${x.t}」`).join(' ')}`);
    lines.push(`═══════════════════`);
    return lines.join('\n');
  }
  function openLegendModal() {
    const el = $('legendModal'), v = lastCharV || OI.V;
    if (!el || !v) return;
    const L = (WH && WH.legend) || {
      kills: 0, maxF: v.maxFloor || 1, alias: (v.world && v.world.alias) || '', ruby: (v.world && v.world.ruby) || '',
      godN: (v.world && v.world.godN) || '', famN: (v.world && v.world.famN) || '',
      skillsN: (v.fun && v.fun.skills ? v.fun.skills.filter((s) => s.on).length : 0), skillsMax: 9,
      bosses: 0, wars: 0, nmN: 0, rivalW: (v.rival && v.rival.w) || 0, rivalL: (v.rival && v.rival.l) || 0, exps: 0, day: (v.world && v.world.day) || 1,
    };
    const allT = (WH && WH.allT) || [];
    const pos = WH && WH.rank && WH.rank.me ? `全城第 ${WH.rank.me.pos} 名（前 ${WH.rank.me.pct}%）` : '';
    const stats = [
      ['最深樓層', `B${L.maxF}`],
      ['總擊殺數', fmt(L.kills)],
      ['宿敵黑角', `${L.rivalW} 勝 ${L.rivalL} 敗`],
      ['覺醒技能', `${L.skillsN} / ${L.skillsMax}`],
      ['樓層主討伐', `${L.bosses} 次`],
      ['傳聞特別種', `${L.nmN} 隻`],
      ['戰爭遊戲', `${L.wars} 場`],
      ['歐拉麗歷練', `第 ${L.day} 天`],
    ];
    el.innerHTML = `<div class="box lgcard">
      <div class="lg-top"><span class="lg-seal">ORARIO GUILD・公會登錄證</span><button class="x" id="lgClose" aria-label="關閉">×</button></div>
      <div class="lg-head">
        <div>
          <div class="lg-name">${esc(v.name)}${L.alias ? `<span class="lg-alias">『${esc(L.alias)}』</span>` : ''}</div>
          <div class="dim small">${L.ruby ? esc(L.ruby) + '・' : ''}${esc(L.famN || '無所屬冒險者')}${L.godN ? `（${esc(L.godN)}）` : ''}・${esc(v.wtype || '')}${v.raceN ? `・${esc(v.raceN)}` : ''}</div>
          ${pos ? `<div class="small gold">${esc(pos)}</div>` : ''}
          ${(() => { const bf = OI.bondFull && OI.bondFull(); return bf && bf.lover ? `<div class="small pink-t" style="margin-top:2px">💕 誓約戀人：${esc(bf.lover.n)}（相伴第 ${bf.lover.days} 天）${bf.children && bf.children.length ? `・🏡 ${bf.children.map((x) => esc(x.n)).join('、')}` : ''}</div>` : ''; })()}
        </div>
        <div class="lg-lv">Lv.<b>${v.lv}</b></div>
      </div>
      <div class="lg-grid">${stats.map(([k, val]) => `<div class="lg-stat"><span class="dim small">${esc(k)}</span><b>${esc(val)}</b></div>`).join('')}</div>
      ${allT.length ? `<div class="lg-titles"><div class="dim small">刻下的稱號（${allT.length}）</div><div class="lg-tlist">${allT.slice(0, 12).map((x) => `<span class="lg-tag" title="${esc(x.n)}">「${esc(x.t)}」</span>`).join('')}</div></div>` : ''}
      <div class="row lg-acts">
        <button class="btn gold" id="lgCopy" type="button">📋 複製戰績名片</button>
        <span class="dim small" id="lgMsg"></span>
        <span class="sp"></span>
        <button class="btn" id="lgOk" type="button">關閉</button>
      </div>
    </div>`;
    el.hidden = false;
    const close = () => { el.hidden = true; };
    $('lgClose').onclick = close;
    $('lgOk').onclick = close;
    el.onclick = (ev) => { if (ev.target === el) close(); };
    $('lgCopy').onclick = () => {
      const txt = buildLegendText(v, L, allT);
      const done = () => { const m = $('lgMsg'); if (m) m.textContent = '已複製，可直接貼到聊天群炫耀！'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => { prompt('請手動複製以下戰績名片：', txt); });
      } else { prompt('請手動複製以下戰績名片：', txt); }
    };
  }
  const lgBtn = $('legendBtn');
  if (lgBtn) lgBtn.addEventListener('click', openLegendModal);
})();
