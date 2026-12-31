/*
 * 皮皮公開原生地形（native-terrain-v341）渲染器 — mapping_version 9（v3 試點 3 + v4 batch1 17 +
 * v5 batch2 13 + v6 batch3 39 + v7 batch4 8 + v8 batch5 6 + v9 map 4 = 87 圖；
 * map 4 明確宣告 missingAtlases=[1703]（來源端空檔）→ 不請求、不 404、不當已載入、不畫錯 atlas；
 * 完全由 js/46 的設定驅動，新增圖只需要重跑 L1JGO-Whale/tools/gen_wb_pipi_terrain_config.py）。
 *
 * bounds 政策（js/46 的 boundsPolicy / renderBounds）：bounds 永遠是 Whale map_list bounds（走路/碰撞/邊界權威），
 * renderBounds 是皮皮 map.json 自己的格網範圍；地形只畫在 renderBounds 内。
 *   equal_to_map_bounds（v3–v7 + 304）、pipi_render_within_map_bounds（25/26/27）、
 *   pipi_render_covers_map_bounds（303/450，皮皮多出的區域在 Whale 權威下不可走）。
 *
 * 資料來源：
 *   1) 綁定（js/46-wb-pipi-terrain-config.js，由 L1JGO-Whale/tools/gen_wb_pipi_terrain_config.py 產生）
 *      —— 但只有在「伺服器實際回報的綁定」與它一致時才畫（見 serverConfirms/handles）；
 *      伺服器版本切片（L1JGO_MAP_BINDING_VERSION）回退後，前端不會再畫 server 沒啟用的地形。
 *   2) 本機 untracked 素材（assetBase，預設 research/pipi-native-terrain-v341/）：
 *        maps/<pipiMapId>/map.json、maps/<pipiMapId>/<blockKey>.json、tiles/<atlasId>.webp
 *      授權：圖集原著作為 NCSoft；皮皮站方僅個人研究/教學、禁商業 → 只在本機研究環境，
 *      不進 Git、不上架、不部署（license=research_only_no_commercial_no_git）。
 *
 * 投影（依據 A3 work/A/round2/PILOT-RENDER-NOTES.md）：
 *   世界格 (col,row) → 螢幕 ((col+row)*tilePx, (row-col)*tilePx/2)，tilePx=24
 *   1 世界格 = 48x24 px 菱形 = 2 個 24x24 sprite；block = 64x64 格
 *   block 內 (x,y)（floor 是 128x64 sprite 格線，index = y*128+x）：
 *     sprite 螢幕位置 = project(col,row) + ((x&1)-1, -0.5) * tilePx
 *   atlas id = floor(code/256)，src rect = 24x24（atlas 384x384 = 16x16）
 *   imageSmoothingEnabled=false（nearest neighbor，不拉伸：dest 恆為正方形 tilePx*scale）
 *
 * 只負責「呈現」：碰撞/走路預測仍讀 Whale 通行位元（js/43-wb-map-fallback.js 的 WB_MAP_TILES），
 * 傳送/存檔/權威座標全部還是 Whale。這一層壞了或關掉，只是回到「此區域尚未提供地圖」。
 */
