/**
 * ========================================================
 * 05_RichMenu.js - LINE 原生相機雙語圖文選單 (Rich Menu)
 * 支援：中文選單、英文選單、自動建立、背景上傳與依用戶語系切換
 * ========================================================
 */

/**
 * 建立並發布原生相機圖文選單 (全域主進入點 / 向下相容別名)
 * 預設建立中文選單並設為全域預設
 * @param {string} [channelAccessToken]
 * @param {string} [liffId]
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {string} richMenuId
 */
function setupNativeCameraRichMenu(channelAccessToken, liffId, props) {
  return setupChineseNativeCameraRichMenu(channelAccessToken, liffId, props);
}

/**
 * 建立並發布中文版 6 宮格原生相機圖文選單
 * @param {string} channelAccessToken
 * @param {string} liffId
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {string} richMenuId
 */
function setupChineseNativeCameraRichMenu(channelAccessToken, liffId, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const token = channelAccessToken || props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) throw new Error("缺少 CHANNEL_ACCESS_TOKEN");

  const actualLiffId = liffId || props.getProperty('LIFF_ID') || '2011098313-nFOisgmf';

  // 1. 定義 8 宮格 Rich Menu 物件 (2500 x 1686, 4 欄 x 2 列)
  const richMenuPayload = {
    size: { width: 2500, height: 1686 },
    selected: true,
    name: "Daily Diet 8-Grid Native Menu (ZH)",
    chatBarText: t('menuChatBar', 'zh'),
    areas: [
      // 第一列：核心高頻操作
      {
        bounds: { x: 0, y: 0, width: 625, height: 843 },
        action: { type: "camera" }
      },
      {
        bounds: { x: 625, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "建議吃什麼" }
      },
      {
        bounds: { x: 1250, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "常用" }
      },
      {
        bounds: { x: 1875, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "喝水 500" }
      },
      // 第二列：統計與管理工具
      {
        bounds: { x: 0, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "今日總結" }
      },
      {
        bounds: { x: 625, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "目標" }
      },
      {
        bounds: { x: 1250, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "說明" }
      },
      {
        bounds: { x: 1875, y: 843, width: 625, height: 843 },
        action: { type: "uri", uri: `https://liff.line.me/${actualLiffId}` }
      }
    ]
  };

  // 2. 透過 LINE API 建立 Rich Menu
  const createRes = UrlFetchApp.fetch('https://api.line.me/v2/bot/richmenu', {
    method: 'post',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    payload: JSON.stringify(richMenuPayload),
    muteHttpExceptions: true
  });

  const createStatus = createRes.getResponseCode();
  const createBody = JSON.parse(createRes.getContentText() || '{}');
  if (createStatus !== 200 || !createBody.richMenuId) {
    throw new Error(`建立中文選單失敗 (HTTP ${createStatus}): ${createRes.getContentText()}`);
  }
  const richMenuId = createBody.richMenuId;
  console.log(`✅ 中文 Rich Menu 建立成功，ID: ${richMenuId}`);

  // 3. 自 GitHub 下載 2500x1686 圖片並上傳至 LINE
  const baseImageUrl = RICH_MENU_IMAGE_ZH || 'https://raw.githubusercontent.com/WinnieLineer/daily-diet/main/public/richmenu-2500x1686.jpg';
  const imageUrl = `${baseImageUrl}${baseImageUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
  const imgRes = UrlFetchApp.fetch(imageUrl, { muteHttpExceptions: true, headers: { 'Cache-Control': 'no-cache' } });
  if (imgRes.getResponseCode() !== 200) {
    throw new Error(`下載中文選單圖片失敗: HTTP ${imgRes.getResponseCode()}`);
  }
  const imageBlob = imgRes.getBlob().setContentType('image/jpeg');

  const uploadRes = UrlFetchApp.fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    method: 'post',
    headers: { 'Authorization': `Bearer ${token}` },
    payload: imageBlob,
    muteHttpExceptions: true
  });

  if (uploadRes.getResponseCode() !== 200) {
    throw new Error(`上傳中文選單圖片失敗: HTTP ${uploadRes.getResponseCode()} - ${uploadRes.getContentText()}`);
  }
  console.log(`✅ 中文選單背景圖片上傳成功！`);

  // 4. 設定為所有使用者的全局預設圖文選單
  const setDefaultRes = UrlFetchApp.fetch(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, {
    method: 'post',
    headers: { 'Authorization': `Bearer ${token}` },
    muteHttpExceptions: true
  });

  if (setDefaultRes.getResponseCode() !== 200) {
    throw new Error(`設定預設選單失敗: HTTP ${setDefaultRes.getResponseCode()}`);
  }
  console.log(`✅ 已成功將 ${richMenuId} 設定為全局預設圖文選單！`);

  props.setProperty('CURRENT_RICH_MENU_ID', richMenuId);
  return richMenuId;
}

/**
 * 建立英文版 6 宮格原生相機圖文選單
 * @param {string} channelAccessToken
 * @param {string} liffId
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {string} richMenuId
 */
function setupEnglishNativeCameraRichMenu(channelAccessToken, liffId, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const token = channelAccessToken || props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) throw new Error("缺少 CHANNEL_ACCESS_TOKEN");

  const actualLiffId = liffId || props.getProperty('LIFF_ID') || '2011098313-nFOisgmf';

  // 1. 定義英文 8 宮格 Rich Menu 物件 (2500 x 1686, 4 cols x 2 rows)
  const richMenuPayload = {
    size: { width: 2500, height: 1686 },
    selected: true,
    name: "Daily Diet 8-Grid Native Menu (EN)",
    chatBarText: t('menuChatBar', 'en'),
    areas: [
      // Row 1: Core quick actions
      {
        bounds: { x: 0, y: 0, width: 625, height: 843 },
        action: { type: "camera" }
      },
      {
        bounds: { x: 625, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "What to eat" }
      },
      {
        bounds: { x: 1250, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "Favorites" }
      },
      {
        bounds: { x: 1875, y: 0, width: 625, height: 843 },
        action: { type: "message", text: "+500ml Water" }
      },
      // Row 2: Stats and tools
      {
        bounds: { x: 0, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "Daily Summary" }
      },
      {
        bounds: { x: 625, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "Goals" }
      },
      {
        bounds: { x: 1250, y: 843, width: 625, height: 843 },
        action: { type: "message", text: "Guide" }
      },
      {
        bounds: { x: 1875, y: 843, width: 625, height: 843 },
        action: { type: "uri", uri: `https://liff.line.me/${actualLiffId}` }
      }
    ]
  };

  // 2. 透過 LINE API 建立 Rich Menu
  const createRes = UrlFetchApp.fetch('https://api.line.me/v2/bot/richmenu', {
    method: 'post',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    payload: JSON.stringify(richMenuPayload),
    muteHttpExceptions: true
  });

  const createStatus = createRes.getResponseCode();
  const createBody = JSON.parse(createRes.getContentText() || '{}');
  if (createStatus !== 200 || !createBody.richMenuId) {
    throw new Error(`建立英文選單失敗 (HTTP ${createStatus}): ${createRes.getContentText()}`);
  }
  const richMenuId = createBody.richMenuId;
  console.log(`✅ 英文 Rich Menu 建立成功，ID: ${richMenuId}`);

  // 3. 自 GitHub 下載 2500x1686 英文選單圖片並上傳至 LINE
  const baseImageUrl = RICH_MENU_IMAGE_EN || 'https://raw.githubusercontent.com/WinnieLineer/daily-diet/main/public/richmenu-en-2500x1686.jpg';
  const imageUrl = `${baseImageUrl}${baseImageUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
  const imgRes = UrlFetchApp.fetch(imageUrl, { muteHttpExceptions: true, headers: { 'Cache-Control': 'no-cache' } });
  if (imgRes.getResponseCode() !== 200) {
    throw new Error(`下載英文選單圖片失敗: HTTP ${imgRes.getResponseCode()}`);
  }
  const imageBlob = imgRes.getBlob().setContentType('image/jpeg');

  const uploadRes = UrlFetchApp.fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    method: 'post',
    headers: { 'Authorization': `Bearer ${token}` },
    payload: imageBlob,
    muteHttpExceptions: true
  });

  if (uploadRes.getResponseCode() !== 200) {
    throw new Error(`上傳英文選單圖片失敗: HTTP ${uploadRes.getResponseCode()} - ${uploadRes.getContentText()}`);
  }
  console.log(`✅ 英文選單背景圖片上傳成功！`);

  props.setProperty('ENGLISH_RICH_MENU_ID', richMenuId);
  return richMenuId;
}

/**
 * 依據使用者偏好語言，即時切換專屬圖文選單 (中/英)
 * @param {string} userId LINE 使用者 ID
 * @param {string} lang 語言 ('zh' | 'en')
 * @param {GoogleAppsScript.Properties.Properties} [props]
 */
function switchUserRichMenuByLanguage(userId, lang, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const token = props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) return;

  const targetId = userId;
  // 🛡️ 嚴格限制：僅針對傳入的真實 LINE 原生用戶 (U 開頭) 切換圖文選單，絕不影響其他用戶
  if (!targetId || !targetId.startsWith('U') || targetId.length < 20) return;

  try {
    if (lang === 'en') {
      let enMenuId = props.getProperty('ENGLISH_RICH_MENU_ID');
      if (!enMenuId) {
        const liffId = props.getProperty('LIFF_ID');
        enMenuId = setupEnglishNativeCameraRichMenu(token, liffId, props);
      }
      if (enMenuId) {
        const res = UrlFetchApp.fetch(`https://api.line.me/v2/bot/user/${targetId}/richmenu/${enMenuId}`, {
          method: 'post',
          headers: { 'Authorization': `Bearer ${token}` },
          muteHttpExceptions: true
        });
        console.log(`🔗 [Rich Menu] 已為用戶 ${targetId} 綁定英文圖文選單 (${enMenuId}), HTTP: ${res.getResponseCode()}`);
      }
    } else {
      // 繁體中文：切換回全局預設或中文選單
      const currentMenuId = props.getProperty('CURRENT_RICH_MENU_ID');
      if (currentMenuId) {
        UrlFetchApp.fetch(`https://api.line.me/v2/bot/user/${targetId}/richmenu/${currentMenuId}`, {
          method: 'post',
          headers: { 'Authorization': `Bearer ${token}` },
          muteHttpExceptions: true
        });
        console.log(`🔗 [Rich Menu] 已為用戶 ${targetId} 綁定中文圖文選單 (${currentMenuId})`);
      } else {
        UrlFetchApp.fetch(`https://api.line.me/v2/bot/user/${targetId}/richmenu`, {
          method: 'delete',
          headers: { 'Authorization': `Bearer ${token}` },
          muteHttpExceptions: true
        });
        console.log(`🔗 [Rich Menu] 已為用戶 ${targetId} 解除個人選單綁定 (恢復全局中文預設)`);
      }
    }
  } catch (err) {
    console.warn(`切換用戶圖文選單失敗:`, err);
  }
}

