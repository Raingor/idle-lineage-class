/*
 * 46-pipi-hud.js — Pipi-like compact HUD shell for /play/ bridge mode only.
 * Adds navigation shortcuts, hotkey hints (F5–F12 / 1–3) wired to the existing
 * Classic tab buttons, a compact top-bar character name, and moves the existing
 * minimap to the top-right in portrait.  It never replaces data or functionality:
 * every control clicks the existing Classic button / panel.
 */
(function () {
  if (window.__PIPI_HUD_LOADED__) return;
  window.__PIPI_HUD_LOADED__ = true;

  var HOTKEY_LABELS = ['F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', '1', '2', '3', ''];
  var NAV_ITEMS = [
    { label: '角色', icon: 'assets/icons/items/%E5%9B%9E%E6%86%B6%E8%A0%9F%E7%87%AD.png', tab: 0 },
    { label: '背包', icon: 'assets/icons/items/%E7%B4%85%E8%89%B2%E8%97%A5%E6%B0%B4.png', tab: 5 },
    { label: '技能', icon: 'assets/icons/skills/%E5%85%89%E7%AE%AD.png', tab: 2 },
    { label: '社交', icon: 'assets/icons/skills/%E4%B8%96%E7%95%8C%E6%A8%B9%E7%9A%84%E5%91%BC%E5%96%9A.png', tab: 9 },
    { label: '更多', icon: 'assets/icons/items/%E9%8B%BC%E9%90%B5%E5%A1%8A.png', tab: 11 }
  ];
  var portraitMedia = typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 768px) and (orientation: portrait)')
    : null;

  function $(id) { return document.getElementById(id); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function tabButtons() { return qa('#col-right > .tab-bar > .btn'); }

  function clickTab(index) {
    var btn = tabButtons()[index];
    if (!btn || btn.disabled) return false;
    try { btn.click(); return true; } catch (e) { return false; }
  }

  function buildNav() {
    if ($('pipi-nav')) return;
    var host = $('game-screen');
    if (!host) return;
    var nav = document.createElement('nav');
    nav.id = 'pipi-nav';
    nav.setAttribute('aria-label', '主要導覽');
    NAV_ITEMS.forEach(function (item, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pipi-nav-btn';
      b.setAttribute('data-tab-index', String(item.tab));
      b.title = item.label;
      var img = document.createElement('img');
      img.src = item.icon;
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      img.draggable = false;
      var span = document.createElement('span');
      span.textContent = item.label;
      b.appendChild(img);
      b.appendChild(span);
      b.addEventListener('click', function () { clickTab(item.tab); });
      nav.appendChild(b);
    });
    host.appendChild(nav);
  }

  function decorateTabs() {
    var btns = tabButtons();
    btns.forEach(function (b, i) {
      b.classList.add('pipi-tab');
      var key = HOTKEY_LABELS[i];
      if (!key || b.querySelector('.pipi-hotkey')) return;
      var tag = document.createElement('span');
      tag.className = 'pipi-hotkey';
      tag.setAttribute('aria-hidden', 'true');
      tag.textContent = key;
      b.appendChild(tag);
      b.title = (b.title ? b.title + ' · ' : '') + '快捷鍵 ' + key;
    });
  }

  function ensureChatChrome() {
    var row = $('world-input-row');
    var input = $('world-input');
    var send = $('world-send');
    if (row && input && !$('pipi-chat-prefix')) {
      var prefix = document.createElement('span');
      prefix.id = 'pipi-chat-prefix';
      prefix.className = 'pipi-chat-prefix';
      prefix.textContent = '世界';
      prefix.title = '世界頻道';
      row.insertBefore(prefix, input);
    }
    if (send && (send.textContent || '').trim() === '發問') send.textContent = '送出';
    if (input && /^向世界頻道發問/.test(input.getAttribute('placeholder') || '')) {
      input.setAttribute('placeholder', '輸入聊天…（世界頻道）');
    }
  }

  function ensureVitalsName() {
    var mv = $('mobile-vitals');
    if (!mv || $('pipi-mv-name-txt')) return;
    var name = document.createElement('div');
    name.className = 'pipi-mv-name';
    name.title = '查看角色能力';
    var tri = document.createElement('span');
    tri.className = 'pipi-mv-tri';
    tri.setAttribute('aria-hidden', 'true');
    var txt = document.createElement('span');
    txt.id = 'pipi-mv-name-txt';
    txt.textContent = '—';
    name.appendChild(tri);
    name.appendChild(txt);
    mv.insertBefore(name, mv.firstChild);
    name.addEventListener('click', function () { clickTab(0); });
  }

  function wireCharacterInfo() {
    var wrap = $('wb-status-portrait-wrap');
    if (wrap && !wrap.dataset.pipiCharBound) {
      wrap.dataset.pipiCharBound = '1';
      wrap.title = '查看角色能力';
      wrap.addEventListener('click', function () { clickTab(0); });
    }
    var nameEl = document.querySelector('#wb-status-top .wbs-name');
    if (nameEl && !nameEl.dataset.pipiCharBound) {
      nameEl.dataset.pipiCharBound = '1';
      nameEl.title = '查看角色能力';
      nameEl.addEventListener('click', function () { clickTab(0); });
    }
  }

  // Portrait: the minimap becomes a top-right card beside the location chip (Pipi portrait layout).
  // Other viewports keep it in #log-row between chat and the right key column.
  function syncMinimapHost() {
    var mini = $('wb-minimap-panel');
    if (!mini) return;
    var wantPortrait = !!(portraitMedia && portraitMedia.matches);
    var host = wantPortrait ? $('map-view-panel') : $('log-row');
    if (!host || mini.parentNode === host) return;
    host.appendChild(mini);
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }

  function syncState() {
    try {
      var cls = $('st-class');
      var nameTxt = $('pipi-mv-name-txt');
      if (nameTxt) {
        var name = cls ? (cls.textContent || '').trim() : '';
        if (nameTxt.textContent !== (name || '—')) nameTxt.textContent = name || '—';
        var mv = $('mobile-vitals');
        if (mv) {
          var lv = $('st-lv'), cn = $('st-classname');
          mv.title = (lv ? 'Lv.' + (lv.textContent || '').trim() + ' ' : '') +
            (cn ? (cn.textContent || '').trim() + ' ' : '') + name;
        }
      }
      var panel = $('tab-content-panel');
      var open = !!(panel && !panel.classList.contains('hidden'));
      var active = document.querySelector('#col-right > .tab-bar > .btn.active');
      var idx = tabButtons().indexOf(active);
      qa('#pipi-nav .pipi-nav-btn').forEach(function (b) {
        var tab = Number(b.getAttribute('data-tab-index'));
        b.classList.toggle('active', open && tab === idx);
      });
    } catch (e) {}
  }

  var booted = false;
  function ensureBuilt() {
    if (!document.body || !document.body.classList.contains('wb-mode')) return false;
    if (!$('wb-world')) return false;
    var first = !document.body.classList.contains('pipi-hud');
    document.body.classList.add('pipi-hud');
    decorateTabs();
    buildNav();
    ensureChatChrome();
    ensureVitalsName();
    wireCharacterInfo();
    syncMinimapHost();
    if (first || !booted) {
      booted = true;
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }
    return true;
  }

  function tick() {
    if (ensureBuilt()) syncState();
  }

  function bindHotkeys() {
    if (window.__PIPI_HUD_KEYS__) return;
    window.__PIPI_HUD_KEYS__ = true;
    document.addEventListener('keydown', function (e) {
      try {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        var w = window.__whaleMode;
        if (!w || !w.inWorld) return;
        var gs = $('game-screen');
        if (!gs || gs.classList.contains('hidden')) return;
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        var map = { F5: 0, F6: 1, F7: 2, F8: 3, F9: 4, F10: 5, F11: 6, F12: 7, '1': 8, '2': 9, '3': 10 };
        if (!Object.prototype.hasOwnProperty.call(map, e.key)) return;
        if (clickTab(map[e.key])) e.preventDefault();
      } catch (err) {}
    }, true);
  }

  bindHotkeys();
  if (portraitMedia && portraitMedia.addEventListener) portraitMedia.addEventListener('change', syncMinimapHost);

  function start() {
    tick();
    setInterval(tick, 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
