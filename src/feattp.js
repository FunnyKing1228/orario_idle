// 殊勳銘刻：一次性額外流派點（最多 +5），偏後期故事成就；一般稱號仍不加點。
'use strict';
const H = require('./hooks');

const ORDER = ['golTop', 'b50', 'rival5', 'deepSolo', 'voidSolo'];
const FEATS = {
  golTop: { n: '嘆息大廳的破壁者', tip: '歌利亞討伐傷害貢獻最高', title: '嘆息大廳的破壁者' },
  b50: { n: '深層營地', tip: '第一次走到 B50', title: null },
  rival5: { n: '黑角認定', tip: '一對一贏黑角 5 次', title: null },
  deepSolo: { n: '深層的討伐者', tip: '單挑打倒任一深層樓層主', title: '深層的討伐者' },
  voidSolo: { n: '無圖地帶的見證人', tip: '單挑打倒深淵之瞳', title: '無圖地帶的見證人' },
};

const got = (c) => (c.featTpGot = c.featTpGot || {});
const featTpOf = (c) => Math.max(0, Math.min(ORDER.length, Number(c.tpFeat) || 0));

function grant(c, key) {
  const F = FEATS[key]; if (!c || !F || got(c)[key]) return false;
  got(c)[key] = 1;
  c.tpFeat = featTpOf(c) + 1;
  if (F.title) {
    const d = c.wd || (c.wd = {});
    d.featT = d.featT || [];
    if (!d.featT.includes(F.title)) { d.featT.push(F.title); d.ver = (d.ver || 0) + 1; }
  }
  const n = ORDER.filter((k) => got(c)[k]).length;
  const label = F.title || F.n;
  H.api.log(c, 'feat', `殊勳「${label}」——流派點數 +1（額外殊勳 ${n}/${ORDER.length}）。`);
  try { H.run('charDirty', c); } catch (e) { /* */ }
  return true;
}

// 單挑：這場 fight.who 只有你；沒有隊友傷害；當下沒有活著的組隊家人；不在遠征裡
function isSoloFight(c, fight) {
  if (!c || !fight) return false;
  const who = Object.keys(fight.who || {});
  if (who.length !== 1 || String(who[0]) !== String(c.id)) return false;
  if (Object.values(fight.dmg || {}).some((e) => e.ally && String(e.cid) === String(c.id))) return false;
  try { if (require('./party').alive(c).length) return false; } catch (e) { /* */ }
  try { if (c.wd && c.wd.pexp) return false; } catch (e) { /* */ }
  return true;
}

function onGoliathTop(c) { return grant(c, 'golTop'); }
function onB50(c) { return grant(c, 'b50'); }
function onRival5(c) { return grant(c, 'rival5'); }
function onDeepSolo(c, f) {
  const ok = grant(c, 'deepSolo');
  if (Number(f) === 60) grant(c, 'voidSolo');
  return ok;
}

// 舊檔可確認的兩條補發（歌利亞第一／單挑無法回溯）
function catchup(c) {
  if (!c) return;
  if (c.b50Arr) grant(c, 'b50');
  if (c.rival && (c.rival.w || 0) >= 5) grant(c, 'rival5');
}

function view(c) {
  catchup(c);
  const g = got(c);
  return {
    n: featTpOf(c),
    max: ORDER.length,
    list: ORDER.map((k) => ({ k, n: FEATS[k].n, tip: FEATS[k].tip, title: FEATS[k].title, got: !!g[k] })),
  };
}

H.on('view', (c) => ({ featTp: view(c) }));
H.on('town', (c) => { catchup(c); });
H.on('init', (c) => { c.featTpGot = c.featTpGot || {}; c.tpFeat = c.tpFeat || 0; });

module.exports = { ORDER, FEATS, grant, got, featTpOf, isSoloFight, onGoliathTop, onB50, onRival5, onDeepSolo, catchup, view };
