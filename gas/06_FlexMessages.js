/**
 * ========================================================
 * 06_FlexMessages.js - LINE Flex 訊息卡片產生器 (中/英雙語徹底本地化)
 * 風格：Neo-Brutalist 粗黑框高對比設計
 * ========================================================
 */

// ========================================================
// 🎨 Neo-Brutalist 按鈕通用產生器 (與 Web App NeoButton 完美對齊)
// 粗黑框 (2px #000000) + 圓角 (10px/14px) + 高對比品牌底色 + 粗體置中文字
// ========================================================

function createNeoFlexButton(config) {
  const label = config.label || '';
  const action = config.action || {};
  const variant = config.variant || 'accent';
  const size = config.size || 'md';
  const flex = config.flex !== undefined ? config.flex : null;
  const margin = config.margin !== undefined ? config.margin : null;

  const bgMap = {
    accent: '#FDE047',
    white: '#FFFFFF',
    black: '#000000',
    secondary: '#F4F4F5',
    danger: '#FFF1F2',
    green: '#DCFCE7',
    yellowLight: '#FEF9C3',
    blue: '#2563EB',
    blueLight: '#DBEAFE',
    cyan: '#06B6D4',
    cyanLight: '#CCFBF1',
    slate: '#475569',
    slateLight: '#E2E8F0'
  };

  const textMap = {
    black: '#FFFFFF',
    blue: '#FFFFFF',
    cyan: '#FFFFFF',
    slate: '#FFFFFF',
    danger: '#E11D48'
  };

  const backgroundColor = bgMap[variant] || '#FFFFFF';
  const textColor = textMap[variant] || '#000000';
  const isSm = size === 'sm';
  const isBlackVariant = variant === 'black';

  // 🌟 Neo-Brutalist 3D 立體硬黑陰影參數 (完美復刻 Web 端 .shadow-neo 質感)
  const shadowOffset = isSm ? '2px' : '3px';
  const outerCorner = isSm ? '11px' : '15px';
  const innerCorner = isSm ? '9px' : '13px';
  const shadowColor = isBlackVariant ? '#3F3F46' : '#000000';

  const innerBtn = {
    type: 'box',
    layout: 'vertical',
    flex: 1,
    backgroundColor: isBlackVariant ? '#18181B' : backgroundColor,
    borderColor: '#000000',
    borderWidth: '2px',
    cornerRadius: innerCorner,
    paddingTop: isSm ? '7px' : '9px',
    paddingBottom: isSm ? '7px' : '9px',
    paddingStart: isSm ? (config.paddingStart || '4px') : (config.paddingStart || '12px'),
    paddingEnd: isSm ? (config.paddingEnd || '4px') : (config.paddingEnd || '12px'),
    alignItems: 'center',
    justifyContent: 'center',
    contents: [
      {
        type: 'text',
        text: label,
        weight: 'bold',
        size: config.fontSize || (isSm ? 'xxs' : 'xs'),
        color: textColor,
        align: 'center',
        wrap: config.wrap !== undefined ? config.wrap : true
      }
    ]
  };

  const outerWrapper = {
    type: 'box',
    layout: 'vertical',
    backgroundColor: shadowColor,
    cornerRadius: outerCorner,
    paddingTop: '0px',
    paddingStart: '0px',
    paddingBottom: shadowOffset,
    paddingEnd: shadowOffset,
    action: action,
    contents: [innerBtn]
  };

  if (flex !== null) outerWrapper.flex = flex;
  if (margin !== null) outerWrapper.margin = margin;

  return outerWrapper;
}

// ========================================================
// 🍱 1. 餐點辨識確認與微調卡片
// ========================================================

function replyMealConfirmCard(replyToken, analysis, liffId, userGistId, accessToken, userId, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const userPersona = getUserPersona(userId, props, userGistId);

  const postbackSaveData = JSON.stringify({
    action: 'save',
    id: analysis.id,
    name: (analysis.dish_name || (isEn ? 'Meal' : '餐點')).slice(0, 30)
  });

  const postbackFavData = JSON.stringify({
    action: 'saveFavorite',
    name: (analysis.dish_name || (isEn ? 'Meal' : '餐點')).slice(0, 30),
    cal: Number(analysis.calories) || 0,
    pro: Number(analysis.protein) || 0,
    wat: Number(analysis.water) || 0
  });

  const postbackCancelData = JSON.stringify({
    action: 'cancel',
    id: analysis.id,
    name: (analysis.dish_name || (isEn ? 'Meal' : '餐點')).slice(0, 30)
  });

  const encodedName = encodeURIComponent(analysis.dish_name || (isEn ? 'Meal' : '餐點'));
  const rawComment = (analysis.panda_comment && analysis.panda_comment.trim()) 
    ? analysis.panda_comment.trim() 
    : (analysis.comment && analysis.comment.trim()) 
      ? analysis.comment.trim() 
      : '';
  const encodedCmt = encodeURIComponent(rawComment);
  const appTargetUrl = `https://liff.line.me/${liffId}?action=editMeal&name=${encodedName}&cal=${Number(analysis.calories) || 0}&pro=${Number(analysis.protein) || 0}&wat=${Number(analysis.water) || 0}&cmt=${encodedCmt}${userId ? `&userId=${userId}` : ''}${userGistId ? `&gistId=${userGistId}` : ''}`;

  let displayComment = rawComment;

  if (isEn && /[\u4e00-\u9fa5]/.test(displayComment)) {
    console.warn("⚠️ [FlexMessages] Detected Chinese characters in displayComment under English mode! Replacing with English fallback.");
    displayComment = generateFallbackComment(analysis.dish_name || 'Meal', Number(analysis.calories) || 0, Number(analysis.protein) || 0, userPersona, 'en');
  } else if (!displayComment) {
    displayComment = generateFallbackComment(analysis.dish_name || (isEn ? 'Meal' : '餐點'), Number(analysis.calories) || 0, Number(analysis.protein) || 0, userPersona, userLang);
  }

  const breakdownList = (analysis.breakdown && Array.isArray(analysis.breakdown)) ? analysis.breakdown : [];
  const breakdownRows = breakdownList.slice(0, 5).map(item => ({
    type: "box",
    layout: "horizontal",
    margin: "xs",
    contents: [
      {
        type: "text",
        text: `• ${item.name || (isEn ? 'Item' : '品項')} ${item.portion ? `(${item.portion})` : ''}`,
        size: "xxs",
        color: "#18181B",
        weight: "bold",
        flex: 5,
        wrap: true
      },
      {
        type: "text",
        text: `${Number(item.calories) || 0} kcal${Number(item.protein) > 0 ? ` / ${item.protein}g${isEn ? ' pro' : '蛋'}` : ''}`,
        size: "xxs",
        color: "#E11D48",
        weight: "bold",
        align: "end",
        flex: 6,
        wrap: true
      }
    ]
  }));
  const calcNote = analysis.calculation_note || '';

  let breakdownSection = [];
  if (breakdownRows.length > 0) {
    breakdownSection = [{
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFFFFF",
      cornerRadius: "14px",
      borderColor: "#000000",
      borderWidth: "2.5px",
      paddingAll: "10px",
      spacing: "xs",
      contents: [
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: isEn ? "🧮 Nutrient Breakdown" : "🧮 估算拆解明細", size: "xxs", color: "#000000", weight: "bold", flex: 5, wrap: true },
            { type: "text", text: isEn ? "Calories / Protein" : "估算熱量 / 蛋白質", size: "xxs", color: "#71717A", align: "end", flex: 6, wrap: true }
          ]
        },
        ...breakdownRows,
        ...(calcNote ? [{
          type: "text",
          text: `💡 ${isEn ? 'Calculation Process' : '計算過程'}：${calcNote}`,
          size: "xxs",
          color: "#52525B",
          wrap: true,
          margin: "xs"
        }] : [])
      ]
    }];
  } else if (calcNote) {
    breakdownSection = [{
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFFFFF",
      cornerRadius: "14px",
      borderColor: "#000000",
      borderWidth: "2.5px",
      paddingAll: "10px",
      contents: [
        { type: "text", text: `💡 ${isEn ? 'Calculation Process' : '計算過程'}：${calcNote}`, size: "xxs", color: "#000000", wrap: true }
      ]
    }];
  }

  const curM = Number(analysis.multiplier) || 1;
  const baseCal = analysis.baseCalories !== undefined ? Number(analysis.baseCalories) : (curM !== 1 ? Math.round((Number(analysis.calories) || 0) / curM) : (Number(analysis.calories) || 0));
  const basePro = analysis.baseProtein !== undefined ? Number(analysis.baseProtein) : (curM !== 1 ? Number(((Number(analysis.protein) || 0) / curM).toFixed(1)) : (Number(analysis.protein) || 0));
  const baseCarb = analysis.baseCarbs !== undefined ? Number(analysis.baseCarbs) : (curM !== 1 ? Number(((Number(analysis.carbs) || 0) / curM).toFixed(1)) : (Number(analysis.carbs) || 0));
  const baseFat = analysis.baseFat !== undefined ? Number(analysis.baseFat) : (curM !== 1 ? Number(((Number(analysis.fat) || 0) / curM).toFixed(1)) : (Number(analysis.fat) || 0));
  const baseWat = analysis.baseWater !== undefined ? Number(analysis.baseWater) : (curM !== 1 ? Math.round((Number(analysis.water) || 0) / curM) : (Number(analysis.water) || 0));
  const cleanBaseName = (analysis.baseDishName || analysis.dish_name || (isEn ? 'Meal' : '餐點'))
    .replace(/^[0-9]+(?:\.[0-9]+)?(?:倍的|x\s*)/i, '')
    .replace(/\s*\(.*倍.*份量\)/g, '')
    .trim()
    .slice(0, 25);
  const mealId = analysis.id || Date.now();

  const isCustomActive = Math.abs(curM - 0.5) >= 0.01 && Math.abs(curM - 1.0) >= 0.01 && Math.abs(curM - 1.5) >= 0.01 && Math.abs(curM - 2.0) >= 0.01;

  function buildPortionPill(label, m) {
    const isSelected = Math.abs(curM - m) < 0.01;
    return {
      type: "box",
      layout: "vertical",
      backgroundColor: isSelected ? "#000000" : "#FFFFFF",
      borderColor: "#000000",
      borderWidth: "2px",
      cornerRadius: "10px",
      paddingAll: "6px",
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      action: {
        type: "postback",
        label: label,
        data: JSON.stringify({
          action: "setMultiplier",
          id: mealId,
          m: m,
          baseCal: baseCal,
          basePro: basePro,
          baseCarb: baseCarb,
          baseFat: baseFat,
          baseWat: baseWat,
          baseName: cleanBaseName
        }),
        displayText: isEn ? `Adjust portion to ${label}` : `調整份量為 ${label}`
      },
      contents: [
        {
          type: "text",
          text: label,
          weight: "bold",
          size: "xs",
          color: isSelected ? "#FFFFFF" : "#000000",
          wrap: true
        }
      ]
    };
  }

  const customPortionPill = {
    type: "box",
    layout: "vertical",
    backgroundColor: isCustomActive ? "#000000" : "#FFFFFF",
    borderColor: "#000000",
    borderWidth: "2px",
    cornerRadius: "10px",
    paddingAll: "6px",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    action: {
      type: "postback",
      label: isEn ? "Custom" : "自訂",
      data: JSON.stringify({ action: "fillCustomMult", id: mealId, name: cleanBaseName }),
      inputOption: "openKeyboard",
      fillInText: isEn ? `1.2x ${cleanBaseName}` : `改 ${cleanBaseName} 1.2倍`
    },
    contents: [
      {
        type: "text",
        text: isCustomActive ? `x${curM}` : (isEn ? "Custom" : "自訂"),
        weight: "bold",
        size: "xs",
        color: isCustomActive ? "#FFFFFF" : "#000000",
        wrap: true
      }
    ]
  };

  const subtitleText = curM !== 1
    ? (isEn ? `✅ Updated to ${curM}x portion!` : `✅ 已更新為 ${curM} 倍份量！`)
    : (isEn ? "✅ Logged to your Diary!" : "✅ 已即時記錄至資料庫！");

  const flexMessage = {
    type: "flex",
    altText: isEn 
      ? `🍱 AI Logged: ${analysis.dish_name} (${analysis.calories} kcal)`
      : `🍱 AI 已記錄：${analysis.dish_name} (${analysis.calories} kcal)`,
    contents: {
      type: "bubble",
      size: "mega",
      hero: (analysis.image_url || analysis.photo_url) ? {
        type: "image",
        url: analysis.image_url || analysis.photo_url,
        size: "full",
        aspectRatio: "16:9",
        aspectMode: "cover",
        action: {
          type: "uri",
          uri: analysis.image_url || analysis.photo_url
        }
      } : undefined,
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FDE047",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", weight: "bold", size: "sm", color: "#000000", wrap: true },
              { type: "text", text: isEn ? "AI MEAL LOG" : "AI 即時記錄", weight: "bold", size: "xs", color: "#713F12", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: subtitleText,
            weight: "bold",
            size: "md",
            color: curM !== 1 ? "#B45309" : "#000000",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "text",
                text: analysis.dish_name || (isEn ? "Meal" : "美味餐點"),
                weight: "bold",
                size: "xl",
                color: "#000000",
                wrap: true,
                flex: 4
              },
              {
                type: "text",
                text: `${analysis.calories}`,
                weight: "bold",
                size: "xxl",
                color: "#E11D48",
                align: "end",
                flex: 2,
                wrap: true
              },
              {
                type: "text",
                text: " kcal",
                size: "xs",
                color: "#991B1B",
                align: "end",
                weight: "bold",
                gravity: "bottom",
                flex: 1,
                wrap: true
              }
            ]
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF1F2",
                borderColor: "#000000",
                borderWidth: "2.5px",
                cornerRadius: "14px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🔥 Calories" : "🔥 熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                  { type: "text", text: `${analysis.calories}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: "kcal", size: "xxs", color: "#881337", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                borderColor: "#000000",
                borderWidth: "2.5px",
                cornerRadius: "14px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥩 Protein" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                  { type: "text", text: `${analysis.protein}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "grams" : "克", size: "xxs", color: "#1E3A8A", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#ECFEFF",
                borderColor: "#000000",
                borderWidth: "2.5px",
                cornerRadius: "14px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "💧 Water" : "💧 水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                  { type: "text", text: `${analysis.water || 0}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: "ml", size: "xxs", color: "#164E63", weight: "bold", wrap: true }
                ]
              }
            ]
          },
          ...breakdownSection,
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF08A",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            contents: [
              {
                type: "text",
                text: `${isEn ? "💬 Panda Coach: " : "💬 熊貓短評："}${displayComment}`,
                size: "xs",
                color: "#000000",
                weight: "bold",
                wrap: true
              }
            ]
          },
          {
            type: "text",
            text: isEn ? "⚡ Meal saved! Tap buttons below to adjust or favorite:" : "⚡ 餐點已入帳！點擊下方按鈕可快速微調或收藏：",
            size: "xxs",
            color: "#71717A",
            align: "center",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        backgroundColor: "#FAFAFA",
        contents: [
          // ⚖️ 份量調整區塊 (Neo-Brutalist Multiplier Bar: 0.5x, 1x, 1.5x, 2x, 自訂)
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                contents: [
                  {
                    type: "text",
                    text: isEn ? "⚖️ PORTION SIZE (ALL NUTRIENTS)" : "⚖️ 份量調整 (整份等比縮放)",
                    size: "xxs",
                    weight: "bold",
                    color: "#71717A",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "xs",
                contents: [
                  buildPortionPill("x0.5", 0.5),
                  buildPortionPill("x1.0", 1.0),
                  buildPortionPill("x1.5", 1.5),
                  buildPortionPill("x2.0", 2.0),
                  customPortionPill
                ]
              }
            ]
          },
          // 📊 查看總結 & ⭐ 存為常用
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              createNeoFlexButton({
                label: isEn 
                  ? (analysis.date && analysis.date !== getTodayDateString() ? `📊 ${analysis.date}` : "📊 Summary")
                  : (analysis.date && analysis.date !== getTodayDateString() ? `📊 查看 ${analysis.date} 總結` : "📊 查看今日總結"),
                variant: "black",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "Summary" : "今日總結",
                  data: analysis.date && analysis.date !== getTodayDateString()
                    ? JSON.stringify({ action: 'pickDate', date: analysis.date })
                    : postbackSaveData,
                  displayText: isEn 
                    ? (analysis.date && analysis.date !== getTodayDateString() ? `${analysis.date} Summary` : "Daily Summary")
                    : (analysis.date && analysis.date !== getTodayDateString() ? `${analysis.date} 總結` : "今日總結")
                }
              }),
              createNeoFlexButton({
                label: isEn ? "⭐ Favorite" : "⭐ 存為常用",
                variant: "yellowLight",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "⭐ Favorite" : "⭐ 存為常用",
                  data: postbackFavData,
                  displayText: isEn ? `⭐ Favorite: ${analysis.dish_name}` : `⭐ 存為常用：${analysis.dish_name}`
                }
              })
            ]
          },
          // 🔍 AI 營養詳情 & 🗑️ 撤回紀錄
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              createNeoFlexButton({
                label: isEn ? "🔍 AI Details" : "🔍 AI 營養詳情",
                variant: "white",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "Details" : "詳情",
                  data: JSON.stringify({ action: 'mealInfo', id: mealId, date: analysis.date || getTodayDateString() }),
                  displayText: isEn ? ("🔍 AI Details: " + (analysis.dish_name || 'Meal')) : ("🔍 查看【" + (analysis.dish_name || '餐點') + "】詳細分析")
                }
              }),
              createNeoFlexButton({
                label: isEn ? "🗑️ Cancel" : "🗑️ 撤回紀錄",
                variant: "danger",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "🗑️ Cancel" : "🗑️ 撤回紀錄",
                  data: postbackCancelData,
                  displayText: isEn ? "🗑️ Cancel Log" : "🗑️ 撤回這筆紀錄"
                }
              })
            ]
          }
        ]
      }
    }
  };

  attachMealMultiplierQuickReply(flexMessage, analysis, userId, props);
  replyFlexMessage(replyToken, flexMessage, accessToken, userId, props);
}

// ========================================================
// 📊 2. 今日飲食進度總結卡片
// ========================================================

