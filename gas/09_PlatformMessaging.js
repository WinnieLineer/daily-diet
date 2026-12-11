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

var PLATFORM_GRAPH_API_VERSION = 'v21.0';
var PLATFORM_GRAPH_BASE_URL = 'https://graph.facebook.com/v21.0';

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
* 網路層例外（timeout、連線失敗）以前會直接 throw，讓整則訊息連同
* 備援錯誤回覆一起靜默失敗；現在改為回傳 {success:false}，且重試一次。
*/
function platformGraphPost_(url, token, payload) {
  var lastErr = null;
  for (var attempt = 0; attempt < 2; attempt++) {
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
      if (code < 200 || code >= 300) {
        console.warn('⚠️ [Graph API 失敗] HTTP ' + code + ' ' + url + ': ' + body.slice(0, 300));
      }
      return { success: code >= 200 && code < 300, code: code, body: body};
    } catch (err) {
      lastErr = err;
      console.warn('⚠️ [Graph API 連線異常] 第 ' + (attempt + 1) + ' 次 ' + url + ':', err);
      if (attempt === 0) {
        try { Utilities.sleep(1000); } catch (sleepErr) {}
      }
    }
  }
  return { success: false, code: 0, body: '', error: String(lastErr)};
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
function sendMessengerText(psid, text, props, quickReplies) {
if (!psid ||!text) return { success: false, error: '缺少 psid 或文字'};
if (!props) props = PropertiesService.getScriptProperties();
const token = props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!token) {
console.warn('⚠️ [Messenger] FB_PAGE_ACCESS_TOKEN 尚未設定，無法傳送');
return { success: false, error: 'FB_PAGE_ACCESS_TOKEN 未設定'};
}
let last = { success: false};
const chunks = platformSplitText_(text, 1800);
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
{ recipient: { id: String(psid)}, messaging_type: 'RESPONSE', message: message}
);
if (!last.success) break;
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
function sendWhatsAppText(phone, text, props, buttons) {
if (!phone ||!text) return { success: false, error: '缺少電話號碼或文字'};
if (!props) props = PropertiesService.getScriptProperties();
const token = props.getProperty('WHATSAPP_TOKEN') || '';
const phoneNumberId = props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token ||!phoneNumberId) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 尚未設定，無法傳送');
return { success: false, error: 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定'};
}
const cleanPhone = String(phone).replace(/^\+/, '').replace(/[^0-9]/g, '');
const url = PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(phoneNumberId) + '/messages';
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
});
// 互動訊息發送失敗（例如已超過 24 小時客服窗口）時退回純文字。
if (res && res.success) return res;
}
let last = { success: false};
const chunks = platformSplitText_(text, 4000);
for (let i = 0; i < chunks.length; i++) {
last = platformGraphPost_(url, token, {
messaging_product: 'whatsapp',
recipient_type: 'individual',
to: cleanPhone,
type: 'text',
text: { preview_url: false, body: chunks[i]}
});
if (!last.success) break;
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
function sendPlatformText(ctx, text, props, quickRepliesOrButtons) {
if (!ctx ||!ctx.userId) return { success: false, error: '缺少 ctx.userId'};
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), text, props, quickRepliesOrButtons);
}
if (ctx.platform === 'whatsapp') {
return sendWhatsAppText(ctx.userId.replace(/^WA:/, ''), text, props, quickRepliesOrButtons);
}
// Telegram 分支（10_TelegramMessaging.js）：quickRepliesOrButtons 在此路徑不使用，
// 要掛按鈕請走 sendPlatformTextWithActions。
if (ctx.platform === 'telegram') {
return sendTelegramText(ctx.userId.replace(/^TG:/, ''), text, props, false);
}
console.warn('⚠️ [平台傳送] 未知平台：' + ctx.platform);
return { success: false, error: '未知平台：' + ctx.platform};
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
{ id: '體重', title: '體重', payload: '體重' }
];
}

function platformWhatsAppActions_() {
return platformMainActions_().slice(0, 3);
}

/**
* Messenger 通用範本輪播卡片（generic template）。
* 元素上限 10 個、標題上限 80 字、副標題上限 80 字、每卡按鈕上限 3 個。
* 按鈕為 postback，按下後以 payload 回傳到 webhook（已由正規化處理）。
* @param {Array<{title:string,subtitle:string,buttons?:Array<{title:string,payload:string}>}>} elements
*/
function sendMessengerGenericTemplate_(psid, elements, props) {
if (!psid || !elements || elements.length === 0) return { success: false, error: '缺少 psid 或卡片' };
if (!props) props = PropertiesService.getScriptProperties();
const token = props.getProperty('FB_PAGE_ACCESS_TOKEN') || '';
if (!token) {
console.warn('⚠️ [Messenger] FB_PAGE_ACCESS_TOKEN 尚未設定，無法傳送輪播卡片');
return { success: false, error: 'FB_PAGE_ACCESS_TOKEN 未設定' };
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
}
);
}

