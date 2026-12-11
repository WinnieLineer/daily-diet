/**
 * ========================================================
 * 08_Dashboard.js - 運作日誌儀表板轉導模組
 * ========================================================
 * 原 GAS 舊版 HTML 儀表板已全面除役並遷移至 Web 前端專屬維護者密碼保護端點：
 * https://winnie-lin.space/daily-diet/?view=admin
 */

function generateDashboardHtml() {
  const targetUrl = "https://winnie-lin.space/daily-diet/?view=admin";
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>🛡️ 轉導至維護者監控中心</title>
  <base target="_top">
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #FFFDF5;
      color: #1F2937;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 20px;
      cursor: pointer;
    }
    .card {
      background: #FFFFFF;
      border: 4px solid #000000;
      border-radius: 24px;
      box-shadow: 8px 8px 0px #000000;
      max-width: 480px;
      width: 100%;
      padding: 36px 28px;
      text-align: center;
      transition: transform 0.15s ease;
    }
    .card:hover {
      transform: translate(-2px, -2px);
      box-shadow: 10px 10px 0px #000000;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #FEF08A;
      border: 2px solid #000000;
      border-radius: 999px;
      padding: 4px 14px;
      font-size: 13px;
      font-weight: 800;
      margin-bottom: 16px;
    }
    .spinner {
      width: 44px;
      height: 44px;
      border: 5px solid #F3F4F6;
      border-top-color: #F59E0B;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 16px auto;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .btn {
      display: block;
      margin-top: 24px;
      background: #000000;
      color: #FFFFFF !important;
      font-weight: 900;
      font-size: 16px;
      text-decoration: none;
      padding: 16px 24px;
      border-radius: 16px;
      border: 3px solid #000000;
      box-shadow: 4px 4px 0px #F59E0B;
      transition: all 0.15s ease;
      cursor: pointer;
    }
    .btn:hover {
      background: #F59E0B;
      color: #000000 !important;
      transform: translate(-2px, -2px);
      box-shadow: 6px 6px 0px #000000;
    }
    .hint {
      color: #6B7280;
      font-size: 12px;
      margin-top: 14px;
      font-weight: 600;
    }
  </style>
</head>
<body onclick="executeBreakout()">
  <div class="card">
    <div style="font-size: 52px; margin-bottom: 8px;">🛡️</div>
    <div class="badge">🔒 維護者安全中心</div>
    <h2 style="font-weight: 900; margin: 0 0 10px; font-size: 22px;">正在轉導至 Web 監控中心</h2>
    <p style="color: #4B5563; font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
      舊版 GAS 日誌頁面已全面除役並遷移至前端專屬密碼保護端點。<br>
      若瀏覽器未自動跳轉，請直接點擊下方按鈕或點擊畫面任一處：
    </p>
    <div class="spinner"></div>
    <a id="redirectLink" href="${targetUrl}" target="_top" class="btn">
      👉 立即進入維護者監控中心 ➔
    </a>
    <div class="hint">⚡ 支援通行證記住與即時登入安全審核</div>
  </div>

  <script>
    const TARGET = "${targetUrl}";

    function executeBreakout() {
      try {
        if (window.top && window.top !== window) {
          window.top.location.href = TARGET;
          return;
        }
      } catch (e) {
        console.warn("window.top direct assignment blocked:", e);
      }
      try {
        window.open(TARGET, "_top");
      } catch (e2) {
        window.location.href = TARGET;
      }
    }

    // 1. 立即嘗試跳出沙盒轉導
    executeBreakout();

    // 2. 透過 DOM 模擬點擊 <a> 標籤 (含有 target="_top")
    setTimeout(function() {
      try {
        const link = document.getElementById('redirectLink');
        if (link) link.click();
      } catch (err) {
        console.warn("Auto-click blocked:", err);
      }
    }, 100);

    // 3. 500ms 後再次嘗試跳轉
    setTimeout(executeBreakout, 500);
  </script>