function generateDailySummaryFlex(userId, justSavedMeal, liffId, userGistId, props, targetDateStr) {
  if (!props) props = PropertiesService.getScriptProperties();
  const todayStr = targetDateStr || getTodayDateString();
  const isToday = todayStr === getTodayDateString();
  const allLogs = getTodayLogs(userId, todayStr, props, userGistId);
  const goals = getUserGoals(userId, props, userGistId);
  const userLang = getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';

  let totalCal = 0;
  let totalPro = 0;
  let totalWater = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let mealItems = [];

  allLogs.forEach((log) => {
    totalCal += Number(log.calories) || 0;
    totalPro += Number(log.protein) || 0;
    totalWater += Number(log.water) || 0;
    totalCarbs += Number(log.carbs) || 0;
    totalFat += Number(log.fat) || 0;
  });

  const MAX_DISPLAY_MEALS = 6;
  const hasMoreMeals = allLogs.length > MAX_DISPLAY_MEALS;
  const displayLogs = hasMoreMeals ? allLogs.slice(-MAX_DISPLAY_MEALS) : allLogs;

  if (hasMoreMeals) {
    mealItems.push({
      type: "box",
      layout: "horizontal",
      backgroundColor: "#FEF9C3",
      borderColor: "#CA8A04",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "6px",
      margin: "xs",
      action: {
        type: "postback",
        label: isEn ? "View All" : "查看全部",
        data: JSON.stringify({ action: 'manageMeals', date: todayStr }),
        displayText: isEn ? (isToday ? "Manage Today's Logs" : `Manage ${todayStr} Logs`) : (isToday ? "管理今日紀錄" : `管理 ${todayStr} 紀錄`)
      },
      contents: [
        {
          type: "text",
          text: isEn ? `⬆️ ${allLogs.length - MAX_DISPLAY_MEALS} earlier meals (tap to view all)` : `⬆️ 還有 ${allLogs.length - MAX_DISPLAY_MEALS} 筆較早紀錄（點此查看全部）`,
          size: "xxs",
          color: "#854D0E",
          weight: "bold",
          align: "center",
          flex: 1,
          wrap: true
        }
      ]
    });
  }

  displayLogs.forEach((log) => {
    let timeText = log.time || '';
    if (!timeText && log.timestamp) {
      try {
        timeText = Utilities.formatDate(new Date(Number(log.timestamp)), "Asia/Taipei", "HH:mm");
      } catch (e) {}
    }

    const catEmojiMap = {
      'breakfast': '🍳',
      'lunch': '🍱',
      'dinner': '🍲',
      'snack': '☕',
      'water': '🚰'
    };
    const catPrefix = log.category && catEmojiMap[log.category] ? `${catEmojiMap[log.category]} ` : '';
    const rawDishName = log.dish_name || (isEn ? 'Meal' : '美味餐點');
    const cleanDisplay = (rawDishName.replace(/^[0-9]+(?:\.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim().slice(0, 22)) || (isEn ? 'Meal' : '餐點');
    const hasPhoto = !!(log.image_url || log.photo_url);
    const calVal = Number(log.calories) || 0;
    const proVal = Number(log.protein) || 0;
    const timeBadgeText = (hasPhoto ? "📸 " : "") + (timeText ? timeText.trim() : (isToday ? (isEn ? "Today" : "今日") : (isEn ? "Logged" : "已記")));

    mealItems.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFFFFF",
      borderColor: "#000000",
      borderWidth: "2px",
      cornerRadius: "14px",
      paddingAll: "10px",
      margin: "sm",
      action: {
        type: "postback",
        label: isEn ? "Details" : "詳情",
        data: JSON.stringify({ action: 'mealInfo', id: log.id, date: todayStr }),
        displayText: isEn ? `🔍 ${cleanDisplay}` : `🔍 查看【${cleanDisplay}】詳細分析`
      },
      contents: [
        {
          type: "box",
          layout: "horizontal",
          contents: [
            {
              type: "text",
              text: `${catPrefix}${cleanDisplay}`,
              weight: "bold",
              size: "sm",
              color: "#18181B",
              flex: 4,
              wrap: true
            },
            {
              type: "text",
              text: timeBadgeText,
              size: "xxs",
              color: "#71717A",
              align: "end",
              flex: 2,
              gravity: "center",
              wrap: true
            }
          ]
        },
        {
          type: "box",
          layout: "horizontal",
          spacing: "xs",
          margin: "xs",
          contents: [
            {
              type: "box", layout: "horizontal", backgroundColor: "#FFF1F2", cornerRadius: "6px", borderColor: "#000000", borderWidth: "1px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", flex: 0,
              contents: [{ type: "text", text: `🔥 ${calVal} kcal`, size: "xxs", color: "#E11D48", weight: "bold", flex: 0, wrap: true }]
            },
            ...(proVal > 0 ? [{
              type: "box", layout: "horizontal", backgroundColor: "#EFF6FF", cornerRadius: "6px", borderColor: "#000000", borderWidth: "1px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", flex: 0,
              contents: [{ type: "text", text: `🥩 ${proVal}g`, size: "xxs", color: "#2563EB", weight: "bold", flex: 0, wrap: true }]
            }] : []),
            { type: "filler" },
            {
              type: "box", layout: "horizontal", backgroundColor: "#FDE047", cornerRadius: "6px", borderColor: "#000000", borderWidth: "1.5px", paddingStart: "7px", paddingEnd: "7px", paddingTop: "2px", paddingBottom: "2px", flex: 0,
              contents: [{ type: "text", text: isEn ? "🔍 Details" : "🔍 詳情", size: "xxs", color: "#000000", weight: "bold", flex: 0, wrap: true }]
            }
          ]
        }
      ]
    });
  });

  const calGoal = goals.calories;
  const proGoal = goals.protein;
  const watGoal = goals.water;
  const carbsGoal = goals.carbs || 200;
  const fatGoal = goals.fat || 60;
  const showCarbsFat = !!goals.show_carbs_fat;
  const remainingCal = Math.max(0, calGoal - totalCal);
  const calPercent = calGoal > 0 ? Math.round((totalCal / calGoal) * 100) : 0;
  const isOverCal = calGoal > 0 && totalCal > calGoal;

  const proPercent = proGoal > 0 ? Math.round((totalPro / proGoal) * 100) : 0;
  const isProReached = proGoal > 0 && totalPro >= proGoal;
  const remainingPro = Math.max(0, proGoal - totalPro);

  let coachTip = isEn ? "Building your healthy diet habit, keep it up! 🐼" : "飲食紀錄養成中，繼續保持！🐼";
  if (isToday) {
    if (isProReached && isOverCal) {
      coachTip = isEn 
        ? `Protein target reached (${totalPro}g)! Calories slightly over by ${totalCal - calGoal} kcal, take a relaxing walk! 💪🔥` 
        : `蛋白質完美達標 ${totalPro}g！熱量稍超標 ${totalCal - calGoal} kcal，多喝水走動消化喔！💪🔥`;
    } else if (isProReached) {
      coachTip = isEn 
        ? `Awesome! Daily protein target reached (${totalPro}g / ${proGoal}g)! Muscles are fueled! 💪🥩` 
        : `太棒了！今日蛋白質已達標 (${totalPro}g / ${proGoal}g)，肌肉獲得充分營養！💪🥩`;
    } else if (remainingPro > 0 && remainingPro <= 25) {
      coachTip = isEn 
        ? `Almost there! Just ${remainingPro}g protein left to reach your goal today! 🥩` 
        : `蛋白質距離達標只差 ${remainingPro}g，可以補充顆茶葉蛋或無糖豆漿喔！🥩🥚`;
    } else if (isOverCal) {
      const overCal = totalCal - calGoal;
      coachTip = isEn 
        ? `Daily calorie goal exceeded by ${overCal} kcal (${calPercent}%)! Drink plenty of water and take a walk! 🔥` 
        : `今日熱量已超過目標 ${overCal} kcal (${calPercent}%)，晚點多喝水散步消化喔！🔥`;
    } else if (remainingCal <= 400) {
      coachTip = isEn ? "Calorie intake is well-balanced, almost hitting your target! 💪" : "熱量控制得非常剛好，即將完美達標！💪";
    } else {
      coachTip = isEn 
        ? `You can still enjoy about ${remainingCal} kcal (${remainingPro}g protein) of nutritious food today! 🥗` 
        : `今天還可以再補充約 ${remainingCal} kcal 與 ${remainingPro}g 蛋白質！🥗`;
    }
  } else {
    coachTip = isEn 
      ? `Summary for ${todayStr}! Protein: ${proPercent}%, Calorie: ${calPercent}% 🐼` 
      : `這是 ${todayStr} 的歷史戰報！蛋白質達成率 ${proPercent}% · 熱量 ${calPercent}% 🐼`;
  }

  const headerTitle = isToday
    ? (justSavedMeal ? (isEn ? "✅ Logged! Today's Summary" : "✅ 紀錄成功！今日總結") : (isEn ? "📊 Daily Diet Dashboard" : "📊 今日飲食進度看板"))
    : (isEn ? `📅 ${todayStr} Summary` : `📅 ${todayStr} 歷史總結`);

  return {
    type: "flex",
    altText: isToday
      ? (isEn ? `📊 Today: Protein ${totalPro}/${proGoal}g (${proPercent}%) · ${totalCal}/${calGoal} kcal` : `📊 今日總結：蛋白質 ${totalPro}/${proGoal}g (${proPercent}%) · 熱量 ${totalCal}/${calGoal} kcal`)
      : (isEn ? `📅 ${todayStr}: Protein ${totalPro}/${proGoal}g (${proPercent}%) · ${totalCal}/${calGoal} kcal` : `📅 ${todayStr} 總結：蛋白質 ${totalPro}/${proGoal}g (${proPercent}%) · 熱量 ${totalCal}/${calGoal} kcal`),
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FDE047",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#000000",
                cornerRadius: "8px",
                paddingStart: "8px",
                paddingEnd: "8px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [
                  { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "xxs", wrap: true }
                ]
              },
              { type: "text", text: `📅 ${todayStr}`, color: "#713F12", weight: "bold", size: "xs", align: "end", gravity: "center", wrap: true }
            ]
          },
          {
            type: "text",
            text: headerTitle,
            color: "#000000",
            weight: "bold",
            size: "lg",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          // === 營養統計格（條件：是否開啟碳水追蹤）===
          ...(showCarbsFat ? [
            // Row 1：熱量 + 水分（各半寬度，數字大氣好讀）
            {
              type: "box", layout: "horizontal", spacing: "xs",
              contents: [
                {
                  type: "box", layout: "vertical",
                  backgroundColor: isOverCal ? "#FFE4E6" : "#FFF1F2", borderColor: isOverCal ? "#BE123C" : "#000000", borderWidth: "2.5px",
                  cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? (isOverCal ? "⚠️ Cal" : "🔥 Cal") : (isOverCal ? "⚠️ 熱量" : "🔥 熱量"), size: "xxs", color: isOverCal ? "#BE123C" : "#E11D48", weight: "bold", wrap: true },
                    { type: "text", text: `${totalCal}`, size: "md", weight: "bold", color: isOverCal ? "#BE123C" : "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `kcal (${calPercent}%)`, size: "xxs", color: isOverCal ? "#9F1239" : "#881337", weight: "bold", wrap: true }
                  ]
                },
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#ECFEFF", borderColor: "#000000", borderWidth: "2.5px",
                  cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "💧 Water" : "💧 水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                    { type: "text", text: `${totalWater}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `ml / ${watGoal}`, size: "xxs", color: "#164E63", weight: "bold", wrap: true }
                  ]
                }
              ]
            },
            // Row 2：蛋白質 + 碳水 + 脂肪（各三分之一，精準不折行）
            {
              type: "box", layout: "horizontal", spacing: "xs", margin: "xs",
              contents: [
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#EFF6FF", borderColor: "#000000", borderWidth: "2px",
                  cornerRadius: "10px", paddingAll: "6px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "🥩 Pro" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                    { type: "text", text: `${totalPro}g`, size: "sm", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `/${proGoal}g`, size: "xxs", color: "#71717A", weight: "bold", wrap: true }
                  ]
                },
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#FFF7ED", borderColor: "#000000", borderWidth: "2px",
                  cornerRadius: "10px", paddingAll: "6px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "🍞 Carbs" : "🍞 碳水", size: "xxs", color: "#C2410C", weight: "bold", wrap: true },
                    { type: "text", text: `${totalCarbs}g`, size: "sm", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `/${carbsGoal}g`, size: "xxs", color: "#92400E", weight: "bold", wrap: true }
                  ]
                },
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#F0FDF4", borderColor: "#000000", borderWidth: "2px",
                  cornerRadius: "10px", paddingAll: "6px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "🥑 Fat" : "🥑 脂肪", size: "xxs", color: "#166534", weight: "bold", wrap: true },
                    { type: "text", text: `${totalFat}g`, size: "sm", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `/${fatGoal}g`, size: "xxs", color: "#14532D", weight: "bold", wrap: true }
                  ]
                }
              ]
            }
          ] : [
            // 未開啟：原始單行三欄（熱量、蛋白質、水分）
            {
              type: "box", layout: "horizontal", spacing: "xs",
              contents: [
                {
                  type: "box", layout: "vertical",
                  backgroundColor: isOverCal ? "#FFE4E6" : "#FFF1F2", borderColor: isOverCal ? "#BE123C" : "#000000", borderWidth: "2.5px",
                  cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? (isOverCal ? "⚠️ Cal" : "🔥 Cal") : (isOverCal ? "⚠️ 熱量" : "🔥 熱量"), size: "xxs", color: isOverCal ? "#BE123C" : "#E11D48", weight: "bold", wrap: true },
                    { type: "text", text: `${totalCal}`, size: "md", weight: "bold", color: isOverCal ? "#BE123C" : "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `kcal (${calPercent}%)`, size: "xxs", color: isOverCal ? "#9F1239" : "#881337", weight: "bold", wrap: true }
                  ]
                },
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#EFF6FF", borderColor: "#000000", borderWidth: "2.5px",
                  cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "🥩 Protein" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                    { type: "text", text: `${totalPro}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: `/ ${proGoal}g`, size: "xxs", color: "#71717A", weight: "bold", wrap: true }
                  ]
                },
                {
                  type: "box", layout: "vertical",
                  backgroundColor: "#ECFEFF", borderColor: "#000000", borderWidth: "2.5px",
                  cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
                  contents: [
                    { type: "text", text: isEn ? "💧 Water" : "💧 水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                    { type: "text", text: `${totalWater}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                    { type: "text", text: "ml", size: "xxs", color: "#164E63", weight: "bold", wrap: true }
                  ]
                }
              ]
            }
          ]),
          // 🥩 當日蛋白質達標進度看板 (輔以熱量控制進度)
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FFFFFF",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "10px",
            spacing: "sm",
            contents: [
              // 1. 🥩 當日蛋白質達標進度 (主力進度條)
              {
                type: "box",
                layout: "vertical",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    contents: [
                      { type: "text", text: isEn ? "🥩 Protein Target" : "🥩 當日蛋白質進度", size: "xxs", weight: "bold", color: "#1E40AF", flex: 0, wrap: true },
                      { type: "text", text: `${totalPro} / ${proGoal}g (${proPercent}%)`, size: "xxs", weight: "bold", color: isProReached ? "#16A34A" : "#1E40AF", align: "end", flex: 1, wrap: true }
                    ]
                  },
                  {
                    type: "box",
                    layout: "horizontal",
                    backgroundColor: "#EFF6FF",
                    borderColor: "#000000",
                    borderWidth: "2px",
                    cornerRadius: "8px",
                    height: "12px",
                    margin: "xs",
                    contents: [
                      ...(proPercent > 0 ? [{
                        type: "box",
                        layout: "vertical",
                        backgroundColor: isProReached ? "#16A34A" : "#2563EB",
                        flex: Math.min(100, Math.max(2, proPercent)),
                        height: "100%",
                        contents: [{ type: "filler" }]
                      }] : []),
                      ...(proPercent < 100 ? [{
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#EFF6FF",
                        flex: Math.max(1, 100 - proPercent),
                        height: "100%",
                        contents: [{ type: "filler" }]
                      }] : [])
                    ]
                  }
                ]
              },
              // 2. ⚡ 每日熱量控制進度
              {
                type: "box",
                layout: "vertical",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    contents: [
                      { type: "text", text: isEn ? "⚡ Calorie Target" : "⚡ 每日熱量進度", size: "xxs", weight: "bold", color: "#71717A", flex: 0, wrap: true },
                      { type: "text", text: `${totalCal} / ${calGoal} kcal (${calPercent}%)`, size: "xxs", weight: "bold", color: isOverCal ? "#E11D48" : "#71717A", align: "end", flex: 1, wrap: true }
                    ]
                  },
                  {
                    type: "box",
                    layout: "horizontal",
                    backgroundColor: "#F4F4F5",
                    borderColor: "#000000",
                    borderWidth: "1.5px",
                    cornerRadius: "6px",
                    height: "8px",
                    margin: "xs",
                    contents: [
                      ...(calPercent > 0 ? [{
                        type: "box",
                        layout: "vertical",
                        backgroundColor: isOverCal ? "#E11D48" : (calPercent >= 90 ? "#16A34A" : "#FDE047"),
                        flex: Math.min(100, Math.max(2, calPercent)),
                        height: "100%",
                        contents: [{ type: "filler" }]
                      }] : []),
                      ...(calPercent < 100 ? [{
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#F4F4F5",
                        flex: Math.max(1, 100 - calPercent),
                        height: "100%",
                        contents: [{ type: "filler" }]
                      }] : [])
                    ]
                  }
                ]
              }
            ]
          },
          // 餐點列表框
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F8FAFC",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                contents: [
                  { type: "text", text: isEn ? (isToday ? `🍱 Logged ${allLogs.length} meals:` : `🍱 ${allLogs.length} meals on ${todayStr}:`) : (isToday ? `🍱 今日已記 ${allLogs.length} 餐：` : `🍱 該日已記 ${allLogs.length} 餐：`), size: "xs", weight: "bold", color: "#000000", flex: 3, wrap: true },
                  { type: "text", text: isEn ? "Tap meal for AI info 🔍" : "點擊餐點看 AI 詳情 🔍", size: "xxs", color: "#71717A", align: "end", flex: 3, gravity: "center", wrap: true }
                ]
              },
              ...(mealItems.length > 0 ? mealItems : [{ type: "text", text: isEn ? (isToday ? "No meals logged yet today" : "No meals logged on this date") : (isToday ? "今日尚未有飲食紀錄" : "該日尚未有飲食紀錄"), size: "xs", color: "#A1A1AA", margin: "sm", wrap: true }])
            ]
          },
          // 教練提示框
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF08A",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            contents: [
              { type: "text", text: `${isEn ? "💬 Panda Coach: " : "💬 熊貓教練："}${coachTip}`, size: "xs", color: "#000000", weight: "bold", wrap: true }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        backgroundColor: "#FAFAFA",
        contents: [
          createNeoFlexButton({
            label: isEn ? (isToday ? "📋 Manage Today's Logs" : `📋 Manage ${todayStr} Logs`) : (isToday ? "📋 管理今日紀錄" : `📋 管理 ${todayStr} 紀錄`),
            variant: "accent",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? (isToday ? "📋 Manage Today's Logs" : `📋 Manage ${todayStr} Logs`) : (isToday ? "📋 管理今日紀錄" : `📋 管理 ${todayStr} 紀錄`),
              data: JSON.stringify({ action: 'manageMeals', date: todayStr }),
              displayText: isEn ? (isToday ? "Manage Today's Logs" : `Manage ${todayStr} Logs`) : (isToday ? "管理今日紀錄" : `管理 ${todayStr} 紀錄`)
            }
          }),
          ...(!isToday ? [
            createNeoFlexButton({
              label: isEn ? `➕ Log Meal for ${todayStr}` : `➕ 補記 ${todayStr} 餐點`,
              variant: "green",
              size: "md",
              action: {
                type: "postback",
                label: isEn ? `➕ Log Meal` : `➕ 補記餐點`,
                data: JSON.stringify({ action: 'fillAddMeal', date: todayStr }),
                inputOption: "openKeyboard",
                fillInText: `補記 ${todayStr} `
              }
            })
          ] : []),
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              createNeoFlexButton({
                label: isEn ? "📅 Select Date" : "📅 查日期",
                variant: "white",
                size: "md",
                flex: 1,
                action: {
                  type: "datetimepicker",
                  label: isEn ? "Select Date" : "📅 查日期",
                  data: JSON.stringify({ action: 'pickDate' }),
                  mode: "date",
                  initial: todayStr,
                  max: getTodayDateString()
                }
              }),
              createNeoFlexButton({
                label: isEn ? "📊 7-Day Trend" : "📊 7 日週報",
                variant: "yellowLight",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "7-Day Trend" : "📊 7 日週報",
                  data: JSON.stringify({ action: 'viewWeeklyTrends' }),
                  displayText: isEn ? "7-Day Trend" : "週報"
                }
              })
            ]
          },
          // 碳水追蹤切換按鈕
          createNeoFlexButton({
            label: showCarbsFat
              ? (isEn ? "🥑 Hide Carbs & Fat" : "🥑 關閉碳水脂肪顯示")
              : (isEn ? "🍞 Track Carbs & Fat" : "🍞 開啟碳水與脂肪追蹤"),
            variant: showCarbsFat ? "secondary" : "cyanLight",
            size: "md",
            action: {
              type: "postback",
              label: showCarbsFat ? (isEn ? "Hide Carbs & Fat" : "關閉碳水脂肪") : (isEn ? "Track Carbs & Fat" : "開啟碳水追蹤"),
              data: JSON.stringify({ action: 'toggleCarbsFat' }),
              displayText: showCarbsFat ? (isEn ? "🥑 Carbs & Fat tracking OFF" : "🥑 關閉碳水脂肪追蹤") : (isEn ? "🍞 Carbs & Fat tracking ON" : "🍞 開啟碳水與脂肪追蹤")
            }
          })
        ]
      }
    }
  };
}


// ========================================================
// 🎯 3. 個人飲食目標設定卡片
// ========================================================

