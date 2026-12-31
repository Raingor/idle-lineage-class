/* 本機私有外觀覆蓋層（js/48）— 只做「缺圖」時的補位，不覆蓋既有 assets/anim 或 assets/npc。
 * 由 research/pipi-appearance/tools/gen-local-js.mjs 產生（資料：research/pipi-appearance/sources.json）。
 * 圖片檔不在 Git：只在 research/pipi-appearance/（本機 symlink research/，HTTP /classic/research/pipi-appearance/...）。
 * 來源：Pipi 公開前端 https://pipilineage.com/motion-catalog.json?v=3.4.797 與 monster-art-corrections.js（2026-12-30 取得）；
 *       NPC 為 Pipi 公開 /assets/village-npc-v363/<gfx>.png（2026-12-30 取得）。
 * 授權：RainGor 2026-12-30 授權本機私有用途研究/顯示；不得入 Git、不得公開、不得部署。
 * 回退：把本檔 enabled 改 false、或刪掉 index.html 這一行，並可一併移除 js/38 的 local hooks（回到顯示「缺怪物素材/缺素材」）。
 * 只按 name 或 gfx 精確對應（見每筆 level/evidence）；gfx 不同者標 CHECK；無公開來源者一律不補。 */
window.WB_LOCAL_APPEARANCE = {
 "schema": "cls3.local_appearance.v1",
 "generatedAt": "2026-12-30",
 "enabled": true,
 "base": "research/pipi-appearance/",
 "rights": "RainGor 2026-12-30 授權本機私有用於外觀研究顯示；圖片只在 research/pipi-appearance/，不入 Git、不公開、不部署。",
 "sourceCatalog": "https://pipilineage.com/motion-catalog.json?v=3.4.797",
 "sourceCorrections": "https://pipilineage.com/monster-art-corrections.js",
 "mobs": {
  "布拉伯": {
   "dirKey": "research/pipi-appearance/anim/g31",
   "sourceGfx": 31,
   "sourceName": "布拉伯",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/31/m.af1b07f0b7.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/31/m.af1b07f0b7.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (name differs for 史萊姆)",
   "evidence": "gfx-exact：Whale gfx 31 == Pipi catalog gfxId 31（Pipi 目錄名 布拉伯/變形怪/遺忘之島變形怪，motion name=slime）。Whale map0 史萊姆與 map53 布拉伯共用 gfx31，故同用此 sprites；名稱非完全一致（史萊姆 vs 布拉伯）已註記。"
  },
  "史萊姆": {
   "dirKey": "research/pipi-appearance/anim/g31",
   "sourceGfx": 31,
   "sourceName": "布拉伯",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/31/m.af1b07f0b7.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/31/m.af1b07f0b7.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (name differs for 史萊姆)",
   "evidence": "gfx-exact：Whale gfx 31 == Pipi catalog gfxId 31（Pipi 目錄名 布拉伯/變形怪/遺忘之島變形怪，motion name=slime）。Whale map0 史萊姆與 map53 布拉伯共用 gfx31，故同用此 sprites；名稱非完全一致（史萊姆 vs 布拉伯）已註記。"
  },
  "安普": {
   "dirKey": "research/pipi-appearance/anim/g1152",
   "sourceGfx": 1152,
   "sourceName": "安普",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1152/m.bb29b794db.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1152/m.bb29b794db.json",
   "fetchedAt": "2026-12-30",
   "level": "name-exact (gfx differs)",
   "evidence": "name-exact：Whale map53 安普 名稱與 Pipi catalog 安普 完全相同；gfx 不同（Whale 3912 vs Pipi 1152），標 CHECK 待人工確認。"
  },
  "安普長老": {
   "dirKey": "research/pipi-appearance/anim/g1158",
   "sourceGfx": 1158,
   "sourceName": "安普長老",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1158/m.bd9782f489.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1158/m.bd9782f489.json",
   "fetchedAt": "2026-12-30",
   "level": "name-exact (gfx differs)",
   "evidence": "name-exact：名稱完全相同；gfx 不同（Whale 3926 vs Pipi 1158），標 CHECK。"
  },
  "穴居人": {
   "dirKey": "research/pipi-appearance/anim/g1614",
   "sourceGfx": 1614,
   "sourceName": "穴居人",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1614/m.839c878584.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1614/m.839c878584.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "卡司特": {
   "dirKey": "research/pipi-appearance/anim/g255",
   "sourceGfx": 255,
   "sourceName": "卡司特",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/255/m.ef28ce64de.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/255/m.ef28ce64de.json",
   "fetchedAt": "2026-12-30",
   "level": "name-exact (gfx differs)",
   "evidence": "name-exact：名稱完全相同；gfx 不同（Whale 3928 vs Pipi 255），標 CHECK。"
  },
  "卡司特王": {
   "dirKey": "research/pipi-appearance/anim/g257",
   "sourceGfx": 257,
   "sourceName": "卡司特王",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/257/m.ea70bc6104.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/257/m.ea70bc6104.json",
   "fetchedAt": "2026-12-30",
   "level": "name-exact (gfx differs)",
   "evidence": "name-exact：名稱完全相同；gfx 不同（Whale 3930 vs Pipi 257），標 CHECK。"
  },
  "海葵": {
   "dirKey": "research/pipi-appearance/anim/g1586",
   "sourceGfx": 1586,
   "sourceName": "海葵",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1586/m.0230064b8e.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1586/m.0230064b8e.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact（Pipi monster-art-corrections.js 補丁條目；原版不走路，sets walk=idle）"
  },
  "寇拉坎": {
   "dirKey": "research/pipi-appearance/anim/g1628",
   "sourceGfx": 1628,
   "sourceName": "寇拉坎",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1628/m.2866d47ba5.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1628/m.2866d47ba5.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "水母": {
   "dirKey": "research/pipi-appearance/anim/g1636",
   "sourceGfx": 1636,
   "sourceName": "水母",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1636/m.0a351bf516.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1636/m.0a351bf516.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (伊娃水母 name differs)",
   "evidence": "gfx-exact：Whale gfx 1636 == Pipi corrections gfxId 1636（Pipi 名 水母）；伊娃水母 亦為 gfx 1636，按 gfx 精確對應。"
  },
  "伊娃水母": {
   "dirKey": "research/pipi-appearance/anim/g1636",
   "sourceGfx": 1636,
   "sourceName": "水母",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1636/m.0a351bf516.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1636/m.0a351bf516.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (伊娃水母 name differs)",
   "evidence": "gfx-exact：Whale gfx 1636 == Pipi corrections gfxId 1636（Pipi 名 水母）；伊娃水母 亦為 gfx 1636，按 gfx 精確對應。"
  },
  "蟹人": {
   "dirKey": "research/pipi-appearance/anim/g1610",
   "sourceGfx": 1610,
   "sourceName": "蟹人",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1610/m.18234ad8a6.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1610/m.18234ad8a6.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "鯊魚": {
   "dirKey": "research/pipi-appearance/anim/g1644",
   "sourceGfx": 1644,
   "sourceName": "鯊魚",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1644/m.ab0bca5dfd.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1644/m.ab0bca5dfd.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "海星": {
   "dirKey": "research/pipi-appearance/anim/g1646",
   "sourceGfx": 1646,
   "sourceName": "海星",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1646/m.47ed6539c9.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1646/m.47ed6539c9.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "希爾黛斯": {
   "dirKey": "research/pipi-appearance/anim/g4017",
   "sourceGfx": 4017,
   "sourceName": "希爾黛斯",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/4017/m.664afa943f.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/4017/m.664afa943f.json",
   "fetchedAt": "2026-12-30",
   "level": "name-exact (gfx differs)",
   "evidence": "name-exact：名稱完全相同；gfx 不同（Whale 1603 vs Pipi 4017），標 CHECK。"
  },
  "龍龜": {
   "dirKey": "research/pipi-appearance/anim/g1649",
   "sourceGfx": 1649,
   "sourceName": "龍龜",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1649/m.906de046d0.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1649/m.906de046d0.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "伊萊克頓": {
   "dirKey": "research/pipi-appearance/anim/g1616",
   "sourceGfx": 1616,
   "sourceName": "伊萊克頓",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1616/m.6a58885413.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1616/m.6a58885413.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "奎斯坦修": {
   "dirKey": "research/pipi-appearance/anim/g1632",
   "sourceGfx": 1632,
   "sourceName": "奎斯坦修",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1632/m.a6266a5d63.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1632/m.a6266a5d63.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "人魚": {
   "dirKey": "research/pipi-appearance/anim/g1626",
   "sourceGfx": 1626,
   "sourceName": "人魚",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1626/m.cbe6d0619c.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1626/m.cbe6d0619c.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (受詛咒的人魚 name differs)",
   "evidence": "gfx-exact：Whale gfx 1626 == Pipi catalog gfxId 1626（Pipi 名 人魚）。受詛咒的人魚 名稱非完全一致但 gfx 精確相同，已註記。"
  },
  "受詛咒的人魚": {
   "dirKey": "research/pipi-appearance/anim/g1626",
   "sourceGfx": 1626,
   "sourceName": "人魚",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1626/m.cbe6d0619c.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1626/m.cbe6d0619c.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (受詛咒的人魚 name differs)",
   "evidence": "gfx-exact：Whale gfx 1626 == Pipi catalog gfxId 1626（Pipi 名 人魚）。受詛咒的人魚 名稱非完全一致但 gfx 精確相同，已註記。"
  },
  "魚": {
   "dirKey": "research/pipi-appearance/anim/g1634",
   "sourceGfx": 1634,
   "sourceName": "魚",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1634/m.430af1a90e.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1634/m.430af1a90e.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact（Pipi corrections 魚 gfx1634；原版無攻擊動作）"
  }
 },
 "mobsByGfx": {
  "31": {
   "dirKey": "research/pipi-appearance/anim/g31",
   "sourceGfx": 31,
   "sourceName": "布拉伯",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/31/m.af1b07f0b7.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/31/m.af1b07f0b7.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (name differs for 史萊姆)",
   "evidence": "gfx-exact：Whale gfx 31 == Pipi catalog gfxId 31（Pipi 目錄名 布拉伯/變形怪/遺忘之島變形怪，motion name=slime）。Whale map0 史萊姆與 map53 布拉伯共用 gfx31，故同用此 sprites；名稱非完全一致（史萊姆 vs 布拉伯）已註記。"
  },
  "1586": {
   "dirKey": "research/pipi-appearance/anim/g1586",
   "sourceGfx": 1586,
   "sourceName": "海葵",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1586/m.0230064b8e.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1586/m.0230064b8e.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact（Pipi monster-art-corrections.js 補丁條目；原版不走路，sets walk=idle）"
  },
  "1610": {
   "dirKey": "research/pipi-appearance/anim/g1610",
   "sourceGfx": 1610,
   "sourceName": "蟹人",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1610/m.18234ad8a6.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1610/m.18234ad8a6.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1614": {
   "dirKey": "research/pipi-appearance/anim/g1614",
   "sourceGfx": 1614,
   "sourceName": "穴居人",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1614/m.839c878584.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1614/m.839c878584.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1616": {
   "dirKey": "research/pipi-appearance/anim/g1616",
   "sourceGfx": 1616,
   "sourceName": "伊萊克頓",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1616/m.6a58885413.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1616/m.6a58885413.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1626": {
   "dirKey": "research/pipi-appearance/anim/g1626",
   "sourceGfx": 1626,
   "sourceName": "人魚",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1626/m.cbe6d0619c.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1626/m.cbe6d0619c.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (受詛咒的人魚 name differs)",
   "evidence": "gfx-exact：Whale gfx 1626 == Pipi catalog gfxId 1626（Pipi 名 人魚）。受詛咒的人魚 名稱非完全一致但 gfx 精確相同，已註記。"
  },
  "1628": {
   "dirKey": "research/pipi-appearance/anim/g1628",
   "sourceGfx": 1628,
   "sourceName": "寇拉坎",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1628/m.2866d47ba5.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1628/m.2866d47ba5.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1632": {
   "dirKey": "research/pipi-appearance/anim/g1632",
   "sourceGfx": 1632,
   "sourceName": "奎斯坦修",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1632/m.a6266a5d63.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1632/m.a6266a5d63.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1634": {
   "dirKey": "research/pipi-appearance/anim/g1634",
   "sourceGfx": 1634,
   "sourceName": "魚",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1634/m.430af1a90e.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1634/m.430af1a90e.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact（Pipi corrections 魚 gfx1634；原版無攻擊動作）"
  },
  "1636": {
   "dirKey": "research/pipi-appearance/anim/g1636",
   "sourceGfx": 1636,
   "sourceName": "水母",
   "sourceKind": "corrections",
   "v2": "/assets/motion-v2/1636/m.0a351bf516.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1636/m.0a351bf516.json",
   "fetchedAt": "2026-12-30",
   "level": "gfx-exact (伊娃水母 name differs)",
   "evidence": "gfx-exact：Whale gfx 1636 == Pipi corrections gfxId 1636（Pipi 名 水母）；伊娃水母 亦為 gfx 1636，按 gfx 精確對應。"
  },
  "1644": {
   "dirKey": "research/pipi-appearance/anim/g1644",
   "sourceGfx": 1644,
   "sourceName": "鯊魚",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1644/m.ab0bca5dfd.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1644/m.ab0bca5dfd.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1646": {
   "dirKey": "research/pipi-appearance/anim/g1646",
   "sourceGfx": 1646,
   "sourceName": "海星",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1646/m.47ed6539c9.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1646/m.47ed6539c9.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  },
  "1649": {
   "dirKey": "research/pipi-appearance/anim/g1649",
   "sourceGfx": 1649,
   "sourceName": "龍龜",
   "sourceKind": "catalog",
   "v2": "/assets/motion-v2/1649/m.906de046d0.json",
   "sourceUrl": "https://pipilineage.com/assets/motion-v2/1649/m.906de046d0.json",
   "fetchedAt": "2026-12-30",
   "level": "name+gfx-exact",
   "evidence": "name-exact + gfx-exact"
  }
 },
 "npcs": {
  "234": {
   "key": "px234",
   "folder": "village-234",
   "localPath": "research/pipi-appearance/npc/village-234/idle_0.png",
   "width": 95,
   "height": 95,
   "source": "/assets/village-npc-v363/234.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v363/234.gif",
   "sha256": "717acee79890bcf71860e566ccf89fb2f3a7b7a837bd6aae25e5ed353caec3fd",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "夢娜"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 234"
  },
  "695": {
   "key": "px695",
   "folder": "village-695",
   "localPath": "research/pipi-appearance/npc/village-695/idle_0.png",
   "width": 95,
   "height": 95,
   "source": "/assets/village-npc-v3414/695.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/695.gif",
   "sha256": "ca5273bb11c037a2c8af14a41d5a354a417fa679242dee7fcb350baeb162d6b0",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "瑟琳娜"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 695"
  },
  "697": {
   "key": "px697",
   "folder": "village-697",
   "localPath": "research/pipi-appearance/npc/village-697/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/697.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/697.gif",
   "sha256": "4c4812450f2ffdb79910f517b1edfd7e405dbbf16151ec040bd0cf1612b510ad",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "詹森"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 697"
  },
  "704": {
   "key": "px704",
   "folder": "village-704",
   "localPath": "research/pipi-appearance/npc/village-704/idle_0.png",
   "width": 23,
   "height": 57,
   "source": "/assets/village-npc-lingo/457-front.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-lingo/457-front.png",
   "sha256": "452bca3d6422871f48c9a6a27f504a1a49942ca1aabd346f51de20b6d1eb22af",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "林果"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 704"
  },
  "705": {
   "key": "px705",
   "folder": "village-705",
   "localPath": "research/pipi-appearance/npc/village-705/idle_0.png",
   "width": 95,
   "height": 95,
   "source": "/assets/village-npc-v3414/695.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/695.gif",
   "sha256": "ca5273bb11c037a2c8af14a41d5a354a417fa679242dee7fcb350baeb162d6b0",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "芬"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 705"
  },
  "706": {
   "key": "px706",
   "folder": "village-706",
   "localPath": "research/pipi-appearance/npc/village-706/idle_0.png",
   "width": 95,
   "height": 100,
   "source": "/assets/village-npc-v3414/706.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/706.gif",
   "sha256": "615da177d9ac821b02251c19c6b421ed539f236a8e72181ac4f207527c269541",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "茱迪思"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 706"
  },
  "725": {
   "key": "px725",
   "folder": "village-725",
   "localPath": "research/pipi-appearance/npc/village-725/idle_0.png",
   "width": 25,
   "height": 44,
   "source": "/assets/village-npc-all/725.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-all/725.png",
   "sha256": "9c3c2be87d2622476c94b39c51e3470c4e210ce2595fdaf225d27f143b704d41",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "庫德"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 725"
  },
  "727": {
   "key": "px727",
   "folder": "village-727",
   "localPath": "research/pipi-appearance/npc/village-727/idle_0.png",
   "width": 25,
   "height": 44,
   "source": "/assets/village-npc-all/725.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-all/725.png",
   "sha256": "9c3c2be87d2622476c94b39c51e3470c4e210ce2595fdaf225d27f143b704d41",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "多瑪"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 727"
  },
  "800": {
   "key": "px800",
   "folder": "village-800",
   "localPath": "research/pipi-appearance/npc/village-800/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/800.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/800.gif",
   "sha256": "2da2b8badcd7cccfdb14b92427cc6fd1b69fcb8d5a0ea542150e3f2cc803bd1a",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "競技場入場管理員",
    "徽章販賣員"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 800"
  },
  "916": {
   "key": "px916",
   "folder": "village-916",
   "localPath": "research/pipi-appearance/npc/village-916/idle_0.png",
   "width": 24,
   "height": 55,
   "source": "/assets/village-npc-all/916.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-all/916.png",
   "sha256": "09d44ce38b905e95f00230efff530c90094d847aecc2176b68b44bc279775ae9",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "巴尼亞"
   ],
   "maps": [
    "2005"
   ],
   "short": "Pipi village-npc 916"
  },
  "940": {
   "key": "px940",
   "folder": "village-940",
   "localPath": "research/pipi-appearance/npc/village-940/idle_0.png",
   "width": 29,
   "height": 56,
   "source": "/assets/village-npc-v363/940.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v363/940.png",
   "sha256": "005ff0e7c4ab0f9d73a669b8e54ce827dbbfcd3add1d3c96776900335c0c8ecf",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "莉莉",
    "小柯",
    "預言者"
   ],
   "maps": [
    "0 莉莉",
    "2005 小柯/預言者"
   ],
   "short": "Pipi village-npc 940"
  },
  "981": {
   "key": "px981",
   "folder": "village-981",
   "localPath": "research/pipi-appearance/npc/village-981/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/981.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/981.gif",
   "sha256": "eddf1e16dacc2ac95e1a0de1ab63f91f07690707a27473c3ccc78fbb758a6ee7",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "連"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 981"
  },
  "983": {
   "key": "px983",
   "folder": "village-983",
   "localPath": "research/pipi-appearance/npc/village-983/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/983.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/983.gif",
   "sha256": "bf3c4b9b9611dd628cfb25d1631e064706c18edbf56069289bcf6c47f01502a9",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "法林"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 983"
  },
  "984": {
   "key": "px984",
   "folder": "village-984",
   "localPath": "research/pipi-appearance/npc/village-984/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/984.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/984.gif",
   "sha256": "f82daeb699a0f812ab1a7496290754f82c839d104a2b0f203e6debe2aa60e0f5",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "凱瑟"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 984"
  },
  "988": {
   "key": "px988",
   "folder": "village-988",
   "localPath": "research/pipi-appearance/npc/village-988/idle_0.png",
   "width": 104,
   "height": 86,
   "source": "/assets/village-npc-v3414/988.gif",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v3414/988.gif",
   "sha256": "e02a516cb2f0803c12d950bef7aa14b99a282134dcd02232e59a52b7aecbc602",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "拉達"
   ],
   "maps": [
    "0"
   ],
    "idleFrames": [
    3,
    4,
    5,
    6,
    7
   ],
   "short": "Pipi village-npc 988"
  },
  "1510": {
   "key": "px1510",
   "folder": "village-1510",
   "localPath": "research/pipi-appearance/npc/village-1510/idle_0.png",
   "width": 33,
   "height": 58,
   "source": "/assets/village-npc-v363/6377.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v363/6377.png",
   "sha256": "8d547859c50c3cb5a37558a63c505b5421fb247c71eb24666be0ea8e24c57086",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "傑諾"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 1510"
  },
  "2143": {
   "key": "px2143",
   "folder": "village-2143",
   "localPath": "research/pipi-appearance/npc/village-2143/idle_0.png",
   "width": 27,
   "height": 69,
   "source": "/assets/village-npc-all/2143.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-all/2143.png",
   "sha256": "3b5bfd8b709dcced8ee9f7c4269dcbfc7564fd12ed19cc0f4350dd0ee40dc9e4",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "泰勒"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 2143"
  },
  "5913": {
   "key": "px5913",
   "folder": "village-5913",
   "localPath": "research/pipi-appearance/npc/village-5913/idle_0.png",
   "width": 32,
   "height": 56,
   "source": "/assets/village-npc-all/5913.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-all/5913.png",
   "sha256": "82d3ef880deac4302254b2b54dfe06d034322a01af46a17007784a1f02601f6d",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "新手導師"
   ],
   "maps": [
    "2005"
   ],
   "short": "Pipi village-npc 5913"
  },
  "6377": {
   "key": "px6377",
   "folder": "village-6377",
   "localPath": "research/pipi-appearance/npc/village-6377/idle_0.png",
   "width": 33,
   "height": 58,
   "source": "/assets/village-npc-v363/6377.png",
   "sourceFull": "https://pipilineage.com/assets/village-npc-v363/6377.png",
   "sha256": "8d547859c50c3cb5a37558a63c505b5421fb247c71eb24666be0ea8e24c57086",
   "fetchedAt": "2026-12-30",
   "whaleNames": [
    "盧卡斯"
   ],
   "maps": [
    "0"
   ],
   "short": "Pipi village-npc 6377"
  }
 },
 "npcsByKey": {
  "px234": {
   "folder": "village-234"
  },
  "px695": {
   "folder": "village-695"
  },
  "px697": {
   "folder": "village-697"
  },
  "px704": {
   "folder": "village-704"
  },
  "px705": {
   "folder": "village-705"
  },
  "px706": {
   "folder": "village-706"
  },
  "px725": {
   "folder": "village-725"
  },
  "px727": {
   "folder": "village-727"
  },
  "px800": {
   "folder": "village-800"
  },
  "px916": {
   "folder": "village-916"
  },
  "px940": {
   "folder": "village-940"
  },
  "px981": {
   "folder": "village-981"
  },
  "px983": {
   "folder": "village-983"
  },
  "px984": {
   "folder": "village-984"
  },
  "px988": {
   "folder": "village-988"
  },
  "px1510": {
   "folder": "village-1510"
  },
  "px2143": {
   "folder": "village-2143"
  },
  "px5913": {
   "folder": "village-5913"
  },
  "px6377": {
   "folder": "village-6377"
  }
 },
 "npcLocalFallbacks": {
  "335": {
   "fallbackKey": "1222",
   "fallbackId": "local-legal-guard-1222",
   "source": "LOCAL_LEGAL: classic repo assets/npc/1222（js/11-world-map.js NPC_SPR_ROLE.castleguard=1222；非 Pipi 原圖）",
   "note": "警衛 gfx335 → 既有 repo 守衛外型 1222"
  }
 }
};
window.WB_LOCAL_MANIFEST = {"research/pipi-appearance/anim/g31":{"d0/idle_":4,"d1/idle_":4,"d2/idle_":4,"d3/idle_":4,"d4/idle_":4,"d5/idle_":4,"d6/idle_":4,"d7/idle_":4,"d0/walk_":4,"d1/walk_":4,"d2/walk_":4,"d3/walk_":4,"d4/walk_":4,"d5/walk_":4,"d6/walk_":4,"d7/walk_":4,"d0/attack_":4,"d1/attack_":4,"d2/attack_":4,"d3/attack_":4,"d4/attack_":4,"d5/attack_":4,"d6/attack_":4,"d7/attack_":4,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":3,"d1/death_":3,"d2/death_":3,"d3/death_":3,"d4/death_":3,"d5/death_":3,"d6/death_":3,"d7/death_":3,"d0/skill_":4,"d1/skill_":4,"d2/skill_":4,"d3/skill_":4,"d4/skill_":4,"d5/skill_":4,"d6/skill_":4,"d7/skill_":4},"research/pipi-appearance/anim/g1152":{"d0/idle_":7,"d1/idle_":7,"d2/idle_":7,"d3/idle_":7,"d4/idle_":7,"d5/idle_":7,"d6/idle_":7,"d7/idle_":7,"d0/walk_":6,"d1/walk_":6,"d2/walk_":6,"d3/walk_":6,"d4/walk_":6,"d5/walk_":6,"d6/walk_":6,"d7/walk_":6,"d0/attack_":5,"d1/attack_":5,"d2/attack_":5,"d3/attack_":5,"d4/attack_":5,"d5/attack_":5,"d6/attack_":5,"d7/attack_":5,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":8,"d1/death_":8,"d2/death_":8,"d3/death_":8,"d4/death_":8,"d5/death_":8,"d6/death_":8,"d7/death_":8,"d0/skill_":5,"d1/skill_":5,"d2/skill_":5,"d3/skill_":5,"d4/skill_":5,"d5/skill_":5,"d6/skill_":5,"d7/skill_":5},"research/pipi-appearance/anim/g1158":{"d0/idle_":6,"d1/idle_":6,"d2/idle_":6,"d3/idle_":6,"d4/idle_":6,"d5/idle_":6,"d6/idle_":6,"d7/idle_":6,"d0/walk_":8,"d1/walk_":8,"d2/walk_":8,"d3/walk_":8,"d4/walk_":8,"d5/walk_":8,"d6/walk_":8,"d7/walk_":8,"d0/attack_":5,"d1/attack_":5,"d2/attack_":5,"d3/attack_":5,"d4/attack_":5,"d5/attack_":5,"d6/attack_":5,"d7/attack_":5,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":8,"d1/death_":8,"d2/death_":8,"d3/death_":8,"d4/death_":8,"d5/death_":8,"d6/death_":8,"d7/death_":8,"d0/skill_":7,"d1/skill_":7,"d2/skill_":7,"d3/skill_":7,"d4/skill_":7,"d5/skill_":7,"d6/skill_":7,"d7/skill_":7},"research/pipi-appearance/anim/g1614":{"d0/idle_":6,"d1/idle_":6,"d2/idle_":6,"d3/idle_":6,"d4/idle_":6,"d5/idle_":6,"d6/idle_":6,"d7/idle_":6,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":6,"d1/attack_":6,"d2/attack_":6,"d3/attack_":6,"d4/attack_":6,"d5/attack_":6,"d6/attack_":6,"d7/attack_":6,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":13,"d1/death_":13,"d2/death_":13,"d3/death_":13,"d4/death_":13,"d5/death_":13,"d6/death_":13,"d7/death_":13},"research/pipi-appearance/anim/g255":{"d0/idle_":6,"d1/idle_":6,"d2/idle_":6,"d3/idle_":6,"d4/idle_":6,"d5/idle_":6,"d6/idle_":6,"d7/idle_":6,"d0/walk_":9,"d1/walk_":9,"d2/walk_":9,"d3/walk_":9,"d4/walk_":9,"d5/walk_":9,"d6/walk_":9,"d7/walk_":9,"d0/attack_":6,"d1/attack_":6,"d2/attack_":6,"d3/attack_":6,"d4/attack_":6,"d5/attack_":6,"d6/attack_":6,"d7/attack_":6,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":6,"d1/death_":6,"d2/death_":6,"d3/death_":6,"d4/death_":6,"d5/death_":6,"d6/death_":6,"d7/death_":6,"d0/skill_":6,"d1/skill_":6,"d2/skill_":6,"d3/skill_":6,"d4/skill_":6,"d5/skill_":6,"d6/skill_":6,"d7/skill_":6},"research/pipi-appearance/anim/g257":{"d0/idle_":6,"d1/idle_":6,"d2/idle_":6,"d3/idle_":6,"d4/idle_":6,"d5/idle_":6,"d6/idle_":6,"d7/idle_":6,"d0/walk_":9,"d1/walk_":9,"d2/walk_":9,"d3/walk_":9,"d4/walk_":9,"d5/walk_":9,"d6/walk_":9,"d7/walk_":9,"d0/attack_":6,"d1/attack_":6,"d2/attack_":6,"d3/attack_":6,"d4/attack_":6,"d5/attack_":6,"d6/attack_":6,"d7/attack_":6,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":6,"d1/death_":6,"d2/death_":6,"d3/death_":6,"d4/death_":6,"d5/death_":6,"d6/death_":6,"d7/death_":6,"d0/skill_":6,"d1/skill_":6,"d2/skill_":6,"d3/skill_":6,"d4/skill_":6,"d5/skill_":6,"d6/skill_":6,"d7/skill_":6},"research/pipi-appearance/anim/g1586":{"d0/idle_":9,"d1/idle_":9,"d2/idle_":9,"d3/idle_":9,"d4/idle_":9,"d5/idle_":9,"d6/idle_":9,"d7/idle_":9,"d0/walk_":9,"d1/walk_":9,"d2/walk_":9,"d3/walk_":9,"d4/walk_":9,"d5/walk_":9,"d6/walk_":9,"d7/walk_":9,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":7,"d1/death_":7,"d2/death_":7,"d3/death_":7,"d4/death_":7,"d5/death_":7,"d6/death_":7,"d7/death_":7},"research/pipi-appearance/anim/g1628":{"d0/idle_":8,"d1/idle_":8,"d2/idle_":8,"d3/idle_":8,"d4/idle_":8,"d5/idle_":8,"d6/idle_":8,"d7/idle_":8,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":7,"d1/attack_":7,"d2/attack_":7,"d3/attack_":7,"d4/attack_":7,"d5/attack_":7,"d6/attack_":7,"d7/attack_":7,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":6,"d1/death_":6,"d2/death_":6,"d3/death_":6,"d4/death_":6,"d5/death_":6,"d6/death_":6,"d7/death_":6},"research/pipi-appearance/anim/g1636":{"d0/idle_":8,"d1/idle_":8,"d2/idle_":8,"d3/idle_":8,"d4/idle_":8,"d5/idle_":8,"d6/idle_":8,"d7/idle_":8,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":9,"d1/attack_":9,"d2/attack_":9,"d3/attack_":9,"d4/attack_":9,"d5/attack_":9,"d6/attack_":9,"d7/attack_":9,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":13,"d1/death_":13,"d2/death_":13,"d3/death_":13,"d4/death_":13,"d5/death_":13,"d6/death_":13,"d7/death_":13},"research/pipi-appearance/anim/g1610":{"d0/idle_":6,"d1/idle_":6,"d2/idle_":6,"d3/idle_":6,"d4/idle_":6,"d5/idle_":6,"d6/idle_":6,"d7/idle_":6,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":6,"d1/attack_":6,"d2/attack_":6,"d3/attack_":6,"d4/attack_":6,"d5/attack_":6,"d6/attack_":6,"d7/attack_":6,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":11,"d1/death_":11,"d2/death_":11,"d3/death_":11,"d4/death_":11,"d5/death_":11,"d6/death_":11,"d7/death_":11},"research/pipi-appearance/anim/g1644":{"d0/idle_":9,"d1/idle_":9,"d2/idle_":9,"d3/idle_":9,"d4/idle_":9,"d5/idle_":9,"d6/idle_":9,"d7/idle_":9,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":11,"d1/attack_":11,"d2/attack_":11,"d3/attack_":11,"d4/attack_":11,"d5/attack_":11,"d6/attack_":11,"d7/attack_":11,"d0/hurt_":5,"d1/hurt_":5,"d2/hurt_":5,"d3/hurt_":5,"d4/hurt_":5,"d5/hurt_":5,"d6/hurt_":5,"d7/hurt_":5,"d0/death_":16,"d1/death_":16,"d2/death_":16,"d3/death_":16,"d4/death_":16,"d5/death_":16,"d6/death_":16,"d7/death_":16},"research/pipi-appearance/anim/g1646":{"d0/idle_":9,"d1/idle_":9,"d2/idle_":9,"d3/idle_":9,"d4/idle_":9,"d5/idle_":9,"d6/idle_":9,"d7/idle_":9,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":9,"d1/attack_":9,"d2/attack_":9,"d3/attack_":9,"d4/attack_":9,"d5/attack_":9,"d6/attack_":9,"d7/attack_":9,"d0/hurt_":5,"d1/hurt_":5,"d2/hurt_":5,"d3/hurt_":5,"d4/hurt_":5,"d5/hurt_":5,"d6/hurt_":5,"d7/hurt_":5,"d0/death_":8,"d1/death_":8,"d2/death_":8,"d3/death_":8,"d4/death_":8,"d5/death_":8,"d6/death_":8,"d7/death_":8},"research/pipi-appearance/anim/g4017":{"d0/idle_":8,"d1/idle_":8,"d2/idle_":8,"d3/idle_":8,"d4/idle_":8,"d5/idle_":8,"d6/idle_":8,"d7/idle_":8,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":9,"d1/attack_":9,"d2/attack_":9,"d3/attack_":9,"d4/attack_":9,"d5/attack_":9,"d6/attack_":9,"d7/attack_":9,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":13,"d1/death_":13,"d2/death_":13,"d3/death_":13,"d4/death_":13,"d5/death_":13,"d6/death_":13,"d7/death_":13,"d0/skill_":9,"d1/skill_":9,"d2/skill_":9,"d3/skill_":9,"d4/skill_":9,"d5/skill_":9,"d6/skill_":9,"d7/skill_":9},"research/pipi-appearance/anim/g1649":{"d0/idle_":11,"d1/idle_":11,"d2/idle_":11,"d3/idle_":11,"d4/idle_":11,"d5/idle_":11,"d6/idle_":11,"d7/idle_":11,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":8,"d1/attack_":8,"d2/attack_":8,"d3/attack_":8,"d4/attack_":8,"d5/attack_":8,"d6/attack_":8,"d7/attack_":8,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":8,"d1/death_":8,"d2/death_":8,"d3/death_":8,"d4/death_":8,"d5/death_":8,"d6/death_":8,"d7/death_":8},"research/pipi-appearance/anim/g1616":{"d0/idle_":8,"d1/idle_":8,"d2/idle_":8,"d3/idle_":8,"d4/idle_":8,"d5/idle_":8,"d6/idle_":8,"d7/idle_":8,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":7,"d1/attack_":7,"d2/attack_":7,"d3/attack_":7,"d4/attack_":7,"d5/attack_":7,"d6/attack_":7,"d7/attack_":7,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":10,"d1/death_":10,"d2/death_":10,"d3/death_":10,"d4/death_":10,"d5/death_":10,"d6/death_":10,"d7/death_":10,"d0/skill_":8,"d1/skill_":8,"d2/skill_":8,"d3/skill_":8,"d4/skill_":8,"d5/skill_":8,"d6/skill_":8,"d7/skill_":8},"research/pipi-appearance/anim/g1632":{"d0/idle_":10,"d1/idle_":10,"d2/idle_":10,"d3/idle_":10,"d4/idle_":10,"d5/idle_":10,"d6/idle_":10,"d7/idle_":10,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":10,"d1/attack_":10,"d2/attack_":10,"d3/attack_":10,"d4/attack_":10,"d5/attack_":10,"d6/attack_":10,"d7/attack_":10,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":9,"d1/death_":9,"d2/death_":9,"d3/death_":9,"d4/death_":9,"d5/death_":9,"d6/death_":9,"d7/death_":9},"research/pipi-appearance/anim/g1626":{"d0/idle_":10,"d1/idle_":10,"d2/idle_":10,"d3/idle_":10,"d4/idle_":10,"d5/idle_":10,"d6/idle_":10,"d7/idle_":10,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12,"d0/attack_":8,"d1/attack_":8,"d2/attack_":8,"d3/attack_":8,"d4/attack_":8,"d5/attack_":8,"d6/attack_":8,"d7/attack_":8,"d0/hurt_":3,"d1/hurt_":3,"d2/hurt_":3,"d3/hurt_":3,"d4/hurt_":3,"d5/hurt_":3,"d6/hurt_":3,"d7/hurt_":3,"d0/death_":13,"d1/death_":13,"d2/death_":13,"d3/death_":13,"d4/death_":13,"d5/death_":13,"d6/death_":13,"d7/death_":13},"research/pipi-appearance/anim/g1634":{"d0/idle_":12,"d1/idle_":12,"d2/idle_":12,"d3/idle_":12,"d4/idle_":12,"d5/idle_":12,"d6/idle_":12,"d7/idle_":12,"d0/walk_":12,"d1/walk_":12,"d2/walk_":12,"d3/walk_":12,"d4/walk_":12,"d5/walk_":12,"d6/walk_":12,"d7/walk_":12}};