</body>
</html>`;
}

/**
 * 唯讀開啟 Log Sheet（永不建立）：2026-12-11 整合修復，沿用 Track B / Track D
 * 在 02_Database.js 的做法。LOG_SHEET_ID 為空或打不開時回 null（兩處呼叫端
 * 皆已處理 null）；建表只走 initLogSheet 手動流程。一次性修復函式改用此函式，
 * 避免誤觸 getOrCreateLogSheet 自動建表並覆寫 LOG_SHEET_ID。
 */
function getLogSheetReadOnly_(props) {
  try {
    if (!props) props = PropertiesService.getScriptProperties();
    const id = props.getProperty('LOG_SHEET_ID');
    if (!id) return null;
    try { return SpreadsheetApp.openById(id); } catch (openErr) { return null; }
  } catch (e) { return null; }
}

/**
 * ========================================================
 * 🛠️ 一次性歷史資料修復：將 Google Sheets 中食物名稱誤存為
 *    userName 的舊日誌列，統一修正為「Winnie Lin」
 *
 * ⚠️  使用方式：在 GAS 編輯器中直接執行此函式一次即可。
 *    執行完畢後此函式可保留但不需再跑。
 * ========================================================
 */
function fixLegacyFoodNameUsers() {
  const props = PropertiesService.getScriptProperties();
  const ss = getLogSheetReadOnly_(props);
  if (!ss) {
    Logger.log('❌ 無法取得 Log Sheet，請確認 LOG_SHEET_ID 已設定。');
    return;
  }

  const sheet = ss.getSheets()[0];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    Logger.log('ℹ️  試算表無資料列需修復。');
    return;
  }

  // 取得 B 欄（userName, col=2）和 C 欄（userId, col=3）的所有值
  const userNameRange = sheet.getRange(2, 2, lastRow - 1, 2); // 從第2列起，B~C 欄
  const values = userNameRange.getValues();

  // 食物偵測關鍵字（與 recordSystemLog 內的 isFoodName 一致並擴充）
  const FOOD_KEYWORDS = [
    '炒', '煮', '燉', '烤', '蒸', '滷', '炸', '拌', '煎',
    '茶', '咖啡', '果汁', '飲料', '奶', '豆漿',
    '飯', '麵', '粥', '麵包', '吐司', '餅', '糕', '包子', '餃', '鍋貼',
    '菜', '沙拉', '泡菜', '空心菜',
    '雞', '牛', '豬', '魚', '蝦', '蟹', '蛋白',
    '豆腐', '豆干', '豆花',
    '冰', '刨冰', '布丁', '甜點', '蛋糕', '餅乾',
    '湯', '拉麵', '烏龍', '蕎麥',
    '珍珠', '仙草', '愛玉', '寒天',
    '香蕉', '蘋果', '橘子', '葡萄', '草莓', '芒果', '西瓜', '鳳梨',
    '原萃', '綜合', '蒜香'  // 截圖中出現的特定食物前綴
  ];

  const isFoodLike = (name) => {
    if (!name) return false;
    const s = String(name).trim();
    if (FOOD_KEYWORDS.some(kw => s.includes(kw))) return true;
    // 超過 12 字元且全無英文字母視為可疑食物名
    if (s.length > 12 && !/[a-zA-Z0-9]/.test(s)) return true;
    return false;
  };

  const CORRECT_NAME = 'Winnie Lin';
  const CORRECT_USER_ID_FALLBACK = 'Winnie'; // 若 userId 也是食物名，改用此值

  let fixCount = 0;
  const fixedSamples = [];

  for (let i = 0; i < values.length; i++) {
    const rowNum = i + 2; // 實際 Sheet 第幾列（含 header 偏移）
    const userName = String(values[i][0] || '').trim();
    const userId   = String(values[i][1] || '').trim();

    if (isFoodLike(userName)) {
      let resolvedName = 'Web 用戶';
      if (userId && userId.startsWith('U')) {
        resolvedName = props.getProperty(`USER_NAME_${userId}`) || `LINE 用戶 (${userId.slice(-4)})`;
      } else if (userId && !isFoodLike(userId) && !['web_user', 'default_user', 'web_client'].includes(userId)) {
        resolvedName = userId;
      }

      // 🛡️ 防範試算表公式注入攻擊 (CSV / Formula Injection, CWE-1236)
      const sanitizeCell = (v) => (typeof v === 'string' && /^[=\+\-@\t\r]/.test(v)) ? `'${v}` : v;

      // 修正 B 欄 userName
      sheet.getRange(rowNum, 2).setValue(sanitizeCell(resolvedName));

      // 若 C 欄 userId 也是食物名，一併修正為預設 web_user
      if (isFoodLike(userId)) {
        sheet.getRange(rowNum, 3).setValue('web_user');
      }

      fixCount++;
      if (fixedSamples.length < 20) {
        fixedSamples.push(`Row ${rowNum}: "${userName}" → "${resolvedName}"`);
      }
    }
  }

  Logger.log(`✅ 修復完成！共修正 ${fixCount} 筆舊資料。`);
  if (fixedSamples.length > 0) {
    Logger.log('📋 修復樣本（前20筆）：\n' + fixedSamples.join('\n'));
  } else {
    Logger.log('ℹ️  沒有找到需要修復的食物名稱用戶資料。');
  }
}