function generateGoalSettingFlex(info, cal, pro, wat, liffId, userGistId, lang) {
  const isEn = lang === 'en';
  const appTargetUrl = userGistId ? `https://liff.line.me/${liffId}?gistId=${userGistId}` : `https://liff.line.me/${liffId}`;

  const currentHeight = info.height || 170;
  const currentWeight = info.weight || 65;
  const currentGender = info.gender || (isEn ? "male" : "男");
  const currentGoalType = info.goal_type || (isEn ? "fat loss" : "減脂");

  return {
    type: "flex",
    altText: isEn 
      ? `🎯 Diet goals updated: ${cal} kcal / Protein ${pro}g / Water ${wat}ml`
      : `🎯 個人飲食目標已更新：${cal} kcal / 蛋白質 ${pro}g / 水分 ${wat}ml`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: info.goal_type ? `🎯 ${info.goal_type}` : (isEn ? "🎯 Goals" : "🎯 目標設定"), color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "✅ Custom Diet Goals Applied!" : "✅ 個人專屬體態目標已生效！",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          },
          {
            type: "text",
            text: info.summary || (isEn ? "Scientific Nutrition Plan" : "客製化科學營養規劃"),
            color: "#A1A1AA",
            size: "xxs",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF1F2",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🔥 Daily Cal" : "🔥 每日熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                  { type: "text", text: `${cal}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "kcal / day" : "kcal / 天", size: "xxs", color: "#881337", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥩 Protein" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                  { type: "text", text: `${pro}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "g / day" : "克 / 天", size: "xxs", color: "#1E3A8A", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#ECFEFF",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "💧 Daily Water" : "💧 每日水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                  { type: "text", text: `${wat}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "ml / day" : "ml / 天", size: "xxs", color: "#164E63", weight: "bold", wrap: true }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F8FAFC",
            borderColor: "#E2E8F0",
            borderWidth: "1px",
            cornerRadius: "10px",
            paddingAll: "10px",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                contents: [
                  { type: "text", text: isEn ? "🔬 Calorie Definition" : "🔬 熱量科學計算依據", weight: "bold", size: "xs", color: "#0F172A", flex: 1, wrap: true },
                  ...(info.activity_level ? [{ type: "text", text: `${info.activity_level}`, size: "xxs", color: "#64748B", align: "end", wrap: true }] : [])
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "xs",
                margin: "xs",
                contents: [
                  {
                    type: "box",
                    layout: "vertical",
                    backgroundColor: "#FFFFFF",
                    cornerRadius: "6px",
                    paddingAll: "6px",
                    flex: 1,
                    alignItems: "center",
                    contents: [
                      { type: "text", text: isEn ? "🧬 Basal BMR" : "🧬 基礎代謝", size: "xxs", color: "#64748B", wrap: true },
                      { type: "text", text: `${info.bmr || '-'} kcal`, size: "xs", weight: "bold", color: "#0F172A", wrap: true }
                    ]
                  },
                  {
                    type: "box",
                    layout: "vertical",
                    backgroundColor: "#FFFFFF",
                    cornerRadius: "6px",
                    paddingAll: "6px",
                    flex: 1,
                    alignItems: "center",
                    contents: [
                      { type: "text", text: isEn ? "⚡ TDEE Burn" : "⚡ 每日總消耗", size: "xxs", color: "#64748B", wrap: true },
                      { type: "text", text: `${info.tdee || '-'} kcal`, size: "xs", weight: "bold", color: "#0F172A", wrap: true }
                    ]
                  },
                  {
                    type: "box",
                    layout: "vertical",
                    backgroundColor: "#FFFFFF",
                    cornerRadius: "6px",
                    paddingAll: "6px",
                    flex: 1,
                    alignItems: "center",
                    contents: [
                      { type: "text", text: isEn ? "⚖️ Deficit/Gain" : "⚖️ 赤字/盈餘", size: "xxs", color: "#64748B", wrap: true },
                      { type: "text", text: `${info.deficit_or_surplus ? info.deficit_or_surplus.replace(/每日熱量/g, '') : (info.tdee ? `${cal - info.tdee} kcal` : '-')}`, size: "xs", weight: "bold", color: "#0F172A", wrap: true }
                    ]
                  }
                ]
              },
              ...(info.calorie_definition ? [{
                type: "text",
                text: info.calorie_definition,
                size: "xxs",
                color: "#475569",
                wrap: true,
                margin: "xs"
              }] : [])
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#ECFDF5",
            borderColor: "#A7F3D0",
            borderWidth: "1px",
            cornerRadius: "10px",
            paddingAll: "10px",
            contents: [
              {
                type: "text",
                text: isEn ? "✨ Expected Results:" : "✨ 按照目標這樣吃的預期效果：",
                weight: "bold",
                size: "xs",
                color: "#065F46",
                wrap: true
              },
              {
                type: "text",
                text: info.expected_effect || (isEn 
                  ? "Consistently maintaining this energy balance with optimal protein preserves muscle while reaching your body goal safely!" 
                  : (info.goal_type === '增肌'
                    ? "每日適度熱量盈餘配合高蛋白與阻力訓練，每週預計可穩健增加 0.2~0.3 kg 精實肌肉，避免過多體脂堆積！"
                    : (info.goal_type === '維持體態'
                      ? "熱量達到動態平衡，體重平穩不波動，能長期維持好體態與健康新陳代謝！"
                      : "每累積 7,700 kcal 赤字可消耗 1kg 純脂。依此目標規劃，預計每週穩定減脂約 0.4~0.5 kg，同時充足蛋白質能留住肌肉線條！"))),
                size: "xxs",
                color: "#047857",
                wrap: true,
                margin: "xs"
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F1F5F9",
            cornerRadius: "10px",
            paddingAll: "8px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: isEn ? "🏃 Check Your Activity Level (Affects TDEE ±500 kcal):" : "🏃 生活活動量是否相符？（影響 TDEE 達 500+ kcal）",
                size: "xxs",
                weight: "bold",
                color: "#334155",
                wrap: true
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "xs",
                contents: [
                  createNeoFlexButton({
                    label: isEn ? "Sed\n1.2" : "久坐\n1.2",
                    variant: "white",
                    size: "sm",
                    flex: 1,
                    action: {
                      type: "postback",
                      label: isEn ? "Sed 1.2" : "久坐 1.2",
                      data: JSON.stringify({ action: 'fillGoal' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn 
                        ? `Set goal ${currentHeight}cm ${currentWeight}kg ${currentGender} sedentary ${currentGoalType}`
                        : `改目標 ${currentHeight}cm ${currentWeight}kg ${currentGender} 久坐少動 ${currentGoalType}`
                    }
                  }),
                  createNeoFlexButton({
                    label: isEn ? "Light\n1.38" : "輕度\n1.38",
                    variant: "white",
                    size: "sm",
                    flex: 1,
                    action: {
                      type: "postback",
                      label: isEn ? "Light 1.38" : "輕度 1.38",
                      data: JSON.stringify({ action: 'fillGoal' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn 
                        ? `Set goal ${currentHeight}cm ${currentWeight}kg ${currentGender} light activity ${currentGoalType}`
                        : `改目標 ${currentHeight}cm ${currentWeight}kg ${currentGender} 輕度活動 ${currentGoalType}`
                    }
                  }),
                  createNeoFlexButton({
                    label: isEn ? "Mod\n1.55" : "中度\n1.55",
                    variant: "white",
                    size: "sm",
                    flex: 1,
                    action: {
                      type: "postback",
                      label: isEn ? "Mod 1.55" : "中度 1.55",
                      data: JSON.stringify({ action: 'fillGoal' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn 
                        ? `Set goal ${currentHeight}cm ${currentWeight}kg ${currentGender} moderate exercise ${currentGoalType}`
                        : `改目標 ${currentHeight}cm ${currentWeight}kg ${currentGender} 中度運動 ${currentGoalType}`
                    }
                  }),
                  createNeoFlexButton({
                    label: isEn ? "Heavy\n1.73" : "高強\n1.73",
                    variant: "white",
                    size: "sm",
                    flex: 1,
                    action: {
                      type: "postback",
                      label: isEn ? "Heavy 1.73" : "高強 1.73",
                      data: JSON.stringify({ action: 'fillGoal' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn 
                        ? `Set goal ${currentHeight}cm ${currentWeight}kg ${currentGender} heavy exercise ${currentGoalType}`
                        : `改目標 ${currentHeight}cm ${currentWeight}kg ${currentGender} 高強度運動 ${currentGoalType}`
                    }
                  })
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF9C3",
            cornerRadius: "10px",
            paddingAll: "10px",
            contents: [
              { type: "text", text: isEn ? "🐼 Panda Coach Advice:" : "🐼 熊貓教練體態變化建議：", size: "xs", color: "#713F12", weight: "bold", wrap: true },
              {
                type: "text",
                text: (isEn && /[\u4e00-\u9fa5]/.test(info.panda_advice || '')) 
                  ? "Based on your body stats and goal, your daily targets are calibrated. Drink plenty of water and stay consistent! 🐼💪"
                  : (info.panda_advice || (isEn ? "Stay consistent! Panda Coach will guide you to your ideal body shape!" : "持之以恆記錄飲食，熊貓教練會陪您一起達成理想身材！")),
                size: "xs",
                color: "#18181B",
                wrap: true,
                margin: "xs"
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "🎯 View Goals & Progress" : "🎯 查看個人目標進度",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Goals Progress" : "目標進度",
              uri: appTargetUrl
            }
          }),
          createNeoFlexButton({
            label: isEn ? "✏️ Custom Target" : "✏️ 填入輸入框自訂調整",
            variant: "white",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "✏️ Custom Target" : "✏️ 填入輸入框自訂調整",
              data: JSON.stringify({ action: 'fillGoal' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? `Set goal ${cal}cal ${pro}pro ${wat}water` : `改目標 ${cal}卡 ${pro}蛋 ${wat}水`
            }
          })
        ]
      }
    }
  };
}

function generateGoalGuideFlex(userId, liffId, userGistId, lang) {
  const isEn = lang === 'en';
  const appTargetUrl = userGistId ? `https://liff.line.me/${liffId}?tab=goals&gistId=${userGistId}` : `https://liff.line.me/${liffId}?tab=goals`;

  return {
    type: "flex",
    altText: isEn 
      ? "🎯 Smart Diet Goals: Tell coach your height, weight, activity & goals!"
      : "🎯 AI 智能體態目標推薦導引：告訴教練身材、活動量與目標，自動規劃！",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: isEn ? "🪄 Smart Goals" : "🪄 AI 智能推薦", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "🎯 Smart Diet Goal Recommendation" : "🎯 AI 體態目標自動推薦",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          },
          {
            type: "text",
            text: isEn ? "No need to calculate calories! AI plans it for you" : "不需要自己算熱量！告訴教練身材與活動量，AI 自動規劃",
            color: "#A1A1AA",
            size: "xxs",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF9C3",
            cornerRadius: "10px",
            paddingAll: "10px",
            borderColor: "#000000",
            borderWidth: "1px",
            contents: [
              {
                type: "text",
                text: isEn ? "💡 What is Smart Goal Recommendation?" : "💡 什麼是智能推薦？",
                weight: "bold",
                size: "xs",
                color: "#854D0E",
                wrap: true
              },
              {
                type: "text",
                text: isEn 
                  ? "Tell Panda Coach your height, weight, gender, activity level & goal. AI calculates your BMR/TDEE and plans the perfect calorie balance, protein, and water targets!"
                  : "只要告訴熊貓教練您的【身高、體重、性別、活動量與期望目標】，AI 將依據醫學 BMR/TDEE 公式，自動規劃每日熱量赤字/盈餘、蛋白質與飲水建議！",
                size: "xxs",
                color: "#713F12",
                wrap: true,
                margin: "xs"
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F1F5F9",
            cornerRadius: "10px",
            paddingAll: "10px",
            borderColor: "#CBD5E1",
            borderWidth: "1px",
            contents: [
              {
                type: "text",
                text: isEn ? "❓ Why Activity Level Matters?" : "❓ 為什麼活動量至關重要？",
                weight: "bold",
                size: "xs",
                color: "#0F172A",
                wrap: true
              },
              {
                type: "text",
                text: isEn 
                  ? "BMR is your baseline burn at rest. TDEE = BMR × Activity Factor. A sedentary office worker vs. an active lifter can differ by 500-800+ kcal daily! Specifying activity ensures accurate targets."
                  : "BMR 是整天躺著不動的消耗，而 TDEE = BMR × 活動係數。相同身材的上班族 (久坐 1.2) 與規律重訓者 (中度 1.55)，每日消耗可差 500~800 kcal！如果不考慮活動量，減脂容易餓垮掉肌，增肌容易吃不夠。",
                size: "xxs",
                color: "#334155",
                wrap: true,
                margin: "xs"
              },
              {
                type: "text",
                text: isEn 
                  ? "🏃 4 Activity Levels:\n• Sedentary (1.2): Desk job, little exercise\n• Light (1.375): 1-3 days light exercise/walk\n• Moderate (1.55): 3-5 days workout/training\n• Heavy (1.725): 6-7 days intense/labor"
                  : "🏃 4 大活動量對照：\n• 🪑 久坐少動 (×1.2)：整天坐著辦公、無規律運動\n• 🚶 輕度活動 (×1.375)：每週運動1-3天、常走動\n• 🏋️ 中度運動 (×1.55)：每週運動重訓3-5天\n• 🔥 高強運動 (×1.725)：每週運動6-7天或體力勞工",
                size: "xxs",
                color: "#475569",
                wrap: true,
                margin: "xs"
              }
            ]
          },
          {
            type: "text",
            text: isEn ? "👇 Tap quick presets below to auto-fill:" : "👇 點擊下方快速範例，帶入後微調送出：",
            weight: "bold",
            size: "xs",
            color: "#000000",
            wrap: true
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#DCFCE7",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingTop: "9px",
                paddingBottom: "9px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "postback",
                  label: isEn ? "Female Cut" : "🏃‍♀️ 女生減脂",
                  data: JSON.stringify({ action: 'fillGoal' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? "Set goal 160cm 52kg female light activity fat loss" : "改目標 160cm 52kg 女 輕度活動 減脂"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "🏃‍♀️ Female Cut" : "🏃‍♀️ 女生減脂",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FEF08A",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingTop: "9px",
                paddingBottom: "9px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "postback",
                  label: isEn ? "Male Cut" : "🥗 男生減脂",
                  data: JSON.stringify({ action: 'fillGoal' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? "Set goal 175cm 75kg male light activity fat loss" : "改目標 175cm 75kg 男 輕度活動 減脂"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "🥗 Male Cut" : "🥗 男生減脂",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingTop: "9px",
                paddingBottom: "9px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "postback",
                  label: isEn ? "Male Bulk" : "💪 男生增肌",
                  data: JSON.stringify({ action: 'fillGoal' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? "Set goal 175cm 68kg male moderate exercise muscle gain" : "改目標 175cm 68kg 男 中度運動 增肌"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "💪 Male Bulk" : "💪 男生增肌",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#F3E8FF",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingTop: "9px",
                paddingBottom: "9px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "postback",
                  label: isEn ? "Maintain" : "🧘 維持體態",
                  data: JSON.stringify({ action: 'fillGoal' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? "Set goal 165cm 55kg female sedentary maintenance" : "改目標 165cm 55kg 女 久坐少動 維持體態"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "🧘 Maintain" : "🧘 維持體態",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "⚙️ Open Diary Goal Settings" : "⚙️ 開啟個人飲食日記設定",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Goal Settings" : "目標設定",
              uri: appTargetUrl
            }
          })
        ]
      }
    }
  };
}

function generateCurrentGoalFlex(userId, goals, liffId, userGistId, lang) {
  const isEn = lang === 'en';
  const cal = goals.calories || 2000;
  const pro = goals.protein || 100;
  const wat = goals.water || 2500;
  const appTargetUrl = userGistId ? `https://liff.line.me/${liffId}?tab=goals&gistId=${userGistId}` : `https://liff.line.me/${liffId}?tab=goals`;

  return {
    type: "flex",
    altText: isEn 
      ? `🎯 Current Daily Targets: ${cal} kcal / Protein ${pro}g / Water ${wat}ml`
      : `🎯 目前每日飲食目標：${cal} kcal / 蛋白質 ${pro}g / 水分 ${wat}ml`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: isEn ? "🎯 Current Goals" : "🎯 目前設定目標", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "🎯 Your Daily Nutrition Targets" : "🎯 您的每日營養目標進度",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF1F2",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🔥 Daily Cal" : "🔥 每日熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                  { type: "text", text: `${cal}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "kcal / day" : "kcal / 天", size: "xxs", color: "#881337", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥩 Protein" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                  { type: "text", text: `${pro}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "g / day" : "克 / 天", size: "xxs", color: "#1E3A8A", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#ECFEFF",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "💧 Daily Water" : "💧 每日水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                  { type: "text", text: `${wat}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "ml / day" : "ml / 天", size: "xxs", color: "#164E63", weight: "bold", wrap: true }
                ]
              }
            ]
          },
          ...(goals.show_carbs_fat ? [{
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF7ED",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🍞 Daily Carbs" : "🍞 每日碳水", size: "xxs", color: "#EA580C", weight: "bold", wrap: true },
                  { type: "text", text: `${goals.carbs || 200}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "g / day" : "克 / 天", size: "xxs", color: "#9A3412", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#F0FDF4",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥑 Daily Fat" : "🥑 每日脂肪", size: "xxs", color: "#16A34A", weight: "bold", wrap: true },
                  { type: "text", text: `${goals.fat || 60}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: isEn ? "g / day" : "克 / 天", size: "xxs", color: "#166534", weight: "bold", wrap: true }
                ]
              }
            ]
          }] : []),
          {
            type: "box",
            layout: "horizontal",
            backgroundColor: goals.fasting_enabled ? "#FEF3C7" : "#F4F4F5",
            borderColor: "#000000",
            borderWidth: "2px",
            cornerRadius: "10px",
            paddingAll: "10px",
            alignItems: "center",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                contents: [
                  {
                    type: "text",
                    text: isEn ? "⏰ Eating Window (16:8)" : "⏰ 16:8 進食窗口",
                    size: "xs",
                    weight: "bold",
                    color: "#000000",
                    wrap: true
                  },
                  {
                    type: "text",
                    text: goals.fasting_enabled 
                      ? `${goals.fasting_start || '12:00'} ~ ${goals.fasting_end || '20:00'}` 
                      : (isEn ? "Not enabled (tap Settings to turn on)" : "未開啟 (點擊設定開啟輕斷食)"),
                    size: "xxs",
                    color: "#71717A",
                    margin: "xs",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: goals.fasting_enabled ? "#16A34A" : "#71717A",
                cornerRadius: "10px",
                width: isEn ? "52px" : "44px",
                height: "20px",
                alignItems: "center",
                justifyContent: "center",
                contents: [
                  {
                    type: "text",
                    text: goals.fasting_enabled ? (isEn ? "ACTIVE" : "已開啟") : (isEn ? "OFF" : "未開啟"),
                    size: "xxs",
                    color: "#FFFFFF",
                    weight: "bold",
                    align: "center",
                    gravity: "center",
                    wrap: true
                  }
                ]
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "⚙️ Open Diary Goal Settings" : "⚙️ 開啟個人飲食日記設定",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Goal Settings" : "目標設定",
              uri: appTargetUrl
            }
          }),
          createNeoFlexButton({
            label: isEn ? "🪄 Smart Goal Recommendations" : "🪄 依身材智能推薦目標",
            variant: "white",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "🪄 Smart Goal Recommendations" : "🪄 依身材智能推薦目標",
              data: JSON.stringify({ action: 'goalGuide' }),
              displayText: isEn ? "Smart Goals" : "設定目標"
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// 📈 4. 7 日飲食趨勢與歷史週報卡片
// ========================================================

function generateWeeklyTrendsFlex(userId, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';

  const daysData = getRecentDaysLogs(userId, 7, props, userGistId);
  const goals = getUserGoals(userId, props, userGistId);
  const goalCal = Number(goals.calories) || 2000;
  const goalPro = Number(goals.protein) || 100;

  let totalCalSum = 0;
  let totalProSum = 0;
  let loggedDaysCount = 0;

  daysData.forEach(d => {
    if (d.totalCal > 0) {
      totalCalSum += d.totalCal;
      totalProSum += d.totalPro;
      loggedDaysCount++;
    }
  });

  const avgCal = loggedDaysCount > 0 ? Math.round(totalCalSum / loggedDaysCount) : 0;
  const avgPro = loggedDaysCount > 0 ? Math.round(totalProSum / loggedDaysCount) : 0;

  const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const chartRows = daysData.map(d => {
    const isToday = d.date === getTodayDateString();
    const pct = goalCal > 0 ? Math.min(100, Math.round((d.totalCal / goalCal) * 100)) : 0;
    
    let barColor = "#10B981"; // 理想綠
    if (d.totalCal === 0) {
      barColor = "#E4E4E7"; // 無紀錄
    } else if (d.totalCal > goalCal * 1.15) {
      barColor = "#F43F5E"; // 超標紅
    } else if (d.totalCal < goalCal * 0.7) {
      barColor = "#F59E0B"; // 偏低黃
    }

    let dayLabel = d.dayOfWeek;
    if (isEn) {
      try {
        const dObj = new Date(d.date + "T00:00:00+08:00");
        dayLabel = weekdaysEn[dObj.getDay()];
      } catch (e) {}
    }

    return {
      type: "box",
      layout: "horizontal",
      alignItems: "center",
      spacing: "sm",
      margin: "xs",
      contents: [
        {
          type: "text",
          text: `${dayLabel} ${d.displayDate}${isToday ? '★' : ''}`,
          size: "xs",
          color: isToday ? "#000000" : "#52525B",
          weight: isToday ? "bold" : "regular",
          flex: 3,
          wrap: true
        },
        {
          type: "box",
          layout: "vertical",
          backgroundColor: "#F4F4F5",
          cornerRadius: "6px",
          height: "12px",
          flex: 4,
          contents: [
            {
              type: "box",
              layout: "vertical",
              backgroundColor: barColor,
              cornerRadius: "6px",
              height: "12px",
              width: `${Math.max(6, pct)}%`,
              contents: [{ type: "filler" }]
            }
          ]
        },
        {
          type: "text",
          text: d.totalCal > 0 ? `${d.totalCal} kcal` : "-",
          size: "xs",
          weight: "bold",
          color: isToday ? "#E11D48" : "#18181B",
          align: "end",
          flex: 5,
          wrap: true
        }
      ]
    };
  });

  return {
    type: "flex",
    altText: isEn ? `📈 7-Day Nutrition Trend: Avg ${avgCal} kcal / day` : `📈 7 日飲食趨勢週報：平均每日 ${avgCal} kcal`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: isEn ? "7-Day Trend" : "7 日趨勢週報", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "📈 Weekly Calorie & Habit Report" : "📈 近 7 日飲食節奏與目標達成",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF1F2",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🔥 7-Day Avg Cal" : "🔥 7 日平均熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                  { type: "text", text: `${avgCal}`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: `kcal / ${goalCal}`, size: "xxs", color: "#881337", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                cornerRadius: "10px",
                paddingAll: "8px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥩 7-Day Avg Pro" : "🥩 7 日平均蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                  { type: "text", text: `${avgPro}g`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                  { type: "text", text: `/ ${goalPro}g`, size: "xxs", color: "#71717A", weight: "bold", wrap: true }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FFFFFF",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            spacing: "xs",
            contents: [
              { type: "text", text: isEn ? "📊 Daily Calorie Trajectory:" : "📊 每日熱量水平長條圖：", size: "xs", weight: "bold", color: "#000000", wrap: true },
              ...chartRows
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📊 View Today's Summary" : "📊 查看今日總結",
            variant: "black",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "📊 View Today's Summary" : "📊 查看今日總結",
              data: JSON.stringify({ action: 'save' }),
              displayText: isEn ? "Daily Summary" : "今日總結"
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// ⚖️ 4.1 體重記錄確認卡片 (Weight Confirm Flex)
// ========================================================

function generateWeightConfirmFlex(userId, weightData, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const weight = weightData.weight || 0;
  const diff = weightData.diff !== undefined ? weightData.diff : 0;
  const prevWeight = weightData.prevWeight;
  const webUrl = liffId ? `https://liff.line.me/${liffId}?tab=weight` : 'https://winnie-lin.space/daily-diet/?tab=weight';

  let diffBadgeText = isEn ? "✨ Initial Record" : "✨ 初始記錄";
  let diffColor = "#2563EB";
  let diffBg = "#EFF6FF";
  if (prevWeight !== null && prevWeight !== undefined) {
    if (diff < 0) {
      diffBadgeText = isEn ? `📉 Down ${Math.abs(diff)} kg` : `📉 較前次 ↓ ${Math.abs(diff)} kg`;
      diffColor = "#059669";
      diffBg = "#ECFDF5";
    } else if (diff > 0) {
      diffBadgeText = isEn ? `📈 Up ${diff} kg` : `📈 較前次 ↑ ${diff} kg`;
      diffColor = "#DC2626";
      diffBg = "#FEF2F2";
    } else {
      diffBadgeText = isEn ? "⚖️ Maintained" : "⚖️ 與前次持平";
      diffColor = "#4B5563";
      diffBg = "#F3F4F6";
    }
  }

  return {
    type: "flex",
    altText: isEn ? `⚖️ Weight Logged: ${weight} kg` : `⚖️ 體重記錄成功：${weight} kg`,
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: "#10B981",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: isEn ? "⚖️ Weight Tracker" : "⚖️ 體重打卡記錄",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "18px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            alignItems: "center",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: `${weight}`,
                size: "4xl",
                weight: "bold",
                color: "#000000",
                wrap: true
              },
              {
                type: "text",
                text: "kg (公斤)",
                size: "xs",
                color: "#71717A",
                weight: "bold",
                wrap: true
              }
            ]
          },
          {
            type: "box",
            layout: "horizontal",
            justifyContent: "center",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: diffBg,
                cornerRadius: "8px",
                paddingStart: "10px",
                paddingEnd: "10px",
                paddingTop: "4px",
                paddingBottom: "4px",
                contents: [
                  {
                    type: "text",
                    text: diffBadgeText,
                    size: "xs",
                    color: diffColor,
                    weight: "bold",
                    wrap: true
                  }
                ]
              }
            ]
          },
          {
            type: "text",
            text: isEn 
              ? "🐼 Panda Coach: Regular tracking keeps your metabolism transparent! Keep up the great work!"
              : "🐼 熊貓教練：「穩定追蹤體重是控制體態最關鍵的習慣！早晨空腹測量最準確喔 ✨」",
            size: "xxs",
            color: "#52525B",
            wrap: true,
            margin: "sm"
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📈 View Weight Trend" : "📈 查看體重與體態曲線",
            variant: "accent",
            size: "md",
            action: {
              type: "message",
              label: isEn ? "Weight Trend" : "體重趨勢",
              text: isEn ? "weight chart" : "體重紀錄"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "💩 Log Bowel Movement" : "💩 順便記排便打卡",
            variant: "white",
            size: "md",
            action: {
              type: "message",
              label: isEn ? "Log Poop" : "記排便",
              text: "💩"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "📈 View Personal Trends" : "📈 查看個人趨勢圖表",
            variant: "black",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "View Chart" : "趨勢圖表",
              uri: webUrl
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// 💩 4.2 排便打卡確認卡片 (Poop Confirm Flex)
// ========================================================

function generatePoopConfirmFlex(userId, poopData, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const elapsedHours = poopData.elapsedHours;
  const webUrl = liffId ? `https://liff.line.me/${liffId}?tab=weight` : 'https://winnie-lin.space/daily-diet/?tab=weight';

  let intervalText = isEn ? "✨ First Log Recorded Today" : "✨ 今日排便打卡成功！";
  if (elapsedHours !== null && elapsedHours !== undefined) {
    intervalText = isEn 
      ? `⏱️ Approx. ${elapsedHours} hrs since last log` 
      : `⏱️ 距離前次排便約 ${elapsedHours} 小時`;
  }

  const persona = getUserPersona(userId, props, userGistId);
  let coachQuote = "🐼「腸道通順代表腸道菌叢與代謝健康運作中，棒棒的！✨」";
  if (isEn) {
    coachQuote = "🐼 \"Great gut motility means a healthy microbiome and high metabolic rate! Keep drinking water! ✨\"";
  } else if (persona === 'tsundere') {
    coachQuote = "🐼「哼！排便通順是基本的好嗎！今天水要給我喝足、蔬菜多吃點，保持下去！✨」";
  } else if (persona === 'hardcore') {
    coachQuote = "🐼「體內代謝障礙排除！戰鬥循環持續全開，多喝溫水保持強健體態！🔥」";
  }

  return {
    type: "flex",
    altText: isEn ? "💩 Bowel Movement Logged!" : "💩 排便打卡成功！",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: "#FEF3C7",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: isEn ? "💩 Gut Health Tracker" : "💩 腸道排便打卡",
            color: "#92400E",
            weight: "bold",
            size: "md",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "18px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            alignItems: "center",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "💩",
                size: "4xl"
              },
              {
                type: "text",
                text: isEn ? "Logged Successfully!" : "順暢打卡成功！",
                size: "md",
                weight: "bold",
                color: "#000000",
                wrap: true
              },
              {
                type: "text",
                text: intervalText,
                size: "xs",
                color: "#059669",
                weight: "bold",
                wrap: true
              }
            ]
          },
          {
            type: "text",
            text: coachQuote,
            size: "xxs",
            color: "#52525B",
            wrap: true,
            margin: "sm"
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📊 View Health Chart" : "📊 查看體態紀錄與趨勢",
            variant: "accent",
            size: "md",
            action: {
              type: "message",
              label: isEn ? "Trend Chart" : "體態紀錄",
              text: isEn ? "weight chart" : "體重紀錄"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "⚖️ Log Weight" : "⚖️ 順便記錄體重",
            variant: "white",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "Log Weight" : "記體重",
              data: JSON.stringify({ action: 'promptWeight' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? "Weight 60.0" : "體重 60.0"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "📈 View Personal Trends" : "📈 查看個人趨勢圖表",
            variant: "black",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "View Chart" : "趨勢圖表",
              uri: webUrl
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// 📈 4.3 體重與排便雙軌趨勢圖表卡片 (Weight & Poop Chart Flex)
// ========================================================

function generateWeightPoopChartFlex(userId, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const webUrl = liffId ? `https://liff.line.me/${liffId}?tab=weight` : 'https://winnie-lin.space/daily-diet/?tab=weight';

  const weightHistory = getUserWeightHistory(userId, 14, props, userGistId);
  const poopHistory = getUserPoopHistory(userId, 14, props, userGistId);

  // 產生近 10 天日期陣列 (由舊至新)
  const daysCount = 10;
  const dateList = [];
  const now = new Date();
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    dateList.push(getTodayDateString(d));
  }

  const weightMap = {};
  weightHistory.forEach(w => {
    if (w.date) weightMap[w.date] = w.weight;
  });

  const poopDates = new Set();
  poopHistory.forEach(p => {
    if (p.date) poopDates.add(p.date);
    else if (p.timestamp) poopDates.add(getTodayDateString(new Date(p.timestamp)));
  });

  const labels = [];
  const chartWeights = [];
  let latestWeight = null;
  let firstWeight = null;

  dateList.forEach(d => {
    labels.push(d.slice(5).replace('-', '/'));
    const w = weightMap[d];
    if (w !== undefined && w !== null && Number(w) > 0) {
      const num = Number(w);
      chartWeights.push(num);
      if (firstWeight === null) firstWeight = num;
      latestWeight = num;
    } else {
      chartWeights.push(null);
    }
  });

  // 若目前沒有記錄到任何體重，回傳溫馨引導卡片
  if (latestWeight === null) {
    return {
      type: "flex",
      altText: isEn ? "⚖️ No weight logs yet" : "⚖️ 尚未有體重記錄",
      contents: {
        type: "bubble",
        size: "kilo",
        header: {
          type: "box",
          layout: "horizontal",
          backgroundColor: "#FDE047",
          paddingAll: "16px",
          contents: [
            {
              type: "text",
              text: isEn ? "⚖️ Weight & Gut Tracker" : "⚖️ 體重與排便健康追蹤",
              weight: "bold",
              color: "#000000",
              size: "md",
              wrap: true
            }
          ]
        },
        body: {
          type: "box",
          layout: "vertical",
          spacing: "md",
          paddingAll: "18px",
          contents: [
            {
              type: "text",
              text: isEn 
                ? "You haven't logged any weight yet!\nType \"weight 65\" or tap below to start tracking your body transformation 🐼✨"
                : "您目前尚未記錄過體重喔！\n直接輸入「體重 65」或點擊下方按鈕，即可開始繪製您的體態曲線 🐼✨",
              size: "sm",
              wrap: true,
              color: "#3F3F46"
            }
          ]
        },
        footer: {
          type: "box",
          layout: "vertical",
          spacing: "sm",
          paddingAll: "14px",
          contents: [
            createNeoFlexButton({
              label: isEn ? "⚖️ Log Weight Now" : "⚖️ 輸入體重打卡",
              variant: "accent",
              size: "md",
              action: {
                type: "postback",
                label: isEn ? "Log Weight" : "記體重",
                data: JSON.stringify({ action: 'promptWeight' }),
                inputOption: "openKeyboard",
                fillInText: isEn ? "Weight 60.0" : "體重 60.0"
              }
            }),
            createNeoFlexButton({
              label: isEn ? "💩 Log Bowel Movement" : "💩 記錄排便",
              variant: "white",
              size: "md",
              action: {
                type: "message",
                label: isEn ? "Log Poop" : "記排便",
                text: "💩"
              }
            }),
            createNeoFlexButton({
              label: isEn ? "📈 View Personal Trends" : "📈 查看個人趨勢圖表",
              variant: "black",
              size: "md",
              action: {
                type: "uri",
                label: isEn ? "View Chart" : "趨勢圖表",
                uri: webUrl
              }
            })
          ]
        }
      }
    };
  }

  // 計算體重淨增減
  const weightChange = (firstWeight !== null && latestWeight !== null) 
    ? Number((latestWeight - firstWeight).toFixed(1)) 
    : 0;

  // 計算近期排便總次數
  const recentPoopCount = poopHistory.length;

  // 構建 QuickChart API 圖表 URL
  const chartConfig = {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: isEn ? 'Weight (kg)' : '體重 (kg)',
          data: chartWeights,
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          fill: true,
          tension: 0.35,
          pointRadius: 5,
          pointBackgroundColor: '#10B981',
          pointBorderColor: '#000000',
          pointBorderWidth: 1.5,
          spanGaps: true
        }
      ]
    },
    options: {
      legend: { display: false },
      title: {
        display: true,
        text: isEn ? '⚖️ Weight Trend (Past 10 Days)' : '⚖️ 近 10 日體重走勢 (kg)',
        fontSize: 13,
        fontColor: '#18181B'
      },
      layout: {
        padding: { left: 10, right: 15, top: 10, bottom: 5 }
      },
      scales: {
        yAxes: [{
          ticks: {
            fontColor: '#71717A',
            fontSize: 11,
            precision: 1
          },
          gridLines: { color: '#F4F4F5' }
        }],
        xAxes: [{
          ticks: {
            fontColor: '#71717A',
            fontSize: 10
          },
          gridLines: { display: false }
        }]
      }
    }
  };

  const quickChartUrl = `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=500&h=260&bkg=%23FFFFFF&devicePixelRatio=2`;

  // 構建近 7 日排便標記行
  const recent7Days = dateList.slice(-7);
  const poopIndicatorBoxes = recent7Days.map(d => {
    const hasPoop = poopDates.has(d);
    const label = d.slice(5).replace('-', '/');
    return {
      type: "box",
      layout: "vertical",
      alignItems: "center",
      spacing: "none",
      flex: 1,
      contents: [
        {
          type: "text",
          text: hasPoop ? "💩" : "·",
          size: hasPoop ? "md" : "xl",
          color: hasPoop ? "#000000" : "#D4D4D8",
          align: "center"
        },
        {
          type: "text",
          text: label,
          size: "xxs",
          color: "#71717A",
          align: "center",
          wrap: true
        }
      ]
    };
  });

  let changeColor = "#059669";
  let changeText = isEn ? `📉 ${weightChange} kg` : `📉 減輕 ${Math.abs(weightChange)} kg`;
  if (weightChange > 0) {
    changeColor = "#DC2626";
    changeText = isEn ? `📈 +${weightChange} kg` : `📈 增加 +${weightChange} kg`;
  } else if (weightChange === 0) {
    changeColor = "#4B5563";
    changeText = isEn ? `⚖️ Flat (0 kg)` : `⚖️ 走勢持平`;
  }

  return {
    type: "flex",
    altText: isEn ? `📈 Weight Trend: ${latestWeight} kg` : `📈 體重與排便紀錄：最新 ${latestWeight} kg`,
    contents: {
      type: "bubble",
      size: "mega",
      hero: {
        type: "image",
        url: quickChartUrl,
        size: "full",
        aspectRatio: "20:11",
        aspectMode: "cover"
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#ECFDF5",
                cornerRadius: "10px",
                paddingAll: "10px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "⚖️ Latest Weight" : "⚖️ 最新體重", size: "xs", color: "#059669", weight: "bold", wrap: true },
                  { type: "text", text: `${latestWeight} kg`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FEF3C7",
                cornerRadius: "10px",
                paddingAll: "10px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "💩 7-Day Poop" : "💩 近期排便", size: "xs", color: "#92400E", weight: "bold", wrap: true },
                  { type: "text", text: isEn ? `${recentPoopCount} times` : `${recentPoopCount} 次`, size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "horizontal",
            backgroundColor: "#F8FAFC",
            borderColor: "#E2E8F0",
            borderWidth: "1px",
            cornerRadius: "10px",
            paddingStart: "12px",
            paddingEnd: "12px",
            paddingTop: "9px",
            paddingBottom: "9px",
            alignItems: "center",
            contents: [
              {
                type: "text",
                text: isEn ? "📈 10-Day Trend" : "📈 近 10 日走勢變化",
                size: "xs",
                weight: "bold",
                color: "#475569",
                flex: 1,
                wrap: true
              },
              {
                type: "text",
                text: changeText,
                size: "xs",
                weight: "bold",
                color: changeColor,
                align: "end",
                flex: 0,
                wrap: true
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FAFAFA",
            cornerRadius: "10px",
            paddingAll: "8px",
            borderColor: "#E4E4E7",
            borderWidth: "1px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: isEn ? "💩 Past 7 Days Bowel Movement:" : "💩 近 7 日排便標記：",
                size: "xxs",
                color: "#71717A",
                weight: "bold",
                wrap: true
              },
              {
                type: "box",
                layout: "horizontal",
                contents: poopIndicatorBoxes
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📈 View Personal Trends" : "📈 查看個人趨勢圖表",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "View Chart" : "趨勢圖表",
              uri: webUrl
            }
          }),
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              createNeoFlexButton({
                label: isEn ? "⚖️ Log Weight" : "⚖️ 記體重",
                variant: "white",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "Weight" : "記體重",
                  data: JSON.stringify({ action: 'promptWeight' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? `Weight ${latestWeight || '60.0'}` : `體重 ${latestWeight || '60.0'}`
                }
              }),
              createNeoFlexButton({
                label: isEn ? "💩 Log Poop" : "💩 記排便",
                variant: "white",
                size: "sm",
                flex: 1,
                action: {
                  type: "message",
                  label: isEn ? "Poop" : "記排便",
                  text: "💩"
                }
              })
            ]
          }
        ]
      }
    }
  };
}

// ========================================================
// 📋 5. 餐點管理清單卡片 (支援修改/刪除/清空)
// ========================================================

// ========================================================
// 📋 5. 餐點管理卡片 (paginated, each bubble <= 8 logs)
// ========================================================

function generateManageMealsFlex(userId, targetDateStr, liffId, userGistId, props, lang, page) {
  if (!props) props = PropertiesService.getScriptProperties();
  const todayStr = targetDateStr || getTodayDateString();
  const isToday = todayStr === getTodayDateString();
  const allLogs = getTodayLogs(userId, todayStr, props, userGistId);
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const favorites = getUserFavorites(userId, props, userGistId);
  const goals = getUserGoals(userId, props, userGistId);
  const showCarbsFat = !!goals.show_carbs_fat;

  // 每頁最多 8 筆，單 Bubble 約 15-22 KB，遠低於 LINE 30 KB 上限
  const PAGE_SIZE = 8;
  const totalLogs = allLogs.length;
  const totalPages = Math.max(1, Math.ceil(totalLogs / PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pageLogs = allLogs.slice(startIdx, startIdx + PAGE_SIZE);

  let totalCal = 0;
  allLogs.forEach(function(l) { totalCal += Number(l.calories) || 0; });

  function buildPageBubble(logsSlice, pageNum) {
    var mealBoxes = [];

    if (logsSlice.length === 0) {
      mealBoxes.push({
        type: "box", layout: "vertical",
        backgroundColor: "#FFFFFF", cornerRadius: "14px",
        borderColor: "#000000", borderWidth: "2px",
        paddingAll: "16px", alignItems: "center", spacing: "md",
        contents: [
          { type: "text", text: isEn ? "No meals logged on this date \uD83D\uDC3C" : "\u8A72\u65E5\u671F\u5C1A\u672A\u6709\u4EFB\u4F55\u98F2\u98DF\u7D00\u9304 \uD83D\uDC3C", size: "xs", color: "#71717A", weight: "bold", wrap: true },
          createNeoFlexButton({
            label: isEn ? (isToday ? "\u2795 Log Meal" : ("\u2795 Log Meal for " + todayStr)) : (isToday ? "\u2795 \u8A18\u9304\u4ECA\u65E5\u9910\u9ede" : ("\u2795 \u88DC\u8A18 " + todayStr + " \u9910\u9ede")),
            variant: "green", size: "md",
            action: {
              type: "postback", label: isEn ? "\u2795 Log Meal" : "\u2795 \u88DC\u8A18\u9910\u9ede",
              data: JSON.stringify({ action: 'fillAddMeal', date: todayStr }),
              inputOption: "openKeyboard",
              fillInText: isToday ? "\u8A18 " : ("\u88DC\u8A18 " + todayStr + " ")
            }
          })
        ]
      });
    } else {
      logsSlice.forEach(function(log, i) {
        var globalIdx = startIdx + i;
        var dishName = log.dish_name || (isEn ? 'Meal' : '\u9910\u9ede');
        var cleanDishName = dishName.replace(/^[0-9]+(?:\.[0-9]+)?(?:\u500D\u7684|x\s*)/i, '').replace(/\s*\(.*\u500D.*\u4EFD\u91CF\)/g, '').trim();
        var isFav = favorites.some(function(f) {
          var fName = String(f.dish_name || '').trim();
          return fName === cleanDishName || fName === dishName;
        });
        var timeText = log.time || '';
        if (!timeText && log.timestamp) {
          try { timeText = Utilities.formatDate(new Date(Number(log.timestamp)), "Asia/Taipei", "HH:mm"); } catch (e) {}
        }

        var chipRow = [
          { type: "box", layout: "horizontal", backgroundColor: "#FFF1F2", cornerRadius: "6px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", contents: [{ type: "text", text: "\uD83D\uDD25 " + log.calories + " kcal", size: "xxs", color: "#E11D48", weight: "bold", wrap: true }] },
          { type: "box", layout: "horizontal", backgroundColor: "#EFF6FF", cornerRadius: "6px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", contents: [{ type: "text", text: "\uD83E\uDD69 " + log.protein + "g", size: "xxs", color: "#2563EB", weight: "bold", wrap: true }] },
          { type: "box", layout: "horizontal", backgroundColor: "#ECFEFF", cornerRadius: "6px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", contents: [{ type: "text", text: "\uD83D\uDCA7 " + (log.water || 0) + "ml", size: "xxs", color: "#0891B2", weight: "bold", wrap: true }] }
        ];

        var extraChips = [];
        if (showCarbsFat && (Number(log.carbs) > 0 || Number(log.fat) > 0)) {
          var row2 = [];
          if (Number(log.carbs) > 0) row2.push({ type: "box", layout: "horizontal", backgroundColor: "#FFF7ED", cornerRadius: "6px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", contents: [{ type: "text", text: "\uD83C\uDF5E " + log.carbs + "g", size: "xxs", color: "#C2410C", weight: "bold", wrap: true }] });
          if (Number(log.fat) > 0) row2.push({ type: "box", layout: "horizontal", backgroundColor: "#F0FDF4", cornerRadius: "6px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px", contents: [{ type: "text", text: "\uD83E\uDD51 " + log.fat + "g", size: "xxs", color: "#166534", weight: "bold", wrap: true }] });
          if (row2.length > 0) extraChips.push({ type: "box", layout: "horizontal", spacing: "xs", contents: row2 });
        }

        var actionBtns = [];
        actionBtns.push(createNeoFlexButton({
          label: isEn ? "🔍 Info" : "🔍 詳情",
          variant: "black",
          size: "sm",
          flex: 1,
          action: {
            type: "postback",
            label: isEn ? "🔍 Info" : "🔍 詳情",
            data: JSON.stringify({ action: 'mealInfo', id: log.id, date: todayStr }),
            displayText: isEn ? ("🔍 Detail: " + cleanDishName) : ("🔍 查看【" + cleanDishName + "】詳情")
          }
        }));
        if (!isFav) {
          actionBtns.push(createNeoFlexButton({ label: isEn ? "\u2B50 Fav" : "\u2B50 \u5E38\u7528", variant: "yellowLight", size: "sm", flex: 1, action: { type: "postback", label: isEn ? "\u2B50 Fav" : "\u2B50 \u5E38\u7528", data: JSON.stringify({ action: 'saveFavorite', name: cleanDishName, cal: Number(log.calories) || 0, pro: Number(log.protein) || 0, wat: Number(log.water) || 0 }), displayText: isEn ? ("\u2B50 Favorite: " + cleanDishName) : ("\u2B50 \u5B58\u70BA\u5E38\u7528\uFF1A" + cleanDishName) } }));
        }
        actionBtns.push(createNeoFlexButton({ label: isEn ? "\u270F\uFE0F Edit" : "\u270F\uFE0F \u5FAE\u8ABF", variant: "white", size: "sm", flex: 1, action: { type: "postback", label: isEn ? "\u270F\uFE0F Edit" : "\u270F\uFE0F \u5FAE\u8ABF", data: JSON.stringify({ action: 'fillEdit', id: log.id }), inputOption: "openKeyboard", fillInText: isEn ? ("Change " + dishName + " " + log.calories + "cal " + (log.protein || 0) + "pro " + (log.water || 0) + "water") : ("\u6539 " + dishName + " " + log.calories + "\u5361 " + (log.protein || 0) + "\u86CB " + (log.water || 0) + "\u6C34") } }));
        actionBtns.push(createNeoFlexButton({ label: isEn ? "\uD83D\uDDD1\uFE0F Del" : "\uD83D\uDDD1\uFE0F \u522A\u9664", variant: "danger", size: "sm", flex: 1, action: { type: "postback", label: isEn ? "\uD83D\uDDD1\uFE0F Delete" : "\uD83D\uDDD1\uFE0F \u522A\u9664", data: JSON.stringify({ action: 'deleteMeal', id: log.id, index: globalIdx, date: todayStr }), displayText: isEn ? ("\uD83D\uDDD1\uFE0F Delete meal: " + dishName) : ("\uD83D\uDDD1\uFE0F \u522A\u9664\u9910\u9ede\uFF1A" + dishName) } }));

        mealBoxes.push({
          type: "box", layout: "vertical",
          backgroundColor: "#FFFFFF", cornerRadius: "12px",
          borderColor: "#E4E4E7", borderWidth: "1px",
          paddingAll: "12px", spacing: "sm",
          contents: [
            { type: "box", layout: "horizontal", contents: [
              { type: "text", text: (globalIdx + 1) + ". " + dishName, size: "sm", color: "#18181B", weight: "bold", flex: 3, wrap: true },
              { type: "text", text: timeText, size: "xxs", color: "#A1A1AA", flex: 1, align: "end", wrap: true }
            ]},
            { type: "box", layout: "horizontal", spacing: "xs", contents: chipRow }
          ].concat(extraChips).concat([
            { type: "box", layout: "horizontal", spacing: "xs", margin: "xs", contents: actionBtns }
          ])
        });
      });
    }

    // 分頁導航
    var navButtons = [];
    if (pageNum > 1) navButtons.push(createNeoFlexButton({ label: isEn ? ("\u25C0 Prev (" + (pageNum - 1) + "/" + totalPages + ")") : ("\u25C0 \u4E0A\u9801 (" + (pageNum - 1) + "/" + totalPages + ")"), variant: "white", size: "sm", flex: 1, action: { type: "postback", label: isEn ? "\u25C0 Prev" : "\u25C0 \u4E0A\u9801", data: JSON.stringify({ action: 'manageMeals', date: todayStr, page: pageNum - 1 }), displayText: isEn ? ("Page " + (pageNum - 1)) : ("\u7B2C " + (pageNum - 1) + " \u9801") } }));
    if (pageNum < totalPages) navButtons.push(createNeoFlexButton({ label: isEn ? ("Next (" + (pageNum + 1) + "/" + totalPages + ") \u25B6") : ("\u4E0B\u9801 (" + (pageNum + 1) + "/" + totalPages + ") \u25B6"), variant: "accent", size: "sm", flex: 1, action: { type: "postback", label: isEn ? "Next \u25B6" : "\u4E0B\u9801 \u25B6", data: JSON.stringify({ action: 'manageMeals', date: todayStr, page: pageNum + 1 }), displayText: isEn ? ("Page " + (pageNum + 1)) : ("\u7B2C " + (pageNum + 1) + " \u9801") } }));

    var footerContents = [];
    if (pageNum === 1) {
      footerContents.push(createNeoFlexButton({ label: isEn ? (isToday ? "\u2795 Log Another Meal" : ("\u2795 Log Meal for " + todayStr)) : (isToday ? "\u2795 \u8A18\u9304\u65B0\u9910\u9ede" : ("\u2795 \u88DC\u8A18 " + todayStr + " \u9910\u9ede")), variant: "green", size: "md", action: { type: "postback", label: isEn ? "\u2795 Log Meal" : "\u2795 \u88DC\u8A18\u9910\u9ede", data: JSON.stringify({ action: 'fillAddMeal', date: todayStr }), inputOption: "openKeyboard", fillInText: isToday ? "\u8A18 " : ("\u88DC\u8A18 " + todayStr + " ") } }));
      footerContents.push(createNeoFlexButton({ label: isToday ? (isEn ? "\uD83D\uDCCA View Today's Summary" : "\uD83D\uDCCA \u67E5\u770B\u4ECA\u65E5\u7E3D\u7D50") : (isEn ? ("\uD83D\uDCCA View " + todayStr + " Summary") : ("\uD83D\uDCCA \u67E5\u770B " + todayStr + " \u7E3D\u7D50")), variant: "black", size: "md", action: { type: "postback", label: isToday ? (isEn ? "\uD83D\uDCCA View Summary" : "\uD83D\uDCCA \u67E5\u770B\u7E3D\u7D50") : ("\uD83D\uDCCA " + todayStr), data: JSON.stringify({ action: 'pickDate', date: todayStr }), displayText: isToday ? (isEn ? "Daily Summary" : "\u4ECA\u65E5\u7E3D\u7D50") : (todayStr + " \u7E3D\u7D50") } }));
    }
    if (navButtons.length > 0) footerContents.push({ type: "box", layout: "horizontal", spacing: "sm", contents: navButtons });
    if (pageNum === totalPages && isToday && totalLogs > 0) {
      footerContents.push(createNeoFlexButton({ label: isEn ? "\uD83D\uDDD1\uFE0F Clear All Today's Logs" : "\uD83D\uDDD1\uFE0F \u6E05\u7A7A\u4ECA\u65E5\u7D00\u9304", variant: "danger", size: "md", action: { type: "postback", label: isEn ? "\uD83D\uDDD1\uFE0F Clear All" : "\uD83D\uDDD1\uFE0F \u6E05\u7A7A\u4ECA\u65E5\u7D00\u9304", data: JSON.stringify({ action: 'clearTodayConfirm' }), displayText: isEn ? "\uD83D\uDDD1\uFE0F Clear Today's Logs" : "\uD83D\uDDD1\uFE0F \u6E05\u7A7A\u4ECA\u65E5\u7D00\u9304" } }));
    }

    return {
      type: "bubble",
      size: "mega",
      header: {
        type: "box", layout: "vertical",
        backgroundColor: "#000000", paddingAll: "14px",
        contents: [
          { type: "box", layout: "horizontal", contents: [
            { type: "text", text: "\uD83D\uDC3C DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
            { type: "text", text: "\uD83D\uDCC5 " + todayStr, color: "#A1A1AA", size: "xs", align: "end", wrap: true }
          ]},
          { type: "text", text: isToday ? (isEn ? "\uD83D\uDCCB Today's Meals Management" : "\uD83D\uDCCB \u4ECA\u65E5\u9910\u9ede\u7BA1\u7406\u6E05\u55AE") : (isEn ? ("\uD83D\uDCCB " + todayStr + " Meals Management") : ("\uD83D\uDCCB " + todayStr + " \u9910\u9ede\u7BA1\u7406\u6E05\u55AE")), color: "#FFFFFF", weight: "bold", size: "md", margin: "xs", wrap: true },
          { type: "text", text: totalPages > 1 ? (isEn ? (totalLogs + " meals | " + totalCal + " kcal | Page " + pageNum + "/" + totalPages) : ("\u5171 " + totalLogs + " \u9910 \uFF5C " + totalCal + " kcal \uFF5C \u7B2C " + pageNum + "/" + totalPages + " \u9801")) : (isEn ? (totalLogs + " meals logged | Total " + totalCal + " kcal") : ((isToday ? "\u4ECA\u65E5" : "\u8A72\u65E5") + "\u5DF2\u8A18\u9304 " + totalLogs + " \u9910 \uFF5C \u7D2F\u8A08\u651D\u53D6 " + totalCal + " kcal")), color: "#FDE047", size: "xxs", margin: "xs", wrap: true }
        ]
      },
      body: {
        type: "box", layout: "vertical",
        spacing: "sm", paddingAll: "14px",
        backgroundColor: "#FAFAFA",
        contents: mealBoxes
      },
      footer: {
        type: "box", layout: "vertical",
        spacing: "sm", paddingAll: "14px",
        contents: footerContents.length > 0 ? footerContents : [{ type: "text", text: isEn ? "Swipe for more pages" : "\u5DE6\u53F3\u6ED1\u52D5\u67E5\u770B\u66F4\u591A", size: "xxs", color: "#A1A1AA", align: "center", wrap: true }]
      }
    };
  }

  var altText = isEn
    ? ("\uD83D\uDCCB Manage " + (isToday ? "Today" : todayStr) + " Logs (" + totalLogs + " meals, " + totalCal + " kcal)" + (totalPages > 1 ? " — Page " + currentPage + "/" + totalPages : ""))
    : ("\uD83D\uDCCB " + (isToday ? "\u4ECA\u65E5" : todayStr) + " \u9910\u9ede\u7BA1\u7406\uFF08\u5171 " + totalLogs + " \u9910\uFF0C\u7D2F\u8A08 " + totalCal + " kcal\uFF09" + (totalPages > 1 ? " \u7B2C " + currentPage + "/" + totalPages + " \u9801" : ""));

  return {
    type: "flex",
    altText: altText,
    contents: buildPageBubble(pageLogs, currentPage)
  };
}

// ========================================================
// ⭐ 6. 常用餐點輪播卡片 (Favorites Carousel)
// ========================================================

function generateFavoritesCarouselFlex(userId, liffId, userGistId, props, page) {
  if (!props) props = PropertiesService.getScriptProperties();
  const favorites = getUserFavorites(userId, props, userGistId);
  const userLang = getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const bubbles = [];
  const totalFavs = favorites.length;

  // 💧 輔助函式：快速補水站卡片
  function createWaterBubble() {
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#06B6D4",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              { type: "text", text: isEn ? "💧 Hydration Station" : "💧 快速補水站", weight: "bold", size: "sm", color: "#FFFFFF", flex: 1, wrap: true },
              { type: "text", text: isEn ? "⚡ 1-Tap" : "⚡ 一鍵打卡", weight: "bold", size: "xs", color: "#CFFAFE", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "Tap below to log water quickly" : "點擊下方快速記錄水分",
            size: "xxs",
            color: "#E0F2FE",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        backgroundColor: "#F0FDFA",
        contents: [
          createNeoFlexButton({
            label: isEn ? "💧 +500ml Water" : "💧 喝水 +500ml",
            variant: "cyan",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "💧 +500ml Water" : "💧 喝水 +500ml",
              data: JSON.stringify({ action: 'quickWater', amount: 500 }),
              displayText: isEn ? "💧 Drink 500ml water" : "💧 喝水 +500ml"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "💧 +250ml Water" : "💧 喝水 +250ml",
            variant: "cyanLight",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "💧 +250ml Water" : "💧 喝水 +250ml",
              data: JSON.stringify({ action: 'quickWater', amount: 250 }),
              displayText: isEn ? "💧 Drink 250ml water" : "💧 喝水 +250ml"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "💧 +1000ml Water" : "💧 喝水 +1000ml",
            variant: "cyanLight",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "💧 +1000ml Water" : "💧 喝水 +1000ml",
              data: JSON.stringify({ action: 'quickWater', amount: 1000 }),
              displayText: isEn ? "💧 Drink 1000ml water" : "💧 喝水 +1000ml"
            }
          })
        ]
      }
    };
  }

  // ⭐ 輔助函式：單一常用餐點卡片
  function createFavoriteBubble(fav, globalIdx, totalCount, curPage) {
    const dishName = fav.dish_name || (isEn ? 'Favorite Meal' : '常用餐點');
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FDE047",
        paddingAll: "12px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: isEn ? "⭐ Favorite" : "⭐ 常用餐點", weight: "bold", size: "xs", color: "#000000", wrap: true },
              { type: "text", text: `#${globalIdx + 1} / ${totalCount}`, weight: "bold", size: "xxs", color: "#713F12", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: dishName,
            weight: "bold",
            size: "md",
            color: "#000000",
            wrap: true,
            margin: "xs"
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        paddingAll: "12px",
        backgroundColor: "#FFFFFF",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFF1F2",
                cornerRadius: "6px",
                paddingAll: "6px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🔥 Cal" : "🔥 熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                  { type: "text", text: `${fav.calories || 0}`, size: "xs", color: "#000000", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                cornerRadius: "6px",
                paddingAll: "6px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "🥩 Protein" : "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                  { type: "text", text: `${fav.protein || 0}g`, size: "xs", color: "#000000", weight: "bold", wrap: true }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#ECFEFF",
                cornerRadius: "6px",
                paddingAll: "6px",
                flex: 1,
                alignItems: "center",
                contents: [
                  { type: "text", text: isEn ? "💧 Water" : "💧 水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                  { type: "text", text: `${fav.water || 0}ml`, size: "xs", color: "#000000", weight: "bold", wrap: true }
                ]
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "⚡ Quick Log This" : "⚡ 一鍵記錄這餐",
            variant: "black",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "⚡ Quick Log This" : "⚡ 一鍵記錄這餐",
              data: JSON.stringify({
                action: 'quickLogFavorite',
                name: encodeURIComponent(dishName),
                cal: fav.calories || 0,
                pro: fav.protein || 0,
                wat: fav.water || 0
              }),
              displayText: isEn ? `⚡ Quick Log: ${dishName}` : `⚡ 快捷記錄：${dishName}`
            }
          }),
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              globalIdx > 0 ? createNeoFlexButton({
                label: isEn ? "🔝 Top" : "🔝 置頂",
                variant: "yellowLight",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "🔝 Top" : "🔝 置頂",
                  data: JSON.stringify({ action: 'moveFavorite', favId: fav.id || dishName, dir: 'top', returnView: 'carousel', page: curPage }),
                  displayText: isEn ? `🔝 Pin to front: ${dishName}` : `🔝 將「${dishName}」置頂排在第一位`
                }
              }) : null,
              createNeoFlexButton({
                label: isEn ? "✏️ Adjust" : "✏️ 調整",
                variant: "white",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "✏️ Adjust" : "✏️ 調整",
                  data: JSON.stringify({ action: 'fillFav', name: encodeURIComponent(dishName) }),
                  inputOption: "openKeyboard",
                  fillInText: isEn 
                    ? `Edit fav ${dishName} ${fav.calories || 0}cal ${fav.protein || 0}pro ${fav.water || 0}water`
                    : `調整常用 ${dishName} ${fav.calories || 0}卡 ${fav.protein || 0}蛋 ${fav.water || 0}水`
                }
              }),
              createNeoFlexButton({
                label: isEn ? "🗑️ Delete" : "🗑️ 移除",
                variant: "danger",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "🗑️ Delete" : "🗑️ 移除",
                  data: JSON.stringify({
                    action: 'deleteFavorite',
                    favId: fav.id || dishName,
                    name: dishName,
                    page: curPage
                  }),
                  displayText: isEn ? `🗑️ Remove from favorites: ${dishName}` : `🗑️ 移除常用：${dishName}`
                }
              })
            ].filter(Boolean)
          }
        ]
      }
    };
  }

  // ➡️ 輔助函式：下一頁卡片
  function createNextPageBubble(curPage, totalP, remaining) {
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#3B82F6",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: isEn ? "➡️ Next Page" : "➡️ 下一頁常用", weight: "bold", size: "sm", color: "#FFFFFF", wrap: true },
              { type: "text", text: `${curPage}/${totalP}`, weight: "bold", size: "xs", color: "#DBEAFE", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? `More favorites (${remaining} items left)` : `還有 ${remaining} 道常用餐點`,
            size: "xxs",
            color: "#EFF6FF",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        backgroundColor: "#EFF6FF",
        contents: [
          {
            type: "text",
            text: isEn 
              ? `You have ${totalFavs} favorites in total. Tap below to view Page ${curPage + 1}!`
              : `您目前共有 ${totalFavs} 道常用餐點。\n點擊下方即可切換至第 ${curPage + 1} 頁繼續挑選！`,
            size: "xs",
            color: "#1E40AF",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? `➡️ View Page ${curPage + 1}` : `➡️ 前往第 ${curPage + 1} 頁`,
            variant: "blue",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? `➡️ View Page ${curPage + 1}` : `➡️ 前往第 ${curPage + 1} 頁`,
              data: JSON.stringify({ action: 'favPage', page: curPage + 1 }),
              displayText: isEn ? `➡️ View Page ${curPage + 1}` : `➡️ 前往第 ${curPage + 1} 頁常用`
            }
          }),
          createNeoFlexButton({
            label: isEn ? "📋 All Favorites List" : "📋 常用管理面板 (全部)",
            variant: "blueLight",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "📋 All Favorites List" : "📋 常用管理面板 (全部)",
              data: JSON.stringify({ action: 'manageFavorites', page: 1 }),
              displayText: isEn ? "📋 Manage Favorites" : "📋 常用餐點管理"
            }
          })
        ]
      }
    };
  }

  // ⬅️ 輔助函式：上一頁卡片
  function createPrevPageBubble(curPage, totalP, startItemIdx) {
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#64748B",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: isEn ? "⬅️ Previous Page" : "⬅️ 上一頁常用", weight: "bold", size: "sm", color: "#FFFFFF", wrap: true },
              { type: "text", text: `${curPage}/${totalP}`, weight: "bold", size: "xs", color: "#F1F5F9", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? `Back to items 1..${startItemIdx}` : `返回前 ${startItemIdx} 道餐點與補水`,
            size: "xxs",
            color: "#E2E8F0",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        backgroundColor: "#F8FAFC",
        contents: [
          {
            type: "text",
            text: isEn 
              ? `Currently viewing page ${curPage} of ${totalP}. Tap below to return to the previous page.`
              : `目前正在瀏覽第 ${curPage} / ${totalP} 頁。\n點擊下方可返回上一頁餐點或補水站。`,
            size: "xs",
            color: "#334155",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? `⬅️ Back to Page ${curPage - 1}` : `⬅️ 返回第 ${curPage - 1} 頁`,
            variant: "slate",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? `⬅️ Back to Page ${curPage - 1}` : `⬅️ 返回第 ${curPage - 1} 頁`,
              data: JSON.stringify({ action: 'favPage', page: curPage - 1 }),
              displayText: isEn ? `⬅️ Back to Page ${curPage - 1}` : `⬅️ 返回第 ${curPage - 1} 頁常用`
            }
          }),
          createNeoFlexButton({
            label: isEn ? "💧 First Page & Water" : "💧 返回首頁與補水站",
            variant: "slateLight",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "💧 First Page & Water" : "💧 返回首頁與補水站",
              data: JSON.stringify({ action: 'favPage', page: 1 }),
              displayText: isEn ? "💧 Back to page 1" : "💧 返回第 1 頁與補水站"
            }
          })
        ]
      }
    };
  }

  // ➕ 輔助函式：常用庫管理卡片 (尾卡)
  function createManagerBubble(totalCount, curPage, totalP) {
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#E5E7EB",
        paddingAll: "12px",
        contents: [
          { type: "text", text: isEn ? "⭐ Favorites Manager" : "⭐ 常用庫管理", weight: "bold", size: "sm", color: "#111827", wrap: true },
          { type: "text", text: isEn ? `${totalCount} items in list` : `目前已建立 ${totalCount} 道專屬常用餐點`, size: "xxs", color: "#4B5563", margin: "xs", wrap: true }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "12px",
        backgroundColor: "#FFFFFF",
        contents: [
          {
            type: "text",
            text: isEn 
              ? "💡 Tip: Tap 「✏️ Adjust」 to edit calories/protein, or 「🗑️ Delete」 to remove. Tap below to add a new favorite meal anytime!"
              : "💡 提示：在任一張常用卡片點「✏️ 調整」可修改熱量；點「🗑️ 移除」可刪除；點「🔝 置頂」排在最前！",
            size: "xs",
            color: "#6B7280",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "➕ Add New Favorite" : "➕ 新增常用餐點",
            variant: "black",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "➕ Add New Favorite" : "➕ 新增常用餐點",
              data: JSON.stringify({ action: 'fillFav' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? "Add fav Oatmeal+Latte 220cal 8pro 300water" : "加常用 燕麥奶拿鐵 150卡 5蛋 300水"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "📋 Manage Favorites" : "📋 常用餐點管理面板",
            variant: "danger",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "📋 Manage Favorites" : "📋 常用餐點管理面板",
              data: JSON.stringify({ action: 'manageFavorites', page: 1 }),
              displayText: isEn ? "📋 Manage Favorites" : "📋 常用餐點管理"
            }
          }),
          totalP > 1 && curPage > 1 ? createNeoFlexButton({
            label: isEn ? "⏮️ Back to First Page" : "⏮️ 返回第一頁",
            variant: "secondary",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "⏮️ Back to First Page" : "⏮️ 返回第一頁",
              data: JSON.stringify({ action: 'favPage', page: 1 }),
              displayText: isEn ? "⏮️ Back to first page" : "⏮️ 返回第一頁常用"
            }
          }) : null
        ].filter(Boolean)
      }
    };
  }

  // 1️⃣ 常用清單為空時
  if (totalFavs === 0) {
    bubbles.push(createWaterBubble());
    bubbles.push({
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FEF9C3",
        paddingAll: "14px",
        contents: [
          { type: "text", text: isEn ? "⭐ No Favorites Yet" : "⭐ 尚未建立常用餐點", weight: "bold", size: "sm", color: "#713F12", wrap: true },
          { type: "text", text: isEn ? "Build your personal favorite list" : "隨時建立您的專屬美食庫", size: "xxs", color: "#A16207", margin: "xs", wrap: true }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          {
            type: "text",
            text: isEn ? "💡 Tip: After AI photo recognition tap 「⭐ Favorite」 to save, or tap button below to add right in LINE!" : "💡 提示：拍照辨識後點擊「⭐ 存為常用」，或點擊下方直接在 LINE 建立常用餐點！",
            size: "xs",
            color: "#71717A",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "➕ Add Favorite" : "➕ 新增常用餐點",
            variant: "black",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "➕ Add Favorite" : "➕ 新增常用餐點",
              data: JSON.stringify({ action: 'fillFav' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? "Add fav Black Coffee+Egg 160cal 14pro 450water" : "加常用 美式咖啡+茶葉蛋 160卡 14蛋 450水"
            }
          })
        ]
      }
    });

    return {
      type: "flex",
      altText: isEn ? `⭐ Favorite Meals & Hydration Station` : `⭐ 常用餐點與補水站（左右滑動選擇）`,
      contents: {
        type: "carousel",
        contents: bubbles
      }
    };
  }

  // 2️⃣ 常用餐點 <= 5 道：單頁完全呈現 (1 補水站 + 所有常用 + 1 管理卡，總數 <= 7)
  if (totalFavs <= 5) {
    bubbles.push(createWaterBubble());
    favorites.forEach((fav, index) => {
      bubbles.push(createFavoriteBubble(fav, index, totalFavs, 1));
    });
    bubbles.push(createManagerBubble(totalFavs, 1, 1));

    return {
      type: "flex",
      altText: isEn ? `⭐ Favorite Meals (${totalFavs})` : `⭐ 常用餐點（共 ${totalFavs} 道，左右滑動）`,
      contents: {
        type: "carousel",
        contents: bubbles.slice(0, 12)
      }
    };
  }

  // 3️⃣ 常用餐點 > 5 道：啟用動態分頁 (每頁 5 道，1+5+1=7 Bubbles ≈ 32KB，嚴格遠低於 LINE 50KB 限制)
  const PAGE_SIZE = 5;
  const totalPages = Math.ceil(totalFavs / PAGE_SIZE);
  const currentPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, totalFavs);
  const pageFavs = favorites.slice(startIdx, endIdx);

  // 首張 Bubble：首頁放「快速補水站」，後續頁放「上一頁卡片」
  if (currentPage === 1) {
    bubbles.push(createWaterBubble());
  } else {
    bubbles.push(createPrevPageBubble(currentPage, totalPages, startIdx));
  }

  // 中間 Bubbles：當頁常用餐點
  pageFavs.forEach((fav, pIdx) => {
    const globalIdx = startIdx + pIdx;
    bubbles.push(createFavoriteBubble(fav, globalIdx, totalFavs, currentPage));
  });

  // 尾張 Bubble：若有下一頁放「下一頁卡片」，最後一頁放「常用庫管理卡片」
  if (currentPage < totalPages) {
    bubbles.push(createNextPageBubble(currentPage, totalPages, totalFavs - endIdx));
  } else {
    bubbles.push(createManagerBubble(totalFavs, currentPage, totalPages));
  }

  return {
    type: "flex",
    altText: isEn ? `⭐ Favorite Meals (Page ${currentPage}/${totalPages})` : `⭐ 常用餐點（第 ${currentPage}/${totalPages} 頁，共 ${totalFavs} 道）`,
    contents: {
      type: "carousel",
      contents: bubbles.slice(0, 12)
    }
  };
}

