/* pilot 缺圖 NPC 外觀 fallback 白名單（C 提案 P1-b）。資料非 B 自訂，逐字取自 C 的
 * work/C/pilot_npc_fallback.json（sha256 989af1ce2c06c7aa971e6d7416fb211fb34be0a47511817048bff865799718c1）。
 * 只作用於 scope.internal_maps = [53,63,72]，且只換外觀：名牌/身份/對話/功能仍用 Whale 原名，
 * 該 gfx 照樣計入 WB.missingAssets（帶 fallbackId / fallbackSource）。
 * 引用的圖面（assets/npc/2084/）是 repo 內既有素材，不是皮皮原圖（pipi_map_id 仍為 CHECK）。
 * 回退（任一即可）：enabled 改 false、entries 清空、刪掉該 gfx 條目、或移除 index.html 這一行 script。
 */
window.WB_NPC_FALLBACK = {
 "schema": "cls3.pilot_npc_fallback.v1",
 "description": "pilot 三圖（Whale map 53/63/72）缺圖 NPC 的本機技術 fallback 白名單；enabled=false 或 entries=[] 代表不啟用（現行行為＝顯示「缺素材」純文字）。",
 "generated_by": "work/C/tools/gen_pilot_npc_slice.py",
 "generated_at": "2026-12-25",
 "sourceKind": "whale-existing-local-fallback",
 "enabled": true,
 "scope": {
  "internal_maps": [
   53,
   63,
   72
  ],
  "pipi_map_id": "CHECK",
  "note": "只作用於 pilot 三張 Whale 圖；pipi 座標與授權未確認前不得擴大範圍、不得改用皮皮圖像"
 },
 "rules": {
  "appearance_only": true,
  "keep_identity_fields": [
   "npc_key",
   "npc_name",
   "npc_id",
   "function",
   "dialogue_ref"
  ],
  "must_keep_missing_record": true,
  "collision_guard": "same_map_already_uses_fallbackKey → 拒絕 fallback（寧可顯示缺素材）",
  "no_pipi_assets": true,
  "rollback": [
   "把 enabled 改成 false（立即回到「缺素材」純文字，不改圖檔/存檔/伺服器）",
   "或把 entries 清空",
   "或刪掉該 gfx 的條目",
   "或移除載入此 JSON 的前端 hook（js）"
  ]
 },
 "entries": [
  {
   "fallbackId": "pilot-local-2084",
   "gfx": 1619,
   "internal_map_id": 63,
   "npc_id": 70081,
   "npc_name": "巴克休",
   "fallbackKey": "2084",
   "source": "classic:assets/npc/2084/idle_0..3.png + idle_s_0..3.png (4 幀＋4 影子幀, canvas 68x71)",
   "sourcePath": "idle-lineage-class-3/assets/npc/2084/",
   "sourceSha256": {
    "idle_0.png": "993cdb5ec29130d4d18a2d27036fe1006861601b7eefb0bafc29c1b6315a2199",
    "meta.json": "8651e26ab0d05ff635fdcfbe88a9a58faf2a57507c76062069ce907017ccaee8"
   },
   "isExistingRepoAsset": true,
   "rights": "既有 repo 素材（idle-lineage-class-3 commit 123c6a0cc；js/11-world-map.js:1845 註記「业主授权导入」）：本機合法可用；NOT pipi artwork；本專項未下載任何皮皮圖像",
   "evidence": "L1JGO-Whale/data/yaml/spawn_list.yaml(npc_id=70081,map_id=63); npc_list.yaml(gfx_id=1619,impl=L1Merchant); idle-lineage-class-3/assets/npc/1619 不存在; js/11-world-map.js:1845(NPC_SPR 2084); git show 123c6a0cc; work/C/pilot/pilot_npc_walk_evidence.json",
   "approvedBy": "RainGor 2026-12-25 23:33 CST 指令（可用既有合法本機素材做本機 fallback 試點；不進 Git、不上架、不部署）",
   "status": "candidate",
   "displayNote": "外觀暫代：訓練稻草人 2084；名牌仍顯示「巴克休」，副標必須寫 fallback→2084（缺原圖）",
   "mustNot": [
    "不得標成皮皮原圖",
    "不得寫進 asset_source 當原素材",
    "不得寫進 MapBinding/皮皮座標欄位"
   ]
  }
 ]
};
