// 歐拉麗・文字掛機版（fun 分支）：絆之物語前端介面
// 包含：「歐拉麗 › 💞 羈絆冊」分頁、沈浸式互動對話／約會／告白劇場彈窗、五大地標約會挑選器與背包贈裝挑選器
'use strict';
(() => {
  const { $, esc, fmt, cmd, dis, lvb } = OI;

  let filter = 'all';
  let pickDateFor = null; // npc id
  let pickGiftFor = null; // npc id
  let lastSceneSig = '';

  const STAGE_LABEL = { s1: 'Ⅰ 熟識長談', s2: 'Ⅱ 摯友長談', s3: 'Ⅲ 過命長談', s4: 'Ⅳ 誓約之夜' };
  const Q_COLOR = { myth: '#e85d5d', violet: '#b97aff', named: '#e8b85c', fine: '#6cc0ff', rare: '#72d48c', good: '#c8d0d8', common: '#999' };

  // 建立劇場彈窗與挑選器彈窗
  const modal = document.createElement('div');
  modal.id = 'bondModal';
  modal.className = 'modal bond-modal';
  modal.hidden = true;
  document.body.appendChild(modal);

  function closePickers() { pickDateFor = null; pickGiftFor = null; }

  function renderModal(v) {
    const B = v && v.bond;
    if (!B) { modal.hidden = true; return; }
    const sc = B.scene;

    // 1) 優先顯示進行中的互動長談／約會／告白劇場
    if (sc) {
      const sig = `sc:${sc.kind}:${sc.nid}:${sc.step}:${(sc.lines || []).length}`;
      if (sig === lastSceneSig && !modal.hidden) return;
      lastSceneSig = sig;
      modal.hidden = false;
      const isRom = sc.kind === 'confess' || sc.stage === 's4';
      const linesHtml = (sc.lines || []).map((l) => {
        if (l.who === 'me') return `<div class="bt-line me"><span class="bt-who">你</span><div class="bt-bub">${esc(l.text)}</div></div>`;
        if (l.who === 'npc') return `<div class="bt-line npc"><span class="bt-who">${esc(sc.n)}</span><div class="bt-bub">${esc(l.text)}</div></div>`;
        if (l.who === 'sys') return `<div class="bt-line sys">${esc(l.text)}</div>`;
        return `<div class="bt-line scene">${esc(l.text)}</div>`;
      }).join('');
      const optsHtml = sc.step === 'done'
        ? `<button class="btn primary bt-done" data-ba="close">${isRom ? '💖 珍藏這段誓約' : '收起這段回憶'}</button>`
        : (sc.opts || []).map((o) => `<button class="btn bt-opt" data-ba="reply" data-ch="${esc(o.k)}">${esc(o.label)}</button>`).join('');
      modal.innerHTML = `<div class="mbox bond-theater ${isRom ? 'rom' : ''}">
        <div class="bt-head">
          <div>
            <div class="bt-title">${esc(sc.title)}</div>
            <div class="dim small">${esc(sc.place)}・${esc(sc.n)}${sc.pers ? `（${esc(sc.pers)}）` : ''}</div>
          </div>
          <button class="x" data-ba="close" title="關閉">×</button>
        </div>
        <div class="bt-body" id="btBody">${linesHtml}</div>
        <div class="bt-opts">${optsHtml}</div>
      </div>`;
      const body = document.getElementById('btBody');
      if (body) body.scrollTop = body.scrollHeight;
      return;
    }

    // 2) 約會地標挑選器
    if (pickDateFor) {
      const n = (B.list || []).find((x) => x.id === pickDateFor);
      if (!n) { pickDateFor = null; modal.hidden = true; return; }
      const sig = `date:${n.id}:${v.money}:${n.canDate}`;
      if (sig === lastSceneSig && !modal.hidden) return;
      lastSceneSig = sig;
      modal.hidden = false;
      const venuesHtml = (B.venues || []).map((vn) => {
        const fav = (vn.bestPers || []).includes(n.persK);
        const visited = (n.dates || []).includes(vn.k);
        const poor = (v.money || 0) < vn.cost;
        return `<div class="bv-card ${fav ? 'fav' : ''}">
          <div class="row"><b>${esc(vn.ic)} ${esc(vn.n)}</b>${fav ? '<span class="bpill pink">★ 對方最愛</span>' : ''}${visited ? '<span class="bpill">去過</span>' : ''}<span class="sp"></span><span class="gold small">₣${fmt(vn.cost)}</span></div>
          <div class="dim small" style="margin:4px 0 6px">${esc(vn.d)}</div>
          <button class="btn small ${fav ? 'primary' : ''}" data-ba="date_go" data-id="${esc(n.id)}" data-venue="${esc(vn.k)}" ${dis(!B.inTown || !n.canDate || poor, !B.inTown ? '回地面才能約會' : poor ? '法利不夠' : n.dateWhy)}>邀 ${esc(n.n)} 前往這裡</button>
        </div>`;
      }).join('');
      modal.innerHTML = `<div class="mbox bond-picker">
        <div class="bt-head">
          <div><div class="bt-title">🌸 邀 ${esc(n.n)} 去歐拉麗約會</div><div class="dim small">選中合拍的地點可額外提升心動值（每日一次）</div></div>
          <button class="x" data-ba="picker_close">×</button>
        </div>
        <div class="bv-list">${venuesHtml}</div>
      </div>`;
      return;
    }

    // 3) 背包汰換裝備贈送挑選器
    if (pickGiftFor) {
      const n = (B.list || []).find((x) => x.id === pickGiftFor);
      if (!n) { pickGiftFor = null; modal.hidden = true; return; }
      const compat = (B.giftBag || []).filter((it) => it.cat !== 'weapon' || !it.sub || it.sub === n.wtK);
      const sig = `gift:${n.id}:${compat.map((x) => x.id).join(',')}`;
      if (sig === lastSceneSig && !modal.hidden) return;
      lastSceneSig = sig;
      modal.hidden = false;
      const listHtml = compat.length
        ? compat.map((it) => {
          const cur = n.gifts && n.gifts[it.cat];
          const up = !cur || it.score >= (cur.score || 0);
          return `<div class="bg-row">
            <div><b style="color:${Q_COLOR[it.q] || '#ddd'}">${esc(it.n)}${it.plus ? ` +${it.plus}` : ''}</b> <span class="dim small">（${it.cat === 'weapon' ? '武器' : it.cat === 'armor' ? '防具' : '飾品'}・強度 ${it.score}）</span>
            ${up ? '<span class="green small">▲ 會裝備上並提升實戰</span>' : '<span class="dim small">（已佩帶更強裝備，仍可收下加好感）</span>'}</div>
            <button class="btn small primary" data-ba="gift_go" data-id="${esc(n.id)}" data-item="${esc(it.id)}" ${dis(!B.inTown, '回地面再親手贈送')}>親手贈送</button>
          </div>`;
        }).join('')
        : `<div class="dim" style="padding:18px 0">背包裡目前沒有未上鎖且適合 ${esc(n.n)}（${esc(n.wt)}／防具／飾品）的裝備。去地城多撿幾件淘汰神裝回來送給對方吧！</div>`;
      modal.innerHTML = `<div class="mbox bond-picker">
        <div class="bt-head">
          <div><div class="bt-title">🎁 親手贈送裝備給 ${esc(n.n)}</div><div class="dim small">慣用：${esc(n.wt)}・防具與飾品通用。贈裝會真正強化對方隨行戰力！</div></div>
          <button class="x" data-ba="picker_close">×</button>
        </div>
        <div class="bg-list">${listHtml}</div>
      </div>`;
      return;
    }

    lastSceneSig = '';
    modal.hidden = true;
  }

  // 彈窗點擊事件
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      if (OI.V && OI.V.bond && OI.V.bond.scene) cmd('bond_close');
      else { closePickers(); lastSceneSig = ''; modal.hidden = true; }
      return;
    }
    const b = e.target.closest('[data-ba]'); if (!b || b.disabled) return;
    const a = b.dataset.ba;
    if (a === 'reply') { cmd('bond_reply', { ch: b.dataset.ch }); return; }
    if (a === 'close') { cmd('bond_close'); closePickers(); lastSceneSig = ''; modal.hidden = true; return; }
    if (a === 'picker_close') { closePickers(); lastSceneSig = ''; modal.hidden = true; return; }
    if (a === 'date_go') { closePickers(); lastSceneSig = ''; cmd('bond_date_start', { id: b.dataset.id, venue: b.dataset.venue }); return; }
    if (a === 'gift_go') {
      const ok = confirm('親手把這件裝備送給對方嗎？（送出後會從背包移出，由對方佩帶使用）');
      if (!ok) return;
      closePickers(); lastSceneSig = '';
      cmd('bond_gift_eq', { id: b.dataset.id, itemId: b.dataset.item });
    }
  });

  // 開放給 world_ui.js 的 NPC 卡片快速開啟長談或跳轉羈絆冊
  OI.openBondStory = (id, stage) => cmd('bond_story_start', { id, stage });
  OI.openBondDate = (id) => { pickDateFor = String(id); pickGiftFor = null; lastSceneSig = ''; if (OI.V) renderModal(OI.V); };
  OI.openBondGift = (id) => { pickGiftFor = String(id); pickDateFor = null; lastSceneSig = ''; if (OI.V) renderModal(OI.V); };

  // 每次推送更新：維護彈窗與羈絆冊未讀徽章
  OI.always((v) => {
    renderModal(v);
    const n = (v && v.bond && v.bond.unread) || 0;
    for (const btn of document.querySelectorAll('#tabs [data-tab=bond], [data-subtab=bond]')) {
      btn.classList.toggle('tab-alert', n > 0);
      btn.title = n > 0 ? `有 ${n} 位夥伴可以觸發新的深度長談！` : '羈絆冊與戀愛系統';
    }
  });

  // 輔助進度條
  const bbar = (v, cls) => `<span class="bbar ${cls || ''}"><i style="width:${Math.max(0, Math.min(100, v || 0))}%"></i></span>`;

  function partnerCard(n, B) {
    const gifts = Object.values(n.gifts || {}).filter(Boolean);
    const stageBtns = ['s1', 's2', 's3', ...(n.isLover ? ['s4'] : [])].map((st) => {
      const done = (n.stories || []).includes(st);
      const isNext = n.nextStory === st;
      if (!done && !isNext) return `<span class="bpill dim">${STAGE_LABEL[st]}</span>`;
      return `<button class="btn small ${isNext ? 'primary b-glow' : ''}" data-bo="story" data-id="${esc(n.id)}" data-stage="${st}" ${dis(!B.inTown, '回地面再靜心長談')}>${isNext ? '✨ ' : '✓ '}${STAGE_LABEL[st]}</button>`;
    }).join('');
    return `<div class="bcard ${n.isLover ? 'lover' : n.tierLv >= 3 ? 'sworn' : ''}">
      <div class="row">
        <b>${n.isLover ? '💍 ' : ''}${esc(n.n)}</b>
        ${n.alias ? `<span class="dim small">『${esc(n.alias)}』</span>` : ''}
        <span class="bpill ${n.isLover ? 'pink' : n.tierLv >= 3 ? 'gold' : n.tierLv >= 2 ? 'ok' : ''}">${esc(n.tierN)}</span>
        ${n.mine ? '<span class="bpill ok">家人</span>' : ''}
        <span class="sp"></span>
        ${lvb(n.lv, 0)}
      </div>
      <div class="dim small" style="margin:2px 0 6px">${esc(n.fam)}・${esc(n.wt)}（${esc(n.rn)}）・${esc(n.pers)}${n.bonusPct > 0 ? `・<span class="green">贈裝／羈絆實戰 +${n.bonusPct}%</span>` : ''}</div>
      <div class="bmeters">
        <span class="small">好感 ${bbar(n.aff, 'aff')} <b>${n.aff}</b></span>
        <span class="small">心動 ${bbar(n.heart, 'heart')} <b class="pink-t">${n.heart}</b></span>
      </div>
      <div class="bmem small dim">
        <span>並肩 ${n.runs} 趟</span>・<span>強敵 ${n.kills}</span>・<span>約會 ${n.dateCount} 次</span>${n.savedMe > 0 ? `・<span>救援 ${n.savedMe} 次</span>` : ''}
        ${n.lords && n.lords.length ? `・<span class="gold">共同討伐：${esc(n.lords.slice(-3).join('、'))}</span>` : ''}
      </div>
      ${n.tags && n.tags.length ? `<div class="btags">${n.tags.map((t) => `<span class="btag">🏷 ${esc(t)}</span>`).join('')}</div>` : ''}
      ${gifts.length ? `<div class="small" style="margin-top:4px">✦ 佩帶贈裝：${gifts.map((g) => `<span style="color:${Q_COLOR[g.q] || '#ddd'}">「${esc(g.n)}${g.plus ? ' +' + g.plus : ''}」</span>`).join('・')}</div>` : ''}
      ${n.keepsake ? `<div class="small gold" style="margin-top:3px">🗝 信物「${esc(n.keepsake.n)}」<span class="dim">——${esc(n.keepsake.d)}</span></div>` : ''}
      <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">${stageBtns}</div>
      <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:6px">
        <button class="btn small" data-bo="date" data-id="${esc(n.id)}" ${dis(!B.inTown || !n.canDate, !B.inTown ? '回地面才能約會' : n.dateWhy)}>🌸 歐拉麗約會${n.datedToday ? '（今日已約）' : ''}</button>
        <button class="btn small" data-bo="gift" data-id="${esc(n.id)}" ${dis(!B.inTown || n.aff < 30, !B.inTown ? '回地面才能贈裝' : '好感度 30 以上才好意思收下裝備')}>🎁 贈送汰換裝</button>
        <button class="btn small" data-wa="w_date" data-wid="${esc(n.id)}" ${dis(n.aff < 30 || n.stK === 'hurt' || n.stK === 'exp', n.aff < 30 ? '好感度 30 以上才約得到' : '對方現在沒空')}>⚔️ 約下地城</button>
        ${(!n.isLover && !B.lover && n.aff >= 60) ? `<button class="btn small ${n.canConfess ? 'primary b-rom' : ''}" data-bo="confess" data-id="${esc(n.id)}" ${dis(!B.inTown || !n.canConfess, !B.inTown ? '回地面再慎重告白' : n.confessWhy)}>💍 正式告白</button>` : ''}
        ${n.isLover ? `<button class="btn small" data-bo="breakup" data-id="${esc(n.id)}" ${dis(!B.inTown, '回地面再好好道別')}>🕊 好好道別</button>` : ''}
      </div>
    </div>`;
  }

  // 註冊「歐拉麗 › 💞 羈絆冊」分頁
  const pg = OI.tab('bond', '羈絆冊', (v, el) => {
    const B = v && v.bond;
    if (!B) { el.innerHTML = '<div class="dim">正在整理歐拉麗的羈絆紀錄…</div>'; return; }
    const list = B.list || [];
    const lovRec = B.lover ? list.find((x) => x.id === B.lover.id) : null;
    const unreadN = list.filter((x) => !!x.nextStory).length;
    const closeN = list.filter((x) => x.aff >= 60).length;
    const famN = list.filter((x) => x.mine).length;

    const shown = list.filter((x) => {
      if (filter === 'unread') return !!x.nextStory;
      if (filter === 'close') return x.aff >= 60;
      if (filter === 'fam') return x.mine;
      return true;
    });

    let h = `<div class="cardh">💞 歐拉麗羈絆冊 <span class="dim small">深度長談・歐拉麗約會・汰換贈裝・雙人合體連攜・戀愛誓約</span></div>`;
    h += `<div class="small dim" style="margin-bottom:8px">熟識（30）可長談並贈送汰換裝備強化隊友；摯友（60）解鎖歐拉麗約會與戰場默契追擊／救援；過命之交（85）解鎖雙人合體連攜技，且約會滿 2 次、心動達 60 即可正式告白。</div>`;

    if (B.lover && lovRec) {
      h += `<div class="blover-hero">
        <div class="row"><b class="pink-t" style="font-size:16px">💍 誓約戀人・${esc(lovRec.n)}</b>${lovRec.alias ? `<span class="dim small">『${esc(lovRec.alias)}』</span>` : ''}<span class="sp"></span><span class="bpill pink">相伴第 ${B.lover.days} 天</span></div>
        <div class="small" style="margin:5px 0">${B.lover.keepsake ? `🗝 定情信物「<b class="gold">${esc(B.lover.keepsake.n)}</b>」——<span class="dim">${esc(B.lover.keepsake.d)}</span>` : ''}</div>
        <div class="small dim">戀人專屬：回城歸來迎候與偶發手箋、戰場隨行每趟一次「誓約守護」擋下致命一擊、以及專屬「誓約之夜」長談。</div>
      </div>`;
    }

    h += `<div class="chips" style="margin:8px 0">
      <button class="chip ${filter === 'all' ? 'on' : ''}" data-bf="all">全部夥伴（${list.length}）</button>
      <button class="chip ${filter === 'unread' ? 'on' : ''}" data-bf="unread">✨ 有新長談（${unreadN}）</button>
      <button class="chip ${filter === 'close' ? 'on' : ''}" data-bf="close">💛 摯友以上（${closeN}）</button>
      <button class="chip ${filter === 'fam' ? 'on' : ''}" data-bf="fam">🏠 本眷族（${famN}）</button>
    </div>`;

    if (!shown.length) {
      h += `<div class="dim" style="padding:20px 6px">${list.length ? '這個篩選分類下目前沒有人。' : '還沒有認識的冒險者夥伴——去醉鹿亭請幾杯酒，或在地城與人並肩作戰吧！'}</div>`;
    } else {
      h += `<div class="blist">${shown.map((n) => partnerCard(n, B)).join('')}</div>`;
    }

    el.innerHTML = h;
  });

  pg.addEventListener('click', (e) => {
    const f = e.target.closest('[data-bf]');
    if (f) { filter = f.dataset.bf; OI.rerender(); return; }
    const b = e.target.closest('[data-bo]'); if (!b || b.disabled) return;
    const act = b.dataset.bo, id = b.dataset.id;
    if (act === 'story') { cmd('bond_story_start', { id, stage: b.dataset.stage }); return; }
    if (act === 'date') { OI.openBondDate(id); return; }
    if (act === 'gift') { OI.openBondGift(id); return; }
    if (act === 'confess') {
      if (confirm('要帶著真心前往巴別塔下，向對方正式告白嗎？')) cmd('bond_confess_start', { id });
      return;
    }
    if (act === 'breakup') {
      if (confirm('真的要與戀人好好道別、結束這段戀愛誓約嗎？（之後仍會保留回憶並維持戰友關係）')) cmd('bond_breakup', { id });
    }
  });
})();