/**
 * 常用餐點專屬管理面板 (可直接在 LINE 瀏覽所有常用、微調數值、一鍵刪除)
 * 🛡️ 內建安全分頁 (PAGE_SIZE = 4)：單張 Bubble 嚴格控制於 ~19KB，徹底杜絕 LINE Flex 30KB 限制所導致的 HTTP 400 失敗
 */
function generateManageFavoritesFlex(userId, liffId, userGistId, props, lang, page) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const favorites = getUserFavorites(userId, props, userGistId);

  const favBoxes = [];
  const totalFavs = favorites.length;
  const PAGE_SIZE = 4;
  const totalPages = Math.max(1, Math.ceil(totalFavs / PAGE_SIZE));
  const curPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const startIdx = (curPage - 1) * PAGE_SIZE;
  const pageFavs = favorites.slice(startIdx, startIdx + PAGE_SIZE);

  if (totalFavs === 0) {
    favBoxes.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFFFFF",
      cornerRadius: "12px",
      borderColor: "#E4E4E7",
      borderWidth: "1px",
      paddingAll: "16px",
      alignItems: "center",
      contents: [
        { 
          type: "text", 
          text: isEn ? "⭐ No favorites in your list yet 🐼" : "⭐ 常用清單目前是空的 🐼", 
          size: "xs", 
          color: "#A1A1AA",
          wrap: true
        }
      ]
    });
  } else {
    pageFavs.forEach((fav, pIdx) => {
      const globalIndex = startIdx + pIdx;
      const dishName = fav.dish_name || (isEn ? 'Favorite Meal' : '常用餐點');
      favBoxes.push({
        type: "box",
        layout: "vertical",
        backgroundColor: "#FFFFFF",
        cornerRadius: "12px",
        borderColor: "#E4E4E7",
        borderWidth: "1px",
        paddingAll: "12px",
        spacing: "sm",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { 
                type: "text", 
                text: `${globalIndex + 1}. ${dishName}`, 
                size: "sm", 
                color: "#18181B", 
                weight: "bold", 
                flex: 1, 
                wrap: true 
              }
            ]
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#FFF1F2",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `🔥 ${fav.calories || 0} kcal`, size: "xxs", color: "#E11D48", weight: "bold", wrap: true }]
              },
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#EFF6FF",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `🥩 ${fav.protein || 0}g`, size: "xxs", color: "#2563EB", weight: "bold", wrap: true }]
              },
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#ECFEFF",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `💧 ${fav.water || 0}ml`, size: "xxs", color: "#0891B2", weight: "bold", wrap: true }]
              }
            ]
          },
          // 第一行（順序調整）：若有多於一道常用時顯示
          (globalIndex > 0 || globalIndex < totalFavs - 1) ? {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            margin: "xs",
            contents: [
              globalIndex > 0 ? createNeoFlexButton({
                label: isEn ? "⬆️ Up" : "⬆️ 上移",
                variant: "green",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "⬆️ Up" : "⬆️ 上移",
                  data: JSON.stringify({ action: 'moveFavorite', favId: fav.id || dishName, dir: 'up', page: curPage }),
                  displayText: isEn ? `⬆️ Move up: ${dishName}` : `⬆️ 將「${dishName}」往上移`
                }
              }) : null,
              globalIndex < totalFavs - 1 ? createNeoFlexButton({
                label: isEn ? "⬇️ Down" : "⬇️ 下移",
                variant: "green",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "⬇️ Down" : "⬇️ 下移",
                  data: JSON.stringify({ action: 'moveFavorite', favId: fav.id || dishName, dir: 'down', page: curPage }),
                  displayText: isEn ? `⬇️ Move down: ${dishName}` : `⬇️ 將「${dishName}」往下移`
                }
              }) : null,
              globalIndex > 1 ? createNeoFlexButton({
                label: isEn ? "🔝 Top" : "🔝 置頂",
                variant: "yellowLight",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "🔝 Top" : "🔝 置頂",
                  data: JSON.stringify({ action: 'moveFavorite', favId: fav.id || dishName, dir: 'top', page: curPage }),
                  displayText: isEn ? `🔝 Move to top: ${dishName}` : `🔝 將「${dishName}」置頂`
                }
              }) : null
            ].filter(Boolean)
          } : null,
          // 第二行（數值調整與刪除）：固定寬敞 50/50 佈局，字體永不吃字
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            margin: "xs",
            contents: [
              createNeoFlexButton({
                label: isEn ? "✏️ Adjust" : "✏️ 調整數值",
                variant: "white",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "✏️ Adjust" : "✏️ 調整數值",
                  data: JSON.stringify({ action: 'fillFav', name: encodeURIComponent(dishName) }),
                  inputOption: "openKeyboard",
                  fillInText: isEn 
                    ? `Edit fav ${dishName} ${fav.calories || 0}cal ${fav.protein || 0}pro ${fav.water || 0}water`
                    : `調整常用 ${dishName} ${fav.calories || 0}卡 ${fav.protein || 0}蛋 ${fav.water || 0}水`
                }
              }),
              createNeoFlexButton({
                label: isEn ? "🗑️ Delete" : "🗑️ 刪除",
                variant: "danger",
                size: "sm",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? "🗑️ Delete" : "🗑️ 刪除",
                  data: JSON.stringify({ 
                    action: 'deleteFavorite', 
                    favId: fav.id || dishName, 
                    name: dishName,
                    returnView: 'manage',
                    page: curPage
                  }),
                  displayText: isEn ? `🗑️ Delete favorite: ${dishName}` : `🗑️ 刪除常用：${dishName}`
                }
              })
            ]
          }
        ].filter(Boolean)
      });
    });
  }

  return {
    type: "flex",
    altText: isEn ? `⭐ Manage Favorites (Page ${curPage}/${totalPages})` : `⭐ 常用餐點管理（第 ${curPage}/${totalPages} 頁）`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FEF9C3",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: isEn ? "⭐ Favorites Manager" : "⭐ 常用餐點管理", weight: "bold", size: "md", color: "#713F12", wrap: true, flex: 3 },
              { type: "text", text: isEn ? `Page ${curPage}/${totalPages} (${totalFavs})` : `第 ${curPage}/${totalPages} 頁 (共 ${totalFavs} 道)`, size: "xs", color: "#854D0E", align: "end", wrap: true, flex: 2 }
            ]
          },
          {
            type: "text",
            text: isEn ? "Edit nutrition or tap delete to remove" : "點擊「🗑️ 刪除」即可直接移除，或點「✏️ 調整」修改數值",
            size: "xxs",
            color: "#A16207",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        backgroundColor: "#FAFAFA",
        contents: favBoxes
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          ...(totalPages > 1 ? [{
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              curPage > 1 ? createNeoFlexButton({
                label: isEn ? `⬅️ Page ${curPage - 1}` : `⬅️ 第 ${curPage - 1} 頁`,
                variant: "slate",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? `⬅️ Page ${curPage - 1}` : `⬅️ 第 ${curPage - 1} 頁`,
                  data: JSON.stringify({ action: 'manageFavorites', page: curPage - 1 }),
                  displayText: isEn ? `⬅️ Page ${curPage - 1}` : `⬅️ 前往第 ${curPage - 1} 頁`
                }
              }) : null,
              curPage < totalPages ? createNeoFlexButton({
                label: isEn ? `➡️ Page ${curPage + 1}` : `➡️ 第 ${curPage + 1} 頁`,
                variant: "blue",
                size: "md",
                flex: 1,
                action: {
                  type: "postback",
                  label: isEn ? `➡️ Page ${curPage + 1}` : `➡️ 第 ${curPage + 1} 頁`,
                  data: JSON.stringify({ action: 'manageFavorites', page: curPage + 1 }),
                  displayText: isEn ? `➡️ Page ${curPage + 1}` : `➡️ 前往第 ${curPage + 1} 頁`
                }
              }) : null
            ].filter(Boolean)
          }] : []),
          createNeoFlexButton({
            label: isEn ? "➕ Add New Favorite" : "➕ 新增常用餐點",
            variant: "black",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "➕ Add New Favorite" : "➕ 新增常用餐點",
              data: JSON.stringify({ action: 'fillFav' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? "Add fav Oatmeal+Latte 220cal 8pro 300water" : "加常用 燕麥奶拿鐵 150卡 5蛋 300水"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "⭐ Back to Carousel" : "⭐ 返回常用輪播",
            variant: "white",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "⭐ Back to Carousel" : "⭐ 返回常用輪播",
              data: JSON.stringify({ action: 'favPage', page: 1 }),
              displayText: isEn ? "Favorites" : "常用"
            }
          })
        ]
      }
    }
  };
}

