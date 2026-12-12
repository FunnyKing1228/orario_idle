'use strict';
// Lv5+ 個性技：組合式簽名招（非每人手寫傳記）。
// 觸發於升到 Lv≥5；舊檔 migrate 補一次。效果薄，掛 party／expsquad。
const H = require('./hooks');
const CMD = () => require('./command');
const RC = () => require('./race');

const SIG_LV = 5;

// 效果原型：k 穩定；need 過濾；fx 薄數值鍵
const PROTOS = [
  { k: 'massHeal', n0: '廣域回復', need: (t) => t.role === 'heal' || t.wt === 'staff', fx: { healK: 1.18, sqHeal: 1.2 } },
  { k: 'cmdAura', n0: '指揮光環', need: (t) => t.cmd >= 40 || t.pers === 'serious' || t.pers === 'cold' || t.pers === 'cunning', fx: { teamTaken: .92, sqTank: .9 } },
  { k: 'deepWard', n0: '深層耐性', need: (t) => t.best >= 25 || t.lv >= 5, fx: { deepTaken: .88, sqDeep: .85 } },
  { k: 'antiLord', n0: '討王專精', need: (t) => t.best >= 17 || t.role === 'front' || t.pers === 'serious', fx: { lordDmg: 1.2, sqBoss: 1.25 } },
  { k: 'beastRage', n0: '獸性解放', need: (t) => t.race === 'beast' || t.race === 'amazon' || t.pers === 'hot', fx: { atkK: 1.12 } },
  { k: 'windStep', n0: '疾風纏身', need: (t) => t.wt === 'dagger' || t.wt === 'bow' || t.race === 'elf' || t.pers === 'hot', fx: { spdK: 1.1, atkK: 1.05 } },
  { k: 'elfCircle', n0: '精靈陣', need: (t) => t.race === 'elf' || t.race === 'halfelf' || t.wt === 'staff', fx: { mageBuff: 1.25, matkK: 1.08 } },
  { k: 'ambush', n0: '暗襲', need: (t) => t.scout || t.wt === 'dagger' || t.pers === 'cunning' || t.pers === 'timid', fx: { atkK: 1.08, critFeel: 1 }, },
  { k: 'ironGuard', n0: '鐵壁', need: (t) => t.role === 'front' || t.wt === 'heavy' || t.pers === 'serious', fx: { takenK: .88, sqTank: .88 } },
  { k: 'warCry', n0: '戰聲', need: (t) => t.cmd >= 30 || t.pers === 'hot' || t.pers === 'proud' || t.role === 'front', fx: { atkK: 1.06, sqAtk: 1.1 } },
  { k: 'bloodOath', n0: '羈絆援護', need: (t) => t.pers === 'gentle' || t.pers === 'friendly' || t.role === 'heal', fx: { healK: 1.1, teamTaken: .95 } },
  { k: 'starChant', n0: '詠唱增幅', need: (t) => t.wt === 'staff' || t.role === 'heal' || t.role === 'back', fx: { matkK: 1.12, healK: 1.08 } },
  { k: 'dragonHate', n0: '仇敵特化', need: (t) => t.pers === 'hot' || t.pers === 'proud' || t.best >= 30 || !!t.alias, fx: { eliteDmg: 1.15, lordDmg: 1.1 } },
  { k: 'dwarfShell', n0: '磐石之軀', need: (t) => t.race === 'dwarf' || t.wt === 'heavy' || t.role === 'front', fx: { takenK: .9, sqTank: .9 } },
  { k: 'pallumLead', n0: '小人號令', need: (t) => t.race === 'pallum' || t.cmd >= 45, fx: { teamTaken: .93, sqHeal: 1.08 } },
  { k: 'frenzy', n0: '狂化一瞬', need: (t) => t.pers === 'hot' || t.pers === 'greedy' || t.wt === 'heavy' || t.wt === 'sword', fx: { atkK: 1.15, takenK: 1.05 } },
  { k: 'mireFocus', n0: '沉著一擊', need: (t) => t.pers === 'cold' || t.pers === 'serious' || t.pers === 'cunning', fx: { atkK: 1.1 } },
  { k: 'fieldGrace', n0: '領域餘韻', need: (t) => t.role === 'heal' || (t.wt === 'staff' && t.lv >= 5), fx: { healK: 1.12, sqHeal: 1.15, fieldFeel: 1 } },
];

