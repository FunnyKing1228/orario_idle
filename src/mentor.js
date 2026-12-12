// 歐拉麗・引路人契約（老手帶新朋友入坑的師徒系統，不破 8 小時成長紅線）
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('./hooks');
const safeio = require('./safeio');

const CHR = () => { try { return require('./chronicle'); } catch (_) { return null; } };
let DIR = null, WREF = null;
let ST = { invites: [], grad: [], ver: 1 }; // invites: [{ id, fromId, fromN, fromLv, toId, toN, at }]

const fileOf = () => (DIR ? path.join(DIR, 'mentor.json') : null);
const charById = (id) => (WREF && WREF.chars ? Object.values(WREF.chars).find((x) => x.id === id || H.api.pubId(x) === id) : null);
const charByName = (n) => (WREF && WREF.chars ? Object.values(WREF.chars).find((x) => x.name === n) : null);

function save() {
  const f = fileOf(); if (!f) return;
  try {
    if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak');
    fs.writeFileSync(f + '.tmp', JSON.stringify(ST));
    fs.renameSync(f + '.tmp', f);
  } catch (e) { console.error('mentor 存檔失敗', e.message); }
}

function checkGraduate(c) {
  if (!c || !c.mentor || c.mentor.role !== 'rookie' || c.mentor.grad) return false;
  if ((c.lv || 1) < 2) return false;
  c.mentor.grad = true;
  c.mentor.gradAt = Date.now();
  c.money = (c.money || 0) + 30000;
  c.stonesBag = c.stonesBag || {};
  c.stonesBag.bless = (c.stonesBag.bless || 0) + 3;
  c.mentorTitles = [...new Set([...(c.mentorTitles || []), '新星門徒'])];
  c.invVer = (c.invVer || 0) + 1;
  H.api.log(c, 'feat', `【引路人畢業】在前輩 ${c.mentor.peerName} 的引領下晉升 Lv.2！獲得 ₣30,000、祝福石 ×3 與稱號「新星門徒」！`);

  const vet = charById(c.mentor.peerId);
  if (vet) {
    vet.stonesBag = vet.stonesBag || {};
    vet.stonesBag.bless = (vet.stonesBag.bless || 0) + 5;
    vet.stonesBag.star = (vet.stonesBag.star || 0) + 1;
    vet.mentorTitles = [...new Set([...(vet.mentorTitles || []), '歐拉麗引路人'])];
    vet.mentorGrad = (vet.mentorGrad || 0) + 1;
    if (vet.mentor && vet.mentor.role === 'vet' && vet.mentor.peerId === c.id) vet.mentor = null;
    vet.invVer = (vet.invVer || 0) + 1;
    H.api.log(vet, 'feat', `【引路人賀禮】你引領的新星 ${c.name} 成功晉升 Lv.2！公會頒發祝福石 ×5、天石 ×1 與稱號「歐拉麗引路人」！`);
    const ch = CHR();
    if (ch) {
      ch.awardTrophy(vet, 'mentor_crest');
      ch.recordPersonal(vet, 'mgrad_' + c.id, `引領新星門徒 ${c.name} 晉升 Lv.2。`, 'mentor');
    }
    H.run('charDirty', vet);
  }
  ST.grad.unshift({ vet: c.mentor.peerName, rookie: c.name, at: Date.now() });
  if (ST.grad.length > 40) ST.grad.length = 40;
  ST.ver++;
  const ch = CHR();
  if (ch) {
    ch.recordWorld('mgrad_' + c.id, `${c.mentor.peerName} 引領新星 ${c.name} 正式晉升 Lv.2！`, 'mentor');
    ch.recordPersonal(c, 'mgrad_me', `在 ${c.mentor.peerName} 引領下晉升 Lv.2，獲得「新星門徒」稱號。`, 'mentor');
  }
  save();
  return true;
}

function offer(c, targetName) {
  if ((c.lv || 1) < 2) return '需要 Lv.2 以上才能成為引路前輩。';
  if (c.mentor && c.mentor.role === 'vet' && !c.mentor.grad) return `你目前正在引領 ${c.mentor.peerName}，等門徒升上 Lv.2 後即可收下一位。`;
  const target = charByName(String(targetName || '').trim()) || charById(String(targetName || '').trim());
  if (!target) return '找不到這位冒險者。';
  if (target.id === c.id) return '不能跟自己簽引路人契約。';
  if ((target.lv || 1) >= 2) return `${target.name} 已經是 Lv.${target.lv}，不需要新手引路了。`;
  if (target.mentor && target.mentor.role === 'rookie') return `${target.name} 已經有引路前輩了。`;
  if (ST.invites.some((x) => x.fromId === c.id && x.toId === target.id)) return `已經向 ${target.name} 送出過引路單了。`;
  ST.invites.push({ id: 'mi_' + Date.now() + '_' + Math.floor(Math.random() * 999), fromId: c.id, fromN: c.name, fromLv: c.lv, toId: target.id, toN: target.name, at: Date.now() });
  ST.ver++; save();
  H.api.log(c, 'sys', `【引路人】已向 ${target.name} 遞出「前輩引路單」，靜候對方簽署。`);
  H.api.log(target, 'feat', `【引路人】前輩 ${c.name}（Lv.${c.lv}）向你遞出了引路單，可至「歐拉麗 › 引路人契約」接受！`);
  H.run('charDirty', target);
  return null;
}

