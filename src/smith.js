// 歐拉麗・文字掛機版（fun 分支）：鍛冶與調合（DEEP_PLAN K4，EXPERT_SYSTEMS.md §4）
// 發展能力「鍛冶」：訂做時自己打（工錢半價）、指定詞條（熟練度越高能指定越多條）、刻上自己的名字
// 發展能力「調合」：用素材調出地面沒賣的藥（抗火、抗寒、解毒、精神藥），在地城裡需要時自動喝
// 兩個都不加戰鬥屬性：選了就少一個戰鬥用的發展能力
'use strict';
const H = require('./hooks');
const I = require('./items');
const D = require('./data');
const X = H.api;

const TICK = 0.5;
const pick = (L) => L[Math.floor(Math.random() * L.length)];
const has = (c, k) => !!(c.dev && c.dev.includes(k));
// 鍛冶：熟練度（打造次數）→ 能指定幾條
const SMITH_STEP = [0, 10, 30]; // 0 次 1 條、10 次 2 條、30 次 3 條
const smithPicks = (c) => (has(c, 'smith') ? SMITH_STEP.filter((n) => (c.smithN || 0) >= n).length : 0);
const SMITH_COST = .5;

// 調合的配方：素材從倉庫拿，在地面調
const MIX = {
  fire:    { n: '抗火藥', d: '熔岩的熱氣傷不了你（10 分鐘）。在熔岩層自動喝。', need: { '火蜥蜴的鱗': 2, '地獄犬的火焰袋': 1 }, cost: 2000, out: 3 },
  cold:    { n: '抗寒藥', d: '冰原的寒氣凍不住手腳（10 分鐘）。在冰原自動喝。', need: { '水妖鳥的羽毛': 3 }, cost: 2000, out: 3 },
  anti:    { n: '解毒藥', d: '中毒或流血時自動喝，當場解掉。', need: { '毒妖蛆的毒囊': 2, '暗黑菌菇的孢子': 1 }, cost: 1200, out: 3 },
  mind:    { n: '精神藥', d: '精神力剩兩成以下時自動喝，精神力回滿。', need: { '曼陀羅草的根': 2 }, cost: 1500, out: 3 },
  fury:    { n: '狂戰士秘藥', d: '接戰自動飲用：3 分鐘內攻速 +15%、暴傷 +25%（冷卻 5 分鐘）。', need: { '戰鬥野豬的獠牙': 2, '地獄犬的火焰袋': 1 }, cost: 3500, out: 2 },
  fairy:   { n: '妖精靈藥', d: '血量跌破 40% 自動飲用：立刻回 35% HP，並持續再生 30 秒（冷卻 3 分鐘）。', need: { '樹精的心材': 2, '水妖鳥的羽毛': 2 }, cost: 4500, out: 2 },
  incense:      { n: '秘境尋寶香', d: '進入地下城自動點燃：10 分鐘內稀有怪遭遇 +50%、裝備掉落率 +20%。', need: { '藍蝶的翅膀': 1, '暗黑菌菇的孢子': 3 }, cost: 3000, out: 2 },
  crystal_ward: { n: '晶壁抗反秘藥', d: '進晶石區自動飲用：10 分鐘內晶石區魔法反傷與衰減減半。', need: { '裂鏡人的鏡片': 2, '紫晶巨像的核': 1 }, cost: 12000, out: 2 },
  rift_tonic:   { n: '裂縫穩心靈藥', d: '在裂縫區自動飲用：10 分鐘內抵消抽魔並提升回魔效率 +25%。', need: { '裂縫蟲的甲殼': 2, '低語者的聲囊': 2 }, cost: 15000, out: 2 },
  abyss_elixir: { n: '深淵龍血秘藥', d: '接戰自動飲用：5 分鐘內對強敵增傷 +15%、減傷 +10%（冷卻 8 分鐘）。', need: { '荒野飛龍的翼膜': 2, '熔岩魔像的核': 2 }, cost: 18000, out: 2 },
};
const MIX_DUR = 600, MIX_STEP = [15, 40]; // 調過 15 次多一瓶、40 次再多一瓶
const mixOut = (c, R) => R.out + MIX_STEP.filter((n) => (c.mixN || 0) >= n).length;
const mx = (c) => c.mix || (c.mix = { st: {}, t: {} });

