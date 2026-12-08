// 歐拉麗・文字掛機版（fun 分支）：樓層之間的移動（像電梯一樣一層一層經過，路上偶爾有小事）
// 引擎每經過一層呼叫 H.run('tripFloor', c, f, dir)（dir：+1 往下、-1 往上）。
// 事件都是小東西（一點法利、素材、藥水、省一點路），不碰能力成長。
'use strict';
const H = require('./hooks');
const D = require('./data');

const EV_P = .2; // 每經過一層有事的機率
const FLAVOR = {
  1: ['牆上的磷光石把通道照得發白。', '幾個新人冒險者在練習揮劍。'],
  5: ['空氣開始變得潮濕。', '遠處傳來殺手蟻的喀喀聲。'],
  10: ['霧氣從腳邊漫上來。', '樹根把通道撐得歪七扭八。'],
  13: ['岩壁的顏色變深了，這裡是中層。', '地面殘留著巨大的爪痕。'],
  18: ['頭頂的水晶發出柔和的光——安全樓層到了。'],
  37: ['白色的石柱一排排立著——白宮。', '腳下的石板涼得像骨頭。'],
  49: ['荒野的風從裂縫灌進來。', '遠處，一座山的正中間睜著一隻眼睛……不，那是回憶。'],
  50: ['帳篷的燈火在黑暗裡搖晃——深層營地。', '空氣終於靜了一點，遠征隊留下的痕跡還在。'],
};
const flavor = (f) => { let k = 1; for (const x of Object.keys(FLAVOR).map(Number)) if (f >= x) k = x; const L = FLAVOR[k]; return L[Math.floor(H.api.rnd() * L.length)]; };
const fmt = (n) => Math.round(n).toLocaleString('en-US');

const EVENTS = [
  { k: 'cache', w: 24, run(c, f) { const v = Math.round(f * 12 * D.floorK(f) * (1 + H.api.rnd())); c.money += v; return `在樓梯轉角撿到一個掉落的錢袋：₣${fmt(v)}。`; } },
  { k: 'mat', w: 22, run(c, f) {
    const ks = [...new Set((D.FLOORS[f].areas || []).flatMap((a) => a.mons || []))];
    const L = ks.flatMap((k) => D.DROPS[k] || []); if (!L.length) return null;
    const pick = L[Math.floor(H.api.rnd() * L.length)];
    c.bag[pick[0]] = (c.bag[pick[0]] || 0) + 1; return `路邊有別人沒撿走的「${pick[0]}」，收進背包。`;
  } },
  { k: 'potion', w: 14, run(c) { c.potions += 1; return '一位下樓的冒險者丟給你一瓶回復藥水：「路上小心啊。」'; } },
  { k: 'short', w: 16, ok: (c) => !c.coop, run(c) { if (!c.trip) return null; const s = Math.min(c.trip.left - 1, 6); if (s < 2) return null; c.trip.left -= s; return `發現了前人留下的捷徑記號，少走了 ${Math.round(s)} 秒。`; } },
  { k: 'trap', w: 10, run(c) { const p = H.api.stats(c); const d = Math.max(1, Math.round(p.maxhp * .06)); c.hp = Math.max(1, c.hp - d); return `踩到鬆動的石板，滑了一跤（−${d} HP）。`; } },
  { k: 'npc', w: 14, run(c) {
    let n = null; try { const W = require('./world').W; const L = (W && W.npcs || []).filter((x) => x.st === 'dun' || x.st === 'town'); n = L[Math.floor(H.api.rnd() * L.length)]; } catch (_) { /* */ }
    return n ? `跟 ${n.n} 的小隊擦身而過，對方點了點頭。` : '跟一支往下走的小隊擦身而過，互相點了點頭。';
  } },
];

H.on('tripFloor', (c, f, dir) => {
  const fl = D.FLOORS[f]; if (!fl) return;
  const T = c.trip;
  if (H.api.rnd() < EV_P) {
    const ok = EVENTS.filter((e) => !e.ok || e.ok(c));
    let r = H.api.rnd() * ok.reduce((s, e) => s + e.w, 0), e = ok[0];
    for (const x of ok) { r -= x.w; if (r <= 0) { e = x; break; } }
    const s = e.run(c, f);
    if (s) { H.api.log(c, e.k === 'trap' ? 'enemy trip' : 'loot trip', `${dir > 0 ? '↓' : '↑'} B${f}・${fl.n}：${s}`); if (T) T.ev = s; return; }
  }
  H.api.log(c, 'sys trip', `${dir > 0 ? '↓' : '↑'} B${f}・${fl.n}　${flavor(f)}`);
  if (T) T.ev = '';
});

module.exports = { EVENTS, EV_P };
