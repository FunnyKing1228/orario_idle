// 地城偶發短篇抉擇奇遇（8 種互動事件、30 秒未選安全略過、含伏筆回收與據點紀念物，不破 8 小時成長紅線）
'use strict';
const H = require('./hooks');
const I = require('./items');

const CHR = () => { try { return require('./chronicle'); } catch (_) { return null; } };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const rnd = () => H.api.rnd();

const GAP_S = [600, 1080]; // 狩獵時平均 10–18 分鐘出現一次奇遇
const TTL_S = 35;          // 35 秒未回應就自動安全略過，絕不卡掛機

const CURIOS = {
  wounded: {
    minF: 3, maxF: 48,
    title: '迷途的受傷冒險者',
    d: '轉角石壁下靠坐著一名腿部掛彩的冒險者，腰間藥水瓶已經空了。',
    opts: [
      { k: 'aid',  n: '分 3 瓶藥水並護送往樓梯', hint: '消耗 3 瓶藥水，埋下日後回報伏筆' },
      { k: 'map',  n: '留下地圖記號並指引安全路', hint: '不耗藥水，獲得些許名聲與魔石謝禮' },
      { k: 'pass', n: '點頭致意後繼續前行',       hint: '安全略過' },
    ],
  },
  sarcophagus: {
    minF: 8, maxF: 70,
    title: '半掩的神代石棺',
    d: '岔路盡頭立著一具刻滿古老花紋的石棺，縫隙裡透出淡淡金光。',
    opts: [
      { k: 'open', n: '合力推開石棺蓋', hint: '可能開出神代秘寶與據點聖杯，或驚醒黃金寶箱怪' },
      { k: 'pass', n: '不碰來歷不明的古物', hint: '安全繞開' },
    ],
  },
  appraiser: {
    minF: 6, maxF: 70,
    title: '迷宮流浪鑑定商',
    d: '提著藍燈的怪商人在死角擺了張小布毯，朝你搖了搖手裡的未鑑定石匣。',
    opts: [
      { k: 'gamble', n: '花現場 10% 魔石賭一把', hint: '隨機換取工坊魔石或 20 分鐘迷宮直覺祝福' },
      { k: 'chat',   n: '打聽這層的怪物動向',   hint: '獲得 15 分鐘賣價小幅提升' },
      { k: 'pass',   n: '謝絕交易',             hint: '安全略過' },
    ],
  },
  xenos_sig: {
    minF: 15, maxF: 65,
    title: '石縫後的低語暗號',
    d: '幽暗裂縫裡傳來生澀卻溫柔的人語，似乎是迷路在附近的奇異存在。',
    opts: [
      { k: 'share', n: '在縫口留下乾糧與藥水', hint: '消耗 1 瓶藥水，獲得回贈與罕見紀念羽飾' },
      { k: 'pass',  n: '裝作沒聽見安靜離開',   hint: '安全略過' },
    ],
  },
  mural: {
    minF: 5, maxF: 70,
    title: '褪色的英雄壁畫',
    d: '洞窟岩壁上隱約刻著遠古英雄討伐魔獸的圖騰，指尖撫過時微溫發亮。',
    opts: [
      { k: 'study', n: '駐足細讀壁畫刻文', hint: '獲得 20 分鐘古代銘文護佑（魔石賣價 +6%）' },
      { k: 'rub',   n: '拓印下來帶回給主神看', hint: '寫入個人冒險足跡並獲得少量魔石' },
    ],
  },
  campfire: {
    minF: 4, maxF: 60,
    title: '前人遺留的殘火堆',
    d: '岩凹裡留著尚未全冷的營火餘燼，石塊旁壓著一個破損的帆布袋。',
    opts: [
      { k: 'rest', n: '趁餘溫歇口氣整理狀態', hint: '立刻回滿 HP 與精神力' },
      { k: 'bury', n: '整理遺物並立起石標',   hint: '撿回前人遺留藥水與魔石，並記下一筆善行' },
    ],
  },
  crystal_crack: {
    minF: 25, maxF: 70,
    title: '閃耀的魔晶岩縫',
    d: '牆壁裂開一道細縫，深處凝結著幾枚比尋常更純淨的魔力結晶。',
    opts: [
      { k: 'reach', n: '伸手探入裂縫採集', hint: '獲得工坊改造石或魔石，些微機率被晶刺劃傷' },
      { k: 'pass',  n: '標記位置後離開',   hint: '安全略過' },
    ],
  },
  bell_echo: {
    minF: 40, maxF: 70,
    title: '白霧中的遠古鐘聲',
    d: '不知從哪一層傳來低沉清越的鐘鳴，周遭魔物的氣息竟瞬間安靜下來。',
    opts: [
      { k: 'listen', n: '閉目傾聽鐘聲餘韻', hint: '回滿精神力，獲得 15 分鐘深淵靜心（狀態抗性 +12%）' },
      { k: 'pass',   n: '握緊武器保持警戒', hint: '安全略過' },
    ],
  },
};