(function () {
  'use strict';
  if (window.WB_PIPI_TERRAIN) return;

  var REG = window.WB_PIPI_TERRAIN_CONFIG || null;
  var CFG = (REG && REG.maps) || {};
  var SPRITE_PX = 24;          // 皮皮 sprite 格線（= 綁定 tile_size）
  var BLOCK_CELLS = 64;        // 綁定 block_cells
  var SPRITES_PER_BLOCK_ROW = 128;

  var states = {};             // mapId(string) -> state
  var mirrors = {};            // mapId(string) -> minimap offscreen canvas
  var ghostScratch = null;     // 鬼影前景合成用離屏層（每幀先畫不透明聯集，再整層合成一次 0.38）

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function cfgOf(mapId) { return CFG[String(mapId)] || null; }
  // renderBounds：皮皮 map.json 自己的格網範圍（js/46 由綁定的 pipi_terrain.render_bounds 產生）。
  // bounds 永遠是 Whale map_list bounds（伺服器走位/邊界權威）；兩者可能不同：
  //   pipi_render_within_map_bounds（25/26/27 皮皮 ⊂ Whale）、pipi_render_covers_map_bounds（303/450 皮皮 ⊃ Whale）。
  // 地形只畫在 renderBounds 内（沒 block 就不畫）；走路/碰撞/邊界仍然吃 Whale 的 bounds/WB_MAP_TILES。
  function renderBoundsOf(cfg) { return cfg.renderBounds || cfg.bounds; }
  function disabled() { return window.WB_PIPI_TERRAIN_DISABLED === true; }
  // serverConfirms：只有「伺服器實際回報的綁定」與 js/46 這張圖的條目逐值一致才畫皮皮地形。
  // 綁定來自 L1JGO 的 S_MapID 尾端（bridge → selectCharacter.world.mapBinding / world 推播），
  // js/38 把它記在 __whaleMode.mapBindings[mapId]。
  // 因此 L1JGO_MAP_BINDING_VERSION 切片回退（server 只到 v3/v2/v1）時，這 17 張 v4 圖前端
  // 沒有任何綁定可比對 → 不載入也不畫，退回 v2 fallback 或「未命名地區」；
  // 舊 server / 舊 bridge 不回報 → 一律不畫（fail-closed，绝不畫 server 沒啟用的地形）。
  function serverConfirms(mapId) {
    var cfg = cfgOf(mapId);
    if (!cfg) return false;
    var WB = window.__whaleMode;
    var mb = (WB && WB.mapBindings) ? WB.mapBindings[String(num(mapId))] : null;
    if (!mb || !mb.bindingId) return false;
    if (mb.bindingId !== cfg.bindingId) return false;
    if (num(mb.bindingVersion) !== num(cfg.bindingVersion)) return false;
    if (mb.sourceType && cfg.sourceType && mb.sourceType !== cfg.sourceType) return false;
    if (mb.pipiMapId && String(mb.pipiMapId) !== String(cfg.pipiMapId)) return false;
    return true;
  }
  function handles(mapId) { return !disabled() && serverConfirms(mapId); }

  function blockKey(bx, by) {
    // A2 COLLECT2-REPORT §4.1：pad4hex(bx+0x7e00) + pad4hex(by+0x7e00)
    var hx = (bx + 0x7e00).toString(16), hy = (by + 0x7e00).toString(16);
    while (hx.length < 4) hx = '0' + hx;
    while (hy.length < 4) hy = '0' + hy;
    return hx + hy;
  }

  // block 內 sprite (x,y) → block-local 螢幕像素（art px，未乘 scale）
  function spriteLocalX(x, y) { return ((x >> 1) + y) * SPRITE_PX - SPRITE_PX + (x & 1) * SPRITE_PX; }
  function spriteLocalY(x, y) { return (y - (x >> 1)) * (SPRITE_PX / 2) - SPRITE_PX / 2; }

  // 最大的「全部 block 都存在」矩形（世界格）。鏡頭夾在這裡 → 視口不會露出沒有 block 的洞。
  function largestSolidRect(blocks, blockCells, bounds) {
    var have = {};
    blocks.forEach(function (b) { have[b[0] + ',' + b[1]] = true; });
    var xs = {}, ys = {};
    blocks.forEach(function (b) { xs[b[0]] = true; ys[b[1]] = true; });
    var xl = Object.keys(xs).map(Number).sort(function (a, b) { return a - b; });
    var yl = Object.keys(ys).map(Number).sort(function (a, b) { return a - b; });
    var best = null;
    for (var i = 0; i < xl.length; i++) {
      for (var j = i; j < xl.length; j++) {
        for (var k = 0; k < yl.length; k++) {
          for (var l = k; l < yl.length; l++) {
            var ok = true;
            for (var xi = xl[i]; xi <= xl[j] && ok; xi++) {
              for (var yi = yl[k]; yi <= yl[l]; yi++) { if (!have[xi + ',' + yi]) { ok = false; break; } }
            }
            if (!ok) continue;
            var area = (xl[j] - xl[i] + 1) * (yl[l] - yl[k] + 1);
            if (!best || area > best.area) {
              best = { area: area, bx0: xl[i], bx1: xl[j], by0: yl[k], by1: yl[l] };
            }
          }
        }
      }
    }
    if (!best) return { x0: bounds.x0, x1: bounds.x1, y0: bounds.y0, y1: bounds.y1 };
    return {
      x0: best.bx0 * blockCells, x1: (best.bx1 + 1) * blockCells - 1,
      y0: best.by0 * blockCells, y1: (best.by1 + 1) * blockCells - 1
    };
  }

  // ── 載入 ────────────────────────────────────────────────────────────────
  function stateOf(mapId) {
    var k = String(mapId);
    if (states[k]) return states[k];
    if (!handles(mapId)) return null;   // server 沒回報這張圖的綁定 → 不載入任何地形素材
    var cfg = cfgOf(mapId);
    if (!cfg) return null;
    var st = {
      mapId: num(mapId), cfg: cfg, loading: true, ready: false, error: null, problems: [],
      mapJson: null, blocks: {}, blockCount: 0, atlases: {}, atlasIds: [], atlasesLoaded: 0,
      missingAtlasIds: [],
      solid: null, paint: null, lastPaintMs: 0, spriteDraws: 0, cellsDrawn: 0
    };
    states[k] = st;
    load(st);
    return st;
  }

  function load(st) {
    var cfg = st.cfg, base = cfg.assetBase, pid = cfg.pipiMapId;
    fetch(base + 'maps/' + pid + '/map.json').then(function (r) {
      if (!r.ok) throw new Error('map.json HTTP ' + r.status);
      return r.json();
    }).then(function (mj) {
      st.mapJson = mj;
      verifyManifest(st, mj);
      var jobs = cfg.blocks.map(function (b) {
        var key = blockKey(num(b[0]), num(b[1]));
        return fetch(base + 'maps/' + pid + '/' + key + '.json').then(function (r) {
          if (!r.ok) throw new Error('block ' + key + ' HTTP ' + r.status);
          return r.json();
        }).then(function (d) { indexBlock(st, d); });
      });
      return Promise.all(jobs);
    }).then(function () {
      st.blockCount = Object.keys(st.blocks).length;
      openAtlases(st);
    }).catch(function (e) {
      st.loading = false;
      st.ready = false;
      st.error = String((e && e.message) || e);
    });
  }

  // map.json 必須與綁定逐值相同（manifest binding）：bounds / blocks / id 不符就不畫。
  function verifyManifest(st, mj) {
    var cfg = st.cfg, b = renderBoundsOf(cfg);
    if (num(mj.id) !== num(cfg.pipiMapId)) st.problems.push('map_json_id_' + mj.id);
    if (num(mj.x0) !== num(b.x0) || num(mj.x1) !== num(b.x1) ||
        num(mj.y0) !== num(b.y0) || num(mj.y1) !== num(b.y1)) st.problems.push('map_json_bounds_mismatch');
    var got = (mj.blocks || []).map(function (p) { return num(p[0]) + ',' + num(p[1]); }).sort();
    var want = cfg.blocks.map(function (p) { return num(p[0]) + ',' + num(p[1]); }).sort();
    if (got.join('|') !== want.join('|')) st.problems.push('map_json_blocks_mismatch');
  }

  function indexBlock(st, d) {
    var bx = num(d.bx), by = num(d.by);
    var key = blockKey(bx, by);
    var floorSrc = d.floor || [];
    var floor = new Uint32Array(SPRITES_PER_BLOCK_ROW * BLOCK_CELLS);
    for (var i = 0; i < floor.length; i++) floor[i] = floorSrc[i] | 0;
    var decor = (d.decor || []).map(function (rec) {
      var x = num(rec[0]), y = num(rec[1]), code = num(rec[2]);
      return { lx: spriteLocalX(x, y), ly: spriteLocalY(x, y), code: code };
    });
    // 物件：一次排序（depth = tilePoint.y + layer*3，再 layer/y/x），之後每帧只做可見範圍過濾。
    var src = d.objects || [], n = src.length;
    var tlx = new Int16Array(n), tly = new Int16Array(n), tly2 = new Int16Array(n), tcode = new Uint32Array(n);
    for (i = 0; i < n; i++) {
      var o = src[i], x = num(o[0]), y = num(o[1]), layer = num(o[2]);
      tlx[i] = spriteLocalX(x, y);
      tly[i] = spriteLocalY(x, y);
      tly2[i] = layer;
      tcode[i] = num(o[3]);
    }
    var order = new Array(n);
    for (i = 0; i < n; i++) order[i] = i;
    order.sort(function (a, b) {
      var da = tly[a] + tly2[a] * 3, db = tly[b] + tly2[b] * 3;
      if (da !== db) return da - db;
      if (tly2[a] !== tly2[b]) return tly2[a] - tly2[b];
      if (tly[a] !== tly[b]) return tly[a] - tly[b];
      return tlx[a] - tlx[b];
    });
    var ox = new Int16Array(n), oy = new Int16Array(n), oc = new Uint32Array(n);
    var ol = new Int16Array(n), od = new Float32Array(n), og = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var j = order[i];
      ox[i] = tlx[j]; oy[i] = tly[j]; oc[i] = tcode[j];
      ol[i] = tly2[j]; od[i] = tly[j] + tly2[j] * 3;   // 同 Pipi depth = tilePoint.y + layer*3（block 內 relative art px）
    }
    // 遮擋判定用的「落地深度」：高層物件是一根根垂直堆疊的柱子（同 tx，ty 每上一列 -12、layer +4，
    // 因此 od 不變）。depth = od 會把柱子依 layer 往前推（layer 17 就推前 51 art px ≈ 4 格），
    // 導致站在柱子前方 1–4 格的角色被柱子蓋住。這裡沿堆疊往下找到柱底 layer L0，
    // 還原柱底所在的真正地面深度 og = od + 12 - 3*L0（= 柱底格 (row-col)*12），
    // 只給 paintFront 的「是否在角色前方」判斷用；物件之間仍照 Pipi 的 od 排序繪製。
    var occMap = Object.create(null);
    for (i = 0; i < n; i++) occMap[ox[i] + '|' + oy[i] + '|' + ol[i]] = 1;
    for (i = 0; i < n; i++) {
      var lx0 = ox[i], ly0 = oy[i], ll0 = ol[i];
      while (occMap[lx0 + '|' + (ly0 + 12) + '|' + (ll0 - 4)]) { ly0 += 12; ll0 -= 4; }
      og[i] = od[i] + 12 - 3 * ll0;
    }
    // Pipi 原生通行邊界：block.edges（base64 64x64，bit0 東 / bit1 北）。只用來做客戶端
    // 點擊/路徑預檢與 Pipi 原版一致；不改變 Whale 權威（真正每一步仍由 Whale 判定）。
    var edges = null;
    try {
      if (d.edges) {
        var rawE = atob(d.edges), ue = new Uint8Array(rawE.length);
        for (i = 0; i < rawE.length; i++) ue[i] = rawE.charCodeAt(i);
        edges = ue;
      }
    } catch (e) { edges = null; }
    st.blocks[key] = {
      bx: bx, by: by,
      // block 左上角在等距螢幕座標（art px）
      baseX: (bx + by) * BLOCK_CELLS * SPRITE_PX,
      baseY: (by - bx) * BLOCK_CELLS * (SPRITE_PX / 2),
      floor: floor, decor: decor, ox: ox, oy: oy, oc: oc, ol: ol, od: od, og: og, edges: edges, objCount: n
    };
    for (i = 0; i < floor.length; i++) if (floor[i]) st.atlases[floor[i] >>> 8] = true;
    decor.forEach(function (r) { if (r.code) st.atlases[r.code >>> 8] = true; });
    for (i = 0; i < n; i++) if (oc[i]) st.atlases[oc[i] >>> 8] = true;
  }

  function openAtlases(st) {
    st.atlasIds = Object.keys(st.atlases).map(Number);
    // 綁定明確宣告缺的 atlas（例如 map 4 的 1703）：不建立 Image、不發請求（0 404 / 0 console error），
    // 不計入 loaded；繪製時該 atlas 的 sprite 自然跳過（missingAtlasDraws 計數）。
    var declaredMissing = (st.cfg.missingAtlases || []).map(Number);
    st.missingAtlasIds = st.atlasIds.filter(function (id) { return declaredMissing.indexOf(id) >= 0; });
    var loadIds = st.atlasIds.filter(function (id) { return declaredMissing.indexOf(id) < 0; });
    var total = loadIds.length;
    var done = 0;
    function tick() {
      done++;
      st.atlasesLoaded = done;
      if (done >= total) {
        st.loading = false;
        st.ready = true;
        if (window.__whaleMode && window.__whaleMode.iso && String(window.__whaleMode.mapId) === String(st.mapId)) {
          if (typeof window.__whaleMode.onTerrainReady === 'function') window.__whaleMode.onTerrainReady();
        }
      }
    }
    if (!total) { st.loading = false; st.ready = true; return; }
    loadIds.forEach(function (id) {
      var tries = 0;
      function start() {
        var img = new Image();
        img.onload = function () { st.atlases[id] = img; tick(); };
        img.onerror = function () {
          tries++;
          // 公開站鏈路偶發單一 atlas 連線中斷：重試 2 次（250ms/750ms）後才記警告，避免 transient 失敗
          // 讓地形卡在 atlas_xxx_load_failed（舊碼只試一次，警告文字會一直留在畫面上）。
          if (tries <= 2) { setTimeout(start, 250 * tries); return; }
          st.problems.push('atlas_' + id + '_load_failed');
          tick();
        };
        img.src = st.cfg.assetBase + 'tiles/' + id + '.webp' + (tries ? '?retry=' + tries : '');
        st.atlases[id] = img;
      }
      start();
    });
  }

  // ── 畫布與繪製 ──────────────────────────────────────────────────────────
  function ensureCanvas() {
    var scene = document.getElementById('wb-scene');
    if (!scene) return null;
    var cv = document.getElementById('wb-terrain-canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'wb-terrain-canvas';
      cv.style.position = 'absolute';
      cv.style.left = '0';
      cv.style.top = '0';
      cv.style.display = 'none';
      cv.style.pointerEvents = 'none';
      cv.style.willChange = 'transform';
      // 逐幀由 camera 連續位置換算位移（Pipi subPixelTerrain 同法：整數像素繪製、小數位移交給合成器），
      // 不再用 CSS transition 追趕，避免與 token 的節奏不同步。
      cv.style.transition = 'none';
      scene.appendChild(cv);
    }
    return cv;
  }

  function paintRegion(st, cv, camCol, camRow, ts, W, H, Mpx, dpr, cx, cy) {
    var cfg = st.cfg, b = renderBoundsOf(cfg);
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var cssW = W + 2 * Mpx, cssH = H + 2 * Mpx;
    var devW = Math.round(cssW * dpr), devH = Math.round(cssH * dpr);
    if (cv.width !== devW || cv.height !== devH) { cv.width = devW; cv.height = devH; }
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    cv.style.left = (-Mpx) + 'px';
    cv.style.top = (-Mpx) + 'px';
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.mozImageSmoothingEnabled = false;
    ctx.webkitImageSmoothingEnabled = false;
    ctx.fillStyle = '#0b1118';
    ctx.fillRect(0, 0, cssW, cssH);

    // 世界座標中心與 js/38 的 posOf 相同（m.cx/m.cy），地形與 token 才不會整體偏移。
    var centerX = Mpx + (cx != null ? num(cx) : W / 2), centerY = Mpx + (cy != null ? num(cy) : H / 2);
    // 畫布（含預留邊）在格網空間的範圍：|u+v| <= P、|v-u| <= Q
    var P = cssW / (2 * ts), Q = cssH / ts;
    var camPxX = (camCol + camRow) * ts;
    var camPxY = (camRow - camCol) * (ts / 2);
    var scale = ts / SPRITE_PX;

    var draws = 0, cells = 0, missingAtlas = 0, spanX = cssW / 2, spanY = cssH / 2;

    // 圖集 → 每個可見 sprite 一次 drawImage（nearest neighbor；dest 恆為正方形 ts x ts，不拉伸）
    function drawSprite(code, px, py) {
      if (!code) return;
      var img = st.atlases[code >>> 8];
      if (!img || !img.complete || !img.naturalWidth) { missingAtlas++; return; }
      var idx = code & 0xff;
      ctx.drawImage(img, (idx & 15) * SPRITE_PX, (idx >>> 4) * SPRITE_PX, SPRITE_PX, SPRITE_PX, px, py, ts, ts);
      draws++;
    }

    // ── 1) 地面層：row-major（y 外圈、x 內圈），與皮皮客戶端同順序 ──
    var vLo = Math.ceil(-(P + Q) / 2) - 1, vHi = Math.floor((P + Q) / 2) + 1;
    for (var v = vLo; v <= vHi; v++) {
      var row = camRow + v;
      if (row < b.y0 || row > b.y1) continue;
      var uLo = Math.ceil(Math.max(-P - v, v - Q)) - 1;
      var uHi = Math.floor(Math.min(P - v, v + Q)) + 1;
      for (var u = uLo; u <= uHi; u++) {
        var col = camCol + u;
        if (col < b.x0 || col > b.x1) continue;
        var blk = st.blocks[blockKey(col >> 6, row >> 6)];
        if (!blk) continue;                              // 沒有 block 就沒有地形（不偽造）
        var lx2 = (col - (col >> 6) * 64) << 1;
        var ly = row - (row >> 6) * 64;
        var base = ly * SPRITES_PER_BLOCK_ROW + lx2;
        var sxp = Math.round(centerX + (col + row) * ts - camPxX);
        var syp = Math.round(centerY + (row - col) * (ts / 2) - ts / 2 - camPxY);
        drawSprite(blk.floor[base], sxp - ts, syp);       // x 偶数（格左半）
        drawSprite(blk.floor[base + 1], sxp, syp);        // x 奇數（格右半）
        cells++;
      }
    }

    // 可見範圍内有哪些 block（依格網範圍取，不重複）
    var R = (P + Q) / 2 + 2;
    var bMinX = Math.floor((camCol - R) / BLOCK_CELLS), bMaxX = Math.floor((camCol + R) / BLOCK_CELLS);
    var bMinY = Math.floor((camRow - R) / BLOCK_CELLS), bMaxY = Math.floor((camRow + R) / BLOCK_CELLS);
    var visibleBlocks = [];
    for (var by = bMinY; by <= bMaxY; by++) {
      for (var bx = bMinX; bx <= bMaxX; bx++) {
        var vb = st.blocks[blockKey(bx, by)];
        if (vb) visibleBlocks.push(vb);
      }
    }
    function blockOrigin(blk) {
      return { x: Math.round(centerX + blk.baseX * scale - camPxX), y: Math.round(centerY + blk.baseY * scale - camPxY) };
    }

    // ── 2) decor：全部 floor 之後才貼（同一條 sprite 格線）──
    visibleBlocks.forEach(function (blk) {
      var o = blockOrigin(blk), dec = blk.decor;
      for (var i = 0; i < dec.length; i++) {
        var px = o.x + Math.round(dec[i].lx * scale), py = o.y + Math.round(dec[i].ly * scale);
        if (px < centerX - spanX - ts || px > centerX + spanX || py < centerY - spanY - ts || py > centerY + spanY) continue;
        drawSprite(dec[i].code, px, py);
      }
    });

    // ── 3) objects：整個地面層之後，依 (depth, layer, y, x) 排序逐筆畫 ──
    visibleBlocks.forEach(function (blk) {
      var ox = blk.ox, oy = blk.oy, oc = blk.oc;
      for (var i = 0; i < oc.length; i++) {
        var code = oc[i];
        if (!code) continue;
        var px = Math.round(centerX + blk.baseX * scale - camPxX) + Math.round(ox[i] * scale);
        var py = Math.round(centerY + blk.baseY * scale - camPxY) + Math.round(oy[i] * scale);
        if (px < centerX - spanX - ts || px > centerX + spanX || py < centerY - spanY - ts || py > centerY + spanY) continue;
        drawSprite(code, px, py);
      }
    });

    st.spriteDraws = draws;
    st.cellsDrawn = cells;
    st.missingAtlasDraws = missingAtlas;
    st.lastPaintMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
    st.paintBlocks = visibleBlocks;
    st.paint = { camPxX: camPxX, camPxY: camPxY, ts: ts, Mpx: Mpx, dpr: dpr, W: W, H: H,
      cx: (cx != null ? num(cx) : W / 2), cy: (cy != null ? num(cy) : H / 2) };
    st._frontSig = '';
    return true;
  }

  // ── 對外：鏡頭/夾緊/繪製（由 js/38 updateScenePan 呼叫）─────────────────
  function pan(WB, mapId) {
    var st = stateOf(mapId);
    if (!st) return false;
    var m = WB.metrics || {};
    var W = num(m.w), H = num(m.h);
    if (!W || !H) return false;
    var ts = num(m.ts) || 44;
    var cfg = st.cfg, b = cfg.bounds, rb = renderBoundsOf(cfg);
    var self = WB.self || {};
    var selfX = num(self.x), selfY = num(self.y);
    // 連續鏡頭目標（Pipi walk-smooth：camera 跟 continuous logical position，而不是逐格 tile）。
    var view = WB.view;
    var sx = (view && view.ready && view.camX != null) ? num(view.camX) : selfX;
    var sy = (view && view.ready && view.camY != null) ? num(view.camY) : selfY;
    if (!st.solid) st.solid = largestSolidRect(cfg.blocks, cfg.blockCells, rb);
    var solid = st.solid;

    // 視口在格網空間的半徑：|u+v| <= P0、|v-u| <= Q0 → 每軸半徑 A0
    var A0 = W / (4 * ts) + H / (2 * ts);
    var loX = solid.x0 - 0.5 + A0, hiX = solid.x1 + 0.5 - A0;
    var loY = solid.y0 - 0.5 + A0, hiY = solid.y1 + 0.5 - A0;
    var feasible = loX <= hiX && loY <= hiY;
    var camCol, camRow;
    if (!feasible) {
      camCol = (solid.x0 + solid.x1 + 1) / 2;
      camRow = (solid.y0 + solid.y1 + 1) / 2;
    } else {
      camCol = Math.max(loX, Math.min(hiX, sx));
      camRow = Math.max(loY, Math.min(hiY, sy));
    }
    var camPxX = (camCol + camRow) * ts;
    var camPxY = (camRow - camCol) * (ts / 2);
    var Mpx = 2 * ts;

    WB.iso = {
      mapId: st.mapId, ts: ts, scale: ts / SPRITE_PX, tilePx: SPRITE_PX,
      cellPx: [2 * ts, ts],
      camTile: { x: camCol, y: camRow }, camPx: { x: camPxX, y: camPxY },
      clamp: { minCol: loX, maxCol: hiX, minRow: loY, maxRow: hiY, feasible: feasible },
      solid: solid, bounds: b, coverage: coverageOf(st)
    };
    // 讓舊的鏡頭/邊界診斷欄位在等距模式也有意義（值為格網坐標）。
    WB.cam = { x: camCol, y: camRow, ts: ts };
    WB.cameraClamp = { minX: loX, maxX: hiX, minY: loY, maxY: hiY };
    WB.sceneRect = { x0: solid.x0, x1: solid.x1, y0: solid.y0, y1: solid.y1,
      w: solid.x1 - solid.x0 + 1, h: solid.y1 - solid.y0 + 1 };
    WB.sceneImage = null;
    WB.terrain = {
      mapId: st.mapId, bindingId: cfg.bindingId, bindingVersion: cfg.bindingVersion,
      status: cfg.status, sourceType: cfg.sourceType, pipiMapId: cfg.pipiMapId,
      zone: cfg.zone, zoneSpawn: cfg.zoneSpawn, license: cfg.license, revision: cfg.revision,
      assetBase: cfg.assetBase, projection: cfg.projection, tileSize: cfg.tileSize,
      cellPx: cfg.cellPx, blocks: cfg.blocks.length, tilesets: cfg.tilesets,
      edgesCheck: cfg.edgesCheck, portalsSource: cfg.portalsSource, npcPosSource: cfg.npcPosSource,
      rollbackRef: cfg.rollbackRef,
      boundsPolicy: cfg.boundsPolicy || 'equal_to_map_bounds', bounds: b, renderBounds: rb,
      ready: st.ready, loading: st.loading, error: st.error, problems: st.problems.slice(0),
      missingAtlases: (cfg.missingAtlases || []).slice(0),
      atlases: {
        needed: st.atlasIds.length || num(cfg.tilesets), loaded: st.atlasesLoaded,
        missing: st.missingAtlasIds.length, partial: st.missingAtlasIds.length > 0,
        missingIds: st.missingAtlasIds.slice(0)
      },
      blocksLoaded: st.blockCount, canvas: false,
      sprites: 0, cells: 0, lastPaintMs: 0, paintCam: null
    };

    var cv = ensureCanvas();
    var miss = document.getElementById('wb-scene-missing');
    var gap = document.getElementById('wb-scene-gap');
    if (miss) { miss.style.display = 'none'; }
    if (!cv) return true;
    cv.style.display = 'block';

    if (!st.ready) {
      if (gap) {
        gap.style.display = 'block';
        gap.textContent = st.error
          ? ('皮皮地形載入失敗（' + st.error + '）；碰撞/移動仍由 Whale 權威')
          : ('皮皮地形載入中… 圖集 ' + st.atlasesLoaded + '/' + (st.atlasIds.length || cfg.tilesets) +
             ' · block ' + st.blockCount + '/' + cfg.blocks.length +
             (st.problems.length ? ' · ' + st.problems.join(',') : ''));
      }
      return true;
    }

    // 需要重畫：第一次 / 尺寸或比例變 / 中心變 / 鏡頭偏離已畫範圍。
    // 重畫以整數 tile 為中心（paintRegion 的格網迴圈需要整數），其餘小數位移每幀交給 translate。
    var cx = (m.cx != null) ? num(m.cx) : W / 2;
    var cy = (m.cy != null) ? num(m.cy) : H / 2;
    var need = !st.paint || st.paint.ts !== ts || st.paint.W !== W || st.paint.H !== H ||
      st.paint.cx !== cx || st.paint.cy !== cy ||
      Math.abs(camPxX - st.paint.camPxX) > Mpx * 0.75 || Math.abs(camPxY - st.paint.camPxY) > Mpx * 0.75;
    if (need) {
      var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      paintRegion(st, cv, Math.round(camCol), Math.round(camRow), ts, W, H, Mpx, dpr, cx, cy);
    }
    // 已畫好的地形依鏡頭連續位移做小數平移（無 CSS transition；每幀同一個 transform 不重寫）。
    var dx = st.paint.camPxX - camPxX, dy = st.paint.camPxY - camPxY;
    var tf = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
    if (cv._wbTf !== tf) { cv._wbTf = tf; cv.style.transform = tf; }
    WB.terrain.canvas = true;
    WB.terrain.sprites = st.spriteDraws;
    WB.terrain.cells = st.cellsDrawn;
    WB.terrain.lastPaintMs = Math.round(st.lastPaintMs * 10) / 10;
    WB.terrain.paintCam = { x: st.paint.camPxX, y: st.paint.camPxY };
    WB.terrain.missingAtlasDraws = st.missingAtlasDraws || 0;
    WB.terrain.problems = st.problems.slice(0);

    // 玩家走出有 block 的範圍時明說沒地形（不偽造）
    if (gap) {
      var outside = !(selfX >= rb.x0 && selfX <= rb.x1 && selfY >= rb.y0 && selfY <= rb.y1) ||
        !blockAt(st, selfX, selfY);
      gap.style.display = (outside || st.problems.length) ? 'block' : 'none';
      gap.textContent = outside
        ? ('此處沒有皮皮地形（block 覆蓋 ' + WB.iso.coverage.percent + '%）')
        : (st.problems.length ? ('皮皮地形警告：' + st.problems.join(',')) : '');
    }
    return true;
  }

  function blockAt(st, x, y) {
    return !!st.blocks[blockKey(x >> 6, y >> 6)];
  }

  function coverageOf(st) {
    var b = renderBoundsOf(st.cfg), cell = st.cfg.blockCells;
    var total = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
    return { blocks: st.cfg.blocks.length, cells: st.cfg.blocks.length * cell * cell,
             percent: Math.round(st.cfg.blocks.length * cell * cell / total * 10000) / 100 };
  }

  // ── Pipi 原版可通行邊界（terrain-math.navigation walkable/canStep）────────────────
  function pipiState(mapId) {
    var st = states[String(num(mapId))];
    return (st && st.ready) ? st : null;
  }
  function pipiEdge(st, x, y) {
    if (!st || !isFinite(x) || !isFinite(y)) return -1;
    var bx = Math.floor(x / BLOCK_CELLS), by = Math.floor(y / BLOCK_CELLS);
    var b = st.blocks[blockKey(bx, by)];
    if (!b || !b.edges) return -1;
    var lx = ((x % BLOCK_CELLS) + BLOCK_CELLS) % BLOCK_CELLS;
    var ly = ((y % BLOCK_CELLS) + BLOCK_CELLS) % BLOCK_CELLS;
    var v = b.edges[ly * BLOCK_CELLS + lx];
    return (v == null ? -1 : v);
  }
  function pipiWalkable(st, x, y) {
    if (!st) return false;
    var v = pipiEdge(st, x, y);
    if (v < 0) return false;
    if (v & 3) return true;
    var w = pipiEdge(st, x - 1, y);
    if (w >= 0 && (w & 1)) return true;
    var so = pipiEdge(st, x, y + 1);
    if (so >= 0 && (so & 2)) return true;
    return false;
  }
  function pipiCardinal(st, ax, ay, bx, by, arrows) {
    var dx = bx - ax, dy = by - ay;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
    var ea = pipiEdge(st, ax, ay), eb = pipiEdge(st, bx, by);
    if (ea < 0 || eb < 0) return false;
    var n = arrows ? 8 : 2, e = arrows ? 4 : 1;
    if (dy === -1) return (ea & n) !== 0;
    if (dx === 1) return (ea & e) !== 0;
    if (dy === 1) return (eb & n) !== 0;
    return (eb & e) !== 0;
  }
  function pipiCanStep(st, ax, ay, bx, by, arrows) {
    if (!st) return false;
    if (pipiEdge(st, ax, ay) < 0 || pipiEdge(st, bx, by) < 0) return false;
    var dx = bx - ax, dy = by - ay;
    if (!dx && !dy) return arrows || pipiWalkable(st, bx, by);
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return false;
    if (!dx || !dy) return pipiCardinal(st, ax, ay, bx, by, arrows);
    var hx = bx, hy = ay, vx = ax, vy = by;   // 同 Pipi canStep：斜向必須兩個正交角都可走
    if (pipiEdge(st, hx, hy) < 0 || pipiEdge(st, vx, vy) < 0) return false;
    return pipiCardinal(st, ax, ay, hx, hy, arrows) && pipiCardinal(st, hx, hy, bx, by, arrows) &&
           pipiCardinal(st, ax, ay, vx, vy, arrows) && pipiCardinal(st, vx, vy, bx, by, arrows);
  }
  // 回傳 true/false；地形未就緒或超出 Pipi block → null（未知，交回 Whale 位元，不自行封鎖）。
  function pipiWalkableApi(mapId, x, y) {
    var st = pipiState(mapId);
    if (!st) return null;
    if (pipiEdge(st, x, y) < 0) return null;
    return pipiWalkable(st, x, y);
  }
  function pipiCanStepApi(mapId, ax, ay, bx, by) {
    var st = pipiState(mapId);
    if (!st) return null;
    if (pipiEdge(st, ax, ay) < 0 || pipiEdge(st, bx, by) < 0) return null;
    return pipiCanStep(st, ax, ay, bx, by, false);
  }

  // ── Pipi 式前景遮擋（front overlay）：高層物件（layer>1）在角色面前時蓋住角色像素 ──
  // Pipi native-terrain-client 用 front canvas（z-index 高於角色）畫遮擋列；這裡用同一原則：
  // 角色腳底 depth = project.y（art px），只把 depth > 角色 depth+1 且 layer>1、與角色 sprite
  // bbox 相交的 object 重畫在 overlay 上。如此站在屋後/屋頂格的角色被屋頂遮住，不再像踩在屋頂。
  // （Pipi 另有 houses.json 進入屋內時整組屋頂 cutaway；本機研究素材未含 houses.json，故只做遮擋，
  //  不猜測屋頂群組。）
  function ensureFrontCanvas() {
    var world = document.getElementById('wb-world');
    if (!world) return null;
    var cv = document.getElementById('wb-terrain-front-canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'wb-terrain-front-canvas';
      cv.style.position = 'absolute';
      cv.style.left = '0';
      cv.style.top = '0';
      cv.style.width = '100%';
      cv.style.height = '100%';
      cv.style.pointerEvents = 'none';
      cv.style.zIndex = '2';
      cv.style.display = 'none';
      world.appendChild(cv);
    }
    return cv;
  }
  function hideFront() {
    var cv = document.getElementById('wb-terrain-front-canvas');
    if (!cv) return;
    cv.style.display = 'none';
    cv._sig = '';
  }
  // 角色 sprite 圖檔有大量透明留白（例如 218x163 只看得到 18x59），若用 <img> 的整張
  // bounding rect 當遮擋 clip，會把旁邊不符 depth 的物件也重畫、蓋到其他角色。第一次遇到
  // 每個 src 時掃 alpha 求實際不透明 bbox（natural px），快取在 img 元素上（換幀才重算）。
  function frontSpriteBox(im) {
    var key = im.currentSrc || im.src || '';
    if (im._wbFrontSrc === key && im._wbFrontBox !== undefined) return im._wbFrontBox;
    var nw = im.naturalWidth | 0, nh = im.naturalHeight | 0, box = null;
    if (nw > 0 && nh > 0) {
      try {
        var c = document.createElement('canvas'); c.width = nw; c.height = nh;
        var cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(im, 0, 0);
        var data = cx.getImageData(0, 0, nw, nh).data;
        var x0 = nw, y0 = nh, x1 = -1, y1 = -1;
        for (var y = 0; y < nh; y++) {
          var row = y * nw * 4;
          for (var x = 0; x < nw; x++) {
            if (data[row + x * 4 + 3] > 8) {
              if (x < x0) x0 = x; if (x > x1) x1 = x;
              if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
          }
        }
        if (x1 >= x0) box = { x0: x0, y0: y0, x1: x1 + 1, y1: y1 + 1 };
      } catch (e) { box = null; }
    }
    // 只在圖片真正解碼且量到 alpha 框時才快取：公開站（較慢網路）角色幀剛切換時 naturalWidth=0，
    // 若把 null 依 src 快取，之後同 src 載入完成仍永遠回傳 null（該幀永遠被當無效跳過）；
    // 剛解碼瞬間 drawImage 也可能尚未可讀（掃到空白）→ box=null 同樣不快取，下一幀重掃。
    if (nw > 0 && nh > 0 && box) { im._wbFrontSrc = key; im._wbFrontBox = box; }
    return box;
  }
  // 屋頂透視門檻：前景遮擋物實際蓋住角色不透明像素的比例 ≥60% 視為「人在建築/屋頂下」，
  // 以前景半透明（globalAlpha 0.38）重畫遮擋 sprite，角色可透出；局部遮擋（樹葉/牆角）維持不透明。
  var FRONT_PERSPECTIVE_MIN = 0.6;
  var FRONT_PERSPECTIVE_ALPHA = 0.38;
  // 室內補強（參考 Pipi：角色在屋頂下時呈淡色鬼影、屋頂保持不透明）：大屋屋簷/室內靠邊格
  // 前景覆蓋率落在 50–60%（例如室內 NPC 下方一排約 51–57%），只靠 ≥60% 會讓角色被屋頂裁掉。
  // 50–60% 這一段改用「屋頂延展度」判定：以角色為中心 7×7 格（±3.5 tile）窗內、所有在角色前方
  // 的前景 sprite 不透明覆蓋率 ≥45% 才算室內（連續大屋面：大屋 49–73%，茅草屋 46–82%）；
  // 棕櫚/樹冠邊緣 17–43%（棕櫚 ≤0.40、覆蓋率 50–60% 的樹冠邊緣 ≤0.38），不會被誤判成室內
  // 而維持原本不透明遮擋；樹冠中心（≥45%）本身覆蓋率已 ≥60%，沿用原本規則。
  var FRONT_INDOOR_MIN = 0.5;
  var FRONT_ROOF_WINDOW_TILES = 3.5;
  var FRONT_ROOF_EXTENT_MIN = 0.45;
  // 以角色為中心量測 ±3.5 tile 窗內前景 sprite 的實際不透明像素比例（只取柱底在角色前方者，
  // 與 sel 同一組 sprite 與排序條件；2px 取樣）。只在覆蓋率落在 50–60% 窄帶時呼叫。
  function frontRoofExtent(a, blocks, atlases, ts, mcx, mcy, camPx, scale) {
    var half = Math.round(FRONT_ROOF_WINDOW_TILES * ts);
    var cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    var wx0 = Math.round(cx - half), wy0 = Math.round(cy - half), ww = half * 2, wh = half * 2;
    if (!(ww > 0 && wh > 0) || ww > 1600 || wh > 1600) return 0;
    try {
      var cW = document.createElement('canvas'); cW.width = ww; cW.height = wh;
      var xW = cW.getContext('2d', { willReadFrequently: true });
      xW.imageSmoothingEnabled = false;
      var drew = false;
      for (var bi = 0; bi < blocks.length; bi++) {
        var blk = blocks[bi];
        var bx0s = Math.round(mcx + blk.baseX * scale - camPx.x), by0s = Math.round(mcy + blk.baseY * scale - camPx.y);
        if (bx0s - 4 * ts > wx0 + ww || bx0s + 140 * ts < wx0 || by0s - 34 * ts > wy0 + wh || by0s + 34 * ts < wy0) continue;
        var ox = blk.ox, oy = blk.oy, oc = blk.oc, ol = blk.ol, og = blk.og, baseY = blk.baseY;
        for (var oi = 0; oi < oc.length; oi++) {
          var code = oc[oi];
          if (!code || ol[oi] <= 1) continue;
          if (baseY + og[oi] <= a.depth) continue;
          var px = bx0s + Math.round(ox[oi] * scale);
          if (px + ts <= wx0 || px >= wx0 + ww) continue;
          var py = by0s + Math.round(oy[oi] * scale);
          if (py + ts <= wy0 || py >= wy0 + wh) continue;
          var img = atlases[code >>> 8];
          if (!img || !img.complete || !img.naturalWidth) continue;
          var idx = code & 255;
          xW.drawImage(img, (idx & 15) * SPRITE_PX, (idx >>> 4) * SPRITE_PX, SPRITE_PX, SPRITE_PX, px - wx0, py - wy0, ts, ts);
          drew = true;
        }
      }
      if (!drew) return 0;
      var dW = xW.getImageData(0, 0, ww, wh).data, op = 0, tot = 0;
      for (var yy = 0; yy < wh; yy += 2) {
        for (var xx = 0; xx < ww; xx += 2) {
          tot++;
          if (dW[(yy * ww + xx) * 4 + 3] > 16) op++;
        }
      }
      return tot ? op / tot : 0;
    } catch (e) { return 0; }
  }
  // 在角色 alpha bbox 大小的離屏畫布上，實際量測「角色不透明像素中被 sel 前景 sprite 不透明像素蓋住的比例」。
  // 只在 sig 變更（角色/鏡頭移動）時呼叫，成本限於幾個 ~100×130 px 小畫布。
  function frontOpaqueCoverage(a, sel, atlases, ts) {
    if (!sel.length || !a.im) return 0;
    var ox0 = Math.floor(a.x), oy0 = Math.floor(a.y);
    var cw = Math.max(1, Math.ceil(a.x + a.w - ox0)), ch = Math.max(1, Math.ceil(a.y + a.h - oy0));
    if (cw > 400 || ch > 400) return 0;
    var cA, xA, cO, xO;
    try {
      cA = document.createElement('canvas'); cA.width = cw; cA.height = ch;
      xA = cA.getContext('2d', { willReadFrequently: true });
      xA.drawImage(a.im, a.rrx - ox0, a.rry - oy0, a.rrw, a.rrh);
      cO = document.createElement('canvas'); cO.width = cw; cO.height = ch;
      xO = cO.getContext('2d', { willReadFrequently: true });
      xO.imageSmoothingEnabled = false;
      for (var i = 0; i < sel.length; i++) {
        var s = sel[i], img = atlases[s.code >>> 8];
        if (!img || !img.complete || !img.naturalWidth) continue;
        var idx = s.code & 0xff;
        xO.drawImage(img, (idx & 15) * SPRITE_PX, (idx >>> 4) * SPRITE_PX, SPRITE_PX, SPRITE_PX, s.px - ox0, s.py - oy0, ts, ts);
      }
      var dA = xA.getImageData(0, 0, cw, ch).data, dO = xO.getImageData(0, 0, cw, ch).data;
      var actorPx = 0, hitPx = 0;
      for (var p = 0, n = cw * ch; p < n; p++) {
        if (dA[p * 4 + 3] > 24) { actorPx++; if (dO[p * 4 + 3] > 16) hitPx++; }
      }
      // 取樣無效（圖片尚未真正可繪、或框與實際影格未對齊）回傳 -1，呼叫端沿用上一個已量測判定，
      // 不可當成「沒有被遮擋（0）」而把室內角色畫回不透明屋頂。
      return actorPx >= 24 ? hitPx / actorPx : -1;
    } catch (e) { return -1; }
  }
  function paintFront(wb, mapId) {
    if (!wb || !wb.iso || !wb.metrics) { hideFront(); return; }
    var st = pipiState(mapId);
    if (!st || !st.paintBlocks || !st.paintBlocks.length || !st.ready) { hideFront(); return; }
    var cv = ensureFrontCanvas();
    if (!cv) return;
    var world = document.getElementById('wb-world');
    if (!world) { hideFront(); return; }
    var m = wb.metrics, W = num(m.w), H = num(m.h);
    if (!W || !H) { hideFront(); return; }
    var toks = world.querySelectorAll('#wb-tokens .wb-tok');
    var worldRect = world.getBoundingClientRect();
    var camPx = wb.iso.camPx || { x: 0, y: 0 };
    var ts = num(wb.iso.ts) || 44, scale = ts / SPRITE_PX;
    var mcx = num(m.cx), mcy = num(m.cy);
    var blocks = st.paintBlocks, atlases = st.atlases;
    var loadedAtl = 0;
    for (var aci = 0; aci < atlases.length; aci++) { var ati = atlases[aci]; if (ati && ati.complete && ati.naturalWidth) loadedAtl++; }
    var actors = [], sigParts = [];
    for (var ti = 0; ti < toks.length; ti++) {
      var el = toks[ti];
      if (el.classList.contains('wb-tok-leave')) continue;
      var im = el.querySelector ? el.querySelector('img.wb-body') : null;
      if (!im) continue;
      var tr = el.style.transform || '';
      var mt = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(tr);
      if (!mt) continue;
      var fx = parseFloat(mt[1]), fy = parseFloat(mt[2]);
      var rr = im.getBoundingClientRect();
      var bw = rr.width, bh = rr.height;
      if (!(bw > 0 && bh > 0)) continue;
      var fb = frontSpriteBox(im);
      var nw = im.naturalWidth || 0, nh = im.naturalHeight || 0;
      // 影格換圖瞬間（NPC／角色依 load 事件更新 --wb-npc-nat-h/--wb-class-size），naturalWidth 已更新
      // 但 CSS 尺寸尚未跟上時，rr 與 natural 比例不一致；此時不能量遮擋，沿用上一判定。
      var aspectOk = !!(nw > 0 && nh > 0 && bw > 0 && bh > 0 && Math.abs(bw * nh - bh * nw) <= 0.02 * bh * nw);
      var bx0, by0, bwv, bhv, rrL = rr.left - worldRect.left, rrT = rr.top - worldRect.top;
      if (!fb || !(nw > 0 && nh > 0)) continue; // 幀圖未解碼／量不到 alpha 框：img 尚空，本幀不畫，底層屋頂自然透出
      if (aspectOk) {
        var kx = bw / nw, ky = bh / nh;
        bx0 = rrL + fb.x0 * kx; by0 = rrT + fb.y0 * ky;
        bwv = (fb.x1 - fb.x0) * kx; bhv = (fb.y1 - fb.y0) * ky;
        el._wbRel = { ox: bx0 - rrL, oy: by0 - rrT, w: bwv, h: bhv };
      } else if (el._wbRel) {
        // 比例未跟上（CSS var 尚未更新）：沿用上一有效幀相對 <img> 左上角的 alpha 框，不再用整張 CSS 框。
        bx0 = rrL + el._wbRel.ox; by0 = rrT + el._wbRel.oy; bwv = el._wbRel.w; bhv = el._wbRel.h;
      } else {
        continue; // 尚無可靠幾何：等下一幀有效尺寸再畫
      }
      if (!(bwv > 0 && bhv > 0)) continue;
      if (bx0 > W || by0 > H || bx0 + bwv < 0 || by0 + bhv < 0) continue;
      var depthArt = (fy - mcy + camPx.y) * (SPRITE_PX / ts);
      var box = { x: bx0 - 1, y: by0 - 1, w: bwv + 2, h: bhv + 2, depth: depthArt,
        im: im, rrx: rrL, rry: rrT, rrw: bw, rrh: bh, el: el, nw: nw, fbOk: !!fb, aspectOk: aspectOk };
      actors.push(box);
      // sig 必須包含角色幀 src 與載入狀態：公開站（較慢網路）若在幀尚未解碼時算過一次遮擋，
      // 之後同位置 sig 不變就不重畫，鬼影永遠不會出現（黑暗屋頂蓋住角色）。
      sigParts.push(Math.round(fx * 100), Math.round(fy * 100), Math.round(bx0), Math.round(by0), Math.round(bwv), Math.round(bhv), Math.round(depthArt * 100),
        (im.currentSrc || im.src || ''), (nw > 0 ? 1 : 0), (fb ? 1 : 0));
    }
    var sig = [st.mapId, Math.round(camPx.x * 100), Math.round(camPx.y * 100), ts, W, H, Math.round(mcx * 10), Math.round(mcy * 10), loadedAtl, actors.length, sigParts.join(',')].join('|');
    if (cv._sig === sig && cv.style.display === 'block') return;
    cv._sig = sig;
    var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    cv.style.display = 'block';
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!actors.length) { cv.style.display = 'none'; return; }
    ctx.imageSmoothingEnabled = false;
    ctx.mozImageSmoothingEnabled = false;
    ctx.webkitImageSmoothingEnabled = false;
    function drawFrontSprite(sd) {
      var simg = atlases[sd.code >>> 8];
      if (!simg || !simg.complete || !simg.naturalWidth) return;
      var sidx = sd.code & 0xff;
      ctx.drawImage(simg, (sidx & 15) * SPRITE_PX, (sidx >>> 4) * SPRITE_PX, SPRITE_PX, SPRITE_PX, sd.px, sd.py, ts, ts);
    }
    // 1) 先為每個角色算前景 sprite 清單與是否鬼影（規則不變：覆蓋率 ≥60%，或 50–60% 且屋頂延展 ≥0.45）。
    for (var ai = 0; ai < actors.length; ai++) {
      var a = actors[ai];
      var sel = [];
      for (var bi = 0; bi < blocks.length; bi++) {
        var blk = blocks[bi];
        var bx0s = Math.round(mcx + blk.baseX * scale - camPx.x);
        var by0s = Math.round(mcy + blk.baseY * scale - camPx.y);
        // 粗略 block 螢幕範圍（物件局部座標 0..~160 sprite 格）：太遠的 block 直接跳過
        var bxMin = bx0s - 4 * ts, bxMax = bx0s + 140 * ts, byMin = by0s - 34 * ts, byMax = by0s + 34 * ts;
        if (bxMin > a.x + a.w || bxMax < a.x || byMin > a.y + a.h || byMax < a.y) continue;
        var ox = blk.ox, oy = blk.oy, oc = blk.oc, ol = blk.ol, od = blk.od, og = blk.og, baseY = blk.baseY;
        for (var oi = 0; oi < oc.length; oi++) {
          var code = oc[oi];
          if (!code) continue;
          if (ol[oi] <= 1) continue;
          var dep = baseY + od[oi];
          // 以柱底落地深度判定是否在角色前方（同格或更靠後方的不算遮擋）；排序仍用 Pipi depth dep。
          if (baseY + og[oi] <= a.depth) continue;
          var px = bx0s + Math.round(ox[oi] * scale);
          if (px + ts <= a.x || px >= a.x + a.w) continue;
          var py = by0s + Math.round(oy[oi] * scale);
          if (py + ts <= a.y || py >= a.y + a.h) continue;
          sel.push({ code: code, px: px, py: py, dep: dep, layer: ol[oi], oy: oy[oi], ox: ox[oi] });
        }
      }
      // 跨 block 仍依 Pipi (depth, layer, local y, local x) 全域順序，避免相鄰 block 物件疊錯。
      if (sel.length > 1) sel.sort(function (p, q) {
        if (p.dep !== q.dep) return p.dep - q.dep;
        if (p.layer !== q.layer) return p.layer - q.layer;
        if (p.oy !== q.oy) return p.oy - q.oy;
        return p.ox - q.ox;
      });
      // 屋頂透視：角色被前景物件（屋頂/建物）幾乎整個人蓋住時，把這些前景 sprite 以半透明畫在
      // 角色之上，讓屋內/屋簷下的角色可透過屋頂看到；只局部露出（樹葉、牆角等 <60% 不透明像素被蓋）
      // 維持原本不透明遮擋；離開屋下後 sel 不再覆蓋角色，屋頂自動恢復不透明（底層地形畫布本來就是
      // 不透明的，前景 overlay 只是重畫同一批 sprite）。
      // 幀圖剛切換、尚未解碼（naturalWidth=0）的那一兩幀無法量測遮擋：沿用「這位角色」上一個已量測的
      // 鬼影判定（a.el._wbGhost，必須用 actor 自己的 token；不可用上方建表迴圈殘留的 el，
      // 那是清單最後一個 token，會讓所有 NPC 在換幀未解碼時誤用別人的 false 而畫成不透明屋頂），
      // 解碼後 sig 變更會自動重算。
      if (a.nw > 0 && a.fbOk && a.aspectOk) {
        var occRatio = frontOpaqueCoverage(a, sel, atlases, ts);
        if (occRatio < 0) {
          a.ghost = !!a.el._wbGhost;
        } else {
          a.ghost = !!(occRatio >= FRONT_PERSPECTIVE_MIN ||
              (occRatio >= FRONT_INDOOR_MIN && frontRoofExtent(a, blocks, atlases, ts, mcx, mcy, camPx, scale) >= FRONT_ROOF_EXTENT_MIN));
          a.el._wbGhost = a.ghost;
        }
      } else {
        a.ghost = !!a.el._wbGhost;
      }
      a.sel = sel;
    }
    // 2) 非鬼影角色：在自己的 alpha 框內以不透明（alpha 1）重畫前景 sprite（原本遮擋行為）。
    //    actors 只包含本幀已解碼或持有上一有效相對幾何的角色；未解碼（img 空）與 fallback 整張 CSS 框
    //    都不畫，避免把大量前景不透明地灑到鄰近角色身上（公開站慢網每幀 abort 換圖）。
    for (var ni = 0; ni < actors.length; ni++) {
      var na = actors[ni];
      if (na.ghost) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.floor(na.x), Math.floor(na.y), Math.ceil(na.w), Math.ceil(na.h));
      ctx.clip();
      ctx.globalAlpha = 1;
      for (var nsi = 0; nsi < na.sel.length; nsi++) drawFrontSprite(na.sel[nsi]);
      ctx.restore();
    }
    // 3) 鬼影角色：同一 sprite (code, px, py) 全幀只畫一次 alpha 0.38，裁切到「以它為前景的鬼影角色框聯集」。
    //    舊做法逐 actor 各畫一次 0.38：多個角色/室內 NPC 的 alpha 框重疊時，同一屋頂 sprite 被疊畫 k 次
    //    （1-0.62^k → k=4 時 0.85，看起來幾乎不透明），公開站室內外角色、NPC 靠近時就失去鬼影。
    var ghostMap = {}, ghostKeys = [];
    for (var gi = 0; gi < actors.length; gi++) {
      var ga = actors[gi];
      if (!ga.ghost) continue;
      for (var gsi = 0; gsi < ga.sel.length; gsi++) {
        var gs = ga.sel[gsi];
        var gkey = gs.code + '|' + gs.px + '|' + gs.py;
        var ge = ghostMap[gkey];
        if (!ge) { ge = ghostMap[gkey] = { sp: gs, actors: [] }; ghostKeys.push(gkey); }
        if (ge.actors.indexOf(gi) < 0) ge.actors.push(gi);
      }
    }
    if (ghostKeys.length) {
      ghostKeys.sort(function (k1, k2) {
        var p = ghostMap[k1].sp, q = ghostMap[k2].sp;
        if (p.dep !== q.dep) return p.dep - q.dep;
        if (p.layer !== q.layer) return p.layer - q.layer;
        if (p.oy !== q.oy) return p.oy - q.oy;
        return p.ox - q.ox;
      });
      // 先在離屏層以 alpha 1 畫所有鬼影 sprite（各自裁切到選中它的鬼影角色框），再整層以
      // FRONT_PERSPECTIVE_ALPHA 合成一次：同一像素即使同時被兩個不同屋頂/遮擋 sprite 或
      // 多個鬼影角色清單覆蓋（公開站 雷德斯 140≈兩層 0.38 疊加），也只呈現單層 0.38 透明，
      // 不會累積成近乎不透明。
      var gcv = ghostScratch || (ghostScratch = document.createElement('canvas'));
      if (gcv.width !== cw || gcv.height !== ch) { gcv.width = cw; gcv.height = ch; }
      var gx = gcv.getContext('2d');
      gx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gx.clearRect(0, 0, W, H);
      gx.imageSmoothingEnabled = false;
      gx.globalAlpha = 1;
      for (var gk = 0; gk < ghostKeys.length; gk++) {
        var gEnt = ghostMap[ghostKeys[gk]];
        var gimg = atlases[gEnt.sp.code >>> 8];
        if (!gimg || !gimg.complete || !gimg.naturalWidth) continue;
        var gidx = gEnt.sp.code & 0xff;
        gx.save();
        gx.beginPath();
        for (var gai = 0; gai < gEnt.actors.length; gai++) {
          var gActor = actors[gEnt.actors[gai]];
          gx.rect(Math.floor(gActor.x), Math.floor(gActor.y), Math.ceil(gActor.w), Math.ceil(gActor.h));
        }
        gx.clip();
        gx.drawImage(gimg, (gidx & 15) * SPRITE_PX, (gidx >>> 4) * SPRITE_PX, SPRITE_PX, SPRITE_PX, gEnt.sp.px, gEnt.sp.py, ts, ts);
        gx.restore();
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = FRONT_PERSPECTIVE_ALPHA;
      ctx.drawImage(gcv, 0, 0);
      ctx.restore();
    }
  }

  // 不是皮皮地形圖時清掉殘留（回 2005 / fallback / 未提供地圖）
  function release() {
    var cv = document.getElementById('wb-terrain-canvas');
    if (cv) { cv.style.display = 'none'; cv.style.transform = 'translate(0px,0px)'; cv._wbTf = ''; }
    hideFront();
    var WB = window.__whaleMode;
    if (WB) { WB.iso = null; WB.terrain = null; }
  }

  // 小地圖：只畫 Whale 通行位元（不是皮皮地形圖），避免為小地圖再解一次地形
  function minimap(WB, ctx, cw, ch, wm) {
    if (!wm || !wm.tiles) return null;
    var key = String(WB.mapId);
    var off = mirrors[key];
    if (!off) {
      off = document.createElement('canvas');
      off.width = wm.w;
      off.height = wm.h;
      var octx = off.getContext('2d');
      if (!octx) return null;
      var img = octx.createImageData(wm.w, wm.h);
      for (var x = 0; x < wm.w; x++) {
        for (var y = 0; y < wm.h; y++) {
          var t = wm.tiles[x * wm.h + y];
          var o = (y * wm.w + x) * 4;
          img.data[o] = t ? 104 : 30;
          img.data[o + 1] = t ? 84 : 24;
          img.data[o + 2] = t ? 56 : 18;
          img.data[o + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);
      mirrors[key] = off;
    }
    var scale = Math.min(cw / wm.w, ch / wm.h);
    var ox = (cw - wm.w * scale) / 2, oy = (ch - wm.h * scale) / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, wm.w, wm.h, ox, oy, wm.w * scale, wm.h * scale);
    return function mapPt(x, y) {
      return { x: ox + (num(x) - num(wm.bounds.x0)) * scale, y: oy + (num(y) - num(wm.bounds.y0)) * scale };
    };
  }

  window.WB_PIPI_TERRAIN = {
    handles: handles,
    serverConfirms: serverConfirms,
    config: cfgOf,
    state: stateOf,
    pan: pan,
    front: paintFront,
    release: release,
    minimap: minimap,
    blockKey: blockKey,
    navigation: { edgeRaw: pipiEdge, walkable: pipiWalkable, canStep: pipiCanStep, state: pipiState },
    walkable: pipiWalkableApi,
    canStep: pipiCanStepApi
  };
})();
