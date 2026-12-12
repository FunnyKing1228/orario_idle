// 歐拉麗精緻體驗合集：
// 1. 巴別塔 70 層迷宮垂直斷面圖（dmap）
// 2. 歐拉麗年代記（chron：全城編年史＋個人冒險軌跡）
// 3. 引路人契約（mentor：老手帶新朋友入坑）
// 4. 地城偶發短篇抉擇奇遇橫幅（curio）
// 5. 公會招待員漸進新手導覽卡（Lv.1 專屬、可一鍵收起）
// 6. 極致克制的 Web Audio 氛圍音效＋紅／紫裝掉寶高光橫幅（sfx）
'use strict';
(() => {
  const { $, esc, fmt, cmd } = OI;

  // ================= 6. Web Audio 氛圍音效＋掉寶高光橫幅 =================
  let sfxOn = (() => { try { return localStorage.getItem('oi_sfx') !== '0'; } catch (_) { return true; } })();
  let actx = null;
  const ctx = () => {
    if (!sfxOn) return null;
    try {
      if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); }
      if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
      return actx;
    } catch (_) { return null; }
  };
  function tone(freq, dur, type = 'sine', vol = 0.05, delay = 0) {
    const a = ctx(); if (!a) return;
    try {
      const t0 = a.currentTime + delay;
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (_) { /* */ }
  }
  const SFX = {
    loot()   { tone(880, .18, 'triangle', .055, 0); tone(1318.5, .28, 'sine', .05, .09); },
    lvup()   { tone(523.25, .22, 'sine', .05, 0); tone(659.25, .22, 'sine', .05, .1); tone(783.99, .36, 'triangle', .055, .2); },
    anvil()  { tone(1174, .12, 'triangle', .045, 0); tone(1568, .18, 'sine', .035, .06); },
    fail()   { tone(220, .18, 'sawtooth', .03, 0); tone(165, .24, 'triangle', .03, .08); },
    horn()   { tone(146.8, .35, 'sawtooth', .035, 0); tone(220, .45, 'triangle', .04, .14); },
    curio()  { tone(587.3, .16, 'sine', .04, 0); tone(880, .24, 'sine', .035, .08); },
    trophy() { tone(523.25, .16, 'triangle', .05, 0); tone(659.25, .16, 'triangle', .05, .09); tone(1046.5, .36, 'sine', .055, .18); },
  };
  OI.sfx = SFX;
  const sfxBtn = $('sfxBtn');
  const paintSfx = () => {
    if (!sfxBtn) return;
    sfxBtn.textContent = sfxOn ? '🔊 音效' : '🔇 靜音';
    sfxBtn.classList.toggle('muted', !sfxOn);
    sfxBtn.title = sfxOn ? '氛圍音效開啟中（點一下靜音）' : '氛圍音效已靜音（點一下開啟）';
  };
  if (sfxBtn) {
    paintSfx();
    sfxBtn.addEventListener('click', () => {
      sfxOn = !sfxOn;
      try { localStorage.setItem('oi_sfx', sfxOn ? '1' : '0'); } catch (_) {}
      paintSfx();
      if (sfxOn) SFX.curio();
    });
  }

  // 紅／紫裝掉寶高光橫幅
  let flashT = 0;
  function showLootFlash(kind, title, sub) {
    const el = $('lootFlash'); if (!el) return;
    el.className = 'lootflash ' + kind;
    el.innerHTML = `<span class="lf-ic">${kind === 'myth' ? '🔥' : kind === 'violet' ? '🟣' : '🏆'}</span><div><b>${esc(title)}</b>${sub ? `<div class="small">${esc(sub)}</div>` : ''}</div>`;
    el.hidden = false;
    clearTimeout(flashT);
    flashT = setTimeout(() => { el.hidden = true; }, 3400);
  }

  let seenLogI = 0, lastCanLv = false, lastCurioKey = '', lastTrophyN = -1;

  // ================= 4. 地城短篇抉擇奇遇橫幅 =================
  const curioEl = document.createElement('section');
  curioEl.id = 'curioBox'; curioEl.className = 'curio-box'; curioEl.hidden = true;
  { const ev = $('evBox'); if (ev) ev.after(curioEl); }
  curioEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-curio]'); if (!b) return;
    cmd('curio_act', { ch: b.dataset.curio });
  });

  // ================= 5. 公會招待員新手導覽卡 =================
  let rookieHide = (() => { try { return localStorage.getItem('oi_rguide') === '0'; } catch (_) { return false; } })();
  const guideEl = document.createElement('section');
  guideEl.id = 'rookieGuide'; guideEl.className = 'rguide'; guideEl.hidden = true;
  { const act = $('tab-act'); if (act) act.prepend(guideEl); }
  guideEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-rg-close]')) {
      rookieHide = true;
      try { localStorage.setItem('oi_rguide', '0'); } catch (_) {}
      guideEl.hidden = true;
      return;
    }
    const go = e.target.closest('[data-rg-tab]');
    if (go) { const b = document.querySelector(`#tabs [data-tab="${go.dataset.rgTab}"]`); if (b) b.click(); }
  });
  let lastGuideSig = '';
  function renderGuide(v) {
    const show = !rookieHide && (v.lv || 1) === 1 && (v.maxFloor || 1) < 10;
    guideEl.hidden = !show; if (!show) return;
    const f = v.maxFloor || 1;
    const steps = [
      { ok: f >= 1 && ((v.sess && v.sess.kills > 0) || v.money > 0 || f > 1), t: '進入 B1 洞窟狩獵，累積魔石與經驗' },
      { ok: !!v.falnaSeen || Object.values(v.stats || {}).some((x) => x > 0), t: '回到地面賣魔石、補藥水，找主神更新恩惠' },
      { ok: f >= 3, t: '推進到 B3，到「角色 › 工坊」試著強化順手裝備' },
      { ok: f >= 5, t: '推進到 B5，解鎖醉鹿亭酒館、二手攤與前輩引路人' },
      { ok: f >= 10, t: '深入霧之森 B10，為 Lv.2 升級偉業做準備！' },
    ];
    const sig = steps.map((s) => (s.ok ? '1' : '0')).join('') + ':' + f;
    if (sig === lastGuideSig) return;
    lastGuideSig = sig;
    const next = steps.find((s) => !s.ok) || steps[steps.length - 1];
    guideEl.innerHTML = `<div class="row"><b class="gold">🌿 公會招待員的新手叮嚀</b><span class="dim small">下一步：${esc(next.t)}</span><span class="sp"></span>
      <button class="btn small" data-rg-tab="dmap">🗺 看迷宮斷面圖</button>
      <button class="btn small" data-rg-tab="mentor">🌱 找前輩引路</button>
      <button class="btn small" data-rg-close="1" title="隨時可收起">已熟悉・收起</button></div>
      <div class="rg-list">${steps.map((s, i) => `<span class="rg-st${s.ok ? ' ok' : ''}">${s.ok ? '✓' : (i + 1) + '.'} ${esc(s.t)}</span>`).join('')}</div>`;
  }

  // 每次狀態推送：更新奇遇橫幅、新手導覽、氛圍音效與掉寶高光
  let lastCurioSig = '';
  OI.always((v, msg) => {
    renderGuide(v);
    // 地城奇遇橫幅
    const C = v.curio && v.curio.ask;
    const inDun = v.loc && !v.loc.town && !v.trip;
    if (C && inDun) {
      curioEl.hidden = false;
      const sig = `${C.k}:${C.left}:${v.potions}`;
      if (sig !== lastCurioSig) {
        lastCurioSig = sig;
        curioEl.innerHTML = `<div class="row"><b class="gold">🕯 迷宮奇遇：${esc(C.title)}</b><span class="sp"></span><span class="dim small">剩 ${C.left} 秒・不選會自動略過</span></div>
          <div class="small" style="margin:4px 0 8px">${esc(C.d)}</div>
          <div class="row">${C.opts.map((o) => `<button class="btn small ${o.k === 'pass' ? '' : 'primary'}" data-curio="${esc(o.k)}" title="${esc(o.hint)}">${esc(o.n)}</button>`).join('')}</div>`;
      }
      if (C.k !== lastCurioKey) { lastCurioKey = C.k; SFX.curio(); }
    } else {
      curioEl.hidden = true; lastCurioSig = '';
      if (!C) lastCurioKey = '';
    }
    // 升級提醒音效
    if (v.canLv && !lastCanLv) SFX.lvup();
    lastCanLv = !!v.canLv;
    // 新據點戰利品高光
    if (v.hq && typeof v.hq.gotN === 'number') {
      if (lastTrophyN >= 0 && v.hq.gotN > lastTrophyN) {
        const newest = (v.hq.list || []).filter((x) => x.got).sort((a, b) => ((b.meta && b.meta.at) || 0) - ((a.meta && a.meta.at) || 0))[0];
        SFX.trophy();
        if (newest) showLootFlash('trophy', `獲得據點戰利品：${newest.n}`, '已自動擺上眷族客廳陳列牆！');
      }
      lastTrophyN = v.hq.gotN;
    }
    // 掃描剛進來的 log 觸發關鍵音效與紅／紫裝掉寶橫幅
    const logs = (msg && msg.log) || [];
    if (msg && msg.full) {
      if (logs.length) seenLogI = logs[logs.length - 1].i || seenLogI;
      return;
    }
    for (const l of logs) {
      if (!l || l.i <= seenLogI) continue;
      seenLogI = l.i;
      const s = String(l.s || '');
      if (s.includes('神匠') && /撿到|獲得|掉落|開出/.test(s)) { SFX.loot(); showLootFlash('myth', '神匠紅裝入手！', s); }
      else if (/紫套|紫裝/.test(s) && /撿到|獲得|掉落|拆開|買了/.test(s)) { SFX.loot(); showLootFlash('violet', '深層紫套入手！', s); }
      else if (/強化成功|進化成/.test(s)) SFX.anvil();
      else if (/強化失敗|碎了/.test(s)) SFX.fail();
      else if (/【黑角】.*出現|樓層主.*現身|歌利亞.*大廳/.test(s)) SFX.horn();
    }
  });

  // ================= 1. 巴別塔 70 層垂直斷面圖（dmap） =================
  let DM = null, dmLast = 0;
  const dmPing = () => { if (Date.now() - dmLast > 45000 && cmd('dmap_open')) dmLast = Date.now(); };
  const dmEl = OI.tab('dmap', '迷宮斷面圖', (v, root) => {
    dmPing();
    if (v.dmap) DM = v.dmap;
    if (!DM) { root.innerHTML = '<div class="dim">繪製巴別塔與地下城斷面圖中…</div>'; return; }
    const sig = JSON.stringify([DM.maxF, DM.curF, DM.tod, DM.bands.map((b) => [b.here, b.unlocked, b.ppl.length, b.boss && b.boss.pct, b.boss && b.boss.alive])]);
    OI.once('x_dmap', [sig], () => { root.innerHTML = renderDmap(DM); });
  }, 'sess');

  const BAND_TONE = {
    town: 'dm-town', upper1: 'dm-up1', upper2: 'dm-up2', mid1: 'dm-mid', goliath: 'dm-boss',
    rivira: 'dm-rv', tree: 'dm-tree', water: 'dm-water', palace: 'dm-palace', extreme: 'dm-ext',
    camp50: 'dm-camp', crystal: 'dm-cry', bell: 'dm-bell', starfall: 'dm-star',
  };
  function renderDmap(D) {
    const todCls = ({ '晨': 'dawn', '午': 'day', '暮': 'dusk', '夜': 'night' })[D.tod] || 'day';
    let h = `<section class="gsec dmap-wrap"><div class="dmap-sky ${todCls}">
      <div class="dmap-spire" aria-hidden="true"></div>
      <div class="dmap-head"><b>🗺 巴別塔與地下城 70 層垂直斷面圖</b><div class="dim small">你的最深紀錄：<b>B${D.maxF}</b>・目前位置：<b>${D.curF === 0 ? '歐拉麗地面' : 'B' + D.curF}</b>・點選已探索區段即可直接出發</div></div></div>
      <div class="dmap-spine">`;
    for (const b of D.bands) {
      const cls = ['dmap-band', BAND_TONE[b.id] || '', b.here ? 'here' : '', b.unlocked ? 'open' : 'lock'].filter(Boolean).join(' ');
      const pplHtml = (b.ppl || []).map((p) => `<span class="dm-pin${p.me ? ' me' : ''}${p.on ? ' on' : ''}" title="${esc(p.alias ? `『${p.alias}』` : '')}${esc(p.n)} Lv.${p.lv}（${p.f === 0 ? '地面' : 'B' + p.f}${p.trip ? ' 移動中' : ''}${p.on ? '・線上' : ''}）">${p.me ? '★ ' : ''}${esc(p.n)}${p.f > 0 ? ` <small>B${p.f}</small>` : ''}</span>`).join('');
      const expHtml = (b.npcExps || []).map((e) => `<span class="dm-exp">🚩 ${esc(e.n)}遠征（B${e.f}）</span>`).join('');
      const bossHtml = b.boss
        ? (b.boss.alive
          ? `<span class="dm-boss-tag live">⚔ ${esc(b.boss.n)} 盤踞中 ${b.boss.pct}%</span>`
          : `<span class="dm-boss-tag down">✓ ${esc(b.boss.n)} 已討伐（約 ${b.boss.left} 分重生）</span>`)
        : '';
      const actBtn = b.unlocked
        ? (b.lo === 0
          ? (b.here ? '<span class="dim small">已在地面</span>' : '<button class="btn small" data-dmgo="town">⌂ 回地面</button>')
          : `<button class="btn small ${b.here ? '' : 'primary'}" data-dmgo="${b.goF}:${esc(b.goZone)}">${b.here ? `前往 B${b.goF}` : `出發 B${b.goF}`}</button>`)
        : '<span class="dim small">🔒 尚未抵達</span>';
      h += `<div class="${cls}"><div class="dm-depth"><b>${esc(b.tag)}</b></div>
        <div class="dm-body"><div class="row"><b>${esc(b.n)}</b>${b.here ? ' <span class="dm-here">你在這裡</span>' : ''}${bossHtml}<span class="sp"></span>${actBtn}</div>
        <div class="dim small">${esc(b.d)}</div>
        ${(pplHtml || expHtml) ? `<div class="dm-pins">${pplHtml}${expHtml}</div>` : ''}</div></div>`;
    }
    h += '</div></section>';
    return h;
  }
  dmEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dmgo]'); if (!b) return;
    const v = b.dataset.dmgo;
    if (v === 'town') { cmd('town'); }
    else { const [f, zone] = v.split(':'); cmd('go', { f: +f, zone }); }
    const actTab = document.querySelector('#tabs [data-tab="act"]');
    if (actTab) actTab.click();
  });

  // ================= 2. 歐拉麗年代記（chron） =================
  let CH = null, chLast = 0, chSub = 'world';
  const chPing = () => { if (Date.now() - chLast > 45000 && cmd('chron_open')) chLast = Date.now(); };
  const CAT_IC = { floor: '🗺️', lv: '✨', boss: '⚔️', war: '🚩', trophy: '🏆', mentor: '🌱', alias: '👑', fam: '🏛️', curio: '🕯️', born: '📜', mile: '⭐' };
  const chEl = OI.tab('chron', '歐拉麗年代記', (v, root) => {
    chPing();
    if (v.chron) CH = v.chron;
    if (!CH) { root.innerHTML = '<div class="dim">翻閱歐拉麗年代記中…</div>'; return; }
    OI.once('x_chron', [chSub, CH.world.length, CH.mine.length, CH.world[0] && CH.world[0].k, CH.mine[0] && CH.mine[0].k], () => {
      const list = chSub === 'world' ? CH.world : CH.mine;
      let h = `<section class="gsec"><div class="sech"><b>🏛 歐拉麗年代記</b><span class="dim small">永久刻錄本服歷史與個人冒險足跡</span></div>
        <div class="chips"><button class="chip ${chSub === 'world' ? 'on' : ''}" data-chsub="world">全城大事紀<i>${CH.world.length}</i></button>
        <button class="chip ${chSub === 'mine' ? 'on' : ''}" data-chsub="mine">我的冒險軌跡<i>${CH.mine.length}</i></button></div>
        <div class="chron-list">`;
      if (!list.length) h += '<div class="dim small pempty">書頁還很乾淨。隨著探索深層、討伐樓層主與奇遇，歷史會自然寫進這裡。</div>';
      for (const e of list) {
        h += `<div class="chron-row"><span class="chron-ic">${CAT_IC[e.cat] || '📜'}</span><div class="chron-m"><div>${esc(e.t)}</div><div class="dim small">第 ${e.day || 1} 天・${esc(e.date || '')}</div></div></div>`;
      }
      h += '</div></section>';
      root.innerHTML = h;
    });
  }, 'tactic');
  chEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chsub]'); if (!b) return;
    chSub = b.dataset.chsub; OI.rerender();
  });

  // ================= 3. 引路人契約（mentor） =================
  let MN = null, mnLast = 0;
  const mnPing = () => { if (Date.now() - mnLast > 45000 && cmd('mentor_open')) mnLast = Date.now(); };
  const mnEl = OI.tab('mentor', '引路人契約', (v, root) => {
    mnPing();
    if (v.mentor) MN = v.mentor;
    if (!MN) { root.innerHTML = '<div class="dim">讀取公會引路人名簿中…</div>'; return; }
    OI.once('x_mentor', [JSON.stringify(MN)], () => { root.innerHTML = renderMentor(MN); });
  }, 'tactic');

  function renderMentor(M) {
    let h = `<section class="gsec"><div class="sech"><b>🌱 歐拉麗引路人契約</b><span class="dim small">前輩引領 Lv.1 新星晉升 Lv.2，雙方同享公會賀禮</span></div>
      <div class="dim small" style="margin-bottom:8px">簽約當下新星可領<b>回復藥 ×8</b>與<b>上層探路筆錄（移動 +15%）</b>；當門徒成功晉升 Lv.2，門徒拿<b>祝福石 ×3 ＋ ₣30,000 ＋ 稱號「新星門徒」</b>，前輩拿<b>祝福石 ×5 ＋ 天石 ×1 ＋ 據點戰利品「歐拉麗引路人徽章」</b>，並永久寫入歐拉麗年代記！</div>`;
    if (M.pact) {
      const P = M.pact, isVet = P.role === 'vet';
      h += `<div class="card mentor-card"><div class="row"><b class="gold">${isVet ? '🌟 你正在引領新星門徒' : '🌿 你的引路前輩'}：${esc(P.peerName)}</b><span class="sp"></span>${P.grad ? '<span class="green small">✓ 已順利畢業</span>' : `<button class="btn small" data-mncan="1">解除契約</button>`}</div>
        ${M.peerProg && !P.grad ? `<div class="small" style="margin-top:4px">對方目前：Lv.${M.peerProg.lv}・最深 B${M.peerProg.maxF}・${M.peerProg.on ? '<span class="green">線上</span>' : '<span class="dim">離線掛機中</span>'}</div>` : ''}</div>`;
    }
    if (M.incoming && M.incoming.length) {
      h += '<div class="cardh">收到的前輩引路單</div>';
      for (const inv of M.incoming) {
        h += `<div class="grow"><div>前輩 <b>${esc(inv.fromN)}</b>（Lv.${inv.fromLv}）想成為你的引路人</div><div class="gact"><button class="btn small primary" data-mnacc="${esc(inv.id)}">接受引路</button><button class="btn small" data-mncan="${esc(inv.id)}">婉拒</button></div></div>`;
      }
    }
    if (M.lv >= 2 && (!M.pact || M.pact.grad)) {
      h += `<div class="cardh">遞出前輩引路單 <span class="dim small">對象需為 Lv.1 尚未簽約的新星</span></div>`;
      if (M.rookies && M.rookies.length) {
        for (const r of M.rookies) {
          const sent = (M.outgoing || []).some((x) => x.toN === r.n);
          h += `<div class="grow"><div><b>${esc(r.n)}</b> <span class="dim small">Lv.1・最深 B${r.f}・${r.on ? '線上' : '離線'}</span></div><div class="gact">${sent ? '<span class="dim small">已遞出引路單</span>' : `<button class="btn small primary" data-mnoffer="${esc(r.n)}">遞出引路單</button>`}</div></div>`;
        }
      } else {
        h += '<div class="dim small pempty">目前城裡沒有還沒簽約的 Lv.1 新星冒險者。等新朋友創角進城就能直接邀請！</div>';
      }
      if (M.outgoing && M.outgoing.length) {
        h += '<div class="dim small" style="margin-top:6px">等待回覆：' + M.outgoing.map((x) => `${esc(x.toN)} <button class="wlink" data-mncan="${esc(x.id)}">撤回</button>`).join('・') + '</div>';
      }
    }
    if (M.gradN > 0 || (M.titles && M.titles.length)) {
      h += `<div class="small" style="margin-top:8px">累計引領畢業：<b>${M.gradN}</b> 位${M.titles.length ? `・獲得稱號：${M.titles.map((t) => `<b class="gold">「${esc(t)}」</b>`).join('、')}` : ''}</div>`;
    }
    if (M.hall && M.hall.length) {
      h += `<div class="cardh" style="margin-top:10px">引路榮譽榜</div>` + M.hall.map((g) => `<div class="dim small">🌱 前輩 <b>${esc(g.vet)}</b> 引領 <b>${esc(g.rookie)}</b> 晉升 Lv.2</div>`).join('');
    }
    return h + '</section>';
  }
  mnEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mnoffer) { cmd('mentor_offer', { to: b.dataset.mnoffer }); mnLast = 0; return mnPing(); }
    if (b.dataset.mnacc) { cmd('mentor_accept', { id: b.dataset.mnacc }); mnLast = 0; return mnPing(); }
    if (b.dataset.mncan) { cmd('mentor_cancel', { id: b.dataset.mncan === '1' ? '' : b.dataset.mncan }); mnLast = 0; return mnPing(); }
  });
})();
