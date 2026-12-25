# Classic 前端 ↔ Whale 橋接最小契約（adapter v1）

範圍：`idle-lineage-class-3` 既有前端只做「接口隔離」，不模擬服務端結算。
實作：`js/37-whale-bridge-adapter.js`（掛載為 `window.ClassicWhaleBridge`）。

## 掛接方式

由主線 Whale 橋接（`tiantang-game-cls/whale-bridge`）在頁面載入後、玩家進場前注入：

```js
window.whaleBridge = {
  // 必要：所有請求都經此函式送往權威 L1JGO-Whale 橋接端
  invoke(method, payload) => Promise<{ ok: boolean, ... }>,
  // 選用：橋接端主動推送（loginState / character / combat / drop / log / save）
  on(event, handler) => void | (() => void)
};
```

未注入時 `window.ClassicWhaleBridge.status()` 回傳
`{ attached: false, protocol: 'classic-whale-bridge-adapter/v1', mode: 'local-save' }`，
所有方法回 `{ ok:false, unavailable:true, bridge:'absent', reason:'whale-bridge-not-attached', method }`；
前端仍維持原本單機 localStorage 存檔，不假造遠端成功。

## 方法與 payload（adapter 轉呼 `invoke(method, payload)`）

| method | payload | 期望回傳（最小） |
|---|---|---|
| `login` | `{ account?, password?, token? }` | `{ ok, session, characterSlots[] }` |
| `listCharacters` | `{ session }` | `{ ok, characters[] }` |
| `createCharacter` | `{ session, slot, name, cls, gender, stats }` | `{ ok, character }` |
| `selectCharacter` | `{ session, slot }` | `{ ok, character }` |
| `moveTo` | `{ session, x, y, map }` | `{ ok, character:{x,y,map} }` |
| `interactNpc` | `{ session, npcId, action? }` | `{ ok, npc, dialog? }` |
| `attackMob` | `{ session, mobUid }` | `{ ok, combatEvent }` |
| `castSkill` | `{ session, skillId, targetUid? }` | `{ ok, mp, damage, effects[] }` |
| `pickUpDrop` | `{ session, dropUid }` | `{ ok, item }` |
| `saveGame` | `{ session }` | `{ ok, savedAt }` |

## 邊界

- 會話／角色／移動／怪物／NPC／戰鬥／技能／掉落／存檔的權威資料一律由 Whale 端提供；
  前端 adapter 只負責轉送，不自行扣血、扣魔、掉落或改寫角色狀態。
- 橋接端 transport 可用 HTTP/WS 或 postMessage，細節由 `whale-bridge` 決定；前端只依賴上表。
- 主線整合時再把既有單機流程逐域切到 adapter；本輪不改既有登入／選角／創角／背包／聊天流程。

## 主線整合：橋接模式（js/38-whale-bridge-mode.js，已實作）

`38-whale-bridge-mode.js` 在 `window.ClassicWhaleBridge.isAttached() === true`（即由 whale-bridge `/play/` 宿主注入 `window.whaleBridge`）時啟用；直接開 `/classic/` 的單機模式完全不啟動、原 localStorage 流程不變。

橋接模式下沿用既有畫面，只把資料源換成 Whale（經 adapter `invoke(method,payload)`）：

