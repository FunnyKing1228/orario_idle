// 組隊、樓層主、里維拉的介面（伺服器端在 party.js、boss.js；見 ARCH2.md）
'use strict';
(() => {
  if (!window.OI) return;
  const { $, esc, fmt, cmd } = OI;
  OI.ownsParty = true;
  const store = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* 無痕模式 */ } };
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

  // ---------------- 戰鬥紀錄：隊友篩選 ----------------
  const logF = { ally: store('oi_logally', '1') === '1', ab: store('oi_logab', '0') === '1' };
  const tabs = $('logTabs'), log = $('log');
  const bA = el('button'); bA.dataset.pf = 'ally'; bA.textContent = '隊友'; bA.title = '隊友的行動、台詞';
  const bB = el('button'); bB.dataset.pf = 'ab'; bB.textContent = '隊友普攻'; bB.title = '隊友的每一下普通攻擊（預設隱藏）';
  tabs.appendChild(bA); tabs.appendChild(bB);
  function setF() {
    bA.classList.toggle('on', logF.ally); bB.classList.toggle('on', logF.ab);
    log.classList.toggle('no-ally', !logF.ally); log.classList.toggle('show-ab', logF.ab);
  }
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pf]'); if (!b) return;
    const k = b.dataset.pf; logF[k] = !logF[k]; keep(k === 'ally' ? 'oi_logally' : 'oi_logab', logF[k] ? '1' : '0'); setF();
    log.scrollTop = log.scrollHeight;
  });
  setF();

  // ---------------- 隊伍卡 ----------------
  const card = $('partyCard');
  function renderCard(v) {
    const px = v.px || { mem: [], down: [], max: 3 }, town = !!(v.loc && v.loc.town);
    const mem = px.mem || [], ids = px.ids || [];
    const sig = [ids, mem.map((a) => [a.id, a.ko]), (px.down || []).map((d) => d.id), town, v.name];
    if (changed('card', sig)) {
      let h = `<div class="cardh">隊伍 <span class="dim">${1 + (town ? ids.length : mem.length)}/${(px.max || 3) + 1}</span><span class="sp"></span>${town ? '<button class="btn small" data-pa="form">編組</button>' : ''}</div>`;
      h += `<div class="member me"><div class="line"><b>${esc(v.name)}</b><span class="sp"></span><span class="role">你</span></div>
        <div class="line small dim"><span class="msub"></span></div><div class="hpbar thin"><i class="mhp"></i></div><div class="line small"><span class="sp"></span><span class="mhpt"></span></div></div>`;
      if (town) {
        // 地面：顯示編好的隊（出發時才會跟上）
        const R = px.roster || [];
        for (const id of ids) {
          const n = R.find((r) => r.id === id);
          h += `<div class="member ally wait"><div class="line"><b>${esc(n ? n.n : id)}</b><span class="sp"></span><span class="role r-${n ? n.role : ''}">${n ? esc(n.rn) : ''}</span></div>
            <div class="line small dim">${n ? `Lv${n.lv} ・ ${esc(n.fam || '')} ・ ${esc(n.wtN)}` : ''}<span class="sp"></span>出發時會跟上</div></div>`;
        }
        if (!ids.length) h += '<div class="dim small pempty">一個人。按「編組」找派系的夥伴一起下地下城。</div>';
      } else {
        for (const a of mem) {
          h += `<div class="member ally${a.ko ? ' ko' : ''}" data-mid="${esc(a.id)}"><div class="line"><b>${esc(a.n)}</b><span class="sp"></span><span class="role r-${a.role}">${esc(a.rn)}</span></div>
            <div class="line small dim"><span>Lv${a.lv} ・ ${esc(a.wt)}</span><span class="sp"></span><span class="doing"></span></div>
            <div class="hpbar thin"><i class="ahp"></i></div><div class="atbbar thin"><i class="aatb"></i></div><div class="line small"><span class="afx"></span><span class="sp"></span><span class="ahpt"></span></div></div>`;
        }
      }
      if ((px.down || []).length) h += `<div class="pdown small dim"></div>`;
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
  });

  // ---------------- 編組視窗 ----------------
  let pick = null; // 正在編的名單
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
      return `<button class="prow${on ? ' on' : ''}" data-pk="${esc(n.id)}" ${dis || full ? 'disabled' : ''}>
        <span class="pck">${on ? '✓' : ''}</span>
        <span class="pn"><b>${esc(n.n)}</b>${n.alias ? `<small>「${esc(n.alias)}」</small>` : ''}<small class="dim">Lv${n.lv} ・ ${esc(n.fam || '無派系')} ・ ${esc(n.wtN)}</small></span>
        <span class="role r-${n.role}">${esc(n.rn)}</span>
        <span class="pst small">HP ${fmt(n.hp)}　攻 ${n.atk}　防 ${n.def}　速 ${n.spd}</span>
        <span class="pq small dim">${dis ? `養傷中（還要 ${dur(n.down)}）` : esc(n.line || n.pers || '')}</span></button>`;
    }).join('');
    modal.innerHTML = `<div class="mbox pform"><div class="ph1">編組隊伍</div>
      <div class="dim small">最多帶 ${max} 人。坦（前排）會吸引怪物的注意，輸出（後排）專心打，治療會補血、解毒。隊友打倒的怪不會讓你的能力成長——成長只來自你自己的戰鬥。</div>
      <div class="prows">${rows || '<div class="dim">現在沒有能一起下去的冒險者。<br>同派系的團員（還有約會對象）才會跟你組隊；遠征中、養傷中、等級比你高太多的人不會來。</div>'}</div>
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
  const MOVE_CLS = { slam: 'aoe', roar: 'aoe', howl: 'single', summon: 'summon', steam: 'heal' };
  function renderBoss(v) {
    const f = v.bf;
    bossBox.hidden = !f; if (!f) { SIG.boss = null; return; }
    if (changed('boss', [f.id, f.marks])) {
      bossBox.innerHTML = `<div class="bh"><b class="bn"></b><span class="bph"></span><span class="sp"></span><span class="bt small dim"></span></div>
        <div class="bhp"><i class="bhpi"></i><i class="bhpg"></i>${f.marks.map((m) => `<s style="left:${m * 100}%"></s>`).join('')}<span class="bhpn"></span></div>
        <div class="btele" hidden><div class="btn1"><b class="btk"></b><span class="sp"></span><span class="btl"></span></div><div class="btb"><i></i></div></div>
        <div class="bline small"><span class="btg"></span><span class="sp"></span><span class="bst"></span><span class="brg"></span></div>
        <details class="bboard" data-keep="oi_bboard" ${store('oi_bboard', '1') === '1' ? 'open' : ''}><summary class="small">傷害排行 <span class="bmy"></span></summary><div class="bbl"></div></details>`;
      bossBox._hp = f.hp;
    }
    const q = (s) => bossBox.querySelector(s);
    q('.bn').textContent = v.bx ? v.bx.n : '歌利亞';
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
      q('.bbl').innerHTML = f.board.map((b, i) => `<div class="bbr${b.mine ? ' mine' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(b.n)}${b.ally ? '<small>隊友</small>' : ''}</span><span class="bar"><i style="width:${b.pct}%"></i></span><span class="pc">${b.pct}%</span></div>`).join('') || '<div class="dim small">還沒有人打中牠。</div>';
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
      h += `<div class="small dim">討伐隊：${x.signup.length ? x.signup.map(esc).join('、') : '還沒有人報名'}</div>`;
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
      <div class="rsub">第 17 層 ・ 嘆息大廳</div>
      <div class="rh1">樓層主討伐</div>
      <div class="rname">${esc(r.title ? r.title + '・' : '')}${esc(r.n)}</div>
      <div class="rgrid">
        <div><small>戰鬥時間</small><b>${mmss(r.secs)}</b></div>
        <div><small>你的隊伍</small><b>第 ${r.rank} 名<em> / ${r.teams}</em></b></div>
        <div><small>傷害占比</small><b>${r.share}%</b></div>
        <div><small>最後一擊</small><b class="${r.lastMe ? 'gold' : ''}">${esc(r.last)}</b></div>
      </div>
      <div class="rboard">${board}</div>
      <div class="rloot"><div class="small dim">戰利品</div>${(r.loot || []).map((l) => `<span class="q-named">${esc(l.n)}×${l.q}</span>`).join('')}${r.item ? `<span class="q-rare">${esc(r.item)}</span>` : ''}</div>
      <div class="rexc">經驗 +${r.exc}　・　第 ${r.kills} 次討伐　・　約第 ${r.day} 天重生</div>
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
    rvBox.hidden = !r; mons.classList.toggle('rv-hide', !!r);
    if (!r) { SIG.rv = null; return; }
    const stEl = $('state'); if (stEl && v.state === 'hunt' && stEl.textContent !== '在里維拉歇腳') stEl.textContent = '在里維拉歇腳';
    if (!changed('rv', [r, v.money, v.hp, v.maxhp])) return;
    const shop = r.shop.map((it) => `<div class="rvi"><div><b>${esc(it.n)}</b> <span class="small dim">${esc(it.d)}</span>${it.ground ? `<div class="small dim">地面價 ₣${fmt(it.ground)}</div>` : ''}</div>
      <button class="btn small" data-rv="rv_buy" data-k="${esc(it.k)}" ${v.money < it.price ? 'disabled' : ''}>₣${fmt(it.price)}</button></div>`).join('');
    const d = r.deal, b = r.boss || {};
    rvBox.innerHTML = `<div class="rvh"><b>${esc(r.n)}</b><span class="sp"></span><span class="small dim">安全樓層 ・ 不會有怪物出現</span></div>
      <div class="small dim rvd">${esc(r.d)}</div>
      <div class="rvg">
        <div class="rvc"><div class="rvt">${esc(r.shops[0] || '道具屋')}</div>${shop}</div>
        <div class="rvc"><div class="rvt">${esc(r.shops[2] || '收購站')}</div>
          <div class="rvi"><div>背包 ${r.sellN} 件 <span class="small dim">（只給地面的六成${r.kept && r.kept.length ? '；歌利亞的戰利品留著' : ''}）</span></div><button class="btn small" data-rv="rv_sell" ${r.sellN ? '' : 'disabled'}>全賣 ₣${fmt(r.sellV)}</button></div>
          <div class="rvt">布告欄的委託</div>
          <div class="rvi"><div>交出「${esc(d.m)}」×${d.n} <span class="small dim">（有 ${d.have}，地面的 ${d.k} 倍）</span></div><button class="btn small gold" data-rv="rv_deal" ${d.done || d.have < d.n ? 'disabled' : ''}>${d.done ? '今天做完了' : `₣${fmt(d.v)}`}</button></div>
          <div class="rvt">${esc(r.inn.n)}</div>
          <div class="rvi"><div class="small dim">${esc(r.inn.d)}</div><button class="btn small" data-rv="rv_inn" ${v.money < r.inn.price ? 'disabled' : ''}>₣${fmt(r.inn.price)}</button></div>
        </div>
      </div>
      <div class="rvt">酒館裡聽到的</div>
      <ul class="rvr small">${r.rumors.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <div class="small dim">${b.alive ? `頭頂上方，歌利亞還在嘆息大廳（HP ${b.hp}%）。往上走得偷偷溜過去。` : `歌利亞已經倒下，往上的路是通的。大約第 ${b.respawnDay || '?'} 天重生。`}</div>
      <div class="rvdeep small">${esc(r.deeper)}</div>`;
  }
  rvBox.addEventListener('click', (e) => { const b = e.target.closest('[data-rv]'); if (b && !b.disabled) cmd(b.dataset.rv, b.dataset.k ? { k: b.dataset.k } : {}); });

  // ---------------- 進大廳前確認 ----------------
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b || !OI.V) return;
    const [f, z] = b.dataset.go.split(':'), v = OI.V;
    if (+f !== 17 || z !== 'hall' || !v.bx || !v.bx.alive) return;
    if (v.loc && v.loc.f === 17 && v.loc.zone === 'hall') return;
    const n = (v.px && v.px.mem || []).filter((a) => !a.ko).length;
    const msg = `嘆息大廳裡是樓層主「${v.bx.n}」（HP ${v.bx.hp}%${v.bx.fighting ? `，現在有 ${v.bx.fighting} 人在打` : ''}）。\n` +
      `${n ? `你帶著 ${n} 位隊友。` : '你只有一個人。'}牠的重擊會打中所有人，看到「⚠」時記得防禦或打斷。\n打不贏就撤退（逃跑）。要進去嗎？`;
    if (!confirm(msg)) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  // ---------------- 路線：安全樓層、樓層主的標籤 ----------------
  function patchRoute(v) {
    // 安全樓層、樓層主房間：app.js 只認得 spring，其他都寫「危險」
    const dg = $('danger'), t = v.area && !v.trip && !(v.loc && v.loc.town) ? v.area.t : null;
    const ds = t === 'safe' ? '安全樓層' : t === 'boss' ? (v.bx && v.bx.alive ? '樓層主' : '樓層主（已討伐）') : null;
    if (dg && ds && dg.textContent !== ds) dg.textContent = ds;
    // 里維拉的「Lv0」藏起來（後面已經有「安全樓層」）；大廳在歌利亞倒下時標「已討伐」
    const a = document.querySelector('.rt[data-go="18:rivira"] .lvr'); if (a && !a.hidden) a.hidden = true;
    const h = document.querySelector('.rt[data-go="17:hall"] .lvr');
    if (h && v.bx) {
      if (!h.dataset.lv) h.dataset.lv = h.textContent;
      const s = v.bx.alive ? h.dataset.lv : `${h.dataset.lv}（已討伐）`; if (h.textContent !== s) h.textContent = s;
    }
  }

  // ---------------- 怪物卡：牠在打誰 ----------------
  function patchMons(v) {
    const mx = v.mx || {}, els = [...mons.querySelectorAll('.mon')];
    const used = new Set();
    for (const m of v.mons || []) {
      // 用名字＋血量對上卡片（app.js 的卡片沒有 data-id）
      const e = els.find((x) => !used.has(x) && x.querySelector('.top b') && x.querySelector('.top b').textContent === m.n && x.querySelector('.hpn') && x.querySelector('.hpn').textContent === `${m.hp}/${m.maxhp}`);
      if (!e) continue; used.add(e);
      if (m.ext) { e.classList.add('ext-hide'); continue; }
      const x = mx[m.id] || {};
      let t = e.querySelector('.mtg'); if (!t) { t = el('div', 'mtg small'); e.appendChild(t); }
      const s = x.tg && x.tg !== '你' ? `→ ${x.tg}` : (x.tg === '你' && (v.px && v.px.mem || []).length ? '→ 你' : '');
      if (t.textContent !== s) t.textContent = s;
      e.classList.toggle('zerk', !!x.zerk);
    }
  }

  OI.always((v) => {
    try { renderCard(v); } catch (e) { console.error(e); }
    renderForm(v); renderBoss(v); renderTown(v); renderRes(v); renderRv(v); patchRoute(v); patchMons(v);
  });
})();