/**
 * ========================================================
 * 🗑️ 實體刪除 Google Sheets 中指定異常用戶名的日誌列
 *    包含：食物名稱、line_api、未檢測到食物、純數字 18 等
 *
 * ⚠️  使用方式：
 *    1. 可直接在 GAS 編輯器中執行此函式 deleteInvalidUserNameLogs()
 *    2. 亦可由管理員儀表板頂部「清理異常用戶日誌」按鈕一鍵觸發
 * ========================================================
 */
function deleteInvalidUserNameLogs(props) {
  if (!props) props = PropertiesService.getScriptProperties();

  const isInvalid = function(s) {
    if (!s) return false;
    const str = String(s).trim();
    if (!str) return false;
    if (/^\d+$/.test(str)) return true;
    return str.includes('美式咖啡') ||
           str.includes('茶葉蛋') ||
           str.includes('珍珠豆花') ||
           str.includes('豆花刨冰') ||
           str.includes('綜合水果') ||
           str.includes('原萃綠茶') ||
           str.includes('蒜香炒空心菜') ||
           str.includes('清炒空心菜') ||
           str.includes('空心菜') ||
           str.includes('未檢測到食物') ||
           str === 'line_api' ||
           str.startsWith('line_api');
  };

  const ss = getLogSheetReadOnly_(props);
  let deletedCount = 0;
  const deletedSamples = [];

  if (ss) {
    const sheet = ss.getSheets()[0];
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      // ⚠️ 必須從最底列往上掃描刪除，避免列索引在刪除後位移造成漏刪
      for (let r = lastRow; r >= 2; r--) {
        const uName = String(sheet.getRange(r, 2).getValue() || '').trim();
        const uId = String(sheet.getRange(r, 3).getValue() || '').trim();

        if (isInvalid(uName) || isInvalid(uId)) {
          if (deletedSamples.length < 30) {
            deletedSamples.push(`Row ${r}: "${uName}" (userId: ${uId})`);
          }
          sheet.deleteRow(r);
          deletedCount++;
        } else if (/^[0-9a-fA-F]{20,40}$/.test(uName) || /^gist[-_]/i.test(uName)) {
          const properName = 'Web 用戶';
          const sanitizeCell = (v) => (typeof v === 'string' && /^[=\+\-@\t\r]/.test(v)) ? `'${v}` : v;
          sheet.getRange(r, 2).setValue(sanitizeCell(properName));
          if (/^[0-9a-fA-F]{20,40}$/.test(uId)) {
            sheet.getRange(r, 3).setValue('web_user');
          }
        }
      }
    }
  }

  // 同步清理伺服端 Multi-Slot 快取中的該些紀錄並修正 Gist ID
  try {
    const isGistStr = function(s) {
      if (!s) return false;
      const str = String(s).trim();
      return /^[0-9a-fA-F]{20,40}$/.test(str) || /^gist[-_]/i.test(str);
    };
    const currentLogs = getLocalCachedLogs(props);
    const cleanedLogs = currentLogs.filter(function(l) {
      const uName = String(l.userName || l[1] || '').trim();
      const uId = String(l.userId || l[2] || '').trim();
      return !isInvalid(uName) && !isInvalid(uId);
    }).map(function(l) {
      let name = String(l.userName || l[1] || '').trim();
      if (isGistStr(name)) {
        name = 'Web 用戶';
        if (Array.isArray(l)) l[1] = name;
        else l.userName = name;
      }
      return l;
    });
    saveCleanedCachedLogs(cleanedLogs, props);
  } catch (cacheErr) {
    Logger.log('⚠️ 快取清理失敗: ' + cacheErr.message);
  }

  Logger.log(`🗑️ 刪除完成！共自 Google Sheets 實體刪除 ${deletedCount} 列異常用戶日誌。`);
  if (deletedSamples.length > 0) {
    Logger.log('📋 刪除明細前 30 筆：\n' + deletedSamples.join('\n'));
  }
  return { deletedCount: deletedCount, samples: deletedSamples };
}