function craftCost(c, cost) { return has(c, 'smith') ? Math.round(cost * SMITH_COST) : cost; }
// 自己打：把前幾條換成指定的詞條（階級照常隨機，只是不用賭是哪一條）
function smithLines(c, it, picks) {
  if (!has(c, 'smith') || !Array.isArray(picks) || !it.lines || !it.lines.length) return 0;
  const n = Math.min(smithPicks(c), it.lines.length), want = [];
  for (const s of picks) { const A = I.AFFIX[s]; if (A && I.affOk(s, it.slot, it.band) && !want.includes(s)) want.push(s); if (want.length >= n) break; }
  if (!want.length) return 0;
  const rest = it.lines.filter((l) => !want.includes(l.s));
  const out = want.map((s) => I.rollLineOf(X.R, s, it.band));
  for (const l of rest) { if (out.length >= it.lines.length) break; out.push(l); }
  while (out.length < it.lines.length) { const l = I.rollLine(X.R, it.slot, it.band, out.map((x) => x.s)); if (!l) break; out.push(l); }
  it.lines = out;
  return want.length;
}
function smithDone(c, it, q) {
  if (!has(c, 'smith')) return;
  c.smithN = (c.smithN || 0) + 1;
  it.maker = c.name;
  it.d = `${c.name}自己掄錘打出來的${q === 'named' ? '得意之作' : '一件'}。握柄內側刻著「${c.name} 作」。`;
  const p = smithPicks(c);
  if (SMITH_STEP.includes(c.smithN)) X.log(c, 'feat', `打了 ${c.smithN} 件之後，你閉著眼睛也知道火候到了沒。（訂做時能指定 ${p} 條屬性）`);
}

