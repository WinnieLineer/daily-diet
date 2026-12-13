/**
 * ========================================================
 * 10_TelegramMessaging.js - Telegram Bot API Webhook 與訊息收發
 * ========================================================
 *
 * 架構（與 09_PlatformMessaging.js 的 Messenger / WhatsApp 相同模式）：
 * Telegram Bot API webhook (POST JSON, 無 hub 驗證)
 * -> doPost(e) 路由 (isTelegramUpdate(data) 為真時)
 * -> handleTelegramEvents(data, props, geminiApiKey, githubPat)
 * -> 正規化為共通事件 { platform: 'telegram', userId: 'TG:<chat_id>', ... }
 * -> 共用 09 的 handlePlatformMessage()：文字 / 照片 / 語音記錄流程
 *    （parseTextWithGemini / analyzeMealWithGemini /
 *    transcribeAudioWithGemini / saveMealLog / getTodayLogs）
 * -> 回覆經 sendPlatformText / sendPlatformTextWithActions，
 *    Telegram 分支走本檔的 sendTelegramText（InlineKeyboardMarkup）。
 *
 * 使用者身分（避免與 LINE U... / FB: / WA: 撞號）：
 * Telegram：TG:<chat_id>（個人對話的 chat_id 即用戶 id）
 * 此前綴 ID 直接當作 getTodayLogs / saveMealLog / getUserGoals 等
 * 函式的 userId 使用，因此各平台的飲食紀錄彼此獨立，也與 LINE 紀錄獨立。
 * 若同一人想在多個平台看到同一份紀錄，需要另外做帳號綁定（v1 不做）。
 *
 * 需要在 GAS「指令碼屬性」(Script Properties) 設定的值：
 * TELEGRAM_BOT_TOKEN  由 @BotFather 取得的 Bot Token（絕對不要寫進程式碼）
 * 沿用既有屬性：GEMINI_API_KEY、GITHUB_PAT。
 * ⚠️ 絕對不要把真正的 token 寫進程式碼或文件裡。
 *
 * Webhook 註冊（token 拿到後執行一次即可）：
 * https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook
 *   ?url=https://script.google.com/macros/s/AKfycbxmQC8f0NxOKRAIuLTSTVC-Vinf9lmU0cnb1akR5oKUEYD-3h7XjFV8Zm_LPkv_kdQo/exec
 * Telegram 不像 Meta 有 hub.verify_token 驗證流程，setWebhook 成功後
 * Telegram 就會把更新 POST 到上述 /exec 網址；doPost 只接受
 * 長得像 Telegram 更新的物件（有 update_id 且含 message /
 * edited_message / callback_query 並帶 chat id），其他 POST 不會
 * 走進 Telegram 路由。
 *
 * 已知限制：
 * - Telegram 單則訊息上限 4096 字，過長時自動切段；inline keyboard
 *   只掛在最後一段。
 * - Inline 按鈕的 callback_data 上限 64 bytes；主選單的 payload
 *   （今日 / 建議吃什麼 / 喝水 500 / 體重）都在上限內。
 * - GAS 的 doPost(e) 拿不到 HTTP 標頭，因此 Telegram 的
 *   secret_token（X-Telegram-Bot-Api-Secret-Token）無法在 GAS 內
 *   直接驗證；安全依靠的是：Bot Token 只有維護者知道、webhook URL
 *   只有設定過 setWebhook 的 Bot 會呼叫、以及更新物件的結構檢查
 *   （isTelegramUpdate）。與 Meta 平台在 GAS 內的限制相同。
 * - edited_message 會被偵測到，但為避免同一則訊息改寫文字後重複
 *   記帳，沿用原訊息的去重 key，10 分鐘內同一 message_id 只處理一次。
 * - 群組對話也會收到訊息，userId 為 TG:<群組 chat_id>，紀錄歸屬該群組。
 *
 * 部署方式：把本檔與其他 gas/*.js 一起用 clasp push 上傳即可，
 * GAS 所有.js 檔案共用全域範疇，不需要 import。
 * 注意：09_PlatformMessaging.js 的 sendPlatformText /
 * sendPlatformTextWithActions / platformHelpText_ / handlePlatformMessage
 * 內有 Telegram 分支（見該檔標註），本檔依賴它們。
 */

// ========================================================
// 1. Bot API 呼叫工具
// ========================================================

var TELEGRAM_API_BASE = 'https://api.telegram.org/bot';
var TELEGRAM_FILE_BASE = 'https://api.telegram.org/file/bot';

