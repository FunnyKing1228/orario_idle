// 巴別塔二手攤：boutique.js 的介面。分頁打開時每 2 分鐘跟伺服器說一次「我在看」。
'use strict';
(() => {
  const { esc, fmt, cmd } = OI;
  let F = null, armed = null, armT = 0, last = 0, open = null, btSub = 'all'; // open：展開比較的那件
  const QN = (q) => (OI.CAT && OI.CAT.quality[q] ? OI.CAT.quality[q].n : q || '');
  const SN = (s) => (OI.CAT && OI.CAT.slotN[s]) || s;
  const ping = () => { if (Date.now() - last > 120000 && cmd('bt_open')) last = Date.now(); }; // 連線還沒好就下次再送
  const el = OI.tab('bt', '二手攤', (v, root) => {
    ping();
    if (v.bt) F = v.bt;
    if (!F) { root.innerHTML = '<div class="dim">讀取中…</div>'; return; }
    const town = !!(v.loc && v.loc.town);
    const stSig = (F.stones || []).map((s) => `${s.k}:${s.left}:${s.have}`).join(',');
    const bxSig = F.box ? `${F.box.left}:${F.box.price}` : '';
    OI.once('x_bt', [btSub, armed, open, JSON.stringify(F.L.map((x) => x.id)), stSig, bxSig, town, v.money, F.next, OI.G && OI.G.eq && JSON.stringify(Object.values(OI.G.eq).map((e) => e && e.id))], () => { root.innerHTML = html(v, town); });
  }, 'mk');
  function html(v, town) {
    const hrs = Math.max(0, (F.next - Date.now()) / 3600e3);
    const stLeft = (F.stones || []).reduce((a, s) => a + s.left, 0);
    let h = `<div class="chips" style="margin-bottom:6px">
      <button class="chip ${btSub === 'all' ? 'on' : ''}" data-btsub="all">全部</button>
      <button class="chip ${btSub === 'gear' ? 'on' : ''}" data-btsub="gear">🛡 裝備架<i>${F.L.length}</i></button>
      <button class="chip ${btSub === 'stone' ? 'on' : ''}" data-btsub="stone">💎 秘石特賣<i>${stLeft}</i></button>
      <button class="chip ${btSub === 'box' ? 'on' : ''}" data-btsub="box">🎁 黑市包裹${F.box ? `<i>${F.box.left}/${F.box.max}</i>` : ''}</button>
    </div>`;
    h += `<div class="dim small">冒險者從地下城帶回來、整理過的裝備與稀有秘石。大約 ${hrs >= 1 ? Math.round(hrs) + ' 小時' : Math.max(1, Math.round(hrs * 60)) + ' 分鐘'}後換一批（B20+ 出名匠貨，B35+ 加開 VIP 特選櫃）。</div>`;
    if (btSub === 'all' || btSub === 'gear') {
      if (!F.L.length) h += '<div class="dim small pempty">這一批裝備都被你買光了。</div>';
      for (const x of F.L) {
        const it = x.v, why = !town ? '要在地面才能買' : v.money < x.price ? '法利不夠' : '';
        const st = [...it.fixed, ...it.lines.map((l) => `${l.t}（T${l.tier}）`)].join('・');
        const vtag = x.vip ? `<span class="bt-vip">${it.q === 'violet' ? '🟣 VIP 深層紫套' : '★ VIP 名匠特選'}</span> ` : '';
        const vs = it.vset && OI.V && OI.V.vsets && OI.V.vsets.sets && OI.V.vsets.sets[it.vset];
        const vsLine = vs ? `<div class="small q-violet">紫套【${esc(vs.n)}】2件：${esc(vs.bonus[2].d)}｜4件：${esc(vs.bonus[4].d)}</div>` : '';
        h += `<div class="mkrow${x.vip ? ' bt-viprow' : ''}"><div class="mkm"><div>${vtag}<b class="q-${it.q} qn">${esc(it.n)}</b> <span class="dim small">${esc(QN(it.q))}・${esc(SN(it.slot))}・可強化 ${it.lim} 次</span></div>${vsLine}<div class="small mkst">${esc(st)}</div><button class="btn small" data-btc="${esc(x.id)}">${open === x.id ? '收起比較' : '跟身上的比較'}</button></div>
          <div class="mkp"><button class="btn small ${armed === x.id ? 'gold' : 'primary'}" data-bt="${esc(x.id)}" ${why ? `disabled title="${why}"` : ''}>${armed === x.id ? `確定買？₣${fmt(x.price)}` : `買 ₣${fmt(x.price)}`}</button></div></div>${open === x.id ? `<div class="gdet q-${it.q}">${OI.cmpBox(it)}</div>` : ''}`;
      }
      h += `<div class="mt"><button class="btn small" data-btr="1" ${!town ? 'disabled title="要回到地面才找得到店員"' : v.money < F.reroll ? `disabled title="手上的法利不夠（有 ₣${fmt(v.money)}）"` : ''}>請店員換一批（₣${fmt(F.reroll)}）</button></div>`;
    }
    if ((btSub === 'all' || btSub === 'stone') && F.stones && F.stones.length) {
      h += `<div class="bt-sec"><div class="sech"><b>💎 高階秘石特賣</b><span class="dim small">每批補貨限量・含工坊買不到的祝福石與天石</span></div><div class="bt-stones">`;
      for (const s of F.stones) {
        const why = !town ? '要在地面才能買' : s.left <= 0 ? '這批賣完了，換一批會補貨' : v.money < s.price ? `法利不夠（要 ₣${fmt(s.price)}）` : '';
        h += `<div class="bt-srow"><div><b>${esc(s.n)}</b> <span class="bt-stag">${esc(s.tag)}</span> <span class="dim small">餘 ${s.left}/${s.max}・擁有 ${s.have}</span><div class="dim small">${esc(s.d)}</div></div>
          <button class="btn small ${s.left > 0 && town && v.money >= s.price ? 'primary' : ''}" data-bts="${esc(s.k)}" ${why ? `disabled title="${esc(why)}"` : ''}>${s.left > 0 ? `買 ₣${fmt(s.price)}` : '售完'}</button></div>`;
      }
      h += '</div></div>';
    }
    if ((btSub === 'all' || btSub === 'box') && F.box) {
      const bx = F.box;
      const why = !town ? '要在地面才能買' : bx.left <= 0 ? '今天的限量已經買完了，明天再來' : v.money < bx.price ? `法利不夠（要 ₣${fmt(bx.price)}）` : '';
      const poolTxt = bx.f >= 40 ? '名匠裝備・深層紫套・祝福石／天石福袋・樓層主靈魂素材' : '名匠裝備・祝福石／高階魔石福袋・樓層主靈魂素材';
      h += `<div class="bt-sec bt-box"><div class="sech"><b class="gold">🎁 黑市神秘包裹</b><span class="dim small">今日剩 ${bx.left}/${bx.max} 次・依最深紀錄 B${bx.f} 定價</span></div>
        <div class="small">未鑑定的走私貨箱，拆開隨機開出：<span class="dim">${poolTxt}</span>。</div>
        <div class="mt"><button class="btn small ${armed === 'box' ? 'gold' : 'primary'}" data-btbox="1" ${why ? `disabled title="${esc(why)}"` : ''}>${armed === 'box' ? `確定拆箱？₣${fmt(bx.price)}` : `拆一個 ₣${fmt(bx.price)}`}</button></div></div>`;
    }
    return h;
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.btsub) { btSub = b.dataset.btsub; return OI.rerender(); }
    if (b.dataset.btc) { open = open === b.dataset.btc ? null : b.dataset.btc; return OI.rerender(); }
    if (b.dataset.btr) { cmd('bt_reroll'); last = 0; return ping(); }
    if (b.dataset.bts) { cmd('bt_stone', { k: b.dataset.bts }); last = 0; return ping(); }
    if (b.dataset.btbox) {
      if (armed !== 'box') { armed = 'box'; OI.rerender(); clearTimeout(armT); armT = setTimeout(() => { armed = null; OI.rerender(); }, 4000); return; }
      armed = null; cmd('bt_box'); last = 0; return ping();
    }
    const id = b.dataset.bt; if (!id) return;
    if (armed !== id) { armed = id; OI.rerender(); clearTimeout(armT); armT = setTimeout(() => { armed = null; OI.rerender(); }, 4000); return; }
    armed = null; cmd('bt_buy', { id }); last = 0; ping();
  });
})();