/**
* WhatsApp 選單列表訊息（interactive list）。
* 內文上限 1024 字、按鈕文字上限 20 字、每列標題上限 24 字、
* 列說明上限 72 字、最多 10 列。點選後以 list_reply.id 回傳到 webhook。
*/
function sendWhatsAppList_(phone, bodyText, buttonText, rows, props) {
if (!phone || !bodyText || !rows || rows.length === 0) return { success: false, error: '缺少參數' };
if (!props) props = PropertiesService.getScriptProperties();
const token = props.getProperty('WHATSAPP_TOKEN') || '';
const phoneNumberId = props.getProperty('WHATSAPP_PHONE_NUMBER_ID') || '';
if (!token || !phoneNumberId) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 尚未設定，無法傳送選單');
return { success: false, error: 'WHATSAPP_TOKEN 或 WHATSAPP_PHONE_NUMBER_ID 未設定' };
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
sections: [{
title: '功能選單',
rows: rows.slice(0, 10).map(function (r) {
return {
id: String(r.id || r.title || '').slice(0, 200),
title: String(r.title || '').slice(0, 24),
description: String(r.description || '').slice(0, 72)
};
})
}]
}
}
}
);
}

/**
* WhatsApp 補發一則短按鈕訊息（內文只有「👇 點按鈕繼續：」）。
* 用在主內文超過 1024 字、無法直接掛互動按鈕時：先傳純文字，再補這則。
*/
function sendWhatsAppButtonsFollowUp_(phone, props, buttons) {
const list = (buttons && buttons.length > 0 ? buttons : platformWhatsAppActions_()).slice(0, 3);
return sendWhatsAppText(phone, '👇 點按鈕繼續：', props, list);
}

/**
* 依平台傳文字並掛上可點按的主選單：
* Messenger 掛快速回覆（4 個）；WhatsApp 掛互動按鈕（3 個）。
* WhatsApp 內文超過 1024 字時，sendWhatsAppText 會先走純文字，
* 成功後再補一則按鈕訊息（互動訊息內文上限 1024 字，不可截斷長文）。
* 內文的純文字本體不變，只附加可點按的動作。
*/
function sendPlatformTextWithActions(ctx, text, props) {
if (!ctx || !ctx.userId) return { success: false, error: '缺少 ctx.userId' };
if (ctx.platform === 'messenger') {
return sendMessengerText(ctx.userId.replace(/^FB:/, ''), text, props, platformMainActions_());
}
if (ctx.platform === 'whatsapp') {
const phone = ctx.userId.replace(/^WA:/, '');
const res = sendWhatsAppText(phone, text, props, platformWhatsAppActions_());
if (res && res.success && String(text || '').length > 1024) {
sendWhatsAppButtonsFollowUp_(phone, props, platformWhatsAppActions_());
}
return res;
}
// Telegram：掛 inline keyboard 主選單（10_TelegramMessaging.js）
if (ctx.platform === 'telegram') {
return sendTelegramText(ctx.userId.replace(/^TG:/, ''), text, props, true);
}
return sendPlatformText(ctx, text, props);
}