/**
 * 取得 Bot Token（未設定時回傳空字串，呼叫端自行記錄警告）。
 */
function getTelegramBotToken_(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  return props.getProperty('TELEGRAM_BOT_TOKEN') || '';
}

/**
 * 以 POST 呼叫 Telegram Bot API 的共用小工具（與 09 的 platformGraphPost_ 同模式：
 * 網路層例外不直接 throw，改回 {success:false}，且重試一次）。
 * @param {string} method 例如 'sendMessage'、'getFile'、'answerCallbackQuery'
 * @param {object} payload
 * @param {GoogleAppsScript.Properties.Properties} props
 * @returns {{success:boolean, code:number, body:string, result?:object, error?:string}}
 */
function telegramApiPost_(method, payload, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const token = getTelegramBotToken_(props);
  if (!token) {
    console.warn('⚠️ [Telegram] TELEGRAM_BOT_TOKEN 尚未設定，無法呼叫 Bot API');
    return { success: false, code: 0, body: '', error: 'TELEGRAM_BOT_TOKEN 未設定' };
  }
  const url = TELEGRAM_API_BASE + token + '/' + method;
  var lastErr = null;
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      const res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(payload || {}),
        muteHttpExceptions: true
      });
      const code = res.getResponseCode();
      const body = res.getContentText() || '';
      if (code < 200 || code >= 300) {
        console.warn('⚠️ [Telegram API 失敗] HTTP ' + code + ' ' + method + ': ' + body.slice(0, 300));
      }
      var parsed = null;
      try { parsed = JSON.parse(body); } catch (parseErr) {}
      return { success: code >= 200 && code < 300, code: code, body: body, result: parsed && parsed.result };
    } catch (err) {
      lastErr = err;
      console.warn('⚠️ [Telegram API 連線異常] 第 ' + (attempt + 1) + ' 次 ' + method + ':', err);
      if (attempt === 0) {
        try { Utilities.sleep(1000); } catch (sleepErr) {}
      }
    }
  }
  return { success: false, code: 0, body: '', error: String(lastErr) };
}

/**
 * 主選單 inline keyboard：沿用 09 的 platformMainActions_()，
 * callback_data 一律是可直接執行的指令文字（例如「今日」），
 * 由 callback_query 正規化路徑轉回指令，不新增指令格式。
 * 每列 2 個按鈕；callback_data 上限 64 bytes，主選單項目皆在上限內。
 */
function telegramInlineKeyboard_(actionsOpt) {
  var actions = (actionsOpt && actionsOpt.length > 0) ? actionsOpt : (typeof platformMainActions_ === 'function')
    ? platformMainActions_()
    : [
      { id: '今日', title: '今日', payload: '今日' },
      { id: '建議吃什麼', title: '建議吃什麼', payload: '建議吃什麼' },
      { id: '喝水 500', title: '喝水 500', payload: '喝水 500' },
      { id: '體重', title: '體重', payload: '體重' }
    ];
  var rows = [];
  for (var i = 0; i < actions.length; i += 2) {
    var row = [];
    for (var j = i; j < Math.min(i + 2, actions.length); j++) {
      // callback_data 上限 64 bytes；中文每字 3 bytes，主選單最長的
      // 「建議吃什麼」為 15 bytes，安全範圍內。
      if (actions[j].url) {
        row.push({ text: String(actions[j].title || '').slice(0, 30), url: String(actions[j].url) });
      } else {
        row.push({
          text: String(actions[j].title || '').slice(0, 30),
          callback_data: String(actions[j].payload || actions[j].title || '').slice(0, 60)
        });
      }
    }
    rows.push(row);
  }
  return { inline_keyboard: rows };
}

/**
 * 傳純文字給 Telegram 用戶（chat_id 不含 TG: 前綴）。
 * 單則上限 4096 字，過長時自動切段；inline keyboard 只掛在最後一段。
 * @param {string|number} chatId
 * @param {string} text 要傳的文字
 * @param {GoogleAppsScript.Properties.Properties} props
 * @param {boolean} [withKeyboard] 是否掛主選單 inline keyboard
 */