// 敘事外殼：同原型不同名字／一句「經歷」
const SHELLS = {
  massHeal: [
    { n: '潮湧之恩', d: '深層的傷教過她：一次要顧住所有人。' },
    { n: '白光連綿', d: '在宴會級的湧怪裡練出來的廣域回復。' },
    { n: '群癒之印', d: '遠征後援時總被推去撐整排傷員。' },
  ],
  cmdAura: [
    { n: '軍長紋章', d: '帶隊次數夠多，光站著同伴也比較穩。' },
    { n: '號令餘波', d: '一聲令下，亂線會重新排齊。' },
    { n: '冷靜的軸', d: '她不喊，但大家會不自覺跟節奏。' },
  ],
  deepWard: [
    { n: '深層老繭', d: 'B25 以下來回太多次，皮膚跟神經都變鈍了。' },
    { n: '壓迫適應', d: '越深越喘不過氣時，他反而先習慣。' },
    { n: '黑廊記憶', d: '記得哪種岩壁會塌、哪種怪會連擊。' },
  ],
  antiLord: [
    { n: '王討記號', d: '跟樓層主對過眼，之後砍大東西特別準。' },
    { n: '巨影剋星', d: '歌利亞級的影子在夢裡反覆練過。' },
    { n: '側翼斬王', d: '遠征時總被派去砍王的側面。' },
  ],
  beastRage: [
    { n: '獸心未熄', d: '血一熱，力量會再往上竄一截。' },
    { n: '戰場回響', d: '打得越兇，越像回到第一次失控那天。' },
    { n: '獠牙覺醒', d: '種族的本能在恩惠裡被點亮了。' },
  ],
  windStep: [
    { n: '風纏步伐', d: '輕裝走深層，練出踩風的腳步。' },
    { n: '掠影', d: '弓弦與短刀之間，他選了更快的那條路。' },
    { n: '氣流刃', d: '風會貼在武器上，出手更快一點。' },
  ],
  elfCircle: [
    { n: '同族之陣', d: '精靈的血記得怎麼把魔力分給陣裡的人。' },
    { n: '綠幕詠', d: '半精靈的混血讓詠唱更容易共鳴。' },
    { n: '魔力回流', d: '耗掉的魔力有一部分會沿著陣線回來。' },
  ],
  ambush: [
    { n: '縫影一擊', d: '伏擊與撤退練太多次，出手總帶暗角。' },
    { n: '經紀人直覺', d: '被挖角來的人，更懂什麼時候該偷襲。' },
    { n: '膽小狗的牙', d: '膽小不是弱，是先看清楚再咬。' },
  ],
  ironGuard: [
    { n: '不動之勢', d: '盾面上的凹痕比對手的命還多。' },
    { n: '擋線本能', d: '前衛當久了，身體自己會擋在同伴前面。' },
    { n: '岩盾呼吸', d: '重武器壓肩的人，挨打也比較會吐氣。' },
  ],
  warCry: [
    { n: '戰聲貫耳', d: '喊出去的聲音會把同伴的注意力拉回來。' },
    { n: '血熱號角', d: '亂戰裡吼過一次，整隊節奏就變了。' },
    { n: '榮耀呼叫', d: '驕傲的人用聲音當旗幟。' },
  ],
  bloodOath: [
    { n: '守護誓約', d: '溫柔不是退讓，是答應要讓人活著回來。' },
    { n: '羈絆繃帶', d: '好感與同伴的傷，最後都變成同一種手勢。' },
    { n: '雙人援護', d: '習慣看著誰的背，就會本能去補那一刀。' },
  ],
  starChant: [
    { n: '星屑延長', d: '詠唱練到尾音還能多推一把。' },
    { n: '法脈加壓', d: '後衛位置讓他更敢把魔力灌滿。' },
    { n: '治癒共鳴', d: '治療的人學過：光與火力共用一條脈。' },
  ],
  dragonHate: [
    { n: '宿敵標記', d: '對特定種類的恨意，會在恩惠裡發光。' },
    { n: '二つ名之刃', d: '名號不是裝飾——是殺過什麼的證明。' },
    { n: '深仇餘燼', d: '強敵留下的疤，出手時會自己亮起來。' },
  ],
  dwarfShell: [
    { n: '鍛骨', d: '矮人的身體記得怎麼把撞擊吃進骨裡。' },
    { n: '砧座之姿', d: '扛鎚的人，自己也比較像一塊砧。' },
    { n: '厚甲本能', d: '前排站久了，皮膚跟鎧甲分不清。' },
  ],
  pallumLead: [
    { n: '小人軍略', d: '天生會帶人——個子小，聲音卻夠清楚。' },
    { n: '短杖長令', d: '指揮數字漲起來以後，命令變短、效力變長。' },
    { n: '口袋將軍', d: '隊伍願意聽一個小個子把路指清楚。' },
  ],
  frenzy: [
    { n: '赤線', d: '理智退半步，力量就往前衝半步。' },
    { n: '熱血反衝', d: '越打越燙，短時間內不想停。' },
    { n: '貪慾之焰', d: '想贏、想搶、想活——三樣一起燒。' },
  ],
  mireFocus: [
    { n: '靜默殺意', d: '冷靜的人把殺意壓成一條線。' },
    { n: '計算一擊', d: '認真的人把勝負算在出手之前。' },
    { n: '狡猾縫隙', d: '找弱點找久了，出手會自己鑽洞。' },
  ],
  fieldGrace: [
    { n: '餘光領域', d: '領域散了以後，光還會在腳邊留一會兒。' },
    { n: '持續聖療', d: '高階治療終於摸到「一直補」的邊。' },
    { n: '法陣殘響', d: '杖尖畫過的圓，不會立刻消失。' },
  ],
};

