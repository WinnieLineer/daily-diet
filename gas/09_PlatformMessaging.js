/**
* ========================================================
* 09_PlatformMessaging.js - Messenger / WhatsApp Webhook 與訊息收發
* ========================================================
*
* v2 目標（2026-12-10）：在 v1 純文字基礎上加上可點按的互動元件，
* 讓使用者不用自己打字：
* - Messenger：各主要回覆掛快速回覆（今日 / 建議吃什麼 / 喝水 500 / 體重），
*   「今日」改用通用範本輪播卡片（總結卡 + 每餐一卡），失敗時自動退回純文字。
* - WhatsApp：各主要回覆掛互動按鈕（上限 3 個），「說明」改用選單列表訊息；
*   內文超過 1024 字時先傳純文字，再補一則按鈕訊息（互動訊息內文上限 1024 字，
*   不可直接截斷長文）。
* 按鈕 / 快速回覆 / 選單的 payload 一律是可直接執行的指令文字
* （例如「今日」），由既有的 postback / quick_reply / button_reply / list_reply
* 正規化路徑轉回指令，不新增指令格式。
*
* 架構：
* Meta webhook (Messenger / WhatsApp)
* -> doGet(e) 驗證 (hub.mode / hub.verify_token / hub.challenge)
* -> doPost(e) 路由 (data.object === 'page' / 'whatsapp_business_account')
* -> handlePlatformEvents(data, props, geminiApiKey, githubPat)
* -> 正規化為共通事件 { platform, userId, text, imageBase64,
* audioBase64, audioContentType, timestampMs}
* -> 共用 LINE 同一套核心：
* 文字 -> parseTextWithGemini -> saveMealLog
* 照片 -> analyzeMealWithGemini -> saveMealLog
* 語音 -> transcribeAudioWithGemini -> 當作文字處理
* -> 純文字回覆 (sendMessengerText / sendWhatsAppText)
*
* 使用者身分（避免與 LINE U... ID 撞號）：
* Messenger：FB:<page-scoped-user-id>
* WhatsApp：WA:<手機號碼，國際格式，不含 +>
* Telegram：TG:<chat_id>（見 10_TelegramMessaging.js；sendPlatformText /
* sendPlatformTextWithActions / platformHelpText_ / handlePlatformMessage
* 內的 Telegram 分支在本檔標註）。
* 這兩個前綴 ID 會直接當作 getTodayLogs / saveMealLog / getUserGoals 等
* 函式的 userId 使用，因此各平台的飲食紀錄彼此獨立，也與 LINE 紀錄獨立。
* 若同一人想在三個平台看到同一份紀錄，需要另外做帳號綁定（v1 不做）。
*
* 需要在 GAS「指令碼屬性」(Script Properties) 設定的值：
* FB_PAGE_ACCESS_TOKEN Messenger 粉絲專頁的 Page Access Token
* FB_APP_SECRET Meta App 的 App Secret（選填；有設才驗簽）
* FB_VERIFY_TOKEN Messenger webhook 驗證用的自訂 token（你自己訂）
* WHATSAPP_TOKEN WhatsApp Cloud API 的永久存取權杖
* WHATSAPP_PHONE_NUMBER_ID WhatsApp Business 电话号码 ID（不是電話號碼本身）
* WHATSAPP_APP_SECRET Meta App 的 App Secret（選填；有設才驗簽）
* WHATSAPP_VERIFY_TOKEN WhatsApp webhook 驗證用的自訂 token（你自己訂）
* 沿用既有屬性：GEMINI_API_KEY、GITHUB_PAT。
* ⚠️ 絕對不要把真正的 token / secret 寫進程式碼或文件裡。
*
* 已知限制（v1/v2）：
* - v1 只回純文字，沒有 Flex 卡片、Rich Menu、按鈕 postback 對等功能；
*   v2 補上 Messenger 快速回覆 + 通用範本輪播、WhatsApp 互動按鈕 + 選單列表，
*   但仍不移植 LINE Flex 卡片的完整版面（兩平台沒有 Flex）。
* - WhatsApp 互動按鈕上限 3 個、互動訊息內文上限 1024 字；
*   選單列表每列標題上限 24 字、最多 10 列；互動訊息只在 24 小時客服窗口內可用，
*   窗口外發送失敗時自動退回純文字（純文字在窗口外同樣可能失敗，屬平台限制）。
* - Messenger 傳送的訊息有 24 小時回覆窗口限制；超過 24 小時未互動
* 就不能主動回覆（需等用戶先傳訊息）。
* - WhatsApp 同樣有 24 小時客服窗口限制；超過 24 小時只能用範本訊息
* (template message) 主動聯絡，v1 不發範本訊息。
* - GAS 的 doPost(e) 拿不到 HTTP 標頭，因此 X-Hub-Signature-256 簽章
* 無法在 GAS 內直接驗證；本檔提供 verifyPlatformSignature_() 供
* 未來移到有標頭的後端時使用，v1 依靠 webhook 驗證 token 與
* URL 上的 secret（若有啟用 REQUIRE_WEBHOOK_SECRET）把關。
*
* 部署方式：把本檔與其他 gas/*.js 一起用 clasp push 上傳即可，
* GAS 所有.js 檔案共用全域範疇，不需要 import。
*/

// ========================================================
// 1. Webhook 驗證 (doGet) 與簽章工具
// ========================================================

var PLATFORM_GRAPH_API_VERSION = 'v27.0';
// v27.0（2026-11-04 發布；v21.0 將於 2027-01-21 移除）：base URL 必須由版本變數組出，
// 不可再把版本號寫死在 URL 字串裡，否則下次升級又會只改變數漏改 URL。
// v27.0 changelog 檢查（2026-12-11）：對 /me/messages、WhatsApp /messages、
// 媒體下載 GET /{media-id} 三條路徑沒有 breaking change；v27.0 的變更集中在
// Lead Ads / Pages / Insights / Catalog / Marketing API 與六項 legacy 功能
// （multi-ID、date formatting、HTTP method override、field aliases、JSONP、
// async batch——本專案皆未使用）。部署後仍需以真實帳號實測三條路徑。
var PLATFORM_GRAPH_BASE_URL = 'https://graph.facebook.com/' + PLATFORM_GRAPH_API_VERSION;

// Messenger / WhatsApp 共用的 AI cascade 預算（毫秒）：LINE 側另見 07 的 LINE_AI_BUDGET_MS。
var PLATFORM_AI_BUDGET_MS = 15000;
// 去重快取 TTL（秒）：與 LINE 側統一為 600 秒。
var PLATFORM_DEDUP_TTL_SEC = 600;
// 傳送失敗達此門檻即通知管理員（同一用戶 3 次，或全域每小時 10 次），每小時最多通知一次。
var PLATFORM_ADMIN_ALERT_USER_THRESHOLD = 3;
var PLATFORM_ADMIN_ALERT_HOUR_THRESHOLD = 10;

/**
* 處理 Meta 的 webhook 驗證 GET 請求。
* Meta 會呼叫：?hub.mode=subscribe&hub.verify_token=<你設的 token>&hub.challenge=<隨機字串>
* token 相符時，必須把 hub.challenge 以純文字原樣回傳。
* @param {object} e doGet 的事件物件
* @param {GoogleAppsScript.Properties.Properties} props
* @returns {GoogleAppsScript.Content.TextOutput|null} 驗證請求時回傳輸出，否則回傳 null
*/
function handlePlatformWebhookVerification(e, props) {
if (!e ||!e.parameter) return null;
const mode = e.parameter['hub.mode'];
const token = e.parameter['hub.verify_token'];
const challenge = e.parameter['hub.challenge'];
if (mode!== 'subscribe' ||!challenge) return null;

if (!props) props = PropertiesService.getScriptProperties();
const messengerToken = props.getProperty('FB_VERIFY_TOKEN') || '';
const whatsappToken = props.getProperty('WHATSAPP_VERIFY_TOKEN') || '';
const ok = (messengerToken && token === messengerToken) ||
(whatsappToken && token === whatsappToken);
if (!ok) {
console.warn('🚨 [平台 Webhook 驗證失敗] hub.verify_token 不符');
return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Forbidden: Invalid verify token'}))
.setMimeType(ContentService.MimeType.JSON);
}
console.log('✅ [平台 Webhook 驗證成功] 已回傳 hub.challenge');
return ContentService.createTextOutput(String(challenge));
}

/**
* 將位元組陣列轉為小寫十六進位字串（供 HMAC 簽章比對用）。
*/
function platformBytesToHex_(bytes) {
const hex = [];
for (let i = 0; i < bytes.length; i++) {
const v = bytes[i] & 0xff;
hex.push((v < 16? '0': '') + v.toString(16));
}
return hex.join('');
}

/**
* 驗證 X-Hub-Signature-256 簽章。
* 注意：GAS 的 doPost(e) 拿不到 HTTP 標頭，所以 v1 的路由不會強制驗簽；
* 此函式保留給未來移到可讀標頭的後端，或 Meta 改以 query 參數傳簽章時使用。
* @param {string} rawBody 原始請求 Body 字串
* @param {string} signatureHeader 'sha256=<hex>' 形式的簽章
* @param {string} appSecret Meta App Secret；未設定時不強制驗證，回傳 true
* @returns {boolean}
*/
function verifyPlatformSignature_(rawBody, signatureHeader, appSecret) {
if (!appSecret) return true;
if (!signatureHeader || signatureHeader.indexOf('sha256=')!== 0) return false;
try {
const expected = platformBytesToHex_(
Utilities.computeHmacSha256Signature(String(rawBody || ''), appSecret)
);
return signatureHeader.slice('sha256='.length).toLowerCase() === expected;
} catch (err) {
console.warn('⚠️ [平台簽章驗證異常]:', err);
return false;
}
}

// ========================================================
// 2. 對外傳送訊息（Messenger / WhatsApp）
// ========================================================

/**
* 以 POST 呼叫 Graph API 的共用小工具。
* 重試規則：429（rate-limit）與 5xx 最多重試 2 次（共 3 次嘗試），指數退避
* 1s → 2s → 4s；429 優先遵守回應的 Retry-After（上限 60 秒）；其他 4xx 不重試。
* 網路層例外（timeout、連線失敗）同樣重試。注意：GAS 的 UrlFetchApp.fetch
* 不提供 timeout 參數，單次呼叫仍可能被平台側掛住約 60 秒；重試次數即為
* 總耗時的上界控制，呼叫端另以 AI 預算與 doPost 期限控管。
* @param {string} url
* @param {string} token
* @param {object} payload
* @param {object} [logCtx] {userId, platform, label, props}：有給才寫失敗日誌 / 計次 / 管理員通知
* @returns {{success:boolean, code:number, body:string, messageId:string, error:string}}
* 成功時 messageId 為 Messenger 的 message_id 或 WhatsApp 的 messages[0].id（wamid），
* 供對帳用；失敗時 messageId 為空字串。
*/
function platformGraphPost_(url, token, payload, logCtx) {
  var lastErr = null;
  var lastCode = 0;
  var lastBody = '';
  var delaysMs = [1000, 2000, 4000];
  for (var attempt = 0; attempt < 3; attempt++) {
    try {
      const res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token},
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      const code = res.getResponseCode();
      const body = res.getContentText() || '';
      lastCode = code;
      lastBody = body;
      if (code >= 200 && code < 300) {
        var messageId = platformParseGraphMessageId_(body);
        if (messageId) console.log('✅ [Graph API 成功] ' + url + ' message_id/wamid: ' + messageId);
        return { success: true, code: code, body: body, messageId: messageId, error: ''};
      }
      var retryable = (code === 429 || (code >= 500 && code < 600));
      console.warn('⚠️ [Graph API 失敗] HTTP ' + code + ' ' + url + ': ' + body.slice(0, 300));
      if (!retryable || attempt === 2) {
        var fail = { success: false, code: code, body: body, messageId: '', error: 'HTTP ' + code};
        platformNoteSendFailure_(logCtx, code, body);
        return fail;
      }
      var waitMs = delaysMs[attempt] || 4000;
      if (code === 429) {
        var retryAfter = platformRetryAfterMs_(res);
        if (retryAfter > 0) waitMs = Math.min(retryAfter, 60000);
      }
      try { Utilities.sleep(waitMs); } catch (sleepErr) {}
    } catch (err) {
      lastErr = err;
      console.warn('⚠️ [Graph API 連線異常] 第 ' + (attempt + 1) + ' 次 ' + url + ':', err);
      if (attempt === 2) {
        platformNoteSendFailure_(logCtx, 0, String(err));
        return { success: false, code: 0, body: '', messageId: '', error: String(err)};
      }
      try { Utilities.sleep(delaysMs[attempt] || 4000); } catch (sleepErr) {}
    }
  }
  platformNoteSendFailure_(logCtx, lastCode, lastBody || String(lastErr || ''));
  return { success: false, code: lastCode, body: lastBody, messageId: '', error: String(lastErr || ('HTTP ' + lastCode))};
}

/**
* 從 Graph API 成功回應解析訊息 id：Messenger 回 message_id，
* WhatsApp 回 messages[0].id（wamid）。解析失敗回空字串，不拋例外。
*/
function platformParseGraphMessageId_(body) {
  try {
    var data = JSON.parse(body || '{}');
    if (data && data.message_id) return String(data.message_id);
    if (data && data.messages && data.messages[0] && data.messages[0].id) return String(data.messages[0].id);
  } catch (e) {}
  return '';
}

/** 讀取 429 回應的 Retry-After（秒，轉毫秒）；沒有或不合法回 0。 */
function platformRetryAfterMs_(res) {
  try {
    var headers = res.getHeaders() || {};
    var raw = headers['Retry-After'] || headers['retry-after'] || headers['Retry-after'];
    var secs = Number(raw);
    if (secs > 0) return secs * 1000;
  } catch (e) {}
  return 0;
}

/**
* 傳送失敗的觀測點：寫一筆 recordSystemLog（沿用既有呼叫簽名，不改其內部），
* 並計次；同一用戶 1 小時內失敗達門檻，或全域每小時失敗達門檻，即以 LINE
* 推播通知管理員一次（每小時最多一次，避免洗版）。logCtx 缺失時只寫 console。
*/
function platformNoteSendFailure_(logCtx, code, detail) {
  if (!logCtx || !logCtx.userId) return;
  var label = logCtx.label || '平台傳送';
  try {
    if (typeof recordSystemLog === 'function') {
      recordSystemLog('平台傳送失敗', logCtx.userId, label + ' HTTP ' + code,
        String(detail || '').slice(0, 200), 'Graph API 傳送失敗（' + (logCtx.platform || '') + '），已重試仍失敗',
        logCtx.platform || 'Messenger/WhatsApp');
    }
  } catch (logErr) {
    console.warn('⚠️ [平台傳送失敗] 寫系統日誌失敗:', logErr);
  }
  try {
    var cache = CacheService.getScriptCache();
    var hourKey = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHH');
    var userKey = 'PLATFORM_FAIL_USER_' + platformHashKey_(String(logCtx.userId));
    var hourCountKey = 'PLATFORM_FAIL_HOUR_' + hourKey;
    var userCount = Number(cache.get(userKey) || 0) + 1;
    var hourCount = Number(cache.get(hourCountKey) || 0) + 1;
    cache.put(userKey, String(userCount), 3600);
    cache.put(hourCountKey, String(hourCount), 3600);
    cache.put('PLATFORM_LAST_FAIL', JSON.stringify({
      time: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'),
      platform: logCtx.platform || '',
      code: code,
      detail: String(detail || '').slice(0, 200)
    }), 3600);
    var needAlert = userCount >= PLATFORM_ADMIN_ALERT_USER_THRESHOLD ||
      hourCount >= PLATFORM_ADMIN_ALERT_HOUR_THRESHOLD;
    if (!needAlert) return;
    var alertedKey = 'PLATFORM_ADMIN_ALERTED_' + hourKey;
    if (cache.get(alertedKey)) return;
    cache.put(alertedKey, '1', 3600);
    platformNotifyAdmin_(logCtx.props,
      '🚨 【Daily-Diet 平台傳送異常】\n平台：' + (logCtx.platform || '?') +
      '\n用戶：' + String(logCtx.userId).slice(0, 40) +
      '\n最近失敗：HTTP ' + code + '（該用戶 1 小時內 ' + userCount + ' 次，全域 ' + hourCount + ' 次）' +
      '\n請檢查 Graph API / Token 狀態；詳見系統日誌「平台傳送失敗」。');
  } catch (countErr) {
    console.warn('⚠️ [平台傳送失敗] 計次 / 管理員通知失敗:', countErr);
  }
}

/** 以 LINE 推播通知管理員（沿用 07:333-352 的 ADMIN_LINE_USER_ID + pushTextMessage 模式）。 */
function platformNotifyAdmin_(props, text) {
  try {
    if (!props) props = PropertiesService.getScriptProperties();
    var adminId = props.getProperty('ADMIN_LINE_USER_ID') || '';
    var lineToken = props.getProperty('LINE_CHANNEL_ACCESS_TOKEN') || props.getProperty('CHANNEL_ACCESS_TOKEN') || '';
    if (!adminId || !lineToken) {
      console.warn('⚠️ [平台管理員通知] ADMIN_LINE_USER_ID 或 LINE token 未設定，無法推播');
      return;
    }
    if (typeof pushTextMessage !== 'function') {
      console.warn('⚠️ [平台管理員通知] pushTextMessage 未定義，無法推播');
      return;
    }
    pushTextMessage(adminId, text, lineToken, props);
  } catch (err) {
    console.warn('⚠️ [平台管理員通知] 推播失敗:', err);
  }
}

/** 管理員診斷端點用的傳送健康摘要（不含任何 token / secret 值，只有是否已設定）。 */
/** 最後一次平台訊息處理的階段麵包屑（Cache，診斷用；不含訊息內容/token）。 */
function platformRunBreadcrumb_(ctx, stage, extra) {
  try {
    CacheService.getScriptCache().put('PLATFORM_LAST_RUN', JSON.stringify({
      time: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'),
      platform: (ctx && ctx.platform) || '',
      stage: stage,
      elapsedMs: (ctx && ctx.startedAtMs) ? (Date.now() - ctx.startedAtMs) : null,
      extra: String(extra || '').slice(0, 200)
    }), 3600);
  } catch (e) {}
}

function platformGetSendHealth_(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  var health = {
    graphApiVersion: PLATFORM_GRAPH_API_VERSION,
    graphBaseUrl: PLATFORM_GRAPH_BASE_URL,
    tokensConfigured: {
      messenger: !!(props.getProperty('FB_PAGE_ACCESS_TOKEN') || ''),
      whatsapp: !!(props.getProperty('WHATSAPP_TOKEN') || '') && !!(props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '')
    },
    hourFailures: 0,
    lastFailure: null,
    lastRun: null
  };
  try {
    var cache = CacheService.getScriptCache();
    var hourKey = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHH');
    health.hourFailures = Number(cache.get('PLATFORM_FAIL_HOUR_' + hourKey) || 0);
    var lastRaw = cache.get('PLATFORM_LAST_FAIL');
    if (lastRaw) { try { health.lastFailure = JSON.parse(lastRaw); } catch (e) {} }
    var runRaw = cache.get('PLATFORM_LAST_RUN');
    if (runRaw) { try { health.lastRun = JSON.parse(runRaw); } catch (e) {} }
  } catch (e) {}
  return health;
}

/**
* 把過長文字依平台上限切段（Messenger 單則上限約 2000 字，WhatsApp 約 4096 字）。
*/
function platformSplitText_(text, maxLen) {
const safe = String(text || '');
if (safe.length <= maxLen) return [safe];
const parts = [];
let rest = safe;
while (rest.length > maxLen) {
let cut = rest.lastIndexOf('\n', maxLen);
if (cut <= 0) cut = maxLen;
parts.push(rest.slice(0, cut));
rest = rest.slice(cut).replace(/^\n/, '');
}
if (rest) parts.push(rest);
return parts;
}

/**
* 傳純文字給 Messenger 用戶。
* @param {string} psid 不含 FB: 前綴的 page-scoped user id
* @param {string} text 要傳的文字
* @param {GoogleAppsScript.Properties.Properties} props
* @param {Array<{title:string,payload:string}>} [quickReplies] 選填，最多 13 個，title 最多 20 字
*/
function sendMessengerText(psid, text, props, quickReplies, tokens) {
if (!psid ||!text) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 psid 或文字'};
if (!props) props = PropertiesService.getScriptProperties();
const token = (tokens && tokens.messenger) || props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!token) {
console.warn('⚠️ [Messenger] FB_PAGE_ACCESS_TOKEN 尚未設定，無法傳送');
platformNoteSendFailure_({ userId: 'FB:' + String(psid), platform: 'messenger', label: 'Messenger 純文字', props: props }, 0, 'FB_PAGE_ACCESS_TOKEN 未設定');
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: 'FB_PAGE_ACCESS_TOKEN 未設定'};
}
let last = { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: ''};
const chunks = platformSplitText_(text, 1800);
last.totalChunks = chunks.length;
for (let i = 0; i < chunks.length; i++) {
const message = { text: chunks[i]};
// 只在最後一段掛快速回覆
if (i === chunks.length - 1 && quickReplies && quickReplies.length > 0) {
message.quick_replies = quickReplies.slice(0, 13).map(function (b) {
return {
content_type: 'text',
title: String(b.title || '').slice(0, 20),
payload: String(b.payload || b.title || '')
};
});
}
last = platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/me/messages',
token,
{ recipient: { id: String(psid)}, messaging_type: 'RESPONSE', message: message},
{ userId: 'FB:' + String(psid), platform: 'messenger', label: 'Messenger 純文字', props: props }
);
last.totalChunks = chunks.length;
last.sentChunks = last.success ? i + 1 : i;
if (!last.success) {
console.warn('⚠️ [Messenger] 長文分段傳送中斷：第 ' + (i + 1) + '/' + chunks.length + ' 段失敗，後段未送出');
break;
}
}
return last;
}

/**
* 傳純文字給 WhatsApp 用戶。
* @param {string} phone 不含 WA: 前綴的手機號碼（國際格式，不含 +，例如 886912345678）
* @param {string} text 要傳的文字
* @param {GoogleAppsScript.Properties.Properties} props
* @param {Array<{id:string,title:string}>} [buttons] 選填，最多 3 個，title 最多 20 字；
* 內文超過 1024 字或超過 3 個按鈕時改走純文字（互動訊息內文上限 1024 字，不截斷）。
*/
function sendWhatsAppText(phone, text, props, buttons, tokens) {
if (!phone ||!text) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少電話號碼或文字'};
if (!props) props = PropertiesService.getScriptProperties();
const token = (tokens && tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
const phoneNumberId = (tokens && tokens.whatsappPhoneId) || props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token ||!phoneNumberId) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 尚未設定，無法傳送');
platformNoteSendFailure_({ userId: 'WA:' + String(phone).replace(/^\+/, ''), platform: 'whatsapp', label: 'WhatsApp 純文字', props: props }, 0, 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定');
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定'};
}
const cleanPhone = String(phone).replace(/^\+/, '').replace(/[^0-9]/g, '');
const url = PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/messages';
const logCtx = { userId: 'WA:' + cleanPhone, platform: 'whatsapp', label: 'WhatsApp 純文字', props: props };
// 有 1~3 個按鈕且內文在 1024 字內時用互動訊息（WhatsApp 互動按鈕上限 3 個、
// 內文上限 1024 字）；內文過長時不截斷，改走下方純文字流程，
// 再由 sendPlatformTextWithActions() 補一則按鈕訊息。
if (buttons && buttons.length > 0 && buttons.length <= 3 && String(text).length <= 1024) {
const res = platformGraphPost_(url, token, {
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'interactive',
interactive: {
type: 'button',
body: { text: String(text).slice(0, 1024)},
action: {
buttons: buttons.slice(0, 3).map(function (b) {
return { type: 'reply', reply: { id: String(b.id || b.title || '').slice(0, 256), title: String(b.title || '').slice(0, 20)}};
})
}
}
}, logCtx);
// 互動訊息發送失敗（例如已超過 24 小時客服窗口）時退回純文字。
if (res && res.success) { res.sentChunks = 1; res.totalChunks = 1; return res; }
}
let last = { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: ''};
const chunks = platformSplitText_(text, 4000);
last.totalChunks = chunks.length;
for (let i = 0; i < chunks.length; i++) {
last = platformGraphPost_(url, token, {
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'text',
text: { preview_url: false, body: chunks[i]}
}, logCtx);
last.totalChunks = chunks.length;
last.sentChunks = last.success ? i + 1 : i;
if (!last.success) {
console.warn('⚠️ [WhatsApp] 長文分段傳送中斷：第 ' + (i + 1) + '/' + chunks.length + ' 段失敗，後段未送出');
break;
}
}
return last;
}

/**
* 依平台傳純文字（ctx.userId 含 FB: / WA: 前綴）。
* @param {{platform:string,userId:string}} ctx 正規化事件
* @param {string} text
* @param {GoogleAppsScript.Properties.Properties} props
* @param {Array} [quickRepliesOrButtons] Messenger 用 {title,payload}，WhatsApp 用 {id,title}
*/
/**
* 一則訊息只讀一次 token：由 handlePlatformEvents() 讀好放進 ctx.tokens，
* 各傳送函式優先用它，缺失時才回退到逐次讀 Script Properties。
* @returns {{messenger:string, whatsapp:string, whatsappPhoneId:string}}
*/
function platformTokens_(props) {
if (!props) props = PropertiesService.getScriptProperties();
return {
messenger: props.getProperty('FB_PAGE_ACCESS_TOKEN') || '',
whatsapp: props.getProperty('WHATSAPP_TOKEN') || '',
whatsappPhoneId: props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || ''
};
}

function sendPlatformText(ctx, text, props, quickRepliesOrButtons) {
if (!ctx ||!ctx.userId) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 ctx.userId'};
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), text, props, quickRepliesOrButtons, ctx.tokens);
}
if (ctx.platform === 'whatsapp') {
return sendWhatsAppText(ctx.userId.replace(/^WA:/, ''), text, props, quickRepliesOrButtons, ctx.tokens);
}
// Telegram 分支（10_TelegramMessaging.js）：quickRepliesOrButtons 在此路徑不使用，
// 要掛按鈕請走 sendPlatformTextWithActions。
if (ctx.platform === 'telegram') {
return sendTelegramText(ctx.userId.replace(/^TG:/, ''), text, props, false);
}
console.warn('⚠️ [平台傳送] 未知平台：' + ctx.platform);
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '未知平台：' + ctx.platform};
}

// ========================================================
// 2b. v2 互動元件：快速回覆 / 輪播卡片 / 互動按鈕 / 選單列表
// ========================================================

/**
* 主選單動作：各平台共用的可點按指令。
* payload / id 一律是可直接執行的指令文字（例如「今日」），
* 由既有的 postback / quick_reply / button_reply / list_reply 正規化路徑轉回指令。
* Messenger 快速回覆上限 13 個、標題上限 20 字；
* WhatsApp 互動按鈕上限 3 個、標題上限 20 字。
*/
function platformMainActions_() {
return [
{ id: '今日', title: '今日', payload: '今日' },
{ id: '建議吃什麼', title: '建議吃什麼', payload: '建議吃什麼' },
{ id: '喝水 500', title: '喝水 500', payload: '喝水 500' },
{ id: '體重', title: '體重', payload: '體重' },
{ id: '功能選單', title: '功能選單', payload: '功能選單' }
];
}

function platformWhatsAppActions_() {
return platformMainActions_().slice(0, 3);
}

