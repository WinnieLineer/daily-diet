# Messenger / WhatsApp 接通設定指南（Daily-Diet v1）

> 適用對象：Winnie（維護者）
> 程式碼狀態：`gas/09_PlatformMessaging.js` 已寫好，`gas/07_Webhook.js` 的 `doGet` / `doPost` 已接好路由。
> **但還不能直接用**：要先在 Meta 那邊建好帳號、拿到權杖，並把權杖填進 GAS 的指令碼屬性，再重新部署 GAS，之後才能真的在 Messenger / WhatsApp 上記錄。
>
> ⚠️ 權杖和密碼是機密，**絕對不要寫進程式碼、不要貼到 GitHub、不要傳給別人**，只填在 GAS 的「指令碼屬性」裡。

---

## v1 能做什麼、不能做什麼

### 能做（和 LINE 一樣的核心記錄功能，純文字版）

| 功能 | 在 Messenger / WhatsApp 上怎麼做 |
| --- | --- |
| 傳餐點照片記錄 | 傳照片，熊貓教練用 Gemini 辨識後回文字確認（菜名、熱量、蛋白質、今日累計） |
| 打字記錄 | 例如 `雞腿便當 600卡`，辨識後記錄 |
| 語音記錄 | 傳語音，轉文字後再記錄 |
| 今日總結 | 打 `今日` |
| 下一餐推薦 | 打 `建議吃什麼` |
| 喝水 | 打 `喝水 500`（可改數字，例如 `喝水 300`） |
| 體重 | 打 `體重 65`；只打 `體重` 可看最近紀錄 |
| 說明 | 打 `說明` |
| 語言切換 | 打 `中文` / `English` |
| 查自己的 ID | 打 `我的id` |
| 補記昨天 | 例如 `補記 昨天 雞腿便當`、`補記 9/7 牛肉麵` |

### v1 不能做（和 LINE 的差別）

- **沒有 Flex 卡片、沒有 Rich Menu、沒有按鈕 postback**：回覆一律是純文字，LINE 那種確認卡片、倍數調整按鈕（x0.5 / x1.5）、常用餐點按鈕都沒有。
- 沒有「調整倍數」「改數值」「刪餐點」等進階指令（LINE 才有）。
- 各平台的紀錄是**分開的**：LINE、Messenger、WhatsApp 用不同的用戶 ID 記錄（`U...`、`FB:...`、`WA:...`），同一人在三個平台看到的不是同一份紀錄，也不會自動合併。
- 沒有主動推播：只有你先傳訊息，機器人才會回。

---

## 0. 先準備好：GAS 的 Web App 網址

Messenger 和 WhatsApp 的 webhook 都指向**同一個** GAS Web App 網址，也就是 LINE 現在用的那支。

1. 在 Google Apps Script 打開 Daily-Diet 專案。
2. 右上角「部署」→「管理部署」→ 找到 Web App 的網址，形如：
   `https://script.google.com/macros/s/AKfy.../exec`
3. **一定要用 `/exec` 結尾的正式版網址，不要用 `/dev`**（`/dev` 只有你本人能用，Meta 呼叫不到）。
4. 部署設定要和 LINE 的設定一致：執行身分是部署者、存取權是「任何人」（`ANYONE_ANONYMOUS`，見 `gas/appsscript.json`）。
5. 之後每次改完 GAS 程式碼，都要「建立新版本」重新部署，Meta 才會吃到新版。

---

## 1. 在 Meta for Developers 建立 App（Messenger 和 WhatsApp 共用一個 App）

1. 打開 <https://developers.facebook.com/>，用你的 Facebook 帳號登入。
2. 「建立應用程式」→ 選「其他」→ 類型選「商業」。
3. 應用程式名稱隨便取，例如 `Daily-Diet`。
4. 建立後，在左側「新增產品」同時加入兩個產品：
   - **Messenger**
   - **WhatsApp**