// 具名覆寫：資料在 worlddata.SIG_OF
const SIG_OF = () => { try { return require('./worlddata').SIG_OF || {}; } catch (_) { return {}; } };

const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const pickI = (id, key, n) => Math.floor(hash(String(id) + ':' + key) * Math.max(1, n));

function tagsOf(n) {
  if (!n) return {};
  const race = (() => { try { return RC().npcRace(n); } catch (_) { return null; } })();
  const cmd = (() => { try { return CMD().cmdOf(n); } catch (_) { return 0; } })();
  return {
    role: n.role || 'back',
    wt: n.wt || 'sword',
    pers: n.pers || 'friendly',
    race,
    best: n.best | 0,
    lv: n.lv | 0,
    cmd: cmd | 0,
    scout: !!n.scout,
    alias: !!(n.alias && String(n.alias).trim()),
  };
}

function protoOf(k) { return PROTOS.find((p) => p.k === k) || null; }

function buildSig(n, k, shell) {
  const p = protoOf(k); if (!p) return null;
  const shells = SHELLS[k] || [{ n: p.n0, d: '恩惠裡亮起的個性技。' }];
  const sh = shell || shells[pickI(n.id, 'shell', shells.length)];
  return { k: p.k, n: sh.n, d: sh.d, fx: { ...p.fx } };
}

function candidates(n) {
  const t = tagsOf(n);
  let L = PROTOS.filter((p) => p.need(t));
  if (!L.length) L = PROTOS.filter((p) => p.k === 'mireFocus' || p.k === 'warCry' || p.k === 'deepWard');
  return L;
}

function sigPick(n) {
  if (!n || !n.id) return null;
  const named = SIG_OF()[n.id];
  if (named) {
    const p = protoOf(named.k);
    return { k: named.k, n: named.n, d: named.d, fx: p ? { ...p.fx } : {} };
  }
  const L = candidates(n);
  const p = L[pickI(n.id, 'sig', L.length)];
  return buildSig(n, p.k);
}

function ensure(n) {
  if (!n || (n.lv | 0) < SIG_LV) return (n && n.sig && n.sig.k) ? n.sig : null;
  // roster 介面常只帶招名字串；缺 k／fx 時重抽（同種子，結果穩定）
  if (n.sig && n.sig.k && n.sig.fx) return n.sig;
  n.sig = sigPick(n);
  return n.sig;
}