function generateFavoritesListFlex(userId, liffId, userGistId, props) {
  return generateManageFavoritesFlex(userId, liffId, userGistId, props);
}

function generateFavoriteAddedFlex(favItem, liffId, userGistId, lang, isEdit) {
  const isEn = lang === 'en';
  const headerTitle = isEdit 
    ? (isEn ? "✏️ Favorite Updated!" : "✏️ 常用餐點已成功更新！")
    : (isEn ? "⭐ Added to Favorites!" : "⭐ 成功存入常用餐點！");
  const headerBg = isEdit ? "#BAE6FD" : "#FDE047";
  const altTextMsg = isEdit
    ? (isEn ? `✏️ Updated favorite: ${favItem.dish_name}` : `✏️ 已成功更新常用餐點：${favItem.dish_name}`)
    : (isEn ? `⭐ Saved to favorites: ${favItem.dish_name}` : `⭐ 已成功存為常用餐點：${favItem.dish_name}`);

  return {
    type: "flex",
    altText: altTextMsg,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: headerBg,
        paddingAll: "14px",
        contents: [
          { 
            type: "text", 
            text: headerTitle, 
            weight: "bold", 
            size: "md", 
            color: "#000000",
            wrap: true 
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          { 
            type: "text", 
            text: favItem.dish_name, 
            weight: "bold", 
            size: "md", 
            color: "#000000",
            wrap: true 
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#FFF1F2",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `🔥 ${favItem.calories} kcal`, size: "xxs", color: "#E11D48", weight: "bold", wrap: true }]
              },
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#EFF6FF",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `🥩 ${favItem.protein}g`, size: "xxs", color: "#2563EB", weight: "bold", wrap: true }]
              },
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#ECFEFF",
                cornerRadius: "6px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                contents: [{ type: "text", text: `💧 ${favItem.water || 0}ml`, size: "xxs", color: "#0891B2", weight: "bold", wrap: true }]
              }
            ]
          },
          {
            type: "text",
            text: isEn ? "💡 Tip: Type 「Favorites」 anytime for 1-tap fast logging or adjustment! 🐼" : "💡 提示：隨時在對話框輸入「常用」即可一鍵快捷記錄或直接調整！🐼",
            size: "xs",
            color: "#6B7280",
            wrap: true,
            margin: "sm"
          }
        ]
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        paddingAll: "10px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "⭐ View Favorites" : "⭐ 查看常用庫",
            variant: "black",
            size: "md",
            flex: 1,
            action: {
              type: "message",
              label: isEn ? "⭐ View Favorites" : "⭐ 查看常用庫",
              text: isEn ? "Favorites" : "常用"
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// 🗑️ 7. 清空確認卡片
// ========================================================

function generateClearConfirmFlex(liffId, userGistId, lang) {
  const isEn = lang === 'en';
  return {
    type: "flex",
    altText: isEn ? "⚠️ Confirm clear all today's logs?" : "⚠️ 確定要清空今日所有紀錄嗎？",
    contents: {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "18px",
        contents: [
          { type: "text", text: isEn ? "⚠️ Confirm Clear Today's Logs" : "⚠️ 清空今日飲食紀錄確認", weight: "bold", size: "md", color: "#E11D48", wrap: true },
          {
            type: "text",
            text: isEn ? "Are you sure you want to delete all meal logs recorded today? This cannot be undone!" : "確定要清除今天的所有餐點紀錄嗎？此動作無法復原喔！",
            size: "xs",
            color: "#52525B",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        paddingAll: "12px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#E11D48",
            borderColor: "#000000",
            borderWidth: "2px",
            cornerRadius: "12px",
            paddingTop: "9px",
            paddingBottom: "9px",
            paddingStart: "4px",
            paddingEnd: "4px",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            action: {
              type: "postback",
              label: isEn ? "Confirm" : "確定清空",
              data: JSON.stringify({ action: 'clearToday' }),
              displayText: isEn ? "🗑️ Confirm clear today" : "🗑️ 確定清空今日所有紀錄"
            },
            contents: [
              {
                type: "text",
                text: isEn ? "🗑️ Confirm" : "🗑️ 確定清空",
                weight: "bold",
                size: isEn ? "xxs" : "xs",
                color: "#FFFFFF",
                align: "center",
                wrap: true
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F4F4F5",
            borderColor: "#000000",
            borderWidth: "2px",
            cornerRadius: "12px",
            paddingTop: "9px",
            paddingBottom: "9px",
            paddingStart: "4px",
            paddingEnd: "4px",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            action: {
              type: "postback",
              label: isEn ? "Cancel" : "取消",
              data: JSON.stringify({ action: 'cancel' }),
              displayText: isEn ? "❌ Cancel" : "❌ 取消"
            },
            contents: [
              {
                type: "text",
                text: isEn ? "❌ Cancel" : "❌ 取消",
                weight: "bold",
                size: isEn ? "xxs" : "xs",
                color: "#000000",
                align: "center",
                wrap: true
              }
            ]
          }
        ]
      }
    }
  };
}

// ========================================================
// 🌐 8. 語言切換卡片 (Language Selection)
// ========================================================

function generateLanguageSelectionFlex(userId, liffId, userGistId, curLang) {
  const isEn = curLang === 'en';
  const appTargetUrl = (liffId ? `https://liff.line.me/${liffId}?tab=profile` : '') + (userGistId ? `&gistId=${userGistId}` : '');

  return {
    type: "flex",
    altText: "🔤 語言設定 / Select Language",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: "🔤 LANGUAGE", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: "🔤 語言設定 / Select Language",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          },
          {
            type: "text",
            text: "請選擇您偏好的語言模式 / Choose preferred language",
            color: "#A1A1AA",
            size: "xxs",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: !isEn ? "#FEF9C3" : "#F8FAFC",
            borderColor: "#000000",
            borderWidth: !isEn ? "3px" : "1.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  { type: "text", text: "🇹🇼 繁體中文 (Traditional Chinese)", weight: "bold", size: "sm", color: "#000000", flex: 1, wrap: true },
                  ...(!isEn ? [{ type: "text", text: "✓ 使用中", weight: "bold", size: "xs", color: "#854D0E", align: "end", wrap: true }] : [])
                ]
              },
              {
                type: "text",
                text: "適合台灣/港澳使用者，提供貼切的生活化飲食分析與道地教練點評，並切換為繁體圖文選單。",
                size: "xxs",
                color: "#64748B",
                wrap: true,
                margin: "xs"
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: !isEn ? "#FDE047" : "#FFFFFF",
                borderColor: "#000000",
                borderWidth: "2.5px",
                cornerRadius: "14px",
                paddingAll: "10px",
                alignItems: "center",
                justifyContent: "center",
                margin: "sm",
                action: {
                  type: "postback",
                  label: !isEn ? "✅ 保持繁體中文" : "切換至繁體中文",
                  data: JSON.stringify({ action: 'setLanguage', lang: 'zh' }),
                  displayText: "切換成中文"
                },
                contents: [
                  {
                    type: "text",
                    text: !isEn ? "✅ 保持繁體中文" : "切換至繁體中文",
                    weight: "bold",
                    size: "xs",
                    color: "#000000",
                    wrap: true
                  }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: isEn ? "#FEF9C3" : "#F8FAFC",
            borderColor: "#000000",
            borderWidth: isEn ? "3px" : "1.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  { type: "text", text: "🇺🇸 English (Bilingual Mode)", weight: "bold", size: "sm", color: "#000000", flex: 1, wrap: true },
                  ...(isEn ? [{ type: "text", text: "✓ Active", weight: "bold", size: "xs", color: "#854D0E", align: "end", wrap: true }] : [])
                ]
              },
              {
                type: "text",
                text: "Food names, portion breakdowns, Rich Menu and coach commentary will be analyzed and delivered in English.",
                size: "xxs",
                color: "#64748B",
                wrap: true,
                margin: "xs"
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: isEn ? "#FDE047" : "#FFFFFF",
                borderColor: "#000000",
                borderWidth: "2.5px",
                cornerRadius: "14px",
                paddingAll: "10px",
                alignItems: "center",
                justifyContent: "center",
                margin: "sm",
                action: {
                  type: "postback",
                  label: isEn ? "✅ Active (English)" : "Switch to English",
                  data: JSON.stringify({ action: 'setLanguage', lang: 'en' }),
                  displayText: "Switch to English"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "✅ Active (English)" : "Switch to English",
                    weight: "bold",
                    size: "xs",
                    color: "#000000",
                    wrap: true
                  }
                ]
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          ...(appTargetUrl ? [{
            type: "box",
            layout: "vertical",
            backgroundColor: "#FDE047",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            alignItems: "center",
            justifyContent: "center",
            action: {
              type: "uri",
              label: isEn ? "Open Diary" : "開啟個人飲食日記",
              uri: appTargetUrl
            },
            contents: [
              {
                type: "text",
                text: isEn ? "📱 Open Diary Profile Settings" : "📱 開啟個人飲食日記設定",
                weight: "bold",
                size: "sm",
                color: "#000000",
                wrap: true
              }
            ]
          }] : [])
        ]
      }
    }
  };
}

// ========================================================
// 🎭 9. 教練性格挑選卡片 (Persona Selection)
// ========================================================

function generatePersonaSelectionFlex(userId, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const currentPersona = getUserPersona(userId, props, userGistId);
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';

  const personasZh = [
    { id: 'tsundere', name: '傲嬌毒舌教練', desc: '口嫌體正直、犀利吐槽與專業飲食點評', emoji: '🐼😡', color: '#FEF08A' },
    { id: 'gentle', name: '治癒天使教練', desc: '溫柔體貼、溫馨鼓勵與同理陪伴', emoji: '🐼🥰', color: '#DCFCE7' },
    { id: 'hardcore', name: '魔鬼士官長', desc: '熱血斯巴達、嚴格鞭策燃燒卡路里', emoji: '🐼🔥', color: '#FEE2E2' }
  ];

  const personasEn = [
    { id: 'tsundere', name: 'Tsundere Coach', desc: 'Witty, sharp-tongued yet deeply caring nutrition expert', emoji: '🐼😡', color: '#FEF08A' },
    { id: 'gentle', name: 'Healing Angel', desc: 'Sweet, gentle, empathetic companion with warm praise', emoji: '🐼🥰', color: '#DCFCE7' },
    { id: 'hardcore', name: 'Drill Sergeant', desc: 'Fiery Spartan gym trainer pushing you to burn every calorie', emoji: '🐼🔥', color: '#FEE2E2' }
  ];

  const personas = isEn ? personasEn : personasZh;

  const bubbles = personas.map(p => {
    const isCurrent = currentPersona === p.id;
    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: p.color,
        paddingAll: "14px",
        contents: [
          { type: "text", text: p.emoji, size: "3xl", align: "center" },
          { type: "text", text: p.name, weight: "bold", size: "md", align: "center", color: "#000000", margin: "sm", wrap: true }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          { type: "text", text: p.desc, size: "xs", color: "#52525B", wrap: true, align: "center" },
          {
            type: "text",
            text: isCurrent ? (isEn ? "✅ Active" : "✅ 目前使用中") : (isEn ? "Tap to switch" : "點擊立即切換"),
            size: "xxs",
            weight: "bold",
            color: isCurrent ? "#16A34A" : "#A1A1AA",
            align: "center",
            margin: "md",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: isCurrent ? "#F4F4F5" : "#FDE047",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "10px",
            alignItems: "center",
            justifyContent: "center",
            action: {
              type: "postback",
              label: isCurrent ? (isEn ? "Active" : "使用中") : (isEn ? "Switch" : "切換至此性格"),
              data: JSON.stringify({ action: 'setPersona', persona: p.id }),
              displayText: isEn ? `Switch Persona: ${p.name}` : `切換教練性格：${p.name}`
            },
            contents: [
              {
                type: "text",
                text: isCurrent ? (isEn ? "✅ Active" : "✅ 目前使用中") : (isEn ? "Switch to this" : "切換至此性格"),
                weight: "bold",
                size: "xs",
                color: "#000000",
                wrap: true
              }
            ]
          }
        ]
      }
    };
  });

  return {
    type: "flex",
    altText: isEn ? "🎭 Choose your preferred Panda Coach persona" : "🎭 請選擇您偏好的熊貓教練性格",
    contents: {
      type: "carousel",
      contents: bubbles
    }
  };
}

// ========================================================
// 🛠️ 10. 全功能指令手冊卡片 (Command Menu)
// ========================================================

