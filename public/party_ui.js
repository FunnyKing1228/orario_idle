// 組隊、樓層主、里維拉的介面（伺服器端在 party.js、boss.js；見 ARCH2.md）
'use strict';
(() => {
  if (!window.OI) return;
  const { $, esc, fmt, cmd } = OI;
  OI.ownsParty = true;
  const store = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } };
  const pct = (a, b) => Math.max(0, Math.min(100, b ? a / b * 100 : 0));
  const mmss = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const dur = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.ceil((s % 3600) / 60); return h ? `${h} 小時 ${m} 分` : `${m} 分`; };
  const el = (tag, cls, id) => { const e = document.createElement(tag); if (cls) e.className = cls; if (id) e.id = id; return e; };
  // 簽章沒變就不重畫（避免使用者正在點的按鈕被換掉）
  const SIG = {};
  const changed = (k, v) => { const s = JSON.stringify(v); if (SIG[k] === s) return false; SIG[k] = s; return true; };

  // ---------------- 版面：插入自己的區塊 ----------------
  const mons = $('mons');
  const bossBox = el('section', 'pbox boss-panel', 'bossPanel'); bossBox.hidden = true;
  const rvBox = el('section', 'pbox rv-panel', 'rvPanel'); rvBox.hidden = true;
  const townBox = el('section', 'pbox boss-town', 'bossTown'); townBox.hidden = true;
  mons.parentNode.insertBefore(bossBox, mons);
  mons.parentNode.insertBefore(rvBox, mons);
  const town = $('town'); town.parentNode.insertBefore(townBox, town.nextSibling);
  const modal = el('div', 'modal pmodal', 'partyModal'); modal.hidden = true; document.body.appendChild(modal);
  const resModal = el('div', 'modal pmodal pres', 'bossRes'); resModal.hidden = true; document.body.appendChild(resModal);

  // 戰鬥紀錄的「隊友」「隊友普攻」篩選：index.html 的按鈕，app.js 處理（log 的 no-ally／show-ab）

  // ---------------- 隊伍卡 ----------------
  const card = $('partyCard');
  function renderCard(v) {
    const px = v.px || { mem: [], down: [], max: 3 }, town = !!(v.loc && v.loc.town);
    const mem = px.mem || [], ids = px.ids || [];
    const E_ = v.world && v.world.esc && v.world.esc.on && !town ? v.world.esc : null; // 護衛委託的委託人：跟在你身邊、不會打架
    const lovId = (OI.bondFull && OI.bondFull() && OI.bondFull().lover && OI.bondFull().lover.id) || '';
    const townSig = town ? ids.map((id) => { const n = (px.roster || []).find((r) => String(r.id) === String(id)); return n ? [id, n.lv, n.tier || 0, n.sig || ''] : [id]; }) : null;
    const sig = [ids, townSig, mem.map((a) => [a.id, a.ko, a.lv, a.tier || 0]), (px.down || []).map((d) => d.id), town, v.name, E_ && E_.who, E_ && E_.away, lovId];
    if (changed('card', sig)) {
      const frontN = town ? ids.length : mem.filter((a) => !a.stu && !a.ko).length;
      const hasAny = town ? ids.length > 0 : (mem.length > 0 || !!E_);
      let h = `<div class="cardh">隊伍 <span class="dim">${1 + frontN}/${(px.max || 3) + 1}</span>${!town && mem.some((a) => a.stu) ? `<span class="gold small">＋實習生 ${mem.filter((a) => a.stu).length}</span>` : ''}<span class="sp"></span>${town ? '<button class="btn small" data-pa="form">編組</button>' : ''}</div>`;
      if (town) {
        // 地面：顯示編好的隊（出發時才會跟上）；自己的血條已在上方角色卡，不再重複畫佔位
        const R = px.roster || [];
        for (const id of ids) {
          const n = R.find((r) => String(r.id) === String(id));
          const label = n ? n.n : (NAMES[id] || '隊友');
          const br = OI.bondOf ? OI.bondOf(id) : null;
          const bTag = br && br.isLover ? '<span class="bpill pink">💕 戀人</span>' : br && br.isChild ? '<span class="bpill gold">🌟 孩子</span>' : '';
          h += `<div class="member ally wait${br && br.isLover ? ' is-lover' : ''}"><div class="line"><b>${esc(label)}</b>${bTag}<span class="sp"></span><span class="role r-${n ? n.role : ''}">${n ? esc(n.rn) : ''}</span></div>
            <div class="line small dim"><span>${n ? `${OI.lvb(n.lv, n.tier || 0)} ・ ${esc(n.wtN)}${n.kit ? ` ・ ${esc(n.kit)}` : ''}${n.sig ? ` ・ ${esc(n.sig)}` : ''}` : '待命'}</span><span class="sp"></span><span title="下地下城時會一起出發">待命中</span></div>
            <div class="row small"><button class="btn small" data-pa="out" data-id="${esc(String(id))}" title="下次出發不會一起下去">移出</button></div></div>`;
        }
        if (!ids.length) h += '<div class="dim small pempty">現在一個人。點「編組」選家人一起下去；出發後就會跟上。</div>';
      } else {
        for (const a of mem) {
          const br = OI.bondOf ? OI.bondOf(a.id) : null;
          const bTag = br && br.isLover ? '<span class="bpill pink">💕 戀人</span>' : br && br.isChild ? '<span class="bpill gold">🌟 孩子</span>' : '';
          h += `<div class="member ally${a.ko ? ' ko' : ''}${br && br.isLover ? ' is-lover' : ''}" data-mid="${esc(a.id)}"><div class="line"><b>${esc(a.n)}</b>${bTag}${a.stu ? '<span class="gold small">實習生</span>' : ''}<span class="sp"></span><span class="role r-${a.role}">${esc(a.rn)}</span></div>
            <div class="line small dim pmeta">${OI.lvb(a.lv, a.tier || 0)} ・ ${esc(a.wt)}${a.kit ? ` ・ ${esc(a.kit)}` : ''}${a.sig ? ` ・ ${esc(a.sig)}` : ''}</div>
            <div class="line small pact"><span class="doing"></span><span class="sp"></span><span class="afx"></span></div>
            <div class="hpbar thin"><i class="ahp"></i></div><div class="atbbar thin"><i class="aatb"></i></div><div class="line small phpline"><span class="sp"></span><span class="ahpt"></span></div>
            ${a.stu || a.ko ? '' : `<div class="row small"><button class="btn small" data-pa="dismiss" data-id="${esc(a.id)}" title="非戰鬥時可先回地面">先回去</button></div>`}</div>`;
        }
        if (!hasAny) h += '<div class="dim small pempty">單人下潛中。</div>';
      }
      if (E_) {
        const fs = (E_.friends || []).map((f) => `<button class="btn small" data-wa="w_eschand" data-wid="${esc(f.id)}" data-wn="${esc(f.n)}">交給${esc(f.n)}</button>`).join('');
        h += `<div class="member ally escm"><div class="line"><b>${esc(E_.who)}</b><span class="sp"></span><span class="role gold">委託人</span></div><div class="line small dim"><span class="edo"></span></div><div class="hpbar thin"><i class="ehp"></i></div><div class="line small"><span class="sp"></span><span class="ehpt"></span></div>${fs ? `<div class="row small">${fs}</div>` : ''}</div>`;
      }
      if ((px.down || []).length) h += `<div class="pdown small dim"></div>`;
      card.classList.toggle('compact', !hasAny && !(px.down || []).length);
      card.innerHTML = h;
    }
    // 會動的數字
    const me = card.querySelector('.member.me');
    if (me) {
      const STATE = OI.STATE || {};
      me.querySelector('.msub').textContent = `Lv${v.lv} ・ ${STATE[v.state] || v.state}`;
      me.querySelector('.mhp').style.width = pct(v.hp, v.maxhp) + '%';
      me.querySelector('.mhpt').textContent = `HP ${fmt(v.hp)} / ${fmt(v.maxhp)}`;
    }
    for (const a of mem) {
      const e = card.querySelector(`[data-mid="${CSS.escape(a.id)}"]`); if (!e) continue;
      e.querySelector('.ahp').style.width = pct(a.hp, a.maxhp) + '%';
      e.querySelector('.ahp').classList.toggle('low', a.hp < a.maxhp * .3);
      e.querySelector('.aatb').style.width = (a.atb * 100) + '%';
      e.querySelector('.ahpt').textContent = a.ko ? '倒下了' : `HP ${fmt(a.hp)} / ${fmt(a.maxhp)}`;
      e.querySelector('.doing').textContent = a.ko ? '' : (a.doing || '');
      e.querySelector('.afx').textContent = (a.fx || []).map((f) => `${f.n}${f.t}`).join(' ');
    }
    { const em = card.querySelector('.escm'); if (em && E_) { em.querySelector('.ehp').style.width = pct(E_.hp, E_.max) + '%'; em.querySelector('.ehp').classList.toggle('low', E_.hp < E_.max * .35); em.querySelector('.ehpt').textContent = `HP ${fmt(E_.hp)} / ${fmt(E_.max)}`; em.querySelector('.edo').textContent = E_.away ? '亂跑中——盯緊一點' : E_.st === 'back' ? '跟著你回地面' : E_.stay && E_.t && /記錄/.test(E_.goal) ? `記錄中 ${Math.floor(E_.t / 60)}/${Math.round(E_.stay / 60)} 分` : '躲在你身後'; } }
    const dn = card.querySelector('.pdown');
    if (dn) dn.textContent = '養傷中：' + px.down.map((d) => `${nameOf(v, d.id)}（${dur(d.left)}）`).join('、');
  }
  const NAMES = {};
  function nameOf(v, id) {
    const r = (v.px && v.px.roster || []).find((x) => x.id === id); if (r) NAMES[id] = r.n;
    const m = (v.px && v.px.mem || []).find((x) => x.id === id); if (m) NAMES[id] = m.n;
    return NAMES[id] || id;
  }
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pa]'); if (!b) return;
    if (b.dataset.pa === 'form') openForm();
    else if (b.dataset.pa === 'out' && b.dataset.id) {
      const v = OI.V, ids = ((v && v.px && v.px.ids) || []).filter((id) => String(id) !== String(b.dataset.id));
      cmd('p_set', { ids });
    } else if (b.dataset.pa === 'dismiss' && b.dataset.id) cmd('p_dismiss', { id: b.dataset.id });
  });

  // ---------------- 編組視窗 ----------------
  let pick = null; // 正在編的名單
