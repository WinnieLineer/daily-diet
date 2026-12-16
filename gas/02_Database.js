/**
 * ========================================================
 * 02_Database.js - 資料儲存、快取、Gist 同步與系統日誌
 * ========================================================
 */


// ========================================================
// 🗂️ 使用者快取層 (User Cache Layer) — 2026-12-10 遷移
// ========================================================
// 使用者設定 / 收藏 / 體重 / 排便紀錄不再寫入 Script Properties，
// 改用 CacheService 當快取，GitHub Gist 仍是唯一真相來源。
// 讀取順序：Cache → Gist（2026-12-11 已移除舊版 Properties 回填分支，
// 遷移已完成；各 getter 仍有 Gist 回填路徑，不會遺失資料）。
// 使用者快取 TTL：一般設定 6 小時；跨管道共用資料（目標/收藏/體重/
// 排便合併設定 USER_SETTINGS_）為 10 分鐘（CROSS_CHANNEL_CACHE_TTL_SECONDS），
// Web 端編輯最遲 10 分鐘內在 LINE 可見。
// Script Properties 實際仍保留的 key（不只設定/金鑰）：USER_GIST_（Gist 指標）、
// DIET_LOGS_ 當日快取（48 小時自動清理；>8KB 時改放 CacheService，見 writeDietLogsProp_）、
// USER_NAME_（LINE 暱稱快取）、SYS_LOG_SLOT_0..14 + SYSTEM_RECENT_LOGS + SYS_LOG_SEQ
//（系統日誌）、AI_QUOTA_YYYY-MM-DD、RPM_BACKUP_WINDOW（RPM 備援視窗，僅 Cache
// miss 時寫）、AI_EXHAUSTED_YYYY-MM-DD（今日熔斷模型）、FOUNDER_SUPPORTERS_MAP、
// LOG_SHEET_ID（為空時不寫 Sheet，見 recordSystemLog）、GIST_LOGS_PERM_PURGED、
// CLEAN_EXPIRED_DIET_LOGS_LOCK（Cache）、AI_QUOTA_PURGE_YYYY-MM-DD（Cache 防抖）。
// 注意：CacheService 單值上限 100KB，本層只放小字串與 ≤30 筆的陣列。
var USER_CACHE_TTL_SECONDS = 6 * 3600;

function userCacheGet_(key) {
  if (!key) return null;
  try {
    var cache = CacheService.getScriptCache();
    var v = cache.get(key);
    if (v !== null && v !== undefined) return v;
  } catch (e) {}
  // 2026-12-11 Track B：已移除舊版 Properties 回填分支。2026-12-10 遷移已完成，
  // 舊 key 不應再存在；每次冷 miss 多一次 Properties 讀取是保證浪費。
  // 各 getter 讀不到 Cache 時本來就會走 Gist 回填，不會遺失資料。
  return null;
}

function userCachePut_(key, value) {
  if (!key) return;
  try { CacheService.getScriptCache().put(key, String(value), USER_CACHE_TTL_SECONDS); } catch (e) {}
}

