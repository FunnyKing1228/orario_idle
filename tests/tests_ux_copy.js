'use strict';
// 介面翻新（包 1 + 包 2）與文本去 AI 味（包 3）回歸測試
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const html = read('public/index.html');
const app = read('public/app.js');
const wui = read('public/world_ui.js');
const aui = read('public/arts_ui.js');
const pui = read('public/party_ui.js');
const css = read('public/style.css');
const wcss = read('public/world.css');

// 包 1：介面止痛包
t('回城一條龍快捷列存在', wui.includes('renderQuickStrip') && wui.includes('qstrip'));
t('底部戰鬥列 sticky', /\.actbar:not\(\.calm\)\s*\{[^}]*position:\s*sticky/.test(css));
t('全域頂部 nowEl 掛在 tabs 上方', wui.includes("const tabs = $('tabs'); if (tabs && tabs.parentNode) tabs.parentNode.insertBefore(nowEl, tabs)"));
t('名冊預設看認識的人並就地展開卡片', wui.includes("rosterF = 'known'") && wui.includes('npcCard(n, town, false, true)') && wcss.includes('.wncard.inline'));
t('名冊具備搜尋與眷族篩選及分頁', wui.includes('id="wRosterQ"') && wui.includes('id="wRosterFam"') && wui.includes('data-wrp='));
t('商店預設武器頁並含搜尋與可做篩選', app.includes("store('oi_sslot', 'weapon')") && app.includes('id="shopQ"') && app.includes('data-sready'));
t('工坊頂部強化石快買與分類篩選', app.includes('forge-top') && app.includes('data-fslot=') && app.includes('立刻補買'));
t('手冊拆雙頁且冒險者須知預設在前', app.includes("store('oi_booksub', 'rules')") && app.includes('id="bookQ"') && app.includes('data-bband='));
t('素材行情可直接賣出與一鍵賣漲價', wui.includes('data-sellmat=') && wui.includes('w_sellhi') && wui.includes('data-mkhave'));
t('路線分段涵蓋 B61-70', app.includes('沉鐘古城') && app.includes('墜星之淵'));
t('左欄隊伍卡移除重複自我血條且未解鎖技能可收合', !pui.includes('<div class="member me">') && app.includes('class="sk-locked"'));

// 包 2：介面大整理（6 主頁 + 全域搜尋 + 流派分支切換 + 魔劍保養）
t('頂部 6 主分頁群組完整', app.includes("gear: [['gear', '裝備'], ['forge', '工坊'], ['arts', '戰技與流派']]")
  && app.includes("shop: [['shop', '裝備訂做'], ['cshop', '街區店家'], ['bt', '二手攤'], ['mk', '寄賣所'], ['cmkt', '素材行情']]")
  && app.includes("world: [['world', '世界動態'], ['city', '城市導覽'], ['bond', '羈絆冊'], ['chron', '歐拉麗年代記'], ['mentor', '引路人契約']]")
  && app.includes("tactic: [['tactic', '戰鬥生存'], ['lootf', '掉落篩選'], ['book', '手冊圖鑑']]"));
t('HTML 含掉落篩選頁與快速跳轉按鈕及彈窗', html.includes('id="tab-lootf"') && html.includes('id="qjBtn"') && html.includes('id="qjModal"'));
t('全域快速跳轉支援 Ctrl+K 與規則／名冊搜尋', app.includes('openQJ') && app.includes('QJ_DESTS') && app.includes('QJ_RULES') && wui.includes('OI.goWorld'));
t('工坊內直接提供魔劍保養修復', app.includes('<b>魔劍保養</b>') && app.includes('data-act="mwfix"'));
t('戰技頁扁平化為單層四鈕且流派支援分支切換', aui.includes("const SUBS = [['gam', '出招'], ['art', '武技'], ['mag', '魔法'], ['sty', '流派']]") && aui.includes('branchSel'));
t('戰爭遊戲頁不再重複整塊大亂戰面板', !wui.includes('if (WH.melee && WH.melee.cur) h += meleeHtml'));

// 包 3：文本去 AI 味與寫作規範
const copyFiles = ['src/worlddata.js', 'src/world.js', 'src/market.js', 'src/partydata.js', 'src/arts.js', 'src/npcsig.js', 'src/named.js', 'src/alfia.js', 'src/lvgate.js', 'src/data.js', 'public/app.js'];
const banned = [
  ['擋剛開的小號', '工程師備註'],
  ['目前到此為止', '工程師備註'],
  [' thrash！', '未譯英文'],
  ['績效不錯', '現代職場詞'],
  ['加雞腿', '現代流行詞'],
  ['夜店方向', '現代詞'],
  ['抱履歷', '現代職場詞'],
  ['時薪談妥', '現代職場詞'],
  ['記得記加班', '現代職場詞'],
  ['特訓不算工時', '現代職場詞'],
  ['躺平在沙發', '現代網路詞'],
  ['看溫度計', '現代器具詞'],
  ['搭電梯', '現代詞'],
  ['静默殺意', '簡體字'],
  ['還在比划', '簡體字'],
  ['赫斯提亞', '神名錯譯'],
  ['米雅赫', '神名錯譯'],
  ['像在點頭', 'AI 擬人'],
  ['像有人點頭', 'AI 擬人'],
  ['連風都停了', '重複模板'],
  ['荒野的風忽然靜了', '重複模板'],
  ['公平對測', '開發者辯論口吻'],
  ['那不算公平', '開發者辯論口吻'],
];
for (const f of copyFiles) {
  const txt = read(f).split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  for (const [kw, why] of banned) {
    t(`${f} 無「${kw}」（${why}）`, !txt.includes(kw));
  }
}
t('已建立寫作規範文件與 Cursor 規則', fs.existsSync(path.join(ROOT, '.cursor/rules/writing-style.mdc')) && fs.existsSync(path.join(ROOT, 'docs/WRITING_GUIDE.md')));

console.log(`ux_copy: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