/**
* 「今日」輪播卡片的元素：首卡為總結卡（總熱量 / 蛋白質 / 喝水量），
* 之後每餐一卡（最多 9 餐，總卡數上限 10）。
*/
function platformDailySummaryCarouselElements_(todayLogs, goals, isEn, dateStr) {
let totalCal = 0, totalPro = 0, totalWat = 0;
(todayLogs || []).forEach(function (l) {
totalCal += Number(l.calories) || 0;
totalPro += Number(l.protein) || 0;
totalWat += Number(l.water) || 0;
});
const targetCal = Number(goals.calories) || 2000;
const targetPro = Number(goals.protein) || 100;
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

/**
* 傳「今日」總結：Messenger 有紀錄時先試輪播卡片，
* 卡片失敗（或無紀錄）時退回純文字 + 可點按主選單；WhatsApp 直接走純文字 + 按鈕。
*/
function sendPlatformDailySummary_(ctx, todayLogs, goals, isEn, props) {
if (ctx.platform === 'messenger' && todayLogs && todayLogs.length > 0) {
const res = sendMessengerGenericTemplate_(
ctx.userId.replace(/^FB:/, ''),
platformDailySummaryCarouselElements_(todayLogs, goals, isEn, getTodayDateString()),
props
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
*/
function downloadMessengerAttachment_(attachment) {
if (!attachment ||!attachment.payload ||!attachment.payload.url) return null;
try {
const res = UrlFetchApp.fetch(attachment.payload.url, { muteHttpExceptions: true});
if (res.getResponseCode()!== 200) {
console.warn('⚠️ [Messenger] 下載附件失敗 HTTP ' + res.getResponseCode());
return null;
}
const blob = res.getBlob();
return {
base64: Utilities.base64Encode(blob.getBytes()),
mimeType: blob.getContentType() || (attachment.type === 'audio'? 'audio/mp4': 'image/jpeg')
};
} catch (err) {
console.warn('⚠️ [Messenger] 下載附件異常:', err);
return null;
}
}

/**
* 下載 WhatsApp 媒體（用 media id 先換 URL，再用 token 抓檔），回傳 base64。
* @param {string} mediaId WhatsApp 的 media id（訊息裡的 image.id / audio.id）
* @param {GoogleAppsScript.Properties.Properties} props
*/
function downloadWhatsAppMedia_(mediaId, props) {
if (!mediaId) return null;
if (!props) props = PropertiesService.getScriptProperties();
const token = props.getProperty('WHATSAPP_TOKEN') || '';
if (!token) {
console.warn('⚠️ [WhatsApp] WHATSAPP_TOKEN 尚未設定，無法下載媒體');
return null;
}
try {
const metaRes = UrlFetchApp.fetch(
PLATFORM_GRAPH_BASE_URL + '/' + encodeURIComponent(String(mediaId)),
{ headers: { Authorization: 'Bearer ' + token}, muteHttpExceptions: true}
);
if (metaRes.getResponseCode()!== 200) {
console.warn('⚠️ [WhatsApp] 查詢媒體失敗 HTTP ' + metaRes.getResponseCode() + ': ' + metaRes.getContentText().slice(0, 200));
return null;
}
const meta = JSON.parse(metaRes.getContentText() || '{}');
if (!meta.url) return null;
const fileRes = UrlFetchApp.fetch(meta.url, {
headers: { Authorization: 'Bearer ' + token},
muteHttpExceptions: true
});
if (fileRes.getResponseCode()!== 200) {
console.warn('⚠️ [WhatsApp] 下載媒體檔失敗 HTTP ' + fileRes.getResponseCode());
return null;
}
const blob = fileRes.getBlob();
return {
base64: Utilities.base64Encode(blob.getBytes()),
mimeType: meta.mime_type || blob.getContentType() || 'image/jpeg'
};
} catch (err) {
console.warn('⚠️ [WhatsApp] 下載媒體異常:', err);
return null;
}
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
timestampMs: Number(msg.timestamp) || Date.now()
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
const dl = downloadMessengerAttachment_(att);
if (dl) ctx.imageBase64 = dl.base64;
} else if (att.type === 'audio') {
const dl = downloadMessengerAttachment_(att);
if (dl) {
ctx.audioBase64 = dl.base64;
ctx.audioContentType = dl.mimeType || 'audio/mp4';
}
}
});
out.push(ctx);
});
});
return out;
}

function normalizeWhatsAppEvents(data, props) {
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
timestampMs: (Number(m.timestamp) || Math.floor(Date.now() / 1000)) * 1000
};
if (m.type === 'text' && m.text) {
ctx.text = String(m.text.body || '').trim();
} else if (m.type === 'image' && m.image) {
ctx.imageCaption = String(m.image.caption || '').trim();
const dl = downloadWhatsAppMedia_(m.image.id, props);
if (dl) ctx.imageBase64 = dl.base64;
} else if (m.type === 'sticker' && m.sticker) {
// 貼圖當作圖片處理（WhatsApp 貼圖也是 webp 媒體）
const dl = downloadWhatsAppMedia_(m.sticker.id, props);
if (dl) ctx.imageBase64 = dl.base64;
} else if ((m.type === 'audio' || m.type === 'voice') && (m.audio || m.voice)) {
const media = m.audio || m.voice;
const dl = downloadWhatsAppMedia_(media.id, props);
if (dl) {
ctx.audioBase64 = dl.base64;
ctx.audioContentType = dl.mimeType || media.mime_type || 'audio/ogg';
}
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
const key = ('PLATFORM_EVENT_SEEN_' + platform + '_' + String(rawId)).slice(0, 250);
return !!cache.get(key);
} catch (e) {
return false;
}
}

