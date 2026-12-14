/**
 * test-admin-monitor.js — 管理員監控/用戶清單測試
 * 純 node：`node scripts/test-admin-monitor.js`
 * 覆蓋：遮罩、Winnie 管理員身分自癒、非管理員拒絕、綁定帳號、統計彙總、
 * 空資料、大量用戶分頁、後台 URL 不出現在純文字、指令解析。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src09 = fs.readFileSync(path.join(ROOT, 'gas', '09_PlatformMessaging.js'), 'utf8');
const src07 = fs.readFileSync(path.join(ROOT, 'gas', '07_Webhook.js'), 'utf8');
const src10 = fs.readFileSync(path.join(ROOT, 'gas', '10_TelegramMessaging.js'), 'utf8');
const src04 = fs.readFileSync(path.join(ROOT, 'gas', '04_LineMessaging.js'), 'utf8');

function extractFunction(src, name) {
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

function fmtDate(d, _tz, pattern) {
  const p = (n) => String(n).padStart(2, '0');
  // 測試固定以台北時間呈現：輸入 Date 以 UTC 建構時 +8 小時
  const t = new Date(d.getTime() + 8 * 3600000);
  return pattern
    .replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1))
    .replace('dd', p(t.getUTCDate())).replace('HH', p(t.getUTCHours()))
    .replace('mm', p(t.getUTCMinutes())).replace('ss', p(t.getUTCSeconds()));
}

function makeProps(initial = {}) {
  const store = { ...initial };
  return {
    store,
    getProperty: (k) => (k in store ? store[k] : null),
    setProperty: (k, v) => { store[k] = String(v); },
    deleteProperty: (k) => { delete store[k]; },
    getProperties: () => ({ ...store }),
  };
}

const cacheStore = {};
const ctx = {
  console,
  MASTER_ADMIN_LINE_SUFFIX: '497c66',
  ADMIN_DASHBOARD_URL: 'https://example.test/?view=admin',
  ADMIN_LOG_SCAN_ROWS: 5000,
  ADMIN_USER_PAGE_SIZE: 8,
  Utilities: {
    formatDate: fmtDate,
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest: (_alg, s) => [...crypto.createHash('sha256').update(String(s)).digest()]
      .map((b) => (b > 127 ? b - 256 : b)),
  },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => cacheStore[k] || null,
      put: (k, v) => { cacheStore[k] = String(v); },
      remove: (k) => { delete cacheStore[k]; },
    }),
  },
  PropertiesService: { getScriptProperties: () => makeProps() },
  SpreadsheetApp: { openById: () => { throw new Error('no sheet in test'); } },
  getTodayDateString: () => '2026-12-14',
  platformGetSendHealth_: () => ({
    hourFailures: 1, lastRun: { time: '2026-12-14 07:00:00', platform: 'line', stage: 'done' },
    tokensConfigured: { whatsapp: true, messenger: true },
  }),
};
vm.createContext(ctx);
for (const fn of [
  'platformBytesToHex_', 'platformHashKey_',
  'platformCardTruncate_', 'platformCardSentenceTruncate_', 'platformGenericCardSpec_',
  'isAdminIdentity_', 'adminPlatformOf_', 'adminIsGenericUserId_', 'adminMaskId_',
  'adminSafeNickname_', 'adminParseLogTime_', 'adminIsMealLogType_', 'adminIsFailureLogType_',
  'adminActivityKey_', 'touchUserActivity_', 'adminReadLogRows_', 'adminCollectUsers_',
  'adminDateMinusDays_', 'buildAdminMonitorStats_', 'adminPlatformCountsText_',
  'adminMonitorLines_', 'adminMonitorCardLines_', 'adminMonitorDetailText_', 'adminMonitorText_', 'parseAdminCommand_', 'buildAdminUserList_',
  'adminUserListText_', 'adminMonitorActions_', 'adminUserListActions_',
  'generateAdminLoginToken_', 'adminDashboardUrlWithToken_', 'adminMonitorCardSpec_',
]) vm.runInContext(extractFunction(src09, fn), ctx);
vm.runInContext(extractFunction(src10, 'telegramInlineKeyboard_'), ctx);
ctx.platformMainActions_ = () => [{ id: '今日', title: '今日', payload: '今日' }];

let passed = 0, failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; console.log(`  ❌ ${name} ${extra}`); }
}

// 遮罩
check('WhatsApp 只露末四碼', ctx.adminMaskId_('WA:886912345678') === '••••5678');
check('LINE 只露末四碼', ctx.adminMaskId_('U0123456789abcdef0123456789abcd') === '••••abcd');
check('暱稱含完整手機被遮罩', !ctx.adminSafeNickname_('小明 0912345678', 'WA:886912345678').includes('0912345678'));
check('暱稱等於完整 ID 時改用遮罩代稱', !ctx.adminSafeNickname_('WA:886912345678', 'WA:886912345678').includes('8869'));

// 管理員身分：Winnie LINE（尾碼）+ 綁定後 dataUserId 為 client id、ADMIN prop 未設定
{
  const props = makeProps({});
  const winnieLine = 'U' + 'a'.repeat(26) + '497c66';
  check('Winnie LINE 身分自癒認出（綁定 client id 情境）',
    ctx.isAdminIdentity_(winnieLine, 'client_abc123', props) === true);
  check('自癒後 ADMIN_LINE_USER_ID 已寫入', props.store.ADMIN_LINE_USER_ID === winnieLine);
  check('綁定到管理員主帳號的 WhatsApp 可用',
    ctx.isAdminIdentity_('WA:886900000000', winnieLine, props) === true);
  check('非管理員 LINE 被拒', ctx.isAdminIdentity_('U' + 'b'.repeat(32), 'client_xyz', props) === false);
  check('非管理員 WhatsApp 被拒', ctx.isAdminIdentity_('WA:886911111111', 'WA:886911111111', props) === false);
  const noAdmin = makeProps({});
  check('ADMIN 未設定且非 Winnie 尾碼一律拒絕',
    ctx.isAdminIdentity_('U' + 'c'.repeat(32), 'U' + 'c'.repeat(32), noAdmin) === false);
}

// 指令解析
check('監控指令', ctx.parseAdminCommand_('監控').type === 'monitor');
check('用戶清單分頁指令', ctx.parseAdminCommand_('用戶清單 3').page === 3);
check('/users 指令', ctx.parseAdminCommand_('/users 2').page === 2);
check('一般餐點文字不是 admin 指令', ctx.parseAdminCommand_('雞腿便當') === null);

// 統計彙總 + 用戶清單（假資料）
{
  const lineId = 'U' + '1'.repeat(32);
  const waId = 'WA:886912345678';
  const webId = 'client_test123';
  const allProps = {
    [`USER_GIST_${lineId}`]: 'gist1',
    [`USER_GIST_${waId}`]: 'gist2',
    [`USER_GIST_${webId}`]: 'gist3',
    [`USER_NAME_${waId}`]: '阿花',
    [`ACCOUNT_LINK_${waId}`]: webId,
    LOG_SHEET_ID: '',
  };
  // firstSeen 確定新用戶（近 7 天）
  const actKey = ctx.adminActivityKey_(lineId);
  allProps[actKey] = JSON.stringify({
    firstSeen: '2026-12-13 10:00:00', firstObserved: '2026-12-13 10:00:00',
    lastSeen: '2026-12-14 07:00:00', platform: 'LINE',
  });
  const rows = [
    ['2026-12-10 09:00:00', '訪客', webId, 'Web同步餐點', '', '', ''],
    ['2026-12-13 10:00:00', 'LINE 用戶', lineId, '照片辨識', '', '', ''],
    ['2026-12-14 06:30:00', '阿花', waId, '文字辨識', '', '', ''],
    ['2026-12-14 06:40:00', '阿花', waId, '傳送失敗', '', '', ''],
    ['2026-12-14 07:00:00', 'LINE 用戶', lineId, '文字辨識', '', '', ''],
  ];
  const users = ctx.adminCollectUsers_(allProps, rows);
  const wa = users.find((u) => u.platform === 'WhatsApp');
  check('彙總：WhatsApp 遮罩/暱稱/綁定', wa.maskedId === '••••5678' && wa.nickname === '阿花' && wa.boundToMain);
  check('彙總：餐點數只計辨識類', wa.meals === 1 && wa.messages === 2);
  check('彙總：排序最近活動優先', users[0].platform === 'LINE');
  const web = users.find((u) => u.platform === 'Web');
  check('彙總：主帳號顯示綁定平台數', web.linkedPlatformCount === 1);

  // buildAdminMonitorStats_ 需要 Sheet；以 stub 取代 adminReadLogRows_
  const saved = ctx.adminReadLogRows_;
  ctx.adminReadLogRows_ = () => ({ rows, truncated: false, earliest: rows[0][0], latest: rows.at(-1)[0], available: true });
  const stats = ctx.buildAdminMonitorStats_(makeProps(allProps));
  check('統計：總用戶 3', stats.totalUsers === 3, JSON.stringify(stats.usersByPlatform));
  check('統計：今日活躍 2 / 近7天 3', stats.activeUsers === 2 && stats.active7d === 3);
  check('統計：近7天新 1、首見未知 2', stats.new7d === 1 && stats.unknownFirst7d === 2);
  check('統計：失敗率', stats.failures7d === 1 && stats.failureRate7d === 20);
  const text = ctx.adminMonitorText_(stats);
  check('監控純文字不含後台 URL', !text.includes('view=admin') && !text.includes('http'));
  const spec = ctx.adminMonitorCardSpec_(stats);
  check('監控卡 lines ≤8 且每列 ≤56 字', spec.lines.length <= 8 && spec.lines.every((l) => l.length <= 56),
    JSON.stringify(spec.lines.map((l) => l.length)));
  check('監控卡不含後台 URL', !JSON.stringify(spec).includes('http'));
  const list = ctx.buildAdminUserList_(makeProps(allProps), 1);
  const listText = ctx.adminUserListText_(list);
  check('用戶清單不含完整手機/ID', !listText.includes('886912345678') && !listText.includes(lineId));
  check('用戶清單含遮罩與綁定狀態', listText.includes('••••5678') && listText.includes('已綁定主帳號'));
  ctx.adminReadLogRows_ = saved;
}

// 空資料
{
  const saved = ctx.adminReadLogRows_;
  ctx.adminReadLogRows_ = () => ({ rows: [], truncated: false, earliest: '', latest: '', available: true });
  const stats = ctx.buildAdminMonitorStats_(makeProps({}));
  check('空資料統計不崩潰', stats.totalUsers === 0 && stats.activeUsers === 0 && stats.failureRate7d === 0);
  const list = ctx.buildAdminUserList_(makeProps({}), 5);
  check('空清單頁碼安全', list.page === 1 && list.totalPages === 1 && ctx.adminUserListText_(list).includes('沒有'));
  ctx.adminReadLogRows_ = saved;
}

// 大量用戶分頁 + 長暱稱
{
  const allProps = {};
  const rows = [];
  for (let i = 0; i < 100; i++) {
    const id = 'client_user' + String(i).padStart(3, '0');
    allProps[`USER_GIST_${id}`] = 'g' + i;
    allProps[`USER_NAME_${id}`] = '超級長暱稱用戶第' + i + '號'.repeat(10);
    rows.push([`2026-12-14 0${i % 10}:00:00`, 'x', id, '文字辨識', '', '', '']);
  }
  const saved = ctx.adminReadLogRows_;
  ctx.adminReadLogRows_ = () => ({ rows, truncated: true, earliest: rows[0][0], latest: rows.at(-1)[0], available: true });
  const page1 = ctx.buildAdminUserList_(makeProps(allProps), 1);
  const page13 = ctx.buildAdminUserList_(makeProps(allProps), 13);
  check('100 用戶分頁 13 頁', page1.totalPages === 13 && page1.users.length === 8 && page13.users.length === 4);
  check('頁碼超界自動夾住', ctx.buildAdminUserList_(makeProps(allProps), 999).page === 13);
  const t = ctx.adminUserListText_(page1);
  check('清單文字長度可控（<3500）', t.length < 3500, String(t.length));
  ctx.adminReadLogRows_ = saved;
}

// Telegram URL 按鈕
{
  const kb = ctx.telegramInlineKeyboard_([{ title: '📊 開啟完整後台', payload: 'x', url: 'https://example.test/admin' }]);
  check('Telegram 後台 URL 按鈕', kb.inline_keyboard[0][0].url === 'https://example.test/admin');
}

// 原始碼層級：admin 指令安全攔截、不 fall through；後台 URL 只在按鈕
check('LINE 非管理員安全攔截回覆存在', src07.includes('這個指令僅供管理員使用，不會記錄餐點'));
check('平台非管理員安全攔截回覆存在', src09.includes('這個指令僅供管理員使用，不會記錄餐點'));
check('監控文字不再附純文字後台 URL', !src09.includes("完整後台：' + ADMIN_DASHBOARD_URL"));
check('WhatsApp CTA URL 按鈕存在', src09.includes("type: 'cta_url'"));
check('Messenger web_url 按鈕存在', src09.includes("type: 'web_url'"));
check('LINE 後台 URI 按鈕存在', src07.includes("label: '開啟完整後台'"));

// Flex 包裝回歸（2026-12-14：裸 bubble 被 LINE 拒絕，fallback 成飲食文案）
check('監控卡是合法 flex + altText', src07.includes("altText: 'Daily Diet 系統監控'"));
check('用戶清單卡是合法 flex + altText', src07.includes("altText: 'Daily Diet 用戶清單'"));
check('fallback 不再用飲食文案', !src04.includes(": '飲食紀錄已更新'"));
{
  const sent = [];
  ctx.UrlFetchApp = {
    fetch: (url, opts) => {
      sent.push({ url, payload: JSON.parse(opts.payload) });
      return { getResponseCode: () => 200, getContentText: () => '' };
    },
  };
  ctx.recordSystemLog = () => {};
  ctx.attachQuickReply = (m) => m;
  for (const fn of ['normalizeFlexMessage_', 'flexFallbackText_', 'replyFlexMessage']) {
    vm.runInContext(extractFunction(src04, fn), ctx);
  }
  // 監控卡形狀（已包裝）
  ctx.replyFlexMessage('tok', {
    type: 'flex', altText: 'Daily Diet 系統監控',
    contents: { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [] } },
  }, 'token', null, null);
  const m1 = sent.at(-1).payload.messages[0];
  check('送出監控卡為合法 flex 結構',
    m1.type === 'flex' && m1.altText === 'Daily Diet 系統監控' && m1.contents.type === 'bubble');
  check('監控卡 altText 不是飲食文案', !m1.altText.includes('飲食'));
  // 裸 bubble 防呆包裝
  ctx.replyFlexMessage('tok', {
    type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [] },
  }, 'token', null, null);
  const m2 = sent.at(-1).payload.messages[0];
  check('裸 bubble 自動包裝成 flex', m2.type === 'flex' && m2.contents.type === 'bubble' && !!m2.altText);
  check('裸 bubble fallback 文案不是飲食文案',
    ctx.flexFallbackText_({ type: 'bubble' }) === 'Daily Diet 訊息');
}

// 免 OTP 登入兌換路由（2026-12-14：前端 POST 兌換，但分支只在 doGet，
// LINE 按鈕點開永遠停在登入頁）
{
  const doPostIdx = src07.indexOf('function doPost(e)');
  const postBranchIdx = src07.indexOf("action === 'redeemAdminLoginToken'", doPostIdx);
  check('doPost 有 redeemAdminLoginToken 分支', doPostIdx > 0 && postBranchIdx > doPostIdx);
  check('doPost 分支讀 body adminToken',
    src07.slice(postBranchIdx, postBranchIdx + 220).includes('data?.adminToken'));

  ctx.ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
  };
  ctx.generateSessionToken = () => 'session-token-for-test';
  ctx.recordSystemLog = () => {};
  vm.runInContext(extractFunction(src09, 'platformHashKey_'), ctx);
  vm.runInContext(extractFunction(src07, 'redeemAdminLoginTokenResponse_'), ctx);
  const props = makeProps({ MAINTAINER_PASS: 'test-pass', MAINTAINER_USER: 'Winnie' });
  const goodToken = 'a'.repeat(64);
  cacheStore['ADMIN_LOGIN_TOKEN_' + ctx.platformHashKey_(goodToken)] = '1';
  const okRes = JSON.parse(ctx.redeemAdminLoginTokenResponse_(goodToken, props).text);
  check('有效 token 兌換成功免 OTP',
    okRes.status === 'ok' && okRes.authenticated === true && !!okRes.token);
  const reuseRes = JSON.parse(ctx.redeemAdminLoginTokenResponse_(goodToken, props).text);
  check('token 一次性，第二次兌換失敗', reuseRes.status === 'error');
  const badRes = JSON.parse(ctx.redeemAdminLoginTokenResponse_('b'.repeat(64), props).text);
  check('錯誤 token 兌換失敗', badRes.status === 'error' && !badRes.token);
  // WhatsApp 內建瀏覽器免登入（2026-12-14）：token 須在 App 清 URL 前捕獲
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.jsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'src/components/LogMonitorDashboard.jsx'), 'utf8');
  check('main.jsx 先行捕獲 adminToken 到 sessionStorage',
    mainSrc.includes("sessionStorage.setItem('dd_admin_token'") &&
    mainSrc.indexOf('dd_admin_token') < mainSrc.indexOf('createRoot'));
  check('App 清 URL 保留 adminToken', appSrc.includes('keepToken'));
  check('後台讀 sessionStorage token 兌換', dashSrc.includes("sessionStorage.getItem('dd_admin_token')"));
  check('WhatsApp CTA URL 帶 adminToken', src09.includes("ADMIN_DASHBOARD_URL + '&adminToken='"));
}


// 安全迴歸：ADMIN 已設定時，尾碼相同身分不得奪走管理員、不得覆寫 prop
{
  const realAdmin = 'U' + 'a'.repeat(26) + '497c66';
  const props = makeProps({ ADMIN_LINE_USER_ID: realAdmin });
  const impostor = 'U' + 'd'.repeat(26) + '497c66';
  check('ADMIN 已設定時尾碼相同身分被拒',
    ctx.isAdminIdentity_(impostor, impostor, props) === false);
  check('尾碼相同身分未覆寫 ADMIN_LINE_USER_ID',
    props.store.ADMIN_LINE_USER_ID === realAdmin);
  check('真正管理員仍通過',
    ctx.isAdminIdentity_(realAdmin, 'client_abc123', props) === true);
  // 推播/廣播 action 必須鑑權（曾無鑑權，任何人可全員廣播）
  for (const act of ['testAnnouncementPush', 'broadcastAnnouncementOfficial']) {
    const idx = src07.indexOf("action === '" + act + "'");
    check(act + ' 有 verifyAdminAccess 鑑權',
      idx > 0 && src07.slice(idx, idx + 320).includes('verifyAdminAccess(e, props, data)'));
  }
  check('GAS 無硬編碼完整管理員 LINE ID', !/U[0-9a-f]{32}/.test(src07 + src09));
}

// 廣播額度回報順序：先送廣播、再查額度，回報才含本次扣減
{
  const idx = src07.indexOf("action === 'broadcastAnnouncementOfficial'");
  const seg = src07.slice(idx, idx + 900);
  check('official 廣播先送後查額度',
    seg.indexOf('broadcastFlexMessage(flexMsg') > 0 &&
    seg.indexOf('broadcastFlexMessage(flexMsg') < seg.indexOf('getLineQuotaInfo(CHANNEL_ACCESS_TOKEN)'));
  check('broadcastAnnouncement 兩分支送後查額度附回應',
    (src07.match(/res\.quota = getLineQuotaInfo\(token\)/g) || []).length === 2);
}

console.log(`\n管理員監控測試：${passed} 通過，${failed} 失敗`);
process.exit(failed ? 1 : 0);