/** 去掉倍數前綴/後綴，取得餐點原名（倍數指令定位用）。 */
function platformCleanBaseName_(meal) {
var raw = String((meal && (meal.baseDishName || meal.dish_name)) || '');
return raw.replace(/^[0-9]+(?:\.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim();
}

/**
* 餐點份量倍數選項（2026-12-13 Winnie：meal 卡回覆也要有倍數調整，像 LINE 一樣）。
* id/payload 一律是可直接執行的指令「改 <原名> <m>倍」，由倍數調整 handler 更新該餐並回新卡。
* 原名過長時截短（Telegram callback_data 上限 64 bytes；截短前綴仍可定位餐點）。
*/
function platformPortionActions_(meal, isEn) {
var base = platformCleanBaseName_(meal);
var baseForPayload = base;
while (baseForPayload.length > 4 &&
unescape(encodeURIComponent('改 ' + baseForPayload + ' 0.5倍')).length > 58) {
baseForPayload = baseForPayload.slice(0, -1);
}
var mults = [0.5, 1, 1.5, 2, 3];
var actions = mults.map(function (m) {
return {
id: '改 ' + baseForPayload + ' ' + m + '倍',
title: isEn ? ('x' + m) : (m + ' 倍'),
payload: '改 ' + baseForPayload + ' ' + m + '倍',
mult: m
};
});
actions.push({
id: '自訂倍數 ' + baseForPayload,
title: isEn ? '✏️ Custom x' : '✏️ 自訂倍數',
payload: '自訂倍數 ' + baseForPayload,
mult: null
});
actions.push({
id: '改熱量 ' + baseForPayload,
title: isEn ? '✏️ Edit kcal' : '✏️ 改熱量',
payload: '改熱量 ' + baseForPayload,
mult: null
});
actions.push({
id: '改蛋白質 ' + baseForPayload,
title: isEn ? '✏️ Edit protein' : '✏️ 改蛋白質',
payload: '改蛋白質 ' + baseForPayload,
mult: null
});
return actions;
}

/**
* Messenger 通用範本輪播卡片（generic template）。
* 元素上限 10 個、標題上限 80 字、副標題上限 80 字、每卡按鈕上限 3 個。
* 按鈕為 postback，按下後以 payload 回傳到 webhook（已由正規化處理）。
* @param {Array<{title:string,subtitle:string,buttons?:Array<{title:string,payload:string}>}>} elements
*/
function sendMessengerGenericTemplate_(psid, elements, props, tokens) {
if (!psid || !elements || elements.length === 0) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 psid 或卡片' };
if (!props) props = PropertiesService.getScriptProperties();
const token = (tokens && tokens.messenger) || props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!token) {
console.warn('⚠️ [Messenger] FB_PAGE_ACCESS_TOKEN 尚未設定，無法傳送輪播卡片');
platformNoteSendFailure_({ userId: 'FB:' + String(psid), platform: 'messenger', label: 'Messenger 輪播卡片', props: props }, 0, 'FB_PAGE_ACCESS_TOKEN 未設定');
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: 'FB_PAGE_ACCESS_TOKEN 未設定' };
}
const els = elements.slice(0, 10).map(function (el) {
const out = {
title: String(el.title || '').slice(0, 80),
subtitle: String(el.subtitle || '').slice(0, 80)
};
if (el.buttons && el.buttons.length > 0) {
out.buttons = el.buttons.slice(0, 3).map(function (b) {
return { type: 'postback', title: String(b.title || '').slice(0, 20), payload: String(b.payload || b.title || '') };
});
}
return out;
});
return platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/me/messages',
token,
{
recipient: { id: String(psid) },
messaging_type: 'RESPONSE',
message: { attachment: { type: 'template', payload: { template_type: 'generic', elements: els } } }
},
{ userId: 'FB:' + String(psid), platform: 'messenger', label: 'Messenger 輪播卡片', props: props }
);
}

/**
* WhatsApp 選單列表訊息（interactive list）。
* 內文上限 1024 字、按鈕文字上限 20 字、每列標題上限 24 字、
* 列說明上限 72 字、最多 10 列。點選後以 list_reply.id 回傳到 webhook。
*/
function sendWhatsAppList_(phone, bodyText, buttonText, rows, props, tokens) {
if (!phone || !bodyText || !rows || rows.length === 0) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少參數' };
if (!props) props = PropertiesService.getScriptProperties();
const token = (tokens && tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
const phoneNumberId = (tokens && tokens.whatsappPhoneId) || props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token || !phoneNumberId) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 尚未設定，無法傳送選單');
platformNoteSendFailure_({ userId: 'WA:' + String(phone).replace(/^\+/, ''), platform: 'whatsapp', label: 'WhatsApp 選單列表', props: props }, 0, 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定');
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定' };
}
const cleanPhone = String(phone).replace(/^\+/, '').replace(/[^0-9]/g, '');
return platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/messages',
token,
{
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'interactive',
interactive: {
type: 'list',
body: { text: String(bodyText).slice(0, 1024) },
action: {
button: String(buttonText || '選單').slice(0, 20),
sections: (function () {
var groups = [], byTitle = {};
rows.slice(0, 10).forEach(function (r) {
var t = String(r.section || '功能選單').slice(0, 24);
if (!byTitle[t]) { byTitle[t] = { title: t, rows: [] }; groups.push(byTitle[t]); }
byTitle[t].rows.push({
id: String(r.id || r.title || '').slice(0, 200),
title: String(r.title || '').slice(0, 24),
description: String(r.description || '').slice(0, 72)
});
});
return groups;
})()
}
}
},
{ userId: 'WA:' + cleanPhone, platform: 'whatsapp', label: 'WhatsApp 選單列表', props: props }
);
}

/**
* WhatsApp 補發一則短按鈕訊息（內文只有「👇 點按鈕繼續：」）。
* 用在主內文超過 1024 字、無法直接掛互動按鈕時：先傳純文字，再補這則。
*/
function sendWhatsAppButtonsFollowUp_(phone, props, buttons, tokens) {
const list = (buttons && buttons.length > 0 ? buttons : platformWhatsAppActions_()).slice(0, 3);
return sendWhatsAppText(phone, '👇 點按鈕繼續：', props, list, tokens);
}

/**
* 依平台傳文字並掛上可點按的主選單：
* Messenger 掛快速回覆（4 個）；WhatsApp 掛互動按鈕（3 個）。
* WhatsApp 內文超過 1024 字時，sendWhatsAppText 會先走純文字，
* 成功後再補一則按鈕訊息（互動訊息內文上限 1024 字，不可截斷長文）。
* 內文的純文字本體不變，只附加可點按的動作。
*/
function sendPlatformTextWithActions(ctx, text, props, actions) {
if (!ctx || !ctx.userId) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 ctx.userId' };
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), text, props, actions || platformMainActions_(), ctx.tokens);
}
if (ctx.platform === 'whatsapp') {
const phone = ctx.userId.replace(/^WA:/, '');
const waButtons = (actions && actions.length > 0 && actions.length <= 3) ? actions : platformWhatsAppActions_();
const res = sendWhatsAppText(phone, text, props, waButtons, ctx.tokens);
if (res && res.success && String(text || '').length > 1024) {
// 補發按鈕訊息的結果要留下來：主文成功但按鈕補發失敗時，使用者會看到
// 沒有按鈕的長文；呼叫端可由 followUpOk 判斷，不再直接丟棄回傳值。
const followUp = sendWhatsAppButtonsFollowUp_(phone, props, waButtons, ctx.tokens);
res.followUpOk = !!(followUp && followUp.success);
if (!res.followUpOk) console.warn('⚠️ [WhatsApp] 按鈕補發訊息失敗，主文已送出，使用者看不到按鈕');
}
return res;
}
// Telegram：掛 inline keyboard 主選單（10_TelegramMessaging.js）
if (ctx.platform === 'telegram') {
return sendTelegramText(ctx.userId.replace(/^TG:/, ''), text, props, actions || true);
}
return sendPlatformText(ctx, text, props);
}

/**
* 「今日」輪播卡片的元素：首卡為總結卡（總熱量 / 蛋白質 / 喝水量），
* 之後每餐一卡（最多 9 餐，總卡數上限 10）。
*/
function platformDailySummaryCarouselElements_(todayLogs, goals, isEn, dateStr) {
const totals = platformSumTotals_(todayLogs);
const totalCal = totals.cal, totalPro = totals.pro, totalWat = totals.wat;
const targets = platformGoalTargets_(goals);
const targetCal = targets.cal;
const targetPro = targets.pro;
const elements = [{
title: (isEn ? '📊 Daily Summary ' : '📊 今日總結 ') + dateStr,
subtitle: (isEn ? 'Total: ' : '總計：') + totalCal + ' / ' + targetCal +
(isEn ? ' kcal · ' : ' 大卡 · ') + totalPro + ' / ' + targetPro + 'g ' +
(isEn ? 'protein' : '蛋白質') + ' · 💧 ' + totalWat + 'ml',
buttons: [
{ title: '建議吃什麼', payload: '建議吃什麼' },
{ title: '喝水 500', payload: '喝水 500' }
]
}];
(todayLogs || []).slice(0, 9).forEach(function (l) {
elements.push({
title: String(l.dish_name || '').slice(0, 80),
subtitle: String(l.time || '') + ' · ' + (Number(l.calories) || 0) +
(isEn ? ' kcal / ' : ' 大卡 / ') + (Number(l.protein) || 0) + 'g'
});
});
return elements;
}

// ========================================================
// 2c. 圖片卡片（2026-12-11 Winnie 要求：所有回覆都要精美卡片 + 可點按回覆）
// ========================================================
//
// WhatsApp / Messenger 沒有 LINE Flex 的自由排版，做法是：
// GAS 用 Google Slides 畫一張卡片 → Slides API thumbnail 匯出 PNG →
// 上傳媒體 → WhatsApp 用互動按鈕訊息的 image header（卡片 + 按鈕同一則），
// Messenger 用 image attachment + quick replies。
// 任何一步失敗（生成 / 上傳 / 傳送）一律退回既有純文字 + 按鈕，
// 使用者永遠會收到回覆。Telegram 維持文字 + inline keyboard。
//
// ⚠️ SlidesApp / DriveApp 會新增 OAuth scope（presentations / drive）：
// 第一次部署新版前，必須先在 GAS 編輯器手動執行一次 tempImageCardDryRun()
// 完成授權，否則 executeAs 部署者的 web app 會因未授權而失敗（連 LINE 都受影響）。
// 緊急停用：Script Properties 設 PLATFORM_IMAGE_CARDS=off（不用重新部署）。

var PLATFORM_CARD_COVER_URL = 'https://winnie-lin.space/daily-diet/cover-photo.jpg';
var PLATFORM_CARD_FONT = 'Zen Maru Gothic'; // 與網頁版 fontFamily sans 一致（LINE 粉彩色票保留）
var PLATFORM_CARD_HEAD_FONT = 'Zen Maru Gothic'; // 網頁版/LINE 同款圓體標題字

function platformImageCardsEnabled_(props) {
try {
if (!props) props = PropertiesService.getScriptProperties();
return String(props.getProperty('PLATFORM_IMAGE_CARDS') || 'on').toLowerCase() !== 'off';
} catch (e) { return true; }
}

/** 卡片用目標值：在 platformGoalTargets_ 基礎上補碳水 / 脂肪（未設定時依熱量比例推估）。 */
function platformCardTargets_(goals) {
var t = platformGoalTargets_(goals);
goals = goals || {};
t.carb = Number(goals.carbs) || Math.round(t.cal * 0.5 / 4);
t.fat = Number(goals.fat) || Math.round(t.cal * 0.3 / 9);
return t;
}

function platformCardTruncate_(s, max) {
s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/**
* 句子邊界截斷（2026-12-11 吃字修復）：超長時在句號/驚嘆號等句末處收尾，
* 找不到句末才退到逗號處加 …，永遠不切在詞中間。
*/
function platformCardSentenceTruncate_(s, max) {
var str = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
if (str.length <= max) return str;
var cut = str.slice(0, max);
var end = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'),
cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
if (end >= max * 0.4) return cut.slice(0, end + 1).trim();
var comma = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('、'), cut.lastIndexOf('；'), cut.lastIndexOf(', '));
if (comma >= max * 0.4) return cut.slice(0, comma).trim() + '…';
return cut.replace(/\s+\S*$/, '').trim() + '…';
}

function platformCardPct_(value, target) {
if (!target || target <= 0) return 0;
return Math.max(0, Math.min(1, (Number(value) || 0) / target));
}

/** 估算文字寬度（em）：全形/中日韓/emoji 約 1、半形約 0.55、空白 0.3。用於版面預留，避免文字溢出重疊。 */
function platformCardTextUnits_(s) {
var str = String(s == null ? '' : s);
var units = 0;
for (var i = 0; i < str.length; i++) {
var c = str.charCodeAt(i);
if (c === 32) units += 0.3;
else if (c < 128) units += 0.55;
else if (c >= 0xD800 && c <= 0xDFFF) units += 0.5; // surrogate pair 合計 1em
else units += 1;
}
return units;
}

/** 把文字截到 maxUnits em 寬內（超出加 …），保證單列不換行溢出。 */
function platformCardFitText_(s, maxUnits) {
var str = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
if (platformCardTextUnits_(str) <= maxUnits) return str;
var out = '';
var units = 0;
for (var i = 0; i < str.length; i++) {
var w = platformCardTextUnits_(str.charAt(i));
if (units + w > maxUnits - 0.9) break;
out += str.charAt(i);
units += w;
}
return out.replace(/\s+$/, '') + '…';
}

/** 估算文字在 widthPx 寬、font pt 下會佔幾列（含明確換行）。 */
function platformCardWrapLines_(s, widthPx, font) {
var parts = String(s == null ? '' : s).split('\n');
var total = 0;
for (var i = 0; i < parts.length; i++) {
total += Math.max(1, Math.ceil(platformCardTextUnits_(parts[i]) * font * 1.12 / widthPx)); // 1.12 安全係數：Slides 實際字寬比估算寬，防換行重疊
}
return total;
}

// ---------- Slides 繪圖小工具（座標以 720x405 為設計基準，依實際頁面等比縮放） ----------

function cardRect_(slide, x, y, w, h, fill, lineColor, weight) {
var shape = slide.insertShape(SlidesApp.ShapeType.ROUND_RECTANGLE, x, y, w, h);
if (fill === 'transparent') shape.getFill().setTransparent();
else shape.getFill().setSolidFill(fill);
if (lineColor) {
shape.getBorder().getLineFill().setSolidFill(lineColor);
shape.getBorder().setWeight(weight || 1);
} else {
shape.getBorder().setTransparent();
}
return shape;
}

/** 滿版色帶：直角矩形貼齊圖片邊緣（2026-12-11 Winnie：邊框圓弧與圖片不符，改滿版）。 */
/**
* 固定圓角半徑面板（2026-12-13 Winnie：邊框出界、不夠精緻）：
* Slides ROUND_RECTANGLE 的圓角半徑隨形狀高度放大（卡高 368 → 半徑約 60），
* 四角曲線遠離圖片邊緣、陰影在右下堆成厚黑塊，看起來像出界。
* 改用矩形 + 四角圓形拼出半徑固定（r）的面板，邊框/陰影都完整留在畫布內。
*/
function cardPanel_(slide, x, y, w, h, r, fill) {
var parts = [
[SlidesApp.ShapeType.RECTANGLE, x + r, y, w - 2 * r, h],
[SlidesApp.ShapeType.RECTANGLE, x, y + r, w, h - 2 * r],
[SlidesApp.ShapeType.ELLIPSE, x, y, 2 * r, 2 * r],
[SlidesApp.ShapeType.ELLIPSE, x + w - 2 * r, y, 2 * r, 2 * r],
[SlidesApp.ShapeType.ELLIPSE, x, y + h - 2 * r, 2 * r, 2 * r],
[SlidesApp.ShapeType.ELLIPSE, x + w - 2 * r, y + h - 2 * r, 2 * r, 2 * r]
];
for (var i = 0; i < parts.length; i++) {
var shape = slide.insertShape(parts[i][0], parts[i][1], parts[i][2], parts[i][3], parts[i][4]);
shape.getFill().setSolidFill(fill);
shape.getBorder().setTransparent();
}
}

function cardBand_(slide, x, y, w, h, fill) {
var shape = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, x, y, w, h);
shape.getFill().setSolidFill(fill);
shape.getBorder().setTransparent();
return shape;
}

function cardText_(slide, text, x, y, w, h, size, bold, color, align, fontFamily) {
var box = slide.insertTextBox(String(text || ''), x, y, w, h);
var range = box.getText();
var style = range.getTextStyle();
style.setFontFamily(fontFamily || PLATFORM_CARD_FONT);
style.setFontSize(size);
style.setBold(!!bold);
style.setForegroundColor(color || '#18181B');
var para = range.getParagraphStyle();
para.setParagraphAlignment(align || SlidesApp.ParagraphAlignment.START);
try { para.setLineSpacing(135); } catch (e) {}
box.setContentAlignment(SlidesApp.ContentAlignment.TOP);
return box;
}

/** 進度條：標籤 + 數值在上（大字），軌道 + 填充在下。回傳下一個 y（設計座標）。 */
function cardBar_(slide, x, y, w, label, valueText, pct, color, u) {
u = u || 1;
cardText_(slide, label, x, y, w * 0.42, 36 * u, Math.round(25 * u), true, '#3F3F46');
cardText_(slide, valueText, x + w * 0.38, y, w * 0.62, 36 * u, Math.round(25 * u), false, '#52525B', SlidesApp.ParagraphAlignment.END);
cardRect_(slide, x, y + 36 * u, w, 17 * u, '#E4E4E7');
var fillW = Math.max(20 * u, Math.round(w * platformCardPct_(pct, 1)));
cardRect_(slide, x, y + 36 * u, fillW, 17 * u, color);
return y + 68 * u;
}

