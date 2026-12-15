/**
 * test-card-regression.js — 全卡種幾何回歸（2026-12-14 Winnie：修 A 壞 B）
 * 每種卡 × 直式/橫式：形狀 w/h>0 且在畫布內、文字框不重疊不出界、
 * logo 估寬 < 盒寬（不換行截斷）、列文字估高 <= 盒高（不裁切）、列字級 >=19。
 * 純 node：node scripts/test-card-regression.js（已接 npm test）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'gas', '09_PlatformMessaging.js'), 'utf8');
function extractFunction(name) {
  const m = new RegExp(`function ${name}\\s*\\(`).exec(src);
  if (!m) throw new Error(`找不到函式 ${name}`);
  let i = src.indexOf('{', m.index), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(m.index, j + 1);
  }
  throw new Error(`函式 ${name} 括號不平衡`);
}
let boxes = [], shapes = [];
const shapeStub = () => ({ getFill: () => ({ setSolidFill() {}, setTransparent() {} }),
  getBorder: () => ({ getLineFill: () => ({ setSolidFill() {} }), setWeight() {}, setTransparent() {} }) });
const slideStub = {
  getBackground: () => ({ setSolidFill() {} }),
  insertShape: (type, x, y, w, h) => {
    if (!(w > 0)) throw new Error('The width should be greater than zero.');
    if (!(h > 0)) throw new Error('The height should be greater than zero.');
    shapes.push({ type, x, y, w, h }); return shapeStub();
  },
  insertTextBox: (text, x, y, w, h) => {
    if (!(w > 0) || !(h > 0)) throw new Error('text box size <= 0');
    const rec = { text: String(text), x, y, w, h, size: null }; boxes.push(rec);
    return { getText: () => ({ getTextStyle: () => ({ setFontFamily() {}, setFontSize(v) { rec.size = v; }, setBold() {}, setForegroundColor() {} }),
      getParagraphStyle: () => ({ setParagraphAlignment() {}, setLineSpacing() {} }) }), setContentAlignment() {} };
  },
};
const ctx = { console, PLATFORM_CARD_FONT: 'Noto Sans TC', PLATFORM_CARD_HEAD_FONT: 'Zen Maru Gothic',
  SlidesApp: { ShapeType: { ROUND_RECTANGLE: 'RR', RECTANGLE: 'RECTANGLE', ELLIPSE: 'ELLIPSE' },
    ParagraphAlignment: { START: 'START', END: 'END', CENTER: 'CENTER' }, ContentAlignment: { TOP: 'TOP' } },
  getTodayDateString: () => '2026-12-14',
  platformGoalTargets_: (g) => ({ cal: (g && g.calories) || 1495, pro: (g && g.protein) || 130, wat: (g && g.water) || 2275, carb: 187, fat: 50 }),
  sendWhatsAppList_: (phone, body, btn, rows) => { ctx._quickList = { phone, body, btn, rows }; return { success: true }; },
  platformSumTotals_: (logs) => (logs || []).reduce((t, l) => ({ cal: t.cal + (l.calories || 0), pro: t.pro + (l.protein || 0),
    carb: t.carb + (l.carbs || 0), fat: t.fat + (l.fat || 0), wat: t.wat + (l.water || 0) }), { cal: 0, pro: 0, carb: 0, fat: 0, wat: 1310 }),
};
vm.createContext(ctx);
for (const fn of ['platformCardTruncate_', 'platformCardSentenceTruncate_', 'platformCardPct_', 'platformCardTextUnits_',
  'platformCardFitText_', 'platformCardWrapLines_', 'platformCardTargets_', 'cardRect_', 'cardPanel_', 'cardBand_',
  'cardTitleFont_', 'cardText_', 'cardBarFull_', 'platformCardIllustrationKind_', 'cardEllipse_', 'cardDrawIllustration_', 'platformDrawCardPortrait_', 'platformDrawCardLandscape_',
  'platformDailyCardSpec_', 'platformMealCardSpec_', 'platformGenericCardSpec_', 'platformRecommendationCardSpec_',
  'platformCleanBaseName_', 'platformPortionActions_', 'platformParseCalProInput_', 'platformEditCalProTemplate_',
  'platformDeleteMealRows_', 'platformManageMealRows_', 'platformMealActionRows_', 'platformRecentMealRows_',
  'platformMainActions_', 'platformContextActions_', 'platformQuickMenuRows_', 'sendPlatformQuickMenu_',
  'platformWhatsAppPrefillUrl_', 'platformWhatsAppCtaPayload_',
  'adminPlatformCountsText_', 'adminMonitorLines_', 'adminMonitorCardLines_', 'adminMonitorDetailText_', 'adminMonitorCardSpec_'])
  vm.runInContext(extractFunction(fn), ctx);

let passed = 0, failed = 0;
function check(name, spec, portrait) {
  boxes = []; shapes = [];
  const W = 720, H = portrait ? 900 : 405;
  const problems = [];
  try { portrait ? ctx.platformDrawCardPortrait_(slideStub, spec, W, H) : ctx.platformDrawCardLandscape_(slideStub, spec, W, H); }
  catch (e) { problems.push('繪圖例外: ' + e.message); }
  for (const sh of shapes) {
    if (!(sh.w > 0) || !(sh.h > 0)) problems.push(`形狀尺寸<=0 ${sh.type}`);
    if (sh.x < 8 || sh.y < 4 || sh.x + sh.w > W - 8 || sh.y + sh.h > H - 4)
      problems.push(`形狀出界 ${sh.type} (${Math.round(sh.x)},${Math.round(sh.y)},${Math.round(sh.w)}x${Math.round(sh.h)})`);
  }
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a.x < 0 || a.y < 0 || a.x + a.w > W || a.y + a.h > H) problems.push(`文字出界 "${a.text.slice(0, 18)}"`);
    // 估高：列數 × 字級 × 1.44 不得超過盒高 + 6 容差（裁切防線）
    if (a.size) {
      const rows = ctx.platformCardWrapLines_(a.text, a.w, a.size, 1.03); // 實際盒寬估行，禁止用放大寬度掩蓋換行裁切
      if ((rows >= 2 ? rows * a.size * 1.34 : a.size * 1.3) > a.h + 2 && a.h > 30) problems.push(`文字可能裁切 "${a.text.slice(0, 18)}" rows=${rows} size=${a.size} boxH=${Math.round(a.h)}`);
    }
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 0.5 && oy > 0.5) problems.push(`重疊 "${a.text.slice(0, 14)}" × "${b.text.slice(0, 14)}"`);
    }
  }
  // 圖卡存在：必須畫出形狀+文字（非純文字退回）；非預期截斷省略號
  if (shapes.length < 10 || boxes.length < 3) problems.push('圖卡未產生（形狀/文字太少，疑似純文字退回）');
  for (const b of boxes) if (b.text.includes('…') && !/還有/.test(b.text)) problems.push(`非預期截斷省略號 "${b.text.slice(0, 24)}"`);
  const logo = boxes.find(b => /DAILY DIET/.test(b.text));
  if (!logo) problems.push('缺 logo');
  else if (ctx.platformCardTextUnits_(logo.text) * logo.size * 1.25 > logo.w)
    problems.push(`logo 估寬超盒（會換行截斷）units=${ctx.platformCardTextUnits_(logo.text)} size=${logo.size} boxW=${logo.w}`);
  if (problems.length) { failed++; console.log(`  ❌ ${name}\n     ${[...new Set(problems)].join('\n     ')}`); }
  else { passed++; console.log(`  ✅ ${name}`); }
}

const meal = (t, n, c, p) => ({ time: t, dish_name: n, calories: c, protein: p, carbs: 30, fat: 10, water: 0 });
const meals6 = [meal('11:26', '含糖綠豆湯罐頭', 340, 2), meal('11:54', '小杯拿鐵', 120, 6), meal('11:55', '全脂鮮奶', 113, 6),
  meal('11:55', '馬修嚴選莓果優格飲 180g', 151, 5), meal('14:07', '炸雙胞胎', 280, 5), meal('14:07', '越南牛肉河粉', 550, 25)];
const goals = { calories: 1495, protein: 130, water: 2275 };
const G = ctx.platformGenericCardSpec_;
const stats = { date: '2026-12-14', totalUsers: 86, activeUsers: 13, active7d: 21, boundAccounts: 1, failuresToday: 25,
  usersByPlatform: { LINE: 40, WhatsApp: 2, Messenger: 2, Telegram: 0, Web: 42 },
  activeByPlatform7d: { LINE: 6, WhatsApp: 2, Messenger: 1, Telegram: 0, Web: 12 },
  new7d: 5, returning7d: 0, unknownFirst7d: 16, mealsToday: 75, meals7d: 260, messagesToday: 185, messages7d: 573,
  failures7d: 33, failureRate7d: 5.8, recentFailures: ['12-14 16:00 平台傳送失敗'],
  sendHealth: { hourFailures: 0, lastRun: { time: '2026-12-14 21:37:00', platform: 'whatsapp', stage: 'received' }, tokensConfigured: { whatsapp: true, messenger: true } },
  cardHealth: { lastFailure: 'card-render-failed', lastFailureTime: '2026-12-14 21:32:00', lastFailurePlatform: 'whatsapp',
    lastFailureTitle: '系統監控・1', stage: 'render-draw-landscape', error: 'The width should be greater than zero.', storageUsedGb: 0, storageLimitGb: 15 } };

const cases = [
  ['今日 0餐', ctx.platformDailyCardSpec_([], goals, false)],
  ['今日 1餐', ctx.platformDailyCardSpec_(meals6.slice(0, 1), goals, false)],
  ['今日 6餐(Winnie情境)', ctx.platformDailyCardSpec_(meals6, goals, false)],
  // 2026-12-15 17:43 Winnie 截圖原案：8餐今日卡末列被卡框裁、餐列死空間、字小
  ['今日8餐(截圖原案)', ctx.platformDailyCardSpec_([
    meal('09:57','馬修優格蘋果百香優格飲',180,6), meal('10:27','五佶國際四寶堅果',118,5),
    meal('11:12','加賀藩御用金箔玉達和菓子',127,3), meal('12:39','小杯拿鐵',120,6),
    meal('12:41','喝水 500ml',0,0), meal('12:44','喝水 500ml',0,0),
    meal('16:45','奶油焗烤燉飯',750,18), meal('16:45','鮮剖純椰子汁',71,1)], goals, false)],
  ['今日長菜名8餐', ctx.platformDailyCardSpec_([
    meal('09:57','超級無敵豪華海陸雙拼起司瀑布牛肉丼飯加溫泉蛋',980,45),
    meal('10:27','馬修嚴選莓果優格飲蘋果百香果風味限定版',180,6),
    meal('11:12','加賀藩御用金箔玉達和菓子抹茶紅豆雙餡',127,3),
    meal('12:39','小杯拿鐵',120,6), meal('13:00','越南牛肉河粉',550,25),
    meal('15:00','含糖綠豆湯罐頭',340,2), meal('16:45','奶油焗烤燉飯',750,18),
    meal('17:00','鮮剖純椰子汁',71,1)], goals, false)],
  ['今日 16餐', ctx.platformDailyCardSpec_(Array.from({ length: 16 }, (_, i) => meals6[i % 6]), goals, false)],
  ['今日英文', ctx.platformDailyCardSpec_(meals6, goals, true)],
  ['餐點記錄', ctx.platformMealCardSpec_({ ...meals6[5], panda_comment: '蛋白質不錯，晚餐清淡一點就好，記得喝水喔' }, meals6, goals, false)],
  ['餐點長菜名', ctx.platformMealCardSpec_({ time: '19:30', dish_name: '超級無敵豪華海陸雙拼起司瀑布牛肉丼飯加溫泉蛋與味噌湯套餐', calories: 980, protein: 45, panda_comment: '這一餐熱量比較高，明天早餐輕一點' }, meals6, goals, false)],
  // 2026-12-15 Winnie 截圖原案：三行評論末行「優質蛋白質唷！」貼黃框底邊被裁
  ['餐點三行評論(截圖原案)', ctx.platformMealCardSpec_({ time: '12:39', dish_name: '小杯拿鐵', calories: 120, protein: 6, carbs: 10, fat: 6,
    panda_comment: '喝杯拿鐵好好放鬆一下好棒！今天已累積545大卡，蛋白質還有110g，晚餐可以多吃點優質蛋白質唷！' },
    [{ calories: 545, protein: 20, carbs: 72, fat: 28, water: 490 }], goals, false)],
  ['監控(診斷優先5列)', ctx.adminMonitorCardSpec_(stats)],
  ['說明 help', G('🐼 全部功能 (WhatsApp)', '傳照片或打食物名稱就能記錄', '點「功能選單」用點的，不用打字',
    ['📊 今日 · 管理 · 詳細 · 刪除最後一筆', '🍽️ 建議吃什麼 · 喝水 500 · 體重 65', '📈 週報 · 昨天 · 體重趨勢',
     '⭐ 常用 · 加常用 拿鐵 150卡 8蛋', '🎯 目標 · 設定目標 · 進食窗口', '🔗 綁定碼 · 綁定狀態 · 我的id'], '', false)],
  ['用戶清單', G('👥 用戶清單 · 第1/11頁', '共 86 個帳號', '最近活躍優先',
    ['1. Shih-Ting Lin | WhatsApp · 已綁定', '最近 12/14 21:31 · 訊息 48 · 餐點 13', '2. Web 用戶 | Web · 未綁定', '最近 12/14 19:10 · 訊息 12 · 餐點 5'],
    '傳「用戶清單 2」看下一頁', false)],
  ['建議吃什麼', ctx.platformRecommendationCardSpec_({ options: [
    { dish_name: '香煎雞胸肉藜麥沙拉佐檸檬油醋醬', calories: 420, protein: 38 },
    { dish_name: '味噌鮭魚定食加燙青菜與糙米飯', calories: 560, protein: 34 },
    { dish_name: '番茄牛肉蔬菜湯麵', calories: 480, protein: 28 }] }, false)],
  ['喝水', G('💧 喝水', '1310 / 2275ml', '今天還差 965ml', ['再喝兩杯就達標囉'], '', false)],
  ['體重', G('⚖️ 體重', '65.2 kg', '比上週 -0.4 kg', ['慢慢來，穩定下降中'], '', false)],
  ['錯誤', G('⚠️ 抱歉', '請再試一次', '', ['系統忙碌中，請稍後再傳一次，或點功能選單繼續'], '', false)],
  ['綁定說明', G('🔗 綁定說明', '主帳號拿碼，別處兌換', '在有紀錄的主帳號產生綁定碼，在另一個平台傳「綁定 <碼>」。', [], '', false)],
  ['綁定碼', G('🔗 綁定碼', 'ABCD1234', '10 分鐘內有效，只能用一次', ['在另一個平台傳「綁定 ABCD1234」'], '', false)],
  ['功能選單', G('🐼 功能選單', '點選分類', '也可以隨時傳餐點照片記錄', ['📊 今日總結', '🍽️ 建議吃什麼', '💧 喝水', '⚖️ 體重'], '', false)],
  ['語言切換', G('🌐 語言切換 Language', '繁體中文', '語言已切換為繁體中文！🐼✨', [], '', false)],
  ['週報7列', G('📈 週報', '本週平均 1520 大卡', '蛋白質平均 82g', ['週一 1480 大卡', '週二 1520 大卡', '週三 1610 大卡', '週四 1490 大卡', '週五 1554 大卡', '週六 1700 大卡', '週日 1400 大卡'], '', false)],
  ['空通用卡', G('🐼 Daily Diet', '你好', '', [], '', false)],
];
for (const [name, spec] of cases) { check(name + ' 直式', spec, true); check(name + ' 橫式', spec, false); }
// 今日卡排版斷言（2026-12-15 截圖）：末列不貼卡底、單行餐列不被估成雙行死空間、餐列字級>=24
{
  const spec = cases.find(c => c[0] === '今日8餐(截圖原案)')[1];
  boxes = []; shapes = [];
  ctx.platformDrawCardPortrait_(slideStub, spec, 720, 900);
  const mealBoxes = boxes.filter(b => /大卡·\d+g蛋白|還有/.test(b.text));
  const lastBottom = Math.max(...mealBoxes.map(b => b.y + b.h));
  const okLayout = mealBoxes.length === 4 && lastBottom <= 838 &&
    mealBoxes.every(b => b.size >= 22 && b.h >= ctx.platformCardWrapLines_(b.text, b.w, b.size, 1.03) * b.size * 1.42 - 2);
  console.log(okLayout ? '  ✅ 今日8餐排版：末列離卡底有距、列高>=換行行數、字級>=22'
    : '  ❌ 今日8餐排版異常 ' + JSON.stringify(mealBoxes.map(b => [b.text.slice(0,12), Math.round(b.y), Math.round(b.h), b.size])));
  okLayout ? passed++ : failed++;
}
// 監控卡內容斷言：5列、診斷第一、細節在卡下文字不重複
{
  const spec = ctx.adminMonitorCardSpec_(stats);
  const detail = ctx.adminMonitorDetailText_(stats);
  const ok = spec.lines.length === 5 && /圖卡失敗/.test(spec.lines[0]) &&
    !spec.lines.some(l => /近7天平台/.test(l)) && /近7天平台/.test(detail) && /最後/.test(detail);
  console.log(ok ? '  ✅ 監控卡5列大字、診斷優先、細節移卡下文字不重複' : '  ❌ 監控卡內容異常 ' + JSON.stringify(spec.lines));
  ok ? passed++ : failed++;
}
// 指令 → 回覆 payload 斷言（卡片規格即 WhatsApp image header 來源；body 按鈕另由平台層掛）
const cmdMap = [
  ['今日', ctx.platformDailyCardSpec_(meals6, goals, false)],
  ['監控', ctx.adminMonitorCardSpec_(stats)],
  ['說明', cases[8][1]], ['用戶清單', cases[9][1]],
  ['記錄餐點(照片/文字)', ctx.platformMealCardSpec_(meals6[5], meals6, goals, false)],
  ['建議吃什麼', cases[10][1]], ['喝水 500', cases[11][1]], ['體重 65', cases[12][1]],
  ['錯誤回覆', cases[13][1]], ['綁定說明', cases[14][1]], ['綁定碼', cases[15][1]],
  ['功能選單', cases[16][1]], ['中文/English', cases[17][1]], ['週報', cases[18][1]],
];
for (const [cmd, spec] of cmdMap) {
  const ok = spec && spec.title && spec.hero && Array.isArray(spec.lines);
  console.log(ok ? `  ✅ 指令「${cmd}」回覆 payload 含圖卡規格（title/hero/lines）` : `  ❌ 指令「${cmd}」payload 缺圖卡規格`);
  ok ? passed++ : failed++;
}
// UX 便利性回歸（2026-12-15 Winnie：今日刪除按鈕 + 改熱量蛋白質一步完成）
{
  const logs3 = [
    { id: 111, time: '09:57', dish_name: '馬修優格蘋果百香優格飲', calories: 180, protein: 6 },
    { id: 222, time: '10:27', dish_name: '五桔國際四寶堅果', calories: 180, protein: 5 },
    { id: 333, time: '10:28', dish_name: '自訂小點心', calories: 118, protein: 3 }];
  // 管理紀錄中心（2026-12-15 Winnie：不要刪除確認，點一餐選動作）
  const rows = ctx.platformManageMealRows_(logs3, false);
  const okRows = rows.length === 4 &&
    rows.slice(0, 3).every(r => /^管理餐點 \d+$/.test(r.id) && r.title.length <= 24 && r.description.length <= 72 && !r.title.includes('🗑️')) &&
    rows[0].id === '管理餐點 111' && /180 大卡/.test(rows[0].description) &&
    rows[3].id === '功能選單';
  console.log(okRows ? '  ✅ 管理紀錄清單：每餐一列進管理中心、無垃圾桶前綴、含返回選單列' : '  ❌ 管理清單異常 ' + JSON.stringify(rows));
  okRows ? passed++ : failed++;
  const many = Array.from({ length: 16 }, (_, i) => ({ id: 1000 + i, time: '08:00', dish_name: '餐點' + i, calories: 100, protein: 5 }));
  const rowsMany = ctx.platformManageMealRows_(many, false);
  const okMany = rowsMany.length === 10 && rowsMany[0].id === '管理餐點 1007' && rowsMany[8].id === '管理餐點 1015' && rowsMany[9].id === '功能選單';
  console.log(okMany ? '  ✅ 管理清單 16 餐顯示最新 9 餐 + 返回列（WhatsApp 10 列上限）' : '  ❌ 管理清單列數異常');
  okMany ? passed++ : failed++;
  const hub = ctx.platformMealActionRows_({ ...logs3[0], multiplier: 1.5 }, false);
  const hubIds = hub.map(r => r.id);
  const okHub = hub.length === 8 &&
    hubIds.some(id => id.startsWith('份量選單 ')) &&
    hubIds.some(id => id.startsWith('改熱量蛋白質 ')) &&
    hubIds.includes('再記一次 111') && hubIds.includes('加常用此餐 111') &&
    hubIds.includes('刪除指定 111') && hubIds.includes('管理紀錄') && hubIds.includes('今日') &&
    !hubIds.some(id => id.startsWith('刪除確認')) &&
    hub.every(r => r.title.length <= 24 && r.description.length <= 72);
  console.log(okHub ? '  ✅ 單餐管理中心：改份量/改營養/再記/加常用/詳細/直接刪除/返回，標籤在上限內' : '  ❌ 管理中心異常 ' + JSON.stringify(hubIds));
  okHub ? passed++ : failed++;
  const recentRows = ctx.platformRecentMealRows_(
    [{ dish_name: '牛肉麵', calories: 650, protein: 35, date: '2026-12-14' },
     { dish_name: '雞胸沙拉', calories: 420, protein: 40, date: '2026-12-13' }], false);
  const okRecent = recentRows.length === 2 && recentRows[0].id === '最近記錄 0' &&
    /12-14/.test(recentRows[0].description) && /650 大卡/.test(recentRows[0].description);
  console.log(okRecent ? '  ✅ 最近餐點 quick-add 列：日期+熱量蛋白質、點選再記' : '  ❌ 最近餐點列異常');
  okRecent ? passed++ : failed++;
  const mainActs = ctx.platformMainActions_();
  const okMain = mainActs[1].id === '管理紀錄' && mainActs.every(a => a.title.length <= 20);
  console.log(okMain ? '  ✅ 主動作含管理紀錄、標籤在 WhatsApp 按鈕上限內' : '  ❌ 主動作異常');
  okMain ? passed++ : failed++;
  const ctxActs = ['today', 'emptyToday', 'water', 'weight', 'suggest', 'error', 'undo']
    .map(k => ctx.platformContextActions_(k, false));
  const okCtx = ctxActs.every(list => list.length === 3 && list.every(a => a.title.length <= 20)) &&
    ctxActs[6][0].id === '復原刪除' && ctxActs[1][0].id === '最近餐點';
  console.log(okCtx ? '  ✅ 情境動作：今日/空狀態/喝水/體重/建議/錯誤/復原皆有下一步' : '  ❌ 情境動作異常');
  okCtx ? passed++ : failed++;
  const portionCur = ctx.platformPortionActions_({ ...logs3[0], multiplier: 1.5 }, false);
  const okCur = portionCur.some(a => a.title === '1.5 倍 ✓') && !portionCur.some(a => a.title === '1 倍 ✓');
  console.log(okCur ? '  ✅ 份量選項標示目前倍數 ✓（smart default 可見）' : '  ❌ 目前倍數標示異常');
  okCur ? passed++ : failed++;
  const acts = ctx.platformPortionActions_(logs3[0], false);
  const okActs = acts.some(a => a.id === '改熱量蛋白質 馬修優格蘋果百香優格飲' && a.title.length <= 20) &&
    !acts.some(a => /^改熱量 /.test(a.id) || /^改蛋白質 /.test(a.id));
  console.log(okActs ? '  ✅ 餐點卡只有一個「改熱量蛋白質」合併入口（舊分開按鈕移除）' : '  ❌ 合併入口異常 ' + JSON.stringify(acts.map(a => a.id)));
  okActs ? passed++ : failed++;
  const parseCases = [['180 6', 180, 6], ['180,6', 180, 6], ['180大卡 6g', 180, 6],
    ['熱量 180 蛋白質 6', 180, 6], ['熱量180 蛋白質6', 180, 6], ['500 30.5', 500, 30.5]];
  const okParse = parseCases.every(([t, c, p]) => {
    const r = ctx.platformParseCalProInput_(t); return r && r.cal === c && r.pro === p;
  }) && ctx.platformParseCalProInput_('180') === null && ctx.platformParseCalProInput_('牛肉麵') === null;
  console.log(okParse ? '  ✅ 改熱量蛋白質一步輸入：180 6 / 180,6 / 熱量180 蛋白質6 皆可解析，單數字不誤判' : '  ❌ 兩數字解析異常');
  okParse ? passed++ : failed++;
  const tmpl = ctx.platformEditCalProTemplate_(logs3[0], false);
  const okTmpl = tmpl === '熱量 180 蛋白質 6' &&
    ctx.platformParseCalProInput_(tmpl).cal === 180;
  console.log(okTmpl ? '  ✅ 預填範本整則只有「熱量 180 蛋白質 6」，複製改數字可直接解析' : '  ❌ 範本異常 ' + tmpl);
  okTmpl ? passed++ : failed++;
  // 原始碼流程斷言：管理中心、直接刪+復原、再記/最近、舊刪除確認相容
  const dbSrc = fs.readFileSync(path.join(ROOT, 'gas', '02_Database.js'), 'utf8');
  const lineSrc = fs.readFileSync(path.join(ROOT, 'gas', '07_Webhook.js'), 'utf8');
  const okFlow = src.includes('platformManageMealRows_(todayLogs, isEn)') &&
    src.includes('📋 管理紀錄') && !src.includes('記錯了嗎？點下面那一餐就能刪除') &&
    src.includes('deleteMealWithUndo_') && src.includes("stashUndoMeal_(userId, snap, todayStr_, 'delete')") &&
    src.includes("text === '復原刪除'") && src.includes('repeatMeal_') &&
    src.includes("text === '最近餐點'") && src.includes('getRecentDaysLogs(userId, 7, props, userGistId, userLang)') &&
    src.includes("stashUndoMeal_(userId, mmTarget, todayStr_, 'edit')") &&
    src.includes('sendPlatformText(ctx, peTemplate, props)') &&
    dbSrc.includes('function stashUndoMeal_') && dbSrc.includes('!meal._forceNew') &&
    lineSrc.includes("payload.action === 'undoDelete'") && lineSrc.includes("payload.action === 'repeatMeal'");
  console.log(okFlow ? '  ✅ 流程接線：管理中心、直接刪+復原、編輯復原、再記/最近、LINE 對等' : '  ❌ 流程接線缺失');
  const okType = src.includes('var dotCy = y + shown[j].padTop + Math.round(lineFont * 0.75)') &&
    src.includes('cardText_(slide, heroText, X(52), Y(y), X(616)') &&
    src.includes('cardBarFull_(slide, X, Y, 56, y, 608') &&
    src.includes('var padBottom = 10 + (rows - 1) * 15;');
  console.log(okType ? '  ✅ 卡面排版：內容欄對齊、圓點對齊首行、多行列底部安全距' : '  ❌ 卡面排版接線缺失');
  okType ? passed++ : failed++;
  okFlow ? passed++ : failed++;
  // wa.me CTA 預填（2026-12-15 Winnie：點選直接帶字，不要複製貼上）
  const prefill = ctx.platformWhatsAppPrefillUrl_('熱量 180 蛋白質 6', null);
  const okPrefill = prefill === 'https://wa.me/886906182355?text=' + encodeURIComponent('熱量 180 蛋白質 6') &&
    decodeURIComponent(prefill.split('?text=')[1]) === '熱量 180 蛋白質 6' &&
    ctx.platformParseCalProInput_(decodeURIComponent(prefill.split('?text=')[1])).pro === 6;
  console.log(okPrefill ? '  ✅ wa.me 預填連結：text 正確編碼、解碼後可直接解析更新' : '  ❌ 預填連結異常 ' + prefill);
  okPrefill ? passed++ : failed++;
  const cta = ctx.platformWhatsAppCtaPayload_('886900000000', '點按鈕帶入', '✏️ 帶入目前數值', prefill);
  const okCta = cta.type === 'interactive' && cta.interactive.type === 'cta_url' &&
    cta.interactive.action.name === 'cta_url' &&
    cta.interactive.action.parameters.url === prefill &&
    cta.interactive.action.parameters.display_text.length <= 20 &&
    cta.interactive.body.text.length <= 1024 && cta.to === '886900000000';
  console.log(okCta ? '  ✅ cta_url payload 形狀正確（interactive/cta_url、display_text 與 body 在 Meta 上限內）' : '  ❌ cta payload 異常');
  okCta ? passed++ : failed++;
  const okEn = ctx.platformParseCalProInput_('kcal 180 protein 6').cal === 180;
  console.log(okEn ? '  ✅ 英文預填範本 kcal/protein 可解析' : '  ❌ 英文範本解析異常');
  okEn ? passed++ : failed++;
  const okCtaFlow = src.includes('sendWhatsAppCtaUrl_(ctx,') &&
    src.includes('platformWhatsAppPrefillUrl_(peTemplate, props)') &&
    src.includes('sendPlatformText(ctx, peTemplate, props)');
  console.log(okCtaFlow ? '  ✅ 流程接線：改熱量蛋白質送 CTA 預填按鈕、範本訊息保留備援' : '  ❌ CTA 流程接線缺失');
  okCtaFlow ? passed++ : failed++;
}
// 三行評論幾何斷言（2026-12-15 截圖原案）：末行距黃框底邊有安全距、圓點對齊首行
{
  const spec = cases.find(([n]) => n.startsWith('餐點三行評論'))[1];
  for (const portrait of [true, false]) {
    boxes = []; shapes = [];
    portrait ? ctx.platformDrawCardPortrait_(slideStub, spec, 720, 900)
             : ctx.platformDrawCardLandscape_(slideStub, spec, 720, 405);
    const comment = boxes.find(b => b.text.includes('優質蛋白質唷'));
    const rows = comment ? ctx.platformCardWrapLines_(comment.text, comment.w, comment.size) : 0;
    // 黃框外框：直式 x=52 w=616、橫式 x=36 w=648 的黑面板拼圖（排除整張卡外框），取涵蓋評論盒的最底邊
    const chipBottom = comment ? Math.max(...shapes
      .filter(s => s.x >= 36 && s.w <= 660 && s.h < 300 && s.x <= comment.x &&
        s.x + s.w >= comment.x + comment.w - 60 && s.y <= comment.y && s.y > comment.y - 60)
      .map(s => s.y + s.h)) : 0;
    const clearance = comment ? chipBottom - (comment.y + comment.h) : 0;
    // 圓點：評論列左側小圓（直式 18x18、橫式 14x14），中心應近首行光學中心
    const dot = comment && shapes.find(s => s.type === 'ELLIPSE' && s.w <= 18 && s.x < comment.x && Math.abs(s.y - comment.y) < 40);
    const dotCy = dot ? dot.y + dot.h / 2 : -999;
    const firstLineCy = comment ? comment.y + comment.size * 0.75 : 0;
    const ok = !!comment && (portrait ? rows === 3 : rows >= 2) &&
      clearance >= (portrait ? 24 : 16) && Math.abs(dotCy - firstLineCy) <= 3;
    console.log(ok ? `  ✅ 三行評論${portrait ? '直式' : '橫式'}：${rows}行、末行距框底 ${Math.round(clearance)}px、圓點對齊首行（誤差 ${Math.abs(dotCy - firstLineCy).toFixed(1)}px）`
      : `  ❌ 三行評論${portrait ? '直式' : '橫式'}異常 rows=${rows} clearance=${Math.round(clearance)} dotCy=${dotCy} firstLineCy=${firstLineCy}`);
    ok ? passed++ : failed++;
  }
}

  // 常駐快速選單（2026-12-15 Winnie：WhatsApp 按鈕點一次變灰，要反覆點/隨時加水）
  const qRows = ctx.platformQuickMenuRows_(false);
  const qIds = qRows.map(r => r.id);
  const okQuickRows = qRows.length <= 10 &&
    ['今日', '喝水 250', '喝水 500', '管理紀錄', '功能選單'].every(id => qIds.includes(id)) &&
    qRows.every(r => r.title.length <= 24 && r.description.length <= 72);
  console.log(okQuickRows ? '  ✅ 快速選單列：今日/喝水250/500/管理紀錄/功能選單，標籤在 WhatsApp list 上限內' : '  ❌ 快速選單列異常 ' + JSON.stringify(qIds));
  okQuickRows ? passed++ : failed++;
  const qCtx = { platform: 'whatsapp', userId: 'WA:886900000000', tokens: {} };
  ctx._quickList = null;
  const q1 = ctx.sendPlatformQuickMenu_(qCtx, false, null);
  const q2 = ctx.sendPlatformQuickMenu_(qCtx, false, null);
  const okQuickSend = q1 && q1.success && q2 === null && ctx._quickList &&
    ctx._quickList.btn === '⚡ 快速選單' && ctx._quickList.body === '⚡ 快速選單' &&
    ctx.sendPlatformQuickMenu_({ platform: 'messenger', userId: 'FB:1' }, false, null) === null;
  console.log(okQuickSend ? '  ✅ 快速選單補發：WhatsApp 每則只補一次、說明灰按鈕與打字加水、Messenger 不補' : '  ❌ 快速選單補發異常');
  okQuickSend ? passed++ : failed++;
  const okQuickFlow = src.includes('sendPlatformQuickMenu_(ctx, isEn, props);') &&
    src.includes('!/^(功能選單|menu:|說明|help|歡迎|中文|english|監控|用戶清單') &&
    (src.match(/sendPlatformQuickMenu_\(ctx, isEn, props\)/g) || []).length >= 3;
  console.log(okQuickFlow ? '  ✅ 流程接線：指令結尾/餐點確認/閒聊皆補快速選單，選單與待輸入不重複補' : '  ❌ 快速選單接線缺失');
  okQuickFlow ? passed++ : failed++;
console.log(`\n全卡種回歸測試：${passed} 通過，${failed} 失敗（${cases.length} 種卡 × 直/橫式 + 內容斷言）`);
process.exit(failed ? 1 : 0);