/**
* 去重標記：訊息處理完成（回覆已發送）後才呼叫，10 分鐘內同一事件不再重複處理。
*/
function platformEventMarkSeen_(platform, rawId) {
if (!rawId) return;
try {
const cache = CacheService.getScriptCache();
const key = ('PLATFORM_EVENT_SEEN_' + platform + '_' + String(rawId)).slice(0, 250);
cache.put(key, 'processed', 600);
} catch (e) {}
}

// ========================================================
// 5. 純文字回覆格式（取代 LINE Flex 卡片）
// ========================================================

function platformFormatMealConfirm_(meal, todayLogs, goals, isEn) {
let totalCal = 0, totalPro = 0, totalWat = 0;
(todayLogs || []).forEach(function (l) {
totalCal += Number(l.calories) || 0;
totalPro += Number(l.protein) || 0;
totalWat += Number(l.water) || 0;
});
const targetCal = Number(goals.calories) || 2000;
const targetPro = Number(goals.protein) || 100;
const targetWat = Number(goals.water) || 2500;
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
let totalCal = 0, totalPro = 0, totalCarb = 0, totalFat = 0, totalWat = 0;
const lines = [];
(todayLogs || []).forEach(function (l) {
totalCal += Number(l.calories) || 0;
totalPro += Number(l.protein) || 0;
totalCarb += Number(l.carbs) || 0;
totalFat += Number(l.fat) || 0;
totalWat += Number(l.water) || 0;
lines.push('· ' + (l.time || '') + ' ' + (l.dish_name || '') +
' — ' + (Number(l.calories) || 0) + ' 大卡 / ' + (Number(l.protein) || 0) + 'g 蛋白質');
});
if (isEn) {
if (lines.length === 0) return '📊 No meals logged yet today (' + dateStr + '). Send a food photo or type a dish name to log your first meal! 🐼';
return '📊 Daily Summary (' + dateStr + ')\n' + lines.join('\n') + '\n' +
'—\nTotal: ' + totalCal + ' / ' + (Number(goals.calories) || 2000) + ' kcal · ' +
totalPro + ' / ' + (Number(goals.protein) || 100) + 'g protein · 💧 ' + totalWat + ' / ' + (Number(goals.water) || 2500) + 'ml water';
}
if (lines.length === 0) return '📊 今天（' + dateStr + '）還沒有任何紀錄，傳一張餐點照片或輸入食物名稱，就可以開始記錄囉！🐼';
return '📊 今日總結（' + dateStr + '）\n' + lines.join('\n') + '\n' +
'—\n總計：' + totalCal + ' / ' + (Number(goals.calories) || 2000) + ' 大卡 · ' +
totalPro + ' / ' + (Number(goals.protein) || 100) + 'g 蛋白質 · 💧 ' + totalWat + ' / ' + (Number(goals.water) || 2500) + 'ml 水';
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
* 使用說明文字。標題只提使用者所在的平台（Messenger 用戶不該看到 WhatsApp，
* 反之亦然），其餘指令內容兩邊相同。
*/
function platformHelpText_(isEn, platform) {
const platformName = platform === 'whatsapp' ? 'WhatsApp'
  : platform === 'telegram' ? 'Telegram' : 'Messenger';
if (isEn) {
return '🐼 Daily-Diet Panda Coach — commands (' + platformName + ')\n' +
'· Send a food photo: I will analyze it and log it.\n' +
'· Type a dish name, e.g. "Chicken bento 600 kcal": I will log it.\n' +
'· 今日 / Today: show today\'s summary.\n' +
'· 建議吃什麼 / What to eat: get AI meal recommendations.\n' +
'· 喝水 500: log 500ml of water.\n' +
'· 體重 65: log your weight (kg). Type 體重 to see history.\n' +
'· 中文 / English: switch language.\n' +
'· 我的id: show your platform user ID.';
}
return '🐼 Daily-Diet 熊貓教練 — ' + platformName + ' 指令\n' +
'· 傳餐點照片：我會辨識並幫你記錄。\n' +
'· 直接輸入食物名稱，例如「雞腿便當 600卡」：我會幫你記錄。\n' +
'· 今日：查看今日總結。\n' +
'· 建議吃什麼：AI 推薦下一餐。\n' +
'· 喝水 500：記錄喝水 500ml。\n' +
'· 體重 65：記錄體重（公斤）。只打「體重」可看歷史。\n' +
'· 中文 / English：切換語言。\n' +
'· 我的id：查看你的平台用戶 ID。';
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

/**
* 處理文字指令（今日 / 建議吃什麼 / 喝水 / 體重 / 說明 / 我的id / 語言切換）。
* @returns {boolean} true 表示已由指令處理完畢，false 表示不是指令，要走食物辨識
*/
function handlePlatformTextCommand(ctx, userText, props, userGistId, githubPat, geminiApiKey, userLang, isEn) {
const userId = ctx.userId;
const text = String(userText || '').trim();
const lower = text.toLowerCase();

// 🆔 我的 ID
if (text === '我的id' || text === '我的ID' || lower === 'my id' || lower === 'userid' || lower === 'uid') {
sendPlatformTextWithActions(ctx, isEn
? '🆔 Your platform user ID:\n' + userId + '\n(Use it when asking the maintainer to look up your records.)'
: '🆔 你的平台用戶 ID：\n' + userId + '\n（找維護者查紀錄時可以用這個 ID。）', props);
return true;
}

// 💡 說明：Messenger 掛快速回覆；WhatsApp 用選單列表訊息，失敗時退回按鈕 / 純文字
if (text === '說明' || text === '幫助' || text === '指令' || text === '功能' || lower === 'help' || lower === 'guide') {
if (ctx.platform === 'whatsapp') {
const listRes = sendWhatsAppList_(ctx.userId.replace(/^WA:/, ''), platformHelpText_(isEn, ctx.platform), '功能選單', [
{ id: '今日', title: '今日', description: isEn ? "Today's summary" : '查看今日總結' },
{ id: '建議吃什麼', title: '建議吃什麼', description: isEn ? 'AI meal recommendation' : 'AI 推薦下一餐' },
{ id: '喝水 500', title: '喝水 500', description: isEn ? 'Log 500ml water' : '記錄喝水 500ml' },
{ id: '體重', title: '體重', description: isEn ? 'Weight history' : '查看體重紀錄' },
{ id: '我的id', title: '我的id', description: isEn ? 'Show my user ID' : '查看平台用戶 ID' }
], props);
if (!listRes || !listRes.success) {
sendPlatformTextWithActions(ctx, platformHelpText_(isEn, ctx.platform), props);
}
} else {
sendPlatformTextWithActions(ctx, platformHelpText_(isEn, ctx.platform), props);
}
return true;
}

// 🌐 語言切換
if (text === '中文' || lower === 'chinese') {
if (typeof setUserLanguage === 'function') setUserLanguage(userId, 'zh', userGistId, githubPat, props);
sendPlatformTextWithActions(ctx, '🌐 語言已成功切換為繁體中文！🐼✨', props);
return true;
}
if (text === 'English' || lower === 'english') {
if (typeof setUserLanguage === 'function') setUserLanguage(userId, 'en', userGistId, githubPat, props);
sendPlatformTextWithActions(ctx, '🌐 Language switched to English! 🐼✨', props);
return true;
}

// 📊 今日總結
if (text === '今日' || text === '今日總結' || text === '今天' || text === '總結' ||
lower === 'today' || lower === 'summary' || lower === 'daily summary') {
const todayLogs = getTodayLogs(userId, getTodayDateString(), props, userGistId);
const goals = getUserGoals(userId, props, userGistId);
let totCal = 0, totPro = 0, totWat = 0;
todayLogs.forEach(function (l) { totCal += Number(l.calories) || 0; totPro += Number(l.protein) || 0; totWat += Number(l.water) || 0; });
if (typeof recordSystemLog === 'function') {
recordSystemLog('查詢總結', userId, text, '累計: ' + totCal + '卡 / ' + totPro + 'g蛋 / ' + totWat + 'ml水', '回傳今日總結 (共 ' + todayLogs.length + ' 餐 · 累計 ' + totCal + ' kcal · ' + totPro + 'g 蛋 · ' + totWat + 'ml 水)', ctx.platform);
}
sendPlatformDailySummary_(ctx, todayLogs, goals, isEn, props);
return true;
}

// 🍽️ 建議吃什麼
if (text === '建議吃什麼' || text === '吃什麼' || text === '下一餐' ||
lower === 'what should i eat' || lower === 'what to eat' || lower === 'recommend') {
const todayLogs = getTodayLogs(userId, getTodayDateString(), props, userGistId);
const goals = getUserGoals(userId, props, userGistId);
const persona = (typeof getUserPersona === 'function')? getUserPersona(userId, props, userGistId, githubPat): 'tsundere';
const rec = getMealRecommendationWithAI(userId, todayLogs, goals, text, persona, userLang, props, geminiApiKey, userGistId, githubPat);
sendPlatformTextWithActions(ctx, platformFormatRecommendation_(rec, isEn), props);
return true;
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
saveMealLog(userId, meal, userGistId, githubPat, props);
const todayLogs = getTodayLogs(userId, getTodayDateString(), props, userGistId);
let totWat = 0;
todayLogs.forEach(function (l) { totWat += Number(l.water) || 0;});
if (typeof recordSystemLog === 'function') {
recordSystemLog('快速喝水', userId, '喝水 ' + amount + 'ml', '+' + amount + 'ml', '回傳補水文字：已記錄補水 +' + amount + 'ml (今日累計 ' + totWat + 'ml)', ctx.platform);
}
sendPlatformTextWithActions(ctx, isEn
? '💧 Logged +' + amount + 'ml of water! Today\'s total: ' + totWat + 'ml. Keep going! 🐼'
: '💧 已記錄補水 +' + amount + 'ml！今日累計喝水 ' + totWat + 'ml，繼續加油！🐼', props);
return true;
}

// ⚖️ 體重（「體重 65」、「65kg」、「體重65公斤」）
const weightMatch = text.match(/^(?:體重|体重|weight)\s*(\d+(?:\.\d+)?)\s*(?:kg|公斤)?$/i) ||
text.match(/^(\d+(?:\.\d+)?)\s*(?:kg|公斤)$/i);
if (weightMatch) {
const weight = Number(weightMatch[1]);
if (weight > 20 && weight < 300) {
saveWeightLog(userId, weight, getTodayDateString(), userGistId, githubPat, props);
if (typeof recordSystemLog === 'function') {
recordSystemLog('體重紀錄', userId, '體重 ' + weight + 'kg', weight + 'kg', '已記錄體重', ctx.platform);
}
sendPlatformTextWithActions(ctx, isEn
? '⚖️ Weight logged: ' + weight + ' kg. Keep it up! 🐼'
: '⚖️ 已記錄體重：' + weight + ' 公斤，繼續加油！🐼', props);
return true;
}
}
if (text === '體重' || lower === 'weight') {
const history = (typeof getUserWeightHistory === 'function')
? getUserWeightHistory(userId, 7, props, userGistId): [];
if (!history || history.length === 0) {
sendPlatformTextWithActions(ctx, isEn
? '⚖️ No weight records yet. Send e.g. "體重 65" to log your weight.'
: '⚖️ 還沒有體重紀錄，輸入「體重 65」就可以記錄囉！', props);
} else {
const lines = history.slice(0, 7).map(function (w) {
return '· ' + (w.date || '') + '：' + w.weight + ' 公斤';
});
sendPlatformTextWithActions(ctx, (isEn? '⚖️ Recent weight records:\n': '⚖️ 最近體重紀錄：\n') + lines.join('\n'), props);
}
return true;
}

return false;
}

/**
* 處理一則已正規化的訊息（文字 / 照片 / 語音）。
*/
function handlePlatformMessage(ctx, props, geminiApiKey, githubPat) {
const userId = ctx.userId;
const platformLabel = ctx.platform === 'messenger' ? 'Messenger'
  : ctx.platform === 'telegram' ? 'Telegram' : 'WhatsApp';

// 🔗 自動取得或建立該用戶專屬 Gist（與 LINE 相同機制，key 以 FB:/WA: 前綴區分）
let userGistId = '';
if (githubPat) {
try {
userGistId = getOrCreateUserGist(userId, githubPat, props);
} catch (gistErr) {
console.warn('⚠️ [' + platformLabel + '] 取得使用者 Gist 失敗:', gistErr);
}
}

const userLang = getUserLanguage(userId, props, userGistId, githubPat);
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
sendPlatformText(ctx, isEn
? "🎙️ Sorry, Panda Coach couldn't hear that clearly. Please try speaking again or send text directly! 🐼"
: '🎙️ 抱歉，熊貓教練沒有聽清楚您的語音內容～請再說一次，或直接輸入文字記錄喔！🐼✨', props);
return;
}
userText = String(transcribed).trim();
if (typeof recordSystemLog === 'function') {
recordSystemLog('語音辨識', userId, '語音轉錄：「' + userText + '」', '', '語音轉錄成功，自動執行對應功能', platformLabel);
}
} catch (audioErr) {
console.error('🚨 [' + platformLabel + '] 語音辨識失敗:', audioErr);
sendPlatformText(ctx, isEn
? '🎙️ Sorry, voice recognition failed. Please try again or send text directly!'
: '🎙️ 抱歉，語音辨識失敗了，請再試一次或直接輸入文字喔！', props);
return;
}
}