function sendTelegramText(chatId, text, props, withKeyboard) {
  if (!chatId || !text) return { success: false, error: '缺少 chatId 或文字' };
  if (!props) props = PropertiesService.getScriptProperties();
  if (!getTelegramBotToken_(props)) {
    console.warn('⚠️ [Telegram] TELEGRAM_BOT_TOKEN 尚未設定，無法傳送');
    return { success: false, error: 'TELEGRAM_BOT_TOKEN 未設定' };
  }
  var last = { success: false };
  // 沿用 09 的切段工具（Messenger 1800 / WhatsApp 4000，Telegram 用 4000）。
  var chunks = (typeof platformSplitText_ === 'function')
    ? platformSplitText_(text, 4000)
    : [String(text)];
  for (var i = 0; i < chunks.length; i++) {
    var payload = { chat_id: chatId, text: chunks[i] };
    if (withKeyboard && i === chunks.length - 1) {
      payload.reply_markup = telegramInlineKeyboard_(Array.isArray(withKeyboard) ? withKeyboard : null);
    }
    last = telegramApiPost_('sendMessage', payload, props);
    if (!last.success) break;
  }
  return last;
}

/**
 * 傳一則帶 copy_text 按鈕的訊息（Telegram Bot API copy_text，
 * 一鍵複製到剪貼簿）。用於綁定碼：按鈕複製完整指令「綁定 <碼>」，
 * 訊息本文也只有指令本身，長按亦可複製。失敗時呼叫端退回純文字。
 */
function sendTelegramCopyText_(chatId, text, buttonLabel, props) {
  if (!chatId || !text) return { success: false, error: '缺少 chatId 或文字' };
  if (!props) props = PropertiesService.getScriptProperties();
  return telegramApiPost_('sendMessage', {
    chat_id: chatId,
    text: String(text),
    reply_markup: {
      inline_keyboard: [[
        { text: String(buttonLabel || '📋 複製').slice(0, 30), copy_text: { text: String(text).slice(0, 256) } }
      ]]
    }
  }, props);
}

/**
 * 回應 callback_query，消除用戶端按鈕上的等待轉圈。
 * 應在收到 callback_query 後盡快呼叫（處理訊息前先回應一次即可）。
 */
function answerTelegramCallbackQuery_(callbackQueryId, props, text) {
  if (!callbackQueryId) return { success: false, error: '缺少 callbackQueryId' };
  var payload = { callback_query_id: String(callbackQueryId) };
  if (text) payload.text = String(text).slice(0, 200);
  return telegramApiPost_('answerCallbackQuery', payload, props);
}

// ========================================================
// 2. 媒體下載（照片 / 語音）
// ========================================================

/**
 * 以下載 Telegram 檔案：先用 getFile 換 file_path，
 * 再從 https://api.telegram.org/file/bot<token>/<file_path> 抓檔，回傳 base64。
 * @param {string} fileId Telegram 的 file_id（照片 / 語音 / 音訊 / 貼圖）
 * @param {GoogleAppsScript.Properties.Properties} props
 * @param {string} [mimeHint] 推斷的 MIME 類型（getFile 不回傳 mime）
 */
function downloadTelegramFile_(fileId, props, mimeHint) {
  if (!fileId) return null;
  if (!props) props = PropertiesService.getScriptProperties();
  const token = getTelegramBotToken_(props);
  if (!token) {
    console.warn('⚠️ [Telegram] TELEGRAM_BOT_TOKEN 尚未設定，無法下載媒體');
    return null;
  }
  try {
    const fileRes = telegramApiPost_('getFile', { file_id: String(fileId) }, props);
    if (!fileRes || !fileRes.success || !fileRes.result || !fileRes.result.file_path) {
      console.warn('⚠️ [Telegram] getFile 失敗：' + String(fileId).slice(0, 20));
      return null;
    }
    const filePath = fileRes.result.file_path;
    const url = TELEGRAM_FILE_BASE + token + '/' + filePath;
    const dlRes = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (dlRes.getResponseCode() !== 200) {
      console.warn('⚠️ [Telegram] 下載媒體檔失敗 HTTP ' + dlRes.getResponseCode());
      return null;
    }
    const blob = dlRes.getBlob();
    var mime = mimeHint || blob.getContentType() || 'image/jpeg';
    // 依副檔名補推斷（getFile 不回傳 mime，file 下載的 content-type 未必準確）
    if (!mimeHint) {
      if (/\.ogg$/i.test(filePath)) mime = 'audio/ogg';
      else if (/\.mp3$/i.test(filePath)) mime = 'audio/mpeg';
      else if (/\.m4a$/i.test(filePath)) mime = 'audio/mp4';
      else if (/\.webp$/i.test(filePath)) mime = 'image/webp';
      else if (/\.png$/i.test(filePath)) mime = 'image/png';
      else if (/\.jpe?g$/i.test(filePath)) mime = 'image/jpeg';
    }
    return { base64: Utilities.base64Encode(blob.getBytes()), mimeType: mime };
  } catch (err) {
    console.warn('⚠️ [Telegram] 下載媒體異常:', err);
    return null;
  }
}

