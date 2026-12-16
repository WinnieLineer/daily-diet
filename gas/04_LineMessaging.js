/**
 * ========================================================
 * 04_LineMessaging.js - LINE 訊息發送、快速回復氣泡 (Quick Reply) 與媒體下載
 * ========================================================
 */

/**
 * 自 LINE 官方伺服器下載使用者上傳之圖片二進位 Blob
 * @param {string} messageId LINE 訊息 ID
 * @param {string} accessToken LINE Channel Access Token
 * @returns {Blob}
 */
function getLineImageBlob(messageId, accessToken) {
  const url = `https://api-data.line.me/v2/bot/message/${messageId}/content`;
  const res = UrlFetchApp.fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw new Error(`下載 LINE 照片失敗 (${res.getResponseCode()})`);
  }
  return res.getBlob();
}

/**
 * 📸 上傳餐點照片迷你雲端縮圖 (保存 24 小時)
 * 使用 Litterbox 臨時雲端託管 API (24h 自動過期清理，免除伺服器儲存負擔)
 * @param {Blob} imageBlob 照片 Blob 物件
 * @returns {string|null} 公開 HTTPS 圖片 URL
 */
function uploadTempMealPhoto(imageBlob, props) {
  if (!imageBlob) return null;
  if (!props) props = PropertiesService.getScriptProperties();
  // 🛡️ 隱私防護：預設嚴格禁止將用戶照片外傳至第三方公用匿名圖床 (符合個資法規，保障用戶隱私)
  if (props.getProperty('ENABLE_PUBLIC_IMAGE_HOSTING') !== 'true') {
    return null;
  }
  try {
    const payload = {
      reqtype: 'fileupload',
      time: '24h',
      fileToUpload: imageBlob
    };
    const res = UrlFetchApp.fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
      method: 'post',
      payload: payload,
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      const url = res.getContentText().trim();
      if (url && url.startsWith('http')) {
        console.log(`📸 [雲端縮圖同步成功 (24hr)]: ${url}`);
        return url;
      }
    }
    console.warn(`⚠️ [雲端縮圖上傳失敗 (${res.getResponseCode()})]:`, res.getContentText().slice(0, 100));
  } catch (err) {
    console.warn("⚠️ [雲端縮圖上傳異常]:", err);
  }
  return null;
}

/**
  * 下載 LINE 語音訊息內容
  * @param {string} messageId LINE 訊息 ID
  * @param {string} accessToken LINE Channel Access Token
  * @returns {Blob}
  */
function getLineAudioBlob(messageId, accessToken) {
  const url = `https://api-data.line.me/v2/bot/message/${messageId}/content`;
  const res = UrlFetchApp.fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw new Error(`下載 LINE 語音失敗 (${res.getResponseCode()})`);
  }
  return res.getBlob();
}

/**
 * 啟動 LINE 官方「正在輸入中...」Loading 動畫
 * @param {string} userId LINE 使用者 ID
 * @param {string} accessToken LINE Channel Access Token
 * @param {number} [loadingSeconds=20] 動畫秒數 (5~60秒)
 */
function sendLineLoadingAnimation(userId, accessToken, loadingSeconds) {
  if (!userId || !accessToken || !userId.startsWith('U')) return;
  try {
    const seconds = Math.min(60, Math.max(5, Math.round((loadingSeconds || 20) / 5) * 5));
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/chat/loading/start", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        chatId: userId,
        loadingSeconds: seconds
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code !== 202 && code !== 200) {
      console.warn(`[Loading Animation] Status: ${code}, Body: ${res.getContentText()}`);
    } else {
      console.log(`⚡ [Loading Animation] 已成功為用戶 ${userId} 啟動 ${seconds}s 正在輸入中動畫`);
    }
  } catch (e) {
    console.warn("發送 Loading 動畫失敗:", e);
  }
}

/**
 * 為訊息物件掛載「餐點倍數調整」專屬快速回復氣泡
 * (0.5x, 1x, 1.5x, 2x, 自訂倍數, 飯減半, 總結, 常用, 喝水, 撤回)
 */