// 📸 照片：Gemini 辨識 -> 存檔 -> 純文字確認
if (ctx.imageBase64) {
try {
const analysis = analyzeMealWithGemini(ctx.imageBase64, geminiApiKey, userId, props, userGistId, githubPat, 15000);
const goals = getUserGoals(userId, props, userGistId);
if (goals.fasting_enabled && typeof isOutsideEatingWindow === 'function' &&
isOutsideEatingWindow(new Date(), goals.fasting_start, goals.fasting_end)) {
const notice = isEn
? '\n\n⏰ Notice: You\'re outside your eating window (' + goals.fasting_start + '~' + goals.fasting_end + '). This meal broke your fast!'
: '\n\n⏰ 提醒：目前為斷食時段（設定窗口 ' + goals.fasting_start + ' ~ ' + goals.fasting_end + '），此餐已打破斷食喔！';
analysis.panda_comment = (analysis.panda_comment || '') + notice;
}
const meal = platformBuildMeal_(analysis, timestampMs, dateStr, timeStr, isEn);
if (ctx.imageCaption) meal.comment = (meal.comment || '') + '（' + ctx.imageCaption + '）';
saveMealLog(userId, meal, userGistId, githubPat, props);
try {
const cache = CacheService.getScriptCache();
cache.put('LAST_CARD_MEAL_' + userId, String(meal.id || meal.timestamp), 900);
} catch (cErr) {}
const todayLogs = getTodayLogs(userId, dateStr, props, userGistId);
if (typeof recordSystemLog === 'function') {
recordSystemLog('照片辨識', userId, '傳送照片', '[' + (analysis.model_used || 'Gemini') + '] ' + analysis.dish_name + ' (' + analysis.calories + '卡 / ' + analysis.protein + 'g蛋)', '回傳文字確認卡片：' + analysis.calories + ' kcal', platformLabel);
}
sendPlatformTextWithActions(ctx, platformFormatMealConfirm_(meal, todayLogs, goals, isEn), props);
} catch (imgErr) {
console.error('🚨 [' + platformLabel + '] 照片辨識失敗:', imgErr);
sendPlatformText(ctx, isEn
? '⚠️ Sorry, I could not analyze that photo. Please try again!'
: '⚠️ 抱歉，照片辨識失敗了，請再傳一次看看！', props);
}
return;
}