/**
* 把卡片規格畫成一張 Slides 再匯出 PNG blob；失敗回 null（呼叫端退回文字）。
* spec: {title, subtitle, hero, heroSub, bars:[{label,valueText,pct,color}],
*        lines:[string], footer}
* 版面（2026-12-11 Winnie 實測回饋：樣式陽春、文字太小又太密）：
* 大字、寬行距、列數少而疏，像 LINE Flex 一眼可讀，手機寬度不用放大。
* 暫存簡報匯出後立即丟垃圾桶，不留 Drive 垃圾。
*/
function platformRenderCardPng_(spec) {
var pres = null;
try {
pres = SlidesApp.create('DailyDiet-card-temp');
var slide = pres.getSlides()[0];
var W = pres.getPageWidth();
var H = pres.getPageHeight();
var sx = W / 720;
var sy = H / 405;
function X(v) { return v * sx; }
function Y(v) { return v * sy; }
// 設計語言（2026-12-13 Winnie：要有網頁版/LINE 版的感覺）：
// neo-brutalism — 奶油底 #FFFDF5、白卡黑粗框 + 硬陰影（.neo-card）、
// 黃色 #FDE047 標題膠囊、粉彩列（LINE Flex 同色票）、黑框進度條、
// 圓體標題字 Zen Maru Gothic、右上 🐼 DAILY DIET 字標。
slide.getBackground().setSolidFill('#FFFDF5');
cardPanel_(slide, X(39), Y(25), X(646), Y(356), X(32), '#000000'); // 硬陰影 shadow-neo（偏移 5，完整在畫布內）
cardPanel_(slide, X(34), Y(20), X(646), Y(356), X(32), '#000000'); // 黑框外緣 border-4
cardPanel_(slide, X(38), Y(24), X(638), Y(348), X(28), '#FFFFFF'); // 白卡面（框厚 4、圓角 32）
// Header 黃色膠囊（黑框、rounded-2xl 半徑 16），標題左、字標右，預留寬度不重疊
cardPanel_(slide, X(52), Y(32), X(610), Y(50), X(18), '#000000');
cardPanel_(slide, X(54), Y(34), X(606), Y(46), X(16), '#FDE047');
cardText_(slide, platformCardFitText_(spec.title || 'Daily Diet', 330 / 26), X(72), Y(43), X(330), Y(36), 26, true, '#000000', null, PLATFORM_CARD_HEAD_FONT);
cardText_(slide, platformCardFitText_(spec.subtitle || '🐼 DAILY DIET', 228 / 19), X(412), Y(47), X(228), Y(30), 19, true, '#000000', SlidesApp.ParagraphAlignment.END, PLATFORM_CARD_HEAD_FONT);

var bars = (spec.bars || []).slice(0, 4);
var lines = spec.lines || [];
var footerInHero = bars.length > 0 && lines.length > 0;

// 流式版面：每一區依實際列數預留高度，下一區從上一區結束 + 間隔開始。
var heroY = bars.length ? 92 : (lines.length === 0 ? 148 : (lines.length === 1 ? 124 : (lines.length === 2 ? 112 : 92))); // 稀疏卡置中
var heroW = (spec.bars && spec.bars.length > 0) ? 300 : 606;
var heroFont = spec.heroFont || (lines.length >= 6 ? 36 : 46); // 多行卡（週報 7 行）縮 hero 讓全部行顯示
var heroText = '';
var heroH = 0;
if (spec.hero) {
var heroUnits = platformCardTextUnits_(spec.hero);
if (spec.fullLines) {
heroFont = Math.max(22, Math.min(heroFont, 30, Math.floor(heroW * 2 / (heroUnits * 1.12))));
heroText = String(spec.hero);
} else {
var heroCap = heroW / 46;
heroFont = heroUnits <= heroCap * 0.82 ? heroFont : (heroUnits <= heroCap * 1.15 ? Math.min(heroFont, 36) : 30);
heroText = platformCardFitText_(spec.hero, heroW / heroFont * 2);
}
var heroLines = Math.min(2, platformCardWrapLines_(heroText, heroW, heroFont));
heroH = Math.ceil(heroLines * heroFont * 1.32);
cardText_(slide, heroText, X(54), Y(heroY), X(heroW), Y(heroH), heroFont, true, '#000000', null, PLATFORM_CARD_HEAD_FONT);
}
var heroSubY = heroY + heroH + 4;
var heroSubH = 0;
if (spec.heroSub) {
var subMaxLines = heroW > 300 ? 4 : 3;
var subFont = spec.heroSubFont || (lines.length >= 6 ? 17 : 19);
var subLines = Math.min(subMaxLines, platformCardWrapLines_(spec.heroSub, heroW, subFont));
var subText = String(spec.heroSub).split('\n').slice(0, subMaxLines).join('\n');
if (platformCardWrapLines_(subText, heroW, subFont) > subMaxLines) {
subText = platformCardSentenceTruncate_(subText.replace(/\n/g, ' '),
Math.floor(heroW / subFont * subMaxLines));
subLines = Math.min(subMaxLines, platformCardWrapLines_(subText, heroW, subFont));
}
heroSubH = subLines * Math.round(subFont * 1.32);
cardText_(slide, subText, X(54), Y(heroSubY), X(heroW), Y(heroSubH), subFont, false, '#52525B');
}
var leftEnd = heroSubY + heroSubH;
// footer highlight（還可吃）：左欄黃色小膠囊黑框，獨立預留高度
if (footerInHero && spec.footer) {
cardPanel_(slide, X(52), Y(leftEnd + 2), X(304), Y(38), X(16), '#000000');
cardPanel_(slide, X(54), Y(leftEnd + 4), X(300), Y(34), X(14), '#FEF9C3');
cardText_(slide, platformCardFitText_(spec.footer, 268 / 20), X(70), Y(leftEnd + 9), X(268), Y(28), 20, true, '#854D0E');
leftEnd = leftEnd + 4 + 34;
}

// 進度條（右欄：標籤左、數值右；軌道黑框，填充在框內）
var by = 96;
for (var i = 0; i < bars.length; i++) {
cardText_(slide, platformCardFitText_(bars[i].label, 110 / 17), X(374), Y(by), X(110), Y(24), 17, true, '#18181B');
cardText_(slide, platformCardFitText_(bars[i].valueText, 176 / 17), X(484), Y(by), X(176), Y(24), 17, false, '#52525B', SlidesApp.ParagraphAlignment.END);
cardRect_(slide, X(374), Y(by + 27), X(286), Y(14), '#F4F4F5');
cardRect_(slide, X(376), Y(by + 29), X(Math.max(10, Math.round(282 * platformCardPct_(bars[i].pct, 1)))), Y(10), bars[i].color);
cardRect_(slide, X(374), Y(by + 27), X(286), Y(14), 'transparent', '#000000', 2);
by += 40;
}
var barsEnd = bars.length > 0 ? 96 + (bars.length - 1) * 40 + 41 : 0;

// 內文列：粉彩膠囊列（LINE Flex 同色票輪替）+ 黑框，逐列疏排。
// fullLines（建議選項）：完整菜名換行、絕不用 … 吃字；放不下縮字級（下限 16）。
var bottomLimit = (!footerInHero && spec.footer) ? 306 : 364;
var lineY = Math.max(leftEnd, barsEnd) + 10;
var chipColors = ['#FEF9C3', '#EFF6FF', '#FFF1F2', '#ECFEFF', '#DCFCE7'];
var chipMode = lines.length <= 4 && !(spec.footer && lines.length > 2); // 有 footer 時 3 行以上 compact，避免只顯示一半
if (lines.length > 0 && lineY < bottomLimit - 36) {
var lineFont = spec.lineFont || 23;
var maxLineRows = spec.fullLines ? 3 : 2;
function lineRows_(f) {
var t = 0;
for (var q = 0; q < lines.length; q++) t += Math.min(maxLineRows, platformCardWrapLines_(lines[q], 570, f));
return t;
}
function linesHeight_(f) {
var rowsH = lineRows_(f) * Math.round(f * 1.4);
return chipMode ? rowsH + lines.length * 16 - 6 : rowsH + (lines.length - 1) * 4;
}
var minLineFont = spec.fullLines ? 14 : 16;
while (lineFont > minLineFont && lineY + linesHeight_(lineFont) > bottomLimit) lineFont--;
var rowH = Math.round(lineFont * 1.4);
var shown = [];
var usedH = 0;
for (var li = 0; li < lines.length; li++) {
var need = Math.min(maxLineRows, platformCardWrapLines_(lines[li], 570, lineFont));
var itemH = chipMode ? need * rowH + 10 : need * rowH;
var gapH = chipMode ? 6 : 4;
var reserveH = (li < lines.length - 1 && !spec.fullLines) ? rowH + gapH + (chipMode ? 10 : 0) : 0;
if (usedH + itemH + reserveH > bottomLimit - lineY && shown.length > 0) break;
if (usedH + itemH > bottomLimit - lineY && shown.length > 0) break;
shown.push({ text: spec.fullLines ? String(lines[li]) : platformCardSentenceTruncate_(lines[li], 56), rows: need, itemH: itemH });
usedH += itemH + gapH;
}
var curY = lineY;
for (var j = 0; j < shown.length; j++) {
if (chipMode) {
cardPanel_(slide, X(52), Y(curY - 2), X(610), Y(shown[j].itemH + 4), X(16), '#000000');
cardPanel_(slide, X(54), Y(curY), X(606), Y(shown[j].itemH), X(14), chipColors[j % chipColors.length]);
cardText_(slide, shown[j].text, X(72), Y(curY + 5), X(570), Y(shown[j].rows * rowH), lineFont, false, '#18181B');
curY += shown[j].itemH + 6;
} else {
cardRect_(slide, X(58), Y(curY + 3), X(9), Y(Math.max(16, shown[j].itemH - 6)), '#FDE047', '#000000', 1.5);
cardText_(slide, shown[j].text, X(78), Y(curY), X(582), Y(shown[j].rows * rowH), lineFont, false, '#18181B');
curY += shown[j].itemH + 4;
}
}
if (shown.length < lines.length) {
cardText_(slide, '…還有 ' + (lines.length - shown.length) + ' 項', X(72), Y(curY), X(570), Y(rowH), lineFont, false, '#52525B');
}
}

// Footer 黑色膠囊 + 黃字（網頁版黑底黃字按鈕感）
if (spec.footer && !footerInHero) {
cardPanel_(slide, X(54), Y(324), X(606), Y(40), X(16), '#000000');
cardText_(slide, platformCardFitText_(spec.footer, 570 / 22), X(72), Y(332), X(570), Y(30), 22, true, '#FDE047', SlidesApp.ParagraphAlignment.CENTER, PLATFORM_CARD_HEAD_FONT);
}


pres.saveAndClose();
var presId = pres.getId();
var pageId = slide.getObjectId();
pres = null;

var blob = platformFetchCardPng_(presId, pageId);
platformTrashTempPres_(presId);
if (!blob) return null;
blob.setContentType('image/png');
blob.setName('daily-diet-card.png');
return blob;
} catch (err) {
console.warn('⚠️ [圖片卡片] 生成失敗，退回文字：', err);
try { CacheService.getScriptCache().put('PLATFORM_CARD_LAST_ERROR', JSON.stringify({time: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'), stage: 'render', error: String(err && err.stack || err).slice(0, 400)}), 86400); } catch (e2) {}
try { if (pres) platformTrashTempPres_(pres.getId()); } catch (e) {}
return null;
}
}

/**
* WhatsApp 卡片 body 簡短版：卡片已載詳細內容，body 只留一行摘要 + 點按鈕提示，
* 不再整段重複餐點列表。含連結 / 綁定碼 / ID 的訊息保留全文（需要複製或點開）。
*/
function platformShortCardBody_(spec, fallbackText) {
var full = String(fallbackText || '');
if (/https?:\/\//.test(full)) return full;
if (spec && /^[A-Za-z0-9]{8}$/.test(String(spec.hero || ''))) return full;
if (spec && /我的 ID|My ID/.test(String(spec.title || ''))) return full;
var parts = [];
if (spec && spec.footer && !/點下面按鈕|Tap below/.test(spec.footer)) parts.push('*' + spec.footer + '*');
parts.push('👇 點按鈕繼續');
return parts.join('\n\n');
}

/**
* 匯出簡報第一頁 PNG，三段 fallback：
* 1) Slides API thumbnail（LARGE=1600px；需 GCP 專案啟用 Slides API，
*    未啟用會回 403 SERVICE_DISABLED — 2026-12-11 dry-run 實測）
* 2) docs.google.com export/png（不需啟用 API，OAuth token 即可）
* 3) DriveApp thumbnail blob（尺寸較小，最後手段）
* 失敗 log 附截斷 response body（不含 token）方便診斷。
*/
function platformFetchCardPng_(presId, pageId) {
var auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
function logFail_(stage, res) {
var body = '';
try { body = String(res.getContentText() || '').slice(0, 300); } catch (e) {}
console.warn('⚠️ [圖片卡片] ' + stage + ' 失敗 HTTP ' + res.getResponseCode() + ' body=' + body);
try { CacheService.getScriptCache().put('PLATFORM_CARD_LAST_ERROR', JSON.stringify({time: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'), stage: stage, error: 'HTTP ' + res.getResponseCode() + ' ' + body}), 86400); } catch (e2) {}
}
// 1) docs export/png（實測可用路徑優先，避免每次先吃一次 403）
try {
var exportRes = UrlFetchApp.fetch(
'https://docs.google.com/presentation/d/' + encodeURIComponent(presId) +
'/export/png?id=' + encodeURIComponent(presId) +
'&pageid=' + encodeURIComponent(pageId),
{ headers: auth, muteHttpExceptions: true, followRedirects: true }
);
if (exportRes.getResponseCode() === 200) {
var exportBlob = exportRes.getBlob();
if (exportBlob && exportBlob.getBytes().length > 1000) return exportBlob;
console.warn('⚠️ [圖片卡片] export/png 回傳過小 bytes=' + (exportBlob ? exportBlob.getBytes().length : 0));
} else {
logFail_('export/png', exportRes);
}
} catch (e) { console.warn('⚠️ [圖片卡片] export/png 例外:', e); }
// 2) Slides API thumbnail（GCP 未啟用 Slides API 時回 403，僅作備援）
try {
var thumbRes = UrlFetchApp.fetch(
'https://slides.googleapis.com/v1/presentations/' + encodeURIComponent(presId) +
'/pages/' + encodeURIComponent(pageId) +
'/thumbnail?thumbnailProperties.thumbnailSize=LARGE&thumbnailProperties.mimeType=PNG',
{ headers: auth, muteHttpExceptions: true }
);
if (thumbRes.getResponseCode() === 200) {
var contentUrl = (JSON.parse(thumbRes.getContentText() || '{}') || {}).contentUrl;
if (contentUrl) {
var imgRes = UrlFetchApp.fetch(contentUrl, { muteHttpExceptions: true });
if (imgRes.getResponseCode() === 200) return imgRes.getBlob();
logFail_('PNG 下載', imgRes);
}
} else {
logFail_('thumbnail 匯出', thumbRes);
}
} catch (e) { console.warn('⚠️ [圖片卡片] thumbnail 例外:', e); }
// 3) DriveApp thumbnail
try {
var thumbBlob = DriveApp.getFileById(presId).getThumbnail();
if (thumbBlob && thumbBlob.getBytes().length > 1000) return thumbBlob;
console.warn('⚠️ [圖片卡片] Drive thumbnail 不可用');
} catch (e) { console.warn('⚠️ [圖片卡片] Drive thumbnail 例外:', e); }
return null;
}

function platformTrashTempPres_(presId) {
try { DriveApp.getFileById(presId).setTrashed(true); } catch (e) {
console.warn('⚠️ [圖片卡片] 暫存簡報清除失敗:', e);
}
}

// ---------- 卡片規格組裝 ----------

function platformDailyCardSpec_(todayLogs, goals, isEn) {
var totals = platformSumTotals_(todayLogs);
var targets = platformCardTargets_(goals);
var dateStr = getTodayDateString();
var remain = targets.cal - totals.cal;
var lines = (todayLogs || []).slice(0, 4).map(function (l) {
return (l.time || '') + '  ' + String(l.dish_name || '') +
' — ' + (Number(l.calories) || 0) + (isEn ? ' kcal' : ' 大卡') +
' · ' + (isEn ? 'protein ' : '蛋白質 ') + (Number(l.protein) || 0) + 'g';
});
if ((todayLogs || []).length > 4) {
lines.push(isEn ? '…and ' + (todayLogs.length - 4) + ' more — send 管理 for all' : '…還有 ' + (todayLogs.length - 4) + ' 餐，傳「管理」看全部');
}
if (lines.length === 0) {
lines = [isEn ? 'No meals logged yet — send a food photo to start! 🐼'
: '今天還沒有紀錄，傳一張餐點照片就可以開始囉！🐼'];
}
return {
title: (isEn ? '📊 Daily Summary' : '📊 今日總結') + ' · ' + dateStr.slice(5).replace('-', '/'),
subtitle: '🐼 DAILY DIET',
hero: totals.cal + ' / ' + targets.cal,
heroSub: (isEn ? 'carbs ' : '碳水 ') + totals.carb + 'g · ' + (isEn ? 'fat ' : '脂肪 ') + totals.fat + 'g',
lineFont: 21,
bars: [
{ label: isEn ? 'Calories' : '熱量', valueText: totals.cal + ' / ' + targets.cal + (isEn ? ' kcal' : ' 大卡'), pct: platformCardPct_(totals.cal, targets.cal), color: remain >= 0 ? '#16A34A' : '#E11D48' },
{ label: isEn ? 'Protein' : '蛋白質', valueText: totals.pro + ' / ' + targets.pro + 'g', pct: platformCardPct_(totals.pro, targets.pro), color: '#2563EB' },
{ label: isEn ? 'Water' : '喝水', valueText: totals.wat + ' / ' + targets.wat + 'ml', pct: platformCardPct_(totals.wat, targets.wat), color: '#0891B2' }
],
lines: lines,
footer: remain >= 0
? (isEn ? '🎯 ' + remain + ' kcal left today' : '🎯 今天還可吃 ' + remain + ' 大卡')
: (isEn ? '⚠️ ' + (-remain) + ' kcal over goal' : '⚠️ 已超出目標 ' + (-remain) + ' 大卡')
};
}

function platformMealCardSpec_(meal, todayLogs, goals, isEn) {
var totals = platformSumTotals_(todayLogs);
var targets = platformCardTargets_(goals);
var comment = platformCardSentenceTruncate_(meal.panda_comment || meal.comment || '', 56);
var lines = [];
if (comment) lines.push('🐼 ' + comment);
lines.push('💧 ' + (isEn ? 'Water today: ' : '今日喝水：') + totals.wat + ' / ' + targets.wat + 'ml');
return {
title: isEn ? '✅ Meal logged' : '✅ 已記錄',
subtitle: '🐼 DAILY DIET',
hero: platformCardTruncate_(meal.dish_name || (isEn ? 'Meal' : '美味餐點'), 22),
heroSub: (meal.time ? meal.time + ' · ' : '') + (Number(meal.calories) || 0) + (isEn ? ' kcal' : ' 大卡') +
' · ' + (isEn ? 'protein ' : '蛋白質 ') + (Number(meal.protein) || 0) + 'g',
bars: [ // 四條一致用今日累計/目標（單餐數值左邊 heroSub 已有），避免誤讀
{ label: isEn ? 'Protein' : '蛋白質', valueText: totals.pro + ' / ' + targets.pro + 'g', pct: platformCardPct_(totals.pro, targets.pro), color: '#2563EB' },
{ label: isEn ? 'Carbs' : '碳水', valueText: totals.carb + ' / ' + targets.carb + 'g', pct: platformCardPct_(totals.carb, targets.carb), color: '#F59E0B' },
{ label: isEn ? 'Fat' : '脂肪', valueText: totals.fat + ' / ' + targets.fat + 'g', pct: platformCardPct_(totals.fat, targets.fat), color: '#E11D48' },
{ label: isEn ? 'Today kcal' : '今日熱量', valueText: totals.cal + ' / ' + targets.cal, pct: platformCardPct_(totals.cal, targets.cal), color: '#16A34A' }
],
lines: lines,
footer: '' // 按鈕已有提示，卡內 footer 易與長菜名換行重疊
};
}

/** 通用卡片：建議 / 喝水 / 體重 / 語言 / 閒聊 / 錯誤都走這裡。 */
function platformGenericCardSpec_(title, hero, heroSub, lines, footer, isEn) {
return {
title: title,
subtitle: '🐼 DAILY DIET',
hero: platformCardTruncate_(hero || '', 28),
heroSub: platformCardSentenceTruncate_(heroSub || '', 120),
bars: [],
lines: (lines || []).map(function (l) { return platformCardSentenceTruncate_(l, 56); }).slice(0, 7),
footer: footer === undefined ? (isEn ? '👇 Tap below to continue' : '👇 點下面按鈕繼續') : footer
};
}

/**
* 建議卡規格（2026-12-12 Winnie：選項菜名不得 … 吃字）：
* 完整菜名換行顯示（fullLines），大卡/蛋白質接在菜名後；hero/heroSub
* 縮小騰高度，極長菜名由渲染端自動縮字級，永不截斷。
*/
function platformRecommendationCardSpec_(rec, isEn) {
var options = (rec && rec.options) ? rec.options : [];
var first = options[0] ? String(options[0].dish_name || '').split(/[+＋]/)[0].trim() : '';
return {
title: isEn ? '🍽️ What to eat next?' : '🍽️ 下一餐吃什麼？',
subtitle: '🐼 DAILY DIET',
hero: first ? (isEn ? 'Top pick: ' : '首選：') + first : (isEn ? 'Recommendation' : '推薦'),
heroSub: rec && rec.coach_comment ? '🐼 ' + platformCardSentenceTruncate_(rec.coach_comment, 60) : '',
bars: [],
lines: options.map(function (opt, i) {
return (i + 1) + '. ' + String(opt.dish_name || '') + ' · ' +
(Number(opt.calories) || 0) + (isEn ? ' kcal / ' : ' 大卡 / ') + (Number(opt.protein) || 0) + 'g';
}),
footer: '',
fullLines: true,
heroFont: 34,
heroSubFont: 17,
lineFont: 21
};
}

// ---------- 媒體上傳與卡片傳送 ----------

/** 上傳 PNG 到 WhatsApp 媒體庫，回傳 media id；失敗回 ''。 */
function platformUploadWhatsAppMedia_(blob, props, tokens) {
try {
if (!props) props = PropertiesService.getScriptProperties();
var token = (tokens && tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
var phoneNumberId = (tokens && tokens.whatsappPhoneId) || props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token || !phoneNumberId || !blob) return '';
var res = UrlFetchApp.fetch(
PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/media',
{
method: 'post',
headers: { Authorization: 'Bearer ' + token },
payload: { messaging_product: 'whatsapp', type: 'image/png', file: blob },
muteHttpExceptions: true
}
);
if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
console.warn('⚠️ [圖片卡片] WhatsApp 媒體上傳失敗 HTTP ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
return '';
}
return String((JSON.parse(res.getContentText() || '{}') || {}).id || '');
} catch (err) {
console.warn('⚠️ [圖片卡片] WhatsApp 媒體上傳異常：', err);
return '';
}
}

/**
* WhatsApp 卡片訊息：互動按鈕訊息 + image header（卡片與按鈕同一則）。
* body 超過 1024 字時改 image + caption，再補按鈕訊息。
*/
function sendWhatsAppCard_(phone, blob, bodyText, buttons, props, tokens) {
var mediaId = platformUploadWhatsAppMedia_(blob, props, tokens);
if (!mediaId) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '媒體上傳失敗' };
if (!props) props = PropertiesService.getScriptProperties();
var token = (tokens && tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
var phoneNumberId = (tokens && tokens.whatsappPhoneId) || props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
var cleanPhone = String(phone).replace(/^\+/, '').replace(/[^0-9]/g, '');
var url = PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/messages';
var logCtx = { userId: 'WA:' + cleanPhone, platform: 'whatsapp', label: 'WhatsApp 圖片卡片', props: props };
var btns = (buttons && buttons.length > 0 ? buttons : platformWhatsAppActions_()).slice(0, 3);
if (String(bodyText || '').length <= 1024) {
var res = platformGraphPost_(url, token, {
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'interactive',
interactive: {
type: 'button',
header: { type: 'image', image: { id: mediaId } },
body: { text: String(bodyText || '👇') },
action: {
buttons: btns.map(function (b) {
return { type: 'reply', reply: { id: String(b.id || b.title || '').slice(0, 256), title: String(b.title || '').slice(0, 20) } };
})
}
}
}, logCtx);
if (res && res.success) { res.sentChunks = 1; res.totalChunks = 1; return res; }
console.warn('⚠️ [圖片卡片] WhatsApp 互動卡片失敗，改 image + caption');
}
var imgRes = platformGraphPost_(url, token, {
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'image',
image: { id: mediaId, caption: String(bodyText || '').slice(0, 1024) }
}, logCtx);
if (!imgRes || !imgRes.success) return imgRes;
var followUp = sendWhatsAppButtonsFollowUp_(cleanPhone, props, btns, tokens);
imgRes.followUpOk = !!(followUp && followUp.success);
imgRes.sentChunks = 1;
imgRes.totalChunks = 1;
return imgRes;
}

/** Messenger 卡片訊息：上傳 image attachment + quick replies。 */
function sendMessengerCard_(psid, blob, props, tokens, actions) {
try {
if (!props) props = PropertiesService.getScriptProperties();
var token = (tokens && tokens.messenger) || props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!token || !blob) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 token 或圖片' };
var upRes = UrlFetchApp.fetch(PLATFORM_GRAPH_BASE_URL + '/me/message_attachments', {
method: 'post',
headers: { Authorization: 'Bearer ' + token },
payload: {
message: JSON.stringify({ attachment: { type: 'image', payload: { is_reusable: true } } }),
filedata: blob
},
muteHttpExceptions: true
});
if (upRes.getResponseCode() < 200 || upRes.getResponseCode() >= 300) {
console.warn('⚠️ [圖片卡片] Messenger 附件上傳失敗 HTTP ' + upRes.getResponseCode() + ': ' + upRes.getContentText().slice(0, 200));
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '附件上傳失敗' };
}
var attachmentId = String((JSON.parse(upRes.getContentText() || '{}') || {}).attachment_id || '');
if (!attachmentId) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '附件上傳無 id' };
return platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/me/messages',
token,
{
recipient: { id: String(psid) },
messaging_type: 'RESPONSE',
message: {
attachment: { type: 'image', payload: { attachment_id: attachmentId } },
quick_replies: (actions && actions.length > 0 ? actions : platformMainActions_()).slice(0, 13).map(function (b) {
return { content_type: 'text', title: String(b.title).slice(0, 20), payload: String(b.payload) };
})
}
},
{ userId: 'FB:' + String(psid), platform: 'messenger', label: 'Messenger 圖片卡片', props: props }
);
} catch (err) {
console.warn('⚠️ [圖片卡片] Messenger 卡片異常：', err);
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: String(err) };
}
}

/**
* 所有平台回覆的統一入口：先試圖片卡片 + 按鈕，失敗退回 fallbackText + 按鈕。
* Telegram / 未知平台直接文字 + 按鈕。fallbackText 同時是 WhatsApp 卡片 body。
*/
function sendPlatformCardReply_(ctx, spec, fallbackText, props, opts) {
if (!ctx || !ctx.userId) return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '缺少 ctx.userId' };
// 處理已耗時過久（AI/Gist 慢）時跳過卡片生成直接回文字：
// 卡片生成（Slides+匯出+上傳）本身要數秒，累積太久會讓用戶以為沒回覆、
// typing 動畫（25 秒）也早已消失。文字先送達優先於精美卡片。
var elapsedMs = ctx.startedAtMs ? (Date.now() - ctx.startedAtMs) : 0;
if (elapsedMs > 10000) platformSendTyping_(ctx, props);
platformRunBreadcrumb_(ctx, 'typing-sent'); // 續送 typing，刷新 25 秒窗口
if ((ctx.platform === 'whatsapp' || ctx.platform === 'messenger') && platformImageCardsEnabled_(props) && elapsedMs <= 18000) {
try {
var blob = platformRenderCardPng_(spec);
if (blob) {
var res = ctx.platform === 'whatsapp'
? sendWhatsAppCard_(ctx.userId.replace(/^WA:/, ''), blob, (opts && opts.bodyText) ? opts.bodyText : platformShortCardBody_(spec, fallbackText), (opts && opts.actions) || platformWhatsAppActions_(), props, ctx.tokens)
: sendMessengerCard_(ctx.userId.replace(/^FB:/, ''), blob, props, ctx.tokens, opts && opts.actions);
if (res && res.success) return res;
console.warn('⚠️ [圖片卡片] ' + ctx.platform + ' 卡片傳送失敗，退回文字');
}
} catch (cardErr) {
console.warn('⚠️ [圖片卡片] 卡片路徑例外，退回文字:', cardErr);
}
} else if (elapsedMs > 18000) {
console.warn('⚠️ [圖片卡片] 已處理 ' + elapsedMs + 'ms，跳過卡片直接回文字');
platformRunBreadcrumb_(ctx, 'card-skipped-slow', elapsedMs + 'ms');
}
if (opts && opts.noTextFallback) {
return { success: false, sentChunks: 0, totalChunks: 0, messageId: '', error: '圖片卡片失敗（呼叫端自行 fallback）' };
}
return sendPlatformTextWithActions(ctx, fallbackText, props, opts && opts.actions);
}

/** 餐點確認：圖片卡片 + 按鈕，失敗退回文字確認。 */
function sendPlatformMealConfirm_(ctx, meal, todayLogs, goals, isEn, props) {
var spec = platformMealCardSpec_(meal, todayLogs, goals, isEn);
var totals = platformSumTotals_(todayLogs);
var targets = platformCardTargets_(goals);
var remain = targets.cal - totals.cal;
var body = remain >= 0
? (isEn ? '🎯 ' + remain + ' kcal left today' : '🎯 今天還可吃 ' + remain + ' 大卡')
: (isEn ? '⚠️ ' + (-remain) + ' kcal over goal' : '⚠️ 已超出目標 ' + (-remain) + ' 大卡');
var portionActions = platformPortionActions_(meal, isEn);
var cardActions = ctx.platform === 'whatsapp'
? platformWhatsAppActions_()
: portionActions.concat(platformMainActions_().slice(0, 2));
var res = sendPlatformCardReply_(
ctx, spec,
platformFormatMealConfirm_(meal, todayLogs, goals, isEn),
props, { bodyText: '*' + body + '*\n\n👇 點按鈕繼續', actions: cardActions }
);
// WhatsApp 按鈕上限 3 個，倍數選項改用 list 下拉跟在卡片後（點選直接更新該餐）
if (ctx.platform === 'whatsapp' && res && res.success) {
var baseCal = Number(meal.baseCalories != null ? meal.baseCalories : meal.calories) || 0;
var basePro = Number(meal.baseProtein != null ? meal.baseProtein : meal.protein) || 0;
var rows = portionActions.map(function (a) {
return {
id: a.id,
title: a.title,
section: isEn ? 'Adjust portion' : '調整份量',
description: a.mult === null
? (isEn ? 'Tap, then type a number' : '點選後輸入數字')
: (Math.round(baseCal * a.mult) + (isEn ? ' kcal · protein ' : ' 大卡 · 蛋白質 ') +
Math.round(basePro * a.mult * 10) / 10 + 'g')
};
});
var listRes = sendWhatsAppList_(
ctx.userId.replace(/^WA:/, ''),
(isEn ? '🍽️ Wrong portion for ' : '🍽️ ') + (meal.dish_name || '') +
(isEn ? '? Pick a multiplier and the record updates right away.' : ' 份量不對嗎？點下面選倍數，記錄會直接更新。'),
isEn ? '🔢 Portion' : '🔢 調整份量',
rows, props, ctx.tokens);
res.followUpOk = !!(listRes && listRes.success);
if (!res.followUpOk) console.warn('⚠️ [WhatsApp] 份量 list 跟隨訊息失敗，卡片已送出');
}
return res;
}

/** 錯誤卡片 + 按鈕（失敗退回文字 + 按鈕，讓使用者點按鈕就能繼續，不用打字）。 */
function sendPlatformErrorCard_(ctx, text, isEn, props) {
return sendPlatformNoticeCard_(ctx,
isEn ? '⚠️ Oops' : '⚠️ 抱歉',
isEn ? 'Please try again' : '請再試一次',
'',
[String(text || '')],
text, isEn, props);
}

/** 通知型卡片（建議 / 喝水 / 體重 / 語言 / 閒聊 / 錯誤）：通用卡片 + 按鈕，失敗退回文字。 */
function sendPlatformNoticeCard_(ctx, title, hero, heroSub, lines, fallbackText, isEn, props, opts) {
var spec = platformGenericCardSpec_(title, hero, heroSub, lines, '', isEn);
if (opts && opts.footer !== undefined) spec.footer = opts.footer;
return sendPlatformCardReply_(ctx, spec, fallbackText, props, opts);
}

/**
* 說明頁圖片開頭：WhatsApp 傳 cover 圖（link），Messenger 傳 image attachment（url）。
* 失敗只記 console，不影響後續說明文字 / 選單。
*/
function sendPlatformHelpImage_(ctx, props) {
try {
if (!platformImageCardsEnabled_(props)) return;
if (ctx.platform === 'whatsapp') {
if (!props) props = PropertiesService.getScriptProperties();
var token = (ctx.tokens && ctx.tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
var phoneNumberId = (ctx.tokens && ctx.tokens.whatsappPhoneId) || props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token || !phoneNumberId) return;
var cleanPhone = ctx.userId.replace(/^WA:/, '').replace(/[^0-9]/g, '');
platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/messages',
token,
{
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'image',
image: { link: PLATFORM_CARD_COVER_URL, caption: '🐼 Daily Diet 熊貓教練' }
},
{ userId: 'WA:' + cleanPhone, platform: 'whatsapp', label: 'WhatsApp 說明圖片', props: props }
);
} else if (ctx.platform === 'messenger') {
if (!props) props = PropertiesService.getScriptProperties();
var msToken = (ctx.tokens && ctx.tokens.messenger) || props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!msToken) return;
platformGraphPost_(
PLATFORM_GRAPH_BASE_URL + '/me/messages',
msToken,
{
recipient: { id: ctx.userId.replace(/^FB:/, '') },
messaging_type: 'RESPONSE',
message: { attachment: { type: 'image', payload: { url: PLATFORM_CARD_COVER_URL, is_reusable: true } } }
},
{ userId: ctx.userId, platform: 'messenger', label: 'Messenger 說明圖片', props: props }
);
}
} catch (err) {
console.warn('⚠️ [圖片卡片] 說明圖片失敗（不影響說明文字）：', err);
}
}

// ========================================================
// 2d. 帳號綁定（2026-12-11 Winnie 批准）
// ========================================================
//
// 目的：WhatsApp / Messenger / Telegram 身分（WA:<phone>、FB:<psid>、TG:<chat_id>）
// 綁定到主帳號（LINE U... 或 Web userId）後，飲食紀錄 / 目標 / 體重共用同一份。
//
// 流程：主帳號側產生一次性綁定碼（LINE 指令「綁定碼」、Web action
// generateBindCode、或已綁定平台的「綁定碼」）→ 在目標平台傳「綁定 123456」。
// - 綁定碼 8 碼英數（排除 0/O/1/I/L 等易混淆字元）、10 分鐘有效、一次性（成功即失效）、CacheService 只存 hash。
// - 產生限流：同一主帳號每小時最多 5 次；兌換限流：同一平台身分 10 分鐘最多失敗 5 次。
// - 連結對應存 Script Properties：ACCOUNT_LINK_<平台ID> = 主帳號ID（一連結一鍵）。
// - 合併策略（安全優先）：綁定前平台身分自己的舊紀錄不合併、不刪除，
//   留在它自己的 Gist；綁定後讀寫改走主帳號；解除綁定後回到舊紀錄。
//   避免自動合併造成重複記帳或資料遺失。
// - 解析點：handlePlatformMessage 入口 resolveLinkedUserId_() 得到 dataUserId，
//   所有資料讀寫用 dataUserId，傳送 / 日誌身分仍用 ctx.userId。

var BIND_CODE_TTL_SEC = 600;
var BIND_GEN_LIMIT_PER_HOUR = 5;
var BIND_TRY_LIMIT = 5;

/** 平台身分 → 主帳號 ID（未綁定回傳自己）。 */
function resolveLinkedUserId_(platformUserId, props) {
try {
if (!platformUserId) return platformUserId;
var cache = CacheService.getScriptCache();
var cacheKey = 'ACCOUNT_LINK_CACHE_' + platformHashKey_(String(platformUserId));
var cached = cache.get(cacheKey);
if (cached) return cached === '-' ? platformUserId : cached;
if (!props) props = PropertiesService.getScriptProperties();
var linked = props.getProperty('ACCOUNT_LINK_' + platformUserId) || '';
cache.put(cacheKey, linked || '-', 21600);
return linked || platformUserId;
} catch (e) {
console.warn('⚠️ [帳號綁定] 解析連結失敗，使用原身分：', e);
return platformUserId;
}
}

function platformLinkCacheInvalidate_(platformUserId) {
try {
CacheService.getScriptCache().remove('ACCOUNT_LINK_CACHE_' + platformHashKey_(String(platformUserId)));
} catch (e) {}
}

/** 產生一次性綁定碼。回傳 {code} 或 {error:'rate'|'invalid'}。 */
function generateBindCode_(mainUserId, props) {
if (!mainUserId) return { error: 'invalid' };
try {
var cache = CacheService.getScriptCache();
var genKey = 'BIND_GEN_' + platformHashKey_(String(mainUserId));
var genCount = Number(cache.get(genKey) || 0);
if (genCount >= BIND_GEN_LIMIT_PER_HOUR) return { error: 'rate' };
// 同一主帳號同時只保留一組有效碼：先失效舊碼
var forKey = 'BIND_CODE_FOR_' + platformHashKey_(String(mainUserId));
var oldHash = cache.get(forKey);
if (oldHash) cache.remove('BIND_CODE_' + oldHash);
// 8 碼英數（32 字元集，排除 0/O/1/I/L）：32^8 ≈ 1.1 兆種組合，
// 猜測與碰撞風險都遠低於 6 位數字；產生時仍做碰撞檢查，與現有
// 有效碼撞號就重新產生。碼只是暫時查詢鍵，主帳號鍵（userId / Gist UUID）不變。
var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var code = '';
for (var attempt = 0; attempt < 10; attempt++) {
var hex = Utilities.getUuid().replace(/-/g, '');
var candidate = '';
for (var ci = 0; ci < 8; ci++) {
candidate += alphabet.charAt(parseInt(hex.slice(ci * 2, ci * 2 + 2), 16) % alphabet.length);
}
if (!cache.get('BIND_CODE_' + platformHashKey_(candidate))) { code = candidate; break; }
}
if (!code) return { error: 'invalid' };
var codeHash = platformHashKey_(code);
cache.put('BIND_CODE_' + codeHash, String(mainUserId), BIND_CODE_TTL_SEC);
cache.put(forKey, codeHash, BIND_CODE_TTL_SEC);
cache.put(genKey, String(genCount + 1), 3600);
return { code: code };
} catch (e) {
console.warn('⚠️ [帳號綁定] 產生綁定碼失敗：', e);
return { error: 'invalid' };
}
}

/**
* 兌換綁定碼。回傳 {status:'ok'|'already'|'already-other'|'invalid'|'rate', mainUserId}
* invalid 涵蓋錯誤 / 過期 / 已使用（不區分，避免洩漏碼是否存在）。
*/
function redeemBindCode_(platformUserId, code, props) {
try {
if (!props) props = PropertiesService.getScriptProperties();
var cache = CacheService.getScriptCache();
var tryKey = 'BIND_TRY_' + platformHashKey_(String(platformUserId));
var tries = Number(cache.get(tryKey) || 0);
if (tries >= BIND_TRY_LIMIT) return { status: 'rate' };
var codeHash = platformHashKey_(String(code || '').trim().toUpperCase().replace(/[\s-]/g, ''));
var mainUserId = cache.get('BIND_CODE_' + codeHash) || '';
if (!mainUserId || mainUserId === platformUserId) {
cache.put(tryKey, String(tries + 1), BIND_CODE_TTL_SEC);
return { status: 'invalid' };
}
var existing = props.getProperty('ACCOUNT_LINK_' + platformUserId) || '';
if (existing === mainUserId) {
cache.remove('BIND_CODE_' + codeHash);
return { status: 'already', mainUserId: mainUserId };
}
if (existing && existing !== mainUserId) {
return { status: 'already-other', mainUserId: existing };
}
// 一次性：先失效碼，再寫連結
cache.remove('BIND_CODE_' + codeHash);
cache.remove('BIND_CODE_FOR_' + platformHashKey_(String(mainUserId)));
cache.remove(tryKey);
props.setProperty('ACCOUNT_LINK_' + platformUserId, mainUserId);
platformLinkCacheInvalidate_(platformUserId);
try {
if (typeof recordSystemLog === 'function') {
recordSystemLog('帳號綁定', platformUserId, '綁定成功', '',
'平台身分已綁定至主帳號（尾碼 ' + String(mainUserId).slice(-6) + '）', 'AccountLink');
}
} catch (logErr) {}
return { status: 'ok', mainUserId: mainUserId };
} catch (e) {
console.warn('⚠️ [帳號綁定] 兌換綁定碼失敗：', e);
return { status: 'invalid' };
}
}

/** 解除綁定。回傳原本的主帳號 ID（未綁定回 ''）。舊平台紀錄原封不動。 */
function unlinkAccount_(platformUserId, props) {
try {
if (!props) props = PropertiesService.getScriptProperties();
var existing = props.getProperty('ACCOUNT_LINK_' + platformUserId) || '';
if (!existing) return '';
props.deleteProperty('ACCOUNT_LINK_' + platformUserId);
platformLinkCacheInvalidate_(platformUserId);
try {
if (typeof recordSystemLog === 'function') {
recordSystemLog('帳號綁定', platformUserId, '解除綁定', '',
'已解除與主帳號（尾碼 ' + String(existing).slice(-6) + '）的綁定', 'AccountLink');
}
} catch (logErr) {}
return existing;
} catch (e) {
console.warn('⚠️ [帳號綁定] 解除綁定失敗：', e);
return '';
}
}

/**
* 綁定方向說明（2026-12-11 Winnie 實測混淆方向後補）：
* 單打「綁定」/ 說明頁共用。重點：碼在有紀錄的主帳號產生，
* 在另一個平台兌換；兌換的平台之後用主帳號的紀錄。
*/
function bindInstructionsText_(isEn) {
if (isEn) {
return '🔗 How account binding works\n' +
'Direction matters: the code is generated on the account that HAS your records (main account), and redeemed on the OTHER platform.\n' +
'1️⃣ On your main account (e.g. LINE or Web), send 綁定碼 to get an 8-character code.\n' +
'2️⃣ On the other platform, send 綁定 <code>.\n' +
'✅ After binding, that platform uses the main account\'s records, goals and weight. Its own old records are kept; unlinking brings them back.\n' +
'⚠️ Generating a code HERE means linking other platforms to THIS account and using THIS account\'s records.\n' +
'To link THIS account to your main account instead: get a code from the main account first, then come back and send 綁定 <code>. 🐼';
}
return '🔗 帳號綁定怎麼用？\n' +
'方向很重要：綁定碼在「有你紀錄的主帳號」產生，在「另一個平台」兌換。\n' +
'1️⃣ 在主帳號（例如 LINE 或 Web）傳「綁定碼」，取得 8 碼綁定碼。\n' +
'2️⃣ 在另一個平台傳「綁定 <碼>」。\n' +
'✅ 綁定後，另一個平台會改用主帳號的飲食紀錄、目標與體重；它原本自己的紀錄不會刪除，解除綁定後會回來。\n' +
'⚠️ 如果你在這裡產生綁定碼，代表把其他平台綁到「這個帳號」，用這個帳號的紀錄。\n' +
'想把這個帳號綁到主帳號？先去主帳號拿碼，再回來傳「綁定 <碼>」。🐼';
}

/** 主帳號目前被哪些平台身分綁定（LINE「綁定狀態」用，偶爾全掃描可接受）。 */
function listLinkedPlatformIds_(mainUserId, props) {
var out = [];
try {
if (!props) props = PropertiesService.getScriptProperties();
var all = props.getProperties();
Object.keys(all).forEach(function (k) {
if (k.indexOf('ACCOUNT_LINK_') === 0 && all[k] === mainUserId) {
out.push(k.slice('ACCOUNT_LINK_'.length));
}
});
} catch (e) {}
return out;
}

// ========================================================
// 2e. 管理員監控卡（2026-12-11 Winnie 要求：聊天室內直接看，不用開網頁點半天）
// ========================================================
//
// LINE / WhatsApp / Messenger / Telegram 傳「監控」或 /monitor：
// 只有管理員身分（ADMIN_LINE_USER_ID 本人，或已綁定到管理員主帳號的平台身分）
// 才回傳統計卡；非管理員不回傳任何管理資料，走一般對話流程。
// 統計只含彙總數字與錯誤摘要，不含其他用戶的私人內容、不含任何 secret。

var ADMIN_DASHBOARD_URL = 'https://winnie-lin.space/daily-diet/?view=admin';

function isAdminIdentity_(platformUserId, dataUserId, props) {
try {
if (!props) props = PropertiesService.getScriptProperties();
var adminId = props.getProperty('ADMIN_LINE_USER_ID') || '';
if (!adminId) return false;
return platformUserId === adminId || dataUserId === adminId;
} catch (e) { return false; }
}

/**
* 今日監控統計：讀 Log Sheet 最近 800 列彙總（活躍用戶、餐點數、各平台訊息數、
* 失敗事件數）+ platformGetSendHealth_ 本小時傳送失敗。讀不到 Sheet 時回傳 null 欄位。
*/
function buildAdminMonitorStats_(props) {
var stats = {
date: getTodayDateString(),
activeUsers: null, mealsToday: null, messagesToday: null,
byPlatform: { LINE: 0, WhatsApp: 0, Messenger: 0, Telegram: 0, Web: 0 },
failuresToday: null, recentFailures: [],
sendHealth: null
};
try { stats.sendHealth = platformGetSendHealth_(props); } catch (e) {}
try {
if (!props) props = PropertiesService.getScriptProperties();
var sheetId = props.getProperty('LOG_SHEET_ID') || '';
if (!sheetId) return stats;
var ss = SpreadsheetApp.openById(sheetId);
var sheet = ss.getSheets()[0];
var lastRow = sheet.getLastRow();
if (lastRow < 2) return stats;
var startRow = Math.max(2, lastRow - 799);
var values = sheet.getRange(startRow, 1, lastRow - startRow + 1, 7).getValues();
var users = {};
var meals = 0, messages = 0, failures = 0;
var failLines = [];
values.forEach(function (row) {
var time = row[0] instanceof Date
? Utilities.formatDate(row[0], 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss')
: String(row[0] || '');
if (time.slice(0, 10) !== stats.date) return;
var uid = String(row[2] || '');
var type = String(row[3] || '');
messages++;
if (uid) users[uid] = true;
if (type.indexOf('照片辨識') !== -1 || type.indexOf('文字辨識') !== -1) meals++;
if (uid.indexOf('WA:') === 0) stats.byPlatform.WhatsApp++;
else if (uid.indexOf('FB:') === 0) stats.byPlatform.Messenger++;
else if (uid.indexOf('TG:') === 0) stats.byPlatform.Telegram++;
else if (uid.indexOf('U') === 0 && uid.length >= 20) stats.byPlatform.LINE++;
else stats.byPlatform.Web++;
if (type.indexOf('失敗') !== -1 || type.indexOf('異常') !== -1) {
failures++;
if (failLines.length < 3) failLines.push(time.slice(11, 16) + ' ' + type);
}
});
stats.activeUsers = Object.keys(users).length;
stats.mealsToday = meals;
stats.messagesToday = messages;
stats.failuresToday = failures;
stats.recentFailures = failLines;
} catch (e) {
console.warn('⚠️ [管理員監控] 統計讀取失敗：', e);
}
return stats;
}

function adminMonitorLines_(stats) {
var bp = stats.byPlatform;
var lines = [
'👥 今日活躍用戶：' + (stats.activeUsers == null ? '—' : stats.activeUsers),
'🍽️ 今日記錄餐點：' + (stats.mealsToday == null ? '—' : stats.mealsToday),
'💬 今日訊息：' + (stats.messagesToday == null ? '—' : stats.messagesToday) +
'（LINE ' + bp.LINE + ' · WA ' + bp.WhatsApp + ' · FB ' + bp.Messenger +
' · TG ' + bp.Telegram + ' · Web ' + bp.Web + '）',
'⚠️ 今日失敗事件：' + (stats.failuresToday == null ? '—' : stats.failuresToday) +
(stats.sendHealth ? ' · 本小時傳送失敗 ' + stats.sendHealth.hourFailures : '')
];
(stats.recentFailures || []).forEach(function (f) { lines.push('· ' + f); });
if (stats.sendHealth && stats.sendHealth.lastFailure) {
lines.push('最近傳送失敗：' + stats.sendHealth.lastFailure.platform +
' HTTP ' + stats.sendHealth.lastFailure.code + '（' + stats.sendHealth.lastFailure.time + '）');
}
return lines;
}

function adminMonitorText_(stats) {
return '🛠️ Daily Diet 監控（' + stats.date + '）\n' +
adminMonitorLines_(stats).join('\n') +
'\n📊 完整後台：' + ADMIN_DASHBOARD_URL;
}

/**
* 管理員免 OTP 登入 token：只在管理員監控卡產生，5 分鐘、一次性。
* CacheService 只存 hash；兌換成功立即失效；永不寫入日誌。
*/
function generateAdminLoginToken_(props) {
try {
var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
CacheService.getScriptCache().put(
'ADMIN_LOGIN_TOKEN_' + platformHashKey_(token), '1', 300);
return token;
} catch (e) { return ''; }
}

function adminDashboardUrlWithToken_(props) {
var token = generateAdminLoginToken_(props);
return token ? ADMIN_DASHBOARD_URL + '&adminToken=' + token : ADMIN_DASHBOARD_URL;
}

function adminMonitorCardSpec_(stats) {
return platformGenericCardSpec_(
'🛠️ 系統監控 · ' + stats.date.slice(5).replace('-', '/'),
(stats.activeUsers == null ? '—' : stats.activeUsers) + ' 位活躍用戶',
'今日餐點 ' + (stats.mealsToday == null ? '—' : stats.mealsToday) +
' · 訊息 ' + (stats.messagesToday == null ? '—' : stats.messagesToday) +
' · 失敗 ' + (stats.failuresToday == null ? '—' : stats.failuresToday),
adminMonitorLines_(stats),
'📊 完整後台見訊息連結',
false
);
}

/**
* 傳「今日」總結：WhatsApp / Messenger 先試圖片卡片 + 按鈕，
* Messenger 卡片失敗再試輪播卡片，最後退回純文字 + 可點按主選單。
*/
function sendPlatformDailySummary_(ctx, todayLogs, goals, isEn, props) {
if (ctx.platform === 'whatsapp' || ctx.platform === 'messenger') {
const cardRes = sendPlatformCardReply_(
ctx,
platformDailyCardSpec_(todayLogs, goals, isEn),
platformFormatDailySummary_(ctx.userId, todayLogs, goals, isEn),
props,
{ noTextFallback: true }
);
if (cardRes && cardRes.success) return cardRes;
}
if (ctx.platform === 'messenger' && todayLogs && todayLogs.length > 0) {
const res = sendMessengerGenericTemplate_(
ctx.userId.replace(/^FB:/, ''),
platformDailySummaryCarouselElements_(todayLogs, goals, isEn, getTodayDateString()),
props,
ctx.tokens
);
if (res && res.success) return res;
console.warn('⚠️ [Messenger] 今日輪播卡片傳送失敗，改回純文字');
}
return sendPlatformTextWithActions(ctx, platformFormatDailySummary_(ctx.userId, todayLogs, goals, isEn), props);
}

// ========================================================
// 3. 媒體下載（照片 / 語音）
// ========================================================

/**
* 下載 Messenger 附件（圖片 / 語音）的二進位內容，回傳 base64。
* Messenger 的 attachment.payload.url 是帶簽名的暫存連結，直接 GET 即可。
* 失敗時重試一次（間隔 1 秒）；兩次都失敗回傳 null，呼叫端須以
* ctx.mediaFailed 告知用戶重傳，不要靜默當成純文字或直接丟棄。
* 注意：GAS UrlFetchApp.fetch 不提供 timeout 參數，無法設定 30 秒逾時。
*/
function downloadMessengerAttachment_(attachment, logCtx) {
if (!attachment ||!attachment.payload ||!attachment.payload.url) return null;
var lastErr = null;
for (var attempt = 0; attempt < 2; attempt++) {
try {
const res = UrlFetchApp.fetch(attachment.payload.url, { muteHttpExceptions: true});
if (res.getResponseCode()!== 200) {
console.warn('⚠️ [Messenger] 下載附件失敗 HTTP ' + res.getResponseCode() + '（第 ' + (attempt + 1) + ' 次）');
lastErr = 'HTTP ' + res.getResponseCode();
} else {
const blob = res.getBlob();
return {
base64: Utilities.base64Encode(blob.getBytes()),
mimeType: blob.getContentType() || (attachment.type === 'audio'? 'audio/mp4': 'image/jpeg')
};
}
} catch (err) {
console.warn('⚠️ [Messenger] 下載附件異常（第 ' + (attempt + 1) + ' 次）:', err);
lastErr = String(err);
}
if (attempt === 0) { try { Utilities.sleep(1000); } catch (sleepErr) {} }
}
if (logCtx) platformNoteSendFailure_({ userId: logCtx.userId, platform: 'messenger', label: 'Messenger 附件下載', props: logCtx.props }, 0, String(lastErr || '下載失敗'));
return null;
}

/**
* 下載 WhatsApp 媒體（用 media id 先換 URL，再用 token 抓檔），回傳 base64。
* 兩段 fetch 各重試一次（間隔 1 秒）；都失敗回傳 null，呼叫端須以
* ctx.mediaFailed 告知用戶重傳。token 優先用傳入的 tokens，一則訊息只讀一次。
* @param {string} mediaId WhatsApp 的 media id（訊息裡的 image.id / audio.id）
* @param {GoogleAppsScript.Properties.Properties} props
* @param {object} [logCtx] {userId, tokens}
*/
function downloadWhatsAppMedia_(mediaId, props, logCtx) {
if (!mediaId) return null;
if (!props) props = PropertiesService.getScriptProperties();
const token = (logCtx && logCtx.tokens && logCtx.tokens.whatsapp) || props.getProperty('WHATSAPP_TOKEN') || '';
if (!token) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 尚未設定，無法下載媒體');
return null;
}
var lastErr = null;
for (var attempt = 0; attempt < 2; attempt++) {
try {
const metaRes = UrlFetchApp.fetch(
PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(String(mediaId)),
{ headers: { Authorization: 'Bearer ' + token}, muteHttpExceptions: true}
);
if (metaRes.getResponseCode()!== 200) {
console.warn('⚠️ [WhatsApp] 查詢媒體失敗 HTTP ' + metaRes.getResponseCode() + ': ' + metaRes.getContentText().slice(0, 200) + '（第 ' + (attempt + 1) + ' 次）');
lastErr = 'HTTP ' + metaRes.getResponseCode();
} else {
const meta = JSON.parse(metaRes.getContentText() || '{}');
if (!meta.url) { lastErr = '媒體回應無 url'; }
else {
const fileRes = UrlFetchApp.fetch(meta.url, {
headers: { Authorization: 'Bearer ' + token},
muteHttpExceptions: true
});
if (fileRes.getResponseCode()!== 200) {
console.warn('⚠️ [WhatsApp] 下載媒體檔失敗 HTTP ' + fileRes.getResponseCode() + '（第 ' + (attempt + 1) + ' 次）');
lastErr = 'HTTP ' + fileRes.getResponseCode();
} else {
const blob = fileRes.getBlob();
return {
base64: Utilities.base64Encode(blob.getBytes()),
mimeType: meta.mime_type || blob.getContentType() || 'image/jpeg'
};
}
}
}
} catch (err) {
console.warn('⚠️ [WhatsApp] 下載媒體異常（第 ' + (attempt + 1) + ' 次）:', err);
lastErr = String(err);
}
if (attempt === 0) { try { Utilities.sleep(1000); } catch (sleepErr) {} }
}
if (logCtx && logCtx.userId) platformNoteSendFailure_({ userId: logCtx.userId, platform: 'whatsapp', label: 'WhatsApp 媒體下載', props: props }, 0, String(lastErr || '下載失敗'));
return null;
}

// ========================================================
// 4. 正規化：把 Messenger / WhatsApp 事件轉成共通形狀
// ========================================================

/**
* 共通事件形狀：
* {
* platform: 'messenger' | 'whatsapp',
* userId: 'FB:<psid>' | 'WA:<phone>',
* rawId: string, // message id / wamid，用於去重
* text: string, // 純文字（或按鈕 payload 轉成的指令文字）
* imageBase64: string|null,
* audioBase64: string|null,
* audioContentType: string,
* imageCaption: string,
* timestampMs: number
*}
*/
function normalizeMessengerEvents(data, props) {
const out = [];
if (!data || data.object!== 'page' ||!Array.isArray(data.entry)) return out;
data.entry.forEach(function (entry) {
(entry.messaging || []).forEach(function (msg) {
if (!msg ||!msg.sender ||!msg.sender.id) return;
// 回音（自己發的訊息）、已讀 / 送達回條不處理
if (msg.message && msg.message.is_echo) return;
if (msg.delivery || msg.read) return;

const ctx = {
platform: 'messenger',
userId: 'FB:' + String(msg.sender.id),
rawId: '',
text: '',
imageBase64: null,
audioBase64: null,
audioContentType: 'audio/mp4',
imageCaption: '',
timestampMs: Number(msg.timestamp) || Date.now(),
// 媒體下載失敗旗標：下載失敗不是「沒有內容」，入口須回覆用戶重傳，
// 不可靜默跳過（舊行為：下載失敗 → 無文字無圖片 → 直接 return 丟棄）。
mediaFailed: false
};

// 按鈕 / 快速回覆：payload 當作指令文字
if (msg.postback && msg.postback.payload) {
ctx.rawId = 'pb_' + String(msg.timestamp || '') + '_' + String(msg.sender.id);
ctx.text = String(msg.postback.payload);
out.push(ctx);
return;
}
if (msg.message && msg.message.quick_reply && msg.message.quick_reply.payload) {
ctx.text = String(msg.message.quick_reply.payload);
}

const message = msg.message || {};
ctx.rawId = String(message.mid || msg.timestamp || '');
if (message.text) ctx.text = String(message.text).trim();

(message.attachments || []).forEach(function (att) {
if (att.type === 'image') {
const dl = downloadMessengerAttachment_(att, { userId: ctx.userId, props: props });
if (dl) ctx.imageBase64 = dl.base64;
else ctx.mediaFailed = true;
} else if (att.type === 'audio') {
const dl = downloadMessengerAttachment_(att, { userId: ctx.userId, props: props });
if (dl) {
ctx.audioBase64 = dl.base64;
ctx.audioContentType = dl.mimeType || 'audio/mp4';
} else ctx.mediaFailed = true;
}
});
out.push(ctx);
});
});
return out;
}

function normalizeWhatsAppEvents(data, props, tokens) {
const out = [];
if (!data || data.object!== 'whatsapp_business_account' ||!Array.isArray(data.entry)) return out;
data.entry.forEach(function (entry) {
(entry.changes || []).forEach(function (change) {
const value = change.value || {};
// 記下對方顯示名稱（有的話），方便 Web 端顯示
if (Array.isArray(value.contacts)) {
value.contacts.forEach(function (c) {
if (c && c.wa_id && c.profile && c.profile.name) {
try {
if (props) props.setProperty('USER_NAME_WA:' + String(c.wa_id), String(c.profile.name).slice(0, 100));
} catch (e) {}
}
});
}
// statuses 是訊息狀態回條（已送達 / 已讀），不是新訊息，跳過
(value.messages || []).forEach(function (m) {
if (!m ||!m.from) return;
const ctx = {
platform: 'whatsapp',
userId: 'WA:' + String(m.from).replace(/^\+/, ''),
rawId: String(m.id || ''),
text: '',
imageBase64: null,
audioBase64: null,
audioContentType: 'audio/ogg',
imageCaption: '',
timestampMs: (Number(m.timestamp) || Math.floor(Date.now() / 1000)) * 1000,
// 媒體下載失敗旗標（見 normalizeMessengerEvents 說明）。
mediaFailed: false
};
if (m.type === 'text' && m.text) {
ctx.text = String(m.text.body || '').trim();
} else if (m.type === 'image' && m.image) {
ctx.imageCaption = String(m.image.caption || '').trim();
const dl = downloadWhatsAppMedia_(m.image.id, props, { userId: ctx.userId, tokens: tokens });
if (dl) ctx.imageBase64 = dl.base64;
else ctx.mediaFailed = true;
} else if (m.type === 'sticker' && m.sticker) {
// 貼圖當作圖片處理（WhatsApp 貼圖也是 webp 媒體）
const dl = downloadWhatsAppMedia_(m.sticker.id, props, { userId: ctx.userId, tokens: tokens });
if (dl) ctx.imageBase64 = dl.base64;
else ctx.mediaFailed = true;
} else if ((m.type === 'audio' || m.type === 'voice') && (m.audio || m.voice)) {
const media = m.audio || m.voice;
const dl = downloadWhatsAppMedia_(media.id, props, { userId: ctx.userId, tokens: tokens });
if (dl) {
ctx.audioBase64 = dl.base64;
ctx.audioContentType = dl.mimeType || media.mime_type || 'audio/ogg';
} else ctx.mediaFailed = true;
} else if (m.type === 'interactive' && m.interactive) {
const reply = m.interactive.button_reply || m.interactive.list_reply || {};
ctx.text = String(reply.id || reply.title || '').trim();
} else if (m.type === 'reaction') {
return; // 表情回應不處理
}
out.push(ctx);
});
});
});
return out;
}

/**
* 去重鍵：一律先 SHA-256 再取前 64 字元，取代原本直接 .slice(0, 250) 截斷
* 原始 id 的做法——截斷可能讓兩個不同事件撞成同一個鍵。
*/
function platformHashKey_(raw) {
try {
var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(raw || ''));
return platformBytesToHex_(digest).slice(0, 64);
} catch (e) {
return String(raw || '').slice(0, 100);
}
}