function unlock(n, announce) {
  if (!n || (n.lv | 0) < SIG_LV) return null;
  if (n.sig && n.sig.k) return n.sig;
  const s = sigPick(n); if (!s) return null;
  n.sig = s;
  if (announce) {
    try {
      const X = require('./world')._api();
      X.addNews(`${n.n} 的恩惠亮起個性技「${s.n}」。`, 'lvup', true);
      for (const c of X.pcMembers(n.fam)) {
        X.inbox(c, `【個性技】家人 ${n.n}（Lv.${n.lv}）覺醒了「${s.n}」——${s.d}`, 'loot ev');
      }
    } catch (_) { /* */ }
  }
  return s;
}

function migrateAll(npcs) {
  let n = 0;
  for (const x of npcs || []) {
    if (!x || (x.lv | 0) < SIG_LV) continue;
    if (x.sig && x.sig.k) continue;
    ensure(x); n++;
  }
  return n;
}

function view(n) {
  const s = n && (n.sig || ((n.lv | 0) >= SIG_LV ? ensure(n) : null));
  return s && s.k ? { k: s.k, n: s.n, d: s.d } : null;
}

function fxOf(n) {
  const s = n && n.sig; return (s && s.fx) || {};
}

// —— 戰鬥／遠征讀取（薄）——
function allyAtkK(a, m) {
  const fx = fxOf(a); let k = fx.atkK || 1;
  if (fx.matkK && a.wt === 'mage') k *= fx.matkK;
  if (m && (m.lord || m.ext) && fx.lordDmg) k *= fx.lordDmg;
  if (m && (m.elite || m.rare || m.ecoLord) && fx.eliteDmg) k *= fx.eliteDmg;
  return k;
}
function allyTakenK(a) {
  const fx = fxOf(a); let k = fx.takenK || 1;
  return k;
}
function allyHealK(a) {
  return fxOf(a).healK || 1;
}
function teamTakenK(c) {
  // 身邊有 cmdAura／bloodOath／pallumLead 時，玩家略減傷
  try {
    const P = require('./party');
    let k = 1;
    for (const a of P.alive(c)) {
      const fx = fxOf(a);
      if (fx.teamTaken) k *= fx.teamTaken;
    }
    return k === 1 ? undefined : k;
  } catch (_) { return undefined; }
}
function sqFx(mems) {
  // 合併小隊成員的簽名加成（取最強，不疊乘爆炸）
  const out = { heal: 1, tank: 1, atk: 1, boss: 1, deep: 1, mage: 1 };
  for (const n of mems || []) {
    const fx = fxOf(n);
    if (fx.sqHeal) out.heal = Math.max(out.heal, fx.sqHeal);
    if (fx.healK) out.heal = Math.max(out.heal, fx.healK);
    if (fx.sqTank) out.tank = Math.min(out.tank, fx.sqTank);
    if (fx.takenK) out.tank = Math.min(out.tank, fx.takenK);
    if (fx.teamTaken) out.tank = Math.min(out.tank, fx.teamTaken);
    if (fx.sqAtk) out.atk = Math.max(out.atk, fx.sqAtk);
    if (fx.atkK) out.atk = Math.max(out.atk, fx.atkK);
    if (fx.sqBoss) out.boss = Math.max(out.boss, fx.sqBoss);
    if (fx.lordDmg) out.boss = Math.max(out.boss, fx.lordDmg);
    if (fx.sqDeep) out.deep = Math.min(out.deep, fx.sqDeep);
    if (fx.deepTaken) out.deep = Math.min(out.deep, fx.deepTaken);
    if (fx.mageBuff) out.mage = Math.max(out.mage, fx.mageBuff);
  }
  return out;
}

// 身邊有指揮光環／羈絆援護時，玩家略減傷
H.on('takenK', (c) => teamTakenK(c));

// 舊檔：已是 Lv5+ 且無 sig 則補一次
H.on('worldLoad', () => {
  try {
    const W = require('./world').W;
    if (W && W.npcs) migrateAll(W.npcs);
  } catch (_) { /* */ }
});

module.exports = {
  SIG_LV, PROTOS, SHELLS, SIG_OF, tagsOf, candidates, sigPick, ensure, unlock, migrateAll, view, fxOf,
  allyAtkK, allyTakenK, allyHealK, teamTakenK, sqFx, protoOf, buildSig,
};