/**
 * 刪除後掛「復原刪除」快速回復（業界 snackbar undo，免二次確認）。
 * 回傳 quickReply 物件，Flex 與文字訊息都可掛。
 */
function undoDeleteQuickReply_(isEn) {
  return { items: [
    { type: "action", action: { type: "postback",
      label: isEn ? "↩️ Undo Delete" : "↩️ 復原刪除",
      data: JSON.stringify({ action: "undoDelete" }),
      displayText: isEn ? "↩️ Undo delete" : "↩️ 復原刪除" } },
    { type: "action", action: { type: "message",
      label: isEn ? "📊 Today" : "📊 今日總結",
      text: isEn ? "Today" : "今日" } },
    { type: "action", action: { type: "message",
      label: isEn ? "📋 Manage" : "📋 管理紀錄",
      text: isEn ? "Manage" : "管理紀錄" } }
  ]};
}

function attachMealMultiplierQuickReply(message, meal, userId, props) {
  if (!message) return message;
  try {
    const userLang = getUserLanguage(userId, props);
    const isEn = userLang === 'en';

    const baseCal = meal.baseCalories !== undefined ? meal.baseCalories : (Number(meal.calories) || 0);
    const basePro = meal.baseProtein !== undefined ? meal.baseProtein : (Number(meal.protein) || 0);
    const baseCarb = meal.baseCarbs !== undefined ? meal.baseCarbs : (Number(meal.carbs) || 0);
    const baseFat = meal.baseFat !== undefined ? meal.baseFat : (Number(meal.fat) || 0);
    const baseWat = meal.baseWater !== undefined ? meal.baseWater : (Number(meal.water) || 0);
    const rawDishName = (meal.baseDishName || meal.dish_name || (isEn ? 'Meal' : '餐點'));
    const cleanBaseName = rawDishName.replace(/^[0-9]+(?:\.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').slice(0, 25);
    const mealId = meal.id;
    const curM = Number(meal.multiplier) || 1;

    const multipliers = [
      { m: 0.5, labelZh: "x0.5 (半份)", labelEn: "x0.5 Half" },
      { m: 1.0, labelZh: "x1.0 (原份)", labelEn: "x1.0 Normal" },
      { m: 1.5, labelZh: "x1.5 (1.5倍)", labelEn: "x1.5 (1.5x)" },
      { m: 2.0, labelZh: "x2.0 (雙倍)", labelEn: "x2.0 Double" }
    ];

    const items = [];

    // 1. 四顆倍數氣泡 (0.5x, 1.0x, 1.5x, 2.0x)
    multipliers.forEach(opt => {
      const isCurrent = Math.abs(curM - opt.m) < 0.01;
      const displayLabel = (isEn ? opt.labelEn : opt.labelZh) + (isCurrent ? ' ✔' : '');
      items.push({
        type: "action",
        action: {
          type: "postback",
          label: displayLabel.slice(0, 20),
          data: JSON.stringify({
            action: "setMultiplier",
            id: mealId,
            m: opt.m,
            baseCal: baseCal,
            basePro: basePro,
            baseCarb: baseCarb,
            baseFat: baseFat,
            baseWat: baseWat,
            baseName: cleanBaseName
          }),
          displayText: isEn ? `Adjust portion to ${opt.m}x` : `調整份量為 ${opt.m} 倍`
        }
      });
    });

    // 2. 自訂倍數 (開鍵盤引導 "改 1.2倍")
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "✏️ Custom Portion" : "✏️ 自訂倍數",
        data: JSON.stringify({ action: "fillCustomMult", id: mealId, name: cleanBaseName }),
        inputOption: "openKeyboard",
        fillInText: isEn ? `1.2x ${cleanBaseName}` : `改 ${cleanBaseName} 1.2倍`
      }
    });

    // 3. 🍽️ 建議吃什麼 (快捷推薦下一餐)
    items.push({
      type: "action",
      action: {
        type: "message",
        label: isEn ? "🍽️ What to Eat" : "🍽️ 建議吃什麼",
        text: isEn ? "What should I eat" : "建議吃什麼"
      }
    });

    // 4. ⭐ 存為常用
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "⭐ Favorite" : "⭐ 存為常用",
        data: JSON.stringify({
          action: "saveFavorite",
          name: cleanBaseName.slice(0, 80),
          cal: Number(meal.calories) || 0,
          pro: Number(meal.protein) || 0,
          wat: Number(meal.water) || 0
        }),
        displayText: isEn ? `⭐ Favorite: ${cleanBaseName}` : `⭐ 存為常用：${cleanBaseName}`
      }
    });

    // 5. 📊 查看今日總結
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "📊 Daily Summary" : "📊 今日總結",
        data: JSON.stringify({ action: "save", id: mealId }),
        displayText: isEn ? "📊 Daily Summary" : "📊 查看今日總結"
      }
    });

    // 6. 💧 補水 500
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "💧 +500ml Water" : "💧 喝水 500",
        data: JSON.stringify({ action: "quickWater", amount: 500 }),
        displayText: isEn ? "💧 Drink 500ml water" : "💧 喝水 500ml"
      }
    });

    // 6.5 🔁 再記一次（同份量同營養，remembered portion）
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "🔁 Log Again" : "🔁 再記一次",
        data: JSON.stringify({ action: "repeatMeal", id: mealId }),
        displayText: isEn ? "🔁 Log again" : "🔁 再記一次"
      }
    });

    // 7. 🗑️ 撤回這筆紀錄
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "🗑️ Cancel Log" : "🗑️ 撤回紀錄",
        data: JSON.stringify({ action: "cancel", id: mealId, name: cleanBaseName.slice(0, 80) }),
        displayText: isEn ? ("🗑️ Cancel: " + cleanBaseName) : ("🗑️ 撤回【" + cleanBaseName + "】")
      }
    });

    message.quickReply = { items: items.slice(0, 13) };
  } catch (err) {
    console.error("attachMealMultiplierQuickReply error:", err);
  }
  return message;
}