function platformDedupKey_(platform, rawId) {
return 'PLATFORM_EVENT_SEEN_' + platform + '_' + platformHashKey_(String(rawId));
}

/**
* 去重檢查：Meta 會重試 webhook，同一 message id / wamid 在 10 分鐘內只處理一次，
* 避免重複記帳（與 LINE 的 LINE_EVENT_SEEN_* 機制相同概念）。
* 注意：這裡只「檢查」，不標記。標記要等訊息處理完（回覆已發送）才由
* platformEventMarkSeen_() 執行；若處理中途失敗、尚未回覆就不要標記，
* 否則 Meta 的重試會被當成重複事件略過，使用者永遠收不到回覆。
*/
function platformEventSeen_(platform, rawId) {
if (!rawId) return false;
try {
const cache = CacheService.getScriptCache();
return !!cache.get(platformDedupKey_(platform, rawId));
} catch (e) {
console.warn('⚠️ [平台去重] 檢查快取異常:', e);
return false;
}
}

/**
* 去重標記：訊息處理完成（回覆已發送）後才呼叫，600 秒內同一事件不再重複處理。
* 寫入時以 LockService 短鎖序列化，避免兩個平行投遞同時寫入；
* 但 check → 處理 → mark 本身仍有競態窗口：真正的防重複靠 saveMealLog
* 以餐點 id（= 事件時間戳）做 upsert，同一事件重跑也不會重複記帳。
*/
function platformEventMarkSeen_(platform, rawId) {
if (!rawId) return;
var lock = null;
try {
lock = LockService.getScriptLock();
lock.tryLock(2000);
} catch (lockErr) {
console.warn('⚠️ [平台去重] 取得去重鎖失敗，仍繼續標記:', lockErr);
}
try {
const cache = CacheService.getScriptCache();
cache.put(platformDedupKey_(platform, rawId), 'processed', PLATFORM_DEDUP_TTL_SEC);
} catch (e) {
console.warn('⚠️ [平台去重] 標記快取異常:', e);
} finally {
try { if (lock) lock.releaseLock(); } catch (relErr) {}
}
}

// ========================================================
// 5. 純文字回覆格式（取代 LINE Flex 卡片）
// ========================================================

function platformFormatMealConfirm_(meal, todayLogs, goals, isEn) {
const totals = platformSumTotals_(todayLogs);
const totalCal = totals.cal, totalPro = totals.pro, totalWat = totals.wat;
const targets = platformGoalTargets_(goals);
const targetCal = targets.cal;
const targetPro = targets.pro;
const targetWat = targets.wat;
const comment = meal.panda_comment || meal.comment || '';
if (isEn) {
return '✅ Logged: \n' +
'🔥 ' + (Number(meal.calories) || 0) + ' kcal · 🥚 ' + (Number(meal.protein) || 0) + 'g protein' +
' · 🍞 ' + (Number(meal.carbs) || 0) + 'g carbs · 🧈 ' + (Number(meal.fat) || 0) + 'g fat\n' +
(comment? '🐼 ' + comment + '\n': '') +
'📊 Today so far: ' + totalCal + ' / ' + targetCal + ' kcal · ' +
totalPro + ' / ' + targetPro + 'g protein · 💧 ' + totalWat + ' / ' + targetWat + 'ml water';
}
return '✅ 已記錄：\n' +
'🔥 ' + (Number(meal.calories) || 0) + ' 大卡 · 🥚 ' + (Number(meal.protein) || 0) + 'g 蛋白質' +
' · 🍞 ' + (Number(meal.carbs) || 0) + 'g 碳水 · 🧈 ' + (Number(meal.fat) || 0) + 'g 脂肪\n' +
(comment? '🐼 ' + comment + '\n': '') +
'📊 今日累計：' + totalCal + ' / ' + targetCal + ' 大卡 · ' +
totalPro + ' / ' + targetPro + 'g 蛋白質 · 💧 ' + totalWat + ' / ' + targetWat + 'ml 水';
}

