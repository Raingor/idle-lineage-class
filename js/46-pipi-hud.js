/*
 * 46-pipi-hud.js — Pipi-style bottom HUD for /play/ bridge mode.
 *
 * Target layout (desktop, matching the Pipi reference screenshot):
 *   [ left: dark panel + gold name / HP / MP strip ] [ chat: 全部/一般/隊伍/血盟/世界/掉落/戰鬥/系統 + input ]
 *   [ minimap with + / - ] [ right: 更換目標 狩獵戰績 回村 PVP 掛機設定 / status row / F5–F12 + 1 2 3 / 5-icon nav ]
 *
 * This module NEVER fakes data or invents RPCs. Every control is wired to an existing
 * Classic button / Whale bridge function, or disabled with a "尚無此功能（未接後端）" tooltip:
 *   · F5–F12 / 1 / 2 / 3  -> real .tab-bar buttons (switchTab, js/38+41+44)
 *   · 角色/背包/技能/社交/更多 -> same real tab buttons (indices 0/5/2/9/11)
 *   · PVP                 -> 社交/PVP tab (existing js/44 panel)
 *   · 掛機設定            -> 設定分頁 (existing #wb-btn-autohunt + auto-hunt settings)
 *   · 開始/停止掛機        -> existing #wb-right-autohunt (toggleAutoHunt in js/38)
 *   · 更換目標            -> dispatches a real click on a visible monster token so js/38 onWorldClick → selectTarget runs
 *   · 狩獵戰績            -> popup over real WB.autoHunt counters (hits/kills/startedAt)
 *   · 回村                -> disabled (bridge returnToTown only logs 未開放)
 *   · 聊天送出            -> existing worldChannelAsk() (Whale rpc chat chatType 0)
 *   · 戰鬥/系統/世界       -> existing switchLogTab(); 全部 = merged mirror of the three real logs; 掉落 = 系統日誌（拾取訊息）
 *   · 一般/隊伍/血盟       -> disabled (no backend channel)
 *   · 聊天 ＋/－           -> scroll the active real log / mirror
 *   · 角色名 / ▲          -> expand real status values (avatar/AC/MR/體力/飽食/善惡/負重/EXP/金幣)
 */
