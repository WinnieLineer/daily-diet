# Telegram 接通設定指南（Daily-Diet）

> 適用對象：Winnie（維護者）
> 程式碼狀態：`gas/10_TelegramMessaging.js` 已寫好，`gas/07_Webhook.js` 的 `doPost` 已接好路由，`gas/09_PlatformMessaging.js` 的共用傳送 / 指令層已加上 Telegram 分支。
> **但還不能直接用**：要先在 Telegram 建立 Bot、拿到權杖，並把權杖填進 GAS 的指令碼屬性，再重新部署 GAS、註冊 webhook，之後才能真的在 Telegram 上記錄。
>
> ⚠️ 權杖和密碼是機密，**絕對不要寫進程式碼、不要貼到 GitHub、不要傳給別人**，只填在 GAS 的「指令碼屬性」裡。

---

## 能做什麼（和 Messenger / WhatsApp 一樣，純文字 + 可點按鈕）

| 功能 | 在 Telegram 上怎麼做 |
| --- | --- |
| 傳餐點照片記錄 | 傳照片，熊貓教練用 Gemini 辨識後回文字確認（菜名、熱量、蛋白質、今日累計） |
| 打字記錄 | 例如 `雞腿便當 600卡`，辨識後記錄 |
| 語音記錄 | 傳語音，轉文字後再記錄 |
| 今日總結 | 打 `今日`，或點 inline 按鈕「今日」 |
| 下一餐推薦 | 打 `建議吃什麼`，或點按鈕 |
| 喝水 | 打 `喝水 500`（可改數字，例如 `喝水 300`），或點按鈕 |
| 體重 | 打 `體重 65`；只打 `體重` 可看最近紀錄，或點按鈕 |
| 說明 | 打 `說明`，或傳 `/start` |
| 語言切換 | 打 `中文` / `English` |
| 查自己的 ID | 打 `我的id`（會顯示 `TG:<chat_id>`） |
| 補記昨天 | 例如 `補記 昨天 雞腿便當`、`補記 9/7 牛肉麵` |

和 Messenger / WhatsApp 的差別：

- **有可點按的 inline 按鈕**：各主要回覆下方掛「今日 / 建議吃什麼 / 喝水 500 / 體重」四個按鈕，點了直接執行（callback_data 就是指令文字）。
- **沒有 Flex 卡片、沒有 Rich Menu**：回覆一律是純文字 + 按鈕，LINE 那種確認卡片、倍數調整按鈕（x0.5 / x1.5）、常用餐點按鈕都沒有。
- 沒有「調整倍數」「改數值」「刪餐點」等進階指令（LINE 才有）。
- 各平台的紀錄是**分開的**：LINE、Messenger、WhatsApp、Telegram 用不同的用戶 ID 記錄（`U...`、`FB:...`、`WA:...`、`TG:...`），同一人在四個平台看到的不是同一份紀錄，也不會自動合併。
- 沒有主動推播：只有你先傳訊息，機器人才會回。

---

## 0. 先準備好：GAS 的 Web App 網址

Telegram 的 webhook 和 LINE / Messenger / WhatsApp 指向**同一個** GAS Web App 網址。

1. 在 Google Apps Script 打開 Daily-Diet 專案。
2. 右上角「部署」→「管理部署」→ 找到 Web App 的網址，形如：
   `https://script.google.com/macros/s/AKfycbxmQC8f0NxOKRAIuLTSTVC-Vinf9lmU0cnb1akR5oKUEYD-3h7XjFV8Zm_LPkv_kdQo/exec`
3. **一定要用 `/exec` 結尾的正式版網址，不要用 `/dev`**（`/dev` 只有你本人能用，Telegram 呼叫不到）。
4. 部署設定要和 LINE 的設定一致：執行身分是部署者、存取權是「任何人」（`ANYONE_ANONYMOUS`，見 `gas/appsscript.json`）。
5. 之後每次改完 GAS 程式碼，都要「建立新版本」重新部署，Telegram 才會吃到新版。

---

## 1. 在 Telegram 建立 Bot（@BotFather）

