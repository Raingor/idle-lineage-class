# Versioned Scene Map Adapter（CLS3 × Whale）— 设计草案

狀態：草案（設計與證據先行，尚無可讀取的 Windows 原始地圖，**未宣稱任何新地圖可用**）。
決策來源：RainGor 2026-12-24 11:55 HKT：「如果 window 裡面有地圖，肯定以 window 的作為基準。whale 要靈活一些。」

## 方向

- 視覺與地圖幾何以**合法可讀、原始比例、版本與使用授權已確認的 Windows Classic 原生地形/區塊/地圖尺寸**為基準。
- Whale 保持權威：移動、碰撞判定、戰鬥、存檔仍以 L1JGO-Whale 為準；Whale 側適配地圖 ID 映射、座標變換、通行/碰撞、NPC/怪物出生點、場景邊界與切換。
- 不把 Class-3 的 1920×1080 單張 `新兵修練場.jpg` 拉伸當作原始地形，也不強求 Windows 對應舊 map 2005。
- 現有 map 2005 場景與玩法在替換前保持可運行；不改既有座標、不硬編碼、不生成/冒用素材、不繞過加密/門禁。

## Adapter / Manifest 契約（versioned）

每張場景一個版本化 manifest 檔（例如 `assets/scenes/<scene_key>/manifest.vN.json`），欄位至少：

| 欄位 | 說明 |
|---|---|
| `version` | manifest 版本號（變更即遞增） |
| `scene_key` | 前端場景鍵（如 `training`） |
| `source_map_id` | Windows Classic 地圖 ID（來源權威） |
| `server_map_id` | Whale map id（可 1:1 或經映射表） |
| `source_evidence` | 來源封包/版本/SHA-256、授權與可讀性證據，含 `readable: true/false` |
| `origin` | 地圖世界原點與格座標換算基準（world x/y ↔ grid x/y） |
| `grid_size` | 寬高格數 |
| `tile_scale` | 每格像素（原比例，不做非等比拉伸） |
| `chunk_bounds` | 各 chunk 的像素/格邊界、相鄰圖塊索引 |
| `walkability` | 通行/碰撞資料來源（Whale tile collision 或原始 tile 檔）與 SHA-256 |
| `spawn_mapping` | Whale NPC/怪物 spawn（map_id、x、y、template）到場景座標的映射與驗證狀態 |
| `camera` | 鏡頭夾緊邊界與比例（沿用 WB_METRICS 校驗） |
| `status` | `verified` / `candidate` / `blocked`（且註明原因） |

Adapter 行為：依 manifest 換算 Whale 事件座標 → 場景像素；以 Whale 權威碰撞/移動結果為真，前端只做呈現同步（走路幀與位移對齊、無滑行、無邊緣漂移）；跨 chunk 需相鄰圖塊皆有可讀素材且邊界連續才可啟用。

## 缺口與 CHECK（2026-12-24）

- **Windows Classic 原生地圖**：離線審計 240 mapFolder / 3,755 s32 / 5,385 til，皆封裝 LCF 不可直接讀取，0 個地圖驗證可導入；未找到 mapFolder 2005。無合法可讀原圖 → 新地圖不可宣稱可用。
- **Mac 舊 TW 封包**：`Lineage Classic_tw/pack/*.lcx`（ZIP 存儲）內 `*.lcf` 加密；`lc-jp-probe` 已證無 keyless 解碼（非壓縮、非固定密鑰串流、10,620 種標準密碼假設 0 命中），不得繞過。
- **Whale 地圖覆蓋**：Whale 共 735 張 map，Class-3 `WB_SCENES` 僅 map 2005 有單張 1920×1080 圖；其餘 734 顯示「此區域尚未提供地圖」。兩套 map ID 映射未建立。
- 解除條件：取得合法可讀的原始 Classic 地形/區塊與其索引、授權/版本證據；再建立 manifest、做本地隔離候選、以真實 Chrome 驗證移動/跨區/碰撞，最後才整合。見 `whale-bridge/signoff/goal-integration-20261224.md` 與 `T-temp/codync-alma-handoff-20261223/cls3-windows-asset-gap-crosscheck-20261224.md`。
