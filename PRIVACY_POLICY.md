# Daily Diet — Privacy Policy: WhatsApp / Messenger Addendum (DRAFT)

> Status: DRAFT — not published. Prepared 2026-12-11 for Meta App Review / Live-mode
> publishing preparation. Do NOT publish until Winnie approves.
>
> The live privacy policy is `public/privacy.html`, publicly accessible at
> https://winnie-lin.space/daily-diet/privacy.html
> (verified live 2026-12-11; covers Web App + LINE only).
>
> What is missing: the live policy never mentions WhatsApp, Messenger, or Meta.
> Meta requires the privacy policy to explicitly describe WhatsApp messaging data
> collection and use. The draft below is written to be merged into
> `public/privacy.html` as a new section (after §1, "LINE 平台連動"), and the
> "最後修訂生效日期" (last revised date) and intro line must be updated to
> include WhatsApp / Messenger.
>
> The draft is grounded in the actual code (`gas/09_PlatformMessaging.js`):
> WhatsApp users are identified by phone number (`WA:<phone>`, international
> format without `+`); Messenger users by Page-scoped ID (`FB:<psid>`); the
> WhatsApp profile name is stored (max 100 chars); diet/weight/water logs are
> stored per user in a private GitHub Gist keyed by platform ID, exactly like
> LINE; food photos are analysed by Google Gemini; server logs mask user IDs
> (last 6 chars only, last 60 events, FIFO auto-overwrite).
>
> The bot has NO delete-data command. Deletion is via Web App Settings
> (export / wipe local / destroy cloud Gist / unbind) or by contacting us —
> do not claim an in-chat delete command exists.

---

## 擬新增條文（繁體中文）

### 1b. WhatsApp / Messenger 平台連動

當您透過 WhatsApp 或 Facebook Messenger 使用 Daily Diet 飲食紀錄功能時，
除本政策第 1–6 條外，另適用以下說明：

- **我們收集的資料**
  - **WhatsApp：** 您的手機號碼（國際格式，不含 `+`）作為您的帳號識別碼，
    以及您的 WhatsApp 個人檔案名稱。我們不會收集您的通訊錄或您手機上的
    其他資料。
  - **Messenger：** Facebook 提供的粉絲專頁範圍用戶識別碼（PSID），以及
    您的公開個人檔案名稱。我們不會收集您的 Facebook 好友名單或貼文。
  - **對話內容：** 您傳送的文字、食物照片、語音訊息，以及您使用的指令
    （例如「今日」、「喝水 500」、「體重 65」），僅用於提供飲食紀錄、
    營養估算與每日摘要服務。
- **資料如何處理與儲存**
  - 您的飲食、體重與喝水紀錄以您的平台識別碼區分儲存，與 LINE 用戶的
    紀錄完全分開；儲存方式與第 2 條相同（專屬 Secret GitHub Gist，
    可選用端對端 AES-256-GCM 加密金庫）。
  - 食物照片會傳送至第三方 AI 模型（Google Gemini）進行影像辨識與
    營養估算（見第 3 條）；上傳前會先在瀏覽器端剝除照片 EXIF 資訊。
  - 訊息透過 Meta（WhatsApp / Messenger）平台傳輸，Meta 會依其自身
    隱私政策處理訊息內容。伺服器運作日誌會將您的識別碼脫敏遮蔽
    （僅顯示末尾 6 碼），且僅保留最近 60 筆事件（見第 5 條）。
- **訊息發送規則**
  - 本服務僅在您主動傳訊後的 24 小時客服對話期間內回覆（例如回覆您的
    飲食紀錄、每日摘要或功能選單）。我們不會發送廣告、行銷或未經請求
    的推播訊息。
  - 若您超過 24 小時未傳訊息，我們不會主動聯繫您。
- **您的權利：停止使用與刪除資料**
  - 您可隨時封鎖本服務的 WhatsApp 號碼或 Messenger 粉絲專頁，停止
    接收訊息。
  - 如需刪除您的 WhatsApp / Messenger 飲食紀錄，請透過 Web App
    「設定 ➔ 意見回饋」聯繫我們，我們會刪除您該平台帳號對應的雲端
    紀錄；或直接在 Web App「設定 ➔ 資料與備份」中使用「匯出備份」、
    「抹除本機所有資料」、「物理銷毀 GitHub 雲端 Gist」等功能（見第 6 條）。

---

## Proposed new section (English)

### 1b. WhatsApp / Messenger Integration

When you use Daily Diet's diet-tracking features via WhatsApp or Facebook
Messenger, the following applies in addition to Sections 1–6 of this policy:

- **Data we collect**
  - **WhatsApp:** your phone number (international format, without `+`) as
    your account identifier, and your WhatsApp profile name. We do not
    collect your address book or any other data from your phone.
  - **Messenger:** the Page-scoped user ID (PSID) provided by Facebook, and
    your public profile name. We do not collect your Facebook friends list
    or posts.
  - **Message content:** text, food photos, and voice messages you send, and
    the commands you use (e.g. "今日" for today's summary, "喝水 500" for
    water intake, "體重 65" for weight), used only to provide diet logging,
    nutrition estimates, and daily summaries.
- **How data is processed and stored**
  - Your diet, weight, and hydration records are stored separately by
    platform ID, fully separate from LINE users' records, using the same
    mechanism as Section 2 (a dedicated Secret GitHub Gist, with optional
    end-to-end AES-256-GCM vault encryption).
  - Food photos are sent to a third-party AI model (Google Gemini) for image
    recognition and nutrition estimation (see Section 3); EXIF metadata is
    stripped in your browser before upload.
  - Messages are transmitted through Meta's WhatsApp / Messenger platforms,
    and Meta processes message content under its own privacy policy. Server
    logs mask your identifier (last 6 characters only) and keep only the
    most recent 60 events (see Section 5).
- **Messaging rules**
  - We only reply within the 24-hour customer-service window after you
    message us (e.g. replying to your meal logs, daily summaries, or
    feature menus). We do not send advertising, marketing, or unsolicited
    messages, and we will not contact you first if you have not messaged us
    for over 24 hours.
- **Your rights: stop and delete**
  - You may block our WhatsApp number or Messenger Page at any time to stop
    receiving messages.
  - To delete your WhatsApp / Messenger diet records, contact us via
    "Settings ➔ Feedback" in the Web App and we will delete the cloud
    records linked to that platform account; or use "Export backup", "Wipe
    all local data", and "Permanently purge GitHub cloud Gist" in
    "Settings ➔ Data & Backup" (see Section 6).

---

## Merge checklist (for when Winnie approves)

- [ ] Add the ZH section to `public/privacy.html` after §1 (LINE 連動段落)
- [ ] Add the EN section to `public/privacy.html` after §1 (LINE Integration)
- [ ] Update intro line: "（包含 Web App、LINE 官方帳號機器人、WhatsApp 與 Messenger）"
- [ ] Update "最後修訂生效日期" / "Last Revised & Effective" to the merge date
- [ ] Build + push (repo AGENTS.md auto-push rule) so GitHub Pages redeploys,
      then re-verify https://winnie-lin.space/daily-diet/privacy.html loads
- [ ] Set the same URL as the app's Privacy Policy URL in
      Meta App Dashboard → Settings → Basic