function generateCommandMenuFlex(userId, liffId, userGistId, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const appTargetUrl = 'https://liff.line.me/' + liffId + '?userId=' + userId + (userGistId ? '&gistId=' + userGistId : '');
  const todayStr = getTodayDateString();
  const userLang = getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';

  function buildMenuBtn(text, action, bgColor, textColor = "#000000") {
    const isDarkBg = bgColor === "#000000" || bgColor === "#18181B";
    const shadowColor = isDarkBg ? "#3F3F46" : "#000000";

    const innerBtn = {
      type: "box",
      layout: "vertical",
      flex: 1,
      backgroundColor: bgColor,
      borderColor: "#000000",
      borderWidth: "2px",
      cornerRadius: "9px",
      paddingTop: "8px",
      paddingBottom: "8px",
      paddingStart: "4px",
      paddingEnd: "4px",
      alignItems: "center",
      justifyContent: "center",
      contents: [
        {
          type: "text",
          text: text,
          weight: "bold",
          size: isEn ? "xxs" : "xs",
          color: textColor,
          align: "center",
          wrap: true
        }
      ]
    };

    return {
      type: "box",
      layout: "vertical",
      flex: 1,
      backgroundColor: shadowColor,
      cornerRadius: "11px",
      paddingTop: "0px",
      paddingStart: "0px",
      paddingBottom: "2.5px",
      paddingEnd: "2.5px",
      action: action,
      contents: [innerBtn]
    };
  }

  function buildMenuSection(titleEmoji, titleText, rows) {
    const innerCard = {
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFFFFF",
      borderColor: "#000000",
      borderWidth: "2px",
      cornerRadius: "12px",
      paddingAll: "10px",
      spacing: "sm",
      contents: [
        {
          type: "box",
          layout: "horizontal",
          alignItems: "center",
          contents: [
            {
              type: "text",
              text: `${titleEmoji} ${titleText}`,
              weight: "bold",
              size: "xs",
              color: "#000000",
              flex: 1,
              wrap: true
            }
          ]
        },
        ...rows
      ]
    };

    return {
      type: "box",
      layout: "vertical",
      backgroundColor: "#000000",
      cornerRadius: "14px",
      paddingBottom: "3px",
      paddingEnd: "3px",
      contents: [innerCard]
    };
  }

  return {
    type: "flex",
    altText: isEn ? "🛠️ Daily Diet Guide & Commands" : "🛠️ Daily Diet 操作說明與所有功能指令手冊",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#18181B",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🛠️ DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", flex: 0, wrap: true },
              { type: "text", text: isEn ? "Command Manual" : "全功能操作手冊", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "Tap any button below to trigger actions 🐼👇" : "點擊下方任何按鈕，直接執行對應操作 🐼👇",
            color: "#FFFFFF",
            weight: "bold",
            size: "xs",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#F4F4F5",
        spacing: "md",
        paddingAll: "14px",
        contents: [
          // 📸 最推薦核心用法提示
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#000000",
            cornerRadius: "14px",
            paddingBottom: "3px",
            paddingEnd: "3px",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#DCFCE7",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingAll: "10px",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    alignItems: "center",
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "📸 Direct Photo AI Recognition" : "📸 最神用法：直接丟食物照片",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        flex: 1,
                        wrap: true
                      },
                      {
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#000000",
                        cornerRadius: "8px",
                        width: isEn ? "48px" : "44px",
                        height: "20px",
                        alignItems: "center",
                        justifyContent: "center",
                        flex: 0,
                        contents: [
                          {
                            type: "text",
                            text: isEn ? "SNAP" : "最推薦",
                            size: "xxs",
                            color: "#86EFAC",
                            weight: "bold",
                            align: "center",
                            gravity: "center",
                            wrap: true
                          }
                        ]
                      }
                    ]
                  },
                  {
                    type: "text",
                    text: isEn
                      ? "No buttons needed! Just send any food photo into this chat, and AI will calculate calories & macros instantly 🐼✨"
                      : "不用找任何按鈕、不用開網頁！直接在聊天室丟食物照片，AI 熊貓自動辨識餐點並精算熱量與三大營養素 🐼✨",
                    size: "xxs",
                    color: "#14532D",
                    margin: "xs",
                    wrap: true
                  }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#000000",
            cornerRadius: "14px",
            paddingBottom: "3px",
            paddingEnd: "3px",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FEF08A",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingAll: "10px",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    alignItems: "center",
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "🎙️ Full Voice Control" : "🎙️ 全功能支援語音說話",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        flex: 1,
                        wrap: true
                      },
                      {
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#000000",
                        cornerRadius: "8px",
                        width: isEn ? "48px" : "44px",
                        height: "20px",
                        alignItems: "center",
                        justifyContent: "center",
                        flex: 0,
                        contents: [
                          {
                            type: "text",
                            text: isEn ? "VOICE" : "免打字",
                            size: "xxs",
                            color: "#FDE047",
                            weight: "bold",
                            align: "center",
                            gravity: "center",
                            wrap: true
                          }
                        ]
                      }
                    ]
                  },
                  {
                    type: "text",
                    text: isEn
                      ? "Hold the LINE mic button to talk! Log meals, record weight, track water, or consult your coach — you can do EVERYTHING by voice 🐼✨"
                      : "長按 LINE 麥克風直接說話！記飲食、報體重、記喝水、問教練，所有事情用語音都能一秒搞定 🐼✨",
                    size: "xxs",
                    color: "#713F12",
                    margin: "xs",
                    wrap: true
                  }
                ]
              }
            ]
          },
          // 🍽️ 智能推薦下一餐提示
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#000000",
            cornerRadius: "14px",
            paddingBottom: "3px",
            paddingEnd: "3px",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FEF08A",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingAll: "10px",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    alignItems: "center",
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "🍽️ Smart Meal Advisor (What to Eat?)" : "🍽️ 智能菜單推薦：建議吃什麼",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        flex: 1,
                        wrap: true
                      },
                      {
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#000000",
                        cornerRadius: "8px",
                        width: isEn ? "52px" : "44px",
                        height: "20px",
                        alignItems: "center",
                        justifyContent: "center",
                        flex: 0,
                        contents: [
                          {
                            type: "text",
                            text: isEn ? "SMART" : "超貼心",
                            size: "xxs",
                            color: "#FDE047",
                            weight: "bold",
                            align: "center",
                            gravity: "center",
                            wrap: true
                          }
                        ]
                      }
                    ]
                  },
                  {
                    type: "text",
                    text: isEn
                      ? "Don't know what to eat next? Tap the '🍽️ What to Eat' quick reply button anytime or type 'What should I eat'. AI calculates your remaining calories & protein and gives 3 targeted meal plans!"
                      : "不知道下一餐吃什麼？點擊下方常駐快捷鍵「🍽️ 建議吃什麼」或直接輸入「吃什麼」，AI 自動調閱今日剩餘熱量與蛋白質缺口，秒出精準外食方案！",
                    size: "xxs",
                    color: "#713F12",
                    margin: "xs",
                    wrap: true
                  }
                ]
              }
            ]
          },
          buildMenuSection(
            "⚡",
            isEn ? "Quick Log & Recommendations" : "快速記錄與智能推薦",
            [
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "⭐ Favorites" : "⭐ 常用餐點",
                    {
                      type: "postback",
                      label: isEn ? "Favorites" : "常用餐點",
                      data: JSON.stringify({ action: 'viewFavorites' }),
                      displayText: isEn ? "Favorites" : "常用"
                    },
                    "#FEF08A"
                  ),
                  buildMenuBtn(
                    isEn ? "🍽️ What to Eat" : "🍽️ 建議吃什麼",
                    {
                      type: "message",
                      label: isEn ? "What to Eat" : "建議吃什麼",
                      text: isEn ? "What should I eat" : "建議吃什麼"
                    },
                    "#DCFCE7"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "💧 +500ml Water" : "💧 補水 500",
                    {
                      type: "postback",
                      label: isEn ? "Water" : "補水 500",
                      data: JSON.stringify({ action: 'quickWater', amount: 500 }),
                      displayText: isEn ? "💧 Drink 500ml water" : "💧 喝水 +500ml"
                    },
                    "#E0F2FE"
                  ),
                  buildMenuBtn(
                    isEn ? "📊 Summary" : "📊 今日總結",
                    {
                      type: "postback",
                      label: isEn ? "Summary" : "今日總結",
                      data: JSON.stringify({ action: 'save' }),
                      displayText: isEn ? "Daily Summary" : "今日"
                    },
                    "#000000",
                    "#FFFFFF"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "📸 AI Camera" : "📸 拍照指引",
                    {
                      type: "postback",
                      label: isEn ? "Camera" : "拍照指引",
                      data: JSON.stringify({ action: 'guideCamera' }),
                      displayText: isEn ? "Camera" : "拍照"
                    },
                    "#FEE2E2"
                  )
                ]
              }
            ]
          ),
          buildMenuSection(
            "📈",
            isEn ? "History & Trends" : "歷程與歷史回顧",
            [
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "📈 7-Day Trend" : "📈 7 日週報",
                    {
                      type: "postback",
                      label: isEn ? "7-Day Trend" : "7 日週報",
                      data: JSON.stringify({ action: 'viewWeeklyTrends' }),
                      displayText: isEn ? "7-Day Trend" : "週報"
                    },
                    "#FEF9C3"
                  ),
                  buildMenuBtn(
                    isEn ? "📅 Select Date" : "📅 選擇日期",
                    {
                      type: "datetimepicker",
                      label: isEn ? "Select Date" : "選擇日期",
                      data: JSON.stringify({ action: 'pickDate' }),
                      mode: "date",
                      initial: todayStr,
                      max: todayStr
                    },
                    "#EFF6FF"
                  )
                ]
              }
            ]
          ),
          buildMenuSection(
            "⚖️",
            isEn ? "Weight & Digestion" : "體態與排便紀錄",
            [
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "⚖️ Log Weight" : "⚖️ 記體重",
                    {
                      type: "postback",
                      label: isEn ? "Weight" : "記體重",
                      data: JSON.stringify({ action: 'promptWeight' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn ? "Weight 60.0" : "體重 60.0"
                    },
                    "#EFF6FF"
                  ),
                  buildMenuBtn(
                    isEn ? "💩 Log Poop" : "💩 便便打卡",
                    {
                      type: "postback",
                      label: isEn ? "Poop" : "便便打卡",
                      data: JSON.stringify({ action: 'logPoop' }),
                      displayText: isEn ? "💩 Log Poop" : "💩 便便打卡"
                    },
                    "#FEF3C7"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "📈 View Trends Chart" : "📈 查看個人趨勢圖表",
                    {
                      type: "postback",
                      label: isEn ? "Trends Chart" : "趨勢圖表",
                      data: JSON.stringify({ action: 'weightTrend' }),
                      displayText: isEn ? "📈 Weight Chart" : "📈 體重圖表"
                    },
                    "#EDE9FE"
                  )
                ]
              }
            ]
          ),
          buildMenuSection(
            "⚙️",
            isEn ? "Goals & Settings" : "目標設定與管理",
            [
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "🎯 Smart Goals" : "🎯 智能目標",
                    {
                      type: "postback",
                      label: isEn ? "Goals" : "智能目標",
                      data: JSON.stringify({ action: 'goalGuide' }),
                      displayText: isEn ? "Smart Goals" : "設定目標"
                    },
                    "#DCFCE7"
                  ),
                  buildMenuBtn(
                    isEn ? "🎭 Coach Persona" : "🎭 切換性格",
                    {
                      type: "postback",
                      label: isEn ? "Persona" : "切換性格",
                      data: JSON.stringify({ action: 'choosePersona' }),
                      displayText: isEn ? "Coach Persona" : "切換性格"
                    },
                    "#F3E8FF"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "📋 Manage Logs" : "📋 管理紀錄",
                    {
                      type: "postback",
                      label: isEn ? "Manage Logs" : "管理紀錄",
                      data: JSON.stringify({ action: 'manageMeals' }),
                      displayText: isEn ? "Manage Logs" : "管理"
                    },
                    "#FEE2E2"
                  ),
                  buildMenuBtn(
                    isEn ? "🐛 Bug Report" : "🐛 問題回報",
                    {
                      type: "postback",
                      label: isEn ? "Report" : "問題回報",
                      data: JSON.stringify({ action: 'bugReport' }),
                      inputOption: "openKeyboard",
                      fillInText: isEn ? "Bug: " : "回報 "
                    },
                    "#F1F5F9"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "🔤 Language" : "🔤 語言切換",
                    {
                      type: "postback",
                      label: isEn ? "Language" : "語言切換",
                      data: JSON.stringify({ action: 'chooseLanguage' }),
                      displayText: isEn ? "Language" : "切換語言"
                    },
                    "#FEF9C3"
                  )
                ]
              }
            ]
          ),
          buildMenuSection(
            "🔗",
            isEn ? "Account Binding (Cross-Platform)" : "帳號綁定（跨平台同步）",
            [
              {
                type: "text",
                text: isEn
                  ? "Direction: generate the code on the account WITH your records (main), redeem 「綁定 <code>」 on the other platform — that platform then uses the main account's records. Generating a code here links other platforms to this LINE account."
                  : "方向：在有紀錄的主帳號產生綁定碼，在另一個平台傳「綁定 <碼>」兌換，之後該平台用主帳號的紀錄。在這裡產生碼，是把其他平台綁到這個 LINE 帳號。",
                size: "xxs",
                color: "#52525B",
                wrap: true
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "🔗 Get Binding Code" : "🔗 產生綁定碼",
                    { type: "message", label: isEn ? "Binding Code" : "綁定碼", text: "綁定碼" },
                    "#DCFCE7"
                  ),
                  buildMenuBtn(
                    isEn ? "❓ Binding Steps" : "❓ 綁定說明",
                    { type: "message", label: isEn ? "Binding Steps" : "綁定說明", text: "綁定" },
                    "#FEF9C3"
                  )
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildMenuBtn(
                    isEn ? "📋 Link Status" : "📋 綁定狀態",
                    { type: "message", label: isEn ? "Link Status" : "綁定狀態", text: "綁定狀態" },
                    "#EFF6FF"
                  ),
                  buildMenuBtn(
                    isEn ? "✂️ Unlink" : "✂️ 解除綁定",
                    { type: "message", label: isEn ? "Unlink" : "解除綁定", text: "解除綁定" },
                    "#FEE2E2"
                  )
                ]
              }
            ]
          )
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📱 Open Personal Diet Diary" : "📱 開啟個人飲食日記",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Open Diary" : "開啟個人飲食日記",
              uri: appTargetUrl
            }
          })
        ]
      }
    }
  };
}

// ========================================================
// 🐼 11. 歡迎新用戶 / 舊用戶連動卡片
// ========================================================

function generateWelcomeFlex(userId, liffId, userGistId, lang) {
  const isEn = lang === 'en';
  const appTargetUrl = 'https://liff.line.me/' + liffId + '?userId=' + userId + (userGistId ? '&gistId=' + userGistId : '');
  const heroImageUrl = "https://raw.githubusercontent.com/WinnieLineer/daily-diet/main/public/cover-photo.jpg";

  return {
    type: "flex",
    altText: isEn ? "🐼 Welcome to Daily Diet Nutrition Butler!" : "🐼 歡迎使用 Daily Diet 隨身飲食管家！",
    contents: {
      type: "bubble",
      size: "mega",
      hero: {
        type: "image",
        url: heroImageUrl,
        size: "full",
        aspectRatio: "20:11",
        aspectMode: "cover"
      },
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#000000",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
              { type: "text", text: isEn ? "AI Butler" : "AI 智能管家", color: "#A1A1AA", size: "xs", align: "end", wrap: true }
            ]
          },
          {
            type: "text",
            text: isEn ? "✨ Snap & Log in Seconds · No App Needed" : "✨ 隨手拍 · 秒速記 · 免開網頁",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "14px",
        backgroundColor: "#FAFAFA",
        contents: [
          // 💡 核心亮點卡片：為什麼在 LINE 記超好用
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FFFFFF",
            borderColor: "#000000",
            borderWidth: "2px",
            cornerRadius: "14px",
            paddingAll: "12px",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                justifyContent: "space-between",
                contents: [
                  {
                    type: "text",
                    text: isEn ? "⚡ 3 Easiest Ways to Log" : "⚡ 3 招神速上手，超好用！",
                    weight: "bold",
                    size: "sm",
                    color: "#000000",
                    wrap: true,
                    flex: 1
                  },
                  {
                    type: "box",
                    layout: "horizontal",
                    backgroundColor: "#FDE047",
                    borderColor: "#000000",
                    borderWidth: "1.5px",
                    cornerRadius: "6px",
                    paddingStart: "8px",
                    paddingEnd: "8px",
                    paddingTop: "2px",
                    paddingBottom: "2px",
                    alignItems: "center",
                    justifyContent: "center",
                    flex: 0,
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "SUPER FAST" : "免下載APP",
                        weight: "bold",
                        size: "xxs",
                        color: "#000000",
                        align: "center",
                        wrap: true
                      }
                    ]
                  }
                ]
              },
              // 1. 📸 拍照記餐
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                alignItems: "flex-start",
                contents: [
                  {
                    type: "text",
                    text: "📸",
                    size: "md",
                    flex: 0
                  },
                  {
                    type: "box",
                    layout: "vertical",
                    spacing: "none",
                    flex: 1,
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "1. Snap Food Photos (Recommended)" : "1. 拍照即記錄（最推薦）",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        wrap: true
                      },
                      {
                        type: "text",
                        text: isEn ? "Send any meal or drink photo directly into this chat! AI calculates calories & macros instantly." : "便當、飲料、點心拍照直接丟聊天室！AI立刻為您分析熱量與營養素。",
                        size: "xxs",
                        color: "#52525B",
                        wrap: true
                      }
                    ]
                  }
                ]
              },
              // 2. 💬 文字或語音記餐
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                alignItems: "flex-start",
                contents: [
                  {
                    type: "text",
                    text: "🎙️",
                    size: "md",
                    flex: 0
                  },
                  {
                    type: "box",
                    layout: "vertical",
                    spacing: "none",
                    flex: 1,
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "2. Voice or Text (Super Fast)" : "2. 語音或文字（免打字）",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        wrap: true
                      },
                      {
                        type: "text",
                        text: isEn ? "Type \"Chicken salad + black tea\" or hold the mic to say \"Weight 65kg, drank 500ml water\"!" : "輸入「排骨便當+無糖豆漿」或長按麥克風說「喝水500、體重65公斤」，秒速入帳！",
                        size: "xxs",
                        color: "#52525B",
                        wrap: true
                      }
                    ]
                  }
                ]
              },
              // 3. 📊 圖文選單看報表
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                alignItems: "flex-start",
                contents: [
                  {
                    type: "text",
                    text: "📊",
                    size: "md",
                    flex: 0
                  },
                  {
                    type: "box",
                    layout: "vertical",
                    spacing: "none",
                    flex: 1,
                    contents: [
                      {
                        type: "text",
                        text: isEn ? "3. Interactive Menu & Dashboard" : "3. 點選單隨時查（精緻報表）",
                        weight: "bold",
                        size: "xs",
                        color: "#000000",
                        wrap: true
                      },
                      {
                        type: "text",
                        text: isEn ? "Tap bottom menu for Daily Summary, Water Log, or Open Web Report for 30-day trends!" : "點下方選單「今日總結」快速掌握；想看長期曲線或歷史日曆再點「個人報表」！",
                        size: "xxs",
                        color: "#52525B",
                        wrap: true
                      }
                    ]
                  }
                ]
              }
            ]
          },
          // 🔘 行動按鈕區
          {
            type: "box",
            layout: "vertical",
            spacing: "sm",
            contents: [
              createNeoFlexButton({
                label: isEn ? "📸 Snap First Meal (Try It Now)" : "📸 拍照試算第一餐（直接體驗）",
                variant: "accent",
                size: "md",
                action: {
                  type: "postback",
                  label: isEn ? "Camera Guide" : "拍照試算",
                  data: JSON.stringify({ action: 'guideCamera' }),
                  displayText: isEn ? "📸 Open Camera" : "📸 拍照試算"
                }
              }),
              createNeoFlexButton({
                label: isEn ? "📖 View All Features & Commands" : "📖 查看功能手冊與常用指令",
                variant: "white",
                size: "md",
                action: {
                  type: "postback",
                  label: isEn ? "Command Guide" : "功能手冊",
                  data: JSON.stringify({ action: 'onboarding', type: 'new' }),
                  displayText: isEn ? "Guide" : "說明"
                }
              }),
              // 🔗 跨平台帳號綁定（2026-12-11 Winnie：歡迎詞也要有）
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#F0FDF4",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingAll: "10px",
                spacing: "sm",
                contents: [
                  {
                    type: "text",
                    text: isEn
                      ? "🔗 Also use WhatsApp / Messenger / Telegram / Web? Link them to share one set of records: generate a binding code on the account with your records, then send 「綁定 <code>」 on the other platform."
                      : "🔗 也用 WhatsApp / Messenger / Telegram / Web？綁定後共用同一份紀錄：在有紀錄的帳號產生綁定碼，到另一個平台傳「綁定 <碼>」即可。",
                    size: "xxs",
                    color: "#166534",
                    weight: "bold",
                    wrap: true
                  },
                  createNeoFlexButton({
                    label: isEn ? "🔗 Get Binding Code" : "🔗 產生綁定碼",
                    variant: "white",
                    size: "sm",
                    action: { type: "message", label: isEn ? "Binding Code" : "綁定碼", text: "綁定碼" }
                  })
                ]
              },
              // 🌐 老朋友入口 (小巧精緻)
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                justifyContent: "center",
                paddingTop: "4px",
                action: {
                  type: "postback",
                  label: isEn ? "Sync Web Data" : "Web 舊用戶連動",
                  data: JSON.stringify({ action: 'onboarding', type: 'web_user' }),
                  displayText: isEn ? "Sync Web Data" : "Web 舊用戶連動"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "🌐 Used Web app before? Tap to sync ➔" : "🌐 用過 Web 版？點此綁定歷史資料 ➔",
                    size: "xxs",
                    color: "#71717A",
                    align: "center",
                    decoration: "underline",
                    wrap: true
                  }
                ]
              }
            ]
          }
        ]
      }
    },
    quickReply: {
      items: [
        {
          type: "action",
          action: {
            type: "camera",
            label: isEn ? "📷 Camera" : "📷 拍照記錄"
          }
        },
        {
          type: "action",
          action: {
            type: "cameraRoll",
            label: isEn ? "🖼️ Album" : "🖼️ 挑選照片"
          }
        },
        {
          type: "action",
          action: {
            type: "postback",
            label: isEn ? "💧 +500ml Water" : "💧 喝水 500",
            data: JSON.stringify({ action: 'quickWater', amount: 500 }),
            displayText: isEn ? "💧 Drink 500ml water" : "💧 喝水 500ml"
          }
        },
        {
          type: "action",
          action: {
            type: "message",
            label: isEn ? "📊 Daily Summary" : "📊 今日總結",
            text: isEn ? "Daily Summary" : "今日總結"
          }
        },
        {
          type: "action",
          action: {
            type: "message",
            label: isEn ? "📖 Guide" : "📖 使用手冊",
            text: isEn ? "Guide" : "說明"
          }
        }
      ]
    }
  };
}

function generateWebUserGuideFlex(userId, liffId, userGistId, props, lang) {
  const isEn = lang === 'en';
  const appTargetUrl = 'https://liff.line.me/' + liffId + '?userId=' + userId + (userGistId ? '&gistId=' + userGistId : '');

  return {
    type: "flex",
    altText: isEn ? "🌐 Welcome Back! Web Record Sync Guide" : "🌐 歡迎老朋友！Web 紀錄無縫同步指南",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#18181B",
        paddingAll: "14px",
        contents: [
          { type: "text", text: isEn ? "🌐 Welcome Back! Sync Web Data" : "🌐 歡迎老朋友！無縫連動 Web 紀錄", weight: "bold", size: "md", color: "#FDE047", wrap: true },
          { type: "text", text: isEn ? "Bind your Gist ID to sync 100% of meals & targets!" : "綁定 Gist ID，讓歷史餐點與目標 100% 雙向同步！", size: "xxs", color: "#E4E4E7", margin: "xs", wrap: true }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            backgroundColor: "#FEF9C3",
            cornerRadius: "10px",
            paddingAll: "12px",
            contents: [
              { type: "text", text: isEn ? "📌 3 Quick Steps to Link:" : "📌 簡單 3 步驟完成連動：", weight: "bold", size: "xs", color: "#854D0E", wrap: true },
              { type: "text", text: isEn ? "1. Open Diary from button below" : "1. 點擊下方按鈕開啟個人飲食日記", size: "xxs", color: "#713F12", wrap: true },
              { type: "text", text: isEn ? "2. Go to Settings ➔ Cloud Backup to copy Gist ID" : "2. 前往右上角「⚙️ 設定」➔「雲端備份」複製 Gist ID", size: "xxs", color: "#713F12", wrap: true },
              { type: "text", text: isEn ? "3. Tap 'Bind Gist' and send: Bind <YourGistId>" : "3. 點擊下方「填入綁定指令」，送出「綁定 您的GistID」即可！", size: "xxs", color: "#713F12", wrap: true }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "12px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "📱 Open Diary to Copy Gist ID" : "📱 開啟個人飲食日記複製 ID",
            variant: "accent",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Copy Gist ID" : "複製 Gist ID",
              uri: appTargetUrl
            }
          }),
          createNeoFlexButton({
            label: isEn ? "☁️ Fill 'Bind Gist'" : "☁️ 填入「綁定 Gist」",
            variant: "white",
            size: "md",
            action: {
              type: "postback",
              label: isEn ? "☁️ Fill 'Bind Gist'" : "☁️ 填入「綁定 Gist」",
              data: JSON.stringify({ action: 'fillGist' }),
              inputOption: "openKeyboard",
              fillInText: isEn ? "Bind " : "綁定 "
            }
          })
        ]
      }
    }
  };
}

function generateBugReportAckFlex(userText, isSuccess, lang) {
  // 保持向後相容：若傳入 (userText, liffId, userGistId, lang)
  if (typeof isSuccess === 'string' && typeof lang === 'string') {
    lang = arguments[3] || 'zh-TW';
    isSuccess = true;
  }
  const isEn = lang === 'en';
  const success = isSuccess !== false;

  return {
    type: "flex",
    altText: isEn ? "🛠️ Thank you for your feedback! Submitted to team" : "🛠️ 感謝您的問題回報！已同步送交開發團隊",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#18181B",
        paddingAll: "14px",
        contents: [
          {
            type: "text",
            text: success
              ? (isEn ? "🛠️ Feedback Received!" : "🛠️ 問題回報已送達！")
              : (isEn ? "🛠️ Report Recorded!" : "🛠️ 問題回報已記錄！"),
            weight: "bold",
            size: "md",
            color: "#FDE047",
            wrap: true
          },
          {
            type: "text",
            text: success
              ? (isEn ? "Submitted to engineering team 🐼❤️" : "已即時發送至工程團隊信箱 🐼❤️")
              : (isEn ? "Logged locally, team will review 🐼❤️" : "已為您留存紀錄，團隊將儘速處理 🐼❤️"),
            size: "xxs",
            color: "#A1A1AA",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          {
            type: "text",
            text: success
              ? (isEn ? "✅ Dispatched to Team Email:" : "✅ 已即時發送郵件通報至工程團隊：")
              : (isEn ? "📋 Recorded Content:" : "📋 已記錄之問題內容："),
            size: "xs",
            color: success ? "#15803D" : "#D97706",
            weight: "bold",
            wrap: true
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF2F2",
            borderColor: "#FECACA",
            borderWidth: "1.5px",
            cornerRadius: "8px",
            paddingAll: "10px",
            contents: [
              {
                type: "text",
                text: userText || (isEn ? 'No text details' : '無文字詳情'),
                size: "xs",
                color: "#991B1B",
                wrap: true,
                weight: "bold"
              }
            ]
          },
          {
            type: "text",
            text: isEn
              ? "Your feedback is vital to making Daily Diet better. Thank you!"
              : "您的每一則回報都是讓 Daily Diet 變得更好的動力，感謝您！",
            size: "xxs",
            color: "#71717A",
            wrap: true,
            margin: "sm"
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "10px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#F4F4F5",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "10px",
                paddingTop: "8px",
                paddingBottom: "8px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "message",
                  label: isEn ? "Guide" : "手冊",
                  text: isEn ? "Guide" : "說明"
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "💡 Guide" : "💡 全功能手冊",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FEE2E2",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "10px",
                paddingTop: "8px",
                paddingBottom: "8px",
                paddingStart: "4px",
                paddingEnd: "4px",
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                action: {
                  type: "postback",
                  label: isEn ? "Report" : "回報",
                  data: JSON.stringify({ action: 'bugReport' }),
                  inputOption: "openKeyboard",
                  fillInText: isEn ? "Bug: " : "回報 "
                },
                contents: [
                  {
                    type: "text",
                    text: isEn ? "🐛 Report More" : "🐛 再次回報",
                    weight: "bold",
                    size: isEn ? "xxs" : "xs",
                    color: "#000000",
                    align: "center",
                    wrap: true
                  }
                ]
              }
            ]
          }
        ]
      }
    }
  };
}

/**
 * 🛠️ 官方服務全面恢復公告 (LINE Flex 專用卡片)
 * 精緻無行銷內容、純粹且細緻的故障修復與全線運作通報
 */
