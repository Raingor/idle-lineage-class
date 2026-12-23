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
    skillLock: {},         // skillId -> true（RPC 進行中）
    using: {},             // objectId -> true（使用／穿脫 RPC 進行中）
    itemFb: {}             // objectId -> { text, cls }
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
    buff: { obj: '友方／自身', use: '增益／輔助', needTarget: false },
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
      ensureItemInfoStyle();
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
      return [it.objectId, it.name, it.equipped, num(it.count), num(it.descId)].join(':');
    }).join('|');
    var skills = (W.skills || []).map(function (sk) {
      return [sk.id, sk.name, num(sk.mpConsume), sk.target || ''].join(':');
    }).join('|');
    var t = validTarget();
    var state = [
      P.tab, P.tab === 'skill' ? num(W.self && W.self.mp) : '',
      P.tab === 'items' ? num(W.self && W.self.weightPct) : '', num(W.self && W.self.intel),
      t ? String(W.targetUid) : '-',
      Object.keys(P.openDetail).sort().join(','),
      Object.keys(P.pendingDrop).sort().join(','),
      Object.keys(P.dropping).sort().join(','),
      Object.keys(P.castFb).sort().join(','),
      Object.keys(P.skillLock).sort().join(','),
      Object.keys(P.using).sort().join(','),
      Object.keys(P.itemFb).sort().join(','),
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
  function ensureItemInfoStyle() {
    if ($('wb-item-info-style')) return;
    var st = document.createElement('style');
    st.id = 'wb-item-info-style';
    st.textContent = ''
      + 'body.wb-mode #wb-panel .wbp-row{position:relative;}'
      + 'body.wb-mode #wb-panel .wbp-main-txt{display:flex;flex-direction:column;min-width:0;gap:1px;flex:1 1 auto;}'
      + 'body.wb-mode #wb-panel .wbp-tags{font-size:10px;line-height:1.35;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
      + 'body.wb-mode #wb-panel .wbp-eq{font-size:10px;line-height:1.5;padding:0 4px;border:1px solid #b89243;border-radius:3px;color:#fde68a;background:#3f2a0c;white-space:nowrap;flex:0 0 auto;}'
      + 'body.wb-mode #wb-panel .wbp-bag-stats{padding:2px 8px 3px;border-bottom:1px solid #3b3428;background:rgba(30,41,59,.35);color:#cbd5e1;font-size:11px;line-height:1.45;display:flex;flex-wrap:wrap;gap:4px 10px;flex:0 0 auto;}'
      + 'body.wb-mode #wb-panel .wbp-bag-stats b{color:#fde68a;font-variant-numeric:tabular-nums;}'
      + 'body.wb-mode #wb-panel .wbp-tip{display:none;position:absolute;left:5px;right:5px;bottom:calc(100% + 4px);z-index:20;padding:5px 7px;border:1px solid #b89243;border-radius:5px;background:#1a120b;color:#e2e8f0;font-size:10.5px;line-height:1.45;white-space:normal;word-break:break-word;box-shadow:0 4px 14px rgba(0,0,0,.55);pointer-events:none;}'
      + 'body.wb-mode #wb-panel .wbp-row:hover .wbp-tip,body.wb-mode #wb-panel .wbp-row:focus-within .wbp-tip{display:block;}'
      + 'body.wb-mode #wb-panel .wbp-info{display:block;line-height:1.5;color:#cbd5e1;font-size:10.5px;}'
      + 'body.wb-mode #wb-panel .wbp-info-title{font-size:11px;font-weight:700;color:#fde68a;margin-bottom:3px;}'
      + 'body.wb-mode #wb-panel .wbp-info-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;margin-bottom:4px;color:#94a3b8;}'
      + 'body.wb-mode #wb-panel .wbp-info-grid b{color:#f1f5f9;font-weight:700;}'
      + 'body.wb-mode #wb-panel .wbp-info-sec{margin-top:4px;padding-top:4px;border-top:1px dashed #3f3a30;}'
      + 'body.wb-mode #wb-panel .wbp-info-sec>b{color:#fde68a;font-size:10.5px;}'
      + 'body.wb-mode #wb-panel .wbp-src{color:#94a3b8;font-size:9.5px;font-weight:400;}'
      + 'body.wb-mode #wb-panel .wbp-dash{color:#64748b;}'
      + 'body.wb-mode #wb-panel .wbp-stats{display:flex;flex-wrap:wrap;gap:2px 6px;margin-top:2px;}'
      + 'body.wb-mode #wb-panel .wbp-stat{display:inline-flex;gap:3px;padding:0 4px;border:1px solid #3f4b5b;border-radius:3px;background:rgba(30,41,59,.55);font-size:10px;color:#cbd5e1;}'
      + 'body.wb-mode #wb-panel .wbp-stat i{font-style:normal;color:#94a3b8;}'
      + 'body.wb-mode #wb-panel .wbp-stat b{color:#fde68a;font-weight:700;}'
      + 'body.wb-mode #wb-panel .wbp-cmp{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:3px;}'
      + 'body.wb-mode #wb-panel .wbp-cmp-col{border:1px solid #3f4b5b;border-radius:4px;padding:3px 5px;background:rgba(15,23,42,.45);min-width:0;}'
      + 'body.wb-mode #wb-panel .wbp-cmp-h{font-size:9.5px;color:#94a3b8;}'
      + 'body.wb-mode #wb-panel .wbp-cmp-nm{font-size:10.5px;font-weight:700;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
      + 'body.wb-mode #wb-panel .wbp-cmp-note{margin-top:2px;color:#94a3b8;}'
      + 'body.wb-mode #wb-panel .wbp-diff{margin-top:3px;color:#fde68a;font-size:10px;line-height:1.45;}'
      + 'body.wb-mode #wb-panel .wbp-use-note{font-size:10px;color:#94a3b8;line-height:1.4;margin-top:2px;}'
      + '@media (max-width:768px){body.wb-mode #wb-panel .wbp-row:has([data-wbp-use]){grid-template-columns:1fr;grid-template-areas:"main" "act" "detail";}}'
      + 'body.wb-mode #wb-panel .wbp-detail .wbp-risk{display:block;margin-top:4px;padding-top:4px;border-top:1px dashed #4b3f2a;}';
    document.head.appendChild(st);
  }

  function baseItemName(raw) {
    var s = String(raw == null ? '' : raw).trim();
    var guard = 0;
    while (guard++ < 8) {
      var changed = false;
      if (/\s*\(\$9\)$/.test(s)) { s = s.replace(/\s*\(\$9\)$/, '').trim(); changed = true; }
      if (/\s*\(\$117\)$/.test(s)) { s = s.replace(/\s*\(\$117\)$/, '').trim(); changed = true; }
      if (/\s*\(\d+\)$/.test(s)) { s = s.replace(/\s*\(\d+\)$/, '').trim(); changed = true; }
      if (/^[+-]\d+\s+/.test(s)) { s = s.replace(/^[+-]\d+\s+/, '').trim(); changed = true; }
      if (!changed) break;
    }
    return s;
  }

  function itemMeta(it) {
    if (!it) return null;
    if (it.meta && typeof it.meta === 'object') return it.meta;
    return null;
  }

  function metaForName(nm) { return null; }

  function metaIcon(meta, nm) {
    if (meta && meta.icon) {
      var parts = String(meta.icon).split('/');
      return 'assets/icons/' + parts.map(encodeURIComponent).join('/');
    }
    return itemIcon(nm);
  }

  function itemStatsMap(meta) {
    var out = {};
    if (meta && Array.isArray(meta.stats)) meta.stats.forEach(function (x) { if (x && x.label) out[x.label] = x; });
    return out;
  }

  function statsHtml(meta) {
    if (!meta || !Array.isArray(meta.stats) || !meta.stats.length) return '<span class="wbp-dash">—</span>';
    return meta.stats.map(function (x) {
      return '<span class="wbp-stat"><i>' + esc(x.label) + '</i><b>' + esc(x.v) + '</b></span>';
    }).join('');
  }

  function itemTipText(it, meta, nm, cnt) {
    var lines = [nm];
    lines.push('類別：' + (meta ? meta.category : '—'));
    lines.push('重量：' + (meta && meta.weight != null ? meta.weight : '—') + '（Classic 表）');
    lines.push('使用次數：' + (num(it.chargeCount) > 0 ? num(it.chargeCount) : '—'));
    if (meta && meta.description) lines.push(meta.description);
    if (meta && Array.isArray(meta.stats) && meta.stats.length) {
      lines.push(meta.stats.map(function (x) { return x.label + ' ' + x.v; }).join(' · '));
    }
    if (it.equipped) lines.push('狀態：裝備中');
    lines.push('堆疊 ×' + cnt);
    return lines.join('\n');
  }

  function compareHtml(it, meta, nm) {
    if (!meta || !meta.equip) return '';
    if (it.equipped) return '<div class="wbp-cmp-note">此物品目前裝備中（已裝備）。</div>';
    var slot = meta.slot;
    if (!slot) return '<div class="wbp-cmp-note">沒有可對應的部位（比對基準：—）。</div>';
    var other = null;
    inventoryList().forEach(function (x) {
      if (other || !x.equipped || String(x.objectId) === String(it.objectId)) return;
      var m = itemMeta(x);
      if (m && m.slot === slot) other = x;
    });
    if (!other) return '<div class="wbp-cmp-note">目前同部位沒有裝備（比對基準：—）。</div>';
    var om = itemMeta(other);
    var cur = itemStatsMap(om), nw = itemStatsMap(meta);
    var labels = [];
    Object.keys(nw).concat(Object.keys(cur)).forEach(function (l) { if (labels.indexOf(l) < 0) labels.push(l); });
    var diffs = [];
    labels.forEach(function (l) {
      var a = cur[l], b = nw[l];
      if (!a && !b) return;
      if ((a && a.n != null) || (b && b.n != null)) {
        var av = a && a.n != null ? a.n : null, bv = b && b.n != null ? b.n : null;
        if (av !== bv) {
          var d = (bv || 0) - (av || 0);
          diffs.push(esc(l) + ' ' + (av == null ? '—' : av) + ' → ' + (bv == null ? '—' : bv) + '（' + (d > 0 ? '+' : '') + d + '）');
        }
      } else {
        var as = a ? a.v : '—', bs = b ? b.v : '—';
        if (as !== bs) diffs.push(esc(l) + ' ' + esc(as) + ' → ' + esc(bs));
      }
    });
    var otherName = baseItemName(other.name || '未知物品');
    return '<div class="wbp-cmp">'
      + '<div class="wbp-cmp-col"><div class="wbp-cmp-h">目前裝備（Classic 表）</div><div class="wbp-cmp-nm">' + esc(otherName) + '</div><div class="wbp-stats">' + statsHtml(om) + '</div></div>'
      + '<div class="wbp-cmp-col"><div class="wbp-cmp-h">此物品（Classic 表）</div><div class="wbp-cmp-nm">' + esc(nm) + '</div><div class="wbp-stats">' + statsHtml(meta) + '</div></div>'
      + '</div><div class="wbp-diff">' + (diffs.length ? diffs.join('；') : '沒有可直接比較的差異（Classic 表）') + '</div>';
  }

  function itemInfoHtml(it, meta, nm, cnt) {
    var uses = num(it.chargeCount);
    var weight = meta && meta.weight != null ? String(meta.weight) : '—';
    var html = '<div class="wbp-info">'
      + '<div class="wbp-info-title">物品資訊</div>'
      + '<div class="wbp-info-grid">'
      + '<span>類別 <b>' + esc(meta ? meta.category : '—') + '</b></span>'
      + '<span>部位 <b>' + esc(meta ? meta.slotLabel : '—') + '</b></span>'
      + '<span>重量 <b>' + esc(weight) + '</b> <span class="wbp-src">Classic 表</span></span>'
      + '<span>使用次數 <b>' + (uses > 0 ? esc(uses) : '—') + '</b>' + (uses > 0 ? ' <span class="wbp-src">Whale</span>' : '') + '</span>'
      + '<span>裝備狀態 <b>' + (it.equipped ? '裝備中' : '未裝備') + '</b></span>'
      + '<span>堆疊數量 <b>×' + esc(cnt) + '</b></span>'
      + '</div>'
      + '<div class="wbp-info-sec"><b>說明</b><br>'
      + (meta && meta.description ? esc(meta.description) : '<span class="wbp-dash">—</span>')
      + (meta && meta.aliasOf ? ' <span class="wbp-src">（Classic 對照：' + esc(meta.aliasOf) + '）</span>' : '')
      + '</div>';
    if (meta && Array.isArray(meta.tags) && meta.tags.length) {
      html += '<div class="wbp-info-sec"><b>特性</b> ' + esc(meta.tags.join('、')) + '</div>';
    }
    html += '<div class="wbp-info-sec"><b>屬性加成</b> <span class="wbp-src">Classic 表，實際效果以 Whale 為準</span><div class="wbp-stats">' + statsHtml(meta) + '</div></div>';
    if (meta && meta.equip) {
      html += '<div class="wbp-info-sec"><b>裝備對比</b> <span class="wbp-src">Classic 表，僅供參考</span>' + compareHtml(it, meta, nm) + '</div>';
    }
    html += '</div>';
    return html;
  }

  function renderItems(host) {
    var all = inventoryList();
    var gold = goldTotal(all);
    var rows = all.filter(function (it) { return !isGold(it); });
    updateHeading('背包', rows.length + ' 項');
    var html = '';

    var goldObj = null;
    var knownWeight = 0, hasKnownWeight = false;
    all.forEach(function (it) {
      if (isGold(it)) { goldObj = it; return; }
      var m = itemMeta(it);
      if (m && m.weight != null) {
        hasKnownWeight = true;
        knownWeight += num(m.weight) * Math.max(1, num(it.count));
      }
    });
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
    var weightPct = wb().self && wb().self.weightPct != null ? num(wb().self.weightPct) : null;
    html += '<div class="wbp-bag-stats">'
      + '<span>負重 <b>' + (weightPct != null ? weightPct + '%' : '—') + '</b> <span class="wbp-src">Whale</span></span>'
      + '<span>容量 <b>—</b> <span class="wbp-src">Whale 未提供</span></span>'
      + '<span>靜態重量合計 <b>' + (hasKnownWeight ? knownWeight : '—') + '</b> <span class="wbp-src">Classic 表</span></span>'
      + '</div>';

    if (P.goldFb) html += '<div class="wbp-fb ' + esc(P.goldFb.cls) + '">' + esc(P.goldFb.text) + '</div>';

    html += '<div class="wbp-scroll">';
    if (!rows.length) {
      html += '<div class="wbp-empty"><b>背包是空的</b>'
        + '打怪掉落的物品會直接進背包，地面掉落要點擊後拾取。</div>';
    }
    rows.forEach(function (it) {
      var oid = String(it.objectId);
      var nm = baseItemName(String(it.name || '未知物品'));
      var cnt = num(it.count);
      var meta = itemMeta(it);
      var open = !!P.openDetail[oid];
      var tip = itemTipText(it, meta, nm, cnt);
      var tags = (meta ? meta.category : '—') + ' · 重量 ' + (meta && meta.weight != null ? meta.weight : '—') + ' · 次數 ' + (num(it.chargeCount) > 0 ? num(it.chargeCount) : '—');
      html += '<div class="wbp-row' + (P.pendingDrop[oid] ? ' wbp-pending' : '') + '" data-wbp-row="' + esc(oid) + '" title="' + esc(tip) + '">'
        + '<div class="wbp-row-main">' + iconHtml(metaIcon(meta, nm))
        + '<div class="wbp-main-txt"><span class="wbp-nm" title="' + esc(tip) + '">' + esc(nm) + '</span>'
        + '<span class="wbp-tags">' + esc(tags) + '</span></div>'
        + (it.equipped ? '<span class="wbp-eq">裝備中</span>' : '')
        + '<span class="wbp-ct">×' + cnt + '</span></div>'
        + '<div class="wbp-tip" role="tooltip">' + esc(tip) + '</div>'
        + '<div class="wbp-row-act">'
        + '<button type="button" class="wbp-btn" data-wbp-detail="' + esc(oid) + '" aria-expanded="' + (open ? 'true' : 'false') + '">詳情</button>';
      if (!P.pendingDrop[oid] && !P.dropping[oid] && !P.using[oid]) {
        var gear = meta ? !!meta.equip : [1,2,18,19,20,21,22,24,25,37,40,43,57].includes(it.useType);
        var usable = meta ? !!meta.usable : false;
        var tele = usable && meta && meta.kind === 'scroll' && /^(象牙塔瞬間移動卷軸|瞬間移動卷軸|全體傳送術的卷軸|魔法卷軸 \(指定傳送\))/.test(nm);
        if (tele) {
          html += '<select aria-label="傳送目的地" class="wbp-btn"><option value="">選擇目的地</option>';
          (wb().bookmarks || []).forEach(function (m) { html += '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>'; });
          html += '<option value="0">隨機傳送</option></select>';
        }
        if (gear && wb().equipmentSync) {
          html += '<button type="button" class="wbp-btn wbp-btn-gold" data-wbp-use="' + esc(oid) + '" data-wbp-kind="' + (it.equipped ? 'unequip' : 'equip') + '">' + (it.equipped ? '脫下' : '穿戴') + '</button>';
        } else if (tele) {
          html += '<button type="button" class="wbp-btn wbp-btn-gold" data-wbp-use="' + esc(oid) + '" data-wbp-kind="teleport">傳送</button>';
        } else if (usable) {
          html += '<button type="button" class="wbp-btn wbp-btn-gold" data-wbp-use="' + esc(oid) + '" data-wbp-kind="use">使用</button>';
        }
      } else if (P.using[oid]) {
        html += '<button type="button" class="wbp-btn" disabled>處理中…</button>';
      }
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
        + itemInfoHtml(it, meta, nm, cnt)
        + '<span class="wbp-risk">技術細節 · 物品原始欄位（S_InvList / S_AddItem）</span>'
        + '<b>objectId</b> ' + esc(oid) + ' · <b>descId</b> ' + num(it.descId)
        + ' · <b>useType</b> ' + esc(it.useType != null ? it.useType : '—')
        + '<br><b>invGfx</b> ' + esc(it.invGfx != null ? it.invGfx : '—')
        + ' · <b>bless</b> ' + esc(it.bless != null ? it.bless : '—')
        + ' · <b>chargeCount</b> ' + esc(it.chargeCount != null ? it.chargeCount : '—')
        + ' · <b>statusX</b> ' + esc(it.statusX != null ? it.statusX : '—')
        + ' · <b>count</b> ' + cnt
        + '</div>';
      if (P.itemFb[oid]) html += '<div class="wbp-fb ' + esc(P.itemFb[oid].cls) + '" style="grid-area:detail">' + esc(P.itemFb[oid].text) + '</div>';
      if (P.dropFb[oid]) html += '<div class="wbp-fb ' + esc(P.dropFb[oid].cls) + '" style="grid-area:detail">' + esc(P.dropFb[oid].text) + '</div>';
      html += '</div>';
    });
    html += '<div class="wbp-hint">操作結果由 Whale 伺服器確認；Classic 靜態表僅供名稱、圖示、說明與屬性對照。</div>';
    html += '</div>';
    host.innerHTML = html;
    bindItems(host);
  }

  function itemErrorText(res, kind) {
    if (!res) return '伺服器未確認操作，請核對背包與角色狀態。';
    switch (res.error) {
      case 'not_equipped': return '此物品目前未裝備，無法脫下。';
      case 'already_equipped': return '此物品已經裝備中。';
      case 'not_equipment': return '此物品不是可穿戴的裝備。';
      case 'item_not_found': return '背包中已找不到此物品。';
      case 'invalid_item_or_bookmark': return '目的地或物品無效，請重新選擇。';
      case 'send_failed': return '連線送出失敗，請稍後再試。';
      case 'no_confirmation': return '伺服器未確認操作，請核對背包與角色狀態。';
      case 'equip_rejected': return '伺服器未接受穿戴（可能是職業、等級、變身或裝備狀態限制）。';
      case 'unequip_rejected': return '伺服器未接受脫下（可能是詛咒或裝備狀態限制）。';
      default: return '操作沒有成立，請稍後再試。';
    }
  }

  function bindItems(host) {
    Array.prototype.slice.call(host.querySelectorAll('[data-wbp-use]')).forEach(function (button) {
      button.addEventListener('click', async function (e) {
        e.stopPropagation();
        var W = wb(), oid = button.getAttribute('data-wbp-use'), it = W && W.inventory && W.inventory[oid];
        if (!it || P.using[oid] || !inWorld()) return;
        var kind = button.getAttribute('data-wbp-kind') || 'use';
        var payload = { itemId: num(oid) };
        if (kind === 'teleport') {
          var marks = W.bookmarks || [];
          var sel = button.parentElement.querySelector('select');
          var choice = sel ? sel.value : '';
          var mark = marks.find(function (m) { return String(m.id) === choice; });
          if (!mark && choice !== '0') { P.itemFb[oid] = { text: '請先選擇目的地。', cls: 'wbp-fb-warn' }; render(true); return; }
          payload.mapId = mark ? mark.mapId : W.mapId;
          payload.bookmarkId = mark ? mark.id : 0;
          if (!window.confirm('確定消耗一張卷軸' + (mark ? '傳送至「' + mark.name + '」' : '隨機傳送') + '？')) return;
        }
        var beforeHp = num(W.self && W.self.hp), beforeMp = num(W.self && W.self.mp);
        P.using[oid] = true;
        delete P.itemFb[oid];
        render(true);
        try {
          var res;
          if (kind === 'equip') res = await rpc('equipItem', { itemId: num(oid) });
          else if (kind === 'unequip') res = await rpc('unequipItem', { itemId: num(oid) });
          else res = await rpc('useItem', payload);
          delete P.using[oid];
          if (res && res.ok) {
            if (res.item && W.inventory && W.inventory[oid]) {
              var cur = W.inventory[oid];
              Object.keys(res.item).forEach(function (k) { if (k !== 'meta') cur[k] = res.item[k]; });
            }
            var text;
            if (kind === 'equip') text = '已穿戴（Whale 確認）';
            else if (kind === 'unequip') text = '已脫下（Whale 確認）';
            else {
              var ch = res.character || {};
              var parts = ['已使用（Whale 確認）'];
              if (kind === 'teleport') parts = ['已傳送（Whale 確認）'];
              else if (ch.hp != null || ch.mp != null) parts.push('HP ' + beforeHp + '→' + num(ch.hp) + ' · MP ' + beforeMp + '→' + num(ch.mp));
              text = parts.join(' · ');
            }
            P.itemFb[oid] = { text: text, cls: 'wbp-fb-good' };
          } else {
            P.itemFb[oid] = { text: itemErrorText(res, kind), cls: 'wbp-fb-bad' };
          }
        } catch (err) {
          delete P.using[oid];
          P.itemFb[oid] = { text: '操作沒有成立，請稍後再試。', cls: 'wbp-fb-bad' };
        } finally {
          delete P.using[oid];
          render(true);
        }
      });
    });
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
        P.dropFb[oid] = { text: '丟棄沒有成功，請稍後再試。', cls: 'wbp-fb-bad' };
        render(true);
        return;
      }
      P.dropFb[oid] = { text: '已送出丟棄，等待伺服器回應。', cls: 'wbp-fb-good' };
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
        ? { text: '已送出丟棄 1 金幣，等待伺服器回應。', cls: 'wbp-fb-good' }
        : { text: '丟棄沒有成功，請稍後再試。', cls: 'wbp-fb-bad' };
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
    if (P.skillLock[id]) return { ok: false, why: '正在施放，請稍候' };
    if (!tgt) return { ok: false, why: '這個技能的施放對象無法判定，先不開放施放' };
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
      html += '<div class="wbp-empty"><b>這個角色還沒有學到技能</b>'
        + '技能清單由伺服器提供；沒有資料時不顯示任何推測技能。</div>';
    }
    list.forEach(function (sk) {
      var id = num(sk.id);
      var nm = String(sk.name || '未知技能');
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
        + (fb ? '<div class="wbp-fb ' + esc(fb.cls) + '">' + esc(fb.text) + (fb.detail ? '<details class="wb-details"><summary>施放詳情</summary>' + esc(fb.detail) + '</details>' : '') + '</div>' : '')
        + '</div>';
    });
    html += '<div class="wbp-hint">魔力消耗與施放對象由伺服器判定；送出後按鈕會鎖定，直到伺服器回應為止。</div>';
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
          text: '技能沒有成立，請稍後再試。', detail: uniq.join(' / '),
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

      var msgs = [];
      (res.messages || []).forEach(function (m) { msgs.push(msgText(m)); });
      cap.forEach(function (e) { if (e.event === 'serverMessage' || e.event === 'redMessage') msgs.push(msgText(e.data)); });
      var uniq2 = msgs.filter(function (v, i) { return msgs.indexOf(v) === i; });

      P.castFb[id] = { text: parts.join(' · '), detail: 'Whale 回報：' + evKeys.join('、') + ' ' + uniq2.join(' / '), cls: 'wbp-fb-good' };
      render(true);
    });
  }

  // ── 事件／輪詢 ──────────────────────────────────────────────────────────
  var WATCHED = ['inventory', 'itemAdd', 'itemRemove', 'itemCount', 'equipment', 'itemName', 'skillList', 'mp', 'hp',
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
