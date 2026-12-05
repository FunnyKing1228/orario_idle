// 戰鬥流派：戰術清單、武技、魔法、流派樹的介面（見 ARCH.md 第 7 節；伺服器端在 arts.js）
'use strict';
(() => {
  const { $, esc, fmt } = OI;
  let CAT = null, lastReq = 0;
  let sub = (() => { try { return localStorage.getItem('oi_axsub') || 'gam'; } catch (_) { return 'gam'; } })();
  let styleSel = null;

  // 目錄（條件、行動、武技、魔法、流派）：跟伺服器要一次
  OI.always((v) => {
    if (v.artsCat) { CAT = v.artsCat; if (!el.hidden) OI.rerender(); }
    else if (!CAT && Date.now() - lastReq > 3000) { lastReq = Date.now(); OI.cmd('artscat'); }
  });

  const SUBS = [['gam', '戰術清單'], ['art', '武技'], ['mag', '魔法'], ['sty', '流派']];
  const el = OI.tab('arts', '戰技', render, 'shop');
  el.innerHTML = '<div class="dim">讀取中…</div>';

  // ---------------- 小工具 ----------------
  const artOk = (ax, k) => { const A = CAT.arts[k]; return A.node ? ax.sn.includes(A.node) : (ax.mastery[A.w] || 0) >= A.m; };
  const actLabel = (a) => {
    if (CAT.acts[a]) return CAT.acts[a];
    const [t, k] = a.split(':');
    if (t === 'art' && CAT.arts[k]) return '武技・' + CAT.arts[k].n;
    if (t === 'spell' && CAT.spells[k]) return '魔法・' + CAT.spells[k].n;
    return a;
  };
  // 現在能排進清單的行動
  function actList(ax) {
    const L = Object.keys(CAT.acts);
    for (const k of CAT.order[ax.wt] || []) if (artOk(ax, k)) L.push('art:' + k);
    if (ax.sn.includes('g_bash')) L.push('art:g_bash');
    for (const k of ax.spells) L.push('spell:' + k);
    return L;
  }
  function skillList(ax) {
    return [...(CAT.order[ax.wt] || []).filter((k) => artOk(ax, k)), ...(ax.sn.includes('g_bash') ? ['g_bash'] : []), ...ax.spells];
  }
  const defX = (p, ax) => ({ pct: 50, n: 2, el: 'fire', tag: 'armored', buff: 'guard', skill: skillList(ax)[0] || Object.keys(CAT.arts)[0] }[p] ?? null);
  function paramSel(i, g, ax) {
    const p = (CAT.conds[g.c] || {}).p; if (!p) return '';
    let opts = [];
    if (p === 'pct') for (let x = 5; x <= 95; x += 5) opts.push([x, x + '%']);
    else if (p === 'n') for (let x = 1; x <= 5; x++) opts.push([x, x + ' 隻']);
    else if (p === 'el') opts = [...Object.entries(CAT.elem), ['act', '這個魔法的屬性']];
    else if (p === 'tag') opts = Object.entries(CAT.tags).map(([k, t]) => [k, t.n]);
    else if (p === 'buff') opts = CAT.buffs;
    else if (p === 'skill') { opts = skillList(ax).map((k) => [k, (CAT.arts[k] || CAT.spells[k]).n]); if (!opts.some(([k]) => k === g.x)) opts.push([g.x, ((CAT.arts[g.x] || CAT.spells[g.x] || {}).n || g.x) + '（不能用）']); }
    return `<select data-gx="x" data-i="${i}">${opts.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(g.x) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  }

  // ---------------- 畫面 ----------------
  function render(v, page) {
    const ax = v.ax;
    if (!ax || !CAT) { OI.once('x_ax_wait', 1, () => { page.innerHTML = '<div class="dim">讀取中…</div>'; }); return; }
    const town = !!v.loc.town;
    OI.once('x_ax_head', [sub], () => {
      page.innerHTML = `<div class="ax-subs">${SUBS.map(([k, n]) => `<button class="btn small ${k === sub ? 'on' : ''}" data-axsub="${k}">${n}</button>`).join('')}</div><div class="ax-body"></div>`;
      for (const k in OI.keys) if (k.startsWith('x_ax_') && k !== 'x_ax_head') delete OI.keys[k];
    });
    const body = page.querySelector('.ax-body'); if (!body) return;
    if (sub === 'gam') renderGam(v, ax, body);
    else if (sub === 'art') renderArts(v, ax, body, town);
    else if (sub === 'mag') renderMag(v, ax, body, town);
    else renderStyle(v, ax, body, town);
  }

  // 戰術清單：只在設定變了才重畫（下拉選單才不會在 0.5 秒的更新裡被換掉）
  function renderGam(v, ax, body) {
    const acts = actList(ax);
    OI.once('x_ax_gam', [ax.gam, ax.slots, acts, ax.res, v.lv], () => {
      const rows = ax.gam.map((g, i) => {
        const cond = Object.entries(CAT.conds).map(([k, c]) => `<option value="${k}" ${k === g.c ? 'selected' : ''}>${esc(c.n)}</option>`).join('');
        const al = acts.includes(g.a) ? acts : [...acts, g.a];
        const act = al.map((a) => `<option value="${esc(a)}" ${a === g.a ? 'selected' : ''}>${esc(actLabel(a))}${acts.includes(a) ? '' : '（現在不能用）'}</option>`).join('');
        const over = i >= ax.slots;
        return `<div class="gam-row ${over ? 'over' : ''} ${g.off ? 'dis' : ''}">
          <span class="gi">${i + 1}</span>
          <span class="gc"><select data-gx="c" data-i="${i}">${cond}</select>${paramSel(i, g, ax)}</span>
          <span class="ga"><span class="garr">→</span><select data-gx="a" data-i="${i}">${act}</select></span>
          <span class="gb"><button class="btn small" data-axg="up" data-i="${i}" ${i ? '' : 'disabled'} title="往上">↑</button><button class="btn small" data-axg="down" data-i="${i}" ${i < ax.gam.length - 1 ? '' : 'disabled'} title="往下">↓</button><button class="btn small" data-axg="tog" data-i="${i}" title="暫停／啟用">${g.off ? '停' : '開'}</button><button class="btn small" data-axg="del" data-i="${i}" title="刪掉">✕</button></span>
          ${over ? `<span class="gover dim small">要 Lv.${i - ax.slots + 1 + v.lv} 才會用到這一格</span>` : ''}
        </div>`;
      }).join('');
      body.innerHTML = `<div class="dim small">每次輪到你出手，從上往下檢查，<b>第一條「條件成立、而且行動用得了」</b>的就做（冷卻中、精神力不夠、沒藥就跳過）。都不成立就普攻。
        格數：Lv.1 有 ${CAT.gmin} 格，每升一級 +1，最多 ${CAT.gmax} 格（目前 <b>${ax.slots}</b> 格）。</div>
        <div class="gam">${rows || '<div class="dim">清單是空的：只會普攻。</div>'}</div>
        <div class="row"><button class="btn small" data-axg="add" ${ax.gam.length >= CAT.gmax ? 'disabled' : ''}>＋ 加一格</button><button class="btn small" data-axg="reset">恢復預設</button></div>
        <div class="dim small">提示：「目標正在蓄力／詠唱」→ 能打斷的武技或「防禦姿態」；「敵人數 ≥ 2」→ 範圍武技；「自己 HP &lt; 45%」→ 喝藥。目標類的條件會讓行動打向符合條件的那隻怪。</div>`;
    });
  }
  function sendGam(list) { OI.cmd('gam', { list }); }
  function editGam(f) { const ax = OI.V && OI.V.ax; if (!ax) return; const L = ax.gam.map((g) => ({ ...g })); f(L, ax); sendGam(L); }

  // 武技：熟練度、招式、冷卻（數字另外更新，不重畫按鈕）
  function renderArts(v, ax, body, town) {
    const ok = (CAT.order[ax.wt] || []).map((k) => artOk(ax, k));
    OI.once('x_ax_art', [ax.wt, ok, ax.sn.includes('g_bash'), ax.shield, town], () => {
      const L = [...CAT.order[ax.wt], ...(ax.sn.includes('g_bash') ? ['g_bash'] : [])];
      body.innerHTML = `<div class="cardh">熟練度</div><div class="mast">${Object.entries(CAT.order).map(([w, ks]) => {
        const last = CAT.arts[ks[ks.length - 1]].m;
        return `<div class="mrow ${w === ax.wt ? 'cur' : ''}"><span>${esc(CAT.wtype[w])}</span><div class="mbar"><i data-mbar="${w}"></i></div><span class="small" data-mnum="${w}"></span></div>`;
      }).join('')}</div>
      <div class="dim small">用那種武器出手一次 +1。熟練度到了就學會新招（現在拿的是${esc(CAT.wtype[ax.wt])}）。</div>
      <div class="cardh" style="margin-top:8px">${esc(CAT.wtype[ax.wt])}的武技</div>
      <div class="arts">${L.map((k) => {
        const A = CAT.arts[k], got = artOk(ax, k);
        return `<div class="art ${got ? 'got' : 'lock'}"><div class="ah"><b>${got ? esc(A.n) : '？？？'}</b>${A.int && got ? '<span class="tag">打斷</span>' : ''}<span class="sp"></span>
          <span class="dim small">${got ? `冷卻 ${A.cd} 秒` : `熟練 ${fmt(A.m)}`}</span><span class="cdn small" data-cdk="${k}"></span></div>
          <div class="small ${got ? '' : 'dim'}">${got ? esc(A.d) : '熟練度到了就會學會。'}</div>
          ${got && !town ? `<div class="row"><button class="btn small" data-axuse="art:${k}" ${k === 'g_bash' && !ax.shield ? 'disabled' : ''}>手動使用</button></div>` : ''}</div>`;
      }).join('')}</div>
      <div class="dim small">「手動使用」會插隊成為下一次出手（在線時手動按，比等戰術清單更準）。</div>`;
    });
    for (const [w, ks] of Object.entries(CAT.order)) {
      const m = ax.mastery[w] || 0, nx = ks.map((k) => CAT.arts[k].m).find((x) => x > m);
      const b = body.querySelector(`[data-mbar="${w}"]`), n = body.querySelector(`[data-mnum="${w}"]`);
      if (b) b.style.width = Math.min(100, m / CAT.arts[ks[ks.length - 1]].m * 100) + '%';
      if (n) n.textContent = nx ? `${fmt(m)} / ${fmt(nx)}` : `${fmt(m)}（全部學會）`;
    }
    for (const s of body.querySelectorAll('[data-cdk]')) { const t = ax.cd[s.dataset.cdk]; s.textContent = t ? ` 冷卻中 ${t}s` : ''; }
  }

  // 魔法：魔法欄、精神力、魔導書、覺醒提示
  function renderMag(v, ax, body, town) {
    OI.once('x_ax_mag', [ax.spells, town, v.money, ax.res, ax.aw.map((x) => Math.floor(x.pct / 10)), v.st.mag], () => {
      const slots = [];
      for (let i = 0; i < CAT.smax; i++) {
        const k = ax.spells[i], S = k && CAT.spells[k];
        slots.push(S ? `<div class="spell"><div class="ah"><b>${esc(S.n)}</b><span class="el">${esc(CAT.elem[S.el])}</span><span class="sp"></span>
            <span class="dim small">精神力 ${S.mp}・${S.ch ? `詠唱 ${S.ch} 秒` : '超短文（瞬發）'}</span></div>
            <div class="small">${esc(S.d)}</div>
            <div class="row">${!town ? `<button class="btn small" data-axuse="spell:${k}">手動施放</button>` : ''}${town ? `<button class="btn small" data-axforget="${k}">忘掉</button>` : ''}</div></div>`
          : `<div class="spell empty dim">（空的魔法欄）</div>`);
      }
      const grim = Object.entries(CAT.spells).filter(([, S]) => S.grim);
      const full = ax.spells.length >= CAT.smax;
      let res = ''; for (let x = 0; x <= 60; x += 5) res += `<option value="${x}" ${x === ax.res ? 'selected' : ''}>${x}%</option>`;
      body.innerHTML = `<div class="cardh">魔法欄 <span class="dim small">${ax.spells.length}/${CAT.smax}</span></div>
        <div class="dim small">精神力上限跟「魔力」掛鉤，施法會讓魔力成長。詠唱中被打中可能斷掉（損失一半精神力）。施放後精神力剩不到 10% 會 <b>Mind Down</b>：昏倒 ${CAT.md} 秒，什麼都不能做。</div>
        <div class="spells">${slots.join('')}</div>
        <div class="slider"><span>戰術清單施法時，至少保留精神力</span><select data-axres="1">${res}</select></div>
        <div class="dim small">保留 0% 就是全力施放（可能 Mind Down）；保留夠多就不會因為自己施法倒下。</div>
        <div class="cardh" style="margin-top:10px">魔導書 <span class="dim small">${town ? '書店' : '回到地面才能買'}</span></div>
        <div class="dim small">讀了直接學會，但會佔一格魔法欄。很貴。強化種和稀有怪偶爾也會掉。</div>
        ${grim.map(([k, S]) => { const kn = ax.spells.includes(k);
          return `<div class="grow"><div><b>${esc(S.n)}</b> <span class="el">${esc(CAT.elem[S.el])}</span><div class="dim small">${esc(S.d)}（精神力 ${S.mp}${S.ch ? `、詠唱 ${S.ch} 秒` : '、瞬發'}）</div></div>
            <div class="gact"><button class="btn small" data-axgrim="${k}" ${town && !kn && !full && v.money >= S.grim ? '' : 'disabled'}>${kn ? '已學會' : '₣' + fmt(S.grim)}</button></div></div>`; }).join('')}
        <div class="cardh" style="margin-top:10px">魔法覺醒</div>
        <div class="dim small">有些魔法要靠經歷覺醒：條件達成後，下次更新恩惠時出現。</div>
        ${ax.aw.map((a) => `<div class="skill off"><span>？？？</span> <span class="dim small">${esc(a.hint)}</span>${a.pct >= 50 ? ` <span class="dim small">${a.pct}%</span>` : ''}</div>`).join('') || '<div class="dim small">（都覺醒了）</div>'}`;
    });
  }

  // 流派樹：CSS grid，三層用箭頭連起來
  function renderStyle(v, ax, body, town) {
    const keys = Object.keys(CAT.styles);
    if (!styleSel) styleSel = keys.find((s) => ax.sn.some((n) => CAT.styles[s].nodes[n])) || keys[0];
    OI.once('x_ax_sty', [styleSel, ax.sn, ax.pts, town, v.money], () => {
      const S = CAT.styles[styleSel], inS = ax.sn.filter((n) => S.nodes[n]).length;
      const cols = [1, 2, 3].map((t) => Object.entries(S.nodes).filter(([, n]) => n.t === t));
      const node = ([k, n]) => {
        const got = ax.sn.includes(k), open = inS >= CAT.tier[n.t];
        const cls = got ? 'got' : open && ax.pts > 0 ? 'can' : open ? 'open' : 'lock';
        return `<button class="snode ${cls}" data-axnode="${k}" ${got || !open || ax.pts <= 0 ? 'disabled' : ''}><b>${got ? '◆' : '◇'} ${esc(n.n)}</b><small>${esc(n.d)}</small></button>`;
      };
      const tierH = (t) => `<div class="tierh small ${inS >= CAT.tier[t] ? '' : 'dim'}">第 ${t} 層${CAT.tier[t] ? `（這個流派 ${CAT.tier[t]} 點）` : ''}</div>`;
      body.innerHTML = `<div class="line"><span>流派點數：剩 <b class="${ax.pts ? 'gold' : ''}">${ax.pts}</b> 點・已用 ${ax.used} 點</span><span class="sp"></span>
          <button class="btn small" data-axstyreset="1" ${town && ax.used && v.money >= ax.used * CAT.reset ? '' : 'disabled'}>重置 ₣${fmt(ax.used * CAT.reset)}</button></div>
        <div class="dim small">點數從公會任務拿，每升一級再 +2。可以混流派，但第 2 層要在那個流派投入 ${CAT.tier[2]} 點、第 3 層要 ${CAT.tier[3]} 點。重置要回地面。</div>
        <div class="sty-pick">${keys.map((s) => { const n = ax.sn.filter((x) => CAT.styles[s].nodes[x]).length;
          return `<button class="btn small ${s === styleSel ? 'on' : ''}" data-axsty="${s}">${esc(CAT.styles[s].n)}${n ? ` <span class="gold">${n}</span>` : ''}</button>`; }).join('')}</div>
        <div class="sty-d"><b>${esc(S.n)}</b> <span class="dim">${esc(S.d)}</span></div>
        <div class="sty-grid">
          <div class="sc">${tierH(1)}${cols[0].map(node).join('')}</div><div class="sarr"></div>
          <div class="sc">${tierH(2)}${cols[1].map(node).join('')}</div><div class="sarr"></div>
          <div class="sc">${tierH(3)}${cols[2].map(node).join('')}</div>
        </div>`;
    });
  }

  // ---------------- 操作 ----------------
  document.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-axsub],[data-axg],[data-axuse],[data-axforget],[data-axgrim],[data-axnode],[data-axsty],[data-axstyreset]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.axsub) { sub = d.axsub; try { localStorage.setItem('oi_axsub', sub); } catch (_) {} delete OI.keys.x_ax_head; return OI.rerender(); }
    if (d.axsty) { styleSel = d.axsty; return OI.rerender(); }
    if (d.axuse) return OI.cmd('use', { k: d.axuse });
    if (d.axforget) { if (confirm('忘掉這個魔法？之後要再學得重新取得。')) OI.cmd('forget', { k: d.axforget }); return; }
    if (d.axgrim) return OI.cmd('grim', { k: d.axgrim });
    if (d.axnode) return OI.cmd('style', { k: d.axnode });
    if (d.axstyreset) { if (confirm('重置全部流派節點？')) OI.cmd('styreset'); return; }
    if (d.axg) {
      const i = +d.i;
      if (d.axg === 'reset') { if (confirm('戰術清單恢復成預設（喝藥、撤退、普攻）？')) OI.cmd('gamreset'); return; }
      editGam((L, ax) => {
        if (d.axg === 'add') L.push({ c: 'always', x: null, a: 'attack' });
        else if (d.axg === 'del') L.splice(i, 1);
        else if (d.axg === 'tog') L[i].off = !L[i].off;
        else if (d.axg === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
        else if (d.axg === 'down' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
      });
    }
  });
  document.body.addEventListener('change', (e) => {
    const s = e.target.closest('[data-gx],[data-axres]'); if (!s) return;
    if (s.dataset.axres) return OI.cmd('mpres', { v: +s.value });
    const i = +s.dataset.i, f = s.dataset.gx;
    editGam((L, ax) => {
      const g = L[i]; if (!g) return;
      if (f === 'c') { g.c = s.value; g.x = defX((CAT.conds[g.c] || {}).p, ax); }
      else if (f === 'x') g.x = s.value;
      else if (f === 'a') g.a = s.value;
    });
  });
})();
