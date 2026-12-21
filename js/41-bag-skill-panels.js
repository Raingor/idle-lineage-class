/*
 * 41-bag-skill-panels.js — whale-bridge 模式的「背包」「技能」面板（獨立模組）。
 *
 * 範圍
 *   只影響 bridge 模式（window.__whaleMode.active 且已進入 Whale 世界）。
 *   單機模式完全不載入 UI、不覆寫任何函式。
 *
 * 權威邊界
 *   本檔只讀 window.__whaleMode 的鏡像（WB.inventory / WB.skills / WB.self /
 *   WB.entities / WB.targetUid）並把使用者操作轉成 whale-bridge RPC
 *   （dropItem / castSkill）。不結算傷害、不扣 MP、不新增或刪除物品、
 *   不推測 Whale 未提供的規則；畫面上的每個結果都來自 Whale 的回包或推送封包。
 *
 * 檔案責任
 *   不修改 js/38 的走路／朝向／鏡頭區塊與 NPC 外型映射。唯一的接觸面是
 *   「在 window.switchTab 外面包一層，決定 #wb-panel 的顯示」與讀取
 *   window.__whaleMode 的公開鏡像；js/38 一個字都沒有改。
 *
 * 圖示
 *   只用 assets/icons/{skills,weapons,armors,accessories,items}/<名稱>.png
 *   且必須是 js/42-wb-icon-index.js 這份「實際存在的檔名索引」裡有的名稱，
 *   否則只顯示名稱、不畫假圖、也不發任何 404 請求。
 */