function userCacheGetJson_(key) {
  var raw = userCacheGet_(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function userCachePutJson_(key, value) {
  if (!key) return;
  try { CacheService.getScriptCache().put(key, JSON.stringify(value), USER_CACHE_TTL_SECONDS); } catch (e) {}
}

// 跨管道共用資料專用短 TTL（目標/收藏/體重/排便）：Web 端編輯最遲 10 分鐘內在 LINE 可見。
var CROSS_CHANNEL_CACHE_TTL_SECONDS = 600;
function userCachePutWithTtl_(key, value, ttlSeconds) {
  if (!key) return;
  try { CacheService.getScriptCache().put(key, String(value), ttlSeconds || USER_CACHE_TTL_SECONDS); } catch (e) {}
}
function userCachePutJsonWithTtl_(key, value, ttlSeconds) {
  if (!key) return;
  try { CacheService.getScriptCache().put(key, JSON.stringify(value), ttlSeconds || USER_CACHE_TTL_SECONDS); } catch (e) {}
}

// 刪除使用者資料時使用：同時清除 Cache 與舊版 Properties 殘留 key
function userCacheRemove_(key) {
  if (!key) return;
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
  try { PropertiesService.getScriptProperties().deleteProperty(key); } catch (e2) {}
}

// ========================================================
// ☁️ 單次訊息內的 Gist 備份共用快取 (Gist Backup Cache)
// ========================================================
// 同一則訊息處理中，getUserLanguage / getUserPersona / getUserGoals /
// getTodayLogs 原本各打一次 GitHub Gist GET（同一份
// daily-diet-backup.json），循序累加很容易超過 Meta webhook 約 20 秒
// 的等待時間，導致「今日」這類指令逾時無回覆。
// 此快取把同一份備份共用 60 秒：同一個 gistId 在 60 秒內只打一次 API。
// 2026-12-11 Track B：由檔案全域物件改為 CacheService（key
// GIST_BACKUP_<gistId>，TTL 60 秒）+ 記憶體 L1，冷啟動/多執行個體
// 共用同一份快取；並以 LockService.tryLock 做 single-flight，
// 搶不到鎖時仍直接抓取（正確性優先）。寫入一律走 patchUserGist_，
// PATCH 成功後立即更新此快取，讀取不再拿到寫前舊資料。
// 注意：呼叫端只讀取回傳的 backupData，不可原地修改它
//（patchUserGist_ 內部會先深拷貝再交給 mutator）。
var GIST_BACKUP_CACHE_TTL_MS = 60 * 1000;
var GIST_BACKUP_CACHE_ = {};

function gistCacheKey_(gistId) { return 'GIST_BACKUP_' + gistId; }

function updateGistBackupCache_(gistId, data) {
  if (!gistId || !data) return;
  GIST_BACKUP_CACHE_[gistId] = { fetchedAt: Date.now(), data: data };
  try {
    var json = JSON.stringify(data);
    if (json.length <= 95000) { // CacheService 單值上限 100KB，超過只留記憶體 L1
      CacheService.getScriptCache().put(gistCacheKey_(gistId), json, 60);
    }
  } catch (e) {}
}

function invalidateGistBackupCache_(gistId) {
  if (!gistId) return;
  try { delete GIST_BACKUP_CACHE_[gistId]; } catch (e) {}
  try { CacheService.getScriptCache().remove(gistCacheKey_(gistId)); } catch (e) {}
}

// 讀取 Gist 備份原始結果。ok=false 表示 GET 失敗（非 200/例外），
// 此時 backupData 為 null，呼叫端絕不可拿預設空物件去 PATCH（會洗掉整份資料）。
function readUserGistRaw_(gistId, pat, opts) {
  if (!gistId || !pat) return { ok: false, backupData: null };
  opts = opts || {};
  var now = Date.now();
  var cached = GIST_BACKUP_CACHE_[gistId];
  if (cached && (now - cached.fetchedAt) < GIST_BACKUP_CACHE_TTL_MS) {
    return { ok: true, backupData: cached.data };
  }
  try {
    var raw = CacheService.getScriptCache().get(gistCacheKey_(gistId));
    if (raw) {
      var parsedCache = JSON.parse(raw);
      GIST_BACKUP_CACHE_[gistId] = { fetchedAt: now, data: parsedCache };
      return { ok: true, backupData: parsedCache };
    }
  } catch (e) {}
  var lock = null;
  var haveLock = false;
  if (!opts.lockHeld) {
    try {
      lock = LockService.getScriptLock();
      haveLock = lock.tryLock(2000);
      if (haveLock) {
        // 拿到鎖後再檢查一次快取（single-flight：等鎖期間可能已有別人寫入）
        var c2 = GIST_BACKUP_CACHE_[gistId];
        if (c2 && (Date.now() - c2.fetchedAt) < GIST_BACKUP_CACHE_TTL_MS) {
          try { lock.releaseLock(); } catch (e2) {}
          return { ok: true, backupData: c2.data };
        }
        try {
          var raw2 = CacheService.getScriptCache().get(gistCacheKey_(gistId));
          if (raw2) {
            var p2 = JSON.parse(raw2);
            GIST_BACKUP_CACHE_[gistId] = { fetchedAt: Date.now(), data: p2 };
            try { lock.releaseLock(); } catch (e3) {}
            return { ok: true, backupData: p2 };
          }
        } catch (e4) {}
      }
    } catch (e5) { haveLock = false; }
  }
  try {
    var gistUrl = 'https://api.github.com/gists/' + gistId;
    var getRes = UrlFetchApp.fetch(gistUrl, {
      headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' },
      muteHttpExceptions: true
    });
    if (getRes.getResponseCode() !== 200) return { ok: false, backupData: null };
    var parsed = JSON.parse(getRes.getContentText());
    var content = parsed.files && parsed.files['daily-diet-backup.json'] && parsed.files['daily-diet-backup.json'].content;
    var backupData = {};
    if (content) {
      try { backupData = JSON.parse(content); } catch (e6) { return { ok: false, backupData: null }; }
    }
    updateGistBackupCache_(gistId, backupData);
    return { ok: true, backupData: backupData };
  } catch (e) {
    console.warn('從 Gist 讀取備份失敗:', e);
    return { ok: false, backupData: null };
  } finally {
    if (haveLock) { try { lock.releaseLock(); } catch (e7) {} }
  }
}

function getUserGistBackupData_(gistId, pat, opts) {
  var r = readUserGistRaw_(gistId, pat, opts);
  return r.ok ? r.backupData : null;
}

// ========================================================
// 🛡️ Gist 寫入共用 helper（所有 GET→改→PATCH 必經此處）
// ========================================================
// patchUserGist_(gistId, pat, mutator, options)
//   - 內部持 LockService 鎖（options.lockHeld=true 時假設呼叫端已持鎖，
//     避免巢狀鎖），以共用快取讀取，mutator 在深拷貝上修改，
//     mutator 回傳 false 表示中止（不 PATCH），PATCH 成功後立即更新快取。
//   - 讀取失敗時絕不 PATCH（避免以空物件洗掉整份 Gist）。
//   - 回傳 { ok, data?, error?, aborted? }；失敗只回傳狀態，不拋例外。
function patchUserGist_(gistId, pat, mutator, options) {
  if (!gistId || !pat || typeof mutator !== 'function') return { ok: false, error: 'bad-args' };
  options = options || {};
  var lock = null;
  var haveLock = false;
  if (!options.lockHeld) {
    try {
      lock = LockService.getScriptLock();
      lock.waitLock(15000);
      haveLock = true;
    } catch (e) {
      console.warn('patchUserGist_ 取鎖逾時，仍繼續寫入（可能與其他寫入競速）:', e);
    }
  }
  try {
    var read = readUserGistRaw_(gistId, pat, { lockHeld: true });
    if (!read.ok) return { ok: false, error: 'read-failed' };
    var data;
    try { data = JSON.parse(JSON.stringify(read.backupData || {})); }
    catch (e2) { data = read.backupData || {}; }
    if (!data || typeof data !== 'object') data = {};
    if (!Array.isArray(data.dietLogs)) data.dietLogs = [];
    if (!Array.isArray(data.weightLogs)) data.weightLogs = [];
    if (!Array.isArray(data.poopLogs)) data.poopLogs = [];
    if (!Array.isArray(data.settings)) data.settings = [];
    if (!Array.isArray(data.favorites)) data.favorites = [];
    var go = mutator(data);
    if (go === false) return { ok: false, aborted: true };
    var gistUrl = 'https://api.github.com/gists/' + gistId;
    var patchRes = UrlFetchApp.fetch(gistUrl, {
      method: 'patch',
      headers: { 'Authorization': 'Bearer ' + pat, 'Content-Type': 'application/json' },
      payload: JSON.stringify({
        files: { 'daily-diet-backup.json': { content: JSON.stringify(data, null, 2) } }
      }),
      muteHttpExceptions: true
    });
    if (patchRes.getResponseCode() !== 200) {
      console.warn('寫入 Gist 失敗，HTTP ' + patchRes.getResponseCode());
      return { ok: false, error: 'patch-http-' + patchRes.getResponseCode() };
    }
    updateGistBackupCache_(gistId, data);
    return { ok: true, data: data };
  } catch (e) {
    console.warn('寫入 Gist 失敗:', e);
    return { ok: false, error: String(e && e.message || e) };
  } finally {
    if (haveLock) { try { lock.releaseLock(); } catch (e3) {} }
  }
}

// ========================================================
// 🧰 請求內 Properties 備忘 + 共用小 helper
// ========================================================
// getCachedProp_：同一執行內重複讀同一個 Properties key 只讀一次
//（60 秒備忘；只備忘非空值，空值不備忘以免新建 Gist 後讀到舊空值）。
// GITHUB_PAT 等幾乎不變的 key 最受惠；USER_GIST_ 在建立/刪除時
// 由 getOrCreateUserGist / purgeAllUserData 主動失效。
var PROP_CACHE_ = {};
function getCachedProp_(props, key) {
  if (!key) return null;
  var m = PROP_CACHE_[key];
  if (m && (Date.now() - m.t) < 60000) return m.v;
  var v = null;
  try { v = (props || PropertiesService.getScriptProperties()).getProperty(key); } catch (e) {}
  if (v !== null && v !== undefined && v !== '') PROP_CACHE_[key] = { v: v, t: Date.now() };
  return v;
}
function setCachedProp_(props, key, value) {
  try { (props || PropertiesService.getScriptProperties()).setProperty(key, value); } catch (e) {}
  if (value !== null && value !== undefined && value !== '') PROP_CACHE_[key] = { v: value, t: Date.now() };
  else { try { delete PROP_CACHE_[key]; } catch (e2) {} }
}
function invalidateCachedProp_(key) {
  try { delete PROP_CACHE_[key]; } catch (e) {}
}

// 食物名稱黑名單（共用）：getUserDisplayName / recordSystemLog /
// getRecentLogsData 的 isInvalidUser 原本各有一份近乎相同的正則/清單。
var FOOD_NAME_PATTERN_ = /[\+＋]|美式咖啡|茶葉蛋|雞胸|便當|吐司|沙拉|地瓜|香蕉|蘋果|優格|拿鐵|蛋餅|水餃|鍋貼|乾麵|牛肉麵|炒飯|白飯/;
function isSuspiciousFoodName_(name) {
  return !!name && FOOD_NAME_PATTERN_.test(String(name));
}
function isGistIdStr_(name) {
  if (!name) return false;
  var s = String(name).trim();
  return /^[0-9a-fA-F]{20,40}$/.test(s) || /^gist[-_]/i.test(s);
}
function isWaterDish_(name) {
  if (!name) return false;
  var s = String(name);
  return s.includes('水') || s.toLowerCase().includes('water');
}
function sortMealLogs_(logs) {
  (logs || []).sort(function(a, b) {
    var tA = Number(a.timestamp || a.id || 0);
    var tB = Number(b.timestamp || b.id || 0);
    if (tA && tB && tA !== tB) return tA - tB;
    return String(a.time || '').localeCompare(String(b.time || ''));
  });
  return logs;
}
// settings 陣列：找值（支援別名 key）、設值（有舊別名就地改，否則新增首選 key）
function findSettingValue_(backupData, keyOrKeys) {
  if (!backupData || !Array.isArray(backupData.settings)) return undefined;
  var keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  for (var i = 0; i < keys.length; i++) {
    for (var j = 0; j < backupData.settings.length; j++) {
      if (backupData.settings[j].key === keys[i]) return backupData.settings[j].value;
    }
  }
  return undefined;
}
function setSettingValue_(backupData, keyOrKeys, val) {
  if (!backupData.settings) backupData.settings = [];
  var keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  for (var i = 0; i < keys.length; i++) {
    for (var j = 0; j < backupData.settings.length; j++) {
      if (backupData.settings[j].key === keys[i]) {
        backupData.settings[j].value = val;
        return;
      }
    }
  }
  backupData.settings.push({ key: keys[0], value: val });
}

// ========================================================
// 🛡️ Gist 所有權快查（02 檔內專用）
// ========================================================
// verifyGistOwnership 本尊在 00_Config.js（非本檔，不動它）：
// 每次呼叫都做 props.getProperties() 全掃描，一則訊息可觸發 3-5 次。
// 本 helper 先做單鍵快查（USER_GIST_<userId> 是否就是該 gist，是就
// 直接放行，零掃描），否則才委派給本尊做一次全掃描，並以 60 秒備忘
// 記住該 (gist,userId) 的結果；purgeAllUserData 會主動失效備忘。
// 語意與本尊完全一致（未登記給任何 U 用戶的 gist 視為可寫；已登記
// 給其他 U 用戶且呼叫者非本人/維護者才拒絕）。
var VERIFY_GIST_MEMO_ = {};
function verifyGistOwnershipFast_(gistId, userId, props) {
  if (!gistId) return true;
  var clean = String(gistId).trim();
  if (!clean || clean === 'undefined' || clean === 'null') return true;
  var memoKey = clean + '|' + String(userId || '');
  var m = VERIFY_GIST_MEMO_[memoKey];
  if (m && (Date.now() - m.t) < 60000) return m.v;
  var result = true;
  try {
    if (!props) props = PropertiesService.getScriptProperties();
    var own = getCachedProp_(props, 'USER_GIST_' + userId);
    if (own && String(own).trim() === clean) {
      result = true;
    } else if (typeof verifyGistOwnership === 'function') {
      result = verifyGistOwnership(clean, userId, props);
    } else {
      result = true;
    }
  } catch (e) {
    console.warn('verifyGistOwnershipFast_ 例外，採保守拒絕:', e);
    result = false;
  }
  VERIFY_GIST_MEMO_[memoKey] = { v: result, t: Date.now() };
  return result;
}
function invalidateVerifyMemo_(gistId) {
  if (!gistId) return;
  var prefix = String(gistId).trim() + '|';
  for (var k in VERIFY_GIST_MEMO_) {
    if (k.indexOf(prefix) === 0) { try { delete VERIFY_GIST_MEMO_[k]; } catch (e) {} }
  }
}

// ========================================================
// 📦 DIET_LOGS_ 9KB 守門（單一 Properties 值上限 9KB）
// ========================================================
// 寫入前先量總長：<=8KB 照舊寫 Properties；超過時改放 CacheService
//（TTL 6 小時，CacheService 單次 put 上限），並刪除 Properties 舊值
// 避免讀到截斷殘值；Gist 才是真相來源，getTodayLogs 本來就會自 Gist
// 回填，資料不會丟。>90KB 時連 CacheService 也放不下，只留 Gist。
var DIET_LOGS_MAX_PROP_CHARS = 8000;
function readDietLogsProp_(props, key) {
  if (!key) return [];
  try {
    var raw = props.getProperty(key);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  try {
    var c = CacheService.getScriptCache().get(key);
    if (c) {
      var pc = JSON.parse(c);
      if (Array.isArray(pc)) return pc;
    }
  } catch (e2) {}
  return [];
}
function writeDietLogsProp_(props, key, logs) {
  if (!key) return 'skipped';
  var json = JSON.stringify(logs || []);
  if (json.length <= DIET_LOGS_MAX_PROP_CHARS) {
    try { props.setProperty(key, json); } catch (e) { console.warn('寫入 DIET_LOGS_ 失敗:', e); return 'error'; }
    try { CacheService.getScriptCache().remove(key); } catch (e2) {}
    return 'ok';
  }
  if (json.length <= 90000) {
    try { CacheService.getScriptCache().put(key, json, 21600); } catch (e3) {}
  } else {
    console.warn('[DIET_LOGS_ 9KB 溢位] 單日紀錄超過 90KB，本地快取略過，僅保留 Gist 真相來源：' + key);
  }
  try { props.deleteProperty(key); } catch (e4) {}
  console.warn('[DIET_LOGS_ 9KB 溢位] 單日紀錄超過 8KB，已改放 CacheService（6 小時），Gist 為真相來源：' + key);
  return 'overflow';
}
function deleteDietLogsProp_(props, key) {
  if (!key) return;
  try { props.deleteProperty(key); } catch (e) {}
  try { CacheService.getScriptCache().remove(key); } catch (e2) {}
}

// ========================================================
// 🌐 使用者語言偏好 (Language)
// ========================================================

function getUserLanguage(userId, props, userGistId, pat) {
  if (!props) props = PropertiesService.getScriptProperties();
  if (!userId) return DEFAULT_LANGUAGE;

  let lang = userCacheGet_(`LANGUAGE_${userId}`);
  if (!lang) {
    const gistId = userGistId || getCachedProp_(props, `USER_GIST_${userId}`);
    const token = pat || getCachedProp_(props, 'GITHUB_PAT');
    if (gistId && token) {
      try {
        // 與 getUserGoals / getTodayLogs 共用同一份 Gist 備份（60 秒快取），
        // 同一則訊息內不再重複打 GitHub API。
        const backupData = getUserGistBackupData_(gistId, token);
        if (backupData) {
          const l = findSettingValue_(backupData, ['app_language', 'language']);
          if (l) {
            lang = l;
            userCachePut_(`LANGUAGE_${userId}`, l);
          }
        }
      } catch (e) {
        console.warn("從 Gist 讀取語言設定失敗:", e);
      }
    }
  }
  return (lang === 'en' || lang === 'zh') ? lang : DEFAULT_LANGUAGE;
}

function setUserLanguage(userId, lang, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const validLang = (lang === 'en' || lang === 'zh') ? lang : 'zh';
  const isGeneric = !userId || (typeof isGenericUserId === 'function' ? isGenericUserId(userId) : false);
  if (!isGeneric) {
    userCachePut_(`LANGUAGE_${userId}`, validLang);
  }

  const gistId = userGistId || (!isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const token = pat || getCachedProp_(props, 'GITHUB_PAT');
  if (gistId && token && (!userGistId || verifyGistOwnershipFast_(gistId, userId, props))) {
    var res = patchUserGist_(gistId, token, function(backupData) {
      setSettingValue_(backupData, ['app_language', 'language'], validLang);
      return true;
    });
    if (!res.ok) console.warn("同步語言至 Gist 失敗:", res.error || res.aborted);
  }

  // 🔄 即時為該 LINE 用戶切換圖文選單 (中/英)
  if (typeof switchUserRichMenuByLanguage === 'function') {
    switchUserRichMenuByLanguage(userId, validLang, props);
  }

  return validLang;
}

// ========================================================
// 🎭 使用者教練性格 (Persona)
// ========================================================

function getUserPersona(userId, props, userGistId, pat) {
  if (!props) props = PropertiesService.getScriptProperties();
  if (!userId) return DEFAULT_PERSONA;

  let persona = userCacheGet_(`PERSONA_${userId}`);
  if (!persona) {
    const gistId = userGistId || getCachedProp_(props, `USER_GIST_${userId}`);
    const token = pat || getCachedProp_(props, 'GITHUB_PAT');
    if (gistId && token) {
      try {
        // 與 getUserLanguage / getUserGoals / getTodayLogs 共用同一份 Gist 備份（60 秒快取）。
        const backupData = getUserGistBackupData_(gistId, token);
        if (backupData) {
          const p = findSettingValue_(backupData, 'panda_active_persona');
          if (p) {
            persona = p;
            userCachePut_(`PERSONA_${userId}`, p);
          }
        }
      } catch (e) {
        console.warn("從 Gist 讀取性格失敗:", e);
      }
    }
  }
  return persona || DEFAULT_PERSONA;
}

function setUserPersona(userId, persona, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const validPersona = (persona === 'gentle' || persona === 'hardcore' || persona === 'tsundere') ? persona : DEFAULT_PERSONA;
  const isGeneric = !userId || (typeof isGenericUserId === 'function' ? isGenericUserId(userId) : false);
  if (!isGeneric) {
    userCachePut_(`PERSONA_${userId}`, validPersona);
  }

  const gistId = userGistId || (!isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const token = pat || getCachedProp_(props, 'GITHUB_PAT');
  if (gistId && token && (!userGistId || verifyGistOwnershipFast_(gistId, userId, props))) {
    var res = patchUserGist_(gistId, token, function(backupData) {
      setSettingValue_(backupData, 'panda_active_persona', validPersona);
      return true;
    });
    if (!res.ok) console.warn("同步性格至 Gist 失敗:", res.error || res.aborted);
  }
  return validPersona;
}

// ========================================================
// 🎯 使用者營養目標 (Goals)
// ========================================================

function getUserGoals(userId, props, userGistId) {
  if (!props) props = PropertiesService.getScriptProperties();
  const isGeneric = isGenericUserId(userId);
  // 2026-12-11 Track B：9 個鍵合併為單一 USER_SETTINGS_<userId>（10 分鐘 TTL，
  // 一次 Cache 讀取取代 9 次）。其他檔案（07_Webhook / 03_AiService）仍會
  // 寫入個別鍵，故合併鍵缺失時退回讀個別鍵；寫回時兩邊都寫，保持相容。
  let cal = 0, pro = 0, wat = 0, carbs = 0, fat = 0;
  let showCarbs = null, fastingEnabled = null, fastingStart = '', fastingEnd = '';
  if (!isGeneric) {
    var merged = userCacheGetJson_(`USER_SETTINGS_${userId}`);
    if (merged) {
      cal = Number(merged.calories) || 0;
      pro = Number(merged.protein) || 0;
      wat = Number(merged.water) || 0;
      carbs = Number(merged.carbs) || 0;
      fat = Number(merged.fat) || 0;
      showCarbs = (merged.show_carbs_fat === true || merged.show_carbs_fat === 'true') ? true : ((merged.show_carbs_fat === false || merged.show_carbs_fat === 'false') ? false : null);
      fastingEnabled = (merged.fasting_enabled === true || merged.fasting_enabled === 'true') ? true : ((merged.fasting_enabled === false || merged.fasting_enabled === 'false') ? false : null);
      fastingStart = merged.fasting_start || '';
      fastingEnd = merged.fasting_end || '';
    } else {
      cal = Number(userCacheGet_(`CALORIE_GOAL_${userId}`)) || 0;
      pro = Number(userCacheGet_(`PROTEIN_GOAL_${userId}`)) || 0;
      wat = Number(userCacheGet_(`WATER_GOAL_${userId}`)) || 0;
      carbs = Number(userCacheGet_(`CARBS_GOAL_${userId}`)) || 0;
      fat = Number(userCacheGet_(`FAT_GOAL_${userId}`)) || 0;
      let showCarbsRaw = userCacheGet_(`SHOW_CARBS_FAT_${userId}`);
      showCarbs = showCarbsRaw === 'true' ? true : (showCarbsRaw === 'false' ? false : null);
      let fastingEnabledRaw = userCacheGet_(`FASTING_ENABLED_${userId}`);
      fastingEnabled = fastingEnabledRaw === 'true' ? true : (fastingEnabledRaw === 'false' ? false : null);
      fastingStart = userCacheGet_(`FASTING_START_${userId}`) || '';
      fastingEnd = userCacheGet_(`FASTING_END_${userId}`) || '';
    }
  }

  // 若尚未儲存目標，向 Gist 雲端資料庫拉取 (若為泛用訪客，必須具備傳入的個人 userGistId)
  if (!cal || !pro || !wat || !carbs || !fat || showCarbs === null || fastingEnabled === null || !fastingStart || !fastingEnd) {
    const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
    const pat = getCachedProp_(props, 'GITHUB_PAT');
    if (gistId && pat) {
      try {
        // 與 getUserLanguage / getTodayLogs 共用同一份 Gist 備份（60 秒快取），
        // 同一則訊息內不再重複打 GitHub API。
        const backupData = getUserGistBackupData_(gistId, pat);
        if (backupData && Array.isArray(backupData.settings)) {
          // 2026-12-11 Track B：自 Gist 回填時「覆寫」而非只補空白——
          // Gist 上調低或歸零的目標，舊的 `if (gCal && !cal)` 條件永遠寫不回去。
          var v;
          v = findSettingValue_(backupData, ['calorie_goal', 'user_calories']);
          if (v !== undefined && v !== null && v !== '') cal = Number(v) || 0;
          v = findSettingValue_(backupData, ['protein_goal', 'user_protein']);
          if (v !== undefined && v !== null && v !== '') pro = Number(v) || 0;
          v = findSettingValue_(backupData, ['water_goal', 'user_water']);
          if (v !== undefined && v !== null && v !== '') wat = Number(v) || 0;
          v = findSettingValue_(backupData, 'carbs_goal');
          if (v !== undefined && v !== null && v !== '') carbs = Number(v) || 0;
          v = findSettingValue_(backupData, 'fat_goal');
          if (v !== undefined && v !== null && v !== '') fat = Number(v) || 0;
          v = findSettingValue_(backupData, 'show_carbs_fat');
          if (v !== undefined) showCarbs = (v === true || v === 'true');
          v = findSettingValue_(backupData, 'fasting_enabled');
          if (v !== undefined) fastingEnabled = (v === true || v === 'true');
          v = findSettingValue_(backupData, 'fasting_start');
          if (v) fastingStart = String(v);
          v = findSettingValue_(backupData, 'fasting_end');
          if (v) fastingEnd = String(v);
          if (!isGeneric) {
            userCachePut_(`CALORIE_GOAL_${userId}`, String(cal));
            userCachePut_(`PROTEIN_GOAL_${userId}`, String(pro));
            userCachePut_(`WATER_GOAL_${userId}`, String(wat));
            userCachePut_(`CARBS_GOAL_${userId}`, String(carbs));
            userCachePut_(`FAT_GOAL_${userId}`, String(fat));
            userCachePut_(`SHOW_CARBS_FAT_${userId}`, String(showCarbs));
            userCachePut_(`FASTING_ENABLED_${userId}`, String(fastingEnabled));
            userCachePut_(`FASTING_START_${userId}`, fastingStart);
            userCachePut_(`FASTING_END_${userId}`, fastingEnd);
            userCachePutJsonWithTtl_(`USER_SETTINGS_${userId}`, {
              calories: cal, protein: pro, water: wat, carbs: carbs, fat: fat,
              show_carbs_fat: showCarbs, fasting_enabled: fastingEnabled,
              fasting_start: fastingStart, fasting_end: fastingEnd
            }, CROSS_CHANNEL_CACHE_TTL_SECONDS);
          }
        }
      } catch (e) {
        console.warn("從 Gist 讀取目標失敗:", e);
      }
    }
  }

  return {
    calories: cal || DEFAULT_CALORIE_GOAL,
    protein: pro || DEFAULT_PROTEIN_GOAL,
    water: wat || DEFAULT_WATER_GOAL,
    carbs: carbs || DEFAULT_CARBS_GOAL,
    fat: fat || DEFAULT_FAT_GOAL,
    show_carbs_fat: showCarbs === true,
    fasting_enabled: fastingEnabled === true,
    fasting_start: fastingStart || (typeof DEFAULT_FASTING_START !== 'undefined' ? DEFAULT_FASTING_START : '12:00'),
    fasting_end: fastingEnd || (typeof DEFAULT_FASTING_END !== 'undefined' ? DEFAULT_FASTING_END : '20:00')
  };
}

/**
 * 在 LINE 端切換碳水與脂肪追蹤開關，並同步至 ScriptProperties 與 Gist
 */
/**
 * 在 LINE 端切換碳水與脂肪追蹤開關，並同步至 ScriptProperties 與 Gist
 */
function setUserCarbsFatToggle(userId, enable, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const isGeneric = !userId || (typeof isGenericUserId === 'function' ? isGenericUserId(userId) : false);
  if (!isGeneric) {
    userCachePut_(`SHOW_CARBS_FAT_${userId}`, String(!!enable));
  }
  console.log(`🍞 [碳水追蹤] 已將用戶 ${userId} 的碳水與脂肪追蹤設為 ${enable ? '開啟' : '關閉'}`);
  const gistId = userGistId || (!isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  if (gistId && pat && (!userGistId || verifyGistOwnershipFast_(gistId, userId, props))) {
    var res = patchUserGist_(gistId, pat, function(backupData) {
      setSettingValue_(backupData, 'show_carbs_fat', !!enable);
      return true;
    });
    if (!res.ok) console.error("同步碳水開關至 Gist 失敗:", res.error || res.aborted);
  }
}

function syncGoalsToUserGist(goals, pat, gistId) {
  if (!pat || !gistId) return;
  // 🛡️ 防禦參數順序顛倒 (pat vs gistId)
  if (typeof pat === 'string' && pat.length <= 36 && typeof gistId === 'string' && (gistId.startsWith('gh') || gistId.length > 36)) {
    const tmp = pat;
    pat = gistId;
    gistId = tmp;
  }
  var res = patchUserGist_(gistId, pat, function(backupData) {
    if (goals.calories) setSettingValue_(backupData, 'calorie_goal', goals.calories);
    if (goals.protein) setSettingValue_(backupData, 'protein_goal', goals.protein);
    if (goals.water) setSettingValue_(backupData, 'water_goal', goals.water);
    if (goals.carbs) setSettingValue_(backupData, 'carbs_goal', goals.carbs);
    if (goals.fat) setSettingValue_(backupData, 'fat_goal', goals.fat);
    if (goals.show_carbs_fat !== undefined) setSettingValue_(backupData, 'show_carbs_fat', !!goals.show_carbs_fat);
    if (goals.fasting_enabled !== undefined) setSettingValue_(backupData, 'fasting_enabled', !!goals.fasting_enabled);
    if (goals.fasting_start) setSettingValue_(backupData, 'fasting_start', String(goals.fasting_start));
    if (goals.fasting_end) setSettingValue_(backupData, 'fasting_end', String(goals.fasting_end));
    return true;
  });
  if (!res.ok) console.error("同步目標至 Gist 失敗:", res.error || res.aborted);
}

/**
 * ⏰ 檢查指定時間（預設為當前台北時間 UTC+8）是否在進食窗口之外（即處於斷食狀態）
 * @param {Date} [dateObj] 時間物件
 * @param {string} startStr 進食開始時間 (HH:mm)
 * @param {string} endStr 進食結束時間 (HH:mm)
 * @returns {boolean} true 表示處於非進食/斷食時段
 */
function isOutsideEatingWindow(dateObj, startStr, endStr) {
  if (!startStr || !endStr) return false;
  const d = dateObj || new Date();
  let timeStr = '';
  try {
    timeStr = Utilities.formatDate(d, "Asia/Taipei", "HH:mm");
  } catch (e) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    timeStr = `${hh}:${mm}`;
  }
  const parts = timeStr.split(':').map(Number);
  const curM = (parts[0] || 0) * 60 + (parts[1] || 0);
  const sParts = startStr.split(':').map(Number);
  const startM = (sParts[0] || 0) * 60 + (sParts[1] || 0);
  const eParts = endStr.split(':').map(Number);
  const endM = (eParts[0] || 0) * 60 + (eParts[1] || 0);

  if (startM < endM) {
    // 正常當天區間 (如 12:00 ~ 20:00)
    return curM < startM || curM >= endM;
  } else {
    // 跨夜區間 (如 20:00 ~ 04:00)
    return curM < startM && curM >= endM;
  }
}

// ========================================================
// 🍱 飲食紀錄 CRUD (Meal Logs)
// ========================================================

// ========================================================
// ↩️ 一鍵復原快照（2026-12-15 UX 大檢視：刪除免二次確認，
// 改用業界標準 snackbar 式「刪完可復原」；編輯也可復原）
// 快照存 CacheService 10 分鐘，以資料帳號 ID 為鍵（跨平台綁定
// 後同一主帳號在 LINE/WhatsApp/Messenger 都能復原同一筆）。
// kind: 'delete'（還原被刪餐點）/ 'edit'（還原修改前數值）
// ========================================================
function stashUndoMeal_(userId, meal, dateStr, kind) {
  if (!userId || !meal) return false;
  try {
    CacheService.getScriptCache().put(
      'UNDO_MEAL_' + userId,
      JSON.stringify({ kind: kind || 'delete', date: dateStr || meal.date || getTodayDateString(), meal: meal, at: Date.now() }),
      600);
    return true;
  } catch (e) { console.warn('⚠️ [復原] 快照寫入失敗:', e); return false; }
}
function peekUndoMeal_(userId) {
  if (!userId) return null;
  try {
    var raw = CacheService.getScriptCache().get('UNDO_MEAL_' + userId);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function popUndoMeal_(userId) {
  var snap = peekUndoMeal_(userId);
  if (snap) { try { CacheService.getScriptCache().remove('UNDO_MEAL_' + userId); } catch (e) {} }
  return snap;
}

function saveMealLog(userId, meal, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權寫入他人 Gist（單鍵快查 + 60 秒備忘，見 verifyGistOwnershipFast_）
  var verified = true;
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 寫入餐點: ${userGistId} (userId: ${userId})`);
    userGistId = '';
    verified = false;
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (e) {
    console.warn("⚠️ 獲取 LockService 鎖超時，直接寫入");
  }

  try {
    saveMealLogInternal_(userId, meal, userGistId, pat, props, { verified: verified });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// 鎖內版：假設呼叫端已持 ScriptLock，不再取鎖、不再重複驗證所有權。
// updateOrSaveMealLog 找不到目標時走這裡，避免巢狀鎖（舊版會在持鎖中
// 再呼叫 saveMealLog → waitLock(30000) 同一把鎖，最長卡 30 秒）。
function saveMealLogInternal_(userId, meal, userGistId, pat, props, opts) {
  if (!props) props = PropertiesService.getScriptProperties();
  opts = opts || {};
  // 🛡️ Gist 所有權校驗：只有尚未驗證過才驗（呼叫端可把 verified 傳下來）
  if (userGistId && !opts.verified && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 寫入餐點: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  // 🛡️ 限制字串長度，防範 ScriptProperties 單一屬性 9KB 配額爆滿
  if (meal.dish_name) meal.dish_name = String(meal.dish_name).slice(0, 100);
  if (meal.comment) meal.comment = String(meal.comment).slice(0, 200);

  const freshProps = PropertiesService.getScriptProperties();
  const isGeneric = isGenericUserId(userId);
  const todayKey = isGeneric
    ? (userGistId ? `DIET_LOGS_GIST_${userGistId}_${meal.date}` : null)
    : `DIET_LOGS_${userId}_${meal.date}`;

  let logs = [];
  if (todayKey) {
    logs = readDietLogsProp_(freshProps, todayKey);

    // 🛡️ 防重複：若同一 ID 已存在，或 3 分鐘內的喝水打卡重複同步，則更新而非無限制新增
    const mealId = meal.id || meal.timestamp;
    let existingIdx = -1;
    if (mealId) {
      existingIdx = logs.findIndex(l =>
        (l.id && String(l.id) === String(mealId)) ||
        (l.timestamp && String(l.timestamp) === String(mealId))
      );
    }
    // 🛡️ 近重複去重：同名餐點 10 分鐘內、熱量差 ≤15% 視為重複記錄
    // （如 2026-12-14 00:16 牛排飯 680 卡與 00:25 牛排飯 650 卡），
    // 更新既有筆而非新增第二筆；間隔更久或熱量差異大則正常新增。
    if (existingIdx === -1 && !meal._forceNew && meal.dish_name && !isWaterDish_(meal.dish_name)) {
      const normDish = function (n) {
        return String(n || '').replace(/^[0-9]+(?:\.[0-9]+)?(?:倍的|x\s*)/i, '')
          .replace(/\s*\(.*倍.*份量\)/g, '').replace(/\s+/g, '').trim().toLowerCase();
      };
      const mealTs = Number(meal.timestamp || mealId) || 0;
      const dupIdx = logs.findIndex(l => {
        if (!l.dish_name || normDish(l.dish_name) !== normDish(meal.dish_name)) return false;
        const lTs = Number(l.timestamp || l.id) || 0;
        if (!mealTs || !lTs || Math.abs(mealTs - lTs) > 10 * 60 * 1000) return false;
        const a = Number(l.calories) || 0, b = Number(meal.calories) || 0;
        if (!a || !b) return false;
        return Math.abs(a - b) / Math.max(a, b) <= 0.15;
      });
      if (dupIdx !== -1) existingIdx = dupIdx;
    }
    if (existingIdx === -1 && !meal._forceNew && meal.dish_name && isWaterDish_(meal.dish_name)) { // _forceNew（快速選單連點加水）不合併，每次都累加
      const isRecentWater = logs.findIndex(l =>
        l.dish_name && isWaterDish_(l.dish_name) &&
        (Math.abs((Number(l.timestamp || l.id) || 0) - (Number(meal.timestamp || mealId) || 0)) < 3 * 60 * 1000 || l.time === meal.time)
      );
      if (isRecentWater !== -1) existingIdx = isRecentWater;
    }

    delete meal._forceNew; // 內部旗標不入庫
    if (existingIdx !== -1) {
      logs[existingIdx] = { ...logs[existingIdx], ...meal };
    } else {
      logs.push(meal);
    }

    // 🌟 嚴格時序排序：依據時間戳與時間排序，防止並發 Gemini AI 非同步回傳時餐點順序錯亂
    sortMealLogs_(logs);

    writeDietLogsProp_(freshProps, todayKey, logs);
  }

  // 同步寫入該用戶專屬 Gist（呼叫端已持鎖，lockHeld=true）
  if (pat && userGistId) {
    try {
      syncLogToUserGist(meal, userGistId, pat, true);
    } catch (e) {
      console.error("同步個人 Gist 失敗:", e);
    }
  }
}

function updateOrSaveMealLog(userId, updateFields, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：本函式內只驗一次，結果傳給 getTodayLogs / 內部儲存
  var verified = true;
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 更新餐點: ${userGistId} (userId: ${userId})`);
    userGistId = '';
    verified = false;
  }

  // 🛡️ 限制更新字串長度
  if (updateFields.dish_name) updateFields.dish_name = String(updateFields.dish_name).slice(0, 100);
  if (updateFields.comment) updateFields.comment = String(updateFields.comment).slice(0, 200);

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (e) {
    console.warn("⚠️ 獲取 LockService 鎖超時，直接更新");
  }

  try {
    const freshProps = PropertiesService.getScriptProperties();
    const isGeneric = isGenericUserId(userId);
    const todayStr = getTodayDateString();
    const todayKey = isGeneric
      ? (userGistId ? `DIET_LOGS_GIST_${userGistId}_${todayStr}` : null)
      : `DIET_LOGS_${userId}_${todayStr}`;
    let logs = getTodayLogs(userId, todayStr, freshProps, userGistId, { verified: verified, lockHeld: true });

    let targetMeal = null;
    if (logs.length > 0) {
      let targetIndex = -1;
      if (updateFields.id) {
        const foundIdx = logs.findIndex(l =>
          (l.id && String(l.id) === String(updateFields.id)) ||
          (l.timestamp && String(l.timestamp) === String(updateFields.id))
        );
        if (foundIdx !== -1) targetIndex = foundIdx;
      }

      // 🛡️ 若以 ID 未能匹配，嘗試以原始餐點名稱比對，避免誤改其他無關餐點 (例如誤改為後續發送的餐點)
      if (targetIndex === -1 && updateFields.baseDishName) {
        const cleanTarget = String(updateFields.baseDishName).replace(/^[0-9]+(?:.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim().toLowerCase();
        const foundIdx = logs.findIndex(l => {
          const lName = String(l.baseDishName || l.dish_name || '').replace(/^[0-9]+(?:.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim().toLowerCase();
          return lName && (lName === cleanTarget || lName.includes(cleanTarget) || cleanTarget.includes(lName));
        });
        if (foundIdx !== -1) targetIndex = foundIdx;
      } else if (targetIndex === -1 && updateFields.dish_name) {
        const cleanTarget = String(updateFields.dish_name).replace(/^[0-9]+(?:.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim().toLowerCase();
        const foundIdx = logs.findIndex(l => {
          const lName = String(l.baseDishName || l.dish_name || '').replace(/^[0-9]+(?:.[0-9]+)?(?:倍的|x\s*)/i, '').replace(/\s*\(.*倍.*份量\)/g, '').trim().toLowerCase();
          return lName && (lName === cleanTarget || lName.includes(cleanTarget) || cleanTarget.includes(lName));
        });
        if (foundIdx !== -1) targetIndex = foundIdx;
      }

      // 只有在完全未提供 id 也未提供任何名稱時，才退回至最後一筆
      if (targetIndex === -1 && !updateFields.id && !updateFields.baseDishName && !updateFields.dish_name) {
        targetIndex = logs.length - 1;
      }

      if (targetIndex !== -1) {
        targetMeal = logs[targetIndex];
        if (updateFields.dish_name && updateFields.dish_name !== targetMeal.dish_name) {
          targetMeal.dish_name = updateFields.dish_name;
        }
        if (updateFields.calories !== undefined) targetMeal.calories = Number(updateFields.calories);
        if (updateFields.protein !== undefined) targetMeal.protein = Number(updateFields.protein);
        if (updateFields.carbs !== undefined) targetMeal.carbs = Number(updateFields.carbs);
        if (updateFields.fat !== undefined) targetMeal.fat = Number(updateFields.fat);
        if (updateFields.water !== undefined) targetMeal.water = Number(updateFields.water);
        if (updateFields.comment !== undefined) targetMeal.comment = updateFields.comment;
        if (updateFields.breakdown !== undefined) targetMeal.breakdown = updateFields.breakdown;
        if (updateFields.baseBreakdown !== undefined) targetMeal.baseBreakdown = updateFields.baseBreakdown;
        if (updateFields.baseDishName !== undefined) targetMeal.baseDishName = updateFields.baseDishName;
        if (updateFields.baseCalories !== undefined) targetMeal.baseCalories = updateFields.baseCalories;
        if (updateFields.baseProtein !== undefined) targetMeal.baseProtein = updateFields.baseProtein;
        if (updateFields.baseCarbs !== undefined) targetMeal.baseCarbs = updateFields.baseCarbs;
        if (updateFields.baseFat !== undefined) targetMeal.baseFat = updateFields.baseFat;
        if (updateFields.baseWater !== undefined) targetMeal.baseWater = updateFields.baseWater;
        if (updateFields.multiplier !== undefined) targetMeal.multiplier = updateFields.multiplier;

        logs[targetIndex] = targetMeal;

        // 重新時序排序
        sortMealLogs_(logs);

        if (todayKey) writeDietLogsProp_(freshProps, todayKey, logs);

        if (pat && userGistId) {
          try {
            updateMealInUserGist(targetMeal, userGistId, pat, true);
          } catch (e) {
            console.error("更新 Gist 失敗:", e);
          }
        }
      }
    }

    if (!targetMeal) {
      targetMeal = {
        id: updateFields.id || Date.now(),
        timestamp: updateFields.timestamp || updateFields.id || Date.now(),
        date: todayStr,
        time: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' }),
        dish_name: updateFields.dish_name || '餐點',
        calories: Number(updateFields.calories) || 0,
        protein: Number(updateFields.protein) || 0,
        carbs: Number(updateFields.carbs) || 0,
        fat: Number(updateFields.fat) || 0,
        water: Number(updateFields.water) || 0,
        breakdown: updateFields.breakdown || [],
        baseBreakdown: updateFields.baseBreakdown || updateFields.breakdown || [],
        comment: updateFields.comment || '',
        baseDishName: updateFields.baseDishName || updateFields.dish_name || '餐點',
        baseCalories: updateFields.baseCalories !== undefined ? updateFields.baseCalories : Number(updateFields.calories) || 0,
        baseProtein: updateFields.baseProtein !== undefined ? updateFields.baseProtein : Number(updateFields.protein) || 0,
        baseCarbs: updateFields.baseCarbs !== undefined ? updateFields.baseCarbs : Number(updateFields.carbs) || 0,
        baseFat: updateFields.baseFat !== undefined ? updateFields.baseFat : Number(updateFields.fat) || 0,
        baseWater: updateFields.baseWater !== undefined ? updateFields.baseWater : Number(updateFields.water) || 0,
        multiplier: updateFields.multiplier || 1
      };
      // 2026-12-11 Track B：走鎖內版，不再巢狀取同一把 ScriptLock
      saveMealLogInternal_(userId, targetMeal, userGistId, pat, freshProps, { verified: verified });
    }

    return targetMeal;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function updateMealInUserGist(updatedMeal, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    if (!backupData.dietLogs || backupData.dietLogs.length === 0) return false;
    let found = false;
    for (let i = 0; i < backupData.dietLogs.length; i++) {
      const bId = backupData.dietLogs[i].id || backupData.dietLogs[i].timestamp;
      const uId = updatedMeal.id || updatedMeal.timestamp;
      const idMatched = (bId && uId && String(bId) === String(uId));
      const nameMatched = (backupData.dietLogs[i].date === updatedMeal.date &&
        (backupData.dietLogs[i].dish_name === updatedMeal.baseDishName ||
         backupData.dietLogs[i].dish_name === updatedMeal.dish_name ||
         (updatedMeal.baseDishName && backupData.dietLogs[i].dish_name && backupData.dietLogs[i].dish_name.includes(updatedMeal.baseDishName))));

      if (idMatched || (!uId && nameMatched)) {
        backupData.dietLogs[i] = {
          ...backupData.dietLogs[i],
          ...updatedMeal
        };
        found = true;
        break;
      }
    }
    return found; // 找不到就不 PATCH（舊版行為）
  }, { lockHeld: !!lockHeld });
}

/**
 * 🛡️ 自動清理過期的每日餐點快取 (防範 PropertiesService 500KB 總配額耗盡)
 * 歷史日誌已完整同步保存於 GitHub Gist，GAS Properties 僅需保留最近 48 小時快取
 * 藉由 CacheService 設置 12 小時防抖鎖，避免高頻請求重複執行
 */
var CLEAN_EXPIRED_CHECKED_AT_ = 0;
function cleanExpiredDailyDietLogs(props) {
  // 同一執行內（60 秒）只檢查一次；getTodayLogs 每個呼叫都會進來，
  // 舊版每次都要讀一次 Cache 鎖 key，現在連那次都省了。
  var nowMs = Date.now();
  if (nowMs - CLEAN_EXPIRED_CHECKED_AT_ < 60000) return;
  CLEAN_EXPIRED_CHECKED_AT_ = nowMs;
  try {
    const cache = CacheService.getScriptCache();
    const lockKey = 'CLEAN_EXPIRED_DIET_LOGS_LOCK';
    if (cache.get(lockKey)) return;

    if (!props) props = PropertiesService.getScriptProperties();
    const allProps = props.getProperties();
    const todayStr = getTodayDateString();
    
    // 計算昨天的日期字串 YYYY-MM-DD
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = getTodayDateString(yesterday);

    let deletedCount = 0;
    for (const key in allProps) {
      if (key.startsWith('DIET_LOGS_')) {
        const lastUnderscore = key.lastIndexOf('_');
        if (lastUnderscore !== -1) {
          const datePart = key.substring(lastUnderscore + 1);
          if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
            if (datePart !== todayStr && datePart !== yesterdayStr) {
              props.deleteProperty(key);
              deletedCount++;
            }
          }
        }
      }
    }

    if (deletedCount > 0) {
      console.log(`🧹 [配額防護] 已成功清除 ${deletedCount} 筆超過 48 小時之過期每日餐點快取`);
    }

    cache.put(lockKey, 'done', 12 * 3600);
  } catch (err) {
    console.warn('⚠️ 自動清理過期每日餐點快取失敗:', err);
  }
}

/**
 * 🧹 清理歷史版本遺留的泛用訪客共用屬性（徹底杜絕跨用戶資料串聯）
 */
function purgeSharedGenericData(props) {
  try {
    if (!props) props = PropertiesService.getScriptProperties();
    const genericKeys = [
      'LAST_ACTIVE_LINE_USER_ID',
      'USER_GIST_web_user',
      'USER_GIST_default_user',
      'USER_GIST_web_guest',
      'USER_GIST_system',
      'USER_GIST_undefined',
      'CALORIE_GOAL_web_user',
      'CALORIE_GOAL_default_user',
      'PROTEIN_GOAL_web_user',
      'PROTEIN_GOAL_default_user',
      'WATER_GOAL_web_user',
      'WATER_GOAL_default_user',
      'CARBS_GOAL_web_user',
      'CARBS_GOAL_default_user',
      'FAT_GOAL_web_user',
      'FAT_GOAL_default_user',
      'SHOW_CARBS_FAT_web_user',
      'SHOW_CARBS_FAT_default_user',
      'SHOW_CARBS_FAT_web_guest',
      'SHOW_CARBS_FAT_web_client',
      'FASTING_ENABLED_web_user',
      'FASTING_ENABLED_default_user',
      'LANGUAGE_web_user',
      'LANGUAGE_default_user',
      'LANGUAGE_web_guest',
      'LANGUAGE_web_client',
      'PERSONA_web_user',
      'PERSONA_default_user',
      'PERSONA_web_guest',
      'PERSONA_web_client',
      'USER_FAVORITES_web_user',
      'USER_FAVORITES_default_user',
      'FAVORITES_web_user',
      'FAVORITES_default_user',
      'USER_NAME_web_user',
      'USER_NAME_default_user',
      'WEIGHT_LOGS_web_user',
      'WEIGHT_LOGS_default_user',
      'WEIGHT_LOGS_web_guest',
      'WEIGHT_LOGS_web_client',
      'POOP_LOGS_web_user',
      'POOP_LOGS_default_user',
      'POOP_LOGS_web_guest',
      'POOP_LOGS_web_client'
    ];
    genericKeys.forEach(k => {
      try { props.deleteProperty(k); } catch (e) {}
    });

    const all = props.getProperties();
    for (const k in all) {
      if (k.startsWith('DIET_LOGS_web_user_') || k.startsWith('DIET_LOGS_default_user_') || k.startsWith('USER_GIST_web_user')) {
        try { props.deleteProperty(k); } catch (e) {}
      }
    }
  } catch (e) {
    console.warn('清理泛用共用屬性警告:', e);
  }
}

function getTodayLogs(userId, dateStr, props, userGistId, opts) {
  if (!props) props = PropertiesService.getScriptProperties();
  opts = opts || {};
  cleanExpiredDailyDietLogs(props);

  // 🛡️ 數據隔離防護：若為泛用訪客 (web_user / default_user) 且未提供個人 Gist ID，絕不讀取共用快取
  const isGeneric = isGenericUserId(userId);
  if (isGeneric && !userGistId) {
    return [];
  }

  const todayKey = isGeneric
    ? `DIET_LOGS_GIST_${userGistId}_${dateStr}`
    : `DIET_LOGS_${userId}_${dateStr}`;
  let localLogs = readDietLogsProp_(props, todayKey);

  // ☁️ 雙向自動合併：比對 Gist 雲端是否含有本地尚未同步的餐點（如從 Web 端同步之餐點）
  const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const pat = getCachedProp_(props, 'GITHUB_PAT');
  if (gistId && pat && (!userGistId || opts.verified || verifyGistOwnershipFast_(gistId, userId, props))) {
    try {
      // 與 getUserLanguage / getUserGoals 共用同一份 Gist 備份（60 秒快取），
      // 同一則訊息內不再重複打 GitHub API。opts.lockHeld=true 時跳過
      // tryLock single-flight（呼叫端已持 ScriptLock，避免巢狀取鎖）。
      const backupData = getUserGistBackupData_(gistId, pat, { lockHeld: !!opts.lockHeld });
      if (backupData) {
        if (backupData.dietLogs && Array.isArray(backupData.dietLogs)) {
          const todayFromGist = backupData.dietLogs.filter(l => l.date === dateStr);
          if (todayFromGist.length > 0) {
            let hasNewGistItems = false;
            for (const gm of todayFromGist) {
              const gmId = gm.id || gm.timestamp;
              const exists = localLogs.some(lm => {
                const lmId = lm.id || lm.timestamp;
                if (gmId && lmId && String(gmId) === String(lmId)) return true;
                return lm.dish_name === gm.dish_name && (Number(lm.calories) === Number(gm.calories) || lm.time === gm.time);
              });
              if (!exists) {
                localLogs.push(gm);
                hasNewGistItems = true;
                console.log(`📥 [Gist ➔ LINE 回填] 成功將 Web 雲端餐點合併至 LINE 紀錄: ${gm.dish_name} (${gm.calories}卡)`);
              }
            }
            if (hasNewGistItems || localLogs.length === 0) {
              writeDietLogsProp_(props, todayKey, localLogs);
            }
          }
        }
      }
    } catch (e) {
      console.warn("從 Gist 比對合併今日紀錄失敗:", e);
    }
  }

  // 兼容性補償：僅針對真實 LINE 原生用戶 (U 開頭) 進行別名合併。
  // 2026-12-11 Track B：評估後保留此相容邏輯（舊別名資料仍可能存在，
  // 無法證明可刪），但同一用戶同一天只跑一次（Cache 旗標 1 小時），
  // 不再每個 getTodayLogs 呼叫（每則訊息 2-3 次）都掃一次。
  if (userId && userId.startsWith('U')) {
    var aliasDone = false;
    var aliasFlagKey = 'ALIAS_MERGED_' + userId + '_' + dateStr;
    try { aliasDone = !!CacheService.getScriptCache().get(aliasFlagKey); } catch (ae0) {}
    if (!aliasDone) {
      try { CacheService.getScriptCache().put(aliasFlagKey, '1', 3600); } catch (ae1) {}
      const cachedUserName = getCachedProp_(props, `USER_NAME_${userId}`);
      const adminLineId = getCachedProp_(props, 'ADMIN_LINE_USER_ID');
      const maintainerUser = (getCachedProp_(props, 'MAINTAINER_USER') || 'Winnie').trim();
      const candidateAliases = [];
      if (cachedUserName && cachedUserName !== userId && !cachedUserName.startsWith('LINE用戶')) {
        candidateAliases.push(cachedUserName);
      }
      if ((userId === adminLineId || !cachedUserName || cachedUserName.startsWith('LINE用戶')) && maintainerUser && !candidateAliases.includes(maintainerUser)) {
        candidateAliases.push(maintainerUser);
      }

      for (const alias of candidateAliases) {
        try {
          const aliasKey = `DIET_LOGS_${alias}_${dateStr}`;
          const aliasLogs = readDietLogsProp_(props, aliasKey);
          if (Array.isArray(aliasLogs) && aliasLogs.length > 0) {
            let hasAliasItems = false;
            for (const am of aliasLogs) {
              const amId = am.id || am.timestamp;
              const exists = localLogs.some(lm => {
                const lmId = lm.id || lm.timestamp;
                if (amId && lmId && String(amId) === String(lmId)) return true;
                return lm.dish_name === am.dish_name && (Number(lm.calories) === Number(am.calories) || lm.time === am.time);
              });
              if (!exists) {
                localLogs.push(am);
                hasAliasItems = true;
                console.log(`📥 [別名用戶回填] 成功將 ${alias} 名下的餐點合併至 LINE 紀錄: ${am.dish_name}`);
              }
            }
            if (hasAliasItems) {
              writeDietLogsProp_(props, todayKey, localLogs);
            }
          }
        } catch (ae) {}
      }
    }
  }

  sortMealLogs_(localLogs);

  return localLogs;
}

function getRecentDaysLogs(userId, days, props, userGistId, lang) {
  if (!props) props = PropertiesService.getScriptProperties();
  const gistId = userGistId || (userId ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const pat = getCachedProp_(props, 'GITHUB_PAT');

  // 2026-12-11 Track B：走共用 60 秒 Gist 快取（舊版直接 fetch 全份 Gist），
  // 並一次按日期分組；DIET_LOGS_ 只保留最近 48 小時，所以本地屬性
  // 只讀今天與昨天，第 3 天起的讀取原本保證 miss，現在不再白讀。
  var byDate = {};
  if (gistId && pat) {
    try {
      var backupData = getUserGistBackupData_(gistId, pat);
      if (backupData && Array.isArray(backupData.dietLogs)) {
        backupData.dietLogs.forEach(function(l) {
          if (!l.date) return;
          if (!byDate[l.date]) byDate[l.date] = [];
          byDate[l.date].push(l);
        });
      }
    } catch (e) {
      console.warn("從 Gist 批量拉取歷史日誌失敗:", e);
    }
  }

  const result = [];
  const now = new Date();
  const isGeneric = isGenericUserId(userId);
  const todayStr = getTodayDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getTodayDateString(yesterday);

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = Utilities.formatDate(d, "Asia/Taipei", "yyyy-MM-dd");
    const displayDate = Utilities.formatDate(d, "Asia/Taipei", "MM/dd");
    const dayOfWeek = getDayOfWeekName(d, lang || 'zh');

    let dayLogs = [];
    if (dateStr === todayStr || dateStr === yesterdayStr) {
      const dayKey = isGeneric
        ? (userGistId ? `DIET_LOGS_GIST_${userGistId}_${dateStr}` : null)
        : `DIET_LOGS_${userId}_${dateStr}`;
      if (dayKey) dayLogs = readDietLogsProp_(props, dayKey);
    }

    const gistDayLogs = byDate[dateStr] || [];
    if (dayLogs.length === 0) {
      dayLogs = gistDayLogs.slice();
    } else if (gistDayLogs.length > 0) {
      gistDayLogs.forEach(function(gm) {
        const gmId = gm.id || gm.timestamp;
        const exists = dayLogs.some(function(lm) {
          const lmId = lm.id || lm.timestamp;
          if (gmId && lmId && String(gmId) === String(lmId)) return true;
          return lm.dish_name === gm.dish_name && (Number(lm.calories) === Number(gm.calories) || lm.time === gm.time);
        });
        if (!exists) dayLogs.push(gm);
      });
    }

    let totalCal = 0;
    let totalPro = 0;
    let totalWater = 0;
    dayLogs.forEach(l => {
      totalCal += Number(l.calories) || 0;
      totalPro += Number(l.protein) || 0;
      totalWater += Number(l.water) || 0;
    });

    result.push({
      date: dateStr,
      displayDate: displayDate,
      dayOfWeek: dayOfWeek,
      totalCal: totalCal,
      totalPro: totalPro,
      totalWater: totalWater,
      count: dayLogs.length,
      logs: dayLogs
    });
  }

  return result;
}

function deleteMealLog(userId, mealIdOrName, userGistId, pat, props, targetDateStr) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權刪除他人 Gist（結果傳給 getTodayLogs，不再重驗）
  var verified = true;
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕自非授權 Gist 刪除紀錄: ${userGistId} (userId: ${userId})`);
    userGistId = '';
    verified = false;
  }

  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) {}
  try {
    const todayStr = targetDateStr || getTodayDateString();
    const isGeneric = isGenericUserId(userId);
    const todayKey = isGeneric
      ? (userGistId ? `DIET_LOGS_GIST_${userGistId}_${todayStr}` : null)
      : `DIET_LOGS_${userId}_${todayStr}`;
    let logs = getTodayLogs(userId, todayStr, props, userGistId, { verified: verified, lockHeld: true });

    if (logs.length === 0) return false;

    let removedMeal = null;
    if (mealIdOrName === 'last') {
      removedMeal = logs.pop();
    } else if (typeof mealIdOrName === 'number' || !isNaN(Number(mealIdOrName))) {
      // 只認精確 id/timestamp：舊卡片按鈕隔很久才點（2026-12-16 截圖
      // 15:31 的卡 15:40 才按撤回）時，index 早已位移，拿數字當
      // index 刪會刪到別餐。找不到就回 false，讓上層誠實回「找不到」。
      const targetId = Number(mealIdOrName);
      const idx = logs.findIndex(l => Number(l.id) === targetId || Number(l.timestamp) === targetId);
      if (idx !== -1) {
        removedMeal = logs.splice(idx, 1)[0];
      }
    } else {
      let idx = logs.findIndex(l => l.dish_name === mealIdOrName);
      if (idx === -1) idx = logs.findIndex(l => l.dish_name && l.dish_name.includes(mealIdOrName));
      if (idx !== -1) {
        removedMeal = logs.splice(idx, 1)[0];
      }
    }

    if (removedMeal) {
      if (todayKey) writeDietLogsProp_(props, todayKey, logs);
      if (pat && userGistId) {
        try {
          deleteMealFromUserGist(removedMeal, userGistId, pat, true);
        } catch (e) {
          console.error("同步刪除 Gist 紀錄失敗:", e);
        }
      }
      return removedMeal;
    }
    return false;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function clearTodayLogs(userId, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權清空他人 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕清空非授權 Gist: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const todayStr = getTodayDateString();
  const isGeneric = isGenericUserId(userId);
  const todayKey = isGeneric
    ? (userGistId ? `DIET_LOGS_GIST_${userGistId}_${todayStr}` : null)
    : `DIET_LOGS_${userId}_${todayStr}`;
  if (todayKey) deleteDietLogsProp_(props, todayKey);

  if (pat && userGistId) {
    var res = patchUserGist_(userGistId, pat, function(backupData) {
      if (backupData.dietLogs) {
        backupData.dietLogs = backupData.dietLogs.filter(l => l.date !== todayStr);
      }
      return true;
    });
    if (!res.ok) console.warn("清空今日 Gist 紀錄失敗:", res.error || res.aborted);
  }
}

// ========================================================
// ☁️ GitHub Gist 同步操作
// ========================================================

function getOrCreateUserGist(userId, pat, props) {
  if (!pat) return '';
  // 🛡️ 數據隔離防護：絕對禁止為泛用訪客 (web_user, default_user 等) 取得或建立共用 Gist！
  if (!userId || isGenericUserId(userId)) return '';
  if (!props) props = PropertiesService.getScriptProperties();

  const userGistKey = `USER_GIST_${userId}`;
  let gistId = getCachedProp_(props, userGistKey);
  if (gistId) return gistId;

  try {
    const createRes = UrlFetchApp.fetch('https://api.github.com/gists', {
      method: 'post',
      headers: {
        'Authorization': `Bearer ${pat}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      payload: JSON.stringify({
        description: `Daily Diet User Cloud Database (${userId && userId.startsWith('U') ? userId.slice(-6) : 'Web'})`,
        public: false,
        files: {
          'daily-diet-backup.json': {
            content: JSON.stringify({
              dietLogs: [],
              weightLogs: [],
              settings: [],
              favorites: []
            }, null, 2)
          }
        }
      }),
      muteHttpExceptions: true
    });

    if (createRes.getResponseCode() === 201) {
      const gistData = JSON.parse(createRes.getContentText());
      gistId = gistData.id;
      setCachedProp_(props, userGistKey, gistId);
      console.log(`✅ 已為用戶 ${userId} 自動建立專屬 Gist: ${gistId}`);
      return gistId;
    }
  } catch (err) {
    console.error("自動建立 Gist 發生錯誤:", err);
  }

  return '';
}

function syncLogToUserGist(meal, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    const mealId = meal.id || meal.timestamp;
    let foundIndex = -1;
    if (mealId) {
      foundIndex = backupData.dietLogs.findIndex(l => (l.id && String(l.id) === String(mealId)) || (l.timestamp && String(l.timestamp) === String(mealId)));
    }
    if (foundIndex === -1 && meal.dish_name && isWaterDish_(meal.dish_name)) {
      foundIndex = backupData.dietLogs.findIndex(l =>
        l.date === meal.date && l.dish_name &&
        isWaterDish_(l.dish_name) &&
        Math.abs((l.timestamp || 0) - (mealId || Date.now())) < 3 * 60 * 1000
      );
    }

    if (foundIndex !== -1) {
      backupData.dietLogs[foundIndex] = {
        ...backupData.dietLogs[foundIndex],
        ...meal,
        water: Number(meal.water) || backupData.dietLogs[foundIndex].water || 0
      };
    } else {
      backupData.dietLogs.unshift({
        ...meal,
        id: mealId || meal.timestamp || Date.now(),
        timestamp: meal.timestamp || mealId || Date.now(),
        date: meal.date,
        dish_name: meal.dish_name,
        calories: Number(meal.calories) || 0,
        protein: Number(meal.protein) || 0,
        carbs: Number(meal.carbs) || 0,
        fat: Number(meal.fat) || 0,
        water: Number(meal.water) || 0,
        source: meal.source || 'LINE_BOT'
      });
    }
    return true;
  }, { lockHeld: !!lockHeld });
}

function deleteMealFromUserGist(targetMeal, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    if (!backupData.dietLogs || backupData.dietLogs.length === 0) return false;
    const idx = backupData.dietLogs.findIndex(l =>
      (targetMeal.id && l.id === targetMeal.id) ||
      (l.date === targetMeal.date && l.dish_name === targetMeal.dish_name && l.calories === targetMeal.calories)
    );
    if (idx === -1) return false; // 找不到就不 PATCH（舊版行為）
    backupData.dietLogs.splice(idx, 1);
    return true;
  }, { lockHeld: !!lockHeld });
}

// ========================================================
// ⚖️ 體重紀錄與 💩 排便紀錄 (Weight & Poop Logs)
// ========================================================

// 體重/排便共用：解析 gistId/token、短 TTL 快取讀寫
function resolveGistForUser_(userId, userGistId, pat, props) {
  const isGeneric = isGenericUserId(userId);
  const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const token = pat || getCachedProp_(props, 'GITHUB_PAT');
  return { isGeneric: isGeneric, gistId: gistId, token: token };
}
function readHistoryCache_(key) {
  if (!key) return null;
  const cachedLogs = userCacheGetJson_(key);
  return Array.isArray(cachedLogs) ? cachedLogs : null;
}
function writeHistoryCache_(key, logs) {
  if (!key) return;
  userCachePutJsonWithTtl_(key, logs.slice(0, 30), CROSS_CHANNEL_CACHE_TTL_SECONDS);
}
// Cache 空時以 Gist 播種，避免「快取只有 1 筆就永遠不再讀 Gist」的舊 bug
function seedHistoryFromGist_(gistId, token, field) {
  if (!gistId || !token) return null;
  try {
    var backupData = getUserGistBackupData_(gistId, token);
    if (backupData && Array.isArray(backupData[field]) && backupData[field].length > 0) {
      return backupData[field].slice();
    }
  } catch (e) {}
  return null;
}

function saveWeightLog(userId, weightVal, dateStr, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權寫入他人 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 寫入體重紀錄: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const weight = Number(parseFloat(weightVal).toFixed(1));
  const date = dateStr || getTodayDateString();
  const timestamp = new Date(date + 'T12:00:00+08:00').getTime();
  const logId = Date.now();

  const weightItem = {
    id: logId,
    weight: weight,
    date: date,
    timestamp: timestamp
  };

  const isGeneric = isGenericUserId(userId);
  const key = isGeneric ? (userGistId ? `WEIGHT_LOGS_GIST_${userGistId}` : null) : `WEIGHT_LOGS_${userId}`;
  const gistSeed = resolveGistForUser_(userId, userGistId, pat, props);
  let logs = [];
  if (key) {
    logs = readHistoryCache_(key) || seedHistoryFromGist_(gistSeed.gistId, gistSeed.token, 'weightLogs') || [];
  }

  // 取得前一次記錄的體重用以比對
  let prevWeight = null;
  if (logs.length > 0) {
    const prev = logs.find(l => l.date !== date && Number(l.weight) > 0) || logs[0];
    if (prev && prev.weight) prevWeight = Number(prev.weight);
  }

  const existIdx = logs.findIndex(l => l.date === date);
  if (existIdx !== -1) {
    logs[existIdx] = weightItem;
  } else {
    logs.unshift(weightItem);
  }
  logs.sort((a, b) => b.timestamp - a.timestamp);
  if (key) writeHistoryCache_(key, logs); // 🛡️ 配額防護：保留最近 30 筆快取 (完整歷程保存在 Gist)

  const gistId = gistSeed.gistId;
  const token = gistSeed.token;
  // 同步個人 Gist（patchUserGist_ 內部持鎖）
  if (token && gistId) {
    try {
      syncWeightToUserGist(weightItem, gistId, token);
    } catch (e) {
      console.warn("同步體重至 Gist 失敗:", e);
    }
  }

  const diff = prevWeight !== null ? Number((weight - prevWeight).toFixed(1)) : 0;
  return {
    weight: weight,
    prevWeight: prevWeight,
    diff: diff,
    date: date,
    item: weightItem
  };
}

function savePoopLog(userId, timestampVal, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權寫入他人 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 寫入排便紀錄: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const ts = timestampVal ? Number(timestampVal) : Date.now();
  const dateStr = getTodayDateString(new Date(ts));
  const logId = Date.now();

  const poopItem = {
    id: logId,
    timestamp: ts,
    date: dateStr
  };

  const isGeneric = isGenericUserId(userId);
  const key = isGeneric ? (userGistId ? `POOP_LOGS_GIST_${userGistId}` : null) : `POOP_LOGS_${userId}`;
  const gistSeed = resolveGistForUser_(userId, userGistId, pat, props);
  let logs = [];
  if (key) {
    logs = readHistoryCache_(key) || seedHistoryFromGist_(gistSeed.gistId, gistSeed.token, 'poopLogs') || [];
  }

  let prevTimestamp = null;
  if (logs.length > 0) {
    prevTimestamp = logs[0].timestamp;
  }

  logs.unshift(poopItem);
  logs.sort((a, b) => b.timestamp - a.timestamp);
  if (key) writeHistoryCache_(key, logs); // 🛡️ 配額防護：保留最近 30 筆快取

  const gistId = gistSeed.gistId;
  const token = gistSeed.token;
  // 同步個人 Gist（patchUserGist_ 內部持鎖）
  if (token && gistId) {
    try {
      syncPoopToUserGist(poopItem, gistId, token);
    } catch (e) {
      console.warn("同步排便至 Gist 失敗:", e);
    }
  }

  let elapsedHours = null;
  if (prevTimestamp) {
    elapsedHours = Math.round((ts - prevTimestamp) / (1000 * 60 * 60));
  }

  return {
    timestamp: ts,
    prevTimestamp: prevTimestamp,
    elapsedHours: elapsedHours,
    date: dateStr,
    item: poopItem
  };
}

function getUserWeightHistory(userId, days, props, userGistId) {
  return getUserLogHistory_(userId, days, props, userGistId, 'weight');
}

function getUserPoopHistory(userId, days, props, userGistId) {
  return getUserLogHistory_(userId, days, props, userGistId, 'poop');
}

// 體重/排便歷史共用讀取：快取改為 10 分鐘 TTL（舊版 6 小時，Web 端
// 編輯在 LINE 最長 6 小時看不見）；快取為空才讀 Gist（共用 60 秒備份快取）。
function getUserLogHistory_(userId, days, props, userGistId, kind) {
  if (!props) props = PropertiesService.getScriptProperties();
  const isGeneric = isGenericUserId(userId);
  if (isGeneric && !userGistId) {
    return [];
  }
  const isWeight = kind === 'weight';
  const field = isWeight ? 'weightLogs' : 'poopLogs';
  const prefix = isWeight ? 'WEIGHT_LOGS_' : 'POOP_LOGS_';
  const key = isGeneric ? (userGistId ? `${prefix}GIST_${userGistId}` : null) : `${prefix}${userId}`;
  let logs = [];
  if (key) {
    const cachedLogs = readHistoryCache_(key);
    if (cachedLogs) logs = cachedLogs;
  }

  const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  if ((!logs || logs.length === 0) && gistId && (!userGistId || verifyGistOwnershipFast_(gistId, userId, props))) {
    const pat = getCachedProp_(props, 'GITHUB_PAT');
    if (pat) {
      try {
        const backupData = getUserGistBackupData_(gistId, pat);
        if (backupData && Array.isArray(backupData[field]) && backupData[field].length > 0) {
          logs = backupData[field];
          if (key) writeHistoryCache_(key, logs);
        }
      } catch (err) {}
    }
  }

  logs.sort((a, b) => a.timestamp - b.timestamp);
  if (days && days > 0) {
    const cutoff = Date.now() - (days * 24 * 60 * 60 * 1000);
    if (isWeight) {
      return logs.filter(l => (l.timestamp || new Date(l.date).getTime()) >= cutoff);
    }
    return logs.filter(l => l.timestamp >= cutoff);
  }
  return logs;
}

function syncWeightToUserGist(weightItem, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    const existIdx = backupData.weightLogs.findIndex(l => l.date === weightItem.date);
    if (existIdx !== -1) {
      backupData.weightLogs[existIdx] = weightItem;
    } else {
      backupData.weightLogs.push(weightItem);
    }
    backupData.weightLogs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    return true;
  }, { lockHeld: !!lockHeld });
}