function generateFeatureAnnouncementFlex(userId, liffId, userGistId, props, lang) {
  const isEn = lang === 'en';
  const appTargetUrl = 'https://liff.line.me/' + liffId + '?userId=' + (userId || '') + (userGistId ? '&gistId=' + userGistId : '');

  return {
    type: "flex",
    altText: isEn ? "🍽️ New Feature: 'What to Eat Next?' AI Meal Advisor is Live! 🐼" : "🍽️ 全新重磅功能：「接下來吃什麼？」AI 智能菜單推薦正式上線！ 🐼",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#09090B",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#78350F",
                borderColor: "#F59E0B",
                borderWidth: "1px",
                cornerRadius: "10px",
                paddingStart: "8px",
                paddingEnd: "8px",
                paddingTop: "3px",
                paddingBottom: "3px",
                alignItems: "center",
                spacing: "xs",
                contents: [
                  {
                    type: "box",
                    layout: "vertical",
                    backgroundColor: "#FBBF24",
                    cornerRadius: "10px",
                    width: "6px",
                    height: "6px",
                    contents: [{ type: "filler" }]
                  },
                  {
                    type: "text",
                    text: isEn ? "MAJOR NEW FEATURE" : "重磅新功能登場",
                    color: "#FDE68A",
                    weight: "bold",
                    size: "xxs",
                    wrap: true
                  }
                ]
              },
              {
                type: "text",
                text: "2026.11.22",
                color: "#71717A",
                size: "xxs",
                align: "end",
                weight: "bold",
                wrap: true
              }
            ]
          },
          {
            type: "text",
            text: isEn ? "“What to Eat Next?” AI Smart Meal Advisor" : "「接下來吃什麼？」AI 智能菜單推薦",
            color: "#FAFAFA",
            weight: "bold",
            size: "md",
            margin: "sm",
            wrap: true
          },
          {
            type: "text",
            text: isEn 
              ? "No more food dilemma! Customized to your daily remaining calorie & protein budget."
              : "不再為每餐糾結！AI 根據今日攝入與體態目標，精準計算專屬菜單。",
            color: "#A1A1AA",
            size: "xxs",
            margin: "xs",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "14px",
        backgroundColor: "#FFFFFF",
        contents: [
          // 區塊 1: 功能核心理念
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF9C3",
            borderColor: "#FACC15",
            borderWidth: "1.5px",
            cornerRadius: "12px",
            paddingAll: "12px",
            contents: [
              {
                type: "text",
                text: isEn ? "🍽️ Instant Meal Answers Tailored to You" : "🍽️ 不再糾結！AI 隨身營養師秒出菜單",
                weight: "bold",
                size: "xs",
                color: "#713F12",
                wrap: true
              },
              {
                type: "text",
                text: isEn
                  ? "“What should I eat for dinner?” “How much protein do I still need?” Just ask in chat! Coach Panda analyzes your remaining calorie & protein budget in real-time, instantly delivering 3 practical, tailored choices with 1-click logging!"
                  : "每到用餐時間總在想「午餐吃什麼？」、「今天蛋白質還差多少？」現在只要一句話，熊貓教練即時分析您今天的剩餘熱量與蛋白質缺口，秒出 3 大超接地氣美味方案！",
                size: "xxs",
                color: "#854D0E",
                margin: "xs",
                wrap: true
              }
            ]
          },
          // 區塊 2: 4大核心亮點清單
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#000000",
            cornerRadius: "12px",
            paddingBottom: "3px",
            paddingEnd: "3px",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#FFFBEB",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "10px",
                paddingAll: "12px",
                spacing: "sm",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    contents: [
                      { type: "text", text: isEn ? "✨ 4 Major Highlights" : "✨ 4 大核心特色一覽", weight: "bold", size: "xs", color: "#92400E", flex: 1, wrap: true },
                      {
                        type: "box",
                        layout: "vertical",
                        backgroundColor: "#D97706",
                        cornerRadius: "8px",
                        paddingStart: "6px",
                        paddingEnd: "6px",
                        paddingTop: "2px",
                        paddingBottom: "2px",
                        flex: 0,
                        contents: [
                          { type: "text", text: isEn ? "LIVE NOW" : "全面上線", size: "xxs", color: "#FFFFFF", weight: "bold", wrap: true }
                        ]
                      }
                    ]
                  },
                  // 項目 1
                  {
                    type: "box",
                    layout: "horizontal",
                    spacing: "xs",
                    alignItems: "flex-start",
                    contents: [
                      { type: "text", text: "•", size: "xs", color: "#B45309", weight: "bold", flex: 0 },
                      {
                        type: "text",
                        text: isEn 
                          ? "Dynamic Budget Gap: Automatically deducts logged meals to compute remaining calories and protein gap—guaranteed not to recommend duplicate dishes!"
                          : "缺額精準運算：自動扣除今日已吃熱量與三大營養素，算出剩餘熱量與蛋白質缺口，絕不推薦重複菜色！",
                        size: "xxs",
                        color: "#78350F",
                        flex: 1,
                        wrap: true
                      }
                    ]
                  },
                  // 項目 2
                  {
                    type: "box",
                    layout: "horizontal",
                    spacing: "xs",
                    alignItems: "flex-start",
                    contents: [
                      { type: "text", text: "•", size: "xs", color: "#B45309", weight: "bold", flex: 0 },
                      {
                        type: "text",
                        text: isEn
                          ? "Time-of-Day Context: Automatically adapts whether it's breakfast, lunch, snack, dinner, or healthy late-night craving."
                          : "時段情境感應：自動識別早午晚餐、下午補給或深夜暖胃，給予最符合當下的飲食策略。",
                        size: "xxs",
                        color: "#78350F",
                        flex: 1,
                        wrap: true
                      }
                    ]
                  },
                  // 項目 3
                  {
                    type: "box",
                    layout: "horizontal",
                    spacing: "xs",
                    alignItems: "flex-start",
                    contents: [
                      { type: "text", text: "•", size: "xs", color: "#B45309", weight: "bold", flex: 0 },
                      {
                        type: "text",
                        text: isEn
                          ? "3 Practical Scenarios: 7-Eleven/FamilyMart grab-and-go, healthy takeout bentos, or 5-min home prep."
                          : "3大情境菜單：超商隨手買、外食健康水煮便當、5分鐘自煮，附熱量、蛋白質與營養推薦理由！",
                        size: "xxs",
                        color: "#78350F",
                        flex: 1,
                        wrap: true
                      }
                    ]
                  },
                  // 項目 4
                  {
                    type: "box",
                    layout: "horizontal",
                    spacing: "xs",
                    alignItems: "flex-start",
                    contents: [
                      { type: "text", text: "•", size: "xs", color: "#B45309", weight: "bold", flex: 0 },
                      {
                        type: "text",
                        text: isEn
                          ? "1-Click Direct Log: Tap “Log This Meal” on the card to log it into your diary instantly with zero typing!"
                          : "一鍵極速記餐：在推薦卡片點擊「➕ 一鍵記下此餐」，系統直接登錄日記，連打字都省了！",
                        size: "xxs",
                        color: "#78350F",
                        flex: 1,
                        wrap: true
                      }
                    ]
                  }
                ]
              }
            ]
          },
          // 區塊 3: 快速體驗教學
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#F4F4F5",
            borderColor: "#E4E4E7",
            borderWidth: "1.5px",
            cornerRadius: "10px",
            paddingAll: "10px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: isEn ? "💬 HOW TO USE" : "💬 兩種極速體驗方式",
                size: "xxs",
                color: "#71717A",
                weight: "bold",
                wrap: true
              },
              {
                type: "text",
                text: isEn
                  ? "1. In LINE Chat: Type “What should I eat next?” or “Dinner recommendation”.\n2. In Web App: Click the “🍽️ What to Eat Next?” button on Dashboard."
                  : "1. LINE 聊天室：直接在對話框輸入「接下來吃什麼」或「晚餐吃什麼」\n2. Web 網頁端：首頁今日進度下方點擊「🍽️ 接下來吃什麼？」按鈕",
                size: "xxs",
                color: "#27272A",
                wrap: true
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          createNeoFlexButton({
            label: isEn ? "🍽️ Ask Panda What to Eat" : "🍽️ 立即體驗（問熊貓接下來吃什麼）",
            variant: "accent",
            size: "md",
            action: {
              type: "message",
              label: isEn ? "What to eat" : "接下來吃什麼",
              text: isEn ? "What should I eat next" : "接下來吃什麼"
            }
          }),
          createNeoFlexButton({
            label: isEn ? "📱 Open Web Diet Diary" : "📱 開啟 Web 個人飲食日記",
            variant: "white",
            size: "md",
            action: {
              type: "uri",
              label: isEn ? "Open Diary" : "開啟個人飲食日記",
              uri: appTargetUrl
            }
          })
        ]
      }
    }
  };
}

/**
 * 🍱 方案 B：LINE 原生卡片【AI 營養詳情 Flex 卡片】
 * 呈現包含 24 小時雲端縮圖、成分拆解、計算過程、完整巨量營養素與熊貓教練建議
 */
function generateMealInfoFlex(userId, targetMealOrId, targetDateStr, liffId, userGistId, props, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const userLang = lang || getUserLanguage(userId, props, userGistId);
  const isEn = userLang === 'en';
  const todayStr = targetDateStr || getTodayDateString();

  let meal = null;
  if (typeof targetMealOrId === 'object' && targetMealOrId !== null) {
    meal = targetMealOrId;
  } else {
    const todayLogs = getTodayLogs(userId, todayStr, props, userGistId);
    if (targetMealOrId) {
      // 1. 優先以 ID 比對
      meal = todayLogs.find(function(l) { return l.id && String(l.id) === String(targetMealOrId); });
      // 2. 依據數字編號 (1-based index)
      if (!meal && !isNaN(Number(targetMealOrId))) {
        var idx = parseInt(targetMealOrId, 10) - 1;
        if (idx >= 0 && idx < todayLogs.length) {
          meal = todayLogs[idx];
        }
      }
      // 3. 依據菜名關鍵字搜尋
      if (!meal) {
        var q = String(targetMealOrId).trim().toLowerCase();
        meal = todayLogs.find(function(l) { return (l.dish_name || '').toLowerCase().indexOf(q) !== -1; });
      }
    }
    // 若未指定或為 latest，預設取今日最後一筆餐點
    if (!meal && (!targetMealOrId || targetMealOrId === 'latest')) {
      if (todayLogs.length > 0) {
        meal = todayLogs[todayLogs.length - 1];
      }
    }
    // 若今日仍未找到，嘗試比對昨日
    if (!meal) {
      try {
        var yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        var yDateStr = Utilities.formatDate(yesterday, "Asia/Taipei", "yyyy-MM-dd");
        var yLogs = getTodayLogs(userId, yDateStr, props, userGistId);
        if (targetMealOrId) {
          meal = yLogs.find(function(l) { return l.id && String(l.id) === String(targetMealOrId); });
          if (!meal && !isNaN(Number(targetMealOrId))) {
            var yIdx = parseInt(targetMealOrId, 10) - 1;
            if (yIdx >= 0 && yIdx < yLogs.length) meal = yLogs[yIdx];
          }
          if (!meal) {
            var yq = String(targetMealOrId).trim().toLowerCase();
            meal = yLogs.find(function(l) { return (l.dish_name || '').toLowerCase().indexOf(yq) !== -1; });
          }
        } else if (yLogs.length > 0) {
          meal = yLogs[yLogs.length - 1];
        }
      } catch (ye) {}
    }
  }

  if (!meal) {
    return {
      type: "flex",
      altText: isEn ? "Meal Details Not Found" : "找不到餐點詳情",
      contents: {
        type: "bubble",
        size: "mega",
        header: {
          type: "box",
          layout: "vertical",
          backgroundColor: "#000000",
          paddingAll: "14px",
          contents: [
            { type: "text", text: "🐼 DAILY DIET", color: "#FDE047", weight: "bold", size: "sm", wrap: true },
            { type: "text", text: isEn ? "Meal Record Not Found" : "未找到該筆餐點詳情", color: "#FFFFFF", weight: "bold", size: "md", margin: "xs", wrap: true }
          ]
        },
        body: {
          type: "box",
          layout: "vertical",
          paddingAll: "16px",
          spacing: "md",
          contents: [
            { type: "text", text: isEn ? "Could not locate this meal record. It might have been deleted or expired." : "找不到此筆飲食紀錄，可能已被刪除或已逾期喔！🐼", size: "xs", color: "#71717A", wrap: true },
            createNeoFlexButton({
              label: isEn ? "📊 View Summary" : "📊 查看今日總結",
              variant: "black",
              size: "md",
              action: {
                type: "postback",
                label: isEn ? "Summary" : "今日總結",
                data: JSON.stringify({ action: 'save' }),
                displayText: isEn ? "Daily Summary" : "今日總結"
              }
            })
          ]
        }
      }
    };
  }

  var dishName = meal.dish_name || (isEn ? 'Meal' : '美味餐點');
  var cleanDishName = dishName.replace(/^[0-9]+(?:\.[0-9]+)?(?:\u500D\u7684|x\s*)/i, '').replace(/\s*\(.*\u500D.*\u4EFD\u91CF\)/g, '').trim().slice(0, 25);
  var cal = Number(meal.calories) || 0;
  var pro = Number(meal.protein) || 0;
  var carb = Number(meal.carbs) || 0;
  var fat = Number(meal.fat) || 0;
  var wat = Number(meal.water) || 0;
  var time = meal.time || '';
  var date = meal.date || todayStr || '';
  var mealId = meal.id || Date.now();
  var imageUrl = meal.image_url || meal.photo_url || null;

  var hero = imageUrl ? {
    type: "image",
    url: imageUrl,
    size: "full",
    aspectRatio: "16:9",
    aspectMode: "cover",
    action: {
      type: "uri",
      uri: imageUrl
    }
  } : undefined;

  var header = !hero ? {
    type: "box",
    layout: "vertical",
    backgroundColor: "#FDE047",
    paddingAll: "14px",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            backgroundColor: "#000000",
            cornerRadius: "8px",
            paddingStart: "8px",
            paddingEnd: "8px",
            paddingTop: "2px",
            paddingBottom: "2px",
            contents: [
              { type: "text", text: "🐼 AI NUTRITION", color: "#FDE047", weight: "bold", size: "xxs", wrap: true }
            ]
          },
          { type: "text", text: (date ? (date + " ") : "") + time, color: "#713F12", weight: "bold", size: "xs", align: "end", gravity: "center", wrap: true }
        ]
      },
      { type: "text", text: dishName, color: "#000000", weight: "bold", size: "xl", margin: "xs", wrap: true }
    ]
  } : undefined;

  var badges = [];
  if (meal.category) {
    var catEmoji = meal.category === 'breakfast' ? '🍳 ' : (meal.category === 'lunch' ? '🍱 ' : (meal.category === 'dinner' ? '🍲 ' : (meal.category === 'snack' ? '☕ ' : '')));
    badges.push({
      type: "box", layout: "horizontal", backgroundColor: "#F4F4F5", cornerRadius: "8px", borderColor: "#000000", borderWidth: "1.5px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px",
      contents: [{ type: "text", text: catEmoji + meal.category, size: "xxs", color: "#18181B", weight: "bold", wrap: true }]
    });
  }
  if (meal.model_used) {
    badges.push({
      type: "box", layout: "horizontal", backgroundColor: "#EFF6FF", cornerRadius: "8px", borderColor: "#000000", borderWidth: "1.5px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px",
      contents: [{ type: "text", text: "🤖 " + meal.model_used, size: "xxs", color: "#2563EB", weight: "bold", wrap: true }]
    });
  }
  if (imageUrl) {
    badges.push({
      type: "box", layout: "horizontal", backgroundColor: "#FEF08A", cornerRadius: "8px", borderColor: "#000000", borderWidth: "1.5px", paddingStart: "6px", paddingEnd: "6px", paddingTop: "2px", paddingBottom: "2px",
      contents: [{ type: "text", text: "📸 照片已同步 (24h)", size: "xxs", color: "#854D0E", weight: "bold", wrap: true }]
    });
  }

  var breakdownList = (meal.breakdown && Array.isArray(meal.breakdown)) ? meal.breakdown : [];
  var breakdownRows = breakdownList.slice(0, 6).map(function(item) {
    return {
      type: "box",
      layout: "horizontal",
      margin: "xs",
      contents: [
        { type: "text", text: "• " + (item.name || '品項') + (item.portion ? (" (" + item.portion + ")") : ""), size: "xxs", color: "#18181B", weight: "bold", flex: 5, wrap: true },
        { type: "text", text: (Number(item.calories) || 0) + " kcal" + (Number(item.protein) > 0 ? (" / " + item.protein + "g蛋") : ""), size: "xxs", color: "#E11D48", weight: "bold", align: "end", flex: 6, wrap: true }
      ]
    };
  });

  var curM = Number(meal.multiplier) || 1;
  var baseCal = meal.baseCalories !== undefined ? Number(meal.baseCalories) : (curM !== 1 ? Math.round(cal / curM) : cal);
  var basePro = meal.baseProtein !== undefined ? Number(meal.baseProtein) : (curM !== 1 ? Number((pro / curM).toFixed(1)) : pro);
  var baseCarb = meal.baseCarbs !== undefined ? Number(meal.baseCarbs) : (curM !== 1 ? Number((carb / curM).toFixed(1)) : carb);
  var baseFat = meal.baseFat !== undefined ? Number(meal.baseFat) : (curM !== 1 ? Number((fat / curM).toFixed(1)) : fat);
  var baseWat = meal.baseWater !== undefined ? Number(meal.baseWater) : (curM !== 1 ? Math.round(wat / curM) : wat);

  function buildPortionPill(label, m) {
    var isSelected = Math.abs(curM - m) < 0.01;
    return {
      type: "box",
      layout: "vertical",
      backgroundColor: isSelected ? "#000000" : "#FFFFFF",
      borderColor: "#000000",
      borderWidth: "2px",
      cornerRadius: "10px",
      paddingAll: "6px",
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      action: {
        type: "postback",
        label: label,
        data: JSON.stringify({
          action: "setMultiplier",
          id: mealId,
          m: m,
          baseCal: baseCal,
          basePro: basePro,
          baseCarb: baseCarb,
          baseFat: baseFat,
          baseWat: baseWat,
          baseName: cleanDishName
        }),
        displayText: isEn ? ("Adjust portion to " + label) : ("調整份量為 " + label)
      },
      contents: [
        {
          type: "text",
          text: label,
          weight: "bold",
          size: "xxs",
          color: isSelected ? "#FFFFFF" : "#000000",
          wrap: true
        }
      ]
    };
  }

  var commentText = (meal.comment || meal.advice || '').trim();

  var bubble = {
    type: "bubble",
    size: "mega",
    hero: hero,
    header: header,
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      paddingAll: "16px",
      contents: [
        ...(hero ? [
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                contents: [
                  {
                    type: "box",
                    layout: "horizontal",
                    backgroundColor: "#000000",
                    cornerRadius: "8px",
                    paddingStart: "8px",
                    paddingEnd: "8px",
                    paddingTop: "2px",
                    paddingBottom: "2px",
                    contents: [
                      { type: "text", text: "🐼 AI NUTRITION", color: "#FDE047", weight: "bold", size: "xxs", wrap: true }
                    ]
                  },
                  { type: "text", text: (date ? (date + " ") : "") + time, color: "#71717A", size: "xs", align: "end", gravity: "center", wrap: true }
                ]
              },
              { type: "text", text: dishName, weight: "bold", size: "xl", color: "#18181B", wrap: true }
            ]
          }
        ] : []),
        ...(badges.length > 0 ? [
          {
            type: "box",
            layout: "horizontal",
            spacing: "xs",
            contents: badges
          }
        ] : []),
        // 核心營養素三欄 (Neo 粗黑邊框)
        {
          type: "box",
          layout: "horizontal",
          spacing: "xs",
          contents: [
            {
              type: "box", layout: "vertical", backgroundColor: "#FFF1F2", borderColor: "#000000", borderWidth: "2.5px", cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
              contents: [
                { type: "text", text: "🔥 熱量", size: "xxs", color: "#E11D48", weight: "bold", wrap: true },
                { type: "text", text: String(cal), size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                { type: "text", text: "kcal", size: "xxs", color: "#881337", weight: "bold", wrap: true }
              ]
            },
            {
              type: "box", layout: "vertical", backgroundColor: "#EFF6FF", borderColor: "#000000", borderWidth: "2.5px", cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
              contents: [
                { type: "text", text: "🥩 蛋白質", size: "xxs", color: "#2563EB", weight: "bold", wrap: true },
                { type: "text", text: pro + "g", size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                { type: "text", text: "Protein", size: "xxs", color: "#1E40AF", weight: "bold", wrap: true }
              ]
            },
            {
              type: "box", layout: "vertical", backgroundColor: "#ECFEFF", borderColor: "#000000", borderWidth: "2.5px", cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
              contents: [
                { type: "text", text: "💧 水分", size: "xxs", color: "#0891B2", weight: "bold", wrap: true },
                { type: "text", text: wat + "ml", size: "md", weight: "bold", color: "#000000", margin: "xs", wrap: true },
                { type: "text", text: "Water", size: "xxs", color: "#155E75", weight: "bold", wrap: true }
              ]
            }
          ]
        },
        // 碳水與脂肪 (Neo 雙欄)
        {
          type: "box",
          layout: "horizontal",
          spacing: "xs",
          contents: [
            {
              type: "box", layout: "vertical", backgroundColor: "#FFF7ED", borderColor: "#000000", borderWidth: "2.5px", cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
              contents: [
                { type: "text", text: "🍞 碳水化合物", size: "xxs", color: "#C2410C", weight: "bold", wrap: true },
                { type: "text", text: carb + "g", size: "sm", weight: "bold", color: "#000000", margin: "xs", wrap: true }
              ]
            },
            {
              type: "box", layout: "vertical", backgroundColor: "#F0FDF4", borderColor: "#000000", borderWidth: "2.5px", cornerRadius: "14px", paddingAll: "8px", flex: 1, alignItems: "center",
              contents: [
                { type: "text", text: "🥑 脂肪", size: "xxs", color: "#166534", weight: "bold", wrap: true },
                { type: "text", text: fat + "g", size: "sm", weight: "bold", color: "#000000", margin: "xs", wrap: true }
              ] 
            }
          ]
        },
        // 拆解明細清單 (Neo 卡片)
        ...(breakdownRows.length > 0 ? [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FFFFFF",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            spacing: "xs",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                contents: [
                  { type: "text", text: "🧮 AI 成分與熱量拆解明細", size: "xxs", color: "#000000", weight: "bold", flex: 4, wrap: true },
                  { type: "text", text: "熱量 / 蛋白質", size: "xxs", color: "#71717A", align: "end", flex: 3, wrap: true }
                ]
              },
              ...breakdownRows,
              ...(meal.calculation_note ? [
                {
                  type: "box",
                  layout: "vertical",
                  backgroundColor: "#F4F4F5",
                  borderColor: "#E4E4E7",
                  borderWidth: "1px",
                  cornerRadius: "8px",
                  paddingAll: "8px",
                  margin: "xs",
                  contents: [
                    { type: "text", text: "💡 估算依據：" + meal.calculation_note, size: "xxs", color: "#52525B", wrap: true }
                  ]
                }
              ] : [])
            ]
          }
        ] : []),
        // 教練點評 (Neo Cyber Yellow 氣泡框)
        ...(commentText ? [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF08A",
            borderColor: "#000000",
            borderWidth: "2.5px",
            cornerRadius: "14px",
            paddingAll: "12px",
            contents: [
              { type: "text", text: "💬 熊貓教練點評：" + commentText, size: "xs", color: "#000000", weight: "bold", wrap: true }
            ]
          }
        ] : []),
        // 份量微調 (Neo 容器)
        {
          type: "box",
          layout: "vertical",
          backgroundColor: "#FFFFFF",
          borderColor: "#000000",
          borderWidth: "2px",
          cornerRadius: "14px",
          paddingAll: "10px",
          spacing: "xs",
          contents: [
            { type: "text", text: "⚖️ 份量微調 (整份等比縮放)", size: "xxs", weight: "bold", color: "#71717A", wrap: true },
            {
              type: "box",
              layout: "horizontal",
              spacing: "xs",
              contents: [
                buildPortionPill("x0.5", 0.5),
                buildPortionPill("x1.0", 1.0),
                buildPortionPill("x1.5", 1.5),
                buildPortionPill("x2.0", 2.0)
              ]
            }
          ]
        },
        // 底部按鈕第一列：加常用 + 微調
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            createNeoFlexButton({
              label: isEn ? "⭐ Fav" : "⭐ 存為常用",
              variant: "yellowLight",
              size: "md",
              flex: 1,
              action: {
                type: "postback",
                label: isEn ? "⭐ Favorite" : "⭐ 存為常用",
                data: JSON.stringify({ action: 'saveFavorite', name: cleanDishName, cal: cal, pro: pro, wat: wat }),
                displayText: isEn ? ("⭐ Favorite: " + cleanDishName) : ("⭐ 存為常用：" + cleanDishName)
              }
            }),
            createNeoFlexButton({
              label: isEn ? "✏️ Edit" : "✏️ 微調數值",
              variant: "white",
              size: "md",
              flex: 1,
              action: {
                type: "postback",
                label: isEn ? "✏️ Edit" : "✏️ 微調數值",
                data: JSON.stringify({ action: 'fillEdit', id: mealId }),
                inputOption: "openKeyboard",
                fillInText: isEn ? ("Change " + cleanDishName + " " + cal + "cal " + pro + "pro " + wat + "water") : ("改 " + cleanDishName + " " + cal + "卡 " + pro + "蛋 " + wat + "水")
              }
            })
          ]
        },
        // 底部按鈕第二列：回總結 + 刪除
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            createNeoFlexButton({
              label: isEn ? "📊 Summary" : "📊 查看今日總結",
              variant: "black",
              size: "md",
              flex: 1,
              action: {
                type: "postback",
                label: isEn ? "Summary" : "今日總結",
                data: JSON.stringify({ action: 'save' }),
                displayText: isEn ? "Daily Summary" : "今日總結"
              }
            }),
            createNeoFlexButton({
              label: isEn ? "🗑️ Delete" : "🗑️ 刪除紀錄",
              variant: "danger",
              size: "md",
              flex: 1,
              action: {
                type: "postback",
                label: isEn ? "🗑️ Delete" : "🗑️ 刪除紀錄",
                data: JSON.stringify({ action: 'deleteMeal', id: mealId, date: date }),
                displayText: isEn ? ("🗑️ Delete meal: " + dishName) : ("🗑️ 刪除餐點：" + dishName)
              }
            })
          ]
        }
      ]
    }
  };

  return {
    type: "flex",
    altText: isEn ? ("🔍 [" + dishName + "] AI Nutrition Details") : ("🔍 【" + dishName + "】AI 營養詳情"),
    contents: bubble
  };
}

/**
 * 🔐 管理員後台登入 OTP 動態驗證碼 Flex 卡片
 */
function generateAdminOtpFlex(otpCode, validMinutes) {
  const formattedOtp = String(otpCode || '').replace(/(\d{3})(\d{3})/, '$1 $2');
  const timeStr = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
  return {
    type: "flex",
    altText: `🔐 [後台登入驗證碼] 您的驗證碼為：${otpCode} (5分鐘有效)`,
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#18181B",
        paddingAll: "14px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: "#2563EB",
                cornerRadius: "8px",
                paddingStart: "6px",
                paddingEnd: "6px",
                paddingTop: "2px",
                paddingBottom: "2px",
                alignItems: "center",
                contents: [
                  { type: "text", text: "2FA AUTH", color: "#FFFFFF", weight: "bold", size: "xxs", wrap: true }
                ]
              },
              { type: "text", text: "Daily-Diet 管理後台", color: "#A1A1AA", size: "xxs", align: "end", weight: "bold", wrap: true }
            ]
          },
          {
            type: "text",
            text: "🔐 後台登入動態驗證碼",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            margin: "sm",
            wrap: true
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FFFFFF",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "text",
            text: "您正在登入 Daily-Diet 維護者後台 (#/admin)，請在登入頁面輸入以下 6 位數一次性驗證碼：",
            size: "xs",
            color: "#52525B",
            wrap: true
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#000000",
            cornerRadius: "14px",
            paddingBottom: "3px",
            paddingEnd: "3px",
            contents: [
              {
                type: "box",
                layout: "vertical",
                backgroundColor: "#EFF6FF",
                borderColor: "#000000",
                borderWidth: "2px",
                cornerRadius: "12px",
                paddingAll: "12px",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: formattedOtp,
                    weight: "bold",
                    size: "xxl",
                    color: "#1D4ED8",
                    align: "center",
                    wrap: true
                  },
                  {
                    type: "text",
                    text: `⏱️ 有效時間：${validMinutes || 5} 分鐘`,
                    size: "xxs",
                    color: "#3B82F6",
                    weight: "bold",
                    margin: "xs",
                    wrap: true
                  }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#FEF2F2",
            borderColor: "#FECACA",
            borderWidth: "1px",
            cornerRadius: "8px",
            paddingAll: "8px",
            contents: [
              {
                type: "text",
                text: "⚠️ 若非您本人操作，代表維護者密碼可能已洩露，請立即檢查並變更密碼！",
                size: "xxs",
                color: "#991B1B",
                wrap: true
              }
            ]
          },
          {
            type: "text",
            text: `發送時間：${timeStr}`,
            size: "xxs",
            color: "#A1A1AA",
            align: "center",
            wrap: true
          }
        ]
      }
    }
  };
}