function mix(c, k) {
  if (!has(c, 'mix')) return '你的恩惠上沒有「調合」。';
  if (!c.loc.town) return '要在地面才能調藥（工具和爐子都在家裡）。';
  const R = MIX[k]; if (!R) return '沒有這個配方。';
  for (const [n, q] of Object.entries(R.need)) if (((c.mats || {})[n] || 0) < q) return `素材不夠：${n} 要 ${q} 個。`;
  if (c.money < R.cost) return `還要 ₣${X.fmt(R.cost)} 買瓶子和藥草。`;
  for (const [n, q] of Object.entries(R.need)) { c.mats[n] -= q; if (!c.mats[n]) delete c.mats[n]; }
  c.money -= R.cost;
  const o = mixOut(c, R), M = mx(c);
  M.st[k] = (M.st[k] || 0) + o; c.mixN = (c.mixN || 0) + 1;
  X.log(c, 'loot', `【調合】你在爐子前守了一整個下午，調出${R.n} ×${o}。（現在有 ${M.st[k]} 瓶）`);
  if (MIX_STEP.includes(c.mixN)) X.log(c, 'feat', '手越來越穩了。同樣的素材，現在能多調出一瓶。');
  // 調合累積稱號（不加成長）
  const MIX_TITLE = [[5, '調過藥的人'], [20, '迪安凱特認得的藥師']];
  const d = c.wd || (c.wd = {}); d.mixT = d.mixT || [];
  for (const [n, tn] of MIX_TITLE) if (c.mixN === n && !d.mixT.includes(tn)) {
    d.mixT.push(tn); d.ver = (d.ver || 0) + 1;
    X.log(c, 'feat', `調合台邊，你把第 ${n} 瓶藥塞進袋子裡——「……已經調過這麼多次了。」——你得到稱號「${tn}」。`);
  }
  // 調完一句餘韻（藥師／迪安凱特；不動成長）
  const dian = d.god === 'dian';
  X.log(c, 'sys', dian
    ? pick([
      `【調合】治療院裡有人探頭：「${R.n}？聞起來不錯——別跟米亞赫那邊說我們也會調。」`,
      '【調合】迪安凱特摸了摸鬍子：「嗯。至少不會毒死人。下次記得標價。」',
      '【調合】藥架上的瓶子叮了一聲。同事路過：「又調好了？白色治療院的招牌不能砸。」',
    ])
    : pick([
      `【調合】藥草味還沒散。窗外有人嘀咕：「……那味道，像迪安凱特那邊的藥。」`,
      '【調合】隔壁藥舖的學徒探頭：「你調的？聞起來不像米亞赫免費送的那種。」',
      `【調合】你把${R.n}塞進袋子。爐火邊還留著一點苦味——藥師才會認得的那種。`,
    ]));
  c.invVer = (c.invVer || 0) + 1;
  return null;
}
const mixOn = (c, k) => !!(c.mix && c.mix.t[k] > 0);
function drink(c, k, s) { const M = mx(c); M.st[k]--; if (!M.st[k]) delete M.st[k]; X.log(c, 'me', s); }
// 地城裡自動喝
function mixTick(c, p) {
  const M = c.mix; if (!M) return;
  for (const k of Object.keys(M.t)) { M.t[k] -= TICK; if (M.t[k] <= 0) delete M.t[k]; }
  if (M.t.fairy > 0 && c.hp > 0 && !(c.lvGate && c.lvGate.fight)) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .015 * TICK);
  if (!c.loc || c.loc.town || c.trip) return;
  if (M.st.incense && !mixOn(c, 'incense')) { M.t.incense = MIX_DUR; drink(c, 'incense', `你點燃了秘境尋寶香，淡藍色的煙霧在通道裡散開（剩 ${M.st.incense - 1}）。`); }
  if (!c.mons.length) return;
  const az = X.area(c), st = (c.arts && c.arts.st) || {};
  if (az.lava && !mixOn(c, 'fire') && M.st.fire) { M.t.fire = MIX_DUR; drink(c, 'fire', `你灌下一瓶抗火藥。皮膚上浮起一層涼涼的膜，熱浪擋在外面了。（剩 ${M.st.fire - 1}）`); }
  if (az.chill && !mixOn(c, 'cold') && M.st.cold) { M.t.cold = MIX_DUR; drink(c, 'cold', `你喝下抗寒藥，從肚子裡暖起來，指尖又聽使喚了。（剩 ${M.st.cold - 1}）`); }
  if (M.st.anti && !(M.t.antiCd > 0) && ((st.poison && st.poison.t > 0) || (st.bleed && st.bleed.t > 0))) { delete st.poison; delete st.bleed; M.t.antiCd = 20; drink(c, 'anti', `你咬開解毒藥的瓶塞。傷口的灼熱感退了下去。（剩 ${M.st.anti - 1}）`); }
  if (M.st.mind && !(M.t.mindCd > 0) && c.arts && p.maxmp > 0 && c.arts.mp < p.maxmp * .2) { c.arts.mp = p.maxmp; c.arts.md = 0; M.t.mindCd = 60; drink(c, 'mind', `你喝下精神藥，腦袋一下子清楚了。（剩 ${M.st.mind - 1}）`); }
  if (M.st.fury && !(M.t.furyCd > 0) && !mixOn(c, 'fury')) { M.t.fury = 180; M.t.furyCd = 300; drink(c, 'fury', `你仰頭飲下狂戰士秘藥，血液滾燙起來（攻速 +15%、暴傷 +25%，剩 ${M.st.fury - 1}）。`); }
  if (M.st.fairy && !(M.t.fairyCd > 0) && c.hp > 0 && c.hp < p.maxhp * .4 && !(c.lvGate && c.lvGate.fight)) {
    const add = Math.round(p.maxhp * .35); c.hp = Math.min(p.maxhp, c.hp + add);
    M.t.fairy = 30; M.t.fairyCd = 180;
    drink(c, 'fairy', `你喝下妖精靈藥，翠綠微光迅速癒合傷口（+${X.fmt(add)} HP 並持續再生 30 秒，剩 ${M.st.fairy - 1}）。`);
  }
  if (az.crystal && !mixOn(c, 'crystal_ward') && M.st.crystal_ward) { M.t.crystal_ward = MIX_DUR; drink(c, 'crystal_ward', `你喝下晶壁抗反秘藥，魔力迴路罩上一層緩衝膜（剩 ${M.st.crystal_ward - 1}）。`); }
  if (az.mpDrain && !mixOn(c, 'rift_tonic') && M.st.rift_tonic) { M.t.rift_tonic = MIX_DUR; drink(c, 'rift_tonic', `你飲下裂縫穩心靈藥，裂縫抽魔的壓迫感頓時消散（剩 ${M.st.rift_tonic - 1}）。`); }
  if (M.st.abyss_elixir && !(M.t.abyssCd > 0) && !mixOn(c, 'abyss_elixir')) { M.t.abyss_elixir = 300; M.t.abyssCd = 480; drink(c, 'abyss_elixir', `你仰頭飲下深淵龍血秘藥，龍血戰意湧遍全身（強敵傷 +15%、減傷 +10%，剩 ${M.st.abyss_elixir - 1}）。`); }
}
H.on('stats', (c, r) => {
  if (!c || !c.mix || !c.mix.t) return;
  if (c.mix.t.fury > 0) { r.speedPct = (r.speedPct || 0) + .15; r.critDmg = (r.critDmg || 0) + .25; }
  if (c.mix.t.incense > 0) { r.dropK = (r.dropK || 0) + .2; }
  if (c.mix.t.rift_tonic > 0) { r.mpRegen = (r.mpRegen || 0) + .005; }
  if (c.mix.t.abyss_elixir > 0) { r.vsStrong = (r.vsStrong || 0) + .15; r.dmgTaken = (r.dmgTaken || 0) + .10; }
});