/**
 * 為一般訊息掛載常用快速回復氣泡
 * (常用、建議吃什麼、前3顆常用餐點、補水500、今日總結、查日期、使用手冊)
 */
function attachQuickReply(message, userId, props) {
  if (!userId || !props) return message;
  // 若已有專屬快速回復氣泡，保留不覆蓋
  if (message.quickReply && message.quickReply.items && message.quickReply.items.length > 0) {
    return message;
  }
  try {
    const userLang = getUserLanguage(userId, props);
    const isEn = userLang === 'en';
    const favorites = getUserFavorites(userId, props);
    const items = [];

    // 🌟 1. ⭐ 常用餐點
    items.push({
      type: "action",
      action: {
        type: "message",
        label: isEn ? "⭐ Favorites" : "⭐ 常用餐點",
        text: isEn ? "Favorites" : "常用"
      }
    });

    // 🍽️ 2. 建議吃什麼 (常駐快捷鍵)
    items.push({
      type: "action",
      action: {
        type: "message",
        label: isEn ? "🍽️ What to Eat" : "🍽️ 建議吃什麼",
        text: isEn ? "What should I eat" : "建議吃什麼"
      }
    });

    // 🌟 3. 前 2~3 顆自訂常用膠囊
    if (favorites && favorites.length > 0) {
      favorites.slice(0, 3).forEach(fav => {
        items.push({
          type: "action",
          action: {
            type: "postback",
            label: `⭐ ${(fav.dish_name || (isEn ? 'Fav' : '常用')).slice(0, 8)}`,
            data: JSON.stringify({
              action: 'quickLogFavorite',
              name: encodeURIComponent(fav.dish_name),
              cal: fav.calories,
              pro: fav.protein,
              wat: fav.water || 0
            }),
            displayText: isEn ? `⚡ Quick Log: ${fav.dish_name}` : `⚡ 快捷記錄：${fav.dish_name}`
          }
        });
      });
    }

    // 💧 3. 補水打卡
    items.push({
      type: "action",
      action: {
        type: "postback",
        label: isEn ? "💧 +500ml Water" : "💧 補水 500",
        data: JSON.stringify({ action: 'quickWater', amount: 500 }),
        displayText: isEn ? "💧 Drink 500ml water" : "💧 喝水 500ml"
      }
    });

    // 📊 4. 今日總結
    items.push({
      type: "action",
      action: {
        type: "message",
        label: isEn ? "📊 Daily Summary" : "📊 今日總結",
        text: isEn ? "Daily Summary" : "今日"
      }
    });

    // 📅 5. 查歷史日期
    items.push({
      type: "action",
      action: {
        type: "datetimepicker",
        label: isEn ? "📅 Pick Date" : "📅 查日期",
        data: JSON.stringify({ action: 'pickDate' }),
        mode: "date",
        initial: getTodayDateString(),
        max: getTodayDateString()
      }
    });

    // 💡 6. 全部功能指南
    items.push({
      type: "action",
      action: {
        type: "message",
        label: isEn ? "💡 Guide" : "💡 全部功能",
        text: isEn ? "Guide" : "說明"
      }
    });

    message.quickReply = { items: items.slice(0, 13) };
  } catch (e) {
    console.error("attachQuickReply error:", e);
  }
  return message;
}

