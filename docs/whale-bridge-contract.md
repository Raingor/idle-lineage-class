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
