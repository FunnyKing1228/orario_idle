// 巴別塔二手攤：boutique.js 的介面。分頁打開時每 2 分鐘跟伺服器說一次「我在看」。
'use strict';
(() => {
  const { esc, fmt, cmd } = OI;
  let F = null, armed = null, armT = 0, last = 0, open = null; // open：展開比較的那件
  const QN = (q) => (OI.CAT && OI.CAT.quality[q] ? OI.CAT.quality[q].n : q || '');
  const SN = (s) => (OI.CAT && OI.CAT.slotN[s]) || s;
  const ping = () => { if (Date.now() - last > 120000 && cmd('bt_open')) last = Date.now(); }; // 連線還沒好就下次再送
  const el = OI.tab('bt', '二手攤', (v, root) => {
    ping();
    if (v.bt) F = v.bt;
    if (!F) { root.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    const town = !!(v.loc && v.loc.town);
    OI.once('x_bt', [armed, open, JSON.stringify(F.L.map((x) => x.id)), town, v.money, F.next, OI.G && OI.G.eq && JSON.stringify(Object.values(OI.G.eq).map((e) => e && e.id))], () => { root.innerHTML = html(v, town); });
  }, 'mk');
  function html(v, town) {
    const hrs = Math.max(0, (F.next - Date.now()) / 3600e3);
    let h = `<div class="dim small">冒險者從地下城帶回來、整理過的裝備。大約 ${hrs >= 1 ? Math.round(hrs) + ' 小時' : Math.max(1, Math.round(hrs * 60)) + ' 分鐘'}後換一批。</div>`;
    if (!F.L.length) h += '<div class="dim small pempty">這一批都被你買光了。</div>';
    for (const x of F.L) {
      const it = x.v, why = !town ? '要在地面才能買' : v.money < x.price ? '法利不夠' : '';
      const st = [...it.fixed, ...it.lines.map((l) => `${l.t}（T${l.tier}）`)].join('・');
      h += `<div class="mkrow"><div class="mkm"><div><b class="q-${it.q} qn">${esc(it.n)}</b> <span class="dim small">${esc(QN(it.q))}・${esc(SN(it.slot))}・可強化 ${it.lim} 次</span></div><div class="small mkst">${esc(st)}</div><button class="btn small" data-btc="${esc(x.id)}">${open === x.id ? '收起比較' : '跟身上的比較'}</button></div>
        <div class="mkp"><button class="btn small ${armed === x.id ? 'gold' : 'primary'}" data-bt="${esc(x.id)}" ${why ? `disabled title="${why}"` : ''}>${armed === x.id ? `確定買？₣${fmt(x.price)}` : `買 ₣${fmt(x.price)}`}</button></div></div>${open === x.id ? `<div class="gdet q-${it.q}">${OI.cmpBox(it)}</div>` : ''}`;
    }
    h += `<div class="mt"><button class="btn small" data-btr="1" ${!town ? 'disabled title="要回到地面才找得到店員"' : v.money < F.reroll ? `disabled title="手上的法利不夠（有 ₣${fmt(v.money)}）"` : ''}>請店員換一批（₣${fmt(F.reroll)}）</button></div>`;
    return h;
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.btc) { open = open === b.dataset.btc ? null : b.dataset.btc; return OI.rerender(); }
    if (b.dataset.btr) { cmd('bt_reroll'); last = 0; return ping(); }
    const id = b.dataset.bt; if (!id) return;
    if (armed !== id) { armed = id; OI.rerender(); clearTimeout(armT); armT = setTimeout(() => { armed = null; OI.rerender(); }, 4000); return; }
    armed = null; cmd('bt_buy', { id }); last = 0; ping();
  });
})();
