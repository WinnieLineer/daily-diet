/**
 * test-ai-service.js — Daily Diet 審計修復（2026-12-11，Track A）最小測試
 *
 * 純 node，無新依賴：`node scripts/test-ai-service.js`
 * 覆蓋：
 *  (i)   模型清單只含 canonical 經驗證名稱、長度維持（6–8 個，不縮短）
 *  (ii)  cascade 預算/退避邏輯（純函式 + 原始碼靜態驗證）
 *  (iii) 空白/被攔截回應驗證（finishReason / 空文字 / blockReason 皆判失敗）
 * 另含：JSON 解析保護、auth 偵測、Web AI HMAC fail-closed、前端 15s 超時
 *        與 syncService 失敗記錄的靜態驗證。
 *
 * 退出碼：全部通過為 0，任一失敗為 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI_SERVICE = path.join(ROOT, 'gas', '03_AiService.js');
const CONFIG = path.join(ROOT, 'gas', '00_Config.js');
const CODE = path.join(ROOT, 'gas', 'Code.js');
const GEMINI_JS = path.join(ROOT, 'src', 'lib', 'gemini.js');
const SYNC_JS = path.join(ROOT, 'src', 'lib', 'syncService.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  ❌ ${name}${extra ? ' — ' + extra : ''}`);
  }
}

function read(p) {
  return fs.readFileSync(p, 'utf8');
}

// ---- 從 03_AiService.js 擷取純函式（brace matching），在 vm 內求值 ----
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`找不到函式 ${name}`);
  let i = src.indexOf('{', m.index);
  let depth = 0;
  const start = m.index;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`函式 ${name} 大括號不平衡`);
}

const aiSrc = read(AI_SERVICE);
const sandbox = { console };
vm.createContext(sandbox);
for (const fn of [
  'extractAndParseJson',
  'parseRetryDelayMs',
  'computeBackoffMs',
  'validateGeminiResponse',
  'isEmptyMealResult',
  'isAuthFatalError',
]) {
  vm.runInContext(extractFunction(aiSrc, fn), sandbox);
}
const {
  extractAndParseJson,
  parseRetryDelayMs,
  computeBackoffMs,
  validateGeminiResponse,
  isEmptyMealResult,
  isAuthFatalError,
} = sandbox;

// ---- 模型清單解析小工具 ----
function parseModelArray(src, constName) {
  const re = new RegExp(`const ${constName}\\s*=\\s*(?:[A-Z_]+\\.slice\\(\\)|\\[([\\s\\S]*?)\\])`);
  const m = re.exec(src);
  if (!m) return null;
  if (m[1] === undefined) return 'slice'; // ADVICE = CANONICAL_GEMINI_MODELS.slice()
  return m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

const CANONICAL = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-3-flash',
  'gemini-2.5-flash-lite',
];
const DEPRECATED = [
  'gemini-3.5-flash',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-3.7-flash',
];
const isDeprecatedName = (m) => DEPRECATED.includes(m);

console.log('\n(i) 模型清單：只含經驗證名稱、長度維持');
{
  const cfg = read(CONFIG);
  const canonical = parseModelArray(cfg, 'CANONICAL_GEMINI_MODELS');
  check('00_Config CANONICAL 清單等於 canonical 7 個', JSON.stringify(canonical) === JSON.stringify(CANONICAL), JSON.stringify(canonical));
  const text = parseModelArray(cfg, 'TEXT_GEMINI_MODELS');
  check('TEXT 清單 6 個、無已棄用名稱', Array.isArray(text) && text.length === 6 && !text.some(isDeprecatedName), JSON.stringify(text));
  const vision = parseModelArray(cfg, 'VISION_GEMINI_MODELS');
  check('VISION 清單 7 個、無已棄用名稱', Array.isArray(vision) && vision.length === 7 && !vision.some(isDeprecatedName), JSON.stringify(vision));
  const advice = parseModelArray(cfg, 'ADVICE_GEMINI_MODELS');
  check('ADVICE 改用 CANONICAL.slice()（7 個）', advice === 'slice');
  const audio = parseModelArray(cfg, 'AUDIO_GEMINI_MODELS');
  check('AUDIO 清單 8 個、保留 gemini-3.5-transcribe、無已棄用名稱',
    Array.isArray(audio) && audio.length === 8 && audio.includes('gemini-3.5-transcribe') && !audio.some(isDeprecatedName),
    JSON.stringify(audio));
  check('00_Config 無任何已棄用模型字串', !DEPRECATED.some((d) => new RegExp(`'${d}'`).test(cfg)));
  check('03_AiService.js 無任何已棄用模型字串', !DEPRECATED.some((d) => new RegExp(`'${d}'`).test(aiSrc)));
  check('03_AiService.js 所有模型字面量皆為 canonical 或 gemini-3.5-transcribe（無手寫雜牌清單）',
    (() => {
      const allowed = new Set([...CANONICAL, 'gemini-3.5-transcribe']);
      const found = [...aiSrc.matchAll(/'(gemini-[a-z0-9.-]+)'/g)].map((m) => m[1]);
      const bad = found.filter((m) => !allowed.has(m));
      return found.length > 0 && bad.length === 0;
    })());
  const fe = read(GEMINI_JS);
  const feModels = parseModelArray(fe, 'GEMINI_MODELS');
  check('前端 GEMINI_MODELS 與 canonical 7 個一致', JSON.stringify(feModels) === JSON.stringify(CANONICAL), JSON.stringify(feModels));
  const code = read(CODE);
  check('Code.js testGeminiConnection 改用 3.5-flash-lite + 3.8-flash',
    /testModels = \['gemini-3\.5-flash-lite', 'gemini-3\.8-flash'\]/.test(code));
  check('00_Config 註明 gemini-3.1-flash-lite 2027-05-07 退役再查核',
    /gemini-3\.1-flash-lite 預定 2027-05-07 退役/.test(cfg));
}

console.log('\n(ii) Cascade 預算 / 退避邏輯');
{
  // 純函式：retryDelay 解析
  check('parseRetryDelayMs("3s") = 3000', parseRetryDelayMs({ error: { details: [{ retryDelay: '3s' }] } }) === 3000);
  check('parseRetryDelayMs("1200ms") = 1200', parseRetryDelayMs({ error: { details: [{ retryDelay: '1200ms' }] } }) === 1200);
  check('parseRetryDelayMs 無 details = null', parseRetryDelayMs({ error: {} }) === null);
  check('parseRetryDelayMs 無 errObj = null', parseRetryDelayMs(null) === null);
  // 純函式：退避計算（500ms × 次數，上限 2s；retryDelay 優先但同樣封頂）
  check('computeBackoffMs(0) = 500', computeBackoffMs(0, null) === 500);
  check('computeBackoffMs(1) = 1000', computeBackoffMs(1, null) === 1000);
  check('computeBackoffMs(9) 封頂 2000', computeBackoffMs(9, null) === 2000);
  check('computeBackoffMs retryDelay 1200 優先', computeBackoffMs(0, 1200) === 1200);
  check('computeBackoffMs retryDelay 9000 封頂 2000', computeBackoffMs(0, 9000) === 2000);
  // 靜態驗證：預算在嘗試之間與退避後都有檢查、真的有 sleep
  check('cascade 含 Utilities.sleep(backoffMs)', aiSrc.includes('Utilities.sleep(backoffMs)'));
  check('cascade 在迴圈開頭檢查 isBudgetExceeded()', /for \(let m = 0;[\s\S]{0,400}?if \(isBudgetExceeded\(\)\)/.test(aiSrc));
  check('cascade 退避等待後再檢查 isBudgetExceeded()', /Utilities\.sleep\(backoffMs\);[\s\S]{0,300}?if \(isBudgetExceeded\(\)\)/.test(aiSrc));
  check('cascade 無金鑰回傳 { success: false }（code NO_API_KEY），不再 throw',
    /code: 'NO_API_KEY'/.test(aiSrc) && !/throw new Error\('GEMINI_API_KEY 尚未設定/.test(aiSrc));
  check('cascade 有模型無關 400 fast-fail（fatalPayloadError）', aiSrc.includes('fatalPayloadError'));
  check('cascade 剔除今日已耗盡模型（getTodayExhaustedModels + healthy 過濾）',
    aiSrc.includes('getTodayExhaustedModels') && aiSrc.includes('dynamicModels.filter(function(m) { return !exhaustedMap[m]; })'));
  check('cascade 例外分支檢查配額/auth（keyHadQuotaFailure / keyAuthFailed）',
    /catch \(err\) \{[\s\S]{0,900}?keyHadQuotaFailure = true/.test(aiSrc) &&
    /catch \(err\) \{[\s\S]{0,900}?keyAuthFailed = true/.test(aiSrc));
}

console.log('\n(iii) 空白 / 被攔截回應驗證');
{
  const okResp = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"dish_name":"滷肉飯"}' }] } }] };
  check('STOP + 有文字 = ok', validateGeminiResponse(okResp).ok === true);
  check('空 candidates = EMPTY 失敗', validateGeminiResponse({ candidates: [] }).ok === false &&
    validateGeminiResponse({ candidates: [] }).status === 'EMPTY');
  check('無 candidates 欄位 = EMPTY 失敗', validateGeminiResponse({}).status === 'EMPTY');
  check('空文字 = EMPTY 失敗', validateGeminiResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '   ' }] } }] }).status === 'EMPTY');
  check('finishReason SAFETY = BLOCKED 失敗', validateGeminiResponse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'x' }] } }] }).status === 'BLOCKED');
  check('finishReason MAX_TOKENS = BLOCKED 失敗', validateGeminiResponse({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'x' }] } }] }).status === 'BLOCKED');
  check('finishReason RECITATION = BLOCKED 失敗', validateGeminiResponse({ candidates: [{ finishReason: 'RECITATION', content: { parts: [{ text: 'x' }] } }] }).status === 'BLOCKED');
  check('promptFeedback.blockReason = BLOCKED 失敗', validateGeminiResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'x' }] } }], promptFeedback: { blockReason: 'SAFETY' } }).status === 'BLOCKED');
  check('cascade 成功分支使用 validateGeminiResponse', aiSrc.includes('validateGeminiResponse(data)'));
  check('isEmptyMealResult：無菜名且營養全 0 = 空餐點', isEmptyMealResult({ calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 }) === true);
  check('isEmptyMealResult：有菜名 = 非空', isEmptyMealResult({ dish_name: '滷肉飯', calories: 0, protein: 0 }) === false);
  check('isEmptyMealResult：無菜名但有熱量 = 非空', isEmptyMealResult({ calories: 350 }) === false);
  check('isEmptyMealResult：__parseError = 空', isEmptyMealResult({ __parseError: true }) === true);
  check('呼叫端有空餐點守衛（analyzeMeal / Full 皆 throw）',
    (aiSrc.match(/isEmptyMealResult\(parsed\)/g) || []).length >= 1 &&
    (aiSrc.match(/isEmptyMealResult\(parsedObj\)/g) || []).length >= 2);
}

console.log('\n其他：JSON 解析保護 / Auth 偵測 / Web AI HMAC / 前端超時 / 同步失敗記錄');
{
  const bad = extractAndParseJson('not json at all {{{');
  check('extractAndParseJson 壞 JSON 回傳 __parseError + __raw（不拋錯）', bad && bad.__parseError === true && typeof bad.__raw === 'string' && bad.__raw.length > 0);
  const good = extractAndParseJson('```json\n{"a": 1}\n```');
  check('extractAndParseJson 正常 JSON（含 markdown fence）仍解析', good && good.a === 1);
  check('isAuthFatalError：API_KEY_INVALID（小寫比對）', isAuthFatalError(400, 'API key not valid. API_KEY_INVALID', { error: { status: 'INVALID_ARGUMENT' } }) === true);
  check('isAuthFatalError：PERMISSION_DENIED 狀態', isAuthFatalError(403, 'forbidden', { error: { status: 'PERMISSION_DENIED' } }) === true);
  check('isAuthFatalError：billing 關鍵字', isAuthFatalError(403, 'Billing account not configured', null) === true);
  check('isAuthFatalError：一般 400 不算 auth', isAuthFatalError(400, 'Invalid image data', null) === false);
  check('verifyWebAIRequest 無硬編碼預設 secret（fail-closed）',
    !aiSrc.includes('DD_WEB_AI_SECURE_KEY_2026') && /WEB_AI_SECRET 尚未設定/.test(aiSrc));
  check('verifyWebAIRequest 改用 HMAC-SHA256', (aiSrc.match(/computeHmacSha256Signature/g) || []).length >= 2);
  check('verifyWebAIRequest 空 catch 已修復（fail-closed + console.error）',
    !/catch \(err\) \{\}/.test(aiSrc) && /Nonce\/頻率檢查發生異常/.test(aiSrc));
  check('mintWebAiToken 存在（v2 HMAC 權杖）', /function mintWebAiToken/.test(aiSrc) && /v2\.\$\{timestamp\}/.test(aiSrc));
  const fe = read(GEMINI_JS);
  check('前端已無 WEB_AI_SECRET 常數', !/const WEB_AI_SECRET/.test(fe));
  check('前端 callGeminiDirect 有 AbortController + 15s 超時',
    fe.includes('new AbortController()') && fe.includes('GEMINI_PER_MODEL_TIMEOUT_MS = 15000'));
  check('前端 callGasProxy 先索取 mint 權杖（createSignedWebAIPayload）',
    fe.includes('await createSignedWebAIPayload(data)') && fe.includes('action=mintWebAiToken'));
  const sync = read(SYNC_JS);
  check('syncService 無裸 no-cors fetch（只剩 helper 內 1 處）',
    (sync.match(/mode: 'no-cors'/g) || []).length === 1 && sync.includes('fireAndForgetSync'));
  check('syncService 失敗會記錄 localStorage + dispatch sync-failed 事件',
    sync.includes('daily_diet_last_sync_failure') && sync.includes("status: 'sync-failed'"));
  check('Code.js setMaintainerCredentials 只寫 MAINTAINER_PASS',
    !/setProperty\('MAINTAINER_PASSWORD'/.test(read(CODE)));
}

console.log(`\n結果：${passed} 通過，${failed} 失敗`);
if (failed > 0) {
  console.log('失敗項目：');
  failures.forEach((f) => console.log(`  - ${f}`));
  process.exit(1);
}
console.log('全部通過 ✅');