function accept(c, id) {
  if ((c.lv || 1) >= 2) return '只有 Lv.1 的新星冒險者可以接受引路單。';
  if (c.mentor && c.mentor.role === 'rookie') return '你已經有引路前輩了。';
  const idx = ST.invites.findIndex((x) => x.id === id && x.toId === c.id);
  if (idx < 0) return '找不到這張引路單，可能已過期或被撤回。';
  const inv = ST.invites[idx];
  const vet = charById(inv.fromId);
  if (!vet) return '找不到這位前輩的紀錄。';
  if (vet.mentor && vet.mentor.role === 'vet' && !vet.mentor.grad) return `${vet.name} 目前已先簽了另一位門徒。`;
  ST.invites = ST.invites.filter((x) => x.toId !== c.id && x.fromId !== vet.id);
  const now = Date.now();
  c.mentor = { role: 'rookie', peerId: vet.id, peerName: vet.name, at: now, grad: false };
  vet.mentor = { role: 'vet', peerId: c.id, peerName: c.name, at: now, grad: false };
  // 溫和的新手見面禮：不破 8 小時成長紅線（只給 8 瓶藥水＋上層移動加速 15%）
  H.api.addPot(c, 8);
  ST.ver++; save();
  H.api.log(c, 'feat', `【引路人】你與前輩 ${vet.name} 簽下引路人契約！收到前輩見面禮：回復藥 ×8 與「${vet.name} 的上層探路筆錄」（Lv.1 移動速度 +15%）。`);
  H.api.log(vet, 'feat', `【引路人】新星 ${c.name} 接受了你的引路單！待門徒升上 Lv.2，雙方皆可領取公會賀禮。`);
  H.run('charDirty', vet);
  return null;
}

function cancel(c, id) {
  if (id) {
    const before = ST.invites.length;
    ST.invites = ST.invites.filter((x) => !(x.id === id && (x.fromId === c.id || x.toId === c.id)));
    if (ST.invites.length !== before) { ST.ver++; save(); return null; }
  }
  if (c.mentor && !c.mentor.grad) {
    const peer = charById(c.mentor.peerId);
    if (peer && peer.mentor && peer.mentor.peerId === c.id) { peer.mentor = null; H.run('charDirty', peer); }
    c.mentor = null; ST.ver++; save();
    H.api.log(c, 'sys', '【引路人】已解除目前的引路人契約。');
    return null;
  }
  return '目前沒有可取消的引路單或契約。';
}

function viewOf(c) {
  checkGraduate(c);
  const chars = Object.values((WREF && WREF.chars) || {});
  const rookies = (c.lv || 1) >= 2
    ? chars.filter((x) => x.id !== c.id && (x.lv || 1) === 1 && !x.mentor).map((x) => ({ n: x.name, f: x.maxFloor || 1, on: !!x.online }))
    : [];
  const incoming = ST.invites.filter((x) => x.toId === c.id);
  const outgoing = ST.invites.filter((x) => x.fromId === c.id);
  let peerProg = null;
  if (c.mentor && !c.mentor.grad) {
    const peer = charById(c.mentor.peerId);
    if (peer) peerProg = { lv: peer.lv || 1, maxF: peer.maxFloor || 1, on: !!peer.online };
  }
  return {
    lv: c.lv || 1,
    pact: c.mentor || null,
    peerProg,
    gradN: c.mentorGrad || 0,
    titles: c.mentorTitles || [],
    rookies,
    incoming,
    outgoing,
    hall: ST.grad.slice(0, 15),
  };
}

H.on('worldLoad', (dir, world) => {
  DIR = dir; WREF = world;
  const loaded = safeio.readJSON(fileOf(), 'mentor.json', (x) => { if (!x || !Array.isArray(x.invites)) throw new Error('格式錯'); });
  ST = loaded ? { invites: loaded.invites || [], grad: loaded.grad || [], ver: (loaded.ver || 0) + 1 } : { invites: [], grad: [], ver: 1 };
});
H.on('worldSave', () => save());

// 上層探路筆錄：Lv.1 門徒跑路稍微輕快一點（+15% 移動速度，不動戰力或成長）
H.on('stats', (c, r) => {
  if (c && c.mentor && c.mentor.role === 'rookie' && !c.mentor.grad && (c.lv || 1) === 1) {
    r.travel = (r.travel || 0) + .15;
  }
});
H.on('update', (c) => checkGraduate(c));
H.on('town', (c) => checkGraduate(c));

H.on('command', (c, m) => {
  if (m.a === 'mentor_open') { c._mnt = Date.now(); c._mntK = null; return null; }
  if (m.a === 'mentor_offer') return offer(c, m.to);
  if (m.a === 'mentor_accept') return accept(c, String(m.id || ''));
  if (m.a === 'mentor_cancel') return cancel(c, m.id ? String(m.id) : '');
  return undefined;
});

H.on('view', (c) => {
  if (!c._mnt || Date.now() - c._mnt > 5 * 60000) return {};
  const v = viewOf(c);
  const key = `${ST.ver}:${c.lv}:${v.pact ? v.pact.grad + ':' + v.pact.peerId : ''}:${v.incoming.length}:${v.outgoing.length}:${v.rookies.length}`;
  if (c._mntK === key) return {};
  c._mntK = key;
  return { mentor: v };
});

module.exports = { offer, accept, cancel, checkGraduate, viewOf, _reset: () => { ST = { invites: [], grad: [], ver: 1 }; } };
