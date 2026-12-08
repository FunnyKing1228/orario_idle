// 介面爬查（UI_GUIDE 檢查清單的自動版）——貼進瀏覽器 console 或 javascript_tool 跑，不是 node 測試。
// 用法：在 8755（tests/mkboot，先備份）開頁面，視窗設 375×812（手機）或 1024×768，然後：
//   1. 貼上這整段 → 回傳 'go'
//   2. 每隔幾十秒看 window.__r（跑完才有）；進度在 window.__p
// 會走：每個主分頁 → 每個子分頁（SUB 兩層）→ 每個篩選鍵（FIL）。只點「切換畫面」的鍵，不點會花錢或改存檔的按鈕
// （捐獻 data-wk、組隊選人 data-pk 刻意排除）。confirm() 一律回 false。
// 回報四類：ow＝橫向捲軸、small＝可點的東西 <30px（只在 <600px 有意義）、font＝<11px 的字（★ 等 <i> 裝飾除外）、
// noTitle＝停用的按鈕沒有 title 說原因。新增切換鍵時，記得加進 SUB 或 FIL。
(async () => {
  window.confirm = () => false; window.__r = null; window.__p = '';
  const F = { ow: {}, small: {}, font: {}, noTitle: {} }; let n = 0;
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  const chk = (name) => {
    n++; window.__p = name + ' ' + n;
    if (document.documentElement.scrollWidth > innerWidth + 1) F.ow[name] = [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && e.getBoundingClientRect().width < innerWidth).slice(-2).map((e) => e.tagName + '.' + e.className + '|R' + Math.round(e.getBoundingClientRect().right));
    for (const e of document.querySelectorAll('main button, main select, main input, main summary, main [data-tabgo]')) {
      if (!e.offsetParent || ['checkbox', 'radio', 'range', 'hidden'].includes(e.type)) continue;
      const h = e.getBoundingClientRect().height;
      if (innerWidth < 600 && h > 0 && h < 30) { const k = e.tagName + '.' + e.className + '|' + Math.round(h); F.small[k] = F.small[k] || name + ' «' + (e.textContent || e.value || '').trim().slice(0, 10) + '»'; }
      if (e.disabled && !(e.title || '').trim() && !(e.closest('[title]') || {}).title) { const k = (e.outerHTML.match(/data-[\w-]+/) || [''])[0] + '|' + (e.textContent || e.value || '').trim().slice(0, 12); F.noTitle[k] = F.noTitle[k] || name + ' «' + e.parentElement.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) + '»'; }
    }
    for (const e of document.querySelectorAll('main *')) {
      if (!e.offsetParent || e.tagName === 'I' || !e.firstChild) continue;
      if (![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())) continue;
      const fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < 11) { const k = e.tagName + '.' + e.className + '|' + fs; F.font[k] = F.font[k] || name + ' «' + e.textContent.trim().slice(0, 10) + '»'; }
    }
  };
  const vis = (a) => [...document.querySelectorAll('main [' + a + ']')].filter((x) => x.offsetParent && !x.disabled).map((x) => x.getAttribute(a));
  const SUB = ['data-ssub', 'data-subtab', 'data-wsub', 'data-fsub', 'data-axtop', 'data-axsub'];
  const FIL = ['data-axsty', 'data-cq', 'data-islot', 'data-mkk', 'data-mks', 'data-mksk', 'data-sform', 'data-sslot', 'data-wrf', 'data-cmpoff', 'data-nf'];
  const click = (a, v) => { const e = [...document.querySelectorAll('main [' + a + ']')].find((x) => x.getAttribute(a) === v && x.offsetParent); if (e) { e.click(); return true; } return false; };
  const filters = async (name) => { for (const a of FIL) for (const v of [...new Set(vis(a))]) if (click(a, v)) { await W(350); chk(name + '>' + a.slice(5) + '=' + v); } };
  const subs = async (name, depth) => {
    chk(name); await filters(name); if (depth > 1) return;
    for (const a of SUB) for (const v of [...new Set(vis(a))]) if (click(a, v)) { await W(450); await subs(name + '>' + a.slice(5) + '=' + v, depth + 1); }
  };
  for (const b of [...document.querySelectorAll('nav button')]) { b.click(); await W(600); await subs(b.dataset.tab || b.textContent, 0); }
  window.__r = JSON.stringify({ n, F });
})();
'go';