// ========================================================
// 3. 正規化：把 Telegram 更新轉成共通事件形狀
// ========================================================

/**
 * 判斷是否為 Telegram 更新物件。
 * Telegram 送來的 JSON 一定有 update_id，且含 message / edited_message /
 * callback_query 其中之一並帶 chat id；不符合者一律不走 Telegram 路由。
 * （Telegram 不像 Meta 有 hub 驗證，結構檢查就是路由的把關。）
 */
function isTelegramUpdate(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.update_id === undefined || data.update_id === null) return false;
  if (data.message && data.message.chat && data.message.chat.id !== undefined) return true;
  if (data.edited_message && data.edited_message.chat && data.edited_message.chat.id !== undefined) return true;
  if (data.callback_query && data.callback_query.message &&
      data.callback_query.message.chat && data.callback_query.message.chat.id !== undefined) return true;
  return false;
}

/**
 * 把 Telegram 的 /start 等斜線指令轉成平台通用指令文字。
 * '/start'、'/help' -> '說明'；'/today' -> '今日'；
 * 其他斜線指令去斜線後沿用（例如 '/體重' -> '體重'，'/start@Bot名' 去掉 @ 後綴）。
 */
function telegramNormalizeCommandText_(rawText) {
  var text = String(rawText || '').trim();
  if (!text || text.charAt(0) !== '/') return text;
  var cmd = text.slice(1).split(/\s+/)[0].split('@')[0].toLowerCase();
  if (cmd === 'start' || cmd === 'help') return '說明';
  if (cmd === 'today') return '今日';
  // 其餘斜線指令：去掉斜線與 @Bot 後綴，保留後面的參數（例如 '/喝水 500'）
  var rest = text.slice(1).split('@')[0].trim();
  return rest;
}

/**
 * 共通事件形狀（與 09 的 normalizeMessengerEvents / normalizeWhatsAppEvents 一致）：
 * {
 * platform: 'telegram',
 * userId: 'TG:<chat_id>',
 * rawId: string, // chat_id + message_id（訊息）或 callback_query id（按鈕），用於去重
 * text: string,
 * imageBase64: string|null,
 * audioBase64: string|null,
 * audioContentType: string,
 * imageCaption: string,
 * timestampMs: number,
 * callbackQueryId: string|null // 有按鈕點按時才有，需 answerCallbackQuery
 * }
 */
function normalizeTelegramEvents(data, props) {
  const out = [];
  if (!data || typeof data.update_id === 'undefined') return out;
  const updateId = String(data.update_id);

  // ---- 按鈕點按：callback_query.data 就是指令文字（例如「今日」）----
  if (data.callback_query) {
    const cq = data.callback_query;
    const chat = (cq.message && cq.message.chat) || {};
    if (chat.id === undefined) return out;
    out.push({
      platform: 'telegram',
      userId: 'TG:' + String(chat.id),
      rawId: 'cq_' + String(cq.id || ''),
      text: String(cq.data || '').trim(),
      imageBase64: null,
      audioBase64: null,
      audioContentType: 'audio/ogg',
      imageCaption: '',
      timestampMs: (Number(cq.message && cq.message.date) || Math.floor(Date.now() / 1000)) * 1000,
      callbackQueryId: String(cq.id || '')
    });
    return out;
  }

  // ---- 一般訊息 / 編輯後訊息 ----
  var msg = data.message || data.edited_message;
  if (!msg || !msg.chat || msg.chat.id === undefined) return out;
  // Bot 自己的訊息、頻道貼文不處理（channel_post 沒有 from，userId 會是頻道 id）
  if (msg.from && msg.from.is_bot) return out;

  const ctx = {
    platform: 'telegram',
    userId: 'TG:' + String(msg.chat.id),
    // rawId 刻意不含 update_id，只用 chat_id + message_id：
    // edited_message 是新 update（新 update_id）但同一 message_id，
    // 這樣改寫文字後會被去重擋下，不會重複記帳。
    rawId: 'msg_' + String(msg.chat.id) + '_' + String(msg.message_id || ''),
    text: '',
    imageBase64: null,
    audioBase64: null,
    audioContentType: 'audio/ogg',
    imageCaption: '',
    timestampMs: (Number(msg.date) || Math.floor(Date.now() / 1000)) * 1000,
    callbackQueryId: null
  };

  // 記錄對方顯示名稱（有的話），方便 Web 端顯示
  if (msg.from && (msg.from.first_name || msg.from.username)) {
    try {
      if (props) {
        const displayName = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') ||
          msg.from.username || '';
        if (displayName) props.setProperty('USER_NAME_TG:' + String(msg.chat.id), String(displayName).slice(0, 100));
      }
    } catch (e) {}
  }

  if (msg.text) {
    ctx.text = telegramNormalizeCommandText_(msg.text);
  } else if (msg.caption) {
    ctx.imageCaption = String(msg.caption || '').trim();
    ctx.text = telegramNormalizeCommandText_(msg.caption);
  }

  // 照片：photo 陣列由小到大排列，取最後一個（最大尺寸）
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    const dl = downloadTelegramFile_(largest.file_id, props, 'image/jpeg');
    if (dl) ctx.imageBase64 = dl.base64;
  } else if (msg.sticker) {
    // 貼圖當作圖片處理（Telegram 貼圖為 webp）
    const dl = downloadTelegramFile_(msg.sticker.file_id, props, 'image/webp');
    if (dl) ctx.imageBase64 = dl.base64;
  }

  // 語音 / 音訊：voice 為 OGG Opus，audio 依 mime_type 而定
  if (msg.voice) {
    const dl = downloadTelegramFile_(msg.voice.file_id, props, msg.voice.mime_type || 'audio/ogg');
    if (dl) {
      ctx.audioBase64 = dl.base64;
      ctx.audioContentType = dl.mimeType || 'audio/ogg';
    }
  } else if (msg.audio) {
    const dl = downloadTelegramFile_(msg.audio.file_id, props, msg.audio.mime_type || 'audio/mpeg');
    if (dl) {
      ctx.audioBase64 = dl.base64;
      ctx.audioContentType = dl.mimeType || 'audio/mpeg';
    }
  }

  out.push(ctx);
  return out;
}