function syncPoopToUserGist(poopItem, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    backupData.poopLogs.push(poopItem);
    backupData.poopLogs.sort((a, b) => a.timestamp - b.timestamp);
    return true;
  }, { lockHeld: !!lockHeld });
}

// ========================================================
// ⭐ 常用餐點 CRUD (Favorites)
// ========================================================

// 常用餐點共用前後處理：四個 CRUD 函式原本各有一份相同的開場
//（算 favKey、讀快取/Gist、算 gistId/token）與結尾（寫快取、同步 Gist）。
function resolveFavorites_(userId, userGistId, pat, props) {
  const isGeneric = isGenericUserId(userId);
  const favKey = isGeneric ? (userGistId ? `FAVORITES_GIST_${userGistId}` : null) : `FAVORITES_${userId}`;
  const favorites = getUserFavorites(userId, props, userGistId);
  const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const token = pat || getCachedProp_(props, 'GITHUB_PAT');
  return { isGeneric: isGeneric, favKey: favKey, favorites: favorites, gistId: gistId, token: token };
}
function persistFavorites_(favCtx, favorites) {
  if (favCtx.favKey) userCachePutJsonWithTtl_(favCtx.favKey, favorites, CROSS_CHANNEL_CACHE_TTL_SECONDS);
  if (favCtx.token && favCtx.gistId) {
    try {
      syncFavoritesToUserGist(favorites, favCtx.gistId, favCtx.token, true); // 呼叫端已持鎖
    } catch (e) {
      console.error("同步常用餐點至 Gist 失敗:", e);
    }
  }
}

