'use strict';
// Y4 宿敵（使用者 12-08：「像原作那樣有個異端兒專門找主角 1v1，非常強」「要把難度處理好，不希望總是看到互相秒殺」）
// 黑角：一隻會說話、拿大刀的異端兒，只想跟強的人一對一。不屬於任何一層，牠自己找上門。
// - 出現：你一個人在 B3 以下狩獵、身邊沒有怪的時候（冷卻過了，打倒一隻怪後小機率）。組隊時牠不會來。
// - 強度：照你現在的戰力算（法師看魔力），比你高一級的份量；每交手一次牠都會變強（贏你 +3%、輸給你 +8%，三分鐘內就輸的話照快的倍數多練，最多 +24%）。
// - 一對一：同行的 NPC 退到一旁不插手（12-09）。
// - 決鬥：很長、有來有往。牠的大刀是連斬（普攻 2～3 段、蓄力 3～4 段，每段最多一成五的血，段數越多整套越重）；你剩三成血以下，牠就收刀離開（不會倒下）。
// - 打贏：牠單膝跪地、離開（不會死）。偉業：Lv.1 固定 4（第一次 6）；Lv.2 起約一級的 4%，
//   再乘上牠的成長（最多 ×1.25）。黑角強度跟玩家走、不屬特定樓層，無論在哪一層打贏都不吃淺層 1/4 懲罰（f=0）。
// - 每次交手的結果都記下來（手冊／側欄的宿敵紀錄）。
const H = require('./hooks');
const D = require('./data');

// cd／p：出現更稀（12-10 使用者：冷卻 3→6 小時、出手更重 hitPct .09→.12、cap .12→.15）；hp：血更厚；kMax：偉業成長倍率上限
const RV = { minF: 3, cd: 21600, p: 1 / 70, hp: 260, hitPct: .12, cap: .15, spare: .3, growWin: .03, growLose: .08, target: 180, fastMax: 3, exc: 4, firstExc: 2, dodge: .9, kMax: 1.25, gr: 1 };
const LINES = {
  first: '通道深處站著一個人影——不，是一隻怪物。漆黑的角、比你還高的大刀，牠開口了：「……你。跟我打。」',
  meet: ['黑角站在通道正中間，大刀拄在地上。「找到你了。」', '其他的怪物都不見了。黑角從陰影裡走出來：「上次的，繼續。」', '腳步聲。黑角把大刀扛上肩：「你變強了。很好。」'],
  // 再次遇上：依上次結果多一句對峙（不動數值）
  afterWin: ['黑角的刀比上次更沉。「……你贏過我。今天，我不會再跪。」', '通道裡只剩你和黑角。「上次的仇，我記得。」大刀抬了起來。'],
  afterLose: ['黑角站在原處，像是一直在等。「起來。還沒完。」', '「上次放你走，是因為你還能更強。」黑角抬起大刀。'],
  afterFlee: ['黑角從陰影裡看著你：「上次你退開了。今天——別跑。」', '「逃過一次就夠了。」黑角的刀尖指向你。'],
  named: ['黑角的角幾乎碰到岩頂。「……宿敵。」牠第一次把這個詞說出口。', '其他怪早就逃光了。黑角笑了一下：「又是你。很好。」'],
  spare: ['黑角的刀停在你的脖子前面。「……今天到這裡。」牠轉身走進黑暗裡。', '你跪倒在地。黑角收起大刀：「還不夠。再來。」', '「你還能更強。」黑角說完，頭也不回地走了。'],
  win: ['黑角單膝跪地，大刀插進地面。「……我輸了。」牠笑了，「下次，我會更強。」', '黑角退了三步，低頭看著自己的傷口：「好。很好。」然後消失在通道的另一頭。', '黑角喘著氣：「記住我的名字。我也會記住你的。」'],
  flee: '你退開了。黑角沒有追：「……下次。」',
};
function meetLine(r) {
  if (!r || !r.n) return LINES.first;
  if ((r.w || 0) >= 5) return pick(LINES.named);
  const last = (r.log || [])[r.log.length - 1];
  if (last && last.res === 'win') return pick(LINES.afterWin);
  if (last && last.res === 'lose') return pick(LINES.afterLose);
  if (last && last.res === 'flee') return pick(LINES.afterFlee);
  return pick(LINES.meet);
}
// 贏一次的偉業：Lv.1 照舊；Lv.2 起 × 升級門檻 ÷（Lv.1 門檻×2）≈ 一級 4%，再 × 成長（最多 ×1.25）
function winExc(lv, first, k) {
  const base = first ? RV.exc + RV.firstExc : RV.exc; if ((lv || 1) <= 1) return base;
  const N = require('./fun').LV_NEED, top = N[Math.max(...Object.keys(N).map(Number))];
  return Math.round(base * (N[lv] || top) / (N[1] * 2) * Math.min(RV.kMax, k || 1) * 10) / 10;
}
const pick = (L) => L[Math.floor(Math.random() * L.length)];
const R = (c) => (c.rival = c.rival || { n: 0, w: 0, l: 0, k: 1, last: null, log: [] });
const live = () => !process.env.ORARIO_SIM || process.env.ORARIO_RIVAL === '1'; // sim 預設不出現（紅線的數字照舊）
const solo = (c) => !c.coop && !c.intern && !(c.wd && c.wd.pexp) && !(c.party && c.party.mem && c.party.mem.some((a) => !a.ko)); // 遠征、帶實習生也算有人跟著
const now = () => { const wt = H.api.worldTime; try { const t = wt && wt(); if (t && isFinite(t.sec)) return t.sec; } catch (e) { /* */ } return Date.now() / 1000; };

