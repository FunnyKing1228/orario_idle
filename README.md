# 歐拉麗・文字掛機版（fun 分支）

在瀏覽器裡玩的文字掛機 RPG：一個人或和朋友一起下地下城、加入眷族、在活的歐拉麗裡長大。

## 開始

```bash
npm install
node server.js          # 預設 http://127.0.0.1:8742 ，存檔在 saves/
node server.js 8755     # 換埠；DATA_DIR=… 可以指定存檔資料夾
```

## 資料夾

| 位置 | 內容 |
|---|---|
| `server.js` | 伺服器：HTTP＋WebSocket、存檔、把各系統接起來 |
| `sim.js` | 成長模擬器（`node sim.js --hours 8 --runs 3`，看前中期成長的紅線） |
| `src/` | 遊戲本體（純邏輯，伺服器和模擬器共用） |
| `public/` | 前端畫面（`app.js` 主畫面與手冊、`world_ui.js` 世界頁、`party_ui.js` 組隊與樓層主） |
| `tests/` | 自動測試：`node tests/run.js` 跑全部 `tests_*.js` |
| `tools/` | 量測小工具 |
| `docs/` | 設計文件、審查紀錄、介面規範 |
| `DEEP_PLAN.md` | 開發階段與進度 |
| `NIGHT_LOG.md` | 每一輪的工作紀錄 |

### `src/` 裡的模組

- **核心**：`engine.js` 戰鬥引擎、`data.js` 樓層／怪物／武器資料、`items.js` 裝備、`hooks.js` 系統之間的鉤子、`safeio.js` 存檔保險、`travel.js` 樓層移動
- **成長與戰鬥**：`fun.js` 偉業・升級・技能、`arts.js`／`artsdata.js`／`artsmore.js` 流派與武技、`branches.js`／`branchdata.js`／`branchcombos.js` 流派分支、`priest.js` 祈禱師、`instant.js` 瞬發、`daggerinstinct.js`／`weaponinstinct.js`／`spellinstinct.js` 自動選招、`race.js` 種族、`quest.js` 公會任務與天賦
- **世界**：`world.js`／`worlddata.js` 活的歐拉麗（眾神、眷族、NPC、新聞、懸賞）、`command.js` 指揮、`named.js` 特別種、`rival.js` 黑角、`school.js` 學區、`academy.js` 學術交流祭、`melee.js` 大亂戰
- **組隊與樓層主**：`party.js`／`partydata.js` 組隊、`coop.js` 真人組隊、`squad.js`／`expsquad.js` 團隊戰與遠征小隊、`cmdexp.js` 交給指揮官、`boss.js` 歌利亞、`raidboss.js` 深層樓層主
- **經濟**：`market.js` 寄賣所、`boutique.js` 二手攤、`smith.js` 鍛冶與調合、`msword.js`／`mwep.js` 魔劍、`wforms.js` 武器的型、`dropnames.js` 掉落名稱、`accfx.js` 飾品效果
