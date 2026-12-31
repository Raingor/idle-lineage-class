/* ============================================================================
 * CLS3 whale-bridge UI guard（js/49-wb-ui-guard.js；卡片 c_xkcnq8「鼠标设置」）
 * 只在 whale-bridge 模式「已進入遊戲世界介面」時生效（window.__whaleMode.inWorld
 * && window.__whaleMode.active）；/classic/ 單機與 whale 登入/註冊/選角頁不生效。
 *
 *  1) 自訂游標：html.wb-cursor-guard（css/wb-cursor.css 套用原創金銅箭頭 / 金甲護手）。
 *  2) 右鍵：攔截 contextmenu（對應卡片「鼠标禁止邮件」＝禁止右鍵選單的判讀）。
 *  3) 除錯捷徑：F12、Ctrl/Cmd+Shift+I/J/C/K/M、Cmd+Alt+I/J/C、Ctrl/Cmd+U、
 *     Ctrl/Cmd+S、Shift+F10 等 keydown 攔截。純前端限制：瀏覽器選單、OS 層
 *     快捷鍵、已開啟的 DevTools 無法阻止（於驗收報告註明）。
 *     F12 與 Ctrl/Cmd+S 只 preventDefault 不停止傳遞，保留遊戲既有 F12 技能頁籤
 *     與 Ctrl+S 快捷（js/46-pipi-hud.js、js/11-world-map.js）。
 * 由 index.html 在 js/46-pipi-hud.js 之後載入（capture 監聽順序在 HUD 之後，
 * 不影響 HUD 的 defaultPrevented 判斷）。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__WB_UI_GUARD_LOADED__) return;
  window.__WB_UI_GUARD_LOADED__ = true;

  var CURSOR_CLASS = 'wb-cursor-guard';
  var stats = {
    cursorOn: false,
    contextBlocked: 0,
    keysBlocked: 0,
    lastKey: '',
    blockedKeys: []
  };

  function isActive() {
    try {
      var w = window.__whaleMode;
      return !!(w && w.active === true && w.inWorld === true);
    } catch (e) { return false; }
  }

  var lastOn = null;
  function syncCursor() {
    var on = isActive();
    if (on === lastOn) return;
    lastOn = on;
    var el = document.documentElement;
    if (el) el.classList.toggle(CURSOR_CLASS, on);
    stats.cursorOn = on;
  }
  syncCursor();
  setInterval(syncCursor, 250);
  document.addEventListener('visibilitychange', syncCursor);

  // 回傳 { id, hard }：hard=true 時 preventDefault + stopImmediatePropagation；
  // hard=false 時只 preventDefault，讓遊戲自己的快捷處理仍可收到事件。
  function shortcutOf(e) {
    var k = e.key || '';
    var kl = k.length === 1 ? k.toLowerCase() : k;
    if (k === 'F12' || e.code === 'F12' || e.keyCode === 123) return { id: 'F12', hard: false };
    if (e.shiftKey && k === 'F10') return { id: 'Shift+F10', hard: true };
    var mod = e.ctrlKey || e.metaKey;
    if (!mod) return null;
    var label = (e.metaKey ? 'Meta' : 'Ctrl') + (e.altKey ? '+Alt' : '') + (e.shiftKey ? '+Shift' : '') + '+' + kl.toUpperCase();
    // DevTools 開啟 / 檢視元素 / 控制台 / 裝置模式
    if (e.shiftKey && !e.altKey && /^[ijckm]$/.test(kl)) return { id: label, hard: true };
    if (e.metaKey && e.altKey && !e.shiftKey && /^[ijcm]$/.test(kl)) return { id: label, hard: true };
    if (e.metaKey && e.shiftKey && !e.altKey && /^[ijck]$/.test(kl)) return { id: label, hard: true };
    // 檢視原始碼（Ctrl+U / Cmd+U / Cmd+Alt+U）
    if (!e.shiftKey && !e.altKey && kl === 'u') return { id: label, hard: true };
    if (e.metaKey && e.altKey && !e.shiftKey && kl === 'u') return { id: label, hard: true };
    // 儲存頁面（Ctrl+S / Cmd+S）；保留遊戲 Ctrl+S 技能頁籤快捷
    if (!e.shiftKey && !e.altKey && kl === 's') return { id: label, hard: false };
    return null;
  }

  function onKeyDown(e) {
    if (!isActive()) return;
    var s = shortcutOf(e);
    if (!s) return;
    stats.keysBlocked++;
    stats.lastKey = s.id;
    stats.blockedKeys.push(s.id);
    if (stats.blockedKeys.length > 30) stats.blockedKeys.shift();
    e.preventDefault();
    if (s.hard) {
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }

  function onContextMenu(e) {
    if (!isActive()) return;
    stats.contextBlocked++;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  // 監聽 iframe 內文件；在 /play/ 中亦監聽同源父頁（焦點落在宿主頁時同樣攔截）。
  var docs = [document];
  try {
    if (window.parent && window.parent !== window && window.parent.document && window.parent.document !== document) {
      docs.push(window.parent.document);
    }
  } catch (e) { /* cross-origin：只監聽本文件 */ }
  for (var i = 0; i < docs.length; i++) {
    try {
      docs[i].addEventListener('keydown', onKeyDown, true);
      docs[i].addEventListener('contextmenu', onContextMenu, true);
    } catch (e) {}
  }

  window.WB_UI_GUARD = {
    isActive: isActive,
    stats: stats,
    cursorClass: CURSOR_CLASS,
    syncCursor: syncCursor,
    _shortcutOf: shortcutOf
  };
})();