function getUserFavorites(userId, props, userGistId) {
  if (!props) props = PropertiesService.getScriptProperties();
  const isGeneric = isGenericUserId(userId);
  if (isGeneric && !userGistId) return [];

  const favKey = isGeneric ? `FAVORITES_GIST_${userGistId}` : `FAVORITES_${userId}`;
  const cachedFavs = userCacheGetJson_(favKey);
  if (Array.isArray(cachedFavs)) return cachedFavs;

  const gistId = userGistId || (userId && !isGeneric ? getCachedProp_(props, `USER_GIST_${userId}`) : '');
  const pat = getCachedProp_(props, 'GITHUB_PAT');
  if (gistId && pat && (!userGistId || verifyGistOwnershipFast_(gistId, userId, props))) {
    try {
      const backupData = getUserGistBackupData_(gistId, pat);
      if (backupData && Array.isArray(backupData.favorites)) {
        userCachePutJsonWithTtl_(favKey, backupData.favorites, CROSS_CHANNEL_CACHE_TTL_SECONDS);
        return backupData.favorites;
      }
    } catch (e) {
      console.warn("從 Gist 拉取常用餐點失敗:", e);
    }
  }

  return [];
}

function saveUserFavorite(userId, favItem, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：與其他三個常用餐點函式一致（舊版 saveUserFavorite 缺此檢查）
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 寫入常用餐點: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) {}
  try {
    const favCtx = resolveFavorites_(userId, userGistId, pat, props);
    const favKey = favCtx.favKey;
    let favorites = favCtx.favorites;

    // 確保輸入的名稱不帶「蛋水」或「蛋 水」等後綴殘留
    if (favItem.dish_name) {
      favItem.dish_name = favItem.dish_name.replace(/\s*蛋\s*水$/gi, '').trim();
    }

    const cleanTargetName = String(favItem.dish_name || '').trim().toLowerCase();

    // 1. 精準比對名稱或 ID
    let existingIdx = favorites.findIndex(f => {
      const fn = String(f.dish_name || '').trim().toLowerCase();
      if (fn === cleanTargetName) return true;
      if (favItem.id && f.id === favItem.id) return true;
      return false;
    });

    // 2. 智慧修復比對：尋找先前因舊版 bug 殘留「蛋水」或「蛋 水」的污染舊資料 (例如 "拿鐵蛋水" 或 "拿鐵 蛋 水")
    if (existingIdx === -1 && cleanTargetName) {
      existingIdx = favorites.findIndex(f => {
        const fn = String(f.dish_name || '').trim().toLowerCase();
        const cleanedFn = fn.replace(/\s*蛋\s*水$/gi, '').trim();
        return cleanedFn === cleanTargetName || (fn.startsWith(cleanTargetName) && (fn.endsWith('蛋水') || fn.endsWith('水')));
      });
    }

    if (existingIdx !== -1) {
      // 原地更新，保留既有 ID
      const orig = favorites[existingIdx];
      favorites[existingIdx] = {
        ...orig,
        ...favItem,
        id: orig.id || favItem.id || Date.now(),
        dish_name: favItem.dish_name
      };
      console.log(`✅ [常用餐點更新] 成功原地更新【${favItem.dish_name}】數值`);
    } else {
      favorites.unshift(favItem);
      console.log(`➕ [常用餐點新增] 成功新增【${favItem.dish_name}】`);
    }

    // 清理重複項與修復舊污染
    const seen = new Set();
    favorites = favorites.filter(f => {
      const n = String(f.dish_name || '').replace(/\s*蛋\s*水$/gi, '').trim();
      if (!n) return false;
      const lower = n.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      f.dish_name = n; // 自動清洗舊資料名稱
      return true;
    });

    persistFavorites_(favCtx, favorites);
    return favorites;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function deleteUserFavorite(userId, favIdentifier, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權操作非授權 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕自非授權 Gist 刪除常用餐點: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) {}
  try {
    const favCtx = resolveFavorites_(userId, userGistId, pat, props);
    const favKey = favCtx.favKey;
    let favorites = favCtx.favorites;
    const cleanId = String(favIdentifier || '').trim();
    let decodedId = cleanId;
    try { decodedId = decodeURIComponent(cleanId).trim(); } catch (e) {}

    favorites = favorites.filter(f => {
      const fId = String(f.id || '').trim();
      const fName = String(f.dish_name || '').trim();
      return fId !== cleanId && fId !== decodedId && fName !== cleanId && fName !== decodedId;
    });
    persistFavorites_(favCtx, favorites);
    return favorites;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * 常用餐點順序調整 (上移 / 下移 / 置頂)
 */
function reorderUserFavorites(userId, favIdentifier, direction, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權操作非授權 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 調整常用餐點順序: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) {}
  try {
    const favCtx = resolveFavorites_(userId, userGistId, pat, props);
    const favKey = favCtx.favKey;
    let favorites = favCtx.favorites;
    if (!favorites || favorites.length <= 1) return favorites || [];

    const cleanId = String(favIdentifier || '').trim();
    let decodedId = cleanId;
    try { decodedId = decodeURIComponent(cleanId).trim(); } catch (e) {}

    const idx = favorites.findIndex(f => {
      const fId = String(f.id || '').trim();
      const fName = String(f.dish_name || '').trim();
      return fId === cleanId || fId === decodedId || fName === cleanId || fName === decodedId;
    });

    if (idx === -1) return favorites;

    const dir = String(direction || 'up').toLowerCase();
    const item = favorites[idx];

    if (dir === 'top') {
      if (idx > 0) {
        favorites.splice(idx, 1);
        favorites.unshift(item);
      }
    } else if (dir === 'up') {
      if (idx > 0) {
        favorites[idx] = favorites[idx - 1];
        favorites[idx - 1] = item;
      }
    } else if (dir === 'down') {
      if (idx < favorites.length - 1) {
        favorites[idx] = favorites[idx + 1];
        favorites[idx + 1] = item;
      }
    }

    persistFavorites_(favCtx, favorites);
    return favorites;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * 依指定陣列順序全量重新排序常用餐點
 */
function saveAllUserFavoritesOrder(userId, orderedIdentifiers, userGistId, pat, props) {
  if (!props) props = PropertiesService.getScriptProperties();

  // 🛡️ Gist 所有權校驗：拒絕越權操作非授權 Gist
  if (userGistId && !verifyGistOwnershipFast_(userGistId, userId, props)) {
    console.warn(`🚨 [Database Gist 防護] 拒絕向非授權 Gist 批量調整常用順序: ${userGistId} (userId: ${userId})`);
    userGistId = '';
  }

  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) {}
  try {
    const favCtx = resolveFavorites_(userId, userGistId, pat, props);
    const favKey = favCtx.favKey;
    let favorites = favCtx.favorites;
    if (!favorites || favorites.length <= 1) return favorites || [];

    const orderList = (Array.isArray(orderedIdentifiers) ? orderedIdentifiers : [])
      .map(id => String(id || '').trim().toLowerCase())
      .filter(Boolean);

    if (orderList.length > 0) {
      favorites.sort((a, b) => {
        const idA = String(a.id || '').toLowerCase();
        const nameA = String(a.dish_name || '').toLowerCase();
        const idB = String(b.id || '').toLowerCase();
        const nameB = String(b.dish_name || '').toLowerCase();

        let idxA = orderList.findIndex(o => o === idA || o === nameA);
        let idxB = orderList.findIndex(o => o === idB || o === nameB);

        if (idxA === -1) idxA = 9999;
        if (idxB === -1) idxB = 9999;
        return idxA - idxB;
      });
    }

    persistFavorites_(favCtx, favorites);
    return favorites;
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function syncFavoritesToUserGist(favorites, gistId, pat, lockHeld) {
  if (!gistId || !pat) return;
  patchUserGist_(gistId, pat, function(backupData) {
    backupData.favorites = favorites;
    return true;
  }, { lockHeld: !!lockHeld });
}

// ========================================================
// 🚨 個資法徹底銷毀 (Purge All Data)
// ========================================================

function purgeAllUserData(userId, userGistId, pat, props) {
  if (!userId || (typeof isGenericUserId === 'function' && isGenericUserId(userId))) return { success: false, error: 'generic-user' };
  if (!props) props = PropertiesService.getScriptProperties();

  // 2026-12-11 Track B：舊版先刪 USER_GIST_ 才讀它——caller 若沒傳
  // userGistId，Gist 刪除分支直接跳過，但本地快取已被清空，呼叫端卻
  // 仍回報「已徹底銷毀」。新順序：(1) 先讀出 gistId、驗證所有權，
  // (2) 刪遠端 Gist，(3) 最後才掃描刪除本地全部相關 key。
  // 回傳值由原本的 undefined 改為結果物件（舊呼叫端忽略回傳值，不受影響）。
  var gistId = userGistId || getCachedProp_(props, `USER_GIST_${userId}`) || props.getProperty(`USER_GIST_${userId}`);
  var token = pat || getCachedProp_(props, 'GITHUB_PAT');
  if (gistId && !verifyGistOwnershipFast_(gistId, userId, props)) {
    console.warn(`🚨 [Gist 越權存取攔截] 拒絕非授權 Gist 銷毀操作: ${gistId} (userId: ${userId})`);
    return { success: false, error: 'ownership' };
  }

  var gistDeleted = false;
  var gistError = null;
  if (token && gistId) {
    try {
      var delRes = UrlFetchApp.fetch(`https://api.github.com/gists/${gistId}`, {
        method: 'delete',
        headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/vnd.github+json' },
        muteHttpExceptions: true
      });
      var code = delRes.getResponseCode();
      gistDeleted = (code === 200 || code === 204 || code === 404);
      if (gistDeleted) {
        console.log(`✅ 已為用戶 ${userId} 徹底銷毀 GitHub Gist: ${gistId}`);
      } else {
        gistError = 'http-' + code;
        console.error("銷毀 Gist 失敗，HTTP " + code);
      }
    } catch (e) {
      gistError = String(e && e.message || e);
      console.error("銷毀 Gist 失敗:", e);
    }
    invalidateGistBackupCache_(gistId);
    invalidateVerifyMemo_(gistId);
  }

  // 掃描刪除所有本地相關 key：不只今天的 DIET_LOGS_，還包括其他日期、
  // FASTING_*、DIET_LOGS_GIST_ 變體、WEIGHT/POOP/FAVORITES 的 _GIST_ 變體。
  var deletedCount = 0;
  try {
    var allProps = props.getProperties();
    var dietPrefix = 'DIET_LOGS_' + userId + '_';
    var gistDietPrefix = gistId ? ('DIET_LOGS_GIST_' + gistId + '_') : null;
    var gistWeightKey = gistId ? ('WEIGHT_LOGS_GIST_' + gistId) : null;
    var gistPoopKey = gistId ? ('POOP_LOGS_GIST_' + gistId) : null;
    var gistFavKey = gistId ? ('FAVORITES_GIST_' + gistId) : null;
    Object.keys(allProps).forEach(function(k) {
      if (k.indexOf(dietPrefix) === 0 ||
          (gistDietPrefix && k.indexOf(gistDietPrefix) === 0) ||
          (gistWeightKey && k === gistWeightKey) ||
          (gistPoopKey && k === gistPoopKey) ||
          (gistFavKey && k === gistFavKey)) {
        try { props.deleteProperty(k); deletedCount++; } catch (e2) {}
      }
    });
  } catch (e3) {
    console.warn('purgeAllUserData 掃描本地屬性失敗:', e3);
  }

  // 個別使用者 key（含 USER_SETTINGS_ 合併鍵與 USER_NAME_ 暱稱快取）
  [
    `FAVORITES_${userId}`, `USER_SETTINGS_${userId}`,
    `CALORIE_GOAL_${userId}`, `PROTEIN_GOAL_${userId}`, `WATER_GOAL_${userId}`,
    `CARBS_GOAL_${userId}`, `FAT_GOAL_${userId}`, `SHOW_CARBS_FAT_${userId}`,
    `FASTING_ENABLED_${userId}`, `FASTING_START_${userId}`, `FASTING_END_${userId}`,
    `LANGUAGE_${userId}`, `PERSONA_${userId}`,
    `WEIGHT_LOGS_${userId}`, `POOP_LOGS_${userId}`
  ].forEach(function(k) { userCacheRemove_(k); });
  try { props.deleteProperty(`USER_NAME_${userId}`); } catch (e4) {}
  // USER_GIST_ 指標最後才刪（前面步驟都需要它）
  try { props.deleteProperty(`USER_GIST_${userId}`); } catch (e5) {}
  invalidateCachedProp_(`USER_GIST_${userId}`);

  return { success: true, gistDeleted: gistDeleted, gistError: gistError, deletedCount: deletedCount };
}

// ========================================================
// 📊 系統運作日誌與用量監控 (System Logs & Quota)
// ========================================================

function getUserDisplayName(userId, channelAccessToken, props) {
  if (!userId || userId === 'unknown' || userId === 'default_user') return '訪客';
  if (!props) props = PropertiesService.getScriptProperties();

  const cacheKey = `USER_NAME_${userId}`;
  const cachedName = props.getProperty(cacheKey);
  // 🛡️ 異常餐點名過濾防護：若快取中被誤寫為餐點名稱 (含有 + 號或特定餐點名)，強制忽略快取並重新向 LINE Profile 獲取真實名字
  const isSuspiciousFoodName = isSuspiciousFoodName_(cachedName);
  if (cachedName && !isSuspiciousFoodName) return cachedName;

  if (!channelAccessToken) channelAccessToken = props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (channelAccessToken && typeof userId === 'string' && userId.startsWith('U')) {
    try {
      const res = UrlFetchApp.fetch(`https://api.line.me/v2/bot/profile/${userId}`, {
        headers: { Authorization: `Bearer ${channelAccessToken}` },
        muteHttpExceptions: true
      });
      if (res.getResponseCode() === 200) {
        const profile = JSON.parse(res.getContentText());
        if (profile.displayName) {
          props.setProperty(cacheKey, profile.displayName);
          return profile.displayName;
        }
      }
    } catch (e) {
      console.warn("取得 LINE 用戶名失敗:", e);
    }
  }
  return (userId && userId.length > 8 && userId.startsWith('U')) ? `LINE 用戶 (${userId.slice(-4)})` : (userId || '訪客');
}

function recordSystemLog(type, userId, input, aiResult, output, userName, extra) {
  // 簽名與舊版完全相同（其他 track 正在新增使用此簽名的呼叫點）。
  // 2026-12-11 Track B：日誌寫入改為便宜的 append-only（見 appendToLocalCachedLogs），
  // 不再每次讀 15 個槽 + 全量重寫；不再呼叫 getUserDisplayName（LINE Profile API），
  // 只讀 USER_NAME_ 快取，讀不到就用推導 fallback；全程 try/catch，絕不拋錯影響主流程。
  try {
    const props = PropertiesService.getScriptProperties();
    const time = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");

    const isFoodName = (name) => isSuspiciousFoodName_(name);
    const isGistIdStr = (name) => isGistIdStr_(name);

    let displayName = userName;
    // 🛡️ 若傳入的 displayName 為 Gist ID，立即清除，絕不直接作為用戶名
    if (isGistIdStr(displayName)) {
      displayName = '';
    }

    // 🛡️ 管理員/維護者統一標示為「管理員」
    if (userId === 'admin' || userId === 'Maintainer' || userName === 'admin' || (type && (type.includes('管理員') || type.includes('維護者')))) {
      displayName = '管理員';
    } else if (!displayName || isFoodName(displayName) || displayName === 'default_user' || isGistIdStr(displayName)) {
      // 只讀快取，不打 LINE Profile API（舊版這裡可能觸發外部 API 呼叫，
      // 讓一次日誌寫入拖上數百毫秒到數秒）
      displayName = getCachedProp_(props, `USER_NAME_${userId}`);
    }
    // Web 用戶 caller 的名稱拿不到就用他的名字（排除 Gist ID）
    if ((!displayName || isFoodName(displayName) || displayName === 'default_user' || isGistIdStr(displayName)) && userId && !userId.startsWith('U') && !isGistIdStr(userId) && !['web_client', 'unknown', 'default_user', 'web_user', 'line_api', 'admin'].includes(userId)) {
      displayName = userId.startsWith('client_') ? `訪客 (${userId.replace('client_', '').slice(0, 4)})` : userId;
    }
    if (!displayName || isFoodName(displayName) || displayName === 'default_user' || isGistIdStr(displayName)) {
      if (userId === 'admin' || userId === 'Maintainer') {
        displayName = '管理員';
      } else if (userId === 'default_user' || userId === 'web_user' || userId === 'web_client' || isGistIdStr(userId)) {
        displayName = 'Web 用戶';
      } else if (userId && userId.length > 8 && userId.startsWith('U')) {
        displayName = `LINE 用戶 (${userId.slice(-4)})`;
      } else {
        displayName = (userId && !isGistIdStr(userId)) ? (userId.startsWith('client_') ? `訪客 (${userId.replace('client_', '').slice(0, 4)})` : userId) : 'Web 用戶';
      }
    }

    // 未來活動 firstSeen/lastSeen（節流寫入；遮罩 ID 與系統帳號會被略過）
    if (typeof touchUserActivity_ === 'function' && userId && String(userId).indexOf('••••') !== 0) {
      touchUserActivity_(userId, props);
    }

    // 決定來源通道 (LINE 智慧助理 vs Web 飲食管家 vs 系統服務)
    const isWebAction = type.startsWith('Web') || (extra && extra.source === 'Web');
    const isLineAction = !isWebAction && (
      (typeof userId === 'string' && userId.startsWith('U')) ||
      (extra && extra.source === 'LINE')
    );

    let defaultLocation = 'Cloud 雲端核心';
    let defaultSource = '系統核心';
    if (isWebAction) {
      defaultLocation = 'Web 飲食管家';
      defaultSource = 'Web 飲食管家';
    } else if (isLineAction) {
      defaultLocation = 'LINE 智慧助理';
      defaultSource = 'LINE 智慧助理';
    }

    const logItem = {
      time: time,
      userName: displayName,
      userId: userId || displayName,
      rawUserId: (userId || 'unknown').slice(-6),
      type: type,
      input: typeof input === 'object' ? JSON.stringify(input) : String(input || ''),
      aiResult: typeof aiResult === 'object' ? JSON.stringify(aiResult) : String(aiResult || ''),
      output: typeof output === 'object' ? JSON.stringify(output) : String(output || ''),
      ip: (extra && extra.ip) ? String(extra.ip) : '',
      location: (extra && extra.location) ? String(extra.location) : defaultLocation,
      device: (extra && extra.device) ? String(extra.device) : '',
      source: (extra && extra.source) ? String(extra.source) : defaultSource
    };

    Logger.log(`[${logItem.time}] [${logItem.type}] [${logItem.source}] [${displayName}] ${logItem.input} -> ${logItem.output}`);

    // 1. 本地多槽位高速安全暫存 (Multi-Slot 私有加密快取，純後端儲存，100% 絕不對外公開)
    // append-only：只讀寫一個槽位 + 序號，不再全量讀寫 15 個槽。
    try {
      const cacheItem = {
        time: logItem.time,
        userName: logItem.userName,
        userId: logItem.userId,
        type: logItem.type,
        input: logItem.input ? logItem.input.slice(0, 500) : '',
        aiResult: logItem.aiResult ? logItem.aiResult.slice(0, 500) : '',
        output: logItem.output ? logItem.output.slice(0, 500) : '',
        ip: logItem.ip,
        location: logItem.location,
        device: logItem.device,
        source: logItem.source
      };
      appendToLocalCachedLogs(cacheItem, props);
    } catch (e) {
      console.warn("儲存實時日誌快取失敗（已忽略）:", e);
    }

    // 2. Google 試算表存檔 (備援存檔)
    // Track D (2026-12-11，另一線逐行核對確認)：唯讀開啟、永不建立。
    // LOG_SHEET_ID 為空 → 警告後 return（步驟 1 已完成，完全不受影響）；
    // 有 ID 但 openById 失敗 → 只警告跳過，不建立、不覆寫 LOG_SHEET_ID
    //（同時堵住「打不開時重建」的第二個洞）。getOrCreateLogSheet 本身不動
    //（initLogSheet 手動建表流程刻意依賴自動建立）。
    try {
      const logSheetId = props.getProperty('LOG_SHEET_ID');
      if (!logSheetId) {
        console.warn('LOG_SHEET_ID 未設定，跳過 Google Sheet 日誌寫入（Properties 日誌已寫入）。');
        return;
      }
      let ss = null;
      try {
        ss = SpreadsheetApp.openById(logSheetId);
      } catch (openErr) {
        console.warn('無法開啟 LOG_SHEET_ID 指定的日誌試算表，跳過 Sheet 寫入（不建立新表、不覆寫 LOG_SHEET_ID）:', openErr);
        return;
      }
      if (ss) {
        const sheet = ss.getSheets()[0];
        // 🛡️ 防範試算表公式注入攻擊 (CSV / Formula Injection, CWE-1236)
        const sanitizeCell = (v) => (typeof v === 'string' && /^[=\+\-@\t\r]/.test(v)) ? `'${v}` : v;
        sheet.appendRow([
          sanitizeCell(logItem.time),
          sanitizeCell(displayName),
          sanitizeCell(userId),
          sanitizeCell(logItem.type),
          sanitizeCell(logItem.input),
          sanitizeCell(logItem.aiResult),
          sanitizeCell(logItem.output),
          sanitizeCell(logItem.ip),
          sanitizeCell(logItem.location),
          sanitizeCell(logItem.device || '')
        ]);
      }
    } catch (sheetErr) {
      console.warn("寫入 Google Sheet 日誌失敗（已忽略）:", sheetErr);
    }
  } catch (e) {
    try { console.warn('recordSystemLog 失敗（已忽略，不影響主流程）:', e); } catch (e2) {}
  }
}

// ========================================================
// 📊 Multi-Slot 純後端安全快取模組 (私有加密儲存，100% 絕不對外公開)
// ========================================================

const LOG_SLOT_COUNT = 15; // 15 個私有槽位，可容納多達 450 筆日誌，純後端儲存
const LOG_SLOT_PREFIX = 'SYS_LOG_SLOT_';

function deduplicateLogs(logs) {
  const seen = new Set();
  const deduped = [];
  for (const log of (logs || [])) {
    if (!log) continue;
    let timeStr = '';
    if (log.time instanceof Date) {
      try {
        timeStr = Utilities.formatDate(log.time, "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
        log.time = timeStr;
      } catch (e) {
        timeStr = String(log.time || '').trim();
      }
    } else {
      timeStr = String(log.time || '').trim();
    }
    const userStr = String(log.userId || log.userName || '').trim();
    const typeStr = String(log.type || '').trim();
    const inputStr = String(log.input || '').slice(0, 30).trim();
    const key = `${timeStr}_${userStr}_${typeStr}_${inputStr}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(log);
    }
  }
  deduped.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
  return deduped;
}

function getLocalCachedLogs(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const allCached = [];

  // 1. 舊版單一屬性相容
  try {
    const legacyRaw = props.getProperty('SYSTEM_RECENT_LOGS');
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) allCached.push(...parsed);
    }
  } catch (e) {}

  // 2. Multi-Slot 分槽讀取 (純專案內部 PropertiesService 儲存，外人完全無權限存取)
  for (let i = 0; i < LOG_SLOT_COUNT; i++) {
    try {
      const raw = props.getProperty(`${LOG_SLOT_PREFIX}${i}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) allCached.push(...parsed);
      }
    } catch (e) {}
  }

  return deduplicateLogs(allCached);
}

function appendToLocalCachedLogs(logItem, props) {
  // 2026-12-11 Track B：append-only。舊版每次呼叫都做 getLocalCachedLogs
  //（讀 15 個槽 + SYSTEM_RECENT_LOGS、全部 JSON.parse、去重排序最多 450 筆）
  // 再把 15 個槽全部重寫；單次日誌寫入可達數百毫秒到數秒。
  // 新版只用一個遞增序號 SYS_LOG_SEQ 決定槽位：讀該槽（1 次）、附加、
  // 寫回該槽（1 次）、序號 +1；450 筆寫滿後循環覆寫最舊槽位。
  // 首次寫入且序號不存在時，做一次性的全量讀取推算起始序號，避免覆寫舊槽。
  if (!props) props = PropertiesService.getScriptProperties();
  try {
    var seqRaw = props.getProperty('SYS_LOG_SEQ');
    var seq = seqRaw ? (Number(seqRaw) || 0) : 0;
    if (!seqRaw) {
      try {
        var existing = getLocalCachedLogs(props);
        seq = existing.length;
      } catch (e) { seq = 0; }
    }
    var slotIdx = Math.floor(seq / 30) % LOG_SLOT_COUNT;
    var slotKey = LOG_SLOT_PREFIX + slotIdx;
    var slot = [];
    try {
      var raw = props.getProperty(slotKey);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) slot = parsed;
      }
    } catch (e2) { slot = []; }
    slot.push(logItem);
    if (slot.length > 30) slot = slot.slice(slot.length - 30);
    props.setProperty(slotKey, JSON.stringify(slot));
    props.setProperty('SYS_LOG_SEQ', String(seq + 1));
    // SYSTEM_RECENT_LOGS：保留最近 20 筆鏡像供舊讀取路徑使用（1 次小讀寫）
    try {
      var recent = [];
      var rRaw = props.getProperty('SYSTEM_RECENT_LOGS');
      if (rRaw) {
        var rp = JSON.parse(rRaw);
        if (Array.isArray(rp)) recent = rp;
      }
      recent.unshift(logItem);
      props.setProperty('SYSTEM_RECENT_LOGS', JSON.stringify(recent.slice(0, 20)));
    } catch (e3) {}
  } catch (e) {
    console.warn('appendToLocalCachedLogs 失敗（已忽略）:', e);
  }
}

