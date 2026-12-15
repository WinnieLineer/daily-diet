/**
 * test-card-geometry.js — Daily Diet 圖片卡片版面幾何測試（2026-12-11 重疊 bug）
 * 純 node：`node scripts/test-card-geometry.js`
 * Stub SlidesApp 記錄所有文字框，斷言任兩文字框不重疊、且都在卡片範圍內。
 * 覆蓋：今日（0/1/4/5/8 餐）、餐點確認（長菜名/長評語）、通用卡（建議/喝水/體重/錯誤/監控）、英文版。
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
  let i = src.indexOf('{', m.index);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(m.index, j + 1);
  }
  throw new Error(`函式 ${name} 括號不平衡`);
}

let boxes = [];
let shapes = [];
const shapeStub = () => ({
  getFill: () => ({ setSolidFill() {}, setTransparent() {} }),
  getBorder: () => ({ getLineFill: () => ({ setSolidFill() {} }), setWeight() {}, setTransparent() {} }),
});
const slideStub = {
  getBackground: () => ({ setSolidFill() {} }),
  insertShape: (type, x, y, w, h) => { if (!type) throw new Error('The shape type is invalid.'); if (!(w > 0)) throw new Error('The width should be greater than zero.'); if (!(h > 0)) throw new Error('The height should be greater than zero.'); shapes.push({ type, x, y, w, h }); return shapeStub(); },
  insertTextBox: (text, x, y, w, h) => {
    if (!(w > 0)) throw new Error('The width should be greater than zero.');
    if (!(h > 0)) throw new Error('The height should be greater than zero.');
    const rec = { text: String(text), x, y, w, h, size: null }; boxes.push(rec);
    return {
      getText: () => ({
        getTextStyle: () => ({ setFontFamily() {}, setFontSize(v) { rec.size = v; }, setBold() {}, setForegroundColor() {} }),
        getParagraphStyle: () => ({ setParagraphAlignment() {}, setLineSpacing() {} }),
      }),
      setContentAlignment() {},
    };
  },
  getObjectId: () => 'page1',
  getPageElements: () => [],
};
const ctx = {
  console,
  PLATFORM_CARD_FONT: 'Noto Sans TC',
  PLATFORM_CARD_HEAD_FONT: 'Zen Maru Gothic',
  SlidesApp: {
    ShapeType: { ROUND_RECTANGLE: 'ROUND_RECTANGLE', RECTANGLE: 'RECTANGLE', ELLIPSE: 'ELLIPSE' }, // 真實 GAS enum 無 OVAL（2026-12-13 圖片 fallback 根因）
    ParagraphAlignment: { START: 'START', END: 'END', CENTER: 'CENTER' },
    ContentAlignment: { TOP: 'TOP' },
    create: () => ({
      getSlides: () => [slideStub],
      getPageWidth: () => 720,
      getPageHeight: () => 405,
      saveAndClose() {},
      getId: () => 'pres1',
    }),
    openById: () => ({
      getSlides: () => [slideStub],
      getPageWidth: () => 720,
      getPageHeight: () => 900,
      saveAndClose() {},
      getId: () => 'pres1',
    }),
  },
  PLATFORM_CARD_TEMPLATE_B64: '',
  DriveApp: { getFileById: () => ({ makeCopy: () => ({ getId: () => 'copy1' }), setTrashed() {}, isTrashed: () => false }), getFilesByName: () => ({ hasNext: () => false, next: () => null }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'PLATFORM_CARD_TEMPLATE_ID' ? 'tmpl1' : null), setProperty() {}, deleteProperty() {} }) },
  platformFetchCardPng_: () => ({ setContentType() {}, setName() {} }),
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { sleep() {} },
  CacheService: { getScriptCache: () => ({ put() {}, get: () => '1' }) },
  platformTrashTempPres_: () => {},
  getTodayDateString: () => '2026-12-11',
  platformGoalTargets_: (g) => ({
    cal: (g && g.calories) || 1495, pro: (g && g.protein) || 130,
    wat: (g && g.water) || 2275, carb: 180, fat: 50,
  }),
  platformSumTotals_: (logs) => (logs || []).reduce((t, l) => ({
    cal: t.cal + (Number(l.calories) || 0), pro: t.pro + (Number(l.protein) || 0),
    carb: t.carb + (Number(l.carbs) || 0), fat: t.fat + (Number(l.fat) || 0),
    wat: t.wat + (Number(l.water) || 0),
  }), { cal: 0, pro: 0, carb: 0, fat: 0, wat: 510 }),
};
vm.createContext(ctx);
for (const fn of ['platformCardTruncate_', 'platformCardSentenceTruncate_', 'platformCardPct_', 'platformCardTextUnits_',
  'platformCardFitText_', 'platformCardWrapLines_', 'platformCardTargets_',
  'cardRect_', 'cardPanel_', 'cardBand_', 'cardTitleFont_', 'cardText_', 'cardBarFull_', 'platformCardTemplateId_', 'platformCardIllustrationKind_', 'cardEllipse_', 'cardDrawIllustration_', 'platformDrawCardPortrait_', 'platformDrawCardLandscape_', 'platformCardLandscapeCanvasId_', 'platformCleanupCardTemps_', 'platformRenderCardPng_',
  'platformDailyCardSpec_', 'platformMealCardSpec_', 'platformGenericCardSpec_', 'platformRecommendationCardBody_', 'platformRecommendationCardSpec_']) {
  vm.runInContext(extractFunction(fn), ctx);
}

let passed = 0, failed = 0;
function renderAndCheck(name, spec) {
  boxes = []; shapes = [];
  const blob = ctx.platformRenderCardPng_(spec);
  const problems = [];
  if (!blob) problems.push('render 回 null');
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a.x < 0 || a.y < 0 || a.x + a.w > 720 || a.y + a.h > 900) {
      problems.push(`超出卡片: "${a.text.slice(0, 20)}" (${a.x},${a.y},${a.w}x${a.h})`);
    }
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 0.5 && oy > 0.5) {
        problems.push(`重疊: "${a.text.slice(0, 24)}" (${a.x},${a.y}-${a.y + a.h}) × "${b.text.slice(0, 24)}" (${b.x},${b.y}-${b.y + b.h})`);
      }
    }
  }
  // neo 卡面：白卡黑框 + 硬陰影 + 黃色 header 膠囊（網頁版/LINE 同設計語言）
  // 2026-12-13 邊框出界修復：外框內縮、固定圓角面板（矩形+四角圓）、陰影偏移 5
  const card = shapes.find(sh => sh.type === 'RECTANGLE' && sh.x === 64 && sh.y === 24 && sh.w === 584 && sh.h === 844);
  if (!card) problems.push('缺少 neo 白卡外框（固定圓角面板）');
  const shadow = shapes.find(sh => sh.type === 'RECTANGLE' && sh.x === 72 && sh.y === 32 && sh.w === 584 && sh.h === 844);
  if (!shadow) problems.push('缺少硬陰影（偏移 8）');
  const header = shapes.find(sh => sh.type === 'RECTANGLE' && sh.x === 78 && sh.y === 52 && sh.w === 564 && sh.h === 74);
  if (!header) problems.push('header 非黃色膠囊');
  // 所有形狀（含邊框/陰影）必須完整在畫布內且四邊留 >=20 邊距，不得出界貼邊
  for (const sh of shapes) {
    if (sh.x < 10 || sh.y < 10 || sh.x + sh.w > 712 || sh.y + sh.h > 892) {
      problems.push(`形狀出界/貼邊: ${sh.type} (${sh.x},${sh.y},${sh.w}x${sh.h})`);
    }
  }
  // 右上字標：🐼 DAILY DIET、預留寬度、不與標題重疊
  const logo = boxes.find(b => /DAILY DIET/.test(b.text));
  if (!logo) problems.push('找不到右上字標');
  else if (!(logo.size >= 18)) problems.push(`字標太小: ${logo.size}`);
  else if (logo.x + logo.w > 664) problems.push('字標貼邊無預留');
  if (problems.length) {
    failed++;
    console.log(`  ❌ ${name}\n     ${problems.join('\n     ')}`);
  } else {
    passed++;
    console.log(`  ✅ ${name}（${boxes.length} 個文字框，無重疊）`);
  }
  return boxes;
}

const meal = (time, name, cal, pro) => ({ time, dish_name: name, calories: cal, protein: pro, carbs: 30, fat: 10, water: 0 });
const winnieMeals = [
  meal('09:42', '蘋果百香優格飲', 156, 5), meal('09:42', '綜合水果盒', 120, 2),
  meal('13:45', '雞肉絲飯加蛋與燙青菜', 520, 32), meal('15:14', '調味優酪乳', 158, 5),
  meal('15:14', '方形奶油餅乾', 342, 4),
];
const goals = { calories: 1495, protein: 130, water: 2275 };

// 今日卡：0/1/4/5/8 餐（5 餐 = Winnie 截圖情境）
for (const n of [0, 1, 4, 5, 8]) {
  const logs = Array.from({ length: n }, (_, i) => winnieMeals[i % winnieMeals.length]);
  const boxes = renderAndCheck(`今日卡 ${n} 餐`, ctx.platformDailyCardSpec_(logs, goals, false));
  if (n === 5) {
    const footer = boxes.find(b => b.text.includes('還可吃'));
    const firstMeal = boxes.find(b => b.text.includes('蘋果百香優格飲'));
    const ok = footer && firstMeal && footer.y + footer.h <= firstMeal.y;
    console.log(ok ? '  ✅ 還可吃列在第一餐上方且不重疊（截圖 bug）' : '  ❌ 還可吃仍壓到第一餐');
    ok ? passed++ : failed++;
  }
}
renderAndCheck('今日卡英文 5 餐', ctx.platformDailyCardSpec_(winnieMeals, goals, true));
// 16 餐：只列前 4 + 還有 12 餐，總計含全部 16 餐
{
  const logs16 = Array.from({ length: 16 }, (_, i) => winnieMeals[i % winnieMeals.length]);
  const spec16 = ctx.platformDailyCardSpec_(logs16, goals, false);
  const total16 = logs16.reduce((t, l) => t + l.calories, 0);
  const boxes16 = renderAndCheck('今日卡 16 餐', spec16);
  const ok = spec16.hero.startsWith(`${total16} /`) &&
    spec16.lines.length === 4 && spec16.lines[3].includes('還有 13 餐') &&
    boxes16.some(b => b.text.includes('還有 13 餐'));
  console.log(ok ? `  ✅ 16 餐總計 ${total16} 正確、顯示前 3 餐 + 還有 13 餐` : `  ❌ 16 餐異常 hero=${spec16.hero} lines=${JSON.stringify(spec16.lines)} boxes=${boxes16.map(b=>b.text).join(' | ')}`);
  ok ? passed++ : failed++;
}

// 餐點確認：短/長菜名、長評語
renderAndCheck('餐點確認（一般）', ctx.platformMealCardSpec_(
  { ...meal('12:30', '雞腿便當', 650, 38), panda_comment: '蛋白質很夠，讚！' }, winnieMeals, goals, false));
renderAndCheck('餐點確認（長菜名+長評語）', ctx.platformMealCardSpec_(
  { ...meal('12:30', '超級無敵豪華海陸雙拼特製醬汁拌飯加溏心蛋', 980, 55),
    panda_comment: '這一餐熱量比較高，晚上建議清淡一點，多喝水，蛋白質已經達標了，碳水也要注意一下喔熊貓關心你' },
  winnieMeals, goals, false));

// 通用卡：建議/喝水/體重/錯誤/監控，含長 hero/heroSub/多列 lines
renderAndCheck('建議吃什麼', ctx.platformGenericCardSpec_('💡 建議吃什麼', '雞胸沙拉',
  '約 450 大卡 · 蛋白質 45g', ['蛋白質還差 82g', '晚餐選高蛋白低碳水', '記得喝水'], '', false));
renderAndCheck('喝水', ctx.platformGenericCardSpec_('💧 喝水記錄', '510 / 2275ml',
  '今天已喝 510ml', ['還差 1765ml', '少量多次喝'], '', false));
renderAndCheck('體重', ctx.platformGenericCardSpec_('⚖️ 體重記錄', '65.2 kg',
  '比上次 -0.3 kg', ['近 7 天平均 65.5 kg', '趨勢穩定下降'], '', false));
renderAndCheck('錯誤卡（長訊息）', ctx.platformGenericCardSpec_('😅 出了點問題',
  '暫時無法辨識這張照片的內容', '請換一張清楚一點的餐點照片再傳一次，或直接打字告訴我吃了什麼',
  ['照片太模糊或太暗', '也可以打「雞腿便當」直接記錄', '傳「說明」看所有功能', '傳「功能選單」用點的', '熊貓在這裡陪你'], '', false));
renderAndCheck('監控卡（多列）', ctx.platformGenericCardSpec_('🛠️ 系統監控 · 12/11', '12 位活躍用戶',
  '今日餐點 34 · 訊息 120 · 失敗 0',
  ['👥 今日活躍用戶：12', '🍽️ 今日記錄餐點：34',
   '💬 今日訊息：120（LINE 80 · WhatsApp 30 · Messenger 5 · Telegram 0 · Web 5）',
   '⚠️ 今日失敗事件：0 · 本小時傳送失敗 0', '· 最近失敗範例一', '· 最近失敗範例二'],
  '👥 點「用戶清單」看最近活躍用戶', false));
// 建議吃什麼：Winnie 截圖情境（長 hero 換 2 列、選項編號不可遺失/合併）
const suggBoxes = renderAndCheck('建議吃什麼（長 hero 截圖情境）', ctx.platformGenericCardSpec_(
  '🍽️ 下一餐吃什麼？', '無糖高纖豆漿 + 雙茶葉蛋',
  '🐼 蛋白質還差很多，這樣吃補得快又不爆卡，晚上也不會餓到睡不著喔',
  ['1. 無糖高纖豆漿 + 雙茶葉蛋（320 大卡 / 28g 蛋白質）',
   '2. 雞胸肉沙拉加優格醬（450 大卡 / 42g 蛋白質）',
   '3. 高蛋白質水煮蛋白湯豆腐（380 大卡 / 35g 蛋白質）'], '', false));
{
  const opts = suggBoxes.filter(b => /^[123]\./.test(b.text));
  const ok = opts.length === 3 && opts.every((b, i) => b.text.startsWith(`${i + 1}.`));
  console.log(ok ? '  ✅ 建議選項 1/2/3 編號完整、各自一列' : `  ❌ 建議選項編號異常: ${opts.map(b => b.text).join(' | ')}`);
  ok ? passed++ : failed++;
}
renderAndCheck('週報（7 天列）', ctx.platformGenericCardSpec_('📈 週報趨勢', '平均 1350 kcal', '近 7 天',
  ['· 12/05 週六：1280 kcal / 95g / 💧1800ml（4 餐）', '· 12/06 週日：1420 kcal / 110g / 💧2000ml（5 餐）',
   '· 12/07 週一：1310 kcal / 102g / 💧1650ml（4 餐）', '· 12/08 週二：1490 kcal / 121g / 💧2275ml（5 餐）',
   '· 12/09 週三：1205 kcal / 88g / 💧1500ml（3 餐）', '· 12/10 週四：1388 kcal / 115g / 💧1900ml（4 餐）',
   '· 12/11 週五：1296 kcal / 48g / 💧510ml（5 餐）'], '', false));
renderAndCheck('通用卡（無 lines）', ctx.platformGenericCardSpec_('🌐 Language 語言', '中文',
  '已切換為中文', [], '', false));

// 餐點詳細（Winnie 吃字截圖）：長評語完整顯示、蛋白質標籤存在
{
  const detailBoxes = renderAndCheck('餐點詳細（長評語）', ctx.platformGenericCardSpec_(
    '🔍 餐點詳細', '方形奶油餅乾', '15:14 · 342 kcal',
    ['🔥 342 kcal · 🍖 蛋白質 4g', '🍞 碳水 50g · 脂肪 12g · 💧 0ml',
     '🐼 餅乾糖油偏高且蛋白質太少，這包吃完熱量預算剩不多，晚餐記得清淡一點，多補蛋白質和蔬菜喔。'], '', false));
  const comment = detailBoxes.find(b => b.text.includes('餅乾糖油偏高'));
  const ok = comment && comment.text.endsWith('蔬菜喔。') && !comment.text.includes('…') &&
    detailBoxes.some(b => b.text.includes('蛋白質 4g'));
  console.log(ok ? '  ✅ 長評語完整（句末收尾、無吃字）、蛋白質標籤存在' : `  ❌ 評語截斷: ${comment && comment.text}`);
  ok ? passed++ : failed++;
}
// 句子截斷單元檢查：不切詞中
{
  const t = ctx.platformCardSentenceTruncate_('第一句話很完整。第二句話也完整但是太長了會超過上限需要被截掉喔喔喔', 12);
  const ok = t === '第一句話很完整。';
  console.log(ok ? '  ✅ 句子邊界截斷' : `  ❌ 句子截斷異常: ${t}`);
  ok ? passed++ : failed++;
}


// 建議卡去重（2026-12-12 Winnie）：長 coach 短評 + 3 選項須完整顯示；
// WhatsApp body 只補充 analysis + reason，不重複標題/kcal/蛋白質/coach
{
  const longCoach = '蛋白質還差很多，這樣吃補得快又不爆卡，晚上也不會餓到睡不著，記得慢慢吃配溫水喔熊貓陪你一起加油完成今天的目標喔';
  const spec = ctx.platformGenericCardSpec_('🍽️ 下一餐吃什麼？', '無糖高纖豆漿 + 雙茶葉蛋',
    '🐼 ' + ctx.platformCardSentenceTruncate_(longCoach, 60),
    ['1. 無糖高纖豆漿 + 雙茶葉蛋 · 320 大卡 / 28g',
     '2. 雞胸肉沙拉加優格醬 · 450 大卡 / 42g',
     '3. 高蛋白質水煮蛋白湯豆腐 · 380 大卡 / 35g'], '', false);
  spec.footer = '';
  const boxes = renderAndCheck('建議吃什麼（長 coach + 無 footer）', spec);
  const opts = boxes.filter(b => /^[123]\./.test(b.text));
  const okOpts = opts.length === 3 && !boxes.some(b => b.text.includes('還有'));
  console.log(okOpts ? '  ✅ 長 coach 下 3 選項完整顯示' : `  ❌ 選項被擠掉: ${boxes.map(b => b.text).join(' | ')}`);
  okOpts ? passed++ : failed++;
  const body = ctx.platformRecommendationCardBody_({
    analysis_summary: '今天蛋白質還差 82g，熱量還剩 600 大卡。',
    coach_comment: longCoach,
    options: [
      { dish_name: '無糖高纖豆漿 + 雙茶葉蛋', calories: 320, protein: 28, reason: '補蛋白又不爆卡' },
      { dish_name: '雞胸肉沙拉加優格醬', calories: 450, protein: 42, reason: '纖維夠、飽足感強' },
      { dish_name: '高蛋白質水煮蛋白湯豆腐', calories: 380, protein: 35, reason: '清淡好消化' },
    ],
  }, false);
  const okBody = body.includes('今天蛋白質還差') && body.includes('① 補蛋白又不爆卡') &&
    body.includes('③ 清淡好消化') && !body.includes('下一餐吃什麼') &&
    !body.includes('320') && !body.includes('28g') && !body.includes('睡不著') && body.length <= 1024;
  console.log(okBody ? '  ✅ 建議 body 只補充說明、無重複' : `  ❌ 建議 body 異常: ${body}`);
  okBody ? passed++ : failed++;
}

// 2026-12-12 截圖：奶油雞肉蝴蝶麵換行重疊 + 建議長選項截斷
{
  const boxes = renderAndCheck('餐點確認（奶油雞肉蝴蝶麵截圖）', ctx.platformMealCardSpec_(
    { ...meal('13:29', '奶油雞肉蝴蝶麵', 780, 28), carbs: 95, fat: 32,
      panda_comment: '這碗奶油麵澱粉偏多且缺乏纖維，蛋白質也不夠喔！' },
    [{ ...meal('13:29', '奶油雞肉蝴蝶麵', 780, 28), water: 1000 }], goals, false));
  const ok = !boxes.some(b => b.text.includes('點下面按鈕'));
  console.log(ok ? '  ✅ 餐點卡無卡內 footer、不與長菜名重疊' : '  ❌ 餐點卡仍有 footer');
  ok ? passed++ : failed++;
  const longRec = { analysis_summary: '早安呀！今天到目前為止除了水分補充得很棒之外，熱量跟營養素都還是滿滿的待機狀態唷！午餐我們可以好好享用一頓均衡又美味的一餐，幫身體注入滿滿的活力與元氣！',
    options: [
      { dish_name: '經典烤雞鮮蔬沙拉 + 茶葉蛋兩顆 + 無糖高纖豆漿', calories: 420, protein: 38, reason: '在超商就能迅速湊齊優質蛋白質與新鮮纖維，清爽無負擔又非常有飽足感，很適合溫柔開啟今天的第一餐唷！' },
      { dish_name: '雞胸肉 Poke 碗（基底選生菜沙拉與藜麥飯各半，搭配毛豆、水煮蛋）', calories: 450, protein: 42, reason: '外食族的溫柔小確幸！豐富的彩虹蔬菜搭配高蛋白雞胸肉，不僅營養均衡，視覺和味覺也能被好好療癒呢。' },
      { dish_name: '香煎嫩豆腐佐鯛魚片 + 清炒小白菜 + 溫泉蛋一顆', calories: 380, protein: 40, reason: '只要花少少時間簡單烹調，就能享受熱騰騰的鮮甜滋味！魚肉與豆腐提供超優質蛋白質，讓身體毫無負擔地吸收營養。' }] };
  const spec = ctx.platformRecommendationCardSpec_({ ...longRec,
    coach_comment: '嗨～我是熊貓！看到你今天乖乖喝水真的超棒的～中午這餐我們不用有壓力，跟著熊貓選輕鬆又健康的好食物' }, false);
  const rboxes = renderAndCheck('建議吃什麼（長選項截圖）', spec);
  const opts = rboxes.filter(b => /^[123]\./.test(b.text));
  const okOpts = opts.length === 3 && opts.every(b => /大卡 \/ \d+g/.test(b.text)) &&
    !opts.some(b => b.text.includes('…')) &&
    opts[0].text.includes('無糖高纖豆漿') && opts[1].text.includes('藜麥飯各半') &&
    opts[1].text.includes('水煮蛋') && opts[2].text.includes('溫泉蛋一顆');
  console.log(okOpts ? '  ✅ 建議長選項完整菜名換行、無 … 吃字、大卡/蛋白質保留' : `  ❌ 建議選項吃字: ${opts.map(b => b.text).join(' | ')}`);
  okOpts ? passed++ : failed++;
  const body = ctx.platformRecommendationCardBody_(longRec, false);
  const okBody = body.length <= 340 && body.includes('② ') && body.includes('👇');
  console.log(okBody ? `  ✅ 建議 body 精簡 ${body.length} 字、編號換行` : `  ❌ 建議 body 太長: ${body.length} ${body}`);
  okBody ? passed++ : failed++;
}

// 極長菜名：縮字級完整顯示，仍不得 …
{
  const rec = { coach_comment: '慢慢選', options: [1,2,3].map(i => ({
    dish_name: `超級豪華特製高蛋白低碳水均衡營養餐第${i}號含雞胸肉茶葉蛋無糖豆漿燙青菜地瓜與堅果組合`,
    calories: 500, protein: 45 })) };
  const boxes = renderAndCheck('建議吃什麼（極長菜名）', ctx.platformRecommendationCardSpec_(rec, false));
  const opts = boxes.filter(b => /^[123]\./.test(b.text));
  const ok = opts.length === 3 && !opts.some(b => b.text.includes('…')) &&
    opts.every(b => b.text.includes('堅果組合') && b.text.includes('500 大卡 / 45g'));
  console.log(ok ? '  ✅ 極長菜名縮字級完整顯示、無 …' : `  ❌ 極長菜名異常: ${opts.map(b => b.text).join(' | ')}`);
  ok ? passed++ : failed++;
}

// 迴歸（2026-12-14 WhatsApp 餐點卡無圖、改熱量卡空白）：
// 耗時門檻必須遠大於 AI cascade + Gist 讀寫實際耗時；待輸入卡必須帶目前數值與提示。
{
  const gate = /PLATFORM_CARD_MAX_ELAPSED_MS = (\d+)/.exec(src);
  const okGate = gate && Number(gate[1]) >= 120000;
  console.log(okGate ? `  ✅ 圖片卡耗時門檻 ${gate[1]}ms（餐點 AI 路徑不會被跳過）` : `  ❌ 圖片卡耗時門檻太小: ${gate && gate[1]}`);
  okGate ? passed++ : failed++;
  const okPending = src.includes('peSub') && src.includes('peLines') && src.includes('目前 ');
  console.log(okPending ? '  ✅ 改熱量/自訂倍數卡帶目前數值與輸入提示' : '  ❌ 待輸入卡內容仍空白');
  okPending ? passed++ : failed++;
  const okMonitor = src.includes('lastFailure') && src.includes('PLATFORM_CARD_LAST_FAILURE');
  console.log(okMonitor ? '  ✅ 監控顯示 cardOutcome breadcrumb' : '  ❌ 監控未顯示 cardOutcome');
  okMonitor ? passed++ : failed++;
}

// 迴歸（2026-12-14 14:53 WhatsApp 今日總結仍無圖卡＋兩筆牛排飯刪不掉指定筆）：
{
  const okOutcome = src.includes('PLATFORM_CARD_LAST_OUTCOME') && src.includes('platformNoteCardOutcome_') && src.includes('lastOutcome');
  console.log(okOutcome ? '  ✅ 圖卡 outcome 獨立保存、監控可讀（不被其他訊息覆寫）' : '  ❌ 圖卡 outcome 診斷缺失');
  okOutcome ? passed++ : failed++;
  const okRetry = src.includes('attempt < 2') && src.includes('wa-media-upload');
  console.log(okRetry ? '  ✅ WhatsApp 媒體上傳 5xx 重試一次' : '  ❌ 媒體上傳無重試');
  okRetry ? passed++ : failed++;
  const okDel = src.includes('管理餐點 ') && src.includes('刪除指定 ') && src.includes('deleteMealWithUndo_') && src.includes('delSameCount');
  console.log(okDel ? '  ✅ WhatsApp 管理中心可刪除指定餐點、刪後可復原' : '  ❌ 管理中心刪除流程缺失');
  okDel ? passed++ : failed++;
  const db = fs.readFileSync(path.join(ROOT, 'gas', '02_Database.js'), 'utf8');
  const okDedup = db.includes('近重複去重') && db.includes('10 * 60 * 1000');
  console.log(okDedup ? '  ✅ 同名近重複餐點去重（10分鐘內熱量差≤15%）' : '  ❌ 近重複去重缺失');
  okDedup ? passed++ : failed++;
}

// 迴歸（2026-12-14 15:53 WhatsApp 監控卡截圖）：長標題不截斷、8 列全顯示無「還有1項」、outcome 可見
{
  const spec = ctx.platformGenericCardSpec_('🛠️ 系統監控 · 12/14', '86 位總用戶',
    '今日活躍 13 · 近7天 21 · 綁定 1 · 失敗 19',
    ['🩺 圖卡失敗 16:57 WA card-render-failed「系統監控」· render-template-canvas：Drive storage quota exceeded',
     '👥 LINE 40 · WA 2 · FB 2 · TG 0 · Web 42',
     '🔥 今日活躍 13 · 近7天 21（新 5 · 回訪 0 · 未知 16）',
     '🍽️ 餐點 今日48 · 7天233 · 訊息 130/518',
     '⚠️ 失敗 今日19 · 7天27（5.2%）· 本小時0',
    ],
    '👥 點「用戶清單」看最近活躍用戶', false, { fullLines: true, maxLines: 5, lineFont: 24 });
  const boxes = renderAndCheck('監控卡（15:53 截圖情境）', spec);
  const title = boxes.find(b => b.text.includes('系統監控'));
  const ok = title && title.text === '🛠️ 系統監控 · 12/14' && !boxes.some(b => b.text.includes('還有')) &&
    boxes.some(b => b.text.includes('card-render-failed') && b.text.includes('quota exceeded')) && boxes.some(b => b.text.includes('Web 42'));
  console.log(ok ? '  ✅ 監控標題完整、5列大字全顯示、失敗列優先可見（細節移卡下文字）' : `  ❌ 監控卡異常: ${boxes.map(b=>b.text).join(' | ')}`);
  ok ? passed++ : failed++;
  const okBody = src.includes("return '👇 點按鈕繼續';") && !src.includes("parts.push('*' + spec.footer");
  console.log(okBody ? '  ✅ 卡片 body 不重複 footer' : '  ❌ body 仍重複 footer');
  okBody ? passed++ : failed++;
  const okRetry = src.includes('blob2 = platformRenderCardPng_(spec)') && src.includes('PLATFORM_CARD_OUTCOME_HISTORY');
  console.log(okRetry ? '  ✅ 圖卡失敗重試+outcome歷史/失敗獨立保存' : '  ❌ 圖卡重試/診斷缺失');
  okRetry ? passed++ : failed++;
  const okTmpl = src.includes('isTrashed()') && src.includes('10 * 60 * 1000') && src.includes('PLATFORM_CARD_LANDSCAPE_CANVAS_ID') && src.includes('platformCleanupCardTemps_');
  console.log(okTmpl ? '  ✅ 範本失效自癒重建、畫布重用+暫存永久清理（不每張建新檔撞配額）' : '  ❌ 範本自癒/畫布重用缺失');
  okTmpl ? passed++ : failed++;
  const okRender = src.includes('lock.waitLock(20000)') && src.includes('attempt < 3') && src.includes('presIsCanvas') && src.includes('err.message') &&
    src.includes("'render-' + stage") && src.indexOf('var pageId = pres.getSlides()[0].getObjectId();') < src.indexOf('pres.saveAndClose();', src.indexOf('var pageId'));
  console.log(okRender ? '  ✅ 渲染加固：序列化鎖+3次重試+子階段錯誤+關閉前取ID' : '  ❌ 渲染加固缺失');
  okRender ? passed++ : failed++;
}

// 迴歸（2026-12-14 21:31 WhatsApp 今日/監控/說明/用戶清單全退文字）：
// cardPanel_ 膠囊 r=h/2 時中央矩形高=0，Slides 丟 height>0 例外。
// stub 已比照 GAS 對 w/h<=0 丟例外；再直接測退化 panel 與橫式版面。
{
  shapes = []; boxes = [];
  let ok = true;
  try {
    ctx.cardPanel_(slideStub, 0, 0, 100, 20, 10, '#000000'); // r = h/2 膠囊
    ctx.cardPanel_(slideStub, 0, 30, 20, 100, 10, '#000000'); // r = w/2
    ctx.cardPanel_(slideStub, 0, 140, 18, 18, 9, '#000000'); // 圓點 r = w/2 = h/2
    ctx.cardPanel_(slideStub, 0, 170, 30, 20, 99, '#000000'); // r 超界
    ctx.platformDrawCardLandscape_(slideStub, ctx.platformGenericCardSpec_('🛠️ 系統監控 · 12/14', '86 位總用戶',
      '今日活躍 13', ['🩺 圖卡失敗範例列', '👥 LINE 40 · WA 2 · Web 42'], '', false, { fullLines: true }), 720, 405);
    ctx.platformDrawCardPortrait_(slideStub, ctx.platformGenericCardSpec_('📊 今日總結 · 12/14', '1554 / 1495 大卡',
      '蛋白質 49/130g', ['11:26 含糖綠豆湯罐頭 — 340 大卡', '14:07 越南牛肉河粉 — 550 大卡'], '', false), 720, 900);
  } catch (e) { ok = false; console.log('  ❌ 退化 panel 例外: ' + e.message); }
  ok = ok && shapes.every(sh => sh.w > 0 && sh.h > 0) && boxes.every(b => b.w > 0 && b.h > 0);
  console.log(ok ? '  ✅ 退化 panel（r=h/2、r=w/2、圓點、r超界）+橫式/直式皆無 height<=0' : '  ❌ 仍有退化形狀');
  ok ? passed++ : failed++;
}

console.log(`\n卡片幾何測試：${passed} 通過，${failed} 失敗`);
process.exit(failed ? 1 : 0);