---

## 2. Messenger 設定（Facebook 粉絲專頁）

### 2.1 建立 / 準備粉絲專頁

- 需要一個 Facebook 粉絲專頁（沒有的話先在 Facebook 建立一個，例如 Daily-Diet 的專頁）。
- 你必須是該專頁的管理員。

### 2.2 拿到 Page Access Token

1. 在 Meta App 左側點 **Messenger → 設定**。
2. 找到「存取權杖（Access Tokens）」→ 選你的粉絲專頁 → 「產生權杖」。
3. 複製下來，這就是 `FB_PAGE_ACCESS_TOKEN`。
4. 注意：測試期間產生的權杖可能有有效期；正式上線建議改用「永不過期的 Page Access Token」（在 Meta 帳號中心用系統使用者建立，步驟較長，可先用測試權杖驗證功能）。

### 2.3 設定 Webhook

1. 同一頁找到 **Webhook** → 「新增回呼網址」。
2. 回呼網址：填第 0 步的 GAS Web App 網址。
3. 驗證權杖：自己訂一組密碼，例如 `daily-diet-messenger-verify`，記下來，這就是 `FB_VERIFY_TOKEN`。
   - 這個 token 是你自己訂的，不是 Meta 發的；GAS 那邊要填**一模一樣**的字串。
4. 按「驗證並儲存」。
   - 若驗證失敗：先檢查 GAS 是否已重新部署最新版、網址是不是 `/exec`、token 有沒有打錯（大小寫也要一樣）。
5. 在「Webhook 訂閱欄位」勾選：
   - `messages`
   - `messaging_postbacks`
   - `messaging_optins`
6. 在「Webhook 訂閱」把你的粉絲專頁訂閱進來。

### 2.4 測試前注意：開發模式

- App 還在「開發模式」時，只有 App 的管理員 / 測試人員能傳訊息給粉絲專頁。
- 先用你自己的帳號測試即可；要開放給所有人，要申請 `pages_messaging` 權限並通過 Meta 審核（v1 階段可先不做）。

---

## 3. WhatsApp 設定（WhatsApp Business Cloud API）

### 3.1 準備電話號碼

- 需要一個 **WhatsApp Business 號碼**。Meta 會先給一組測試號碼，可以先用測試號碼驗證功能。
- 要用自己的號碼上線時，該號碼不能同時在手機 WhatsApp App 上正常使用（會被接管），請用專用號碼。

### 3.2 拿到 Phone Number ID 和權杖

1. 在 Meta App 左側點 **WhatsApp → API 設定**。
2. 找到「電話號碼 ID」，複製下來，這就是 `WHATSAPP_PHONE_NUMBER_ID`。
   - 注意：這是**一串數字 ID，不是電話號碼本身**。
3. 找到「暫時存取權杖」，先用它測試；正式上線要換成**永久權杖**（用系統使用者建立），這就是 `WHATSAPP_TOKEN`。
   - 暫時權杖通常 24 小時就過期，過期後機器人會突然不回訊息，這是正常的，換永久權杖就好。

### 3.3 設定 Webhook

1. 同一頁找到 **Webhook** → 「編輯」。
2. 回呼網址：填和 Messenger **同一個** GAS Web App 網址。
3. 驗證權杖：自己訂一組密碼，例如 `daily-diet-whatsapp-verify`，記下來，這就是 `WHATSAPP_VERIFY_TOKEN`。
   - 可以和 Messenger 的 token 不同，建議分開設。
4. 按「驗證並儲存」。
5. 在「Webhook 欄位」勾選 `messages`。
   - 這樣有人傳訊息時 Meta 才會通知 GAS；`statuses`（已讀回條）不需要勾。

### 3.4 測試前注意：測試號碼的限制

- 用 Meta 的測試號碼時，只能傳訊息給你事先加入的測試收件號碼。
- 要開放給所有人使用，需要完成 WhatsApp Business 驗證和範本訊息設定（v1 階段可先不做）。