// ========================================================
// 4. 入口：由 doPost(e) 在 LINE 區段之前呼叫
// ========================================================

/**
 * 處理一整包 Telegram 更新。
 * 非 Telegram 更新一律回傳 false，讓 doPost 繼續走 LINE / Web API 流程。
 * @returns {boolean} true 表示這是 Telegram 更新且已處理（doPost 應直接回 {status:'ok'}）
 */
function handleTelegramEvents(data, props, geminiApiKey, githubPat) {
  if (!isTelegramUpdate(data)) return false;
  if (!props) props = PropertiesService.getScriptProperties();
  const events = normalizeTelegramEvents(data, props);
  events.forEach(function (ctx) {
    try {
      // 按鈕點按先回應，消除用戶端等待轉圈（後續處理可能耗時數秒）
      if (ctx.callbackQueryId) {
        try { answerTelegramCallbackQuery_(ctx.callbackQueryId, props); } catch (ansErr) {}
      }
      // 去重：Telegram 重試同一 update 時，10 分鐘內同一事件只處理一次
      // （沿用 09 的 platformEventSeen_ / platformEventMarkSeen_，platform='telegram'）。
      // edited_message 沿用原訊息的 message_id 去重：同一則訊息改寫文字後
      // 不會重複記帳（rawId 內含 message_id，見 normalizeTelegramEvents）。
      if (typeof platformEventSeen_ === 'function' && platformEventSeen_(ctx.platform, ctx.rawId)) {
        console.warn('⚠️ [Telegram 重試防護] 重複事件已略過：' + ctx.rawId);
        return;
      }
      // 沒有任何內容的事件直接跳過
      if (!ctx.text && !ctx.imageBase64 && !ctx.audioBase64) return;
      // 共用 09 的核心處理（文字指令 / 食物辨識 / 照片 / 語音轉文字）
      // handlePlatformMessage 回傳是否真的把回覆送達；只有送達才標記已處理，
      // 傳送失敗時不標記，Telegram 重試時才能再跑一次（09 handlePlatformEvents 同款）。
      var handled = handlePlatformMessage(ctx, props, geminiApiKey, githubPat);
      if (handled && typeof platformEventMarkSeen_ === 'function') platformEventMarkSeen_(ctx.platform, ctx.rawId);
    } catch (err) {
      console.error('🚨 [Telegram 事件處理失敗] ' + ctx.userId + ':', err);
      try {
        const fb = sendPlatformText(ctx, '⚠️ 抱歉，處理這則訊息時發生問題，請再試一次！', props);
        if (fb && fb.success && typeof platformEventMarkSeen_ === 'function') {
          platformEventMarkSeen_(ctx.platform, ctx.rawId);
        }
      } catch (sendErr) {}
    }
  });
  return true;
}