// 鍛冶後期專屬「神匠淬鍊」：可替任何非商店裝備（含神匠紅裝、紫套、魔劍）打上永久淬鍊屬性與鍛造者落款
const temperCost = (it) => Math.max(20000, Math.round((it.band || 1) * 150000 * .5));
function temperFxOf(it) {
  if (it.slot === 'weapon') return it.sub === 'staff' ? { magPct: .08, castSpd: .04 } : { atkPct: .08, critDmg: .08 };
  if (['ring', 'neck', 'ear'].includes(it.slot)) return { atkPct: .06, magPct: .06, critDmg: .08 };
  return { hpPct: .08, defPct: .08 };
}
function temper(c, id) {
  if (!has(c, 'smith')) return '需要發展能力「鍛冶」才能進行神匠淬鍊。';
  if (!c.loc.town || c.trip) return '要在地面爐邊才能淬鍊裝備。';
  const f = E().findItem(c, String(id || ''));
  if (!f || !f.it) return '找不到這件裝備。';
  const it = f.it;
  if (it.shop && !it.mw) return '一般商店裝備無法進行神匠淬鍊。';
  if (it.temper && it.temper.by === c.name) return '這件裝備已經過你的神匠淬鍊了。';
  const cost = temperCost(it);
  if (c.money < cost) return `淬鍊工錢要 ₣${X.fmt(cost)}，法利不夠。`;
  c.money -= cost;
  const fx = temperFxOf(it);
  it.temper = { by: c.name, fx, d: Object.entries(fx).map(([k, v]) => I.fmtStat(k, v)).join('、') };
  c.smithN = (c.smithN || 0) + 1;
  c.invVer = (c.invVer || 0) + 1;
  X.log(c, 'feat', `【神匠淬鍊】你以爐火細細淬鍊「${it.n}」（₣${X.fmt(cost)}），銘刻「${c.name} 淬鍊」：${it.temper.d}！`);
  return null;
}