/**
 * 刪除指定的圖文選單
 */
function deleteRichMenu(richMenuId, channelAccessToken) {
  const props = PropertiesService.getScriptProperties();
  const token = channelAccessToken || props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token || !richMenuId) return;
  UrlFetchApp.fetch(`https://api.line.me/v2/bot/richmenu/${richMenuId}`, {
    method: 'delete',
    headers: { 'Authorization': `Bearer ${token}` },
    muteHttpExceptions: true
  });
}

/**
 * 列出當前所有存在的圖文選單
 */
function listRichMenus(channelAccessToken) {
  const props = PropertiesService.getScriptProperties();
  const token = channelAccessToken || props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) return [];
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/richmenu/list', {
    headers: { 'Authorization': `Bearer ${token}` },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() === 200) {
    return JSON.parse(res.getContentText()).richmenus || [];
  }
  return [];
}

/**
 * 清理舊版圖文選單（保留最新中/英文選單），確保先前綁定過舊選單的用戶立即生效新版
 */
function cleanupOldRichMenus(channelAccessToken, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const token = channelAccessToken || props.getProperty('CHANNEL_ACCESS_TOKEN') || props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) return 0;

  const keepIds = new Set([
    props.getProperty('CURRENT_RICH_MENU_ID'),
    props.getProperty('ENGLISH_RICH_MENU_ID')
  ].filter(Boolean));

  const menus = listRichMenus(token);
  let deletedCount = 0;
  for (const menu of menus) {
    if (deletedCount >= 20) break;
    if (menu && menu.richMenuId && !keepIds.has(menu.richMenuId)) {
      try {
        deleteRichMenu(menu.richMenuId, token);
        deletedCount++;
      } catch (err) {
        console.warn(`刪除舊圖文選單失敗 (${menu.richMenuId}):`, err);
      }
    }
  }
  if (deletedCount > 0) {
    console.log(`🧹 [Rich Menu] 已清理 ${deletedCount} 個舊版圖文選單`);
  }
  return deletedCount;
}
