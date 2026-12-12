'use strict';
// Y3 樓層的特別種（使用者 12-08：「偉業不好拿」「樓層間的特別種」「讓玩家更有機會主動找到高等的對手」）
// 每一段樓層（6 層一段）同時最多一隻「有名字的個體」：比同類強上一截（＋1 或 ＋2 級的份量），會先有傳聞（新聞、懸賞板）。
// 在懸賞板點「去找牠」：直接往那一層的那一區走，之後在那裡遇到牠的機會大很多。
// 打起來很長：血量是同類的好幾倍；牠的一擊最多打掉你一成五到兩成多的血（不會一下秒掉你，你也秒不掉牠）。
// 打倒＝偉業（＋1 級的 3、＋2 級的 6，照偉業的一般規則：Lv3 以後在低樓層只算 1/4）；整個伺服器只有第一個打倒的人拿到，之後換下一隻。
// 兩個世界日沒人打倒，牠就回到更深的地方（或被別的眷族打倒）。
const H = require('./hooks');
const D = require('./data');
const X = () => require('./world')._api();

const NM = { band: 6, life: 2, cdMin: 1, cdMax: 2, pBase: .03, pHunt: .15, hp: [0, 12, 18], atk: [0, 1.8, 2.3], def: 1.3, dex: 1.15, val: 10, cap: [0, .15, .22], exc: [0, 3, 6], lvUp2P: .3 };
const EPI = ['獨眼', '白鬃', '斷角', '黑紋', '傷疤', '紅眼', '鐵爪', '老練', '跛足', '雙色', '銀背', '缺牙'];
const LINES = {
  rumor: ['冒險者之間在傳：B{f}「{z}」有一隻{n}，已經有好幾隊人被牠趕回來了。', '公會的櫃台在提醒：B{f}「{z}」出現了不尋常的個體——{n}。', '酒館裡有人拿著繃帶比劃：「B{f} 那隻{n}，跟普通的完全不一樣。」'],
  meet: ['{n}從通道深處慢慢走了出來。牠看著你，像是在等你先動。', '空氣變了。{n}——就是傳聞裡的那一隻。', '其他的怪物都退開了。{n}站在路的正中間。'],
  gone: ['B{f} 那隻{n}不見了。有人說牠回到更深的地方去了。', '聽說 B{f} 的{n}被{fam}的冒險者打倒了。'],
  // 打倒後懸賞板結算餘韻（不動成長；每人每隻一次）
  settle: [
    '【懸賞】公會的人把板上「{n}」那張告示撕下來，在你的名字後面畫了個勾。',
    '【懸賞】回到櫃台時，懸賞板上那一格空了。職員點頭：「B{f} 那隻，結案了。」',
    '【懸賞】酒館裡有人拿著舊告示的邊角：「聽說是你把 B{f} 的{n}畫掉的？」',
    '【懸賞】告示欄上原本貼著{n}的那塊地方，只剩一角膠水印。案子結了。',
  ],
  // 回地面再結一句（當場 settle 已唸過；只敘事）
  echo: [
    '【傳聞】懸賞板上「{n}」那一格還空著，路過的冒險者仍在比劃 B{f} 那一仗。',
    '【傳聞】公會告示前有人指著空掉的那格笑嘆：「B{f} 的{n}，真被人畫掉了。」',
    '【傳聞】醉鹿亭的酒保擦著酒杯感嘆：「懸賞板上那隻{n}，總算有人收拾了。」',
  ],
};
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));
const bandOf = (f) => Math.floor((f - 1) / NM.band);
function S() { const w = X().W; if (!w.named) w.named = { list: [], next: {}, seq: 0, hist: [] }; return w.named; }
const zoneN = (f, z) => { const a = D.areaOf(f, z); return a ? a.n : z; };