/**
 * 防呆：裸 bubble/carousel 不是合法 LINE 訊息，必須包裝成 flex message。
 * 2026-12-14 監控卡曾因此被 LINE 拒絕、fallback 成「飲食紀錄已更新」。
 */
function normalizeFlexMessage_(message) {
  if (message && (message.type === 'bubble' || message.type === 'carousel')) {
    // quickReply 必須在 flex 訊息外層；留在 bubble(contents) 裡 LINE 不認，
    // 刪除後的「復原刪除」/倍數快捷列就整排消失（2026-12-16 回歸）。
    const contents = { ...message };
    const quickReply = contents.quickReply;
    delete contents.quickReply;
    const altText = contents.altText;
    delete contents.altText;
    const flex = {
      type: 'flex',
      altText: altText || 'Daily Diet 訊息',
      contents: contents
    };
    if (quickReply && quickReply.items && quickReply.items.length > 0) {
      flex.quickReply = quickReply;
    }
    return flex;
  }
  return message;
}

function flexFallbackText_(flexMessage) {
  const messages = Array.isArray(flexMessage) ? flexMessage : [flexMessage];
  for (const m of messages) {
    if (m && m.altText) return m.altText;
  }
  return 'Daily Diet 訊息';
}

/**
 * 回覆 LINE Flex 訊息
 */
function replyFlexMessage(replyToken, flexMessage, accessToken, userId, props) {
  if (!flexMessage) return;
  try {
    const messages = (Array.isArray(flexMessage) ? flexMessage : [flexMessage]).map(normalizeFlexMessage_);
    for (const m of messages) {
      if (m && m.type === 'flex' && m.altText && m.altText.length > 400) {
        m.altText = m.altText.slice(0, 397) + '...';
      }
    }
    if (userId && props && messages.length > 0) {
      attachQuickReply(messages[messages.length - 1], userId, props);
    }
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        replyToken: replyToken,
        messages: messages
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code !== 200) {
      const errBody = res.getContentText();
      console.error(`🚨 [LINE Flex 錯誤] Status: ${code}, Body:`, errBody);
      if (typeof recordSystemLog === 'function') {
        recordSystemLog('LINE發送失敗', 'line_api', flexFallbackText_(flexMessage), `HTTP ${code}`, errBody);
      }
      // 🛡️ 備援機制：若 replyToken 失效（如多事件並發或 Gemini 耗時較長），優先以 Push 主動推播原卡片，確保用戶一定收到卡片！
      if (userId && typeof userId === 'string' && userId.startsWith('U')) {
        try {
          console.warn(`🔄 [LINE Flex 轉主動推播] reply 失敗 (${code})，嘗試以 Push 模式推播卡片至 ${userId}`);
          const pushRes = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
            method: "post",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`
            },
            payload: JSON.stringify({
              to: userId,
              messages: messages
            }),
            muteHttpExceptions: true
          });
          if (pushRes.getResponseCode() !== 200) {
            console.warn("Flex Push 失敗，改用純文字推播降級:", pushRes.getContentText());
            const fallbackText = flexFallbackText_(flexMessage);
            UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
              method: "post",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`
              },
              payload: JSON.stringify({
                to: userId,
                messages: [{ type: "text", text: fallbackText }]
              }),
              muteHttpExceptions: true
            });
          }
        } catch (pushErr) {
          console.warn("備援推播失敗:", pushErr);
        }
      }
    }
  } catch (err) {
    console.error("🚨 [LINE Flex 發送失敗]:", err);
    if (typeof recordSystemLog === 'function') {
      recordSystemLog('LINE連線異常', 'line_api', '網路例外', '', err.message);
    }
  }
}

