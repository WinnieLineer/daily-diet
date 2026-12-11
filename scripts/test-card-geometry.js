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
  getFill: () => ({ setSolidFill() {} }),
  getBorder: () => ({ getLineFill: () => ({ setSolidFill() {} }), setWeight() {}, setTransparent() {} }),
});
const slideStub = {
  getBackground: () => ({ setSolidFill() {} }),
  insertShape: (type, x, y, w, h) => { shapes.push({ type, x, y, w, h }); return shapeStub(); },
  insertTextBox: (text, x, y, w, h) => {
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
};
const ctx = {
  console,
  PLATFORM_CARD_FONT: 'Noto Sans TC',
  SlidesApp: {
    ShapeType: { ROUND_RECTANGLE: 'ROUND_RECTANGLE', RECTANGLE: 'RECTANGLE' },
    ParagraphAlignment: { START: 'START', END: 'END', CENTER: 'CENTER' },
    ContentAlignment: { TOP: 'TOP' },
    create: () => ({
      getSlides: () => [slideStub],
      getPageWidth: () => 720,
      getPageHeight: () => 405,
      saveAndClose() {},
      getId: () => 'pres1',
    }),
  },
  platformFetchCardPng_: () => ({ setContentType() {}, setName() {} }),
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
  'cardRect_', 'cardBand_', 'cardText_', 'platformRenderCardPng_',
  'platformDailyCardSpec_', 'platformMealCardSpec_', 'platformGenericCardSpec_']) {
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
    if (a.x < 0 || a.y < 0 || a.x + a.w > 720 || a.y + a.h > 405) {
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
  // 滿版：header 色帶貼齊頂邊全寬；不得有浮在內側的圓角外框
  const header = shapes.find(sh => sh.type === 'RECTANGLE' && sh.x === 0 && sh.y === 0 && sh.w === 720);
  if (!header) problems.push('header 非滿版色帶');
  const insetFrame = shapes.find(sh => sh.type === 'ROUND_RECTANGLE' && sh.w >= 690 && sh.h >= 370);
  if (insetFrame) problems.push('仍有內側圓角外框');
  // 右上 logo：字級 >=22、預留寬度、不與標題重疊（重疊已由上方檢查涵蓋）
  const logo = boxes.find(b => /熊貓教練|Panda Coach/.test(b.text));
  if (!logo) problems.push('找不到右上 logo');
  else if (!(logo.size >= 22)) problems.push(`logo 字級太小: ${logo.size}`);
  else if (logo.x + logo.w > 720 - 16) problems.push('logo 貼邊無預留');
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
    spec16.lines.length === 5 && spec16.lines[4].includes('還有 12 餐') &&
    boxes16.some(b => b.text.includes('還有 12 餐'));
  console.log(ok ? `  ✅ 16 餐總計 ${total16} 正確、顯示前 4 餐 + 還有 12 餐` : `  ❌ 16 餐異常 hero=${spec16.hero} lines=${JSON.stringify(spec16.lines)} boxes=${boxes16.map(b=>b.text).join(' | ')}`);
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
  '📊 完整後台見訊息連結', false));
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

console.log(`\n卡片幾何測試：${passed} 通過，${failed} 失敗`);
process.exit(failed ? 1 : 0);
