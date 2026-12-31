/*
 * Classic × Whale bridge mode (mainline integration).
 *
 * Activated only when the host page injected window.whaleBridge and
 * window.ClassicWhaleBridge.isAttached() is true (i.e. opened through
 * whale-bridge /play/). Without the bridge this file does nothing and the
 * existing single-player localStorage game keeps working unchanged.
 *
 * In bridge mode every gameplay outcome (login, character list/create/select,
 * movement, NPC dialog, monster combat, skills, MP/HP, drops, inventory, save)
 * comes from the unmodified L1JGO-Whale server through window.ClassicWhaleBridge.
 * This file only renders Whale events and forwards user input; it never rolls
 * damage, consumes MP, drops items, grants XP or writes saves itself.
 */
(function () {
  'use strict';
  if (window.__WB_MODE_LOADED__) return;
  window.__WB_MODE_LOADED__ = true;

  var WB = {
    active: false,
    inWorld: false,
    connection: { connected: true, reloginRequired: false },
    account: '',
    characters: [],
    maxSlots: 6,
    self: {},
    mapId: 0,
    entities: {},       // id(string) -> entity (Whale S_PUT_OBJECT / updates)
    inventory: {},      // objectId(string) -> item
    skills: [],
    targetUid: null,
    moving: false,
    events: [],         // last raw push events (diagnostics only)
    lastRpc: {},        // last RPC result per method (diagnostics only)
    metrics: { cx: 0, cy: 0, ts: 44, w: 0, h: 0 },
    // 自動狩獵（掛機）：狀態只放前端排程與計數；每一次攻擊仍走 Whale attackMob 與權威回包。
    autoHunt: { on: false, timer: null, busy: false, hits: 0, kills: 0, startedAt: 0 },
    // 雙擊鎖定自動攻擊：雙擊怪物後持續對同一目標送出 attackMob，點擊地圖其他位置即停止；
    // 期間手動點技能會暫停自動攻擊（_castInFlight）並於施法回包後續攻。
    autoAttack: { on: false, targetId: null, timer: null, busy: false, hits: 0, fails: 0, startedAt: 0, mapId: null, nextAt: 0, pauseUntil: 0 },
    _castInFlight: 0
  };
  window.__whaleMode = WB;
  WB.hiddenMissing = { count: 0, ids: [] };
  // 皮皮地形圖集載完後回呼（js/47 呼叫）：重畫一次地形/鏡頭與 token。
  WB.onTerrainReady = function () {
    if (!WB.inWorld) return;
    stepMotion();
    updateScenePan();
    paintTokens();
  };

  var CLASS_BY_TYPE = {
    0: { key: 'royal', label: '王族' },
    1: { key: 'knight', label: '騎士' },
    2: { key: 'elf', label: '妖精' },
    3: { key: 'mage', label: '法師' },
    4: { key: 'dark', label: '黑暗妖精' },
    5: { key: 'dragon', label: '龍騎士' },
    6: { key: 'illusion', label: '幻術士' },
    7: { key: 'warrior', label: '戰士' }
  };
  var TYPE_BY_KEY = { royal: 0, knight: 1, elf: 2, mage: 3, dark: 4, dragon: 5, illusion: 6 };
  // Whale scripts/character/creation.lua CLASS_DATA (authoritative creation rules).
  var WHALE_CREATE_BASE = {
    royal:    { str: 13, dex: 10, con: 10, wis: 11, cha: 13, int: 10, pts: 8 },
    knight:   { str: 16, dex: 12, con: 14, wis: 9,  cha: 8,  int: 8,  pts: 8 },
    elf:      { str: 11, dex: 12, con: 12, wis: 12, cha: 8,  int: 12, pts: 8 },
    mage:     { str: 8,  dex: 7,  con: 12, wis: 12, cha: 8,  int: 12, pts: 16 },
    dark:     { str: 12, dex: 15, con: 8,  wis: 10, cha: 9,  int: 11, pts: 10 },
    dragon:   { str: 13, dex: 11, con: 14, wis: 12, cha: 8,  int: 11, pts: 6 },
    illusion: { str: 11, dex: 10, con: 12, wis: 12, cha: 8,  int: 12, pts: 10 }
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function setText(id, v) { var e = $(id); if (e) e.textContent = (v == null ? '' : String(v)); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clsLabel(t) { var c = CLASS_BY_TYPE[num(t)]; return c ? c.label : '未知職業'; }
  function clsKey(t) { var c = CLASS_BY_TYPE[num(t)]; return c ? c.key : 'knight'; }
  // 場景名稱：玩家只看得到地名，看不到 mapId（mapId 收進 title／技術折疊區）
  function sceneName(mapId) {
    var sc = WB_SCENES[num(mapId)];
    return sc && sc.name ? sc.name : '未命名地區';
  }
  // 技術細節折疊區：主介面只放繁中說明，內部號碼／封包名一律收在這裡。
  // 傳入的是純文字行陣列，內部會 escape。
  function techDetails(summaryText, lines) {
    var body = (lines || []).filter(function (l) { return l != null && l !== ''; })
      .map(function (l) { return esc(String(l)); }).join('\n');
    if (!body) return '';
    return '<details class="wb-details"><summary>' + esc(summaryText || '技術細節') + '</summary>'
      + '<div class="wb-tech">' + body + '</div></details>';
  }
  function logSysSafe(html) { try { if (typeof logSys === 'function') logSys(html); } catch (e) {} }
  function logCombatSafe(html, type, src) { try { if (typeof logCombat === 'function') logCombat(html, type || 'player', src || null); } catch (e) {} }
  function logWorldSafe(html) { try { if (typeof logWorld === 'function') logWorld(html); } catch (e) {} }
  function rpc(method, payload) {
    var p = window.ClassicWhaleBridge.invoke(method, payload || {});
    return p.then(function (res) {
      res = res || { ok: false, error: 'empty_response' };
      WB.lastRpc[method] = res;
      if (!res.ok && (res.error === 'not_logged_in' || res.error === 'bridge_ws_disconnected' || res.error === 'bridge_ws_unavailable')) {
        handleSessionLost(res.error);
      }
      return res;
    });
  }

  // ── Styles ──────────────────────────────────────────────────────────────
  function installStyles() {
    if ($('wb-mode-style')) return;
    var st = document.createElement('style');
    st.id = 'wb-mode-style';
    st.textContent = [
      // ── 登入卡片（依設計參考圖：深綠黑底 + 金色細雙框）──
      // Keep the original hall, frame and notes together. Only position the bridge controls.
      '#main-menu.wb-entry{left:calc(50% + min(220px,22.5%) + min(2.5vw,40px));top:49.5%;transform:translate(-50%,-50%);width:min(430px,44%);box-sizing:border-box;}',
      '#login-art-stage.wb-lobby #login-meta-layer{position:fixed;top:auto!important;bottom:8px!important;left:0;width:100%;height:auto!important;transform:none;pointer-events:none;}',
      '#login-art-stage.wb-lobby #login-version{margin:0!important;}',
      '#main-menu.wb-entry{max-height:calc(100dvh - 86px);}',
      '@media(max-width:600px) and (orientation:portrait){',
      '#main-menu.wb-entry{left:5%;top:calc(var(--art-y) + 128cqw);transform:none;width:90%;max-height:calc(100dvh - var(--art-y) - 128cqw - 34px);}',
      '#main-menu.wb-entry #wb-login-card{padding:27px 18px 30px;}',
      '#wb-login-card .wb-auth-pane:not([hidden]){display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:4px 8px;}',
      '#wb-login-card .wb-auth-pane > :is(button,.wb-remember,p,#wb-reg-err,#wb-login-err){grid-column:1/-1;margin:0;}',
      '#wb-login-card .wb-auth-pane > :empty:not(input){display:none;}',
      '#wb-login-card:has(details[open]) h2{display:none;}',
      '#wb-login-card details[open] button{width:49%;font-size:12px;padding:4px 0;}',
      '}',
      '#main-menu.wb-entry > button,#main-menu.wb-entry > p{display:none!important;}',
      '#wb-login-card{position:relative;box-sizing:border-box;width:100%;max-height:100%;overflow:auto;padding:52px 42px 66px;color:#f2e6cd;background:transparent url("css/login-redesign/login-frame.png") center/100% 100% no-repeat;border:0;border-radius:0;box-shadow:none;filter:drop-shadow(0 22px 26px rgba(0,0,0,.6));}',
      '#wb-login-card::before{content:none;}',
      '#wb-login-card h2{color:#f6d482;font-family:"Noto Serif TC","Songti TC","STSong",Georgia,"Times New Roman","Microsoft JhengHei",serif;font-size:30px;font-weight:700;letter-spacing:.16em;line-height:1.2;margin:0 0 4px;text-align:center;background:linear-gradient(180deg,#fff3c4 0%,#f4d385 44%,#d39c42 78%,#a66822 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 2px 2px rgba(0,0,0,.92)) drop-shadow(0 0 10px rgba(232,170,70,.22));}',
      '#wb-login-card p.wb-sub{color:#d8b472;font-family:"Noto Serif TC","Songti TC","STSong",Georgia,"Times New Roman","Microsoft JhengHei",serif;font-size:13px;letter-spacing:.28em;margin:0 0 12px;text-align:center;text-shadow:0 1px 3px rgba(0,0,0,.9);}',
      '#wb-login-card .wb-divider{position:relative;display:flex;align-items:center;gap:10px;margin:0 0 13px;}',
      '#wb-login-card .wb-divider span{flex:1;height:1px;background:linear-gradient(90deg,transparent,rgba(214,166,86,.72),transparent);}',
      '#wb-login-card .wb-divider::after{content:"";position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;background:#dcb064;transform:rotate(45deg);box-shadow:0 0 6px rgba(236,180,86,.65);pointer-events:none;}',
      '#wb-login-card #wb-auth-tabs{display:flex;gap:8px;margin:0 0 14px;}',
      '#wb-login-card #wb-auth-tabs button{flex:1;padding:9px 8px;border-radius:2px;font-family:"Noto Serif TC","Songti TC","STSong",Georgia,"Microsoft JhengHei",serif;font-weight:700;font-size:14px;letter-spacing:.14em;cursor:pointer;border:1px solid rgba(196,150,74,.42);background:linear-gradient(180deg,rgba(34,18,11,.84),rgba(20,10,7,.88));color:#c7a978;text-shadow:0 1px 2px rgba(0,0,0,.85);transition:color .15s,border-color .15s,background .15s,box-shadow .15s;}',
      '#wb-login-card #wb-auth-tabs button:hover{color:#f0d8a4;border-color:rgba(224,180,100,.65);}','#wb-login-card #wb-auth-tabs button.wb-active{border-color:#d9b268;background:linear-gradient(180deg,rgba(112,56,32,.90),rgba(62,28,17,.92));color:#fbe9bd;box-shadow:inset 0 1px 0 rgba(255,226,168,.26),0 0 14px rgba(200,140,60,.18);}',
      '#wb-login-card .wb-auth-pane[hidden]{display:none;}',
      '#wb-login-card p.wb-auth-hint{color:#b59b77;font-size:12px;line-height:1.5;margin:0 0 12px;text-align:center;text-shadow:0 1px 2px rgba(0,0,0,.8);}',
      '#wb-login-card label{display:block;font-size:12.5px;color:#d2b383;margin:10px 0 5px;letter-spacing:.08em;text-shadow:0 1px 2px rgba(0,0,0,.85);}',
      '#wb-login-card label.wb-remember{display:flex;align-items:center;gap:8px;margin:12px 0 2px;font-size:13px;color:#e6d2a8;cursor:pointer;}',
      '#wb-login-card label.wb-remember input{appearance:none;-webkit-appearance:none;width:17px;height:17px;margin:0;cursor:pointer;flex:none;border:1px solid rgba(214,172,96,.72);border-radius:2px;background:rgba(16,8,5,.88);box-shadow:inset 0 1px 2px rgba(0,0,0,.65);transition:background .12s,border-color .12s,box-shadow .12s;}',
      '#wb-login-card label.wb-remember input:checked{background:#d5a451 url("data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2012%2010%22%3E%3Cpath%20d=%22M1%205.2%204.3%208.5%2011%201.5%22%20fill=%22none%22%20stroke=%22%23241208%22%20stroke-width=%222.2%22%20stroke-linecap=%22round%22%20stroke-linejoin=%22round%22/%3E%3C/svg%3E") center/11px 9px no-repeat;border-color:#f0cd8a;box-shadow:0 0 8px rgba(230,170,80,.35);}',
      '#wb-login-card label.wb-remember input:focus-visible{outline:2px solid rgba(232,196,124,.75);outline-offset:2px;}',
      '#wb-login-card p.wb-remember-note{color:#b29a7a;font-size:11px;line-height:1.45;margin:0 0 4px 24px;}',
      '#wb-login-card input[type=text],#wb-login-card input[type=password]{width:100%;box-sizing:border-box;height:44px;background:rgba(18,9,6,.88);border:1px solid rgba(194,148,76,.62);border-radius:2px;color:#f8eed8;padding:0 12px;font-size:15px;outline:none;font-family:inherit;transition:border-color .12s,box-shadow .12s,background .12s;box-shadow:inset 0 2px 6px rgba(0,0,0,.55),0 1px 0 rgba(255,222,168,.07);}',
      '#wb-login-card input[type=text]:focus,#wb-login-card input[type=password]:focus{border-color:#edc886;background:rgba(24,12,8,.93);box-shadow:inset 0 2px 6px rgba(0,0,0,.55),0 0 0 2px rgba(226,178,96,.22),0 0 14px rgba(220,160,70,.18);}','#wb-login-card input::placeholder{color:#9a8468;}','#wb-login-card input:focus-visible{outline:none;}',
      '#wb-login-card .wb-pw-wrap{position:relative;}',
      '#wb-login-card .wb-pw-wrap input{padding-right:46px;}',
      '#wb-login-card .wb-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:34px;height:34px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:2px;cursor:pointer;color:#d2af74;padding:0;}',
      '#wb-login-card .wb-eye svg{width:19px;height:19px;display:block;pointer-events:none;}','#wb-login-card .wb-eye:hover,#wb-login-card .wb-eye:focus-visible{color:#ffe3a6;}','#wb-login-card .wb-eye:focus-visible{outline:1px solid rgba(232,196,124,.7);outline-offset:-2px;}',
      '#wb-login-card .wb-primary{position:relative;display:block;width:100%;box-sizing:border-box;margin-top:14px;padding:13px 16px;font-family:"Noto Serif TC","Songti TC","STSong",Georgia,"Times New Roman","Microsoft JhengHei",serif;font-size:20px;font-weight:700;letter-spacing:.2em;color:#fbe9c0;cursor:pointer;border:1px solid #d1a65c;border-radius:2px;background:linear-gradient(180deg,#8a4a2c 0%,#6a2f1c 46%,#40190f 100%);box-shadow:inset 0 1px 0 rgba(255,228,174,.32),inset 0 -12px 20px rgba(0,0,0,.38),0 8px 22px rgba(0,0,0,.55),0 0 16px rgba(190,120,50,.14);text-shadow:0 1px 3px rgba(0,0,0,.9);transition:filter .15s,border-color .15s,box-shadow .15s;}',
      '#wb-login-card .wb-primary:hover{filter:brightness(1.12);border-color:#f2cd8b;box-shadow:inset 0 1px 0 rgba(255,232,184,.4),inset 0 -12px 20px rgba(0,0,0,.34),0 8px 22px rgba(0,0,0,.55),0 0 22px rgba(232,170,80,.3);}','#wb-login-card .wb-primary:focus-visible{outline:2px solid rgba(232,196,124,.8);outline-offset:2px;}',
      '#wb-login-card .wb-primary:disabled{opacity:.55;cursor:default;filter:saturate(.7);}',
      '#wb-login-card .wb-secondary{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;box-sizing:border-box;margin-top:10px;padding:11px 14px;font-family:inherit;font-size:14px;letter-spacing:.04em;color:#e4cda0;cursor:pointer;border:1px solid rgba(192,148,80,.5);border-radius:2px;background:linear-gradient(180deg,rgba(44,22,14,.85),rgba(24,12,8,.9));text-shadow:0 1px 2px rgba(0,0,0,.85);transition:border-color .15s,color .15s,background .15s;}',
      '#wb-login-card .wb-secondary:hover{border-color:#d9b268;color:#fbe9bd;background:linear-gradient(180deg,rgba(58,28,17,.9),rgba(30,14,9,.92));}','#wb-login-card .wb-secondary:focus-visible{outline:1px solid rgba(232,196,124,.7);outline-offset:2px;}',
      '#wb-login-card p.wb-auth-note{color:#b59d7d;font-size:12px;line-height:1.5;margin:16px 0 0;text-align:center;text-shadow:0 1px 2px rgba(0,0,0,.8);}',
      '#wb-login-card details{margin-top:8px;text-align:center;font-size:12.5px;color:#c9ae86;}','#wb-login-card summary{list-style:none;}','#wb-login-card summary::-webkit-details-marker{display:none;}','#wb-login-card summary::before{content:"▸";display:inline-block;margin-right:5px;color:#d9b268;transition:transform .15s,color .15s;}','#wb-login-card details[open] summary{color:#f6d482;}','#wb-login-card details[open] summary::before{transform:rotate(90deg);color:#f6d482;}',
      '#wb-login-card summary{cursor:pointer;}',
      '#wb-login-card details button{width:100%;margin:4px 0;padding:7px 6px;font-size:13px;color:#edd9b1;border:1px solid rgba(192,148,80,.45);border-radius:2px;background:rgba(30,16,10,.84);cursor:pointer;}','#wb-login-card details button:hover{border-color:#d9b268;color:#fbe9bd;}',
      // 緊湊版（手機／矮屏）：保留標題、分頁、欄位、主按鈕與版本；次要文案與分隔線省略，避免卡片超過視口。
      '@media(max-width:600px),(max-height:760px){',
      '#wb-login-card{padding:27px 18px 30px;line-height:1.22;background-color:#23110a;background-image:url("css/login-redesign/corner-tl.png"),url("css/login-redesign/corner-tr.png"),url("css/login-redesign/corner-bl.png"),url("css/login-redesign/corner-br.png"),url("css/login-redesign/crest-top.png"),url("css/login-redesign/crest-bottom.png"),linear-gradient(270deg,transparent 0 7px,rgba(201,152,74,.9) 7px 9px,transparent 9px 11px,rgba(240,199,119,.85) 11px 12px,transparent 12px 14px),linear-gradient(90deg,transparent 0 7px,rgba(201,152,74,.9) 7px 9px,transparent 9px 11px,rgba(240,199,119,.85) 11px 12px,transparent 12px 14px),linear-gradient(0deg,transparent 0 7px,rgba(201,152,74,.9) 7px 9px,transparent 9px 11px,rgba(240,199,119,.85) 11px 12px,transparent 12px 14px),linear-gradient(180deg,transparent 0 7px,rgba(201,152,74,.9) 7px 9px,transparent 9px 11px,rgba(240,199,119,.85) 11px 12px,transparent 12px 14px),url("css/login-redesign/panel-dark.webp");background-position:left top,right top,left bottom,right bottom,center top,center bottom,right center,left center,center bottom,center top,center;background-size:58px auto,58px auto,58px auto,58px auto,60px auto,56px auto,16px 100%,16px 100%,100% 16px,100% 16px,cover;background-repeat:no-repeat;}',
      '#wb-login-card h2{font-size:20px;margin:0 0 6px;}',
      '#wb-login-card .wb-sub,#wb-login-card .wb-divider,#wb-login-card .wb-secondary,#wb-login-card .wb-auth-note{display:none;}',
      '#wb-login-card #wb-auth-tabs{margin-bottom:6px;}',
      '#wb-login-card label,#wb-login-card label.wb-remember{margin:4px 0 2px;}','#wb-login-card .wb-primary{margin-top:4px;}','#wb-login-card p.wb-remember-note{margin-left:22px;font-size:10.5px;}',
      '#wb-login-card input[type=text],#wb-login-card input[type=password]{height:37px;font-size:16px;}',
      '#wb-login-card .wb-primary{margin-top:5px;padding:8px;}',
      '#wb-login-card #wb-login-err,#wb-login-card #wb-reg-err{margin-top:4px;min-height:0;}',
      '}',
      '#wb-login-err,#wb-reg-err{min-height:18px;color:#f0a898;font-size:12.5px;line-height:1.45;margin-top:10px;}',
      // #wb-name-row / #wb-world / #wb-actionbar / #wb-dialog 的外觀已移到 css/wb-ui-unify.css
      // （body.wb-mode 限定），此處只留版面與 z-index，避免兩份硬編碼色值各自漂移。
      '#wb-name-row{position:absolute;z-index:30;}',
      '#wb-world{position:absolute;inset:0;overflow:hidden;background:#0b1118;z-index:1;}',
      '#wb-scene{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;background:#0b1118;background-repeat:no-repeat;}',
      // 場景圖以「世界格」為單位定位（1 格 = 固定 art px），桌機與手機同一比例；由 updateScenePan 設定尺寸與平移。
      // 只有一張 Classic 原圖：object-fit:contain 保持 16:9 原比例，不重複平鋪。
      '#wb-scene-img{position:absolute;left:0;top:0;width:100px;height:100px;max-width:none!important;max-height:none!important;object-fit:contain;object-position:0 0;pointer-events:none;user-select:none;will-change:transform;}',
      '#wb-scene-missing{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);color:#fecaca;font-size:13px;line-height:1.5;text-align:center;background:rgba(15,23,42,.88);border:1px solid #7f1d1d;border-radius:8px;padding:8px 12px;}',
      // 場景圖只覆蓋部分地圖（fallback 試點）時，走出圖面覆蓋範圍就明說沒有圖，不偽造地形。
      '#wb-scene-gap{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);color:#fde68a;font-size:12px;line-height:1.4;text-align:center;background:rgba(15,23,42,.86);border:1px solid #78350f;border-radius:8px;padding:5px 10px;max-width:80%;}',
      '#wb-world .wb-grid{display:none;}',
      '#wb-tokens{position:absolute;inset:0;z-index:1;}',
      // 位置由 rAF 取樣器逐幀更新（Pipi frame-locked），CSS 不得再掛 left/top transition，否則每一步都被拖成獨立滑动。
      '.wb-tok{position:absolute;left:0;top:0;transform:translate3d(0,0,0) translate(-50%,-100%);will-change:transform;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:1px;cursor:pointer;user-select:none;pointer-events:auto;background:none;border:0;padding:0;min-width:0;font-size:11px;line-height:1.15;white-space:nowrap;}',
      '.wb-tok .wb-spr{position:relative;display:inline-block;line-height:0;}',
      '.wb-tok .wb-spr img.wb-body{position:relative;z-index:1;display:block;width:auto;height:calc(var(--wb-ts,44px) * 2.0);pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.45));}',
      '.wb-tok .wb-spr img.wb-shadow{position:absolute;left:0;top:0;z-index:0;display:block;width:auto;height:calc(var(--wb-ts,44px) * 2.0);opacity:.5;pointer-events:none;}',
      '.wb-tok.wb-class-sized .wb-spr :is(img.wb-body,img.wb-shadow){height:calc(var(--wb-ts,44px) * var(--wb-class-size));}',
      '.wb-tok.wb-class-sized .wb-spr{margin-bottom:calc(-1 * var(--wb-ts,44px) * var(--wb-class-foot));}',
      // Feedback B：sprites 統一原生像素密度（背景 art 24px/tile）：顯示高 = 原生像素高 * ts / 24。
      '.wb-tok.wb-npc .wb-spr img.wb-body,.wb-tok.wb-npc .wb-spr img.wb-shadow{height:calc(var(--wb-npc-nat-h, 59) * var(--wb-ts,44px) / 24);}',
      // 怪物：同一原生素材像素比例（NPC 59px 原生高 = 1.5 格），並依量到的透明底邊對齊腳底。
      '.wb-tok.wb-mob .wb-spr img.wb-body,.wb-tok.wb-mob .wb-spr img.wb-shadow{height:var(--wb-mob-h,calc(var(--wb-ts,44px) * 2.0));}',
      '.wb-tok.wb-mob .wb-spr{margin-bottom:calc(-1 * var(--wb-mob-foot,0px));}',
      '.wb-tok.wb-item .wb-spr img.wb-body{height:calc(var(--wb-ts,44px) * 0.8);filter:drop-shadow(0 1px 2px rgba(0,0,0,.75));}',
      '.wb-tok.wb-self{color:#fff;font-weight:700;z-index:4000;pointer-events:none;}',
      '.wb-tok.wb-npc{color:#fde68a;}',
      '.wb-tok.wb-mob{color:#fecaca;}',
      '.wb-tok.wb-item{color:#bbf7d0;}',
      '.wb-tok.wb-player{color:#93c5fd;}',
      '.wb-tok.wb-object{color:#94a3b8;}',
      // removeEntity / entity pair (return-to-spawn): fade out, then drop. Position stays driven by the sampler.
      '.wb-tok.wb-tok-leave{opacity:0!important;transition:opacity .18s linear;pointer-events:none;}',
      '.wb-tok.wb-tok-enter{animation:wbTokEnter .22s ease-out;}',
      '@keyframes wbTokEnter{from{opacity:0}to{opacity:1}}',
      '.wb-tok.wb-target .wb-spr img.wb-body{filter:drop-shadow(0 0 5px #fbbf24) drop-shadow(0 2px 2px rgba(0,0,0,.5));}',
      '.wb-tok.wb-dead{opacity:.32;filter:grayscale(1);}',
      '.wb-tok.wb-dying{opacity:1;filter:none;pointer-events:none;}',
      '.wb-tok.wb-dead-fade{opacity:0!important;transition:opacity .48s linear;pointer-events:none;}',
      '.wb-tok .wb-missing-asset{display:inline-block;font-size:10px;line-height:1.2;color:#fecaca;background:none;border:0;padding:0;max-width:120px;white-space:normal;text-align:center;text-shadow:0 1px 2px #000,0 0 3px #000;font-weight:700;}',
      '.wb-tok .wb-name{font-size:11px;line-height:1.2;color:#e5e7eb;text-shadow:0 1px 2px #000,0 0 3px #000;white-space:nowrap;pointer-events:none;}',
      '.wb-tok.wb-npc .wb-name{color:#fde68a;}',
      '.wb-tok.wb-mob .wb-name{color:#fecaca;}',
      '.wb-tok.wb-item .wb-name{color:#bbf7d0;font-size:10px;}',
      '.wb-tok.wb-self .wb-name,.wb-tok.wb-player .wb-name,.wb-tok.wb-npc .wb-name,.wb-tok.wb-mob .wb-name{order:-1;position:relative;z-index:2;}',
      // Monster frames carry very different transparent headroom inside one 2×tile canvas;
      // --wb-name-pull is measured per monster sprite (see ensureMobNamePull) so the name sits just
      // above the opaque head instead of at the top of the canvas. Never onto the body.
      '.wb-tok.wb-mob .wb-name{margin-bottom:calc(-1 * var(--wb-name-pull,0px));}',
      '.wb-tok.wb-class-sized .wb-name{margin-bottom:calc(4px - var(--wb-ts,44px) * var(--wb-class-head));}',
      '.wb-tok.wb-self .wb-name{color:#fff;font-size:12px;font-weight:700;text-shadow:0 1px 2px #000,0 0 4px #000;}',
      '.wb-tok .wb-sub{font-size:9px;color:#cbd5e1;font-weight:400;text-shadow:0 1px 2px #000;}',
      '.wb-tok .wb-hp{width:38px;height:4px;background:#450a0a;border:1px solid rgba(0,0,0,.55);border-radius:2px;overflow:hidden;}',
      '.wb-tok .wb-hp>i{display:block;height:100%;background:#ef4444;}',
      '.wb-float{position:absolute;transform:translate(-50%,-50%);font-weight:800;font-size:16px;color:#fde68a;text-shadow:0 1px 2px #000,0 0 4px #000;pointer-events:none;animation:wbFloat .95s ease-out forwards;z-index:6;white-space:nowrap;}',
      '.wb-float.wb-dmg{color:#ff6b6b;font-size:20px;}',
      '.wb-float.wb-heal{color:#4ade80;}',
      '.wb-float.wb-mp{color:#60a5fa;}',
      '@keyframes wbFloat{0%{opacity:1;transform:translate(-50%,-50%) scale(.8)}25%{opacity:1;transform:translate(-50%,-120%) scale(1.18)}100%{opacity:0;transform:translate(-50%,-230%) scale(1)}}',
      '.wb-tok.wb-lunge{animation:wbLunge .3s ease-out;}',
      '@keyframes wbLunge{0%{filter:brightness(2.2)}100%{filter:brightness(1)}}',
      '.wb-tok.wb-hit{animation:wbHit .34s ease-out;}',
      '@keyframes wbHit{0%{transform:translate(-50%,-100%) translateX(-4px)}30%{transform:translate(-50%,-100%) translateX(4px)}60%{transform:translate(-50%,-100%) translateX(-3px)}100%{transform:translate(-50%,-100%)}}',
      '.wb-tok.wb-cast{animation:wbCast .45s ease-out;}',
      '@keyframes wbCast{0%{filter:drop-shadow(0 0 0 rgba(96,165,250,.95))}100%{filter:drop-shadow(0 0 14px rgba(96,165,250,0))}}',
      '.wb-ring{position:absolute;width:36px;height:36px;border-radius:50%;border:2px solid #60a5fa;transform:translate(-50%,-50%);pointer-events:none;animation:wbRing .55s ease-out forwards;z-index:4;}',
      '@keyframes wbRing{0%{opacity:1;transform:translate(-50%,-50%) scale(.3)}100%{opacity:0;transform:translate(-50%,-50%) scale(2.6)}}',
      '.wb-skillfx{position:absolute;transform:translate(-50%,-50%);z-index:5;pointer-events:none;}',
      '.wb-skillfx img{display:block;height:calc(var(--wb-ts,44px) * 1.9);width:auto;mix-blend-mode:screen;filter:drop-shadow(0 0 4px rgba(96,165,250,.45));}',
      '#wb-actionbar{position:absolute;left:50%;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:3px;flex-wrap:nowrap;justify-content:center;max-width:calc(100vw - 12px);padding:3px 6px;}',
      '#wb-actionbar>span{white-space:nowrap;flex:0 0 auto;}#wb-map-label{margin-right:2px;}',
      '#wb-actionbar button{flex:0 0 auto;white-space:nowrap;}',
      '#wb-hint{position:absolute;left:50%;transform:translateX(-50%);z-index:5;padding:2px 8px;pointer-events:none;white-space:nowrap;max-width:96vw;overflow:hidden;text-overflow:ellipsis;}',
      '#wb-dialog{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(430px,88vw);max-height:62vh;overflow:auto;padding:12px;}',
      '#wb-dialog h3{margin:0 0 6px;}',
      '#wb-dialog .wb-dlg-body{line-height:1.5;white-space:pre-wrap;word-break:break-word;}',
      '#wb-dialog .wb-dlg-close{margin-top:10px;padding:0 12px;}',
      '.wb-tab-note{padding:8px;font-size:13px;color:#cbd5e1;line-height:1.5;}',
      '.wb-row{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border:1px solid #334155;border-radius:6px;background:rgba(30,41,59,.6);font-size:13px;color:#e2e8f0;}',
      '.wb-row .wb-row-main{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.wb-row .wb-row-name{font-weight:700;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.wb-row .wb-row-sub{font-size:11px;color:#94a3b8;}',
      '.wb-row button{padding:3px 8px;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}',
      '.wb-row button.wb-gold{border-color:#b89243;background:#4a3c1a;color:#fff3c7;}',
      '.wb-row button.wb-red{border-color:#b8452f;background:linear-gradient(180deg,#7a2e20,#3d1710);color:#ffe7dc;min-height:32px;padding:0 12px;}',
      '.wb-section-title{padding:2px 2px 4px;font-size:12px;font-weight:700;color:#fde68a;letter-spacing:.02em;}',
      '#wb-vfx-slot .btn{width:100%!important;box-sizing:border-box;margin-top:6px;text-align:center;}',
      // 斷線／重連引導（P2-02）：新的 WS 連線是獨立 Whale session，需重新登入；存檔由伺服器保留。
      '#wb-reconnect-overlay{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,6,4,.78);}',
      '#wb-reconnect-overlay[hidden]{display:none!important;}',
      '#wb-reconnect-card{position:relative;box-sizing:border-box;width:min(420px,92vw);padding:22px 24px 18px;color:#f2e6cd;background:radial-gradient(130% 90% at 50% -12%,rgba(74,53,26,.98),rgba(22,14,10,.98));border:1px solid #c69c4a;border-radius:3px;box-shadow:0 12px 42px rgba(0,0,0,.6);text-align:center;}',
      '#wb-reconnect-card::before{content:"";position:absolute;inset:5px;border:1px solid rgba(198,156,74,.34);pointer-events:none;}',
      '#wb-reconnect-card h2{margin:0 0 10px;font-family:Georgia,"Times New Roman","Microsoft JhengHei",serif;font-size:22px;letter-spacing:.08em;color:#f3dfae;}',
      '#wb-reconnect-card p{margin:0 0 10px;font-size:14px;line-height:1.55;color:#e4d0aa;}',
      '#wb-reconnect-card .wb-reconnect-note{font-size:12px;color:#c9ab7c;}',
      '#wb-relogin-btn{display:block;width:100%;box-sizing:border-box;margin-top:12px;padding:11px 14px;border:1px solid #e3b870;border-radius:2px;background:linear-gradient(180deg,#c69c4a,#7a5520);color:#1a1108;font-family:inherit;font-size:15px;font-weight:700;letter-spacing:.12em;cursor:pointer;}',
      '#wb-relogin-btn:hover{filter:brightness(1.1);}',
      '#wb-relogin-btn:focus-visible{outline:2px solid rgba(232,196,124,.8);outline-offset:2px;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  // Bridge-only entry in the existing lobby.
  // 玩家頁全程隱藏技術徽標，保留宿主更新的文字供測試讀取。
  function hideBridgeBar() {
    try {
      var d = window.parent && window.parent !== window ? window.parent.document : null;
      var bar = d && d.getElementById('bridgeBar');
      if (bar && window.parent.location.pathname === '/play/') bar.style.display = 'none';
    } catch (e) {}
  }
  function wbEyeSvg(slashed) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
      + '<path d="M1.9 12S5.5 5.8 12 5.8 22.1 12 22.1 12 18.5 18.2 12 18.2 1.9 12 1.9 12Z"/><circle cx="12" cy="12" r="3.1"/>'
      + (slashed ? '<path d="M4 20 20 4"/>' : '')
      + '</svg>';
  }
  function mountLoginCard() {
    if ($('wb-login-card')) return;
    var el = document.createElement('div');
    var menu = $('main-menu');
    $('login-art-stage').classList.add('wb-lobby');
    hideBridgeBar();
    menu.classList.add('wb-entry');
    el.innerHTML = '<div id="wb-login-card" role="region" aria-label="放置天堂 冒險者登入">'
      + '<h2>放置天堂</h2>'
      + '<p class="wb-sub">冒險者登入</p>'
      + '<div class="wb-divider" aria-hidden="true"><span></span></div>'
      + '<div id="wb-auth-tabs" role="tablist">'
      +   '<button type="button" role="tab" id="wb-tab-login" data-wb-auth-tab="login" aria-selected="true">登入</button>'
      +   '<button type="button" role="tab" id="wb-tab-register" data-wb-auth-tab="register" aria-selected="false">註冊</button>'
      + '</div>'
      // ── 登入分頁
      + '<div id="wb-pane-login" class="wb-auth-pane">'
      +   '<label for="wb-login-account">帳號</label><input id="wb-login-account" type="text" autocomplete="username" maxlength="32">'
      +   '<label for="wb-login-password">密碼</label>'
      +   '<div class="wb-pw-wrap"><input id="wb-login-password" type="password" autocomplete="current-password" maxlength="64">'
      +     '<button type="button" class="wb-eye" id="wb-eye-login" aria-label="顯示密碼" aria-pressed="false"></button></div>'
      +   '<label class="wb-remember"><input type="checkbox" id="wb-remember-account"><span>記住帳號</span></label>'
      +   '<p class="wb-remember-note">只記住帳號，密碼不會儲存在此瀏覽器</p>'
      +   '<div id="wb-login-err"></div>'
      +   '<button type="button" id="wb-login-submit" class="wb-primary">進入遊戲</button>'
      +   '<button type="button" id="wb-login-toreg" class="wb-secondary">'
      +     '<span>請輸入帳號後點我即可註冊</span></button>'
      + '</div>'
      // ── 註冊分頁
      + '<div id="wb-pane-register" class="wb-auth-pane" hidden>'
      +   '<label for="wb-reg-account">帳號</label><input id="wb-reg-account" type="text" autocomplete="username" maxlength="32" placeholder="3–32 字，英數">'
      +   '<label for="wb-reg-password">密碼</label>'
      +   '<div class="wb-pw-wrap"><input id="wb-reg-password" type="password" autocomplete="new-password" maxlength="64" placeholder="至少 8 位（限英文字母、數字、_、?）">'
      +     '<button type="button" class="wb-eye" id="wb-eye-reg" aria-label="顯示密碼" aria-pressed="false"></button></div>'
      +   '<label for="wb-reg-password2">確認密碼</label>'
      +   '<div class="wb-pw-wrap"><input id="wb-reg-password2" type="password" autocomplete="new-password" maxlength="64" placeholder="請再次輸入密碼">'
      +     '<button type="button" class="wb-eye" id="wb-eye-reg2" aria-label="顯示密碼" aria-pressed="false"></button></div>'
      +   '<div id="wb-reg-err"></div>'
      +   '<button type="button" id="wb-reg-submit" class="wb-primary">建立帳號</button>'
      +   '<button type="button" id="wb-reg-cancel" class="wb-secondary">返回登入</button>'
      + '</div>'
      + '<p class="wb-auth-note">首次註冊後即可建立角色</p>'
      + '</div>';
    menu.appendChild(el.firstElementChild);
    $('wb-login-submit').addEventListener('click', doLogin);
    $('wb-login-password').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doLogin(); } });
    $('wb-login-account').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('wb-login-password').focus(); } });
    $('wb-login-toreg').addEventListener('click', function () {
      var acc = ($('wb-login-account').value || '').trim();
      setAuthTab('register');
      if (acc && !$('wb-reg-account').value) $('wb-reg-account').value = acc;
    });
    ['wb-eye-login', 'wb-eye-reg', 'wb-eye-reg2'].forEach(function (id) { var b = $(id); if (b) b.innerHTML = wbEyeSvg(false); });
    // 記住帳號：只存帳號，不存密碼
    try { var _ra = localStorage.getItem('wb_remember_account'); if (_ra) { $('wb-login-account').value = _ra; $('wb-remember-account').checked = true; } } catch (e) {}
    // 密碼顯示／隱藏：金色線性眼形（睜眼＝目前隱藏，斜線眼＝目前顯示）
    [['wb-eye-login', 'wb-login-password'], ['wb-eye-reg', 'wb-reg-password'], ['wb-eye-reg2', 'wb-reg-password2']].forEach(function (p) {
      var btn = $(p[0]), inp = $(p[1]);
      if (!btn || !inp) return;
      btn.addEventListener('click', function () {
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.innerHTML = wbEyeSvg(show);
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? '隱藏密碼' : '顯示密碼');
      });
    });
    // 註冊分頁
    $('wb-reg-submit').addEventListener('click', doRegister);
    $('wb-reg-cancel').addEventListener('click', function () { setAuthTab('login'); });
    $('wb-reg-password2').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doRegister(); } });
    $('wb-reg-account').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('wb-reg-password').focus(); } });
    $('wb-reg-password').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('wb-reg-password2').focus(); } });
    // 分頁切換
    Array.prototype.forEach.call(document.querySelectorAll('#wb-login-card [data-wb-auth-tab]'), function (btn) {
      btn.addEventListener('click', function () { setAuthTab(btn.getAttribute('data-wb-auth-tab')); });
    });
  }

  // 登入失敗 → 繁中說明（保留 Whale 原始 error/reason 供排查，但不再把技術字串丟給玩家）
  function wbLoginErrorText(res) {
    var e = res && res.error, reason = res && res.reason;
    if (e === 'login_rejected') {
      if (String(reason) === '155') return '此帳號尚未註冊';
      if (String(reason) === '8') return '帳號或密碼不正確';
      if (String(reason) === '7') return '此帳號已在線上，請先登出再試';
      if (String(reason) === '0x16') return '此帳號已在線上，請先登出再試';
      return '登入遭伺服器拒絕';
    }
    if (e === 'whale_unreachable') return '無法連線到伺服器，請稍後再試';
    if (e === 'no_login_response') return '伺服器沒有回應，請稍後再試';
    if (e === 'bridge_ws_disconnected' || e === 'bridge_ws_unavailable' || e === 'bridge_ws_send_failed') return '與伺服器連線中斷，請稍後再試';
    if (e === 'account_required') return '請輸入帳號';
    if (e === 'version_send_failed' || e === 'login_send_failed') return '與伺服器連線失敗，請稍後再試';
    return '登入失敗，請稍後再試。';
  }

  // 切換 登入／註冊 分頁（不重設已輸入內容，方便改打另一個）
  function setAuthTab(tab) {
    var isReg = tab === 'register';
    var pl = $('wb-pane-login'), pr = $('wb-pane-register');
    if (pl) pl.hidden = isReg;
    if (pr) pr.hidden = !isReg;
    var tl = $('wb-tab-login'), tr = $('wb-tab-register');
    if (tl) { tl.setAttribute('aria-selected', isReg ? 'false' : 'true'); tl.classList.toggle('wb-active', !isReg); }
    if (tr) { tr.setAttribute('aria-selected', isReg ? 'true' : 'false'); tr.classList.toggle('wb-active', isReg); }
    setText('wb-login-err', '');
    setText('wb-reg-err', '');
    var f = isReg ? $('wb-reg-account') : $('wb-login-account');
    if (f) f.focus();
  }

  function showLoginCard() {
    mountLoginCard();
    $('main-menu').classList.remove('hidden');
    setText('wb-login-err', '');
    setText('wb-reg-err', '');
    setAuthTab('login');
    var acc = $('wb-login-account');
    if (acc && !acc.value && WB.account) acc.value = WB.account;
    var pw = $('wb-login-password');
    if (pw) pw.value = '';
    var rp = $('wb-reg-password'), rp2 = $('wb-reg-password2');
    if (rp) rp.value = '';
    if (rp2) rp2.value = '';
    // 每次開啟都把密碼欄還原成隱藏狀態（避免上次看過明文就留著）
    [['wb-eye-login', 'wb-login-password'], ['wb-eye-reg', 'wb-reg-password'], ['wb-eye-reg2', 'wb-reg-password2']].forEach(function (p) {
      var btn = $(p[0]), inp = $(p[1]);
      if (!inp || !btn) return;
      inp.type = 'password';
      btn.innerHTML = wbEyeSvg(false);
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', '顯示密碼');
    });
    if (acc && !acc.value) acc.focus(); else if (pw) pw.focus();
  }

  var loggingIn = false;
  // 「選擇角色」需要重新向 Whale 認證以取得權威角色列表；帳密只保留在本次頁面
  // 記憶體（不寫入 localStorage/sessionStorage/表單），登出或斷線即清除。
  var sessionCredentials = null;
  function doLogin() {
    if (loggingIn) return;
    var account = ($('wb-login-account').value || '').trim();
    var password = $('wb-login-password').value || '';
    if (!account) { setText('wb-login-err', '請輸入帳號'); return; }
    loggingIn = true;
    setText('wb-login-err', '登入中…');
    rpc('login', { account: account, password: password }).then(function (res) {
      loggingIn = false;
      if (!res.ok) {
        setText('wb-login-err', wbLoginErrorText(res));
        return;
      }
      WB.account = account;
      sessionCredentials = { account: account, password: password };
      WB.characters = res.characters || res.characterSlots || [];
      WB.maxSlots = res.maxSlots || 6;
      WB.connection.reloginRequired = false;
      hideReconnectOverlay();
      $('wb-login-password').value = '';
      // 記住帳號：只存帳號，密碼永不寫入任何儲存
      try {
        if ($('wb-remember-account') && $('wb-remember-account').checked) localStorage.setItem('wb_remember_account', account);
        else localStorage.removeItem('wb_remember_account');
      } catch (e) {}
      showWhaleLoadSelect();
      logSysSafe('<span class="wb-log-ok">登入成功：' + esc(account) + '（角色 ' + WB.characters.length + '/' + WB.maxSlots + '）</span>');
    });
  }

  // 密碼規則（P 批）：最少 8 位；特殊符號只允許底線 _ 或問號 ?（其餘英數）
  var PASSWORD_SAFE_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_?';
  function isAllowedPassword(pw) {
    if (typeof pw !== 'string' || pw.length < 8 || pw.length > 64) return false;
    for (var i = 0; i < pw.length; i++) if (PASSWORD_SAFE_CHARS.indexOf(pw.charAt(i)) < 0) return false;
    return true;
  }

  // ── Register ────────────────────────────────────────────────────────────
  // L1JGO-Whale 沒有獨立註冊封包：只有 C_OPCODE_LOGIN(119)，且 config
  // auto_create_accounts = true → 帳號不存在時 Whale 自己 INSERT。因此註冊分頁
  // 打 whale-bridge 的 register RPC（內部就是真實 C_LOGIN），成不成功都看 Whale 回應。
  var registering = false;
  function doRegister() {
    if (registering) return;
    var account = ($('wb-reg-account').value || '').trim();
    var password = $('wb-reg-password').value || '';
    var password2 = $('wb-reg-password2').value || '';

    // 前端檢查（繁中提示）；真正的權威仍是 Whale
    if (!account) { setText('wb-reg-err', '請輸入帳號'); $('wb-reg-account').focus(); return; }
    if (account.length < 3) { setText('wb-reg-err', '帳號至少 3 個字'); $('wb-reg-account').focus(); return; }
    if (account.length > 32) { setText('wb-reg-err', '帳號最多 32 個字'); $('wb-reg-account').focus(); return; }
    if (!/^[A-Za-z0-9_]+$/.test(account)) { setText('wb-reg-err', '帳號只能使用英文字母、數字與底線'); $('wb-reg-account').focus(); return; }
    if (!password) { setText('wb-reg-err', '請輸入密碼'); $('wb-reg-password').focus(); return; }
    if (password.length < 8) { setText('wb-reg-err', '密碼最少 8 位'); $('wb-reg-password').focus(); return; }
    if (password.length > 64) { setText('wb-reg-err', '密碼最多 64 個字'); $('wb-reg-password').focus(); return; }
    if (!isAllowedPassword(password)) { setText('wb-reg-err', '密碼只能使用大小寫英文字母、數字、底線 _ 或問號 ?'); $('wb-reg-password').focus(); return; }
    if (password !== password2) { setText('wb-reg-err', '兩次輸入的密碼不一致'); $('wb-reg-password2').focus(); return; }

    registering = true;
    setText('wb-reg-err', '建立帳號中…');
    rpc('register', { account: account, password: password }).then(function (res) {
      registering = false;
      if (!res.ok) {
        var msg;
        if (res.error === 'account_exists') msg = '此帳號已存在，請改用其他帳號或回登入分頁。';
        else if (res.error === 'account_not_found') msg = '此帳號尚未註冊；目前未開放自助註冊，請使用已開通帳號。';
        else if (res.error === 'account_already_online') msg = '此帳號正在線上，請先登出再試。';
        else if (res.error === 'account_required') msg = '請輸入帳號';
        else if (res.error === 'password_required') msg = '請輸入密碼';
        else if (res.error === 'password_too_short') msg = '密碼最少 8 位';
        else if (res.error === 'password_too_long') msg = '密碼最多 64 個字';
        else if (res.error === 'password_invalid_chars') msg = '密碼只能使用大小寫英文字母、數字、底線 _ 或問號 ?';
        else if (res.error === 'whale_unreachable') msg = '無法連線到 伺服器，請稍後再試。';
        else msg = '註冊失敗，請稍後再試。';
        setText('wb-reg-err', msg);
        return;
      }
      // Whale 已接受憑証。註冊成功後**不自動假裝登入**：先確認新帳號確實進了選角，
      // 再把同一組憑証交給既有的登入路徑，讓使用者看到真實的 Whale 選角畫面。
      // 理由：註冊與登入是兩個意圖，直接跳進遊戲會讓使用者無法分辨「註冊成功」與「已登入」；
      // 這裡只在 Whale 已回傳合法 session 的前提下才進選角，不做任何前端偽造。
      WB.account = account;
      sessionCredentials = { account: account, password: password };
      WB.characters = res.characters || res.characterSlots || [];
      WB.maxSlots = res.maxSlots || 6;
      $('wb-reg-password').value = '';
      $('wb-reg-password2').value = '';
      setText('wb-reg-err', ''); // P3-02：成功後不得殘留「建立帳號中…」
      showWhaleLoadSelect();
      logSysSafe('<span class="wb-log-ok">帳號已建立：' + esc(account) + '（角色 ' + WB.characters.length + '/' + WB.maxSlots + '）</span>');
    });
  }

  // ── Character select (existing #load-select-panel visuals) ──────────────
  function charForDisplaySlot(n) {
    // display slot n is 1-based; Whale character list order == slot index
    return WB.characters[n - 1] || null;
  }
  function whaleSummary(n) {
    var c = charForDisplaySlot(n);
    if (!c) return null;
    return {
      name: c.name || '',
      cls: clsLabel(c.classType),
      rawCls: clsKey(c.classType),
      lv: c.level || 1,
      gold: 0,
      classic: false,
      avatar: null,
      enSeed: '',
      roleFp: '',
      pledge: c.clanName || '',
      hp: c.maxHp || 0,
      mhp: c.maxHp || 0,
      mp: c.maxMp || 0,
      mmp: c.maxMp || 0,
      ac: (typeof c.ac === 'number' ? c.ac : ''),
      base: { str: c.str, dex: c.dex, con: c.con, wis: c.wis, cha: c.cha, int: c.intel },
      whale: true
    };
  }
  function showWhaleLoadSelect() {
    var main = $('main-menu');
    var create = $('creation-panel');
    var load = $('load-select-panel');
    if (main) main.classList.add('hidden');
    if (create) create.classList.add('hidden');
    if (load) load.classList.remove('hidden');
    var enterBtn = $('load-btn-enter');
    if (enterBtn) enterBtn.textContent = '開始遊戲';
    localizeLoadInfoLabels();
    _loadLastClickSlot = 0; _loadLastClickAt = 0;
    _loadPage = 0;
    _loadSelectedSlot = 1;
    for (var i = 0; i < 4; i++) { if (charForDisplaySlot(i + 1)) { _loadSelectedSlot = i + 1; break; } }
    renderLoadSelect();
  }
  // 選角畫面的資訊列標籤原本是英文（Character Name / Blood Pledge / …），
  // bridge 模式一律改繁中；單機模式不動（只在 showWhaleLoadSelect 裡呼叫）。
  var LOAD_INFO_LABELS = {
    name: '角色名稱', pledge: '血盟', class: '職業', alignment: '陣營',
    hp: '體力', mp: '魔力', ac: '防禦', lv: '等級',
    str: '力量', dex: '敏捷', con: '體質', wis: '精神', cha: '魅力', int: '智力'
  };
  function localizeLoadInfoLabels() {
    var panel = $('load-info-panel');
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll('.load-info-row'), function (row) {
      var span = row.querySelector('span');
      if (!span) return;
      for (var k in LOAD_INFO_LABELS) {
        if (row.classList.contains(k)) { span.textContent = LOAD_INFO_LABELS[k]; return; }
      }
    });
  }
  function bridgeLoadEnterSelected() {
    var c = charForDisplaySlot(_loadSelectedSlot);
    if (!c) return;
    _loadLastClickSlot = 0; _loadLastClickAt = 0;
    currentSlot = _loadSelectedSlot;
    enterWorld(c.slot != null ? c.slot : (_loadSelectedSlot - 1), c.name);
  }
  function bridgeLoadCreateSelected() {
    var c = charForDisplaySlot(_loadSelectedSlot);
    if (c) { alert('這個角色欄位已經有角色了（' + c.name + '）。'); return; }
    if (WB.characters.length >= WB.maxSlots) { alert('角色欄位已經滿了（上限 ' + WB.maxSlots + ' 個）。'); return; }
    currentSlot = _loadSelectedSlot;
    var load = $('load-select-panel');
    if (load) load.classList.add('hidden');
    showCreation();
    prepareCreationForWhale();
  }
  function bridgeLoadDeleteSelected() {
    var c = charForDisplaySlot(_loadSelectedSlot);
    if (!c || !c.name) return;
    var nm = String(c.name);
    if (!window.confirm('確定要移除角色「' + nm + '」嗎？\n\n移除後此角色將無法復原。')) return;
    rpc('deleteCharacter', { charName: nm }).then(function (res) {
      if (!res || !res.ok) {
        var msg = '移除角色失敗，請稍後再試。';
        if (res && res.error === 'delete_blocked') msg = '此角色為血盟君主，請先解散或轉移血盟後再移除。';
        else if (res && res.error === 'not_logged_in') msg = '登入狀態已失效，請重新登入。';
        else if (res && res.error === 'name_required') msg = '找不到要移除的角色。';
        alert(msg);
        return null;
      }
      var mode = res.mode || (Number(res.result) === 0x51 ? 'delayed' : 'immediate');
      return rpc('listCharacters', {}).then(function (lres) {
        if (lres && lres.ok) {
          WB.characters = lres.characters || [];
          WB.maxSlots = lres.maxSlots || WB.maxSlots;
        } else {
          WB.characters = (WB.characters || []).filter(function (x) { return String(x && x.name) !== nm; });
        }
        _loadLastClickSlot = 0; _loadLastClickAt = 0;
        _loadSelectedSlot = 1;
        for (var i = 0; i < 4; i++) { if (charForDisplaySlot(i + 1)) { _loadSelectedSlot = i + 1; break; } }
        renderLoadSelect();
        alert(mode === 'delayed' ? '角色已標記移除，將於 7 天後生效。' : '角色已移除。');
      });
    }).catch(function () { alert('移除角色失敗，請稍後再試。'); });
  }
  function bridgeLoadImportSelected() { alert('這個模式不使用本機存檔匯入，角色存在伺服器上。'); }
  function bridgeLoadExportSelected() { alert('這個模式不使用本機存檔匯出，角色存在伺服器上。'); }

  // ── Character creation (existing #creation-panel visuals) ───────────────
  function prepareCreationForWhale() {
    // Use Whale's class stat tables (creation.lua) so the existing +/- UI
    // produces values Whale's C_CreateChar validation accepts (total 75).
    createBase = {
      royal: Object.assign({}, WHALE_CREATE_BASE.royal),
      knight: Object.assign({}, WHALE_CREATE_BASE.knight),
      elf: Object.assign({}, WHALE_CREATE_BASE.elf),
      mage: Object.assign({}, WHALE_CREATE_BASE.mage),
      dark: Object.assign({}, WHALE_CREATE_BASE.dark),
      dragon: Object.assign({}, WHALE_CREATE_BASE.dragon),
      illusion: Object.assign({}, WHALE_CREATE_BASE.illusion),
      warrior: { str: 16, dex: 13, con: 16, int: 10, wis: 7, cha: 8, pts: 5 }
    };
    // 首發只開放經典四職業（王族/騎士/妖精/法師）；其他職業暫不開放（舊角色仍可登入/選擇）。
    ['dark', 'illusionist', 'Dknight', 'warrior'].forEach(function (key) {
      var btn = $('btn-class-base-' + key);
      if (btn) {
        btn.disabled = true;
        btn.style.opacity = '.35';
        btn.title = '首發僅開放經典四職業（王族/騎士/妖精/法師）；其他職業暫不開放';
      }
    });
    ['royal', 'knight', 'elf', 'mage'].forEach(function (key) {
      var btn = $('btn-class-base-' + key);
      if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.title = ''; }
    });
    var classicCtl = $('classic-mode-control');
    if (classicCtl) classicCtl.style.display = 'none';
    var startBtn = $('btn-start');
    if (startBtn) startBtn.textContent = '保存';
    ensureNameInput();
    updateCreateUI();
  }
  // ── 角色名稱欄（建角）───────────────────────────────────────────────────
  // 外觀在 css/wb-ui-unify.css（body.wb-mode 限定）；這裡只負責結構、定位與驗證。
  // 定位沿用原本的「貼在 開始遊戲 按鈕上方」，但不再另外畫一套底色，與主／次按鈕同一欄寬。
  // Whale 權威：createchar.go 只拒空名，characters.name 為 VARCHAR(32)，無字符黑名單。
  var WB_NAME_RULE = { max: 32 };
  function ensureNameInput() {
    if ($('wb-name-row')) { clearNameMsg(); return; }
    var panel = $('creation-panel');
    if (!panel) return;
    var row = document.createElement('div');
    row.id = 'wb-name-row';
    row.innerHTML = '<label for="wb-char-name">角色名稱</label>'
      + '<input id="wb-char-name" type="text" maxlength="' + WB_NAME_RULE.max + '" autocomplete="off" spellcheck="false" placeholder="例：亞瑟" aria-describedby="wb-rule wb-name-msg">'
      + '<button id="wb-name-random" type="button" title="隨機生成角色名稱" aria-label="隨機生成角色名稱">'
      +   '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">'
      +     '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="1.7"/>'
      +     '<circle cx="8.5" cy="8.5" r="1.4" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.4" fill="currentColor"/>'
      +     '<circle cx="12" cy="12" r="1.4" fill="currentColor"/>'
      +     '<circle cx="8.5" cy="15.5" r="1.4" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor"/>'
      +   '</svg>'
      + '</button>'
      + '<small id="wb-rule">最多 32 字，可用符號，請勿重名</small>'
      + '<div id="wb-name-msg" role="alert"></div>';
    panel.appendChild(row);

    var inp = $('wb-char-name');
    if (inp) {
      inp.addEventListener('input', function () { clearNameMsg(); });
      inp.addEventListener('keydown', function (e) { if (!e.isComposing && e.key === 'Enter') { e.preventDefault(); var b = $('btn-start'); if (b && !b.disabled) bridgeStartGame(); } });
    }
    var rndBtn = $('wb-name-random');
    if (rndBtn) rndBtn.addEventListener('click', function () {
      var n = randomCharName();
      if (inp) { inp.value = n; clearNameMsg(); inp.focus(); inp.select(); }
    });
  }
  function clearNameMsg() {
    var m = $('wb-name-msg'), row = $('wb-name-row');
    if (m) { m.textContent = ''; m.classList.remove('is-shown'); }
    if (row) row.classList.remove('is-invalid');
  }
  function showNameMsg(text) {
    var m = $('wb-name-msg'), row = $('wb-name-row');
    if (m) { m.textContent = text; m.classList.add('is-shown'); }
    if (row) row.classList.add('is-invalid');
  }
  // 隨機名稱：2-12 字繁中或英文可讀名，搭配安全 ASCII 特殊符號；不用外部庫、不與現有角色重名、不生成純數字。
  var WB_RAND_SURNAMES = '趙錢孫李周吳鄭王馮陳褚衛蔣沈韓楊朱秦尤許何呂施張孔曹嚴華金魏陶姜戚謝鄒喻柏水竇章雲蘇潘葛奚范彭郎魯韋昌馬苗鳳花方俞任袁柳酆鮑史唐費廉岑薛雷賀倪湯滕殷羅畢郝鄔安常樂于時傅皮卞齊';
  var WB_RAND_GIVEN = '子軒雨澤宇辰欣怡梓涵詩琪夢瑤思遠嘉豪俊傑浩然子墨一諾依婷語嫣若曦清歌星辰月影風行雲深雪落花開葉舞劍心';
  var WB_RAND_EN_ONSET = ['Ar', 'Bel', 'Cal', 'Dor', 'El', 'Fen', 'Gar', 'Hal', 'Il', 'Jor', 'Kel', 'Lor', 'Mar', 'Nor', 'Or', 'Per', 'Quil', 'Rin', 'Sel', 'Tor', 'Val', 'Wil', 'Zan'];
  var WB_RAND_EN_BODY = ['a', 'e', 'i', 'o', 'ia', 'io', 'ae', 'ea'];
  var WB_RAND_EN_END = ['dor', 'las', 'mir', 'neth', 'ric', 'son', 'thas', 'wen', 'ra', 'lo', 'na', 'vik', 'gar', 'moor', 'fell'];
  var WB_RAND_SYMBOLS = ['_', '-', '~', '!', '@', '#', '.', '+', '*'];
  function randomCharName() {
    function pick(s) { return s.charAt(Math.floor(Math.random() * s.length)); }
    function pickA(a) { return a[Math.floor(Math.random() * a.length)]; }
    var taken = {};
    (WB.characters || []).forEach(function (c) { if (c && c.name) taken[String(c.name)] = true; });
    for (var t = 0; t < 80; t++) {
      var name;
      var sym = pickA(WB_RAND_SYMBOLS);
      if (Math.random() < 0.6) {
        name = pick(WB_RAND_SURNAMES) + pick(WB_RAND_GIVEN);
        if (Math.random() < 0.5) name += pick(WB_RAND_GIVEN);
        if (Math.random() < 0.5) name = name.charAt(0) + sym + name.slice(1);
        else name += sym;
      } else {
        name = pickA(WB_RAND_EN_ONSET) + pickA(WB_RAND_EN_BODY) + pickA(WB_RAND_EN_END);
        name = (Math.random() < 0.5) ? sym + name : name + sym;
      }
      if (name.length >= 2 && name.length <= 12 && !taken[name] && !/^[0-9]+$/.test(name)) return name;
    }
    return '無名冒險者';
  }
  // 驗證以 Whale 為權威：空名或超過伺服器欄位上限才擋；符號（Whale 不拒）全部放行。
  // 控制字元無法以 NUL 結尾封包傳遞，才在此擋下。回傳 null = 合格，否則回傳繁中錯誤字串。
  function validateCharName(raw) {
    var name = String(raw == null ? '' : raw).trim();
    if (!name) return '請輸入角色名稱';
    if ([...name].length > WB_NAME_RULE.max) return '角色名稱最多 ' + WB_NAME_RULE.max + ' 個字';
    if (/[\u0000-\u001f\u007f]/.test(name)) return '角色名稱不可包含控制字元，請移除後再試';
    // 名稱重複：與 Whale 已回傳的角色清單比對（伺服器仍是權威，這步只提早給提示）
    var list = WB.characters || [];
    for (var i = 0; i < list.length; i++) { if (list[i] && String(list[i].name) === name) return '這個角色名稱已經有人使用'; }
    return null;
  }
  function bridgeAdjStat(s, v) {
    if (!curCreate.cls || !createBase[curCreate.cls]) return;
    var b = createBase[curCreate.cls];
    var spent = curCreate.str + curCreate.dex + curCreate.con + curCreate.int + curCreate.wis + curCreate.cha;
    var left = b.pts - spent;
    // Classic 單項上限 20（與伺服器 createchar.go classical cap 同步），避免法師智力被無限加到 28。
    var capN = Math.min(b[s] + b.pts, 20);
    if (v > 0 && left > 0 && (b[s] + curCreate[s]) < capN) curCreate[s]++;
    else if (v < 0 && curCreate[s] > 0) curCreate[s]--;
    updateCreateUI();
  }
  var ALLOWED_CREATE_CLASSES = { royal: 1, knight: 1, elf: 1, mage: 1 };
  function bridgeSelectClassBase(base) {
    if (!ALLOWED_CREATE_CLASSES[base]) { alert('首發僅開放經典四職業（王族/騎士/妖精/法師）；其他職業暫不開放（既有舊角色不受影響）。'); return; }
    if (typeof window.__wbOrigSelectClassBase === 'function') window.__wbOrigSelectClassBase(base);
  }
  var creating = false;
  function bridgeStartGame() {
    if (creating) return;
    if (!curCreate.cls || !curCreate.rawCls) return;
    var c = charForDisplaySlot(currentSlot);
    if (c) { alert('這個角色欄位已經有角色了。'); return; }
    var nameInput = $('wb-char-name');
    var name = (nameInput && nameInput.value || '').trim();
    // 前端先給繁中提示（空值／長度／空白／特殊符號／重複）；Whale 的 status 仍是權威。
    var nameErr = validateCharName(name);
    if (nameErr) { showNameMsg(nameErr); if (nameInput) nameInput.focus(); return; }
    clearNameMsg();
    var type = TYPE_BY_KEY[curCreate.cls];
    if (type == null) { alert('這個職業目前不支援建立角色。'); return; }
    var b = createBase[curCreate.cls];
    var stats = {
      str: b.str + curCreate.str, dex: b.dex + curCreate.dex, con: b.con + curCreate.con,
      wis: b.wis + curCreate.wis, cha: b.cha + curCreate.cha, intel: b.int + curCreate.int
    };
    var spent = curCreate.str + curCreate.dex + curCreate.con + curCreate.int + curCreate.wis + curCreate.cha;
    if (spent !== b.pts) { alert('請將能力點數分配完畢（剩 ' + (b.pts - spent) + ' 點）。'); return; }
    var sex = (curCreate.rawCls && curCreate.rawCls.indexOf('f_') === 0) ? 1 : 0;
    creating = true;
    var btn = $('btn-start'); if (btn) btn.disabled = true;
    rpc('createCharacter', { name: name, cls: type, gender: sex, stats: stats }).then(function (res) {
      if (!res.ok) {
        creating = false; if (btn) btn.disabled = false;
        var code = res.status;
        var msg = res.error === 'create_rejected'
          ? ({ 6: '這個角色名稱已經有人使用', 9: '角色名稱不符合規則，請換一個', 21: '能力配點或職業不符合伺服器規則' }[code] || '伺服器拒絕建立角色')
          : '建立角色失敗，請稍後再試';
        showNameMsg(msg);
        if (res.error === 'create_rejected' && code === 6 && nameInput) nameInput.focus();
        return null;
      }
      clearNameMsg();
      logSysSafe('<span class="wb-log-em">角色已建立：' + esc(name) + '</span>');
      return rpc('listCharacters', {}).then(function (lres) {
        WB.characters = (lres.ok && lres.characters) ? lres.characters : WB.characters;
        WB.maxSlots = lres.maxSlots || WB.maxSlots;
        var idx = -1;
        for (var i = 0; i < WB.characters.length; i++) { if (WB.characters[i].name === name) { idx = i; break; } }
        if (idx < 0) {
          creating = false; if (btn) btn.disabled = false;
          showNameMsg('角色已建立，但角色列表沒出現，請重新載入再試');
          return null;
        }
        var slot = WB.characters[idx].slot != null ? WB.characters[idx].slot : idx;
        currentSlot = slot + 1;
        creating = false;
        if (btn) btn.disabled = false;
        // 建立角色即「保存」：回到角色列表並選取新角色，由玩家再點「開始遊戲」進入世界。
        showWhaleLoadSelect();
        _loadSelectedSlot = currentSlot;
        renderLoadSelect();
        return null;
      });
    });
  }

  // ── Enter world / leave ─────────────────────────────────────────────────
  function resetMotionState() {
    WB_ACTORS = {}; WB_HIDDEN_MISSING = {};
    WB_CAM_FOLLOW.tx = null; WB_CAM_FOLLOW.ty = null; WB_CAM_FOLLOW.key = ''; WB_CAM_FOLLOW.snap = null; WB_CAM_FOLLOW.ox = 0; WB_CAM_FOLLOW.oy = 0;
    WB_VIEW.ready = false; WB_VIEW.mapKey = ''; WB_VIEW.moving = false;
    WB_PREDICTION = null; WB.moving = false;
    stopMotionLoop();
  }
  // 進新世界時先清掉上一輪殘留、在新世界名冊已不存在的 token（含舊缺素材節點）。
  function hideMissingTokensForQA() {
    var host = $('wb-tokens'); if (!host) return;
    Array.prototype.slice.call(host.querySelectorAll('.wb-tok[data-entity-id]')).forEach(function (el) {
      var id = el.getAttribute('data-entity-id');
      if (!WB.entities[id]) {
        if (el._wbLeave) { clearTimeout(el._wbLeave); el._wbLeave = 0; }
        dropToken(el);
        var rt = WB_RT[id]; if (rt) delete WB_RT[id];
      }
    });
  }
  function enterWorld(slot, name) {
    var payload = {};
    if (name) payload.charName = name;
    if (slot != null) payload.slot = slot;
    return rpc('selectCharacter', payload).then(function (res) {
      if (!res.ok) {
        alert('進入世界失敗，請稍後再試');
        return;
      }
      WB.self = res.character || {};
      WB.mapId = (res.world && res.world.mapId) || WB.self.mapId || 0;
      // 新 session：清掉上一輪的綁定知識，只信這一次伺服器回報的 world.mapBinding。
      WB.mapBindings = {};
      Object.keys(WB_PIPI_SCENES).forEach(function (k) {
        var prev = WB_PIPI_PREV[k] || null;
        if (prev) WB_SCENES[k] = prev; else delete WB_SCENES[k];
      });
      applyServerMapBinding(WB.mapId, res.world && res.world.mapBinding);
      WB.missingAssets = [];
      stopAutoAttack('', { silent: true });
      WB._castingSkill = null;
      WB._castInFlight = 0;
      resetMotionState();
      WB.entities = {};
      (res.entities || []).forEach(function (e) { if (e && e.id != null) WB.entities[String(e.id)] = e; });
      WB.inventory = {};
      (res.inventory || []).forEach(function (it) { if (it && it.objectId != null) WB.inventory[String(it.objectId)] = it; });
      WB.skills = res.skills || [];
      WB.equipmentSync = res.equipmentSync === true;
      WB.bookmarks = res.bookmarks || [];
      WB.targetUid = null;
      WB.inWorld = true;
      WB_ACTORS['__self__'] = newActor('__self__', WB.self.x, WB.self.y, WB.self.heading);
      hideMissingTokensForQA();
      showBridgeGameScreen();
      renderAll();
      logSysSafe('<span class="wb-log-ok">進入世界：' + esc(WB.self.name || '') + ' · ' + esc(sceneName(WB.mapId)) + '</span>');
    });
  }

  function showBridgeGameScreen() {
    var cp = $('creation-panel'); if (cp) cp.classList.add('hidden');
    var cs = $('creation-screen'); if (cs) cs.classList.add('hidden');
    var gs = $('game-screen'); if (gs) gs.classList.remove('hidden');
    document.body.classList.add('game-bg-dim');
    if (typeof stopCreationFrameSfx === 'function') { try { stopCreationFrameSfx(); } catch (e) {} }
    // Local single-player simulation must not run in bridge mode.
    if (typeof state !== 'undefined' && state) state.running = false;
    buildBridgeGameDom();
    applyScene();
    layoutWorld();
    renderAll();
  }

  function buildBridgeGameDom() {
    if ($('wb-world')) return;
    var header = document.querySelector('#map-view-panel > .panel-header');
    if (header) {
      // 冒險地圖條統一收成左上角資訊卡（對齊 Classic 左上角地圖卡布局）：地圖名＋座標＋模式＋可收合。
      header.innerHTML = '<div id="wb-loc-card">'
        + '<div class="wb-loc-top"><span class="wb-loc-eyebrow">冒險地圖</span><span id="wb-title-tag">連線模式</span>'
        + '<button type="button" id="wb-loc-fold" aria-label="收合地圖資訊" aria-expanded="true">◀</button></div>'
        + '<div class="wb-loc-name" id="status-alerts"></div>'
        + '<div class="wb-loc-meta"><span id="wb-loc-coord">—</span><span id="siege-timer" class="hidden"></span></div>'
        + '</div>';
      var foldBtn = $('wb-loc-fold');
      if (foldBtn) foldBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var collapsed = header.classList.toggle('wb-loc-collapsed');
        foldBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        foldBtn.textContent = collapsed ? '▶' : '◀';
      });
    }
    var town = $('town-view'); if (town) town.classList.add('hidden');
    var battle = $('battle-view');
    if (battle) {
      battle.classList.remove('hidden');
      battle.style.background = '#0b1118';
      var ml = $('mob-list'); if (ml) ml.style.display = 'none';
      var sb = $('status-icon-bar'); if (sb) sb.style.display = 'none';
    }
    var world = document.createElement('div');
    world.id = 'wb-world';
    world.innerHTML = '<div id="wb-scene"><img id="wb-scene-img" alt="" draggable="false" style="display:none"><div id="wb-scene-missing" style="display:none"></div><div id="wb-scene-gap" style="display:none"></div></div>'
      + '<div id="wb-tokens"></div>'
      + '<span id="wb-map-label" style="display:none">' + esc(sceneName(WB.mapId)) + '</span>'
      + '<span id="wb-pos-label" style="display:none"></span>'
      + '<div id="wb-hint">點擊空地移動 · 點 NPC 對話 · 雙擊怪物攻擊或到「技能」分頁施放 · 點地面物品拾取</div>'
      + '<div id="wb-dialog" style="display:none"></div>';
    (battle || $('map-view-panel')).appendChild(world);
    world.addEventListener('click', onWorldClick);
    world.addEventListener('dblclick', onWorldDblClick);
    setupUnifiedLog();
    if (typeof ResizeObserver !== 'undefined') {
      var ro = new ResizeObserver(function () { if (WB.inWorld) layoutWorld(); });
      var hdr = document.querySelector('#map-view-panel > .panel-header');
      if (hdr) ro.observe(hdr);
      var lr = $('log-row'); if (lr) ro.observe(lr);
    }
    window.addEventListener('resize', layoutWorld);
  }

  // ── World rendering ─────────────────────────────────────────────────────
  // Classic art scene per Whale map. Verified cross-check (map/NPC/spawn):
  //   Whale mapId 2005 = 隱藏之谷 (map_list.yaml name; bounds 32512..32895 x
  //   32704..33087) whose spawn_list NPCs are 新手導師 81255 / 修練場管理員 81256
  //   / 稻草人 45003 and monsters 哥布林 97000 / 妖魔 97001 / 地靈 97002 /
  //   妖魔弓箭手 97003 / 狼人 97004 / 妖魔鬥士 97005 — the same starter roster
  //   as Classic trainig (DB.maps.training = orc/goblin/orc_archer/gremlin)
  //   and Classic's existing scene asset assets/area/1920x1080/新兵修練場.jpg.
  // No other map is mapped yet; an unmapped Whale map shows an explicit notice
  // instead of inventing/faking terrain art.
  var WB_SCENES = {
    2005: { key: 'training', name: '新兵修練場', bg: 'assets/area/1920x1080/新兵修練場.jpg',
            bounds: { x0: 32512, x1: 32895, y0: 32704, y1: 33087 },
            // Feedback B：鏡頭改夾在 Whale 權威地圖邊界（map_bounds），玩家走出 80x45 場景圖覆蓋範圍時
            // 鏡頭仍跟著角色並以缺口提示說明沒有圖，不再把角色卡在 art_rect 邊緣。
            cameraClamp: 'map_bounds',
            coverage: { x0: 32662, x1: 32742, y0: 32813, y1: 32858, percent: 2.44 },
            // P1-03：場景圖固定錨定出生點（見下方 anchorPx 註釋：x0=32662..32742, y0=32813..32858），
            // 不隨登入/存檔位置漂移，否則玩家在別處重登時鏡頭被 clamp、練習場 NPC 會被推出視口。
            anchor: { x: 32689, y: 32842 } }
  };
  // 場景圖的「世界格」比例：1 格 = 24 art px，整張 1920x1080 按 16:9 等比例映射成 80x45 格。
  // 角色／人形 NPC 高 1.5 格；桌機與手機只差 --wb-ts（螢幕 px/格），背景不獨立拉伸 x/y。
  // 素材只有一張 1920x1080 Classic 原圖（無分片/圖層/相鄰塊索引；Whale map/*.txt 只是通行位元），
  // 邊緣像素差約 39/41 vs 圖內相鄰列 18/15，並非可無縫平鋪材質。
  // 因此不再 repeat 鋪滿 384x384；只顯示這一張圖，anchorPx 對齊出生點/練習場可視範圍：
  //   x0 = 32689 - 648/24 = 32662, x1 = 32742; y0 = 32842 - 696/24 = 32813, y1 = 32858
  // （涵蓋出生/SAFE 32703,32818 與訓練場 NPC x32674..32696, y32827..32850；
  //  舊平鋪接縫 x32672.33 / y32830 都落在這唯一圖面內，不再有第二份重複圖）。
  // 鏡頭只在這張真實圖面內夾緊，不製造重複地形；圖外缺口如實列為素材限制。
  var WB_SCENE_ART = { pxPerTile: 24, anchorPx: { x: 648, y: 696 } };
  // 版本化 fallback 綁定鏡射（js/43-wb-map-fallback.js，由
  // L1JGO-Whale/tools/gen_wb_map_fallback.py 從 data/yaml/map_bindings.yaml 產生）：
  // 只有 status=fallback_candidate 的內部地圖會補上場景；已經在上面宣告的 2005 基準不覆蓋。
  // 每筆帶自己的 art（pxPerTile/anchorPx）、bounds（Whale 權威邊界）、cameraClamp 與 coverage。
  (function () {
    var reg = window.WB_MAP_BINDINGS;
    if (!reg || !reg.scenes) return;
    Object.keys(reg.scenes).forEach(function (k) {
      if (!WB_SCENES[k] && reg.scenes[k] && reg.scenes[k].bg) WB_SCENES[k] = reg.scenes[k];
    });
  })();
  // 皮皮公開原生地形（mapping_version 9：87 圖，js/46-wb-pipi-terrain-config.js，由
  // L1JGO-Whale/tools/gen_wb_pipi_terrain_config.py 產生）：
  // 這裡只註冊「這張圖有皮皮地形」與名稱/bounds/鏡頭夾法；真正的繪畫在 js/47-wb-pipi-terrain.js
  // （讀本機 untracked 素材）。圖數完全由 config.maps 決定，不寫死任何 map id。
  // 重要：這張圖只有在「伺服器實際回報的綁定」與 js/46 條目逐值一致時才註冊進 WB_SCENES
  // （見 applyServerMapBinding/syncPipiScenes）；server 版本切片（L1JGO_MAP_BINDING_VERSION）
  // 回退後，這張圖前端就不會畫皮皮地形，退回既有 v2 fallback 或「未命名地區」。
  // 回退：window.WB_PIPI_TERRAIN_DISABLED=true 或移除 index.html 的 47 那行 → 回到 v2 Classic
  // fallback 呈現（再移除 js/43-wb-map-fallback.js 就是 Whale 原生「尚未提供地圖」）。
  var WB_PIPI_SCENES = {};   // mapId -> js/46 條目組成的場景（尚未掛進 WB_SCENES）
  var WB_PIPI_PREV = {};     // mapId -> 未註冊前的 WB_SCENES[mapId]（通常是 js/43 的 v2 fallback）
  (function () {
    var reg = window.WB_PIPI_TERRAIN_CONFIG;
    if (!reg || !reg.maps || window.WB_PIPI_TERRAIN_DISABLED === true) return;
    if (!window.WB_PIPI_TERRAIN) return;   // 回退：地形渲染器不在 → 不註冊，回到「尚未提供地圖」
    Object.keys(reg.maps).forEach(function (k) {
      var e = reg.maps[k];
      if (!e) return;
      var cur = WB_SCENES[k];
      // 版本規則：皮皮原生地形取代同圖較低版的 fallback；2005 基準沒有 bindingVersion → 不動。
      if (cur && !(cur.bindingVersion && num(e.bindingVersion) > num(cur.bindingVersion))) return;
      // coverage 的分母是皮皮自己的格網範圍（renderBounds，缺省 = bounds）：303/450 的皮皮
      // 格網比 Whale bounds 大，用 Whale bounds 會 >100%。bounds 本身仍是 Whale 權威（走路/邊界）。
      var cell = num(e.blockCells), b = e.renderBounds || e.bounds;
      var total = (num(b.x1) - num(b.x0) + 1) * (num(b.y1) - num(b.y0) + 1);
      WB_PIPI_PREV[k] = cur || null;
      WB_PIPI_SCENES[k] = {
        key: 'pipi-terrain-' + k, name: e.name, bg: null,
        bounds: b, cameraClamp: e.cameraClamp || 'map_bounds',
        terrain: e.sourceType,
        coverage: { percent: total ? Math.round((e.blocks.length * cell * cell) / total * 10000) / 100 : 0 },
        spawn: e.spawn, portals: e.portals || [],
        status: e.status, sourceType: e.sourceType, pipiMapId: e.pipiMapId,
        rollbackRef: e.rollbackRef, bindingId: e.bindingId, bindingVersion: e.bindingVersion
      };
    });
  })();
  // 伺服器回報的地圖綁定（selectCharacter 的 world.mapBinding / world 推播），
  // mapId -> { bindingId, bindingVersion, sourceType, pipiMapId }；沒回報 = undefined/null。
  WB.mapBindings = {};
  // syncPipiScenes：依「伺服器實際回報的綁定」把皮皮場景掛上或拔掉，回傳是否有變動。
  // 真正的比對規則在 js/47 的 handles()（同一份規則，前端只信伺服器）。
  function syncPipiScenes() {
    var T = window.WB_PIPI_TERRAIN, changed = false;
    Object.keys(WB_PIPI_SCENES).forEach(function (k) {
      var allow = !!(T && T.handles(k));
      var want = allow ? WB_PIPI_SCENES[k] : (WB_PIPI_PREV[k] || null);
      if (want) {
        if (WB_SCENES[k] !== want) { WB_SCENES[k] = want; changed = true; }
      } else if (WB_SCENES[k] !== undefined) {
        delete WB_SCENES[k]; changed = true;
      }
    });
    return changed;
  }
  // applyServerMapBinding：記下伺服器對這張圖回報的綁定，並重算皮皮場景是否可用。
  // 回傳 true = 這張圖的地形判定有變（呼叫端要重跑 applyScene）。
  function applyServerMapBinding(mapId, mb) {
    var k = String(num(mapId));
    var before = window.WB_PIPI_TERRAIN ? !!window.WB_PIPI_TERRAIN.handles(k) : false;
    if (mb && mb.bindingId) {
      WB.mapBindings[k] = {
        bindingId: mb.bindingId, bindingVersion: num(mb.bindingVersion),
        sourceType: mb.sourceType || '', pipiMapId: mb.pipiMapId == null ? '' : String(mb.pipiMapId)
      };
    } else {
      delete WB.mapBindings[k];
    }
    syncPipiScenes();
    var after = window.WB_PIPI_TERRAIN ? !!window.WB_PIPI_TERRAIN.handles(k) : false;
    return before !== after;
  }
  var CLASS_AVATAR = {
    0: ['王子', '公主'], 1: ['男騎士', '女騎士'], 2: ['男妖精', '女妖精'], 3: ['男法師', '女法師'],
    4: ['男黑暗妖精', '女黑暗妖精'], 5: ['男龍騎士', '女龍騎士'], 6: ['男幻術士', '女幻術士'], 7: ['男戰士', '女戰士']
  };
  // Classic's own CLASS_ANIM_SETS fallback weapon per class (js/09).
  var CLASS_WPN = { 0: 'sword1', 1: 'sword1', 2: 'sword1', 3: 'wand', 4: 'dagger', 5: 'sword1', 6: 'wand', 7: 'sword2' };
  // Classic class sheets carry a lot of transparent padding, so a fixed tile multiplier made
  // the local player and remote players render at the wrong height relative to NPCs and mobs.
  // For each avatar the idle frames were sampled in all eight directions (alpha > 8) and the
  // median opaque height normalised to 1.5 tiles — the same visible height NPCs occupy.
  // [canvas height, head padding, foot padding], in tiles after scaling.
  // One scale per avatar, so the body does not resize between frames or actions.
  var CLASS_BODY_METRICS = {
    '王子': [4.2895, 1.8421, 0.9605], '公主': [4.1727, 1.6773, 0.9818],
    '男騎士': [3.6000, 1.1500, 0.9250], '女騎士': [3.5841, 1.1150, 0.9425],
    '男妖精': [3.3000, 0.7000, 1.0875], '女妖精': [4.0833, 1.5833, 1.0278],
    '男法師': [4.0082, 1.3770, 1.1434], '女法師': [4.3707, 1.5517, 1.3190],
    '男黑暗妖精': [3.1525, 0.8390, 0.8008], '女黑暗妖精': [3.2586, 0.9569, 0.8017],
    '男龍騎士': [4.2750, 1.9125, 0.8750], '女龍騎士': [4.2115, 1.5288, 1.1827],
    '男幻術士': [3.0952, 0.6548, 0.9643], '女幻術士': [2.7652, 0.6000, 0.6783],
    '男戰士': [3.3265, 1.0408, 0.7857], '女戰士': [4.1579, 1.3947, 1.2105]
  };
  var CLASS_DIR_SUFFIX = ['2', 'F', '', 'd3', 'd4', 'd5', 'd6', 'd7']; // dir 0=NW..7=W (js/09 ANIM_DIR_SFX8)
  var WB_ANIM_FPS = { idle: 7, walk: 8, attack: 10, hurt: 10, skill: 10, death: 9 };
  // Pipi motion-v2 每帧时长（frameUnitMs=40；assets/motion-v2/<gfx>/m.*.json action 3 = idle，逐方向相同）。
  // 只列 js/48 内有對應本機外觀包的 gfx；用於待機呼吸幀（Pipi idleFrame = clipAt(now+seed mod clipMs)）。
  var WB_LOCAL_IDLE_UNITS = {
    31: [4, 4, 4, 4], 1152: [3, 3, 3, 3, 3, 3, 3], 1158: [6, 6, 6, 6, 6, 6], 1614: [4, 4, 4, 4, 4, 4],
    255: [5, 5, 5, 5, 5, 5], 257: [5, 5, 5, 5, 5, 5], 1586: [4, 4, 4, 4, 4, 4, 4, 4, 4],
    1628: [4, 4, 4, 4, 4, 4, 4, 4], 1636: [6, 6, 6, 6, 6, 6, 6, 6], 1610: [4, 4, 4, 4, 4, 4],
    1644: [2, 4, 4, 4, 4, 4, 4, 4, 4], 1646: [2, 5, 5, 5, 5, 5, 5, 5, 5], 4017: [4, 4, 4, 4, 4, 4, 4, 4],
    1649: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4], 1616: [4, 4, 4, 4, 4, 4, 4, 4],
    1632: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 1626: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4], 1634: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]
  };
  var WB_REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  var WB_MANIFEST = {};
  if (typeof ANIM_MANIFEST !== 'undefined' && ANIM_MANIFEST) Object.keys(ANIM_MANIFEST).forEach(function (k) { WB_MANIFEST[k] = ANIM_MANIFEST[k]; });
  // 本機私有外觀覆蓋層（js/48-wb-local-appearance.js）：只補既有 assets/anim 沒有的怪物 manifest，
  // 圖片只在 research/pipi-appearance/（本機、不入 Git、不部署）。enabled=false 或移除 js/48 即停用。
  if (window.WB_LOCAL_APPEARANCE && window.WB_LOCAL_APPEARANCE.enabled === true && window.WB_LOCAL_MANIFEST) {
    Object.keys(window.WB_LOCAL_MANIFEST).forEach(function (k) { if (!WB_MANIFEST[k]) WB_MANIFEST[k] = window.WB_LOCAL_MANIFEST[k]; });
  }
  var WB_RT = {};          // entity key -> animation runtime
  // Monster step cadence learned from Whale's own `move` events: Whale sends exactly one `move`
  // per grid step and the step is tick-quantised (V1 measured 600 / 800 / 1200 ms for the
  // map-2005 monsters). Presentation only — the number is never predicted, only the gap between
  // two moves that already arrived, and a gap that looks like a pause is not adopted.
  // Monster/entity step cadence learned from Whale's own `move` events: the gap between two consecutive
  // `move` packets is that entity's cadence (V1 measured 600-800ms on map-2005 monsters).
  var WB_STEP_MIN_MS = 120, WB_STEP_MAX_MS = 1500;
  var WB_STEP_SAMPLES = 5; // a single missed beat must not retune the cadence
  // V1: npcTeleportHome sends removeEntity and then entity at the spawn tile ~200 ms later.
  var WB_TOK_LEAVE_MS = 200, WB_TOK_ENTER_MS = 240;
  var WB_PRELOAD = {};     // url -> 1
  var WB_NPC_META = {};    // npc sprite key -> { frames, shadowFrames, ready }
  var WB_ANIM_TIMER = null;
  var WB_MINIMAP_ZOOM = 1;
  var WB_PREDICTION = null;
  // ── Pipi-style motion (startup-core.js ER_TILE_MOTION + followCamera) ──────
  // 每個演員（自己 '__self__' 與每個實體 id）一份 step 佇列：權威一步入列一次，畫面依本地時鐘
  // 以 frame-locked 子步（q = floor(u*n)/n，n = 走路幀數，無走路幀時 4）繪製；lx/ly 為連續
  // 邏輯位只給鏡頭，鏡頭再以 Pipi followCamera 的 120ms 指數衰減跟隨（>1 格或 snap 直接貼）。
  var WB_ACTORS = {};        // rtKey -> { restX, restY, facing, cur, queue, snap, lastDur, nWalk }
  var WB_MOB_STEP = {};      // entity key -> { at, gaps, stepMs }：Whale `move` 到達間隔的量測
  // Pipi 原版步長：pipi-core startup-core.js createLockstepSampler 以每一步 stepDurationMs（原生伺服器提供；
  // classic 預設 fallback 560ms）推進，motion-v2 原版玩家/怪物亦以 560ms 步行一格；使用者反映 210ms 過快。
  // 這裡自己預測與送包節奏都用 560ms/步（whale-bridge 的 210ms 只是 bridge 節流，非 Pipi 步頻）。
  var WB_SELF_STEP_MS = 560;
  var WB_ACTOR_STEP_MS = 560; // 首次 move 尚未量到節奏時的預設步長（同 Pipi 560ms；之後仍由封包間隔中位數覆蓋）
  var WB_MOTION_RAF = 0;
  var WB_MINIMAP_AT = 0;
  var WB_HIDDEN_MISSING = {}; // 目前因缺素材而不建立的實體 key（QA/小地圖用；WB.missingAssets 仍保留）
  var WB_VIEW = {
    ready: false, mapKey: '',
    selfX: 0, selfY: 0,         // 自己 sample 的連續邏輯位 lx/ly（Pipi walk-smooth：鏡頭跟這個）
    drawX: 0, drawY: 0,         // 自己 sample 的 frame-locked 繪製位 x/y（腳貼地不滑）
    camX: 0, camY: 0,           // 鏡頭格座標（followCamera 輸出；js/47 pan 讀這個）
    heading: 0, facing: 0, moving: false
  };
  var WB_CAM_FOLLOW = { tx: null, ty: null, ox: 0, oy: 0, key: '', at: 0, snap: null, hid: false };
  WB.view = WB_VIEW;         // js/47 pan() 讀連續鏡頭 camX/camY（與 WB_VIEW 同一物件）
  // Whale NPC gfx → existing class-3 sprite key. Only gfx whose Whale sprite
  // definition is byte-equal (or differs solely in 102.type) to the listed base
  // is aliased, and every alias points at art already in this repo — no new
  // image file is added, and no other gfx is substituted. Evidence:
  // whale-bridge/signoff/map2005-npc-missing-assets-report.md §3.
  //   148  (60542 警衛 L1Guard)      = list.spr #148 → 48=51  → assets/npc/51
  //   986  (70517 卡斯 L1Merchant)   = list.spr #986 → 32=727  → assets/npc/727
  //   7868 (81256 修練場管理員)      = list.spr #7868 → 64=1222 → assets/npc/1222
  var WB_NPC_GFX_ALIAS = { 148: '51', 986: '727', 7868: '1222' };

  // ── 本機私有外觀覆蓋層（js/48-wb-local-appearance.js；圖片只在 research/pipi-appearance/）──
  // 只補缺圖：既有 assets/anim 或 assets/npc（含 WB_NPC_GFX_ALIAS / js/45 pilot fallback）優先，找無才查此層。
  function wbLocalApp() {
    var la = window.WB_LOCAL_APPEARANCE;
    return (la && la.enabled === true) ? la : null;
  }
  function wbNpcAssetBase(key) {
    var la = wbLocalApp();
    var ent = la && la.npcsByKey && la.npcsByKey[key];
    if (ent) return la.base + 'npc/' + ent.folder + '/';
    return 'assets/npc/' + key + '/';
  }

  // ── pilot 缺圖 NPC 外觀 fallback 白名單（C 提案 P1-b；資料在 js/45-wb-npc-fallback.js）──
  // 只作用在 window.WB_NPC_FALLBACK.scope.internal_maps 列出的內部地圖，且只換外觀：
  // 名牌/身份/對話/功能仍用 Whale 原名，該 gfx 依舊計入 WB.missingAssets（fallbackId）。
  // 回退：enabled=false、刪條目，或移除 js/45-wb-npc-fallback.js 的載入。
  function wbNpcFallbackFor(gfx, mapId) {
    var fb = window.WB_NPC_FALLBACK;
    if (!fb || fb.enabled !== true || !fb.entries || !fb.entries.length) return null;
    var maps = (fb.scope && fb.scope.internal_maps) || [];
    if (maps.indexOf(num(mapId)) < 0) return null;
    for (var i = 0; i < fb.entries.length; i++) {
      var en = fb.entries[i];
      if (!en || num(en.gfx) !== num(gfx) || num(en.internal_map_id) !== num(mapId)) continue;
      if (!en.fallbackKey) continue;
      // collision_guard：同圖已有人用這個 fallback 外觀就不替（寧可顯示缺素材，不撞臉）。
      var ents = WB.entities || {};
      var taken = false;
      Object.keys(ents).forEach(function (k) {
        var o = ents[k];
        if (!o || o.kind !== 'npc' || num(o.id) === num(en.npc_id)) return;
        var og = num(o.templateGfx || o.gfx);
        if (og === num(en.fallbackKey) || WB_NPC_GFX_ALIAS[og] === String(en.fallbackKey)) taken = true;
      });
      if (taken) continue;
      return en;
    }
    return null;
  }

  function layoutWorld() {
    var world = $('wb-world');
    if (!world) return;
    var wr = world.getBoundingClientRect();
    var W = wr.width, H = wr.height;
    var mobile = window.innerWidth <= 768;
    // 手機橫屏與直向手機共用小尺寸比例與左右讓位；桌機（≥1001px 或高視口）不受影響。
    var landscape = window.innerWidth > window.innerHeight && window.innerHeight <= 520 && window.innerWidth <= 1000;
    var header = document.querySelector('#map-view-panel > .panel-header');
    var hb = header ? header.getBoundingClientRect().bottom : 60;
    var logRow = $('log-row');
    var lt = logRow ? logRow.getBoundingClientRect().top : H - 140;
    var barH = 0; // 頂部目標／攻擊／登出列已移除（登出移到右側「設定」分頁）
    var xMin = 0, xMax = W;
    if (!mobile || landscape) {
      var cl = $('col-left'), cr = $('col-right');
      if (cl) xMin = Math.max(xMin, cl.getBoundingClientRect().right);
      if (cr) xMax = Math.min(xMax, cr.getBoundingClientRect().left);
      if (xMax - xMin < 260) { xMin = 0; xMax = W; }
    }
    var top = hb + barH + 10;
    var bottom = lt - 8;
    if (bottom - top < (landscape ? 120 : 160)) { bottom = H - 120; }
    var tag = $('wb-title-tag'); if (tag) tag.style.display = (mobile && !landscape) ? 'none' : '';
    var cx = Math.round((xMin + xMax) / 2);
    // 橫屏以腳底為錨，讓頭頂名牌避開行動列。
    var cy = Math.round((top + bottom) / 2);
    if (landscape) cy = Math.max(cy, top + 90);
    var ts = (mobile || landscape) ? 34 : 44;
    WB.metrics = { cx: cx, cy: cy, ts: ts, w: W, h: H, xMin: xMin, xMax: xMax, top: top, bottom: bottom };
    world.style.setProperty('--wb-ts', ts + 'px');
    var hint = $('wb-hint'); if (hint) hint.style.bottom = Math.max(4, H - lt + 4) + 'px';
    updateScenePan();
    renderWorld();
  }
  // 等距投影（皮皮原生地形）：world cell (x,y) → 螢幕 ((x+y)*ts, (y-x)*ts/2)；
  // 1 格 = 2*ts 寬 x ts 高的菱形（= 2 個 24x24 sprite），單一比例，不得拉伸。
  function isoProj(x, y) {
    var k = WB.iso;
    return { x: (x + y) * k.ts, y: (y - x) * (k.ts / 2) };
  }
  // 所有實體（自己、玩家、怪物、NPC、物品）共用同一個 world → screen 函數；
  // 鏡頭 cam 只在場景邊界夾緊，屆時自己與其他實體一起在畫面上位移（不再有背景不動、怪物反向滑動）。
  function selfOnScreen() {
    var m = WB.metrics || {};
    var s = selfSample();
    if (WB.iso) {
      var p = isoProj(s.x, s.y);
      return { x: m.cx + p.x - WB.iso.camPx.x, y: m.cy + p.y - WB.iso.camPx.y };
    }
    var cam = WB.cam || { x: s.x, y: s.y, ts: m.ts || 44 };
    return { x: m.cx + (s.x - cam.x) * cam.ts, y: m.cy + (s.y - cam.y) * cam.ts };
  }
  function posOf(e) {
    var m = WB.metrics;
    if (!e) return { x: 0, y: 0 };
    var isSelf = e === WB.self || (e.kind != null && e.id != null && String(e.id) === String(WB.self.id));
    var sample = null;
    if (e.kind !== 'probe') {
      if (isSelf) sample = selfSample();
      else if (e.id != null && e.kind != null) sample = entitySample(e);
    }
    var ex = sample ? sample.x : num(e.x), ey = sample ? sample.y : num(e.y);
    if (WB.iso) {
      var ip = isoProj(ex, ey);
      var r = { x: m.cx + ip.x - WB.iso.camPx.x, y: m.cy + ip.y - WB.iso.camPx.y };
      if (e.kind === 'item') { r.x += WB.iso.ts * 0.7; r.y += WB.iso.ts * 0.7; }
      return r;
    }
    var cam = WB.cam || { x: ex, y: ey, ts: m.ts };
    var sx = m.cx + (ex - cam.x) * cam.ts;
    var sy = m.cy + (ey - cam.y) * cam.ts;
    if (e.kind === 'item') { sx += cam.ts * 0.7; sy += cam.ts * 0.7; }
    return { x: sx, y: sy };
  }
  function screenToTile(sx, sy) {
    var m = WB.metrics || {};
    if (WB.iso) {
      var k = WB.iso;
      var px = sx - m.cx + k.camPx.x, py = sy - m.cy + k.camPx.y;
      return { x: Math.round(px / (2 * k.ts) - py / k.ts), y: Math.round(px / (2 * k.ts) + py / k.ts) };
    }
    var cam = WB.cam || { x: num(WB.self.x), y: num(WB.self.y), ts: m.ts || 44 };
    return { x: Math.round(cam.x + (sx - m.cx) / cam.ts), y: Math.round(cam.y + (sy - m.cy) / cam.ts) };
  }
  function tileToScreen(x, y) { return posOf({ x: x, y: y, kind: 'probe' }); }
  WB.tileToScreen = tileToScreen;
  WB.screenToTile = screenToTile;

  function entityLabel(e) {
    if (e.kind === 'npc') return e.displayName || e.name || '未知人物';
    if (e.kind === 'item') return e.name || '未知物品';
    if (e.kind === 'player') return e.name || '冒險者';
    return e.name || '未知目標';
  }

  // ── Classic art asset resolution (existing assets only, no generated art) ─
  function recordMissing(e, desc) {
    if (!WB.missingAssets) WB.missingAssets = [];
    var rec = {
      kind: (e && e.kind) || desc.kind || '',
      id: e ? e.id : null,
      name: (e && (e.displayName || e.name)) || desc.name || '',
      gfx: (e && (e.templateGfx || e.gfx)) || desc.gfx || null,
      whaleNpcId: e ? e.npcTemplateId : null,
      reason: desc.reason || 'missing_asset',
      path: desc.path || null
    };
    if (desc.fallbackId) rec.fallbackId = desc.fallbackId;
    if (desc.fallbackSource) rec.fallbackSource = desc.fallbackSource;
    var key = [rec.kind, rec.name, rec.gfx, rec.path].join('|');
    for (var i = 0; i < WB.missingAssets.length; i++) { if (WB.missingAssets[i]._key === key) return; }
    rec._key = key;
    WB.missingAssets.push(rec);
  }
  function selfDesc() {
    var ct = num(WB.self.classType);
    var pair = CLASS_AVATAR[ct];
    if (!pair) return { type: 'missing', reason: 'unknown_classType_' + ct, short: 'classType ' + ct };
    var sex = 0;
    if (WB.self.sex != null) sex = num(WB.self.sex);
    for (var i = 0; i < (WB.characters || []).length; i++) {
      var c = WB.characters[i];
      if (c && c.name === WB.self.name && c.sex != null) { sex = num(c.sex); break; }
    }
    var avatar = pair[sex ? 1 : 0] || pair[0];
    return { type: 'class', avatar: avatar, wpn: CLASS_WPN[ct] || 'sword1' };
  }
  function wbItemIconUrl(name) {
    var idx = window.WB_ICON_INDEX || null;
    if (!idx) return 'assets/icons/items/' + encodeURIComponent(name) + '.png';
    // Same priority as js/41: weapons > armors > accessories > items; only return a path
    // when the generated index proves the file exists (no 404, no substitute art).
    var folders = ['weapons', 'armors', 'accessories', 'items'];
    for (var i = 0; i < folders.length; i++) {
      var f = idx[folders[i]];
      if (f && f[name]) return 'assets/icons/' + folders[i] + '/' + encodeURIComponent(name) + '.png';
    }
    return null;
  }
  function resolveAsset(e) {
    if (!e) return { type: 'missing', reason: 'no_entity' };
    if (e.kind === 'item') {
      var nm = entityLabel(e);
      return { type: 'item', name: nm, iconUrl: wbItemIconUrl(nm) };
    }
    if (e.kind === 'npc' && e.isMonster) {
      var mname = e.displayName || e.name || '';
      var origAnimKey = 'assets/anim/' + mname;
      var laM = wbLocalApp();
      var localMob = null;
      if (laM) {
        var mgfx = num(e.templateGfx || e.gfx);
        localMob = (mname && laM.mobs && laM.mobs[mname]) || (mgfx && laM.mobsByGfx && laM.mobsByGfx[mgfx]) || null;
      }
      var dirKey = (mname && WB_MANIFEST[origAnimKey]) ? origAnimKey : (localMob ? localMob.dirKey : origAnimKey);
      if (mname && WB_MANIFEST[dirKey]) {
        return { type: 'mob', name: mname, dirKey: dirKey, entityId: e.id, heading: num(e.heading),
          localAppearance: (localMob && dirKey === localMob.dirKey && !WB_MANIFEST[origAnimKey]) ? localMob : null };
      }
      return { type: 'missing', kind: 'mob', name: mname, reason: 'missing_monster_anim', path: dirKey + '/idle_0.png', short: '缺怪物素材' };
    }
    if (e.kind === 'npc') {
      var gfx = num(e.templateGfx || e.gfx);
      var alias = WB_NPC_GFX_ALIAS[gfx] || null;
      var key = alias || String(gfx);
      var sp = (typeof NPC_SPR !== 'undefined' && (alias || gfx > 0)) ? NPC_SPR[key] : null;
      if (sp) return { type: 'npc', gfx: gfx, key: key, alias: alias, name: entityLabel(e), short: 'gfx ' + gfx + (alias ? '→' + alias : '') };
      // 本機私有 Pipi 公開村莊 NPC PNG（research/pipi-appearance/npc/village-<gfx>/）— 只按 gfx 精確對應。
      var laN = wbLocalApp();
      var locNpc = laN && laN.npcs ? laN.npcs[gfx] : null;
      if (locNpc && locNpc.key) {
        return { type: 'npc', gfx: gfx, key: locNpc.key, localAppearance: locNpc, name: entityLabel(e), short: locNpc.short || ('local→' + locNpc.key) };
      }
      // 缺圖時才查 pilot 白名單（外觀暂代；仍計入 missingAssets，不會冒充原圖）。
      var fbEnt = wbNpcFallbackFor(gfx, WB.mapId);
      var fbSpr = fbEnt ? ((typeof NPC_SPR !== 'undefined' && NPC_SPR[String(fbEnt.fallbackKey)]) || null) : null;
      if (fbEnt && fbSpr) {
        return { type: 'npc', gfx: gfx, key: String(fbEnt.fallbackKey), alias: alias, fallback: true,
          fallbackId: fbEnt.fallbackId, fallbackSource: fbEnt.source || '', name: entityLabel(e),
          short: '' };
      }
      // 本機合法通用 fallback（js/48 npcLocalFallbacks，LOCAL_LEGAL；非 Pipi 原圖；仍計入 missingAssets）。
      if (laN && laN.npcLocalFallbacks) {
        var lfb = laN.npcLocalFallbacks[String(gfx)] || laN.npcLocalFallbacks[gfx];
        var lfbSpr = lfb ? ((typeof NPC_SPR !== 'undefined' && NPC_SPR[String(lfb.fallbackKey)]) || null) : null;
        if (lfb && lfbSpr) {
          return { type: 'npc', gfx: gfx, key: String(lfb.fallbackKey), alias: alias, fallback: true,
            fallbackId: lfb.fallbackId, fallbackSource: lfb.source || 'LOCAL_LEGAL', localFallback: lfb, name: entityLabel(e),
            short: '' };
        }
      }
      return { type: 'missing', name: entityLabel(e), gfx: gfx, reason: 'missing_npc_sprite', path: 'assets/npc/' + gfx + '/idle_0.png', short: '素材未提供' };
    }
    if (e.kind === 'player') {
      // [lineC] remote player (non-self): Whale only sends gfx (=ClassID) +
      // heading; gfx → Classic class/sex avatar comes from js/40 (Whale's own
      // creation.lua gfx table). Unmapped gfx (polymorph / GM .class) stays
      // explicit missing, never substituted.
      if (window.WBRemotePlayers && typeof window.WBRemotePlayers.resolve === 'function') {
        var rpDesc = window.WBRemotePlayers.resolve(e);
        if (rpDesc) return rpDesc;
      }
      return { type: 'missing', name: entityLabel(e), gfx: num(e.gfx), reason: 'player_gfx_not_mapped', path: 'assets/classanim/', short: '素材未提供' };
    }
    return { type: 'missing', name: entityLabel(e), reason: 'unknown_kind_' + (e.kind || ''), short: '未支援實體' };
  }
  function ensureNpcMeta(key) {
    if (WB_NPC_META[key]) return WB_NPC_META[key];
    var sp = (typeof NPC_SPR !== 'undefined' && NPC_SPR[String(key)]) || null;
    var rec = { frames: (sp && sp.f) || 1, shadowFrames: 0, ready: false };
    WB_NPC_META[key] = rec;
    try {
      fetch(wbNpcAssetBase(key) + 'meta.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
        if (m && m.files && m.files.idle) {
          if (m.files.idle.frames) rec.frames = m.files.idle.frames;
          rec.shadowFrames = (m.files.idle_s && m.files.idle_s.frames) || 0;
        }
        rec.ready = true;
        // e.g. assets/npc/6804 has body frames only (no idle_s_*.png): meta says
        // idle_s absent → we never request the known 404 shadow file and never
        // substitute another image; the NPC renders body-only.
        Object.keys(WB_RT).forEach(function (k) {
          var rt = WB_RT[k];
          if (rt && rt.desc && rt.desc.type === 'npc' && (rt.desc.key || String(rt.desc.gfx)) === String(key) && rt.action === 'idle') {
            rt._ff = null;
            startAnim(k, 'idle', { force: true });
          }
        });
      }).catch(function () { rec.ready = true; });
    } catch (e) { rec.ready = true; }
    return rec;
  }
  function seqUrls(base, n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(base + i + '.png');
    return a;
  }
  function framesFor(desc, action) {
    if (!desc) return null;
    if (desc.type === 'mob') {
      var ent = WB_MANIFEST[desc.dirKey];
      if (!ent) return null;
      var pref = action + '_';
      var sub = '';
      if (!ent[pref]) {
        // Directional packs d0..d7 = NW,N,NE,E,SE,S,SW,W。Whale heading 0..7 的 tile delta
        // 在等距螢幕投影（x+y, y-x）下正好 NW,N,NE,E,SE,S,SW,W（Pipi ER_TERRAIN_MATH.facing +
        // directions={nw:0..w:7}；Classic _vec2dir 同），所以 dir = heading，不再 +1 偏 45°。
        var mh = desc.fixedHeading != null ? desc.fixedHeading : desc.heading;
        if (desc.fixedHeading == null && desc.entityId != null) {
          var ment = WB.entities[String(desc.entityId)];
          if (ment && ment.heading != null) mh = ment.heading;
        }
        var mdir = ((num(mh) % 8) + 8) % 8;
        var trySub = 'd' + mdir + '/';
        if (ent[trySub + pref]) sub = trySub; else return null;
      }
      var n = ent[sub + pref] || 0;
      if (!n) return null;
      var sn = ent[sub + action + '_s_'] || 0;
      var base = desc.dirKey + '/' + sub;
      return { body: seqUrls(base + pref, n), shadow: sn ? seqUrls(base + action + '_s_', sn) : null };
    }
    if (desc.type === 'class') {
      // [lineC] EVERY class sprite uses its own heading: a remote player reads
      // its live entity heading (never WB.self.heading); self keeps WB.self.heading.
      var classHeading = desc.fixedHeading != null ? desc.fixedHeading : num(WB.self.heading);
      if (desc.fixedHeading == null && desc.remote) {
        var hent = desc.entityId != null ? WB.entities[String(desc.entityId)] : null;
        classHeading = num(hent && hent.heading != null ? hent.heading : desc.heading);
      }
      var dir = ((classHeading % 8) + 8) % 8; // 同 Pipi/Classic：heading 0=(0,-1) 在等距畫面是 NW→dir0
      var folder = desc.avatar + CLASS_DIR_SUFFIX[dir];
      var dkey = 'assets/classanim/' + folder;
      var ce = WB_MANIFEST[dkey];
      if (!ce) return null;
      var p = (action === 'skill' || action === 'death') ? (action + '_') : (desc.wpn + '_' + action + '_');
      var cn = ce[p] || 0;
      if (!cn) return null;
      var sp = p.slice(0, -1) + '_s_';
      var csn = ce[sp] || 0;
      var cbase = 'assets/classanim/' + encodeURIComponent(folder) + '/';
      return { body: seqUrls(cbase + p, cn), shadow: csn ? seqUrls(cbase + sp, csn) : null };
    }
    if (desc.type === 'npc') {
      if (action !== 'idle') return null;
      var npcKey = desc.key || String(desc.gfx);
      var meta = ensureNpcMeta(npcKey);
      var nb = wbNpcAssetBase(npcKey);
      // [bug-6] Pipi village-npc GIFs (js/48 npcs[].idleFrames): frames 0-2 = walk-in, 3-7 = standing
      // idle, 8-14 = collapse/death (red blood). Only the standing idle range is looped so NPCs no
      // longer cycle stand-up/fall-down. meta.json still counts all 15 converted GIF frames.
      var idleIdx = desc.localAppearance && desc.localAppearance.idleFrames;
      if (idleIdx && idleIdx.length) {
        return { body: idleIdx.map(function (fi) { return nb + 'idle_' + fi + '.png'; }),
          shadow: meta.shadowFrames ? seqUrls(nb + 'idle_s_', meta.shadowFrames) : null };
      }
      if (!meta.frames) return null;
      return { body: seqUrls(nb + 'idle_', meta.frames), shadow: meta.shadowFrames ? seqUrls(nb + 'idle_s_', meta.shadowFrames) : null };
    }
    return null;
  }
  function preloadUrl(u) {
    if (!u || WB_PRELOAD[u]) return;
    WB_PRELOAD[u] = 1;
    try { var im = new Image(); im.src = u; } catch (e) {}
  }
  function preloadDesc(desc) {
    if (!desc) return;
    if (desc.type === 'mob') {
      ['idle', 'walk', 'attack', 'hurt', 'death', 'skill'].forEach(function (a) {
        var f = framesFor(desc, a);
        if (f) { f.body.forEach(preloadUrl); if (f.shadow) f.shadow.forEach(preloadUrl); }
      });
      // 八方向怪：先預載下一方向的 idle，原地轉向時不閃缺圖
      var ent = WB_MANIFEST[desc.dirKey];
      if (ent && Object.keys(ent).some(function (k) { return k.indexOf('d0/') === 0; })) {
        for (var mdir = 0; mdir < 8; mdir++) {
          var k2 = 'd' + mdir + '/idle_';
          if (!ent[k2]) continue;
          seqUrls(desc.dirKey + '/d' + mdir + '/idle_', ent[k2]).forEach(preloadUrl);
        }
      }
    } else if (desc.type === 'class') {
      ['idle', 'walk', 'attack', 'hurt', 'skill', 'death'].forEach(function (a) {
        var f = framesFor(desc, a);
        if (f) { f.body.forEach(preloadUrl); if (f.shadow) f.shadow.forEach(preloadUrl); }
      });
      // 預載全部 8 方向的 idle＋walk 幀，避免點擊轉向時才抓新方向影格而出現原地滑動／停格。
      for (var di = 0; di < 8; di++) {
        var folder = desc.avatar + CLASS_DIR_SUFFIX[di];
        var ce0 = WB_MANIFEST['assets/classanim/' + folder];
        if (!ce0) continue;
        var cbase0 = 'assets/classanim/' + encodeURIComponent(folder) + '/';
        ['walk'].forEach(function (a) {
          var p0 = desc.wpn + '_' + a + '_';
          var n0 = ce0[p0] || 0;
          if (n0) seqUrls(cbase0 + p0, n0).forEach(function (u) { preloadUrl(u); frameMetricOf(u); });
          var s0 = desc.wpn + '_' + a + '_s_';
          var sn0 = ce0[s0] || 0;
          if (sn0) seqUrls(cbase0 + s0, sn0).forEach(function (u) { preloadUrl(u); frameMetricOf(u); });
        });
      }
    } else if (desc.type === 'npc') {
      var npcKey2 = desc.key || String(desc.gfx);
      var rec = ensureNpcMeta(npcKey2);
      var idleIdx2 = desc.localAppearance && desc.localAppearance.idleFrames;
      if (idleIdx2 && idleIdx2.length) {
        idleIdx2.forEach(function (fi) { preloadUrl(wbNpcAssetBase(npcKey2) + 'idle_' + fi + '.png'); });
      } else {
        for (var i = 0; i < rec.frames; i++) preloadUrl(wbNpcAssetBase(npcKey2) + 'idle_' + i + '.png');
      }
    }
  }

  // ── Sprite animation runtime ─────────────────────────────────────────────
  function rtKey(id) { return String(id) === String(WB.self.id) ? '__self__' : String(id); }
  // ── Pipi ER_TILE_MOTION port（startup-core.js: createLockstepSampler 693-803 / stepFacing 700）──
  // 每個實體一步 = 一次 Whale `move`／一次預測；畫面依本地時鐘播放，佇列解耦封包抖動：
  //   u = clamp((now - start)/dur, 0, 1)
  //   n = 該朝向走路幀數（不足 2 幀時 4；同 Pipi walkCount）
  //   k = min(n-1, floor(u*n))，q = k/n
  //   draw x/y = from + (to-from)*q   （frame-locked：子步整數格，腳貼地不滑；供 token 繪製）
  //   lx/ly    = from + (to-from)*u   （連續邏輯位；只供鏡頭）
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function actorSeedMs(key) {
    var h = 0, s = String(key);
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h) % 997 * 7; // Pipi seedOf：每隻怪物待機呼吸相位不同，站定不重播
  }
  function newActor(key, x, y, heading) {
    return { restX: num(x), restY: num(y), facing: num(heading), cur: null, queue: [], snap: 0, lastDur: 0, seed: actorSeedMs(key),
      e: 0, perf: 0, waitSince: -Infinity, late: [], hold: 0 };
  }
  function actorOf(key, x, y, heading) {
    var a = WB_ACTORS[key];
    if (!a) { a = WB_ACTORS[key] = newActor(key, x, y, heading); }
    return a;
  }
  function placeActor(a, x, y, heading) {
    if (!a) return;
    a.cur = null; a.queue.length = 0;
    a.restX = num(x); a.restY = num(y);
    if (heading != null) a.facing = num(heading);
    a.e = 0; a.hold = 0; a.waitSince = -Infinity; a.late.length = 0; a.perf = nowMs();
    a.snap++;
  }
  function setActorFacing(key, heading) {
    if (heading == null) return;
    var a = WB_ACTORS[key];
    if (a) a.facing = num(heading);
  }
  function queueStart(a, now, dur) {
    if (a.queue.length) { var q = a.queue[a.queue.length - 1]; return (q.start || 0) + (q.dur || dur); }
    if (a.cur) return (a.cur.start || now) + (a.cur.dur || dur);
    return now;
  }
  // 入列一步（Pipi createLockstepSampler.ingest）：起點與上一步終點差 1 格 → 補一步；>4.5 格 → 直接放置（teleport）；
  // >1 格 → 不可走，清佇列直接放置。start 以本地時鐘逐段串接（Pipi stepStartedAt 的本地等價）。
  function feedStep(key, fromX, fromY, x, y, heading, dur) {
    if (x == null || y == null) return null;
    var now = nowMs();
    var a = WB_ACTORS[key] || actorOf(key, fromX != null ? fromX : x, fromY != null ? fromY : y, heading);
    x = num(x); y = num(y);
    var tail = a.queue.length ? a.queue[a.queue.length - 1] : (a.cur || { x: a.restX, y: a.restY, facing: a.facing, dur: 0, start: now });
    var gap = Math.max(Math.abs(x - tail.x), Math.abs(y - tail.y));
    var d = Math.max(80, Math.min(1500, num(dur) || WB_ACTOR_STEP_MS));
    var h = heading != null ? num(heading) : walkDirBetween(tail.x, tail.y, x, y);
    if (h < 0) h = tail.facing != null ? num(tail.facing) : a.facing;
    if (gap > 4.5) { placeActor(a, x, y, h); return a; }
    if (gap < 0.01) {
      if (heading != null && !a.cur && !a.queue.length) a.facing = h;
      return a;
    }
    var sx = fromX != null ? num(fromX) : tail.x, sy = fromY != null ? num(fromY) : tail.y;
    var fgap = Math.max(Math.abs(sx - tail.x), Math.abs(sy - tail.y));
    if (fgap > 0.01 && fgap <= 1.01) {
      var fh = walkDirBetween(tail.x, tail.y, sx, sy);
      if (fh < 0) fh = h;
      var bstart = queueStart(a, now, d);
      a.queue.push({ fromX: tail.x, fromY: tail.y, x: sx, y: sy, facing: fh, dur: d, start: bstart });
    } else if (fgap > 1.01) {
      // 上一步沒對上（漏包或校正）：從上一已知點直接接到 from，不滑過中間格
      a.cur = null; a.queue.length = 0; a.e = 0; a.hold = 0; a.waitSince = -Infinity;
      a.restX = tail.x; a.restY = tail.y;
      a.snap++;
    }
    var st = queueStart(a, now, d);
    a.queue.push({ fromX: sx, fromY: sy, x: x, y: y, facing: h, dur: d, start: st });
    a.late.push(Math.max(0, now - st));
    while (a.late.length > 8) a.late.shift();
    while (a.queue.length > 16) a.queue.shift();
    if (!a.cur && a.queue.length) {
      a.cur = a.queue.shift(); a.cur.start = now; a.e = 0; a.perf = now; a.hold = 0; a.waitSince = -Infinity;
    }
    return a;
  }
  function feedStepFrom(key, x, y, heading, dur) {
    var a = WB_ACTORS[key];
    var tail = a ? (a.queue.length ? a.queue[a.queue.length - 1] : (a.cur || { x: a.restX, y: a.restY })) : null;
    return feedStep(key, tail ? tail.x : x, tail ? tail.y : y, x, y, heading, dur);
  }
  function walkFrameCount(key, face) {
    var rt = WB_RT[key];
    if (!rt || !rt.desc) return 4;
    var f = framesAt(rt, 'walk', face);
    var n = (f && f.body) ? f.body.length : 0;
    return n >= 2 ? n : 4; // 同 Pipi walkCount：無走路幀（或僅 1 幀）用 4 子步移動
  }
  // Pipi at()：本地時鐘 e += dt*rate（rate：backlog>2.5步 1.25、>1.5步或超過允許延遲 1.12、一般落後 1.06；
  // 下一個轉向若排隊在隊首，依 turn.start-65 加速至多 2x）；dt>1000 且佇列有剩 → snap 到最後一步；
  // backlog>4 步且 queue>2 → 丟前面整步；步末站立有 ≤200ms（或半步）的 hold（walking:true, sub 0）。
  // x/y 依子步 k 鎖格（frame-locked），lx/ly 連續只給鏡頭。
  function sampleActorState(a, key, now, pFacing) {
    var dt = a.perf ? Math.max(0, now - a.perf) : 0;
    a.perf = now;
    if (dt > 1000 && a.queue.length) {
      a.snap++;
      a.cur = a.queue.pop(); a.queue.length = 0;
      a.e = Math.max(0, Math.min(a.cur.dur - 1, now - a.cur.start));
    }
    if (!a.cur && a.queue.length) { a.cur = a.queue.shift(); a.e = 0; }
    if (a.cur) {
      // 自己點擊預測佇列（pred:1）是本地一次排完整段路徑；Pipi 的 >4 步丟步與 1.25x backlog 追速
      // 是給伺服器逐步封包的佇列，若套在整段預測上會開頭直接跳掉 2 格並提前到達，故預測步維持 1x。
      var predMode = !!a.cur.pred;
      var backlog = a.cur.dur - a.e, qi;
      for (qi = 0; qi < a.queue.length; qi++) backlog += a.queue[qi].dur;
      if (!predMode) {
        while (backlog > 4 * a.cur.dur && a.queue.length > 2) {
          backlog -= a.cur.dur - a.e; a.cur = a.queue.shift(); a.e = 0; a.snap++;
        }
      }
      var lag = now - (a.cur.start + a.e);
      var allowed = a.late.length ? Math.max.apply(null, a.late) : Infinity;
      var rate = predMode ? 1 : (backlog > 2.5 * a.cur.dur ? 1.25 : (backlog > 1.5 * a.cur.dur || lag > allowed + 60) ? 1.12 : (lag > allowed ? 1.06 : 1));
      var turn = null;
      for (qi = 0; qi < a.queue.length; qi++) { if (a.queue[qi].facing !== a.cur.facing) { turn = a.queue[qi]; break; } }
      if (!predMode && turn && a.queue[0] === turn) {
        rate = Math.max(rate, Math.min(2, (a.cur.dur - a.e) / Math.max(16, turn.start - 65 - now)));
      }
      if (a.hold > 0) { var hh = Math.min(a.hold, dt); a.hold -= hh; a.e += (dt - hh) * rate; }
      else a.e += dt * rate;
      var guard = 0;
      while (a.cur && a.e >= a.cur.dur && guard++ < 20) {
        if (a.queue.length) {
          var prev = a.cur;
          a.e -= prev.dur;
          a.cur = a.queue.shift();
          if (!(a.cur.start > prev.start)) a.cur.start = (prev.start || now) + prev.dur;
        } else {
          a.restX = a.cur.x; a.restY = a.cur.y; a.facing = a.cur.facing; a.lastDur = a.cur.dur;
          a.cur = null; a.e = 0; a.waitSince = now;
        }
      }
    }
    var cur = a.cur;
    if (cur) {
      var u = Math.min(1, a.e / cur.dur);
      var face = cur.facing;
      var n = walkFrameCount(key, face);
      var k = Math.min(n - 1, Math.floor(a.e / cur.dur * n));
      var q = k / n;
      return {
        x: cur.fromX + (cur.x - cur.fromX) * q, y: cur.fromY + (cur.y - cur.fromY) * q,
        lx: cur.fromX + (cur.x - cur.fromX) * u, ly: cur.fromY + (cur.y - cur.fromY) * u,
        heading: face, walking: true, sub: k, n: n, phase: u, dur: cur.dur, snap: a.snap,
        fromX: cur.fromX, fromY: cur.fromY, toX: cur.x, toY: cur.y
      };
    }
    var hold = a.lastDur > 0 && (now - a.waitSince) < Math.min(200, (a.lastDur || 560) * 0.5);
    if (!hold && pFacing != null) a.facing = num(pFacing);
    var n2 = walkFrameCount(key, a.facing);
    return {
      x: a.restX, y: a.restY, lx: a.restX, ly: a.restY,
      heading: a.facing, walking: hold, sub: 0, n: n2,
      phase: 0, dur: a.lastDur || 0, snap: a.snap,
      fromX: a.restX, fromY: a.restY, toX: a.restX, toY: a.restY
    };
  }
  function selfSample() {
    var a = WB_ACTORS['__self__'];
    if (!a) return { x: num(WB.self.x), y: num(WB.self.y), lx: num(WB.self.x), ly: num(WB.self.y),
      heading: num(WB.self.heading), walking: false, sub: 0, n: 4, phase: 0, dur: 0, snap: 0,
      fromX: num(WB.self.x), fromY: num(WB.self.y), toX: num(WB.self.x), toY: num(WB.self.y) };
    return sampleActorState(a, '__self__', nowMs(), WB.self.heading);
  }
  function entitySample(e) {
    if (!e) return { x: 0, y: 0, lx: 0, ly: 0, heading: 0, walking: false, sub: 0, n: 4, phase: 0, dur: 0, snap: 0 };
    var key = String(e.id);
    var a = WB_ACTORS[key] || actorOf(key, e.x, e.y, e.heading);
    return sampleActorState(a, key, nowMs(), e.heading);
  }
  // Pipi followCamera（startup-core.js:719139）：鏡頭跟 lx/ly；跳躍 ≤ 1 格時把殘差留作 ox/oy 以
  // exp(-dt/120) 衰減；>1.01 格、超過 250ms 停頓、分頁隱藏或 snap 變更 → 直接貼齊。
  function followCamera(p) {
    var perf = nowMs();
    var tx = isFinite(p.lx) ? p.lx : p.x, ty = isFinite(p.ly) ? p.ly : p.y;
    var key = String(WB.mapId) + '|' + ((WB.iso && WB.iso.mapId != null) ? WB.iso.mapId : '');
    var gap = perf - WB_CAM_FOLLOW.at;
    var hid = !!(window.document && document.hidden);
    var c = WB_CAM_FOLLOW;
    if (c.key !== key || c.tx === null || p.snap !== c.snap || !(gap >= 0 && gap <= 250) || hid || c.hid) {
      c.ox = 0; c.oy = 0;
    } else {
      var jx = tx - c.tx, jy = ty - c.ty;
      var j = Math.max(Math.abs(jx), Math.abs(jy));
      if (j > Math.max(0.35, gap * 2.5 / Math.max(80, p.dur || 560))) {
        c.ox -= jx; c.oy -= jy;
        if (j > 1.01 || Math.max(Math.abs(c.ox), Math.abs(c.oy)) > 1.01) { c.ox = 0; c.oy = 0; }
      }
      var k = Math.exp(-gap / 120);
      c.ox *= k; c.oy *= k;
      if (Math.abs(c.ox) + Math.abs(c.oy) < 0.002) { c.ox = 0; c.oy = 0; }
    }
    c.tx = tx; c.ty = ty; c.key = key; c.at = perf; c.snap = p.snap; c.hid = hid;
    return { x: tx + c.ox, y: ty + c.oy };
  }
  // Record the gap since this entity's previous `move` and return the adopted cadence (median).
  function noteMobStep(id) {
    var key = String(id), now = nowMs();
    var c = WB_MOB_STEP[key];
    if (!c) { WB_MOB_STEP[key] = { at: now, gaps: [], stepMs: 0 }; return 0; }
    var dt = now - c.at;
    c.at = now;
    if (dt >= WB_STEP_MIN_MS && dt <= WB_STEP_MAX_MS) {
      c.gaps.push(dt);
      if (c.gaps.length > WB_STEP_SAMPLES) c.gaps.shift();
      var sorted = c.gaps.slice().sort(function (a, b) { return a - b; });
      c.stepMs = sorted[sorted.length >> 1];
    }
    return c.stepMs;
  }
  function mobStepMs(id) {
    var c = WB_MOB_STEP[String(id)];
    return (c && c.stepMs) ? c.stepMs : 0;
  }
  // Fade a token in when it (re)appears: Whale's return-to-spawn is removeEntity followed by
  // entity at the spawn tile, so without this the monster blinks back. Presentation only —
  // the tile is Whale's and no respawn delay is invented here.
  function markTokenEnter(el) {
    if (!el) return;
    el._wbEnterUntil = nowMs() + WB_TOK_ENTER_MS;
    el.classList.remove('wb-tok-enter');
    void el.offsetWidth;                     // restart the fade-in on a reused token
    el.classList.add('wb-tok-enter');
  }
  function dropToken(el) {
    var id = el.getAttribute('data-entity-id');
    if (el.parentNode) el.parentNode.removeChild(el);
    if (id) { delete WB_RT[id]; delete WB_MOB_STEP[id]; delete WB_ACTORS[id]; }
  }
  function initTokenInner(el, desc) {
    if (desc.type === 'item') {
      el.innerHTML = '<span class="wb-spr"><img class="wb-body wb-item-icon" alt="" draggable="false"></span><span class="wb-name"></span><span class="wb-sub"></span>';
    } else if (desc.type === 'missing') {
      el.innerHTML = '<span class="wb-spr"><span class="wb-missing-asset">缺素材</span></span><span class="wb-name"></span><span class="wb-sub"></span>';
    } else {
      el.innerHTML = '<span class="wb-spr"><img class="wb-shadow" alt="" draggable="false" style="display:none"><img class="wb-body" alt="" draggable="false"></span><span class="wb-name"></span><span class="wb-sub"></span><span class="wb-hp" style="display:none"><i></i></span>';
    }
  }
  function initRt(key, el, desc, e) {
    var body = el.querySelector('img.wb-body');
    var shadow = el.querySelector('img.wb-shadow');
    var rt = { key: key, el: el, body: body, shadow: shadow, desc: desc, action: null, frames: null, sframes: null, idx: -1, fps: 7, loop: false, started: 0, running: false, holdLast: false, fading: false, walkUntil: 0,
      oneshot: null, _ff: null, _src: '', _ssrc: '', _shOn: null, _anim: '', _frameNo: -1, _deathDone: false };
    WB_RT[key] = rt;
    var size = desc.type === 'class' && CLASS_BODY_METRICS[desc.avatar];
    if (size) {
      el.style.setProperty('--wb-class-size', size[0]);
      el.style.setProperty('--wb-class-head', size[1]);
      el.style.setProperty('--wb-class-foot', size[2]);
    }
    // Feedback B 統一原生像素密度：NPC 用實際圖面 naturalHeight*ts/24；角色以實際 canvas 高度換算 tiles
    // （保留原 avatar 頭/腳透明比例 CLASS_BODY_METRICS），與背景 24 art-px/tile 同一密度。
    if (desc.type === 'npc' && body) {
      var applyNpcNat = function () { if (body.naturalHeight > 0) el.style.setProperty('--wb-npc-nat-h', String(body.naturalHeight)); };
      body.addEventListener('load', applyNpcNat);
      if (body.complete && body.naturalHeight > 0) applyNpcNat();
    }
    if (size && body) {
      var applyClassScale = function () {
        if (!body.naturalHeight) return;
        var natTiles = body.naturalHeight / 24;
        var k = natTiles / size[0];
        el.style.setProperty('--wb-class-size', (size[0] * k).toFixed(4));
        el.style.setProperty('--wb-class-head', (size[1] * k).toFixed(4));
        el.style.setProperty('--wb-class-foot', (size[2] * k).toFixed(4));
      };
      body.addEventListener('load', applyClassScale);
      if (body.complete && body.naturalHeight > 0) applyClassScale();
    }
    // Remote tokens have their classes rebuilt on world updates below.
    el.classList.toggle('wb-class-sized', !!size);
    if (desc.type === 'missing') { recordMissing(e, desc); return rt; }
    // fallback 只是外觀暂代：原圖仍缺，所以要留 missing 記錄（帶 fallbackId）。
    if (desc.type === 'npc' && desc.fallback) {
      recordMissing(e, { reason: 'missing_npc_sprite', path: 'assets/npc/' + desc.gfx + '/idle_0.png',
        fallbackId: desc.fallbackId, fallbackSource: desc.fallbackSource });
    }
    if (desc.type === 'item') {
      if (body) {
        if (!desc.iconUrl) {
          body.style.display = 'none';
          var sm = el.querySelector('.wb-spr');
          if (sm) sm.innerHTML = '<span class="wb-missing-asset">缺圖示</span>';
          el.setAttribute('data-missing', '1');
          recordMissing(e, { reason: 'missing_item_icon', path: null });
        } else {
          body.onerror = function () {
            body.onerror = null;
            body.style.display = 'none';
            var s = el.querySelector('.wb-spr');
            if (s) s.innerHTML = '<span class="wb-missing-asset">缺圖示</span>';
            el.setAttribute('data-missing', '1');
            recordMissing(e, { reason: 'missing_item_icon', path: desc.iconUrl });
          };
          body.src = desc.iconUrl;
        }
      }
      return rt;
    }
    preloadDesc(desc);
    startAnim(key, 'idle', { force: true });
    ensureAnimTimer();
    return rt;
  }
  // 只改有變化的 DOM 屬性/圖片來源（避免每幀無謂 mutation）；動作/方向切換以實際 src 比較，
  // 因此來回轉向不會重置動畫相位（Pipi idleFrame 以絕對時間 + seed 選幀）。
  function applySprite(rt, anim, frames, sframes, idx) {
    if (!frames || !frames.length) return;
    idx = Math.max(0, Math.min(idx, frames.length - 1));
    var src = frames[idx];
    var ss = (sframes && sframes.length) ? sframes[Math.min(idx, sframes.length - 1)] : null;
    if (rt.el) {
      if (rt._anim !== anim) { rt.el.setAttribute('data-anim', anim); rt._anim = anim; }
      if (rt._frameNo !== idx) { rt.el.setAttribute('data-frame', String(idx)); rt._frameNo = idx; }
    }
    if (rt.body && rt._src !== src) { rt._src = src; rt.body.src = src; }
    if (rt.shadow) {
      if (ss) {
        if (rt._ssrc !== ss) { rt._ssrc = ss; rt.shadow.src = ss; }
        if (rt._shOn !== true) { rt.shadow.style.display = 'block'; rt._shOn = true; }
      } else if (rt._shOn !== false) {
        rt.shadow.style.display = 'none'; rt._shOn = false;
      }
    }
  }
  function applyFrame(rt, idx) { applySprite(rt, rt.action || '', rt.frames, rt.sframes, idx); }
  // 取某方向/動作的影格清單（依 rt 快取；不動畫格相位）。desc 複本帶 fixedHeading，讓
  // framesFor 以動畫當下的 step facing 選角（Pipi：走路/轉向用 step facing，不落後到實體 heading）。
  function framesAt(rt, action, face) {
    if (!rt || !rt.desc) return null;
    if (!rt._ff) rt._ff = {};
    var ck = action + ':' + face;
    if (Object.prototype.hasOwnProperty.call(rt._ff, ck)) return rt._ff[ck];
    var copy = {};
    Object.keys(rt.desc).forEach(function (k) { copy[k] = rt.desc[k]; });
    copy.fixedHeading = face;
    copy.heading = face;
    var f = framesFor(copy, action);
    rt._ff[ck] = f;
    return f;
  }
  function currentFaceOf(key) {
    var a = WB_ACTORS[key];
    if (a) return a.cur ? a.cur.facing : a.facing;
    if (key === '__self__') return num(WB.self.heading);
    var e = WB.entities[String(key)];
    return e ? num(e.heading) : 0;
  }
  // Transparent pixels above a monster's idle portrait are measured once per monster
  // folder (from its idle_0 frame) and exposed as --wb-name-pull so the overhead name
  // clears the opaque head by a few px instead of sitting at the top of the 2×tile
  // canvas. Only moves the name; never scales or substitutes a sprite.
  var WB_HEAD_FRAC = {};
  var WB_MOB_META = {};
  function alphaBounds(img) {
    try {
      var c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      var d = g.getImageData(0, 0, c.width, c.height).data;
      var top = -1, bot = -1;
      for (var y = 0; y < c.height; y++) {
        var hit = false;
        for (var x = 0; x < c.width; x++) { if (d[(y * c.width + x) * 4 + 3] > 8) { hit = true; break; } }
        if (hit) { if (top < 0) top = y; bot = y; }
      }
      return {
        topFrac: top > 0 ? top / c.height : 0,
        botFrac: bot >= 0 ? (c.height - 1 - bot) / c.height : 0,
        w: c.width, h: c.height
      };
    } catch (err) { return { topFrac: 0, botFrac: 0, w: img.naturalWidth || 1, h: img.naturalHeight || 1 }; }
  }
  function applyMobMetrics(rt) {
    var meta = WB_MOB_META[rt.desc && rt.desc.dirKey];
    if (!meta || meta.pending) return;
    var ts = (WB.metrics && WB.metrics.ts) || 44;
    // Feedback B 原生素材密度：背景 art 24px/tile → 顯示高 = 原生像素高 * ts / 24。
    var h = Math.max(1, Math.round(meta.h * (ts / 24) * 10) / 10);
    var foot = Math.round((meta.botFrac * h + 2) * 10) / 10;
    var pull = Math.max(0, Math.round(meta.topFrac * h) - 4);
    if (rt._mobH === h && rt._mobPull === pull) return;
    rt._mobH = h; rt._mobPull = pull;
    rt.el.style.setProperty('--wb-mob-h', h + 'px');
    rt.el.style.setProperty('--wb-mob-foot', foot + 'px');
    rt.el.style.setProperty('--wb-name-pull', pull + 'px');
  }
  function ensureMobNamePull(rt) {
    if (!rt || !rt.el || !rt.body || !rt.desc || rt.desc.type !== 'mob') return;
    var key = rt.desc.dirKey || rt.desc.name || '';
    if (!key) return;
    var meta = WB_MOB_META[key];
    if (meta === undefined) {
      var f = framesFor(rt.desc, 'idle');
      var url = f && f.body && f.body[0];
      if (!url) { WB_MOB_META[key] = { topFrac: 0, botFrac: 0, w: 0, h: 0 }; meta = WB_MOB_META[key]; }
      else {
        WB_MOB_META[key] = { pending: true };
        var im = new Image();
        im.onload = function () {
          WB_MOB_META[key] = alphaBounds(im);
          WB_HEAD_FRAC[key] = WB_MOB_META[key].topFrac;
          Object.keys(WB_RT).forEach(function (k) { applyMobMetrics(WB_RT[k]); });
        };
        im.onerror = function () { WB_MOB_META[key] = { topFrac: 0, botFrac: 0, w: 0, h: 0 }; };
        im.src = url;
        return;
      }
    }
    if (meta && meta.pending) return;
    applyMobMetrics(rt);
  }
  // Animate the sprite layer only, keeping the token and its nameplate anchored to Whale's tile.
  function animateMobSprite(id, keyframes, duration) {
    var rt = WB_RT[rtKey(id)];
    if (!rt || rt.desc.type !== 'mob' || !rt.body) return;
    if (rt.spriteMotion) rt.spriteMotion.cancel();
    var sprite = rt.body.parentElement;
    if (!keyframes || WB_REDUCED_MOTION.matches || !sprite || !sprite.animate) return;
    rt.spriteMotion = sprite.animate(keyframes, { duration: duration });
    return rt.spriteMotion;
  }
  // 舊版逐事件硬播 walk / 抬一下（造成抽搐）；現在移動一律由 feedStep 入佇列、rAF paint 依
  // 子步 index 選走路影格（Pipi walkFrame(meta, face, sub)）。保留函式名給舊呼叫端。
  function presentMobStep(id, stepMs) {
    var e = WB.entities[String(id)];
    if (!e) return;
    feedStep(String(id), undefined, undefined, e.x, e.y, e.heading, stepMs || 0);
  }
  function presentMobStrike(attacker, target) {
    if (!target) { animateMobSprite(attacker.id); return; }
    var origin = posOf(attacker), destination = posOf(target);
    var dx = destination.x - origin.x, dy = destination.y - origin.y;
    var length = Math.hypot(dx, dy);
    if (!length) { animateMobSprite(attacker.id); return; }
    var separation = Math.max(Math.abs(num(attacker.x) - num(target.x)), Math.abs(num(attacker.y) - num(target.y)));
    // Close strikes lean forward; a distant strike recoils inside the same tile.
    var travel = (separation > 1 ? -1 : 1) * Math.min(6, length * 0.16);
    dx *= travel / length;
    dy *= travel / length;
    var rt = WB_RT[rtKey(attacker.id)];
    if (!rt) return;
    rt.strikeMotion = animateMobSprite(attacker.id, [
      { transform: 'translate(0,0)', easing: 'ease-in' },
      { transform: 'translate(' + (-dx * 0.3) + 'px,' + (-dy * 0.3) + 'px)', offset: 0.30, easing: 'ease-out' },
      { transform: 'translate(' + dx + 'px,' + dy + 'px)', offset: 0.53, easing: 'ease-out' },
      { transform: 'translate(0,0)' }
    ], 300);
  }
  // 一次性動作（attack / skill / hurt / death）：Pipi tick 的動作優先序 damage>attack>walk>idle；
  // 一次性動作播完才回到 sampler 的 walk/idle。走路/待機不再由事件強制重置。
  function startOneShot(rt, key, action, opts) {
    opts = opts || {};
    if (rt.oneshot && rt.oneshot.action === 'death' && !opts.force) return false;
    var face = opts.face != null ? opts.face : currentFaceOf(key);
    var act = action;
    var f = framesAt(rt, act, face);
    if (!f && act === 'skill') { act = 'attack'; f = framesAt(rt, act, face); }
    if (!f || !f.body || !f.body.length) return false;
    var fps = WB_ANIM_FPS[act] || 8;
    var now = nowMs();
    rt.oneshot = { action: act, frames: f.body, sframes: f.shadow || null, started: now,
      dur: f.body.length / fps * 1000, fps: fps, holdLast: act === 'death', face: face };
    rt.action = act; rt.running = true; rt.holdLast = act === 'death'; rt.loop = false; rt.fading = false;
    rt._deathDone = false;
    clearClassWalkComp(rt);
    applySprite(rt, act, f.body, f.shadow, 0);
    return true;
  }
  function startAnim(key, action, opts) {
    opts = opts || {};
    var rt = WB_RT[key];
    if (!rt || !rt.desc) return false;
    if (rt.desc.type === 'missing' || rt.desc.type === 'item') return false;
    if (action === 'idle' || action === 'walk') {
      // 由 rAF paint 依 sampler 的 walking / sub 決定；這裡只回報是否有對應影格。
      if (action === 'walk') return !!framesAt(rt, 'walk', currentFaceOf(key));
      return !!framesAt(rt, 'idle', currentFaceOf(key));
    }
    return startOneShot(rt, key, action, opts);
  }
  function onDeathAnimDone(key, rt) {
    var el = rt.el;
    if (!el) return;
    var id = el.getAttribute('data-entity-id');
    if (id && WB.entities[String(id)]) { el.classList.add('wb-dead'); return; } // Whale hasn't removed it yet; keep corpse
    rt.fading = true;
    el.classList.add('wb-dead-fade');
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      if (WB_RT[key] === rt) delete WB_RT[key];
    }, 520);
  }
  // 每幀對單一 token 的動畫層：先跑一次動作，否則 sampler 走路子步 → 走路影格（無走路影格
  // 時 fallback 待機影格），靜止時絕對時間+seed 選待機幀（Pipi idleFrame / walkFrame）。
  function paintTokenAnim(key, rt, now) {
    if (!rt || !rt.desc || rt.desc.type === 'missing' || rt.desc.type === 'item') return;
    var o = rt.oneshot;
    if (o) {
      var e = now - o.started, on = o.frames.length;
      if (o.holdLast) {
        if (e >= o.dur) {
          applySprite(rt, o.action, o.frames, o.sframes, on - 1);
          if (!rt._deathDone) { rt._deathDone = true; rt.running = false; onDeathAnimDone(key, rt); }
          return;
        }
        applySprite(rt, o.action, o.frames, o.sframes, Math.min(on - 1, Math.floor(e / 1000 * o.fps)));
        return;
      }
      if (e >= o.dur) { rt.oneshot = null; rt.running = false; }
      else {
        applySprite(rt, o.action, o.frames, o.sframes, Math.min(on - 1, Math.floor(e / 1000 * o.fps)));
        return;
      }
    }
    var eFor = WB.entities[key];
    var pFacing = key === '__self__' ? WB.self.heading : (eFor ? eFor.heading : null);
    var s = sampleActorState(WB_ACTORS[key] || actorOf(key, key === '__self__' ? WB.self.x : (eFor || {}).x,
      key === '__self__' ? WB.self.y : (eFor || {}).y, pFacing), key, now, pFacing);
    var face = s.heading;
    if (s.walking) {
      var wf = framesAt(rt, 'walk', face);
      if (wf && wf.body && wf.body.length) {
        // Pipi walkFrame(meta,face,motion.sub)：子步 index 與位移同鎖（1 幀 clip 也照播該幀）。
        var wi = Math.min(wf.body.length - 1, s.sub != null ? s.sub : Math.floor(s.phase * wf.body.length));
        rt.action = 'walk'; rt.running = true; rt.loop = true; rt.holdLast = false;
        rt.frames = wf.body; rt.sframes = wf.shadow || null;
        applySprite(rt, 'walk', wf.body, wf.shadow, wi);
        applyClassWalkComp(rt, wf, wi);
        return;
      }
    }
    clearClassWalkComp(rt);
    var idf = framesAt(rt, 'idle', face);
    if (!idf || !idf.body || !idf.body.length) return;
    var nid = idf.body.length;
    var seed = (WB_ACTORS[key] && WB_ACTORS[key].seed) || (key === '__self__' ? 0 : actorSeedMs(key));
    var idx = 0, ms = 0;
    var gfxSrc = rt.desc.localAppearance && rt.desc.localAppearance.sourceGfx;
    var units = gfxSrc != null ? WB_LOCAL_IDLE_UNITS[gfxSrc] : null;
    if (units && units.length === nid) {
      // Pipi idleFrame/clipAt：各幀 duration(×40ms) 的 clip；seed 只平移相位。
      var totalMs = 0, ui;
      for (ui = 0; ui < units.length; ui++) totalMs += units[ui] * 40;
      ms = totalMs;
      var atMs = (((now + seed) % ms) + ms) % ms, acc = 0;
      idx = units.length - 1;
      for (ui = 0; ui < units.length; ui++) { acc += units[ui] * 40; if (atMs < acc) { idx = ui; break; } }
    } else {
      // 原版 Classic NPC（無 motion-v2 clip 時長資料）：沿用固定 idle 7fps 均分。
      ms = nid / (WB_ANIM_FPS.idle || 7) * 1000;
      idx = Math.floor((((now + seed) % ms + ms) % ms) / ms * nid);
    }
    rt.action = 'idle'; rt.running = true; rt.loop = true; rt.holdLast = false;
    rt.frames = idf.body; rt.sframes = idf.shadow || null;
    applySprite(rt, 'idle', idf.body, idf.shadow, idx);
  }
  // 舊 60ms setInterval 已由 rAF 主迴圈取代；保留函式名（initRt 呼叫）以確保迴圈起動。
  // ── Class walk frame displacement compensation (bug-5) ───────────────────
  // assets/classanim/<avatar>/<wpn>_walk_0..3.png bake the walk stride into the canvas:
  // the body centroid advances ~1/4 tile per frame (~3/4 tile across the 4 frames; measured
  // across all 16 class avatars × 8 dirs). The sampler ALSO advances the token by q=k/n per
  // sub-step, so the visible body moved ~1/2 tile per sub-step and snapped back ~1/2 tile
  // (~25-31px) whenever frame 3 reset to frame 0 at a tile boundary — the reported "backstep".
  // Fix: measure each walk frame's alpha centroid once (same-origin canvas) and counter-
  // translate body/shadow by -(centroid(k)-centroid(0))×displayScale so the visible body
  // follows the sampler anchor smoothly (1 tile / 560ms, matching Whale's step cadence).
  var WB_FRAME_METRIC = {}; // url -> {cx,cy,w,h} | 'pending' | null
  function frameMetricOf(url) {
    if (!url) return null;
    var m = WB_FRAME_METRIC[url];
    if (m === undefined) {
      WB_FRAME_METRIC[url] = 'pending';
      var im = new Image();
      im.onload = function () {
        try {
          var w = im.naturalWidth, h = im.naturalHeight;
          if (!w || !h) { WB_FRAME_METRIC[url] = null; return; }
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0);
          var d = g.getImageData(0, 0, w, h).data;
          var sx = 0, sy = 0, n = 0;
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              if (d[(y * w + x) * 4 + 3] > 8) { sx += x; sy += y; n++; }
            }
          }
          WB_FRAME_METRIC[url] = n ? { cx: sx / n, cy: sy / n, w: w, h: h } : null;
        } catch (e) { WB_FRAME_METRIC[url] = null; }
      };
      im.onerror = function () { WB_FRAME_METRIC[url] = null; };
      im.src = url;
      return null;
    }
    return (m && typeof m === 'object') ? m : null;
  }
  function setSpriteComp(el, dx, dy) {
    if (!el) return;
    var tf = '';
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) tf = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
    if (el._wbComp !== tf) { el._wbComp = tf; el.style.transform = tf; }
  }
  function applyClassWalkComp(rt, wf, idx) {
    if (!rt || !rt.desc || rt.desc.type !== 'class') return;
    var bodyUrls = wf && wf.body, shUrls = wf && wf.shadow;
    if (!bodyUrls || !bodyUrls.length) return;
    var ref = frameMetricOf(bodyUrls[0]), cur = frameMetricOf(bodyUrls[idx]);
    // Scale from the pre-measured frame height (not img.naturalHeight): right after src is
    // swapped Chrome may briefly report naturalHeight 0 until the frame decodes, which made
    // the compensation drop to 0 for one rAF on every frame change (visible snap-back).
    var brh = rt.body ? rt.body.getBoundingClientRect().height : 0;
    var hs = (ref && cur && cur.h && brh) ? brh / cur.h : 0;
    if (ref && cur && hs) setSpriteComp(rt.body, -(cur.cx - ref.cx) * hs, -(cur.cy - ref.cy) * hs);
    else setSpriteComp(rt.body, 0, 0);
    if (rt.shadow) {
      var sref = shUrls && shUrls[0] ? frameMetricOf(shUrls[0]) : null;
      var scur = shUrls && shUrls[idx] ? frameMetricOf(shUrls[idx]) : null;
      var srh = rt.shadow.getBoundingClientRect().height;
      var ss = (sref && scur && scur.h && srh) ? srh / scur.h : hs;
      if (sref && scur && ss) setSpriteComp(rt.shadow, -(scur.cx - sref.cx) * ss, -(scur.cy - sref.cy) * ss);
      else setSpriteComp(rt.shadow, 0, 0);
    }
  }
  function clearClassWalkComp(rt) {
    if (!rt) return;
    if (rt.body) setSpriteComp(rt.body, 0, 0);
    if (rt.shadow) setSpriteComp(rt.shadow, 0, 0);
  }
  function ensureAnimTimer() { ensureMotionLoop(); }
  function ensureMotionLoop() {
    if (WB_MOTION_RAF) return;
    if (typeof requestAnimationFrame !== 'function') return;
    WB_MOTION_RAF = requestAnimationFrame(frameTick);
  }
  function stopMotionLoop() {
    if (WB_MOTION_RAF && typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(WB_MOTION_RAF); } catch (e) {} }
    WB_MOTION_RAF = 0;
  }
  function frameTick() {
    WB_MOTION_RAF = 0;
    if (!WB.inWorld) return;
    try {
      stepMotion();
      updateScenePan(true);
      paintTokens();
      if (window.WB_PIPI_TERRAIN && typeof window.WB_PIPI_TERRAIN.front === 'function') {
        try { window.WB_PIPI_TERRAIN.front(WB, num(WB.mapId)); } catch (e) {}
      }
      var t = nowMs();
      if (t - WB_MINIMAP_AT >= 150) { WB_MINIMAP_AT = t; renderMinimap(); }
      checkMoveFinish();
    } catch (e) {}
    if (WB.inWorld) WB_MOTION_RAF = requestAnimationFrame(frameTick);
  }
  function stepMotion() {
    var s = selfSample();
    WB_VIEW.selfX = s.lx; WB_VIEW.selfY = s.ly;
    WB_VIEW.drawX = s.x; WB_VIEW.drawY = s.y;
    WB_VIEW.heading = s.heading; WB_VIEW.facing = s.heading;
    WB_VIEW.moving = s.walking;
    WB_VIEW.mapKey = String(WB.mapId) + '|' + ((WB.iso && WB.iso.mapId != null) ? WB.iso.mapId : '');
    var cam = followCamera({ x: s.x, y: s.y, lx: s.lx, ly: s.ly, snap: s.snap, dur: s.dur || WB_SELF_STEP_MS, moving: true });
    WB_VIEW.camX = cam.x; WB_VIEW.camY = cam.y;
    WB_VIEW.ready = true;
  }
  function paintTokens() {
    var host = $('wb-tokens');
    if (!host) return;
    var now = nowMs();
    var m = WB.metrics || {};
    var selfEl = host.querySelector('.wb-tok.wb-self');
    var ss = null;
    if (selfEl && WB_RT['__self__']) {
      ss = selfSample();
      ss = Object.assign({}, ss, { movingFlag: false });
      setTokenPos(selfEl, 'self', WB.self, ss, null, now);
      paintTokenAnim('__self__', WB_RT['__self__'], now);
    }
    Object.keys(WB_RT).forEach(function (k) {
      if (k === '__self__') return;
      var rt = WB_RT[k];
      if (!rt || !rt.el) return;
      var e = WB.entities[k];
      if (!e) return;
      var s = entitySample(e);
      setTokenPos(rt.el, k, e, s, ss, now);
      paintTokenAnim(k, rt, now);
    });
  }
  function tokenDepth(k, e, s, ss) {
    if (k === 'self' || String(e.id) === String(WB.self.id)) return 4000;
    if (WB.iso) {
      var d = (s.y - s.x) - (ss ? (ss.y - ss.x) : 0);
      return 4000 + (e.kind === 'item' ? 5000 : Math.round(d * (WB.iso.ts || 44) / 2));
    }
    var baseY = ss ? ss.y : num(WB.self.y);
    return 4000 + (e.kind === 'item' ? 5000 : Math.round((s.y - baseY) * 10));
  }
  function setTokenPos(el, key, e, s, ss, now) {
    var p = posOf(e);
    // Pipi place() 以角色座標變數移動、座標取 1/4px；這裡用同一原則把座標改走 transform（合成器位移，
    // 不再每幀寫 left/top 觸發 layout/paint），小數保留 0.01px 與地形 subPixelTerrain 的連續鏡頭同步。
    var tf = 'translate3d(' + p.x.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px,0) translate(-50%,-100%)';
    if (el._wbTf !== tf) { el._wbTf = tf; el.style.transform = tf; }
    var z = String(tokenDepth(key, e, s, ss));
    if (el._wbZ !== z) { el._wbZ = z; el.style.zIndex = z; }
  }
  // 預測步佇列（自己）：點擊即依已驗證路徑把整段排進 sampler；權威 selfMove/RPC 回來只更新
  // WB.self 與 ack 計數，畫面佇列不被打斷；拒絕/傳送或路徑分叉才清佇列並貼回權威。
  function selfActorBusy() {
    var a = WB_ACTORS['__self__'];
    return !!(a && (a.cur || a.queue.length));
  }
  function syncSelfAuthority(x, y, heading, mode) {
    if (x != null) WB.self.x = x;
    if (y != null) WB.self.y = y;
    if (heading != null) WB.self.heading = heading;
    var a = WB_ACTORS['__self__'];
    if (!a) { WB_ACTORS['__self__'] = newActor('__self__', WB.self.x, WB.self.y, WB.self.heading); return; }
    if (mode === 'step') {
      if (!selfActorBusy()) feedStepFrom('__self__', WB.self.x, WB.self.y, WB.self.heading, WB_SELF_STEP_MS);
      else a.facing = num(WB.self.heading);
    } else if (mode === 'snap') {
      placeActor(a, WB.self.x, WB.self.y, WB.self.heading);
    }
  }
  function cancelSelfPrediction() {
    if (WB_PREDICTION && WB_PREDICTION.timer) { try { clearTimeout(WB_PREDICTION.timer); } catch (e) {} WB_PREDICTION.timer = 0; }
    var a = WB_ACTORS['__self__'];
    if (a) { a.cur = null; a.queue.length = 0; }
    WB_PREDICTION = null;
    WB.moving = false;
    if (a) placeActor(a, WB.self.x, WB.self.y, WB.self.heading);
    else WB_ACTORS['__self__'] = newActor('__self__', WB.self.x, WB.self.y, WB.self.heading);
  }
  function finishSelfMove(finalChar, message) {
    if (finalChar) {
      if (finalChar.x != null) WB.self.x = num(finalChar.x);
      if (finalChar.y != null) WB.self.y = num(finalChar.y);
      if (finalChar.heading != null) WB.self.heading = num(finalChar.heading);
    }
    var a = WB_ACTORS['__self__'];
    if (a) {
      if (a.cur || a.queue.length) {
        // 權威終點與預測終點不同：≤1 格用一步（不是走路，是 120ms 校正）過去，>1 格直接放置。
        var rest = a.queue.length ? a.queue[a.queue.length - 1] : a.cur;
        var gx = num(WB.self.x) - rest.x, gy = num(WB.self.y) - rest.y;
        if (Math.max(Math.abs(gx), Math.abs(gy)) > 0.01) {
          if (Math.max(Math.abs(gx), Math.abs(gy)) <= 1.01) {
            feedStepFrom('__self__', WB.self.x, WB.self.y, WB.self.heading, 140);
          } else {
            placeActor(a, WB.self.x, WB.self.y, WB.self.heading);
            WB_CAM_FOLLOW.ox = 0; WB_CAM_FOLLOW.oy = 0;
          }
        }
      } else {
        var dx = Math.abs(a.restX - num(WB.self.x)), dy = Math.abs(a.restY - num(WB.self.y));
        if (Math.max(dx, dy) > 0.01) {
          if (Math.max(dx, dy) <= 1.01) feedStepFrom('__self__', WB.self.x, WB.self.y, WB.self.heading, 140);
          else placeActor(a, WB.self.x, WB.self.y, WB.self.heading);
        } else if (WB.self.heading != null) {
          a.facing = num(WB.self.heading);
        }
      }
    }
    if (WB_PREDICTION && WB_PREDICTION.timer) { try { clearTimeout(WB_PREDICTION.timer); } catch (e) {} WB_PREDICTION.timer = 0; }
    WB.moving = false;
    WB_PREDICTION = null;
    updateScenePan();
    renderHud();
    renderWorld();
    if (window.WB_PIPI_TERRAIN && window.WB_PIPI_TERRAIN.front) { try { window.WB_PIPI_TERRAIN.front(WB, num(WB.mapId)); } catch (e) {} }
    if (message) logSysSafe(message);
  }
  function checkMoveFinish() {
    var p = WB_PREDICTION;
    if (!p || !p.pendingFinish) return;
    if (selfActorBusy()) return;
    var pf = p.pendingFinish;
    p.pendingFinish = null;
    WB_PREDICTION = p; // finishSelfMove 會清
    finishSelfMove(pf.character, pf.message);
  }
  function playAction(id, action, opts) {
    var key = rtKey(id);
    if (!WB_RT[key]) {
      // token may be created on a later render (renderWorld runs before events)
      return false;
    }
    return startAnim(key, action, opts || {});
  }
  // 轉向只更新朝向：待機/走路幀由絕對時間 + seed 與 step sub 決定，不重置相位、不彈回第 0 幀。
  function refreshSelfFacing() {
    if (WB.self.heading != null) setActorFacing('__self__', WB.self.heading);
  }
  function stopSelfWalk(face) {
    var a = WB_ACTORS['__self__'];
    if (!a) return;
    if (face) { placeActor(a, WB.self.x, WB.self.y, WB.self.heading); }
  }
  function trimSelfWalk(ms) { /* rAF sampler 自動收尾；保留相容 */ }
  // [lineC] remote players keep their own facing state; a heading change only updates the facing.
  function refreshRemoteFacing(id) {
    if (id == null || String(id) === String(WB.self.id)) return;
    var ent = WB.entities[String(id)];
    if (ent && ent.heading != null) setActorFacing(String(id), ent.heading);
  }
  function refreshMobFacing(id) {
    var ent = WB.entities[String(id)];
    if (ent && ent.heading != null) setActorFacing(String(id), ent.heading);
  }
  function applyScene() {
    var img = $('wb-scene-img'), miss = $('wb-scene-missing'), gap = $('wb-scene-gap');
    var mapId = num(WB.mapId);
    var sc = WB_SCENES[mapId];
    WB.scene = { mapId: mapId, key: sc ? sc.key : null, name: sc ? sc.name : null, bg: sc ? sc.bg : null,
      art: sc && sc.art ? sc.art : null, clamp: sc ? (sc.cameraClamp || 'art_rect') : null, loaded: false };
    // 皮皮公開原生地形：呈現交給 js/47 的 canvas 地形層，不用單張 jpg。
    if (window.WB_PIPI_TERRAIN) {
      if (sc && sc.terrain && window.WB_PIPI_TERRAIN.handles(mapId)) {
        if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
        if (img && img.parentElement) { img.parentElement.style.backgroundImage = 'none'; img.parentElement._wbBg = ''; }
        WB.scene.terrain = sc.terrain;
        WB.scene.loaded = true;
        updateScenePan();
        return;
      }
      window.WB_PIPI_TERRAIN.release();
    }
    if (!img) return;
    if (!sc) {
      img.style.display = 'none';
      img.removeAttribute('src');
      if (img.parentElement) { img.parentElement.style.backgroundImage = 'none'; img.parentElement._wbBg = ''; }
      if (gap) { gap.style.display = 'none'; gap.textContent = ''; }
      if (miss) { miss.style.display = 'block'; miss.textContent = '此區域尚未提供地圖。'; }
      return;
    }
    if (miss) miss.style.display = 'none';
    img.style.display = 'block';
    if (img.getAttribute('src') !== sc.bg) {
      img.onload = function () {
        if (WB.scene && WB.scene.bg === sc.bg) {
          WB.scene.loaded = true;
          WB.scene.natural = { w: img.naturalWidth, h: img.naturalHeight };
          updateScenePan();
        }
      };
      img.onerror = function () { if (WB.scene) { WB.scene.loaded = false; WB.scene.error = 'scene_bg_load_failed'; } };
      try { img.fetchPriority = 'high'; } catch (e) {}
      img.src = sc.bg;
    } else if (img.complete && img.naturalWidth > 0) {
      WB.scene.loaded = true;
      WB.scene.natural = { w: img.naturalWidth, h: img.naturalHeight };
    }
    updateScenePan();
  }
  function sceneRectFor(a) {
    // 場景圖比例：有帶 art 的綁定（fallback 試點）用它自己的 pxPerTile/anchorPx，否則用 2005 基準。
    var art = (WB.scene && WB.scene.art) || WB_SCENE_ART;
    var nat = (WB.scene && WB.scene.natural) || { w: 1920, h: 1080 };
    return {
      x0: a.x - num(art.anchorPx.x) / num(art.pxPerTile),
      y0: a.y - num(art.anchorPx.y) / num(art.pxPerTile),
      w: nat.w / num(art.pxPerTile),
      h: nat.h / num(art.pxPerTile)
    };
  }
  function updateScenePan(skipMinimap) {
    var img = $('wb-scene-img');
    if (!img || !img.parentElement) return;
    if (!WB.self || (WB.self.x == null && WB.self.y == null)) return;
    var m = WB.metrics || {};
    var ts = m.ts || 44;
    // 皮皮公開原生地形：鏡頭/夾緊/等距投影/繪製全交給 js/47。
    // 下面的 Classic 場景圖（art_rect/map_bounds）計算在這些圖上不適用。
    var tsc = WB_SCENES[num(WB.mapId)];
    if (tsc && tsc.terrain && window.WB_PIPI_TERRAIN && window.WB_PIPI_TERRAIN.handles(num(WB.mapId))) {
      if (window.WB_PIPI_TERRAIN.pan(WB, num(WB.mapId))) { if (!skipMinimap) renderMinimap(); return; }
    }
    if (WB.iso && window.WB_PIPI_TERRAIN) window.WB_PIPI_TERRAIN.release();
    if (!WB._sceneAnchor || WB._sceneAnchor.mapId !== num(WB.mapId)) {
      var scDef = WB_SCENES[num(WB.mapId)];
      var fixAnchor = scDef && scDef.anchor;
      WB._sceneAnchor = { mapId: num(WB.mapId),
        x: fixAnchor ? num(fixAnchor.x) : num(WB.self.x),
        y: fixAnchor ? num(fixAnchor.y) : num(WB.self.y) };
    }
    var a = WB._sceneAnchor;
    var sr = sceneRectFor(a);
    WB.sceneRect = sr;
    var W = m.w || img.parentElement.clientWidth || window.innerWidth;
    var H = m.h || img.parentElement.clientHeight || window.innerHeight;
    var cx = m.cx != null ? m.cx : W / 2;
    var cy = m.cy != null ? m.cy : H / 2;
    // 只有一張真實場景圖（16:9），不重複、不平鋪：鏡頭邊界夾在這張圖的世界格範圍內，
    // 視口永遠落在同一張圖裡；視口比圖大時把整張圖等比例放大到至少覆蓋視口（絕不獨立拉伸 x/y）。
    // 圖面外沒有可證地形素材，保留為已知缺口；碰撞/伺服器座標仍完全由 Whale 權威決定。
    var tileW = sr.w * ts, tileH = sr.h * ts;
    var cover = Math.max(1, W / Math.max(1, tileW), H / Math.max(1, tileH));
    var drawW = tileW * cover, drawH = tileH * cover;
    var iw = sr.w * cover, ih = sr.h * cover;
    var sx0 = sr.x0 - (iw - sr.w) / 2;
    var sy0 = sr.y0 - (ih - sr.h) / 2;
    var minX = sx0 + cx / ts, maxX = (sx0 + iw) - (W - cx) / ts;
    var minY = sy0 + cy / ts, maxY = (sy0 + ih) - (H - cy) / ts;
    // 版本化映射的 cameraClamp：fallback 試點只覆蓋部分地圖，鏡頭夾在 Whale 權威 bounds
    // （map_bounds）而不是那張圖，否則玩家一走就出不了圖面；2005 基準維持原本的 art_rect。
    var scNow = WB_SCENES[num(WB.mapId)];
    var cb = (scNow && scNow.cameraClamp === 'map_bounds' && scNow.bounds) ? scNow.bounds : null;
    if (cb) {
      minX = num(cb.x0) + cx / ts; maxX = num(cb.x1) + 1 - (W - cx) / ts;
      minY = num(cb.y0) + cy / ts; maxY = num(cb.y1) + 1 - (H - cy) / ts;
    }
    // 鏡頭目標用連續邏輯位（WB_VIEW.camX/camY：自己 lx/ly 經 Pipi followCamera 衰減）；
    // 未被地形接管的地圖（2005 / fallback）也能逐幀平滑平移，不再逐格跳。
    var camTx = WB_VIEW.ready ? WB_VIEW.camX : num(WB.self.x);
    var camTy = WB_VIEW.ready ? WB_VIEW.camY : num(WB.self.y);
    var camX, camY;
    if (minX > maxX) camX = cb ? (num(cb.x0) + num(cb.x1) + 1) / 2 : sx0 + iw / 2; else camX = Math.max(minX, Math.min(maxX, camTx));
    if (minY > maxY) camY = cb ? (num(cb.y0) + num(cb.y1) + 1) / 2 : sy0 + ih / 2; else camY = Math.max(minY, Math.min(maxY, camTy));
    WB.cam = { x: camX, y: camY, ts: ts };
    WB.cameraClamp = { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
    WB.sceneImage = { x0: sx0, x1: sx0 + iw, y0: sy0, y1: sy0 + ih, w: iw, h: ih, cssW: drawW, cssH: drawH, cover: cover, copies: 1 };
    var sceneEl = img.parentElement;
    if (sceneEl) {
      sceneEl.style.backgroundImage = 'none';
      sceneEl.style.backgroundRepeat = 'no-repeat';
      sceneEl.style.backgroundSize = 'auto';
      sceneEl.style.backgroundPosition = '0 0';
      if (sceneEl._wbBg) sceneEl._wbBg = '';
    }
    var imgLeft = cx + (sx0 - camX) * ts;
    var imgTop = cy + (sy0 - camY) * ts;
    img.style.width = drawW.toFixed(2) + 'px';
    img.style.height = drawH.toFixed(2) + 'px';
    img.style.transform = 'translate(' + imgLeft.toFixed(2) + 'px,' + imgTop.toFixed(2) + 'px)';
    // 走出場景圖覆蓋範圍就明說沒圖（僅 fallback 試點地圖；2005 行為不變）。
    var gapEl = $('wb-scene-gap');
    if (gapEl) {
      if (cb) {
        var outside = !(num(WB.self.x) >= sr.x0 && num(WB.self.x) <= sr.x0 + sr.w - 1 &&
                        num(WB.self.y) >= sr.y0 && num(WB.self.y) <= sr.y0 + sr.h - 1);
        gapEl.style.display = outside ? 'block' : 'none';
        gapEl.textContent = outside ? '此處沒有場景圖（本圖僅部分覆蓋，約 ' + (scNow.coverage ? scNow.coverage.percent : 0) + '%）。' : '';
      } else {
        gapEl.style.display = 'none';
        gapEl.textContent = '';
      }
    }
    if (!skipMinimap) renderMinimap();
  }

  // ── Whale walkability mirror (same data/semantics as L1JGO-Whale) ────────
  // 客戶端不自行發明碰撞或拒絕合法移動：只用 Whale 自己的 map/2005.txt 通力位元
  // （由 tools 生成 js/43-wb-map2005.js，sha256 寫在檔頭）做點擊目標/路徑預檢；
  // 真正每一步仍由 whale-bridge moveTo 送 C_MOVE 並以 Whale S_OwnCharPack 為權威，
  // 若 Whale 拒絕（例如動態佔位）只採用 Whale 回報的位置。
  var WB_WALK_DX = [0, 1, 1, 1, 0, -1, -1, -1];
  var WB_WALK_DY = [-1, -1, 0, 1, 1, 1, 0, -1];
  var WB_WALK_CACHE = {};
  function getWalkMap(mapId) {
    var id = String(num(mapId));
    if (WB_WALK_CACHE.hasOwnProperty(id)) return WB_WALK_CACHE[id];
    var def = (window.WB_MAP_TILES && window.WB_MAP_TILES[id]) || null;
    if (!def || !def.bits) { WB_WALK_CACHE[id] = null; return null; }
    var bin = atob(def.bits);
    var tiles = new Uint8Array(bin.length * 4);
    for (var i = 0; i < bin.length; i++) {
      var b = bin.charCodeAt(i);
      tiles[i * 4] = b & 3;
      tiles[i * 4 + 1] = (b >> 2) & 3;
      tiles[i * 4 + 2] = (b >> 4) & 3;
      tiles[i * 4 + 3] = (b >> 6) & 3;
    }
    // 可通行位元的實際包圍框（地圖邊界的鏡頭夾緊邊界，遊戲中走得到）。
    var minX = def.w, maxX = -1, minY = def.h, maxY = -1;
    for (var lx = 0; lx < def.w; lx++) {
      for (var ly = 0; ly < def.h; ly++) {
        if (tiles[lx * def.h + ly]) {
          if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
          if (ly < minY) minY = ly; if (ly > maxY) maxY = ly;
        }
      }
    }
    var bbox = { xMin: def.bounds.x0 + minX, xMax: def.bounds.x0 + maxX, yMin: def.bounds.y0 + minY, yMax: def.bounds.y0 + maxY };
    WB_WALK_CACHE[id] = { bounds: def.bounds, bbox: bbox, w: def.w, h: def.h, tiles: tiles, source: def.source, sha256: def.sha256 };
    return WB_WALK_CACHE[id];
  }
  function walkFlags(wm, x, y) {
    var lx = x - wm.bounds.x0, ly = y - wm.bounds.y0;
    if (lx < 0 || lx >= wm.w || ly < 0 || ly >= wm.h) return 0;
    return wm.tiles[lx * wm.h + ly] || 0;
  }
  // Pipi 原生地形邊界（js/47 提供；地形未就緒或超出 Pipi block 回 null → 沿用 Whale 位元）。
  // 客戶端點擊/路徑預檢同時遵守 Pipi 原版可走性；伺服器 Whale 仍是最終權威。
  function pipiPointAllows(x, y) {
    var T = window.WB_PIPI_TERRAIN;
    if (!T || typeof T.walkable !== 'function') return true;
    return T.walkable(WB.mapId, x, y) !== false;
  }
  function pipiStepAllows(x, y, nx, ny) {
    var T = window.WB_PIPI_TERRAIN;
    if (!T || typeof T.canStep !== 'function') return true;
    return T.canStep(WB.mapId, x, y, nx, ny) !== false;
  }
  function walkIsPassable(wm, x, y, heading) {
    if (heading < 0 || heading > 7) return false;
    var tile1 = walkFlags(wm, x, y);
    var nx = x + WB_WALK_DX[heading], ny = y + WB_WALK_DY[heading];
    var tile2 = walkFlags(wm, nx, ny);
    if ((tile2 & 3) === 0) return false;
    var ok = false;
    switch (heading) {
      case 0: ok = (tile1 & 2) !== 0; break;
      case 1: ok = ((walkFlags(wm, x, y - 1) & 1) !== 0) || ((walkFlags(wm, x + 1, y) & 2) !== 0); break;
      case 2: ok = (tile1 & 1) !== 0; break;
      case 3: ok = (walkFlags(wm, x, y + 1) & 1) !== 0; break;
      case 4: ok = (tile2 & 2) !== 0; break;
      case 5: ok = ((tile2 & 1) !== 0) || ((tile2 & 2) !== 0); break;
      case 6: ok = (tile2 & 1) !== 0; break;
      case 7: ok = (walkFlags(wm, x - 1, y) & 2) !== 0; break;
    }
    if (!ok) return false;
    return pipiStepAllows(x, y, nx, ny);
  }
  function walkIsPassablePoint(wm, x, y) {
    if (!pipiPointAllows(x, y)) return false;
    return walkIsPassable(wm, x, y - 1, 4) || walkIsPassable(wm, x + 1, y, 6) ||
           walkIsPassable(wm, x, y + 1, 0) || walkIsPassable(wm, x - 1, y, 2);
  }
  function walkDirBetween(ax, ay, bx, by) {
    var dx = bx > ax ? 1 : (bx < ax ? -1 : 0);
    var dy = by > ay ? 1 : (by < ay ? -1 : 0);
    for (var h = 0; h < 8; h++) { if (WB_WALK_DX[h] === dx && WB_WALK_DY[h] === dy) return h; }
    return -1;
  }
  // A* on Whale's own passability; returns compressed waypoints [{x,y}] or null.
  function findWalkPath(wm, sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return [];
    if (!walkIsPassablePoint(wm, tx, ty)) return null;
    var W = wm.w, minX = wm.bounds.x0, minY = wm.bounds.y0;
    function key(x, y) { return (x - minX) * wm.h + (y - minY); }
    var startK = key(sx, sy), endK = key(tx, ty);
    if (startK < 0 || endK < 0 || startK >= W * wm.h || endK >= W * wm.h) return null;
    var gScore = {}, came = {}, closed = {};
    var heap = [];
    function hcost(x, y) {
      var dx = Math.abs(x - tx), dy = Math.abs(y - ty);
      return 10 * (dx + dy) - 6 * Math.min(dx, dy);
    }
    function push(node) {
      heap.push(node);
      var i = heap.length - 1;
      while (i > 0) {
        var p = (i - 1) >> 1;
        if (heap[p].f <= heap[i].f) break;
        var tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p;
      }
    }
    function pop() {
      var top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        var i = 0;
        for (;;) {
          var l = i * 2 + 1, r = l + 1, m = i;
          if (l < heap.length && heap[l].f < heap[m].f) m = l;
          if (r < heap.length && heap[r].f < heap[m].f) m = r;
          if (m === i) break;
          var tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp; i = m;
        }
      }
      return top;
    }
    gScore[startK] = 0;
    push({ x: sx, y: sy, k: startK, f: hcost(sx, sy) });
    var expanded = 0;
    while (heap.length && expanded < 12000) {
      var cur = pop();
      if (closed[cur.k]) continue;
      closed[cur.k] = 1;
      expanded++;
      if (cur.k === endK) break;
      for (var h = 0; h < 8; h++) {
        if (!walkIsPassable(wm, cur.x, cur.y, h)) continue;
        var nx = cur.x + WB_WALK_DX[h], ny = cur.y + WB_WALK_DY[h];
        var nk = key(nx, ny);
        if (closed[nk]) continue;
        var step = (h === 1 || h === 3 || h === 5 || h === 7) ? 14 : 10;
        var ng = gScore[cur.k] + step;
        if (gScore[nk] !== undefined && gScore[nk] <= ng) continue;
        gScore[nk] = ng;
        came[nk] = cur.k;
        push({ x: nx, y: ny, k: nk, f: ng + hcost(nx, ny) });
      }
    }
    if (gScore[endK] === undefined) return null;
    var tiles = [], k = endK;
    while (k !== startK) {
      tiles.push({ x: minX + Math.floor(k / wm.h), y: minY + (k % wm.h) });
      k = came[k];
      if (k === undefined) return null;
    }
    tiles.reverse();
    // 壓成直線段（同方向直到轉向）；每段最多 60 步，避免超過 bridge maxSteps。
    var pts = [{ x: sx, y: sy }].concat(tiles);
    var way = [], segStart = 0;
    for (var i = 1; i < pts.length; i++) {
      var dir = walkDirBetween(pts[segStart].x, pts[segStart].y, pts[i].x, pts[i].y);
      var nextDir = (i + 1 < pts.length) ? walkDirBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) : -1;
      var segLen = Math.max(Math.abs(pts[i].x - pts[segStart].x), Math.abs(pts[i].y - pts[segStart].y));
      if (i === pts.length - 1 || nextDir !== dir || segLen >= 60) {
        way.push(pts[i]); segStart = i;
      }
    }
    return way;
  }
  function spawnSkillFx(skillName, casterId, targetId) {
    var host = $('wb-tokens');
    if (!host || !skillName) return;
    var cfg = (typeof SPELL_FX !== 'undefined' && SPELL_FX[skillName]) || null;
    if (!cfg || !cfg.dir || !cfg.n) return;
    var base = 'assets/fx/' + encodeURIComponent(cfg.dir) + '/';
    var urls = [];
    if (cfg.dirPrefix && cfg.dirs) {
      var cp = tokenPos(casterId), tp0 = tokenPos(targetId);
      var ang = Math.atan2(tp0.y - cp.y, tp0.x - cp.x);
      var oct = Math.round(ang / (Math.PI / 2));
      var di = ((oct % cfg.dirs) + cfg.dirs) % cfg.dirs;
      for (var i = 0; i < cfg.n; i++) urls.push(base + cfg.dirPrefix + di + '_' + i + '.png');
    } else if (cfg.prefix) {
      for (var j = 0; j < cfg.n; j++) urls.push(base + cfg.prefix + '_' + j + '.png');
    } else {
      for (var k = 0; k < cfg.n; k++) urls.push(base + k + '.png');
    }
    var p = tokenPos(targetId);
    var d = document.createElement('div');
    d.className = 'wb-skillfx';
    d.style.left = p.x + 'px';
    d.style.top = p.y + 'px';
    var img = document.createElement('img');
    img.alt = ''; img.draggable = false;
    d.appendChild(img);
    host.appendChild(d);
    var idx = 0;
    var fps = cfg.fps || 12;
    function step() {
      if (!d.parentNode) return;
      if (idx >= urls.length) { d.parentNode.removeChild(d); return; }
      img.src = urls[idx++];
      setTimeout(step, Math.round(1000 / fps));
    }
    step();
  }

  function renderMinimap() {
    var cv = $('wb-minimap-canvas');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    var cw = cv.width, ch = cv.height;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#18120c';
    ctx.fillRect(0, 0, cw, ch);
    var mt = $('wb-minimap-title'); if (mt) mt.textContent = sceneName(WB.mapId) || '小地圖';
    // 皮皮原生地形（等距）：沒有單張場景圖 → 小地圖改畫 Whale 通行位元（非皮皮地形圖）。
    var ssMM = selfSample();
    var px = ssMM.x, py = ssMM.y;
    var mapPt = null;
    if (WB.iso && window.WB_PIPI_TERRAIN) {
      mapPt = window.WB_PIPI_TERRAIN.minimap(WB, ctx, cw, ch, getWalkMap(WB.mapId));
    }
    if (!mapPt) {
    var img = $('wb-scene-img');
    var sr = WB.sceneRect || (WB._sceneAnchor ? sceneRectFor(WB._sceneAnchor) : null);
    if (!img || !img.complete || !img.naturalWidth || !sr) {
      ctx.fillStyle = '#cbb58c'; ctx.font = '18px sans-serif'; ctx.fillText('地圖載入中…', 18, ch / 2); return;
    }
    var iw = img.naturalWidth, ih = img.naturalHeight;
    var zoom = Math.max(1, Math.min(4, WB_MINIMAP_ZOOM || 1));
    var viewW = sr.w / zoom;
    var viewH = viewW * ch / cw;
    if (viewH > sr.h) { viewH = sr.h; viewW = viewH * cw / ch; }
    var vx0 = Math.max(sr.x0, Math.min(sr.x0 + sr.w - viewW, px - viewW / 2));
    var vy0 = Math.max(sr.y0, Math.min(sr.y0 + sr.h - viewH, py - viewH / 2));
    var sx0 = (vx0 - sr.x0) / sr.w * iw;
    var sy0 = (vy0 - sr.y0) / sr.h * ih;
    var sw = viewW / sr.w * iw, sh = viewH / sr.h * ih;
    try {
      ctx.drawImage(img, Math.max(0, sx0), Math.max(0, sy0), Math.min(iw - sx0, sw), Math.min(ih - sy0, sh), 0, 0, cw, ch);
    } catch (e) {}
    ctx.fillStyle = 'rgba(20,14,8,.14)'; ctx.fillRect(0, 0, cw, ch);
    mapPt = function (x, y) { return { x: (num(x) - vx0) / viewW * cw, y: (num(y) - vy0) / viewH * ch }; };
    }  // end non-iso minimap
    if (!mapPt) return;
    var hhMM = num(ssMM.heading);
    Object.keys(WB.entities).forEach(function (k) {
      if (WB_HIDDEN_MISSING[k]) return; // 缺素材不建立 token，也不畫在小地圖
      var e = WB.entities[k];
      if (!e || e.x == null || e.y == null || String(e.id) === String(WB.self.id)) return;
      var p = mapPt(e.x, e.y);
      if (p.x < 0 || p.y < 0 || p.x > cw || p.y > ch) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, e.kind === 'item' ? 3 : 4, 0, Math.PI * 2);
      ctx.fillStyle = e.kind === 'item' ? '#8ee08e' : (e.kind === 'player' ? '#7cc4ff' : (e.isMonster ? '#ff8a6a' : '#ffd76a'));
      ctx.fill();
    });
    var sp = mapPt(px, py);
    var hh = hhMM;
    var dx = WB_WALK_DX[hh] || 0, dy = WB_WALK_DY[hh] || -1;
    var ang = Math.atan2(dy, dx) + Math.PI / 2;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 10); ctx.lineTo(0, 6); ctx.lineTo(-8, 10); ctx.closePath();
    ctx.fillStyle = '#e63946'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }
  function setTextIf(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function renderWorld() {
    var host = $('wb-tokens');
    if (!host) return;
    // Self token (Classic class sprite; avatar from classType+sex, heading dir)
    var selfEl = host.querySelector('.wb-tok.wb-self');
    var sd = selfDesc();
    if (!selfEl) {
      selfEl = document.createElement('div');
      selfEl.className = 'wb-tok wb-self';
      selfEl.setAttribute('data-self', '1');
      host.appendChild(selfEl);
      initTokenInner(selfEl, sd);
      initRt('__self__', selfEl, sd, null);
    } else {
      var srt = WB_RT['__self__'];
      if (!srt || !srt.desc || srt.desc.type !== sd.type || srt.desc.avatar !== sd.avatar) {
        if (srt) delete WB_RT['__self__'];
        selfEl.innerHTML = '';
        selfEl._wbTf = null; selfEl._wbZ = null;
        initTokenInner(selfEl, sd);
        initRt('__self__', selfEl, sd, null);
      }
    }
    if (!WB_ACTORS['__self__']) WB_ACTORS['__self__'] = newActor('__self__', WB.self.x, WB.self.y, WB.self.heading);
    selfEl.setAttribute('data-asset', sd.type);
    if (sd.type === 'missing') { selfEl.setAttribute('data-missing', '1'); recordMissing({ kind: 'player', name: WB.self.name }, sd); }
    else selfEl.removeAttribute('data-missing');
    setTextIf(selfEl.querySelector('.wb-name'), WB.self.name || '你');
    // 副標只留等級；座標屬技術資訊，保留在 token 的 title
    setTextIf(selfEl.querySelector('.wb-sub'), 'Lv.' + (WB.self.level || 1));
    var stitle = '座標 (' + WB.self.x + ',' + WB.self.y + ') · mapId ' + WB.mapId;
    if (selfEl.title !== stitle) selfEl.title = stitle;
    // Entity tokens
    var seen = {};
    var hiddenNow = {};
    var hiddenCount = 0;
    Object.keys(WB.entities).forEach(function (k) {
      var e = WB.entities[k];
      if (!e) return;
      if (e.kind === 'player' && String(e.id) === String(WB.self.id)) return;
      if (e.kind === 'object') return;
      seen[k] = true;
      var desc = resolveAsset(e);
      // 缺素材（desc.type==='missing'）：完全不建立可見 token（不顯示圖/名稱/「缺素材」標籤，
      // 也不攔截點擊）；仍寫入 WB.missingAssets 供 QA/回報讀取，key 記到 WB.hiddenMissing 讓小地圖跳過。
      if (desc.type === 'missing') {
        recordMissing(e, desc);
        hiddenNow[k] = 1; hiddenCount++;
        var oldEl = host.querySelector('.wb-tok[data-entity-id="' + k + '"]');
        if (oldEl) {
          if (oldEl._wbLeave) { clearTimeout(oldEl._wbLeave); oldEl._wbLeave = 0; }
          dropToken(oldEl);
        }
        return;
      }
      var el = host.querySelector('.wb-tok[data-entity-id="' + k + '"]');
      var rt = WB_RT[k];
      if (!el) {
        el = document.createElement('div');
        el.setAttribute('data-entity-id', k);
        host.appendChild(el);
        initTokenInner(el, desc);
        initRt(k, el, desc, e);
        markTokenEnter(el);
      } else if (!rt || !rt.desc || rt.desc.type !== desc.type || rt.desc.name !== desc.name || rt.desc.gfx !== desc.gfx || rt.desc.key !== desc.key) {
        if (rt) delete WB_RT[k];
        el.innerHTML = '';
        el._wbTf = null; el._wbZ = null;
        initTokenInner(el, desc);
        initRt(k, el, desc, e);
      }
      if (!WB_ACTORS[k]) WB_ACTORS[k] = newActor(k, e.x, e.y, e.heading);
      var kind = e.kind || 'npc';
      var cls = 'wb-tok wb-' + (kind === 'npc' ? (e.isMonster ? 'mob' : 'npc') : kind);
      if (desc.type === 'class' && CLASS_BODY_METRICS[desc.avatar]) cls += ' wb-class-sized';
      var rtNow = WB_RT[k];
      if (e.status === 8 || e.dead) {
        if (rtNow && rtNow.action === 'death' && (rtNow.running || rtNow.fading)) cls += ' wb-dying';
        else cls += ' wb-dead';
      }
      if (WB.targetUid != null && String(WB.targetUid) === k) cls += ' wb-target';
      if (el._wbEnterUntil && el._wbEnterUntil > nowMs()) cls += ' wb-tok-enter';
      if (el._wbCls !== cls) { el.className = cls; el._wbCls = cls; }
      // The entity came back while its token was fading out (return-to-spawn): keep the same
      // token and fade it back in instead of recreating it.
      if (el._wbLeave) { clearTimeout(el._wbLeave); el._wbLeave = 0; markTokenEnter(el); el._wbCls = null; }
      if (kind === 'npc' && e.isMonster && rtNow) ensureMobNamePull(rtNow);
      if (el._wbAsset !== desc.type) { el.setAttribute('data-asset', desc.type); el._wbAsset = desc.type; }
      setTextIf(el.querySelector('.wb-name'), entityLabel(e));
      var sub = '';
      if (e.kind === 'npc' && e.isMonster) sub = 'Lv.' + (e.templateLevel || e.level || '?') + (e.status === 8 ? ' 死亡' : '');
      else if (e.kind === 'item') sub = '×' + num(e.count);
      else if (e.kind === 'player') sub = '玩家';
      var subEl = el.querySelector('.wb-sub');
      if (subEl) {
        setTextIf(subEl, sub);
        var sdsp = sub ? '' : 'none';
        if (subEl.style.display !== sdsp) subEl.style.display = sdsp;
      }
      var hp = el.querySelector('.wb-hp');
      if (hp) {
        if (e.kind === 'npc' && e.isMonster && e.hpRatio != null && e.status !== 8) {
          if (hp.style.display !== 'block') hp.style.display = 'block';
          var w = Math.max(0, Math.min(100, num(e.hpRatio))) + '%';
          if (hp._wbW !== w) { hp._wbW = w; hp.firstChild.style.width = w; }
        } else if (hp.style.display !== 'none') { hp.style.display = 'none'; }
      }
    });
    WB_HIDDEN_MISSING = hiddenNow;
    WB.hiddenMissing = { count: hiddenCount, ids: Object.keys(hiddenNow) };
    Array.prototype.slice.call(host.querySelectorAll('.wb-tok[data-entity-id]')).forEach(function (el) {
      var id = el.getAttribute('data-entity-id');
      if (!seen[id]) {
        var rt = WB_RT[id];
        if (rt && rt.action === 'death' && (rt.running || rt.fading)) return; // let death frames finish
        if (el._wbLeave) return;                                             // already fading out
        if (!WB.inWorld) { dropToken(el); return; }
        // Whale dropped the entity (V1: npcTeleportHome → removeEntity, then entity at the spawn
        // tile ~200 ms later). Fade the token out instead of deleting it so the respawn reads as
        // a transition rather than a flash; the timer drops it if the entity stays gone.
        el.classList.add('wb-tok-leave');
        el._wbLeave = setTimeout(function () { el._wbLeave = 0; dropToken(el); }, WB_TOK_LEAVE_MS);
        return;
      }
    });
    if (!WB_PORTRAIT_DRAWN) {
      var simgP = document.querySelector('.wb-tok.wb-self img.wb-body');
      if (simgP) {
        if (simgP.complete && simgP.naturalWidth) drawStatusPortraitSource(simgP);
        else if (!simgP._wbPortraitHooked) {
          simgP._wbPortraitHooked = true;
          simgP.addEventListener('load', function () { if (!WB_PORTRAIT_DRAWN) drawStatusPortraitSource(simgP); });
        }
      }
    }
    paintTokens();
    ensureMotionLoop();
    renderMinimap();
  }
  function tokenPos(id) {
    if (String(id) === String(WB.self.id)) return posOf(WB.self);
    var e = WB.entities[String(id)];
    if (e) return posOf(e);
    return posOf(WB.self);
  }
  function tokenEl(id) {
    if (String(id) === String(WB.self.id)) return $('wb-tokens') && $('wb-tokens').querySelector('.wb-tok.wb-self');
    var host = $('wb-tokens');
    return host && host.querySelector('.wb-tok[data-entity-id="' + id + '"]');
  }
  function pulse(id, cls, ms) {
    var el = tokenEl(id);
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(function () { try { el.classList.remove(cls); } catch (e) {} }, ms || 400);
  }
  function floatText(x, y, text, cls) {
    var host = $('wb-tokens');
    if (!host) return;
    var d = document.createElement('div');
    d.className = 'wb-float ' + (cls || '');
    d.textContent = text;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1000);
  }
  function ring(x, y) {
    var host = $('wb-tokens');
    if (!host) return;
    var d = document.createElement('div');
    d.className = 'wb-ring';
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 600);
  }
  function nameOf(id) {
    if (String(id) === String(WB.self.id)) return WB.self.name || '你';
    var e = WB.entities[String(id)];
    return e ? entityLabel(e) : '未知目標';
  }
  function isMonsterId(id) {
    if (String(id) === String(WB.self.id)) return false;
    var e = WB.entities[String(id)];
    return !!(e && e.kind === 'npc' && e.isMonster);
  }

  // ── HUD ─────────────────────────────────────────────────────────────────
  function adena() {
    var total = 0;
    Object.keys(WB.inventory).forEach(function (k) {
      var it = WB.inventory[k];
      if (!it) return;
      if (/金幣|adena/i.test(it.name || '')) total += num(it.count);
    });
    return total;
  }
  function setBar(fillId, textId, cur, max, unit) {
    var pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
    var f = $(fillId); if (f) f.style.width = pct + '%';
    setText(textId, cur + '/' + max + (unit || ''));
  }
  function buildClassicStatusDom() {
    var sp = $('status-panel'); if (!sp || $('wb-classic-status')) return;
    sp.innerHTML = '<div id="wb-classic-status">'
      + '<div id="wb-status-portrait-wrap"><canvas id="wb-status-portrait-canvas" width="180" height="240"></canvas><img id="wb-status-portrait" alt="" draggable="false" hidden></div>'
      + '<div id="wb-status-main">'
      +   '<div id="wb-status-top">'
      +     '<div class="wbs-ident"><div class="wbs-lvcls"><span class="wbs-lv">Lv.<span id="st-lv">1</span></span> <span id="st-classname">職業</span></div>'
      +       '<div class="wbs-name"><span id="st-class">—</span></div></div>'
      +     '<div class="wbs-gold"><img src="assets/icons/items/%E9%87%91%E5%B9%A3.png" alt="" draggable="false"><span id="st-gold">0</span></div>'
      +     '<span id="classic-badge" class="hidden"></span><span id="victory-badge" class="hidden"></span>'
      +   '</div>'
      +   '<div class="wbs-stats"><span class="wbs-stat"><span class="wbs-stat-label">AC</span><strong id="st-ac">10</strong></span>'
      +     '<span class="wbs-stat"><span class="wbs-stat-label">MR</span><strong id="st-mr">0</strong></span>'
      +     '<span id="wb-health"></span><span id="wb-food"></span><span id="wb-law"></span><span id="wb-weight"></span></div>'
      +   '<div class="status-vitals-row">'
      +     '<div class="bar-bg compact-vital-bar wbs-bar-hp" title="HP"><div id="bar-hp" class="bar-fill bg-red-600" style="width:100%"></div><div id="txt-hp" class="bar-text text-white">—</div></div>'
      +     '<div class="bar-bg compact-vital-bar wbs-bar-mp" title="MP"><div id="bar-mp" class="bar-fill bg-blue-600" style="width:100%"></div><div id="txt-mp" class="bar-text text-white">—</div></div>'
      +   '</div>'
      +   '<div class="bar-bg status-exp-bar wbs-bar-exp" title="EXP"><div id="bar-exp" class="bar-fill bg-yellow-500" style="width:0%"></div><div id="txt-exp" class="bar-text font-normal">EXP —</div></div>'
      + '</div></div>';
    sp.classList.add('wb-classic-status-panel');
    var pi = $('wb-status-portrait');
    if (pi) pi.addEventListener('error', function () { pi.style.visibility = 'hidden'; });
  }
  function syncStatusPortrait(s) {
    var sp = $('status-panel'); if (!sp) return;
    var ct = num(s.classType);
    var pair = CLASS_AVATAR[ct] || CLASS_AVATAR[1];
    var sex = 0;
    if (s.sex != null) sex = num(s.sex);
    else {
      for (var ci = 0; ci < (WB.characters || []).length; ci++) {
        var c = WB.characters[ci];
        if (c && c.name === s.name && c.sex != null) { sex = num(c.sex); break; }
      }
    }
    var avatar = pair[sex ? 1 : 0] || pair[0];
    var img = $('wb-status-portrait');
    if (img && avatar) {
      var wpn = CLASS_WPN[ct] || 'sword1';
      var animSrc = 'assets/classanim/' + encodeURIComponent(avatar + CLASS_DIR_SUFFIX[4]) + '/' + wpn + '_idle_0.png';
      var illSrc = 'assets/character/' + encodeURIComponent(avatar) + '.png';
      if (img.getAttribute('data-src') !== illSrc) {
        img.setAttribute('data-src', illSrc);
        paintStatusPortrait(illSrc, true, animSrc);
      }
    }
    sp.style.backgroundImage = 'none';
  }
  var WB_PORTRAIT_SEQ = 0;
  var WB_PORTRAIT_IMG = null;
  var WB_PORTRAIT_DRAWN = false;
  function drawStatusPortraitSource(im) {
    var cv = $('wb-status-portrait-canvas');
    if (!cv || !cv.getContext || !im || !im.naturalWidth) return false;
    try {
      var tmp = document.createElement('canvas');
      tmp.width = im.naturalWidth; tmp.height = im.naturalHeight;
      var tg = tmp.getContext('2d', { willReadFrequently: true });
      tg.drawImage(im, 0, 0);
      var d = tg.getImageData(0, 0, tmp.width, tmp.height).data;
      var x0 = tmp.width, y0 = tmp.height, x1 = -1, y1 = -1;
      for (var y = 0; y < tmp.height; y++) {
        for (var x = 0; x < tmp.width; x++) {
          if (d[(y * tmp.width + x) * 4 + 3] > 12) {
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < x0 || y1 < y0) return false;
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      var g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      var pad = 12;
      var scale = Math.min((cv.width - pad * 2) / bw, (cv.height - pad * 2) / bh);
      var dw = bw * scale, dh = bh * scale;
      var dx = (cv.width - dw) / 2, dy = cv.height - pad - dh;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, x0, y0, bw, bh, dx, dy, dw, dh);
      WB_PORTRAIT_DRAWN = true;
      return true;
    } catch (e) { return false; }
  }
  function drawStatusPortraitCover(im) {
    var cv = $('wb-status-portrait-canvas');
    if (!cv || !cv.getContext || !im || !im.naturalWidth) return false;
    try {
      var g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      var sw = im.naturalWidth, sh = im.naturalHeight;
      var targetRatio = cv.width / cv.height;
      var srcRatio = sw / sh;
      var cw = sw, ch = sh, sx = 0, sy = 0;
      if (srcRatio > targetRatio) {
        cw = sh * targetRatio;
        sx = (sw - cw) / 2;
      } else {
        ch = sw / targetRatio;
        sy = (sh - ch) * 0.25;
      }
      g.drawImage(im, sx, sy, cw, ch, 0, 0, cv.width, cv.height);
      WB_PORTRAIT_DRAWN = true;
      return true;
    } catch (e) { return false; }
  }
  function paintStatusPortrait(src, cover, fallbackSrc) {
    var cv = $('wb-status-portrait-canvas');
    if (!cv || !cv.getContext) return;
    var mySeq = ++WB_PORTRAIT_SEQ;
    // 先用世界已載入的主角 idle 幀頂著，公網慢載時頭像不空白。
    var simg = document.querySelector('.wb-tok.wb-self img.wb-body');
    if (!cover && simg && simg.complete && simg.naturalWidth) drawStatusPortraitSource(simg);
    // 保留 Image 參考並提高優先度：公網 RTT 較慢時若只存區域變數，未載完的 Image 可能被 GC。
    var im = new Image();
    WB_PORTRAIT_IMG = im;
    try { im.fetchPriority = 'high'; } catch (e) {}
    im.onload = function () {
      if (mySeq !== WB_PORTRAIT_SEQ) return;
      if (cover) {
        if (!drawStatusPortraitCover(im)) drawStatusPortraitSource(im);
      } else {
        drawStatusPortraitSource(im);
      }
    };
    im.onerror = function () {
      if (mySeq !== WB_PORTRAIT_SEQ) return;
      if (cover && fallbackSrc) paintStatusPortrait(fallbackSrc, false, null);
    };
    im.src = src;
  }
  function setupUnifiedLog() {
    var logPanel = $('combat-log-panel'), sysPanel = $('syslog-panel');
    if (!logPanel || !sysPanel) return;
    if (!logPanel._wbUnified) {
      logPanel._wbUnified = true;
      var cl = $('combat-log');
      var pins = $('sys-log-pins');
      if (pins && cl) logPanel.insertBefore(pins, cl);
      var wl = $('world-log'), wi = $('world-input-row'), wu = $('world-log-unlock');
      if (wl) { logPanel.appendChild(wl); wl.classList.add('hidden'); }
      if (wi) logPanel.appendChild(wi);
      if (wu) logPanel.appendChild(wu);
      sysPanel.style.display = 'none';
      sysPanel.setAttribute('aria-hidden', 'true');
      var bc = $('logtab-btn-combat'), bs = $('logtab-btn-sys');
      if (bc) bc.textContent = '戰鬥';
      if (bs) bs.innerHTML = '系統<span id="logtab-dot-sys" class="logtab-dot hidden"></span>';
      if (!$('logtab-btn-world')) {
        var bw = document.createElement('button');
        bw.id = 'logtab-btn-world'; bw.type = 'button'; bw.className = 'logtab-btn'; bw.textContent = '世界';
        bw.addEventListener('click', function () { switchLogTab('world'); });
        if (bs && bs.parentNode) bs.parentNode.insertBefore(bw, bs.nextSibling);
      }
      if (typeof initWorldLogLock === 'function') initWorldLogLock();
      if (typeof switchLogTab === 'function') switchLogTab('combat');
    }
    ensureMinimapPanel();
    setupRightPanelExtras();
  }
  function setupRightPanelExtras() {
    var cr = $('col-right'); if (!cr || $('wb-right-strip')) return;
    var strip = document.createElement('div');
    strip.id = 'wb-right-strip';
    strip.innerHTML = '<div class="wb-rs-status"><span class="wb-rs-dot"></span><span id="wb-right-hunt-text">停止中</span></div>'
      + '<button type="button" id="wb-right-autohunt">開始掛機</button>';
    var bar = cr.querySelector(':scope > .tab-bar');
    cr.insertBefore(strip, bar);
    var b = $('wb-right-autohunt');
    if (b) b.addEventListener('click', function () { toggleAutoHunt(); refreshAutoHuntUi(); });
  }
  function ensureMinimapPanel() {
    var logRow = $('log-row'); if (!logRow || $('wb-minimap-panel')) return;
    var d = document.createElement('div');
    d.id = 'wb-minimap-panel';
    d.className = 'panel';
    d.innerHTML = '<div id="wb-minimap-head"><span id="wb-minimap-title">小地圖</span><span class="wb-minimap-tools">'
      + '<button type="button" id="wb-minimap-out" aria-label="縮小地圖">−</button>'
      + '<button type="button" id="wb-minimap-in" aria-label="放大地圖">＋</button></span></div>'
      + '<div id="wb-minimap-stage"><canvas id="wb-minimap-canvas" width="360" height="280"></canvas></div>';
    logRow.appendChild(d);
    var zin = $('wb-minimap-in'), zout = $('wb-minimap-out');
    if (zin) zin.addEventListener('click', function () { WB_MINIMAP_ZOOM = Math.max(1, Math.min(4, WB_MINIMAP_ZOOM * 1.35)); renderMinimap(); });
    if (zout) zout.addEventListener('click', function () { WB_MINIMAP_ZOOM = Math.max(1, Math.min(4, WB_MINIMAP_ZOOM / 1.35)); renderMinimap(); });
  }
  function renderHud() {
    var s = WB.self;
    // 保留原節點和事件，僅在聯機世界重新排列 HUD。
    if ($('wb-world') && !$('wb-classic-status')) buildClassicStatusDom();
    syncStatusPortrait(s);
    setText('wb-health', '體力 ' + (s.maxHp > 0 && s.hp != null ? Math.round(s.hp * 100 / s.maxHp) + '%' : '—'));
    setText('wb-food', '飽食 ' + (s.food != null ? s.food : '—'));
    setText('wb-law', '善惡 ' + (s.lawful != null ? s.lawful : '—'));
    setText('wb-weight', '負重 ' + (s.weightPct != null ? s.weightPct + '%' : '—'));
    setText('st-class', s.name || '');
    setText('st-classname', clsLabel(s.classType));
    setText('st-lv', s.level != null ? s.level : '');
    setText('st-gold', adena());
    setText('st-ac', s.ac != null ? s.ac : '');
    setText('st-mr', s.mr != null ? s.mr : '—');
    setBar('bar-hp', 'txt-hp', num(s.hp), num(s.maxHp));
    setBar('bar-mp', 'txt-mp', num(s.mp), num(s.maxMp));
    var expBar = $('bar-exp'); if (expBar) expBar.style.width = '0%';
    setText('txt-exp', 'EXP ' + (s.exp != null ? s.exp : '—'));
    setBar('mv-hp-fill', 'mv-hp-txt', num(s.hp), num(s.maxHp));
    setBar('mv-mp-fill', 'mv-mp-txt', num(s.mp), num(s.maxMp));

    var _pos = '(' + (s.x != null ? s.x : '?') + ',' + (s.y != null ? s.y : '?') + ')';
    // 主介面只給地名；座標與 mapId 收進 title（hover 才看得到），不占版面
    var _place = sceneName(WB.mapId);
    var sa = $('status-alerts');
    if (sa) {
      sa.textContent = _place;
      sa.title = '場景：' + _place + '（mapId ' + WB.mapId + '）· 座標 ' + _pos;
    }
    var ml = $('wb-map-label');
    if (ml) {
      ml.textContent = _place;
      ml.title = 'mapId ' + WB.mapId + ' · 座標 ' + _pos;
    }
    var locCoord = $('wb-loc-coord');
    if (locCoord) locCoord.textContent = (s.x != null ? s.x : '?') + ', ' + (s.y != null ? s.y : '?');
    var _pl = $('wb-pos-label'); if (_pl) _pl.style.display = 'none';
    var cb = $('classic-badge'); if (cb) cb.classList.add('hidden');
    var vb = $('victory-badge'); if (vb) vb.classList.add('hidden');
  }
  function renderAll() {
    renderHud();
    layoutWorld();
    renderWorld();
    renderTargetBar();
    renderStatsTab();
    renderSkillTab();
    renderItemsTab();
  }
  function renderTargetBar() {
    // 頂部行動列已移除；選取狀態只反映在 token 的 wb-target 光暈，不再有全域目標標籤／攻擊按鈕。
    var lbl = $('wb-target-label');
    var btn = $('wb-btn-attack');
    if (!lbl && !btn) return;
    var e = WB.targetUid != null ? WB.entities[String(WB.targetUid)] : null;
    if (lbl) lbl.textContent = e ? ('目標：' + entityLabel(e) + (e.hpRatio != null ? ' (HP ' + e.hpRatio + '%)' : '') + (e.status === 8 ? ' [死亡]' : '')) : '目標：未選擇';
    if (btn) btn.disabled = !e || e.status === 8;
  }

  // ── Tabs (right column) in bridge mode ──────────────────────────────────
  var BRIDGE_TABS = ['stats', 'equip', 'skill', 'weapons', 'armors', 'items', 'pvp', 'clan', 'automation'];
  function bridgeSwitchTab(t, btn) {
    if (BRIDGE_TABS.indexOf(t) < 0) return false;
    var panel = $('tab-content-panel');
    if (panel) panel.classList.remove('hidden');
    if (btn && btn.parentElement) {
      Array.prototype.slice.call(btn.parentElement.children).forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      Array.prototype.slice.call(btn.parentElement.querySelectorAll('[aria-expanded]')).forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
      btn.setAttribute('aria-expanded', 'true');
    }
    BRIDGE_TABS.forEach(function (id) { var e = $('tab-' + id); if (e) e.classList.add('hidden'); });
    var el = $('tab-' + t);
    if (el) el.classList.remove('hidden');
    if (t === 'stats') renderStatsTab();
    if (t === 'skill') renderSkillTab();
    if (t === 'items') renderItemsTab();
    if (t === 'equip' || t === 'weapons' || t === 'armors') renderUnsupportedTab('tab-' + t, WB.equipmentSync ? '請在「道具」中選擇裝備穿戴或脫下。' : '裝備穿脫在這個模式尚未開放。');
    if (t === 'pvp' || t === 'clan') renderUnsupportedTab('tab-' + t, '這個功能在目前模式尚未開放。');
    if (t === 'automation') renderSettingsTab();
  }
  function renderSettingsTab() {
    var el = $('tab-automation');
    if (!el) return;
    var ah = WB.autoHunt || {};
    // CLASSIC-FIRST：保留 index.html 的 Classic 設定分頁 DOM，只追加 Classic 風格的連線模式控制區。
    var vfxBtn = $('btn-vfx-toggle'), vfxNumBtn = $('btn-vfxnum-toggle');
    var old = $('wb-settings-whale'); if (old) old.parentNode.removeChild(old);
    var sec = document.createElement('div');
    sec.id = 'wb-settings-whale';
    sec.className = 'bg-slate-800 p-3 rounded-lg border border-slate-700 flex flex-col gap-2 mt-2';
    sec.innerHTML = '<div class="text-sm text-slate-400 mb-1 border-b border-slate-700 pb-1">放置天堂連線模式</div>'
      + '<div class="flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-sm text-amber-200 font-bold">自動狩獵</div>'
      + '<div class="text-xs text-slate-400" id="wb-autohunt-status">' + esc(autoHuntStatusText()) + '</div></div>'
      + '<button type="button" id="wb-btn-autohunt" class="btn px-3 py-1 text-sm font-bold ' + (ah.on ? 'bg-red-900 border-red-600 text-red-100' : 'bg-amber-900 border-amber-600 text-amber-100') + '">' + (ah.on ? '停止掛機' : '開始掛機') + '</button></div>'
      + '<div class="text-xs text-slate-400">目前位置：' + esc(sceneName(WB.mapId)) + ' · (' + num(WB.self.x) + ',' + num(WB.self.y) + ')</div>'
      + '<div class="border-t border-slate-700 pt-2"><div class="text-sm text-slate-300 font-bold mb-1">特效設定</div><div id="wb-vfx-slot" class="flex flex-col gap-1"></div></div>'
      + '<div class="border-t border-slate-700 pt-2 flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-sm text-slate-200 font-bold">登出</div>'
      + '<div class="text-xs text-slate-400">離開世界回到登入畫面（伺服器會存檔）</div></div>'
      + '<button type="button" id="wb-btn-logout" class="btn px-3 py-1 text-sm font-bold bg-red-900 border-red-600 text-red-100">登出</button></div>'
      + '<div class="border-t border-slate-700 pt-2 flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-sm text-slate-200 font-bold">選擇角色</div>'
      + '<div class="text-xs text-slate-400">回到角色選擇畫面（可切換其他角色；伺服器會存檔）</div></div>'
      + '<button type="button" id="wb-btn-charselect" class="btn px-3 py-1 text-sm font-bold bg-slate-700 border-slate-500 text-slate-100" style="white-space:nowrap">選擇角色</button></div>';
    el.appendChild(sec);
    var a = $('wb-btn-autohunt');
    if (a) a.addEventListener('click', function () { toggleAutoHunt(); });
    var b = $('wb-btn-logout');
    if (b) b.addEventListener('click', function () { leaveToLogin(); });
    var c = $('wb-btn-charselect');
    if (c) c.addEventListener('click', function () { leaveToCharSelect(); });
    var slot = $('wb-vfx-slot');
    [vfxBtn, vfxNumBtn].forEach(function (btn) {
      if (btn && slot) slot.appendChild(btn);
    });
  }
  // 自動狩獵：只做「選最近的怪 → 呼叫既有 doAttack（含走近相鄰格）」的排程；
  // 傷害/死亡/經驗一律以 Whale 回包與推送為準，前端不自行結算。
  function autoHuntStatusText() {
    var ah = WB.autoHunt || {};
    if (!ah.on) return '停止中（點「開始掛機」自動狩獵附近怪物）';
    return '狩獵中 · 出手 ' + (ah.hits || 0) + ' 次 · 擊殺 ' + (ah.kills || 0) + ' · 目標 ' + (WB.targetUid != null ? nameOf(WB.targetUid) : '搜尋中');
  }
  function refreshAutoHuntUi() {
    var on = !!(WB.autoHunt && WB.autoHunt.on);
    var st = $('wb-autohunt-status');
    if (st) st.textContent = autoHuntStatusText();
    var btn = $('wb-btn-autohunt');
    if (btn) {
      btn.textContent = on ? '停止掛機' : '開始掛機';
      btn.className = on ? 'wb-red' : 'wb-gold';
    }
    var rb = $('wb-right-autohunt'), rt = $('wb-right-hunt-text'), rs = $('wb-right-strip');
    if (rb) rb.textContent = on ? '停止掛機' : '開始掛機';
    if (rt) rt.textContent = on ? ('掛機中 · 擊殺 ' + ((WB.autoHunt && WB.autoHunt.kills) || 0)) : '安全區休息中';
    if (rs) rs.classList.toggle('is-hunting', on);
  }
  function stopAutoHunt(reason) {
    var ah = WB.autoHunt;
    if (!ah) return;
    if (ah.timer) { clearInterval(ah.timer); ah.timer = null; }
    var was = ah.on;
    ah.on = false; ah.busy = false;
    refreshAutoHuntUi();
    if (was && reason) logSysSafe('已停止自動狩獵（' + esc(reason) + '）。');
  }
  function startAutoHunt() {
    var ah = WB.autoHunt;
    if (!ah || ah.on) return;
    if (!WB.inWorld) { logSysSafe('<span class="wb-log-warn">尚未進入世界，無法開始自動狩獵。</span>'); return; }
    stopAutoAttack('開始自動狩獵', { silent: true });
    ah.on = true; ah.hits = 0; ah.kills = 0; ah.startedAt = Date.now(); ah.busy = false;
    ah.timer = setInterval(autoHuntTick, 900);
    refreshAutoHuntUi();
    logSysSafe('已開始自動狩獵：自動選最近的怪物，走近相鄰格後送出真實攻擊，結果以 Whale 回包為準。');
  }
  function toggleAutoHunt() {
    if (WB.autoHunt && WB.autoHunt.on) stopAutoHunt('手動停止');
    else startAutoHunt();
  }
  function autoHuntNearest() {
    var sx = num(WB.self.x), sy = num(WB.self.y), best = null;
    Object.keys(WB.entities).forEach(function (k) {
      var e = WB.entities[k];
      if (!e || !e.isMonster || e.kind !== 'npc') return;
      if (e.status === 8 || e.dead) return;
      var d = Math.max(Math.abs(num(e.x) - sx), Math.abs(num(e.y) - sy));
      if (d > 12) return;
      if (!best || d < best.d) best = { id: e.id, d: d };
    });
    return best;
  }
  function autoHuntTick() {
    var ah = WB.autoHunt;
    if (!ah || !ah.on || !WB.inWorld) return;
    if (WB.moving || ah.busy) { refreshAutoHuntUi(); return; }
    if (num(WB.self.hp) <= 0) { stopAutoHunt('角色生命值為 0'); return; }
    var near = autoHuntNearest();
    if (!near) { refreshAutoHuntUi(); return; }
    selectTarget(near.id);
    ah.busy = true;
    var id = near.id, waited = 0;
    doAttack(id);
    var t = setInterval(function () {
      waited += 200;
      var e2 = WB.entities[String(id)];
      var gone = !e2 || e2.status === 8 || e2.dead;
      if (gone || waited >= 2200) {
        clearInterval(t);
        ah.busy = false;
        if (gone) {
          ah.kills++;
          if (String(WB.targetUid) === String(id)) WB.targetUid = null;
        } else {
          ah.hits++;
        }
        refreshAutoHuntUi();
      }
    }, 200);
  }
  // 雙擊鎖定自動攻擊：與手動攻擊共用 doAttack（走近相鄰格 → Whale attackMob），
  // 每次出手間隔 WB_AA_INTERVAL_MS；停止條件：點擊地圖其他位置、目標死亡/消失、
  // 目標旁無可站位置、無法靠近、角色死亡、切換地圖、登出/斷線。
  var WB_AA_INTERVAL_MS = 1000;
  var WB_AA_CAST_PAUSE_MS = 600;
  var WB_AA_MAX_FAILS = 3;
  // 供各施法入口（js/38 doCastSkill、js/41 技能面板 doCast）通知自動攻擊：施法期間暫停，
  // 回包後短暫停頓再續攻（目標不變）。
  WB.autoAttackCastBegin = function () { WB._castInFlight = (WB._castInFlight || 0) + 1; };
  WB.autoAttackCastEnd = function () {
    WB._castInFlight = Math.max(0, (WB._castInFlight || 0) - 1);
    if (WB.autoAttack && WB.autoAttack.on) WB.autoAttack.pauseUntil = Date.now() + WB_AA_CAST_PAUSE_MS;
  };
  function autoAttackTargetAlive(id) {
    var e = WB.entities[String(id)];
    return !!(e && e.kind === 'npc' && e.isMonster && e.status !== 8 && !e.dead);
  }
  function stopAutoAttack(reason, opts) {
    var aa = WB.autoAttack;
    if (!aa) return;
    if (aa.timer) { clearTimeout(aa.timer); aa.timer = null; }
    var was = aa.on;
    aa.on = false; aa.busy = false; aa.targetId = null; aa.fails = 0; aa.nextAt = 0; aa.pauseUntil = 0;
    if (was && reason && !(opts && opts.silent)) logSysSafe('已停止自動攻擊（' + esc(reason) + '）。');
  }
  function startAutoAttack(id) {
    var aa = WB.autoAttack;
    if (!aa || !WB.inWorld) return;
    if (!autoAttackTargetAlive(id)) return;
    if (WB.autoHunt && WB.autoHunt.on) stopAutoHunt('改為雙擊鎖定自動攻擊');
    if (aa.timer) { clearTimeout(aa.timer); aa.timer = null; }
    aa.on = true; aa.targetId = num(id); aa.busy = false; aa.hits = 0; aa.fails = 0;
    aa.startedAt = Date.now(); aa.mapId = WB.mapId; aa.nextAt = 0; aa.pauseUntil = 0;
    selectTarget(aa.targetId);
    logSysSafe('開始自動攻擊：' + esc(nameOf(aa.targetId)) + '（點擊地圖其他位置可停止）。');
    autoAttackStep();
  }
  function autoAttackStep() {
    var aa = WB.autoAttack;
    if (!aa || !aa.on) return;
    aa.timer = null;
    if (!WB.inWorld || WB.mapId !== aa.mapId) { stopAutoAttack('已離開世界或切換地圖'); return; }
    if (num(WB.self.hp) <= 0) { stopAutoAttack('角色生命值為 0'); return; }
    var id = aa.targetId;
    if (id == null) { stopAutoAttack(); return; }
    if (!autoAttackTargetAlive(id)) { stopAutoAttack('目標已死亡'); return; }
    if (aa.busy) return;
    if (WB._castInFlight > 0) { aa.timer = setTimeout(autoAttackStep, 200); return; }
    if (WB.moving) { aa.timer = setTimeout(autoAttackStep, 250); return; }
    var now = Date.now();
    var due = Math.max(aa.nextAt || 0, aa.pauseUntil || 0);
    if (due > now + 30) { aa.timer = setTimeout(autoAttackStep, due - now); return; }
    aa.busy = true;
    aa.nextAt = now + WB_AA_INTERVAL_MS;
    Promise.resolve(doAttack(id)).then(function (res) {
      aa.busy = false;
      if (!aa.on || aa.targetId !== id) return;
      res = res || {};
      if (res.ok) {
        aa.hits++; aa.fails = 0;
        if (res.targetDead) { stopAutoAttack('目標已死亡'); return; }
      } else {
        if (res.error === 'target_gone' || res.error === 'target_dead') { stopAutoAttack('目標已死亡'); return; }
        if (res.error === 'no_adjacent_tile') { stopAutoAttack('目標旁沒有可站的位置'); return; }
        if (res.error === 'move_failed') { stopAutoAttack('無法靠近目標'); return; }
        aa.fails++;
        if (aa.fails >= WB_AA_MAX_FAILS) { stopAutoAttack('攻擊未成立（' + (res.error || '伺服器無回應') + '）'); return; }
      }
      if (!aa.on) return;
      var next = Math.max(aa.nextAt || 0, aa.pauseUntil || 0);
      if (aa.timer) clearTimeout(aa.timer);
      aa.timer = setTimeout(autoAttackStep, Math.max(60, next - Date.now()));
    });
  }
  function renderUnsupportedTab(id, msg) {
    var el = $(id);
    if (!el) return;
    el.innerHTML = '<div class="wb-tab-note">' + esc(msg) + '</div>';
  }
  var DT_UNKNOWN = ['dt-mdmg', 'dt-mhit', 'dt-mcrit-p', 'dt-mcritdmg', 'dt-rdmg', 'dt-rhit', 'dt-rcrit', 'dt-rcritdmg', 'dt-er', 'dt-hpr', 'dt-potion', 'dt-dr', 'dt-movespeed', 'dt-spd', 'dt-mgdmg', 'dt-mhit-mag', 'dt-mcrit', 'dt-mgcritdmg', 'dt-mpr', 'dt-mpreduce', 'dt-mpkill', 'dt-edmg', 'dt-ehit', 'dt-buffs'];
  function renderStatsTab() {
    var s = WB.self;
    if (!s || !WB.inWorld) return;
    var map = {
      'dt-str': s.str, 'dt-dex': s.dex, 'dt-con': s.con, 'dt-int': s.intel, 'dt-wis': s.wis, 'dt-cha': s.cha,
      'dt-sp': s.sp, 'dt-mr': s.mr, 'dt-resnone': s.resnone != null ? s.resnone : null, 'dt-resfire': s.fire, 'dt-reswater': s.water, 'dt-reswind': s.wind, 'dt-researth': s.earth
    };
    Object.keys(map).forEach(function (id) { setText(id, map[id] != null ? map[id] : '—'); });
    DT_UNKNOWN.forEach(function (id) { setText(id, '—'); });
  }
  function renderSkillTab() {
    var el = $('tab-skill');
    if (!el) return;
    if (!WB.inWorld) { el.innerHTML = '<div class="wb-tab-note">尚未進入世界。</div>'; return; }
    var list = WB.skills || [];
    var html = '<div class="wb-section-title">技能（共 ' + list.length + ' 個）</div>';
    if (!list.length) html += '<div class="wb-tab-note">尚未學會技能。</div>';
    list.forEach(function (sk) {
      html += '<div class="wb-row" data-skill-id="' + sk.id + '">'
        + '<div class="wb-row-main"><span class="wb-row-name">' + esc(sk.name || '未知技能') + '</span>'
        + '<span class="wb-row-sub">MP ' + (sk.mpConsume != null ? sk.mpConsume : '?') + '</span></div>'
        + '<button type="button" class="wb-gold wb-cast-btn" data-skill-id="' + sk.id + '">施放</button></div>';
    });
    el.innerHTML = html;
    Array.prototype.slice.call(el.querySelectorAll('.wb-cast-btn')).forEach(function (b) {
      b.addEventListener('click', function () { doCastSkill(num(b.getAttribute('data-skill-id'))); });
    });
  }
  function renderItemsTab() {
    var el = $('tab-items');
    if (!el) return;
    if (!WB.inWorld) { el.innerHTML = '<div class="wb-tab-note">尚未進入世界。</div>'; return; }
    var items = Object.keys(WB.inventory).map(function (k) { return WB.inventory[k]; }).filter(Boolean);
    items.sort(function (a, b) { return num(a.objectId) - num(b.objectId); });
    var html = '<div class="wb-section-title">背包（共 ' + items.length + ' 項）</div>';
    if (!items.length) html += '<div class="wb-tab-note">背包是空的。</div>';
    items.forEach(function (it) {
      html += '<div class="wb-row" data-object-id="' + it.objectId + '">'
        + '<div class="wb-row-main"><span class="wb-row-name">' + esc(it.name || '未知物品') + '</span>'
        + '<span class="wb-row-sub">數量 ' + num(it.count) + '</span></div>'
        + '<button type="button" class="wb-drop-btn" data-object-id="' + it.objectId + '">丟棄 1</button></div>';
    });
    // 內部號碼一律收進技術折疊區（objectId / descId 不對玩家顯示）
    html += techDetails('技術細節（物品內部編號）', items.map(function (it) {
      return (it.name || '?') + ' — objectId ' + it.objectId + ' · descId ' + num(it.descId);
    }));
    el.innerHTML = html;
    Array.prototype.slice.call(el.querySelectorAll('.wb-drop-btn')).forEach(function (b) {
      b.addEventListener('click', function () { doDropItem(num(b.getAttribute('data-object-id')), 1); });
    });
  }

  // ── Actions (forwarded to Whale via bridge) ─────────────────────────────
  function onWorldClick(ev) {
    if (!WB.inWorld) return;
    if (ev.target.closest && ev.target.closest('#wb-dialog')) return;
    var world = $('wb-world');
    var rect = world.getBoundingClientRect();
    var m = WB.metrics;
    var cam = WB.cam || { x: num(WB.self.x), y: num(WB.self.y), ts: m.ts };
    var tok = ev.target.closest ? ev.target.closest('.wb-tok') : null;
    var aa = WB.autoAttack;
    var aaHit = false; // 本次點擊是否落在目前自動攻擊的目標上（落在目標上才不停止）
    if (tok) {
      if (tok.getAttribute('data-self')) { if (aa && aa.on) stopAutoAttack('點擊地圖其他位置'); return; }
      var id = tok.getAttribute('data-entity-id');
      var e = WB.entities[String(id)];
      if (!e) { if (aa && aa.on) stopAutoAttack('點擊地圖其他位置'); return; }
      // Feedback B：token 畫布有透明留白，原本整個長方形都攔截點擊，會讓附近地面很難點。
      // 只在可見名牌或腳底附近約 1.5 格寬、2.2 格高的範圍攔截；透明外圍交給地面點擊。
      var feet = posOf(e);
      var feetX = feet.x;
      var feetY = feet.y;
      var ldx = ev.clientX - rect.left - feetX;
      var ldy = ev.clientY - rect.top - feetY;
      // 名牌通常 pointer-events:none（事件落在底層 token/canvas），所以用幾何 rect 判定，避免高怪/玩家
      // 名牌中心被誤判成地面點擊。
      var labelEl = tok.querySelector ? tok.querySelector('.wb-name,.wb-tag,.wb-sub,.wb-missing-asset') : null;
      var labelRect = labelEl ? labelEl.getBoundingClientRect() : null;
      var labelHit = !!labelRect && ev.clientX >= labelRect.left && ev.clientX <= labelRect.right && ev.clientY >= labelRect.top && ev.clientY <= labelRect.bottom;
      var tightHit = labelHit || (Math.abs(ldx) <= cam.ts * 0.75 && ldy >= -cam.ts * 2.2 && ldy <= cam.ts * 0.35);
      if (!tightHit) { tok = null; }
      else {
        if (aa && aa.on && String(aa.targetId) === String(id)) aaHit = true;
        if (e.kind === 'item') { if (aa && aa.on) stopAutoAttack('點擊地圖其他位置'); doPickUpDrop(num(e.id)); return; }
        if (e.kind === 'npc') {
          if (e.isMonster) {
            // 點另一隻怪物：先終止對原目標的自動攻擊，再改選這隻（雙擊才會鎖定攻擊它）。
            if (aa && aa.on && !aaHit) stopAutoAttack('點擊地圖其他位置');
            selectTarget(num(e.id));
          }
          else { if (aa && aa.on) stopAutoAttack('點擊地圖其他位置'); doInteractNpc(num(e.id)); }
        }
        return;
      }
    }
    // 點擊地圖其他位置（地面、其他怪物、NPC、物品、自身）→ 終止自動攻擊，再照原本點擊行為處理。
    if (aa && aa.on && !aaHit) stopAutoAttack('點擊地圖其他位置');
    // 滑鼠/觸控共用：螢幕點 → 世界格（與 posOf 同一條投影：iso 等距或平面格網）。
    var hit = screenToTile(ev.clientX - rect.left, ev.clientY - rect.top);
    var tx = hit.x, ty = hit.y;
    if (tx === num(WB.self.x) && ty === num(WB.self.y)) return;
    doMoveTo(tx, ty);
  }
  function onWorldDblClick(ev) {
    if (!WB.inWorld) return;
    if (ev.target.closest && ev.target.closest('#wb-dialog')) return;
    var tok = ev.target.closest ? ev.target.closest('.wb-tok') : null;
    if (!tok || tok.getAttribute('data-self')) return;
    var id = num(tok.getAttribute('data-entity-id'));
    var e = WB.entities[String(id)];
    if (!e || e.kind !== 'npc' || !e.isMonster) return;
    selectTarget(id);
    if (e.status === 8 || e.dead) { stopAutoAttack('目標已死亡'); return; }
    // 雙擊一次即鎖定該怪物持續自動攻擊，直到點擊地圖其他位置或目標死亡。
    startAutoAttack(id);
  }
  function selectTarget(id) {
    var changed = String(WB.targetUid) !== String(id);
    WB.targetUid = id;
    renderWorld();
    renderTargetBar();
    if (changed) logSysSafe('已選取目標：' + esc(nameOf(id)));
  }
  function expandWalkWaypoints(sx, sy, waypoints) {
    var pts = [], cx = sx, cy = sy;
    for (var wi = 0; wi < waypoints.length; wi++) {
      var wp = waypoints[wi], guard = 0;
      while ((cx !== wp.x || cy !== wp.y) && guard++ < 200) {
        var dx = wp.x > cx ? 1 : (wp.x < cx ? -1 : 0);
        var dy = wp.y > cy ? 1 : (wp.y < cy ? -1 : 0);
        var nx = cx + dx, ny = cy + dy;
        var h = walkDirBetween(cx, cy, nx, ny);
        cx = nx; cy = ny;
        pts.push({ x: nx, y: ny, heading: h });
      }
    }
    return pts;
  }
  // 點擊後立即顯示走路位移：把已以 Whale 通行位元驗證的路徑展開成逐步 step 佇列，交給 Pipi 式
  // frame-locked sampler（每步 WB_SELF_STEP_MS）由 rAF 連續播放；真正封包仍由 movePathStep →
  // whale-bridge → Whale 發送。selfMove／RPC 權威回包只更新 WB.self 與 ack；被拒絕／傳送／
  // 分叉才清佇列貼回 Whale 權威座標。預測從不改變最終權威結果。
  function stopMovePrediction() {
    if (!WB_PREDICTION) return;
    cancelSelfPrediction();
  }
  function startMovePrediction(waypoints) {
    if (WB_PREDICTION) cancelSelfPrediction();
    var wm = getWalkMap(WB.mapId);
    if (!wm) return null;
    var pts = expandWalkWaypoints(num(WB.self.x), num(WB.self.y), waypoints);
    if (!pts.length) return null;
    var a = WB_ACTORS['__self__'] || (WB_ACTORS['__self__'] = newActor('__self__', WB.self.x, WB.self.y, WB.self.heading));
    a.cur = null; a.queue.length = 0;
    a.restX = num(WB.self.x); a.restY = num(WB.self.y);
    var now = nowMs();
    for (var i = 0; i < pts.length; i++) {
      var st = pts[i];
      a.queue.push({ fromX: i === 0 ? a.restX : pts[i - 1].x, fromY: i === 0 ? a.restY : pts[i - 1].y,
        x: st.x, y: st.y, facing: st.heading, dur: WB_SELF_STEP_MS, start: now + i * WB_SELF_STEP_MS, pred: 1 });
    }
    a.cur = a.queue.shift();
    a.cur.start = now;
    a.e = 0; a.perf = now; a.hold = 0; a.waitSince = -Infinity; a.late.length = 0;
    a.facing = a.cur.facing;
    var pred = { pts: pts, total: pts.length, acked: 0, sent: 0, sending: false, timer: 0, rpcDone: false,
      targetX: pts[pts.length - 1].x, targetY: pts[pts.length - 1].y,
      finished: false, pendingFinish: null, startedAt: now };
    WB_PREDICTION = pred;
    return pred;
  }
  function doMoveTo(tx, ty) {
    if (WB.moving) { logSysSafe('移動中，請稍候…'); return; }
    var wm = getWalkMap(WB.mapId);
    var waypoints = [{ x: tx, y: ty }];
    if (wm) {
      if (!walkIsPassablePoint(wm, tx, ty)) {
        logSysSafe('<span class="wb-log-warn">此處被地形／障礙物阻擋，無法通行。</span>');
        return;
      }
      var path = findWalkPath(wm, num(WB.self.x), num(WB.self.y), tx, ty);
      if (!path) {
        logSysSafe('<span class="wb-log-warn">找不到可通行路徑。</span>');
        return;
      }
      if (!path.length) return;
      waypoints = path;
    }
    WB.moving = true;
    WB._moveSteps = 0;
    var pred = startMovePrediction(waypoints);
    if (pred) { pred.targetX = tx; pred.targetY = ty; }
    updateScenePan();
    renderWorld();
    if (pred) sendSelfStep(pred);
    else movePathStep(waypoints, 0);
  }
  // 新步進節奏（Pipi 560ms/步）：自己預測佇列與送包都用同一個 startedAt + i*WB_SELF_STEP_MS 排程。
  // 每一步送 whale-bridge `move`（單步 C_MOVE；bridge 每次 RPC 等 ≤90ms 收 Whale reject/correction），
  // 下一步等到 due 才送；被封鎖/拒絕/傳送立即取消預測並貼回 Whale 權威座標。舊 `moveTo` 一次在
  // bridge 內用 210ms/步連送會被 Whale 接受但比 Pipi 原版快，僅在無預測（無地形資料）時保留 fallback。
  function scheduleSelfStep(pred) {
    if (WB_PREDICTION !== pred) return;
    var due = pred.startedAt + pred.sent * WB_SELF_STEP_MS;
    var wait = due - nowMs();
    if (wait <= 0) { sendSelfStep(pred); return; }
    pred.timer = setTimeout(function () {
      pred.timer = 0;
      if (WB_PREDICTION !== pred) return;
      sendSelfStep(pred);
    }, Math.max(1, Math.ceil(wait)));
  }
  function sendSelfStep(pred) {
    if (WB_PREDICTION !== pred || pred.sending || pred.rpcDone) return;
    var i = pred.sent;
    if (i >= pred.pts.length) return;
    var heading = pred.pts[i].heading;
    pred.sending = true;
    rpc('move', { heading: heading }).then(function (res) {
      pred.sending = false;
      if (WB_PREDICTION !== pred) return;
      if (!res || !res.ok) {
        cancelSelfPrediction();
        updateScenePan(); renderHud(); renderWorld();
        logSysSafe('<span class="wb-log-err">移動失敗，請稍後再試</span>');
        return;
      }
      WB._moveSteps = (WB._moveSteps || 0) + 1;
      pred.sent++;
      if (res.rejected || res.teleported) {
        cancelSelfPrediction();
        if (res.character) {
          WB.self.x = res.character.x; WB.self.y = res.character.y;
          if (res.character.heading != null) WB.self.heading = res.character.heading;
        }
        updateScenePan(); renderHud(); renderWorld();
        logSysSafe('移動完成 · 步數 ' + WB._moveSteps + (res.rejected ? ' · 伺服器校正了位置' : '') + (res.teleported ? ' · 已傳送' : ''));
        return;
      }
      if (pred.sent >= pred.pts.length) {
        pred.rpcDone = true;
        var fc = res.character ? { x: res.character.x, y: res.character.y, heading: res.character.heading } : null;
        var reached = !!fc && num(fc.x) === num(pred.targetX) && num(fc.y) === num(pred.targetY);
        var msg = '移動完成 · 步數 ' + WB._moveSteps + (reached ? ' · 已到達' : '');
        pred.pendingFinish = { character: fc, message: msg };
        if (!selfActorBusy()) checkMoveFinish();
        return;
      }
      scheduleSelfStep(pred);
    }, function (err) {
      pred.sending = false;
      if (WB_PREDICTION !== pred) return;
      cancelSelfPrediction();
      updateScenePan(); renderHud(); renderWorld();
      logSysSafe('<span class="wb-log-err">移動失敗，請稍後再試</span>');
    });
  }
  // Legacy：只用於無地形資料（getWalkMap 為 null、無預測佇列）的 fallback 地圖。
  function movePathStep(waypoints, idx) {
    var to = waypoints[idx];
    var from = idx === 0 ? { x: num(WB.self.x), y: num(WB.self.y) } : waypoints[idx - 1];
    var steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    var opts = { x: to.x, y: to.y, map: WB.mapId };
    if (getWalkMap(WB.mapId) && steps > 0) opts.maxSteps = Math.min(120, steps + 2);
    rpc('moveTo', opts).then(function (res) {
      if (!res.ok) {
        cancelSelfPrediction();
        trimSelfWalk(125);
        logSysSafe('<span class="wb-log-err">移動失敗，請稍後再試</span>');
        return;
      }
      WB._moveSteps = (WB._moveSteps || 0) + num(res.steps);
      if (res.rejected || res.teleported) {
        cancelSelfPrediction();
        if (res.character) {
          WB.self.x = res.character.x; WB.self.y = res.character.y;
          if (res.character.heading != null) WB.self.heading = res.character.heading;
        }
        trimSelfWalk(125);
        updateScenePan(); renderHud(); renderWorld();
        logSysSafe('移動完成 · 步數 ' + WB._moveSteps + (res.rejected ? ' · 伺服器校正了位置' : '') + (res.teleported ? ' · 已傳送' : ''));
        return;
      }
      // 多段 waypoint：前段 RPC 完成後繼續下一段（預測佇列已一次排完整條路徑）。
      if (idx + 1 < waypoints.length) { movePathStep(waypoints, idx + 1); return; }
      var finalChar = res.character ? { x: res.character.x, y: res.character.y, heading: res.character.heading } : null;
      var msg = '移動完成 · 步數 ' + WB._moveSteps + (res.reached ? ' · 已到達' : '');
      if (WB_PREDICTION) {
        // 預測佇列還在播（本機步長 250ms 比封包回包慢）：等 sampler 播完最後一步再對齊權威座標。
        WB_PREDICTION.pendingFinish = { character: finalChar, message: msg };
        if (!selfActorBusy()) checkMoveFinish();
      } else {
        finishSelfMove(finalChar, msg);
      }
    });
  }
  function doInteractNpc(npcId) {
    rpc('interactNpc', { npcId: npcId }).then(function (res) {
      if (!res.ok) { logSysSafe('<span class="wb-log-warn">這個 NPC 目前沒有回應' + '</span>'); return; }
      var name = (res.npc && (res.npc.displayName || res.npc.name)) || nameOf(npcId);
      var dialog = res.dialog;
      var body = '';
      if (dialog) {
        body = dialog;
        showDialog(name, body, npcId);
        logSysSafe('<span class="wb-log-ok">NPC 對話：' + esc(name) + '</span>');
      } else {
        logSysSafe('<span class="wb-log-ok">NPC 互動：' + esc(name) + '</span>');
      }
    });
  }
  function showDialog(title, body, npcId) {
    var d = $('wb-dialog');
    if (!d) return;
    d.innerHTML = '<h3>' + esc(title) + '</h3><div class="wb-dlg-body">' + esc((body.data || []).join('\n') || '目前沒有對話內容。') + techDetails('對話詳情', ['htmlId ' + (body.htmlId || '—')]) + '</div><button type="button" class="wb-dlg-close">關閉</button>';
    var sourceId = npcId || body.npcId;
    // NPC 50003 has a single destination in teleport_list.yaml.
    if (sourceId && ['illdrath', 'illdrath1'].includes(body.htmlId)) {
      var travel = document.createElement('button');
      travel.className = 'wb-teleport-btn wb-gold';
      travel.textContent = '前往說話之島（免費）';
      travel.onclick = async function () {
        if (!WB.entities[sourceId] || !confirm('確認前往說話之島？')) return;
        travel.disabled = true;
        var origin = WB.mapId;
        await rpc('interactNpc', {npcId: sourceId, action: 'teleport talking island-in'});
        if (origin !== WB.mapId && WB.mapId === 0) d.style.display = 'none';
        else { travel.disabled = false; logSysSafe('未確認抵達目的地，請核對目前位置。'); }
      };
      d.querySelector('.wb-dlg-body').appendChild(travel);
    }
    if (WB.equipmentSync && window.WBTrade) window.WBTrade.attach(d, sourceId, body.htmlId);
    d.style.display = 'block';
    d.querySelector('.wb-dlg-close').addEventListener('click', function () { d.style.display = 'none'; });
  }
  // 回傳 Promise<{ ok, targetDead?, error? }>：供自動攻擊排程判斷成敗與目標是否死亡。
  function doAttack(targetId) {
    var id = targetId != null ? targetId : WB.targetUid;
    if (id == null) return Promise.resolve({ ok: false, error: 'no_target' });
    var e = WB.entities[String(id)];
    if (!e || e.status === 8 || e.dead) return Promise.resolve({ ok: false, error: 'target_gone' });
    // 先走到攻擊範圍再攻擊：Whale 對超距/無視線目標是靜默丟棄（無 S_Attack 回包），
    // 前端若直接送 attackMob 只會得到 server_no_attack_response。相鄰格以可通行位元挑選，
    // 移動本身仍走 Whale 權威 moveTo；到步後重新確認目標仍活著才送攻擊。
    var sx = num(WB.self.x), sy = num(WB.self.y);
    var dist = Math.max(Math.abs(num(e.x) - sx), Math.abs(num(e.y) - sy));
    if (dist > 1) {
      var wm = getWalkMap(WB.mapId);
      var bestTile = null, bestD = Infinity;
      for (var ddy = -1; ddy <= 1; ddy++) for (var ddx = -1; ddx <= 1; ddx++) {
        if (!ddx && !ddy) continue;
        var tx = num(e.x) + ddx, ty = num(e.y) + ddy;
        if (wm && !walkIsPassablePoint(wm, tx, ty)) continue;
        var dd = Math.max(Math.abs(tx - sx), Math.abs(ty - sy));
        if (dd < bestD) { bestD = dd; bestTile = { x: tx, y: ty }; }
      }
      if (!bestTile) { logSysSafe('<span class="wb-log-warn">目標旁邊沒有可站的位置，無法攻擊 ' + esc(nameOf(id)) + '。</span>'); return Promise.resolve({ ok: false, error: 'no_adjacent_tile' }); }
      return rpc('moveTo', { x: bestTile.x, y: bestTile.y, map: WB.mapId, maxSteps: 24 }).then(function (mv) {
        var t2 = WB.entities[String(id)];
        if (!t2 || t2.status === 8 || t2.dead) return { ok: false, error: 'target_gone' };
        if (!mv.ok) { logSysSafe('<span class="wb-log-warn">靠近目標失敗（' + esc(mv.error || '伺服器無回應') + '），無法攻擊 ' + esc(nameOf(id)) + '。</span>'); return { ok: false, error: 'move_failed' }; }
        return attackNow(id);
      });
    }
    return attackNow(id);
  }
  function attackNow(id) {
    return rpc('attackMob', { mobUid: num(id) }).then(function (res) {
      if (!res.ok) { logSysSafe('<span class="wb-log-warn">攻擊沒有成立（' + esc(res.error || '伺服器無回應') + '），請稍後再試' + '</span>'); return { ok: false, error: res.error || 'server_no_attack_response' }; }
      var ce = res.combatEvent || {};
      if (res.character) { WB.self = Object.assign(WB.self, res.character); renderHud(); }
      if (ce.targetDead) {
        var t = WB.entities[String(id)];
        if (t) t.status = 8;
        playAction(id, 'death', { force: true });
        if (String(WB.targetUid) === String(id)) WB.targetUid = null;
      }
      renderWorld(); renderTargetBar();
      return { ok: true, targetDead: !!ce.targetDead, damage: ce.damage };
    });
  }
  function doCastSkill(skillId) {
    var sk = null;
    for (var i = 0; i < WB.skills.length; i++) { if (num(WB.skills[i].id) === num(skillId)) sk = WB.skills[i]; }
    var payload = { skillId: num(skillId) };
    if (WB.targetUid != null) payload.targetUid = num(WB.targetUid);
    if (sk && sk.target === 'attack' && WB.targetUid == null) {
      logSysSafe('<span class="wb-log-warn">請先點選一隻怪物作為目標，再施放 ' + esc(sk.name) + '。</span>');
      return;
    }
    WB._castingSkill = { name: sk ? sk.name : '', id: num(skillId), at: Date.now() };
    // 自動攻擊期間手動施法：標記施法進行中讓自動攻擊暫停，回包後再續攻（目標不變）。
    WB.autoAttackCastBegin();
    var castDone = function () { WB.autoAttackCastEnd(); };
    rpc('castSkill', payload).then(function (res) {
      castDone();
      if (!res.ok) {
        logSysSafe('<span class="wb-log-warn">技能沒有成立（魔力 ' + num(WB.self.mp) + '/' + num(WB.self.maxMp) + '）</span>');
        return;
      }
      if (res.character) WB.self = Object.assign(WB.self, res.character);
      // Whale 已回報成功：播放 Classic 施法動作與技能特效（純呈現，數值/MP/傷害皆來自 Whale 回包）
      playAction(WB.self.id, 'skill', { force: true });
      if (WB._castingSkill && WB._castingSkill.name) {
        spawnSkillFx(WB._castingSkill.name, WB.self.id, WB.targetUid != null ? WB.targetUid : WB.self.id);
      }
      renderHud();
      logCombatSafe('施放 <b>' + esc(sk ? sk.name : '未知技能') + '</b>：魔力 ' + res.mpBefore + '→' + res.mp + '（消耗 ' + res.mpConsumed + '），傷害 ' + res.damage + '，效果 ' + (res.effects ? res.effects.length : 0) + ' 筆', 'skill', 'player');
      logSysSafe('魔力 ' + res.mpBefore + '→' + res.mp + '（-' + res.mpConsumed + '）· 傷害 ' + res.damage);
      if (res.messages && res.messages.length) {
        res.messages.forEach(function (m) { logSysSafe('系統訊息：' + esc((m.args || []).join(' '))); });
      }
    });
  }
  function doDropItem(objectId, count) {
    rpc('dropItem', { itemId: num(objectId), count: count || 1 }).then(function (res) {
      if (!res.ok) { logSysSafe('<span class="wb-log-warn">丟棄失敗，請稍後再試' + '</span>'); return; }
      logSysSafe('已送出丟棄（' + (count || 1) + ' 個），等待伺服器回應。');
    });
  }
  function doPickUpDrop(dropUid) {
    rpc('pickUpDrop', { dropUid: num(dropUid) }).then(function (res) {
      if (!res.ok) { logSysSafe('<span class="wb-log-warn">拾取失敗，請稍後再試' + '</span>'); return; }
      logSysSafe('<span class="wb-log-ok">已拾取：' + esc((res.item && res.item.name) || '地面物品') + '</span>');
    });
  }
  // ── 斷線／重連（P2-02）──────────────────────────────────────────────────
  // 契約：每個瀏覽器 WebSocket 連線 = 一個獨立 Whale session。WS 斷線時 bridge 關閉
  // Whale TCP（觸發 Whale 斷線存檔）；重連建立的新 WS session 未登入，必須重新登入。
  // 引導：in-world 斷線或收到 not_logged_in 時顯示阻塞式提示 + 「重新登入」按鈕，
  // 回登入卡並保留帳號預填（密碼永不儲存），存檔由 Whale 保留。
  function mountReconnectOverlay() {
    var el = $('wb-reconnect-overlay');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'wb-reconnect-overlay';
    el.hidden = true;
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'wb-reconnect-title');
    el.innerHTML = '<div id="wb-reconnect-card">'
      + '<h2 id="wb-reconnect-title">與伺服器連線中斷</h2>'
      + '<p id="wb-reconnect-msg"></p>'
      + '<p class="wb-reconnect-note">遊戲進度已由伺服器保存，重新登入後即可從存檔繼續。</p>'
      + '<button type="button" id="wb-relogin-btn">重新登入</button>'
      + '</div>';
    document.body.appendChild(el);
    $('wb-relogin-btn').addEventListener('click', function () {
      resetToLoginAfterDisconnect('請重新登入以繼續（伺服器存檔已保留）。');
    });
    return el;
  }
  function hideReconnectOverlay() {
    var el = $('wb-reconnect-overlay');
    if (el) el.hidden = true;
  }
  function showReconnectOverlay(kind) {
    var el = mountReconnectOverlay();
    var title = $('wb-reconnect-title'), msg = $('wb-reconnect-msg');
    if (kind === 'reconnected') {
      if (title) title.textContent = '已重新連線，請重新登入';
      if (msg) msg.textContent = '與伺服器的連線已恢復，但新的連線需要重新登入才能繼續遊戲。存檔不受影響。';
    } else if (kind === 'session') {
      if (title) title.textContent = '工作階段已失效，請重新登入';
      if (msg) msg.textContent = '與伺服器的連線已更新，需要重新登入才能繼續遊戲。存檔不受影響。';
    } else {
      if (title) title.textContent = '與伺服器連線中斷';
      if (msg) msg.textContent = '遊戲已暫停，畫面暫時無法操作。請重新登入以繼續。';
    }
    WB.connection.reloginRequired = true;
    el.hidden = false;
    var btn = $('wb-relogin-btn');
    if (btn) { try { btn.focus(); } catch (e) {} }
  }
  function resetToLoginAfterDisconnect(message) {
    sessionCredentials = null;
    stopAutoHunt('斷線');
    stopAutoAttack('斷線');
    resetMotionState();
    WB.inWorld = false; WB.entities = {}; WB.inventory = {}; WB.skills = []; WB.self = {}; WB.targetUid = null;
    WB.connection.reloginRequired = false;
    var gs = $('game-screen'); if (gs) gs.classList.add('hidden');
    var cs = $('creation-screen'); if (cs) cs.classList.remove('hidden');
    WB.characters = [];
    var cp = $('creation-panel'); if (cp) cp.classList.add('hidden');
    var load = $('load-select-panel'); if (load) load.classList.add('hidden');
    document.body.classList.remove('game-bg-dim');
    if ($('wb-dialog')) $('wb-dialog').style.display = 'none';
    hideReconnectOverlay();
    showLoginCard();
    if (message) setText('wb-login-err', message);
    logSysSafe('<span class="wb-log-warn">與伺服器的連線已中斷；存檔已由伺服器保存，請重新登入後繼續。</span>');
  }
  function handleSessionLost(error) {
    if (!WB.active) return;
    if (WB.inWorld) {
      showReconnectOverlay(error === 'not_logged_in' ? 'session' : 'disconnected');
      return;
    }
    var load = $('load-select-panel');
    if (error === 'not_logged_in' && load && !load.classList.contains('hidden')) {
      resetToLoginAfterDisconnect('伺服器工作階段已失效，請重新登入（存檔已保留）。');
    }
  }
  function onTransport(t) {
    var connected = !!(t && t.connected);
    var was = WB.connection.connected;
    WB.connection.connected = connected;
    if (!WB.active) return;
    if (!connected) {
      if (WB.inWorld) showReconnectOverlay('disconnected');
    } else if (!was && WB.inWorld && WB.connection.reloginRequired) {
      showReconnectOverlay('reconnected');
    }
  }

  function leaveToLogin() {
    sessionCredentials = null;
    stopMovePrediction();
    stopAutoHunt('登出');
    stopAutoAttack('登出');
    rpc('logout', {}).then(function (res) {
      resetMotionState();
      WB.inWorld = false; WB.entities = {}; WB.inventory = {}; WB.skills = []; WB.self = {}; WB.targetUid = null;
      var gs = $('game-screen'); if (gs) gs.classList.add('hidden');
      var cs = $('creation-screen'); if (cs) cs.classList.remove('hidden');
      WB.characters = [];
      var cp = $('creation-panel'); if (cp) cp.classList.add('hidden');
      var load = $('load-select-panel'); if (load) load.classList.add('hidden');
      document.body.classList.remove('game-bg-dim');
      if ($('wb-dialog')) $('wb-dialog').style.display = 'none';
      logSysSafe('已登出，請重新登入。');
      showLoginCard();
    });
  }

  // 「選擇角色」：先登出釋放線上角色（Whale 關閉連線時存檔），再用本次連線
  // 記憶體中的帳密重新向 Whale 登入，取得權威角色列表後回到既有選角畫面。
  var charSelectBusy = false;
  function leaveToCharSelect() {
    if (charSelectBusy) return;
    var creds = sessionCredentials;
    if (!creds || !creds.account || !creds.password) {
      // 沒有本次連線的憑證時，退回登出到登入畫面（不偽造角色列表）。
      leaveToLogin();
      return;
    }
    charSelectBusy = true;
    var btn = $('wb-btn-charselect');
    if (btn) { btn.disabled = true; btn.textContent = '切換中…'; }
    stopMovePrediction();
    stopAutoHunt('選擇角色');
    stopAutoAttack('選擇角色');
    function fail(msg) {
      charSelectBusy = false;
      resetToLoginAfterDisconnect(msg || '返回角色選擇失敗，請重新登入。');
    }
    rpc('logout', {}).then(function () {
      // Whale 斷線清理是非同步的：Online 旗標尚未清除時登入會回 reason 7，
      // 短暫重試（上限 16 次 × 250ms），其餘錯誤不重試。
      var attempt = 0;
      function tryLogin() {
        attempt++;
        return rpc('login', { account: creds.account, password: creds.password }).then(function (res) {
          if (res && res.ok) return res;
          var reason = res && res.reason != null ? String(res.reason) : '';
          var onlineRace = (res && res.error === 'login_rejected' && reason === '7') || (res && res.error === 'account_already_online');
          if (onlineRace && attempt < 16) {
            return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(tryLogin);
          }
          return res;
        });
      }
      return tryLogin();
    }).then(function (res) {
      if (!res || !res.ok) {
        var msg = '返回角色選擇失敗，請重新登入。';
        if (res && res.error === 'login_rejected' && String(res.reason) === '7') msg = '角色仍在線，請稍候再試或重新登入。';
        fail(msg);
        return;
      }
      charSelectBusy = false;
      WB.account = res.account || creds.account;
      WB.characters = res.characters || res.characterSlots || [];
      WB.maxSlots = res.maxSlots || 6;
      WB.connection.reloginRequired = false;
      hideReconnectOverlay();
      resetMotionState();
      WB.inWorld = false; WB.entities = {}; WB.inventory = {}; WB.skills = []; WB.self = {}; WB.targetUid = null;
      var gs = $('game-screen'); if (gs) gs.classList.add('hidden');
      var cs = $('creation-screen'); if (cs) cs.classList.remove('hidden');
      var cp = $('creation-panel'); if (cp) cp.classList.add('hidden');
      document.body.classList.remove('game-bg-dim');
      if ($('wb-dialog')) $('wb-dialog').style.display = 'none';
      showWhaleLoadSelect();
      logSysSafe('<span class="wb-log-ok">已回到角色選擇（伺服器已存檔）。</span>');
    }).catch(function () { fail('返回角色選擇失敗，請重新登入。'); });
  }

  // ── Push events from Whale (via bridge) ─────────────────────────────────
  function onEvent(name, d) {
    d = d || {};
    WB.events.push({ event: name, data: d, at: Date.now() });
    if (WB.events.length > 400) WB.events.shift();
    if (!WB.active) return;
    switch (name) {
      case 'status': {
        var s = WB.self;
        ['id', 'level', 'exp', 'str', 'intel', 'wis', 'dex', 'con', 'cha', 'hp', 'maxHp', 'mp', 'maxMp', 'ac', 'food', 'weightPct', 'lawful', 'fire', 'water', 'wind', 'earth'].forEach(function (k) {
          if (d[k] !== undefined) s[k] = d[k];
        });
        if (WB.inWorld) { renderHud(); renderStatsTab(); }
        break;
      }
      case 'weight': {
        if (d.weightPct !== undefined) WB.self.weightPct = d.weightPct;
        if (d.weight242 !== undefined) WB.self.weight242 = d.weight242;
        if (WB.inWorld) renderHud();
        break;
      }
      case 'hp': {
        WB.self.hp = d.hp; WB.self.maxHp = d.maxHp;
        var prevHp = WB.self._lastHp;
        if (WB.inWorld && prevHp != null && num(d.hp) < num(prevHp)) { var sp1 = selfOnScreen(); floatText(sp1.x, sp1.y - 18, '-' + (num(prevHp) - num(d.hp)), 'wb-dmg'); }
        WB.self._lastHp = d.hp;
        if (WB.inWorld) renderHud();
        break;
      }
      case 'mp': {
        var prevMp = WB.self._lastMp;
        WB.self.mp = d.mp; WB.self.maxMp = d.maxMp;
        if (WB.inWorld && prevMp != null && num(d.mp) !== num(prevMp)) { var sp2 = selfOnScreen(); floatText(sp2.x, sp2.y - 34, 'MP ' + d.mp + '/' + d.maxMp, 'wb-mp'); }
        WB.self._lastMp = d.mp;
        if (WB.inWorld) renderHud();
        break;
      }
      case 'exp': {
        WB.self.level = d.level; WB.self.exp = d.exp;
        if (WB.inWorld) { renderHud(); renderStatsTab(); }
        break;
      }
      case 'world': {
        var mapChanged = num(WB.mapId) !== num(d.mapId);
        if (mapChanged) stopAutoAttack('切換地圖');
        WB.mapId = d.mapId; WB.self.mapId = d.mapId;
        // 伺服器推播的 map 綁定（S_MapID 尾端）：沒回報/版本切片後沒綁定 → 不畫皮皮地形。
        var bindingChanged = applyServerMapBinding(d.mapId, d.mapBinding);
        if (WB.inWorld) {
          if (mapChanged) {
            WB.entities = {};
            WB_ACTORS = { '__self__': newActor('__self__', WB.self.x, WB.self.y, WB.self.heading) };
            WB_HIDDEN_MISSING = {};
            WB_CAM_FOLLOW.tx = null; WB_CAM_FOLLOW.key = ''; WB_CAM_FOLLOW.snap = null; WB_CAM_FOLLOW.ox = 0; WB_CAM_FOLLOW.oy = 0;
            WB_VIEW.ready = false;
            if (WB_PREDICTION) { WB_PREDICTION = null; WB.moving = false; }
          }
          if (mapChanged || bindingChanged) applyScene();
          renderHud(); renderWorld();
        }
        break;
      }
      case 'entity': {
        if (d.id == null) break;
        var k = String(d.id);
        var existed = !!WB.entities[k];
        var prevHeading = WB.self.heading;
        var prevEntHeading = existed ? WB.entities[k].heading : null;
        var oldX = existed ? WB.entities[k].x : null, oldY = existed ? WB.entities[k].y : null;
        WB.entities[k] = Object.assign(WB.entities[k] || {}, d);
        if (String(d.id) === String(WB.self.id)) {
          // 橋接層只在 Whale 拒絕/校正/傳送當步時送 self entity；有預測佇列就放弃並貼回權威座標。
          var hadPred = !!WB_PREDICTION;
          if (d.x != null) WB.self.x = d.x;
          if (d.y != null) WB.self.y = d.y;
          if (d.heading != null) WB.self.heading = d.heading;
          if (hadPred && d.x != null && d.y != null) {
            cancelSelfPrediction();
          } else {
            var sa = WB_ACTORS['__self__'];
            if (sa && d.x != null && d.y != null && !selfActorBusy()) placeActor(sa, WB.self.x, WB.self.y, WB.self.heading);
          }
          if (existed && d.heading != null && prevHeading !== d.heading) refreshSelfFacing();
          updateScenePan();
          // self entity after a GM teleport / server correction: the coordinate label is part of
          // the normal HUD (renderHud), which this branch used to skip (V1: HUD stayed stale).
          if (WB.inWorld) renderHud();
        } else if (existed && WB.inWorld && d.heading != null && num(prevEntHeading) !== num(d.heading) && WB.entities[k].kind === 'player') {
          // [lineC] remote player re-sent with a new heading → re-face idle frames
          refreshRemoteFacing(d.id);
        } else if (existed && WB.inWorld && d.heading != null && num(prevEntHeading) !== num(d.heading) && WB.entities[k].kind === 'npc' && WB.entities[k].isMonster) {
          refreshMobFacing(d.id);
        }
        if (String(d.id) !== String(WB.self.id) && WB.inWorld && !WB_HIDDEN_MISSING[k]) {
          var ce = WB.entities[k];
          var ea = WB_ACTORS[k];
          if (!ea) WB_ACTORS[k] = newActor(k, ce.x, ce.y, ce.heading);
          else if (d.x != null && d.y != null && (num(oldX) !== num(d.x) || num(oldY) !== num(d.y))) {
            var gdx = Math.abs(num(d.x) - ea.restX), gdy = Math.abs(num(d.y) - ea.restY);
            if (Math.max(gdx, gdy) > 1.01) placeActor(ea, num(d.x), num(d.y), ce.heading != null ? ce.heading : ea.facing);
            else if (!ea.cur && !ea.queue.length) feedStepFrom(k, num(d.x), num(d.y), ce.heading, WB_ACTOR_STEP_MS);
          }
        }
        if (WB.inWorld) { renderWorld(); renderTargetBar(); }
        break;
      }
      case 'removeEntity': {
        if (d.id != null) {
          delete WB.entities[String(d.id)];
          if (String(WB.targetUid) === String(d.id)) WB.targetUid = null;
          if (WB.autoAttack && WB.autoAttack.on && String(WB.autoAttack.targetId) === String(d.id)) stopAutoAttack('目標已消失');
          if (WB.inWorld) { renderWorld(); renderTargetBar(); }
        }
        break;
      }
      case 'move': {
        var mk = String(d.id);
        var e = WB.entities[mk];
        var isSelfMove = mk === String(WB.self.id);
        if (e) { e.x = d.x; e.y = d.y; if (d.heading != null) e.heading = d.heading; }
        if (isSelfMove) {
          // 自己的一步由 selfMove／RPC 處理；此處只同步權威座標（畫面佇列不被覆蓋）。
          WB.self.x = d.x; WB.self.y = d.y; if (d.heading != null) WB.self.heading = d.heading;
          if (WB.inWorld) { renderHud(); updateScenePan(); }
        } else if (e && WB.inWorld) {
          // One Whale `move` = one grid step from fromX/fromY to x/y. Cadence = median gap of this
          // entity's own move packets; the step is queued and played frame-locked by the rAF
          // sampler — the target is always Whale's new tile, never predicted.
          var mdur = noteMobStep(mk);
          if (!mdur) mdur = mobStepMs(mk);
          if (!WB_HIDDEN_MISSING[mk]) feedStep(mk, d.fromX, d.fromY, d.x, d.y, d.heading, mdur || WB_ACTOR_STEP_MS);
        }
        if (WB.inWorld) renderWorld();
        break;
      }
      case 'heading': {
        var he = WB.entities[String(d.id)];
        if (he) he.heading = d.heading;
        if (String(d.id) === String(WB.self.id)) { WB.self.heading = d.heading; refreshSelfFacing(); }
        else if (he && he.kind === 'player' && WB.inWorld) {
          // [lineC] remote turn-in-place (S_CHANGEHEADING): re-face its idle frames
          refreshRemoteFacing(d.id);
        } else if (he && he.kind === 'npc' && he.isMonster && WB.inWorld) {
          refreshMobFacing(d.id);
        }
        break;
      }
      case 'selfMove': {
        if (!WB.inWorld) break;
        WB.self.x = d.x; WB.self.y = d.y;
        if (d.heading != null) WB.self.heading = d.heading;
        if (d.rejected || d.teleported) {
          // Whale rejected the step (S_OwnCharPack correction) or teleported us: the position and
          // heading in Whale's own report are authoritative. Clear the prediction queue and snap
          // the sampler to Whale's tile; never play a walk cycle for a step that did not happen.
          cancelSelfPrediction();
          if (d.teleported) {
            WB._sceneAnchor = null;
            WB_CAM_FOLLOW.tx = null; WB_CAM_FOLLOW.ox = 0; WB_CAM_FOLLOW.oy = 0;
            WB_VIEW.ready = false;
          }
        } else if (WB_PREDICTION) {
          // 預測佇列在前方帶隊：記 ack 數，畫面佇列不被打斷（RPC 完成以最終權威座標對齊）。
          WB_PREDICTION.acked = (WB_PREDICTION.acked || 0) + 1;
          setActorFacing('__self__', d.heading);
        } else {
          // 無預測（例如伺服器主動推一步）：以一步 ease 跟上權威（>4.5 格自動 snap）。
          feedStepFrom('__self__', num(d.x), num(d.y), d.heading, WB_SELF_STEP_MS);
        }
        WB.self.heading = d.heading != null ? d.heading : WB.self.heading;
        updateScenePan();
        renderHud(); renderWorld();
        if (d.rejected) logSysSafe('<span class="wb-log-warn">伺服器校正了這一步的位置。</span>');
        break;
      }
      case 'hpMeter': {
        var me = WB.entities[String(d.id)];
        if (me) me.hpRatio = d.ratio;
        if (WB.inWorld) { renderWorld(); renderTargetBar(); }
        break;
      }
      case 'attack': {
        if (!WB.inWorld) break;
        var atk = String(d.attackerId), tgt = String(d.targetId);
        // Classic sprite action chain: attacker attack frames, target hurt frames.
        var isSkillAtk = num(d.actionId) === 18;
        // [lineC] Whale S_Attack carries the attacker's facing heading: apply it to
        // a remote player entity so its attack frames use the right direction.
        var atkEnt = WB.entities[atk];
        var mobAttack = atkEnt && atkEnt.kind === 'npc' && atkEnt.isMonster;
        if (d.heading != null && atk !== String(WB.self.id) && atkEnt && (atkEnt.kind === 'player' || mobAttack)) {
          atkEnt.heading = d.heading;
          setActorFacing(atk, d.heading);
        }
        if (mobAttack) animateMobSprite(d.attackerId);
        playAction(d.attackerId, isSkillAtk ? 'skill' : 'attack');
        animateMobSprite(d.targetId);
        playAction(d.targetId, 'hurt');
        if (isSkillAtk) {
          var castNm = (WB._castingSkill && Date.now() - WB._castingSkill.at < 2500) ? WB._castingSkill.name : '';
          if (castNm) spawnSkillFx(castNm, d.attackerId, d.targetId);
        }
        if (mobAttack && !isSkillAtk) {
          var target = tgt === String(WB.self.id) ? WB.self : WB.entities[tgt];
          presentMobStrike(atkEnt, target);
        } else {
          pulse(d.attackerId, 'wb-lunge', 320);
        }
        pulse(d.targetId, 'wb-hit', 360);
        var tp = tokenPos(d.targetId);
        floatText(tp.x, tp.y - 12, '-' + num(d.damage), 'wb-dmg');
        var selfAtk = atk === String(WB.self.id);
        var tname = nameOf(d.targetId);
        logCombatSafe((selfAtk ? '<b>你</b>' : '<b>' + esc(nameOf(d.attackerId)) + '</b>') + (d.actionId === 18 ? ' 以技能' : ' 攻擊') + ' <b>' + esc(tname) + '</b>，造成 <b>' + num(d.damage) + '</b> 點傷害', selfAtk ? (d.actionId === 18 ? 'skill' : 'player') : 'enemy', selfAtk ? 'player' : 'enemy');
        break;
      }
      case 'rangeSkill': {
        if (!WB.inWorld) break;
        // [lineC] S_RangeSkill carries the caster's heading → remote player facing.
        if (d.heading != null && String(d.casterId) !== String(WB.self.id)) {
          var castEnt = WB.entities[String(d.casterId)];
          if (castEnt && castEnt.kind === 'player') { castEnt.heading = d.heading; setActorFacing(String(d.casterId), d.heading); }
        }
        playAction(d.casterId, 'skill');
        pulse(d.casterId, 'wb-cast', 480);
        var cp0 = tokenPos(d.casterId);
        ring(cp0.x, cp0.y);
        var casterIsSelf = String(d.casterId) === String(WB.self.id);
        var castName = (WB._castingSkill && Date.now() - WB._castingSkill.at < 2500) ? WB._castingSkill.name : '';
        if (castName) spawnSkillFx(castName, d.casterId, d.casterId);
        (d.targets || []).forEach(function (t) {
          playAction(t.id, 'hurt');
          if (castName) spawnSkillFx(castName, d.casterId, t.id);
          pulse(t.id, 'wb-hit', 360);
          var p = tokenPos(t.id);
          ring(p.x, p.y);
          if (t.hit || num(t.damage) > 0) floatText(p.x, p.y - 12, '-' + num(t.damage), 'wb-dmg');
          logCombatSafe((casterIsSelf ? '<b>你</b>' : '<b>' + esc(nameOf(d.casterId)) + '</b>') + ' 的技能命中 <b>' + esc(nameOf(t.id)) + '</b>：<b>' + num(t.damage) + '</b> 點傷害', casterIsSelf ? 'skill' : 'enemy', casterIsSelf ? 'player' : 'enemy');
        });
        break;
      }
      case 'action': {
        var ae = WB.entities[String(d.id)];
        if (num(d.action) === 19) {
          // Whale S_DoActionGFX action=19 = cast/skill gesture (observed from C_UseSpell).
          if (WB.inWorld) playAction(d.id, 'skill');
        }
        if (num(d.action) === 8) {
          if (ae) { ae.status = 8; }
          if (WB.autoAttack && WB.autoAttack.on && String(WB.autoAttack.targetId) === String(d.id)) stopAutoAttack('目標已死亡');
          if (String(d.id) === String(WB.self.id) && WB.self) WB.self._dead = true;
          animateMobSprite(d.id);
          playAction(d.id, 'death', { force: true });
          pulse(d.id, 'wb-hit', 500);
          if (WB.inWorld) { renderWorld(); renderTargetBar(); }
          logSysSafe(esc(nameOf(d.id)) + ' 死亡');
        }
        break;
      }
      case 'effect': {
        if (!WB.inWorld) break;
        var ep = tokenPos(d.id);
        ring(ep.x, ep.y);
        break;
      }
      case 'skillList': {
        if (d.skills && d.skills.length) {
          // bridge already merges cumulative skill lists into session snapshot; keep latest push list
          if (d.mask) WB.skills = d.skills; else WB.skills = WB.skills.concat(d.skills);
        }
        if (WB.inWorld) renderSkillTab();
        break;
      }
      case 'inventory': {
        if (Array.isArray(d.items)) {
          WB.inventory = {};
          d.items.forEach(function (it) { if (it && it.objectId != null) WB.inventory[String(it.objectId)] = it; });
        }
        if (WB.inWorld) { renderHud(); renderItemsTab(); }
        break;
      }
      case 'itemAdd': {
        if (d.item && d.item.objectId != null) WB.inventory[String(d.item.objectId)] = d.item;
        if (WB.inWorld) { renderHud(); renderItemsTab(); }
        break;
      }
      case 'itemRemove': {
        if (d.id != null) delete WB.inventory[String(d.id)];
        if (WB.inWorld) { renderHud(); renderItemsTab(); }
        break;
      }
      case 'equipment':
      case 'itemName': {
        var item = WB.inventory[String(d.id)];
        if (item && name === 'equipment') { item.equipped = d.equipped; item.slot = d.slot; }
        if (item && name === 'itemName') item.name = d.name;
        if (WB.inWorld) renderItemsTab();
        break;
      }
      case 'bookmarks': WB.bookmarks = d.items || []; break;
      case 'bookmark': (WB.bookmarks || (WB.bookmarks = [])).push(d); break;
      case 'itemCount': {
        var ik = String(d.id);
        if (!WB.inventory[ik]) WB.inventory[ik] = { objectId: d.id };
        WB.inventory[ik].count = d.count;
        if (d.name) WB.inventory[ik].name = d.name;
        if (WB.inWorld) { renderHud(); renderItemsTab(); }
        break;
      }
      case 'hypertext': {
        var hn = nameOf(d.npcId);
        var body = d;
        if (WB.inWorld) showDialog(hn, body);
        break;
      }
      case 'serverMessage': {
        if (WB.inWorld) logSysSafe('系統訊息：' + (d.args && d.args.length ? esc(d.args.join(' ')) : ''));
        break;
      }
      case 'redMessage': {
        if (WB.inWorld) logSysSafe('<span class="wb-log-err">訊息：' + (d.args && d.args.length ? esc(d.args.join(' ')) : '') + '</span>');
        break;
      }
      case 'chat': {
        if (WB.inWorld) {
          var who = String(d.senderId) === String(WB.self.id) ? '我' : ('玩家#' + d.senderId);
          logWorldSafe('<span class="wc-sys"><b>' + esc(who) + '：</b>' + esc(d.text || '') + '</span>');
        }
        break;
      }
      case 'globalChat': {
        if (WB.inWorld) logWorldSafe('<span class="wc-sys">[世界] ' + esc(d.text || '') + '</span>');
        break;
      }
      case 'npcSay': {
        if (WB.inWorld) logWorldSafe('<span class="wc-sys"><b>' + esc(nameOf(d.npcId)) + '：</b>' + esc(d.text || '') + '</span>');
        break;
      }
      case 'npcShout': {
        if (WB.inWorld) logWorldSafe('<span class="wc-sys"><b>' + esc(nameOf(d.id)) + '：</b>' + esc(d.text || '') + '</span>');
        break;
      }
      case 'magicStatus': case 'abilityScores': {
        if (d.sp !== undefined) WB.self.sp = d.sp;
        if (d.mr !== undefined) WB.self.mr = d.mr;
        if (d.ac !== undefined) WB.self.ac = d.ac;
        if (WB.inWorld) renderHud();
        break;
      }
      case 'kicked': {
        WB.inWorld = false;
        stopAutoAttack('連線中斷');
        logSysSafe('<span class="wb-log-err">連線已中斷，請重新登入。</span>');
        break;
      }
    }
  }

  // ── Hooks / overrides ───────────────────────────────────────────────────
  function installHooks() {
    window.__wbOrigSelectClassBase = window.selectClassBase;
    window.openLoadSelect = function () {
      if (!WB.characters || !WB.characters.length) {
        showLoginCard();
        return;
      }
      showWhaleLoadSelect();
    };
    window.slotSummary = function (n) { return whaleSummary(n); };
    window.updateLoadInfo = (function (orig) {
      return function () {
        orig();
        ['load-btn-import', 'load-btn-export'].forEach(function (id) { var e = $(id); if (e) e.classList.add('hidden'); });
        var del = $('load-btn-delete');
        var selected = charForDisplaySlot(_loadSelectedSlot);
        if (del) {
          del.classList.toggle('hidden', !selected);
          del.textContent = '刪除角色';
          del.setAttribute('aria-label', selected ? ('移除角色 ' + (selected.name || '')) : '刪除角色');
        }
        var info = $('load-info-pledge');
        if (info && WB.characters.length) info.innerText = '—';
      };
    })(window.updateLoadInfo);
    window.loadEnterSelected = bridgeLoadEnterSelected;
    window.loadCreateSelected = bridgeLoadCreateSelected;
    window.loadDeleteSelected = bridgeLoadDeleteSelected;
    window.loadImportSelected = bridgeLoadImportSelected;
    window.loadExportSelected = bridgeLoadExportSelected;
    window.startGame = bridgeStartGame;
    window.selectClassBase = bridgeSelectClassBase;
    window.adjStat = bridgeAdjStat;
    window.returnToCharacterSelect = function () { leaveToLogin(); return true; };
    window.switchTab = bridgeSwitchTab;
    window.worldChannelAsk = function () {
      var inp = $('world-input');
      var text = inp ? (inp.value || '').trim() : '';
      if (!text) return;
      if (inp) inp.value = '';
      rpc('chat', { text: text, chatType: 0 }).then(function (res) {
        if (!res.ok) logWorldSafe('<span class="wc-sys">送出失敗，請稍後再試' + '</span>');
      });
    };
    // 單機舊選單、快捷鍵與延遲回呼都走全域函式。聯機由伺服器持久化。
    function unavailable() { return false; }
    // CLASSIC-FIRST（2026-12-24）：保留 12 格入口按鈕（統計/存檔、收藏、自動販賣）；
    // 單機手動存檔與單機模組仍封鎖，收藏／自動販賣改由 44-wb-classic-panels 的橋接面板呈現。
    window.saveGame = unavailable;
    window.openCollectionPanel = function () { return !!(window.__wbClassicPanels && window.__wbClassicPanels.openCollection && window.__wbClassicPanels.openCollection()); };
    window.openAutoSellRules = function () { return !!(window.__wbClassicPanels && window.__wbClassicPanels.openAutosell && window.__wbClassicPanels.openAutosell()); };
    document.querySelectorAll('#autosell-rule-modal')
      .forEach(function (el) { el.remove(); });
    window.openPandoraShortcut = function () { logSysSafe('黑市在這個模式尚未開放。'); };
    window.returnToTown = function () { logSysSafe('回村在這個模式尚未開放，請找傳送 NPC。'); };
    window.playerTeleport = function () { logSysSafe('瞬移在這個模式尚未開放。'); };
    window.revive = function () { logSysSafe('復活在這個模式尚未開放。'); };
    window.reviveInPlace = function () { logSysSafe('原地復活在這個模式尚未開放。'); };
    window.changeMap = function () { logSysSafe('地圖切換在這個模式尚未開放，跨區請用傳送。'); };
    // Stop local world-channel idle chatter (single-player simulation).
    try { if (typeof _wcIdleTimer !== 'undefined' && _wcIdleTimer) { clearInterval(_wcIdleTimer); _wcIdleTimer = null; } } catch (e) {}
    // Creation UI: name input & Whale class stat tables when panel opens.
    function syncWbViewportHeight() {
      try {
        var vv = window.visualViewport;
        var h = vv && vv.height ? vv.height : window.innerHeight;
        if (h > 0) document.documentElement.style.setProperty('--wb-vvh', Math.round(h) + 'px');
      } catch (e) {}
    }
    window.addEventListener('resize', function () { syncWbViewportHeight(); if (WB.inWorld) layoutWorld(); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncWbViewportHeight);
      window.visualViewport.addEventListener('scroll', syncWbViewportHeight);
    }
    syncWbViewportHeight();
  }

  function init() {
    if (WB.active) return;
    WB.active = true;
    WB.account = '';
    // 介面統一樣式（css/wb-ui-unify.css）全部掛在 body.wb-mode 下，單機模式不受影響。
    document.body.classList.add('wb-mode');
    installStyles();
    var whClose = $('warehouse-window-close');
    if (whClose && whClose.textContent.trim() === 'Close') {
      whClose.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
      whClose.setAttribute('aria-label', '關閉');
      whClose.title = '關閉';
      whClose.classList.add('wb-icon-close');
    }
    installHooks();
    window.loadBackToMenu = leaveToLogin;
    mountLoginCard();
    setAuthTab('login');
    if (window.ClassicWhaleBridge && typeof window.ClassicWhaleBridge.on === 'function') {
      window.ClassicWhaleBridge.on('*', function (msg) {
        if (msg && msg.event) onEvent(msg.event, msg.data || {});
      });
      window.ClassicWhaleBridge.on('transport', function (t) { onTransport(t || {}); });
    }
    logSysSafe('<span class="wb-log-sys">已連上遊戲伺服器：登入、選角、戰鬥、技能、掉落與存檔都由伺服器處理。</span>');
  }

  function tryInit() {
    if (WB.active) return;
    if (window.ClassicWhaleBridge && window.ClassicWhaleBridge.isAttached()) { init(); return; }
    setTimeout(tryInit, 120);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tryInit);
  else tryInit();
})();