function canTrigger(c) {
  if (!c || !c.loc || c.loc.town || c.trip || c.state !== 'hunt') return false;
  if (c.curio && c.curio.ask) return false;
  if (c.ev && (c.ev.ask || c.ev.cur)) return false;
  if (c.rival && c.rival.on) return false;
  if (c.lvGate && c.lvGate.fight) return false;
  if (c.wd && (c.wd.arena || c.wd.duel || c.wd.rescue)) return false;
  const az = H.api.area(c);
  if (!az || az.safe) return false;
  return true;
}

function trigger(c, forceKey) {
  const f = (c.loc && c.loc.f) || 1;
  const pool = forceKey && CURIOS[forceKey]
    ? [forceKey]
    : Object.entries(CURIOS).filter(([, v]) => f >= v.minF && f <= v.maxF).map(([k]) => k);
  if (!pool.length) return false;
  const k = pool[Math.floor(rnd() * pool.length)];
  const C = CURIOS[k];
  c.curio = c.curio || { cd: 600, mem: {} };
  c.curio.ask = { k, title: C.title, d: C.d, opts: C.opts, left: TTL_S, f };
  H.api.log(c, 'sys', `【迷宮奇遇】${C.title}——${C.d}`);
  return true;
}

function addBuff(c, k, n, secs, fx) {
  c.curioBuff = { k, n, until: Date.now() + secs * 1000, fx };
}