1. 在 Telegram 搜尋 `@BotFather`，打開對話，傳 `/newbot`。
2. BotFather 會先問顯示名稱（name），例如 `Daily Diet`；再問使用者名稱（username），必須以 `bot` 結尾且全 Telegram 唯一（例如 `DailyDietBot`，若已被佔用就換一個）。
3. 建立成功後，BotFather 會回傳一組 Bot Token，形如 `123456789:AAE...`。**這就是 `TELEGRAM_BOT_TOKEN`，只複製到 GAS 指令碼屬性，不要貼到別處。**
4. （選用）和 LINE 的熊貓形象保持一致：
   - `/setdescription`：設定 Bot 的簡介（在對話資訊頁顯示）。
   - `/setabouttext`：設定關於文字（在分享 Bot 時顯示）。
   - `/setuserpic`：上傳熊貓頭像。

---

## 2. 在 GAS 填入指令碼屬性（Script Properties）

在 Google Apps Script 左側點「專案設定」→「指令碼屬性」，新增以下屬性（**值不要貼到別處**）：

| 屬性名稱 | 值是什麼 | 哪裡取得 |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | BotFather 發的 Bot Token | 第 1 步 |

沿用的既有屬性（本來就有了，不用重設）：`GEMINI_API_KEY`、`GITHUB_PAT`、`LINE_CHANNEL_ACCESS_TOKEN`。

填完後，**重新部署 GAS Web App（建立新版本）**，否則新屬性不會生效。

> 部署方式（在你的電腦上）：`npx @google/clasp push` 後 `npx @google/clasp deploy` 建立新版本；或直接在 GAS 編輯器貼上 `gas/10_TelegramMessaging.js` 和修改後的 `gas/07_Webhook.js`、`gas/09_PlatformMessaging.js` 再部署。
> 注意：`gas/10_TelegramMessaging.js` 一定要一起上傳，只改 `07_Webhook.js` 是不夠的。

---

## 3. 註冊 webhook（把 Telegram 接到 GAS）