if (!userText) return;

// 📅 歷史日期補記前綴（與 LINE 相同寫法：補記 昨天 / 補記 9/7 / 補記 2026-09-07）
let targetMealDate = dateStr;
let cleanFoodInput = userText;
const yesterdayStr = Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
const dayBeforeYesterdayStr = Utilities.formatDate(new Date(Date.now() - 86400000 * 2), 'Asia/Taipei', 'yyyy-MM-dd');
if (/^(?:補記|補錄|記錄|新增)?\s*昨天\s+/i.test(userText)) {
targetMealDate = yesterdayStr;
cleanFoodInput = userText.replace(/^(?:補記|補錄|記錄|新增)?\s*昨天\s+/i, '').trim();
} else if (/^(?:補記|補錄|記錄|新增)?\s*前天\s+/i.test(userText)) {
targetMealDate = dayBeforeYesterdayStr;
cleanFoodInput = userText.replace(/^(?:補記|補錄|記錄|新增)?\s*前天\s+/i, '').trim();
} else {
const fullDateMatch = userText.match(/^(?:補記|補錄|記錄|新增)?\s*(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?\s+(.+)$/i);
const shortDateMatch = userText.match(/^(?:補記|補錄|記錄|新增)?\s*(\d{1,2})[-/.月](\d{1,2})日?\s+(.+)$/i);
if (fullDateMatch) {
targetMealDate = fullDateMatch[1] + '-' + String(fullDateMatch[2]).padStart(2, '0') + '-' + String(fullDateMatch[3]).padStart(2, '0');
cleanFoodInput = fullDateMatch[4].trim();
} else if (shortDateMatch) {
targetMealDate = new Date().getFullYear() + '-' + String(shortDateMatch[1]).padStart(2, '0') + '-' + String(shortDateMatch[2]).padStart(2, '0');
cleanFoodInput = shortDateMatch[3].trim();
}
}

// 💬 指令先行（今日 / 建議吃什麼 / 喝水 / 體重 / 說明 / 我的id / 語言）
// 指令分派以前不在任何 try/catch 裡：getTodayLogs / getUserGoals 拋出例外時，
// 整則訊息會直接掉進外層 catch，備援回覆又可能跟著失敗而完全靜默。
// 現在指令層自己接住例外，立即回一則簡短錯誤訊息給使用者。
try {
if (handlePlatformTextCommand(ctx, cleanFoodInput, props, userGistId, githubPat, geminiApiKey, userLang, isEn)) {
return;
}
} catch (cmdErr) {
console.error('🚨 [' + platformLabel + '] 指令處理失敗:', cmdErr);
sendPlatformText(ctx, isEn
? '⚠️ Sorry, something went wrong while processing that command. Please try again!'
: '⚠️ 抱歉，處理這個指令時發生問題，請再試一次！', props);
return;
}

// 🍽️ 其餘文字：Gemini 判斷是否為食物，是就記錄，否就回覆對話
try {
const analysis = parseTextWithGemini(cleanFoodInput || userText, geminiApiKey, userId, props, userGistId, githubPat, 15000);
if (analysis.is_food === false) {
const defaultReply = isEn
? "Hello! I am your AI Panda Nutrition Coach 🐼. Send me a meal photo or type a food name anytime, and I'll calculate calories and nutrients for you!"
: '哈囉！我是您的 AI 熊貓飲食教練 🐼，隨時傳送餐點照片或輸入食物名稱，我來幫您計算熱量與記錄！';
let finalReply = analysis.reply || defaultReply;
if (isEn && /[\u4e00-\u9fa5]/.test(finalReply)) finalReply = defaultReply;
if (typeof recordSystemLog === 'function') {
recordSystemLog('日常對話', userId, userText, '非食物訊息', '回傳文字：' + finalReply.slice(0, 120), platformLabel);
}
sendPlatformTextWithActions(ctx, finalReply, props);
return;
}

const goals = getUserGoals(userId, props, userGistId);
if (goals.fasting_enabled && typeof isOutsideEatingWindow === 'function' &&
isOutsideEatingWindow(new Date(), goals.fasting_start, goals.fasting_end)) {
const notice = isEn
? '\n\n⏰ Notice: You\'re outside your eating window (' + goals.fasting_start + '~' + goals.fasting_end + '). This meal broke your fast!'
: '\n\n⏰ 提醒：目前為斷食時段（設定窗口 ' + goals.fasting_start + ' ~ ' + goals.fasting_end + '），此餐已打破斷食喔！';
analysis.panda_comment = (analysis.panda_comment || '') + notice;
}
const mealTime = (targetMealDate === dateStr)? timeStr: '12:00';
const meal = platformBuildMeal_(analysis, timestampMs, targetMealDate, mealTime, isEn);
try {
const cache = CacheService.getScriptCache();
cache.put('LAST_CARD_MEAL_' + userId, String(meal.id || meal.timestamp), 900);
} catch (cErr) {}
saveMealLog(userId, meal, userGistId, githubPat, props);
const todayLogs = getTodayLogs(userId, targetMealDate, props, userGistId);
if (typeof recordSystemLog === 'function') {
recordSystemLog('文字辨識', userId, userText, '[' + (analysis.model_used || 'Gemini') + '] ' + analysis.dish_name + ' (' + analysis.calories + '卡 / ' + analysis.protein + 'g蛋)', '回傳文字確認：' + analysis.calories + ' kcal', platformLabel);
}
sendPlatformTextWithActions(ctx, platformFormatMealConfirm_(meal, todayLogs, goals, isEn), props);
} catch (err) {
console.error('🚨 [' + platformLabel + '] 文字處理失敗:', err);
sendPlatformText(ctx, isEn
? '⚠️ Sorry, something went wrong while processing that. Please try again!'
: '⚠️ 抱歉，處理這則訊息時發生問題，請再試一次！', props);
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
function handlePlatformEvents(data, props, geminiApiKey, githubPat) {
if (!data ||!data.object) return false;
let events = [];
if (data.object === 'page') {
events = normalizeMessengerEvents(data, props);
} else if (data.object === 'whatsapp_business_account') {
events = normalizeWhatsAppEvents(data, props);
} else {
return false;
}
if (!props) props = PropertiesService.getScriptProperties();
events.forEach(function (ctx) {
try {
if (platformEventSeen_(ctx.platform, ctx.rawId)) {
console.warn('⚠️ [平台重試防護] 重複事件已略過：' + ctx.platform + ' / ' + ctx.rawId);
return;
}
// 沒有任何內容的事件（例如只有已讀回條）直接跳過
if (!ctx.text &&!ctx.imageBase64 &&!ctx.audioBase64) return;
handlePlatformMessage(ctx, props, geminiApiKey, githubPat);
// 只有處理完成（回覆已發送）才標記已處理；中途失敗不標記，
// Meta 重試時才能再跑一次，而不是被去重快取吞掉。
platformEventMarkSeen_(ctx.platform, ctx.rawId);
} catch (err) {
console.error('🚨 [平台事件處理失敗] ' + ctx.platform + ' / ' + ctx.userId + ':', err);
try {
const fb = sendPlatformText(ctx, '⚠️ 抱歉，處理這則訊息時發生問題，請再試一次！', props);
if (fb && fb.success) platformEventMarkSeen_(ctx.platform, ctx.rawId);
} catch (sendErr) {}
}
});
return true;
}