function resolve(c, ch) {
  const cur = c && c.curio && c.curio.ask;
  if (!cur) return '這段奇遇已經過去了。';
  const k = cur.k, f = cur.f || (c.loc && c.loc.f) || 1;
  const valBase = Math.round(600 + f * f * 18);
  c.curio.ask = null;
  c.curio.mem = c.curio.mem || {};
  c.stonesBag = c.stonesBag || {};
  const chr = CHR();

  if (ch === 'pass') {
    H.api.log(c, 'sys', `【迷宮奇遇】你謹慎地略過了「${cur.title}」，繼續往迷宮深處前進。`);
    return null;
  }
  if (k === 'wounded') {
    if (ch === 'aid') {
      if ((c.potions || 0) < 3) return '身上的回復藥不足 3 瓶。';
      c.potions -= 3;
      c.curio.mem.saved = { at: Date.now(), f };
      H.api.log(c, 'loot', '【迷宮奇遇】你分出 3 瓶藥水並護送傷者回到樓梯口。對方記住了你的名字，約定回地面後必定登門致謝。');
      if (chr) chr.recordPersonal(c, 'curio_aid_' + f, `在 B${f} 分藥護送迷途傷者脫險。`, 'curio');
      return null;
    }
    c.stones = (c.stones || 0) + Math.round(valBase * .6); c.stoneN = (c.stoneN || 0) + 1;
    H.api.log(c, 'loot', `【迷宮奇遇】你標好安全退路，對方感激地塞給你一顆魔石（₣${fmt(valBase * .6)}）。`);
    return null;
  }
  if (k === 'sarcophagus') {
    if (rnd() < .62) {
      c.stones = (c.stones || 0) + valBase * 2; c.stoneN = (c.stoneN || 0) + 3;
      c.stonesBag.bless = (c.stonesBag.bless || 0) + 1; c.invVer++;
      H.api.log(c, 'loot', `【迷宮奇遇】石棺緩緩滑開！裡頭靜靜躺著古魔石（₣${fmt(valBase * 2)}）與祝福石 ×1！`);
      if (chr) chr.awardTrophy(c, 'curio_cup');
    } else {
      c.stones = (c.stones || 0) + Math.round(valBase * 2.5); c.stoneN = (c.stoneN || 0) + 4;
      c.stonesBag.reroll = (c.stonesBag.reroll || 0) + 2; c.invVer++;
      const p = H.api.stats(c), dmg = Math.round(p.maxhp * .12);
      c.hp = Math.max(1, c.hp - dmg);
      H.api.log(c, 'loot', `【迷宮奇遇】石棺裡竟彈出一隻黃金寶箱怪！你挨了 ${dmg} 傷反手劈開它，奪得大批魔石與賭石 ×2！`);
      if (chr) chr.recordPersonal(c, 'curio_mimic', `在 B${f} 劈開神代石棺裡的黃金寶箱怪。`, 'curio');
    }
    return null;
  }
  if (k === 'appraiser') {
    if (ch === 'gamble') {
      const stake = Math.floor((c.stones || 0) * .1);
      c.stones = Math.max(0, (c.stones || 0) - stake);
      if (rnd() < .55) {
        const sk = rnd() < .35 ? 'bless' : rnd() < .7 ? 'add' : 'tier';
        c.stonesBag[sk] = (c.stonesBag[sk] || 0) + 1; c.invVer++;
        H.api.log(c, 'loot', `【迷宮奇遇】鑑定商笑著遞出石匣（付魔石 ₣${fmt(stake)}），裡頭竟是一顆 ${I.STONES[sk].n}！`);
      } else {
        addBuff(c, 'intuition', '迷宮直覺', 1200, { dropK: .08 });
        H.api.log(c, 'loot', `【迷宮奇遇】鑑定商替你點了一盞引路燈（付魔石 ₣${fmt(stake)}）：獲得 20 分鐘「迷宮直覺」（掉寶 +8%）！`);
      }
      return null;
    }
    addBuff(c, 'scout_val', '商隊眼力', 900, { val: .05 });
    H.api.log(c, 'sys', '【迷宮奇遇】鑑定商指點了幾種值錢魔石的辨認訣竅：獲得 15 分鐘「商隊眼力」（魔石賣價 +5%）。');
    return null;
  }
  if (k === 'xenos_sig') {
    if ((c.potions || 0) < 1) return '身上沒有多餘的藥水可以留下。';
    c.potions -= 1;
    c.stonesBag.bless = (c.stonesBag.bless || 0) + 1; c.invVer++;
    H.api.log(c, 'loot', '【迷宮奇遇】石縫裡傳來輕聲道謝，一陣微風推回一顆祝福石與一片發著微光的潔白羽毛。');
    if (chr) chr.awardTrophy(c, 'xenos_plume');
    return null;
  }
  if (k === 'mural') {
    if (ch === 'study') {
      addBuff(c, 'mural_val', '古代銘文護佑', 1200, { val: .06 });
      H.api.log(c, 'loot', '【迷宮奇遇】古老刻文映入眼底：獲得 20 分鐘「古代銘文護佑」（魔石賣價 +6%）。');
    } else {
      c.stones = (c.stones || 0) + valBase; c.stoneN = (c.stoneN || 0) + 1;
      H.api.log(c, 'loot', '【迷宮奇遇】你將神代圖騰拓印收進懷裡，順手撿起壁縫間的一顆古魔石。');
      if (chr) chr.recordPersonal(c, 'curio_mural_' + f, `在 B${f} 拓印神代英雄壁畫帶回歐拉麗。`, 'curio');
    }
    return null;
  }
  if (k === 'campfire') {
    if (ch === 'rest') {
      const p = H.api.stats(c);
      c.hp = p.maxhp; if (c.arts) c.arts.mp = p.maxmp;
      H.api.log(c, 'loot', '【迷宮奇遇】你在餘燼旁短暫調息，體力與精神力全都回復圓滿。');
    } else {
      H.api.addPot(c, 2);
      c.stones = (c.stones || 0) + valBase; c.stoneN = (c.stoneN || 0) + 2;
      H.api.log(c, 'loot', '【迷宮奇遇】你替前人立好石標，從帆布袋裡收起尚可使用的回復藥 ×2 與殘存魔石。');
    }
    return null;
  }
  if (k === 'crystal_crack') {
    const sk = rnd() < .4 ? 'tier' : rnd() < .75 ? 'add' : 'bless';
    c.stonesBag[sk] = (c.stonesBag[sk] || 0) + 1; c.invVer++;
    if (rnd() < .25) {
      const p = H.api.stats(c), dmg = Math.round(p.maxhp * .08);
      c.hp = Math.max(1, c.hp - dmg);
      H.api.log(c, 'loot', `【迷宮奇遇】手背被晶刺劃破（−${dmg} HP），但成功從裂縫裡取出了一顆 ${I.STONES[sk].n}！`);
    } else {
      H.api.log(c, 'loot', `【迷宮奇遇】順利從魔晶岩縫裡採得一顆 ${I.STONES[sk].n}！`);
    }
    return null;
  }
  if (k === 'bell_echo') {
    const p = H.api.stats(c);
    if (c.arts) c.arts.mp = p.maxmp;
    addBuff(c, 'abyss_calm', '深淵靜心', 900, { stRes: .12 });
    H.api.log(c, 'loot', '【迷宮奇遇】遠古鐘聲洗去深淵雜念：精神力回滿，獲得 15 分鐘「深淵靜心」（狀態抗性 +12%）！');
    if (chr) chr.recordPersonal(c, 'curio_bell', `在 B${f} 傾聽白霧中的遠古鐘聲。`, 'curio');
    return null;
  }
  return null;
}

