// 歐拉麗・文字掛機版：讀存檔時的保險（角色、世界、寄賣所共用）
// 存檔一律「先把舊檔複製成 .bak，再寫 .tmp、改名」。讀的時候：
// 1. 主檔讀得到就用主檔；
// 2. 主檔壞了（寫到一半斷電、硬碟出錯）就用 .bak，壞掉的主檔改名成 .broken-時間 留著；
// 3. 兩個都壞：壞檔也改名留著、回 null（呼叫的人自己決定重新開始），
//    下次存檔時主檔已經不在，就不會把壞檔複製到 .bak、蓋掉最後一份好的備份。
'use strict';
const fs = require('fs');
function readJSON(file, label, check) {
  const tryRead = (f) => { if (!fs.existsSync(f)) return undefined; const v = JSON.parse(fs.readFileSync(f, 'utf8')); if (check) check(v); return v; };
  let err = null;
  try { const v = tryRead(file); if (v !== undefined) return v; } catch (e) { err = e; }
  if (!err && !fs.existsSync(file + '.bak')) return null; // 根本沒有存檔（第一次開）
  const shelve = () => { try { if (fs.existsSync(file)) fs.renameSync(file, `${file}.broken-${Date.now()}`); } catch (_) { /* 唯讀也沒關係 */ } };
  try {
    const v = tryRead(file + '.bak');
    if (v !== undefined) { if (err) { console.error(`${label} 讀不到（${err.message}），改用備份 .bak`); shelve(); } return v; }
  } catch (e2) { console.error(`${label} 和備份都讀不到`, (err || e2).message); shelve(); return null; }
  if (err) { console.error(`${label} 讀不到、也沒有備份`, err.message); shelve(); }
  return null;
}
module.exports = { readJSON };
