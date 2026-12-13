// 歐拉麗・文字掛機版（fun 分支）：絆之物語前端介面（快取＋差異重繪＋分頁）
// 包含：「歐拉麗 › 💞 羈絆冊」分頁、沈浸式互動對話／約會／告白劇場彈窗、五大地標約會挑選器與背包贈裝挑選器
'use strict';
(() => {
  const { $, esc, fmt, cmd, dis, lvb } = OI;

  const PAGE_SIZE = 10;
  let filter = 'all';
  let query = '';
  let page = 0;
  let pickDateFor = null; // npc id
  let pickGiftFor = null; // npc id
  let pickChildNew = false;
  let lastSceneSig = '';
  let lastTabSig = '';
  let lastUnread = -1;
  let lastCoupleSig = '';

  // 快取伺服器最後一次送來的完整 bond 視圖，平常 0.5 秒只吃輕量 bondLite，零卡頓
  let BFULL = null;
  let BMAP = new Map();

  const STAGE_LABEL = { s1: 'Ⅰ 熟識長談', s2: 'Ⅱ 摯友長談', s3: 'Ⅲ 過命長談', s4: 'Ⅳ 誓約之夜' };
  const Q_COLOR = { myth: '#e85d5d', violet: '#b97aff', named: '#e8b85c', fine: '#6cc0ff', rare: '#72d48c', good: '#c8d0d8', common: '#999' };

  function syncBondCache(v) {
    if (!v) return BFULL;
    if (v.bond) {
      BFULL = v.bond;
      BMAP = new Map();
      const L = BFULL.list || [];
      for (let i = 0; i < L.length; i++) BMAP.set(String(L[i].id), L[i]);
    } else if (v.bondLite && BFULL) {
      BFULL.unread = v.bondLite.unread;
      BFULL.inTown = v.bondLite.inTown;
      BFULL.scene = v.bondLite.scene;
      BFULL.lover = v.bondLite.lover;
      if (v.bondLite.children) BFULL.children = v.bondLite.children;
      BFULL.ver = v.bondLite.ver;
    }
    return BFULL;
  }

  OI.bondOf = (id) => BMAP.get(String(id)) || null;
  OI.bondFull = () => BFULL;

  // 左上角角色卡的粉色情侶／家庭標記（告白成功後自動出現，點擊直達羈絆冊）
  const coupleBadge = document.createElement('div');
  coupleBadge.id = 'coupleBadge';
  coupleBadge.className = 'couple-badge';
  coupleBadge.hidden = true;
  coupleBadge.addEventListener('click', () => {
    const tb = document.querySelector('#tabs [data-tab=bond]');
    if (tb) tb.click();
  });
  {
    const meCard = document.querySelector('section.card.me');
    const hpWrap = $('hpWrap');
    if (meCard && hpWrap) meCard.insertBefore(coupleBadge, hpWrap);
  }

  // 建立劇場彈窗與挑選器彈窗
  const modal = document.createElement('div');
  modal.id = 'bondModal';
  modal.className = 'modal bond-modal';
  modal.hidden = true;
  document.body.appendChild(modal);

  function closePickers() { pickDateFor = null; pickGiftFor = null; pickChildNew = false; }

  function renderModal(v) {
    const B = syncBondCache(v);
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
      const n = BMAP.get(String(pickDateFor));
      if (!n) { pickDateFor = null; modal.hidden = true; return; }
      const sig = `date:${n.id}:${v.money}:${n.canDate}:${B.inTown}`;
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
      const n = BMAP.get(String(pickGiftFor));
      if (!n) { pickGiftFor = null; modal.hidden = true; return; }
      const compat = (B.giftBag || []).filter((it) => it.cat !== 'weapon' || !it.sub || it.sub === n.wtK);
      const sig = `gift:${n.id}:${B.inTown}:${compat.map((x) => x.id).join(',')}`;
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

    // 4) 迎接新生命取名彈窗
    if (pickChildNew && B.lover) {
      const sig = `chnew:${B.lover.id}:${B.inTown}`;
      if (sig === lastSceneSig && !modal.hidden) return;
      lastSceneSig = sig;
      modal.hidden = false;
      const wopts = [['sword', '單手劍'], ['dagger', '短刀'], ['spear', '長槍'], ['heavy', '重武器'], ['bow', '弓'], ['staff', '法杖'], ['fist', '拳套']]
        .map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
      modal.innerHTML = `<div class="mbox bond-picker rom">
        <div class="bt-head">
          <div><div class="bt-title">🏡 與 ${esc(B.lover.n)} 迎接新生命</div><div class="dim small">陪伴孩子經歷搖籃、童年與見習，成年後將正式加入歐拉麗成為可編隊同行的冒險者！</div></div>
          <button class="x" data-ba="picker_close">×</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;padding:6px 0">
          <label class="small">幫孩子取一個名字（1～10 字，不可含空白）
            <input id="chNameInp" maxlength="10" placeholder="例如：小星、艾莉、雷歐" style="width:100%;margin-top:4px;padding:7px 9px;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:5px">
          </label>
          <label class="small">預期傳承的武器路線
            <select id="chWtSel" style="width:100%;margin-top:4px;padding:7px 9px">${wopts}</select>
          </label>
          <div class="row" style="margin-top:4px">
            <button class="btn primary b-rom" data-ba="child_create" ${dis(!B.inTown, '回地面再決定')}>💕 迎接這個小生命</button>
            <button class="btn" data-ba="picker_close">先再想想</button>
          </div>
        </div>
      </div>`;
      setTimeout(() => { const inp = document.getElementById('chNameInp'); if (inp) inp.focus(); }, 20);
      return;
    }

    if (lastSceneSig) { lastSceneSig = ''; modal.hidden = true; }
  }

  // 彈窗點擊事件
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      if (BFULL && BFULL.scene) cmd('bond_close');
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
      return;
    }
    if (a === 'child_create') {
      const inp = document.getElementById('chNameInp'), sel = document.getElementById('chWtSel');
      const nm = (inp && inp.value || '').trim();
      if (!nm) { OI.toast('請先幫孩子取一個名字！'); return; }
      closePickers(); lastSceneSig = ''; modal.hidden = true;
      cmd('bond_child_new', { name: nm, wt: sel ? sel.value : 'sword' });
    }
  });

  OI.openBondStory = (id, stage) => cmd('bond_story_start', { id, stage });
  OI.openBondDate = (id) => { pickDateFor = String(id); pickGiftFor = null; lastSceneSig = ''; if (OI.V) renderModal(OI.V); };
  OI.openBondGift = (id) => { pickGiftFor = String(id); pickDateFor = null; lastSceneSig = ''; if (OI.V) renderModal(OI.V); };

  // 每次推送更新：極輕量維護彈窗、左上粉色情侶徽章與未讀徽章（只在變動時動 DOM）
  OI.always((v) => {
    const B = syncBondCache(v);
    renderModal(v);
    const n = (B && B.unread) || 0;
    if (n !== lastUnread) {
      lastUnread = n;
      for (const btn of document.querySelectorAll('#tabs [data-tab=bond], [data-subtab=bond]')) {
        btn.classList.toggle('tab-alert', n > 0);
        btn.title = n > 0 ? `有 ${n} 位夥伴可以觸發新的深度長談！` : '羈絆冊與戀愛系統';
      }
    }
    const lov = B && B.lover;
    const kids = (B && B.children) || [];
    const csig = lov ? `${lov.id}:${lov.days}:${kids.map((k) => k.n + k.stageLv).join(',')}` : '';
    if (csig !== lastCoupleSig) {
      lastCoupleSig = csig;
      if (lov) {
        coupleBadge.hidden = false;
        const tip = lov.keepsake ? `定情信物「${lov.keepsake.n}」——點擊開啟羈絆冊` : '點擊開啟羈絆冊';
        coupleBadge.title = tip;
        coupleBadge.innerHTML = `<span class="cp-heart">♥</span> <b>${esc(lov.n)}</b> <span class="cp-days">相戀第 ${lov.days} 天</span>${kids.length ? `<span class="cp-kid">🏡 ${kids.map((k) => esc(k.n)).join('・')}</span>` : ''}`;
      } else {
        coupleBadge.hidden = true;
      }
    }
  });

  const bbar = (v, cls) => `<span class="bbar ${cls || ''}"><i style="width:${Math.max(0, Math.min(100, v || 0))}%"></i></span>`;

  function partnerCard(n, B) {
    const gifts = Object.values(n.gifts || {}).filter(Boolean);
    const STAGE_HINT = {
      s1: '好感度 30 解鎖',
      s2: '好感度 60、完成第一段長談且共同擊殺 150 隻怪物解鎖',
      s3: '好感度 85、完成第二段長談且共同擊殺 1,500 隻怪物解鎖',
      s4: '成為誓約戀人後解鎖',
    };
    const stageBtns = ['s1', 's2', 's3', ...(n.isLover ? ['s4'] : [])].map((st) => {
      const done = (n.stories || []).includes(st);
      const isNext = n.nextStory === st;
      if (!done && !isNext) return `<span class="bpill dim" title="${STAGE_HINT[st]}">${STAGE_LABEL[st]}</span>`;
      return `<button class="btn small ${isNext ? 'primary b-glow' : ''}" data-bo="story" data-id="${esc(n.id)}" data-stage="${st}" ${dis(!B.inTown, '回地面再靜心長談')}>${isNext ? '✨ ' : '✓ '}${STAGE_LABEL[st]}</button>`;
    }).join('');
    return `<div class="bcard ${n.isLover ? 'lover' : n.tierLv >= 3 ? 'sworn' : ''}">
      <div class="row">
        <b>${n.isLover ? '💍 ' : ''}${esc(n.n)}</b>
        ${n.alias ? `<span class="dim small">『${esc(n.alias)}』</span>` : ''}
        <span class="bpill ${n.isLover ? 'pink' : n.tierLv >= 3 ? 'gold' : n.tierLv >= 2 ? 'ok' : ''}">${esc(n.tierN)}</span>
        ${n.mine ? '<span class="bpill ok">家人</span>' : ''}
        <span class="sp"></span>
        ${lvb(n.lv, n.lvTier || 0)}
      </div>
      <div class="dim small" style="margin:2px 0 6px">${esc(n.fam)}・${esc(n.wt)}（${esc(n.rn)}）・${esc(n.pers)}${n.bonusPct > 0 ? `・<span class="green">贈裝／羈絆實戰 +${n.bonusPct}%</span>` : ''}</div>
      <div class="bmeters">
        <span class="small">好感 ${bbar(n.aff, 'aff')} <b>${n.aff}</b></span>
        <span class="small">心動 ${bbar(n.heart, 'heart')} <b class="pink-t">${n.heart}</b></span>
      </div>
      <div class="bmem small dim">
        <span>共同擊殺 <b style="color:var(--text)">${fmt(n.coKills || 0)}</b> 隻</span>・<span>強敵 ${n.kills}</span>・<span>約會 ${n.dateCount} 次</span>${n.savedMe > 0 ? `・<span>救援 ${n.savedMe} 次</span>` : ''}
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

  // 註冊「歐拉麗 › 💞 羈絆冊」分頁（嚴格差異重繪＋分頁，切換毫秒級零卡頓）
  const pg = OI.tab('bond', '羈絆冊', (v, el) => {
    const B = syncBondCache(v);
    if (!B) { el.innerHTML = '<div class="dim">正在整理歐拉麗的羈絆紀錄…</div>'; lastTabSig = ''; return; }
    const sig = `${B.ver || ''}|${B.inTown ? 1 : 0}|${filter}|${query}|${page}`;
    if (sig === lastTabSig && el.childElementCount > 0) return;
    lastTabSig = sig;

    const list = B.list || [];
    const lovRec = B.lover ? BMAP.get(String(B.lover.id)) : null;
    let unreadN = 0, closeN = 0, famN = 0;
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      if (x.nextStory) unreadN++;
      if (x.aff >= 60) closeN++;
      if (x.mine) famN++;
    }

    const q = query.trim().toLowerCase();
    const shown = list.filter((x) => {
      if (filter === 'unread' && !x.nextStory) return false;
      if (filter === 'close' && x.aff < 60) return false;
      if (filter === 'fam' && !x.mine) return false;
      if (q && !(x.n.toLowerCase().includes(q) || (x.fam || '').toLowerCase().includes(q) || (x.alias || '').toLowerCase().includes(q))) return false;
      return true;
    });

    const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    if (page >= pages) page = pages - 1;
    const slice = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    let h = `<div class="cardh">💞 歐拉麗羈絆冊 <span class="dim small">深度長談・歐拉麗約會・汰換贈裝・雙人合體連攜・戀愛誓約</span></div>`;
    h += `<div class="small dim" style="margin-bottom:8px">熟識（好感 30）解鎖首段長談與贈裝；摯友（好感 60＋共同擊殺 150 隻）解鎖約會與戰場救援；過命之交（好感 85＋共同擊殺 1,500 隻）解鎖雙人合體連攜技；告白需好感 90、心動 80、共同擊殺 10,000 隻怪物與約會 4 次（至少 3 個不同地標）。帶隊友打怪雙方恩惠平級，對方也會同步長偉業並自我換裝！</div>`;

    if (B.lover && lovRec) {
      h += `<div class="blover-hero">
        <div class="row"><b class="pink-t" style="font-size:16px">💕 誓約戀人・${esc(lovRec.n)}</b>${lovRec.alias ? `<span class="dim small">『${esc(lovRec.alias)}』</span>` : ''}<span class="sp"></span><span class="bpill pink">相伴第 ${B.lover.days} 天</span></div>
        <div class="small" style="margin:5px 0">${B.lover.keepsake ? `🗝 定情信物「<b class="gold">${esc(B.lover.keepsake.n)}</b>」——<span class="dim">${esc(B.lover.keepsake.d)}</span>` : ''}</div>
        <div class="small dim">戀人專屬：左上角與隊伍卡粉色情侶標記、地城戰場甜蜜打情罵俏、回城迎候與手箋、每趟一次「誓約守護」擋下致命一擊，以及共築小家庭養育下一代！</div>
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
          <button class="btn small ${B.canChild ? 'primary b-rom' : ''}" data-bo="child_new" ${dis(!B.inTown || !B.canChild, !B.inTown ? '回地面再與戀人商量' : B.childWhy)}>🏡 迎接新生命（養育下一代）</button>
        </div>
      </div>`;
    }

    const kids = B.children || [];
    if (kids.length) {
      h += `<div class="bfam-sec"><div class="cardh" style="margin-bottom:6px">🏡 我們的小家庭・下一代 <span class="dim small">成年後會成為活體冒險者，一家三口並肩下地城！</span></div>`;
      h += kids.map((ch) => {
        const pct = Math.min(100, Math.round((ch.pts / 9) * 100));
        const acts = ch.grown
          ? `<button class="btn small primary" data-bo="open_party">⚔️ 前往隊伍編組（一家三口出擊）</button>`
          : (B.careActs || []).map((a) => `<button class="btn small" data-bo="child_care" data-cid="${esc(ch.id)}" data-act="${esc(a.k)}" title="${esc(a.d)}" ${dis(!B.inTown || ch.caredToday, !B.inTown ? '回地面才能陪伴孩子' : '今天已經陪過孩子了，明天再來')}>${esc(a.n)}</button>`).join('');
        return `<div class="bchild-card ${ch.grown ? 'grown' : ''}">
          <div class="row"><b>${ch.grown ? '🌟 ' : '🍼 '}${esc(ch.n)}</b><span class="bpill ${ch.grown ? 'gold' : 'pink'}">${esc(ch.stageN)}</span><span class="dim small">雙親：你 × ${esc(ch.parentN)}・${esc(ch.wt)}・${esc(ch.pers)}</span><span class="sp"></span><span class="small gold">${ch.grown ? '已成年登錄' : `成長 ${ch.pts}/9`}</span></div>
          ${ch.grown ? '' : `<div class="small dim" style="margin:4px 0">${bbar(pct, 'heart')} ${esc(ch.stageD)}</div>`}
          ${ch.diary && ch.diary.length ? `<div class="bdiary small dim">${ch.diary.map((d) => `<div>・${esc(d)}</div>`).join('')}</div>` : ''}
          <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:6px">${acts}</div>
        </div>`;
      }).join('');
      h += `</div>`;
    }

    h += `<div class="row" style="margin:8px 0;flex-wrap:wrap;gap:6px">
      <div class="chips" style="margin:0">
        <button class="chip ${filter === 'all' ? 'on' : ''}" data-bf="all">全部（${list.length}）</button>
        <button class="chip ${filter === 'unread' ? 'on' : ''}" data-bf="unread">✨ 新長談（${unreadN}）</button>
        <button class="chip ${filter === 'close' ? 'on' : ''}" data-bf="close">💛 摯友以上（${closeN}）</button>
        <button class="chip ${filter === 'fam' ? 'on' : ''}" data-bf="fam">🏠 本眷族（${famN}）</button>
      </div>
      <span class="sp"></span>
      <input id="bondSearch" class="small" style="width:140px;padding:3px 7px;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:4px" placeholder="搜尋名字／眷族…" value="${esc(query)}">
    </div>`;

    if (!slice.length) {
      h += `<div class="dim" style="padding:20px 6px">${list.length ? '這個條件下目前沒有人。' : '還沒有認識的冒險者夥伴——去醉鹿亭請幾杯酒，或在地城與人並肩作戰吧！'}</div>`;
    } else {
      h += `<div class="blist">${slice.map((n) => partnerCard(n, B)).join('')}</div>`;
      if (pages > 1) {
        h += `<div class="row" style="margin-top:10px;justify-content:center;gap:10px">
          <button class="btn small" data-bp="-1" ${dis(page <= 0)}>◀ 上一頁</button>
          <span class="dim small">第 ${page + 1} / ${pages} 頁（共 ${shown.length} 位）</span>
          <button class="btn small" data-bp="1" ${dis(page >= pages - 1)}>下一頁 ▶</button>
        </div>`;
      }
    }

    const hadFocus = document.activeElement && document.activeElement.id === 'bondSearch';
    const selPos = hadFocus ? document.activeElement.selectionStart : null;
    el.innerHTML = h;
    if (hadFocus) {
      const inp = document.getElementById('bondSearch');
      if (inp) { inp.focus(); if (selPos != null) inp.setSelectionRange(selPos, selPos); }
    }
  });

  pg.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'bondSearch') {
      query = e.target.value || '';
      page = 0;
      lastTabSig = '';
      OI.rerender();
    }
  });

  pg.addEventListener('click', (e) => {
    const f = e.target.closest('[data-bf]');
    if (f) { filter = f.dataset.bf; page = 0; lastTabSig = ''; OI.rerender(); return; }
    const p = e.target.closest('[data-bp]');
    if (p && !p.disabled) { page = Math.max(0, page + +p.dataset.bp); lastTabSig = ''; OI.rerender(); return; }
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
      return;
    }
    if (act === 'child_new') {
      pickChildNew = true; pickDateFor = null; pickGiftFor = null; lastSceneSig = '';
      if (OI.V) renderModal(OI.V);
      return;
    }
    if (act === 'child_care') {
      cmd('bond_child_care', { childId: b.dataset.cid, act: b.dataset.act });
      return;
    }
    if (act === 'open_party') {
      if (OI.openPartyForm) OI.openPartyForm();
    }
  });
})();