H.on('init', (c) => {
  c.curio = c.curio || { cd: GAP_S[0], mem: {} };
});

H.on('dungeonTick', (c) => {
  if (!c) return;
  c.curio = c.curio || { cd: GAP_S[0], mem: {} };
  if (c.curio.ask) {
    c.curio.ask.left -= 0.5;
    if (c.curio.ask.left <= 0) {
      const title = c.curio.ask.title;
      c.curio.ask = null;
      H.api.log(c, 'sys', `【迷宮奇遇】「${title}」隨腳步遠去，你未停下步伐繼續前進。`);
    }
    return;
  }
  if (!canTrigger(c)) return;
  c.curio.cd = (c.curio.cd || GAP_S[0]) - 0.5;
  if (c.curio.cd <= 0) {
    c.curio.cd = GAP_S[0] + Math.floor(rnd() * (GAP_S[1] - GAP_S[0]));
    trigger(c);
  }
});

// 伏筆回收：先前在迷宮救過的傷者，回到地面後前來致謝！
H.on('town', (c) => {
  if (!c || !c.curio) return;
  if (c.curio.ask) c.curio.ask = null;
  const saved = c.curio.mem && c.curio.mem.saved;
  if (saved && Date.now() - saved.at >= 10000) {
    delete c.curio.mem.saved;
    const bonus = Math.round(3000 + (saved.f || 5) * 400);
    c.money = (c.money || 0) + bonus;
    c.stonesBag = c.stonesBag || {};
    c.stonesBag.bless = (c.stonesBag.bless || 0) + 1;
    c.invVer = (c.invVer || 0) + 1;
    H.api.log(c, 'feat', `【奇遇後續】先前你在 B${saved.f} 護送脫險的冒險者託公會轉交一封謝信，附上了 ₣${fmt(bonus)} 與祝福石 ×1！`);
  }
});

H.on('stats', (c, r) => {
  const b = c && c.curioBuff;
  if (!b || !(b.until > Date.now()) || (c.lvGate && c.lvGate.fight)) return;
  for (const [k, v] of Object.entries(b.fx || {})) r[k] = (r[k] || 0) + v;
});

H.on('command', (c, m) => {
  if (m.a === 'curio_act') return resolve(c, String(m.ch || 'pass'));
  return undefined;
});

H.on('view', (c) => {
  const ask = c.curio && c.curio.ask ? { ...c.curio.ask, left: Math.max(0, Math.ceil(c.curio.ask.left)) } : null;
  const buff = c.curioBuff && c.curioBuff.until > Date.now() ? { n: c.curioBuff.n, left: Math.ceil((c.curioBuff.until - Date.now()) / 60000) } : null;
  return (ask || buff) ? { curio: { ask, buff } } : { curio: null };
});

module.exports = { CURIOS, trigger, resolve, canTrigger };