Token 填好、GAS 重新部署後，用瀏覽器或 curl 呼叫一次（把 `<TELEGRAM_BOT_TOKEN>` 換成真正的 token，不要把換好的網址貼到公開地方）：

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://script.google.com/macros/s/AKfycbxmQC8f0NxOKRAIuLTSTVC-Vinf9lmU0cnb1akR5oKUEYD-3h7XjFV8Zm_LPkv_kdQo/exec"
```

成功會回傳 `{"ok":true,"result":true,"description":"Webhook was set"}`。

- 之後 Telegram 有新訊息就會 POST 到 GAS 的 `/exec` 網址，由 `doPost` 的 Telegram 路由處理。
- 想確認目前 webhook 設定：`getWebhookInfo`（同樣把 token 換掉）：
  ```bash
  curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
  ```
  看 `url` 是不是上述 `/exec` 網址、`last_error_message` 是否為空。
- 想停用：`deleteWebhook`（之後 Bot 不會再收到訊息）：
  ```bash
  curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/deleteWebhook"
  ```

---

## 4. 測試清單（照順序測）

1. 在 Telegram 搜尋你的 Bot 使用者名稱，打開對話，傳 `/start` → 應收到指令清單（只提到 Telegram，不會提到 LINE / Messenger / WhatsApp），下方有四個按鈕。
2. 點按鈕「今日」→ 應收到今日總結（第一次是「今天還沒有任何紀錄」）。
3. 傳 `雞腿便當 600卡` → 應收到「已記錄」文字確認。
4. 傳一張餐點照片 → 應收到 Gemini 辨識後的文字確認。
5. 傳 `今日` → 應看到今天的紀錄和總計。
6. 傳 `喝水 500` → 應收到補水確認。
7. 傳 `建議吃什麼` → 應收到 3 個餐點建議。
8. 傳 `我的id` → 應顯示 `TG:<數字>`。
9. 傳一段語音（例如說「雞腿便當」）→ 應收到語音轉文字後的記錄確認。

### 驗收標準

- 傳完後，打開 Daily-Diet 網頁版，用**同一個平台的帳號**概念檢查：Telegram 記的只會出現在 Telegram 的查詢裡，不會出現在 LINE 的紀錄裡（設計就是分開的）。
- 若在 GAS「執行紀錄」看到 `Telegram` 字樣的 log，代表路由有走到。

---

## 5. 常見問題

| 症狀 | 可能原因 / 做法 |
| --- | --- |
| `setWebhook` 回傳 `{"ok":false}` | token 打錯或前後多了空白；網址不是 `/exec`；GAS 部署的存取權不是「任何人」 |
| 傳訊息後完全沒回應 | `TELEGRAM_BOT_TOKEN` 沒填或填錯；GAS 沒有重新部署最新版；webhook 還沒註冊（先跑第 3 步）；用 `getWebhookInfo` 看 `last_error_message` |
| 有回應但照片辨識失敗 | Telegram 照片要經 `getFile` 下載，token 錯了就抓不到檔；照片超過 5MB 會被拒絕（和 LINE 一樣） |
| 收到重複的記錄 | Telegram 重試 webhook 時，程式已有去重機制（10 分鐘內同一訊息只處理一次）；若還是重複，請看 GAS 執行紀錄確認是不是兩個不同訊息 |
| 改了訊息文字後沒有重新記錄 | 故意的：同一則訊息編輯後不會重複記帳，避免改寫文字造成重複記錄；要改內容請傳一則新訊息 |
| LINE / Messenger / WhatsApp 壞掉了 | 檢查 `gas/07_Webhook.js` 的改動：Telegram 路由在 LINE 區段之前，只攔長得像 Telegram 更新的請求（有 `update_id` 且含帶 chat id 的 `message` / `callback_query`），LINE 的 `events`、Meta 的 `object: page / whatsapp_business_account` 不會被攔；若其他平台有問題，先確認 GAS 部署的是包含原本程式碼的完整版本 |

---

## 6. 程式碼改動一覽（給維護者）

- 新增：`gas/10_TelegramMessaging.js`
  - `isTelegramUpdate(data)`：更新結構檢查（有 `update_id` 且含帶 chat id 的 `message` / `edited_message` / `callback_query`）。
  - `normalizeTelegramEvents(data, props)`：把 Telegram 更新轉成共通事件 `{ platform: 'telegram', userId: 'TG:<chat_id>', ... }`；`/start` → `說明`、`/today` → `今日`，其餘斜線指令去斜線後沿用。
  - `sendTelegramText(chatId, text, props, withKeyboard)`：`sendMessage`，單則上限 4096 字自動切段，keyboard 只掛最後一段。
  - `telegramInlineKeyboard_()`：主選單 inline keyboard（今日 / 建議吃什麼 / 喝水 500 / 體重，兩列），callback_data 即指令文字。
  - `answerTelegramCallbackQuery_()`：回應按鈕點按，消除等待轉圈。
  - `downloadTelegramFile_(fileId, props, mimeHint)`：`getFile` 換 `file_path` 再下載（照片 / 語音 / 音訊 / 貼圖）。
  - `handleTelegramEvents(data, props, geminiApiKey, githubPat)`：去重（10 分鐘，沿用 09 的 `platformEventSeen_` / `platformEventMarkSeen_`）後交給 09 的 `handlePlatformMessage` 共用核心處理。
- 修改：`gas/09_PlatformMessaging.js`（只有四處 Telegram 分支）
  - `sendPlatformText`：`telegram` 走 `sendTelegramText`（不掛按鈕）。
  - `sendPlatformTextWithActions`：`telegram` 走 `sendTelegramText(..., withKeyboard=true)`。
  - `platformHelpText_`：`telegram` 顯示 `Telegram`（不提其他平台）。
  - `handlePlatformMessage`：`platformLabel` 增加 `Telegram`。
- 修改：`gas/07_Webhook.js`（只有一處）
  - `doPost` 的 Meta 路由之後、LINE 區段之前：`isTelegramUpdate(data)` 為真時，交給 `handleTelegramEvents` 處理並回 `{status:'ok'}`。
- 新增：本文件 `docs/TELEGRAM_SETUP.md`。

### 關於驗證的誠實說明

GAS 的 `doPost(e)` **拿不到 HTTP 標頭**，所以 Telegram 的 `secret_token`（`X-Telegram-Bot-Api-Secret-Token` 標頭）無法在 GAS 內直接驗證；和 Meta 的 `X-Hub-Signature-256` 在 GAS 內的限制相同。v1 的安全依靠的是：

1. Bot Token 只有維護者知道（setWebhook 必須用它呼叫）；
2. Telegram 只會把更新 POST 到已註冊的 webhook URL；
3. 路由先檢查更新結構（`isTelegramUpdate`），結構不符的 POST 不會走進 Telegram 處理。

---

## 7. 下一步（v2 可以再做的事，不在 v1 範圍內）

- 多平台共用同一份紀錄（帳號綁定：例如用一組綁定碼把 `TG:` / `FB:` / `WA:` ID 綁到同一個 LINE 用戶）。
- Telegram 的按鈕版確認卡片（倍數調整、刪餐點、常用餐點）。
- Telegram Bot 的指令選單（`setMyCommands`，讓 `/` 選單出現 今日 / 建議吃什麼 等指令）。
