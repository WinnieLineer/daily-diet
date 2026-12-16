/**
 * test-ux-flows.js — UX 流程單元/回歸（2026-12-15 Winnie：UIUX 檢查加 unit tests，
 * 最大程度避免改 A 壞 B）。全 GAS 載入 vm、傳送與資料層 stub，
 * 真實跑 handlePlatformTextCommand 指令流程，斷言：
 * 1. 每個指令都有回覆（不靜默、不例外）
 * 2. 所有按鈕/list id 合法、唯一、在 Meta 上限內（按鈕標題<=20、id<=256；
 *    list 列標題<=24、說明<=72、列數<=10、section<=24）
 * 3. 每種回覆結尾都有全新快速選單（今日/喝水250/500/管理紀錄/功能選單）
 * 4. 喝水可反覆點（連點兩次都記錄、每次回覆都重發快速選單）
 * 5. 管理中心動作、刪除免確認+復原、再記一次、最近餐點
 * 6. 改熱量蛋白質預填解析（含邊界與誤判防護）
 * 7. 卡片幾何含三行評論（細節在 test-card-regression.js，此處驗 spec 層）
 * 純 node：node scripts/test-ux-flows.js（已接 npm test）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAS = path.join(ROOT, 'gas');

// ---------- GAS 環境 stub ----------
const propsMap = new Map();
const props = {
  getProperty: k => (propsMap.has(k) ? propsMap.get(k) : null),
  setProperty: (k, v) => propsMap.set(k, String(v)),
  deleteProperty: k => propsMap.delete(k),
  getProperties: () => Object.fromEntries(propsMap),
};
const cacheMap = new Map();
const ctx = {
  console,
  PropertiesService: { getScriptProperties: () => props },
  CacheService: { getScriptCache: () => ({
    get: k => (cacheMap.has(k) ? cacheMap.get(k) : null),
    put: (k, v) => cacheMap.set(k, v),
    remove: k => cacheMap.delete(k),
  }) },
  Utilities: {
    formatDate: () => '2026-12-15', sleep() {}, base64Decode: () => [],
    newBlob: () => ({ getBytes: () => [] }), computeDigest: () => [1, 2, 3],
    DigestAlgorithm: { SHA_256: 'SHA' }, getUuid: () => 'uuid-1',
  },
  SlidesApp: { ShapeType: { ROUND_RECTANGLE: 'RR', RECTANGLE: 'RECTANGLE', ELLIPSE: 'ELLIPSE' },
    ParagraphAlignment: { START: 'START', END: 'END', CENTER: 'CENTER' }, ContentAlignment: { TOP: 'TOP' } },
  DriveApp: { getFileById: () => { throw new Error('not found'); } },
  UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}', getBlob: () => ({}) }) },
  ScriptApp: { getOAuthToken: () => 'x' },
  Logger: { log() {} },
  Session: { getActiveUser: () => ({ getEmail: () => 'a@b.c' }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  HtmlService: { createHtmlOutput: () => ({}) },
  ContentService: { createTextOutput: () => ({ setMimeType() { return this; } }), MimeType: { JSON: 'JSON' } },
  SpreadsheetApp: {}, GmailApp: {}, MailApp: {},
};
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of fs.readdirSync(GAS).filter(f => f.endsWith('.js')).sort())
  vm.runInContext(fs.readFileSync(path.join(GAS, f), 'utf8'), ctx, { filename: f });

// ---------- 資料層 stub（記憶體餐點庫） ----------
let meals = [];
let undoStash = null;
const meal = (id, time, name, cal, pro, extra = {}) =>
  ({ id, timestamp: id, time, dish_name: name, calories: cal, protein: pro, carbs: 30, fat: 10, water: 0, multiplier: 1, ...extra });
function resetMeals() {
  meals = [
    meal(111, '09:57', '馬修優格蘋果百香優格飲', 180, 6),
    meal(222, '10:27', '五桔國際四寶堅果', 118, 5),
    meal(333, '12:39', '小杯拿鐵', 120, 6),
  ];
  undoStash = null;
  cacheMap.clear();
}
ctx.getTodayLogs = () => meals.slice();
ctx.getUserGoals = () => ({ calories: 1495, protein: 130, water: 2275, carbs: 200, fat: 60 });
ctx.saveMealLog = (userId, m) => {
  const i = m._forceNew ? -1 : meals.findIndex(x => String(x.id) === String(m.id));
  if (i >= 0) meals[i] = m; else meals.push(m);
  return true;
};
ctx.deleteMealLog = (userId, idOrName) => {
  const before = meals.length;
  meals = meals.filter(m => String(m.id) !== String(idOrName) && m.dish_name !== idOrName);
  return meals.length < before;
};
ctx.getRecentDaysLogs = () => [{ date: '2026-12-14', logs: meals.map(m => ({ ...m, date: '2026-12-14' })) }];
ctx.stashUndoMeal_ = (userId, m, dateStr, kind) => { undoStash = { meal: m, kind }; };
ctx.popUndoMeal_ = () => { const u = undoStash; undoStash = null; return u; };
ctx.recordSystemLog = () => {};
ctx.getTodayDateString = () => '2026-12-15';

// ---------- 傳送層 stub（記錄每一則送出） ----------
let sent = [];
const okRes = () => ({ success: true, sentChunks: 1, totalChunks: 1, messageId: 'm' + sent.length });
ctx.sendWhatsAppText = (phone, text, p, buttons) => { sent.push({ kind: 'wa-text', text, buttons: buttons || [] }); return okRes(); };
ctx.sendWhatsAppList_ = (phone, body, btn, rows) => { sent.push({ kind: 'wa-list', body, btn, rows }); return okRes(); };
ctx.sendWhatsAppCard_ = (phone, blob, body, buttons) => { sent.push({ kind: 'wa-card', body, buttons: buttons || [] }); return okRes(); };
ctx.sendMessengerText = (psid, text, p, actions) => { sent.push({ kind: 'fb-text', text, buttons: actions || [] }); return okRes(); };
ctx.sendMessengerCard_ = (psid, blob, p, t, actions) => { sent.push({ kind: 'fb-card', buttons: actions || [] }); return okRes(); };
ctx.platformRenderCardPng_ = () => ({ fakeBlob: true });
ctx.platformImageCardsEnabled_ = () => true;
ctx.sendTelegramText = (chatId, text) => { sent.push({ kind: 'tg-text', text }); return okRes(); };
ctx.platformSendTyping_ = () => {};

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✅ ' + name); }
  else { failed++; console.log('  ❌ ' + name + (detail ? ' — ' + detail : '')); }
}
function runCmd(text, platform = 'whatsapp') {
  sent = [];
  const c = { platform, userId: platform === 'whatsapp' ? 'WA:886900000000' : 'FB:123', tokens: {}, startedAtMs: Date.now() };
  let res, err = null;
  try {
    res = ctx.handlePlatformTextCommand(c, text, props, 'gist1', 'pat', 'key', 'zh', false, null, c.userId);
  } catch (e) { err = e; }
  return { res, err, sent: sent.slice(), ctx: c };
}
const hasQuickMenu = s => s.some(m => m.kind === 'wa-list' && m.btn === '⚡ 快速選單' &&
  ['今日', '喝水 250', '喝水 500', '管理紀錄', '功能選單'].every(id => m.rows.some(r => r.id === id)));

// ---------- 1. 每個指令都有回覆 + 結尾快速選單 ----------
resetMeals();
const cmdCases = [
  ['喝水 250', true], ['喝水', true], ['體重 65', true], ['再記上一餐', true],
  // 回覆本身已是清單/選單，不疊快速選單（選餐後直接是該餐動作選單）
  ['今日', false], ['管理紀錄', false], ['最近餐點', false],
  ['功能選單', false], ['說明', false],
];
for (const [cmd, wantQuick] of cmdCases) {
  const r = runCmd(cmd);
  assert(`指令「${cmd}」有回覆不例外`, !r.err && r.res !== false && r.sent.length > 0,
    r.err ? r.err.message : 'res=' + r.res + ' sent=' + r.sent.length);
  assert(`指令「${cmd}」結尾${wantQuick ? '有' : '不重複'}快速選單`,
    hasQuickMenu(r.sent) === wantQuick, JSON.stringify(r.sent.map(m => m.kind + ':' + (m.btn || ''))));
}

// ---------- 2. 喝水反覆點 ----------
resetMeals();
const w1 = runCmd('喝水 250');
const w2 = runCmd('喝水 250');
const w3 = runCmd('喝水 500');
const waterMeals = meals.filter(m => /喝水/.test(m.dish_name));
assert('喝水連點三次都記錄（250+250+500）',
  waterMeals.length === 3 && waterMeals.reduce((s, m) => s + (m.water || 0), 0) === 1000,
  JSON.stringify(waterMeals.map(m => m.water)));
assert('每次喝水回覆都重發全新快速選單（可再點）',
  [w1, w2, w3].every(r => hasQuickMenu(r.sent)));

// ---------- 3. 管理中心 → 刪除免確認 → 復原 ----------
resetMeals();
const hub = runCmd('管理餐點 111');
const hubList = hub.sent.find(m => m.kind === 'wa-list' && m.rows.some(r => r.id === '刪除指定 111'));
assert('選餐後下一則就是該餐動作選單（最後一則、不疊選餐清單/快速選單）',
  hub.sent[hub.sent.length - 1].rows && hub.sent[hub.sent.length - 1].rows.some(r => r.id === '刪除指定 111') &&
  !hasQuickMenu(hub.sent));
assert('管理中心列出改份量/改營養/再記/加常用/詳細/刪除/返回',
  !!hubList && ['份量選單 馬修優格蘋果百香優格飲', '改熱量蛋白質 馬修優格蘋果百香優格飲',
    '再記一次 111', '加常用此餐 111', '管理紀錄', '今日'].every(id => hubList.rows.some(r => r.id === id)) &&
  !hubList.rows.some(r => r.id.startsWith('刪除確認')));
const del = runCmd('刪除指定 111');
assert('刪除直接執行免二次確認', !meals.some(m => m.id === 111) && del.sent.length > 0);
assert('刪除回覆含復原入口', JSON.stringify(del.sent).includes('復原刪除'));
const undo = runCmd('復原刪除');
assert('復原刪除還原餐點', meals.some(m => m.id === 111) && undo.sent.length > 0,
  JSON.stringify(meals.map(m => m.id)));

// ---------- 4. 再記一次 / 最近餐點 ----------
resetMeals();
const before = meals.length;
runCmd('再記一次 222');
assert('再記一次新增同營養餐點', meals.length === before + 1 &&
  meals[meals.length - 1].dish_name === '五桔國際四寶堅果' && meals[meals.length - 1].calories === 118);
const recent = runCmd('最近餐點');
assert('最近餐點列可點再記', recent.sent.some(m => m.kind === 'wa-list' &&
  m.rows.some(r => r.id.startsWith('最近記錄'))));

// ---------- 5. 所有按鈕/list 集合 Meta 上限 + id 唯一合法 ----------
function validateButtons(name, actions) {
  const ids = actions.map(a => String(a.id || a.payload || ''));
  const ok = actions.length > 0 && ids.every(id => id.length > 0 && id.length <= 256) &&
    new Set(ids).size === ids.length &&
    actions.every(a => String(a.title || '').length > 0 && String(a.title).length <= 20);
  assert(`按鈕集「${name}」id 唯一合法、標題<=20`, ok, JSON.stringify(actions.map(a => a.title)));
}
function validateRows(name, rows) {
  const ids = rows.map(r => String(r.id || ''));
  const ok = rows.length > 0 && rows.length <= 10 &&
    ids.every(id => id.length > 0 && id.length <= 200) && new Set(ids).size === ids.length &&
    rows.every(r => String(r.title).length <= 24 && String(r.description || '').length <= 72 &&
      String(r.section || '').length <= 24);
  assert(`List「${name}」<=10列、id 唯一、標題<=24、說明<=72`, ok,
    JSON.stringify(rows.map(r => r.title)));
}
for (const isEn of [false, true]) {
  const lang = isEn ? 'EN' : 'ZH';
  validateButtons('主選單 ' + lang, ctx.platformMainActions_());
  for (const kind of ['today', 'emptyToday', 'water', 'weight', 'suggest', 'error', 'undo'])
    validateButtons(`情境 ${kind} ${lang}`, ctx.platformContextActions_(kind, isEn));
  validateRows('快速選單 ' + lang, ctx.platformQuickMenuRows_(isEn));
  validateRows('管理紀錄 3餐 ' + lang, ctx.platformManageMealRows_(meals, isEn));
  validateRows('管理紀錄 16餐 ' + lang,
    ctx.platformManageMealRows_(Array.from({ length: 16 }, (_, i) => meal(1000 + i, '08:00', '餐點' + i, 100, 5)), isEn));
  validateRows('管理紀錄 0餐 ' + lang, ctx.platformManageMealRows_([], isEn));
  validateRows('單餐管理中心 ' + lang, ctx.platformMealActionRows_(meals[0], isEn));
  validateRows('最近餐點 ' + lang, ctx.platformRecentMealRows_(
    meals.map(m => ({ ...m, date: '2026-12-14' })), isEn));
  for (const cat of ctx.platformMenuCategories_(isEn))
    validateRows(`功能選單 ${cat.id} ${lang}`, cat.rows);
}
// 份量動作：一般/長菜名/各倍數
for (const m of [meals[0], meal(9, '19:30', '超級無敵豪華海陸雙拼起司瀑布牛肉丼飯加溫泉蛋與味噌湯套餐', 980, 45),
                 { ...meals[0], multiplier: 1.5 }, { ...meals[0], multiplier: 3 }]) {
  const acts = ctx.platformPortionActions_(m, false);
  validateButtons('份量動作 ' + m.dish_name.slice(0, 8), acts);
  assert('份量動作含合併改熱量蛋白質入口', acts.some(a => a.id.startsWith('改熱量蛋白質 ')) &&
    !acts.some(a => /^改熱量 /.test(a.id) || /^改蛋白質 /.test(a.id)));
}

// ---------- 6. 改熱量蛋白質預填解析 ----------
const parseOk = [['180 6', 180, 6], ['180,6', 180, 6], ['180大卡 6g', 180, 6],
  ['熱量 180 蛋白質 6', 180, 6], ['熱量180 蛋白質6', 180, 6], ['kcal 180 protein 6', 180, 6],
  ['500 30.5', 500, 30.5], ['0 0', 0, 0]];
assert('預填解析：所有格式正確', parseOk.every(([t, c, p]) => {
  const r = ctx.platformParseCalProInput_(t); return r && r.cal === c && r.pro === p;
}));
assert('預填解析：單數字/餐名/空字串不誤判',
  ['180', '牛肉麵', '', '熱量 180', '蛋白質 6'].every(t => ctx.platformParseCalProInput_(t) === null));
const tmpl = ctx.platformEditCalProTemplate_(meals[0], false);
const prefillUrl = ctx.platformWhatsAppPrefillUrl_(tmpl, null);
assert('wa.me 預填連結編碼正確且可解析',
  decodeURIComponent(prefillUrl.split('?text=')[1]) === tmpl &&
  ctx.platformParseCalProInput_(decodeURIComponent(prefillUrl.split('?text=')[1])).cal === 180);

// ---------- 7. 卡片 spec：三行評論不截斷、長菜名完整 ----------
const spec3 = ctx.platformMealCardSpec_(
  { ...meals[2], panda_comment: '喝杯拿鐵好好放鬆一下好棒！今天已累積545大卡，蛋白質還有110g，晚餐可以多吃點優質蛋白質唷！' },
  meals, ctx.getUserGoals(), false);
assert('三行評論 spec 完整無省略號', spec3.lines.length === 1 &&
  spec3.lines[0].includes('優質蛋白質唷') && !spec3.lines[0].includes('…'));
assert('餐點卡四條進度皆今日累計', spec3.bars.length === 4 &&
  spec3.bars.every(b => b.pct >= 0 && b.pct <= 1));
const specLong = ctx.platformMealCardSpec_(
  meal(9, '19:30', '超級無敵豪華海陸雙拼起司瀑布牛肉丼飯加溫泉蛋與味噌湯套餐', 980, 45),
  meals, ctx.getUserGoals(), false);
assert('長菜名 hero 完整不截斷', specLong.hero.includes('味噌湯套餐') && !specLong.hero.includes('…'));

// ---------- 8. 未知指令/管理員攔截不靜默 ----------
resetMeals();
const adminTry = runCmd('監控');
assert('非管理員監控被攔截且有回覆、不外洩統計',
  adminTry.sent.length > 0 && !JSON.stringify(adminTry.sent).includes('總用戶'));
const nonsense = runCmd('asdfghjkl');
assert('無意義文字不例外（走食物/對話路徑或回覆）', !nonsense.err,
  nonsense.err ? nonsense.err.message : '');

// 插圖分類與建議卡 spec（留白填補）
const kindCases = [['香煎雞胸肉', 'chicken'], ['水煮蛋', 'egg'], ['味噌鮭魚', 'fish'],
  ['雞胸沙拉', 'chicken'], ['番茄牛肉湯麵', 'noodle'], ['味噌湯', 'soup'],
  ['💧 喝水', 'water'], ['⚖️ 體重', 'weight'], ['牛肉丼飯', 'panda']];
assert('插圖分類依菜名正確', kindCases.every(([t, k]) => ctx.platformCardIllustrationKind_(t) === k),
  JSON.stringify(kindCases.map(([t]) => ctx.platformCardIllustrationKind_(t))));
const recSpec = ctx.platformRecommendationCardSpec_({ options: [
  { dish_name: '香煎雞胸肉藜麥沙拉', calories: 420, protein: 38 },
  { dish_name: '味噌鮭魚定食', calories: 560, protein: 34 }] }, false);
assert('建議卡 spec 帶插圖種類', recSpec.illustration === 'chicken');

// ---------- 9. LINE 管理紀錄 Flex 不超 30KB（2026-12-15 截圖回歸）----------
// 8 餐一頁曾達 44KB，LINE 拒絕後只剩 altText 文字、無按鈕可管理。
ctx.getUserFavorites = () => [];
ctx.getUserLanguage = () => 'zh';
for (const n of [1, 4, 8, 16]) {
  meals = Array.from({ length: n }, (_, i) =>
    meal(1700000000000 + i, '12:0' + (i % 10),
      '超級無敵豪華海陸雙拼起司瀑布牛肉丼飯加溫泉蛋與味噌湯套餐' + i, 750, 18,
      { carbs: 80, fat: 30, water: 500 }));
  ctx.getUserGoals = () => ({ calories: 1495, protein: 130, water: 2275, show_carbs_fat: true });
  const pages = Math.ceil(n / 4);
  for (let pg = 1; pg <= pages; pg++) {
    const flex = ctx.generateManageMealsFlex('U123', '2026-12-15', 'liff', 'gist', props, 'zh', pg);
    const bytes = Buffer.byteLength(JSON.stringify(flex.contents));
    const json = JSON.stringify(flex);
    assert(`LINE 管理卡 ${n}餐 p${pg}/${pages} bubble <30KB（${bytes}B）`, bytes < 30000);
    assert(`LINE 管理卡 ${n}餐 p${pg} 含詳情/微調/再記/刪除/份量按鈕`,
      ['mealInfo', 'fillEdit', 'repeatMeal', 'deleteMeal', 'setMultiplier'].every(a => json.includes(a)));
  }
}
assert('LINE 文字指令含管理今日紀錄別名',
  fs.readFileSync(path.join(GAS, '07_Webhook.js'), 'utf8').includes("userText === '管理今日紀錄'"));
resetMeals();

// ---------- 10. 撤回/刪除舊卡片按鈕（2026-12-16 截圖回歸）----------
// 15:31 餐卡的「撤回紀錄」15:40 才點：必須刪該餐本身並講明刪了哪餐；
// 已刪過/找不到時不得假裝成功、不得把數字 id 當 index 刪到別餐。
{
  const dbSrc = fs.readFileSync(path.join(GAS, '02_Database.js'), 'utf8');
  const m = /function deleteMealLog\s*\(/.exec(dbSrc);
  let i = dbSrc.indexOf('{', m.index), depth = 0, fnSrc = '';
  for (let j = i; j < dbSrc.length; j++) {
    if (dbSrc[j] === '{') depth++;
    else if (dbSrc[j] === '}' && --depth === 0) { fnSrc = dbSrc.slice(m.index, j + 1); break; }
  }
  const realDelete = vm.runInContext('(' + fnSrc.replace(/^function deleteMealLog/, 'function') + ')', ctx);
  ctx.isGenericUserId = () => false;
  ctx.writeDietLogsProp_ = () => {};
  ctx.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  const savedGetLogs = ctx.getTodayLogs;
  ctx.getTodayLogs = () => meals; // 直接操作同一陣列，模擬真實 splice
  resetMeals();
  const gone = realDelete('U1', 222, '', null, props);
  assert('撤回舊卡刪的是該餐本身並回傳餐名', gone && gone.dish_name === '五桔國際四寶堅果' && meals.length === 2);
  const again = realDelete('U1', 222, '', null, props);
  assert('重複撤回已刪餐回 false、不誤刪別餐', again === false && meals.length === 2);
  const byIndexTrap = realDelete('U1', 1, '', null, props);
  assert('小數字 id 不當 index 刪別餐', byIndexTrap === false && meals.length === 2);
  const byTs = realDelete('U1', 333, '', null, props);
  assert('timestamp 精確匹配可刪', byTs && byTs.dish_name === '小杯拿鐵' && meals.length === 1);
  ctx.getTodayLogs = savedGetLogs;
  const webhookSrc = fs.readFileSync(path.join(GAS, '07_Webhook.js'), 'utf8');
  assert('LINE 撤回回覆講明刪了哪餐', webhookSrc.includes('已刪除：${delLabel}'));
  assert('LINE 撤回找不到誠實回覆且不掛復原', webhookSrc.includes('找不到這筆') && webhookSrc.includes('沒有刪掉任何紀錄'));
  assert('刪除不用 stale index', !webhookSrc.includes('payload.id || payload.index'));
  const flexSrc = fs.readFileSync(path.join(GAS, '06_FlexMessages.js'), 'utf8');
  assert('撤回按鈕 displayText 帶菜名', flexSrc.includes('撤回【'));
}
resetMeals();

// ---------- 11. Flex quickReply 不被 normalize 吃掉（2026-12-16 復原按鈕消失）----------
// 刪除後 summaryFlex.quickReply=復原刪除 掛在 bubble 上，normalize 包成
// flex 時若把 quickReply 留在 contents 裡，LINE 不認、按鈕整排消失，
// 還會被 attachQuickReply 的一般快捷列取代。
{
  const bubble = { type: 'bubble', altText: '今日總結',
    body: { type: 'box', layout: 'vertical', contents: [] },
    quickReply: ctx.undoDeleteQuickReply_(false) };
  const flex = ctx.normalizeFlexMessage_(bubble);
  assert('normalize 後 quickReply 在 flex 外層且含復原刪除',
    flex.type === 'flex' && !!flex.quickReply &&
    JSON.stringify(flex.quickReply).includes('undoDelete') &&
    JSON.stringify(flex.quickReply).includes('復原刪除'));
  assert('normalize 後 contents 不殘留 quickReply/altText',
    !('quickReply' in flex.contents) && !('altText' in flex.contents) &&
    flex.altText === '今日總結');
  assert('normalize 不污染原 bubble', !!bubble.quickReply);
  const noQr = ctx.normalizeFlexMessage_({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [] } });
  assert('無 quickReply 的 bubble normalize 不亂加', !('quickReply' in noQr) && noQr.altText.length > 0);
  // attachQuickReply 見外層已有專屬列（復原）不得覆蓋
  const before = JSON.stringify(flex.quickReply);
  ctx.attachQuickReply(flex, 'U123', props);
  assert('attachQuickReply 不覆蓋復原刪除專屬列', JSON.stringify(flex.quickReply) === before);
  const webhookSrc = fs.readFileSync(path.join(GAS, '07_Webhook.js'), 'utf8');
  assert('撤回訊息給文字復原備援（quickReply 會消失）', webhookSrc.includes('或直接傳「復原刪除」'));
}
resetMeals();

console.log(`\nUX 流程測試：${passed} 通過，${failed} 失敗`);
process.exit(failed ? 1 : 0);