// 危險度標示：跟當地怪同一套數字（B47≈40），不要只寫冒險者 Lv+1——血已跟戰力／樓層膨脹，標 5 很可笑。
// 至少比該區普通怪上限高一截，並隨交手成長略抬；淺層仍不低於「比你高一級」。
function dangerLv(c) {
  const f = (c.loc && c.loc.f) || 1, z = D.areaOf(f, (c.loc && c.loc.zone) || 'main') || {};
  const L = (z.mons || []).map((k) => D.MON[k]).filter((b) => b && !b.fixed && !b.rare && !b.hidden && !b.lord);
  const hi = L.length ? Math.max(...L.map((b) => b.lv + (z.lv || 0))) : Math.max(1, Math.round(f * .85));
  const grow = Math.min(10, Math.round((((R(c).k || 1) - 1) * 5)));
  return Math.max(hi + 2 + grow, (c.lv || 1) + 1);
}
// 牠的數值：照你現在的戰力（比你高一級的份量），再乘上牠自己的成長
function make(c) {
  const p = H.api.stats(c), r = R(c), k = r.k * 1.5; // 高一級：攻擊比你兇一截
  const m = H.api.spawnK(c, 'rival');
  m.n = '黑角'; m.rival = 1; m.lv = dangerLv(c);
  // 血量跟你的有效輸出掛鉤（吃戰鬥 2.0 有效攻速），頂裝別十秒收掉；法師看魔力
  const E = require('./engine');
  const effSpd = E.effAtbSpd ? E.effAtbSpd(p.spd || 100) : (p.spd || 100);
  const out = Math.max(60, p.atk, p.matk || 0) * Math.max(1, Math.min(2.2, effSpd / 180));
  m.hp = m.maxhp = Math.round(out * RV.hp * r.k * 1.7);
  // 戰鬥 2.0：對齊平滑防禦減傷公式，讓黑角連斬對高防玩家仍維持有來有回的壓力
  const tgt = p.maxhp * RV.hitPct * k;
  m.atk = tgt * (1 + Math.min(1.1, (p.def * .55) / Math.max(50, tgt)));
  m.pen = .25; m.def = 0; m.spd = effSpd * .95; m.dex = p.dex * RV.dodge; m.val = 0;
  m.hitCap = RV.cap; m.noFlee = 1;
  m.gr = RV.gr; // 成長照「跟你一樣強」算（血是為了打得久才灌的；以前每一下都吃滿 2.5 倍）
  if (H.api.openSpawn) H.api.openSpawn(c, m);
  return m;
}
function meet(c) {
  const r = R(c); r.last = now(); r.on = 1; r.t0 = now(); r.min = 1;
  c.mons = []; const m = make(c);
  H.api.log(c, 'danger ev', meetLine(r));
  if (!r.n) H.api.emit && H.api.emit(`${c.name} 在 B${c.loc.f} 遇到了會說話的怪物「黑角」。`);
  return m;
}
// 打倒一隻怪後：一個人、B3 以下、冷卻過了 → 小機率找上門
H.on('kill', (c, m) => {
  if (!live() || !m || m.rival || !c.loc || !c.loc.f || c.loc.f < RV.minF || c.loc.town || c.trip) return;
  if ((c.mons || []).length || !solo(c) || c.arena || c.esc) return;
  if (c.hp < H.api.stats(c).maxhp * .7) return; // 牠等你喘過氣才來
  const r = R(c); if (r.last != null && now() - r.last < RV.cd) return;
  if (Math.random() > RV.p) return;
  meet(c);
});
// 撐不住：牠收刀（你不會倒下）
H.on('combatTick', (c, p) => {
  const m = (c.mons || []).find((x) => x.rival); const r = c.rival;
  if (!m) { if (r && r.on) end(c, 'flee'); return; }
  r.min = Math.min(r.min == null ? 1 : r.min, c.hp / p.maxhp);
  if (c.hp <= p.maxhp * RV.spare) end(c, 'lose', m);
});
// 打贏：攔下 kill（牠不會死）
H.on('rivalDown', (c, m) => { end(c, 'win', m); return true; });
function end(c, how, m) {
  const r = R(c); if (!r.on) return; r.on = 0;
  if (m) c.mons = (c.mons || []).filter((x) => x !== m);
  r.n++;
  if (how === 'win') {
    // 輸給你的那次，牠回去練得最兇；贏得越快（不到三分鐘），牠練得越兇（最多 ×3）——跟得上你的成長（使用者 12-09）
    const k0 = r.k || 1, dur0 = Math.max(1, now() - (r.t0 || now())), fast = Math.min(RV.fastMax, Math.max(1, RV.target / dur0));
    r.w++; r.k *= 1 + RV.growLose * fast;
    H.api.log(c, 'feat', pick(LINES.win));
    H.api.addExc(c, winExc(c.lv, r.w === 1, k0), r.w === 1 ? '第一次在一對一裡贏了黑角' : '在一對一裡贏了黑角', 0);
    H.api.emit && H.api.emit(`${c.name} 在一對一的決鬥裡贏了黑角！`);
    // 累積勝場稱號（故事閉環，不加成長）
    const TITLES = [[1, '黑角的對手'], [5, '黑角認定的人'], [10, '黑角的宿敵']];
    const d = c.wd || (c.wd = {}); d.rivalT = d.rivalT || [];
    for (const [n, title] of TITLES) if (r.w === n && !d.rivalT.includes(title)) {
      d.rivalT.push(title); d.ver = (d.ver || 0) + 1;
      H.api.log(c, 'feat', `黑角臨走前回頭：「……我會記住你這個名字。」——你得到稱號「${title}」。`);
    }
    if (r.w >= 5) try { require('./feattp').onRival5(c); } catch (e) { /* */ }
  } else if (how === 'lose') {
    r.l++; r.k *= 1 + RV.growWin;
    H.api.log(c, 'danger', pick(LINES.spare));
  } else H.api.log(c, 'sys', LINES.flee);
  const dur = Math.round(now() - (r.t0 || now())); r.st = r.st || []; r.st.push({ how, dur, min: r.min == null ? 1 : r.min, lv: c.lv || 1, f: c.loc && c.loc.f }); if (r.st.length > 200) r.st.shift();
  r.log = [...(r.log || []), { t: Date.now(), lv: c.lv || 1, f: c.loc && c.loc.f, res: how, dur }].slice(-8);
  r.echo = how; // 回地面再結一句（只敘事；偉業／成長已在上面算完）
  if (c.wd) c.wd.ver = (c.wd.ver || 0) + 1;
}
// 交手結束後第一次回地面：酒館／公會門口一句（贏／被放過／退開不同）
function rivalEcho(c) {
  const r = c.rival; if (!r || !r.echo) return;
  if (!c.loc || !c.loc.town) return;
  const how = r.echo; r.echo = null;
  H.api.log(c, 'sys', how === 'win'
    ? '【黑角】回到地面，肩還酸著。酒館裡有人小聲說：「聽說地下城裡又有人跟那個拿大刀的打了。」'
    : how === 'lose'
      ? '【黑角】公會門口的風很涼。你摸了摸脖子——刀沒落下來，可是那股壓力還在。'
      : '【黑角】你提早回來了。通道裡那道黑影大概還在某處等下一次。');
}
H.on('town', (c) => { if (c.rival && c.rival.on) end(c, 'flee'); rivalEcho(c); });
H.on('view', (c) => { const r = c.rival; return r && r.n ? { rival: { n: r.n, w: r.w, l: r.l, grow: Math.round(((r.k || 1) - 1) * 100), titles: (c.wd && c.wd.rivalT) || [], log: (r.log || []).slice().reverse() } } : undefined; });

module.exports = { RV, make, meet, end, R, winExc, meetLine, LINES, now, dangerLv, rivalEcho };