function platformFormatDailySummary_(userId, todayLogs, goals, isEn) {
const dateStr = getTodayDateString();
const totals = platformSumTotals_(todayLogs);
const totalCal = totals.cal, totalPro = totals.pro, totalCarb = totals.carb, totalFat = totals.fat, totalWat = totals.wat;
const targets = platformGoalTargets_(goals);
const lines = [];
(todayLogs || []).forEach(function (l) {
lines.push('· ' + (l.time || '') + ' ' + (l.dish_name || '') +
' — ' + (Number(l.calories) || 0) + ' 大卡 / ' + (Number(l.protein) || 0) + 'g 蛋白質');
});
if (isEn) {
if (lines.length === 0) return '📊 No meals logged yet today (' + dateStr + '). Send a food photo or type a dish name to log your first meal! 🐼';
return '📊 Daily Summary (' + dateStr + ')\n' + lines.join('\n') + '\n' +
'—\nTotal: ' + totalCal + ' / ' + targets.cal + ' kcal · ' +
totalPro + ' / ' + targets.pro + 'g protein · 💧 ' + totalWat + ' / ' + targets.wat + 'ml water';
}
if (lines.length === 0) return '📊 今天（' + dateStr + '）還沒有任何紀錄，傳一張餐點照片或輸入食物名稱，就可以開始記錄囉！🐼';
return '📊 今日總結（' + dateStr + '）\n' + lines.join('\n') + '\n' +
'—\n總計：' + totalCal + ' / ' + targets.cal + ' 大卡 · ' +
totalPro + ' / ' + targets.pro + 'g 蛋白質 · 💧 ' + totalWat + ' / ' + targets.wat + 'ml 水';
}

function platformFormatRecommendation_(rec, isEn) {
if (!rec ||!Array.isArray(rec.options) || rec.options.length === 0) {
return isEn
? '🍽️ Sorry, I could not come up with a recommendation right now. Please try again later!'
: '🍽️ 抱歉，現在沒辦法幫你想下一餐，先稍等一下再試一次喔！';
}
const lines = [];
if (rec.analysis_summary) lines.push(rec.analysis_summary);
if (rec.coach_comment) lines.push('🐼 ' + rec.coach_comment);
lines.push('');
rec.options.forEach(function (opt, i) {
lines.push((i + 1) + '. ' + (opt.dish_name || '') +
'（' + (Number(opt.calories) || 0) + ' 大卡 / ' + (Number(opt.protein) || 0) + 'g 蛋白質）' +
(opt.reason? '\n ' + opt.reason: ''));
});
const title = isEn? '🍽️ What to eat next?': '🍽️ 下一餐吃什麼？';
return title + '\n' + lines.join('\n');
}

/**
* WhatsApp 建議卡下方文字（2026-12-12 Winnie：圖片與文字不要重複）：
* 圖片已有一目瞭然的標題/首選/coach 短評/選項 kcal 蛋白質，
* body 只補充 analysis_summary + 各選項 reason（編號對應圖片），
* 不重複標題、kcal、蛋白質、coach_comment。卡片失敗時仍用
* platformFormatRecommendation_ 全文 fallback。長度壓在 WhatsApp
* interactive body 1024 字內，避免 caption 截斷顯示不完整。
*/
function platformRecommendationCardBody_(rec, isEn) {
if (!rec || !Array.isArray(rec.options) || rec.options.length === 0) {
return isEn ? '👇 Tap below to continue' : '👇 點下面按鈕繼續';
}
var marks = ['①', '②', '③', '④', '⑤'];
var parts = [];
if (rec.analysis_summary) parts.push(platformCardSentenceTruncate_(rec.analysis_summary, 70));
var reasons = [];
rec.options.forEach(function (opt, i) {
if (opt && opt.reason) reasons.push((marks[i] || (i + 1) + '.') + ' ' + platformCardSentenceTruncate_(opt.reason, 55));
});
if (reasons.length) parts.push(reasons.join('\n'));
parts.push(isEn ? '👇 Tap below to continue' : '👇 點下面按鈕繼續');
return parts.join('\n\n').slice(0, 340);
}
/**
* 使用說明文字。標題只提使用者所在的平台（Messenger 用戶不該看到 WhatsApp，
* 反之亦然），其餘指令內容兩邊相同。
*/
function platformHelpText_(isEn, platform) {
const platformName = platform === 'whatsapp' ? 'WhatsApp'
  : platform === 'telegram' ? 'Telegram' : 'Messenger';
if (isEn) {
return '🐼 Daily-Diet Panda Coach — all features (' + platformName + ')\n' +
'Tap 功能選單 Menu for the full tappable menu.\n' +
'· Photo / dish name: log a meal. 補記 昨天 <dish>: backfill.\n' +
'· 今日 Today · 管理 manage · 詳細 detail · 刪除最後一筆 undo\n' +
'· 建議吃什麼 What to eat · 喝水 500 water · 體重 65 weight · 便便 poop\n' +
'· 週報 weekly · 昨天 yesterday · 體重趨勢 weight trend\n' +
'· 常用 favorites · 加常用 拿鐵 150卡 add favorite\n' +
'· 目標 goals · 設定目標 set goals · 進食窗口 fasting · 性格 persona\n' +
'· 綁定 <code> link account · 綁定碼 get code · 我的id my ID\n' +
'🔗 Binding direction: generate the code on the account WITH your records (main), redeem 綁定 <code> on the other platform; that platform then uses the main account\'s records. Send 綁定 alone for steps.\n' +
'· 中文 / English switch language · 回報 <issue> feedback\n' +
'中文說明：傳「中文」切換後再傳「說明」。';
}
return '🐼 Daily-Diet 熊貓教練 — 全部功能（' + platformName + '）\n' +
'點「功能選單」看完整可點選選單。\n' +
'· 傳照片 / 食物名稱記錄；補記 昨天 雞腿便當 可補記\n' +
'· 今日 · 管理 · 詳細 · 刪除最後一筆\n' +
'· 建議吃什麼 · 喝水 500 · 體重 65 · 便便\n' +
'· 週報 · 昨天 · 體重趨勢\n' +
'· 常用 · 加常用 拿鐵 150卡 8蛋\n' +
'· 目標 · 設定目標 · 進食窗口 · 性格\n' +
'· 綁定 <碼> · 綁定碼 · 綁定狀態 · 我的id\n' +
'🔗 綁定方向：在有紀錄的主帳號產生綁定碼，在另一個平台傳「綁定 <碼>」兌換，之後該平台用主帳號的紀錄。單打「綁定」看步驟。\n' +
'· 中文 / English 切換語言 · 回報 <問題> 意見回報\n' +
'English guide: send "English", then "help".';
}

/**
* 今日加總（共用）：原本散在 4 處（輪播卡、確認卡、總結、指令分支），
* 各自寫迴圈且 2000 / 100 預設值寫死在每一處；統一由這裡算。
* @returns {{cal:number, pro:number, carb:number, fat:number, wat:number}}
*/
function platformSumTotals_(logs) {
var t = { cal: 0, pro: 0, carb: 0, fat: 0, wat: 0 };
(logs || []).forEach(function (l) {
t.cal += Number(l.calories) || 0;
t.pro += Number(l.protein) || 0;
t.carb += Number(l.carbs) || 0;
t.fat += Number(l.fat) || 0;
t.wat += Number(l.water) || 0;
});
return t;
}

/** 目標預設值（共用）：熱量 2000、蛋白質 100g、水 2500ml。 */
function platformGoalTargets_(goals) {
goals = goals || {};
return {
cal: Number(goals.calories) || 2000,
pro: Number(goals.protein) || 100,
wat: Number(goals.water) || 2500
};
}

/**
* 斷食窗口提醒（共用）：LINE 照片 / 文字、平台照片 / 文字四處原本各自
* 拼同一段提醒文字；統一由這裡產生，analysis.panda_comment 由呼叫端接上。
* 不在窗口外時回空字串。
*/
function platformFastingNotice_(goals, isEn) {
if (!goals || !goals.fasting_enabled || typeof isOutsideEatingWindow !== 'function') return '';
if (!isOutsideEatingWindow(new Date(), goals.fasting_start, goals.fasting_end)) return '';
return isEn
? '\n\n⏰ Notice: You\'re outside your eating window (' + goals.fasting_start + '~' + goals.fasting_end + '). This meal broke your fast!'
: '\n\n⏰ 提醒：目前為斷食時段（設定窗口 ' + goals.fasting_start + ' ~ ' + goals.fasting_end + '），此餐已打破斷食喔！';
}

/** 把斷食提醒接上 analysis.panda_comment（無提醒時不動）。 */
function platformAppendFastingNotice_(analysis, goals, isEn) {
var notice = platformFastingNotice_(goals, isEn);
if (!notice) return;
analysis.panda_comment = (analysis.panda_comment || '') + notice;
}

/**
* 歷史日期補記前綴解析（共用，LINE 與平台同一寫法）：
* 「補記 昨天 雞胸便當」「補記 9/7 牛肉麵」「補記 2026-09-07 牛肉麵」。
* @returns {{targetMealDate:string, cleanFoodInput:string}}
*/
function parseHistoryDatePrefix_(userText) {
var dateStr = getTodayDateString();
var cleanFoodInput = String(userText || '');
var yesterdayStr = Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
var dayBeforeYesterdayStr = Utilities.formatDate(new Date(Date.now() - 86400000 * 2), 'Asia/Taipei', 'yyyy-MM-dd');
if (/^(?:補記|補錄|記錄|新增)?\s*昨天\s+/i.test(userText)) {
return { targetMealDate: yesterdayStr, cleanFoodInput: userText.replace(/^(?:補記|補錄|記錄|新增)?\s*昨天\s+/i, '').trim() };
} else if (/^(?:補記|補錄|記錄|新增)?\s*前天\s+/i.test(userText)) {
return { targetMealDate: dayBeforeYesterdayStr, cleanFoodInput: userText.replace(/^(?:補記|補錄|記錄|新增)?\s*前天\s+/i, '').trim() };
}
var fullDateMatch = userText.match(/^(?:補記|補錄|記錄|新增)?\s*(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?\s+(.+)$/i);
var shortDateMatch = userText.match(/^(?:補記|補錄|記錄|新增)?\s*(\d{1,2})[-/.月](\d{1,2})日?\s+(.+)$/i);
if (fullDateMatch) {
return {
targetMealDate: fullDateMatch[1] + '-' + String(fullDateMatch[2]).padStart(2, '0') + '-' + String(fullDateMatch[3]).padStart(2, '0'),
cleanFoodInput: fullDateMatch[4].trim()
};
} else if (shortDateMatch) {
return {
targetMealDate: new Date().getFullYear() + '-' + String(shortDateMatch[1]).padStart(2, '0') + '-' + String(shortDateMatch[2]).padStart(2, '0'),
cleanFoodInput: shortDateMatch[3].trim()
};
}
return { targetMealDate: dateStr, cleanFoodInput: cleanFoodInput };
}

/** 語言切換的回覆文字（共用，LINE 文字指令與平台指令同一寫法）。 */
function platformLanguageSwitchReply_(lang, isEn) {
if (lang === 'en') return '🌐 Language switched to English! 🐼✨';
return '🌐 語言已成功切換為繁體中文！🐼✨';
}

// ========================================================
// 6. 核心處理：文字 / 照片 / 語音（與 LINE 共用同一套邏輯）
// ========================================================

/**
* 把 Gemini 分析結果組成一筆餐點紀錄（欄位與 LINE 的 meal 物件一致）。
*/
function platformBuildMeal_(analysis, timestampMs, dateStr, timeStr, isEn) {
return {
id: timestampMs,
timestamp: timestampMs,
date: dateStr,
time: timeStr,
dish_name: analysis.dish_name || (isEn? 'Meal': '美味餐點'),
calories: Number(analysis.calories) || 0,
protein: Number(analysis.protein) || 0,
carbs: Number(analysis.carbs) || 0,
fat: Number(analysis.fat) || 0,
water: Number(analysis.water) || 0,
breakdown: analysis.breakdown || [],
calculation_note: analysis.calculation_note || '',
comment: analysis.panda_comment || '',
panda_comment: analysis.panda_comment || '',
baseDishName: analysis.dish_name || (isEn? 'Meal': '美味餐點'),
baseCalories: Number(analysis.calories) || 0,
baseProtein: Number(analysis.protein) || 0,
baseCarbs: Number(analysis.carbs) || 0,
baseFat: Number(analysis.fat) || 0,
baseWater: Number(analysis.water) || 0,
multiplier: 1,
model_used: analysis.model_used || 'Gemini'
};
}

// ========================================================
// 2e. 完整功能選單 + LINE 功能對等 + 雙語 onboarding（2026-12-11 Winnie）
// ========================================================
// WhatsApp 功能選單必須完整：LINE 有的功能 WhatsApp 都要有。
// 選單兩層：第一層 10 個分類（WhatsApp list 上限 10 列），點分類開第二層。
// 每列 id 都是可直接執行的指令文字，沿用既有正規化路徑。
var PLATFORM_WEB_APP_URL = 'https://winnie-lin.space/daily-diet/';

function platformMenuCategories_(isEn) {
return [
{ id: 'menu:today', title: isEn ? '📊 Today' : '📊 今日', description: isEn ? 'Summary, meals, manage' : '今日總結、餐點、管理', rows: [
{ id: '今日', title: isEn ? 'Today summary' : '今日總結', description: isEn ? "Today's calories & nutrients" : '查看今日熱量與營養' },
{ id: '管理', title: isEn ? 'Manage meals' : '管理紀錄', description: isEn ? "Today's meal list" : '今日餐點清單' },
{ id: '詳細', title: isEn ? 'Meal detail' : '餐點詳細', description: isEn ? 'Detail of last meal' : '查看上一餐詳細' },
{ id: '刪除最後一筆', title: isEn ? 'Delete last' : '刪除最後一筆', description: isEn ? 'Undo last record' : '撤銷上一筆紀錄' },
{ id: '建議吃什麼', title: isEn ? 'What to eat' : '建議吃什麼', description: isEn ? 'AI next-meal advice' : 'AI 推薦下一餐' }
]},
{ id: 'menu:record', title: isEn ? '✏️ Log' : '✏️ 記錄', description: isEn ? 'Photo, water, weight, poop' : '拍照、喝水、體重、便便', rows: [
{ id: '拍照', title: isEn ? 'Photo log' : '拍照記錄', description: isEn ? 'Send a meal photo' : '傳餐點照片辨識' },
{ id: '喝水 500', title: isEn ? 'Water +500ml' : '喝水 500', description: isEn ? 'Log 500ml water' : '記錄喝水 500ml' },
{ id: '喝水 250', title: isEn ? 'Water +250ml' : '喝水 250', description: isEn ? 'Log 250ml water' : '記錄喝水 250ml' },
{ id: '體重', title: isEn ? 'Weight' : '體重', description: isEn ? 'History; type 體重 65 to log' : '歷史；打「體重 65」記錄' },
{ id: '便便', title: isEn ? 'Poop log' : '便便打卡', description: isEn ? 'Log bowel movement' : '記錄排便' },
{ id: '常用', title: isEn ? 'Favorites' : '常用餐點', description: isEn ? 'Quick-log favorites' : '點選快速記錄常用' }
]},
{ id: 'menu:history', title: isEn ? '📈 History' : '📈 歷史趨勢', description: isEn ? 'Weekly, yesterday, charts' : '週報、昨天、圖表', rows: [
{ id: '週報', title: isEn ? 'Weekly report' : '週報', description: isEn ? 'Last 7 days trend' : '近 7 天趨勢' },
{ id: '昨天', title: isEn ? 'Yesterday' : '昨天', description: isEn ? "Yesterday's records" : '昨日紀錄' },
{ id: '前天', title: isEn ? 'Day before' : '前天', description: isEn ? 'Records 2 days ago' : '前天紀錄' },
{ id: '體重趨勢', title: isEn ? 'Weight trend' : '體重趨勢', description: isEn ? 'Weight & poop chart data' : '體態與排便趨勢' },
{ id: '選單', title: isEn ? 'Web app' : 'Web App', description: isEn ? 'Open full web diary' : '開啟完整網頁日記' }
]},
{ id: 'menu:goals', title: isEn ? '🎯 Goals' : '🎯 目標設定', description: isEn ? 'Goals, fasting, carbs' : '目標、斷食、碳水', rows: [
{ id: '目標', title: isEn ? 'My goals' : '我的目標', description: isEn ? 'Current daily goals' : '查看目前目標' },
{ id: '設定目標', title: isEn ? 'Set goals' : '設定目標', description: isEn ? 'AI goal guide' : 'AI 體態目標導引' },
{ id: '進食窗口', title: isEn ? 'Eating window' : '進食窗口', description: isEn ? 'Fasting window status' : '斷食窗口狀態' },
{ id: '開啟碳水', title: isEn ? 'Track carbs on' : '開啟碳水', description: isEn ? 'Show carbs & fat' : '顯示碳水與脂肪' },
{ id: '關閉碳水', title: isEn ? 'Track carbs off' : '關閉碳水', description: isEn ? 'Hide carbs & fat' : '隱藏碳水與脂肪' },
{ id: '性格', title: isEn ? 'Coach persona' : '教練性格', description: isEn ? 'Tsundere / gentle / hardcore' : '傲嬌 / 溫柔 / 魔鬼' }
]},
{ id: 'menu:favorites', title: isEn ? '⭐ Favorites' : '⭐ 常用管理', description: isEn ? 'Add, edit, reorder favorites' : '新增、調整、排序常用', rows: [
{ id: '常用', title: isEn ? 'Favorites list' : '常用清單', description: isEn ? 'Tap to quick-log' : '點選快速記錄' },
{ id: '常用管理', title: isEn ? 'Manage favorites' : '常用管理', description: isEn ? 'View & reorder' : '查看與排序' },
{ id: '加常用說明', title: isEn ? 'How to add' : '如何加常用', description: isEn ? 'Add favorite guide' : '新增常用說明' },
{ id: '刪除常用', title: isEn ? 'Delete favorite' : '刪除常用', description: isEn ? 'Pick one to delete' : '點選要刪除的常用' }
]},
{ id: 'menu:account', title: isEn ? '🔗 Account' : '🔗 帳號綁定', description: isEn ? 'Link, status, my ID' : '綁定、狀態、我的 ID', rows: [
{ id: '綁定碼', title: isEn ? 'Binding code' : '綁定碼', description: isEn ? 'Get a one-time code' : '產生一次性綁定碼' },
{ id: '綁定狀態', title: isEn ? 'Link status' : '綁定狀態', description: isEn ? 'Check linked account' : '查看綁定狀態' },
{ id: '解除綁定', title: isEn ? 'Unlink' : '解除綁定', description: isEn ? 'Unlink main account' : '解除與主帳號綁定' },
{ id: '我的id', title: isEn ? 'My ID' : '我的id', description: isEn ? 'Show platform user ID' : '查看平台用戶 ID' },
{ id: '刪除所有資料', title: isEn ? 'Delete all data' : '刪除所有資料', description: isEn ? 'Erase everything (confirm)' : '銷毀全部資料（需確認）' }
]},
{ id: 'menu:language', title: '🌐 Language 語言', description: '中文 / English', rows: [
{ id: '中文', title: '繁體中文', description: '切換為繁體中文介面' },
{ id: 'English', title: 'English', description: 'Switch to English interface' },
{ id: '說明', title: isEn ? 'Help (中文說明)' : '說明 Help', description: isEn ? 'Full command guide' : '完整指令說明' }
]},
{ id: 'menu:help', title: isEn ? '💡 Help & more' : '💡 說明與其他', description: isEn ? 'Help, news, feedback, support' : '說明、新功能、回報、支持', rows: [
{ id: '說明', title: isEn ? 'Help' : '說明', description: isEn ? 'Full command guide' : '完整指令說明' },
{ id: '歡迎', title: isEn ? 'Welcome guide' : '歡迎導引', description: isEn ? 'Getting started (中/EN)' : '新手上手（中英雙語）' },
{ id: '新功能', title: isEn ? "What's new" : '新功能', description: isEn ? 'Latest updates' : '最新功能更新' },
{ id: '回報說明', title: isEn ? 'Feedback' : '問題回報', description: isEn ? 'Report a bug / suggestion' : '回報問題或建議' },
{ id: '贊助', title: isEn ? 'Support us' : '支持贊助', description: isEn ? 'Support the project' : '支持專案' }
]}
];
}

/** 傳完整功能選單（categoryId 空 = 第一層分類；有值 = 第二層）。 */
function sendPlatformMenu_(ctx, isEn, props, categoryId) {
var cats = platformMenuCategories_(isEn);
var cat = null;
cats.forEach(function (c) { if (c.id === categoryId) cat = c; });
var rows = cat ? cat.rows : cats.map(function (c) {
return { id: c.id, title: c.title, description: c.description };
});
var body = cat
? (isEn ? cat.title + '\nTap an item:' : cat.title + '\n點選功能：')
: (isEn
? '🐼 Daily Diet menu — tap a category. You can also send a meal photo or type a food name anytime!'
: '🐼 Daily Diet 功能選單 — 點選分類。也可以隨時傳餐點照片或輸入食物名稱記錄！');
if (ctx.platform === 'whatsapp') {
var res = sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''), body,
isEn ? 'Menu' : '功能選單', rows, props, ctx.tokens);
if (res && res.success) return res;
}
var lines = rows.map(function (r) { return '· ' + r.title + '（' + r.id + '）— ' + r.description; });
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), body + '\n' + lines.join('\n'), props,
rows.slice(0, 13).map(function (r) { return { id: r.id, title: r.title.slice(0, 20), payload: r.id }; }), ctx.tokens);
}
return sendPlatformTextWithActions(ctx, body + '\n' + lines.join('\n'), props);
}

/** 雙語歡迎 / 語言選擇：中英並列，各選項用自己的語言說明。 */
function platformWelcomeText_(platform) {
var platformName = platform === 'whatsapp' ? 'WhatsApp'
: platform === 'telegram' ? 'Telegram' : 'Messenger';
return '🐼 歡迎來到 Daily Diet 熊貓教練！\n' +
'傳餐點照片或輸入食物名稱，我會幫你計算熱量、蛋白質並記錄。點「功能選單」看全部功能。\n' +
'🔗 已在 LINE / Web 有紀錄？在那邊傳「綁定碼」拿碼，回來這裡傳「綁定 <碼>」，就能共用同一份紀錄。\n' +
'請先選擇語言：點「中文」使用繁體中文。\n\n' +
'🐼 Welcome to Daily Diet Panda Coach on ' + platformName + '!\n' +
'Send a meal photo or type a food name, and I will calculate calories and protein and log it for you. Tap "Menu" to see all features.\n' +
'🔗 Already have records on LINE / Web? Get a code there (綁定碼), then send 綁定 <code> here to share one set of records.\n' +
'Please choose your language: tap "English" for English.';
}

function sendPlatformWelcome_(ctx, props) {
var text = platformWelcomeText_(ctx.platform);
var buttons = [
{ id: '中文', title: '中文', payload: '中文' },
{ id: 'English', title: 'English', payload: 'English' },
{ id: '功能選單', title: '功能選單 Menu', payload: '功能選單' }
];
if (ctx.platform === 'whatsapp') {
var res = sendWhatsAppText(ctx.userId.replace(/^WA:/, ''), text, props, buttons, ctx.tokens);
if (res && res.success) return res;
}
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), text, props, buttons, ctx.tokens);
}
return sendPlatformTextWithActions(ctx, text, props);
}

/** 語言切換雙語確認（切換後語言為主，另一語言附一句）。 */
function platformBilingualLangReply_(lang) {
if (lang === 'en') {
return '🌐 Language switched to English! 🐼✨\nPanda Coach will now analyze meals and reply in English. Tap "Menu" for all features.\n（隨時點「中文」可切回繁體中文）';
}
return '🌐 語言已切換為繁體中文！🐼✨\n熊貓教練會用繁體中文分析飲食與回覆。點「功能選單」看全部功能。\n(Tap "English" anytime to switch back)';
}

