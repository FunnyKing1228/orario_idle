// 寄賣所（玩家之間的交易）：market.js 的介面
// 分頁打開時每 2 分鐘跟伺服器說一次「我在看」，伺服器才會送完整清單（v.mk.full）
'use strict';
(() => {
  const { $, esc, fmt, cmd } = OI;
  let armed = null, armT = 0, F = null, kind = 'all', slot = 'all', sort = 'new', sk = 'gear', sel = '', lastOpen = 0;
  const KN = { gear: '裝備', mat: '素材', stone: '石頭', mix: '秘藥' };
  const QN = (q) => (OI.CAT && OI.CAT.quality[q] ? OI.CAT.quality[q].n : q || '');
  const SN = (s) => (OI.CAT && OI.CAT.slotN[s]) || s;
  // 總價最低：跟伺服器 market.js floorOf 同一條算式（素材單價可能帶小數）
  const minOf = (o, q) => (sk === 'gear' ? Math.max(1, o.p) : sk === 'mat' ? Math.max(1, Math.ceil(o.p * q)) : Math.max(1, o.p * q));
  const curOpt = () => { const L = (F && F.sell[sk]) || []; return L.find((x) => String(x.id || x.name) === sel); };
  // 重畫後輸入框的數量被保留下來：最低價和提示跟著那個數量
  const syncMin = () => {
    const o = curOpt(), qi = $('mkQ'), p = $('mkP'), m = $('mkMin'); if (!o || !qi || !p) return;
    const lo = minOf(o, Math.max(1, Math.min(o.have, Math.floor(Number(qi.value) || 1)))); p.min = lo; if (m) m.textContent = `最低 ₣${fmt(lo)}`;
  };
  const resetForm = () => { const qi = $('mkQ'); if (qi) qi.value = qi.max; syncMin(); const p = $('mkP'); if (p) p.value = p.min; };
  const ping = () => { if (Date.now() - lastOpen > 120000 && cmd('mk_open')) lastOpen = Date.now(); }; // 連線還沒好就下次再送

  const el = OI.tab('mk', '寄賣所', (v, root) => {
    ping();
    if (v.mk && v.mk.full) F = v.mk.full;
    if (!F) { root.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    const town = !!(v.loc && v.loc.town);
    OI.once('x_mk', [armed, F.ver, F.list.length, kind, slot, sort, sk, sel, town, v.money, JSON.stringify(F.sell).length], () => { keep(root, () => { root.innerHTML = html(v, town); }); syncMin(); });
  }, 'book');

  // 重畫時保留輸入框
  function keep(root, fn) {
    const vals = {}; for (const i of root.querySelectorAll('input[id]')) vals[i.id] = i.value;
    const foc = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
    fn();
    for (const [id, x] of Object.entries(vals)) { const i = document.getElementById(id); if (i) i.value = x; }
    if (foc && document.getElementById(foc)) document.getElementById(foc).focus();
  }

  const summary = (it) => it ? [...it.fixed, ...it.lines.map((l) => `${l.t}（T${l.tier}）`), ...it.enh.map((e) => e.t)].join('・') : '';
  function row(l, town, money) {
    const nm = l.kind === 'gear' ? `<b class="q-${l.q} qn">${esc(l.n)}</b> <span class="dim small">${esc(QN(l.q))}・${esc(SN(l.slot))}・B${l.f}</span>`
      : `<b>${esc(l.n)}</b> ×${l.qn} <span class="dim small">（每個 ₣${fmt(l.unit)}）</span>`;
    const why = l.mine ? '' : !town ? '要在地面才能買' : money < l.price ? '法利不夠' : '';
    const act = l.mine ? `<button class="btn small" data-mk="mk_cancel" data-id="${l.id}">下架</button>`
      : `<button class="btn small ${armed === String(l.id) ? 'gold' : 'primary'}" data-mk="mk_buy" data-id="${l.id}" data-n="${esc(l.n)}" data-p="${l.price}" ${why ? `disabled title="${why}"` : ''}>${armed === String(l.id) ? `確定買？₣${fmt(l.price)}` : `買 ₣${fmt(l.price)}`}</button>`;
    return `<div class="mkrow${l.mine ? ' mine' : ''}"><div class="mkm"><div>${nm}</div>${l.kind === 'gear' ? `<div class="small mkst">${esc(summary(l.it))}</div>` : ''}
      <div class="dim small">${l.mine ? '你掛的' : esc(l.sn)}・${l.left >= 24 ? `${Math.floor(l.left / 24)} 天` : `${l.left} 小時`}後下架</div></div>
      <div class="mkp">${l.mine ? `<span class="gold">₣${fmt(l.price)}</span>` : ''}${act}</div></div>`;
  }
  function html(v, town) {
    let h = `<div class="dim small">冒險者之間的寄賣所。</div>`;
    if (v.mk.wait) h += `<div class="note gold">寄賣所有東西等你回地面領（${v.mk.wait} 筆）。</div>`;
    // 上架
    h += `<div class="cardh mt">上架 <span class="dim small">${v.mk.mine}/${v.mk.max}</span></div>`;
    if (!F.can) h += `<div class="dim small">要先到過 B${F.minF} 才能寄賣。</div>`;
    else {
      h += `<div class="chips">${Object.entries(KN).map(([k, n]) => `<button class="chip ${sk === k ? 'on' : ''}" data-mksk="${k}">${n}</button>`).join('')}</div>`;
      const opts = F.sell[sk] || [];
      if (!opts.length) h += `<div class="dim small">${sk === 'gear' ? '背包裡沒有可以賣的裝備（上鎖的不能賣）。' : sk === 'mat' ? '倉庫裡沒有素材（素材回到地面時才會收進倉庫）。' : sk === 'mix' ? '身上沒有調合秘藥。' : '身上沒有石頭。'}</div>`;
      else {
        const key = (o) => String(o.id || o.name);
        if (!opts.some((o) => key(o) === sel)) sel = key(opts[0]);
        const o = opts.find((x) => key(x) === sel);
        h += `<div class="row mkform"><select id="mkSel">${opts.map((x) => `<option value="${esc(key(x))}" ${key(x) === sel ? 'selected' : ''}>${esc(x.n)}${x.q && sk === 'gear' ? `（${esc(QN(x.q))}・${esc(SN(x.slot))}）` : ''}${x.have ? ` ×${x.have}` : ''}</option>`).join('')}</select>`;
        const lo = minOf(o, sk === 'gear' ? 1 : o.have);
        if (sk !== 'gear') h += `<label class="small">數量 <input id="mkQ" type="number" min="1" max="${o.have}" value="${o.have}" style="width:5em"></label>`;
        h += `<label class="small">總價 ₣<input id="mkP" type="number" min="${lo}" value="${lo}" style="width:8em"></label><span class="dim small" id="mkMin">最低 ₣${fmt(lo)}</span>
          <button class="btn small gold" data-mk="list" ${town ? '' : 'disabled title="要在地面才能寄賣"'}>上架</button></div>
          `;
      }
    }
    // 市場
    let L = F.list.filter((l) => !l.mine && (kind === 'all' || l.kind === kind) && (kind !== 'gear' || slot === 'all' || l.slot === slot));
    if (sort === 'cheap') L = L.slice().sort((a, b) => a.price - b.price);
    else if (sort === 'dear') L = L.slice().sort((a, b) => b.price - a.price);
    const slots = [...new Set(F.list.filter((l) => l.kind === 'gear').map((l) => l.slot))];
    h += `<div class="cardh mt">在賣的東西 <span class="dim small">${L.length} 件</span><span class="sp"></span>
      <select id="mkSort"><option value="new" ${sort === 'new' ? 'selected' : ''}>最新</option><option value="cheap" ${sort === 'cheap' ? 'selected' : ''}>便宜的先</option><option value="dear" ${sort === 'dear' ? 'selected' : ''}>貴的先</option></select></div>
      <div class="chips"><button class="chip ${kind === 'all' ? 'on' : ''}" data-mkk="all">全部</button>${Object.entries(KN).map(([k, n]) => `<button class="chip ${kind === k ? 'on' : ''}" data-mkk="${k}">${n}</button>`).join('')}
      ${kind === 'gear' && slots.length > 1 ? `<span class="dim small">｜</span><button class="chip ${slot === 'all' ? 'on' : ''}" data-mks="all">全部</button>${slots.map((s) => `<button class="chip ${slot === s ? 'on' : ''}" data-mks="${s}">${esc(SN(s))}</button>`).join('')}` : ''}</div>`;
    h += L.length ? L.map((l) => row(l, town, v.money)).join('') : '<div class="dim small pempty">還沒有人在賣這類東西。</div>';
    const mine = F.list.filter((l) => l.mine);
    if (mine.length) h += `<div class="cardh mt">你掛的</div>` + mine.map((l) => row(l, town, v.money)).join('');
    if (F.hist.length) h += `<div class="cardh mt">最近成交</div>` + F.hist.map((x) => `<div class="small"><span class="${x.q2 ? 'q-' + x.q2 + ' qn' : ''}">${esc(x.n)}</span>${x.q > 1 ? ` ×${x.q}` : ''} <span class="dim">₣${fmt(x.price)}・${esc(x.s)} → ${esc(x.b)}</span></div>`).join('');
    return h;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.mksk) { sk = b.dataset.mksk; sel = ''; OI.rerender(); resetForm(); return; }
    if (b.dataset.mkk) { kind = b.dataset.mkk; slot = 'all'; return OI.rerender(); }
    if (b.dataset.mks) { slot = b.dataset.mks; return OI.rerender(); }
    const a = b.dataset.mk; if (!a) return;
    if (a === 'mk_buy') { // 按兩下才買（第一下變成「確定？」，4 秒內再按一次）
      if (armed !== b.dataset.id) { armed = b.dataset.id; OI.rerender(); clearTimeout(armT); armT = setTimeout(() => { armed = null; OI.rerender(); }, 4000); return; }
      armed = null; cmd('mk_buy', { id: Number(b.dataset.id) });
    }
    else if (a === 'mk_cancel') cmd('mk_cancel', { id: Number(b.dataset.id) });
    else if (a === 'list') {
      const price = Number(($('mkP') || {}).value), q = Number(($('mkQ') || {}).value || 1);
      if (!(price > 0)) return OI.toast('請輸入總價。');
      const o = { kind: sk, price };
      if (sk === 'gear') o.id = sel; else { o.name = sel; o.q = q; }
      cmd('mk_list', o);
      resetForm();
    }
    lastOpen = 0; ping();
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'mkSel') { sel = e.target.value; OI.rerender(); resetForm(); } // 換一件：數量改回全部、總價改回最低價
    if (e.target.id === 'mkSort') { sort = e.target.value; OI.rerender(); }
  });
  // 改數量：最低總價跟著變，總價重新填成新的最低價
  el.addEventListener('input', (e) => {
    if (e.target.id !== 'mkQ') return;
    const o = curOpt(), q = Math.max(1, Math.min(o ? o.have : 1, Math.floor(Number(e.target.value) || 1))), p = $('mkP'), m = $('mkMin');
    if (!o || !p) return;
    const lo = minOf(o, q); p.min = lo; p.value = lo; if (m) m.textContent = `最低 ₣${fmt(lo)}`;
  });
})();