function saveCleanedCachedLogs(cleanedLogs, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const trimmed = deduplicateLogs(cleanedLogs).slice(0, 450);
  const chunkSize = 30;

  for (let i = 0; i < LOG_SLOT_COUNT; i++) {
    const chunk = trimmed.slice(i * chunkSize, (i + 1) * chunkSize);
    if (chunk.length > 0) {
      props.setProperty(`${LOG_SLOT_PREFIX}${i}`, JSON.stringify(chunk));
    } else {
      props.deleteProperty(`${LOG_SLOT_PREFIX}${i}`);
    }
  }

  try {
    props.setProperty('SYSTEM_RECENT_LOGS', JSON.stringify(trimmed.slice(0, 20)));
  } catch (e) {}
}

/**
 * 徹底自 GitHub 刪除系統審計 Gist，確保零個資暴露與 100% 隱私安全
 */
function purgeSystemLogsGist(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  if (props.getProperty('GIST_LOGS_PERM_PURGED') === 'true') {
    return; // 🚀 已銷毀過，免發出外部昂貴網路請求，立省 1~2 秒
  }
  const pat = getCachedProp_(props, 'GITHUB_PAT');
  const targetGists = [
    props.getProperty('SYSTEM_LOGS_GIST_ID'),
    '92c98283f346798d4b458428ccc72d95'
  ].filter(Boolean);

  if (pat && targetGists.length > 0) {
    for (const gid of targetGists) {
      try {
        UrlFetchApp.fetch(`https://api.github.com/gists/${gid}`, {
          method: 'delete',
          headers: { 'Authorization': `Bearer ${pat}` },
          muteHttpExceptions: true
        });
        console.log(`🛡️ [安全防護] 已徹底自 GitHub 永久銷毀系統審計日誌 Gist: ${gid}`);
      } catch (e) {
        console.warn(`刪除 Gist ${gid} 失敗:`, e);
      }
    }
  }
  props.deleteProperty('SYSTEM_LOGS_GIST_ID');
  props.setProperty('GIST_LOGS_PERM_PURGED', 'true');
}