// ---------------- 委託單（K4 二）：在公會貼單請鍛冶的人打，素材和工錢先押在公會 ----------------
// 存在寄賣所的資料裡（market.json）：MK().M.orders。交貨照寄賣所的待領（離線也能成交）
const MK = () => require('./market');
const E = () => require('./engine');
const OD_MAX = 3, OD_LIFE = 2 * 24 * 3600 * 1000, NPC_GAP = 30 * 60 * 1000, NPC_MAX = 2;
const ODQ = ['fine', 'rare', 'named'];
const ods = () => { const M = MK().M; return M.orders || (M.orders = []); };
const odMin = (k, q) => Math.round(E().craftNeed(D.GEAR[k], q).cost * SMITH_COST);
const odName = (o) => `${(I.QUALITY[o.q] || {}).n || ''}「${D.GEAR[o.k].n}」`;
const smiths = () => { try { return require('./party').chars().filter((c) => has(c, 'smith')); } catch (_) { return []; } };
function odPost(c, m) {
  if (!c.loc.town || c.trip) return '要在地面的公會才能貼委託。';
  const k = String(m.k), g = D.GEAR[k], q = String(m.q);
  if (!g || g.src !== 'craft') return '這個做不了。'; if (!ODQ.includes(q)) return '委託只收上品以上。';
  if (ods().filter((o) => o.by === c.id).length >= OD_MAX) return `同時最多貼 ${OD_MAX} 張委託。`;
  const { need } = E().craftNeed(g, q), min = odMin(k, q), pay = Math.max(min, Math.floor(Number(m.pay)) || 0);
  for (const [n, x] of Object.entries(need)) if (((c.mats || {})[n] || 0) < x) return `素材不夠：${n} 要 ${x} 個（委託要自己出素材）。`;
  if (c.money < pay) return `工錢 ₣${X.fmt(pay)} 不夠。`;
  for (const [n, x] of Object.entries(need)) { c.mats[n] -= x; if (!c.mats[n]) delete c.mats[n]; }
  c.money -= pay;
  const picks = (Array.isArray(m.p) ? m.p : []).map(String).filter((s) => I.affOk(s, g.slot, g.b)).slice(0, 3);
  const M = MK().M; M.oseq = (M.oseq || 0) + 1;
  ods().push({ id: M.oseq, by: c.id, bn: c.name, k, q, picks, pay, mats: need, f: c.maxFloor || 1, at: Date.now() });
  MK().bump();
  X.log(c, 'sys', `【委託】你在公會的布告欄貼了一張委託：${odName({ k, q })}${picks.length ? `（指定${picks.map((s) => I.AFFIX[s].n).join('、')}）` : ''}，工錢 ₣${X.fmt(pay)}。素材交給櫃檯保管了。`);
  for (const s of smiths()) if (s.id !== c.id && s.online) X.log(s, 'ev', `【委託】${c.name}在公會貼了一張打造委託：${odName({ k, q })}，工錢 ₣${X.fmt(pay)}。`);
  return null;
}
function odBack(o, why) {
  if (o.npc) return;
  const p = MK().payOf(o.by);
  p.money += o.pay; for (const [n, x] of Object.entries(o.mats)) p.mats[n] = (p.mats[n] || 0) + x;
  p.note.push(`委託 ${odName(o)} ${why}，素材和工錢退回給你。`);
}
function odCancel(c, m) {
  const o = ods().find((x) => x.id === Number(m.id) && x.by === c.id); if (!o) return '找不到這張委託。';
  MK().M.orders = ods().filter((x) => x !== o); MK().bump();
  // 貼單有【委託】日誌；撤單不要繞寄賣所 note（會變成【寄賣所】），當場退回並寫一句
  c.money += o.pay;
  for (const [n, x] of Object.entries(o.mats)) { c.mats = c.mats || {}; c.mats[n] = (c.mats[n] || 0) + x; }
  X.log(c, 'sys', `【委託】你把${odName(o)}的委託撤下了，素材和工錢已退回。`);
  return null;
}
const OD_TITLE = [[3, '接過委託的鍛冶'], [10, '公會指名的鍛冶']];
function odTake(c, m) {
  if (!has(c, 'smith')) return '只有恩惠上有「鍛冶」的人能接打造委託。';
  if (!c.loc.town || c.trip) return '要在地面才能打（爐子在工坊）。';
  const o = ods().find((x) => x.id === Number(m.id)); if (!o) return '這張委託已經被接走了。';
  if (!o.npc && o.by === c.id) return '不能接自己貼的委託（自己打請直接去工坊訂做）。';
  MK().M.orders = ods().filter((x) => x !== o);
  const it = E().buildCraft(c, o.k, o.q, o.picks, o.f);
  delete it.cost; // 委託成品不帶商店原價，避免買賣雙方套利印鈔
  c.money += o.pay;
  const pk = o.picks.length ? `（指定的${o.picks.slice(0, smithPicks(c)).map((s) => I.AFFIX[s].n).join('、') || '屬性你還做不到'}）` : '';
  if (o.npc) X.log(c, 'loot', `【委託】你替${o.bn}打好了${odName(o)}${pk}，對方很滿意。工錢 ₣${X.fmt(o.pay)}。`);
  else {
    const p = MK().payOf(o.by); p.items.push(it); p.note.push(`${c.name}接了你的委託，打好了${odName(o)}，刻著「${c.name} 作」。`);
    X.log(c, 'loot', `【委託】你接下${o.bn}的委託，打好了${odName(o)}${pk}。工錢 ₣${X.fmt(o.pay)} 入帳，東西交給公會轉交。`);
    const b = require('./party').chars().find((x) => x.id === o.by); if (b && b.online) MK().deliver(b);
  }
  // 接單打完累積稱號（不加成長）
  const d = c.wd || (c.wd = {}); d.odN = (d.odN || 0) + 1; d.odT = d.odT || [];
  for (const [n, tn] of OD_TITLE) if (d.odN === n && !d.odT.includes(tn)) {
    d.odT.push(tn); d.ver = (d.ver || 0) + 1;
    X.log(c, 'feat', `工房的爐火邊，公會的人把你的名字寫進鍛冶名簿：「接完 ${n} 張委託了。」——你得到稱號「${tn}」。`);
  }
  // 交單後公會／工房一句餘韻（不動成長）
  X.log(c, 'sys', o.npc
    ? pick([
      '【委託】櫃檯把工錢袋推過來時，順口說：「那種單子能打完的人不多。」',
      '【委託】爐火還熱著。旁邊的學徒偷看你打好的那一件，又假裝在掃灰。',
    ])
    : pick([
      '【委託】公會的轉交箱蓋上時發出一聲悶響。櫃檯小姐點點頭：「會轉給委託人的。」',
      '【委託】工房外有人朝裡探頭：「……打好了？那我下回也貼一張。」',
    ]));
  MK().bump();
  return null;
}
// 過期退回；伺服器上有鍛冶的人時，偶爾有 NPC 來下單（赫菲斯托斯眷族的外包、冒險者的訂單）
let lastOd = 0;
function odTick() {
  const t = Date.now(); if (t - lastOd < 60000) return; lastOd = t;
  const M = MK().M, old = ods().filter((o) => t - o.at > OD_LIFE);
  if (old.length) { M.orders = ods().filter((o) => !old.includes(o)); for (const o of old) odBack(o, '貼了兩天沒有人接'); MK().bump(); }
  const S = smiths(); if (!S.length) return;
  // Z5 鍛冶委託日：NPC 單上限 +1、間隔縮短
  let gap = NPC_GAP, maxN = NPC_MAX;
  try { const th = require('./world').weekTheme(require('./world').clock().day); if (th && th.k === 'order') { gap = NPC_GAP * .5; maxN = NPC_MAX + 1; } } catch (_) { /* */ }
  if (ods().filter((o) => o.npc).length >= maxN || t - (M.onpc || 0) < gap) return;
  M.onpc = t;
  const top = Math.max(...S.map((c) => c.maxFloor || 1)), band = I.bandOf(top);
  const L = Object.entries(D.GEAR).filter(([, g]) => g.src === 'craft' && g.b <= band); if (!L.length) return;
  const [k] = L[Math.floor(X.R() * L.length)], q = X.R() < .25 ? 'rare' : 'fine';
  M.oseq = (M.oseq || 0) + 1;
  ods().push({ id: M.oseq, npc: true, by: 'npc', bn: ['赫菲斯托斯眷族（外包）', '戈布紐眷族的老工匠', '一位剛升 Lv.2 的冒險者', '洛基眷族的採購', '某個說不出名字的商人'][Math.floor(X.R() * 5)], k, q, picks: [], pay: Math.round(odMin(k, q) * 1.2), mats: {}, f: top, at: t });
  MK().bump();
}
function odView(c) {
  const d = c.wd || {};
  return { can: has(c, 'smith'), list: ods().map((o) => ({ id: o.id, bn: o.bn, npc: !!o.npc, mine: o.by === c.id, n: odName(o), q: o.q, picks: o.picks.map((s) => I.AFFIX[s].n), pay: o.pay, left: Math.max(0, Math.round((o.at + OD_LIFE - Date.now()) / 3600000)) })), max: OD_MAX, titles: (d.odT || []).slice(), odN: d.odN || 0 };
}
H.on('worldTick', () => { try { odTick(); } catch (e) { console.error('委託單', e.message); } });