// 新的一隻：在這一段裡挑一層、一區、一種普通的怪
function birth(b) {
  const A = X(), sc = S(), lo = b * NM.band + 1, hi = Math.min(D.MAX_FLOOR, lo + NM.band - 1);
  const fl = []; for (let f = lo; f <= hi; f++) if (D.FLOORS[f] && f !== D.SAFE_FLOOR && !D.LORDS[f]) fl.push(f);
  if (!fl.length) return null;
  const f = A.pick(fl), areas = D.FLOORS[f].areas.filter((a) => (a.mons || []).length && !a.t || a.t === 'narrow');
  const ar = A.pick(areas.length ? areas : D.FLOORS[f].areas), base = (ar.mons || []).filter((k) => D.MON[k] && !D.MON[k].rare && !D.MON[k].fixed && !D.MON[k].hidden);
  if (!base.length) return null;
  const k = A.pick(base), up = A.rnd() < NM.lvUp2P ? 2 : 1;
  const N = { id: 'nm' + (++sc.seq), k, f, z: ar.k, up, n: `「${A.pick(EPI)}」${D.MON[k].n}`, until: A.W.sec + A.DAY * NM.life, at: A.W.sec };
  sc.list.push(N);
  A.addNews(`【傳聞】${fill(A.pick(LINES.rumor), { f, z: zoneN(f, ar.k), n: N.n })}`, 'bounty');
  // 外國的高手也盯上了：牠待不了那麼久（高手大約半天到一天後就會下去收拾牠）
  const R = A.natHunter && A.natHunter(f);
  if (R) { N.rival = R; N.until = Math.min(N.until, A.W.sec + A.DAY * (.5 + A.rnd() * .5)); A.addNews(`【傳聞】${R.nat}的「${R.title}」${R.n}（Lv.${R.lv}）也聽說了 ${N.n} 的事，正往 B${f} 去。`, 'bounty'); }
  return N;
}
// 每個世界小時：過期的離開；沒有的段落照冷卻生一隻（只生在有人到得了的段落）
function hour() {
  const A = X(), sc = S(), now = A.W.sec;
  for (const N of sc.list.filter((x) => now > x.until)) gone(N, null);
  const deep = Math.max(0, ...A.chars().map((c) => c.maxFloor || 1));
  for (let b = 0; b <= bandOf(Math.min(D.MAX_FLOOR, deep)); b++) {
    if (sc.list.some((x) => bandOf(x.f) === b)) continue;
    // Z5 傳聞日：特別種較早出現
    let wait = A.DAY * (NM.cdMin + A.rnd() * (NM.cdMax - NM.cdMin)) * .5;
    try { const th = require('./world').weekTheme(A.clock().day); if (th && th.k === 'named') wait *= .55; } catch (_) { /* */ }
    if (sc.next[b] == null) sc.next[b] = now + wait;
    if (now >= sc.next[b]) { birth(b); delete sc.next[b]; }
  }
}
H.on('worldHour', () => hour());
function gone(N, by) {
  const A = X(), sc = S();
  sc.list = sc.list.filter((x) => x !== N);
  sc.next[bandOf(N.f)] = A.W.sec + A.DAY * (NM.cdMin + A.rnd() * (NM.cdMax - NM.cdMin));
  sc.hist = [...sc.hist, { n: N.n, f: N.f, by: by ? by.name : null, d: A.clock().day }].slice(-6);
  if (!by && N.rival) A.addNews(`【傳聞】${N.rival.nat}的${N.rival.n}搶先打倒了 B${N.f} 的 ${N.n}，把牠的角帶回國去了。歐拉麗的冒險者晚了一步。`, 'bounty');
  else if (!by) { const fams = Object.keys(require('./worlddata').FAMS).filter((k) => k !== 'thanatos'); A.addNews(`【傳聞】${fill(A.pick(LINES.gone), { f: N.f, n: N.n, fam: A.famN(A.pick(fams)) })}`, 'bounty'); }
  for (const c of A.chars()) if (c.nmHunt === N.id) c.nmHunt = null;
}