function getOrCreateLogSheet(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  let sheetId = props.getProperty('LOG_SHEET_ID') || (typeof DEFAULT_LOG_SHEET_ID !== 'undefined' && DEFAULT_LOG_SHEET_ID);
  if (sheetId) {
    try {
      const ss = SpreadsheetApp.openById(sheetId);
      return ss;
    } catch (e) {
      console.warn("無法開啟現有 LOG_SHEET_ID，將嘗試重新建立:", e);
    }
  }

  try {
    const ss = SpreadsheetApp.create('📊 Daily Diet 系統運作與對話日誌庫 (永久存檔)');
    sheetId = ss.getId();
    props.setProperty('LOG_SHEET_ID', sheetId);

    const sheet = ss.getSheets()[0];
    sheet.setName('運作與對話紀錄');
    sheet.appendRow(["時間", "用戶名稱", "用戶識別碼", "操作類型", "用戶傳送內容", "AI辨識結果", "回傳內容 / 處理狀態", "IP", "地理位置", "客戶端裝置"]);

    const headerRange = sheet.getRange(1, 1, 1, 10);
    headerRange.setBackground("#000000").setFontColor("#FDE047").setFontWeight("bold").setFontSize(11);
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 140);
    sheet.setColumnWidth(3, 160);
    sheet.setColumnWidth(4, 120);
    sheet.setColumnWidth(5, 280);
    sheet.setColumnWidth(6, 280);
    sheet.setColumnWidth(7, 320);
    sheet.setColumnWidth(8, 140);
    sheet.setColumnWidth(9, 140);
    sheet.setColumnWidth(10, 180);

    return ss;
  } catch (err) {
    console.warn("自動建立 Google Sheet 日誌失敗 (可能是權限未授權):", err);
    return null;
  }
}

function initLogSheet() {
  const props = PropertiesService.getScriptProperties();
  const ss = getOrCreateLogSheet(props);
  if (ss) {
    console.log("✅ 成功建立/取得日誌試算表:", ss.getUrl());
    return ss.getUrl();
  } else {
    console.error("❌ 建立日誌試算表失敗，請手動在 Google Drive 建立試算表後綁定。");
    return null;
  }
}

/**
 * 📸 取得或初始化私有 Web 照片專屬工作表「Web照片庫」
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {GoogleAppsScript.Spreadsheet.Sheet|null}
 */
function getOrCreateWebPhotoSheet(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  // 2026-12-11 Track B / Track D：唯讀開啟、永不建立。LOG_SHEET_ID 為空
  // 或打不開時回 null（saveWebPhoto 會回傳 error 狀態），不再自動新建
  // 試算表寫回 LOG_SHEET_ID；建表只走 initLogSheet 手動流程。
  let ss = null;
  try {
    const _photoLogSheetId = props.getProperty('LOG_SHEET_ID');
    if (_photoLogSheetId) {
      try { ss = SpreadsheetApp.openById(_photoLogSheetId); } catch (openErr) { ss = null; }
    }
  } catch (e) { ss = null; }
  if (!ss) return null;
  let photoSheet = ss.getSheetByName('Web照片庫');
  if (!photoSheet) {
    try {
      photoSheet = ss.insertSheet('Web照片庫');
      photoSheet.appendRow(["照片識別碼", "上傳時間", "用戶識別碼", "用戶名稱", "餐點名稱", "照片資料庫一", "照片資料庫二"]);
      const header = photoSheet.getRange(1, 1, 1, 7);
      header.setBackground("#1E293B").setFontColor("#38BDF8").setFontWeight("bold").setFontSize(11);
      photoSheet.setFrozenRows(1);
      photoSheet.setColumnWidth(1, 200);
      photoSheet.setColumnWidth(2, 160);
      photoSheet.setColumnWidth(3, 160);
      photoSheet.setColumnWidth(4, 140);
      photoSheet.setColumnWidth(5, 180);
      photoSheet.setColumnWidth(6, 200);
      photoSheet.setColumnWidth(7, 200);
    } catch (e) {
      console.warn("建立 Web照片庫 工作表失敗:", e);
      photoSheet = ss.getSheetByName('Web照片庫');
    }
  }
  return photoSheet;
}

/**
 * 📸 儲存 Web 用戶餐點照片至私有「Web照片庫」工作表
 * 具備 45,000 字元分塊存檔機制與自動輪替清除（保留最新 1000 筆）
 * @param {string} photoId
 * @param {string} base64Data
 * @param {object} metadata
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {object} { status: 'ok'|'error', photoId }
 */