| 既有 UI | adapter 方法 | Whale 權威來源 |
|---|---|---|
| 主選單「開始遊戲」→ 登入卡（account/password） | `login` | `C_LOGIN` → `S_LOGIN_CHECK` / `S_CharAmount` / `S_CharPacks` |
| 既有 `#load-select-panel` 角色格／資訊欄 | `listCharacters` | 角色列表封包（slot = 清單索引） |
| 既有 `#creation-panel` 創角（名稱欄＋Whale 職業配點表） | `createCharacter` | `C_CreateChar` → `S_CreateCharCheck` / `S_NewCharPacket` |
| 「進入遊戲」 | `selectCharacter` | `C_EnterWorld` → 角色/世界/實體/背包/技能快照 |
| 世界畫面點空地（新增 `#wb-world` 疊在既有 `#battle-view` 內） | `moveTo` | `C_Move` → `selfMove`（橋接節流鏡像，reject 以 `S_OwnCharPack` 校正） |
| 點 NPC token | `interactNpc` | `C_Dialog` → `S_HYPERTEXT`（顯示 htmlId/data） |
| 選取怪物 token → 「攻擊」 | `attackMob` | `C_Attack` → `S_Attack` / `S_HPMeter` / `S_DoActionGFX` |
| 右側「技能」分頁（`S_AddSkill` 清單）→ 施放 | `castSkill` | `C_UseSpell` → `S_MpUpdate` / `S_Attack(action=18)` / `S_RangeSkill` / `S_SkillSoundGFX` |
| 右側「道具」分頁（Whale 背包）→ 丟棄1 / 點地面物品 | `dropItem` / `pickUpDrop` | `C_Drop` → `S_PUT_OBJECT(kind=item)`；`C_Get` → `S_RemoveObject` + `S_AddItem`/`S_ChangeItemUse` |
| 世界頻道輸入列 | `chat` | `C_Chat` → `S_Say`/`S_Message` |
| 存檔按鈕／統計分頁 | `saveGame` | 斷線存檔→重連讀回（Whale `handleDisconnect` 寫 DB） |
| 登出 | `logout` | `C_Quit` + 斷線存檔 |

前端只做三件事：(1) 送 RPC；(2) 把 Whale push 事件（`status/hp/mp/exp/entity/move/selfMove/attack/rangeSkill/action/effect/hpMeter/skillList/inventory/itemAdd/itemRemove/itemCount/hypertext/serverMessage/chat/...`）畫到既有 HUD 與世界 token；(3) CSS 動畫（lunge/hit/ring/float damage）用的是 Whale 封包裡的 `damage`，不自行擲骰、不扣血扣魔、不掉落、不寫存檔。所在地座標在移動期間是橋接 `selfMove` 的鏡像預測；存檔／登入後坐標來自 Whale DB 讀回。

已知未接入 Whale 的單機分頁（裝備/武器/防具/社交/血盟/設定、收藏、自動販賣、黑市、回村、瞬移、復活、單機地圖切換、角色刪除、存檔匯入/匯出）在橋接模式只顯示「未接入」訊息或停用，不呼叫單機結算。

## 斷線／重連契約（P2-02，已實作並驗證）

- 每個瀏覽器 WebSocket 連線 = 一個獨立 Whale session（bridge `handleWS` 一對一建立 TCP 連線）。
- WS 斷線時：`play/adapter.js` 立即把該連線所有 pending RPC 以 `{ ok:false, error:"bridge_ws_disconnected" }` 結束（不再永久 pending）；bridge 關閉 Whale TCP，Whale 執行斷線存檔（DB 落盤）。
- 重連：下一次 `invoke` 時 adapter 自動重建 WS（約 3 秒內重試），但新 WS 是新的 Whale session，**未登入**；任何 gameplay RPC 會回 `{ ok:false, error:"not_logged_in" }`。
- 前端引導（`js/38-whale-bridge-mode.js`）：in-world 時收到 transport `{connected:false}` 或任何 RPC 回 `not_logged_in` / `bridge_ws_unavailable` / `bridge_ws_disconnected`，顯示阻塞式提示 `#wb-reconnect-overlay`（「與伺服器連線中斷」／「已重新連線，請重新登入」），點「重新登入」回到登入卡（保留帳號預填，密碼永不寫入任何儲存）；選角畫面遇到 `not_logged_in` 直接回登入卡並提示。
- 存檔不丟：重新登入後由 Whale 讀回斷線前座標／等級／exp／金幣／背包／裝備（見 `stability/P2-02-P2-05-reconnect.json` 與 `gameplay/run-local-core.json` T11/T12）。
- 驗證方式（P2-05）：以頁面 runtime 捕獲真正的 `WebSocket` 並呼叫 `close()` 中斷現有測試會話（不使用 `setOffline` 模擬），觀察提示、重新登入、資料一致與可再走動。
