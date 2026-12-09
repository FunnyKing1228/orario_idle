'use strict';
// 樓層主全城 raid：階梯強度、紅霧、招喚設定
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_lords_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const H = require(ROOT + '/src/hooks'), D = require(ROOT + '/src/data'), PD = require(ROOT + '/src/partydata');
require(ROOT + '/src/raidboss'); // 註冊 mist dealK
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const A = PD.AMPHIS_RAID, U = PD.UDAEUS_RAID, B = PD.BALOR_RAID, G = PD.GOLIATH;
t('全城 raid 階梯：雙頭血量低於烏戴歐斯低於巴洛爾', A.hp < U.hp && U.hp < B.hp, [A.hp, U.hp, B.hp]);
t('全城 raid 攻擊也遞增', A.atk < U.atk && U.atk < B.atk, [A.atk, U.atk, B.atk]);
t('雙頭明顯強過歌利亞（約 ×3 血、攻擊更高）', A.hp >= G.hp * 2.5 && A.atk > G.atk, [A.hp, G.hp, A.atk, G.atk]);
t('烏戴歐斯約 ×6、巴洛爾約 ×12 歌利亞血量', U.hp >= G.hp * 5 && B.hp >= G.hp * 10, [U.hp, B.hp, G.hp]);
t('LORDS 標 shared', D.LORDS[27].shared && D.LORDS[37].shared && D.LORDS[49].shared);
t('雙頭有紅霧', A.mist < 1 && D.LORDS[27].mist === A.mist);
t('烏戴歐斯／巴洛爾有招喚', (U.summonMons || []).includes('spartoi') && (B.summonMons || []).includes('fomor'));
t('重生越深越久', A.respawnDays < U.respawnDays && U.respawnDays < B.respawnDays);
{ const m = { k: 'amphis', n: A.n, bf: 27, lord: 27, hp: A.hp, maxhp: A.hp };
  const k = H.mul('dealK', {}, m, { mag: 1 });
  t('紅霧削弱魔法', Math.abs(k - A.mist) < 1e-9, k);
}
t('歌利亞仍是全城共用規格', G.hp >= 100000, G.hp);
const app = require('fs').readFileSync(ROOT + '/public/app.js', 'utf8');
t('手冊寫全城共用戰', app.includes('全城共用戰') && app.includes('誰打倒都行'));
t('手冊仍有紅霧／斯巴達', app.includes('紅霧') && app.includes('斯巴達骷髏'));

console.log(`lords: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