/**
* 處理文字指令（今日 / 建議吃什麼 / 喝水 / 體重 / 說明 / 我的id / 語言切換）。
* 回傳值：1 = 指令已處理且回覆已送達；-1 = 指令已處理但回覆傳送失敗
* （呼叫端不應標記去重，讓平台重試）；false = 不是指令，要走食物辨識。
* 舊呼叫端只用 truthiness 判斷是否為指令，1 / -1 皆為 truthy，相容。
* 順序一律「先回覆、再寫日誌」，日誌寫入失敗不影響已送出的回覆。
* @param {object} [msgCache] 一則訊息共用的快取 {todayLogsByDate, goals}，有給就不用重查 Gist
*/
function handlePlatformTextCommand(ctx, userText, props, userGistId, githubPat, geminiApiKey, userLang, isEn, msgCache, dataUserId) {
// 資料讀寫一律用主帳號 ID（已綁定時 dataUserId 為主帳號，未綁定等於 ctx.userId）
const userId = dataUserId || ctx.userId;
let text = String(userText || '').trim();
const lower = text.toLowerCase();
// 待輸入狀態：點了「自訂倍數/改熱量/改蛋白質」後，下一則純數字訊息套用到該餐；
// 傳其他指令則取消待輸入、照常處理。狀態存 Cache 10 分鐘，以平台身分為鍵。
var pendingKey_ = 'PLATFORM_PENDING_EDIT_' + ctx.userId;
try {
var pendingRaw_ = CacheService.getScriptCache().get(pendingKey_);
if (pendingRaw_) {
var pending_ = JSON.parse(pendingRaw_);
var numOnly_ = text.match(/^(\d+(?:\.\d+)?)\s*(?:倍|x|kcal|大卡|卡|g|克)?$/i);
if (numOnly_) {
CacheService.getScriptCache().remove(pendingKey_);
var pendingNum_ = numOnly_[1];
if (pending_.type === 'mult') text = '改 ' + pending_.dish + ' ' + pendingNum_ + '倍';
else if (pending_.type === 'cal') text = '改 ' + pending_.dish + ' 熱量 ' + pendingNum_;
else if (pending_.type === 'pro') text = '改 ' + pending_.dish + ' 蛋白質 ' + pendingNum_;
} else {
CacheService.getScriptCache().remove(pendingKey_);
}
}
} catch (pendingErr_) { console.warn('⚠️ [平台] 待輸入狀態讀取失敗:', pendingErr_); }

// 指令內所有傳送都走 trackSend_：記下是否有任何一次傳送失敗，供回傳值使用。
// （舊行為：15 處 sendPlatformTextWithActions 的回傳值全被丟棄，長文斷在半路也看不出來。）
var lastSendOk = true;
function trackSend_(res) {
if (!res || !res.success) lastSendOk = false;
return res;
}
function cmdDone_() { return lastSendOk ? 1 : -1; }
function cachedTodayLogs_(dateStr) {
if (msgCache) {
if (!msgCache.todayLogsByDate) msgCache.todayLogsByDate = {};
if (!msgCache.todayLogsByDate[dateStr]) msgCache.todayLogsByDate[dateStr] = getTodayLogs(userId, dateStr, props, userGistId);
return msgCache.todayLogsByDate[dateStr];
}
return getTodayLogs(userId, dateStr, props, userGistId);
}
function cachedGoals_() {
if (msgCache) {
if (!msgCache.goals) msgCache.goals = getUserGoals(userId, props, userGistId);
return msgCache.goals;
}
return getUserGoals(userId, props, userGistId);
}
// 先回覆再寫日誌；日誌失敗只留 console.warn，不影響已送出的回覆。
// output 會註明回覆是否真的送達（message_id / 分段數），不再只寫「 about to send」。
function logAfterSend_(type, input, aiResult, output, sendRes) {
try {
if (typeof recordSystemLog === 'function') {
var sentNote = (sendRes && sendRes.success)
? '（已送達' + (sendRes.messageId ? '，id: ' + sendRes.messageId : '') + '）'
: '（⚠️ 傳送失敗，未送達）';
recordSystemLog(type, userId, input, aiResult, output + sentNote, ctx.platform);
}
} catch (logErr) {
console.warn('⚠️ [平台] 寫系統日誌失敗 (回覆已送出，不影響用戶):', logErr);
}
}

// 🛠️ 管理員監控（僅管理員身分；非管理員不回傳管理資料，走一般流程）
if ((text === '監控' || lower === '/monitor' || lower === 'monitor') &&
!isAdminIdentity_(ctx.userId, userId, props)) {
// 非管理員：不回傳統計 / token、不確認功能存在，僅記錄並走一般流程
try {
if (typeof recordSystemLog === 'function') {
recordSystemLog('管理員監控', ctx.userId, text, '', '非管理員嘗試監控，已拒絕（未回傳任何管理資料）', ctx.platform);
}
} catch (logErr) {}
}
if ((text === '監控' || lower === '/monitor' || lower === 'monitor') &&
isAdminIdentity_(ctx.userId, userId, props)) {
const stats = buildAdminMonitorStats_(props);
trackSend_(sendPlatformCardReply_(ctx, adminMonitorCardSpec_(stats), adminMonitorText_(stats).replace(ADMIN_DASHBOARD_URL, adminDashboardUrlWithToken_(props)), props));
return cmdDone_();
}

// 🔗 帳號綁定：綁定 <碼> / 解除綁定 / 綁定碼 / 綁定狀態
// 單打「綁定」沒帶碼：回方向步驟說明，不落入 AI 閒聊（Winnie 實測混淆）。
if (text === '綁定' || text === '绑定' || lower === 'bind' || lower === 'link') {
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '🔗 How to bind' : '🔗 綁定說明',
isEn ? 'Code on main, redeem elsewhere' : '主帳號拿碼，別處兌換',
isEn ? 'Generate the code on the account with your records; redeem it on the other platform.'
: '在有紀錄的主帳號產生綁定碼，在另一個平台傳「綁定 <碼>」。',
[],
bindInstructionsText_(isEn),
isEn, props));
return cmdDone_();
}
const bindMatch = text.match(/^(?:綁定|绑定|bind|link)\s+([A-Za-z0-9\s-]{4,16})$/i);
if (bindMatch) {
const result = redeemBindCode_(ctx.userId, bindMatch[1], props);
var bindTitle, bindHero, bindSub, bindBody;
if (result.status === 'ok') {
bindTitle = isEn ? '🔗 Account linked' : '🔗 綁定成功';
bindHero = isEn ? 'Linked!' : '綁定成功！';
bindSub = isEn ? 'Records, goals and weight now sync with your main account.' : '飲食紀錄、目標、體重已與主帳號同步。';
bindBody = isEn ? '🔗 Linked! Your records, goals and weight now sync with your main account. Tap 今日 to check! 🐼'
: '🔗 綁定成功！飲食紀錄、目標、體重已與主帳號同步，點「今日」看看！🐼';
} else if (result.status === 'already') {
bindTitle = isEn ? '🔗 Already linked' : '🔗 已綁定';
bindHero = isEn ? 'Already linked' : '已經綁定囉';
bindSub = isEn ? 'This account is already linked to your main account.' : '這個帳號已經與主帳號綁定。';
bindBody = bindSub + ' 🐼';
} else if (result.status === 'already-other') {
bindTitle = isEn ? '🔗 Linked elsewhere' : '🔗 已綁定其他帳號';
bindHero = isEn ? 'Unlink first' : '請先解除綁定';
bindSub = isEn ? 'Send 解除綁定 first, then bind again.' : '先傳「解除綁定」，再重新綁定。';
bindBody = bindSub + ' 🐼';
} else if (result.status === 'rate') {
bindTitle = isEn ? '🔗 Too many tries' : '🔗 嘗試次數過多';
bindHero = isEn ? 'Wait a bit' : '請稍後再試';
bindSub = isEn ? 'Too many failed attempts. Try again in 10 minutes.' : '失敗次數過多，10 分鐘後再試。';
bindBody = bindSub + ' 🐼';
} else {
bindTitle = isEn ? '🔗 Invalid code' : '🔗 綁定碼無效';
bindHero = isEn ? 'Invalid or expired' : '無效或已過期';
bindSub = isEn ? 'Get a fresh code from your main account (綁定碼) and try again within 10 minutes.' : '請在主帳號重新取得綁定碼（傳「綁定碼」），10 分鐘內再試。';
bindBody = bindSub + ' 🐼';
}
trackSend_(sendPlatformNoticeCard_(ctx, bindTitle, bindHero, bindSub,
[isEn ? '📊 Tap "Today" to see synced records' : '📊 點「今日」看同步後的紀錄',
isEn ? '🔗 Send "bind status" to check' : '🔗 傳「綁定狀態」可確認綁定'], bindBody, isEn, props));
return cmdDone_();
}
if (text === '解除綁定' || text === '解除绑定' || lower === 'unlink') {
const wasLinked = unlinkAccount_(ctx.userId, props);
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '🔗 Unlink' : '🔗 解除綁定',
wasLinked ? (isEn ? 'Unlinked' : '已解除綁定') : (isEn ? 'Not linked' : '尚未綁定'),
wasLinked
? (isEn ? 'Back to this account\'s own records. Nothing was deleted.' : '已回到這個帳號自己的紀錄，資料都還在。')
: (isEn ? 'This account is not linked to a main account.' : '這個帳號目前沒有綁定主帳號。'),
[],
wasLinked
? (isEn ? '🔗 Unlinked. Back to this account\'s own records; nothing was deleted. 🐼' : '🔗 已解除綁定，回到這個帳號自己的紀錄，資料都還在。🐼')
: (isEn ? '🔗 This account is not linked yet. 🐼' : '🔗 這個帳號目前尚未綁定。🐼'),
isEn, props));
return cmdDone_();
}
if (text === '綁定碼' || text === '绑定码' || lower === 'bind code' || lower === 'link code') {
const gen = generateBindCode_(userId, props);
if (gen.code) {
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '🔗 Binding code' : '🔗 綁定碼',
gen.code,
isEn ? 'This code links OTHER platforms to THIS account (using this account\'s records). Valid 10 minutes, one-time. Copy the next message and paste it on the other platform.'
: '這組碼是把其他平台綁到「這個帳號」，之後用這個帳號的紀錄。10 分鐘內有效、只能用一次。複製下一則訊息，貼到另一個平台送出即可。',
[],
(isEn ? '🔗 Your binding code: ' : '🔗 你的綁定碼：') + gen.code +
(isEn ? '\nThis code links OTHER platforms to THIS account (using this account\'s records). Valid 10 minutes, one-time use. Copy the next message and paste it on the other platform.'
: '\n這組碼是把其他平台綁到「這個帳號」，之後用這個帳號的紀錄。10 分鐘內有效、只能用一次。複製下一則訊息，貼到另一個平台送出即可。'),
isEn, props));
// 好複製的一則：本文只有完整指令。Telegram 用 copy_text 按鈕一鍵複製，
// WhatsApp / Messenger 長按即可複製整則。碼不寫入日誌。
const bindCommand_ = '綁定 ' + gen.code;
if (ctx.platform === 'telegram' && typeof sendTelegramCopyText_ === 'function') {
const copyRes_ = sendTelegramCopyText_(ctx.userId.replace(/^TG:/, ''), bindCommand_,
isEn ? '📋 Copy binding command' : '📋 一鍵複製綁定指令', props);
if (!copyRes_ || !copyRes_.success) sendPlatformText(ctx, bindCommand_, props);
} else {
sendPlatformText(ctx, bindCommand_, props);
}
} else {
trackSend_(sendPlatformErrorCard_(ctx,
isEn ? '⚠️ Too many codes generated. Try again later.' : '⚠️ 綁定碼產生次數過多，請稍後再試。', isEn, props));
}
return cmdDone_();
}
if (text === '綁定狀態' || text === '绑定状态' || lower === 'link status') {
const linkedMain = userId !== ctx.userId ? userId : '';
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '🔗 Link status' : '🔗 綁定狀態',
linkedMain ? (isEn ? 'Linked' : '已綁定') : (isEn ? 'Not linked' : '未綁定'),
linkedMain
? (isEn ? 'Main account …' : '主帳號 …') + String(linkedMain).slice(-6)
: (isEn ? 'Get a code from your main account, then send 綁定 <code>.' : '在主帳號取得綁定碼後，傳「綁定 <碼>」即可綁定。'),
[],
linkedMain
? (isEn ? '🔗 Linked to main account …' : '🔗 已綁定主帳號 …') + String(linkedMain).slice(-6) + ' 🐼'
: (isEn ? '🔗 Not linked yet. 🐼' : '🔗 尚未綁定。🐼'),
isEn, props));
return cmdDone_();
}

// 🆔 我的 ID
if (text === '我的id' || text === '我的ID' || lower === 'my id' || lower === 'userid' || lower === 'uid') {
const linkedNote = userId !== ctx.userId
? (isEn ? '🔗 Linked to main account …' : '🔗 已綁定主帳號 …') + String(userId).slice(-6)
: (isEn ? '🔗 Not linked (send 綁定 <code> to link)' : '🔗 尚未綁定（傳「綁定 <碼>」可綁定）');
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '🆔 My ID' : '🆔 我的 ID',
ctx.userId,
linkedNote,
[],
(isEn ? '🆔 Your platform user ID:\n' : '🆔 你的平台用戶 ID：\n') + ctx.userId + '\n' + linkedNote,
isEn, props));
return cmdDone_();
}

// 💡 說明：Messenger 掛快速回覆；WhatsApp 用選單列表訊息，失敗時退回按鈕 / 純文字
if (text === '說明' || text === '幫助' || text === '指令' || text === '功能' || text === '使用說明' ||
text === '教學' || text === '功能清單' || text === '全部功能' || lower === 'help' || lower === 'guide') {
sendPlatformHelpImage_(ctx, props);
trackSend_(sendPlatformTextWithActions(ctx, platformHelpText_(isEn, ctx.platform), props));
trackSend_(sendPlatformMenu_(ctx, isEn, props, ''));
return cmdDone_();
}

// 🌐 語言切換
if (text === '中文' || text === '繁體中文' || text === '切換中文' || lower === 'chinese') {
if (typeof setUserLanguage === 'function') setUserLanguage(userId, 'zh', userGistId, githubPat, props);
trackSend_(sendPlatformNoticeCard_(ctx, '🌐 語言切換 Language', '繁體中文', '語言已切換為繁體中文！🐼✨', [], platformBilingualLangReply_('zh'), false, props));
trackSend_(sendPlatformMenu_(ctx, false, props, ''));
return cmdDone_();
}
if (text === 'English' || text === '英文' || text === '切換英文' || lower === 'english') {
if (typeof setUserLanguage === 'function') setUserLanguage(userId, 'en', userGistId, githubPat, props);
trackSend_(sendPlatformNoticeCard_(ctx, '🌐 Language 語言', 'English', 'Language switched to English! 🐼✨', [], platformBilingualLangReply_('en'), true, props));
trackSend_(sendPlatformMenu_(ctx, true, props, ''));
return cmdDone_();
}

// 📊 今日總結
if (text === '今日' || text === '今日總結' || text === '今天' || text === '總結' ||
lower === 'today' || lower === 'summary' || lower === 'daily summary') {
const todayLogs = cachedTodayLogs_(getTodayDateString());
const goals = cachedGoals_();
const totals = platformSumTotals_(todayLogs);
const res = trackSend_(sendPlatformDailySummary_(ctx, todayLogs, goals, isEn, props));
logAfterSend_('查詢總結', text, '累計: ' + totals.cal + '卡 / ' + totals.pro + 'g蛋 / ' + totals.wat + 'ml水',
'回傳今日總結 (共 ' + todayLogs.length + ' 餐 · 累計 ' + totals.cal + ' kcal · ' + totals.pro + 'g 蛋 · ' + totals.wat + 'ml 水)', res);
return cmdDone_();
}

// 🍽️ 建議吃什麼
if (text === '建議吃什麼' || text === '吃什麼' || text === '吃啥' || text === '下一餐' || text === '推薦' || text === '飲食建議' ||
lower === 'what should i eat' || lower === 'what to eat' || lower === 'recommend') {
const todayLogs = cachedTodayLogs_(getTodayDateString());
const goals = cachedGoals_();
const persona = (typeof getUserPersona === 'function')? getUserPersona(userId, props, userGistId, githubPat): 'tsundere';
const rec = getMealRecommendationWithAI(userId, todayLogs, goals, text, persona, userLang, props, geminiApiKey, userGistId, githubPat);
trackSend_(sendPlatformCardReply_(ctx, platformRecommendationCardSpec_(rec, isEn),
platformFormatRecommendation_(rec, isEn), props,
// 圖片放完整選項、文字只補充說明
{ bodyText: platformRecommendationCardBody_(rec, isEn) }));
return cmdDone_();
}

// 💧 喝水（預設 500ml，可寫「喝水 300」）
const waterMatch = text.match(/^(?:喝水|補水|💧)\s*(\d+)?\s*(?:ml|cc|毫升|水)?$/i) ||
lower.match(/^(?:drink water|water)\s*(\d+)?\s*(?:ml)?$/);
if (waterMatch) {
const amount = Number(waterMatch[1]) || 500;
const ts = Date.now();
const meal = {
id: ts,
timestamp: ts,
date: getTodayDateString(),
time: Utilities.formatDate(new Date(ts), 'Asia/Taipei', 'HH:mm'),
dish_name: isEn? '💧 Drink Water ' + amount + 'ml': '💧 喝水 ' + amount + 'ml',
calories: 0,
protein: 0,
water: amount,
comment: isEn? '💧 Fast Hydration Log': '💧 快速補水打卡'
};
// 先存檔再回覆：saveMealLog 以餐點 id upsert，3 分鐘內同一分鐘的喝水
// 打卡會合併而非新增；重試不會重複記帳（見 02_Database.js saveMealLog）。
saveMealLog(userId, meal, userGistId, githubPat, props);
const todayLogs = cachedTodayLogs_(getTodayDateString());
const totWat = platformSumTotals_(todayLogs).wat;
const res = trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '💧 Water logged' : '💧 已記錄補水',
'+' + amount + 'ml',
(isEn ? "Today's total: " : '今日累計喝水 ') + totWat + 'ml',
[isEn ? '💧 Sip often through the day 🐼' : '💧 少量多次喝，熊貓陪你達標 🐼',
isEn ? '📊 Tap "Today" for the full summary' : '📊 點「今日」看完整總結'], 
isEn
? '💧 Logged +' + amount + 'ml of water! Today\'s total: ' + totWat + 'ml. Keep going! 🐼'
: '💧 已記錄補水 +' + amount + 'ml！今日累計喝水 ' + totWat + 'ml，繼續加油！🐼',
isEn, props));
logAfterSend_('快速喝水', '喝水 ' + amount + 'ml', '+' + amount + 'ml',
'回傳補水文字：已記錄補水 +' + amount + 'ml (今日累計 ' + totWat + 'ml)', res);
return cmdDone_();
}

// ⚖️ 體重（「體重 65」、「65kg」、「體重65公斤」）
const weightMatch = text.match(/^(?:體重|体重|weight)\s*(\d+(?:\.\d+)?)\s*(?:kg|公斤)?$/i) ||
text.match(/^(\d+(?:\.\d+)?)\s*(?:kg|公斤)$/i);
if (weightMatch) {
const weight = Number(weightMatch[1]);
if (weight > 20 && weight < 300) {
saveWeightLog(userId, weight, getTodayDateString(), userGistId, githubPat, props);
const res = trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '⚖️ Weight logged' : '⚖️ 已記錄體重',
weight + (isEn ? ' kg' : ' 公斤'),
isEn ? 'Keep it up! 🐼' : '繼續加油！🐼',
[isEn ? '📈 Send "weight" to see your 7-day trend' : '📈 傳「體重」看近 7 天趨勢',
isEn ? '🐼 Steady beats perfect' : '🐼 穩定記錄比完美更重要'], 
isEn
? '⚖️ Weight logged: ' + weight + ' kg. Keep it up! 🐼'
: '⚖️ 已記錄體重：' + weight + ' 公斤，繼續加油！🐼',
isEn, props));
logAfterSend_('體重紀錄', '體重 ' + weight + 'kg', weight + 'kg', '已記錄體重', res);
return cmdDone_();
}
}
if (text === '體重' || lower === 'weight') {
const history = (typeof getUserWeightHistory === 'function')
? getUserWeightHistory(userId, 7, props, userGistId): [];
if (!history || history.length === 0) {
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '⚖️ Weight' : '⚖️ 體重',
isEn ? 'No records yet' : '還沒有紀錄',
isEn ? 'Send e.g. "體重 65" to log your weight.' : '輸入「體重 65」就可以記錄囉！',
[],
isEn
? '⚖️ No weight records yet. Send e.g. "體重 65" to log your weight.'
: '⚖️ 還沒有體重紀錄，輸入「體重 65」就可以記錄囉！',
isEn, props));
} else {
const lines = history.slice(0, 7).map(function (w) {
return '· ' + (w.date || '') + '：' + w.weight + ' 公斤';
});
trackSend_(sendPlatformNoticeCard_(ctx,
isEn ? '⚖️ Weight history' : '⚖️ 體重紀錄',
history[0].weight + (isEn ? ' kg' : ' 公斤'),
isEn ? 'Latest record' : '最新一筆',
lines,
(isEn ? '⚖️ Recent weight records:\n' : '⚖️ 最近體重紀錄：\n') + lines.join('\n'),
isEn, props));
}
return cmdDone_();
}

