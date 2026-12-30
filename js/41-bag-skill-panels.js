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
    itemFb: {},            // objectId -> { text, cls }
    quickJunk: false, quickSel: {}, itemSort: 'category', notice: null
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
      P.notice = null;
      P.quickJunk = false; P.quickSel = {};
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
    var sc2 = content.querySelector('.wbp-scroll');
    if (sc2) sc2.scrollTop = scrollTop;
  }

  function headHtml() {
    // CLASSIC-FIRST：不再顯示 whale 自製標題列；面板外框與關閉鈕沿用 #tab-content-panel。
    return '<div class="wbp-head" hidden></div>';
  }

  function updateHeading(title, count) { /* no custom heading in classic UI */ }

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

  // 背包/物品視窗的強化值：經典模式用 it.en；Whale 模式的強化值在伺服器傳來的物品名稱前綴
  // （如「+4 修練者皮頭盔 ($117)」／「+6 象牙塔魔杖 ($9)」），這裡在 it.en 缺省時由名稱解析，
  // 讓背包格角標與物品視窗能顯示實際強化值。
  function itemEnchant(it) {
    if (!it) return 0;
    if (it.en != null && it.en !== '') return num(it.en);
    var m = /^\s*([+-]\d+)\s+/.exec(String(it.name || ''));
    return m ? num(m[1]) : 0;
  }
  function displayItemName(it) {
    var nm = baseItemName(String((it && it.name) || '未知物品'));
    var en = itemEnchant(it);
    if (en > 0) return '+' + en + ' ' + nm;
    if (en < 0) return en + ' ' + nm;
    return nm;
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
      + '<span>強化 <b>' + (itemEnchant(it) !== 0 ? esc((itemEnchant(it) > 0 ? '+' : '') + itemEnchant(it)) : '—') + '</b></span>'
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

  function noticeHtml() {
    if (!P.notice) return '';
    return '<div class="wb-classic-notice ' + esc(P.notice.cls || '') + '">' + esc(P.notice.text || '') + '</div>';
  }
  function metaForItem(it) {
    var m = itemMeta(it);
    return m || {};
  }
  function cellIconHtml(it, nm, meta) {
    var ic = metaIcon(meta, nm);
    return ic ? '<img src="' + esc(ic) + '" alt="" draggable="false" loading="lazy">' : '';
  }
  function fillCells(html, count) {
    var used = count || 0;
    var empties = '';
    for (var i = used; i < 24; i++) empties += '<div class="classic-grid-empty" aria-hidden="true"></div>';
    return html + empties;
  }

  // ── CLASSIC 物品視窗（沿用 #item-modal 版面）─────────────────────────────
  function closeItemModal() {
    var modal = $('item-modal');
    if (modal) modal.classList.add('hidden');
  }
  function openClassicItemModal(oid) {
    var W = wb(); var it = W && W.inventory && W.inventory[String(oid)];
    if (!it) return;
    var modal = $('item-modal'); if (!modal) return;
    var nm = baseItemName(String(it.name || '未知物品'));
    var shownName = displayItemName(it);
    var meta = metaForItem(it);
    var cnt = num(it.count);
    var uses = num(it.chargeCount);
    var icon = metaIcon(meta, nm);
    var nameEl = $('modal-item-name');
    if (nameEl) nameEl.innerHTML = '<div class="flex items-center">'
      + (icon ? '<img src="' + esc(icon) + '" alt="" class="w-8 h-8 mr-2 object-contain pointer-events-none">' : '')
      + '<span>' + esc(shownName) + '</span></div><span class="text-base text-slate-400">×' + cnt + '</span>';
    var desc = $('modal-item-desc');
    var info = itemInfoHtml(it, meta, nm, cnt);
    if (desc) desc.innerHTML = info;
    var cmp = $('modal-compare'); if (cmp) { cmp.innerHTML = ''; cmp.classList.add('hidden'); }
    var act = $('modal-actions'); if (!act) { modal.classList.remove('hidden'); return; }
    var buttons = '';
    // metaForItem() 對未收錄於 Classic 靜態目錄的 Whale 物品會回傳空物件；
    // 此時改以伺服器 useType（武器/防具類型）判斷是否可裝備，避免真裝備被誤判成不可穿脫。
    var gear = (meta && typeof meta.equip === 'boolean') ? meta.equip : [1,2,18,19,20,21,22,24,25,37,40,43,57].indexOf(it.useType) >= 0;
    var usable = meta ? !!meta.usable : false;
    var tele = usable && meta && meta.kind === 'scroll' && /^(象牙塔瞬間移動卷軸|瞬間移動卷軸|全體傳送術的卷軸|魔法卷軸 \(指定傳送\))/.test(nm);
    if (gear && W.equipmentSync) {
      buttons += '<button type="button" class="col-span-2 w-full btn border-blue-700 bg-blue-900 hover:bg-blue-800 text-blue-100 py-3 text-lg font-bold" id="wb-modal-use" data-kind="' + (it.equipped ? 'unequip' : 'equip') + '">' + (it.equipped ? '卸除' : '裝備') + '</button>';
    } else if (usable) {
      buttons += '<button type="button" class="col-span-2 w-full btn border-green-700 bg-emerald-800 hover:bg-emerald-700 text-green-100 py-3 text-lg font-bold" id="wb-modal-use" data-kind="' + (tele ? 'teleport' : 'use') + '">' + (tele ? '使用卷軸' : '使用') + '</button>';
    }
    buttons += '<button type="button" class="col-span-2 w-full btn border-orange-700 bg-orange-950 hover:bg-orange-900 text-orange-100 py-3 text-lg font-bold" id="wb-modal-drop">丟棄 1 個</button>';
    if (it.equipped) buttons += '<div class="col-span-2 text-xs text-amber-200">目前裝備中</div>';
    buttons += '<div class="col-span-2 text-xs text-slate-400">物品名稱、圖示、說明與屬性沿用 Classic 資料表；實際穿戴／使用／丟棄以 Whale 伺服器回包為準。</div>';
    act.innerHTML = buttons;
    var useBtn = act.querySelector('#wb-modal-use');
    if (useBtn) useBtn.addEventListener('click', function () {
      var kind = useBtn.getAttribute('data-kind');
      if (kind === 'teleport') {
        var marks = W.bookmarks || [];
        if (!marks.length) { P.notice = { text: '目前沒有可傳送的目的地書籤。', cls: 'bad' }; closeItemModal(); render(true); return; }
        var names = marks.map(function (m, idx) { return (idx + 1) + '. ' + m.name; }).join('\n');
        var pick = window.prompt('選擇傳送目的地（輸入編號）：\n' + names);
        if (!pick) return;
        var idx = num(pick) - 1;
        if (!marks[idx]) { P.notice = { text: '目的地無效。', cls: 'bad' }; render(true); return; }
        performItemUse(oid, 'teleport', { itemId: num(oid), mapId: marks[idx].mapId, bookmarkId: marks[idx].id });
        closeItemModal(); return;
      }
      performItemUse(oid, kind, { itemId: num(oid) });
      closeItemModal();
    });
    var dropBtn = act.querySelector('#wb-modal-drop');
    if (dropBtn) dropBtn.addEventListener('click', function () {
      closeItemModal();
      doDrop(String(oid));
    });
    var closeBtn = modal.querySelector('button[onclick="closeModal()"]');
    if (closeBtn) closeBtn.onclick = function (e) { e.preventDefault(); closeItemModal(); };
    modal.classList.remove('hidden');
    modal.style.zIndex = '70';
  }
  window.__wbItemUI = { open: openClassicItemModal, close: closeItemModal };

  function performItemUse(oid, kind, payload) {
    var W = wb(); if (!W || P.using[oid] || !inWorld()) return;
    var it = W.inventory && W.inventory[oid]; if (!it) return;
    var beforeHp = num(W.self && W.self.hp), beforeMp = num(W.self && W.self.mp);
    P.using[oid] = true;
    delete P.itemFb[oid];
    render(true);
    function finish(text, cls) {
      delete P.using[oid];
      P.notice = { text: text, cls: cls };
      render(true);
    }
    var p;
    if (kind === 'equip') p = rpc('equipItem', { itemId: num(oid) });
    else if (kind === 'unequip') p = rpc('unequipItem', { itemId: num(oid) });
    else p = rpc('useItem', payload || { itemId: num(oid) });
    Promise.resolve(p).then(function (res) {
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
          var parts = [kind === 'teleport' ? '已傳送（Whale 確認）' : '已使用（Whale 確認）'];
          if (kind !== 'teleport' && (ch.hp != null || ch.mp != null)) parts.push('HP ' + beforeHp + '→' + num(ch.hp) + ' · MP ' + beforeMp + '→' + num(ch.mp));
          text = parts.join(' · ');
        }
        finish(text, 'good');
      } else {
        finish(itemErrorText(res, kind), 'bad');
      }
    }).catch(function () { finish('操作沒有成立，請稍後再試。', 'bad'); });
  }

  function renderItems(host) {
    var all = inventoryList();
    var gold = goldTotal(all);
    var rows = all.filter(function (it) { return !isGold(it); });
    var W = wb();
    if (P.itemSort === 'name') rows.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''),'zh-Hant');});
    else if (P.itemSort === 'quality') rows.sort(function(a,b){return itemEnchant(b)-itemEnchant(a) || num(a.objectId)-num(b.objectId);});
    var cells = '';
    rows.forEach(function (it) {
      var oid = String(it.objectId);
      var nm = baseItemName(String(it.name || '未知物品'));
      var meta = metaForItem(it);
      var cnt = num(it.count);
      var en = itemEnchant(it);
      var corner = en > 0 ? ('+' + en) : (cnt > 1 ? cnt.toLocaleString() : '');
      var badge = it.equipped ? '<span class="classic-equipped-badge" aria-hidden="true">E</span>' : '';
      var checked = P.quickJunk && P.quickSel[oid] ? ' checked' : '';
      cells += '<div class="list-item tip-host text-base bg-slate-800 rounded mb-1 wbp-row' + (it.equipped ? ' wbp-eqitem' : '') + '"'
        + ' data-wbp-row="' + esc(oid) + '" data-object-id="' + esc(oid) + '" data-wbp-item="' + esc(oid) + '" tabindex="0" role="button"'
        + ' title="' + esc(displayItemName(it)) + '">'
        + '<div class="classic-icon-box">' + cellIconHtml(it, nm, meta)
        + badge
        + (corner ? '<span class="classic-icon-corner-value ' + (en > 0 ? 'is-enhance' : 'is-count') + '">' + esc(corner) + '</span>' : '')
        + '</div>'
        + '<div class="classic-name-box"><span class="classic-slot-name">' + esc(nm) + '</span></div>'
        + (P.quickJunk ? '<input type="checkbox" class="wb-qj-check" data-wb-qj="' + esc(oid) + '"' + checked + '>' : '')
        + '</div>';
    });
    var qjHeader;
    if (P.quickJunk) {
      qjHeader = '<div class="classic-list-toolbar sticky"><div class="wb-qj-bar">'
        + '<button type="button" class="btn" data-wb-qj-cancel>取消</button>'
        + '<button type="button" class="btn wb-qj-ok" data-wb-qj-confirm>確認</button>'
        + '<label><input type="checkbox" data-wb-qj-all> 全選</label></div></div>';
    } else {
      qjHeader = '<div class="classic-list-toolbar sticky"><button type="button" class="btn wb-quick-btn wb-quick-junk" data-wb-qj-start>🗑️ 快速廢品</button></div>';
    }
    var html = '<div class="classic-inventory-tab wb-classic-items">'
      + qjHeader
      + noticeHtml()
      + '<div class="classic-inventory-shell">'
      + '<div class="classic-inventory-viewport">' + fillCells(cells, rows.length) + '</div>'
      + '<button type="button" class="classic-inventory-scroll classic-inventory-scroll-up" aria-label="向上捲動"></button>'
      + '<button type="button" class="classic-inventory-scroll classic-inventory-scroll-down" aria-label="向下捲動"></button>'
      + '<div class="classic-sort-wrap"><button type="button" class="classic-sort-button" title="整理背包" aria-label="整理背包">↕</button>'
      + '<div class="classic-sort-menu"><button type="button" data-wb-sort="category">分類整理</button><button type="button" data-wb-sort="name">名稱整理</button><button type="button" data-wb-sort="quality">品質整理</button></div></div>'
      + '</div>'
      + '</div>';
    host.innerHTML = html;
    bindClassicItems(host);
  }

  function bindClassicItems(host) {
    var view = host.querySelector('.classic-inventory-viewport');
    var shell = host.querySelector('.classic-inventory-shell');
    var up = host.querySelector('.classic-inventory-scroll-up');
    var down = host.querySelector('.classic-inventory-scroll-down');
    if (view && up) up.addEventListener('click', function () { view.scrollBy({ top: -Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    if (view && down) down.addEventListener('click', function () { view.scrollBy({ top: Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    var sortBtn = host.querySelector('.classic-sort-button');
    var sortMenu = host.querySelector('.classic-sort-menu');
    if (sortBtn && sortMenu) {
      sortBtn.addEventListener('click', function (e) { e.stopPropagation(); sortMenu.classList.toggle('open'); });
    }
    Array.prototype.slice.call(host.querySelectorAll('[data-wb-sort]')).forEach(function (b) {
      b.addEventListener('click', function () { P.itemSort = b.getAttribute('data-wb-sort') || 'category'; P.quickJunk = false; P.quickSel = {}; render(true); });
    });
    Array.prototype.slice.call(host.querySelectorAll('.classic-inventory-viewport > .list-item')).forEach(function (cell) {
      cell.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.wb-qj-check')) return;
        if (P.quickJunk) {
          var oid = cell.getAttribute('data-object-id');
          if (P.quickSel[oid]) delete P.quickSel[oid]; else P.quickSel[oid] = true;
          render(true);
          return;
        }
        openClassicItemModal(cell.getAttribute('data-object-id'));
      });
    });
    var qs = host.querySelector('[data-wb-qj-start]'); if (qs) qs.addEventListener('click', function () { P.quickJunk = true; P.quickSel = {}; P.notice = null; render(true); });
    var qc = host.querySelector('[data-wb-qj-cancel]'); if (qc) qc.addEventListener('click', function () { P.quickJunk = false; P.quickSel = {}; render(true); });
    var qa = host.querySelector('[data-wb-qj-all]'); if (qa) qa.addEventListener('change', function () {
      P.quickSel = {};
      if (qa.checked) Array.prototype.slice.call(host.querySelectorAll('.classic-inventory-viewport > .list-item')).forEach(function (c) { P.quickSel[c.getAttribute('data-object-id')] = true; });
      render(true);
    });
    var qok = host.querySelector('[data-wb-qj-confirm]'); if (qok) qok.addEventListener('click', function () {
      var n = Object.keys(P.quickSel).length;
      P.quickJunk = false; P.quickSel = {};
      P.notice = { text: n ? ('已選取 ' + n + ' 件；Whale 目前未提供「快速廢品」標記 API（CHECK），物品未被丟棄或出售。') : '未選取物品。', cls: n ? 'warn' : 'info' };
      render(true);
    });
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
        P.notice = { text: '丟棄沒有成功，請稍後再試。', cls: 'bad' };
        render(true);
        return;
      }
      P.dropFb[oid] = { text: '已送出丟棄，等待伺服器回應。', cls: 'wbp-fb-good' };
      P.notice = { text: '已送出丟棄，等待伺服器回應。', cls: 'good' };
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

  function openClassicSkillModal(id) {
    var W = wb(); if (!W) return;
    var sk = null;
    (W.skills || []).forEach(function (x) { if (num(x.id) === num(id)) sk = x; });
    if (!sk) return;
    var modal = $('item-modal'); if (!modal) return;
    var nm = String(sk.name || '未知技能');
    var tgt = TARGET_LABEL[sk.target] || null;
    var gate = skillGate(sk);
    var need = mpNeed(sk);
    var nameEl = $('modal-item-name');
    var icon = skillIcon(nm);
    if (nameEl) nameEl.innerHTML = '<div class="flex items-center">'
      + (icon ? '<img src="' + esc(icon) + '" alt="" class="w-8 h-8 mr-2 object-contain pointer-events-none">' : '')
      + '<span>' + esc(nm) + '</span></div><span class="text-base text-slate-400">MP ' + (sk.mpConsume != null ? num(sk.mpConsume) : '?') + '</span>';
    var desc = $('modal-item-desc');
    if (desc) desc.innerHTML = '<div class="wbp-info">'
      + '<div class="wbp-info-grid">'
      + '<span>類型 <b>' + esc(sk.type || '—') + '</b></span>'
      + '<span>對象 <b>' + esc(tgt ? tgt.obj : '未對應') + '</b></span>'
      + '<span>用途 <b>' + esc(tgt ? tgt.use : '未定，不臆測') + '</b></span>'
      + '<span>MP 消耗 <b>' + esc(sk.mpConsume != null ? num(sk.mpConsume) : '?') + '</b></span>'
      + '</div>'
      + (gate.ok ? '' : '<div class="text-amber-300 font-bold">' + esc(gate.why) + '</div>')
      + '</div>';
    var cmp = $('modal-compare'); if (cmp) { cmp.innerHTML = ''; cmp.classList.add('hidden'); }
    var act = $('modal-actions');
    if (act) {
      act.innerHTML = '<button type="button" class="col-span-2 w-full btn border-blue-700 bg-blue-900 hover:bg-blue-800 text-blue-100 py-3 text-lg font-bold" id="wb-modal-cast"' + (gate.ok ? '' : ' disabled') + '>施放</button>'
        + '<div class="col-span-2 text-xs text-slate-400">魔力消耗與施放對象由 Whale 伺服器判定；送出後鎖定直到伺服器回應。</div>';
      var cb = act.querySelector('#wb-modal-cast');
      if (cb) cb.addEventListener('click', function () {
        closeItemModal();
        doCast(num(id));
      });
    }
    var closeBtn = modal.querySelector('button[onclick="closeModal()"]');
    if (closeBtn) closeBtn.onclick = function (e) { e.preventDefault(); closeItemModal(); };
    modal.classList.remove('hidden');
    modal.style.zIndex = '70';
  }

  function renderSkills(host) {
    var list = skillRows();
    var W = wb();
    var cells = '';
    list.forEach(function (sk) {
      var id = num(sk.id), nm = String(sk.name || '未知技能');
      var icon = skillIcon(nm);
      var gate = skillGate(sk);
      var dim = gate.ok ? '' : ' classic-skill-unavailable';
      cells += '<div class="classic-skill-cell tip-host' + dim + '" data-wbp-skill="' + esc(id) + '" data-wbp-skill-id="' + esc(id) + '" title="' + esc(nm) + '（MP ' + (sk.mpConsume != null ? num(sk.mpConsume) : '?') + '）" role="button" tabindex="0">'
        + (icon ? '<img src="' + esc(icon) + '" alt="' + esc(nm) + '" draggable="false">' : '<span class="wb-skill-initial">' + esc(nm.charAt(0)) + '</span>')
        + '</div>';
    });
    for (var i = list.length; i < 24; i++) cells += '<div class="classic-skill-cell classic-skill-empty"></div>';
    var sp = W.self && W.self.sp != null ? num(W.self.sp) : '—';
    var mr = W.self && W.self.mr != null ? num(W.self.mr) : '—';
    var html = '<div class="classic-skill-window wb-classic-skill">'
      + '<div class="classic-skill-heading">已習得技能（' + list.length + '）</div>'
      + '<div class="classic-skill-tier-strip" style="background-image:url(\'assets/ui/skill-level/539.png\')"></div>'
      + '<div class="classic-skill-grid-scroll"><div class="classic-skill-grid">' + cells + '</div></div>'
      + '<button type="button" class="classic-skill-scroll classic-skill-scroll-up" aria-label="技能向上捲動"></button>'
      + '<button type="button" class="classic-skill-scroll classic-skill-scroll-down" aria-label="技能向下捲動"></button>'
      + '<div class="classic-skill-stat classic-skill-stat-sp">' + esc(sp) + '</div>'
      + '<div class="classic-skill-stat classic-skill-stat-mr">' + esc(mr) + '</div>'
      + '</div>'
      + noticeHtml();
    host.innerHTML = html;
    bindClassicSkills(host);
  }

  function bindClassicSkills(host) {
    var view = host.querySelector('.classic-skill-grid-scroll');
    var up = host.querySelector('.classic-skill-scroll-up');
    var down = host.querySelector('.classic-skill-scroll-down');
    if (view && up) up.addEventListener('click', function () { view.scrollBy({ top: -Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    if (view && down) down.addEventListener('click', function () { view.scrollBy({ top: Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    Array.prototype.slice.call(host.querySelectorAll('.classic-skill-cell[data-wbp-skill-id]')).forEach(function (cell) {
      cell.addEventListener('click', function () { openClassicSkillModal(cell.getAttribute('data-wbp-skill-id')); });
    });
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
    if (!gate.ok) { P.castFb[id] = { text: gate.why, cls: 'wbp-fb-warn' }; P.notice = { text: gate.why, cls: 'warn' }; render(true); return; }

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
      // 通知 js/38：施法期間暫停雙擊鎖定的自動攻擊，回包後續攻（目標不變）。
      if (typeof W.autoAttackCastBegin === 'function') W.autoAttackCastBegin();
    } catch (e) {}
    render(true);

    rpc('castSkill', payload).then(function (res) {
      try { if (typeof W.autoAttackCastEnd === 'function') W.autoAttackCastEnd(); } catch (e) {}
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
        P.notice = { text: '技能沒有成立，請稍後再試。' + (uniq.length ? '（' + uniq.join(' / ') + '）' : ''), cls: 'bad' };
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
      P.notice = { text: parts.join(' · ') + (uniq2.length ? ' · ' + uniq2.join(' / ') : ''), cls: 'good' };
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