(function () {
  if (window.__PIPI_HUD_LOADED__) return;
  window.__PIPI_HUD_LOADED__ = true;

  var HOTKEY_LABELS = ['F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', '1', '2', '3', ''];
  var TAB_LABELS = ['能力', '裝備', '技能', '武器', '防具', '道具', '統計/存檔', '收藏', '自動販賣', '社交', '血盟', '設定'];

  var NAV_ITEMS = [
    {
      label: '角色', tab: 0, key: 'nav-char', color: 'blue',
      title: '角色能力（F5）',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.6" fill="currentColor"/><path d="M4.8 20.2c.7-4.4 3.5-6.7 7.2-6.7s6.5 2.3 7.2 6.7z" fill="currentColor"/></svg>'
    },
    {
      label: '背包', tab: 5, key: 'nav-bag', color: 'red',
      title: '背包／道具（F10）',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 9V7.2a4 4 0 0 1 8 0V9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="4.6" y="8.6" width="14.8" height="11.4" rx="2.6" fill="currentColor"/><rect x="9" y="12.2" width="6" height="2.2" rx="1.1" fill="rgba(0,0,0,.55)"/></svg>'
    },
    {
      label: '技能', tab: 2, key: 'nav-skill', color: 'gold',
      title: '技能（F7）',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.8 6.2c2.7-1.3 5.6-1.3 8.2 0 2.6-1.3 5.5-1.3 8.2 0v12c-2.7-1.3-5.6-1.3-8.2 0-2.6-1.3-5.5-1.3-8.2 0z" fill="currentColor"/><path d="M12 6.4v11.6" stroke="rgba(0,0,0,.5)" stroke-width="1.4"/><path d="M12 2.2l.9 1.9 1.9.9-1.9.9-.9 1.9-.9-1.9-1.9-.9 1.9-.9z" fill="#ffe9a8"/></svg>'
    },
    {
      label: '社交', tab: 9, key: 'nav-social', color: 'green',
      title: '社交／PVP（2）',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8.4" r="3.1" fill="currentColor"/><circle cx="5.4" cy="10.4" r="2.1" fill="currentColor" opacity=".8"/><circle cx="18.6" cy="10.4" r="2.1" fill="currentColor" opacity=".8"/><path d="M7 19.6c.5-3.4 2.4-5.1 5-5.1s4.5 1.7 5 5.1z" fill="currentColor"/><path d="M1.8 19.6c.3-2.3 1.6-3.6 3.5-3.6.7 0 1.3.2 1.8.5-.9 1-1.4 2.1-1.6 3.1zM22.2 19.6c-.3-2.3-1.6-3.6-3.5-3.6-.7 0-1.3.2-1.8.5.9 1 1.4 2.1 1.6 3.1z" fill="currentColor" opacity=".8"/></svg>'
    },
    {
      label: '更多', tab: 11, key: 'nav-more', color: 'purple',
      title: '更多／設定（掛機設定、登出）',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.6l2.2 6.2 6.2 2.2-6.2 2.2-2.2 6.2-2.2-6.2-6.2-2.2 6.2-2.2z" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="#2a1b0b"/></svg>'
    }
  ];

  // 聊天分頁：真實對應 / 誠實停用（不偽造隊伍、血盟、一般頻道後端）
  var CHAT_TABS = [
    { id: 'all', label: '全部', tip: '合併顯示戰鬥、系統與世界日誌' },
    { id: 'general', label: '一般', disabled: true, tip: '尚無此功能（未接後端）：一般頻道未接；目前僅支援世界頻道送出（Whale chatType 0）' },
    { id: 'party', label: '隊伍', disabled: true, tip: '尚無此功能（未接後端）：Whale 尚未提供隊伍聊天' },
    { id: 'clan', label: '血盟', disabled: true, tip: '尚無此功能（未接後端）：Whale 尚未提供血盟聊天' },
    { id: 'world', label: '世界', tip: '世界頻道日誌（NPC 對話與世界訊息）' },
    { id: 'drop', label: '掉落', tip: '掉落／拾取訊息目前記錄於系統日誌' },
    { id: 'combat', label: '戰鬥', tip: '戰鬥日誌（含血量／狀態／敵人等篩選）' },
    { id: 'sys', label: '系統', tip: '系統日誌（登入、移動、NPC、拾取等）' }
  ];

  var chatState = { tab: 'all', collapsed: false };

  function $(id) { return document.getElementById(id); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function wbMode() { return window.__whaleMode || null; }
  function notify(msg) {
    try { if (typeof logSys === 'function') logSys('<span>' + msg + '</span>'); } catch (e) {}
  }

  function tabButtons() { return qa('#col-right > .tab-bar > .btn'); }

  function clickTab(index) {
    var btn = tabButtons()[index];
    if (!btn || btn.disabled) return false;
    try { btn.click(); return true; } catch (e) { return false; }
  }

  // ── nav (角色 / 背包 / 技能 / 社交 / 更多) ────────────────────────────────
  function buildNav() {
    if ($('pipi-nav')) return;
    var host = $('game-screen');
    if (!host) return;
    var nav = document.createElement('nav');
    nav.id = 'pipi-nav';
    nav.setAttribute('aria-label', '主要導覽');
    NAV_ITEMS.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pipi-nav-btn';
      b.setAttribute('data-tab-index', String(item.tab));
      b.setAttribute('data-nav', item.key);
      b.title = item.title;
      var ico = document.createElement('span');
      ico.className = 'pipi-nav-ico';
      ico.innerHTML = item.svg;
      var span = document.createElement('span');
      span.className = 'pipi-nav-label';
      span.textContent = item.label;
      b.appendChild(ico);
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
      if (key && !b.querySelector('.pipi-hotkey')) {
        var tag = document.createElement('span');
        tag.className = 'pipi-hotkey';
        tag.setAttribute('aria-hidden', 'true');
        tag.textContent = key;
        b.appendChild(tag);
      }
      var label = TAB_LABELS[i] || (b.textContent || '').trim();
      b.title = key ? (label + '（快捷鍵 ' + key + '）') : (label + '（自動狩獵／設定）');
    });
  }

  // ── Right control row (更換目標 / 狩獵戰績 / 回村 / PVP / 掛機設定) ────────
  function ensureRightControls() {
    var cr = $('col-right');
    var strip = $('wb-right-strip');
    if (!cr || !strip) return;
    if (!$('pipi-ctrl-row')) {
      var row = document.createElement('div');
      row.id = 'pipi-ctrl-row';
      row.className = 'pipi-ctrl-row';
      row.innerHTML = ''
        + '<button type="button" id="pipi-btn-target" class="pipi-ctrl-btn pipi-square" title="更換目標：依序選取畫面內的怪物（走既有點擊選取流程）"><span>更換</span><span>目標</span></button>'
        + '<button type="button" id="pipi-btn-record" class="pipi-ctrl-btn pipi-square" title="狩獵戰績：查看自動狩獵的出手／擊殺統計" aria-expanded="false"><span>狩獵</span><span>戰績</span></button>'
        + '<span class="pipi-ctrl-spacer" aria-hidden="true"></span>'
        + '<button type="button" id="pipi-btn-town" class="pipi-ctrl-btn pipi-return" disabled aria-disabled="true" title="尚無此功能（未接後端）：回村在這個模式尚未開放，請找傳送 NPC">回村</button>'
        + '<button type="button" id="pipi-btn-pvp" class="pipi-ctrl-btn pipi-pvp" title="開啟社交／PVP 分頁">PVP</button>'
        + '<span class="pipi-ctrl-spacer pipi-ctrl-spacer-r" aria-hidden="true"></span>'
        + '<button type="button" id="pipi-btn-huntset" class="pipi-ctrl-btn pipi-gold" title="開啟掛機設定（自動狩獵設定分頁）">掛機設定</button>';
      cr.insertBefore(row, strip);
      $('pipi-btn-target').addEventListener('click', cycleTarget);
      $('pipi-btn-record').addEventListener('click', toggleRecordPop);
      $('pipi-btn-pvp').addEventListener('click', function () { clickTab(9); });
      $('pipi-btn-huntset').addEventListener('click', function () { clickTab(11); });
      // 關閉戰績 popup 的外點與 Esc
      if (!window.__PIPI_REC_OUTSIDE__) {
        window.__PIPI_REC_OUTSIDE__ = true;
        document.addEventListener('click', function (e) {
          var pop = $('pipi-record-pop');
          if (!pop || pop.classList.contains('hidden')) return;
          if (pop.contains(e.target) || (e.target.closest && e.target.closest('#pipi-btn-record'))) return;
          pop.classList.add('hidden');
          var b = $('pipi-btn-record'); if (b) b.setAttribute('aria-expanded', 'false');
        });
        document.addEventListener('keydown', function (e) {
          if (e.key !== 'Escape') return;
          var pop = $('pipi-record-pop');
          if (pop && !pop.classList.contains('hidden')) {
            pop.classList.add('hidden');
            var b = $('pipi-btn-record'); if (b) b.setAttribute('aria-expanded', 'false');
          }
        });
      }
    }
    if (!$('pipi-record-pop')) {
      var pop = document.createElement('div');
      pop.id = 'pipi-record-pop';
      pop.className = 'pipi-pop hidden';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', '狩獵戰績');
      pop.innerHTML = ''
        + '<div class="pipi-pop-head"><span>狩獵戰績</span><button type="button" class="pipi-pop-close" aria-label="關閉戰績" title="關閉">×</button></div>'
        + '<dl class="pipi-pop-rows">'
        + '<dt>狀態</dt><dd id="pipi-rec-state">—</dd>'
        + '<dt>出手次數</dt><dd id="pipi-rec-hits">—</dd>'
        + '<dt>擊殺數</dt><dd id="pipi-rec-kills">—</dd>'
        + '<dt>開始時間</dt><dd id="pipi-rec-start">—</dd>'
        + '<dt>已持續</dt><dd id="pipi-rec-dur">—</dd>'
        + '</dl>'
        + '<div class="pipi-pop-note">資料來源：目前連線的自動狩獵統計（WB.autoHunt）</div>';
      cr.appendChild(pop);
      var closeBtn = pop.querySelector('.pipi-pop-close');
      if (closeBtn) closeBtn.addEventListener('click', function () {
        pop.classList.add('hidden');
        var b = $('pipi-btn-record'); if (b) b.setAttribute('aria-expanded', 'false');
      });
    }
    // 狀態列計時（右側）
    if (!$('pipi-hunt-timer') && $('wb-right-strip')) {
      var t = document.createElement('span');
      t.id = 'pipi-hunt-timer';
      t.className = 'pipi-hunt-timer';
      t.textContent = '未掛機';
      var ab = $('wb-right-autohunt');
      if (ab && ab.parentNode === strip) strip.insertBefore(t, ab);
      else strip.appendChild(t);
    }
  }

  function toggleRecordPop() {
    var pop = $('pipi-record-pop');
    if (!pop) return;
    var willOpen = pop.classList.contains('hidden');
    pop.classList.toggle('hidden', !willOpen);
    var b = $('pipi-btn-record'); if (b) b.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) syncRecordPop();
  }

  function fmtClock(ts) {
    try {
      var d = new Date(ts);
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    } catch (e) { return '—'; }
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(h) + ':' + p(m) + ':' + p(s);
  }

  function syncRecordPop() {
    var pop = $('pipi-record-pop');
    if (!pop || pop.classList.contains('hidden')) return;
    var W = wbMode() || {};
    var ah = W.autoHunt;
    var set = function (id, v) { var e = $(id); if (e && e.textContent !== String(v)) e.textContent = String(v); };
    if (!W.inWorld || !ah) {
      set('pipi-rec-state', '尚未進入世界');
      set('pipi-rec-hits', '—'); set('pipi-rec-kills', '—');
      set('pipi-rec-start', '—'); set('pipi-rec-dur', '—');
      return;
    }
    set('pipi-rec-state', ah.on ? '自動狩獵中' : '未掛機');
    set('pipi-rec-hits', String(ah.hits || 0));
    set('pipi-rec-kills', String(ah.kills || 0));
    if (ah.startedAt) {
      set('pipi-rec-start', fmtClock(ah.startedAt));
      set('pipi-rec-dur', ah.on ? fmtDur((Date.now() - ah.startedAt) / 1000) : '—');
    } else {
      set('pipi-rec-start', '—'); set('pipi-rec-dur', '—');
    }
  }

  function syncHuntTimer() {
    var el = $('pipi-hunt-timer');
    if (!el) return;
    var W = wbMode() || {};
    var ah = W.autoHunt;
    if (ah && ah.on && ah.startedAt) {
      var txt = fmtDur((Date.now() - ah.startedAt) / 1000);
      if (el.textContent !== txt) el.textContent = txt;
      el.title = '本次自動狩獵已持續 ' + txt + '（WB.autoHunt.startedAt）';
      el.classList.add('is-on');
    } else {
      if (el.textContent !== '未掛機') el.textContent = '未掛機';
      el.title = '目前未掛機（WB.autoHunt.on = false）';
      el.classList.remove('is-on');
    }
  }

  // 更換目標：找出畫面內真實的怪物 token，對其名牌派發真實 click，讓 js/38 onWorldClick → selectTarget 執行。
  function cycleTarget() {
    var W = wbMode();
    var world = $('wb-world');
    if (!W || !W.inWorld || !world) return false;
    var wr = world.getBoundingClientRect();
    var toks = qa('#wb-world .wb-tok.wb-mob', world).filter(function (t) {
      if (t.classList.contains('wb-dead') || t.classList.contains('wb-dying')) return false;
      var id = t.getAttribute('data-entity-id');
      var e = W.entities && W.entities[String(id)];
      if (!e || e.dead || e.status === 8) return false;
      var nameEl = t.querySelector('.wb-name');
      var r = (nameEl || t).getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      return r.bottom > wr.top + 4 && r.top < wr.bottom - 4 && r.right > wr.left + 4 && r.left < wr.right - 4;
    });
    if (!toks.length) {
      notify('更換目標：目前畫面內沒有可選取的怪物。');
      return false;
    }
    var cur = W.targetUid != null ? String(W.targetUid) : null;
    var idx = 0;
    for (var i = 0; i < toks.length; i++) {
      if (toks[i].getAttribute('data-entity-id') === cur) { idx = (i + 1) % toks.length; break; }
    }
    var tok = toks[idx];
    var label = tok.querySelector('.wb-name') || tok;
    var lr = label.getBoundingClientRect();
    var cx = lr.left + lr.width / 2, cy = lr.top + lr.height / 2;
    label.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy
    }));
    return true;
  }

  // ── Left status strip: collapse by default (Pipi look), expand to view real details ──
  function ensureCharPanel() {
    var st = $('wb-classic-status');
    if (!st || st.dataset.pipiCharReady) return;
    st.dataset.pipiCharReady = '1';
    if (!$('pipi-strip-frame')) {
      var frame = document.createElement('i');
      frame.id = 'pipi-strip-frame';
      frame.setAttribute('aria-hidden', 'true');
      st.appendChild(frame);
    }
    if (!$('pipi-char-toggle')) {
      var tog = document.createElement('button');
      tog.type = 'button';
      tog.id = 'pipi-char-toggle';
      tog.className = 'pipi-char-toggle';
      tog.setAttribute('aria-expanded', 'false');
      tog.setAttribute('aria-label', '展開或收合角色資訊');
      tog.title = '展開角色資訊（頭像、等級、AC／MR、體力／飽食／善惡／負重、EXP、金幣）';
      tog.innerHTML = '<span aria-hidden="true">▲</span>';
      var nm = st.querySelector('.wbs-name');
      if (nm && nm.parentNode) nm.parentNode.insertBefore(tog, nm);
      else st.appendChild(tog);
      tog.addEventListener('click', function (e) { e.stopPropagation(); if (pcCard) pcCard.toggle(e); else toggleCharPanel(); });
      var nm2 = st.querySelector('.wbs-name');
      if (nm2) {
        nm2.dataset.pipiCharBound = '1';
        nm2.addEventListener('click', function (e) { e.stopPropagation(); if (pcCard) pcCard.toggle(e); else toggleCharPanel(); });
      }
      var wrap = $('wb-status-portrait-wrap');
      if (wrap && !wrap.dataset.pipiCharBound) {
        wrap.dataset.pipiCharBound = '1';
        wrap.title = '查看角色能力分頁（F5）';
        wrap.addEventListener('click', function () { clickTab(0); });
      }
    }
    if (!pcCard) pcCard = installPcCharacterCard(st);
  }

  // ── PC 世界：角色狀態卡常駐展開（設計稿 c_ak9knt，qa/design-swarm-20261231/ui/bug-in-game-pc）──
  // 桌面（≥769px 且 ≥521px 高）：不折疊、一直展開，分組 防禦／成長與資產／狀態（沿用原 DOM 節點與數值）。
  // 小尺寸視窗與手機沿用原 compact 收展；toggle/姓名點擊由 pcCard.toggle 統一處理。
  var pcCard = null;
  function installPcCharacterCard(status) {
    var game = $('game-screen');
    if (!game || !status || !window.matchMedia) return null;
    var portrait = status.querySelector('#wb-status-portrait-wrap');
    var toggle = status.querySelector('#pipi-char-toggle');
    var name = status.querySelector('.wbs-name');
    var lvcls = status.querySelector('.wbs-lvcls');
    var stats = status.querySelector('.wbs-stats');
    var gold = status.querySelector('.wbs-gold');
    var expBar = status.querySelector('.status-exp-bar');
    var vitals = $('mobile-vitals');
    if (!portrait || !toggle || !name || !lvcls || !stats || !gold || !expBar) return null;
    var desktop = window.matchMedia('(min-width: 769px) and (min-height: 521px)');
    var home = document.createComment('character disclosure home');
    if (toggle.parentNode) toggle.parentNode.insertBefore(home, toggle);
    function group(label, nodes) {
      var section = document.createElement('section');
      var heading = document.createElement('h3');
      heading.textContent = label;
      section.appendChild(heading);
      for (var i = 0; i < nodes.length; i++) section.appendChild(nodes[i]);
      return section;
    }
    var identity = document.createElement('div');
    identity.className = 'pc-card-identity';
    name.parentNode.insertBefore(identity, name);
    identity.appendChild(name);
    if (lvcls.parentNode !== identity) identity.appendChild(lvcls);
    if (!gold.querySelector('.pc-card-gold-label')) {
      var goldLabel = document.createElement('span');
      goldLabel.className = 'pc-card-gold-label';
      goldLabel.textContent = '金幣';
      gold.insertBefore(goldLabel, gold.firstChild);
    }
    var statNodes = [].slice.call(stats.querySelectorAll('.wbs-stat'));
    var restNodes = [];
    for (var si = 0; si < stats.children.length; si++) {
      var sch = stats.children[si];
      if (!/(^|\s)wbs-stat(\s|$)/.test(sch.className || '')) restNodes.push(sch);
    }
    var details = document.createElement('div');
    details.id = 'pc-card-details';
    details.appendChild(group('防禦', statNodes));
    details.appendChild(group('成長與資產', [gold, expBar]));
    details.appendChild(group('狀態', restNodes));
    stats.parentNode.insertBefore(details, stats);
    stats.parentNode.removeChild(stats);
    toggle.setAttribute('aria-controls', details.id);
    portrait.setAttribute('role', 'button');
    portrait.setAttribute('aria-label', '查看角色能力');
    portrait.tabIndex = 0;
    portrait.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      portrait.click();
    });
    var compactOpen = document.body.classList.contains('pipi-char-open');
    function sync() {
      var fixed = desktop.matches;
      var open = fixed || compactOpen;
      var activeToggle = document.activeElement === toggle;
      game.dataset.pcStatus = fixed ? 'desktop' : 'compact';
      game.classList.toggle('pc-card-open', open);
      document.body.classList.toggle('pipi-char-open', open);
      details.hidden = !open;
      toggle.hidden = fixed;
      toggle.disabled = fixed;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '收合角色資訊' : '展開角色資訊');
      toggle.title = open ? '收合角色資訊' : '展開角色資訊（頭像、等級、AC／MR、體力／飽食／善惡／負重、EXP、金幣）';
      var sp = toggle.querySelector('span');
      if (sp) sp.textContent = open ? '▼' : '▲';
      if (fixed) {
        if (home.parentNode && toggle.previousSibling !== home) {
          if (toggle.parentNode) toggle.parentNode.removeChild(toggle);
          home.parentNode.insertBefore(toggle, home.nextSibling);
        }
        if (activeToggle) { try { portrait.focus({ preventScroll: true }); } catch (e) {} }
      } else {
        if (vitals && toggle.parentNode !== vitals) vitals.appendChild(toggle);
        if (activeToggle) { try { toggle.focus({ preventScroll: true }); } catch (e) {} }
      }
    }
    if (desktop.addEventListener) desktop.addEventListener('change', sync);
    else if (desktop.addListener) desktop.addListener(sync);
    sync();
    return {
      toggle: function (ev) {
        if (ev) ev.stopPropagation();
        if (desktop.matches) return; // PC 常駐展開，不折疊
        compactOpen = !compactOpen;
        sync();
      },
      sync: sync
    };
  }

  function toggleCharPanel() {
    var open = !document.body.classList.contains('pipi-char-open');
    document.body.classList.toggle('pipi-char-open', open);
    var tog = $('pipi-char-toggle');
    if (tog) {
      tog.setAttribute('aria-expanded', String(open));
      var sp = tog.querySelector('span');
      if (sp) sp.textContent = open ? '▼' : '▲';
      tog.title = open ? '收合角色資訊' : '展開角色資訊（頭像、等級、AC／MR、體力／飽食／善惡／負重、EXP、金幣）';
    }
  }

  // ── Chat panel (Pipi tabs, collapse, scroll buttons, merged 全部 view) ─────
  var mirror = { ready: false, pending: [], scheduled: false };
  var LOG_TABS = { world: 'world-log', combat: 'combat-log', sys: 'sys-log', drop: 'sys-log' };

  function activeChatEl() {
    if (chatState.tab === 'all') return $('pipi-all-log');
    return $(LOG_TABS[chatState.tab] || 'combat-log');
  }

  function selectChatTab(id, initial) {
    var panel = $('combat-log-panel');
    if (!panel) return;
    var spec = CHAT_TABS.filter(function (t) { return t.id === id; })[0];
    if (!spec || spec.disabled) return;
    chatState.tab = id;
    if (id === 'all') {
      panel.classList.add('pipi-all-mode');
      var all = $('pipi-all-log');
      if (all) requestAnimationFrame(function () { all.scrollTop = all.scrollHeight; });
    } else {
      panel.classList.remove('pipi-all-mode');
      try { if (typeof window.switchLogTab === 'function') window.switchLogTab(LOG_TABS[id] ? id === 'drop' ? 'sys' : id : 'combat'); } catch (e) {}
      var sc = activeChatEl();
      if (sc && !initial) requestAnimationFrame(function () { sc.scrollTop = sc.scrollHeight; });
    }
    qa('.pipi-chat-tab[data-chat-tab]', panel).forEach(function (b) {
      var on = b.getAttribute('data-chat-tab') === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var frow = $('pipi-chat-filters');
    if (frow) frow.classList.toggle('hidden', id !== 'combat');
  }

  function scrollChat(dir) {
    var el = activeChatEl();
    if (!el || !el.clientHeight) return;
    var d = Math.max(48, Math.round(el.clientHeight * 0.8));
    try { el.scrollBy({ top: dir * d, behavior: 'smooth' }); }
    catch (e) { el.scrollTop += dir * d; }
  }

  function mirrorClone(node) {
    var c = node.cloneNode(true);
    if (c.classList) c.classList.remove('hidden');
    return c;
  }
  function mirrorTrim() {
    var all = $('pipi-all-log');
    if (!all) return;
    while (all.children.length > 220) all.removeChild(all.firstChild);
  }
  function mirrorFlush() {
    mirror.scheduled = false;
    var list = mirror.pending; mirror.pending = [];
    var all = $('pipi-all-log');
    if (!all) return;
    var allMode = chatState.tab === 'all';
    var nearBottom = all.scrollHeight - all.scrollTop - all.clientHeight < 48;
    var appended = false;
    list.forEach(function (m) {
      var sid = m.target && m.target.id;
      Array.prototype.slice.call(m.addedNodes).forEach(function (n) {
        if (n.nodeType !== 1) return;
        var c = mirrorClone(n);
        c.setAttribute('data-chat-src', sid || '');
        all.appendChild(c);
        appended = true;
      });
    });
    if (appended) {
      mirrorTrim();
      if (allMode && nearBottom) all.scrollTop = all.scrollHeight;
    }
  }
  function setupAllMirror() {
    if (mirror.ready) return;
    var all = $('pipi-all-log');
    if (!all) return;
    mirror.ready = true;
    ['combat-log', 'sys-log', 'world-log'].forEach(function (sid) {
      var el = $(sid);
      if (!el) return;
      Array.prototype.slice.call(el.children).forEach(function (ch) {
        var c = mirrorClone(ch);
        c.setAttribute('data-chat-src', sid);
        all.appendChild(c);
      });
      var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) mirror.pending.push(muts[i]);
        if (mirror.scheduled) return;
        mirror.scheduled = true;
        requestAnimationFrame(mirrorFlush);
      });
      mo.observe(el, { childList: true });
    });
    mirrorTrim();
  }

  function ensureChat() {
    var panel = $('combat-log-panel');
    if (!panel) return;
    if (!panel.dataset.pipiChatReady) {
      panel.dataset.pipiChatReady = '1';

      // Tabs row
      var tabs = document.createElement('div');
      tabs.id = 'pipi-chat-tabs';
      tabs.setAttribute('role', 'tablist');
      tabs.setAttribute('aria-label', '聊天分頁');
      var col = document.createElement('button');
      col.type = 'button';
      col.id = 'pipi-chat-collapse';
      col.className = 'pipi-chat-tab pipi-chat-collapse';
      col.textContent = '▼';
      col.title = '收合／展開聊天室';
      col.setAttribute('aria-expanded', 'true');
      col.setAttribute('aria-label', '收合或展開聊天室');
      col.addEventListener('click', function () {
        chatState.collapsed = !chatState.collapsed;
        document.body.classList.toggle('pipi-chat-collapsed', chatState.collapsed);
        col.setAttribute('aria-expanded', String(!chatState.collapsed));
        col.textContent = chatState.collapsed ? '▲' : '▼';
      });
      tabs.appendChild(col);
      CHAT_TABS.forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pipi-chat-tab';
        b.setAttribute('data-chat-tab', t.id);
        b.setAttribute('role', 'tab');
        b.textContent = t.label;
        if (t.disabled) {
          b.disabled = true;
          b.setAttribute('aria-disabled', 'true');
          b.title = t.tip;
        } else {
          b.title = t.tip || t.label;
          b.addEventListener('click', function () { selectChatTab(t.id); });
        }
        if (t.id === 'sys') {
          var dot = document.createElement('span');
          dot.id = 'pipi-chat-dot-sys';
          dot.className = 'pipi-chat-dot hidden';
          dot.title = '系統日誌有稀有掉落新訊息';
          b.appendChild(dot);
        }
        tabs.appendChild(b);
      });
      panel.insertBefore(tabs, panel.firstChild);

      // Existing filter pills (血量/狀態/敵人/玩家/傭兵/召喚/夥伴) kept in a compact row under tabs
      var pills = $('combat-filter-pills');
      if (pills && pills.parentNode) {
        var frow = document.createElement('div');
        frow.id = 'pipi-chat-filters';
        frow.className = 'hidden';
        pills.parentNode.removeChild(pills);
        frow.appendChild(pills);
        panel.insertBefore(frow, tabs.nextSibling);
      }

      // Merged 全部 log
      var all = document.createElement('div');
      all.id = 'pipi-all-log';
      all.className = 'pipi-all-log';
      all.setAttribute('aria-live', 'polite');
      panel.insertBefore(all, $('sys-log-pins') || $('combat-log'));

      // Right-side scroll buttons (+ up / − down)
      var sc = document.createElement('div');
      sc.className = 'pipi-chat-scroll';
      sc.innerHTML = '<button type="button" id="pipi-chat-up" aria-label="向上捲動日誌" title="向上捲動日誌（較舊訊息）">＋</button>'
        + '<button type="button" id="pipi-chat-down" aria-label="向下捲動日誌" title="向下捲動日誌（較新訊息）">－</button>';
      panel.appendChild(sc);
      $('pipi-chat-up').addEventListener('click', function () { scrollChat(-1); });
      $('pipi-chat-down').addEventListener('click', function () { scrollChat(1); });

      setupAllMirror();
      selectChatTab('all', true);
    }
    ensureChatChrome();
  }

  function ensureChatChrome() {
    var row = $('world-input-row');
    var input = $('world-input');
    var send = $('world-send');
    if (row && input) {
      var prefix = $('pipi-chat-prefix');
      if (!prefix) {
        prefix = document.createElement('span');
        prefix.id = 'pipi-chat-prefix';
        row.insertBefore(prefix, input);
      }
      prefix.className = 'pipi-chat-channel';
      if (prefix.textContent !== '一般 ▾') prefix.textContent = '一般 ▾';
      prefix.title = '頻道選擇（顯示用）：目前僅支援世界頻道送出（Whale chatType 0）';
      prefix.setAttribute('role', 'button');
      prefix.setAttribute('tabindex', '0');
      prefix.setAttribute('aria-disabled', 'true');
      if (input.getAttribute('placeholder') !== '輸入聊天…（世界頻道）') {
        input.setAttribute('placeholder', '輸入聊天…（世界頻道）');
      }
    }
    if (send && (send.textContent || '').trim() !== '送出') send.textContent = '送出';
  }

  // 若其他程式直接呼叫 switchLogTab()，同步我們的分頁高亮；系統未讀點也同步
  function syncChatState() {
    var panel = $('combat-log-panel');
    if (!panel) return;
    var all = $('pipi-all-log');
    if (chatState.tab === 'all') {
      if (!panel.classList.contains('pipi-all-mode')) panel.classList.add('pipi-all-mode');
      if (all) all.classList.remove('hidden');
    } else {
      panel.classList.remove('pipi-all-mode');
      if (all) all.classList.add('hidden');
      var expect = LOG_TABS[chatState.tab];
      var el = expect ? $(expect) : null;
      if (el && el.classList.contains('hidden')) {
        // external switchLogTab changed the real tab → follow it
        var real = null;
        ['combat-log', 'sys-log', 'world-log'].forEach(function (id) {
          var e = $(id); if (e && !e.classList.contains('hidden')) real = id;
        });
        if (real && real !== expect) {
          var found = null;
          if (real === 'combat-log') found = 'combat';
          else if (real === 'sys-log') found = 'sys';
          else if (real === 'world-log') found = 'world';
          if (found) {
            chatState.tab = found;
            qa('.pipi-chat-tab[data-chat-tab]', panel).forEach(function (b) {
              var on = b.getAttribute('data-chat-tab') === found;
              b.classList.toggle('active', on);
              b.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            var frow = $('pipi-chat-filters');
            if (frow) frow.classList.toggle('hidden', found !== 'combat');
          }
        }
      }
    }
    var srcDot = $('logtab-dot-sys'), myDot = $('pipi-chat-dot-sys');
    if (srcDot && myDot) {
      var hasUnread = !srcDot.classList.contains('hidden');
      myDot.classList.toggle('hidden', !hasUnread);
      myDot.className = 'pipi-chat-dot' + (hasUnread ? (' ' + (Array.prototype.slice.call(srcDot.classList).filter(function (c) { return c.indexOf('logtab-dot-') === 0; }).join(' '))) : ' hidden');
    }
  }

  // ── Mobile top-bar name (portrait / landscape phones) ────────────────────
  function ensureVitalsName() {
    var mv = $('mobile-vitals');
    if (!mv || $('pipi-mv-name-txt')) return;
    var name = document.createElement('div');
    name.className = 'pipi-mv-name';
    name.title = '查看角色能力分頁';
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

  // ── Minimap: keep it inside #log-row (desktop: column between chat and right dock) ──
  function syncMinimapHost() {
    var mini = $('wb-minimap-panel');
    var host = $('log-row');
    if (!mini || !host) return;
    if (mini.parentNode !== host) host.appendChild(mini);
  }

  // ── Per-tick UI state sync ────────────────────────────────────────────────
  function syncState() {
    try {
      // mobile vitals name + tooltip summary
      var nameTxt = $('pipi-mv-name-txt');
      var name = ($('st-class') && $('st-class').textContent || '').trim();
      if (nameTxt) {
        if (nameTxt.textContent !== (name || '—')) nameTxt.textContent = name || '—';
        var mv = $('mobile-vitals');
        if (mv) {
          var lv = $('st-lv'), cn = $('st-classname');
          mv.title = (lv ? 'Lv.' + (lv.textContent || '').trim() + ' ' : '') +
            (cn ? (cn.textContent || '').trim() + ' ' : '') + name;
        }
      }
      // char strip tooltip (works without expanding)
      var wbs = document.querySelector('#wb-classic-status .wbs-name');
      if (wbs) {
        var t = function (id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; };
        var tips = [];
        if (t('st-lv')) tips.push('Lv.' + t('st-lv') + ' ' + t('st-classname'));
        if (t('st-gold')) tips.push('金幣 ' + t('st-gold'));
        if (t('st-ac')) tips.push('AC ' + t('st-ac'));
        if (t('st-mr')) tips.push('MR ' + t('st-mr'));
        ['wb-health', 'wb-food', 'wb-law', 'wb-weight'].forEach(function (id) { if (t(id)) tips.push(t(id)); });
        if (t('txt-hp')) tips.push('HP ' + t('txt-hp'));
        if (t('txt-mp')) tips.push('MP ' + t('txt-mp'));
        if (t('txt-exp')) tips.push(t('txt-exp'));
        var gsEl = $('game-screen');
        var pcMode = gsEl && gsEl.dataset ? gsEl.dataset.pcStatus : '';
        if (pcMode === 'desktop') {
          // PC 常駐展開：tooltip 只顯示摘要，不再寫「點擊展開」（toggle 已隱藏）
          wbs.title = tips.join(' · ') || '角色資訊';
        } else {
          var openNow = document.body.classList.contains('pipi-char-open');
          wbs.title = (tips.join(' · ') || '角色資訊') + (openNow ? '（點擊收合角色資訊）' : '（點擊展開角色資訊）');
        }
      }
      // nav active
      var panel = $('tab-content-panel');
      var open = !!(panel && !panel.classList.contains('hidden'));
      var active = document.querySelector('#col-right > .tab-bar > .btn.active');
      var idx = tabButtons().indexOf(active);
      qa('#pipi-nav .pipi-nav-btn').forEach(function (b) {
        var tab = Number(b.getAttribute('data-tab-index'));
        var on = open && tab === idx;
        b.classList.toggle('active', on);
        b.setAttribute('aria-current', on ? 'page' : 'false');
      });
      // active key highlight (already via .btn.active CSS)
      syncChatState();
      syncHuntTimer();
      syncRecordPop();
      // status strip text color when hunting is handled by js/38 (#wb-right-strip.is-hunting)
    } catch (e) {}
  }

  // 能力（#tab-stats）：把原本 400×825 直式底圖的絕對定位內容改成可隨視窗放大/變寬的響應式版面，
  // 讓桌面可用高度/寬度都被利用、不需向下滾動即可看到全部「角色能力＋角色詳細能力」；
  // 只補上原底圖內建的分類文字（力量/敏捷/…）與兩個標題，數值仍由 js/38 renderStatsTab() 寫入。
  var STAT_LABELS = [
    ['ability-primary-str', '力量'], ['ability-primary-dex', '敏捷'], ['ability-primary-con', '體質'],
    ['ability-primary-int', '智力'], ['ability-primary-wis', '精神'], ['ability-primary-cha', '魅力']
  ];
  function enhanceStatsTab() {
    var tab = $('tab-stats');
    if (!tab) return;
    var shell = tab.querySelector('.ability-window-shell');
    if (!shell || shell.classList.contains('pipi-stats-enhanced')) return;
    shell.classList.add('pipi-stats-enhanced');
    var t1 = document.createElement('div');
    t1.className = 'pipi-stats-title pipi-stats-title-main';
    t1.textContent = '角色能力';
    shell.insertBefore(t1, shell.firstChild);
    var firstPrimary = shell.querySelector('.ability-primary-str');
    if (firstPrimary && firstPrimary.parentNode === shell) {
      var prim = document.createElement('div');
      prim.className = 'pipi-stats-primary';
      shell.insertBefore(prim, firstPrimary);
      STAT_LABELS.forEach(function (pair) {
        var c = shell.querySelector('.' + pair[0]);
        if (!c) return;
        if (!c.querySelector('.pipi-stat-label')) {
          var lab = document.createElement('span');
          lab.className = 'pipi-stat-label';
          lab.textContent = pair[1];
          c.insertBefore(lab, c.firstChild);
        }
        prim.appendChild(c);
      });
    }
    var left = shell.querySelector('.ability-detail-left');
    if (left) {
      var t2 = document.createElement('div');
      t2.className = 'pipi-stats-title pipi-stats-title-detail';
      t2.textContent = '角色詳細能力';
      shell.insertBefore(t2, left);
      if (left.parentNode === shell) {
        var det = document.createElement('div');
        det.className = 'pipi-stats-details';
        shell.insertBefore(det, left);
        det.appendChild(left);
        var right = shell.querySelector('.ability-detail-right');
        if (right) det.appendChild(right);
      }
    }
  }

  // 小地圖縮放：皮皮地形（iso）模式由 js/47 直接重畫整張小地圖、不套用 js/38 的 WB_MINIMAP_ZOOM；
  // 這裡在既有 +/− 按鈕上補一層 canvas 縮放（中心為軸、超出裁切），讓皮皮地圖的小地圖縮放也可用。
  var mmZoom = 1;
  function isoMinimapActive() {
    var w = wbMode();
    return !!(w && w.iso && window.WB_PIPI_TERRAIN && typeof window.WB_PIPI_TERRAIN.minimap === 'function');
  }
  function applyMinimapZoom() {
    var c = $('wb-minimap-canvas');
    if (!c) return;
    c.style.transformOrigin = '50% 50%';
    c.style.transform = mmZoom > 1.001 ? 'scale(' + mmZoom.toFixed(3) + ')' : '';
    c.style.willChange = 'transform';
    c.setAttribute('data-pipi-zoom', mmZoom.toFixed(2));
    var p = $('wb-minimap-panel');
    if (p) p.classList.toggle('pipi-mm-zoomed', mmZoom > 1.001);
  }
  function ensureMinimapZoom() {
    var zin = $('wb-minimap-in'), zout = $('wb-minimap-out');
    if (!zin || !zout || zin.getAttribute('data-pipi-zoom-bound') === '1') return;
    zin.setAttribute('data-pipi-zoom-bound', '1');
    zout.setAttribute('data-pipi-zoom-bound', '1');
    zin.addEventListener('click', function () {
      if (!isoMinimapActive()) return; // 非 iso：js/38 自己的 WB_MINIMAP_ZOOM 已生效
      mmZoom = Math.min(4, Math.max(1, mmZoom * 1.35));
      applyMinimapZoom();
    });
    zout.addEventListener('click', function () {
      if (!isoMinimapActive()) return;
      mmZoom = Math.min(4, Math.max(1, mmZoom / 1.35));
      applyMinimapZoom();
    });
    applyMinimapZoom();
  }

  var booted = false;
  function ensureBuilt() {
    if (!document.body || !document.body.classList.contains('wb-mode')) return false;
    if (!$('wb-world')) return false;
    var first = !document.body.classList.contains('pipi-hud');
    document.body.classList.add('pipi-hud');
    decorateTabs();
    buildNav();
    ensureRightControls();
    ensureCharPanel();
    ensureChat();
    enhanceStatsTab();
    ensureVitalsName();
    syncMinimapHost();
    ensureMinimapZoom();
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

  function start() {
    tick();
    setInterval(tick, 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
