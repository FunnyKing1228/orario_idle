// 戰鬥流派：戰術清單、武技、魔法、流派樹的介面（見 ARCH.md 第 7 節；伺服器端在 arts.js）
'use strict';
(() => {
  const { $, esc, fmt } = OI;
  let CAT = null, lastReq = 0;
  let sub = (() => { try { return localStorage.getItem('oi_axsub') || 'gam'; } catch (_) { return 'gam'; } })();
  let instinctSub = 'gam';
  let styleSel = null, branchSel = 0; // 0=本流, 1/2=分支, 'all'=全部展開
  const subFor = (ax) => ax?.instinct?.supported ? instinctSub : sub;
  // 一般入口先看目前主武器的戰術；指定入口可直達清單／流派，不必送切模式指令。
  OI.enterArts = (page) => {
    instinctSub = page || 'gam';
    if (page && !OI.V?.ax?.instinct?.supported) sub = page;
  };
  OI.artName = (k) => CAT?.arts[k]?.n || '';

  // 目錄（條件、行動、武技、魔法、流派）：跟伺服器要一次
  OI.always((v) => {
    if (v.artsCat) {
      CAT = v.artsCat;
      delete OI.keys.sess; // 本趟可能比招式目錄先到
      if (!el.hidden || OI.curTab === 'sess') OI.rerender();
    }
    else if (!CAT && Date.now() - lastReq > 3000) { lastReq = Date.now(); OI.cmd('artscat'); }
  });

  // 單層四顆按鈕：出招／武技／魔法／流派（不再套兩層研究子選單）
  const SUBS = [['gam', '出招'], ['art', '武技'], ['mag', '魔法'], ['sty', '流派']];
  const el = OI.tab('arts', '戰技', render, 'forge'); // 歸入「角色」群組下的子分頁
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
    const L = Object.keys(CAT.acts).filter((k) => k !== 'potion');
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
  // 魔法共用：熟練、估計傷害、精神力保留
  const spRank = (ax, k) => {
    const RK = CAT.rank || [0], x = (ax.mxp || {})[k] || 0; let r = 1;
    for (let i = 1; i < RK.length; i++) if (x >= RK[i]) r = i + 1;
    return { r, x, nx: RK[r], k: 1 + (CAT.spRankK || 0) * (r - 1) };
  };
  const chantK = (ch) => 1 + Math.min(CAT.spChantCap || 4, Math.max(0, ch || 0)) * (CAT.spChantK != null ? CAT.spChantK : .35);
  // 與伺服器 spMp／spCd 對齊：倍率／詠唱／稀有／等級拉高消耗，熟練略減
  const spPowTerm = (S) => {
    const M = CAT.spMpScale || {};
    if (S.t === 'hit' || S.t === 'aoe' || S.t === 'debuff') return Math.max(0, (S.k || 0) - (M.powBase ?? .8)) * (M.powExtra ?? .45);
    if (S.t === 'heal' || S.t === 'shield') return Math.max(0, (S.k || 0) - (M.healBase ?? .2)) * (M.healExtra ?? 1.1);
    if (S.t === 'summon') return .2;
    return 0;
  };
  const mpOf = (ax, k, S) => {
    const M = CAT.spMpScale || {}, tier = (M.tier || {})[S.r || 1] || 1, lv = ax.lv || 1;
    const mul = (1 + spPowTerm(S) + (S.ch || 0) * (M.ch ?? .12)) * tier * (1 + Math.max(0, lv - 1) * (M.lv ?? .12));
    const cut = 1 - (CAT.spRankK || 0) * (spRank(ax, k).r - 1);
    return Math.max(1, Math.round(S.mp * mul * cut));
  };
  const cdOf = (S) => S.cd || 0;
  const spDmgLine = (ax, k) => {
    const S = CAT.spells[k]; if (!S || !(S.k > 0) || !['hit', 'aoe', 'summon'].includes(S.t)) return '';
    const R = spRank(ax, k), matk = ax.matk || 0, spb = ax.spb || 0;
    const ck = (S.t === 'hit' || S.t === 'aoe') ? chantK(S.ch) : 1;
    const base = S.t === 'summon' ? matk : matk + spb, est = Math.round(base * S.k * R.k * ck);
    const who = S.t === 'summon' ? '每下' : S.t === 'aoe' ? '每隻' : '';
    const chant = ck > 1.01 ? ` × 詠唱 ${ck.toFixed(2)}` : '';
    const expr = S.t === 'summon' ? `魔攻 ${matk} × ${S.k}` : `(白值 ${spb} ＋ 魔攻 ${matk}) × ${S.k}`;
    let foe = '';
    const F = ax.foe;
    if (F && S.el && S.t !== 'summon') {
      if ((F.weak || []).includes(S.el)) foe = `<div class="spdmg weak"><b>對 ${esc(F.n)} 約 ${fmt(Math.round(est * 1.5))} 點</b><span class="dim">（弱點 ×1.5）</span></div>`;
      else if ((F.res || []).includes(S.el)) foe = `<div class="spdmg res"><b>對 ${esc(F.n)} 約 ${fmt(Math.round(est * .5))} 點</b><span class="dim">（抗性 ×0.5）</span></div>`;
    }
    return `<div class="spdmg"><b>${who}約 ${fmt(est)} 點</b><span class="dim"> ＝ ${expr}${R.r > 1 ? ` × 熟練 ${R.k.toFixed(2)}` : ''}${chant}（未算暴擊／怪防；戰歌不加咒文）</span></div>${foe}`;
  };
  const resSel = (ax) => { let o = ''; for (let x = 0; x <= 60; x += 5) o += `<option value="${x}" ${x === ax.res ? 'selected' : ''}>${x}%</option>`; return o; };
  // 戰術頁上的「帶著的魔法」：傷害、精神力保留、一鍵排進清單
  function magStrip(ax, opts = {}) {
    const smax = ax.smax || CAT.smax, advanced = !!opts.advanced, town = !!opts.town;
    let res = `<div class="slider"><span>戰術施法至少保留精神力</span><select data-axres="1">${resSel(ax)}</select></div>
      <div class="dim small">留一點精神力；見底會當場昏倒。換帶哪些魔法在「研究 › 魔法」${town ? '' : '（要回地面）'}。</div>`;
    if (!ax.spells.length) return `<section class="gsec magbox"><div class="sech"><b>帶著的魔法</b><span class="dim small">0/${smax}</span></div>
      <div class="dim small pempty">魔法欄是空的，戰術清單不會施放咒文。到「研究 › 魔法」從書架帶上（地面可買魔導書）。</div>${res}</section>`;
    const cards = ax.spells.map((k) => {
      const S = CAT.spells[k]; if (!S) return '';
      const inGam = (ax.gam || []).some((g) => g.a === 'spell:' + k && !g.off);
      const tip = inGam ? '清單裡已有' : ax.gam.length >= CAT.gmax ? '清單滿了'
        : S.t === 'aoe' ? `加進戰術（敵人數 ≥ ${S.k < .85 ? 3 : 2} 才放）` : S.t === 'heal' ? '加進戰術（低血時治療）' : '加進戰術（精神力夠就放）';
      const add = advanced && ['hit', 'aoe', 'heal', 'buff', 'shield', 'debuff', 'ench', 'summon'].includes(S.t)
        ? `<button class="btn small" data-axgspell="${k}" ${ax.gam.length >= CAT.gmax || inGam ? 'disabled' : ''} title="${esc(tip)}">${inGam ? '已在清單' : '＋戰術'}</button>` : '';
      return `<div class="spell compact"><div class="ah"><b>${esc(S.n)}</b><span class="el">${esc((CAT.elem || {})[S.el] || '')}</span><span class="sp"></span>
        <span class="dim small">${S.ch ? `詠唱 ${S.ch}s` : '瞬發'}・精 ${mpOf(ax, k, S)}・冷卻 ${cdOf(S)}s<span class="cdn" data-cdk="${k}"></span></span></div>
        ${spDmgLine(ax, k)}<div class="small dim">${esc(S.d)}</div>${add ? `<div class="row">${add}</div>` : ''}</div>`;
    }).join('');
    return `<section class="gsec magbox"><div class="sech"><b>帶著的魔法</b><span class="dim small">${ax.spells.length}/${smax}${ax.matk != null ? `・魔攻 ${ax.matk}${ax.spb ? `＋白值 ${ax.spb}` : ''}` : ''}</span></div>
      <div class="spells">${cards}</div>${res}</section>`;
  }

  // ---------------- 畫面 ----------------
  function render(v, page) {
    const ax = v.ax;
    if (!ax || !CAT) { OI.once('x_ax_wait', 1, () => { delete OI.keys.x_ax_head; page.innerHTML = '<div class="dim">讀取中…</div>'; }); return; }
    const town = !!v.loc.town;
    if (!OI.keys.x_ax_head) instinctSub = 'gam'; // 回到戰技先看出招
    let current = subFor(ax);
    if (!SUBS.some(([k]) => k === current)) current = 'gam';
    const supported = !!ax.instinct?.supported;
    OI.once('x_ax_head', [current, supported, ax.wt, ax.pts], () => {
      const btns = SUBS.map(([k, n]) => {
        const label = k === 'gam' && supported ? esc(CAT.wtype[ax.wt]) + '出招' : n;
        const badge = k === 'sty' && ax.pts > 0 ? `<i class="gold">${ax.pts}</i>` : '';
        return `<button class="chip ${k === current ? 'on' : ''}" data-axsub="${k}">${label}${badge}</button>`;
      }).join('');
      page.innerHTML = `<div class="chips ax-subs">${btns}</div><div class="ax-body"></div>`;
      for (const k in OI.keys) if (k.startsWith('x_ax_') && k !== 'x_ax_head') delete OI.keys[k];
    });
    const body = page.querySelector('.ax-body'); if (!body) return;
    if (current === 'gam') renderGam(v, ax, body);
    else if (current === 'art') renderArts(v, ax, body, town);
    else if (current === 'mag') renderMag(v, ax, body, town);
    else renderStyle(v, ax, body, town);
  }

  // 拿手技只列目前主武器已學的武技；不混入盾技、裝備魔法，也不受暫時冷卻影響。
  const favorites = (ax) => (CAT.order[ax.wt] || []).filter((k) => artOk(ax, k));
  const approach = {
    dagger: '平時用普攻周旋，有破綻時再用武技接招。',
    sword: '面對硬甲時可用破甲招式；被圍時可用範圍斬擊。',
    heavy: '被圍時可用範圍重擊；敵人暈眩時再找機會追擊。',
    spear: '敵人蓄力時可用突刺打斷；被圍時可用槍技緩速。',
    staff: '法杖普攻靠魔力；施法則看剩餘精神力和魔法欄裡的咒文。',
  };
  // 戰術清單：只在設定變了才重畫（下拉選單才不會在 0.5 秒的更新裡被換掉）
  function renderGam(v, ax, body) {
    const ins = ax.instinct?.supported ? ax.instinct : null;
    const weapon = ins && esc(CAT.wtype[ax.wt]);
    const town = !!v.loc.town;
    if (ins?.active) {
      const moves = favorites(ax);
      OI.once('x_ax_gam', ['auto', ins.favorite, ins.savedCustom, moves, ax.spells, ax.res, ax.matk, ax.spb, ax.lv, town], () => {
        body.innerHTML = `<section class="gsec"><div class="sech"><b>${weapon}自動出招</b></div>
          <div class="small">${approach[ax.wt] || ''}只會用已學會的招式。拿手技只在合適時優先，不指定也會自己出招。帶著的攻擊咒文在節奏合適時也會放。</div>
          <div class="slider"><label for="axFavorite">我的拿手技</label><select id="axFavorite" data-axfavorite data-axwt="${esc(ax.wt)}">
          <option value="" ${moves.includes(ins.favorite) ? '' : 'selected'}>不指定</option>${moves.map((k) => `<option value="${esc(k)}" ${k === ins.favorite ? 'selected' : ''}>${esc(OI.artName(k))}</option>`).join('')}</select></div>
          ${moves.length ? '' : `<div class="dim small pempty">現在還沒有${weapon}招式。用${weapon}戰鬥，提高熟練度就能學會。</div>`}
          <div><button class="btn small" data-axmode="advanced" data-axwt="${esc(ax.wt)}">改用進階戰術</button>${ins.savedCustom ? ' <span class="dim small">已保留你手排的清單。</span>' : ''}</div></section>
          ${magStrip(ax, { town })}`;
      });
      paintCd(body, ax);
      return;
    }
    const acts = actList(ax);
    const hyb = !!ax.hybrid;
    OI.once('x_ax_gam', ['rules', ax.gam, ax.slots, acts, ax.res, v.lv, ins?.savedCustom, hyb, ax.spells, ax.matk, ax.spb, ax.lv, town], () => {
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
          ${over ? `<span class="gover dim small">要 Lv.${Math.ceil((i - ax.slots + 1) / 2) + v.lv} 才會用到這一格</span>` : ''}
        </div>`;
      }).join('');
      body.innerHTML = (ins ? `<section class="gsec"><div class="sech"><b>${weapon}進階戰術</b>${hyb ? '<span class="tag">混合模式</span>' : ''}</div>
        <div class="small">${hyb ? `先照下方清單判讀（適合只寫幾條防禦／打斷王招的特例）；都沒命中時，再交給${weapon}自動出招接手。` : (ins.savedCustom ? '正在照你手排的清單出招。' : '正在照下方的戰術清單出招。') + '切換自動出招會保留這份清單。'}</div>
        <div class="row"><button class="btn small" data-axmode="auto" data-axwt="${esc(ax.wt)}">改用${weapon}自動出招</button><button class="btn small ${hyb ? 'primary' : ''}" data-axhybrid="${hyb ? '0' : '1'}" data-axwt="${esc(ax.wt)}">${hyb ? '✓ 未命中交給自動出招' : '未命中交給自動出招（混合）'}</button></div></section>` : '') +
        `${magStrip(ax, { advanced: true, town })}
        <div class="dim small">每次輪到你出手，從上往下檢查，<b>第一條「條件成立、而且行動用得了」</b>的就做（冷卻中、精神力不夠、沒藥就跳過）。${hyb ? '都沒命中就由自動出招補位。' : '都不成立就普攻。'}
        格數：Lv.1 有 ${CAT.gmin} 格，每升一級 +2，最多 ${CAT.gmax} 格（目前 <b>${ax.slots}</b> 格）。行動可選「魔法・某某」。</div>
        <div class="gam">${rows || '<div class="dim small pempty">清單是空的：只會普攻。點「＋ 加一格」或「恢復預設」排出招順序。</div>'}</div>
        <div class="row"><button class="btn small" data-axg="add" ${ax.gam.length >= CAT.gmax ? 'disabled' : ''}>＋ 加一格</button><button class="btn small" data-axg="reset">恢復預設</button></div>
        `;
    });
    paintCd(body, ax);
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
      <div class="dim small">手上的${esc(CAT.wtype[ax.wt])}用得越久，招式就越多。</div>
      <div class="cardh mt">${esc(CAT.wtype[ax.wt])}的武技</div>
      <div class="arts">${L.map((k) => {
        const A = CAT.arts[k], got = artOk(ax, k);
        return `<div class="art ${got ? 'got' : 'lock'}"><div class="ah"><b>${got ? esc(A.n) : '？？？'}</b>${A.int && got ? '<span class="tag">打斷</span>' : ''}<span class="sp"></span>
          <span class="dim small">${got ? `冷卻 ${A.cd} 秒` : `熟練 ${fmt(A.m)}`}</span><span class="cdn small" data-cdk="${k}"></span></div>
          <div class="small ${got ? '' : 'dim'}">${got ? esc(A.d) : '熟練度到了就會學會。'}</div>
          ${got && !town ? `<div class="row"><button class="btn small" data-axuse="art:${k}" ${k === 'g_bash' && !ax.shield ? 'disabled' : ''}>手動使用</button></div>` : ''}</div>`;
      }).join('')}</div>
      `;
    });
    for (const [w, ks] of Object.entries(CAT.order)) {
      const m = ax.mastery[w] || 0, nx = ks.map((k) => CAT.arts[k].m).find((x) => x > m);
      const b = body.querySelector(`[data-mbar="${w}"]`), n = body.querySelector(`[data-mnum="${w}"]`);
      if (b) b.style.width = Math.min(100, m / CAT.arts[ks[ks.length - 1]].m * 100) + '%';
      if (n) n.textContent = nx ? `${fmt(m)} / ${fmt(nx)}` : `${fmt(m)}（全部學會）`;
    }
    paintCd(body, ax);
  }
  const paintCd = (root, ax) => {
    for (const s of root.querySelectorAll('[data-cdk]')) {
      const t = ax.cd && ax.cd[s.dataset.cdk];
      s.textContent = t ? ` 冷卻中 ${t}s` : '';
    }
  };

  // 魔法：欄位換裝、書架、書店（精神力保留與戰術排程在「出招」頁）
  function renderMag(v, ax, body, town) {
    const book = ax.book || ax.spells, smax = ax.smax || CAT.smax, B = CAT.books;
    OI.once('x_ax_mag', [ax.spells, book, smax, ax.pity, JSON.stringify(ax.mxp || {}), town, v.money, ax.aw.map((x) => Math.floor(x.pct / 10)), v.st.mag, ax.matk, ax.spb, ax.lv, ax.foe && ax.foe.n, ax.foe && (ax.foe.res || []).join(','), ax.wt], () => {
      const RC = ['', '', 'q-rare', 'q-named'];
      const RN = ['', 'I', 'II', 'III', 'IV', 'V'];
      const rkTag = (k) => { const R = spRank(ax, k); return `<span class="rkt" title="${R.nx ? `熟練 ${R.x}/${R.nx}` : '熟練到頂了'}">熟練 ${RN[R.r]}</span>`; };
      const rtag = (S) => B ? `<span class="rtag ${RC[S.r] || ''}">${esc(B.rn[S.r] || '')}</span>` : '';
      const slots = [];
      for (let i = 0; i < smax; i++) {
        const k = ax.spells[i], S = k && CAT.spells[k];
        const btns = S ? [
          !town ? `<button class="btn small" data-axuse="spell:${k}">手動施放</button>` : '',
          `<button class="btn small" data-axforget="${k}" ${town ? '' : 'disabled'} title="${town ? '放回書架，空出一格' : '回到地面才能換魔法'}">收回書架</button>`,
        ].filter(Boolean).join('') : '';
        slots.push(S ? `<div class="spell"><div class="ah"><b>${esc(S.n)}</b><span class="el">${esc((CAT.elem || {})[S.el])}</span>${rtag(S)}${rkTag(k)}<span class="sp"></span>
            <span class="dim small">精神力 ${mpOf(ax, k, S)}・冷卻 ${cdOf(S)}s・${S.ch ? `詠唱 ${S.ch} 秒` : '超短文（瞬發）'}<span class="cdn" data-cdk="${k}"></span></span></div>
            ${spDmgLine(ax, k)}
            <div class="small">${esc(S.d)}</div>
            <div class="row">${btns}</div></div>`
          : `<div class="spell empty dim">（空的魔法欄）</div>`);
      }
      const shelf = book.filter((k) => !ax.spells.includes(k) && CAT.spells[k]);
      const full = ax.spells.length >= smax;
      let shop = '';
      if (B) {
        const cats = Object.entries(B.cat), tiers = Object.entries(B.tier);
        shop = `<div class="bshop">${cats.map(([ck, C]) => `<div class="bcat"><div><b>${esc(C.n)}</b> <span class="dim small">${esc(C.d)}</span></div>
          <div class="row">${tiers.filter(([tk]) => !B.ok || B.ok[ck].includes(tk)).map(([tk, T]) => { const cost = Math.round(T.cost * C.k);
            return `<button class="btn small" data-axbook="${ck}:${tk}" title="${esc(T.d)}" ${town && v.money >= cost ? '' : 'disabled'}>${esc(T.n)} ₣${fmt(cost)}</button>`; }).join('')}</div></div>`).join('')}</div>
          <div class="dim small">古代魔導書：${ax.pity || 0}/${B.tier.ancient.pity}</div>`;
      }
      const staffTip = ax.wt === 'staff' ? `<div class="dim small">數字是單發，不含傾注、連鎖。</div>` : `<div class="dim small">咒文看魔攻，不吃戰歌、修羅道。數字是單發。</div>`;
      body.innerHTML = `<div class="cardh">魔法欄 <span class="dim small">${ax.spells.length}/${smax}${ax.matk != null ? `・魔攻 ${ax.matk}${ax.spb ? `＋白值 ${ax.spb}` : ''}` : ''}</span></div>
        <div class="dim small">咒文傷害＝（白值＋魔攻）×倍率×熟練×詠唱補償（詠唱越長單發越痛，瞬發不變）。場上有怪時另標弱點／抗性。要不要自動施放，到「出招」頁設定。</div>
        ${staffTip}
        <div class="dim small">${town ? '' : '換帶的魔法要回地面。'}</div>
        <div class="spells">${slots.join('')}</div>
        <div class="cardh mt">書架 <span class="dim small">會的魔法 ${book.length}</span></div>
        ${shelf.map((k) => { const S = CAT.spells[k];
          const why = !town ? '回到地面才能換' : full ? '魔法欄滿了：先按上面的「收回書架」' : '';
          return `<div class="grow"><div><b>${esc(S.n)}</b> <span class="el">${esc((CAT.elem || {})[S.el])}</span>${rtag(S)}${rkTag(k)}<div class="dim small">${esc(S.d)}（精神力 ${mpOf(ax, k, S)}、冷卻 ${cdOf(S)}s${S.ch ? `、詠唱 ${S.ch} 秒` : '、瞬發'}）</div>${spDmgLine(ax, k)}</div>
            <div class="gact"><button class="btn small" data-axeq="${k}" ${town && !full ? '' : 'disabled'} title="${esc(why)}">帶上</button></div></div>`; }).join('') || '<div class="dim small pempty">書架是空的。下面魔導書店可買（回來才知道是哪一本）；有些魔法要靠經歷覺醒。</div>'}
        <div class="cardh mt">魔導書店 <span class="dim small">${town ? '' : '回到地面才能買'}</span></div>
        <div class="dim small">買回來才知道是哪一本。池子比以前深，重複會加成該咒文的熟練。</div>
        ${shop}
        <div class="cardh mt">魔法覺醒</div>
        <div class="dim small">有些魔法不在書上，要靠經歷在恩惠裡長出來。</div>
        ${ax.aw.map((a) => `<div class="skill off"><span>？？？</span> <span class="dim small">${esc(a.hint)}</span>${a.pct >= 50 ? ` <span class="dim small">${a.pct}%</span>` : ''}</div>`).join('') || '<div class="dim small pempty">經歷向的魔法都覺醒了。還能從下面魔導書店買書，或靠戰鬥提高熟練。</div>'}`;
      paintCd(body, ax);
    });
  }

  // ---------------- 流派樹 ----------------
  // 每個流派 5 層 × 3 欄（左 a、中 c、右 b）；組合節點另外一頁。規則跟伺服器的 nodeWhy 一樣（只是拿來顯示）
  const COLS = ['a', 'c', 'b'];
  const NODE = () => { if (CAT._node) return CAT._node; const o = {};
    for (const [s, S] of Object.entries(CAT.styles)) for (const [k, n] of Object.entries(S.nodes)) o[k] = { ...n, s, lv: CAT.lv[k] || 1, mx: CAT.mx[k] };
    for (const [k, n] of Object.entries(CAT.combos || {})) o[k] = { ...n, s: 'combo', t: 0, lv: CAT.lv[k] || 2, mx: CAT.mx[k] };
    return (CAT._node = o); };
  // 說明文字的數字跟著熟練度（跟伺服器 artsdata.fmtD 一樣）：{v} ×倍率、{/v} ÷倍率、{#v} 取整數
  const fnum = (x) => (Math.abs(x) >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10));
  const fmtD = (d, m) => String(d).replace(/\{([\/#]?)([\d.]+)\}/g, (_, t, v) => (t === '/' ? fnum(+v / m) : t === '#' ? String(Math.max(1, Math.round(+v * m))) : fnum(+v * m)));
  const rkOf = (ax, k) => (ax.nr && ax.nr[k]) || 0;
  const dOf = (ax, k) => fmtD(NODE()[k].d, CAT.rankK[ax.sn.includes(k) ? rkOf(ax, k) : 0]);
  // 熟練度進度：[這一階的起點, 下一階的門檻]（滿了回 null）
  const rkSpan = (k, r) => { const mx = NODE()[k].mx; return r >= 4 ? null : [CAT.rankAt[r] * mx, CAT.rankAt[r + 1] * mx]; };
  const ssOf = (x) => x.ss || [];
  const inSty = (sn, s) => sn.filter((k) => (NODE()[k] || {}).s === s).length;
  // S4 分支組合：'流派:分支'（0＝本流）的點數和名字
  const inBr = (sn, sb) => { const [s, b] = sb.split(':'); return sn.filter((k) => { const n = NODE()[k]; return n && n.s === s && (n.br || 0) === +b; }).length; };
  const brN = (sb) => { const [s, b] = sb.split(':'), S = CAT.styles[s]; const B = (S.brs || []).find((x) => x.k === +b); return B ? `${S.n}・${B.n}` : S.n; };
  const needOf = (N, sn) => N.bn ? Object.entries(N.bn).map(([sb, n]) => ({ t: brN(sb), have: inBr(sn, sb), n })) : ssOf(N).map((s) => ({ t: CAT.styles[s].n, have: inSty(sn, s), n: CAT.comboNeed }));
  // 學 k 的條件：[{ ok, s 文字 }]
  function reqs(k, ax, lv) {
    const N = NODE()[k], sn = ax.sn, L = [];
    if (N.lv > 1) L.push({ ok: lv >= N.lv, s: `Lv.${N.lv} 解鎖${lv >= N.lv ? '' : `（現在 Lv.${lv}）`}` });
    if (N.s === 'combo') { for (const r of needOf(N, sn)) L.push({ ok: r.have >= r.n, s: `${r.t} ${Math.min(r.have, r.n)}/${r.n} 點` }); return L; }
    const need = (N.br ? CAT.tierBr || CAT.tier : CAT.tier)[N.t] || 0, got = inSty(sn.filter((x) => x !== k), N.s);
    if (need) L.push({ ok: got >= need, s: `${CAT.styles[N.s].n}投入 ${Math.min(got, need)}/${need} 點` });
    if (N.req) L.push({ ok: N.req.some((r) => sn.includes(r)), s: `先學會${N.req.map((r) => `「${NODE()[r].n}」`).join('或')}` });
    if (N.x) { const o = sn.find((x) => x !== k && NODE()[x] && NODE()[x].x === N.x); const mates = Object.entries(NODE()).filter(([x, n]) => x !== k && n.x === N.x).map(([, n]) => `「${n.n}」`).join('、');
      L.push({ ok: !o, x: !o, s: o ? `已經選了「${NODE()[o].n}」（二選一）` : `跟${mates}二選一，選了就不能學另一個` }); }
    return L;
  }
  // 狀態：got 學會、can 可以學、open 條件夠但沒點數、lock 條件不夠、ex 選了同組的另一個
  function stateOf(k, ax, lv) {
    if (ax.sn.includes(k)) return 'got';
    const N = NODE()[k];
    if (N.x && ax.sn.some((x) => NODE()[x] && NODE()[x].x === N.x)) return 'ex';
    if (reqs(k, ax, lv).every((r) => r.ok)) return ax.pts > 0 ? 'can' : 'open';
    return 'lock';
  }
  const ST_T = { got: '已學會', can: '可以學', open: '沒有點數', lock: '還不能學', ex: '已選另一個' };
  const tagOf = (N) => N.cap ? '<span class="sn-tag cap">頂點</span>' : N.ks ? '<span class="sn-tag ks">關鍵</span>' : N.x ? '<span class="sn-tag x">二選一</span>' : '';
  // 組合摘要：「這個組合在做什麼」
  function summary(v, ax) {
    const N = NODE(), got = ax.sn.filter((k) => N[k]);
    if (!got.length) return `<div class="dim small pempty">還沒點任何節點。上面挑一個流派，從第 1 層開始點；同一個流派點得越深，越下面的層才會打開。任務和升級會給流派點數。</div>`;
    const by = Object.keys(CAT.styles).map((s) => [s, inSty(got, s)]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
    const main = by.map(([s, n]) => `${CAT.styles[s].n}（${n}）`).join('＋');
    const flavor = by.slice(0, 2).map(([s]) => CAT.styles[s].k).join('，');
    const big = got.filter((k) => N[k].ks || N[k].cap || N[k].s === 'combo');
    const kw = got.filter((k) => !N[k].ks && !N[k].cap && N[k].s !== 'combo').map((k) => N[k].k);
    const warn = [];
    if (ax.sn.includes('g_bash') && !ax.shield) warn.push('「盾牌猛擊」要拿盾才用得了（現在副手沒有盾）。');
    if (!ax.spells.length && got.some((k) => /^(s_|c_)/.test(k) || ['x_gs', 'x_as', 'x_bc', 'x_cr', 'x_cg', 'x_sr'].includes(k))) warn.push('你還不會魔法：魔法劍士、詠唱者的節點大多要有魔法才有用（看「研究 › 魔法」）。');
    if (ax.sn.includes('b_ks_thirst') && ax.gam.some((g) => g.a === 'guard' && !g.off)) warn.push('「血之渴望」不能擺防禦姿態：戰術清單裡的「防禦姿態」會被跳過。');
    if (ax.sn.includes('c_ks_flood') && ax.res < 15) warn.push(`「魔力傾注」會把保留量以上的精神力灌一半進去：保留量 ${ax.res}% 太低，容易 Mind Down。`);
    if (ax.sn.includes('a_feint') || ax.sn.includes('a_ambush')) {} // 沒有要提醒的
    const sk = ['s_infuse', 's_arc', 's_edge'].some((k) => ax.sn.includes(k)) && !ax.spells.some((k) => CAT.spells[k] && CAT.spells[k].t !== 'heal');
    if (sk && ax.spells.length) warn.push('附魔要放「有屬性的攻擊或增益魔法」才會觸發。');
    return `<div class="sy-line"><b>${esc(main)}</b><span class="dim">　${esc(flavor)}</span></div>
      <div class="sy-bars">${by.map(([s, n]) => `<span class="sy-bar" title="${esc(CAT.styles[s].n)} ${n} 點"><i>${esc(CAT.styles[s].n)}</i>${'<u></u>'.repeat(Math.min(n, 13))}<b>${n}</b></span>`).join('')}</div>
      ${kw.length ? `<div class="small"><span class="dim">會做的事：</span>${esc(kw.join('、'))}。</div>` : ''}
      ${big.map((k) => `<div class="small sy-big">${tagOf(N[k]) || '<span class="sn-tag cb">組合</span>'}<b>${esc(N[k].n)}</b><span class="sn-rk r${rkOf(ax, k)}">${CAT.rankN[rkOf(ax, k)]}</span>　${esc(dOf(ax, k))}</div>`).join('')}
      ${warn.map((w) => `<div class="note warn">${esc(w)}</div>`).join('')}`;
  }
  let nodeSel = null;
  function nodeBtn(k, ax, lv) {
    const N = NODE()[k], st = stateOf(k, ax, lv);
    return `<button class="snode ${st}${N.x && !N.ks ? ' x' : ''}${N.ks ? ' ks' : ''}${N.cap ? ' cap' : ''}${k === nodeSel ? ' sel' : ''}" data-axnode="${k}" aria-pressed="${k === nodeSel}" title="${esc(N.n)}：${ST_T[st]}">
      <span class="sn-h"><span class="sn-i">${st === 'got' ? '◆' : st === 'lock' ? '·' : st === 'ex' ? '×' : '◇'}</span><b>${esc(N.n)}</b>${st === 'got' ? `<span class="sn-rk r${rkOf(ax, k)}" title="熟練度">${CAT.rankN[rkOf(ax, k)]}</span>` : ''}</span><small>${lv < N.lv ? `<span class="sn-lv">Lv${N.lv} 解鎖</span>` : esc(N.k)}</small>${tagOf(N)}</button>`;
  }
  function detail(k, ax, lv, town) {
    const N = NODE()[k]; if (!N) return '';
    const st = stateOf(k, ax, lv), R = reqs(k, ax, lv);
    const where = N.s === 'combo' ? (N.bn ? `分支組合・${Object.keys(N.bn).map(brN).join('＋')}` : `${ssOf(N).length > 2 ? '三流派' : ''}組合・${ssOf(N).map((s) => CAT.styles[s].n).join('＋')}`) : `${CAT.styles[N.s].n}・第 ${N.t} 層`;
    const got = st === 'got', r = got ? rkOf(ax, k) : 0, sp = rkSpan(k, r);
    const rk = got
      ? `<div class="rk"><span class="sn-rk r${r}">${CAT.rankN[r]}</span><span class="small">熟練度 ${CAT.rankN[r]}（效果 ${Math.round(CAT.rankK[r] * 100)}%）</span>
          ${sp ? `<span class="rk-bar" title="${esc(CAT.u[k] || '使用')}累積"><i data-rkbar="${k}"></i></span><span class="dim small" data-rktxt="${k}"></span>` : '<span class="gold small">完全掌握</span>'}
          ${N.s === 'combo' ? `<span class="small cb-n">觸發 <b data-cck="${k}">${(ax.cc || {})[k] || 0}</b> 次</span>` : ''}</div>
        ${sp ? `<div class="small rk-next"><span class="dim">下一階（${CAT.rankN[r + 1]}）：</span>${esc(fmtD(N.d, CAT.rankK[r + 1]))}</div>` : ''}`
      : ``;
    const kids = Object.entries(NODE()).filter(([, n]) => (n.req || []).includes(k)).map(([, n]) => n.n);
    const btn = st === 'got' ? `<span class="gold small">◆ 已學會</span><button class="btn small danger" data-axunlearn="${k}" ${town && OI.V && OI.V.money >= CAT.reset ? '' : 'disabled'} title="${esc(!town ? '要回到地面才能退點' : '退掉這一點（熟練度留著）')}">退這一點 ₣${fmt(CAT.reset)}</button>`
      : `<button class="btn primary small" data-axlearn="${k}" ${st === 'can' ? '' : 'disabled'} title="${esc(st === 'can' ? '' : ST_T[st])}">學會（花 1 點・剩 ${ax.pts}）</button>`
        + (st !== 'can' ? `<span class="dim small">${st === 'open' ? '沒有流派點數了（任務和升級會給）。' : st === 'ex' ? '同組已經選了另一個；要換得先重置。' : '條件還不夠（看上面打 ✗ 的）。'}</span>` : '');
    return `<div class="sn-det" data-sndet="${k}">
      <div class="sech"><b>${esc(N.n)}</b>${tagOf(N)}<span class="dim small">${esc(where)}</span><span class="sp"></span><button class="btn small" data-axnode="${k}" title="收起（Esc）">✕</button></div>
      <div>${esc(dOf(ax, k))}</div>
      ${rk}
      ${R.length ? `<div class="sn-req">${R.map((r) => `<span class="${r.x ? 'xo' : r.ok ? 'ok' : 'no'}">${r.x ? '⇄' : r.ok ? '✓' : '✗'} ${esc(r.s)}</span>`).join('')}</div>` : '<div class="sn-req"><span class="ok">✓ 第 1 層，不用前置</span></div>'}
      ${kids.length ? `<div class="dim small">往下接：${esc(kids.join('、'))}</div>` : ''}
      <div class="row">${btn}</div></div>`;
  }
  // 兩層之間的連線：下面這一格的節點，前置在哪一欄（↘ 從左、↓ 同欄、↙ 從右）；前置學會了就亮
  function links(S, t, ax) {
    return COLS.map((col) => {
      const down = Object.values(S.nodes).filter((n) => n.t === t && n.col === col);
      const L = [];
      for (const [i, from] of COLS.entries()) {
        const ps = Object.entries(S.nodes).filter(([pk, pn]) => pn.t === t - 1 && pn.col === from && down.some((n) => (n.req || []).includes(pk)));
        if (!ps.length) continue;
        const lit = ps.some(([pk]) => ax.sn.includes(pk));
        const d = i - COLS.indexOf(col);
        L.push(`<i class="${lit ? 'lit' : ''}">${d < 0 ? '↘' : d > 0 ? '↙' : '↓'}</i>`);
      }
      return `<span class="sl">${L.join('')}</span>`;
    }).join('');
  }
  function renderStyle(v, ax, body, town) {
    const keys = [...Object.keys(CAT.styles), 'combo'], lv = v.lv || 1;
    if (!styleSel || !keys.includes(styleSel)) styleSel = keys.find((s) => ax.sn.some((n) => CAT.styles[s] && CAT.styles[s].nodes[n])) || keys[0];
    const cost = ax.used * CAT.reset, canReset = town && ax.used > 0 && v.money >= cost;
    OI.once('x_ax_sty', [styleSel, branchSel, nodeSel, ax.sn, ax.pts, lv, town, canReset, ax.shield, ax.spells, ax.res, ax.gam.map((g) => g.a + (g.off ? '0' : '1')).join(), ax.nr], () => {
      const scroll = (body.closest('.tabpage') || {}).scrollTop;
      const N = NODE(), total = ax.pts + ax.used;
      const pick = keys.map((s) => {
        const n = s === 'combo' ? ax.sn.filter((k) => N[k] && N[k].s === 'combo').length : inSty(ax.sn, s);
        const ks = s !== 'combo' && ax.sn.some((k) => N[k] && N[k].s === s && (N[k].ks || N[k].cap));
        return `<button class="${s === styleSel ? 'on' : ''}" data-axsty="${s}">${s === 'combo' ? '組合' : esc(CAT.styles[s].n)}${n ? ` <span class="gold">${n}${ks ? '◆' : ''}</span>` : ''}</button>`;
      }).join('');
      let tree = '';
      if (styleSel === 'combo') {
        const cbBtn = ([k, x]) => {
          const st = stateOf(k, ax, lv), N = NODE()[k], ss = ssOf(x);
          const need = needOf(x, ax.sn).map((r) => `<small class="${r.have >= r.n ? '' : 'dim'}">${esc(r.t)} ${Math.min(r.have, r.n)}/${r.n}</small>`).join('');
          return `<button class="cbn snode ${st}${k === nodeSel ? ' sel' : ''}" data-axnode="${k}"><span class="sn-h"><span class="sn-i">${st === 'got' ? '◆' : st === 'lock' ? '·' : '◇'}</span><b>${esc(x.n)}</b>${st === 'got' ? `<span class="sn-rk r${rkOf(ax, k)}">${CAT.rankN[rkOf(ax, k)]}</span>` : ''}<span class="sp"></span>${need}</span><small>${lv < N.lv ? `<span class="sn-lv">Lv${N.lv} 解鎖</span>　` : ''}${esc(x.k)}${st === 'got' ? `<span class="cb-n">　觸發 <b data-cck="${k}">${(ax.cc || {})[k] || 0}</b> 次</span>` : ''}</small></button>${k === nodeSel ? detail(k, ax, lv, town) : ''}`;
        };
        const C0 = Object.entries(CAT.combos).filter(([, x]) => !x.bn), CB = Object.entries(CAT.combos).filter(([, x]) => x.bn);
        const E2 = C0.filter(([, x]) => ssOf(x).length === 2), E3 = C0.filter(([, x]) => ssOf(x).length > 2);
        const B2 = CB.filter(([, x]) => Object.keys(x.bn).length === 2), B3 = CB.filter(([, x]) => Object.keys(x.bn).length > 2);
        tree = `
          <div class="st-th"><b>雙流派</b>・Lv.2・兩個流派各 ${CAT.comboNeed} 點</div><div class="cb-list">${E2.map(cbBtn).join('')}</div>
          <div class="st-th"><b>三流派</b>・Lv.3</div><div class="cb-list">${E3.map(cbBtn).join('')}</div>
          <div class="st-th"><b>分支組合</b>・Lv.3・兩條指定的分支各 4 點（祈禱師算本流）</div><div class="cb-list">${B2.map(cbBtn).join('')}</div>
          <div class="st-th"><b>三分支組合</b>・Lv.4</div><div class="cb-list">${B3.map(cbBtn).join('')}</div>`;
      } else {
        const S = CAT.styles[styleSel], inS = inSty(ax.sn, styleSel);
        // 本流＋分支（S2）：每一條都是 5 層 × 3 欄，分支的門檻比較深（點數算整個流派）
        const treeOf = (br) => {
          const nodes = Object.fromEntries(Object.entries(S.nodes).filter(([, n]) => (n.br || 0) === br)), SB = { ...S, nodes };
          const TN = br ? CAT.tierBr || CAT.tier : CAT.tier, TL = br ? CAT.tierLvBr || CAT.tierLv : CAT.tierLv;
          const rows = [];
          for (let t = 1; t <= 5; t++) {
            const open = inS >= (TN[t] || 0);
            const xs = Object.values(nodes).filter((n) => n.t === t && n.x);
            const xn = xs.length ? `・${[...new Set(xs.map((n) => n.x))].map((g) => xs.filter((n) => n.x === g).map((n) => n.n).join(' ／ ')).join('；')} 二選一` : '';
            if (t > 1) rows.push(`<div class="st-links">${links(SB, t, ax)}</div>`);
            const tl = TL[t] || 1, lvOk = lv >= tl;
            rows.push(`<div class="st-th ${open && lvOk ? '' : 'dim'}"><b>第 ${t} 層</b>${tl > 1 ? `・<span class="${lvOk ? '' : 'sn-lv'}">Lv.${tl}${lvOk ? '' : ' 解鎖'}</span>` : ''}${TN[t] ? `・${esc(S.n)} ${TN[t]} 點` : ''}${t === 4 ? '・關鍵' : ''}${t === 5 ? '・頂點' : ''}${esc(xn)}${open ? '' : `<span class="dim small">（還差 ${(TN[t] || 0) - inS} 點）</span>`}</div>`);
            rows.push(`<div class="st-row">${COLS.map((col) => {
              const ks = Object.entries(nodes).filter(([, n]) => n.t === t && n.col === col).map(([k]) => k);
              return `<div class="st-cell${ks.length > 1 ? ' pair' : ''}">${ks.map((k) => nodeBtn(k, ax, lv)).join('')}</div>`;
            }).join('')}</div>`);
            if (nodeSel && nodes[nodeSel] && nodes[nodeSel].t === t) rows.push(detail(nodeSel, ax, lv, town));
          }
          return rows.join('');
        };
        const brs = S.brs || [];
        // 本流與分支頁籤化：一次只看一條（高度少 2/3），也可點「全部」同時展開
        const nIn = (br) => ax.sn.filter((k) => S.nodes[k] && (S.nodes[k].br || 0) === br).length;
        const trunks = [{ k: 0, n: '本流', t: S.n, d: S.d }, ...brs.map((b) => ({ k: b.k, n: '分支', t: b.n, d: b.d }))];
        if (branchSel !== 'all' && !trunks.some((b) => b.k === branchSel)) branchSel = 0;
        const visTrunks = branchSel === 'all' ? trunks : trunks.filter((b) => b.k === branchSel);
        const legend = trunks.length > 1 ? `<div class="st-legend">${trunks.map((b) => { const n = nIn(b.k);
          return `<button class="st-lg b${b.k}${branchSel === b.k ? ' on' : ''}" data-axjump="${b.k}"><i></i>${esc(b.n)}・${esc(b.t)}${n ? `<span class="small">　${n}</span>` : ''}</button>`; }).join('')}<button class="st-lg${branchSel === 'all' ? ' on' : ''}" data-axjump="all">全部展開</button></div>` : '';
        const rowsAll = visTrunks.map((b) => { const n = nIn(b.k);
          return `<section class="st-trunk b${b.k}" data-trunk="${b.k}"><div class="st-br"><b>${esc(b.n)}・${esc(b.t)}</b>${b.k ? `<span class="dim small">　${esc(b.d)}</span>` : ''}${n ? `<span class="small st-n">　${n} 點</span>` : ''}</div>${treeOf(b.k)}</section>`; }).join('');
        const cbs = Object.entries(CAT.combos).filter(([, x]) => ssOf(x).includes(styleSel));
        tree = `<div class="sty-d"><b>${esc(S.n)}</b> <span class="dim">${esc(S.d)}</span><span class="sp"></span><span class="small">這個流派 <b>${inS}</b> 點</span></div>
          ${legend}<div class="st-tree">${rowsAll}</div>
          <div class="st-cb"><span class="dim small">組合（另一個流派也要 ${CAT.comboNeed} 點）：</span>${cbs.map(([k, x]) => { const st = stateOf(k, ax, lv); const o = x.bn ? Object.keys(x.bn).filter((sb) => !sb.startsWith(styleSel + ':')).map(brN).join('＋') : ssOf(x).filter((s) => s !== styleSel).map((s) => CAT.styles[s].n).join('＋');
            return `<button class="chip-n ${st}" data-axcb="${k}" title="${esc(fmtD(x.d, CAT.rankK[rkOf(ax, k)]))}">${st === 'got' ? '◆' : '◇'} ${esc(x.n)}<span class="dim">＋${esc(o)}</span></button>`; }).join('')}</div>`;
      }
      body.innerHTML = `<div class="gsec sy">
          <div class="sech"><b>流派點數</b><span>剩 <b class="${ax.pts ? 'gold' : ''}">${ax.pts}</b> 點</span><span class="dim small">已用 ${ax.used}／共 ${total}</span><span class="sp"></span>
            ${ax.used ? `<button class="btn small danger" data-axstyreset="1" ${canReset ? '' : 'disabled'} title="${esc(!ax.used ? '還沒點任何節點' : !town ? '要回到地面才能重置' : v.money < cost ? '法利不夠' : '全部退回')}">重置 ₣${fmt(cost)}</button>` : ''}</div>
          ${!town && ax.used ? '<div class="dim small">重置要回到地面。</div>' : ''}
          ${summary(v, ax)}
        </div>
        <div class="gsec">
          <div class="seg sty-pick">${pick}</div>
          <div class="dim small sty-n">共 ${Object.keys(CAT.styles).length} 個流派，每個流派有本流和 ${Math.max(...Object.values(CAT.styles).map((x) => (x.brs || []).length))} 條分支；點數可以分給好幾個流派，兩個流派都點到 ${CAT.comboNeed} 點會打開「組合」。</div>
          ${tree}
          
        </div>`;
      const pg = body.closest('.tabpage'); if (pg && scroll != null) pg.scrollTop = scroll;
    });
    // 熟練度進度、組合技次數：每次更新直接改數字（不重畫整棵樹）
    for (const el of body.querySelectorAll('[data-rkbar]')) {
      const k = el.dataset.rkbar, sp = rkSpan(k, rkOf(ax, k)); if (!sp) continue;
      const x = (ax.nx || {})[k] || 0, f = Math.max(0, Math.min(1, (x - sp[0]) / (sp[1] - sp[0])));
      el.style.width = (f * 100).toFixed(1) + '%';
      const t = body.querySelector(`[data-rktxt="${k}"]`); if (t) t.textContent = `${fmt(Math.floor(x))} / ${fmt(Math.ceil(sp[1]))}（${CAT.u[k] || '使用'}）`;
    }
    for (const el of body.querySelectorAll('[data-cck]')) { const n = String((ax.cc || {})[el.dataset.cck] || 0); if (el.textContent !== n) el.textContent = n; }
  }

  // ---------------- 操作 ----------------
  document.body.addEventListener('click', (e) => {
    const jp = e.target.closest('[data-axjump]');
    if (jp) { branchSel = jp.dataset.axjump === 'all' ? 'all' : +jp.dataset.axjump; nodeSel = null; return OI.rerender(); }
    const b = e.target.closest('[data-axtop],[data-axsub],[data-axmode],[data-axhybrid],[data-axg],[data-axgspell],[data-axuse],[data-axforget],[data-axgrim],[data-axbook],[data-axeq],[data-axnode],[data-axsty],[data-axstyreset],[data-axlearn],[data-axunlearn],[data-axcb]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.axsub) {
      if (OI.V?.ax?.instinct?.supported) instinctSub = d.axsub;
      else { sub = d.axsub; try { localStorage.setItem('oi_axsub', sub); } catch (_) {} }
      return OI.rerender();
    }
    if (d.axmode) {
      const ax = OI.V?.ax;
      if (ax?.instinct?.supported && d.axwt === ax.wt) OI.cmd('instinctMode', { on: d.axmode === 'auto', wt: ax.wt });
      return;
    }
    if (d.axhybrid !== undefined) {
      const ax = OI.V?.ax;
      if (ax?.instinct?.supported && d.axwt === ax.wt) OI.cmd('instinctHybrid', { on: d.axhybrid === '1', wt: ax.wt });
      return;
    }
    if (d.axsty) { styleSel = d.axsty; branchSel = 0; nodeSel = null; return OI.rerender(); }
    if (d.axcb) { styleSel = 'combo'; nodeSel = d.axcb; OI.rerender(); return showSel(); }
    if (d.axgspell) {
      const k = d.axgspell, S = CAT.spells[k]; if (!S) return;
      editGam((L, ax) => {
        if (L.length >= CAT.gmax || L.some((g) => g.a === 'spell:' + k)) return;
        if (S.t === 'heal') L.push({ c: 'hpLt', x: 55, a: 'spell:' + k });
        else if (S.t === 'aoe') L.push({ c: 'foes', x: S.k < .85 ? 3 : 2, a: 'spell:' + k });
        else L.push({ c: 'mpGt', x: 40, a: 'spell:' + k });
      });
      return;
    }
    if (d.axuse) return OI.cmd('use', { k: d.axuse });
    if (d.axforget) return OI.cmd('forget', { k: d.axforget });
    if (d.axeq) return OI.cmd('spequip', { k: d.axeq });
    if (d.axbook) { const [cat, tier] = d.axbook.split(':'); return OI.cmd('grimdraw', { cat, tier }); }
    if (d.axgrim) return OI.cmd('grim', { k: d.axgrim });
    if (d.axnode) { nodeSel = nodeSel === d.axnode ? null : d.axnode; OI.rerender(); return showSel(); }
    if (d.axlearn) return OI.cmd('style', { k: d.axlearn });
    if (d.axunlearn) { const N = NODE()[d.axunlearn]; if (confirm(`退掉「${N ? N.n : ''}」？\n1 點退回來，花 ₣${fmt(CAT.reset)}。熟練度會留著。`)) OI.cmd('unlearn', { k: d.axunlearn }); return; }
    if (d.axstyreset) { const ax = OI.V && OI.V.ax; if (ax && confirm(`重置全部流派節點？\n${ax.used} 點全部退回，花 ₣${fmt(ax.used * CAT.reset)}。`)) OI.cmd('styreset'); return; }
    if (d.axg) {
      const i = +d.i;
      if (d.axg === 'reset') {
        const ax = OI.V?.ax;
        const prompt = ax?.instinct?.supported ? `恢復${CAT.wtype[ax.wt]}預設？會取代手排清單、清除${CAT.wtype[ax.wt]}的拿手技，並讓${CAT.wtype[ax.wt]}改用自動出招。`
          : '依目前武器、武技和已裝備的魔法重建預設戰術？低血先求生，可打斷時優先打斷。這會取代自訂清單。';
        if (confirm(prompt)) OI.cmd('gamreset'); return;
      }
      editGam((L, ax) => {
        if (d.axg === 'add') L.push({ c: 'always', x: null, a: 'attack' });
        else if (d.axg === 'del') L.splice(i, 1);
        else if (d.axg === 'tog') L[i].off = !L[i].off;
        else if (d.axg === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
        else if (d.axg === 'down' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
      });
    }
  });
  // 詳細卡捲到看得到的地方
  function showSel() { const d = nodeSel && document.querySelector(`[data-sndet="${nodeSel}"]`); if (d) d.scrollIntoView({ block: 'nearest' }); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nodeSel && !el.hidden && subFor(OI.V?.ax) === 'sty') { nodeSel = null; OI.rerender(); } });
  document.body.addEventListener('change', (e) => {
    const s = e.target.closest('[data-gx],[data-axres],[data-axfavorite]'); if (!s) return;
    if (s.dataset.axfavorite !== undefined) {
      const ax = OI.V?.ax;
      if (ax?.instinct?.supported && ax.instinct.active && s.dataset.axwt === ax.wt && (!s.value || favorites(ax).includes(s.value))) OI.cmd('instinctFavorite', { k: s.value, wt: ax.wt });
      return;
    }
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