function saveWebPhoto(photoId, base64Data, metadata, props) {
  if (!photoId || !base64Data) {
    return { status: 'error', message: '缺少 photoId 或 base64Data' };
  }
  if (!props) props = PropertiesService.getScriptProperties();

  try {
    const photoSheet = getOrCreateWebPhotoSheet(props);
    if (!photoSheet) {
      return { status: 'error', message: '無法取得或建立 Web照片庫 試算表' };
    }

    const timeStr = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
    const userId = String(metadata?.userId || 'web_user').slice(0, 50);
    const userName = String(metadata?.userName || metadata?.caller || 'Web 用戶').slice(0, 50);
    const dishName = String(metadata?.dishName || metadata?.name || '美味餐點').slice(0, 100);

    // 確保 base64 前綴完整
    let cleanBase64 = String(base64Data).trim();
    if (!cleanBase64.startsWith('data:image/')) {
      cleanBase64 = `data:image/jpeg;base64,${cleanBase64}`;
    }

    // 分塊儲存以符合 Google 試算表單一儲存格 50,000 字元上限
    const chunk1 = cleanBase64.slice(0, 45000);
    const chunk2 = cleanBase64.length > 45000 ? cleanBase64.slice(45000, 90000) : '';

    photoSheet.appendRow([
      photoId,
      timeStr,
      userId,
      userName,
      dishName,
      chunk1,
      chunk2
    ]);

    // 🛡️ 自動輪替維護：超過 1000 筆時，批次刪除最舊的 100 筆，永續維持極速讀寫
    const totalRows = photoSheet.getLastRow();
    if (totalRows > 1000) {
      try {
        photoSheet.deleteRows(2, 100);
      } catch (delErr) {
        console.warn("輪替刪除舊照片紀錄失敗:", delErr);
      }
    }

    return { status: 'ok', photoId: photoId };
  } catch (err) {
    console.error("儲存 Web 照片發生異常:", err);
    return { status: 'error', message: err.message || String(err) };
  }
}

/**
 * 📸 自 Google 試算表私有工作表「Web照片庫」讀取並拼接還原 Web 照片
 * 僅限通過 verifyAdminAccess 鑑權之管理員調閱
 * @param {string} photoId
 * @param {boolean} isAdmin
 * @param {GoogleAppsScript.Properties.Properties} [props]
 * @returns {object} { status: 'ok'|'error', dataUrl?, messageId?, code?, message? }
 */
function handleGetWebPhoto(photoId, isAdmin, props) {
  if (!isAdmin) {
    return {
      status: 'error',
      code: 'UNAUTHORIZED',
      message: 'Forbidden: 管理員身分驗證失敗，無權調閱照片'
    };
  }

  const cleanId = String(photoId || '').trim();
  if (!cleanId) {
    return {
      status: 'error',
      code: 'INVALID_ID',
      message: '無效或未提供照片識別碼 (photoId)'
    };
  }

  if (!props) props = PropertiesService.getScriptProperties();

  try {
    const photoSheet = getOrCreateWebPhotoSheet(props);
    if (!photoSheet) {
      return {
        status: 'error',
        code: 'SHEET_UNAVAILABLE',
        message: '照片資料表暫不可用'
      };
    }

    const lastRow = photoSheet.getLastRow();
    if (lastRow <= 1) {
      return {
        status: 'error',
        code: 'EXPIRED',
        message: '照片庫中目前尚無紀錄或已過期'
      };
    }

    // 倒序搜尋 (由新到舊，極速命中最近的照片)
    const idRange = photoSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    let foundRow = -1;
    for (let i = idRange.length - 1; i >= 0; i--) {
      if (idRange[i][0] === cleanId) {
        foundRow = i + 2;
        break;
      }
    }

    if (foundRow === -1) {
      return {
        status: 'error',
        code: 'EXPIRED',
        message: '未找到該 Web 照片或照片已過期清理'
      };
    }

    const chunks = photoSheet.getRange(foundRow, 6, 1, 2).getValues()[0] || [];
    const chunk1 = String(chunks[0] || '');
    const chunk2 = String(chunks[1] || '');
    const fullDataUrl = chunk1 + chunk2;

    if (!fullDataUrl || !fullDataUrl.startsWith('data:image/')) {
      return {
        status: 'error',
        code: 'INVALID_DATA',
        message: '照片資料不完整或已損壞'
      };
    }

    return {
      status: 'ok',
      dataUrl: fullDataUrl,
      messageId: cleanId
    };
  } catch (err) {
    console.error("調閱 Web 照片發生異常:", err);
    return {
      status: 'error',
      code: 'FETCH_FAILED',
      message: '調閱照片時發生錯誤：' + (err.message || String(err))
    };
  }
}

/**
 * 取得完整運作日誌：純伺服器內部 Multi-Slot 快取 + Google 試算表 (完全私有，絕無外部 Gist 洩漏)
 * @param {number} limit 最大回傳筆數 (預設 500)
 * @param {number} days 回溯天數 (預設 30 天)
 */
function getRecentLogsData(limit, days) {
  const targetLimit = limit ? Number(limit) : 500;
  const targetDays = (typeof days !== 'undefined' && days !== null) ? Number(days) : 30;
  const props = PropertiesService.getScriptProperties();
  const pat = getCachedProp_(props, 'GITHUB_PAT');

  // 🛡️ 強制確保銷毀任何公開 Gist 日誌庫
  purgeSystemLogsGist(props);

  let allLogs = [];

  // 1. 從純私有多槽位安全快取載入 (存於 Google 伺服器內部，外人絕無權限存取)
  const localLogs = getLocalCachedLogs(props);
  if (localLogs.length > 0) {
    allLogs = deduplicateLogs(localLogs);
  }

  // 2. 備援：若有 Google Sheet 紀錄，雙向合併
  // 2026-12-11 Track B / Track D：讀取路徑唯讀開啟、永不建立。
  // LOG_SHEET_ID 為空或打不開時直接跳過 Sheet 合併，不再自動建表。
  try {
    let ss = null;
    try {
      const _readLogSheetId = props.getProperty('LOG_SHEET_ID');
      if (_readLogSheetId) {
        try { ss = SpreadsheetApp.openById(_readLogSheetId); } catch (openErr) { ss = null; }
      }
    } catch (e) { ss = null; }
    if (ss) {
      const sheet = ss.getSheets()[0];
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        // 🚀 智能動態拉取：依據天數與筆數智能調整拉取範圍，日常監控（<=7 天）只需讀取 400~800 列，極速秒回！
        let fetchLimit = targetLimit * 2;
        if (targetDays <= 1) {
          fetchLimit = Math.min(targetLimit, 300);
        } else if (targetDays <= 7) {
          fetchLimit = Math.min(Math.max(targetLimit * 1.5, 400), 800);
        } else if (targetDays <= 30) {
          fetchLimit = Math.min(Math.max(targetLimit * 2, 600), 1500);
        } else {
          fetchLimit = Math.min(Math.max(targetLimit * 3, 1000), 3000);
        }
        const maxFetch = Math.min(lastRow - 1, Math.max(fetchLimit, 100));
        const startRow = lastRow - maxFetch + 1;
        const lastCol = sheet.getLastColumn();
        const fetchCols = Math.min(Math.max(lastCol, 9), 10);
        const rawValues = sheet.getRange(startRow, 1, maxFetch, fetchCols).getValues();
        const sheetLogs = [];
        for (let i = rawValues.length - 1; i >= 0; i--) {
          const row = rawValues[i];
          let timeStr = '';
          if (row[0] instanceof Date) {
            try {
              timeStr = Utilities.formatDate(row[0], "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
            } catch (e) {
              timeStr = String(row[0] || '').trim();
            }
          } else {
            timeStr = String(row[0] || '').trim();
          }
          if (!timeStr) continue;
          sheetLogs.push({
            time: timeStr,
            userName: String(row[1] || '用戶'),
            userId: String(row[2] || ''),
            type: String(row[3] || '系統操作'),
            input: String(row[4] || ''),
            aiResult: String(row[5] || ''),
            output: String(row[6] || ''),
            ip: String(row[7] || ''),
            location: String(row[8] || ''),
            device: String(row[9] || '')
          });
        }
        allLogs = deduplicateLogs(allLogs.concat(sheetLogs));
      }
    }
  } catch (sheetErr) {}



  // 3.5 排除指定異常用戶名日誌（食物名稱、line_api、純數字等）
  const isInvalidUser = function(s) {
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

  const isGistStr = function(s) {
    if (!s) return false;
    const str = String(s).trim();
    return /^[0-9a-fA-F]{20,40}$/.test(str) || /^gist[-_]/i.test(str);
  };

  allLogs = allLogs.filter(function(l) {
    const uName = String(l.userName || l[1] || '').trim();
    const uId = String(l.userId || l[2] || '').trim();
    return !isInvalidUser(uName) && !isInvalidUser(uId);
  }).map(function(l) {
    let name = String(l.userName || l[1] || '').trim();
    if (isGistStr(name)) {
      if (name.toLowerCase() === '9a48b4604260e1a58a6d976f38c544b5') {
        name = 'Winnie Lin';
      } else {
        name = 'Web 用戶';
      }
      if (Array.isArray(l)) {
        l[1] = name;
      } else {
        l.userName = name;
      }
    }
    return l;
  });

  // 3.8 智能日誌歸戶：同 IP 或同一 15 分鐘時窗內的 Web 操作統一歸戶為 Winnie Lin
  try {
    const winnieTimes = [];
    allLogs.forEach(function(l) {
      const u = String(l.userName || l[1] || '').trim().toLowerCase();
      const id = String(l.userId || l[2] || '').trim().toLowerCase();
      if (u === 'winnie lin' || u === 'winnie' || id.indexOf('u1f5434') !== -1 || id.indexOf('497c66') !== -1) {
        const timeStr = String(l.time || l[0] || '').trim();
        const t = new Date(timeStr).getTime();
        if (!isNaN(t)) winnieTimes.push(t);
      }
    });

    if (winnieTimes.length > 0) {
      allLogs.forEach(function(l) {
        const u = String(l.userName || l[1] || '').trim();
        if (u === 'Web 用戶' || u === 'default_user') {
          const timeStr = String(l.time || l[0] || '').trim();
          const t = new Date(timeStr).getTime();
          if (!isNaN(t)) {
            const isNear = winnieTimes.some(function(wt) { return Math.abs(wt - t) <= 15 * 60 * 1000; });
            const typeStr = String(l.type || l[3] || '');
            if (isNear && (typeStr.indexOf('Web') !== -1 || typeStr.indexOf('常用') !== -1)) {
              if (Array.isArray(l)) {
                l[1] = 'Winnie Lin';
              } else {
                l.userName = 'Winnie Lin';
              }
            }
          }
        }
      });
    }
  } catch (e) {}

  // 4. 依照 targetDays 過濾 (預設 30 天)
  const now = Date.now();
  const cutoff = targetDays > 0 ? now - (targetDays * 24 * 60 * 60 * 1000) : 0;
  if (cutoff > 0) {
    allLogs = allLogs.filter(function(l) {
      if (!l.time) return true;
      const t = new Date(l.time).getTime();
      return isNaN(t) || t >= cutoff;
    });
  }

  return targetLimit > 0 ? allLogs.slice(0, targetLimit) : allLogs;
}

// ========================================================
// 🧠 AI 模型動態權重調度與 RPD 配額熔斷機制 (Dynamic Model Re-weighting & Circuit Breaker)
// ========================================================

/**
 * 判定模型錯誤是否屬於速率限制或每日配額耗盡 (429 / RESOURCE_EXHAUSTED / RPD limit)
 */
function isRateLimitOrQuotaError(statusCode, errSnippet, errObj) {
  if (statusCode === 429) return true;
  if (errObj && (errObj.error?.status === 'RESOURCE_EXHAUSTED' || errObj.error?.code === 429)) return true;
  const text = String(errSnippet || '').toLowerCase();
  return text.includes('resource_exhausted') || 
         text.includes('quota exceeded') || 
         text.includes('rate limit') || 
         text.includes('requests per day') ||
         text.includes('requestsperday') ||
         text.includes('too many requests');
}

/**
 * 讀取今日已被熔斷（標記耗盡）的模型名單
 * 天然依賴當日日期 key (AI_EXHAUSTED_YYYY-MM-DD)，跨午夜 00:00 自動無縫重置清空
 */
function getTodayExhaustedModels(props) {
  try {
    const today = getTodayDateString();
    const cache = CacheService.getScriptCache();
    const cacheKey = 'AI_EXHAUSTED_' + today;
    
    // 1. 優先從記憶體快取極速讀取
    const cached = cache.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (ce) {}
    }
    
    // 2. 從 ScriptProperties 持久層讀取
    const p = props || PropertiesService.getScriptProperties();
    const raw = p.getProperty(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      try {
        cache.put(cacheKey, raw, 21600); // 緩存 6 小時
      } catch (ce) {}
      return parsed;
    }
    return {};
  } catch (e) {
    console.warn('讀取今日耗盡模型失敗:', e);
    return {};
  }
}

/**
 * 將指定模型標記為今日熔斷（耗盡），動態降權至備援序列末端
 */
function markModelExhausted(model, reason, props, userId) {
  if (!model) return;
  try {
    const today = getTodayDateString();
    const p = props || PropertiesService.getScriptProperties();
    const cache = CacheService.getScriptCache();
    const cacheKey = 'AI_EXHAUSTED_' + today;

    let exhaustedMap = getTodayExhaustedModels(p);
    if (!exhaustedMap) exhaustedMap = {};

    // 今日已標記過則略過，避免重複寫入
    if (exhaustedMap[model]) return;

    const timestamp = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
    exhaustedMap[model] = {
      exhaustedAt: timestamp,
      reason: String(reason || 'HTTP 429 Quota Exceeded').slice(0, 200),
      status: 'EXHAUSTED_TODAY'
    };

    const serialized = JSON.stringify(exhaustedMap);
    p.setProperty(cacheKey, serialized);
    try {
      cache.put(cacheKey, serialized, 21600);
    } catch (ce) {}

    // 同步更新當日配額 stats 的 exhaustedModels 欄位，供後台直接讀取
    try {
      const quotaKey = 'AI_QUOTA_' + today;
      const rawQuota = p.getProperty(quotaKey);
      let quotaStats = rawQuota ? JSON.parse(rawQuota) : { count: 0, success: 0, fail: 0, models: {}, recentErrors: [] };
      quotaStats.exhaustedModels = exhaustedMap;
      p.setProperty(quotaKey, JSON.stringify(quotaStats));
    } catch (qe) {}

    // 系統日誌記錄動態調度事件
    if (typeof recordSystemLog === 'function') {
      recordSystemLog(
        '模型配額動態調度',
        userId || 'SYSTEM',
        `[${model}] 觸發配額上限 (429/RPD)，已自動降權至備用序列末端`,
        `觸發原因: ${String(reason || '配額超量').slice(0, 150)}`,
        `今日後續請求將優先使用其餘健康模型，換日 (00:00) 自動回歸初始優先級`
      );
    }
  } catch (e) {
    console.warn('標記模型耗盡失敗:', e);
  }
}

/**
 * 動態計算模型呼叫優先順序 (Dynamic Model Priority Re-weighting)
 * 將健康模型置於最前線優先調用，今日已達 429/RPD 額滿之模型自動移至最末位作為備援
 */
function getDynamicModelOrder(baseModels, props) {
  if (!Array.isArray(baseModels) || baseModels.length === 0) {
    return baseModels || [];
  }
  try {
    const exhaustedMap = getTodayExhaustedModels(props);
    const exhaustedKeys = Object.keys(exhaustedMap || {});
    if (exhaustedKeys.length === 0) {
      return baseModels.slice(); // 今日無模型熔斷，保持初始最佳配置
    }

    const healthy = [];
    const exhausted = [];

    baseModels.forEach(function(m) {
      if (exhaustedMap[m]) {
        exhausted.push(m);
      } else {
        healthy.push(m);
      }
    });

    // 健康模型優先呼叫；額滿模型置於末端作為極限保底
    return healthy.concat(exhausted);
  } catch (e) {
    return baseModels.slice();
  }
}

/**
 * 統一處理 AI 模型調用失敗：若觸發 429/RPD 額滿自動熔斷降權，並記錄嘗試次數
 */
function handleAiModelFailure(model, statusCode, errSnippet, errObj, props, userId) {
  try {
    if (typeof isRateLimitOrQuotaError === 'function' && isRateLimitOrQuotaError(statusCode, errSnippet, errObj)) {
      if (typeof markModelExhausted === 'function') {
        markModelExhausted(model, `HTTP ${statusCode || 'ERR'}: ${String(errSnippet || '').slice(0, 120)}`, props, userId);
      }
    }
    if (typeof recordAiUsageAttempt === 'function') {
      recordAiUsageAttempt(model, false, props);
    }
  } catch (e) {
    console.warn('handleAiModelFailure 處理異常:', e);
  }
}

/**
 * 自動清理過期的 AI 每日用量紀錄。
 * AI_QUOTA_YYYY-MM-DD 每天會新增一筆，程式只讀取今天那筆，
 * 舊的留著只會讓 Script Properties 超過 50 筆、設定頁變成唯讀。
 * 保留今天在內的最近 7 天，其餘一律刪除。只刪 AI_QUOTA_ 開頭、
 * 日期格式正確且早於保留起日的 key，其他屬性一律不動。
 * 失敗時只記 log，絕不影響本次用量記錄。
 */
function purgeOldAiQuotaProperties(props) {
  try {
    const p = props || PropertiesService.getScriptProperties();
    const today = getTodayDateString();
    const parts = today.split('-');
    const todayMs = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const keepFromMs = todayMs - 6 * 24 * 60 * 60 * 1000;
    const keepFrom = Utilities.formatDate(new Date(keepFromMs), 'UTC', 'yyyy-MM-dd');
    const allProps = p.getProperties();
    Object.keys(allProps).forEach(function (key) {
      const m = /^AI_QUOTA_(\d{4}-\d{2}-\d{2})$/.exec(key);
      if (m && m[1] < keepFrom) p.deleteProperty(key);
    });
  } catch (e) {
    console.warn('清理過期 AI_QUOTA 失敗:', e);
  }
}