/**
 * 🔗 帳號綁定碼 Flex 卡片（2026-12-11 Winnie：一個按鈕複製）
 * LINE clipboard action（LINE 14+）一鍵複製完整指令「綁定 <碼>」，
 * 貼到 WhatsApp / Messenger / Telegram 即可；另有純碼複製與
 * WhatsApp 深連結（wa.me 預填指令，點開直接送出）。
 * 舊版 LINE 不支援 clipboard 時，呼叫端另送一則純文字指令供長按複製。
 */
function generateBindCodeFlex(bindCode, isEn) {
  const code = String(bindCode || '');
  const command = '綁定 ' + code;
  return {
    type: 'flex',
    altText: isEn ? ('🔗 [Binding code] ' + code + ' (valid 10 minutes)') : ('🔗 【綁定碼】' + code + '（10 分鐘有效）'),
    contents: {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#18181B',
        paddingAll: '14px',
        contents: [
          { type: 'text', text: isEn ? '🔗 Account binding code' : '🔗 帳號綁定碼', color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
          { type: 'text', text: isEn ? 'Valid 10 minutes · one-time use' : '10 分鐘內有效 · 只能用一次', color: '#FDE047', size: 'xxs', weight: 'bold', margin: 'xs', wrap: true }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#FFFFFF',
        paddingAll: '16px',
        spacing: 'md',
        contents: [
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FEF9C3',
            borderColor: '#000000',
            borderWidth: '2px',
            cornerRadius: '12px',
            paddingAll: '12px',
            alignItems: 'center',
            contents: [
              { type: 'text', text: code, weight: 'bold', size: 'xxl', color: '#18181B', align: 'center', wrap: true }
            ]
          },
          {
            type: 'text',
            text: isEn
              ? 'This code links OTHER platforms to THIS LINE account (using this account\'s records). Tap copy, then paste it in WhatsApp / Messenger / Telegram. 🐼'
              : '這組碼是把其他平台綁到「這個 LINE 帳號」，之後用這個帳號的紀錄。點下方按鈕複製，貼到 WhatsApp / Messenger / Telegram 送出即可。🐼',
            size: 'xs',
            color: '#52525B',
            wrap: true
          }
        ]
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '14px',
        contents: [
          {
            type: 'button',
            action: { type: 'clipboard', label: isEn ? '📋 Copy binding command' : '📋 一鍵複製綁定指令', clipboardText: command },
            style: 'primary',
            color: '#16A34A',
            height: 'sm'
          },
          {
            type: 'button',
            action: { type: 'clipboard', label: isEn ? '📋 Copy code only' : '📋 複製純綁定碼', clipboardText: code },
            style: 'secondary',
            height: 'sm'
          },
          {
            type: 'button',
            action: {
              type: 'uri',
              label: isEn ? '💬 Open WhatsApp to bind' : '💬 開啟 WhatsApp 直接綁定',
              uri: 'https://wa.me/886906182355?text=' + encodeURIComponent(command)
            },
            style: 'link',
            height: 'sm'
          }
        ]
      }
    }
  };
}

/**
 * ☕ 生成支持與贊助專案 Flex 卡片 (Neo-Brutalist 風格)
 */
function generateSponsorFlex(persona = 'tsundere', userLang = 'zh') {
  const isEn = (userLang === 'en');
  
  let coachQuote = '「哼... 本教練才不是因為你請喝咖啡才開心的呢！🎋 不過... 既然你這麼有心想幫伺服器與 AI 算力添燃料，本教練就勉為其難把你的名字記在【創始支持者】特權名冊上吧！未來任何新模組內測與老友禮遇都有你的份啦！」';
  let coachTitle = '傲嬌熊貓教練 🐼😤';
  
  if (persona === 'gentle') {
    coachQuote = '「哇～真的非常感謝你的溫暖支持！🥰 每一份微薄心意，都是讓 Daily Diet 維持無廣告與 AI 運算的最大燃料。我們已為你登記為【創始支持者】，未來享有金色專屬徽章與新功能優先搶先體驗喔！」';
    coachTitle = '治癒天使熊貓 🐼🥰';
  } else if (persona === 'hardcore') {
    coachQuote = '「收到戰友的 AI 算力補給！🔥 感謝你力挺我們的伺服器運算！你已經被正式列入【創始支持者】特種部隊，未來所有戰鬥新模組優先調用！繼續燃燒脂肪！」';
    coachTitle = '魔鬼士官長熊貓 🐼🔥';
  }
  
  if (isEn) {
    coachQuote = 'Every contribution fuels our AI & servers to keep Daily Diet completely ad-free. Thank you so much for being an early supporter! 🎋❤️';
    coachTitle = 'Panda Coach 🐼';
  }

  return {
    type: 'flex',
    altText: isEn ? '🎋 Daily Diet Support & Early Supporter Pass' : '🎋 Daily Diet 早期支持者與贊助資訊',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#000000',
        paddingAll: '16px',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            alignItems: 'center',
            contents: [
              {
                type: 'text',
                text: 'DAILY DIET · SUPPORT',
                color: '#FDE047',
                size: 'xxs',
                weight: 'bold',
                flex: 1,
                wrap: true
              },
              {
                type: 'text',
                text: 'EARLY VIP',
                color: '#FFFFFF',
                size: 'xxs',
                weight: 'bold',
                align: 'center',
                wrap: true
              }
            ]
          },
          {
            type: 'text',
            text: isEn ? '☕ Support Project & Fuel AI' : '☕ 支持專案與 AI 燃料補給',
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'xs',
            wrap: true
          }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        spacing: 'md',
        contents: [
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FEFCE8',
            borderColor: '#000000',
            borderWidth: '2px',
            cornerRadius: '14px',
            paddingAll: '12px',
            contents: [
              {
                type: 'text',
                text: coachTitle,
                size: 'xs',
                weight: 'bold',
                color: '#854D0E',
                wrap: true
              },
              {
                type: 'text',
                text: coachQuote,
                size: 'xxs',
                color: '#713F12',
                wrap: true,
                margin: 'xs'
              }
            ]
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFFFFF',
            borderColor: '#000000',
            borderWidth: '2px',
            cornerRadius: '14px',
            paddingAll: '12px',
            spacing: 'xs',
            contents: [
              {
                type: 'box',
                layout: 'horizontal',
                contents: [
                  {
                    type: 'text',
                    text: isEn ? 'Bank' : '銀行代碼',
                    size: 'xxs',
                    color: '#71717A',
                    flex: 2,
                    wrap: true
                  },
                  {
                    type: 'text',
                    text: '822 (中國信託 CTBC)',
                    size: 'xxs',
                    weight: 'bold',
                    color: '#18181B',
                    flex: 4,
                    wrap: true
                  }
                ]
              },
              {
                type: 'box',
                layout: 'horizontal',
                contents: [
                  {
                    type: 'text',
                    text: isEn ? 'Account' : '銀行帳號',
                    size: 'xxs',
                    color: '#71717A',
                    flex: 2,
                    wrap: true
                  },
                  {
                    type: 'text',
                    text: '174533815287',
                    size: 'xs',
                    weight: 'bold',
                    color: '#0F766E',
                    flex: 4,
                    wrap: true
                  }
                ]
              },
              {
                type: 'box',
                layout: 'horizontal',
                alignItems: 'flex-start',
                contents: [
                  {
                    type: 'text',
                    text: isEn ? 'Beneficiary' : '戶名資訊',
                    size: 'xxs',
                    color: '#71717A',
                    flex: 2,
                    wrap: true
                  },
                  {
                    type: 'text',
                    text: isEn ? 'Daily Diet Project (Surname: Lin)' : 'Daily Diet 專案支持帳戶\n（轉帳核對姓氏：林）',
                    size: 'xxs',
                    weight: 'bold',
                    color: '#18181B',
                    wrap: true,
                    flex: 5
                  }
                ]
              }
            ]
          },
          {
            type: 'image',
            url: 'https://winnie-lin.space/daily-diet/ctbc_qr.png',
            size: 'sm',
            aspectRatio: '1:1',
            aspectMode: 'fit',
            margin: 'xs',
            action: {
              type: 'uri',
              uri: 'https://winnie-lin.space/daily-diet/ctbc_qr.png'
            }
          },
          {
            type: 'text',
            text: isEn ? '📲 Supports TWQR (All TWQR Apps supported)' : '📲 支援 TWQR 掃碼（所有支援 TWQR APP 皆可）',
            size: 'xxs',
            color: '#71717A',
            align: 'center',
            margin: 'none',
            wrap: true
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'xs',
            contents: [
              {
                type: 'button',
                action: {
                  type: 'clipboard',
                  label: isEn ? '📋 Copy CTBC Account' : '📋 一鍵複製中信帳號',
                  clipboardText: '174533815287'
                },
                style: 'primary',
                color: '#008687',
                height: 'sm'
              },
              {
                type: 'button',
                action: {
                  type: 'postback',
                  label: isEn ? '💬 Report Last 5 Digits' : '💬 已完成轉帳 (回報帳號末5碼)',
                  data: JSON.stringify({ action: 'fillTransferDigits' }),
                  inputOption: 'openKeyboard',
                  fillInText: isEn ? 'I have transferred! Last 5 digits: ' : '我已完成轉帳，後五碼是：'
                },
                style: 'secondary',
                color: '#D97706',
                height: 'sm'
              }
            ]
          },
          {
            type: 'box',
            layout: 'horizontal',
            spacing: 'sm',
            contents: [
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#FEF9C3',
                cornerRadius: '8px',
                paddingAll: '6px',
                contents: [
                  { type: 'text', text: '☕ 拿鐵', size: 'xxs', weight: 'bold', color: '#854D0E', align: 'center', wrap: true },
                  { type: 'text', text: '$50', size: 'xxs', color: '#713F12', align: 'center', wrap: true }
                ]
              },
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#CCFBF1',
                cornerRadius: '8px',
                paddingAll: '6px',
                contents: [
                  { type: 'text', text: '🍱 補給', size: 'xxs', weight: 'bold', color: '#0F766E', align: 'center', wrap: true },
                  { type: 'text', text: '$100', size: 'xxs', color: '#115E59', align: 'center', wrap: true }
                ]
              },
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#FFE4E6',
                cornerRadius: '8px',
                paddingAll: '6px',
                contents: [
                  { type: 'text', text: '🎋 核心', size: 'xxs', weight: 'bold', color: '#9F1239', align: 'center', wrap: true },
                  { type: 'text', text: '$150', size: 'xxs', color: '#881337', align: 'center', wrap: true }
                ]
              }
            ]
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FEF3C7',
            borderColor: '#F59E0B',
            borderWidth: '1.5px',
            cornerRadius: '12px',
            paddingAll: '12px',
            spacing: 'xs',
            contents: [
              {
                type: 'text',
                text: isEn ? '🎁 Founding Supporter Notice' : '🎁 打款後請回覆末 5 碼登記【創始支持者】',
                size: 'xs',
                weight: 'bold',
                color: '#92400E',
                wrap: true
              },
              {
                type: 'text',
                text: isEn
                  ? 'After transferring, please reply directly in this chat with your account\'s last 5 digits (e.g. "Last 5: 12345"). We will immediately verify and record you as a 🎖️ Founding Supporter with lifetime perks!'
                  : '轉帳完成後，請直接在此對話傳送「帳號末 5 碼」（例如傳送：後五碼 12345）。我們將在後台第一時間為您核對，並為您的帳號掛上專屬【🎖️ 創始支持者】金色徽章與新模組內測優先特權！🎋✨',
                size: 'xxs',
                color: '#78350F',
                wrap: true
              }
            ]
          }
        ]
      }
    }
  };
}

/**
 * 🍽️ 下一餐吃什麼？AI 智能推薦卡片 (LINE Flex Message)
 */
function generateNextMealRecommendationFlex(recData, stats, goals, liffId, userGistId, lang, persona) {
  const isEn = lang === 'en';
  const period = recData.meal_period || (isEn ? 'Next Meal' : '下一餐');
  const coachComment = recData.coach_comment || recData.analysis_summary || '';
  const options = recData.options || [];

  const remCal = stats?.remaining?.calories !== undefined ? stats.remaining.calories : (Number(goals?.calories || 2000) - (stats?.consumed?.calories || 0));
  const remPro = stats?.remaining?.protein !== undefined ? stats.remaining.protein : (Number(goals?.protein || 100) - (stats?.consumed?.protein || 0));
  const consumedCal = stats?.consumed?.calories || 0;
  const consumedPro = stats?.consumed?.protein || 0;

  const appUrl = `https://liff.line.me/${liffId}?userId=${stats?.userId || ''}${userGistId ? '&gistId=' + userGistId : ''}`;

  // Option box builder
  const optionBoxes = options.slice(0, 3).map((opt, idx) => {
    const dishName = opt.dish_name || (isEn ? `Option ${idx + 1}` : `精選方案 ${idx + 1}`);
    const cal = Number(opt.calories) || 0;
    const pro = Number(opt.protein) || 0;
    const carbs = Number(opt.carbs) || 0;
    const fat = Number(opt.fat) || 0;
    const tag = opt.tag || (idx === 0 ? (isEn ? 'Convenience' : '超商便利選') : (idx === 1 ? (isEn ? 'Takeout' : '外食健康選') : (isEn ? 'Home Prep' : '自煮輕食')));
    const reason = opt.reason || '';

    return {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#FFFFFF',
      borderColor: '#000000',
      borderWidth: '2px',
      cornerRadius: '14px',
      paddingAll: '12px',
      margin: 'md',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              backgroundColor: '#000000',
              cornerRadius: '6px',
              paddingStart: '8px',
              paddingEnd: '8px',
              paddingTop: '2px',
              paddingBottom: '2px',
              flex: 0,
              contents: [
                {
                  type: 'text',
                  text: tag,
                  size: 'xxs',
                  color: '#FDE047',
                  weight: 'bold',
                  flex: 0
                }
              ]
            },
            {
              type: 'text',
              text: `${cal} kcal`,
              size: 'sm',
              color: '#E11D48',
              weight: 'bold',
              align: 'end',
              flex: 0
            }
          ]
        },
        {
          type: 'text',
          text: dishName,
          size: 'md',
          weight: 'bold',
          color: '#000000',
          wrap: true,
          margin: 'sm'
        },
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'xs',
          margin: 'xs',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              backgroundColor: '#EFF6FF',
              borderColor: '#BFDBFE',
              borderWidth: '1px',
              cornerRadius: '6px',
              paddingStart: '6px',
              paddingEnd: '6px',
              paddingTop: '2px',
              paddingBottom: '2px',
              flex: 0,
              contents: [
                {
                  type: 'text',
                  text: isEn ? `🥩 ${pro}g Pro` : `🥩 蛋白 ${pro}g`,
                  size: 'xxs',
                  color: '#2563EB',
                  weight: 'bold',
                  flex: 0
                }
              ]
            },
            {
              type: 'box',
              layout: 'horizontal',
              backgroundColor: '#FFFBEB',
              borderColor: '#FDE68A',
              borderWidth: '1px',
              cornerRadius: '6px',
              paddingStart: '6px',
              paddingEnd: '6px',
              paddingTop: '2px',
              paddingBottom: '2px',
              flex: 0,
              contents: [
                {
                  type: 'text',
                  text: isEn ? `🍞 ${carbs}g Carb` : `🍞 碳水 ${carbs}g`,
                  size: 'xxs',
                  color: '#D97706',
                  weight: 'bold',
                  flex: 0
                }
              ]
            },
            {
              type: 'box',
              layout: 'horizontal',
              backgroundColor: '#F4F4F5',
              borderColor: '#E4E4E7',
              borderWidth: '1px',
              cornerRadius: '6px',
              paddingStart: '6px',
              paddingEnd: '6px',
              paddingTop: '2px',
              paddingBottom: '2px',
              flex: 0,
              contents: [
                {
                  type: 'text',
                  text: isEn ? `🥑 ${fat}g Fat` : `🥑 脂肪 ${fat}g`,
                  size: 'xxs',
                  color: '#52525B',
                  weight: 'bold',
                  flex: 0
                }
              ]
            }
          ]
        },
        ...(reason ? [{
          type: 'text',
          text: `💡 ${reason}`,
          size: 'xxs',
          color: '#52525B',
          wrap: true,
          margin: 'xs'
        }] : []),
        createNeoFlexButton({
          label: isEn ? `➕ Log This Meal (${cal} kcal)` : `➕ 一鍵記下此餐 (${cal} kcal)`,
          variant: 'accent',
          size: 'md',
          margin: 'sm',
          action: {
            type: 'postback',
            label: isEn ? `➕ Log This Meal` : `➕ 一鍵記下此餐`,
            data: JSON.stringify({
              action: 'quickLogRecommendation',
              dish: dishName,
              calories: cal,
              protein: pro,
              carbs: carbs,
              fat: fat
            }),
            displayText: isEn ? `Log: ${dishName}` : `記下「${dishName}」`
          }
        })
      ]
    };
  });

  return {
    type: 'flex',
    altText: isEn ? `🍽️ Next Meal Recommendation (${period})` : `🍽️ 下一餐吃什麼推薦 (${period})`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#18181B',
        paddingAll: '16px',
        spacing: 'sm',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            alignItems: 'center',
            justifyContent: 'space-between',
            contents: [
              {
                type: 'box',
                layout: 'horizontal',
                alignItems: 'center',
                spacing: 'xs',
                contents: [
                  {
                    type: 'text',
                    text: '🍽️',
                    size: 'xs'
                  },
                  {
                    type: 'text',
                    text: isEn ? 'AI NUTRITION ADVISOR' : 'AI 智能配餐',
                    size: 'xxs',
                    weight: 'bold',
                    color: '#FBBF24'
                  }
                ]
              },
              {
                type: 'box',
                layout: 'horizontal',
                backgroundColor: '#FDE047',
                borderColor: '#000000',
                borderWidth: '1.5px',
                cornerRadius: '6px',
                paddingStart: '8px',
                paddingEnd: '8px',
                paddingTop: '2px',
                paddingBottom: '2px',
                contents: [
                  {
                    type: 'text',
                    text: period,
                    size: 'xxs',
                    weight: 'bold',
                    color: '#000000'
                  }
                ]
              }
            ]
          },
          {
            type: 'text',
            text: isEn ? 'What Should I Eat Next?' : '接下來吃什麼？智能菜單',
            size: 'lg',
            weight: 'bold',
            color: '#FFFFFF'
          }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#FAFAFA',
        paddingAll: '14px',
        spacing: 'sm',
        contents: [
          // 📊 今日已吃與剩餘額度儀表（Neo-Brutalist 高對比雙格卡片）
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFFFFF',
            borderColor: '#000000',
            borderWidth: '2px',
            cornerRadius: '14px',
            paddingAll: '12px',
            spacing: 'xs',
            contents: [
              {
                type: 'box',
                layout: 'horizontal',
                spacing: 'sm',
                contents: [
                  {
                    type: 'box',
                    layout: 'vertical',
                    flex: 1,
                    backgroundColor: '#FEF9C3',
                    borderColor: '#FACC15',
                    borderWidth: '1px',
                    cornerRadius: '10px',
                    paddingAll: '8px',
                    alignItems: 'center',
                    contents: [
                      {
                        type: 'text',
                        text: isEn ? '🔥 Calories Left' : '🔥 剩餘熱量額度',
                        size: 'xxs',
                        color: '#854D0E',
                        weight: 'bold'
                      },
                      {
                        type: 'text',
                        text: remCal > 0 ? `${remCal}` : (remCal === 0 ? '0' : `-${Math.abs(remCal)}`),
                        size: 'xl',
                        color: remCal >= 0 ? '#000000' : '#DC2626',
                        weight: 'bold',
                        margin: 'xs'
                      },
                      {
                        type: 'text',
                        text: remCal >= 0 ? 'kcal' : (isEn ? 'exceeded' : '超標'),
                        size: 'xxs',
                        color: remCal >= 0 ? '#713F12' : '#DC2626',
                        weight: 'bold'
                      }
                    ]
                  },
                  {
                    type: 'box',
                    layout: 'vertical',
                    flex: 1,
                    backgroundColor: '#EFF6FF',
                    borderColor: '#BFDBFE',
                    borderWidth: '1px',
                    cornerRadius: '10px',
                    paddingAll: '8px',
                    alignItems: 'center',
                    contents: [
                      {
                        type: 'text',
                        text: isEn ? '🥩 Protein Needed' : '🥩 尚缺蛋白質',
                        size: 'xxs',
                        color: '#1E40AF',
                        weight: 'bold'
                      },
                      {
                        type: 'text',
                        text: remPro > 0 ? `${remPro}` : '0',
                        size: 'xl',
                        color: remPro > 0 ? '#2563EB' : '#059669',
                        weight: 'bold',
                        margin: 'xs'
                      },
                      {
                        type: 'text',
                        text: remPro > 0 ? 'g' : (isEn ? 'Goal Met! 🎉' : '已達標 🎉'),
                        size: 'xxs',
                        color: remPro > 0 ? '#1D4ED8' : '#059669',
                        weight: 'bold'
                      }
                    ]
                  }
                ]
              },
              {
                type: 'text',
                text: isEn
                  ? `Logged today: ${consumedCal} kcal · ${consumedPro}g protein`
                  : `今日已吃：${consumedCal} 大卡 · 蛋白質 ${consumedPro}g`,
                size: 'xxs',
                color: '#71717A',
                align: 'center',
                margin: 'sm'
              }
            ]
          },
          // 💬 熊貓教練短評（精緻氣泡對話框）
          ...(coachComment ? [{
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F8FAFC',
            borderColor: '#E2E8F0',
            borderWidth: '1.5px',
            cornerRadius: '12px',
            paddingAll: '10px',
            spacing: 'xs',
            contents: [
              {
                type: 'text',
                text: isEn ? '🐼 Coach Panda' : '🐼 熊貓教練叮嚀',
                size: 'xxs',
                weight: 'bold',
                color: '#0F172A'
              },
              {
                type: 'text',
                text: coachComment,
                size: 'xs',
                color: '#334155',
                wrap: true,
                lineSpacing: '3px'
              }
            ]
          }] : []),
          // 🍲 3 個推薦方案
          ...optionBoxes
        ]
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        backgroundColor: '#FFFFFF',
        borderColor: '#E4E4E7',
        borderWidth: '1px',
        paddingAll: '12px',
        spacing: 'sm',
        contents: [
          createNeoFlexButton({
            label: isEn ? '🔄 Another 3' : '🔄 換一批推薦',
            variant: 'secondary',
            size: 'sm',
            flex: 1,
            action: {
              type: 'message',
              label: isEn ? '🔄 Another 3' : '🔄 換一批推薦',
              text: isEn ? 'What to eat next' : '接下來吃什麼'
            }
          }),
          createNeoFlexButton({
            label: isEn ? '📖 Web App' : '📖 開啟日記',
            variant: 'white',
            size: 'sm',
            flex: 1,
            action: {
              type: 'uri',
              label: isEn ? '📖 Web App' : '📖 開啟日記',
              uri: appUrl
            }
          })
        ]
      }
    }
  };
}

/** 道歉卡（2026-12-14 誤發舊公告，Winnie 核准午餐版文案與預覽） */
function generateApologyFlex() {
  return {
    "altText": "🐼 午安，熊貓教練先跟大家說聲抱歉",
    "contents": {
      "body": {
        "backgroundColor": "#FFFFFF",
        "borderColor": "#000000",
        "borderWidth": "3px",
        "contents": [
          {
            "backgroundColor": "#FFD11A",
            "borderColor": "#000000",
            "borderWidth": "2px",
            "contents": [
              {
                "color": "#000000",
                "size": "lg",
                "text": "🐼 午安，熊貓教練先跟大家說聲抱歉",
                "type": "text",
                "weight": "bold",
                "wrap": true
              }
            ],
            "cornerRadius": "14px",
            "layout": "vertical",
            "paddingAll": "12px",
            "type": "box"
          },
          {
            "color": "#333333",
            "size": "md",
            "text": "今天早上系統維護時，不小心誤發了一張舊公告，一大早就打擾大家，真的很不好意思。問題已經修好，不會再發生。",
            "type": "text",
            "wrap": true
          },
          {
            "color": "#333333",
            "size": "md",
            "text": "快到午餐時間了，補償大家一點靈感 🍱 吃午餐前拍張照傳給我，或打一句「午餐吃什麼」，我幫你算熱量和蛋白質，陪你把今天這一餐記下來。",
            "type": "text",
            "wrap": true
          },
          {
            "backgroundColor": "#FFF3D6",
            "borderColor": "#000000",
            "borderWidth": "2px",
            "contents": [
              {
                "color": "#000000",
                "size": "md",
                "text": "🍗 禮拜一午餐推薦（蛋白質優先）",
                "type": "text",
                "weight": "bold",
                "wrap": true
              },
              {
                "color": "#333333",
                "size": "sm",
                "text": "便當組：烤雞腿便當去皮、飯吃八分滿、配菜多選青菜，約 650 大卡、蛋白質約 38 克，下午不昏沉。",
                "type": "text",
                "wrap": true
              },
              {
                "color": "#333333",
                "size": "sm",
                "text": "自助餐組：滷雞腿或蒸魚＋滷蛋＋兩份青菜，飯半碗，約 550 大卡、蛋白質約 35 克，清爽又飽足。",
                "type": "text",
                "wrap": true
              }
            ],
            "cornerRadius": "14px",
            "layout": "vertical",
            "paddingAll": "12px",
            "spacing": "sm",
            "type": "box"
          },
          {
            "color": "#333333",
            "size": "md",
            "text": "新的一週，我們一起吃得剛剛好 💛",
            "type": "text",
            "wrap": true
          }
        ],
        "cornerRadius": "20px",
        "layout": "vertical",
        "paddingAll": "20px",
        "spacing": "lg",
        "type": "box"
      },
      "footer": {
        "contents": [
          {
            "action": {
              "label": "🍽️ 記錄午餐",
              "text": "記錄午餐",
              "type": "message"
            },
            "color": "#FFD11A",
            "height": "sm",
            "style": "primary",
            "type": "button"
          },
          {
            "action": {
              "label": "接下來吃什麼",
              "text": "接下來吃什麼",
              "type": "message"
            },
            "height": "sm",
            "style": "secondary",
            "type": "button"
          }
        ],
        "layout": "vertical",
        "spacing": "sm",
        "type": "box"
      },
      "styles": {
        "body": {
          "backgroundColor": "#FFF8E7"
        },
        "footer": {
          "backgroundColor": "#FFF8E7"
        }
      },
      "type": "bubble"
    },
    "type": "flex"
  };
}