---

## 4. 在 GAS 填入指令碼屬性（Script Properties）

在 Google Apps Script 左側點「專案設定」→「指令碼屬性」，新增以下屬性（**值不要貼到別處**）：

| 屬性名稱 | 值是什麼 | 哪裡取得 |
| --- | --- | --- |
| `FB_PAGE_ACCESS_TOKEN` | Messenger 粉絲專頁權杖 | 第 2.2 步 |
| `FB_APP_SECRET` | Meta App 的 App Secret | App 設定 → 基本資料（選填；有填才驗簽） |
| `FB_VERIFY_TOKEN` | 你自己訂的 Messenger 驗證 token | 第 2.3 步 |
| `WHATSAPP_TOKEN` | WhatsApp Cloud API 權杖（正式用永久權杖） | 第 3.2 步 |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp 電話號碼 ID（數字 ID，不是電話號碼） | 第 3.2 步 |
| `WHATSAPP_APP_SECRET` | Meta App 的 App Secret | App 設定 → 基本資料（選填；可和 FB 的填同一個） |
| `WHATSAPP_VERIFY_TOKEN` | 你自己訂的 WhatsApp 驗證 token | 第 3.3 步 |

沿用的既有屬性（本來就有了，不用重設）：`GEMINI_API_KEY`、`GITHUB_PAT`、`LINE_CHANNEL_ACCESS_TOKEN`。

填完後，**重新部署 GAS Web App（建立新版本）**，否則新屬性不會生效。

> 部署方式（在你的電腦上）：`npx @google/clasp push` 後在 GAS 介面重新部署；或直接在 GAS 編輯器貼上 `gas/09_PlatformMessaging.js` 和修改後的 `gas/07_Webhook.js` 再部署。
> 注意：`gas/09_PlatformMessaging.js` 一定要一起上傳，只改 `07_Webhook.js` 是不夠的。

---

## 5. 測試清單（照順序測）

### Messenger

1. 打開粉絲專頁，用 Messenger 傳 `說明` → 應收到指令清單。
2. 傳 `雞腿便當 600卡` → 應收到「已記錄」文字確認。
3. 傳一張餐點照片 → 應收到 Gemini 辨識後的文字確認。
4. 傳 `今日` → 應看到今天的紀錄和總計。
5. 傳 `喝水 500` → 應收到補水確認。
6. 傳 `建議吃什麼` → 應收到 3 個餐點建議。

### WhatsApp

1. 用 WhatsApp 傳 `說明` 給 Business 號碼 → 應收到指令清單。
2. 傳 `雞腿便當 600卡` → 應收到「已記錄」文字確認。
3. 傳一張餐點照片 → 應收到辨識後的文字確認。
4. 傳 `今日` → 應看到今天的紀錄。

### 驗收標準

- 傳完後，打開 Daily-Diet 網頁版，用**同一個平台的帳號**概念檢查：Messenger 記的只會出現在 Messenger 的查詢裡，不會出現在 LINE 的紀錄裡（v1 設計就是分開的）。
- 若在 GAS「執行紀錄」看到 `Messenger` / `WhatsApp` 字樣的 log，代表路由有走到。

---

## 6. 常見問題