// 出現：在那一層那一區生怪時，有機會換成牠（有在找牠的話機會大很多）
function spawned(c, m) {
  if (!c.loc || !c.loc.f || m.rare || m.elite || m.ext || m.lord || m.ecoLord || m.named || m.co) return;
  const w = require('./world').W; if (!w || !w.named || !w.named.list.length) return; // 沒有世界（sim）就不碰，不然會把世界建起來、亂數就不一樣了
  const N = w.named.list.find((x) => x.f === c.loc.f && x.z === c.loc.zone); if (!N) return;
  if ((c.mons || []).some((x) => x.named)) return;
  if (X().rnd() > (c.nmHunt === N.id ? NM.pHunt : NM.pBase)) return;
  const b0 = D.MON[m.k], b = D.MON[N.k], r = (key) => (b0[key] ? b[key] / b0[key] : 1);
  m.k = N.k; m.named = N.id; m.nmUp = N.up;
  m.hp = m.maxhp = Math.round(m.maxhp * r('hp') * NM.hp[N.up]);
  m.atk *= r('atk') * NM.atk[N.up]; m.def *= r('def') * NM.def; m.dex *= r('dex') * NM.dex; m.spd *= r('spd');
  m.val = Math.round(m.val * r('val') * NM.val); m.lv = b.lv + 2 + N.up; m.hitCap = NM.cap[N.up];
  m.n = N.n;
  H.api.log(c, 'danger ev', fill(X().pick(LINES.meet), { n: N.n }));
}
H.on('spawned', (c, m) => spawned(c, m));
const NM_TITLE = [[1, '追傳聞的人'], [5, '特別種的剋星']];
function nmTitle(c, t) {
  const d = X().wdOf(c); d.nmT = d.nmT || []; if (d.nmT.includes(t)) return false;
  d.nmT.push(t); d.ver++; return true;
}
H.on('kill', (c, m) => {
  if (!m || !m.named) return;
  const A = X(), N = S().list.find((x) => x.id === m.named); if (!N) return;
  const sc = require('./fun').excScale(c);
  H.api.addExc(c, NM.exc[N.up] * sc, `打倒了傳聞中的${N.n}`);
  const it = require('./items').rollDrop(H.api.R, N.f, true, 1); if (it) H.api.pickUp(c, it);
  A.addNews(`【傳聞】B${N.f} 的${N.n}被${c.name}${A.wdOf(c).god ? `（${A.famN(A.wdOf(c).god)}）` : ''}打倒了。`, 'bounty', true);
  gone(N, c);
  // 懸賞板結算餘韻（不動成長）
  H.api.log(c, 'sys', fill(A.pick(LINES.settle), { n: N.n, f: N.f }));
  c.nmEcho = { day: A.clock().day, n: N.n, f: N.f }; // 回地面再結一句（只敘事）
  // 打倒特別種累積稱號（同一隻不會再進這裡；不加成長）
  const d = A.wdOf(c); d.nmN = (d.nmN || 0) + 1;
  for (const [n, tn] of NM_TITLE) if (d.nmN === n && nmTitle(c, tn)) {
    H.api.log(c, 'feat', `酒館裡有人把你的名字跟「傳聞中的怪物」寫在一起：「已經打倒 ${n} 隻了。」——你得到稱號「${tn}」。`);
    A.inbox(c, `【傳聞】你得到稱號「${tn}」。`, 'loot ev');
  }
});
// 打倒後第一次回地面：懸賞板／酒館一句（只敘事；偉業／掉落已當場結）
function nmEcho(c) {
  const e = c.nmEcho; if (!e || !c.loc || !c.loc.town) return;
  const A = X();
  if (A.clock().day > (e.day || 0) + 1) { c.nmEcho = null; return; }
  c.nmEcho = null;
  H.api.log(c, 'sys', fill(A.pick(LINES.echo), { n: e.n, f: e.f }));
}
H.on('town', (c) => nmEcho(c));

// 去找牠：往那一層那一區走（要到過那一層）
function hunt(c, id) {
  const N = S().list.find((x) => x.id === id); if (!N) return '牠已經不在了。';
  if ((c.maxFloor || 1) < N.f) return `你還沒到過 B${N.f}。`;
  if (c.trip) return '正在移動中。';
  c.nmHunt = N.id;
  if (c.loc && c.loc.f === N.f && c.loc.zone === N.z) { H.api.log(c, 'sys', `你壓低腳步，在${zoneN(N.f, N.z)}找起${N.n}的蹤跡。`); return null; }
  const e = require('./engine').goDungeon(c, N.f, N.z); if (e) { c.nmHunt = null; return e; }
  H.api.log(c, 'sys', `你決定去 B${N.f}「${zoneN(N.f, N.z)}」找${N.n}。`);
  return null;
}
H.on('command', (c, m) => (m.a === 'nm_hunt' ? hunt(c, String(m.id)) : undefined));
H.on('worldView', (c) => {
  const A = X(), sc = S(), d = A.wdOf(c);
  return { named: { list: sc.list.map((N) => ({ id: N.id, n: N.n, f: N.f, zn: zoneN(N.f, N.z), up: N.up, rival: N.rival ? `${N.rival.nat}的${N.rival.n}（Lv.${N.rival.lv}）也在找牠` : null, left: Math.max(0, Math.round((N.until - A.W.sec) / 60)), can: (c.maxFloor || 1) >= N.f, hunt: c.nmHunt === N.id })), hist: sc.hist.slice(-3).reverse(), titles: (d.nmT || []).slice(), nmN: d.nmN || 0, me: c.name } };
});

module.exports = { NM, NM_TITLE, LINES, S, birth, hour, gone, spawned, hunt, bandOf, nmEcho };