H.on('dungeonTick', (c, p) => mixTick(c, p));
H.on('view', (c) => {
  const o = {};
  if (has(c, 'smith')) o.smith = { n: c.smithN || 0, picks: smithPicks(c), next: SMITH_STEP.find((n) => n > (c.smithN || 0)) || null };
  if (has(c, 'mix') || (c.mix && Object.keys(c.mix.st).length)) o.mixv = { on: has(c, 'mix'), n: c.mixN || 0, st: (c.mix && c.mix.st) || {}, titles: ((c.wd && c.wd.mixT) || []).slice(), list: Object.entries(MIX).map(([k, R]) => ({ k, n: R.n, d: R.d, need: R.need, cost: R.cost, out: mixOut(c, R) })) };
  if (c.mix && c.mix.t) {
    const active = Object.entries(c.mix.t).filter(([k, t]) => t > 0 && MIX[k]).map(([k, t]) => ({ k, n: MIX[k].n, d: MIX[k].d, min: Math.max(1, Math.ceil(t / 60)) }));
    if (active.length) o.mixOn = active;
  }
  o.od = odView(c);
  return o;
});
H.on('command', (c, m) => {
  switch (m.a) { case 'mix': return mix(c, String(m.k)); case 'smith_temper': return temper(c, m.id); case 'od_post': return odPost(c, m); case 'od_cancel': return odCancel(c, m); case 'od_take': return odTake(c, m); }
  return undefined;
});

module.exports = { odPost, odCancel, odTake, odTick, odView, ods, OD_TITLE, _odReset: () => { lastOd = 0; }, MIX, mix, mixTick, mixOn, temper, temperCost, smithLines, smithDone, smithPicks, craftCost, has };