// ===== LINE 功能對等補齊（2026-12-11）=====
var notice_ = function (title, hero, sub, lines, body) {
trackSend_(sendPlatformNoticeCard_(ctx, title, hero, sub, lines || [], body, isEn, props));
return cmdDone_();
};
var todayStr_ = getTodayDateString();
var dateOffsetStr_ = function (days) {
return Utilities.formatDate(new Date(Date.now() - days * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
};

// 功能選單（兩層）/ 選單 / App
if (text === '功能選單' || lower === 'menu' || text === '選單' || text === '主選單' ||
text === 'App' || lower === 'app' || text === '日記' || text.indexOf('menu:') === 0) {
if (text === 'App' || lower === 'app' || text === '日記') {
return notice_(isEn ? '🌐 Web App' : '🌐 Web App', 'Daily Diet',
isEn ? 'Full diary, charts & settings' : '完整日記、圖表與設定',
[PLATFORM_WEB_APP_URL],
(isEn ? '🌐 Open the full web diary:\n' : '🌐 開啟完整網頁日記：\n') + PLATFORM_WEB_APP_URL +
(isEn ? '\nBind your account (綁定碼) to sync records.' : '\n綁定帳號後紀錄會同步（傳「綁定碼」取得綁定碼）。'));
}
trackSend_(sendPlatformMenu_(ctx, isEn, props, text.indexOf('menu:') === 0 ? text : ''));
return cmdDone_();
}
// 歡迎 / 開始（雙語）
if (text === '歡迎' || text === '開始' || lower === 'start' || lower === 'welcome') {
trackSend_(sendPlatformWelcome_(ctx, props));
return cmdDone_();
}
// 問候
if (['你好', '哈囉', '早安', '午安', '晚安'].indexOf(text) >= 0 || ['hi', 'hello', 'hey'].indexOf(lower) >= 0) {
trackSend_(sendPlatformWelcome_(ctx, props));
return cmdDone_();
}
// 切換語言（雙語選擇）
if (text === '切換語言' || text === '換語言' || text === '語言' || text === '雙語' ||
lower === 'language' || lower === 'switch language') {
trackSend_(sendPlatformMenu_(ctx, isEn, props, 'menu:language'));
return cmdDone_();
}
// 新功能
if (text === '新功能' || text === '更新' || text === '最新功能' || lower === "what's new" || lower === 'whatsnew' || lower === 'news') {
return notice_(isEn ? "🚀 What's new" : '🚀 新功能',
isEn ? 'Cards, menu & linking' : '卡片、完整選單、帳號綁定', '',
isEn
? ['· Polished image cards with tappable buttons', '· Full feature menu (tap Menu)', '· Account linking across platforms （綁定碼）', '· Bilingual 中文 / English onboarding']
: ['· 精美圖片卡片 + 可點按按鈕', '· 完整功能選單（點「功能選單」）', '· 跨平台帳號綁定（傳「綁定碼」）', '· 中英雙語歡迎與語言切換'],
(isEn ? "🚀 What's new:\n" : '🚀 新功能：\n') +
(isEn ? 'Image cards, full menu, account linking, bilingual onboarding. Tap Menu to explore! 🐼'
: '圖片卡片、完整功能選單、帳號綁定、雙語 onboarding。點「功能選單」探索！🐼'));
}
// 拍照導引
if (text === '拍照' || text === '拍照辨識' || text === '拍餐點' || lower === 'camera') {
return notice_(isEn ? '📸 Photo log' : '📸 拍照記錄',
isEn ? 'Send a meal photo' : '傳餐點照片給我', '',
isEn ? ['Tap + / camera below', 'Photo of the whole meal works best', 'Add a caption like "half portion" if needed']
: ['點下方 + / 相機傳照片', '整份餐點入鏡辨識最準', '可加說明如「吃一半」'],
isEn ? '📸 Send a meal photo and I will analyze calories & protein and log it! 🐼'
: '📸 直接傳餐點照片給我，我會辨識熱量與蛋白質並記錄！🐼');
}
// 教練性格
if (text === '性格' || text === '教練性格' || text === '切換性格' || text === '換教練' || lower === 'persona') {
var curPersona = (typeof getUserPersona === 'function') ? getUserPersona(userId, props, userGistId, githubPat) : 'tsundere';
return notice_(isEn ? '🎭 Coach persona' : '🎭 教練性格',
isEn ? 'Current: ' + curPersona : '目前：' + curPersona, '',
isEn ? ['Send: 傲嬌 (tsundere)', 'Send: 溫柔 (gentle)', 'Send: 魔鬼 (hardcore)']
: ['傳「傲嬌」毒舌教練', '傳「溫柔」治癒天使', '傳「魔鬼」魔鬼士官長'],
isEn ? '🎭 Choose persona: send 傲嬌 / 溫柔 / 魔鬼 🐼' : '🎭 選擇教練性格：傳「傲嬌」「溫柔」或「魔鬼」🐼');
}
var personaMatch_ = text.match(/^(?:切換|換成|設定性格)?\s*(傲嬌|毒舌|溫柔|天使|治癒|魔鬼|鐵血|熱血)$/);
if (personaMatch_) {
var pMap = { '傲嬌': 'tsundere', '毒舌': 'tsundere', '溫柔': 'gentle', '天使': 'gentle', '治癒': 'gentle', '魔鬼': 'hardcore', '鐵血': 'hardcore', '熱血': 'hardcore' };
var pTarget = pMap[personaMatch_[1]];
if (typeof setUserPersona === 'function') setUserPersona(userId, pTarget, userGistId, githubPat, props);
return notice_(isEn ? '🎭 Persona' : '🎭 教練性格', personaMatch_[1], '',
[], isEn ? '🎭 Persona switched to ' + pTarget + '! Send a meal photo to test 🐼'
: '🎭 已切換為「' + personaMatch_[1] + '」教練！傳餐點照片測試看看吧 🐼');
}
// 碳水開關
if (text === '開啟碳水' || text === '記錄碳水' || text === '顯示碳水' || lower === 'enable carbs' || lower === 'show carbs' ||
text === '關閉碳水' || text === '隱藏碳水' || lower === 'disable carbs' || lower === 'hide carbs') {
var enableCarbs = !(text.indexOf('關閉') === 0 || text.indexOf('隱藏') === 0 || lower.indexOf('disable') === 0 || lower.indexOf('hide') === 0);
if (typeof setUserCarbsFatToggle === 'function') setUserCarbsFatToggle(userId, enableCarbs, userGistId, githubPat, props);
return notice_(isEn ? '🍞 Carbs & fat' : '🍞 碳水與脂肪',
enableCarbs ? (isEn ? 'Tracking ON' : '已開啟') : (isEn ? 'Tracking OFF' : '已關閉'), '', [],
enableCarbs
? (isEn ? '🍞 Carbs & fat tracking is ON.' : '🍞 已開啟碳水與脂肪追蹤。')
: (isEn ? '🍞 Carbs & fat tracking is OFF.' : '🍞 已關閉碳水與脂肪追蹤。'));
}
// 目標查看
if (text === '目標' || text === '我的目標' || text === '每日目標' || lower === 'goals' || lower === 'goal') {
var g0 = cachedGoals_();
var gLines = [
(isEn ? '🔥 Calories: ' : '🔥 熱量：') + g0.calories + ' kcal',
(isEn ? '🍖 Protein: ' : '🍖 蛋白質：') + g0.protein + 'g',
(isEn ? '💧 Water: ' : '💧 水分：') + g0.water + 'ml',
(isEn ? '🍞 Carbs: ' : '🍞 碳水：') + (g0.carbs || '-') + 'g · ' + (isEn ? 'Fat: ' : '脂肪：') + (g0.fat || '-') + 'g',
(isEn ? '⏰ Eating window: ' : '⏰ 進食窗口：') + (g0.fasting_enabled ? (g0.fasting_start + ' ~ ' + g0.fasting_end) : (isEn ? 'off' : '未開啟'))
];
return notice_(isEn ? '🎯 My goals' : '🎯 我的目標', g0.calories + ' kcal',
(isEn ? 'Protein ' : '蛋白質 ') + g0.protein + 'g · ' + (isEn ? 'Water ' : '水分 ') + g0.water + 'ml',
gLines, (isEn ? '🎯 Daily goals\n' : '🎯 每日目標\n') + gLines.join('\n') +
(isEn ? '\nSend 設定目標 for AI guide, or 改目標 1800卡 120蛋 to adjust.' : '\n傳「設定目標」看 AI 導引，或「改目標 1800卡 120蛋」直接調整。'));
}
// 進食窗口
if (text === '進食窗口' || text === '斷食' || text === '斷食時間' || lower === 'fasting' || lower === 'eating window') {
var g1 = cachedGoals_();
var outside = g1.fasting_enabled && typeof isOutsideEatingWindow === 'function'
? isOutsideEatingWindow(new Date(), g1.fasting_start, g1.fasting_end) : false;
return notice_(isEn ? '⏰ Eating window' : '⏰ 進食窗口',
g1.fasting_enabled ? (g1.fasting_start + ' ~ ' + g1.fasting_end) : (isEn ? 'Off' : '未開啟'),
g1.fasting_enabled ? (outside ? (isEn ? 'Fasting now' : '目前斷食中') : (isEn ? 'Eating window now' : '目前進食時段')) : '',
[isEn ? 'Adjust in Web App settings; syncs automatically.' : '在 Web App 設定調整，會自動同步。', PLATFORM_WEB_APP_URL],
(isEn ? '⏰ Eating window: ' : '⏰ 進食窗口：') +
(g1.fasting_enabled ? g1.fasting_start + ' ~ ' + g1.fasting_end : (isEn ? 'off (recommended 12:00 ~ 20:00)' : '未開啟（建議 12:00 ~ 20:00）')) +
'\n' + PLATFORM_WEB_APP_URL);
}
// 設定目標導引 / 改目標數值
if (text === '設定目標' || text === '目標設定' || text === '推薦目標' || lower === 'set goal') {
return notice_(isEn ? '🎯 Set goals' : '🎯 設定目標',
isEn ? 'Tell me about you' : '告訴我你的狀況', '',
isEn ? ['Example: 改目標 1800卡 120蛋 2500水', 'Or set precisely in Web App', PLATFORM_WEB_APP_URL]
: ['例如：改目標 1800卡 120蛋 2500水', '或到 Web App 精確設定', PLATFORM_WEB_APP_URL],
(isEn ? '🎯 Send e.g. "改目標 1800卡 120蛋 2500水" to set goals directly, or open:\n'
: '🎯 直接傳「改目標 1800卡 120蛋 2500水」即可設定，或開啟：\n') + PLATFORM_WEB_APP_URL);
}
var goalUpdateMatch_ = text.match(/^(?:改目標|設定目標|修改目標|調整目標|set goal)\s+(.+)$/i);
if (goalUpdateMatch_ && /\d/.test(goalUpdateMatch_[1])) {
var gu = goalUpdateMatch_[1];
var newGoals = Object.assign({}, cachedGoals_());
var mCal = gu.match(/(\d+)\s*(?:kcal|cal|大卡|卡)/i); if (mCal) newGoals.calories = Number(mCal[1]);
var mPro = gu.match(/(\d+(?:\.\d+)?)\s*(?:g|克)?\s*(?:蛋|蛋白質)/i) || gu.match(/蛋白質\s*(\d+(?:\.\d+)?)/i); if (mPro) newGoals.protein = Number(mPro[1]);
var mWat = gu.match(/(\d+)\s*(?:ml|cc|水)/i); if (mWat) newGoals.water = Number(mWat[1]);
var mCarb = gu.match(/碳水\s*(\d+(?:\.\d+)?)/i); if (mCarb) newGoals.carbs = Number(mCarb[1]);
var mFat = gu.match(/脂肪\s*(\d+(?:\.\d+)?)/i); if (mFat) newGoals.fat = Number(mFat[1]);
if (typeof syncGoalsToUserGist === 'function' && userGistId) syncGoalsToUserGist(newGoals, githubPat, userGistId);
try {
if (typeof userCachePut_ === 'function') {
userCachePut_('CALORIE_GOAL_' + userId, String(newGoals.calories));
userCachePut_('PROTEIN_GOAL_' + userId, String(newGoals.protein));
userCachePut_('WATER_GOAL_' + userId, String(newGoals.water));
}
if (msgCache) msgCache.goals = newGoals;
} catch (e) {}
return notice_(isEn ? '🎯 Goals updated' : '🎯 目標已更新', newGoals.calories + ' kcal',
(isEn ? 'Protein ' : '蛋白質 ') + newGoals.protein + 'g · ' + (isEn ? 'Water ' : '水分 ') + newGoals.water + 'ml', [],
(isEn ? '🎯 Goals updated: ' : '🎯 目標已更新：') + newGoals.calories + ' kcal / ' +
newGoals.protein + 'g / ' + newGoals.water + 'ml 🐼');
}
// 週報 / 趨勢
if (text === '週報' || text === '趨勢' || text === '歷史' || text === '圖表' || lower === 'weekly' || lower === 'trend') {
var week = (typeof getRecentDaysLogs === 'function') ? getRecentDaysLogs(userId, 7, props, userGistId, userLang) : [];
var wLines = week.map(function (d) {
return '· ' + d.displayDate + ' ' + (d.dayOfWeek || '') + '：' + d.totalCal + ' kcal / ' + d.totalPro + 'g / 💧' + d.totalWater + 'ml（' + d.count + (isEn ? ' meals)' : ' 餐）');
});
var avgCal = week.length ? Math.round(week.reduce(function (s, d) { return s + d.totalCal; }, 0) / week.length) : 0;
return notice_(isEn ? '📈 Weekly report' : '📈 週報趨勢',
(isEn ? 'Avg ' : '平均 ') + avgCal + ' kcal', isEn ? 'Last 7 days' : '近 7 天',
wLines, (isEn ? '📈 Last 7 days\n' : '📈 近 7 天\n') + wLines.join('\n'));
}
// 昨天 / 前天 / 指定日期
var histDate_ = null;
if (text === '昨天' || text === '昨日' || lower === 'yesterday') histDate_ = dateOffsetStr_(1);
else if (text === '前天') histDate_ = dateOffsetStr_(2);
else {
var dm = text.match(/^(?:查|歷史|紀錄)?\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/) ||
text.match(/^(?:查|歷史|紀錄)?\s*(\d{1,2})[-/.月](\d{1,2})日?$/);
if (dm) {
histDate_ = dm.length === 4
? dm[1] + '-' + String(dm[2]).padStart(2, '0') + '-' + String(dm[3]).padStart(2, '0')
: new Date().getFullYear() + '-' + String(dm[1]).padStart(2, '0') + '-' + String(dm[2]).padStart(2, '0');
}
}
if (histDate_) {
var hLogs = cachedTodayLogs_(histDate_);
var hTot = platformSumTotals_(hLogs);
var hLines = hLogs.map(function (l) {
return '· ' + (l.time || '') + ' ' + (l.dish_name || '') + ' ' + (Number(l.calories) || 0) + ' kcal';
});
return notice_('📅 ' + histDate_, hTot.cal + ' kcal',
(isEn ? 'Protein ' : '蛋白質 ') + hTot.pro + 'g · 💧' + hTot.wat + 'ml',
hLines.length ? hLines : [isEn ? 'No records that day.' : '這天沒有紀錄。'],
'📅 ' + histDate_ + '：' + hTot.cal + ' kcal / ' + hTot.pro + 'g / 💧' + hTot.wat + 'ml\n' + hLines.join('\n'));
}
// 詳細
var detailMatch_ = text.match(/^(?:詳細|詳情|info|detail)(?:\s+(.+))?$/i);
if (detailMatch_) {
var dLogs = cachedTodayLogs_(todayStr_);
var target = null;
if (detailMatch_[1]) {
var q = detailMatch_[1].trim();
target = dLogs.filter(function (l) { return String(l.dish_name || '').indexOf(q) >= 0; })[0] ||
dLogs[Number(q) - 1] || null;
} else target = dLogs[dLogs.length - 1] || null;
if (!target) {
return notice_(isEn ? '🔍 Meal detail' : '🔍 餐點詳細', isEn ? 'No meal yet' : '還沒有餐點', '', [],
isEn ? '🔍 No meal recorded today yet. Send a photo to log one! 🐼' : '🔍 今天還沒有餐點紀錄，傳照片記錄一餐吧！🐼');
}
var dLines = [
'🔥 ' + (Number(target.calories) || 0) + ' kcal · 🍖 ' + (isEn ? 'Protein ' : '蛋白質 ') + (Number(target.protein) || 0) + 'g',
'🍞 ' + (isEn ? 'Carbs ' : '碳水 ') + (Number(target.carbs) || 0) + 'g · ' + (isEn ? 'Fat ' : '脂肪 ') + (Number(target.fat) || 0) + 'g · 💧 ' + (Number(target.water) || 0) + 'ml'
];
if (target.comment || target.panda_comment) dLines.push('🐼 ' + (target.panda_comment || target.comment));
return notice_(isEn ? '🔍 Meal detail' : '🔍 餐點詳細', target.dish_name || '',
(target.time || '') + ' · ' + (Number(target.calories) || 0) + ' kcal', dLines,
'🔍 ' + (target.dish_name || '') + '\n' + dLines.join('\n'));
}
// 管理紀錄（清單點選看詳細）
if (text === '管理' || text === '管理紀錄' || text === '清單' || text === '紀錄' || lower === 'manage') {
var mLogs = cachedTodayLogs_(todayStr_);
if (ctx.platform === 'whatsapp' && mLogs.length) {
// WhatsApp list 上限 10 列：顯示最新 9 餐（編號保留原始序號，詳細 <編號> 可查任一餐）+ 刪除最後一筆
var mStart = Math.max(0, mLogs.length - 9);
var mRows = mLogs.slice(mStart).map(function (l, k) {
return { id: '詳細 ' + (mStart + k + 1), title: (mStart + k + 1) + '. ' + String(l.dish_name || '').slice(0, 20),
description: (l.time || '') + ' · ' + (Number(l.calories) || 0) + ' kcal' };
});
mRows.push({ id: '刪除最後一筆', title: isEn ? 'Delete last' : '刪除最後一筆', description: isEn ? 'Undo last record' : '撤銷上一筆' });
var mRes = sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''),
(isEn ? "📋 Today's meals (" + mLogs.length + ") — tap for detail:" : '📋 今日餐點（共 ' + mLogs.length + ' 餐）— 點選看詳細：') +
(mLogs.length > 9 ? (isEn ? '\nShowing latest 9; send 詳細 <number> for earlier meals.' : '\n顯示最新 9 餐；較早的傳「詳細 <編號>」查看。') : ''),
isEn ? 'Meals' : '餐點清單', mRows, props, ctx.tokens);
if (mRes && mRes.success) { trackSend_(mRes); return cmdDone_(); }
}
var mLines = mLogs.map(function (l, i) {
return (i + 1) + '. ' + (l.time || '') + ' ' + (l.dish_name || '') + ' ' + (Number(l.calories) || 0) + ' kcal';
});
return notice_(isEn ? "📋 Today's meals" : '📋 今日餐點清單',
mLogs.length + (isEn ? ' meals' : ' 餐'), '',
mLines.length ? mLines : [isEn ? 'No meals yet.' : '還沒有餐點。'],
(isEn ? "📋 Today's meals\n" : '📋 今日餐點\n') + mLines.join('\n') +
(isEn ? '\nSend 詳細 <name> for detail, 刪除 <name> to delete.' : '\n傳「詳細 餐名」看詳細、「刪除 餐名」刪除。'));
}
// 便便
var poopMatch_ = text.match(/^(?:排便|大便|便便|便便打卡|上廁所|poop|💩)(?:\s*(.+))?$/i);
if (poopMatch_ && text !== '便便紀錄' && text !== '排便紀錄') {
if (typeof savePoopLog === 'function') savePoopLog(userId, Date.now(), userGistId, githubPat, props);
return notice_(isEn ? '💩 Poop logged' : '💩 便便打卡', isEn ? 'Logged!' : '已記錄！', '', [],
isEn ? '💩 Poop logged. Gut health on track! 🐼' : '💩 已記錄排便，腸道健康加油！🐼');
}
// 體重趨勢 / 體態
if (/^(?:體重趨勢|體重紀錄|體重圖表|體態紀錄|排便紀錄|便便紀錄|weight\s*(?:chart|trend|history)|poop\s*(?:chart|trend|history))$/i.test(text)) {
var wh = (typeof getUserWeightHistory === 'function') ? getUserWeightHistory(userId, 14, props, userGistId) : [];
var ph = (typeof getUserPoopHistory === 'function') ? getUserPoopHistory(userId, 14, props, userGistId) : [];
var tLines = (wh || []).slice(0, 7).map(function (w) { return '⚖️ ' + (w.date || '') + '：' + w.weight + ' kg'; });
tLines.push('💩 ' + (isEn ? 'Poop records (14d): ' : '近 14 天排便：') + ((ph || []).length));
return notice_(isEn ? '📈 Body trend' : '📈 體態趨勢',
wh && wh.length ? wh[0].weight + ' kg' : (isEn ? 'No weight yet' : '尚無體重'),
isEn ? 'Latest weight' : '最新體重', tLines,
(isEn ? '📈 Body trend\n' : '📈 體態趨勢\n') + tLines.join('\n') + '\n' + PLATFORM_WEB_APP_URL);
}
// 常用清單（點選快速記錄）
if (text === '常用' || text === '收藏' || text === '常用餐點' || lower === 'favorites' || lower === 'fav') {
var favs = (typeof getUserFavorites === 'function') ? getUserFavorites(userId, props, userGistId) : [];
if (ctx.platform === 'whatsapp' && favs.length) {
var fRows = favs.slice(0, 10).map(function (f) {
return { id: '常用記錄 ' + String(f.dish_name || '').slice(0, 40), title: String(f.dish_name || '').slice(0, 24),
description: (Number(f.calories) || 0) + ' kcal / ' + (Number(f.protein) || 0) + 'g' };
});
var fRes = sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''),
isEn ? '⭐ Favorites — tap to log:' : '⭐ 常用餐點 — 點選快速記錄：',
isEn ? 'Favorites' : '常用餐點', fRows, props, ctx.tokens);
if (fRes && fRes.success) { trackSend_(fRes); return cmdDone_(); }
}
var fLines = favs.map(function (f) { return '· ' + f.dish_name + ' ' + (Number(f.calories) || 0) + ' kcal'; });
return notice_(isEn ? '⭐ Favorites' : '⭐ 常用餐點',
favs.length + (isEn ? ' items' : ' 項'), '',
fLines.length ? fLines : [isEn ? 'None yet. Send 加常用說明' : '還沒有，傳「加常用說明」看教學'],
(isEn ? '⭐ Favorites\n' : '⭐ 常用餐點\n') + fLines.join('\n') +
(isEn ? '\nSend 常用記錄 <name> to log.' : '\n傳「常用記錄 餐名」快速記錄。'));
}
var favLogMatch_ = text.match(/^常用記錄\s+(.+)$/);
if (favLogMatch_) {
var favs2 = (typeof getUserFavorites === 'function') ? getUserFavorites(userId, props, userGistId) : [];
var fav = favs2.filter(function (f) { return String(f.dish_name || '').indexOf(favLogMatch_[1].trim()) >= 0; })[0];
if (!fav) return notice_(isEn ? '⭐ Favorites' : '⭐ 常用餐點', isEn ? 'Not found' : '找不到', '', [],
isEn ? '⭐ Favorite not found. Send 常用 to list.' : '⭐ 找不到這個常用，傳「常用」看清單。');
var tsF = Date.now();
var favMeal = { id: tsF, timestamp: tsF, date: todayStr_,
time: Utilities.formatDate(new Date(tsF), 'Asia/Taipei', 'HH:mm'),
dish_name: fav.dish_name, calories: Number(fav.calories) || 0, protein: Number(fav.protein) || 0,
carbs: Number(fav.carbs) || 0, fat: Number(fav.fat) || 0, water: Number(fav.water) || 0,
comment: isEn ? '⭐ Favorite quick log' : '⭐ 常用快速記錄' };
saveMealLog(userId, favMeal, userGistId, githubPat, props);
trackSend_(sendPlatformMealConfirm_(ctx, favMeal, cachedTodayLogs_(todayStr_), cachedGoals_(), isEn, props));
return cmdDone_();
}
// 常用管理 / 加常用說明 / 加改刪排序常用
if (text === '常用管理' || text === '管理常用') {
var favs3 = (typeof getUserFavorites === 'function') ? getUserFavorites(userId, props, userGistId) : [];
var fmLines = favs3.map(function (f, i) { return (i + 1) + '. ' + f.dish_name + ' ' + (Number(f.calories) || 0) + ' kcal'; });
return notice_(isEn ? '⭐ Manage favorites' : '⭐ 常用管理', favs3.length + (isEn ? ' items' : ' 項'), '',
fmLines.concat(isEn ? ['Add: 加常用 Latte 150卡 8蛋', 'Delete: 刪除常用 <name>', 'Pin: 常用置頂 <name>']
: ['新增：加常用 拿鐵 150卡 8蛋', '刪除：刪除常用 餐名', '置頂：常用置頂 餐名']),
(isEn ? '⭐ Manage favorites\n' : '⭐ 常用管理\n') + fmLines.join('\n'));
}
if (text === '加常用說明') {
return notice_(isEn ? '⭐ Add favorite' : '⭐ 新增常用',
isEn ? 'One line is enough' : '一行搞定', '',
isEn ? ['Example: 加常用 Latte 150卡 8蛋 350水', 'Edit: 改常用 Latte 180卡', 'Delete: 刪除常用 Latte']
: ['例如：加常用 拿鐵 150卡 8蛋 350水', '調整：改常用 拿鐵 180卡', '刪除：刪除常用 拿鐵'],
isEn ? '⭐ Send e.g. "加常用 Latte 150卡 8蛋 350水" 🐼' : '⭐ 傳「加常用 拿鐵 150卡 8蛋 350水」即可新增 🐼');
}
var favAddMatch_ = text.match(/^(加常用|新增常用|加入常用|改常用|調整常用|修改常用)\s+(.+)$/);
if (favAddMatch_) {
var rest = favAddMatch_[2];
var fc = rest.match(/(\d+)\s*(?:kcal|cal|大卡|卡)/i);
var fp = rest.match(/(\d+(?:\.\d+)?)\s*(?:g|克)?\s*(?:蛋|蛋白質)/i);
var fw = rest.match(/(\d+)\s*(?:ml|cc|水)/i);
var fname = rest.replace(/(\d+)\s*(?:kcal|cal|大卡|卡)/gi, '')
.replace(/(\d+(?:\.\d+)?)\s*(?:g|克)?\s*(?:蛋|蛋白質)/gi, '')
.replace(/(\d+)\s*(?:ml|cc|水)/gi, '').replace(/[,，、|]+/g, ' ').trim() || (isEn ? 'Favorite' : '常用餐點');
var favItem = { id: Date.now(), dish_name: fname, calories: fc ? Number(fc[1]) : 0,
protein: fp ? Number(fp[1]) : 0, water: fw ? Number(fw[1]) : 0 };
if (typeof saveUserFavorite === 'function') saveUserFavorite(userId, favItem, userGistId, githubPat, props);
return notice_(isEn ? '⭐ Favorite saved' : '⭐ 已加入常用', fname,
favItem.calories + ' kcal / ' + favItem.protein + 'g', [],
(isEn ? '⭐ Saved favorite: ' : '⭐ 已加入常用：') + fname + ' ' + favItem.calories + ' kcal 🐼');
}
if (text.indexOf('刪除常用') === 0 || text.indexOf('移除常用') === 0) {
var delFavName = text.replace(/^(?:刪除常用|移除常用)\s*/, '').trim();
if (!delFavName) {
var favs4 = (typeof getUserFavorites === 'function') ? getUserFavorites(userId, props, userGistId) : [];
if (ctx.platform === 'whatsapp' && favs4.length) {
var dfRes = sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''),
isEn ? '🗑️ Tap a favorite to delete:' : '🗑️ 點選要刪除的常用：',
isEn ? 'Delete' : '刪除常用',
favs4.slice(0, 10).map(function (f) {
return { id: '刪除常用 ' + String(f.dish_name || '').slice(0, 40), title: String(f.dish_name || '').slice(0, 24),
description: (Number(f.calories) || 0) + ' kcal' };
}), props, ctx.tokens);
if (dfRes && dfRes.success) { trackSend_(dfRes); return cmdDone_(); }
}
return notice_(isEn ? '🗑️ Delete favorite' : '🗑️ 刪除常用', isEn ? 'Send a name' : '請傳餐名', '', [],
isEn ? '🗑️ Send 刪除常用 <name>' : '🗑️ 傳「刪除常用 餐名」即可刪除');
}
if (typeof deleteUserFavorite === 'function') deleteUserFavorite(userId, delFavName, userGistId, githubPat, props);
return notice_(isEn ? '🗑️ Favorite deleted' : '🗑️ 已刪除常用', delFavName, '', [],
(isEn ? '🗑️ Deleted favorite: ' : '🗑️ 已刪除常用：') + delFavName + ' 🐼');
}
var favMoveMatch_ = text.match(/^(常用置頂|置頂常用|常用上移|常用下移)\s+(.+)$/);
if (favMoveMatch_) {
var dir = favMoveMatch_[1].indexOf('上移') >= 0 ? 'up' : (favMoveMatch_[1].indexOf('下移') >= 0 ? 'down' : 'top');
if (typeof reorderUserFavorites === 'function') reorderUserFavorites(userId, favMoveMatch_[2].trim(), dir, userGistId, githubPat, props);
return notice_(isEn ? '⭐ Favorites reordered' : '⭐ 常用已排序', favMoveMatch_[2].trim(), '', [],
(isEn ? '⭐ Reordered: ' : '⭐ 已調整順序：') + favMoveMatch_[2].trim() + ' 🐼');
}
// 刪除最後一筆 / 刪除餐名
if (text === '刪除最後一筆' || text === '刪除上一筆' || text === '復原' || text === '撤銷' || lower === 'undo') {
var uLogs = cachedTodayLogs_(todayStr_);
var lastMeal = uLogs[uLogs.length - 1];
if (!lastMeal) return notice_(isEn ? '🗑️ Delete last' : '🗑️ 刪除最後一筆', isEn ? 'Nothing to delete' : '沒有可刪的', '', [],
isEn ? '🗑️ No meal today to delete.' : '🗑️ 今天還沒有餐點可刪除。');
if (typeof deleteMealLog === 'function') deleteMealLog(userId, lastMeal.id || lastMeal.dish_name, userGistId, githubPat, props, todayStr_);
return notice_(isEn ? '🗑️ Deleted' : '🗑️ 已刪除', lastMeal.dish_name || '', '', [],
(isEn ? '🗑️ Deleted last record: ' : '🗑️ 已刪除最後一筆：') + (lastMeal.dish_name || '') + ' 🐼');
}
var delMealMatch_ = text.match(/^(?:刪除|移除)\s+(.+)$/);
if (delMealMatch_ && text.indexOf('刪除所有') !== 0 && text.indexOf('刪除常用') !== 0) {
if (typeof deleteMealLog === 'function') deleteMealLog(userId, delMealMatch_[1].trim(), userGistId, githubPat, props, todayStr_);
return notice_(isEn ? '🗑️ Deleted' : '🗑️ 已刪除', delMealMatch_[1].trim(), '', [],
(isEn ? '🗑️ Deleted: ' : '🗑️ 已刪除：') + delMealMatch_[1].trim() + ' 🐼');
}
// 份量選單 / 自訂倍數（meal 卡倍數選項的入口）
var portionMenuMatch_ = text.match(/^(?:份量選單|調整份量)\s*(.*)$/);
var customMultMatch_ = text.match(/^自訂倍數\s*(.*)$/);
var editFieldMatch_ = text.match(/^改(熱量|蛋白質)\s*(.*)$/);
var pendingEdit_ = null;
if (customMultMatch_) pendingEdit_ = { type: 'mult', dish: customMultMatch_[1].trim() };
else if (editFieldMatch_ && editFieldMatch_[2].trim() && !/^\d/.test(editFieldMatch_[2].trim())) {
pendingEdit_ = { type: editFieldMatch_[1] === '熱量' ? 'cal' : 'pro', dish: editFieldMatch_[2].trim() };
}
if (pendingEdit_) {
try {
CacheService.getScriptCache().put(pendingKey_, JSON.stringify(pendingEdit_), 600);
} catch (peErr) { console.warn('⚠️ [平台] 待輸入狀態寫入失敗:', peErr); }
var peLabel = pendingEdit_.type === 'mult'
? (isEn ? '✏️ Custom portion' : '✏️ 自訂倍數')
: pendingEdit_.type === 'cal'
? (isEn ? '✏️ Edit kcal' : '✏️ 改熱量')
: (isEn ? '✏️ Edit protein' : '✏️ 改蛋白質');
var peExample = pendingEdit_.type === 'mult' ? '1.2' : pendingEdit_.type === 'cal' ? '500' : '30';
return notice_(peLabel,
pendingEdit_.dish || (isEn ? 'Last meal' : '上一餐'), '', [],
isEn
? '✏️ Just reply with a number, e.g. "' + peExample + '", and I will update this meal 🐼'
: '✏️ 直接回覆數字即可，例如「' + peExample + '」，我會更新這餐並回新卡片 🐼');
}
if (portionMenuMatch_ && ctx.platform === 'whatsapp') {
var pmLogs = cachedTodayLogs_(todayStr_);
var pmName = portionMenuMatch_[1].trim();
var pmTarget = pmName
? pmLogs.filter(function (l) { return String(l.baseDishName || l.dish_name || '').indexOf(pmName) >= 0; }).pop()
: pmLogs[pmLogs.length - 1];
if (pmTarget) {
var pmActions = platformPortionActions_(pmTarget, isEn);
var pmBaseCal = Number(pmTarget.baseCalories != null ? pmTarget.baseCalories : pmTarget.calories) || 0;
trackSend_(sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''),
(isEn ? '🍽️ Adjust portion: ' : '🍽️ 調整份量：') + (pmTarget.dish_name || ''),
isEn ? '🔢 Portion' : '🔢 調整份量',
pmActions.map(function (a) {
return { id: a.id, title: a.title, section: isEn ? 'Adjust portion' : '調整份量',
description: a.mult === null ? (isEn ? 'Tap, then type a number' : '點選後輸入數字')
: (Math.round(pmBaseCal * a.mult) + (isEn ? ' kcal' : ' 大卡')) };
}), props, ctx.tokens));
return cmdDone_();
}
}
if (portionMenuMatch_) {
return notice_(isEn ? '🔢 Adjust portion' : '🔢 調整份量',
portionMenuMatch_[1].trim() || (isEn ? 'Last meal' : '上一餐'), '',
['0.5 倍', '1 倍', '1.5 倍', '2 倍', '3 倍'],
isEn ? '🔢 Type e.g. "改 meal 1.5倍" to adjust 🐼' : '🔢 輸入「改 餐名 1.5倍」即可調整份量 🐼');
}
// 倍數調整（改 1.5倍 / 一半 / 兩倍 / 牛肉麵 2倍 / meal 卡倍數選項）
var mult_ = null, multName_ = '';
var multNamed = text.match(/^(?:改|修改|改成)?\s*(.+?)\s*(\d+(?:\.\d+)?)\s*(?:倍|x)$/i);
if (/^(?:改|修改|改成|吃)?\s*(?:整份)?(一半|半份|0\.5倍)$/.test(text) || lower === 'half') mult_ = 0.5;
else if (/^(?:改|修改|改成)?\s*(?:整份)?(兩倍|双倍|雙倍|2倍)$/.test(text) || lower === 'double') mult_ = 2;
else if (multNamed && multNamed[1] && !/^\d+$/.test(multNamed[1].trim())) {
mult_ = Number(multNamed[2]); multName_ = multNamed[1].trim();
} else {
var multOnly = text.match(/^(?:改|修改|改成)?\s*(\d+(?:\.\d+)?)\s*(?:倍|x)$/i);
if (multOnly) mult_ = Number(multOnly[1]);
}
if (mult_ !== null && mult_ > 0 && mult_ <= 10) {
var mmLogs = cachedTodayLogs_(todayStr_);
var mmTarget = multName_
? mmLogs.filter(function (l) {
return String(l.baseDishName || '').indexOf(multName_) >= 0 ||
String(l.dish_name || '').indexOf(multName_) >= 0;
}).pop()
: mmLogs[mmLogs.length - 1];
if (!mmTarget) return notice_(isEn ? '🔢 Portion' : '🔢 份量調整', isEn ? 'No meal found' : '找不到餐點', '', [],
isEn ? '🔢 No meal to adjust today.' : '🔢 今天沒有可調整的餐點。');
// 以原始（1 倍）數值為基準換算並存回 base*，重複調整不會越乘越大（與 LINE 一致）
var mmBaseName = platformCleanBaseName_(mmTarget) || (isEn ? 'Meal' : '餐點');
var mmBase = {
cal: Number(mmTarget.baseCalories != null ? mmTarget.baseCalories : mmTarget.calories) || 0,
pro: Number(mmTarget.baseProtein != null ? mmTarget.baseProtein : mmTarget.protein) || 0,
carb: Number(mmTarget.baseCarbs != null ? mmTarget.baseCarbs : mmTarget.carbs) || 0,
fat: Number(mmTarget.baseFat != null ? mmTarget.baseFat : mmTarget.fat) || 0,
wat: Number(mmTarget.baseWater != null ? mmTarget.baseWater : mmTarget.water) || 0
};
var mmNewName = mult_ === 1 ? mmBaseName : (isEn ? mult_ + 'x ' + mmBaseName : mult_ + '倍的' + mmBaseName);
var mmBaseBreakdown = (mmTarget.baseBreakdown && mmTarget.baseBreakdown.length > 0)
? mmTarget.baseBreakdown : (mmTarget.breakdown || []);
var upd = { id: mmTarget.id || mmTarget.timestamp,
dish_name: mmNewName, baseDishName: mmBaseName, multiplier: mult_,
calories: Math.round(mmBase.cal * mult_),
protein: Math.round(mmBase.pro * mult_ * 10) / 10,
carbs: Math.round(mmBase.carb * mult_ * 10) / 10,
fat: Math.round(mmBase.fat * mult_ * 10) / 10,
water: Math.round(mmBase.wat * mult_),
baseCalories: mmBase.cal, baseProtein: mmBase.pro, baseCarbs: mmBase.carb,
baseFat: mmBase.fat, baseWater: mmBase.wat,
breakdown: mmBaseBreakdown.map(function (item) {
return Object.assign({}, item, {
calories: Math.round((Number(item.calories) || 0) * mult_),
protein: Math.round((Number(item.protein) || 0) * mult_ * 10) / 10
});
}),
baseBreakdown: mmBaseBreakdown.length > 0 ? mmBaseBreakdown : undefined,
comment: String(mmTarget.comment || '').replace(/\s*\(.*倍.*份量\)/g, '').replace(/\s*\(.*x portion\)/gi, '') +
(mult_ === 1 ? '' : (isEn ? ' (' + mult_ + 'x portion)' : ' (' + mult_ + '倍份量)')),
panda_comment: String(mmTarget.panda_comment || mmTarget.comment || '')
.replace(/\s*\(.*倍.*份量\)/g, '').replace(/\s*\(.*x portion\)/gi, '') };
var updatedMeal = (typeof updateOrSaveMealLog === 'function')
? updateOrSaveMealLog(userId, upd, userGistId, githubPat, props) : null;
var mmMeal = Object.assign({}, mmTarget, upd, updatedMeal || {});
var mmTodayLogs = mmLogs.map(function (l) { return l === mmTarget ? mmMeal : l; });
if (msgCache && msgCache.todayLogsByDate) msgCache.todayLogsByDate[todayStr_] = mmTodayLogs;
// 調整後回新 meal 卡（含倍數選項，可再調整）
trackSend_(sendPlatformMealConfirm_(ctx, mmMeal, mmTodayLogs, cachedGoals_(), isEn, props));
return cmdDone_();
}
// 改餐點數值（改 熱量 500 / 改 蛋白質 30 / 改 橘子 熱量 500；meal 卡改熱量/改蛋白質待輸入也走這裡）
var editMatch_ = text.match(/^(?:改|修改)\s+(.+)$/);
if (editMatch_ && /(熱量|蛋白質|碳水|脂肪|kcal|卡)/i.test(editMatch_[1])) {
var er = editMatch_[1];
var eUpd = {};
var eCal = er.match(/(\d+(?:\.\d+)?)\s*(?:kcal|cal|大卡|卡)/i) || er.match(/熱量\s*(\d+(?:\.\d+)?)/i);
if (eCal) eUpd.calories = Math.round(Number(eCal[1]));
var ePro = er.match(/蛋白質\s*(\d+(?:\.\d+)?)/i); if (ePro) eUpd.protein = Number(ePro[1]);
var eCarb = er.match(/碳水\s*(\d+(?:\.\d+)?)/i); if (eCarb) eUpd.carbs = Number(eCarb[1]);
var eFat = er.match(/脂肪\s*(\d+(?:\.\d+)?)/i); if (eFat) eUpd.fat = Number(eFat[1]);
if (Object.keys(eUpd).length) {
var eName = er.replace(/(熱量|蛋白質|碳水|脂肪)\s*\d+(?:\.\d+)?\s*(?:kcal|cal|大卡|卡|g|克)?/gi, '')
.replace(/\d+(?:\.\d+)?\s*(?:kcal|cal|大卡|卡)/gi, '').trim();
var eLogs = cachedTodayLogs_(todayStr_);
var eTarget = eName
? eLogs.filter(function (l) {
return String(l.baseDishName || '').indexOf(eName) >= 0 ||
String(l.dish_name || '').indexOf(eName) >= 0;
}).pop()
: eLogs[eLogs.length - 1];
if (!eTarget) return notice_(isEn ? '✏️ Edit meal' : '✏️ 改數值', isEn ? 'No meal found' : '找不到餐點', '', [],
isEn ? '✏️ No meal to edit today.' : '✏️ 今天沒有可修改的餐點。');
// 同步 base*（除以目前倍數），之後再調整倍數仍以修改後數值為基準
var eMult = Number(eTarget.multiplier) || 1;
eUpd.id = eTarget.id || eTarget.timestamp;
if (eUpd.calories != null) eUpd.baseCalories = Math.round(eUpd.calories / eMult);
if (eUpd.protein != null) eUpd.baseProtein = Math.round(eUpd.protein / eMult * 10) / 10;
if (eUpd.carbs != null) eUpd.baseCarbs = Math.round(eUpd.carbs / eMult * 10) / 10;
if (eUpd.fat != null) eUpd.baseFat = Math.round(eUpd.fat / eMult * 10) / 10;
var eUpdated = (typeof updateOrSaveMealLog === 'function')
? updateOrSaveMealLog(userId, eUpd, userGistId, githubPat, props) : null;
var eMeal = Object.assign({}, eTarget, eUpd, eUpdated || {});
var eTodayLogs = eLogs.map(function (l) { return l === eTarget ? eMeal : l; });
if (msgCache && msgCache.todayLogsByDate) msgCache.todayLogsByDate[todayStr_] = eTodayLogs;
trackSend_(sendPlatformMealConfirm_(ctx, eMeal, eTodayLogs, cachedGoals_(), isEn, props));
return cmdDone_();
}
}
// 問題回報
if (text === '回報說明' || text === '回報' || lower === 'feedback') {
return notice_(isEn ? '🐛 Feedback' : '🐛 問題回報',
isEn ? 'Tell us what happened' : '告訴我們發生什麼事', '',
isEn ? ['Example: 回報 protein count seems off', 'Bug reports go to the team directly']
: ['例如：回報 雞胸肉蛋白質計算有誤差', '回報會直接送到開發團隊'],
isEn ? '🐛 Send "回報 <your issue>" and we will get it! 🐼' : '🐛 傳「回報 你的問題」就會送到開發團隊！🐼');
}
var reportMatch_ = text.match(/^(?:問題回報|bug\s*report|回報|bug|報錯|反饋|意見反饋|功能建議)[\s:：、,]*(.+)$/is);
if (reportMatch_ && !/(?:吃|餐|喝|熱量|蛋白質)/.test(reportMatch_[1])) {
var issue = reportMatch_[1].trim();
if (typeof sendBugReportNotification === 'function') {
sendBugReportNotification({ userId: userId, userName: ctx.userId, issueDetails: issue,
userLang: userLang, persona: 'tsundere', userGistId: userGistId, props: props, source: ctx.platform });
}
if (typeof notifyAdminViaLine === 'function') {
try { notifyAdminViaLine({ reporterName: ctx.userId, reporterId: userId, content: issue, userLang: userLang, props: props }); } catch (e) {}
}
return notice_(isEn ? '🐛 Report received' : '🐛 已收到回報',
isEn ? 'Thank you!' : '謝謝你！', '', [issue.slice(0, 80)],
isEn ? '🐛 Thanks! Your report was sent to the team 🐼' : '🐛 謝謝！回報已送到開發團隊 🐼');
}
// 支持贊助 / 後五碼
if (/^(?:我想要?|我想?|我要?)?(?:贊助|支持|轉帳資訊|請喝咖啡|donate|sponsor|打賞)$/i.test(text)) {
return notice_(isEn ? '☕ Support Daily Diet' : '☕ 支持 Daily Diet',
isEn ? 'Fuel the AI coach' : '幫熊貓教練加油', '',
isEn ? ['Bank code: 822 (CTBC)', 'After transfer, send 後五碼 12345', 'Founding Supporter badge awaits 🎖️']
: ['銀行代碼：822（中國信託）', '轉帳後傳「後五碼 12345」回報', '可獲得創始支持者徽章 🎖️'],
(isEn ? '☕ Support info is in the Web App:\n' : '☕ 贊助資訊在 Web App：\n') + PLATFORM_WEB_APP_URL +
(isEn ? '\nAfter transferring, send "後五碼 12345" here.' : '\n轉帳完成後，在這裡傳「後五碼 12345」回報。'));
}
if (/(?:後|末)\s*[4-5四五]\s*碼|已轉帳|已匯款/i.test(text)) {
var digits = (text.match(/\d{4,6}/) || [''])[0];
if (!digits) return notice_(isEn ? '🎖️ Supporter' : '🎖️ 創始支持者',
isEn ? 'Digits missing' : '還缺末五碼', '', [],
isEn ? '🎖️ Please send your account last 5 digits, e.g. 後五碼 12345' : '🎖️ 請傳帳號末 5 碼，例如「後五碼 12345」');
if (typeof saveFounderSupporterData === 'function') {
saveFounderSupporterData(props, { userId: userId, name: ctx.userId,
note: '用戶回報末碼: ' + digits, isFounder: true }, '系統自動登記 (平台用戶回報)');
}
return notice_(isEn ? '🎖️ Thank you!' : '🎖️ 謝謝支持！',
isEn ? 'Report received' : '已收到回報', '', [],
isEn ? '🎖️ Transfer report received. Thank you for supporting Daily Diet! 🐼'
: '🎖️ 已收到轉帳回報，謝謝你支持 Daily Diet！🐼');
}
// 刪除所有資料（兩段確認）
if (text === '刪除所有資料' || text === '清除所有資料' || text === '刪除帳號' || lower === 'delete all data') {
return notice_(isEn ? '🚨 Delete all data' : '🚨 刪除所有資料',
isEn ? 'This cannot be undone' : '刪除後無法復原', '',
isEn ? ['All meals, weight, goals will be erased', 'Send 確認刪除所有資料 to proceed']
: ['所有餐點、體重、目標將被銷毀', '確定請傳「確認刪除所有資料」'],
isEn ? '🚨 Are you sure? Send "確認刪除所有資料" to erase everything, or ignore to cancel.'
: '🚨 確定要刪除全部資料嗎？傳「確認刪除所有資料」執行，忽略即取消。');
}
if (text === '確認刪除所有資料') {
if (typeof purgeAllUserData === 'function') purgeAllUserData(userId, userGistId, githubPat, props);
return notice_(isEn ? '🚨 Data deleted' : '🚨 資料已刪除',
isEn ? 'All erased' : '全部銷毀完成', '', [],
isEn ? '🚨 All your data has been erased. Send 歡迎 to start fresh 🐼'
: '🚨 你的資料已全部銷毀。傳「歡迎」重新開始 🐼');
}