/**
 * 回覆 LINE 純文字訊息
 */
function replyTextMessage(replyToken, text, accessToken, userId, props, customQuickReply) {
  try {
    const safeText = (typeof text === 'string' && text.length > 5000) ? (text.slice(0, 4997) + '...') : String(text || '');
    const textMsg = { type: "text", text: safeText };
    if (customQuickReply) {
      textMsg.quickReply = customQuickReply;
    } else if (userId && props) {
      attachQuickReply(textMsg, userId, props);
    }
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        replyToken: replyToken,
        messages: [textMsg]
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code !== 200) {
      const errBody = res.getContentText();
      console.error(`🚨 [LINE 文字錯誤] Status: ${code}, Body:`, errBody);
      if (typeof recordSystemLog === 'function') {
        recordSystemLog('LINE發送失敗', 'line_api', text.slice(0, 30), `HTTP ${code}`, errBody);
      }
    }
  } catch (err) {
    console.error("🚨 [LINE 文字發送失敗]:", err);
  }
}

/**
 * 主動推播 LINE Flex 訊息
 */
function pushFlexMessage(userId, flexMessage, accessToken, props) {
  if (!userId || !accessToken || !flexMessage) return;
  flexMessage = normalizeFlexMessage_(flexMessage);
  try {
    if (flexMessage.altText && flexMessage.altText.length > 400) {
      flexMessage.altText = flexMessage.altText.slice(0, 397) + '...';
    }
    if (props) attachQuickReply(flexMessage, userId, props);
    UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        to: userId,
        messages: [flexMessage]
      }),
      muteHttpExceptions: true
    });
  } catch (err) {
    console.error("🚨 [LINE 主動推播 Flex 失敗]:", err);
  }
}

/**
 * 主動推播 LINE 純文字訊息
 */
function pushTextMessage(userId, text, accessToken, props) {
  if (!userId || !accessToken) return;
  try {
    const safeText = (typeof text === 'string' && text.length > 5000) ? (text.slice(0, 4997) + '...') : String(text || '');
    const textMsg = { type: "text", text: safeText };
    if (props) attachQuickReply(textMsg, userId, props);
    UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        to: userId,
        messages: [textMsg]
      }),
      muteHttpExceptions: true
    });
  } catch (err) {
    console.error("🚨 [LINE 主動推播文字失敗]:", err);
  }
}

/**
 * 全局廣播 LINE Flex 訊息給所有好友用戶 (使用 LINE Official Account Broadcast API)
 */
function broadcastFlexMessage(flexMessage, accessToken) {
  if (!accessToken || !flexMessage) return { success: false, error: 'Missing token or message' };
  flexMessage = normalizeFlexMessage_(flexMessage);
  try {
    if (flexMessage.altText && flexMessage.altText.length > 400) {
      flexMessage.altText = flexMessage.altText.slice(0, 397) + '...';
    }
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/broadcast", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        messages: [flexMessage]
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    const text = res.getContentText();
    return { success: code === 200, code: code, response: text };
  } catch (err) {
    console.error("🚨 [LINE 全局廣播 Flex 失敗]:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 全局廣播純文字訊息給所有好友用戶 (使用 LINE Official Account Broadcast API)
 */
function broadcastTextMessage(text, accessToken) {
  if (!accessToken || !text) return { success: false, error: 'Missing token or text' };
  try {
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/broadcast", {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      payload: JSON.stringify({
        messages: [{ type: "text", text: String(text).slice(0, 5000) }]
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    const respText = res.getContentText();
    return { success: code === 200, code: code, response: respText };
  } catch (err) {
    console.error("🚨 [LINE 全局廣播文字失敗]:", err);
    return { success: false, error: err.message };
  }
}