| 症狀 | 可能原因 / 做法 |
| --- | --- |
| Meta 驗證 webhook 失敗（Verify and Save 過不了） | GAS 還沒部署最新版；網址用了 `/dev` 而不是 `/exec`；`FB_VERIFY_TOKEN` / `WHATSAPP_VERIFY_TOKEN` 和 Meta 填的不一樣；部署的存取權不是「任何人」 |
| 傳訊息後完全沒回應 | 權杖錯了或過期了（特別是 WhatsApp 暫時權杖 24 小時過期）；App 在開發模式且傳訊息的人不是測試人員；Webhook 訂閱欄位沒勾 `messages`；GAS 沒有重新部署 |
| 有回應但照片辨識失敗 | WhatsApp 媒體下載需要有效的 `WHATSAPP_TOKEN`；Messenger 照片連結有時效，傳太久以前的照片會抓不到；照片超過 5MB 會被拒絕（和 LINE 一樣） |
| 超過一天沒傳訊息後，機器人不回了 | Messenger / WhatsApp 都有 24 小時客服窗口限制，超過 24 小時不能主動回覆；等用戶先傳一則訊息，窗口就會重開 |
| 收到重複的記錄 | Meta 重試 webhook 時，程式已有去重機制（10 分鐘內同一訊息只處理一次）；若還是重複，請看 GAS 執行紀錄確認是不是兩個不同訊息 |
| LINE 壞掉了 | 檢查 `gas/07_Webhook.js` 的改動：Messenger / WhatsApp 路由在 LINE 區段之前，只攔 `data.object === 'page'` 或 `'whatsapp_business_account'` 的請求，LINE 的 `events` 不會被攔；若 LINE 有問題，先確認 GAS 部署的是包含原本 LINE 程式碼的完整版本 |

---

## 7. 程式碼改動一覽（給維護者）

- 新增：`gas/09_PlatformMessaging.js`
  - `handlePlatformWebhookVerification(e, props)`：Meta webhook GET 驗證。
  - `verifyPlatformSignature_(rawBody, signature, secret)`：簽章驗證工具（見下方注意）。
  - `sendMessengerText / sendWhatsAppText / sendPlatformText`：傳純文字，Messenger 支援快速回覆、WhatsApp 支援最多 3 個互動按鈕。
  - `downloadMessengerAttachment_ / downloadWhatsAppMedia_`：下載照片 / 語音。
  - `normalizeMessengerEvents / normalizeWhatsAppEvents`：把兩種平台的事件轉成共通形狀。
  - `handlePlatformEvents / handlePlatformMessage / handlePlatformTextCommand`：去重、指令、文字 / 照片 / 語音記錄流程（共用 `parseTextWithGemini`、`analyzeMealWithGemini`、`transcribeAudioWithGemini`、`saveMealLog`、`getTodayLogs`）。
- 修改：`gas/07_Webhook.js`（只有兩處）
  - `doGet` 開頭：先處理 Meta webhook 驗證，其他流程不變。
  - `doPost` 的 LINE 區段之前：`data.object` 是 `page` 或 `whatsapp_business_account` 時，交給 `handlePlatformEvents` 處理並回 `{status:'ok'}`。
- 新增：本文件 `docs/MESSENGER_WHATSAPP_SETUP.md`。

### 關於簽章驗證的誠實說明

GAS 的 `doPost(e)` **拿不到 HTTP 標頭**，所以 `X-Hub-Signature-256` 在 GAS 內是驗不到的。
`verifyPlatformSignature_()` 寫在程式裡，是為了將來移到可讀標頭的後端時能直接用；v1 的安全依靠的是：

1. Webhook 驗證 token（只有知道 token 的人才能把 webhook 綁到你的 GAS 網址）；
2. Meta 只有在驗證通過後才會發事件；
3. 若你有啟用 `REQUIRE_WEBHOOK_SECRET`，LINE 用的 URL secret 機制仍在，但 Meta 的請求走另一條路由，不會被它擋掉。

---

## 8. 下一步（v2 可以再做的事，不在 v1 範圍內）

- 三個平台共用同一份紀錄（帳號綁定：例如用一組綁定碼把 `FB:` / `WA:` ID 綁到同一個 LINE 用戶）。
- Messenger / WhatsApp 的按鈕版確認卡片（倍數調整、刪餐點、常用餐點）。
- WhatsApp 範本訊息（超過 24 小時後主動提醒）。
- App 審核（`pages_messaging`、`whatsapp_business_messaging`），開放給所有人使用。
