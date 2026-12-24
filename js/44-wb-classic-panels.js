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
    var sel = CP.selected && slots[CP.selected] ? slots[CP.selected] : null;
    var detail = '';
    if (sel) {
      var sm = sel.meta || {};
      detail = '<div class="wbcp-eq-detail" data-wbcp-selected="' + esc(CP.selected) + '">'
        + '<div class="wbcp-eq-dname">' + esc(baseName(sel.name || '未知物品'))
        + '<span class="wbcp-eq-slot">' + esc(SLOT_LABEL[CP.selected] || CP.selected) + '</span></div>'
        + '<div class="wbcp-eq-dmeta">' + esc(sm.category || '—') + ' · 重量 ' + (sm.weight != null ? esc(sm.weight) + ' Classic 表' : '—') + '</div>'
        + '<button type="button" class="wbp-btn wbp-btn-gold" data-wbcp-unequip="' + num(sel.objectId) + '">脫下</button>'
        + '</div>';
    } else {
      detail = '<div class="wbcp-eq-detail wbcp-eq-hint">' + (CP.msg ? esc(CP.msg) : '點選已裝備的槽位查看物品；雙擊或按「脫下」可卸下。') + '</div>';
    }
    el.innerHTML = '<div class="wbcp-eq">'
      + '<div class="wbcp-eq-frame">'
      +   '<img class="wbcp-eq-bg" src="' + esc(equipBg()) + '" alt="" draggable="false">'
      +   '<div class="wbcp-eq-slots">' + slotsHtml + '</div>'
      +   '<button type="button" class="wbcp-eq-page" id="wbcp-eq-prev" aria-label="裝備頁上一頁"' + (page === 0 ? ' disabled' : '') + '>上一頁</button>'
      +   '<button type="button" class="wbcp-eq-page" id="wbcp-eq-next" aria-label="裝備頁下一頁"' + (page === 1 ? ' disabled' : '') + '>下一頁</button>'
      +   '<div class="wbcp-eq-weight" data-wbcp-weight>負重 ' + (wp != null ? wp + ' %' : '—') + '</div>'
      + '</div>'
      + detail
      + '</div>';
    bindEquip(el);
  }

  function bindEquip(el) {
    Array.prototype.slice.call(el.querySelectorAll('[data-wbcp-slot]')).forEach(function (b) {
      var oid = b.getAttribute('data-wbcp-oid');
      if (!oid) return;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        CP.selected = b.getAttribute('data-wbcp-slot');
        CP.msg = null;
        renderAll(true);
      });
      b.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        doUnequip(num(oid));
      });
    });
    var un = el.querySelector('[data-wbcp-unequip]');
    if (un) un.addEventListener('click', function (e) { e.stopPropagation(); doUnequip(num(un.getAttribute('data-wbcp-unequip'))); });
    var pv = $('wbcp-eq-prev'), nx = $('wbcp-eq-next');
    if (pv) pv.addEventListener('click', function (e) { e.stopPropagation(); CP.page = 0; CP.selected = null; renderAll(true); });
    if (nx) nx.addEventListener('click', function (e) { e.stopPropagation(); CP.page = 1; CP.selected = null; renderAll(true); });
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
  function renderGear(el, kind) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var list = gearList(kind);
    var title = kind === 'weapons' ? '武器' : '防具';
    var html = '<div class="wbcp-title">' + title + '（' + list.length + ' 件）</div>';
    if (CP.msg) html += '<div class="wbcp-msg">' + esc(CP.msg) + '</div>';
    if (!list.length) {
      html += '<div class="wbcp-empty">背包中目前沒有可穿戴的' + title + '。可透過 Whale 掉落、商店或 GM .item 取得後在此穿戴。</div>';
    } else {
      html += '<div class="wbcp-list">';
      list.forEach(function (it) {
        var ic = iconFor(it);
        var nm = baseName(it.name || '未知物品');
        var m = it.meta || {};
        html += '<div class="wbcp-grow" data-wbcp-gear="' + num(it.objectId) + '">'
          + '<span class="wbcp-gicon">' + (ic ? '<img src="' + esc(ic) + '" alt="" draggable="false" loading="lazy">' : '<i>?</i>') + '</span>'
          + '<span class="wbcp-gmain"><b>' + esc(nm) + '</b><small>' + esc(m.slotLabel || m.category || '—')
          + (m.weight != null ? ' · 重量 ' + esc(m.weight) : '') + '</small></span>'
          + (it.equipped ? '<span class="wbp-eq">裝備中</span>' : '')
          + '<button type="button" class="wbp-btn ' + (it.equipped ? 'wbp-btn-red' : 'wbp-btn-gold') + '" data-wbcp-use="' + (it.equipped ? 'unequip' : 'equip') + '" data-wbcp-oid2="' + num(it.objectId) + '">'
          + (it.equipped ? '脫下' : '穿戴') + '</button>'
          + '</div>';
      });
      html += '</div>';
    }
    el.innerHTML = html;
    Array.prototype.slice.call(el.querySelectorAll('[data-wbcp-use]')).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        doEquip(num(b.getAttribute('data-wbcp-oid2')), b.getAttribute('data-wbcp-use') === 'equip');
      });
    });
  }

  // ── 統計/存檔（Whale 真實狀態摘要；聯機不提供手動存檔） ──────────────────
  function renderAudit(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var s = wb().self || {};
    var gold = 0; invList().forEach(function (it) { if (isGold(it)) gold += num(it.count); });
    var rows = [
      ['角色', (s.name || '—') + ' · ' + (s.level != null ? 'Lv.' + num(s.level) : '')],
      ['經驗', num(s.exp)],
      ['HP / MP', num(s.hp) + ' / ' + num(s.maxHp) + ' · ' + num(s.mp) + ' / ' + num(s.maxMp)],
      ['AC / MR', num(s.ac) + ' / ' + num(s.mr)],
      ['六維', 'STR ' + num(s.str) + ' · DEX ' + num(s.dex) + ' · CON ' + num(s.con) + ' · INT ' + num(s.intel) + ' · WIS ' + num(s.wis) + ' · CHA ' + num(s.cha)],
      ['金幣', gold],
      ['負重', s.weightPct != null ? num(s.weightPct) + ' %（Whale）' : '—'],
      ['位置', '地圖 ' + num(wb().mapId) + ' · (' + num(s.x) + ',' + num(s.y) + ')']
    ];
    var html = '<div class="wbcp-title">統計/存檔</div><div class="wbcp-kv">';
    rows.forEach(function (r) { html += '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; });
    html += '</div><div class="wbcp-note">聯機模式由 Whale 伺服器自動存檔（正常登出／斷線時保存）；不提供單機手動存檔。</div>';
    el.innerHTML = html;
  }

  // ── 社交（同地圖其他玩家，Whale 真實實體） ──────────────────────────────
  function renderSocial(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var W = wb();
    var players = [];
    Object.keys(W.entities || {}).forEach(function (k) {
      var e = W.entities[k];
      if (e && e.kind === 'player' && e.name && e.name !== (W.self && W.self.name)) players.push(e);
    });
    var html = '<div class="wbcp-title">社交（同地圖玩家 ' + players.length + ' 位）</div>';
    if (!players.length) html += '<div class="wbcp-empty">目前同地圖沒有其他玩家。PVP／好友／血盟邀請等 Whale 伺服端功能未提供時，本面板不建立假入口。</div>';
    else {
      html += '<div class="wbcp-list">';
      players.forEach(function (p) {
        html += '<div class="wbcp-srow"><span>' + esc(p.name) + '</span><small>(' + num(p.x) + ',' + num(p.y) + ')</small></div>';
      });
      html += '</div>';
    }
    el.innerHTML = html;
  }

  // ── 血盟（Whale 未提供血盟資料時，只列角色與誠實說明，緊湊面板不畫空殼） ──
  function renderClan(el) {
    if (!inWorld()) { el.innerHTML = '<div class="wbcp-note">尚未進入世界。</div>'; return; }
    var s = wb().self || {};
    el.innerHTML = '<div class="wbcp-title">血盟</div>'
      + '<div class="wbcp-kv"><div><span>角色</span><b>' + esc(s.name || '—') + '</b></div>'
      + '<div><span>血盟</span><b>' + esc(s.clanName || s.pledge || 'Whale 未提供血盟資料（CHECK）') + '</b></div></div>'
      + '<div class="wbcp-note">原版血盟建立／加入／盟友名單需 Whale 提供對應 RPC 與持久化；目前不造假盟友或血盟狀態。</div>';
  }

  // ── 收藏／自動販賣：原版單機功能，橋接模式 Whale 尚无對應 API 時明示 CHECK ──
  function renderCompactHonest(el, title, lines) {
    var html = '<div class="wbcp-title">' + esc(title) + '</div>';
    lines.forEach(function (l) { html += '<div class="wbcp-note">' + esc(l) + '</div>'; });
    el.innerHTML = html;
  }

  function ensureTabEl(t) {
    var id = 'tab-' + t;
    var el = $(id);
    if (el) return el;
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