OI.openPartyForm = () => openForm();
  function openForm() {
    const v = OI.V; if (!v) return;
    pick = [...((v.px && v.px.ids) || [])];
    cmd('p_roster'); SIG.form = null; modal.hidden = false; renderForm(v);
  }
  function renderForm(v) {
    if (modal.hidden || !pick) return;
    const px = v.px || {}, R = px.roster || [], max = px.max || 3;
    if (!v.loc || !v.loc.town) { modal.hidden = true; pick = null; return; }
    if (!changed('form', [R, pick])) return;
    const rows = R.map((n) => {
      const on = pick.includes(n.id), full = !on && pick.length >= max, dis = n.down > 0;
      return `<button class="prow${on ? ' on' : ''}" data-pk="${esc(n.id)}" ${dis || full ? `disabled title="${dis ? '養傷中' : `最多 ${max} 人`}"` : ''}>
        <span class="pck">${on ? '✓' : ''}</span>
        <span class="pn"><b>${esc(n.n)}</b>${n.alias ? `<small>「${esc(n.alias)}」</small>` : ''}<small class="dim">${OI.lvb(n.lv, n.tier || 0)} ・ ${esc(n.fam || '無所屬')} ・ ${esc(n.wtN)}${n.kit ? ` ・ ${esc(n.kit)}` : ''}${n.sig ? ` ・ ${esc(n.sig)}` : ''}</small></span>
        <span class="role r-${n.role}">${esc(n.rn)}</span>
        <span class="pst small">HP ${fmt(n.hp)}　攻 ${n.atk}　防 ${n.def}　速 ${n.spd}</span>
        <span class="pq small dim">${dis ? `養傷中（還要 ${dur(n.down)}）` : esc(n.line || n.pers || '')}</span></button>`;
    }).join('');
    modal.innerHTML = `<div class="mbox pform"><div class="ph1">編組隊伍</div>
      <div class="dim small">最多帶 ${max} 人。</div>
      <div class="prows">${rows || '<div class="dim small pempty">沒有人能跟你下去。先在眷族頁招募家人，或等家裡有人養好傷再來編組。</div>'}</div>
      <div class="pbtns"><button class="btn" data-pf2="cancel">取消</button><button class="btn" data-pf2="solo">單獨行動</button><button class="btn primary" data-pf2="ok">確定（${pick.length}/${max}）</button></div></div>`;
  }
  modal.addEventListener('click', (e) => {
    if (e.target === modal) { modal.hidden = true; pick = null; return; }
    const r = e.target.closest('[data-pk]');
    if (r && !r.disabled && pick) { const id = r.dataset.pk, i = pick.indexOf(id); if (i >= 0) pick.splice(i, 1); else pick.push(id); if (OI.V) renderForm(OI.V); return; }
    const b = e.target.closest('[data-pf2]'); if (!b) return;
    if (b.dataset.pf2 === 'ok') cmd('p_set', { ids: pick });
    if (b.dataset.pf2 === 'solo') cmd('p_set', { ids: [] });
    modal.hidden = true; pick = null;
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) { modal.hidden = true; pick = null; } });

  // ---------------- 樓層主血條 ----------------
  const MOVE_CLS = { slam: 'aoe', roar: 'aoe', howl: 'single', summon: 'summon', steam: 'heal', venom: 'aoe', bslash: 'aoe', gaze: 'aoe', drain: 'aoe', nova: 'aoe' };
  function renderBoss(v) {
    const f = v.bf;
    bossBox.hidden = !f; if (!f) { SIG.boss = null; return; }
    if (changed('boss', [f.id, f.marks, f.sig && f.sig.k])) {
      bossBox.innerHTML = `<div class="bh"><b class="bn"></b><span class="bph"></span><span class="sp"></span><span class="bt small dim"></span></div>
        <div class="bhp"><i class="bhpi"></i><i class="bhpg"></i>${f.marks.map((m) => `<s style="left:${m * 100}%"></s>`).join('')}<span class="bhpn"></span></div>
        ${f.sig ? `<div class="bsig small dim"><b>✦ ${esc(f.sig.n)}</b>：${esc(f.sig.d)}</div>` : ''}
        <div class="btele" hidden><div class="btn1"><b class="btk"></b><span class="sp"></span><span class="btl"></span></div><div class="btb"><i></i></div></div>
        <div class="bline small"><span class="btg"></span><span class="sp"></span><span class="bst"></span><span class="brg"></span></div>
        <details class="bboard" data-keep="oi_bboard" ${store('oi_bboard', '1') === '1' ? 'open' : ''}><summary class="small">傷害排行 <span class="bmy"></span></summary><div class="bbl"></div></details>`;
      bossBox._hp = f.hp;
    }
    const q = (s) => bossBox.querySelector(s);
    q('.bn').textContent = f.n || (v.bx ? v.bx.n : '歌利亞');
    q('.bph').textContent = f.pn ? `・${f.pn}` : '';
    q('.bph').className = 'bph ph' + f.phase;
    q('.bt').textContent = `${mmss(f.secs)} ・ ${f.who.length} 人在場`;
    const p = pct(f.hp, f.maxhp);
    q('.bhpi').style.width = p + '%';
    // 慢慢追上的白條（受傷時看得出掉了多少）
    const g = q('.bhpg'); const gp = parseFloat(g.style.width) || p;
    g.style.width = Math.max(p, gp > p ? gp - Math.max(.4, (gp - p) * .25) : p) + '%';
    q('.bhpn').textContent = `${fmt(f.hp)} / ${fmt(f.maxhp)}（${p.toFixed(1)}%）`;
    if (f.hp < bossBox._hp && OI.float) OI.float(bossBox, '-' + fmt(bossBox._hp - f.hp));
    bossBox._hp = f.hp;
    const tb = q('.btele');
    if (f.tele) {
      tb.hidden = false; tb.className = 'btele ' + (MOVE_CLS[f.tele.k] || '') + (f.tele.int ? ' int' : '');
      q('.btk').textContent = `⚠ ${f.tele.n}`;
      q('.btl').textContent = `${f.tele.left.toFixed(1)} 秒${f.tele.int ? ' ・ 可以打斷！' : ''}`;
      q('.btb i').style.width = pct(f.tele.total - f.tele.left, f.tele.total) + '%';
    } else tb.hidden = true;
    q('.btg').textContent = f.tg ? `正在盯著：${f.tg}` : '';
    q('.bst').textContent = f.st.map((s) => `${s.n} ${s.t}`).join(' ');
    q('.brg').textContent = f.regen ? '・再生中' : '・再生停止（流血/燃燒）';
    q('.brg').className = 'brg ' + (f.regen ? 'on' : 'off');
    q('.bmy').textContent = `你的隊伍 ${f.myPct}%`;
    if (changed('bboard', f.board)) {
      q('.bbl').innerHTML = f.board.map((b, i) => `<div class="bbr${b.mine ? ' mine' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(b.n)}${b.ally ? '<small>隊友</small>' : ''}</span><span class="bar"><i style="width:${b.pct}%"></i></span><span class="pc">${b.pct}%</span></div>`).join('') || '<div class="dim small pempty">還沒有人打中牠。出手後排行會出現在這裡。</div>';
    }
    bossBox.classList.toggle('enraged', f.phase >= 2);
  }

  // ---------------- 地面：公會的討伐隊 ----------------
  function renderTown(v) {
    const x = v.bx, show = !!(x && v.loc && v.loc.town && (v.maxFloor >= 15 || v.lv >= 2 || x.signup.length));
    townBox.hidden = !show; if (!show) return;
    const sig = [x.alive, Math.round(x.hp), x.phase, x.signup, x.signed, x.fighting, x.last, x.lastDay, x.respawnDay, Math.ceil(x.respawnIn / 60), v.lv];
    if (!changed('town', sig)) return;
    let h = `<div class="bth"><b>樓層主・${esc(x.n)}</b><span class="sp"></span><span class="small dim">${esc(x.where)}</span></div>`;
    if (x.alive) {
      h += `<div class="small">${x.fighting ? `<span class="red">現在有 ${x.fighting} 人正在跟牠打</span>` : '盤踞在大廳中央，擋住通往第 18 層的路。'}${x.hp < 100 ? `（HP ${x.hp}%）` : ''}</div>`;
      h += `<div class="small dim">討伐隊：${x.signup.length ? x.signup.map(esc).join('、') : '<span class="pempty">還沒有人報名——下面可先登記，打不打隨你</span>'}</div>`;
      h += `<div class="row">${x.signed ? '<button class="btn small" data-ba="b_unsign">取消報名</button>' : `<button class="btn small gold" data-ba="b_signup" ${v.lv < 2 ? 'disabled title="公會規定：Lv.2 以上"' : ''}>報名討伐隊</button>`}
        <span class="small dim">${v.lv < 2 ? '公會規定 Lv.2 以上才能報名。' : '報名只是登記，打不打、什麼時候打都由你。第一次報名有三瓶藥水。'}</span></div>`;
    } else {
      h += `<div class="small">已經被打倒了${x.last ? `（最後一擊：${esc(x.last)}，第 ${x.lastDay} 天）` : ''}。往第 18 層的路現在是通的。</div>`;
      h += `<div class="small dim">大約第 ${x.respawnDay} 天會重生${x.respawnIn ? `（還有 ${dur(x.respawnIn)}）` : ''}。累計被討伐 ${x.kills} 次。</div>`;
    }
    townBox.innerHTML = h;
  }
  townBox.addEventListener('click', (e) => { const b = e.target.closest('[data-ba]'); if (b && !b.disabled) cmd(b.dataset.ba); });

  // ---------------- 討伐結果 ----------------
  let resShown = 0;
  function renderRes(v) {
    const r = v.px && v.px.res;
    if (!r) { resModal.hidden = true; return; }
    if (r.t === resShown) return;
    if (!resModal.hidden && SIG.res === r.t) return;
    SIG.res = r.t;
    const board = (r.board || []).map((b, i) => `<div class="bbr${b.mine ? ' mine' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(b.n)}${b.ally ? `<small>${esc(b.owner || '')}的隊友</small>` : ''}</span><span class="bar"><i style="width:${b.pct}%"></i></span><span class="pc">${fmt(b.d)}</span></div>`).join('');
    resModal.innerHTML = `<div class="mbox rbox">
      <div class="rsub">${esc(r.where || '第 17 層 ・ 嘆息大廳')}</div>
      <div class="rh1">樓層主討伐</div>
      <div class="rname">${esc(r.title ? r.title + '・' : '')}${esc(r.n)}</div>
      <div class="rgrid">
        <div><small>戰鬥時間</small><b>${mmss(r.secs)}</b></div>
        <div><small>你的隊伍</small><b>第 ${r.rank} 名<em> / ${r.teams}</em></b></div>
        <div><small>傷害占比</small><b>${r.share}%</b></div>
        <div><small>最後一擊</small><b class="${r.lastMe ? 'gold' : ''}">${esc(r.last)}</b></div>
      </div>
      <div class="rboard">${board}</div>
      ${r.lastInterrupt ? `<div class="small">關鍵打斷：${esc(r.lastInterrupt.who)} 打斷了${esc(r.n)}的「${esc(r.lastInterrupt.move)}」。</div>` : ''}
      <div class="rloot"><div class="small dim">戰利品</div>${(r.loot || []).map((l) => `<span class="q-named">${esc(l.n)}×${l.q}</span>`).join('')}${r.item ? `<span class="q-rare">${esc(r.item)}</span>` : ''}</div>
      <div class="rexc">偉業 +${r.earnedExc ?? r.exc}　・　第 ${r.kills} 次討伐　・　約第 ${r.day} 天重生</div>
      <button class="btn primary" data-rok>收下</button></div>`;
    resModal.hidden = false;
  }
  resModal.addEventListener('click', (e) => {
    if (!e.target.closest('[data-rok]')) return;
    const r = OI.V && OI.V.px && OI.V.px.res; resShown = r ? r.t : resShown;
    resModal.hidden = true; cmd('p_resok');
  });

  // ---------------- 里維拉 ----------------
  function renderRv(v) {
    const r = v.rv;
    rvBox.hidden = !r; // 怪物區和「歇腳中」的狀態由 app.js 依 area.t === 'safe' 處理
    if (!r) { SIG.rv = null; return; }
    if (!changed('rv', [r, v.money])) return; // HP 回復不用整塊重畫
    const shop = r.shop.map((it) => `<div class="rvi"><div><b>${esc(it.n)}</b> <span class="small dim">${esc(it.d)}</span>${it.ground ? `<div class="small dim">地面價 ₣${fmt(it.ground)}</div>` : ''}</div>
      <button class="btn small" data-rv="rv_buy" data-k="${esc(it.k)}" ${v.money < it.price ? 'disabled title="法利不夠"' : ''}>買 ₣${fmt(it.price)}</button></div>`).join('');
    const d = r.deal, b = r.boss || {};
    rvBox.innerHTML = `<div class="rvh"><b>${esc(r.n)}</b><span class="sp"></span><span class="small dim">不會有怪物出現</span></div>
      <div class="small dim rvd">${esc(r.d)}${r.fav ? '・你有護衛商人給的熟客木牌（九折）' : ''}</div>
      <div class="rvg">
        <div class="rvc"><div class="rvt">${esc(r.shops[0] || '道具屋')}</div>${shop}</div>
        <div class="rvc"><div class="rvt">${esc(r.shops[2] || '收購站')}</div>
          <div class="rvi"><div>背包 ${r.sellN} 件 <span class="small dim">（只給地面的${r.buyPct === 75 ? '七成半' : '六成'}${r.kept && r.kept.length ? '；歌利亞的戰利品留著' : ''}）</span></div><button class="btn small" data-rv="rv_sell" ${r.sellN ? '' : 'disabled title="沒有可以賣的"'}>全賣 ₣${fmt(r.sellV)}</button></div>
          ${r.ship ? `<div class="rvi"><div class="small dim">倉庫：背包封箱送回地面的倉庫（運費一成）</div><button class="btn small" data-rv="rv_ship" ${r.sellN || v.stoneN ? '' : 'disabled'}>託運</button></div>` : ''}
          <div class="rvt">布告欄的委託</div>
          <div class="rvi"><div>交出「${esc(d.m)}」×${d.n} <span class="small dim">（有 ${d.have}，地面的 ${d.k} 倍）</span></div><button class="btn small gold" data-rv="rv_deal" ${d.done || d.have < d.n ? `disabled title="${d.done ? '明天會有新的委託' : '素材不夠'}"` : ''}>${d.done ? '今天做完了' : `交出 ₣${fmt(d.v)}`}</button></div>
          <div class="rvt">${esc(r.inn.n)}</div>
          <div class="rvi"><div class="small dim">${esc(r.inn.d)}</div><button class="btn small" data-rv="rv_inn" ${v.money < r.inn.price ? 'disabled title="法利不夠"' : ''}>住一晚 ₣${fmt(r.inn.price)}</button></div>
        </div>
      </div>
      <div class="rvt">酒館裡聽到的</div>
      <ul class="rvr small">${r.rumors.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <div class="small dim">${b.alive ? `頭頂上方，歌利亞還在嘆息大廳（HP ${b.hp}%）。往上走得偷偷溜過去。` : `歌利亞已經倒下，往上的路是通的。大約第 ${b.respawnDay || '?'} 天重生。`}</div>
      ${r.lords && r.lords.length ? `<div class="small dim">瞭望塔的消息：${r.lords.map((l) => `B${l.f} ${esc(l.n)} ${l.left ? `約 ${l.left} 分鐘後再出現` : '已經回來了'}`).join('・')}</div>` : ''}
      <div class="rvdeep small">${esc(r.deeper)}</div>`;
  }
  rvBox.addEventListener('click', (e) => { const b = e.target.closest('[data-rv]'); if (b && !b.disabled) cmd(b.dataset.rv, b.dataset.k ? { k: b.dataset.k } : {}); });

  // ---------------- 進大廳前確認 ----------------
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b || !OI.V) return;
    const [f, z] = b.dataset.go.split(':'), v = OI.V;
    if (+f !== 17 || z !== 'hall' || !v.bx || !v.bx.alive) return;
    if (v.loc && v.loc.f === 17 && v.loc.zone === 'hall') return;
    // 在地面時隊友還沒跟上（mem 是空的），看編好的名單
    const n = v.loc && v.loc.town ? ((v.px && v.px.ids) || []).length : (v.px && v.px.mem || []).filter((a) => !a.ko).length;
    const msg = `進入嘆息大廳，挑戰樓層主「${v.bx.n}」？\n牠的 HP 還有 ${v.bx.hp}%${v.bx.fighting ? `，現在有 ${v.bx.fighting} 人在打` : ''}；${n ? `你帶著 ${n} 位隊友` : '你只有一個人'}。\n` +
      `聽說牠掄起拳頭之前，整個大廳都會先安靜下來。`;
    if (!confirm(msg)) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  // 路線的安全樓層／樓層主標籤、地點的危險度、怪物卡的「→ 目標」：app.js 原生處理（怪物卡有 data-id）

  // ---------------- 真人隊伍（伺服器在 coop.js）----------------
  const coBox = el('section', 'card coop', 'coopCard');
  card.parentNode.insertBefore(coBox, card.nextSibling);
  const coModal = el('div', 'modal pmodal', 'coopModal'); coModal.hidden = true; document.body.appendChild(coModal);
  function renderCo(v) {
    const px = v.px || {}, co = px.co, inv = px.coInv || [], rec = px.coRec;
    const sig = [co && [co.id, co.lead, co.me, co.with, co.inv, co.bodies, co.mem.map((x) => [x.id, x.lead, x.on, x.where, x.st, x.with, x.npc])], inv, rec && [rec.runs, rec.min]];
    if (changed('co', sig)) {
      let h = `<div class="cardh">真人隊伍${co ? ` <span class="dim">${co.mem.length}/${co.max} ・ 戰鬥 ${co.bodies}/${co.total} 人</span>` : ''}<span class="sp"></span>`;
      if (!co || co.me) h += '<button class="btn small" data-co="pick">邀請</button>';
      if (co) h += ' <button class="btn small" data-co="c_leave">離開</button>';
      h += '</div>';
      for (const x of inv) h += `<div class="coinv"><span><b>${esc(x.from)}</b> 邀請你加入隊伍（${x.n} 人）</span><span class="sp"></span><button class="btn small gold" data-co="c_acc" data-g="${x.g}">接受</button><button class="btn small" data-co="c_dec" data-g="${x.g}">拒絕</button></div>`;
      if (!co) h += inv.length ? '<div class="dim small pempty">上面有邀請等你回覆。點「邀請」也可再約別人。</div>' : '';
      else {
        for (const x of co.mem) {
          h += `<div class="member human${x.with ? '' : ' away'}" data-cid="${esc(x.id)}"><div class="line"><b>${x.lead ? '<span class="lead" title="隊長">★</span>' : ''}${esc(x.n)}${x.me ? ' <span class="dim small">（你）</span>' : ''}</b>
            <span class="sp"></span><span class="small dim">${OI.lvb(x.lv, x.tier || 0)} ・ ${esc(x.where)}${x.npc ? ` ・ NPC×${x.npc}` : ''}</span>${x.on ? '' : '<span class="off small" title="離線（離線超過 2 分鐘會自動離隊）">離線</span>'}</div>
            <div class="hpbar thin"><i class="chp"></i></div><div class="atbbar thin"><i class="catb"></i></div>
            <div class="line small"><span class="cst dim"></span><span class="sp"></span><span class="chpt"></span>${co.me && !x.me ? `<button class="btn small" data-co="c_lead" data-id="${esc(x.id)}" title="把隊長交給他">交隊長</button><button class="btn small" data-co="c_kick" data-id="${esc(x.id)}" title="請他離開隊伍">×</button>` : ''}</div></div>`;
        }
        if (co.inv.length) h += `<div class="dim small">邀請中：${co.inv.map(esc).join('、')}</div>`;
        if (!co.me) h += `<div class="dim small conote">隊長（${esc(co.lead)}）決定去哪裡、要不要狩獵。${co.with ? '' : ' <button class="btn small gold" data-co="c_follow">歸隊</button>'}</div>`;
      }
      if (rec) h += `<div class="dim small corec" title="${rec.top.map((t) => `${esc(t.n)}：${t.runs} 次、${t.min} 分鐘`).join('\n')}">合作紀錄：${rec.runs} 次・${rec.min} 分鐘・打倒 ${fmt(rec.kills)} 隻${rec.big ? `（強敵 ${rec.big}）` : ''}${rec.top.length ? `・最常一起：${rec.top.map((t) => esc(t.n)).join('、')}` : ''}</div>`;
      coBox.classList.toggle('compact', !co && !inv.length && !rec);
      coBox.innerHTML = h;
    }
    if (co) for (const x of co.mem) {
      const e = coBox.querySelector(`[data-cid="${CSS.escape(String(x.id))}"]`); if (!e) continue;
      e.querySelector('.chp').style.width = pct(x.hp, x.maxhp) + '%';
      e.querySelector('.chp').classList.toggle('low', x.hp < x.maxhp * .3);
      e.querySelector('.catb').style.width = (x.atb * 100) + '%';
      e.querySelector('.chpt').textContent = `HP ${fmt(x.hp)} / ${fmt(x.maxhp)}`;
      e.querySelector('.cst').textContent = (OI.STATE || {})[x.st] || x.st;
    }
    // 隊員不能自己切換狩獵
    const hb = $('huntBtn');
    if (hb) { const lock = !!(co && !co.me); if (hb.disabled !== lock) hb.disabled = lock; hb.title = lock ? '狩獵由隊長決定' : ''; }
    renderPick(v);
  }
  let picking = false;
  function renderPick(v) {
    if (!picking) return;
    const L = (v.px && v.px.coOnline) || [];
    if (!changed('copick', L)) return;
    coModal.innerHTML = `<div class="mbox pform"><div class="ph1">邀請冒險者</div>
      <div class="dim small">只能邀請在線上、跟你在同一層（或都在地面）的人。</div>
      <form class="coname" data-co="byname"><input name="n" maxlength="12" placeholder="輸入名字" autocomplete="off"><button class="btn small">邀請</button></form>
      <div class="prows">${L.map((x) => `<div class="corow"><b>${esc(x.n)}</b><span class="small dim">Lv${x.lv} ・ ${esc(x.at || '')}${x.busy ? ' ・ 已在隊伍' : ''}</span><span class="sp"></span><button class="btn small" data-co="c_inv" data-n="${esc(x.n)}" ${x.busy || !x.here ? `disabled title="${x.busy ? '已經在別的隊伍' : '要在同一層（或都在地面）才能邀請'}"` : ''}>邀請</button></div>`).join('') || '<div class="dim small pempty">現在沒有其他人在線上。也可以在上面用名字邀請；對方要在同一層（或都在地面）。</div>'}</div>
      <div class="pbtns"><button class="btn" data-co="close">關閉</button></div></div>`;
  }
  function coClick(e) {
    const b = e.target.closest('[data-co]'); if (!b || b.disabled || b.tagName === 'FORM') return;
    const a = b.dataset.co;
    if (a === 'pick') { picking = true; SIG.copick = null; coModal.hidden = false; coModal.innerHTML = '<div class="mbox pform"><div class="dim">讀取中…</div></div>'; cmd('c_list'); return; }
    if (a === 'close') { picking = false; coModal.hidden = true; return; }
    if (a === 'c_leave' && !confirm('離開真人隊伍？')) return;
    if (a === 'c_kick' && !confirm('請他離開隊伍？')) return;
    if (a === 'c_inv') { cmd('c_inv', { n: b.dataset.n }); b.disabled = true; return; }
    cmd(a, b.dataset.g ? { g: +b.dataset.g } : b.dataset.id ? { id: b.dataset.id } : {});
  }
  coBox.addEventListener('click', coClick);
  coModal.addEventListener('click', (e) => { if (e.target === coModal) { picking = false; coModal.hidden = true; return; } coClick(e); });
  coModal.addEventListener('submit', (e) => { e.preventDefault(); const n = e.target.n && e.target.n.value.trim(); if (n) { cmd('c_inv', { n }); e.target.n.value = ''; } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !coModal.hidden) { picking = false; coModal.hidden = true; } });

  OI.always((v) => {
    try { renderCard(v); } catch (e) { console.error(e); }
    try { renderCo(v); } catch (e) { console.error(e); }
    renderForm(v); renderBoss(v); renderTown(v); renderRes(v); renderRv(v);
  });
})();