return false;
}
/**
* 處理一則已正規化的訊息（文字 / 照片 / 語音）。
* @returns {boolean} true = 回覆已成功送達（呼叫端可標記去重）；
* false = 未送達或未處理（呼叫端不標記，讓平台重試）。
* 餐點寫入在回覆之前：saveMealLog 以餐點 id（= 事件時間戳）upsert，
* 重試不會重複記帳；回覆失敗時重試只會重送確認，不會重複記帳。
*/
function handlePlatformMessage(ctx, props, geminiApiKey, githubPat) {
const userId = ctx.userId;
const platformLabel = ctx.platform === 'messenger' ? 'Messenger'
  : ctx.platform === 'telegram' ? 'Telegram' : 'WhatsApp';
// 帳號綁定解析：資料讀寫用主帳號 ID，傳送 / 日誌身分仍用 ctx.userId
const dataUserId = resolveLinkedUserId_(userId, props);

// 一則訊息共用的快取：todayLogs / goals 在同一則訊息內只查一次 Gist，
// 不再像以前每分支各查一次（每個都是 Gist 讀取）。
const msgCache = { todayLogsByDate: {}, goals: null };
function cachedTodayLogs_(dateStr) {
if (!msgCache.todayLogsByDate[dateStr]) msgCache.todayLogsByDate[dateStr] = getTodayLogs(dataUserId, dateStr, props, userGistId);
return msgCache.todayLogsByDate[dateStr];
}
function cachedGoals_() {
if (!msgCache.goals) msgCache.goals = getUserGoals(dataUserId, props, userGistId);
return msgCache.goals;
}
// 先回覆再寫日誌；日誌失敗不影響已送出的回覆。
function logAfterSend_(type, input, aiResult, output, sendRes) {
try {
if (typeof recordSystemLog === 'function') {
var sentNote = (sendRes && sendRes.success)
? '（已送達' + (sendRes.messageId ? '，id: ' + sendRes.messageId : '') + '）'
: '（⚠️ 傳送失敗，未送達）';
recordSystemLog(type, userId, input, aiResult, output + sentNote, platformLabel);
}
} catch (logErr) {
console.warn('⚠️ [' + platformLabel + '] 寫系統日誌失敗 (回覆已送出，不影響用戶):', logErr);
}
}

// 🔗 自動取得或建立該用戶專屬 Gist（與 LINE 相同機制，key 以 FB:/WA: 前綴區分）
let userGistId = '';
if (githubPat) {
try {
userGistId = getOrCreateUserGist(dataUserId, githubPat, props);
} catch (gistErr) {
console.warn('⚠️ [' + platformLabel + '] 取得使用者 Gist 失敗:', gistErr);
// 雲端同步拿不到時不假裝一切正常：直接告知用戶、回傳 false（不標記去重），
// 讓平台重試有機會拿到 Gist 後再正常處理。
var gistRes = sendPlatformErrorCard_(ctx,
'☁️ 抱歉，雲端同步暫時無法使用，請稍後再試一次！', false, props);
return !!(gistRes && gistRes.success);
}
}

const userLang = getUserLanguage(dataUserId, props, userGistId, githubPat);
const isEn = userLang === 'en';
const timestampMs = ctx.timestampMs || Date.now();
const dateStr = getTodayDateString();
const timeStr = Utilities.formatDate(new Date(timestampMs), 'Asia/Taipei', 'HH:mm');

// 🎙️ 語音：先轉文字，再當作文字處理
let userText = String(ctx.text || '').trim();
if (ctx.audioBase64) {
try {
const transcribed = transcribeAudioWithGemini(ctx.audioBase64, ctx.audioContentType || 'audio/mp4', geminiApiKey);
if (!transcribed ||!String(transcribed).trim()) {
var noVoiceRes = sendPlatformErrorCard_(ctx, isEn
? "🎙️ Sorry, Panda Coach couldn't hear that clearly. Please try speaking again or send text directly! 🐼"
: '🎙️ 抱歉，熊貓教練沒有聽清楚您的語音內容～請再說一次，或直接輸入文字記錄喔！🐼✨', isEn, props);
return !!(noVoiceRes && noVoiceRes.success);
}
userText = String(transcribed).trim();
try {
if (typeof recordSystemLog === 'function') {
recordSystemLog('語音辨識', userId, '語音轉錄：「' + userText + '」', '', '語音轉錄成功，自動執行對應功能', platformLabel);
}
} catch (logErr) {
console.warn('⚠️ [' + platformLabel + '] 語音轉錄日誌寫入失敗:', logErr);
}
} catch (audioErr) {
console.error('🚨 [' + platformLabel + '] 語音辨識失敗:', audioErr);
var audioErrRes = sendPlatformErrorCard_(ctx, isEn
? '🎙️ Sorry, voice recognition failed. Please try again or send text directly!'
: '🎙️ 抱歉，語音辨識失敗了，請再試一次或直接輸入文字喔！', isEn, props);
return !!(audioErrRes && audioErrRes.success);
}
}

// 📸 照片：Gemini 辨識 -> 存檔 -> 純文字確認（先回覆、再寫日誌）
if (ctx.imageBase64) {
try {
const analysis = analyzeMealWithGemini(ctx.imageBase64, geminiApiKey, dataUserId, props, userGistId, githubPat, PLATFORM_AI_BUDGET_MS);
const goals = cachedGoals_();
platformAppendFastingNotice_(analysis, goals, isEn);
const meal = platformBuildMeal_(analysis, timestampMs, dateStr, timeStr, isEn);
if (ctx.imageCaption) meal.comment = (meal.comment || '') + '（' + ctx.imageCaption + '）';
saveMealLog(dataUserId, meal, userGistId, githubPat, props);
try {
const cache = CacheService.getScriptCache();
cache.put('LAST_CARD_MEAL_' + dataUserId, String(meal.id || meal.timestamp), 900);
} catch (cErr) {
console.warn('⚠️ [' + platformLabel + '] LAST_CARD_MEAL 快取寫入失敗:', cErr);
}
const todayLogs = cachedTodayLogs_(dateStr);
const sendRes = sendPlatformMealConfirm_(ctx, meal, todayLogs, goals, isEn, props);
logAfterSend_('照片辨識', '傳送照片', '[' + (analysis.model_used || 'Gemini') + '] ' + analysis.dish_name + ' (' + analysis.calories + '卡 / ' + analysis.protein + 'g蛋)',
'回傳文字確認卡片：' + analysis.calories + ' kcal', sendRes);
return !!(sendRes && sendRes.success);
} catch (imgErr) {
console.error('🚨 [' + platformLabel + '] 照片辨識失敗:', imgErr);
var imgErrRes = sendPlatformErrorCard_(ctx, isEn
? '⚠️ Sorry, I could not analyze that photo. Please try again!'
: '⚠️ 抱歉，照片辨識失敗了，請再傳一次看看！', isEn, props);
return !!(imgErrRes && imgErrRes.success);
}
}

if (!userText) return false;

// 📅 歷史日期補記前綴（與 LINE 共用 parseHistoryDatePrefix_：補記 昨天 / 補記 9/7 / 補記 2026-09-07）
const datePrefix = parseHistoryDatePrefix_(userText);
let targetMealDate = datePrefix.targetMealDate;
let cleanFoodInput = datePrefix.cleanFoodInput;

// 💬 指令先行（今日 / 建議吃什麼 / 喝水 / 體重 / 說明 / 我的id / 語言）
// 指令分派以前不在任何 try/catch 裡：getTodayLogs / getUserGoals 拋出例外時，
// 整則訊息會直接掉進外層 catch，備援回覆又可能跟著失敗而完全靜默。
// 現在指令層自己接住例外，立即回一則簡短錯誤訊息給使用者。
try {
var welcomedKey = 'PLATFORM_WELCOMED_' + ctx.userId;
if (!props.getProperty(welcomedKey)) {
props.setProperty(welcomedKey, new Date().toISOString());
sendPlatformWelcome_(ctx, props);
}
} catch (welcomeErr) { console.warn('⚠️ 雙語歡迎訊息失敗（不影響主流程）:', welcomeErr); }
try {
var cmdRes = handlePlatformTextCommand(ctx, cleanFoodInput, props, userGistId, githubPat, geminiApiKey, userLang, isEn, msgCache, dataUserId);
if (cmdRes !== false) return cmdRes === 1;
} catch (cmdErr) {
console.error('🚨 [' + platformLabel + '] 指令處理失敗:', cmdErr);
var cmdErrRes = sendPlatformErrorCard_(ctx, isEn
? '⚠️ Sorry, something went wrong while processing that command. Please try again!'
: '⚠️ 抱歉，處理這個指令時發生問題，請再試一次！', isEn, props);
return !!(cmdErrRes && cmdErrRes.success);
}

// 🍽️ 其餘文字：Gemini 判斷是否為食物，是就記錄，否就回覆對話
try {
const analysis = parseTextWithGemini(cleanFoodInput || userText, geminiApiKey, dataUserId, props, userGistId, githubPat, PLATFORM_AI_BUDGET_MS);
if (analysis.is_food === false) {
const defaultReply = isEn
? "Hello! I am your AI Panda Nutrition Coach 🐼. Send me a meal photo or type a food name anytime, and I'll calculate calories and nutrients for you!"
: '哈囉！我是您的 AI 熊貓飲食教練 🐼，隨時傳送餐點照片或輸入食物名稱，我來幫您計算熱量與記錄！';
let finalReply = analysis.reply || defaultReply;
if (isEn && /[\u4e00-\u9fa5]/.test(finalReply)) finalReply = defaultReply;
const chatRes = sendPlatformNoticeCard_(ctx,
isEn ? '🐼 Panda Coach' : '🐼 熊貓教練',
isEn ? 'Hello!' : '哈囉！',
'',
String(finalReply).split('\n').filter(function (l) { return l.trim(); }),
finalReply, isEn, props);
logAfterSend_('日常對話', userText, '非食物訊息', '回傳文字：' + finalReply.slice(0, 120), chatRes);
return !!(chatRes && chatRes.success);
}

const goals = cachedGoals_();
platformAppendFastingNotice_(analysis, goals, isEn);
const mealTime = (targetMealDate === dateStr)? timeStr: '12:00';
const meal = platformBuildMeal_(analysis, timestampMs, targetMealDate, mealTime, isEn);
try {
const cache = CacheService.getScriptCache();
cache.put('LAST_CARD_MEAL_' + dataUserId, String(meal.id || meal.timestamp), 900);
} catch (cErr) {
console.warn('⚠️ [' + platformLabel + '] LAST_CARD_MEAL 快取寫入失敗:', cErr);
}
saveMealLog(dataUserId, meal, userGistId, githubPat, props);
const todayLogs = cachedTodayLogs_(targetMealDate);
const sendRes = sendPlatformMealConfirm_(ctx, meal, todayLogs, goals, isEn, props);
logAfterSend_('文字辨識', userText, '[' + (analysis.model_used || 'Gemini') + '] ' + analysis.dish_name + ' (' + analysis.calories + '卡 / ' + analysis.protein + 'g蛋)',
'回傳文字確認：' + analysis.calories + ' kcal', sendRes);
return !!(sendRes && sendRes.success);
} catch (err) {
console.error('🚨 [' + platformLabel + '] 文字處理失敗:', err);
var errRes = sendPlatformErrorCard_(ctx, isEn
? '⚠️ Sorry, something went wrong while processing that. Please try again!'
: '⚠️ 抱歉，處理這則訊息時發生問題，請再試一次！', isEn, props);
return !!(errRes && errRes.success);
}
}
// ========================================================
// 7. 入口：由 doPost(e) 在 LINE 區段之前呼叫
// ========================================================

/**
* 處理一整包 Meta webhook 事件。
* Messenger：data.object === 'page'；WhatsApp：data.object === 'whatsapp_business_account'。
* 其他 object 一律忽略（回傳 false，讓 doPost 繼續走 LINE / Web API 流程）。
* @returns {boolean} true 表示這是 Meta 平台事件且已處理（doPost 應直接回 {status:'ok'}）
*/
/**
* 「正在輸入」動畫：收到訊息立即送出，讓用戶知道機器人有收到、正在處理。
* WhatsApp：messages API 以 status=read + typing_indicator 標已讀並顯示輸入中
* （需帶原訊息 wamid；動畫約 25 秒或直到回覆送出）。
* Messenger：sender_action typing_on（另送 mark_seen 標已讀）。
* 單次呼叫不重試、失敗只記 console，絕不影響主流程回覆。
*/
function platformSendTyping_(ctx, props) {
try {
if (!ctx || !ctx.userId) return;
if (!props) props = PropertiesService.getScriptProperties();
var tokens = ctx.tokens || platformTokens_(props);
function post(url, token, payload) {
try {
var res = UrlFetchApp.fetch(url, {
method: 'post', contentType: 'application/json',
headers: { Authorization: 'Bearer ' + token },
payload: JSON.stringify(payload), muteHttpExceptions: true
});
var code = res.getResponseCode();
if (code < 200 || code >= 300) {
console.warn('⚠️ [typing] HTTP ' + code + ': ' + String(res.getContentText() || '').slice(0, 200));
platformRunBreadcrumb_(ctx, 'typing-http-' + code, String(res.getContentText() || '').slice(0, 150));
}
} catch (e) { console.warn('⚠️ [typing] 送出失敗（不影響回覆）:', e); }
}
if (ctx.platform === 'whatsapp' && ctx.rawId && tokens.whatsapp && tokens.whatsappPhoneId) {
post(PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(tokens.whatsappPhoneId) + '/messages',
tokens.whatsapp, {
messaging_product: 'whatsapp', status: 'read',
message_id: String(ctx.rawId), typing_indicator: { type: 'text' }
});
} else if (ctx.platform === 'messenger' && tokens.messenger) {
var psid = ctx.userId.replace(/^FB:/, '');
post(PLATFORM_GRAPH_BASE_URL + '/me/messages', tokens.messenger,
{ recipient: { id: psid }, sender_action: 'mark_seen' });
post(PLATFORM_GRAPH_BASE_URL + '/me/messages', tokens.messenger,
{ recipient: { id: psid }, sender_action: 'typing_on' });
}
} catch (err) {
console.warn('⚠️ [typing] 異常（不影響回覆）:', err);
}
}

function handlePlatformEvents(data, props, geminiApiKey, githubPat) {
if (!data ||!data.object) return false;
if (!props) props = PropertiesService.getScriptProperties();
// Token 一則 webhook 只讀一次（platformTokens_），放進每個 ctx.tokens 向下傳，
// 各傳送 / 下載函式優先用它，不再每處重讀 Script Properties。
const tokens = platformTokens_(props);
let events = [];
if (data.object === 'page') {
events = normalizeMessengerEvents(data, props);
} else if (data.object === 'whatsapp_business_account') {
events = normalizeWhatsAppEvents(data, props, tokens);
} else {
return false;
}
events.forEach(function (ctx) {
ctx.tokens = tokens;
ctx.startedAtMs = Date.now();
platformRunBreadcrumb_(ctx, 'received', ctx.text ? 'text' : (ctx.imageBase64 ? 'image' : (ctx.audioBase64 ? 'audio' : 'other')));
try {
if (platformEventSeen_(ctx.platform, ctx.rawId)) {
console.warn('⚠️ [平台重試防護] 重複事件已略過：' + ctx.platform + ' / ' + ctx.rawId);
return;
}
// 媒體下載失敗（照片 / 語音已重試仍拿不到檔）：不是「沒有內容」，
// 要回覆用戶請重傳，不可靜默跳過（舊行為：無文字無圖片 → 直接 return 丟棄）。
if (ctx.mediaFailed && !ctx.text && !ctx.imageBase64 && !ctx.audioBase64) {
const mediaRes = sendPlatformErrorCard_(ctx, ctx.platform === 'messenger'
? '⚠️ Sorry, I could not download that photo / voice message. Please send it again!'
: '⚠️ 抱歉，照片 / 語音下載失敗了，請再傳一次看看！', ctx.platform === 'messenger', props);
if (mediaRes && mediaRes.success) platformEventMarkSeen_(ctx.platform, ctx.rawId);
return;
}
// 沒有任何內容的事件（例如只有已讀回條）直接跳過
if (!ctx.text &&!ctx.imageBase64 &&!ctx.audioBase64) return;
// 立即顯示「正在輸入」+ 已讀，讓用戶知道有收到（失敗不影響回覆）
platformSendTyping_(ctx, props);
// handlePlatformMessage 回傳是否真的把回覆送達；只有送達才標記已處理。
// 傳送失敗、AI 失敗、Gist 失敗一律不標記，Meta 重試時才能再跑一次，
// 而不是被去重快取吞掉（舊行為：無論成功失敗都標記）。
var sent = false;
try {
sent = handlePlatformMessage(ctx, props, geminiApiKey, githubPat);
} catch (msgErr) {
console.error('🚨 [平台訊息處理例外] ' + ctx.platform + ' / ' + ctx.userId + ':', msgErr);
sent = false;
}
platformRunBreadcrumb_(ctx, sent ? 'reply-sent' : 'reply-failed');
if (sent) {
platformEventMarkSeen_(ctx.platform, ctx.rawId);
} else {
console.warn('⚠️ [平台重試防護] 回覆未送達，不標記去重，等待平台重試：' + ctx.platform + ' / ' + ctx.rawId);
}
} catch (err) {
console.error('🚨 [平台事件處理失敗] ' + ctx.platform + ' / ' + ctx.userId + ':', err);
try {
const fb = sendPlatformErrorCard_(ctx, '⚠️ 抱歉，處理這則訊息時發生問題，請再試一次！', false, props);
if (fb && fb.success) platformEventMarkSeen_(ctx.platform, ctx.rawId);
} catch (sendErr) {
console.warn('⚠️ [平台事件處理失敗] 備援回覆也失敗:', sendErr);
}
}
});
return true;
}
