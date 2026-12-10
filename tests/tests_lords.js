'use strict';
// 樓層主全城 raid：跟同層小怪曲線走、連擊／hitCap、紅霧、招喚
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_lords_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const H = require(ROOT + '/src/hooks'), D = require(ROOT + '/src/data'), PD = require(ROOT + '/src/partydata');
require(ROOT + '/src/raidboss'); // 註冊 mist dealK
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const A = PD.AMPHIS_RAID, U = PD.UDAEUS_RAID, B = PD.BALOR_RAID, V = PD.VOIDGAZE_RAID, G = PD.GOLIATH;
t('全城 raid 階梯：雙頭血量低於烏戴歐斯低於巴洛爾低於深淵', A.hp < U.hp && U.hp < B.hp && B.hp < V.hp, [A.hp, U.hp, B.hp, V.hp]);
t('全城 raid 攻擊也遞增', A.atk < U.atk && U.atk < B.atk && B.atk < V.atk, [A.atk, U.atk, B.atk, V.atk]);
t('雙頭明顯強過歌利亞', A.hp > G.hp && A.atk > G.atk, [A.hp, G.hp, A.atk, G.atk]);
t('LORDS 標 shared', D.LORDS[27].shared && D.LORDS[37].shared && D.LORDS[49].shared && D.LORDS[60].shared);
t('雙頭有紅霧', A.mist < 1 && D.LORDS[27].mist === A.mist);
t('烏戴歐斯／巴洛爾有招喚', (U.summonMons || []).includes('spartoi') && (B.summonMons || []).includes('fomor'));
t('重生越深越久', A.respawnDays < U.respawnDays && U.respawnDays < B.respawnDays && B.respawnDays < V.respawnDays);
{ const m = { k: 'amphis', n: A.n, bf: 27, lord: 27, hp: A.hp, maxhp: A.hp };
  const k = H.mul('dealK', {}, m, { mag: 1 });
  t('紅霧削弱魔法', Math.abs(k - A.mist) < 1e-9, k);
}
// 曲線：攻／血都壓過同層小怪；hitCap 跟黑角同套；連擊段數不輸精英
for (const [f, L] of [[17, G], [27, A], [37, U], [49, B], [60, V]]) {
  const tr = D.trashTarget(f), st = D.lordStats(f);
  t(`B${f} 樓層主血量 ≫ 同層小怪`, L.hp >= tr.hp * 35 && L.hp === st.hp, [L.hp, tr.hp, st.hp]);
  t(`B${f} 樓層主攻擊 ≥ 約 3× 同層小怪`, L.atk >= tr.atk * 3 && Math.abs(L.atk - st.atk) < .2, [L.atk, tr.atk, st.atk]);
  t(`B${f} 有 hitCap`, L.hitCap === .12, L.hitCap);
  const segs = D.monHitSegs({ ext: 1, boss: 1, spd: 60 }, f);
  t(`B${f} 樓層主連擊段數`, f >= 40 ? segs === 4 : f >= 27 ? segs === 3 : segs === 2, segs);
}
t('歌利亞也走曲線', G.hp === D.lordStats(17).hp && G.atk === D.lordStats(17).atk);
const app = require('fs').readFileSync(ROOT + '/public/app.js', 'utf8');
t('手冊寫全城共用戰', app.includes('全城共用戰') && app.includes('誰打倒都行'));
t('手冊仍有紅霧／斯巴達', app.includes('紅霧') && app.includes('斯巴達骷髏'));
t('手冊寫樓層主連擊磨硬殼', app.includes('連擊') && /樓層主/.test(app) && !app.includes('樓層主除外'));

console.log(`lords: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