(function () {
  'use strict';
  if (window.__WBP_LOADED__) return;
  window.__WBP_LOADED__ = true;

  var P = {
    active: false,
    tab: null,             // 'items' | 'skill' | null
    mounted: false,
    sig: '',               // 目前畫面簽章（避免無謂重建 DOM）
    openDetail: {},        // objectId -> true（物品詳情風險區展開）
    pendingDrop: {},       // objectId -> true（丟棄二次確認中）
    dropping: {},          // objectId -> true（已送出、等 Whale 回應）
    pendingGold: false,
    droppingGold: false,
    dropFb: {},            // objectId -> { text, cls }
    goldFb: null,
    casting: null,         // { id, name, at, events[] }（送出後鎖定直到回應）
    castFb: {},            // skillId -> { text, cls }
    skillLock: {}          // skillId -> true（RPC 進行中）
  };
  window.__wbPanels = P;

  // Whale data/yaml/skill_list.yaml 的 `target` 欄位只有這三種值（741 筆實測），
  // 對應 L1JGO-Whale internal/system/skill.go 的 switch skill.Target：
  //   attack → executeAttackSkill（需要目標 NPC／玩家）
  //   buff   → executeBuffSkill（目標規則由伺服器判定）
  //   default→ executeSelfSkill（自身）
  // 其他值一律顯示為未對應，不臆猜。
  var TARGET_LABEL = {
    attack: { obj: '敵方目標', use: '攻擊', needTarget: true },
    buff: { obj: '友方／自身（Whale 判定）', use: '增益／輔助', needTarget: false },
    none: { obj: '自身', use: '自身效果', needTarget: false }
  };

  // Whale adjustedSkillMPConsume 會依裝備/素質改寫 MP 消耗（skill 12/13 裝 20015 減半、
  // skill 87 依智力遞減）。前端拿不到裝備狀態，因此這兩類技能不用 MP 禁用，
  // 交給伺服器的 msg 278「因魔力不足而無法使用魔法。」回報。
  var MP_CLIENT_UNKNOWABLE = { 12: 1, 13: 1, 87: 1 };

  var ICON_FOLDERS = ['weapons', 'armors', 'accessories', 'items'];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function wb() { return window.__whaleMode || null; }
  function inWorld() { var W = wb(); return !!(W && W.active && W.inWorld); }

  function iconIndex() { return window.WB_ICON_INDEX || null; }

  // 只有索引裡確實存在的檔名才回傳路徑；優先序 weapons > armors > accessories > items
  // 可解掉 5 個同名衝突（無限火藥爆裂矢/西瑪戒指/蟹人的巨鉗/劇毒的獠牙/鼠人的烤肉叉）。
  function itemIcon(name) {
    var idx = iconIndex();
    if (!idx || !name) return null;
    for (var i = 0; i < ICON_FOLDERS.length; i++) {
      var f = ICON_FOLDERS[i];
      var list = idx[f];
      if (list && list[name]) return 'assets/icons/' + f + '/' + encodeURIComponent(name) + '.png';
    }
    return null;
  }
  function skillIcon(name) {
    var idx = iconIndex();
    if (!idx || !idx.skills || !name) return null;
    return idx.skills[name] ? 'assets/icons/skills/' + encodeURIComponent(name) + '.png' : null;
  }

  function iconHtml(src) {
    if (!src) return '<span class="wbp-ic wbp-ic-empty" aria-hidden="true"></span>';
    return '<span class="wbp-ic"><img src="' + esc(src) + '" alt="" draggable="false" loading="lazy"></span>';
  }

  function isGold(it) { return !!(it && /金幣|adena/i.test(it.name || '')); }

  function inventoryList() {
    var W = wb(); if (!W || !W.inventory) return [];
    var out = [];
    Object.keys(W.inventory).forEach(function (k) {
      var it = W.inventory[k];
      if (it && it.objectId != null) out.push(it);
    });
    out.sort(function (a, b) {
      var an = String(a.name || ''), bn = String(b.name || '');
      if (an !== bn) return an < bn ? -1 : 1;
      return num(a.objectId) - num(b.objectId);
    });
    return out;
  }
  function goldTotal(items) {
    var t = 0;
    items.forEach(function (it) { if (isGold(it)) t += num(it.count); });
    return t;
  }

  // 「有效目標」= 已選取、存在、是怪物、且 Whale 尚未標記死亡（status 8）。
  function validTarget() {
    var W = wb(); if (!W || W.targetUid == null) return null;
    var e = W.entities && W.entities[String(W.targetUid)];
    if (!e) return null;
    if (e.kind !== 'npc' || !e.isMonster) return null;
    if (num(e.status) === 8) return null;
    return e;
  }

  // ── RPC（與 js/38 用同一條 bridge，不改它的程式碼）─────────────────────
  function rpc(method, payload) {
    if (!window.ClassicWhaleBridge || typeof window.ClassicWhaleBridge.invoke !== 'function') {
      return Promise.resolve({ ok: false, error: 'bridge_unavailable' });
    }
    try {
      return Promise.resolve(window.ClassicWhaleBridge.invoke(method, payload || {})).then(function (res) {
        return res && typeof res === 'object' ? res : { ok: false, error: 'invalid_response' };
      }).catch(function (err) {
        return { ok: false, error: String((err && err.message) || err) };
      });
    } catch (err) {
      return Promise.resolve({ ok: false, error: String((err && err.message) || err) });
    }
  }

  // ── 掛載 ────────────────────────────────────────────────────────────────
  function ensureMount() {
    if (P.mounted) return true;
    var host = $('tab-content-panel');
    if (!host) return false;
    var el = $('wb-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wb-panel';
      el.className = 'hidden';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', '背包與技能');
      // Keep the close button mounted across Whale pushes and action results.
      el.innerHTML = headHtml() + '<div class="wbp-content"></div>';
      // 面板內部的點擊／捲動不得冒泡到世界層（世界層只在 #wb-world 上有 listener，
      // 這裡再擋一次，確保在面板上拖曳捲動永遠不會被解讀成走路）。
      ['click', 'pointerdown', 'touchstart', 'wheel', 'mousedown'].forEach(function (evt) {
        el.addEventListener(evt, function (e) { e.stopPropagation(); }, { passive: true });
      });
      host.appendChild(el);
    }
    document.body.classList.add('wbp-on');
    P.mounted = true;
    return true;
  }

  function closePanel() {
    setTab(null);
    if (typeof window.closeHudDrawer === 'function') { window.closeHudDrawer(); return; }
    var host = $('tab-content-panel');
    if (host) host.classList.add('hidden');
  }

  function setTab(t) {
    if (P.tab === t && !t) return;
    var tabChanged = P.tab !== t;
    P.tab = t;
    var host = $('tab-content-panel');
    if (t) ensureMount();
    var el = $('wb-panel');
    if (host) host.classList.toggle('wbp-active', !!t);
    if (el) el.classList.toggle('hidden', !t);
    if (tabChanged) {
      P.pendingDrop = {};
      P.pendingGold = false;
    }
    if (t) render(true, tabChanged);
  }

  // js/38 在 installHooks() 把 window.switchTab 換成 bridgeSwitchTab；我們在它之後
  // 再包一層，只決定 #wb-panel 的顯示。這是本檔唯一的「掛點」，js/38 不需修改。
  function wrapSwitchTab() {
    if (window.__WBP_SWITCH_WRAPPED__) return;
    var prev = window.switchTab;
    if (typeof prev !== 'function') return;
    window.__WBP_SWITCH_WRAPPED__ = true;
    window.switchTab = function (t, btn) {
      var r = prev.apply(this, arguments);
      try {
        if (t === 'items' || t === 'skill') setTab(t);
        else setTab(null);
      } catch (e) {}
      return r;
    };
  }

  // 抽屜被關掉（× 或 js/10 的 closeHudDrawer）時同步收起面板狀態。
  function watchDrawer() {
    var host = $('tab-content-panel');
    if (!host || host.__wbpObserved) return;
    host.__wbpObserved = true;
    if (typeof MutationObserver === 'undefined') return;
    new MutationObserver(function () {
      // Only react to an actual transition. Writing class attributes back
      // on every notification can starve the event loop in a closed drawer.
      if (P.tab && host.classList.contains('hidden')) setTab(null);
    }).observe(host, { attributes: true, attributeFilter: ['class'] });
  }

  // ── 渲染 ────────────────────────────────────────────────────────────────
  function signature() {
    var W = wb(); if (!W) return '';
    var items = inventoryList().map(function (it) {
      return [it.objectId, it.name, num(it.count), num(it.descId)].join(':');
    }).join('|');
    var skills = (W.skills || []).map(function (sk) {
      return [sk.id, sk.name, num(sk.mpConsume), sk.target || ''].join(':');
    }).join('|');
    var t = validTarget();
    var state = [
      P.tab, P.tab === 'skill' ? num(W.self && W.self.mp) : '', num(W.self && W.self.intel),
      t ? String(W.targetUid) : '-',
      Object.keys(P.openDetail).sort().join(','),
      Object.keys(P.pendingDrop).sort().join(','),
      Object.keys(P.dropping).sort().join(','),
      Object.keys(P.castFb).sort().join(','),
      Object.keys(P.skillLock).sort().join(','),
      P.pendingGold ? 'pg' : '', P.droppingGold ? 'dg' : '',
      P.casting ? String(P.casting.id) : ''
    ].join('#');
    return state + '§' + items + '§' + skills;
  }

  function render(force, resetScroll) {
    if (!P.tab) return;
    var panel = $('wb-panel');
    if (!panel) return;
    var content = panel.querySelector('.wbp-content');
    if (!inWorld()) {
      updateHeading(P.tab === 'skill' ? '技能' : '背包', '');
      content.innerHTML = '<div class="wbp-scroll"><div class="wbp-empty"><b>尚未進入世界</b>登入並選角後才會顯示資料。</div></div>';
      P.sig = '';
      return;
    }
    var sig = signature();
    if (!force && sig === P.sig) return;
    P.sig = sig;
    var scroll = content.querySelector('.wbp-scroll');
    var scrollTop = !resetScroll && scroll ? scroll.scrollTop : 0;
    if (P.tab === 'items') renderItems(content);
    else renderSkills(content);
    content.querySelector('.wbp-scroll').scrollTop = scrollTop;
  }

  function headHtml() {
    // 關閉控制沿用 #tab-content-panel 既有的 #hud-drawer-close（×）：主線驗收腳本與
    // closeHudDrawer 都用它，這裡不另外生第二顆按鈕，避免兩顆重疊或其中一顆失效。
    return '<div class="wbp-head">'
      + '<span class="wbp-title"></span><span class="wbp-count"></span>'
      + '</div>';
  }

  function updateHeading(title, count) {
    var panel = $('wb-panel');
    panel.querySelector('.wbp-title').textContent = title;
    panel.querySelector('.wbp-count').textContent = count;
  }

  // ── 背包 ────────────────────────────────────────────────────────────────
  function renderItems(host) {
    var all = inventoryList();
    var gold = goldTotal(all);
    var rows = all.filter(function (it) { return !isGold(it); });
    updateHeading('背包', rows.length + ' 項');
    var html = '';

    // 金幣只在總覽出現一次（不在下方清單重複）
    var goldObj = null;
    all.forEach(function (it) { if (isGold(it)) goldObj = it; });
    html += '<div class="wbp-sum">'
      + '<span class="wbp-gold">' + (itemIcon('金幣') ? '<img src="' + esc(itemIcon('金幣')) + '" alt="" draggable="false">' : '')
      + '金幣 <b>' + gold + '</b></span>';
    if (goldObj && !P.droppingGold) {
      if (P.pendingGold) {
        html += '<span class="wbp-confirm"><span class="wbp-confirm-txt">丟棄 1 金幣？</span>'
          + '<button type="button" class="wbp-btn wbp-btn-ok" data-wbp-gold="1" data-wbp-do="1">確認</button>'
          + '<button type="button" class="wbp-btn wbp-btn-quiet" data-wbp-gold="1" data-wbp-cancel="1">取消</button></span>';
      } else {
        html += '<button type="button" class="wbp-btn" data-wbp-gold="1" data-wbp-ask="1">丟棄1</button>';
      }
    } else if (goldObj && P.droppingGold) {
      html += '<button type="button" class="wbp-btn" disabled>丟棄中…</button>';
    }
    html += '<span class="wbp-sum-note">金幣不列入下方清單</span></div>';

    if (P.goldFb) html += '<div class="wbp-fb ' + esc(P.goldFb.cls) + '">' + esc(P.goldFb.text) + '</div>';

    html += '<div class="wbp-scroll">';
    if (!rows.length) {
      html += '<div class="wbp-empty"><b>背包是空的</b>'
        + '打怪掉落的物品會直接進 Whale 背包，地面掉落要點擊後拾取。</div>';
    }
    rows.forEach(function (it) {
      var oid = String(it.objectId);
      var nm = String(it.name || ('物品 #' + oid));
      var cnt = num(it.count);
      var open = !!P.openDetail[oid];
      html += '<div class="wbp-row' + (P.pendingDrop[oid] ? ' wbp-pending' : '') + '" data-wbp-row="' + esc(oid) + '">'
        + '<div class="wbp-row-main">' + iconHtml(itemIcon(nm))
        + '<span class="wbp-nm" title="' + esc(nm) + '">' + esc(nm) + '</span>'
        + '<span class="wbp-ct">×' + cnt + '</span></div>'
        + '<div class="wbp-row-act">'
        + '<button type="button" class="wbp-btn" data-wbp-detail="' + esc(oid) + '" aria-expanded="' + (open ? 'true' : 'false') + '">詳情</button>';
      if (P.dropping[oid]) {
        html += '<button type="button" class="wbp-btn" disabled>丟棄中…</button>';
      } else if (P.pendingDrop[oid]) {
        html += '</div><div class="wbp-confirm" style="grid-area:act">'
          + '<span class="wbp-confirm-txt">丟棄 1 個？</span>'
          + '<button type="button" class="wbp-btn wbp-btn-ok" data-wbp-drop="' + esc(oid) + '">確認</button>'
          + '<button type="button" class="wbp-btn wbp-btn-quiet" data-wbp-cancel="' + esc(oid) + '">取消</button>';
      } else {
        html += '<button type="button" class="wbp-btn" data-wbp-ask="' + esc(oid) + '">丟棄1</button>';
      }
      html += '</div>';
      html += '<div class="wbp-detail' + (open ? ' wbp-open' : '') + '" data-wbp-detailbox="' + esc(oid) + '">'
        + '<span class="wbp-risk">風險區 · Whale 原始封包欄位（玩家版不顯示，展開才看）</span>'
        + '來源封包：S_InvList / S_AddItem<br>'
        + '<b>objectId</b> ' + esc(oid) + ' · <b>descId</b> ' + num(it.descId)
        + ' · <b>useType</b> ' + esc(it.useType != null ? it.useType : '—')
        + '<br><b>invGfx</b> ' + esc(it.invGfx != null ? it.invGfx : '—')
        + ' · <b>bless</b> ' + esc(it.bless != null ? it.bless : '—')
        + ' · <b>chargeCount</b> ' + esc(it.chargeCount != null ? it.chargeCount : '—')
        + ' · <b>statusX</b> ' + esc(it.statusX != null ? it.statusX : '—')
        + ' · <b>count</b> ' + cnt
        + '</div>';
      if (P.dropFb[oid]) html += '<div class="wbp-fb ' + esc(P.dropFb[oid].cls) + '" style="grid-area:detail">' + esc(P.dropFb[oid].text) + '</div>';
      html += '</div>';
    });
    html += '<div class="wbp-hint">裝備／使用按鈕尚未有 Whale 權威實作，這裡只提供 Whale 支援的丟棄（需二次確認）。</div>';
    html += '</div>';
    host.innerHTML = html;
    bindItems(host);
  }

  function bindItems(host) {
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-detail]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var oid = b.getAttribute('data-wbp-detail');
        if (P.openDetail[oid]) delete P.openDetail[oid]; else P.openDetail[oid] = true;
        render(true);
      });
    });
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-ask]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (b.getAttribute('data-wbp-gold')) P.pendingGold = true;
        else P.pendingDrop[b.getAttribute('data-wbp-ask')] = true;
        render(true);
      });
    });
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-cancel]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var oid = b.getAttribute('data-wbp-cancel');
        if (oid) delete P.pendingDrop[oid]; else P.pendingGold = false;
        render(true);
      });
    });
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-do]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        P.pendingGold = false;
        doDropGold();
      });
    });
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-drop]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var oid = b.getAttribute('data-wbp-drop');
        delete P.pendingDrop[oid];
        doDrop(oid);
      });
    });
  }

  function doDrop(oid) {
    var W = wb(); if (!W) return;
    var it = W.inventory && W.inventory[String(oid)];
    if (!it) return;
    P.dropping[oid] = true;
    delete P.dropFb[oid];
    render(true);
    rpc('dropItem', { itemId: num(oid), count: 1 }).then(function (res) {
      delete P.dropping[oid];
      if (!res.ok) {
        P.dropFb[oid] = { text: 'Whale 拒絕丟棄：' + (res.error || 'unknown'), cls: 'wbp-fb-bad' };
        render(true);
        return;
      }
      P.dropFb[oid] = { text: '已送出丟棄（objectId ' + oid + ' ×1），等待 Whale 的 S_RemoveInventoryItem／地面物品封包。', cls: 'wbp-fb-good' };
      render(true);
    });
  }

  function doDropGold() {
    var W = wb(); if (!W) return;
    var goldObj = null;
    inventoryList().forEach(function (it) { if (isGold(it)) goldObj = it; });
    if (!goldObj) return;
    P.droppingGold = true;
    P.goldFb = null;
    render(true);
    rpc('dropItem', { itemId: num(goldObj.objectId), count: 1 }).then(function (res) {
      P.droppingGold = false;
      P.goldFb = res.ok
        ? { text: '已送出丟棄 1 金幣，等待 Whale 回報。', cls: 'wbp-fb-good' }
        : { text: 'Whale 拒絕丟棄：' + (res.error || 'unknown'), cls: 'wbp-fb-bad' };
      render(true);
    });
  }

  // ── 技能 ────────────────────────────────────────────────────────────────
  function skillRows() {
    var W = wb(); if (!W || !W.skills) return [];
    return W.skills.slice().sort(function (a, b) { return num(a.id) - num(b.id); });
  }

  // MP 需求：Whale skill_list.yaml 的 mp_consume；87 依智力遞減（adjustedSkillMPConsume）。
  function mpNeed(sk) {
    var base = num(sk.mpConsume);
    if (num(sk.id) === 87) {
      var intel = num(wb().self && wb().self.intel);
      if (intel > 12) base = Math.max(0, base - (intel - 12));
    }
    return base;
  }

  function skillGate(sk) {
    var W = wb();
    var tgt = TARGET_LABEL[sk.target] || null;
    var mp = num(W.self && W.self.mp);
    var need = mpNeed(sk);
    var id = num(sk.id);
    if (P.skillLock[id]) return { ok: false, why: '送出中…等待 Whale 回應' };
    if (!tgt) return { ok: false, why: 'Whale target=「' + String(sk.target || '') + '」未對應，不臆測施放規則' };
    if (tgt.needTarget && !validTarget()) return { ok: false, why: '需先點選一隻存活的怪物作為目標' };
    if (!MP_CLIENT_UNKNOWABLE[id] && need > 0 && mp < need) {
      return { ok: false, why: 'MP 不足（需要 ' + need + '，目前 ' + mp + '）' };
    }
    return { ok: true, why: '' };
  }

  function renderSkills(host) {
    var list = skillRows();
    updateHeading('技能', list.length + ' 個');
    var html = '<div class="wbp-scroll">';
    if (!list.length) {
      html += '<div class="wbp-empty"><b>此角色在 Whale 沒有已學技能</b>'
        + '技能清單來自 Whale 的 S_AddSkill 解碼；沒有資料時不顯示任何推測技能。</div>';
    }
    list.forEach(function (sk) {
      var id = num(sk.id);
      var nm = String(sk.name || ('技能 #' + id));
      var tgt = TARGET_LABEL[sk.target] || null;
      var gate = skillGate(sk);
      var need = mpNeed(sk);
      var fb = P.castFb[id];
      html += '<div class="wbp-srow" data-wbp-skill="' + esc(id) + '">'
        + iconHtml(skillIcon(nm))
        + '<div class="wbp-smain">'
        +   '<span class="wbp-nm" title="' + esc(nm) + '">' + esc(nm) + '</span>'
        +   '<span class="wbp-smeta"><span class="wbp-mp">MP ' + (sk.mpConsume != null ? num(sk.mpConsume) : '?') + '</span>'
        +   ' · ' + (tgt ? ('對象：' + esc(tgt.obj) + ' · 用途：' + esc(tgt.use)) : ('對象：未對應 target=' + esc(String(sk.target || '')) + ' · 用途：未定，不臆測'))
        +   '</span>'
        + '</div>'
        + '<div class="wbp-row-act">'
        +   '<button type="button" class="wbp-btn wbp-btn-gold" data-wbp-cast="' + esc(id) + '"'
        +     (gate.ok ? '' : ' disabled') + '>' + (P.skillLock[id] ? '施放中…' : '施放') + '</button>'
        + '</div>'
        + (gate.ok ? '' : '<div class="wbp-why">' + esc(gate.why) + '</div>')
        + (fb ? '<div class="wbp-fb ' + esc(fb.cls) + '">' + esc(fb.text) + '</div>' : '')
        + '</div>';
    });
    html += '<div class="wbp-hint">MP 消耗與對象來自 Whale skill_list.yaml；施放結果以 Whale 的 S_MpUpdate／S_Attack／S_RangeSkill／S_ServerMessage 為準，送出後按鈕鎖定直到回應。</div>';
    html += '</div>';
    host.innerHTML = html;
    bindSkills(host);
  }

  function bindSkills(host) {
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-cast]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        doCast(num(b.getAttribute('data-wbp-cast')));
      });
    });
  }

  function msgText(m) {
    if (!m) return '';
    var args = (m.args && m.args.length) ? ' [' + m.args.join(' ') + ']' : '';
    return '#' + m.msgId + args;
  }

  function doCast(id) {
    var W = wb(); if (!W) return;
    var sk = null;
    (W.skills || []).forEach(function (s) { if (num(s.id) === id) sk = s; });
    if (!sk) return;
    var gate = skillGate(sk);
    if (!gate.ok) { P.castFb[id] = { text: gate.why, cls: 'wbp-fb-warn' }; render(true); return; }

    var payload = { skillId: id };
    var t = validTarget();
    if (t) payload.targetUid = num(W.targetUid);

    P.skillLock[id] = true;
    P.casting = { id: id, name: sk.name, at: Date.now(), events: [] };
    delete P.castFb[id];
    // js/38 的施法特效（spawnSkillFx）以 WB._castingSkill 決定要播哪個技能特效，
    // 並由它自己的 attack/rangeSkill 事件處理器在 2500ms 內取用。本檔直接呼叫
    // castSkill，因此在送出前把同一個公開鏡像欄位填好，讓特效仍走主線那條路徑
    // （不重寫特效邏輯、不猜技能）。離開世界時 js/38 會自己清掉這個欄位。
    try {
      W._castingSkill = { name: sk.name, id: id, at: Date.now() };
    } catch (e) {}
    render(true);

    rpc('castSkill', payload).then(function (res) {
      delete P.skillLock[id];
      var cap = P.casting && P.casting.id === id ? P.casting.events.slice() : [];
      P.casting = null;
      if (!res.ok) {
        var extra = [];
        (res.messages || []).forEach(function (m) { extra.push(msgText(m)); });
        cap.forEach(function (e) { if (e.event === 'serverMessage' || e.event === 'redMessage') extra.push(msgText(e.data)); });
        var uniq = extra.filter(function (v, i) { return extra.indexOf(v) === i; });
        P.castFb[id] = {
          text: 'Whale 未成立：' + (res.error || 'unknown') + (uniq.length ? '（伺服器訊息 ' + uniq.join(' / ') + '）' : ''),
          cls: 'wbp-fb-bad'
        };
        render(true);
        return;
      }
      var parts = [];
      parts.push('MP ' + num(res.mpBefore) + '→' + num(res.mp) + '（-' + num(res.mpConsumed) + '）');
      if (res.damage != null) parts.push('傷害 ' + num(res.damage));
      var evs = {};
      (res.effects || []).forEach(function (e) { var k = e && e.event ? e.event : 'effect'; evs[k] = (evs[k] || 0) + 1; });
      cap.forEach(function (e) { evs[e.event] = (evs[e.event] || 0) + 1; });
      var evKeys = Object.keys(evs);
      if (evKeys.length) parts.push('封包 ' + evKeys.map(function (k) { return k + '×' + evs[k]; }).join(' '));
      var msgs = [];
      (res.messages || []).forEach(function (m) { msgs.push(msgText(m)); });
      cap.forEach(function (e) { if (e.event === 'serverMessage' || e.event === 'redMessage') msgs.push(msgText(e.data)); });
      var uniq2 = msgs.filter(function (v, i) { return msgs.indexOf(v) === i; });
      if (uniq2.length) parts.push('伺服器訊息 ' + uniq2.join(' / '));
      P.castFb[id] = { text: 'Whale 回報：' + parts.join(' · '), cls: 'wbp-fb-good' };
      render(true);
    });
  }

  // ── 事件／輪詢 ──────────────────────────────────────────────────────────
  var WATCHED = ['inventory', 'itemAdd', 'itemRemove', 'itemCount', 'skillList', 'mp', 'hp',
    'status', 'entity', 'removeEntity', 'world', 'attack', 'rangeSkill', 'serverMessage',
    'redMessage', 'action', 'effect'];

  function onBridgeEvent(name, d) {
    if (!P.active) return;
    if (P.casting && ['mp', 'attack', 'rangeSkill', 'serverMessage', 'redMessage', 'action', 'effect'].indexOf(name) >= 0) {
      if (P.casting.events.length < 24) P.casting.events.push({ event: name, data: d || {} });
    }
    if (WATCHED.indexOf(name) >= 0) render(false);
  }

  function startPoll() {
    if (P.pollTimer) return;
    // 目標選取／怪物死亡不一定有事件，開著面板時用輕量輪詢補上（簽章相同就不重建 DOM）。
    P.pollTimer = setInterval(function () { if (P.tab && inWorld()) render(false); }, 700);
  }

  function tryInit() {
    var W = wb();
    if (!W || !W.active) { setTimeout(tryInit, 150); return; }
    if (P.active) return;
    P.active = true;
    ensureMount();
    wrapSwitchTab();
    watchDrawer();
    startPoll();
    if (window.ClassicWhaleBridge && typeof window.ClassicWhaleBridge.on === 'function') {
      window.ClassicWhaleBridge.on('*', function (msg) {
        if (msg && msg.event) onBridgeEvent(msg.event, msg.data || {});
      });
    }
    // js/38 的 init 可能比本檔晚執行完 installHooks（它自己也是 tryInit 輪詢），
    // 因此在幾百毫秒內再確認一次 switchTab 已被包裝。
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (window.__WBP_SWITCH_WRAPPED__ || tries > 20) { clearInterval(t); return; }
      wrapSwitchTab();
    }, 150);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tryInit);
  else tryInit();
})();