// AI 用量共用讀寫（單次讀 → 記憶體內更新 → 單次寫）
function readRpmWindow_(cache, props) {
  var windowKey = 'RPM_TIMESTAMPS_WINDOW';
  var timestamps = [];
  var fromCache = false;
  try {
    var rawWindow = cache.get(windowKey);
    if (rawWindow) {
      timestamps = JSON.parse(rawWindow);
      fromCache = true;
    } else {
      var rawProp = props.getProperty('RPM_BACKUP_WINDOW');
      if (rawProp) timestamps = JSON.parse(rawProp);
    }
  } catch (e) {}
  var now = Date.now();
  var cutoff = now - 60000;
  timestamps = (Array.isArray(timestamps) ? timestamps : []).filter(function(t) { return t > cutoff; });
  return { timestamps: timestamps, fromCache: fromCache, now: now };
}
function writeRpmWindow_(cache, props, timestamps, fromCache) {
  try { cache.put('RPM_TIMESTAMPS_WINDOW', JSON.stringify(timestamps), 180); } catch (e) {}
  // RPM_BACKUP_WINDOW 只在 Cache miss 時寫（舊版每次嘗試都寫 Properties）
  if (!fromCache) {
    try { props.setProperty('RPM_BACKUP_WINDOW', JSON.stringify(timestamps.slice(-30))); } catch (e2) {}
  }
}
function readQuotaStats_(props, today) {
  var key = 'AI_QUOTA_' + today;
  var raw = null;
  try { raw = props.getProperty(key); } catch (e) {}
  var stats = null;
  try { stats = raw ? JSON.parse(raw) : null; } catch (e2) { stats = null; }
  if (!stats || typeof stats !== 'object') stats = { count: 0, success: 0, fail: 0, models: {}, recentErrors: [] };
  if (!stats.models) stats.models = {};
  if (!Array.isArray(stats.recentErrors)) stats.recentErrors = [];
  return { stats: stats, key: key };
}
function maybePurgeOldAiQuota_(props, today) {
  // 舊版每次記用量都做一次 getProperties() 全掃描；新版每天只做一次
  //（Cache 防抖旗標，與 cleanExpiredDailyDietLogs 同款做法）
  try {
    var cache = CacheService.getScriptCache();
    var flag = 'AI_QUOTA_PURGE_' + today;
    if (cache.get(flag)) return;
    purgeOldAiQuotaProperties(props);
    try { cache.put(flag, 'done', 21600); } catch (e) {}
  } catch (e) {}
}

function recordAiUsageAttempt(model, isSuccess, props) {
  // 2026-12-11 Track B：單次讀 → 記憶體內更新 → 單次寫；purge 每天只做一次。
  // 計數語意改變：AI_QUOTA_.count / success / fail 只計「使用者請求」
  //（一次請求就算串 6 個模型也只算 1 次，見 recordAiUsageSuccess /
  // recordAiUsageConsolidatedFailure）；模型嘗試次數改計在 stats.attempts
  // 與 stats.models[m].count。RPM 視窗仍按實際 API 呼叫次數計，
  // 因為它量的是真實呼叫速率。isSuccess=true 的舊呼叫仍照舊計一次請求。
  try {
    const p = props || PropertiesService.getScriptProperties();
    const cache = CacheService.getScriptCache();
    const m = String(model || 'gemini-2.5-flash-lite');

    // 1. 滾動 60 秒 RPM 視窗統計（按實際 API 呼叫）
    const rpm = readRpmWindow_(cache, p);
    rpm.timestamps.push(rpm.now);
    writeRpmWindow_(cache, p, rpm.timestamps, rpm.fromCache);

    // 2. 當日配額統計（單次讀寫）
    const today = getTodayDateString();
    const q = readQuotaStats_(p, today);
    const stats = q.stats;
    stats.attempts = (stats.attempts || 0) + 1;
    if (!stats.models[m]) stats.models[m] = { count: 0, success: 0, fail: 0 };
    stats.models[m].count = (stats.models[m].count || 0) + 1;

    if (isSuccess) {
      stats.count = (stats.count || 0) + 1;
      stats.success = (stats.success || 0) + 1;
      stats.models[m].success = (stats.models[m].success || 0) + 1;
      stats.lastSuccessfulModel = m;
    } else {
      stats.models[m].fail = (stats.models[m].fail || 0) + 1;
    }

    stats.lastUpdated = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
    p.setProperty(q.key, JSON.stringify(stats));
    maybePurgeOldAiQuota_(p, today);
  } catch (e) {
    console.warn('記錄單次 AI 嘗試失敗:', e);
  }
}

function recordAiUsageSuccess(model, props, meta) {
  // 2026-12-11 Track B：舊版先調 recordAiUsageAttempt（已寫一次 AI_QUOTA_），
  // 再重讀重寫同一 key 只為補 lastSuccessfulModel/currentModel。
  // 新版一次讀寫完成：一次使用者請求 = count +1、success +1、attempts +1。
  try {
    const p = props || PropertiesService.getScriptProperties();
    const cache = CacheService.getScriptCache();
    const m = String(model || 'gemini-2.5-flash-lite');

    const rpm = readRpmWindow_(cache, p);
    rpm.timestamps.push(rpm.now);
    writeRpmWindow_(cache, p, rpm.timestamps, rpm.fromCache);

    const today = getTodayDateString();
    const q = readQuotaStats_(p, today);
    const stats = q.stats;
    stats.attempts = (stats.attempts || 0) + 1;
    stats.count = (stats.count || 0) + 1;
    stats.success = (stats.success || 0) + 1;
    if (!stats.models[m]) stats.models[m] = { count: 0, success: 0, fail: 0 };
    stats.models[m].count = (stats.models[m].count || 0) + 1;
    stats.models[m].success = (stats.models[m].success || 0) + 1;
    stats.lastSuccessfulModel = m;
    stats.currentModel = m;
    stats.lastUpdated = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
    p.setProperty(q.key, JSON.stringify(stats));
    maybePurgeOldAiQuota_(p, today);
  } catch (e) {
    console.warn('記錄 AI 成功模型失敗:', e);
  }
}

function recordAiUsageConsolidatedFailure(models, props, consolidatedError, callerInfo) {
  // 2026-12-11 Track B：單次讀寫。一次全模型失敗的使用者請求 =
  // count +1、fail +1（各模型嘗試已由 recordAiUsageAttempt 計在 attempts）。
  try {
    const p = props || PropertiesService.getScriptProperties();
    const today = getTodayDateString();
    const q = readQuotaStats_(p, today);
    const stats = q.stats;
    stats.count = (stats.count || 0) + 1;
    stats.fail = (stats.fail || 0) + 1;

    let callerName = '';
    let callerId = '';
    let callerOp = 'AI 模型運算';
    if (callerInfo) {
      if (typeof callerInfo === 'string') {
        callerId = callerInfo;
        callerName = p.getProperty(`USER_NAME_${callerInfo}`) || (!callerInfo.startsWith('U') && !['web_user', 'default_user'].includes(callerInfo) ? callerInfo : `用戶 (${callerInfo.slice(-4)})`);
      } else if (typeof callerInfo === 'object') {
        callerId = callerInfo.userId || '';
        const isWeb = (callerInfo.operation && callerInfo.operation.includes('Web')) || (callerId && callerId.startsWith('web_'));
        const defaultFallback = isWeb ? 'Web 用戶' : 'LINE 用戶';
        callerName = callerInfo.userName || callerInfo.caller || (callerId ? p.getProperty(`USER_NAME_${callerId}`) : '') || (!callerId.startsWith('U') && callerId && !['web_user', 'default_user', 'API-Gateway'].includes(callerId) ? callerId : '') || defaultFallback;
        callerOp = callerInfo.operation || callerOp;
      }
    }

    const modelName = Array.isArray(models) ? `${models.length} 個模型依序切換` : String(models || 'Gemini');
    stats.recentErrors.unshift({
      time: Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss"),
      model: modelName,
      error: String(consolidatedError || '所有備用模型嘗試皆失敗').slice(0, 300),
      caller: callerName || '系統服務',
      userId: callerId || 'API-Gateway',
      operation: callerOp
    });
    if (stats.recentErrors.length > 20) stats.recentErrors = stats.recentErrors.slice(0, 20);

    stats.lastUpdated = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");
    p.setProperty(q.key, JSON.stringify(stats));
  } catch (e) {
    console.warn('記錄收斂錯誤失敗:', e);
  }
}

function recordAiUsage(model, isSuccess, props, errorMsg, callerInfo) {
  try {
    if (!isSuccess) {
      recordAiUsageAttempt(model, false, props);
      if (errorMsg) {
        recordAiUsageConsolidatedFailure([model], props, errorMsg, callerInfo);
      }
    } else {
      recordAiUsageSuccess(model, props, callerInfo);
    }
  } catch (e) {
    console.warn('記錄 AI 用量失敗:', e);
  }
}

function getAiQuotaStats(props) {
  try {
    const p = props || PropertiesService.getScriptProperties();
    const cache = CacheService.getScriptCache();
    const now = Date.now();
    const cutoff = now - 60000;

    const rpm = readRpmWindow_(cache, p);
    const timestamps = rpm.timestamps;

    const currentRpm = timestamps.length;
    const rpmLimit = 15;
    const rpmPercent = Math.min(100, Math.round((currentRpm / rpmLimit) * 100));

    const today = getTodayDateString();
    const key = 'AI_QUOTA_' + today;
    const raw = p.getProperty(key);
    let stats = raw ? JSON.parse(raw) : { count: 0, success: 0, fail: 0, models: {}, recentErrors: [] };

    const used = stats.count || 0;
    const attempts = stats.attempts || 0;
    const successCount = stats.success || 0;
    const failCount = stats.fail || 0;
    const limit = 1500;
    const remaining = Math.max(0, limit - used);
    const totalCalls = successCount + failCount;
    const successRate = totalCalls > 0 ? Math.round((successCount / totalCalls) * 100) : (failCount === 0 ? 100 : 0);

    const exhaustedModels = getTodayExhaustedModels(p);
    const exhaustedList = Object.keys(exhaustedModels || {});

    return {
      today: today,
      currentRpm: currentRpm,
      rpm: currentRpm,
      rpmLimit: rpmLimit,
      maxRpm: rpmLimit,
      rpmPercent: rpmPercent,
      limit: limit,
      max: limit,
      used: used,
      attempts: attempts,
      successCount: successCount,
      failCount: failCount,
      totalCalls: totalCalls,
      remaining: remaining,
      successRate: successRate,
      models: stats.models || {},
      exhaustedModels: exhaustedModels || {},
      exhaustedList: exhaustedList,
      recentErrors: stats.recentErrors || [],
      lastUpdated: stats.lastUpdated || Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss"),
      currentModel: stats.currentModel || (PRIMARY_GEMINI_MODELS && PRIMARY_GEMINI_MODELS[0]) || 'gemini-3.5-flash-lite',
      lastSuccessfulModel: stats.lastSuccessfulModel || stats.currentModel || (PRIMARY_GEMINI_MODELS && PRIMARY_GEMINI_MODELS[0]) || 'gemini-3.5-flash-lite'
    };
  } catch (e) {
    return {
      today: getTodayDateString(),
      currentRpm: 0,
      rpm: 0,
      rpmLimit: 15,
      maxRpm: 15,
      rpmPercent: 0,
      limit: 1500,
      max: 1500,
      used: 0,
      attempts: 0,
      successCount: 0,
      failCount: 0,
      totalCalls: 0,
      remaining: 1500,
      successRate: 100,
      models: {},
      exhaustedModels: {},
      exhaustedList: [],
      recentErrors: [],
      lastUpdated: Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss"),
      currentModel: 'gemini-3.5-flash-lite',
      lastSuccessfulModel: 'gemini-3.5-flash-lite'
    };
  }
}

// ========================================================
// 🎖️ 創始支持者 (Founder Supporters) 資料持久化管理模組
// ========================================================

/**
 * 取得所有已登記的創始支持者字典
 * @param {Properties} props 
 * @returns {Object} { [supporterKey]: { id, name, email, note, badge, tier, addedAt } }
 */
function getFounderSupportersData(props) {
  if (!props) props = PropertiesService.getScriptProperties();
  try {
    const raw = props.getProperty('FOUNDER_SUPPORTERS_MAP');
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse FOUNDER_SUPPORTERS_MAP:', e);
    return {};
  }
}

/**
 * 🎋 創始支持者吉利稀有號碼池 (方案 C: 避免流水號暴露人數，賦予尊榮吉祥寓意)
 */
const LUCKY_FOUNDER_NUMBERS = [
  'NO. 168',  // 一路發
  'NO. 888',  // 發發發
  'NO. 088',  // 雙發吉祥
  'NO. 520',  // 我愛你
  'NO. 666',  // 六六大順
  'NO. 188',  // 要發發
  'NO. 288',  // 易發發
  'NO. 369',  // 步步高升
  'NO. 777',  // 幸運大滿貫
  'NO. 999',  // 長長久久
  'NO. 368',  // 生財發
  'NO. 588',  // 我發發
  'NO. 668',  // 路路發
  'NO. 688',  // 順發發
  'NO. 889',  // 發發久
  'NO. 988',  // 久發發
  'NO. 108',  // 圓滿吉數
  'NO. 128',  // 要順發
  'NO. 218',  // 容易發
  'NO. 328',  // 生生發
  'NO. 518',  // 我要發
  'NO. 818',  // 發了發
  'NO. 868',  // 發又順
  'NO. 918',  // 就要發
  'NO. 968',  // 久久順發
  'NO. 1314', // 一生一世
  'NO. 1688', // 一路發發
  'NO. 8888'  // 四季大發
];

/**
 * 儲存或更新創始支持者資料
 * @param {Properties} props 
 * @param {Object} data { id, name, email, note, isFounder: boolean }
 * @param {string} operatorName 
 * @returns {Object} { success: boolean, isFounder: boolean, count: number, supporters: Object }
 */
function saveFounderSupporterData(props, data, operatorName) {
  if (!props) props = PropertiesService.getScriptProperties();
  if (!data) return { success: false, message: '無資料' };

  const rawKey = String(data.id || data.email || data.userId || data.name || '').trim();
  if (!rawKey) return { success: false, message: '用戶識別碼不可為空' };

  const key = rawKey;
  const currentMap = getFounderSupportersData(props);

  const isFounder = data.isFounder !== false; // 預設為 true

  if (!isFounder) {
    // 移除創始支持者
    delete currentMap[key];
    if (data.email) delete currentMap[String(data.email).trim()];
    if (data.userId) delete currentMap[String(data.userId).trim()];
    if (data.name) delete currentMap[String(data.name).trim()];
  } else {
    const existing = currentMap[key] || {};
    const timeNow = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd HH:mm:ss");

    // 方案 C：吉利稀有號碼池指派機制 (如 NO. 168, NO. 888 等，不暴露人數且兼具尊榮感)
    const validFounders = Object.values(currentMap).filter(item => !item._refKey);
    const existingSeq = existing.number || '';

    let resolvedNumber = '';
    if (data.number !== undefined && String(data.number).trim() !== '') {
      // 1. 管理員手動輸入：100% 完全採用
      resolvedNumber = String(data.number).trim();
    } else if (existingSeq) {
      // 2. 既有支持者未修改：保留原序號
      resolvedNumber = existingSeq;
    } else {
      // 3. 全新支持者留空：從吉利稀有號碼池中自動分發 (排除已被使用的號碼)
      const usedNumbers = new Set(
        Object.values(currentMap)
          .filter(item => !item._refKey && item.number)
          .map(item => String(item.number).trim().toUpperCase())
      );

      const availablePool = (typeof LUCKY_FOUNDER_NUMBERS !== 'undefined' ? LUCKY_FOUNDER_NUMBERS : [
        'NO. 168', 'NO. 888', 'NO. 088', 'NO. 520', 'NO. 666', 'NO. 288', 'NO. 369', 'NO. 777', 'NO. 999'
      ]).filter(num => !usedNumbers.has(num.toUpperCase()));

      if (availablePool.length > 0) {
        // 依用戶 key 散列取模，確保分發均勻且穩定
        let hash = 0;
        const seedStr = key + '_' + (validFounders.length + 1);
        for (let i = 0; i < seedStr.length; i++) {
          hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
          hash |= 0;
        }
        const pickIdx = Math.abs(hash) % availablePool.length;
        resolvedNumber = availablePool[pickIdx];
      } else {
        // 若吉利號碼池已分發完畢，動態產生 8000~9999 吉利大號
        const fallbackNum = 8800 + ((validFounders.length * 18) % 1180);
        resolvedNumber = `NO. ${fallbackNum}`;
      }
    }

    // 分離內部對帳備註與公開寄語
    const rawNote = String(data.note || existing.note || '').trim();
    const internalNote = String(data.internalNote !== undefined ? data.internalNote : (existing.internalNote || rawNote)).trim();
    const greeting = String(data.greeting !== undefined ? data.greeting : (existing.greeting || '')).trim();

    const item = {
      id: String(data.id || data.userId || existing.id || key).trim(),
      name: String(data.name || data.userName || existing.name || '').trim(),
      email: String(data.email || existing.email || '').trim(),
      internalNote: internalNote,
      greeting: greeting,
      note: internalNote, // 向下相容
      number: resolvedNumber,
      tier: 'FOUNDER',
      badge: '🎖️ 創始支持者',
      addedAt: existing.addedAt || timeNow,
      updatedAt: timeNow
    };
    currentMap[key] = item;
    // 如果有 email 或 userId，一併記錄映射以利雙向搜尋
    if (item.email && item.email !== key) {
      currentMap[item.email] = { ...item, _refKey: key };
    }
    if (item.userId && item.userId !== key) {
      currentMap[item.userId] = { ...item, _refKey: key };
    }
    if (item.name && item.name !== key) {
      currentMap[item.name] = { ...item, _refKey: key };
    }
  }

  props.setProperty('FOUNDER_SUPPORTERS_MAP', JSON.stringify(currentMap));

  if (typeof recordSystemLog === 'function') {
    const op = isFounder ? '標記創始支持者' : '取消創始支持者';
    const desc = `${isFounder ? '新增標記' : '移除標記'}：${data.name || ''} (${key}) | 內部備註: ${data.internalNote || data.note || ''} | 寄語: ${data.greeting || ''}`;
    recordSystemLog(op, 'Maintainer', key, '', desc, operatorName || '管理員');
  }

  return {
    success: true,
    isFounder: isFounder,
    count: Object.keys(currentMap).filter(k => !currentMap[k]._refKey).length,
    supporters: currentMap
  };
}

/**
 * 檢查指定用戶是否為創始支持者
 * @param {string} userId 
 * @param {string} userName 
 * @param {string} email 
 * @param {Properties} props 
 * @returns {Object|null} 創始支持者資料物件，或 null
 */
function checkUserIsFounderSupporter(userId, userName, email, props) {
  if (!props) props = PropertiesService.getScriptProperties();
  const map = getFounderSupportersData(props);
  if (!map || Object.keys(map).length === 0) return null;

  const candidates = [userId, userName, email].filter(Boolean).map(s => String(s).trim());
  for (const c of candidates) {
    if (!c) continue;
    if (map[c]) {
      const match = map[c];
      return match._refKey && map[match._refKey] ? map[match._refKey] : match;
    }
    const cLower = c.toLowerCase();
    for (const k in map) {
      if (k.toLowerCase() === cLower) {
        const match = map[k];
        return match._refKey && map[match._refKey] ? map[match._refKey] : match;
      }
    }
  }
  return null;
}
