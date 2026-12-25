/*
 * 44-wb-classic-panels.js — CLASSIC-FIRST 面板復原（僅 bridge 模式 / window.__whaleMode.active）
 *
 * 以 idle-lineage-class-3 原版（js/19-equipment-window.js 的 PAGE_SLOTS／原版裝備底圖
 * public/assets/login/EQ UI/<性別><職業>.png／原版 E 標識與負重列）為基準，在 /play/ 右側
 * 抽屜呈現可實際操作的裝備、武器、防具、統計/存檔、社交、血盟、收藏、自動販賣面板。
 *
 * 資料一律讀 window.__whaleMode 的 Whale 權威鏡像（WB.inventory / WB.self / WB.skills /
 * WB.entities），穿脫只呼叫 whale-bridge 既有 equipItem/unequipItem RPC，不自行結算、
 * 不推測 Whale 未提供的規則；原版單機模組（player / DB.eq）不在 bridge 模式使用。
 */
(function () {
  'use strict';
  if (window.__WBCP_LOADED__) return;
  window.__WBCP_LOADED__ = true;

  // 原版 js/19 PAGE_SLOTS（第 1 頁 19 槽、第 2 頁席琳遺骸/魔眼 9 槽）
  var PAGE_SLOTS = [
    [
      { k: 'helm', x: 50.0, y: 15.81, w: 19.67, h: 8.82 },
      { k: 'ear1', x: 19.4, y: 18.01, w: 19.67, h: 8.82 },
      { k: 'ear2', x: 80.1, y: 18.01, w: 19.67, h: 8.82 },
      { k: 'amulet', x: 50.0, y: 33.46, w: 19.67, h: 8.82 },
      { k: 'gloves', x: 19.4, y: 31.50, w: 19.67, h: 8.82 },
      { k: 'cloak', x: 80.1, y: 31.50, w: 19.67, h: 8.82 },
      { k: 'tshirt', x: 50.0, y: 42.77, w: 19.67, h: 8.82 },
      { k: 'wpn', x: 19.4, y: 44.98, w: 19.67, h: 8.82 },
      { k: 'shield', alt: 'offwpn', x: 80.1, y: 44.98, w: 19.67, h: 8.82 },
      { k: 'armor', x: 50.0, y: 52.08, w: 19.67, h: 8.82 },
      { k: 'ring1', x: 19.4, y: 58.46, w: 19.67, h: 8.82 },
      { k: 'ring2', x: 80.1, y: 58.46, w: 19.67, h: 8.82 },
      { k: 'belt', x: 50.0, y: 63.36, w: 19.67, h: 8.82 },
      { k: 'ring3', x: 19.4, y: 67.77, w: 19.67, h: 8.82 },
      { k: 'ring4', x: 80.1, y: 67.77, w: 19.67, h: 8.82 },
      { k: 'shin', x: 50.0, y: 72.67, w: 19.67, h: 8.82 },
      { k: 'boots', x: 50.0, y: 81.99, w: 19.67, h: 8.82 },
      { k: 'doll', x: 19.4, y: 80.76, w: 19.67, h: 8.82 },
      { k: 'arrow', x: 80.1, y: 80.76, w: 19.67, h: 8.82 }
    ],
    [
      { k: 'eye', x: 19.4, y: 15.81, w: 19.67, h: 8.82 },
      { k: 'rem_eye', x: 50.0, y: 15.81, w: 19.67, h: 8.82 },
      { k: 'rem_blood', x: 80.1, y: 31.50, w: 19.67, h: 8.82 },
      { k: 'rem_scale', x: 50.0, y: 52.08, w: 19.67, h: 8.82 },
      { k: 'rem_bone', x: 19.4, y: 31.50, w: 19.67, h: 8.82 },
      { k: 'rem_fang', x: 80.1, y: 44.98, w: 19.67, h: 8.82 },
      { k: 'rem_heart', x: 50.0, y: 63.36, w: 19.67, h: 8.82 },
      { k: 'rem_flesh', x: 50.0, y: 81.99, w: 19.67, h: 8.82 },
      { k: 'rem_claw', x: 19.4, y: 44.98, w: 19.67, h: 8.82 }
    ]
  ];
  var SLOT_LABEL = {
    helm: '頭盔', ear1: '耳環', ear2: '耳環', amulet: '項鍊', gloves: '手套', cloak: '斗篷',
    tshirt: 'T恤', wpn: '武器', shield: '盾牌', armor: '盔甲', ring1: '戒指', ring2: '戒指',
    belt: '腰帶', ring3: '戒指', ring4: '戒指', shin: '護脛', boots: '靴子', doll: '魔法娃娃',
    arrow: '箭矢', eye: '魔眼', rem_eye: '遺骸：眼', rem_blood: '遺骸：血', rem_scale: '遺骸：鱗',
    rem_bone: '遺骸：骨', rem_fang: '遺骸：牙', rem_heart: '遺骸：心', rem_flesh: '遺骸：肉', rem_claw: '遺骸：爪'
  };
  var SLOT_TO_KEY = {
    weapon: 'wpn', shield: 'shield', helm: 'helm', amulet: 'amulet', gloves: 'gloves',
    cloak: 'cloak', tshirt: 'tshirt', armor: 'armor', belt: 'belt', shin: 'shin',
    boots: 'boots', doll: 'doll', eye: 'eye', rem_eye: 'rem_eye', rem_blood: 'rem_blood',
    rem_scale: 'rem_scale', rem_bone: 'rem_bone', rem_fang: 'rem_fang', rem_heart: 'rem_heart',
    rem_flesh: 'rem_flesh', rem_claw: 'rem_claw'
  };
  var KEY_CN = { royal: '王族', knight: '騎士', elf: '妖精', mage: '法師', dark: '黑妖', dragon: '龍騎', illusion: '幻術', warrior: '戰士' };
  var FOLDERS = ['weapons', 'armors', 'accessories', 'items'];

  var CP = { tab: null, page: 0, selected: null, sig: '', msg: null, poll: null, wrapped: false };
  window.__wbClassicPanels = CP;

  function $(id) { return document.getElementById(id); }
  function wb() { return window.__whaleMode || null; }
  function inWorld() { var W = wb(); return !!(W && W.active && W.inWorld); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function iconIdx() { return window.WB_ICON_INDEX || null; }
  function baseName(raw) {
    var s = String(raw == null ? '' : raw).trim();
    for (var g = 0; g < 6; g++) {
      var before = s;
      s = s.replace(/\s*\(\$9\)$/, '').replace(/\s*\(\$117\)$/, '').replace(/\s*\(\d+\)$/, '').replace(/^[+-]\d+\s+/, '').trim();
      if (s === before) break;
    }
    return s;
  }
  function iconFor(it) {
    var m = it && it.meta;
    if (m && m.icon) {
      return 'assets/icons/' + String(m.icon).split('/').map(encodeURIComponent).join('/');
    }
    var idx = iconIdx(), nm = baseName(it && it.name);
    if (!idx || !nm) return null;
    for (var i = 0; i < FOLDERS.length; i++) {
      var list = idx[FOLDERS[i]];
      if (list && list[nm]) return 'assets/icons/' + FOLDERS[i] + '/' + encodeURIComponent(nm) + '.png';
    }
    return null;
  }
  function invList() {
    var W = wb(); if (!W || !W.inventory) return [];
    var out = [];
    Object.keys(W.inventory).forEach(function (k) { var it = W.inventory[k]; if (it && it.objectId != null) out.push(it); });
    out.sort(function (a, b) { return num(a.objectId) - num(b.objectId); });
    return out;
  }
  function isGold(it) { return /金幣|adena/i.test((it && it.name) || ''); }
  function rpc(method, payload) {
    if (!window.ClassicWhaleBridge || typeof window.ClassicWhaleBridge.invoke !== 'function') return Promise.resolve({ ok: false, error: 'bridge_not_ready' });
    try { return Promise.resolve(window.ClassicWhaleBridge.invoke(method, payload || {})); } catch (e) { return Promise.resolve({ ok: false, error: String(e && e.message || e) }); }
  }

  // 依原版 PAGE_SLOTS 將已裝備物品映射到槽位（多槽：耳環 2、戒指 4）
  function slotAssignment() {
    var map = {};
    invList().forEach(function (it) {
      if (!it.equipped || isGold(it)) return;
      var m = it.meta || {};
      var slot = String(m.slot || '');
      var key = SLOT_TO_KEY[slot];
      if (slot === 'ear') {
        key = !map.ear1 ? 'ear1' : (!map.ear2 ? 'ear2' : null);
      } else if (slot === 'ring') {
        key = !map.ring1 ? 'ring1' : (!map.ring2 ? 'ring2' : (!map.ring3 ? 'ring3' : (!map.ring4 ? 'ring4' : null)));
      } else if (slot === 'shield') {
        key = !map.shield ? 'shield' : (!map.offwpn ? 'offwpn' : null);
      }
      if (key && !map[key]) map[key] = it;
    });
    return map;
  }

  function selfSex() {
    var W = wb(); var s = W.self || {};
    if (s.sex != null) return num(s.sex);
    var chars = W.characters || [];
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] && chars[i].name === s.name && chars[i].sex != null) return num(chars[i].sex);
    }
    return 0;
  }
  function keyOfClass(t) {
    return ({ 0: 'royal', 1: 'knight', 2: 'elf', 3: 'mage', 4: 'dark', 5: 'dragon', 6: 'illusion', 7: 'warrior' })[num(t)] || 'knight';
  }
  function equipBg() {
    var key = keyOfClass(wb().self && wb().self.classType);
    var cn = KEY_CN[key] || '騎士';
    var sex = selfSex() === 1 ? '女' : '男';
    return 'public/assets/login/EQ%20UI/' + encodeURIComponent(sex + cn + '.png');
  }

  // ── 裝備面板（原版紙娃娃槽位 + E 標識 + Whale 負重） ────────────────────
  function renderEquip(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var W = wb();
    var slots = slotAssignment();
    var page = CP.page === 1 ? 1 : 0;
    var slotsHtml = '';
    PAGE_SLOTS[page].forEach(function (pos) {
      var it = slots[pos.k] || (pos.alt ? slots[pos.alt] : null);
      var filled = !!it;
      var img = filled ? iconFor(it) : null;
      var label = SLOT_LABEL[pos.k] || pos.k;
      slotsHtml += '<button type="button" class="equipment-visual-slot ' + (filled ? 'is-filled' : 'is-empty') + '"'
        + ' data-wbcp-slot="' + pos.k + '"' + (filled ? ' data-wbcp-oid="' + num(it.objectId) + '"' : '')
        + ' style="left:' + pos.x + '%;top:' + pos.y + '%;width:' + pos.w + '%;height:' + pos.h + '%;"'
        + ' title="' + esc(filled ? (it.name || label) : (label + '（尚未裝備）')) + '"'
        + (filled ? ' aria-label="' + esc(it.name || label) + '"' : ' aria-label="' + esc(label + ' 空槽') + '"') + '>'
        + (filled
          ? (img ? '<img src="' + esc(img) + '" alt="" draggable="false">' : '<span class="wbcp-noimg">?</span>')
            + '<span class="equipment-slot-equipped" aria-hidden="true">E</span>'
          : '')
        + '</button>';
    });
    var wp = W.self && W.self.weightPct != null ? num(W.self.weightPct) : null;
    el.innerHTML = '<div class="wbcp-eq"><div class="wbcp-eq-frame">'
      + '<img class="wbcp-eq-bg" src="' + esc(equipBg()) + '" alt="" draggable="false">'
      + '<div class="wbcp-eq-slots">' + slotsHtml + '</div>'
      + '<button type="button" class="wbcp-eq-page" id="wbcp-eq-prev" aria-label="裝備頁上一頁"' + (page === 0 ? ' disabled' : '') + '></button>'
      + '<button type="button" class="wbcp-eq-page" id="wbcp-eq-next" aria-label="裝備頁下一頁"' + (page === 1 ? ' disabled' : '') + '></button>'
      + '<div class="wbcp-eq-weight" data-wbcp-weight>負重 ' + (wp != null ? wp + ' %' : '—') + '</div>'
      + '</div>'
      + (CP.msg ? '<div class="wb-classic-notice">' + esc(CP.msg) + '</div>' : '')
      + '</div>';
    bindEquip(el);
  }

  function bindEquip(el) {
    Array.prototype.slice.call(el.querySelectorAll('[data-wbcp-slot]')).forEach(function (b) {
      var oid = b.getAttribute('data-wbcp-oid');
      if (!oid) return;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (window.__wbItemUI && window.__wbItemUI.open) window.__wbItemUI.open(oid);
      });
      b.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        doUnequip(num(oid));
      });
    });
    var pv = $('wbcp-eq-prev'), nx = $('wbcp-eq-next');
    if (pv) pv.addEventListener('click', function (e) { e.stopPropagation(); CP.page = 0; CP.selected = null; CP.msg = null; renderAll(true); });
    if (nx) nx.addEventListener('click', function (e) { e.stopPropagation(); CP.page = 1; CP.selected = null; CP.msg = null; renderAll(true); });
  }

  function doUnequip(oid) {
    CP.msg = '脫下中…';
    renderAll(true);
    rpc('unequipItem', { itemId: num(oid) }).then(function (res) {
      CP.msg = res && res.ok ? '已脫下（Whale 確認）。' : ('脫下未成立：' + ((res && res.error) || '未知回應'));
      CP.selected = null;
      renderAll(true);
    });
  }
  function doEquip(oid, wantEquip) {
    CP.msg = (wantEquip ? '穿戴中…' : '脫下中…');
    renderAll(true);
    rpc(wantEquip ? 'equipItem' : 'unequipItem', { itemId: num(oid) }).then(function (res) {
      CP.msg = res && res.ok ? (wantEquip ? '已穿戴（Whale 確認）。' : '已脫下（Whale 確認）。') : ((wantEquip ? '穿戴' : '脫下') + '未成立：' + ((res && res.error) || '未知回應'));
      renderAll(true);
    });
  }

  // ── 武器／防具列表（真實 Whale 背包 + 既有 equip/unequip RPC） ──────────
  function gearList(kind) {
    return invList().filter(function (it) {
      if (isGold(it)) return false;
      var m = it.meta || {};
      if (!m.equip) return false;
      var slot = String(m.slot || '');
      if (kind === 'weapons') return slot === 'weapon';
      return slot && slot !== 'weapon' && slot !== 'petarm' && slot !== 'petwpn';
    });
  }
  function classicNoticeHtml() {
    if (!CP.msg) return '';
    return '<div class="wb-classic-notice">' + esc(CP.msg) + '</div>';
  }
  function emptyCellsHtml(used) {
    var out = '';
    for (var i = used; i < 24; i++) out += '<div class="classic-grid-empty" aria-hidden="true"></div>';
    return out;
  }
  function classicInventoryShellHtml(cellsHtml, count) {
    return '<div class="classic-inventory-tab wbcp-inventory">'
      + '<div class="classic-inventory-shell">'
      + '<div class="classic-inventory-viewport">' + cellsHtml + emptyCellsHtml(count) + '</div>'
      + '<button type="button" class="classic-inventory-scroll classic-inventory-scroll-up" aria-label="向上捲動"></button>'
      + '<button type="button" class="classic-inventory-scroll classic-inventory-scroll-down" aria-label="向下捲動"></button>'
      + '<div class="classic-sort-wrap"><button type="button" class="classic-sort-button" title="整理" aria-label="整理">↕</button></div>'
      + '</div></div>';
  }
  function renderGear(el, kind) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var list = gearList(kind);
    var cells = '';
    list.forEach(function (it) {
      var oid = String(it.objectId);
      var nm = baseName(it.name || '未知物品');
      var m = it.meta || {};
      var ic = iconFor(it);
      var cnt = num(it.count), en = num(it.en);
      var corner = en > 0 ? ('+' + en) : (cnt > 1 ? cnt.toLocaleString() : '');
      cells += '<div class="list-item tip-host text-base bg-slate-800 rounded mb-1 wbcp-gear-cell" data-wbcp-oid2="' + esc(oid) + '" data-object-id="' + esc(oid) + '" tabindex="0" role="button" title="' + esc(nm + (it.equipped ? '（裝備中）' : '')) + '">'
        + '<div class="classic-icon-box">' + (ic ? '<img src="' + esc(ic) + '" alt="" draggable="false" loading="lazy">' : '<span class="wbcp-noimg">?</span>')
        + (it.equipped ? '<span class="classic-equipped-badge" aria-hidden="true">E</span>' : '')
        + (corner ? '<span class="classic-icon-corner-value ' + (en > 0 ? 'is-enhance' : 'is-count') + '">' + esc(corner) + '</span>' : '')
        + '</div><div class="classic-name-box"><span class="classic-slot-name">' + esc(nm) + '</span></div></div>';
    });
    var title = kind === 'weapons' ? '武器' : '防具';
    var toolbar = '<div class="classic-list-toolbar sticky wbcp-gear-tools">'
      + '<button type="button" class="btn wb-quick-btn" data-wbcp-quick-enh>⚡ 快速強化</button>'
      + '<button type="button" class="btn wb-quick-btn wb-quick-junk" data-wbcp-quick-junk>🗑️ 快速廢品</button>'
      + '</div>';
    el.innerHTML = '<div class="classic-inventory-tab wbcp-inventory wbcp-gear"' + ' data-wbcp-kind="' + kind + '">'
      + toolbar + classicNoticeHtml()
      + classicInventoryShellHtml(cells, list.length).replace('<div class="classic-inventory-tab wbcp-inventory">','').replace(/<\/div>$/, '')
      + '</div>';
    var view = el.querySelector('.classic-inventory-viewport');
    var up = el.querySelector('.classic-inventory-scroll-up');
    var down = el.querySelector('.classic-inventory-scroll-down');
    if (view && up) up.addEventListener('click', function () { view.scrollBy({ top: -Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    if (view && down) down.addEventListener('click', function () { view.scrollBy({ top: Math.max(32, view.clientHeight / 6), behavior: 'smooth' }); });
    var qe = el.querySelector('[data-wbcp-quick-enh]');
    if (qe) qe.addEventListener('click', function () { CP.msg = 'Whale 尚未提供裝備強化 API（CHECK）；此為 Classic 介面還原，裝備未被強化或消耗。'; renderAll(true); });
    var qj = el.querySelector('[data-wbcp-quick-junk]');
    if (qj) qj.addEventListener('click', function () { CP.msg = 'Whale 尚未提供快速廢品 API（CHECK）；此為 Classic 介面還原，物品未被丟棄或出售。'; renderAll(true); });
    Array.prototype.slice.call(el.querySelectorAll('.' + 'wbcp-gear-cell')).forEach(function (cell) {
      cell.addEventListener('click', function () {
        var oid = cell.getAttribute('data-object-id');
        if (window.__wbItemUI && window.__wbItemUI.open) window.__wbItemUI.open(oid);
      });
    });
  }

  // ── 統計/存檔：Classic「本圖效率統計」版面（js/05 原版結構）───────────────
  function renderAudit(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var s = wb().self || {};
    var rows = '<div class="flex items-center gap-2">'
      + '<span class="shrink-0 text-slate-300 text-xs" style="width:88px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">玩家</span>'
      + '<div class="flex-1 bg-slate-900 rounded h-4 overflow-hidden"><div style="width:2%;height:100%;background:#38bdf8;"></div></div>'
      + '<span class="shrink-0 font-bold text-right text-xs" style="width:60px;color:#38bdf8;">0</span></div>';
    el.innerHTML = '<div class="flex flex-col gap-3 text-sm">'
      + '<div class="flex items-center justify-between"><span class="text-purple-300 font-bold text-base">本圖效率統計</span>'
      + '<div class="flex items-center gap-2"><button type="button" class="btn px-3 py-1 text-xs bg-indigo-900 border-indigo-600 text-indigo-200 font-bold" data-wb-audit-notice>掉落物</button>'
      + '<button type="button" class="btn px-3 py-1 text-xs bg-slate-700 border-slate-500 text-slate-200" data-wb-audit-reset>重置</button></div></div>'
      + '<div class="text-slate-400 text-xs">已觀測 0.00 分鐘・擊殺 0（換地圖會自動重置）</div>'
      + '<div class="grid grid-cols-2 gap-2">'
      + '<div class="bg-slate-800/60 rounded p-2"><div class="text-slate-400 text-xs">累積經驗</div><div class="text-yellow-300 font-bold text-base">0</div></div>'
      + '<div class="bg-slate-800/60 rounded p-2"><div class="text-slate-400 text-xs">純金幣淨增</div><div class="text-yellow-400 font-bold text-base">0</div></div>'
      + '<div class="bg-slate-800/60 rounded p-2"><div class="text-slate-400 text-xs">經驗 / 10分</div><div class="text-amber-300 font-bold text-base">0</div></div>'
      + '<div class="bg-slate-800/60 rounded p-2"><div class="text-slate-400 text-xs">金幣 / 10分</div><div class="text-green-300 font-bold text-base">0</div></div></div>'
      + '<div class="border-t border-slate-700 pt-2"><div class="text-amber-300 font-bold mb-1">強化卷軸掉落</div>'
      + '<div class="flex justify-between"><span>⚔️ 對武器施法的卷軸</span><b class="text-rose-300">0</b></div>'
      + '<div class="flex justify-between"><span>🛡️ 對盔甲施法的卷軸</span><b class="text-blue-300">0</b></div></div>'
      + '<div class="border-t border-slate-700 pt-2"><div class="text-emerald-300 font-bold mb-2">DPS 統計 <span class="text-slate-500 text-xs font-normal">（本圖每秒輸出·各傭兵獨立）</span></div>'
      + '<div class="flex flex-col gap-1.5">' + rows + '</div></div>'
      + '<div class="border-t border-slate-700 pt-2"><div class="text-cyan-300 font-bold mb-1">自訂掉落追蹤</div>'
      + '<div class="flex flex-col gap-1 mb-2"><div class="text-slate-500 text-sm">尚無追蹤目標，於下方輸入物品名稱（模糊比對）新增。</div></div>'
      + '<div class="flex items-center gap-2"><input id="audit-add-input" type="text" placeholder="輸入物品名稱（如：相消）" class="flex-1 bg-slate-900 border border-slate-600 text-white rounded px-2 py-1 text-sm">'
      + '<button type="button" class="btn px-3 py-1 text-sm bg-cyan-900 border-cyan-700 text-cyan-200 font-bold" data-wb-audit-notice>新增</button></div></div>'
      + (s.name ? '<div class="text-slate-500 text-xs">角色：' + esc(s.name) + ' · Lv.' + num(s.level) + '</div>' : '')
      + '</div>';
    Array.prototype.slice.call(el.querySelectorAll('[data-wb-audit-notice]')).forEach(function (b) {
      b.addEventListener('click', function () { CP.msg = '此區為 Classic 介面還原；Whale 尚未提供本圖效率／掉落追蹤 API（CHECK），數值維持 0。'; renderAll(true); });
    });
    var reset = el.querySelector('[data-wb-audit-reset]');
    if (reset) reset.addEventListener('click', function () { CP.msg = 'Whale 尚未提供本圖效率重置 API（CHECK）。'; renderAll(true); });
    if (CP.msg) el.insertAdjacentHTML('afterbegin', '<div class="wb-classic-notice">' + esc(CP.msg) + '</div>');
  }

  // ── 社交：Classic PVP／私訊面板（js/10 原版結構），同地圖玩家列在私訊 ─────────
  function renderSocial(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var W = wb();
    var players = [];
    Object.keys(W.entities || {}).forEach(function (k) {
      var e = W.entities[k];
      if (e && e.kind === 'player' && e.name && e.name !== (W.self && W.self.name)) players.push(e);
    });
    var mode = CP.socialMode || 'pvp';
    var nav = '<div class="grid grid-cols-2 gap-2 mb-3">'
      + '<button type="button" class="btn py-2 font-bold ' + (mode === 'pvp' ? 'bg-red-950 border-red-600 text-red-100' : 'bg-slate-900 border-slate-700 text-slate-400') + '" data-wb-social="pvp">PVP</button>'
      + '<button type="button" class="btn py-2 font-bold ' + (mode === 'private' ? 'bg-cyan-950 border-cyan-600 text-cyan-100' : 'bg-slate-900 border-slate-700 text-slate-400') + '" data-wb-social="private">私訊</button>'
      + '</div>';
    var body;
    if (mode === 'private') {
      body = players.length
        ? '<div class="flex flex-col gap-2">' + players.map(function (p) {
            return '<div class="bg-slate-900/80 border border-slate-700 rounded p-3"><div class="font-bold text-slate-100">' + esc(p.name) + '</div><div class="text-xs text-slate-500">(' + num(p.x) + ',' + num(p.y) + ')</div></div>';
          }).join('') + '</div>'
        : '<div class="text-slate-500 text-sm bg-slate-900/60 border border-slate-800 rounded p-4 text-center">目前同地圖沒有其他玩家。</div>';
    } else {
      body = '<div class="flex flex-col gap-3">'
        + '<div class="bg-slate-900/80 border border-slate-700 rounded p-3"><div class="text-slate-400 text-xs">性向值</div><div class="text-lg font-bold text-slate-100">中立 0</div></div>'
        + '<div class="bg-slate-900/80 border border-slate-700 rounded p-3"><label class="flex items-center justify-between gap-3 cursor-pointer"><span class="font-bold text-slate-100">是否開啟 PVP</span>'
        + '<input type="checkbox" class="w-5 h-5 accent-red-600" data-wb-pvp-check></label>'
        + '<div class="text-xs text-slate-400 mt-2">開啟後，野外戰鬥有 1% 機率遭遇玩家 NPC。</div></div>'
        + '<div class="flex items-center justify-between"><div class="font-bold text-amber-200">復仇名單</div><div class="text-xs text-slate-500">0 / 20</div></div>'
        + '<div class="text-slate-500 text-sm bg-slate-900/60 border border-slate-800 rounded p-4 text-center">目前沒有復仇目標。</div>'
        + (CP.msg ? '<div class="wb-classic-notice">' + esc(CP.msg) + '</div>' : '')
        + '</div>';
    }
    el.innerHTML = '<div class="wbcp-pvp-wrap">' + nav + body + '</div>';
    Array.prototype.slice.call(el.querySelectorAll('[data-wb-social]')).forEach(function (b) {
      b.addEventListener('click', function () { CP.socialMode = b.getAttribute('data-wb-social'); renderAll(true); });
    });
    var chk = el.querySelector('[data-wb-pvp-check]');
    if (chk) chk.addEventListener('change', function () { chk.checked = false; CP.msg = 'Whale 尚未提供 PVP 開啟／關閉 API（CHECK）；此為 Classic 介面還原，未變更角色狀態。'; renderAll(true); });
  }

  // ── 血盟：Classic 未入盟版面（js/25 原版結構）────────────────────────────
  function renderClan(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var s = wb().self || {};
    var ct = num(s.classType);
    var createUi = ct === 0 ? '<div class="flex flex-col gap-2"><label class="text-sm text-slate-300" for="clan-name-input">血盟名稱</label>'
      + '<input id="clan-name-input" maxlength="20" class="w-full bg-slate-900 border border-slate-600 text-white px-3 py-2 rounded" placeholder="輸入 1 至 20 個字">'
      + '<button type="button" class="btn py-2 font-bold bg-amber-800 border-amber-500 text-amber-100" data-wb-clan-note>創立血盟（30,000 金幣）</button></div>' : '';
    el.innerHTML = '<div class="flex flex-col gap-4 p-2">'
      + '<div class="border-b border-slate-600 pb-3"><div class="text-amber-200 font-bold text-lg">你尚未加入血盟</div>'
      + '<div class="text-sm text-slate-400 mt-1">此模式需由王族角色創立血盟。</div></div>'
      + (s.name ? '<div class="text-xs text-slate-500">角色：' + esc(s.name) + '</div>' : '')
      + createUi
      + (CP.msg ? '<div class="wb-classic-notice">' + esc(CP.msg) + '</div>' : '')
      + '</div>';
    var nb = el.querySelector('[data-wb-clan-note]');
    if (nb) nb.addEventListener('click', function () { CP.msg = 'Whale 尚未提供血盟建立／加入 API（CHECK）；此為 Classic 介面還原，未建立血盟。'; renderAll(true); });
  }

  function renderCompactHonest(el, title, lines) {
    var html = '<div class="wbcp-title">' + esc(title) + '</div>';
    lines.forEach(function (l) { html += '<div class="wbcp-note">' + esc(l) + '</div>'; });
    el.innerHTML = html;
  }

  // ── 收藏：沿用 Classic #collection-panel 彈窗（原版 DOM 留在 index.html）────────
  CP.openCollection = function () {
    var el = $('collection-panel');
    if (!el) return false;
    el.classList.remove('hidden');
    el.style.zIndex = '80';
    return true;
  };

  // ── 自動販賣：Classic 規則視窗（原版版面；Whale 未提供 API，操作只顯示誠實提示）
  function openWhaleAutoSellModal() {
    var old = $('autosell-rule-modal'); if (old) old.remove();
    var DBI = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items : {};
    var ids = Object.keys(DBI).sort(function (a, b) { return String(DBI[a] && DBI[a].n || a).localeCompare(String(DBI[b] && DBI[b].n || b), 'zh-Hant'); });
    var itemOpts = ids.map(function (id) { return '<option value="' + esc(id) + '">' + esc((DBI[id] && DBI[id].n) || id) + '</option>'; }).join('');
    if (!itemOpts) itemOpts = '<option value="">（Whale 未載入 Classic 物品表）</option>';
    var el = document.createElement('div');
    el.id = 'autosell-rule-modal';
    el.innerHTML = '<style>'
      + '#autosell-rule-modal{position:fixed;inset:0;background:#020617aa;z-index:90;display:flex;align-items:center;justify-content:center;color:#e2e8f0}'
      + '.as-box{width:min(720px,92vw);max-height:88vh;overflow:auto;background:#172033;border:2px solid #b7791f;border-radius:14px;padding:18px;box-shadow:0 18px 60px #000}'
      + '.as-head{display:flex;justify-content:space-between;align-items:center;font-size:23px;font-weight:bold;color:#fde68a}'
      + '.as-head button{width:40px;height:40px;min-width:40px;padding:0!important;display:inline-flex;align-items:center;justify-content:center;line-height:1;background:#243044;border:1px solid #7c8ba1;border-radius:7px;color:#f1e4c6;cursor:pointer}'
      + '.as-head button:hover{background:#34445e;border-color:#c8a25a;color:#fff2d6}'
      + '.as-sec{background:#0f172acc;border:1px solid #475569;border-radius:10px;padding:12px;margin-top:12px}'
      + '.as-title{font-weight:bold;color:#fbbf24;margin-bottom:7px}'
      + '.as-row{display:block;padding:5px 0}'
      + '.as-row input[type=number]{width:72px;background:#020617;border:1px solid #64748b;border-radius:5px;padding:3px;text-align:center}'
      + '.as-row input[type=checkbox]{width:18px;height:18px;vertical-align:middle}'
      + '.as-help,.as-muted{font-size:13px;color:#94a3b8}'
      + '.as-actions{display:flex;gap:8px;margin-top:12px}'
      + '.as-actions button,.as-head button,.as-ex button{background:#334155;border:1px solid #64748b;border-radius:6px;padding:6px 12px;color:#e2e8f0}'
      + '.as-actions .primary{background:#92400e;border-color:#f59e0b}'
      + '.as-ex-tools{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}'
      + '.as-ex-tools input,.as-ex-tools select,select{background:#020617;border:1px solid #64748b;padding:6px;border-radius:6px;color:#e2e8f0}'
      + '.as-note{margin-top:10px;padding:8px 10px;border:1px solid #b7791f;border-radius:6px;background:#3b2a11;color:#fde68a;font-size:13px}'
      + '</style>'
      + '<div class="as-box"><div class="as-head"><span>自動販賣規則</span><button type="button" data-as-close aria-label="關閉" title="關閉"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>'
      + '<div class="as-sec"><label class="as-row"><input id="as-on" type="checkbox"> 啟用自動販賣</label>'
      + '<label class="as-row"><input id="as-global" type="checkbox"> 套用全部存檔（8 個角色共用此設定）</label>'
      + '<div class="as-row"><span>物品取得／符合規則後，等待</span> <input id="as-delay" type="number" min="10" max="86400" value="60"> <span>秒才販賣</span> '
      + '<button type="button" data-as-note>立即賣出</button> <button type="button" data-as-note>立即排列</button></div>'
      + '<div class="as-help">等待期間可取消廢品標記或鎖定物品；「立即賣出」會跳過等待秒數。背包整理方式與自動整理開關請在背包左側的整理按鈕設定，與自動販賣互不影響。</div></div>'
      + '<div class="as-sec"><div class="as-title">裝備條件</div>'
      + '<label class="as-row"><input id="as-e-wpn" type="checkbox"> 武器，強化值 ≤ <input type="number" min="0" max="99" value="0"> 自動販賣</label>'
      + '<label class="as-row"><input id="as-e-arm" type="checkbox"> 防具，強化值 ≤ <input type="number" min="0" max="99" value="0"> 自動販賣</label>'
      + '<label class="as-row"><input id="as-e-acc" type="checkbox"> 飾品，強化值 ≤ <input type="number" min="0" max="99" value="0"> 自動販賣</label>'
      + '<label class="as-row"><input id="as-pb" type="checkbox" checked> 保護祝福裝備</label>'
      + '<label class="as-row"><input id="as-pa" type="checkbox" checked> 保護古代裝備</label>'
      + '<label class="as-row"><input id="as-pt" type="checkbox" checked> 保護屬性裝備</label>'
      + '<label class="as-row"><input id="as-ps" type="checkbox" checked> 保護套裝詞綴裝備</label>'
      + '<label class="as-row"><input id="as-pl" type="checkbox" checked> 保護傳說裝備</label>'
      + '<label class="as-row"><input id="as-prelic" type="checkbox" checked> 保護遺物</label>'
      + '<label class="as-row"><input id="as-pold" type="checkbox" checked> 保護解封後的「古老的」系列裝備</label>'
      + '<div class="as-help">解除封印完成後立即保護古老的劍、巨劍、弩槍、鱗甲、皮盔甲、長袍及金屬盔甲，避免成品在取得瞬間被規則標為廢品。</div>'
      + '<label class="as-row"><input id="as-pcraft" type="checkbox" checked> 保護製作素材裝備；保留可製作 <input type="number" min="1" max="99" value="1"> 次的數量</label>'
      + '<div class="as-help">系統會掃描全部製作配方，例如配方需要「暗殺軍王之痕 ×1」，保留 1 次就至少留 1 件，多餘數量才依武器規則處理。</div></div>'
      + '<div class="as-sec"><div class="as-title">材料與一般物品</div><div class="as-help">任務物品、不可販賣物品與系統保護物品不會被處理。</div></div>'
      + '<div class="as-sec"><div class="as-title">個別例外（全遊戲物品）</div>'
      + '<div class="as-ex-tools"><input type="search" placeholder="輸入物品名稱搜尋"><select><option value="all">全部分類</option></select><select><option value="all">全部物品</option><option value="held">目前持有</option></select></div>'
      + '<div><select id="as-item" style="width:min(100%,390px);margin-bottom:7px">' + itemOpts + '</select> <button type="button" data-as-note>永遠保留</button> <button type="button" data-as-note>永遠販賣</button></div>'
      + '<div class="as-help">例外依物品本體全局套用，包含未取得物品及其所有強化、祝福、屬性與套裝版本。</div>'
      + '<div class="as-muted">目前沒有個別例外</div></div>'
      + '<div class="as-actions"><button type="button" data-as-note>預覽符合物品</button><button type="button" class="primary" data-as-note>儲存規則</button></div>'
      + '<div class="as-note" data-as-note-text hidden></div>'
      + '</div>';
    document.body.appendChild(el);
    var note = el.querySelector('[data-as-note-text]');
    function showNote() {
      if (!note) return;
      note.hidden = false;
      note.textContent = 'Whale 尚未提供自動販賣 API（CHECK）；此視窗為 Classic 介面還原，規則不會套用、物品不會被賣出或丟棄。';
    }
    Array.prototype.slice.call(el.querySelectorAll('[data-as-note]')).forEach(function (b) { b.addEventListener('click', showNote); });
    var closeBtn = el.querySelector('[data-as-close]');
    if (closeBtn) closeBtn.addEventListener('click', function () { el.remove(); });
    el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
  }
  CP.openAutosell = function () { openWhaleAutoSellModal(); return true; };

  function ensureTabEl(t) {
    var id = 'tab-' + t;
    var el = $(id);
    if (el) { el.classList.add('wbcp-tab'); return el; }
    var host = $('tab-content-panel');
    if (!host) return null;
    el = document.createElement('div');
    el.id = id;
    el.className = 'p-3 overflow-y-auto h-full hidden flex-col gap-2 wbcp-tab';
    host.appendChild(el);
    return el;
  }

  var ALL_TABS = ['stats', 'equip', 'skill', 'weapons', 'armors', 'items', 'audit', 'pvp', 'clan', 'automation', 'collection', 'autosell'];
  var OUR_TABS = ['equip', 'weapons', 'armors', 'audit', 'pvp', 'clan', 'collection', 'autosell'];
  function buttonFor(t) {
    var bar = document.querySelector('#col-right .tab-bar');
    if (!bar) return null;
    var map = { audit: '統計/存檔', collection: '收藏', autosell: '自動販賣', pvp: '社交', clan: '血盟', equip: '裝備', weapons: '武器', armors: '防具' };
    var cells = Array.prototype.slice.call(bar.children);
    for (var i = 0; i < cells.length; i++) {
      if ((cells[i].textContent || '').indexOf(map[t] || '') >= 0) return cells[i];
    }
    return null;
  }

  function openTab(t, btn) {
    var panel = $('tab-content-panel'); if (!panel) return false;
    panel.classList.remove('hidden');
    var bar = document.querySelector('#col-right .tab-bar');
    if (bar) {
      Array.prototype.slice.call(bar.children).forEach(function (b) { b.classList.remove('active'); });
      var b = btn || buttonFor(t);
      if (b) { b.classList.add('active'); b.setAttribute('aria-expanded', 'true'); }
    }
    ALL_TABS.forEach(function (id) { var e = $('tab-' + id); if (e) e.classList.add('hidden'); });
    var el = ensureTabEl(t);
    if (el) el.classList.remove('hidden');
    CP.tab = t; CP.msg = null;
    renderAll(true);
    return true;
  }

  function renderAll(force) {
    if (!CP.tab || OUR_TABS.indexOf(CP.tab) < 0) return;
    var el = $('tab-' + CP.tab);
    if (!el) return;
    if (!force && CP.sig && CP.sig === sig()) return;
    CP.sig = sig();
    if (CP.tab === 'equip') renderEquip(el);
    else if (CP.tab === 'weapons' || CP.tab === 'armors') renderGear(el, CP.tab);
    else if (CP.tab === 'audit') renderAudit(el);
    else if (CP.tab === 'pvp') renderSocial(el);
    else if (CP.tab === 'clan') renderClan(el);
    else if (CP.tab === 'collection') renderCompactHonest(el, '收藏', [
      '原版收藏／圖鑑需要 Whale 提供收藏清單與登錄狀態；目前 Whale 未提供該資料（CHECK）。',
      '本面板不建立假收藏進度；已可由背包／圖鑑書查閱真實持有物品。'
    ]);
    else if (CP.tab === 'autosell') renderCompactHonest(el, '自動販賣', [
      '自動販賣規則在原版是單機模組， Whale 目前未提供對應伺服端設定或自動出售 RPC（CHECK）。',
      '為避免單機邏輯繞過 Whale 權威，本模式不啟用自動販賣；物品仍可於「道具」頁逐一使用／丟棄。'
    ]);
  }

  function sig() {
    var W = wb(); if (!W) return '';
    var items = invList().map(function (it) { return [it.objectId, it.name, it.equipped ? 1 : 0, num(it.count), (it.meta && it.meta.slot) || ''].join(':'); }).join('|');
    return [CP.tab, CP.page, CP.selected || '', CP.msg || '', sigOfSelf(W.self), items].join('#');
  }
  function sigOfSelf(s) {
    if (!s) return '';
    return ['hp', 'mp', 'level', 'exp', 'weightPct', 'x', 'y'].map(function (k) { return k + '=' + (s[k] == null ? '' : s[k]); }).join(',');
  }

  function wrapSwitchTab() {
    if (CP.wrapped) return true;
    if (!window.__WBP_SWITCH_WRAPPED__) return false;  // 等 js/41 先包好（它在 DOMContentLoaded 後輪詢）
    var prev = window.switchTab;
    if (typeof prev !== 'function') return false;
    CP.wrapped = true;
    window.switchTab = function (t, btn) {
      if (OUR_TABS.indexOf(t) >= 0) {
        // 先讓 js/38 的 bridgeSwitchTab 更新容器/active 與既有 tab，再覆寫成 Classic 面板
        try { prev.call(this, t, btn); } catch (e) {}
        if (t === 'equip' || t === 'weapons' || t === 'armors') return openTab(t, btn);
        return openTab(t, btn);
      }
      return prev.apply(this, arguments);
    };
    window.__wbClassicPanels.open = function (t) { return openTab(t, null); };
    return true;
  }

  function startPoll() {
    if (CP.poll) return;
    CP.poll = setInterval(function () {
      if (CP.tab && inWorld() && OUR_TABS.indexOf(CP.tab) >= 0) renderAll(false);
    }, 800);
  }

  function tryInit() {
    var W = wb();
    if (!W || !W.active) { setTimeout(tryInit, 150); return; }
    if (!wrapSwitchTab()) { setTimeout(tryInit, 150); return; }
    startPoll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tryInit);
  else tryInit();
})();

/* P1-01：公網（非官方網域）原版 js/00-data.js 會注入 fixed 頂部「非官方轉載版本」橫幅
   `#_orig_pbar`（z-index 2147483647），覆蓋 /play/ 頂部 HUD 與 #hud-drawer-close，導致公網
   關閉鈕點不到、抽屜關不掉（本機 localhost/127.0.0.1 不注入故正常）。
   在 wb-mode 量測橫幅實際高度寫入 --wb-orig-pbar-h，由 CSS 把 #game-screen 下移該高度；
   橫幅保持可見，不刪除也不改原版單機行為。 */
(function () {
  var bar = null, ro = null;
  function syncOrigBanner() {
    var el = document.getElementById('_orig_pbar');
    if (el && el !== bar && typeof ResizeObserver === 'function') {
      if (ro) ro.disconnect();
      ro = new ResizeObserver(syncOrigBanner);
      ro.observe(el);
    }
    bar = el;
    var h = 0;
    if (el) {
      var r = el.getBoundingClientRect();
      h = Math.max(0, Math.ceil(r.height || 0));
    }
    document.documentElement.style.setProperty('--wb-orig-pbar-h', h + 'px');
  }
  function boot() {
    syncOrigBanner();
    window.addEventListener('resize', syncOrigBanner, { passive: true });
    window.addEventListener('orientationchange', syncOrigBanner, { passive: true });
    window.addEventListener('load', syncOrigBanner);
    if (document.body && typeof MutationObserver === 'function') {
      new MutationObserver(syncOrigBanner).observe(document.body, { childList: true });
    }
    setTimeout(syncOrigBanner, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
