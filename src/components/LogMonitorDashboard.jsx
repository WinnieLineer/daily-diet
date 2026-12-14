import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ShieldCheck, 
  Lock, 
  Unlock, 
  Eye, 
  EyeOff, 
  ArrowLeft, 
  RefreshCw, 
  Activity, 
  Zap, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  ExternalLink, 
  Search, 
  Clock, 
  User, 
  Database, 
  Cpu, 
  Layers, 
  FileSpreadsheet, 
  Copy, 
  Check, 
  Filter,
  BarChart3,
  Server,
  Globe,
  Smartphone,
  Laptop,
  ChevronRight,
  ChevronDown,
  Table as TableIcon,
  LayoutList,
  Terminal,
  Code,
  MapPin,
  ShieldAlert,
  Download,
  Flame,
  Award,
  Users,
  Sparkles,
  Trash2,
  KeyRound,
  Send,
  X,
  Megaphone,
  Radio,
  Camera
} from 'lucide-react';
import NeoButton from './NeoButton';
import ReplyHelperModal from './ReplyHelperModal';
import { setFounderStatus, isFounderUser } from '../lib/founderService';
import { updateAppFavicon } from '../lib/faviconService';

const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbxmQC8f0NxOKRAIuLTSTVC-Vinf9lmU0cnb1akR5oKUEYD-3h7XjFV8Zm_LPkv_kdQo/exec';
const DEFAULT_MAINTAINER_USER = 'Winnie';
const PERMANENT_TOKEN_KEY = 'daily_diet_maintainer_token_v2';
const CLIENT_INFO_KEY = 'daily_diet_maintainer_client_info';
const MAINTAINER_NAME_KEY = 'daily_diet_maintainer_name';

// 🆔 判斷字串是否為 GitHub Gist ID（20~40 位的十六進制字串，或以 gist 開頭）
export const isGistId = (str) => {
  if (!str) return false;
  const s = String(str).trim();
  return /^[0-9a-fA-F]{20,40}$/.test(s) || /^gist[-_]/i.test(s);
};

// 🗺️ 已知 Gist ID 對應之標準用戶名稱字典
export const KNOWN_GIST_NAMES = {};

// 🛑 需徹底過濾/刪除的異常用戶名判斷（支援精確與包含食物名、純數字、line_api等）
export const isInvalidUserName = (name) => {
  if (!name) return false;
  const s = String(name).trim();
  if (!s) return false;
  // 純數字（如 18, 19 等）
  if (/^\d+$/.test(s)) return true;
  // 精確符合或包含特定異常用戶名關鍵字
  if (
    s.includes('美式咖啡') ||
    s.includes('茶葉蛋') ||
    s.includes('珍珠豆花') ||
    s.includes('豆花刨冰') ||
    s.includes('綜合水果') ||
    s.includes('原萃綠茶') ||
    s.includes('蒜香炒空心菜') ||
    s.includes('清炒空心菜') ||
    s.includes('空心菜') ||
    s.includes('未檢測到食物') ||
    s === 'line_api' ||
    s.startsWith('line_api')
  ) {
    return true;
  }
  return false;
};

// 統一時間戳記格式化工具：保證所有日誌一律為 YYYY-MM-DD HH:mm:ss
const formatUnifiedTimestamp = (rawTime) => {
  if (!rawTime) return '';
  const str = String(rawTime).trim();
  // 若已經是標準 YYYY-MM-DD HH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(str)) {
    return str;
  }
  // 若缺少秒數 YYYY-MM-DD HH:mm
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$/.test(str)) {
    return `${str}:00`;
  }
  // 若僅有時間 HH:mm:ss 或 HH:mm（如 GAS recentErrors）
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(str)) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const parts = str.split(':');
    const hh = parts[0].padStart(2, '0');
    const min = parts[1].padStart(2, '0');
    const ss = (parts[2] || '00').padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
  }
  // 若為 ISO 8601 或可解析字串
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
  }
  return str;
};

// Helper to safely normalize log records (Supports both Object format and Array format from GAS)
const normalizeLog = (item) => {
  if (!item) return null;
  let raw = {};
  if (Array.isArray(item)) {
    raw = {
      time: item[0],
      userName: item[1],
      userId: item[2],
      type: item[3],
      input: item[4],
      aiResult: item[5],
      output: item[6],
      ip: item[7],
      location: item[8],
      device: item[9] || '',
      source: ''
    };
  } else {
    raw = { ...item };
  }

  const type = String(raw.type || raw.op || '系統操作');
  const userId = String(raw.userId || raw.rawUserId || '');
  const caller = String(raw.caller || raw.callerName || '');
  let userName = String(raw.userName || caller || raw.name || '');

  // 🛡️ 若 userName 是 Gist ID，絕不直接顯示為用戶名，依字典反查或 fallback
  if (isGistId(userName)) {
    userName = KNOWN_GIST_NAMES[userName.toLowerCase()] || (raw.name && !isGistId(raw.name) && raw.name !== 'default_user' ? raw.name : '');
  }

  // 🛑 若用戶名或識別碼為指定的無效/食物名稱，直接剔除該筆日誌
  if (
    isInvalidUserName(userName) || 
    isInvalidUserName(caller) || 
    isInvalidUserName(userId)
  ) {
    return null;
  }
  const inputStr = String(raw.input || raw.query || '');
  const aiResultStr = String(raw.aiResult || raw.nutrients || '');
  const outputStr = String(raw.output || raw.result || '');

  let ip = raw.ip || '';
  let location = raw.location || '';
  let device = raw.device || '';

  if (!ip && inputStr.includes('IP:')) {
    const ipMatch = inputStr.match(/IP:\s*([^\s·|,]+)/);
    if (ipMatch) ip = ipMatch[1];
  }
  if (!location && inputStr.includes('位置:')) {
    const locMatch = inputStr.match(/位置:\s*([^·|]+)/);
    if (locMatch) location = locMatch[1].trim();
  }
  if (!device) {
    const targetStr = aiResultStr.includes('OS:') ? aiResultStr : (inputStr.includes('OS:') ? inputStr : '');
    if (targetStr) {
      const devMatch = targetStr.match(/OS:\s*([^·|]+)(?:·\s*瀏覽器:\s*([^·|]+))?/);
      if (devMatch) {
        const osPart = devMatch[1]?.trim() || '';
        const browserPart = devMatch[2]?.trim() || '';
        device = [osPart, browserPart].filter(Boolean).join(' · ');
      } else {
        const fallbackMatch = targetStr.match(/OS:[^·|,]+/);
        if (fallbackMatch) device = fallbackMatch[0].trim();
      }
    }
  }

  // 決定來源通道 (LINE 智慧助理 vs Web 飲食管家 vs 系統核心)
  const rawSource = String(raw.source || '');
  const isWeb = 
    type.startsWith('Web') || 
    type.includes('維護者') || 
    location.includes('Web') || 
    rawSource.includes('Web') || 
    outputStr.includes('Web') ||
    userId === 'Maintainer' ||
    userId.startsWith('web_') ||
    isGistId(userId);

  const isLine = 
    !isWeb && (
      userId.startsWith('U') || 
      type.includes('LINE') || 
      location.includes('LINE') || 
      rawSource.includes('LINE') ||
      ['記餐', '喝水', '常用', '總結', '清單', '週報', '語言', '性格', '份量', '倍數', '手冊', '引導', '撤回'].some(t => type.includes(t))
    );

  let source = '⚡ 系統核心';
  let channel = 'System';
  if (isWeb) {
    source = '🌐 Web 飲食管家';
    channel = 'Web';
    if (!location || location === '-' || location.includes('Cloud')) {
      location = 'Web 飲食管家';
    }
  } else if (isLine) {
    source = '🟢 LINE 智慧助理';
    channel = 'LINE';
    if (!location || location === '-' || location.includes('Cloud')) {
      location = 'LINE 智慧助理';
    }
  } else {
    if (!location || location === '-') {
      location = 'Cloud 雲端核心';
    }
  }

  // 🛡️ 管理員/維護者統一標示為「管理員」
  const isAdminLog = userId === 'admin' || userId === 'Maintainer' || type.includes('管理員') || type.includes('維護者') || userName === 'admin' || userName === 'Maintainer';
  let finalUserName = userName;
  if (isAdminLog) {
    finalUserName = '管理員';
  } else if (isWeb || finalUserName.includes('(user)') || finalUserName.includes('(ient)')) {
    if (!finalUserName || ['Web 用戶', '用戶', '訪客', 'web_user', 'default_user', 'web_client', '用戶 (user)', '用戶 (ient)', '用戶 (Web)'].includes(finalUserName) || finalUserName.startsWith('用戶 (')) {
      if (userId && !userId.startsWith('U') && !isGistId(userId) && !['web_user', 'default_user', 'web_client', 'API-Gateway', 'unknown', 'user', 'ient', '用戶 (Web)', 'admin'].includes(userId)) {
        finalUserName = userId.startsWith('client_') ? `訪客 (${userId.replace('client_', '').slice(0, 4)})` : userId; // 用他的名字或優雅訪客代稱
      } else if (raw.name && !isGistId(raw.name) && raw.name !== 'default_user') {
        finalUserName = raw.name;
      } else if (isGistId(userId)) {
        finalUserName = KNOWN_GIST_NAMES[userId.toLowerCase()] || 'Web 用戶';
      } else {
        finalUserName = 'Web 用戶';
      }
    }
  }

  // 🛡️ 二次防護：絕不讓任何 Gist ID 或生硬的 client_ 隨機碼作為最終顯示的用戶名稱
  if (isGistId(finalUserName)) {
    finalUserName = KNOWN_GIST_NAMES[finalUserName.toLowerCase()] || (raw.name && !isGistId(raw.name) && raw.name !== 'default_user' ? raw.name : 'Web 用戶');
  } else if (finalUserName && finalUserName.startsWith('client_')) {
    finalUserName = `訪客 (${finalUserName.replace('client_', '').slice(0, 4)})`;
  }

  if (finalUserName === 'default_user' || !finalUserName) {
    finalUserName = isAdminLog ? '管理員' : (isWeb ? 'Web 用戶' : (isLine ? 'LINE 用戶' : '系統服務'));
  }

  const resolvedUserName = String(finalUserName || (isWeb ? 'Web 用戶' : (isLine ? 'LINE 用戶' : '系統服務'))).trim();
  if (isInvalidUserName(resolvedUserName)) {
    return null;
  }

  // 📸 提取餐點照片 ID (支援 LINE 訊息 ID 與 Web 照片庫 wp_ 開頭之識別碼)
  let photoMessageId = null;
  const photoPattern = /(?:ID:\s*|Message\s*ID:\s*)(wp_[0-9a-zA-Z_-]+|[0-9]{10,25})/i;
  const photoFallbackPattern = /ID:\s*(wp_[0-9a-zA-Z_-]+|[0-9]+)/i;
  const photoMatch = inputStr.match(photoPattern) || inputStr.match(photoFallbackPattern);
  if (photoMatch && photoMatch[1]) {
    photoMessageId = photoMatch[1];
  } else {
    const outMatch = outputStr.match(photoPattern) || outputStr.match(photoFallbackPattern);
    if (outMatch && outMatch[1]) {
      photoMessageId = outMatch[1];
    }
  }

  return {
    time: formatUnifiedTimestamp(raw.time),
    userName: resolvedUserName,
    userId: String(raw.rawUserId || raw.userId || 'user'),
    type: type,
    input: inputStr,
    aiResult: aiResultStr,
    output: outputStr,
    source,
    channel,
    ip,
    location,
    device,
    photoMessageId
  };
};

const safeGetStorage = (key) => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch (e) {
    return null;
  }
};

const safeSetStorage = (key, val) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
  } catch (e) {}
};

const safeRemoveStorage = (key) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch (e) {}
};

export default function LogMonitorDashboard({ onBack, lang = 'zh' }) {
  const isEn = lang === 'en';

  // 🔐 Permanent Pass Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return Boolean(safeGetStorage(PERMANENT_TOKEN_KEY));
  });
  const [permanentToken, setPermanentToken] = useState(() => {
    return safeGetStorage(PERMANENT_TOKEN_KEY) || '';
  });
  const [maintainerName, setMaintainerName] = useState(() => {
    return safeGetStorage(MAINTAINER_NAME_KEY) || '';
  });
  const [maintainerNameInput, setMaintainerNameInput] = useState(() => {
    return safeGetStorage(MAINTAINER_NAME_KEY) || '';
  });
  const [clientInfo, setClientInfo] = useState(() => {
    try {
      const raw = safeGetStorage(CLIENT_INFO_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  });

  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isShaking, setIsShaking] = useState(false);
  const [isRegisteringAudit, setIsRegisteringAudit] = useState(false);

  // 🔐 2FA / OTP Login States
  const [loginStep, setLoginStep] = useState('CREDENTIALS'); // 'CREDENTIALS' | 'OTP'
  const [otpInput, setOtpInput] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(300); // 5 minutes
  const [resendCooldown, setResendCooldown] = useState(0); // 60s cooldown
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('mai***@winnie-lin.space');
  const [otpSuccessMsg, setOtpSuccessMsg] = useState('');
  const otpInputRef = useRef(null);

  // 🐼 後台載入時啟用 Admin 特務熊貓 Favicon，離開時自動恢復
  useEffect(() => {
    updateAppFavicon(true);
    return () => {
      updateAppFavicon(false);
    };
  }, []);

  // 📢 LINE Official Broadcast & Push States (Encrypted Auth)
  const [showLineBroadcastModal, setShowLineBroadcastModal] = useState(false);
  const [broadcastTarget, setBroadcastTarget] = useState('TEST'); // 'TEST' | 'ALL'
  const [testTargetUserId, setTestTargetUserId] = useState(''); // 目標 LINE ID 由管理員手動填入，不硬編碼完整 ID
  const [broadcastType, setBroadcastType] = useState('FLEX'); // 'FLEX' | 'TEXT' | 'APOLOGY'
  const [customBroadcastText, setCustomBroadcastText] = useState('');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [broadcastConfirmArmed, setBroadcastConfirmArmed] = useState(false); // 頁面內兩段式確認（不用 window.confirm，自動化會自動取消原生對話框）
  const [broadcastResult, setBroadcastResult] = useState(null); // { status, message, details }
  const [lineQuota, setLineQuota] = useState(null); // { totalQuota, usedMessages, remainingMessages }
  const [isLoadingQuota, setIsLoadingQuota] = useState(false);

  // 🔑 Gemini API Key Management States
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [newGeminiKeyInput, setNewGeminiKeyInput] = useState('');
  const [isTestingGeminiKey, setIsTestingGeminiKey] = useState(false);
  const [isSavingGeminiKey, setIsSavingGeminiKey] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState(null);
  const [geminiActionFeedback, setGeminiActionFeedback] = useState(null);

  // 💌 VIP Reply Assistant States
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [replyModalData, setReplyModalData] = useState({
    email: '',
    name: '',
    type: 'sponsor',
    feedback: ''
  });

  const handleOpenReplyForLog = (log) => {
    if (!log) return;
    const fullText = `${log.input || ''} ${log.userName || ''} ${log.output || ''} ${log.userId || ''}`;
    const emailMatch = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const email = emailMatch ? emailMatch[0] : '';
    
    let type = 'feedback_general';
    const lowerText = fullText.toLowerCase();
    if (lowerText.includes('贊助') || lowerText.includes('轉帳') || lowerText.includes('支持') || lowerText.includes('vip') || lowerText.includes('sponsor')) {
      type = 'sponsor';
    } else if (lowerText.includes('gist') || lowerText.includes('pat') || lowerText.includes('backup') || lowerText.includes('同步') || lowerText.includes('token')) {
      type = 'gist_tech';
    }
    
    let feedbackText = log.input || '';
    if (feedbackText.includes('【用戶意見反饋】：')) {
      feedbackText = feedbackText.split('【用戶意見反饋】：')[1].split('【')[0].trim();
    }

    setReplyModalData({
      email,
      name: log.userName && !log.userName.includes('@') ? log.userName : (email ? email.split('@')[0] : '朋友'),
      type,
      feedback: feedbackText
    });
    setShowReplyModal(true);
  };

  // ⏱️ OTP Expiration Countdown (5 minutes)
  useEffect(() => {
    let timer = null;
    if (loginStep === 'OTP' && otpCountdown > 0) {
      timer = setInterval(() => {
        setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [loginStep, otpCountdown]);

  // ⏱️ Resend OTP Cooldown (60 seconds)
  useEffect(() => {
    let timer = null;
    if (loginStep === 'OTP' && resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [loginStep, resendCooldown]);

  // 📊 Dashboard Data States (⚡ 啟用 SWR 本地秒開快取，進頁面 0 毫秒呈現)
  const [rawLogs, setRawLogs] = useState(() => {
    try {
      const cached = safeGetStorage('dd_admin_cached_logs');
      return cached ? JSON.parse(cached) : [];
    } catch (e) {
      return [];
    }
  });
  const [aiQuota, setAiQuota] = useState(() => {
    try {
      const cached = safeGetStorage('dd_admin_cached_quota');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });
  const [sheetUrl, setSheetUrl] = useState('');
  const [lastMaintainerLogin, setLastMaintainerLogin] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [lastFetchedAt, setLastFetchedAt] = useState(() => {
    try {
      const t = safeGetStorage('dd_admin_last_fetch');
      return t ? new Date(Number(t)) : null;
    } catch (e) {
      return null;
    }
  });
  const [fetchError, setFetchError] = useState(null);

  // ⚙️ View & Filtering States
  const [retentionDays, setRetentionDays] = useState(7); // 🚀 預設留存 7 天（日常秒開黃金範圍），可切換 30 天/全量
  const [logLimit, setLogLimit] = useState(500); // 🚀 預設讀取上限 500 筆（極速載入且完全涵蓋日誌分析需求）
  const [viewMode, setViewMode] = useState('kibana'); // 'kibana' (table) or 'cards' (stream)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedActionType, setSelectedActionType] = useState('ALL');
  const [selectedUser, setSelectedUser] = useState('ALL');
  const [autoRefreshInterval, setAutoRefreshInterval] = useState(30); // 🚀 預設 30 秒自動更新（避免頻繁搶占 GAS 隊列），可切換 10s/關閉
  const [countdown, setCountdown] = useState(30);
  const [copiedId, setCopiedId] = useState(null);

  // 👥 Active & Heavy Users Analytics States
  const [userTierFilter, setUserTierFilter] = useState('ALL'); // 'ALL' | 'HEAVY' | 'ACTIVE' | 'TODAY' | 'FOUNDER'
  const [isUserHubExpanded, setIsUserHubExpanded] = useState(true);
  const [showAllPowerUsers, setShowAllPowerUsers] = useState(false);

  // 🎖️ 創始支持者 (Founder Supporters) 狀態與管理
  const [founderSupporters, setFounderSupporters] = useState({});
  const [isFounderModalOpen, setIsFounderModalOpen] = useState(false);
  const [editingFounder, setEditingFounder] = useState({ 
    id: '', 
    name: '', 
    email: '', 
    internalNote: '', 
    greeting: '', 
    number: '', 
    isFounder: true 
  });
  const [isSavingFounder, setIsSavingFounder] = useState(false);
  const [founderActionSuccess, setFounderActionSuccess] = useState('');
  const [applyToCurrentBrowser, setApplyToCurrentBrowser] = useState(true);

  // 檢查是否為創始支持者
  const checkIsFounder = (uId, uName, email) => {
    if (!founderSupporters || Object.keys(founderSupporters).length === 0) return null;
    const candidates = [uId, uName, email].filter(Boolean).map(s => String(s).trim());
    for (const c of candidates) {
      if (founderSupporters[c]) {
        const item = founderSupporters[c];
        return item._refKey && founderSupporters[item._refKey] ? founderSupporters[item._refKey] : item;
      }
    }
    return null;
  };

  // 已登記之創始支持者總數
  const founderCount = useMemo(() => {
    if (!founderSupporters) return 0;
    return Object.keys(founderSupporters).filter(k => !founderSupporters[k]._refKey).length;
  }, [founderSupporters]);

  // 開啟創始支持者登記/編輯彈窗
  const handleOpenFounderModal = (user = {}) => {
    const existing = checkIsFounder(user.userId || user.id, user.name, user.email) || (user.number || user.greeting ? user : null);
    setEditingFounder({
      id: existing?.id || user.userId || user.id || user.name || '',
      name: existing?.name || user.name || '',
      email: existing?.email || user.email || '',
      internalNote: existing?.internalNote || existing?.note || user.internalNote || user.note || '',
      greeting: existing?.greeting || user.greeting || '',
      number: existing?.number || user.number || '',
      isFounder: Boolean(existing?.tier === 'FOUNDER' || existing?.number || checkIsFounder(user.userId || user.id, user.name, user.email))
    });
    setFounderActionSuccess('');
    setIsFounderModalOpen(true);
  };

  // 儲存或取消創始支持者標記
  const handleSaveFounder = async (isFounderValue = true) => {
    if (!editingFounder.id && !editingFounder.name && !editingFounder.email) {
      alert(isEn ? 'Please provide at least Name, ID, or Email' : '請至少填寫一項用戶識別資訊（姓名、ID 或 Email）');
      return;
    }
    setIsSavingFounder(true);
    setFounderActionSuccess('');
    try {
      const activeToken = permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const payload = {
        action: 'saveFounderSupporter',
        token: activeToken,
        id: editingFounder.id || editingFounder.email || editingFounder.name,
        name: editingFounder.name,
        email: editingFounder.email,
        internalNote: editingFounder.internalNote,
        greeting: editingFounder.greeting,
        number: editingFounder.number,
        note: editingFounder.internalNote,
        isFounder: isFounderValue,
        user: maintainerName || DEFAULT_MAINTAINER_USER
      };

      const effectiveKey = payload.id;
      setFounderSupporters(prev => {
        const next = { ...prev };
        if (isFounderValue) {
          next[effectiveKey] = {
            id: effectiveKey,
            name: payload.name,
            email: payload.email,
            internalNote: payload.internalNote,
            greeting: payload.greeting,
            number: payload.number,
            note: payload.internalNote,
            tier: 'FOUNDER',
            badge: '🎖️ 創始支持者',
            addedAt: new Date().toLocaleString()
          };
          if (payload.email) next[payload.email] = { ...next[effectiveKey], _refKey: effectiveKey };
          if (payload.id && payload.id !== effectiveKey) next[payload.id] = { ...next[effectiveKey], _refKey: effectiveKey };
        } else {
          delete next[effectiveKey];
          if (payload.email) delete next[payload.email];
          if (payload.id) delete next[payload.id];
          if (payload.name) delete next[payload.name];
        }
        return next;
      });

      const res = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.supporters) {
        setFounderSupporters(data.supporters);
      }

      // 🎖️ 若勾選同步套用至本機，立即寫入本機 localStorage 並發送事件通知前端更新 UI
      if (applyToCurrentBrowser) {
        setFounderStatus(isFounderValue, isFounderValue ? {
          id: payload.id,
          name: payload.name || '創始支持者',
          email: payload.email,
          number: payload.number || 'NO. 168',
          greeting: payload.greeting,
          addedAt: new Date().toLocaleString()
        } : null);
      }

      setFounderActionSuccess(isFounderValue ? '✅ 成功登記為【創始支持者】！' : 'ℹ️ 已取消創始支持者標記');
      setTimeout(() => {
        setIsFounderModalOpen(false);
        setFounderActionSuccess('');
      }, 900);
    } catch (err) {
      console.error('Failed to save founder supporter:', err);
      alert('儲存失敗：' + (err.message || String(err)));
    } finally {
      setIsSavingFounder(false);
    }
  };

  // 匯出創始支持者名冊 JSON
  const handleExportFounders = () => {
    const list = Object.values(founderSupporters).filter(item => !item._refKey);
    if (list.length === 0) {
      alert(isEn ? 'No founder supporters registered yet' : '目前尚無已登記的創始支持者');
      return;
    }
    const jsonStr = JSON.stringify(list, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-diet-founder-supporters-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 🎯 操作類型切換與聯動
  const handleSelectActionType = (actType) => {
    setSelectedActionType(actType);
    if (actType !== 'ALL') {
      setSelectedCategory('ALL'); // 避免大類別互斥過濾
    }
  };

  const handleSelectCategory = (catId) => {
    setSelectedCategory(catId);
    if (catId !== 'ALL') {
      setSelectedActionType('ALL'); // 切換大類別時重設細部操作類型
    }
  };

  // 📑 Kibana Row Expansion & Inspector States
  const [expandedRowIds, setExpandedRowIds] = useState(new Set([0])); // default expand 1st row
  const [rowInspectorTab, setRowInspectorTab] = useState({}); // { [rowId]: 'table' | 'json' }

  const toggleRowExpansion = (rowId) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const setRowTab = (rowId, tab) => {
    setRowInspectorTab((prev) => ({ ...prev, [rowId]: tab }));
  };

  // 📸 方案一：按需即時調閱 LINE 用戶餐點照片狀態 (Modal & Session 快取)
  const [photoModalState, setPhotoModalState] = useState({
    isOpen: false,
    messageId: null,
    userName: '',
    time: '',
    loading: false,
    error: null,
    errorCode: null,
    dataUrl: null,
    sizeKb: null,
  });
  const [photoCache, setPhotoCache] = useState({});

  const handleOpenPhotoPreview = async (messageId, logItem = {}) => {
    if (!messageId) return;

    const logTime = logItem.time || '';
    const logUser = logItem.userName || '';

    // 若本工作階段已載入過此照片，直接自快取即時開啟，免重複發送請求
    if (photoCache[messageId]) {
      setPhotoModalState({
        isOpen: true,
        messageId,
        userName: logUser,
        time: logTime,
        loading: false,
        error: null,
        errorCode: null,
        dataUrl: photoCache[messageId].dataUrl,
        sizeKb: photoCache[messageId].sizeKb,
      });
      return;
    }

    setPhotoModalState({
      isOpen: true,
      messageId,
      userName: logUser,
      time: logTime,
      loading: true,
      error: null,
      errorCode: null,
      dataUrl: null,
      sizeKb: null,
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const activeToken = permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const targetUrl = `${GAS_API_URL}?action=getLinePhoto&messageId=${encodeURIComponent(messageId)}&token=${encodeURIComponent(activeToken)}&_t=${Date.now()}`;
      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const data = await res.json();

      if (data.status === 'ok' && data.dataUrl) {
        setPhotoCache((prev) => ({
          ...prev,
          [messageId]: { dataUrl: data.dataUrl, sizeKb: data.sizeKb }
        }));
        setPhotoModalState((prev) => ({
          ...prev,
          loading: false,
          dataUrl: data.dataUrl,
          sizeKb: data.sizeKb,
          error: null,
          errorCode: null,
        }));
      } else {
        const isWeb = String(messageId || '').startsWith('wp_') || String(messageId || '').startsWith('web_');
        setPhotoModalState((prev) => ({
          ...prev,
          loading: false,
          error: data.message || (isEn 
            ? (isWeb ? 'Failed to retrieve photo from Web photo store' : 'Failed to retrieve photo from LINE') 
            : (isWeb ? '無法自私有照片庫獲取照片' : '無法自 LINE 伺服器獲取照片')),
          errorCode: data.code || 'API_ERROR',
        }));
      }
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err.name === 'AbortError';
      const isWeb = String(messageId || '').startsWith('wp_') || String(messageId || '').startsWith('web_');
      setPhotoModalState((prev) => ({
        ...prev,
        loading: false,
        error: isTimeout 
          ? (isEn 
              ? 'Google Apps Script cloud request timed out (cold-starting). Please click Retry below.' 
              : 'Google 雲端伺服器回應逾時（雲端試算表喚醒延遲），請點擊下方「重新調閱」')
          : (err.message || (isEn ? 'Network error occurred while fetching photo' : '調閱照片時發生連線異常')),
        errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      }));
    }
  };

  const handleClosePhotoModal = () => {
    setPhotoModalState((prev) => ({ ...prev, isOpen: false }));
  };

  // 鍵盤 Esc 鍵支援直接關閉照片預覽彈窗
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && photoModalState.isOpen) {
        handleClosePhotoModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photoModalState.isOpen]);

  // 🕵️ Collect Device, IP & Geo Location Info
  const collectDeviceInfo = async () => {
    let ip = 'Unknown IP';
    let location = 'Local / Direct';

    // 1. Multi-source IP detection with fallback (resilient to adblockers)
    try {
      const ipRes = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(2500) });
      if (ipRes.ok) {
        const ipData = await ipRes.json();
        if (ipData.ip) ip = ipData.ip;
      }
    } catch (e) {}

    if (ip === 'Unknown IP') {
      try {
        const cfRes = await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(2500) });
        if (cfRes.ok) {
          const text = await cfRes.text();
          const match = text.match(/ip=([^\n]+)/);
          if (match && match[1]) ip = match[1].trim();
        }
      } catch (e) {}
    }

    if (ip === 'Unknown IP') {
      try {
        const ip64Res = await fetch('https://api64.ipify.org?format=json', { signal: AbortSignal.timeout(2500) });
        if (ip64Res.ok) {
          const data = await ip64Res.json();
          if (data.ip) ip = data.ip;
        }
      } catch (e) {}
    }

    // 2. Geo location lookup
    try {
      if (ip !== 'Unknown IP') {
        const geoRes = await fetch(`https://ipapi.co/${ip}/json/`, { signal: AbortSignal.timeout(2500) });
        if (geoRes.ok) {
          const geo = await geoRes.json();
          const parts = [geo.city, geo.region, geo.country_name].filter(Boolean);
          if (parts.length > 0) location = parts.join(', ');
        }
      }
    } catch (e) {}

    // 3. Accurate OS, Device & Browser detection
    const ua = navigator.userAgent;
    let os = 'Unknown OS';
    if (ua.includes('Win')) os = 'Windows';
    else if (ua.includes('Mac')) {
      os = (navigator.maxTouchPoints > 1) ? 'iPadOS' : 'macOS';
    } else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('Linux')) os = 'Linux';

    let browser = 'Unknown Browser';
    if (ua.includes('Line')) browser = 'LINE in-app';
    else if (ua.includes('Edg')) browser = 'Edge';
    else if (ua.includes('Chrome')) browser = 'Chrome';
    else if (ua.includes('Safari')) browser = 'Safari';
    else if (ua.includes('Firefox')) browser = 'Firefox';

    const isPwa = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone;
    if (isPwa) browser += ' (PWA)';

    const device = `${window.screen.width}x${window.screen.height} (${window.devicePixelRatio || 1}x)`;

    return { 
      ip, 
      location, 
      os, 
      browser, 
      device, 
      userName: maintainerName || 'Admin',
      timestamp: new Date().toISOString() 
    };
  };

  // 📡 Send Maintainer Login Audit to GAS Backend (POST 安全通道)
  const recordMaintainerAuditToBackend = async (info, token, userNameOverride) => {
    try {
      setIsRegisteringAudit(true);
      const name = userNameOverride || maintainerName || info.userName || 'Admin';
      const currentToken = token || permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'recordMaintainerLogin',
          userName: name,
          ip: info.ip || '',
          location: info.location || '',
          device: info.device || '',
          browser: info.browser || '',
          os: info.os || '',
          token: currentToken
        })
      });
      console.log('✅ [Maintainer Audit] 登入日誌已安全記錄 (POST)');
    } catch (err) {
      console.warn('⚠️ 記錄維護者登入日誌失敗:', err);
    } finally {
      setIsRegisteringAudit(false);
    }
  };

  // Handle Login & Issue Permanent Pass (透過後端 GAS 進行動態身分安全校驗，POST 傳輸)
  // 🛡️ Helper: Complete Authentication & Establish Permanent Pass
  const completeAuthentication = async (validatedToken, validatedUser) => {
    safeSetStorage(PERMANENT_TOKEN_KEY, validatedToken);
    safeSetStorage(MAINTAINER_NAME_KEY, validatedUser);
    setPermanentToken(validatedToken);
    setMaintainerName(validatedUser);
    setIsAuthenticated(true);
    setAuthError('');
    setLoginStep('CREDENTIALS');
    setOtpInput('');

    // Collect device & IP info and record to backend
    const info = await collectDeviceInfo();
    info.userName = validatedUser;
    safeSetStorage(CLIENT_INFO_KEY, JSON.stringify(info));
    setClientInfo(info);

    // Instantly inject a local login record so user immediately sees their own login log
    const nowStr = new Date().toLocaleString('zh-TW', { hour12: false });
    const instantLoginLog = {
      time: nowStr,
      userName: validatedUser,
      userId: 'Maintainer',
      type: '維護者登入',
      input: `IP: ${info.ip} · 位置: ${info.location}`,
      aiResult: `OS: ${info.os} · 瀏覽器: ${info.browser} · 螢幕: ${info.device}`,
      output: `✅ OTP 雙重身分驗證通過，永久通行證已核發 (${nowStr})`,
      source: 'Web 維護者後台 (#/admin)',
      ip: info.ip,
      location: info.location,
      device: `${info.os} · ${info.browser}`
    };
    setRawLogs((prev) => [instantLoginLog, ...prev]);

    // Report to GAS with verified token
    await recordMaintainerAuditToBackend(info, validatedToken, validatedUser);

    // Fetch dashboard data with new token
    fetchDashboardData(false, retentionDays, logLimit, validatedToken);
  };

  // 🔐 LINE 監控卡免 OTP 登入：URL 帶一次性 adminToken（5 分鐘）時自動兌換，
  // 兌換前先從網址移除 token，避免留在瀏覽紀錄 / 分享連結中。
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      let adminToken = params.get('adminToken');
      if (!adminToken) {
        try { adminToken = sessionStorage.getItem('dd_admin_token'); } catch (e) {}
      }
      if (!adminToken) return;
      try { sessionStorage.removeItem('dd_admin_token'); } catch (e) {}
      params.delete('adminToken');
      const clean = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
      window.history.replaceState(null, '', clean);
      (async () => {
        try {
          const res = await fetch(GAS_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'redeemAdminLoginToken', adminToken })
          });
          const data = await res.json();
          if (data && data.status === 'ok' && data.authenticated && data.token) {
            await completeAuthentication(data.token, data.userName || DEFAULT_MAINTAINER_USER);
          } else {
            setAuthError(data?.message || '登入連結已失效，請重新傳「監控」取得新連結');
          }
        } catch (e) {
          setAuthError('登入連結兌換失敗，請重新傳「監控」取得新連結');
        }
      })();
    } catch (e) {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 1: Handle Initial Credentials Login (密碼校驗並觸發 LINE / Email OTP)
  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    const cleanInput = passwordInput.trim();
    const cleanName = maintainerNameInput.trim() || DEFAULT_MAINTAINER_USER;

    if (!cleanInput) {
      setAuthError(isEn ? 'Please enter password' : '請輸入維護者密碼');
      return;
    }

    setIsRegisteringAudit(true);
    setAuthError('');
    setOtpSuccessMsg('');

    try {
      // 🛡️ 嚴格使用 POST 發送身分驗證，絕不在 GET URL 查詢字串傳輸敏感密碼
      const postRes = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'verifyMaintainerAuth',
          user: cleanName,
          pass: cleanInput,
          timestamp: Date.now()
        })
      });
      const data = await postRes.json();

      // Case A: 既有有效 Session Token (直接核發進入)
      if (data && data.status === 'ok' && data.authenticated) {
        await completeAuthentication(data.token || cleanInput, data.userName || cleanName);
        return;
      }

      // Case B: 密碼驗證通過，要求輸入 6 位數 OTP (切換至 Step 2)
      if (data && data.status === 'ok' && data.otpRequired) {
        setLoginStep('OTP');
        setOtpInput('');
        setOtpCountdown(data.expiresIn || 300);
        setResendCooldown(60);
        if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
        setAuthError('');
        setTimeout(() => {
          if (otpInputRef.current) otpInputRef.current.focus();
        }, 150);
        return;
      }

      // Case C: 驗證失敗
      setAuthError(data?.message || (isEn ? 'Incorrect account or password. Access denied.' : '帳號或密碼不正確，存取被拒絕。'));
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 600);
    } catch (err) {
      console.error('維護者身分驗證失敗:', err);
      setAuthError(isEn ? 'Network error or service unavailable. Please retry.' : '連線失敗或後端未回應，請檢查網路後再試。');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 600);
    } finally {
      setIsRegisteringAudit(false);
    }
  };

  // Step 2: Handle 6-digit OTP Verification
  const handleVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    const cleanOtp = otpInput.trim().replace(/\s+/g, '');
    const cleanName = maintainerNameInput.trim() || DEFAULT_MAINTAINER_USER;

    if (!cleanOtp || cleanOtp.length < 6) {
      setAuthError(isEn ? 'Please enter a 6-digit OTP' : '請輸入完整的 6 位數動態驗證碼');
      return;
    }

    if (otpCountdown === 0) {
      setAuthError(isEn ? 'OTP has expired. Please resend a new one.' : '驗證碼已逾時，請點擊「重新發送驗證碼」。');
      return;
    }

    setIsVerifyingOtp(true);
    setAuthError('');

    try {
      const postRes = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'verifyMaintainerOtp',
          user: cleanName,
          otp: cleanOtp,
          timestamp: Date.now()
        })
      });
      const data = await postRes.json();

      if (data && data.status === 'ok' && data.authenticated) {
        await completeAuthentication(data.token, data.userName || cleanName);
      } else {
        setAuthError(data?.message || (isEn ? 'Invalid OTP. Access denied.' : '驗證碼不正確，存取被拒絕。'));
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 600);
      }
    } catch (err) {
      console.error('OTP 驗證失敗:', err);
      setAuthError(isEn ? 'Network error. Please retry.' : '驗證連線失敗，請檢查網路後再試。');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 600);
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // Step 3: Handle Resend OTP (具有 60 秒冷卻保護)
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isResendingOtp) return;
    const cleanPass = passwordInput.trim();
    const cleanName = maintainerNameInput.trim() || DEFAULT_MAINTAINER_USER;

    setIsResendingOtp(true);
    setAuthError('');
    setOtpSuccessMsg('');

    try {
      const postRes = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'resendMaintainerOtp',
          user: cleanName,
          pass: cleanPass,
          timestamp: Date.now()
        })
      });
      const data = await postRes.json();

      if (data && data.status === 'ok') {
        setOtpCountdown(data.expiresIn || 300);
        setResendCooldown(60);
        setOtpInput('');
        if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
        setOtpSuccessMsg(isEn ? 'A new OTP has been sent!' : '全新驗證碼已發送至您的 LINE 與信箱！');
        setTimeout(() => setOtpSuccessMsg(''), 5000);
        if (otpInputRef.current) otpInputRef.current.focus();
      } else {
        setAuthError(data?.message || (isEn ? 'Failed to resend OTP.' : '重新發送失敗，請稍候再試。'));
      }
    } catch (err) {
      setAuthError(isEn ? 'Network error. Please retry.' : '重發連線失敗，請稍候再試。');
    } finally {
      setIsResendingOtp(false);
    }
  };

  // Revoke Permanent Pass (Sign out)
  const handleRevokePermanentPass = () => {
    safeRemoveStorage(PERMANENT_TOKEN_KEY);
    safeRemoveStorage(CLIENT_INFO_KEY);
    safeRemoveStorage(MAINTAINER_NAME_KEY);
    safeRemoveStorage('maintainer_custom_pass');
    safeRemoveStorage('daily_diet_maintainer_permanent_token');
    try { sessionStorage.removeItem('maintainer_auth'); } catch (e) {}
    setIsAuthenticated(false);
    setPermanentToken('');
    setClientInfo(null);
    setPasswordInput('');
    setOtpInput('');
    setLoginStep('CREDENTIALS');
  };

  const isFetchingRef = useRef(false);

  // Fetch Dashboard Logs and Quota from GAS (支援自訂留存天數與筆數，攜帶後端權杖)
  const fetchDashboardData = async (silent = false, customDays = retentionDays, customLimit = logLimit, explicitToken = null) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!silent) setIsLoading(true);
    setFetchError(null);
    try {
      const activeToken = explicitToken || permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const targetUrl = `${GAS_API_URL}?action=getRecentLogs&limit=${customLimit}&days=${customDays}&token=${encodeURIComponent(activeToken)}&_t=${Date.now()}`;
      const res = await fetch(targetUrl);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const data = await res.json();

      if (data.code === 'UNAUTHORIZED' || (data.status === 'error' && String(data.message).includes('Forbidden'))) {
        handleRevokePermanentPass();
        setAuthError(isEn ? 'Session expired or invalid token. Please log in again.' : '登入憑證已失效或未經授權，請重新輸入密碼登入。');
        return;
      }

      if (data.status === 'ok') {
        const fetchedLogs = Array.isArray(data.logs) ? data.logs : [];

        // If backend returned lastMaintainerLogin, ensure it exists in the log list
        if (data.lastMaintainerLogin && data.lastMaintainerLogin.ip) {
          const lml = data.lastMaintainerLogin;
          setLastMaintainerLogin(lml);
          const hasLoginInLogs = fetchedLogs.some((l) => {
            const lType = String(l.type || l[3] || '');
            const lInput = String(l.input || l[4] || '');
            return (lType.includes('登入') || lType.includes('Login')) && (lInput.includes(lml.ip) || lInput.includes(lml.location));
          });
          if (!hasLoginInLogs) {
            fetchedLogs.unshift({
              time: lml.time || new Date().toLocaleString(),
              userName: lml.userName || '系統維護者',
              userId: 'Maintainer',
              type: '維護者登入',
              input: `IP: ${lml.ip} · 位置: ${lml.location}`,
              aiResult: `OS: ${lml.os} · 瀏覽器: ${lml.browser} · 螢幕: ${lml.device}`,
              output: `✅ 永久通行證已核發 (Token: ${lml.tokenPrefix})`,
              source: 'Web 維護者後台 (#/admin)',
              ip: lml.ip,
              location: lml.location,
              device: `${lml.os} · ${lml.browser}`
            });
          }
        }

        setRawLogs((prev) => {
          const seen = new Set();
          const combined = [];
          for (const item of (fetchedLogs || [])) {
            const timeStr = formatUnifiedTimestamp(item.time || item[0] || '');
            const userStr = String(item.userId || item.userName || item[1] || item[2] || '').trim();
            const typeStr = String(item.type || item[3] || '').trim();
            const inputStr = String(item.input || item[4] || '').slice(0, 30).trim();
            const k = `${timeStr}_${userStr}_${typeStr}_${inputStr}`;
            if (!seen.has(k)) {
              seen.add(k);
              combined.push(item);
            }
          }
          // 保留之前已載入的歷史日誌，防止任何短暫中斷導致日誌消失
          for (const item of (prev || [])) {
            const timeStr = formatUnifiedTimestamp(item.time || item[0] || '');
            const userStr = String(item.userId || item.userName || item[1] || item[2] || '').trim();
            const typeStr = String(item.type || item[3] || '').trim();
            const inputStr = String(item.input || item[4] || '').slice(0, 30).trim();
            const k = `${timeStr}_${userStr}_${typeStr}_${inputStr}`;
            if (!seen.has(k)) {
              seen.add(k);
              combined.push(item);
            }
          }
          combined.sort((a, b) => {
            const timeA = formatUnifiedTimestamp(a.time || a[0] || '');
            const timeB = formatUnifiedTimestamp(b.time || b[0] || '');
            return timeB.localeCompare(timeA);
          });

          // ⚡ 將最新日誌快取至本地，下一次開啟 0ms 秒開
          try {
            safeSetStorage('dd_admin_cached_logs', JSON.stringify(combined.slice(0, 300)));
          } catch (e) {}

          return combined;
        });

        if (data.aiQuota) {
          setAiQuota(data.aiQuota);
          try {
            safeSetStorage('dd_admin_cached_quota', JSON.stringify(data.aiQuota));
          } catch (e) {}
        }
        if (data.founderSupporters && typeof data.founderSupporters === 'object') {
          setFounderSupporters(data.founderSupporters);
        }
        if (data.sheetUrl) setSheetUrl(data.sheetUrl);
        const fetchTime = new Date();
        setLastFetchedAt(fetchTime);
        try {
          safeSetStorage('dd_admin_last_fetch', String(fetchTime.getTime()));
        } catch (e) {}
      } else {
        throw new Error(data.message || 'Failed to fetch logs');
      }
    } catch (err) {
      console.error('Fetch dashboard logs error:', err);
      setFetchError(err.message || String(err));
    } finally {
      isFetchingRef.current = false;
      if (!silent) setIsLoading(false);
    }
  };

  const [isPurgingInvalid, setIsPurgingInvalid] = useState(false);

  const handlePurgeInvalidLogs = async () => {
    const confirmMsg = isEn 
      ? 'Are you sure you want to permanently delete rows with invalid user names (food names, line_api, numbers, etc.) from Google Sheets and server cache?'
      : '確定要自 Google Sheets 試算表與伺服端快取中，徹底刪除指定之 8 個異常用戶名（食物名稱、line_api、純數字等）日誌列嗎？';
    if (!window.confirm(confirmMsg)) return;

    setIsPurgingInvalid(true);
    try {
      const activeToken = permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const res = await fetch(`${GAS_API_URL}?action=deleteInvalidLogs&token=${encodeURIComponent(activeToken)}`);
      const data = await res.json();
      if (data.status === 'ok') {
        alert(isEn 
          ? `Successfully deleted ${data.deletedCount || 0} invalid log rows!` 
          : `✅ 已成功自 Google Sheets 實體刪除 ${data.deletedCount || 0} 列異常用戶名日誌！`
        );
        fetchDashboardData(false);
      } else {
        alert(data.message || (isEn ? 'Failed to delete logs' : '刪除失敗'));
      }
    } catch (err) {
      alert(isEn ? `Failed: ${err.message}` : `執行失敗：${err.message}`);
    } finally {
      setIsPurgingInvalid(false);
    }
  };

  // 📊 查詢 LINE 官方帳號可用額度
  const fetchLineQuota = async () => {
    setIsLoadingQuota(true);
    try {
      const activeToken = permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const res = await fetch(`${GAS_API_URL}?action=getLineQuota&token=${encodeURIComponent(activeToken)}`);
      const data = await res.json();
      if (data.status === 'ok') {
        setLineQuota(data);
      }
    } catch (err) {
      console.warn('查詢 LINE 配額失敗:', err);
    } finally {
      setIsLoadingQuota(false);
    }
  };

  // 🚀 發送 LINE 官方廣播或指定測試推播 (需加密簽名認證)
  const handleSendLineBroadcast = async () => {
    const isAll = broadcastTarget === 'ALL';
    const targetDesc = isAll 
      ? (isEn ? 'ALL LINE friends (Broadcast)' : '全體 LINE 官方帳號好友 (群發廣播)') 
      : (isEn ? `Test Admin Account (${testTargetUserId})` : `測試管理員帳號 (${testTargetUserId})`);
    
    const typeDesc = broadcastType === 'FLEX'
      ? (isEn ? 'Latest Feature & Fix Announcement (Flex Card)' : '最新版本服務修復與功能升級公告 (Flex 官方卡片)')
      : broadcastType === 'APOLOGY'
        ? (isEn ? 'Apology Card (Flex): morning mis-sent announcement apology + lunch recommendation' : '道歉卡 (Flex)：早上誤發舊公告致歉＋午餐推薦與記錄邀請')
        : (isEn ? `Custom Text: "${customBroadcastText.slice(0, 30)}..."` : `自訂文字訊息: 「${customBroadcastText.slice(0, 30)}...」`);

    if (broadcastType === 'TEXT' && !customBroadcastText.trim()) {
      setBroadcastResult({ status: 'error', message: isEn ? 'Please enter message content!' : '請輸入自訂推播訊息內容！' });
      return;
    }

    if (!isAll && (!testTargetUserId.trim() || !testTargetUserId.startsWith('U'))) {
      setBroadcastResult({ status: 'error', message: isEn ? 'Please provide a valid LINE User ID starting with U!' : '請輸入有效的 LINE User ID（以 U 開頭）！' });
      return;
    }

    // 頁面內兩段式確認：第一次點擊只進入確認狀態（畫面顯示警告），第二次點擊才真的送出。
    // 不用 window.confirm——自動化瀏覽器會自動取消原生對話框，導致送出從未觸發（2026-12-14 實測三次皆未送出）。
    if (!broadcastConfirmArmed) {
      setBroadcastConfirmArmed(true);
      setBroadcastResult(null);
      return;
    }
    setBroadcastConfirmArmed(false);

    setIsSendingBroadcast(true);
    setBroadcastResult(null);

    try {
      const activeToken = permanentToken || safeGetStorage(PERMANENT_TOKEN_KEY) || '';
      const payload = {
        action: 'broadcastAnnouncement',
        token: activeToken,
        messageType: broadcastType === 'TEXT' ? 'text' : broadcastType === 'APOLOGY' ? 'apology' : 'flex',
        message: customBroadcastText.trim(),
        targetUser: isAll ? '' : testTargetUserId.trim()
      };

      const res = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      setBroadcastResult(data);

      if (data.status === 'ok') {
        fetchLineQuota();
      }
      // 結果一律顯示在頁面內的 broadcastResult 橫幅，不用原生 alert（自動化無法讀取）
    } catch (err) {
      setBroadcastResult({ status: 'error', message: err.message });
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  // 🔑 Gemini API Key Management Handlers
  const fetchGeminiStatus = async () => {
    try {
      const activeToken = token || safeGetStorage(PERMANENT_TOKEN_KEY) || maintainerPassword;
      const res = await fetch(`${GAS_API_URL}?action=getGeminiStatus&token=${encodeURIComponent(activeToken)}`);
      if (res.ok) {
        const data = await res.json();
        setGeminiStatus(data);
      }
    } catch (e) {
      console.warn('讀取 Gemini 狀態失敗:', e);
    }
  };

  const handleTestGeminiKey = async (customKey) => {
    setIsTestingGeminiKey(true);
    setGeminiActionFeedback(null);
    try {
      const activeToken = token || safeGetStorage(PERMANENT_TOKEN_KEY) || maintainerPassword;
      const res = await fetch(`${GAS_API_URL}?action=testGemini`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          token: activeToken,
          apiKey: customKey || newGeminiKeyInput.trim()
        })
      });
      const data = await res.json();
      setGeminiActionFeedback({
        type: data.status === 'ok' ? 'success' : 'error',
        message: data.message || (data.status === 'ok' ? '連線測試成功！' : '連線測試失敗')
      });
    } catch (err) {
      setGeminiActionFeedback({
        type: 'error',
        message: `測試連線例外: ${err.message}`
      });
    } finally {
      setIsTestingGeminiKey(false);
    }
  };

  const handleSaveGeminiKey = async () => {
    if (!newGeminiKeyInput.trim()) {
      setGeminiActionFeedback({ type: 'error', message: '請輸入有效的 Gemini API Key！' });
      return;
    }
    setIsSavingGeminiKey(true);
    setGeminiActionFeedback(null);
    try {
      const activeToken = token || safeGetStorage(PERMANENT_TOKEN_KEY) || maintainerPassword;
      const res = await fetch(`${GAS_API_URL}?action=updateGeminiApiKey`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          token: activeToken,
          apiKey: newGeminiKeyInput.trim()
        })
      });
      const data = await res.json();
      if (data.status === 'ok') {
        setGeminiActionFeedback({
          type: 'success',
          message: data.message + (data.test?.message ? ` (${data.test.message})` : '')
        });
        setNewGeminiKeyInput('');
        fetchGeminiStatus();
      } else {
        setGeminiActionFeedback({
          type: 'error',
          message: data.message || '更新失敗'
        });
      }
    } catch (err) {
      setGeminiActionFeedback({
        type: 'error',
        message: `儲存金鑰例外: ${err.message}`
      });
    } finally {
      setIsSavingGeminiKey(false);
    }
  };

  // Initial Fetch on Authenticate
  useEffect(() => {
    if (isAuthenticated) {
      // 🚀 若本地已有快取日誌，使用 silent=true 靜默更新，讓畫面 0 秒立顯，不轉圈阻礙操作！
      const hasCache = rawLogs && rawLogs.length > 0;
      fetchDashboardData(hasCache);

      // If permanent token exists but client info is missing, populate it
      if (!clientInfo) {
        collectDeviceInfo().then((info) => {
          safeSetStorage(CLIENT_INFO_KEY, JSON.stringify(info));
          setClientInfo(info);
          recordMaintainerAuditToBackend(info, permanentToken);
        });
      }
    }
  }, [isAuthenticated]);

  // Auto-Refresh Timer
  useEffect(() => {
    if (!isAuthenticated || autoRefreshInterval <= 0) return;

    setCountdown(autoRefreshInterval);
    const countdownTimer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchDashboardData(true);
          return autoRefreshInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdownTimer);
  }, [isAuthenticated, autoRefreshInterval]);

  // Normalized & Filtered Logs
  const normalizedLogs = useMemo(() => {
    const list = (!rawLogs || !rawLogs.length) ? [] : rawLogs.map(normalizeLog).filter(Boolean);

    // 整合模型異常與伺服器故障通報至日誌列表，保證格式、調用者與時間格式完全統一
    const recentErrors = Array.isArray(aiQuota?.recentErrors) ? aiQuota.recentErrors : [];
    if (recentErrors.length > 0) {
      recentErrors.forEach((err) => {
        const fullTime = formatUnifiedTimestamp(err.time);
        const errDesc = `[${err.model || 'Gemini'}] ${err.error || 'Request Error'}`;
        const exists = list.some((l) => l.output && l.output.includes(err.error));
        if (!exists) {
          const isWebError = (err.operation && err.operation.includes('Web')) || (err.model && err.model.includes('Web'));
          let callerName = err.caller || err.userName || err.name || '';
          if (!callerName && err.userId && !err.userId.startsWith('U') && !['API-Gateway', 'web_user', 'default_user'].includes(err.userId)) {
            callerName = err.userId; // Web 用戶 caller 的名稱拿不到就用他的名字
          }
          if (!callerName) {
            callerName = err.userId ? `用戶 (${err.userId.slice(-4)})` : (isWebError ? 'Web 用戶' : '系統服務 (AI Gateway)');
          }
          const callerId = err.userId || 'API-Gateway';
          const opName = err.operation || '模型運算';
          list.unshift({
            time: fullTime,
            userName: callerName,
            userId: callerId,
            type: '模型調用異常',
            input: `調用操作: ${opName} (${err.model || 'Gemini'})`,
            aiResult: '',
            output: `⚠️ 錯誤詳情: ${errDesc}`,
            source: 'Gemini API / Cloud',
            ip: '',
            location: 'Google AI Studio',
            device: 'Cloud Function'
          });
        }
      });
    }



    // 依統一時間戳記倒序排序（最新時間排在最上方）
    list.sort((a, b) => {
      if (!a.time || !b.time) return 0;
      return String(b.time).localeCompare(String(a.time));
    });

    return list;
  }, [rawLogs, aiQuota]);

  // Filter Categories
  const categories = useMemo(() => {
    const errorCount = normalizedLogs.filter(log => {
      const { type = '', output = '' } = log;
      return type.includes('異常') || type.includes('Alert') || type.includes('錯誤') || output.includes('失敗') || output.includes('異常');
    }).length;

    return [
      { id: 'ALL', label: isEn ? 'All Logs' : '全部日誌' },
      { id: 'LOGIN', label: isEn ? '🛡️ Logins' : '🛡️ 後台登入' },
      { 
        id: 'ALERT', 
        label: isEn 
          ? `🚨 Errors${errorCount > 0 ? ` (${errorCount})` : ''}` 
          : `🚨 異常通報${errorCount > 0 ? ` (${errorCount})` : ''}`
      },
      { id: 'PHOTO', label: isEn ? '📸 Photo' : '📸 照片辨識' },
      { id: 'TEXT', label: isEn ? '💬 Text' : '💬 文字記餐' },
      { id: 'WATER', label: isEn ? '🚰 Water' : '🚰 喝水記錄' },
      { id: 'PORTION', label: isEn ? '⚖️ Portion' : '⚖️ 份量調整' },
      { id: 'SYNC', label: isEn ? '⚡ Web Sync' : '⚡ Web 同步' },
      { id: 'GOAL', label: isEn ? '🎯 Goals' : '🎯 體態目標' },
    ];
  }, [isEn, normalizedLogs]);

  // ⚡ 動態統計所有日誌中的具體操作類型及其計數 (支援所有自訂操作類型)
  const allActionTypes = useMemo(() => {
    if (!normalizedLogs || !normalizedLogs.length) return [];
    const countMap = {};
    normalizedLogs.forEach((log) => {
      const t = (log.type || '未分類').trim();
      countMap[t] = (countMap[t] || 0) + 1;
    });
    return Object.entries(countMap).sort((a, b) => b[1] - a[1]);
  }, [normalizedLogs]);

  // 👥 動態統計所有日誌中的具體用戶及其計數 (支援依用戶/人名精準篩選)
  const allUsers = useMemo(() => {
    if (!normalizedLogs || !normalizedLogs.length) return [];
    const countMap = {};
    normalizedLogs.forEach((log) => {
      let u = (log.userName || (isGistId(log.userId) ? 'Web 用戶' : log.userId) || (isEn ? 'Unknown' : '未知用戶')).trim();
      if (isGistId(u)) {
        u = KNOWN_GIST_NAMES[u.toLowerCase()] || 'Web 用戶';
      }
      countMap[u] = (countMap[u] || 0) + 1;
    });
    return Object.entries(countMap).sort((a, b) => b[1] - a[1]);
  }, [normalizedLogs, isEn]);

  // 👥 實時深度用戶活躍度與重度使用分析 (Active & Heavy Users Profiling)
  const userAnalytics = useMemo(() => {
    if (!normalizedLogs || !normalizedLogs.length) {
      return {
        totalUniqueUsers: 0,
        todayActiveCount: 0,
        heavyUserCount: 0,
        activeUserCount: 0,
        casualUserCount: 0,
        avgActionsPerUser: '0.0',
        heavyUsers: [],
        usersList: []
      };
    }

    const todayStr = new Date().toLocaleDateString('en-CA'); // "YYYY-MM-DD"

    // ── 已知維護者身份對應（LINE userId 前綴 → 顯示名稱）
    // 當同一個真實用戶既有 LINE userId (U開頭) 也有 Web userName 時，合併至統一 key
    const OWNER_CANONICAL_KEY = '__owner_maintainer__';
    const OWNER_DISPLAY_NAME = '系統維護者';
    const OWNER_NAME_ALIASES = new Set(['maintainer', 'admin', '管理員', '維護者']);

    const isWinnieUser = (uId, uName) => {
      const id = String(uId || '').trim().toLowerCase();
      const name = String(uName || '').trim().toLowerCase();
      return (
        id === 'maintainer' ||
        id === 'admin' ||
        name === 'maintainer' ||
        name === 'admin' ||
        OWNER_NAME_ALIASES.has(name)
      );
    };

    const userMap = {};

    normalizedLogs.forEach((log) => {
      const uId = (log.userId || '').trim();
      let uName = (log.userName || uId || (isEn ? 'Unknown' : '未知用戶')).trim();
      if (isGistId(uName)) {
        uName = KNOWN_GIST_NAMES[uName.toLowerCase()] || (isGistId(uId) ? (KNOWN_GIST_NAMES[uId.toLowerCase()] || 'Web 用戶') : 'Web 用戶');
      }
      const isMaintainer = uId === 'Maintainer' || log.type?.includes('維護者') || uName === 'Maintainer';

      // ── 決定此 log 的 canonical key
      // 僅針對 Winnie 本人的 LINE 帳號或明確的 'Winnie Lin' / Winnie Gist ID 進行歸戶
      let key;
      if (isWinnieUser(uId, uName)) {
        key = OWNER_CANONICAL_KEY;
      } else if (uId && uId.startsWith('U')) {
        // 其他 LINE 用戶 → 以 userId 為 key
        key = uId;
      } else {
        // Web 或其他用戶 → 以 userName 為 key（若為 Gist ID 則轉為標準名稱）
        const resolvedName = isGistId(uName) ? (KNOWN_GIST_NAMES[uName.toLowerCase()] || 'Web 用戶') : uName;
        key = resolvedName || (isGistId(uId) ? (KNOWN_GIST_NAMES[uId.toLowerCase()] || 'Web 用戶') : uId) || 'Unknown';
      }

      if (!userMap[key]) {
        let displayName = (key === OWNER_CANONICAL_KEY)
          ? OWNER_DISPLAY_NAME
          : (uName || (uId.startsWith('U') ? `LINE 用戶 #${uId.slice(-4)}` : (isGistId(uId) ? 'Web 用戶' : uId)));
        if (isGistId(displayName)) {
          displayName = KNOWN_GIST_NAMES[displayName.toLowerCase()] || 'Web 用戶';
        }
        userMap[key] = {
          key,
          name: displayName,
          userId: isGistId(uId) ? 'web_user' : uId,
          isMaintainer: isMaintainer || key === OWNER_CANONICAL_KEY,
          isLine: Boolean(log.source?.includes('LINE') || (uId && uId.startsWith('U'))),
          isWeb: Boolean(log.source?.includes('Web') || log.type?.includes('Web') || uId === 'default_user' || uId.startsWith('web_') || isGistId(uId)),
          totalActions: 0,
          mealsCount: 0,
          waterCount: 0,
          summaryCount: 0,
          latestTime: log.time || '',
          earliestTime: log.time || '',
          activeDays: new Set(),
          isTodayActive: false
        };
      } else if (key === OWNER_CANONICAL_KEY) {
        // 更新 Winnie 用戶的 isLine/isWeb 標記（取聯集）
        if (log.source?.includes('LINE') || (uId && uId.startsWith('U'))) userMap[key].isLine = true;
        if (log.source?.includes('Web') || log.type?.includes('Web')) userMap[key].isWeb = true;
      }

      const u = userMap[key];
      u.totalActions += 1;

      const timeStr = String(log.time || '');
      const datePart = timeStr.slice(0, 10);
      if (datePart) u.activeDays.add(datePart);
      if (datePart === todayStr) {
        u.isTodayActive = true;
      }

      if (!u.latestTime || timeStr.localeCompare(u.latestTime) > 0) {
        u.latestTime = timeStr;
      }
      if (!u.earliestTime || timeStr.localeCompare(u.earliestTime) < 0) {
        u.earliestTime = timeStr;
      }

      const t = String(log.type || '');
      if (t.includes('照片') || t.includes('文字') || t.includes('餐') || t.includes('倍數') || t.includes('常用')) {
        u.mealsCount += 1;
      } else if (t.includes('水') || t.includes('Water')) {
        u.waterCount += 1;
      } else if (t.includes('總結') || t.includes('週報') || t.includes('清單') || t.includes('目標')) {
        u.summaryCount += 1;
      }
    });

    // ── 維護者本人（Winnie）從「isMaintainer 過濾」中豁免，以便在用戶列表顯示
    // 原本過濾 isMaintainer 是為了排除「Maintainer」系統帳號，但 Winnie 本人應顯示
    const list = Object.values(userMap)
      .filter(u => !(u.isMaintainer && u.key !== OWNER_CANONICAL_KEY))
      .map(u => {
        const activeDaysCount = u.activeDays.size;
        let tier = 'CASUAL';
        if (u.totalActions >= 15 || activeDaysCount >= 3) tier = 'HEAVY';
        else if (u.totalActions >= 5) tier = 'ACTIVE';

        return {
          ...u,
          activeDaysCount,
          tier
        };
      })
      .sort((a, b) => b.totalActions - a.totalActions);

    const totalUniqueUsers = list.length;
    const todayActiveCount = list.filter(u => u.isTodayActive).length;
    const heavyUsers = list.filter(u => u.tier === 'HEAVY');
    const activeUsers = list.filter(u => u.tier === 'ACTIVE');
    const casualUsers = list.filter(u => u.tier === 'CASUAL');
    const totalInteractions = list.reduce((acc, u) => acc + u.totalActions, 0);
    const avgActionsPerUser = totalUniqueUsers > 0 ? (totalInteractions / totalUniqueUsers).toFixed(1) : '0.0';

    return {
      totalUniqueUsers,
      todayActiveCount,
      heavyUserCount: heavyUsers.length,
      activeUserCount: activeUsers.length,
      casualUserCount: casualUsers.length,
      avgActionsPerUser,
      heavyUsers,
      usersList: list
    };
  }, [normalizedLogs, isEn]);

  const filteredPowerUsers = useMemo(() => {
    const list = userAnalytics.usersList || [];
    if (userTierFilter === 'FOUNDER') {
      const activeFounders = list.filter(u => checkIsFounder(u.userId, u.name, u.email));
      const registeredFounders = Object.values(founderSupporters).filter(f => !f._refKey);
      const activeIds = new Set(activeFounders.map(u => u.userId || u.name));
      const extraFounders = registeredFounders
        .filter(f => !activeIds.has(f.id) && !activeIds.has(f.name) && (!f.email || !activeIds.has(f.email)))
        .map(f => ({
          key: f.id || f.email || f.name,
          name: f.name || f.email || f.id,
          userId: f.id || 'web_user',
          email: f.email || '',
          note: f.note || '',
          isMaintainer: false,
          isLine: Boolean(f.id && f.id.startsWith('U')),
          isWeb: true,
          totalActions: 0,
          mealsCount: 0,
          waterCount: 0,
          summaryCount: 0,
          latestTime: f.addedAt || '',
          activeDaysCount: 0,
          tier: 'FOUNDER'
        }));
      return [...activeFounders, ...extraFounders];
    }
    if (userTierFilter === 'HEAVY') return list.filter(u => u.tier === 'HEAVY');
    if (userTierFilter === 'ACTIVE') return list.filter(u => u.tier === 'ACTIVE');
    if (userTierFilter === 'TODAY') return list.filter(u => u.isTodayActive);
    return list;
  }, [userAnalytics, userTierFilter, founderSupporters]);

  const displayedPowerUsers = useMemo(() => {
    if (showAllPowerUsers) return filteredPowerUsers;
    return filteredPowerUsers.slice(0, 6);
  }, [filteredPowerUsers, showAllPowerUsers]);

  const filteredLogs = useMemo(() => {
    if (!normalizedLogs || !normalizedLogs.length) return [];
    return normalizedLogs.filter((log) => {
      const { time, userName, userId, type, input, aiResult, output, source, ip, location } = log;

      // 0. 用戶人員篩選 (User / Caller Filter)
      if (selectedUser !== 'ALL') {
        const u = (userName || userId || '').trim();
        if (u !== selectedUser) return false;
      }

      // 1. 精確操作類型篩選 (Action Type Filter - 支援全量操作類型)
      if (selectedActionType !== 'ALL') {
        const logType = (type || '未分類').trim();
        if (logType !== selectedActionType) return false;
      }

      // 2. 既有大分類篩選 (Category matching)
      if (selectedCategory === 'LOGIN') {
        const isLogin = type.includes('登入') || type.includes('Login') || userId === 'Maintainer' || input.includes('IP:');
        if (!isLogin) return false;
      }
      if (selectedCategory === 'PHOTO' && !type.includes('照片') && !type.includes('Photo') && !type.includes('Vision')) return false;
      if (selectedCategory === 'TEXT' && !type.includes('文字') && !type.includes('Text') && !type.includes('對話') && !type.includes('語意')) return false;
      if (selectedCategory === 'WATER' && !type.includes('水') && !type.includes('Water') && !input.includes('水') && !aiResult.includes('水')) return false;
      if (selectedCategory === 'PORTION' && !type.includes('倍') && !type.includes('半') && !type.includes('份量') && !type.includes('碳水減半')) return false;
      if (selectedCategory === 'GOAL' && !type.includes('目標') && !type.includes('Goal')) return false;
      if (selectedCategory === 'SYNC' && !type.includes('Web') && !type.includes('同步')) return false;
      if (selectedCategory === 'ALERT' && !type.includes('異常') && !type.includes('Alert') && !type.includes('錯誤') && !output.includes('失敗')) return false;

      // 3. 關鍵字全文搜尋 (包含日誌內容、對話輸入、AI分析結果、回傳內容、餐點名稱、使用者等)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const fullContent = `${time} ${userName} ${userId} ${type} ${input} ${aiResult} ${output} ${source} ${ip} ${location}`.toLowerCase();
        if (!fullContent.includes(q)) return false;
      }

      return true;
    });
  }, [normalizedLogs, selectedCategory, selectedActionType, selectedUser, searchQuery]);

  // ⚡ 智能對齊：從實際日誌中統計 AI 運算記錄，確保即使後端計數器重置或有前序重試，成功率亦能精準反映現況
  // 遵守 React 頂層 Hooks 調用規則：必須置於任何條件 return 之前
  const logAiStats = useMemo(() => {
    let success = 0;
    let fail = 0;
    let fallbackCount = 0;
    let fatalCount = 0;
    (normalizedLogs || []).forEach(log => {
      const t = String(log.type || '');
      const out = String(log.output || '');
      if (t.includes('降級') || t.includes('容錯') || t.includes('切換')) {
        fallbackCount++;
      }
      if (t.includes('調用異常') || t.includes('報警') || out.includes('所有模型嘗試皆失敗')) {
        fatalCount++;
      }
      const isAiOp = t.includes('辨識') || t.includes('記餐') || t.includes('AI') || t.includes('智能') || t.includes('模型');
      if (isAiOp) {
        if (t.includes('異常') || t.includes('失敗') || out.includes('失敗') || out.includes('異常')) {
          fail++;
        } else {
          success++;
        }
      }
    });
    return { success, fail, fallbackCount, fatalCount };
  }, [normalizedLogs]);

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Export visible logs as JSON
  const exportLogsAsJson = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(filteredLogs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `daily-diet-logs-${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // ==========================================
  // 🔒 Render Password Gate Screen (If no permanent pass)
  // ==========================================
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#FFFDF5] p-4 flex items-center justify-center">
        <motion.div 
          animate={isShaking ? { x: [-10, 10, -10, 10, 0] } : {}}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md"
        >
          <div className="bg-white border-4 border-black rounded-[2.5rem] shadow-neo p-6 sm:p-8 space-y-6">
            <AnimatePresence mode="wait">
              {loginStep === 'CREDENTIALS' ? (
                <motion.div
                  key="step-credentials"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  {/* Header */}
                  <div className="text-center space-y-3">
                    <div className="w-20 h-20 bg-accent border-4 border-black rounded-3xl mx-auto flex items-center justify-center text-4xl shadow-neo-sm">
                      🛡️
                    </div>
                    <div>
                      <span className="bg-black text-white px-3 py-0.5 rounded-full text-[10px] font-black tracking-widest uppercase">
                        Maintainer Access · Step 1
                      </span>
                      <h2 className="text-2xl font-black italic tracking-tight mt-2">
                        {isEn ? 'System Log & API Monitor' : '雲端運作日誌與 API 監控中心'}
                      </h2>
                      <p className="text-xs font-bold text-zinc-500 mt-1 leading-relaxed">
                        {isEn 
                          ? 'Enter your maintainer name and password. A 6-digit OTP will be sent to your LINE and email.'
                          : '請輸入維護者帳號與密碼，通過後系統將自動發送 6 位數 OTP 驗證碼至您的 LINE 與信箱。'}
                      </p>
                    </div>
                  </div>

                  {/* Password Form */}
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Maintainer Name Field */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 block ml-1">
                        {isEn ? 'Maintainer Account' : '維護者帳號'}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={maintainerNameInput}
                          onChange={(e) => setMaintainerNameInput(e.target.value)}
                          placeholder={isEn ? 'Enter account' : '請輸入帳號'}
                          className="w-full bg-zinc-50 border-4 border-black p-3.5 pl-10 rounded-2xl font-bold text-sm outline-none focus:bg-white shadow-neo-xs transition-colors"
                        />
                        <User size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                      </div>
                    </div>

                    {/* Security Password Field */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 block ml-1">
                        {isEn ? 'Maintainer Security Password' : '維護者身分驗證密碼'}
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder={isEn ? 'Enter password' : '請輸入密碼'}
                          className="w-full bg-zinc-50 border-4 border-black p-3.5 pr-12 pl-10 rounded-2xl font-mono font-bold text-base outline-none focus:bg-white shadow-neo-xs transition-colors"
                          autoFocus
                        />
                        <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-black transition-colors"
                        >
                          {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                        </button>
                      </div>
                      {authError && (
                        <p className="text-xs font-black text-rose-600 flex items-center gap-1.5 mt-2 ml-1">
                          <AlertTriangle size={14} />
                          {authError}
                        </p>
                      )}
                    </div>

                    <NeoButton
                      type="submit"
                      variant="black"
                      disabled={isRegisteringAudit}
                      className="w-full h-14 text-base font-black italic shadow-neo-sm active:scale-95 flex items-center justify-center gap-2"
                    >
                      <KeyRound size={20} className="text-accent" />
                      {isRegisteringAudit 
                        ? (isEn ? 'Verifying...' : '校驗身分中...') 
                        : (isEn ? 'Verify & Request OTP' : '驗證身分並取得 OTP')}
                    </NeoButton>
                  </form>
                </motion.div>
              ) : (
                <motion.div
                  key="step-otp"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  {/* Header */}
                  <div className="text-center space-y-3">
                    <div className="w-20 h-20 bg-blue-100 border-4 border-black rounded-3xl mx-auto flex items-center justify-center text-4xl shadow-neo-sm">
                      🔐
                    </div>
                    <div>
                      <span className="bg-blue-600 text-white px-3 py-0.5 rounded-full text-[10px] font-black tracking-widest uppercase">
                        2FA Authentication · Step 2
                      </span>
                      <h2 className="text-2xl font-black italic tracking-tight mt-2">
                        {isEn ? 'Enter 6-Digit OTP' : '請輸入 6 位數動態驗證碼'}
                      </h2>
                      <p className="text-xs font-bold text-zinc-600 mt-1 leading-relaxed">
                        {isEn 
                          ? `OTP has been sent to your LINE and email (${maskedEmail}).`
                          : `驗證碼已推播至您的 LINE 官方帳號與管理員信箱 (${maskedEmail})。`}
                      </p>
                    </div>
                  </div>

                  {/* OTP Form */}
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div className="space-y-2">
                      <div className="relative">
                        <input
                          ref={otpInputRef}
                          type="text"
                          name="otp"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                            setOtpInput(val);
                            if (val.length === 6) {
                              setTimeout(() => {
                                document.getElementById('otp-submit-btn')?.click();
                              }, 80);
                            }
                          }}
                          placeholder="••••••"
                          className="w-full bg-blue-50/50 border-4 border-black p-4 rounded-2xl font-mono font-black text-3xl tracking-[0.35em] text-center outline-none focus:bg-white shadow-neo-xs transition-colors text-blue-800"
                          autoFocus
                        />
                      </div>

                      {/* Timer & Resend Status */}
                      <div className="flex items-center justify-between text-xs font-bold px-1">
                        <span className={`flex items-center gap-1 font-mono ${otpCountdown === 0 ? 'text-rose-600 font-black' : 'text-zinc-500'}`}>
                          <Clock size={13} />
                          {otpCountdown > 0 
                            ? `有效時間：${Math.floor(otpCountdown / 60)}:${String(otpCountdown % 60).padStart(2, '0')}`
                            : '驗證碼已逾時'}
                        </span>

                        <button
                          type="button"
                          onClick={handleResendOtp}
                          disabled={resendCooldown > 0 || isResendingOtp}
                          className={`text-xs font-black underline decoration-2 underline-offset-2 flex items-center gap-1 transition-colors ${
                            resendCooldown > 0 || isResendingOtp
                              ? 'text-zinc-400 cursor-not-allowed no-underline'
                              : 'text-blue-600 hover:text-blue-800'
                          }`}
                        >
                          <RefreshCw size={12} className={isResendingOtp ? 'animate-spin' : ''} />
                          {resendCooldown > 0 
                            ? `重新發送 (${resendCooldown}s)`
                            : (isResendingOtp ? '發送中...' : '重新發送驗證碼')}
                        </button>
                      </div>

                      {otpSuccessMsg && (
                        <p className="text-xs font-black text-emerald-600 flex items-center gap-1.5 mt-1 ml-1 bg-emerald-50 border border-emerald-300 p-2 rounded-xl">
                          <CheckCircle2 size={14} className="shrink-0" />
                          {otpSuccessMsg}
                        </p>
                      )}

                      {authError && (
                        <p className="text-xs font-black text-rose-600 flex items-center gap-1.5 mt-1 ml-1 bg-rose-50 border border-rose-300 p-2 rounded-xl">
                          <AlertTriangle size={14} className="shrink-0" />
                          {authError}
                        </p>
                      )}
                    </div>

                    <NeoButton
                      id="otp-submit-btn"
                      type="submit"
                      variant="black"
                      disabled={isVerifyingOtp || otpInput.length < 6}
                      className="w-full h-14 text-base font-black italic shadow-neo-sm active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <ShieldCheck size={20} className="text-accent" />
                      {isVerifyingOtp 
                        ? (isEn ? 'Verifying OTP...' : '驗證動態密碼中...') 
                        : (isEn ? 'Verify & Access Dashboard' : '確認驗證並登入後台')}
                    </NeoButton>
                  </form>

                  {/* Back to Step 1 */}
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginStep('CREDENTIALS');
                        setAuthError('');
                        setOtpSuccessMsg('');
                      }}
                      className="text-xs font-black text-zinc-500 hover:text-black hover:underline transition-colors"
                    >
                      ← 返回重新輸入帳號密碼
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Back Button */}
            <div className="pt-2 border-t-2 border-dashed border-zinc-200">
              <button
                onClick={onBack}
                type="button"
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-black text-xs text-zinc-500 hover:text-black hover:bg-zinc-100 transition-all"
              >
                <ArrowLeft size={16} />
                {isEn ? 'Back to Daily Diet' : '返回飲食紀錄主畫面'}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  // ==========================================
  // 📊 Render Main Dashboard Screen
  // ==========================================
  const successCount = Math.max(aiQuota?.successCount || 0, logAiStats.success);
  const failCount = Math.max(aiQuota?.failCount || 0, logAiStats.fail);
  const totalCalls = successCount + failCount;
  const successRate = totalCalls > 0 ? Math.round((successCount / totalCalls) * 100) : 100;

  const quotaUsed = Math.max(aiQuota?.used || 0, totalCalls);
  const quotaMax = aiQuota?.limit || aiQuota?.max || 1500;
  const quotaPercent = Math.min(Math.round((quotaUsed / quotaMax) * 100), 100);
  const currentRpm = aiQuota?.currentRpm || aiQuota?.rpm || 0;
  const maxRpm = aiQuota?.rpmLimit || aiQuota?.maxRpm || 15;
  const rpmPercent = Math.min(Math.round((currentRpm / maxRpm) * 100), 100);
  const models = aiQuota?.models || {};
  const exhaustedModels = aiQuota?.exhaustedModels || {};
  const exhaustedList = Array.isArray(aiQuota?.exhaustedList) ? aiQuota.exhaustedList : Object.keys(exhaustedModels);
  const recentErrors = Array.isArray(aiQuota?.recentErrors) ? aiQuota.recentErrors : [];

  return (
    <div className="min-h-screen bg-[#FFFDF5] p-3 sm:p-6 lg:p-8 w-full max-w-full overflow-x-hidden space-y-5">
      {/* 🏷️ Top Permanent Pass Status Badge */}
      <div className="bg-emerald-50 border-3 border-black rounded-2xl px-4 py-2.5 shadow-neo-xs flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-emerald-950">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="bg-emerald-500 text-white p-1 rounded-lg">
            <Check size={14} strokeWidth={3} />
          </span>
          <span className="font-black">
            {isEn ? 'Permanent Maintainer Pass Active' : '已核發本機永久維護者通行證'}
          </span>
          <span className="font-black bg-black text-white px-2 py-0.5 rounded-lg text-[10px]">
            👤 {maintainerName}
          </span>
          {clientInfo && (
            <span className="font-mono text-[11px] text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-lg border border-emerald-300 flex items-center gap-1">
              <MapPin size={11} /> {clientInfo.location} · 🌐 {clientInfo.ip} · 💻 {clientInfo.os} ({clientInfo.browser})
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !isFounderUser();
            setFounderStatus(next, next ? {
              name: maintainerName || '維護者',
              number: 'NO. 000 (維護者)',
              greeting: '維護者特權測試模式',
              addedAt: new Date().toLocaleString()
            } : null);
            alert(next ? (isEn ? '🎖️ Founder Supporter Perks Activated for this browser! Return to tracker to see the golden badge!' : '🎖️ 已立即為本機開通【創始支持者】特權！返回前台即可看到金色流光與徽章！') : (isEn ? 'Founder status removed for this browser' : 'ℹ️ 已關閉本機創始支持者特權'));
          }}
          className="bg-amber-400 hover:bg-amber-300 text-black px-2.5 py-1 rounded-xl border-2 border-black font-black text-[10px] shadow-neo-xs active:scale-95 cursor-pointer flex items-center gap-1 ml-auto"
          title="點擊切換本機前台是否顯示創始支持者特權"
        >
          <span>🎖️ 前台創始特權：{isFounderUser() ? '已開通' : '未開通 (點擊開通)'}</span>
        </button>
        <button
          onClick={handleRevokePermanentPass}
          className="text-[11px] font-black text-rose-600 hover:text-rose-800 underline decoration-2 underline-offset-2 ml-2"
        >
          {isEn ? 'Revoke Pass & Lock' : '註銷永久通行證並鎖定'}
        </button>
      </div>

      {/* Navigation & Header */}
      <header className="bg-white border-4 border-black rounded-[2.5rem] p-4 sm:p-6 shadow-neo space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Title & Live Status */}
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="bg-black text-white p-2.5 rounded-2xl hover:bg-accent hover:text-black transition-colors border-2 border-black active:scale-95 shadow-neo-xs shrink-0"
              title={isEn ? 'Back to Tracker' : '返回主畫面'}
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-black italic tracking-tight leading-none">
                  🐼 {isEn ? 'Live System & API Monitor' : '實時系統運作與 API 流量監控'}
                </h1>
                <span className="flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-400 px-2 py-0.5 rounded-full text-[9px] font-black uppercase">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
                  KIBANA DISCOVER
                </span>
              </div>
              <p className="text-[10px] sm:text-xs font-bold text-zinc-500 mt-1">
                {lastFetchedAt 
                  ? `${isEn ? 'Last updated:' : '最後同步：'} ${lastFetchedAt.toLocaleTimeString()}`
                  : (isEn ? 'Connecting...' : '連線同步中...')}
                {autoRefreshInterval > 0 && ` · ${countdown}s ${isEn ? 'next refresh' : '後自動更新'}`}
                {isLoading && (
                  <span className="ml-2 text-emerald-600 font-black animate-pulse">
                    ⚡ {isEn ? 'Syncing...' : '同步最新中...'}
                  </span>
                )}
              </p>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="bg-emerald-100 text-emerald-900 border border-emerald-400 px-2 py-0.5 rounded-lg text-[10px] font-black flex items-center gap-1 shadow-neo-xs">
                  <span>🛡️</span> {isEn ? 'Google Sheets Archive: 30+ Days Guaranteed Retention' : '試算表永久存檔 · 保證留存 30 天以上'}
                </span>
                <span className="text-[10px] font-bold text-zinc-400">
                  ({isEn ? `Loaded ${normalizedLogs.length} logs (${retentionDays ? `past ${retentionDays} days` : 'all history'})` : `已載入過去 ${retentionDays ? `${retentionDays} 天` : '全量'} 共 ${normalizedLogs.length} 筆日誌`})
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Retention Range Selector */}
            <div className="flex items-center gap-1 bg-amber-50 border-2 border-black rounded-xl p-1 text-xs font-bold shadow-neo-xs">
              <Database size={14} className="text-amber-700 ml-1" />
              <span className="text-[11px] font-black text-amber-900 hidden sm:inline">{isEn ? 'Range:' : '範圍:'}</span>
              <select
                value={retentionDays}
                onChange={(e) => {
                  const d = Number(e.target.value);
                  setRetentionDays(d);
                  fetchDashboardData(false, d, logLimit);
                }}
                className="bg-transparent font-black text-xs outline-none cursor-pointer pr-1 text-amber-950"
              >
                <option value={1}>{isEn ? 'Last 24 Hours (Fastest)' : '最近 24 小時 (極速)'}</option>
                <option value={7}>{isEn ? 'Last 7 Days ⭐ (Recommended)' : '最近 7 天 ⭐ (推薦秒開)'}</option>
                <option value={30}>{isEn ? 'Last 30 Days (1 Month)' : '最近 30 天 (1個月)'}</option>
                <option value={60}>{isEn ? 'Last 60 Days (2 Months)' : '最近 60 天 (2個月)'}</option>
                <option value={90}>{isEn ? 'Last 90 Days (3 Months)' : '最近 90 天 (3個月)'}</option>
                <option value={0}>{isEn ? 'All Historical' : '全部歷史紀錄'}</option>
              </select>
            </div>

            {/* Auto Refresh Select */}
            <div className="flex items-center gap-1 bg-zinc-100 border-2 border-black rounded-xl p-1 text-xs font-bold">
              <Clock size={14} className="text-zinc-500 ml-1" />
              <select
                value={autoRefreshInterval}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setAutoRefreshInterval(val);
                  setCountdown(val);
                }}
                className="bg-transparent font-black text-xs outline-none cursor-pointer pr-1"
              >
                <option value={0}>{isEn ? 'Auto: Off' : '自動: 關閉'}</option>
                <option value={10}>10s</option>
                <option value={30}>30s ⭐</option>
                <option value={60}>60s</option>
              </select>
            </div>

            {/* Manual Refresh */}
            <NeoButton
              variant="white"
              onClick={() => fetchDashboardData(false)}
              disabled={isLoading}
              className="h-10 px-3 text-xs font-black flex items-center gap-1.5 shadow-neo-xs"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              {isLoading ? (isEn ? 'Syncing...' : '讀取中...') : (isEn ? 'Refresh' : '重新整理')}
            </NeoButton>

            {/* Cloud Archive / Google Sheets Link */}
            {sheetUrl && (
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-3 bg-emerald-50 border-2 border-black rounded-2xl flex items-center gap-1.5 text-xs font-black text-emerald-900 hover:bg-emerald-100 transition-colors shadow-neo-xs"
                title={sheetUrl.includes('gist') ? '前往 GitHub Gist 永久日誌庫' : '前往 Google Sheets 試算表'}
              >
                <FileSpreadsheet size={14} />
                <span className="hidden sm:inline">{sheetUrl.includes('gist') ? (isEn ? 'Gist Archive' : 'Gist 雲端日誌庫') : (isEn ? 'Google Sheet' : '雲端試算表')}</span>
                <ExternalLink size={12} />
              </a>
            )}

            {/* Export JSON */}
            <button
              onClick={exportLogsAsJson}
              className="h-10 px-3 bg-zinc-100 hover:bg-zinc-200 border-2 border-black rounded-2xl flex items-center gap-1.5 text-xs font-black text-black transition-colors shadow-neo-xs"
              title="匯出篩選日誌 JSON"
            >
              <Download size={14} />
              <span className="hidden sm:inline">JSON</span>
            </button>

            {/* Purge Invalid User Logs */}
            <button
              onClick={handlePurgeInvalidLogs}
              disabled={isPurgingInvalid}
              className="h-10 px-3 bg-rose-50 hover:bg-rose-100 border-2 border-black rounded-2xl flex items-center gap-1.5 text-xs font-black text-rose-800 transition-colors shadow-neo-xs disabled:opacity-50"
              title="一鍵自 Google Sheets 實體刪除 8 個異常用戶名（如食物名、line_api、18等）日誌列"
            >
              <Trash2 size={14} className={isPurgingInvalid ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">{isPurgingInvalid ? (isEn ? 'Cleaning...' : '清理中...') : (isEn ? 'Purge Invalid' : '清理異常用戶日誌')}</span>
            </button>

            {/* LINE Official Broadcast Hub (Encrypted Auth) */}
            <button
              onClick={() => {
                setShowLineBroadcastModal(true);
                fetchLineQuota();
              }}
              className="h-10 px-3 bg-[#06C755] hover:bg-[#05b34c] border-2 border-black rounded-2xl flex items-center gap-1.5 text-xs font-black text-white transition-all shadow-neo-xs hover:shadow-neo active:translate-x-0.5 active:translate-y-0.5"
              title="開啟 LINE 官方廣播與推播控制台 (需加密認證)"
            >
              <Megaphone size={14} className="text-white shrink-0" />
              <span>{isEn ? 'LINE Broadcast' : 'LINE 廣播推播'}</span>
            </button>

            {/* 💌 VIP Reply Assistant Generator */}
            <button
              onClick={() => {
                setReplyModalData({ email: '', name: '', type: 'sponsor', feedback: '' });
                setShowReplyModal(true);
              }}
              className="h-10 px-3.5 bg-amber-400 hover:bg-amber-300 border-2 border-black rounded-2xl flex items-center gap-1.5 text-xs font-black text-black transition-all shadow-neo-xs hover:shadow-neo active:translate-x-0.5 active:translate-y-0.5"
              title="開啟精美回信模板生成小助手（支援一鍵複製圖文與 Gmail 撰寫）"
            >
              <Sparkles size={14} className="text-black shrink-0" />
              <span>{isEn ? 'Reply Helper' : '💌 生成精美回信'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Fetch Error Banner */}
      {fetchError && (
        <div className="bg-rose-50 border-4 border-rose-500 p-4 rounded-3xl flex items-center gap-3 text-rose-800 font-bold text-sm shadow-neo-sm">
          <AlertTriangle size={24} className="text-rose-600 shrink-0" />
          <div className="flex-1">
            <span className="font-black">{isEn ? 'Failed to fetch logs from GAS:' : '無法自雲端伺服器取得日誌：'}</span> {fetchError}
          </div>
          <NeoButton variant="black" onClick={() => fetchDashboardData(false)} className="text-xs h-8 px-3">
            {isEn ? 'Retry' : '重試'}
          </NeoButton>
        </div>
      )}

      {/* 🚀 Hero KPI Grid (API Quota & Health Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Daily Quota Usage */}
        <div className="bg-white border-4 border-black rounded-[2rem] p-4 shadow-neo space-y-3 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400 flex items-center gap-1">
              <Activity size={14} className="text-black" />
              {isEn ? 'Daily AI Quota' : '當日 AI 呼叫額度'}
            </span>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border border-black ${quotaPercent >= 90 ? 'bg-rose-100 text-rose-800' : quotaPercent >= 70 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
              {quotaPercent}%
            </span>
          </div>

          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-black font-mono tracking-tight">{quotaUsed}</span>
              <span className="text-xs font-black font-mono text-zinc-400">/ {quotaMax} calls</span>
            </div>
            {/* Progress Bar */}
            <div className="w-full h-3 bg-zinc-100 border-2 border-black rounded-full overflow-hidden mt-2">
              <div
                className={`h-full transition-all duration-700 ${quotaPercent >= 90 ? 'bg-rose-500' : quotaPercent >= 70 ? 'bg-amber-400' : 'bg-accent'}`}
                style={{ width: `${quotaPercent}%` }}
              />
            </div>
          </div>
          <p className="text-[9px] font-bold text-zinc-400">
            {isEn ? 'Resets at 00:00 Taiwan Time (GMT+8)' : '每日台灣時間 00:00 自動重設歸零'}
          </p>
        </div>

        {/* KPI 2: Real-time RPM */}
        <div className="bg-white border-4 border-black rounded-[2rem] p-4 shadow-neo space-y-3 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400 flex items-center gap-1">
              <Zap size={14} className="text-amber-500" />
              {isEn ? 'Rolling Rate (RPM)' : '即時速率限制 (RPM)'}
            </span>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border border-black ${currentRpm >= 12 ? 'bg-rose-100 text-rose-800 animate-pulse' : currentRpm >= 8 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
              {currentRpm >= 12 ? 'HIGH' : currentRpm >= 8 ? 'NORMAL' : 'CLEAR'}
            </span>
          </div>

          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-black font-mono tracking-tight">{currentRpm}</span>
              <span className="text-xs font-black font-mono text-zinc-400">/ {maxRpm} RPM max</span>
            </div>
            {/* RPM Meter */}
            <div className="w-full h-3 bg-zinc-100 border-2 border-black rounded-full overflow-hidden mt-2">
              <div
                className={`h-full transition-all duration-500 ${currentRpm >= 12 ? 'bg-rose-500' : currentRpm >= 8 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${rpmPercent}%` }}
              />
            </div>
          </div>
          <p className="text-[9px] font-bold text-zinc-400">
            {isEn ? 'Sliding 60-second window quota guard' : '動態 60 秒滾動防刷保護窗口'}
          </p>
        </div>

        {/* KPI 3: Success Rate */}
        <div 
          onClick={() => setSelectedCategory('ALERT')}
          className="bg-white border-4 border-black rounded-[2rem] p-4 shadow-neo space-y-3 relative overflow-hidden cursor-pointer hover:shadow-neo-lg transition-all"
          title={isEn ? 'Click to view Error logs' : '點擊查看異常日誌'}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400 flex items-center gap-1">
              <CheckCircle2 size={14} className="text-emerald-500" />
              {isEn ? 'Success Rate' : 'AI 調用成功率'}
            </span>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-zinc-100 border border-black text-black">
              {totalCalls} {isEn ? 'Total' : '總次數'}
            </span>
          </div>

          <div>
            <div className="flex items-baseline gap-1">
              <span className={`text-3xl font-black font-mono tracking-tight ${successRate >= 90 ? 'text-emerald-600' : successRate >= 70 ? 'text-amber-600' : 'text-rose-600'}`}>{successRate}%</span>
              <span className="text-xs font-bold text-zinc-400 ml-1">
                ({successCount} OK / {failCount} Err)
              </span>
            </div>
            {/* Split Bar */}
            <div className="w-full h-3 bg-zinc-100 border-2 border-black rounded-full overflow-hidden mt-2 flex">
              <div className="bg-emerald-500 h-full" style={{ width: `${successRate}%` }} />
              <div className="bg-rose-500 h-full" style={{ width: `${100 - successRate}%` }} />
            </div>
          </div>
          <p className="text-[9px] font-bold text-zinc-400">
            {failCount > 0 ? (
              (logAiStats.fatalCount > 0 || recentErrors.length > 0) ? (
                isEn 
                  ? `⚠️ ${failCount} model errors (${Math.max(logAiStats.fatalCount, recentErrors.length)} fatal, others auto-recovered via fallback)` 
                  : `⚠️ ${failCount} 次底層模型異常（含 ${Math.max(logAiStats.fatalCount, recentErrors.length)} 次最終失敗，其餘已自動降級成功）`
              ) : (
                isEn 
                  ? `🔄 ${failCount} fallback retries (all auto-recovered by backup models, 0 fatal)` 
                  : `🔄 ${failCount} 次單一模型異常（均已由備援模型自動降級救回，最終 100% 成功）`
              )
            ) : (
              isEn ? '🟢 All calls executed smoothly with zero errors' : '🟢 所有調用正常執行，無故障通報'
            )}
          </p>
        </div>

        {/* KPI 4: Active Models Distribution */}
        <div className="bg-white border-4 border-black rounded-[2rem] p-4 shadow-neo space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between gap-1 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400 flex items-center gap-1">
              <Cpu size={14} className="text-purple-500" />
              {isEn ? 'Models Active' : '活躍 Gemini 模型'}
            </span>
            <div className="flex items-center gap-1">
              {aiQuota?.lastSuccessfulModel && (
                <span className="text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 rounded-md" title="最後成功調用之模型">
                  ✅ {aiQuota.lastSuccessfulModel}
                </span>
              )}
              {exhaustedList.length > 0 && (
                <span className="text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 rounded-md" title="今日已達 RPD 上限並自動降權之模型">
                  ⚡ {exhaustedList.length} 款降權
                </span>
              )}
              <span className="text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-300 px-2 py-0.5 rounded-full">
                {Object.keys(models).length} {isEn ? 'Models' : '款模型'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 max-h-[85px] overflow-y-auto custom-scrollbar pr-1">
            {Object.keys(models).length === 0 ? (
              <p className="text-xs font-bold text-zinc-400 italic pt-2">
                {isEn ? 'No model calls recorded yet today.' : '今日尚無模型調用紀錄'}
              </p>
            ) : (
              Object.entries(models).map(([mName, mStats]) => {
                const isExhausted = Boolean(exhaustedModels[mName]);
                const isCurrent = mName === aiQuota?.lastSuccessfulModel;
                return (
                  <div 
                    key={mName} 
                    className={`flex items-center justify-between text-xs font-bold border rounded-lg px-2 py-1 transition-all ${
                      isExhausted 
                        ? 'bg-amber-50/80 border-amber-300' 
                        : isCurrent 
                        ? 'bg-emerald-50/80 border-emerald-300' 
                        : 'bg-zinc-50 border-black/10'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate max-w-[170px]">
                      {isCurrent && <span className="text-emerald-600 font-black text-xs">●</span>}
                      {isExhausted && <span className="text-amber-500 font-black text-xs" title="今日 RPD 額滿，已移至末位">⚠️</span>}
                      <span className={`font-mono text-[10px] truncate ${isExhausted ? 'line-through text-zinc-500' : ''}`}>
                        {mName}
                      </span>
                      {isExhausted && (
                        <span className="text-[8px] bg-amber-200 text-amber-900 px-1 py-0.2 rounded font-black whitespace-nowrap">
                          {isEn ? 'RPD Max' : 'RPD 額滿降權'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px]">
                      <span className="bg-black text-white px-1.5 py-0.2 rounded font-black">{mStats.count || 0}</span>
                      {mStats.fail > 0 && <span className="text-rose-600 font-black">({mStats.fail}x)</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {exhaustedList.length > 0 && (
            <p className="text-[9px] font-bold text-amber-700 bg-amber-50/80 border border-amber-200 rounded-md px-2 py-0.5 flex items-center justify-between">
              <span>⚡ {isEn ? `${exhaustedList.length} model(s) hit RPD, moved to fallback tail` : `今日 ${exhaustedList.length} 款模型 RPD 額滿已降權至候補末位`}</span>
              <span className="text-zinc-500 font-normal">{isEn ? 'resets 00:00' : '明日 00:00 重置'}</span>
            </p>
          )}
        </div>
      </div>

      {/* 🛡️ Latest Maintainer Login Session Widget */}
      {(lastMaintainerLogin || clientInfo) && (
        <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-pink-50 border-4 border-black rounded-[2rem] p-4 sm:p-5 shadow-neo space-y-2 relative overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-purple-200 pb-2">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-black text-white rounded-xl text-xs">
                🛡️
              </span>
              <h3 className="font-black text-sm italic tracking-tight text-purple-950">
                {isEn ? 'Latest Maintainer Login Session (Audited)' : '最新後台維護者登入日誌審核'}
              </h3>
              <span className="bg-purple-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                SECURITY LOG
              </span>
            </div>
            <span className="font-mono text-xs font-black text-purple-800">
              🕒 {lastMaintainerLogin?.time || clientInfo?.timestamp?.replace('T', ' ').slice(0, 19) || '剛剛'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="bg-white/80 border-2 border-purple-200 rounded-xl p-2.5">
              <span className="text-[10px] font-black uppercase text-purple-400 block">
                {isEn ? 'Maintainer Name' : '使用者名字'}
              </span>
              <span className="font-black text-xs text-black flex items-center gap-1 mt-0.5">
                <User size={12} className="text-purple-600" />
                {lastMaintainerLogin?.userName || maintainerName || '系統維護者'}
              </span>
            </div>

            <div className="bg-white/80 border-2 border-purple-200 rounded-xl p-2.5">
              <span className="text-[10px] font-black uppercase text-purple-400 block">
                {isEn ? 'IP Address' : '來源 IP 地址'}
              </span>
              <span className="font-mono font-black text-xs text-purple-900 flex items-center gap-1 mt-0.5">
                <Globe size={12} className="text-purple-600" />
                {lastMaintainerLogin?.ip || clientInfo?.ip || '未知 IP'}
              </span>
            </div>

            <div className="bg-white/80 border-2 border-purple-200 rounded-xl p-2.5">
              <span className="text-[10px] font-black uppercase text-purple-400 block">
                {isEn ? 'Location' : '地理登入位置'}
              </span>
              <span className="font-black text-xs text-zinc-900 flex items-center gap-1 mt-0.5 truncate">
                <MapPin size={12} className="text-rose-500 shrink-0" />
                <span className="truncate">{lastMaintainerLogin?.location || clientInfo?.location || 'Direct / Local'}</span>
              </span>
            </div>

            <div className="bg-white/80 border-2 border-purple-200 rounded-xl p-2.5">
              <span className="text-[10px] font-black uppercase text-purple-400 block">
                {isEn ? 'OS & Browser' : '系統與瀏覽器'}
              </span>
              <span className="font-mono text-xs font-bold text-zinc-700 flex items-center gap-1 mt-0.5 truncate">
                <Laptop size={12} className="text-indigo-600 shrink-0" />
                <span className="truncate">
                  {lastMaintainerLogin?.os || clientInfo?.os || 'OS'} · {lastMaintainerLogin?.browser || clientInfo?.browser || 'Browser'}
                </span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 👥 Active & Heavy Users Analytics Hub (實時用戶活躍度與重度使用分析看板) */}
      <div className="bg-white border-4 border-black rounded-[2.5rem] p-4 sm:p-6 shadow-neo space-y-4">
        {/* Header with Title & Expand Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-dashed border-zinc-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 bg-gradient-to-br from-amber-400 to-rose-500 text-white rounded-2xl border-2 border-black shadow-neo-xs">
              <Flame size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-black italic tracking-tight text-black flex items-center gap-1.5">
                  {isEn ? 'Active & Heavy Users Intelligence' : '👥 活躍人數統計與重度用戶深度畫像'}
                </h2>
                <span className="bg-gradient-to-r from-amber-500 to-rose-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase shadow-neo-xs flex items-center gap-1">
                  <Sparkles size={10} /> POWER USERS
                </span>
              </div>
              <p className="text-[11px] font-bold text-zinc-500">
                {isEn 
                  ? `Based on ${normalizedLogs.length} interactions across ${retentionDays ? `past ${retentionDays} days` : 'all history'}` 
                  : `基於過去 ${retentionDays ? `${retentionDays} 天` : '全歷史'} 載入之 ${normalizedLogs.length} 筆運作日誌深度歸納`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsUserHubExpanded(!isUserHubExpanded)}
              className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 border-2 border-black rounded-xl text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 shadow-neo-xs cursor-pointer"
            >
              {isUserHubExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span>{isUserHubExpanded ? (isEn ? 'Collapse' : '收合統計') : (isEn ? 'Expand' : '展開統計')}</span>
            </button>
          </div>
        </div>

        {isUserHubExpanded && (
          <div className="space-y-4">
            {/* 4 Core Active Metrics Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {/* DAU */}
              <div 
                onClick={() => setUserTierFilter(userTierFilter === 'TODAY' ? 'ALL' : 'TODAY')}
                className={`border-2 border-black rounded-2xl p-3 sm:p-4 cursor-pointer transition-all ${
                  userTierFilter === 'TODAY' ? 'bg-emerald-100 ring-2 ring-black shadow-neo-xs' : 'bg-emerald-50/70 hover:bg-emerald-100/70 shadow-neo-xs'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> {isEn ? 'Today Active (DAU)' : '今日活躍人數 (DAU)'}</span>
                </div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-950">{userAnalytics.todayActiveCount}</span>
                  <span className="text-xs font-bold text-emerald-700">{isEn ? 'users today' : '人今日使用'}</span>
                </div>
                <p className="text-[9px] font-bold text-emerald-600/90 mt-1 truncate">
                  {isEn ? 'Active within past 24 hours' : '當日發起過餐點或互動'}
                </p>
              </div>

              {/* Heavy / Power Users */}
              <div 
                onClick={() => setUserTierFilter(userTierFilter === 'HEAVY' ? 'ALL' : 'HEAVY')}
                className={`border-2 border-black rounded-2xl p-3 sm:p-4 cursor-pointer transition-all ${
                  userTierFilter === 'HEAVY' ? 'bg-rose-100 ring-2 ring-black shadow-neo-xs' : 'bg-rose-50/70 hover:bg-rose-100/70 shadow-neo-xs'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-rose-800">
                  <span className="flex items-center gap-1">🔥 {isEn ? 'Power Users' : '重度核心用戶'}</span>
                  <span className="text-[9px] bg-rose-200 text-rose-900 px-1.5 py-0.2 rounded font-black">≥15次</span>
                </div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-rose-950">{userAnalytics.heavyUserCount}</span>
                  <span className="text-xs font-bold text-rose-700">{isEn ? 'heavy users' : '位重度用戶'}</span>
                </div>
                <p className="text-[9px] font-bold text-rose-600/90 mt-1 truncate">
                  {isEn ? 'High frequency & continuous tracking' : '連續多日記餐與深度依賴'}
                </p>
              </div>

              {/* Active Users */}
              <div 
                onClick={() => setUserTierFilter(userTierFilter === 'ACTIVE' ? 'ALL' : 'ACTIVE')}
                className={`border-2 border-black rounded-2xl p-3 sm:p-4 cursor-pointer transition-all ${
                  userTierFilter === 'ACTIVE' ? 'bg-blue-100 ring-2 ring-black shadow-neo-xs' : 'bg-blue-50/70 hover:bg-blue-100/70 shadow-neo-xs'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-blue-800">
                  <span className="flex items-center gap-1">⚡ {isEn ? 'Active Users' : '常態活躍用戶'}</span>
                  <span className="text-[9px] bg-blue-200 text-blue-900 px-1.5 py-0.2 rounded font-black">5~14次</span>
                </div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-blue-950">{userAnalytics.activeUserCount}</span>
                  <span className="text-xs font-bold text-blue-700">{isEn ? 'active users' : '位活躍用戶'}</span>
                </div>
                <p className="text-[9px] font-bold text-blue-600/90 mt-1 truncate">
                  {isEn ? 'Steady recurring engagement' : '定期記餐與補水互動'}
                </p>
              </div>

              {/* Total Unique & Avg */}
              <div 
                onClick={() => setUserTierFilter('ALL')}
                className={`border-2 border-black rounded-2xl p-3 sm:p-4 cursor-pointer transition-all ${
                  userTierFilter === 'ALL' ? 'bg-amber-100 ring-2 ring-black shadow-neo-xs' : 'bg-amber-50/70 hover:bg-amber-100/70 shadow-neo-xs'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-800">
                  <span className="flex items-center gap-1">👥 {isEn ? 'Total Unique' : '區間總使用者'}</span>
                  <span className="text-[9px] bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded font-black">
                    {userAnalytics.avgActionsPerUser} {isEn ? 'acts/usr' : '次/人均'}
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-amber-950">{userAnalytics.totalUniqueUsers}</span>
                  <span className="text-xs font-bold text-amber-700">{isEn ? 'total users' : '人累計互動'}</span>
                </div>
                <p className="text-[9px] font-bold text-amber-700/90 mt-1 truncate">
                  {isEn ? `${userAnalytics.casualUserCount} casual / new users` : `含 ${userAnalytics.casualUserCount} 位新進與輕度用戶`}
                </p>
              </div>
            </div>

            {/* Filter Pills for Leaderboard */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-black text-zinc-500 mr-1">{isEn ? 'Filter Tier:' : '用戶分層：'}</span>
                {[
                  { id: 'ALL', label: isEn ? `All (${userAnalytics.usersList.length})` : `全部 (${userAnalytics.usersList.length})` },
                  { id: 'FOUNDER', label: isEn ? `🎖️ Founders (${founderCount})` : `🎖️ 創始支持者 (${founderCount})` },
                  { id: 'HEAVY', label: isEn ? `🔥 Power (${userAnalytics.heavyUserCount})` : `🔥 重度核心 (${userAnalytics.heavyUserCount})` },
                  { id: 'ACTIVE', label: isEn ? `⚡ Active (${userAnalytics.activeUserCount})` : `⚡ 常態活躍 (${userAnalytics.activeUserCount})` },
                  { id: 'TODAY', label: isEn ? `🟢 Today Active (${userAnalytics.todayActiveCount})` : `🟢 今日在線 (${userAnalytics.todayActiveCount})` }
                ].map((tier) => (
                  <button
                    key={tier.id}
                    onClick={() => setUserTierFilter(tier.id)}
                    className={`px-3 py-1 rounded-xl text-xs font-black transition-all border-2 cursor-pointer ${
                      userTierFilter === tier.id
                        ? 'bg-black text-white border-black shadow-neo-xs'
                        : tier.id === 'FOUNDER' && founderCount > 0
                        ? 'bg-amber-100 text-amber-900 border-amber-300 hover:border-black'
                        : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-black'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>

              {/* Founder Management Quick Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenFounderModal()}
                  className="px-2.5 py-1 bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-500 hover:to-yellow-400 text-black border-2 border-black rounded-xl text-xs font-black flex items-center gap-1 shadow-neo-xs active:scale-95 transition-all cursor-pointer"
                  title="手動登記新的創始支持者"
                >
                  <span>➕</span>
                  <span>{isEn ? 'Add Supporter' : '手動登記支持者'}</span>
                </button>
                {founderCount > 0 && (
                  <button
                    type="button"
                    onClick={handleExportFounders}
                    className="px-2 py-1 bg-white hover:bg-zinc-100 text-zinc-700 border-2 border-black rounded-xl text-xs font-black flex items-center gap-1 shadow-neo-xs active:scale-95 transition-all cursor-pointer"
                    title="匯出創始支持者名冊 (JSON)"
                  >
                    <Download size={13} />
                    <span>{isEn ? 'Export' : '匯出名冊'}</span>
                  </button>
                )}
              </div>

              {/* Selected User Notice */}
              {selectedUser !== 'ALL' && (
                <div className="w-full flex items-center gap-1.5 text-xs font-bold bg-blue-50 border border-blue-300 text-blue-900 px-2.5 py-1 rounded-xl">
                  <span>🎯 目前日誌僅聚焦用戶：<strong>{selectedUser}</strong></span>
                  <button
                    onClick={() => setSelectedUser('ALL')}
                    className="underline text-[10px] font-black hover:text-black ml-1 cursor-pointer"
                  >
                    解除篩選
                  </button>
                </div>
              )}
            </div>

            {/* Power Users Leaderboard Cards Grid */}
            {displayedPowerUsers.length === 0 ? (
              <div className="bg-zinc-50 border-2 border-dashed border-zinc-200 rounded-2xl p-6 text-center text-xs font-bold text-zinc-400">
                {isEn ? 'No users matching the selected activity filter.' : '此分層分類下暫無符合之使用者。'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedPowerUsers.map((u, idx) => {
                  const isSelected = selectedUser === u.name;
                  const isTop1 = idx === 0 && userTierFilter === 'ALL';
                  const isTop2 = idx === 1 && userTierFilter === 'ALL';
                  const isTop3 = idx === 2 && userTierFilter === 'ALL';
                  const topCount = userAnalytics.usersList[0]?.totalActions || 1;
                  const percentOfTop = Math.min(Math.round((u.totalActions / topCount) * 100), 100);
                  const isFounderUser = checkIsFounder(u.userId, u.name, u.email);

                  return (
                    <div
                      key={u.key}
                      onClick={() => setSelectedUser(isSelected ? 'ALL' : u.name)}
                      className={`border-3 border-black rounded-2xl p-3.5 space-y-2.5 transition-all cursor-pointer relative ${
                        isSelected 
                          ? 'bg-amber-100 ring-4 ring-black shadow-neo' 
                          : isFounderUser
                          ? 'bg-gradient-to-br from-amber-50 to-yellow-50/80 border-amber-900/60 hover:bg-amber-100/60 shadow-neo-xs hover:shadow-neo'
                          : u.tier === 'HEAVY'
                          ? 'bg-white hover:bg-rose-50/50 shadow-neo-xs hover:shadow-neo'
                          : 'bg-white hover:bg-zinc-50 shadow-neo-xs'
                      }`}
                    >
                      {/* Card Top: Rank + Name + Tier Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-mono font-black text-xs shrink-0 border-2 border-black ${
                            isFounderUser ? 'bg-amber-400 text-black' : isTop1 ? 'bg-amber-400 text-black' : isTop2 ? 'bg-zinc-200 text-black' : isTop3 ? 'bg-amber-700 text-white' : 'bg-zinc-100 text-zinc-700'
                          }`}>
                            {isFounderUser ? '🎖️' : isTop1 ? '🥇' : isTop2 ? '🥈' : isTop3 ? '🥉' : idx + 1}
                          </span>
                          <div className="truncate">
                            <h4 className="font-black text-sm text-black truncate flex items-center gap-1.5" title={u.name}>
                              <span>{u.name}</span>
                              {isFounderUser && (
                                <span className="text-[10px] bg-gradient-to-r from-amber-400 to-yellow-300 text-amber-950 font-black px-1.5 py-0.2 rounded-md border border-amber-500 shadow-xs shrink-0 flex items-center gap-0.5">
                                  <span>🎖️</span>
                                  <span className="text-[9px]">創始者</span>
                                </span>
                              )}
                            </h4>
                            <span className="font-mono text-[10px] text-zinc-400 truncate block">
                              {u.isLine ? (u.userId.startsWith('U') ? `LINE #${u.userId.slice(-6)}` : '🟢 LINE 用戶') : '🌐 Web 飲食管家'}
                              {isFounderUser?.note && <span className="text-amber-800 ml-1 font-bold">· {isFounderUser.note}</span>}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border border-black ${
                            isFounderUser
                              ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-amber-950 shadow-neo-xs'
                              : u.tier === 'HEAVY' 
                              ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-neo-xs' 
                              : u.tier === 'ACTIVE' 
                              ? 'bg-blue-100 text-blue-900 border-blue-400' 
                              : 'bg-zinc-100 text-zinc-700'
                          }`}>
                            {isFounderUser ? '🎖️ 創始支持者' : u.tier === 'HEAVY' ? '🔥 重度核心' : u.tier === 'ACTIVE' ? '⚡ 活躍' : '🌱 輕度'}
                          </span>
                          {u.isTodayActive && (
                            <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-300 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" /> 今日在線
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Interaction Progress Bar */}
                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between text-xs font-mono font-black">
                          <span className="text-zinc-500 text-[10px] font-sans">總互動呼叫</span>
                          <span className="text-black text-sm">{u.totalActions} <span className="text-[10px] font-normal text-zinc-400">次 ({u.activeDaysCount} 天活躍)</span></span>
                        </div>
                        <div className="w-full h-2 bg-zinc-100 border border-black rounded-full overflow-hidden">
                          <div 
                            className={`h-full ${isFounderUser ? 'bg-gradient-to-r from-amber-500 to-yellow-400' : u.tier === 'HEAVY' ? 'bg-gradient-to-r from-rose-500 to-amber-400' : 'bg-blue-500'}`}
                            style={{ width: `${percentOfTop}%` }}
                          />
                        </div>
                      </div>

                      {/* Breakdown Badges */}
                      <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-bold pt-0.5">
                        <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-1">
                          <span className="text-zinc-400 block text-[9px]">🍽️ 記餐</span>
                          <span className="font-mono font-black text-black">{u.mealsCount}</span>
                        </div>
                        <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-1">
                          <span className="text-zinc-400 block text-[9px]">🚰 補水</span>
                          <span className="font-mono font-black text-cyan-700">{u.waterCount}</span>
                        </div>
                        <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-1">
                          <span className="text-zinc-400 block text-[9px]">📊 查詢</span>
                          <span className="font-mono font-black text-purple-700">{u.summaryCount}</span>
                        </div>
                      </div>

                      {/* Card Bottom: Last active & 1-click filter button */}
                      <div className="flex items-center justify-between text-[10px] pt-1 border-t border-dashed border-zinc-200 text-zinc-500">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono truncate max-w-[90px]" title={`最後互動：${u.latestTime}`}>
                            🕒 {u.latestTime ? u.latestTime.slice(5, 16) : '—'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenFounderModal(u);
                            }}
                            className={`px-1.5 py-0.5 rounded-md border text-[9px] font-black transition-all flex items-center gap-0.5 shadow-xs cursor-pointer ${
                              isFounderUser
                                ? 'bg-amber-300 hover:bg-amber-400 text-amber-950 border-amber-600'
                                : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600 border-zinc-300'
                            }`}
                            title={isFounderUser ? '已標記為創始支持者（點擊編輯/移除）' : '標記此用戶為創始支持者'}
                          >
                            <span>🎖️</span>
                            <span>{isFounderUser ? '支持者' : '設為支持者'}</span>
                          </button>
                        </div>
                        <span className="font-black text-black underline hover:text-rose-600">
                          {isSelected ? '✕ 解除篩選' : '🔍 篩選日誌 ➔'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Expand / Collapse All Users Button if > 6 */}
            {filteredPowerUsers.length > 6 && (
              <div className="text-center pt-2">
                <button
                  onClick={() => setShowAllPowerUsers(!showAllPowerUsers)}
                  className="px-4 py-2 bg-zinc-100 hover:bg-black hover:text-white border-2 border-black rounded-xl text-xs font-black transition-all shadow-neo-xs cursor-pointer"
                >
                  {showAllPowerUsers 
                    ? (isEn ? '▲ Show Top 6 Users Only' : '▲ 僅顯示前 6 名用戶') 
                    : (isEn ? `▼ Show All ${filteredPowerUsers.length} Users` : `▼ 展開查看全部 ${filteredPowerUsers.length} 位用戶`)}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 🔍 Search & Category Filter & View Mode Toolbar (Kibana Discover Bar) */}
      <div className="bg-white border-4 border-black rounded-[2rem] p-4 shadow-neo space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search Bar */}
          <div className="relative flex-1">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search log content (food name, prompt, AI analysis, output, user, IP)...' : '搜尋日誌內容（輸入內容、餐點名稱、AI分析、回覆訊息、用戶名、IP...）'}
              className="w-full bg-zinc-50 border-2 border-black rounded-2xl pl-10 pr-8 py-2.5 text-xs font-bold outline-none focus:bg-white transition-colors shadow-neo-xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-black font-black p-1"
                title={isEn ? 'Clear search' : '清除搜尋'}
              >
                ✕
              </button>
            )}
          </div>

          {/* View Mode Switcher (Kibana Table vs Stream Cards) */}
          <div className="flex items-center gap-1 bg-zinc-100 border-2 border-black rounded-2xl p-1 shrink-0">
            <button
              onClick={() => setViewMode('kibana')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                viewMode === 'kibana'
                  ? 'bg-black text-white shadow-neo-xs'
                  : 'text-zinc-600 hover:text-black'
              }`}
            >
              <TableIcon size={14} />
              <span>{isEn ? 'Kibana List' : 'Kibana 列表'}</span>
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                viewMode === 'cards'
                  ? 'bg-black text-white shadow-neo-xs'
                  : 'text-zinc-600 hover:text-black'
              }`}
            >
              <LayoutList size={14} />
              <span>{isEn ? 'Cards Stream' : '卡片流'}</span>
            </button>
          </div>

          {/* Records Counter */}
          <div className="bg-zinc-100 border-2 border-black rounded-2xl px-4 py-2 flex items-center justify-between sm:justify-center gap-2 shrink-0 font-bold text-xs">
            <span className="text-zinc-500">{isEn ? 'Hits:' : '符合筆數：'}</span>
            <span className="font-mono font-black text-sm bg-black text-white px-2 py-0.5 rounded-lg">
              {filteredLogs.length} / {normalizedLogs.length}
            </span>
          </div>
        </div>

        {/* 內容搜尋熱門捷徑列 */}
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5 text-[11px] font-bold">
          <span className="text-zinc-400 font-black text-[10px] uppercase flex items-center gap-1">
            <Search size={11} />
            {isEn ? 'Content Quick Search:' : '日誌內容搜尋快捷：'}
          </span>
          {['雞胸肉', '蛋', '水', '目標', '減脂', '增肌', '倍', '常用', '異常', '成功'].map((tag) => (
            <button
              key={tag}
              onClick={() => setSearchQuery(searchQuery === tag ? '' : tag)}
              className={`px-2 py-0.5 rounded-lg border transition-all text-[11px] cursor-pointer ${
                searchQuery === tag 
                  ? 'bg-black text-white border-black font-black shadow-neo-xs' 
                  : 'bg-zinc-100/80 text-zinc-600 border-zinc-200 hover:border-black'
              }`}
            >
              {tag}
            </button>
          ))}
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-rose-600 hover:underline text-[10px] font-black ml-1 cursor-pointer flex items-center gap-0.5"
            >
              <X size={10} />
              {isEn ? 'Reset content search' : '重設搜尋內容'}
            </button>
          )}
        </div>

        {/* Category Filter Pills & User / Action Selectors */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-1.5 border-t-2 border-dashed border-zinc-100">
          {/* 大類別標籤列 */}
          <div className="flex gap-1.5 overflow-x-auto custom-scrollbar pb-1 pt-1 flex-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => handleSelectCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all border-2 cursor-pointer ${
                  selectedCategory === cat.id && selectedActionType === 'ALL'
                    ? 'bg-black text-white border-black shadow-neo-xs'
                    : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-black'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* 下拉篩選群組：用戶篩選 + 操作類型篩選 */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start md:self-auto">
            {/* 👥 用戶人員篩選 */}
            <div className="flex items-center gap-1.5 bg-zinc-50 border-2 border-black rounded-xl px-2.5 py-1 shadow-neo-xs">
              <User size={13} className="text-blue-600 shrink-0" />
              <span className="text-[11px] font-black text-zinc-600 whitespace-nowrap hidden sm:inline">
                {isEn ? 'User:' : '用戶:'}
              </span>
              <select
                value={selectedUser}
                onChange={(e) => setSelectedUser(e.target.value)}
                className="bg-transparent text-xs font-black text-black outline-none cursor-pointer pr-1 max-w-[150px] sm:max-w-none"
              >
                <option value="ALL">
                  {isEn ? `👥 All Users (${allUsers.length})` : `👥 全部用戶 (${allUsers.length} 人)`}
                </option>
                {allUsers.map(([uName, count]) => (
                  <option key={uName} value={uName}>
                    {uName} ({count} 筆)
                  </option>
                ))}
              </select>
              {selectedUser !== 'ALL' && (
                <button
                  onClick={() => setSelectedUser('ALL')}
                  className="text-zinc-400 hover:text-black p-0.5 rounded hover:bg-zinc-200 transition-colors cursor-pointer"
                  title={isEn ? 'Reset user filter' : '重設用戶篩選'}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* ⚡ 全量操作類型精確下拉篩選 */}
            <div className="flex items-center gap-1.5 bg-zinc-50 border-2 border-black rounded-xl px-2.5 py-1 shadow-neo-xs">
              <Filter size={13} className="text-zinc-600 shrink-0" />
              <span className="text-[11px] font-black text-zinc-600 whitespace-nowrap hidden sm:inline">
                {isEn ? 'Action:' : '操作:'}
              </span>
              <select
                value={selectedActionType}
                onChange={(e) => handleSelectActionType(e.target.value)}
                className="bg-transparent text-xs font-black text-black outline-none cursor-pointer pr-1 max-w-[150px] sm:max-w-none"
              >
                <option value="ALL">
                  {isEn ? `⚡ All Actions (${normalizedLogs.length})` : `⚡ 全部操作 (${normalizedLogs.length})`}
                </option>
                {allActionTypes.map(([actType, count]) => (
                  <option key={actType} value={actType}>
                    {actType} ({count})
                  </option>
                ))}
              </select>
              {selectedActionType !== 'ALL' && (
                <button
                  onClick={() => handleSelectActionType('ALL')}
                  className="text-zinc-400 hover:text-black p-0.5 rounded hover:bg-zinc-200 transition-colors cursor-pointer"
                  title={isEn ? 'Reset action filter' : '重設操作類型篩選'}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 作用中的用戶篩選提示條 */}
        {selectedUser !== 'ALL' && (
          <div className="flex flex-wrap items-center gap-2 bg-blue-50 border-2 border-blue-300 rounded-xl px-3 py-1.5 text-xs font-bold text-blue-900">
            <span>👤 {isEn ? 'Filtering specific user:' : '目前僅篩選用戶：'}</span>
            <span className="bg-black text-white px-2.5 py-0.5 rounded-md font-mono font-black text-[11px] flex items-center gap-1">
              {selectedUser}
            </span>
            <span className="text-zinc-500 font-normal">
              ({filteredLogs.length} {isEn ? 'records' : '筆符合'})
            </span>
            <button
              onClick={() => setSelectedUser('ALL')}
              className="ml-auto text-xs underline hover:text-black font-black flex items-center gap-1 cursor-pointer"
            >
              <X size={12} />
              {isEn ? 'Clear User Filter' : '清除用戶篩選'}
            </button>
          </div>
        )}

        {/* 作用中的操作類型篩選提示條 */}
        {selectedActionType !== 'ALL' && (
          <div className="flex flex-wrap items-center gap-2 bg-amber-50 border-2 border-amber-300 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-900">
            <span>🎯 {isEn ? 'Filtering specific action type:' : '目前僅篩選操作類型：'}</span>
            <span className="bg-black text-white px-2.5 py-0.5 rounded-md font-mono font-black text-[11px] flex items-center gap-1">
              {selectedActionType}
            </span>
            <span className="text-zinc-500 font-normal">
              ({filteredLogs.length} {isEn ? 'records' : '筆符合'})
            </span>
            <button
              onClick={() => handleSelectActionType('ALL')}
              className="ml-auto text-xs underline hover:text-black font-black flex items-center gap-1 cursor-pointer"
            >
              <X size={12} />
              {isEn ? 'Clear Action Filter' : '清除操作篩選'}
            </button>
          </div>
        )}
      </div>

      {/* ==========================================
          📋 1. KIBANA DISCOVER LIST TABLE VIEW (Default)
          ========================================== */}
      {viewMode === 'kibana' && (
        <div className="bg-white border-4 border-black rounded-[2.5rem] overflow-hidden shadow-neo">
          {filteredLogs.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-5xl mb-2">🔍</div>
              <h3 className="text-lg font-black italic">{isEn ? 'No Matching Logs Found' : '查無符合條件的運作日誌'}</h3>
              <p className="text-xs font-bold text-zinc-400 max-w-sm mx-auto">
                {isEn ? 'Try adjusting your search keywords or switching category filters.' : '請嘗試更換搜尋關鍵字或點選「全部日誌」分類。'}
              </p>
            </div>
          ) : (
            <>
              {/* 📱 1.1 Mobile & Small Screen Card Stream (Zero Horizontal Overflow, Action Never Obscured) */}
              <div className="block md:hidden divide-y-2 divide-zinc-200">
                {filteredLogs.map((log, index) => {
                  const { time, userName, userId, type, input, aiResult, output, source, ip, location, device } = log;
                  const isExpanded = expandedRowIds.has(index);
                  const currentTab = rowInspectorTab[index] || 'table';

                  const isLogin = type.includes('登入') || type.includes('Login') || userId === 'Maintainer';
                  const isFallback = type.includes('降級') || type.includes('容錯') || type.includes('切換');
                  const isAlert = (type.includes('異常') || output.includes('失敗') || type.includes('報警') || output.includes('錯誤')) && !isFallback;
                  const isPhoto = type.includes('照片') || type.includes('Photo');
                  const isText = type.includes('文字') || type.includes('Text');
                  const isWater = type.includes('水') || type.includes('Water') || input.includes('水');
                  const isPortion = type.includes('倍') || type.includes('半') || type.includes('份量');
                  const isGoal = type.includes('目標');
                  const isSync = type.includes('Web') || type.includes('同步');

                  let badgeClass = 'bg-zinc-100 text-zinc-800 border-zinc-300';
                  if (isLogin) badgeClass = 'bg-purple-100 text-purple-900 border-purple-400 font-black';
                  else if (isFallback) badgeClass = 'bg-amber-100 text-amber-900 border-amber-400 font-black';
                  else if (isAlert) badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 font-black';
                  else if (isPhoto) badgeClass = 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 font-black';
                  else if (isText) badgeClass = 'bg-blue-100 text-blue-800 border-blue-300 font-black';
                  else if (isWater) badgeClass = 'bg-cyan-100 text-cyan-800 border-cyan-300 font-black';
                  else if (isPortion) badgeClass = 'bg-amber-100 text-amber-900 border-amber-300 font-black';
                  else if (isGoal) badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-300 font-black';
                  else if (isSync) badgeClass = 'bg-teal-100 text-teal-800 border-teal-300 font-black';

                  let cardBg = 'bg-white';
                  if (isLogin) cardBg = 'bg-purple-50/40';
                  else if (isAlert) cardBg = 'bg-rose-50/40';

                  const docJson = {
                    "@timestamp": time,
                    "event": { "action": type, "source": source },
                    "user": { "name": userName, "id": userId },
                    "client": { "ip": ip || null, "geo": { "location": location || null }, "device": device || null },
                    "message": { "input": input || null, "analysis": aiResult || null, "output": output || null }
                  };

                  return (
                    <div key={`mob-${index}`} className={`p-4 transition-colors ${cardBg}`}>
                      {/* Top Bar: Action badge + Time + Action Button */}
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            onClick={() => type && handleSelectActionType(type)}
                            className={`inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full border cursor-pointer ${badgeClass}`}
                          >
                            {isLogin && '🛡️'}
                            {isFallback && '🔄'}
                            {isAlert && '🚨'}
                            {isPhoto && '📸'}
                            {isText && '💬'}
                            {isWater && '🚰'}
                            {isPortion && '⚖️'}
                            {isSync && '⚡'}
                            {type || '系統操作'}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-zinc-600">
                            {time}
                          </span>
                        </div>

                        {/* Pinned Action Controls: Copy JSON & Expand */}
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {/* Quick Reply Button for Feedback/Email Logs */}
                          {(type.includes('反饋') || type.includes('意見') || input.includes('@') || userName.includes('@')) && (
                            <button
                              onClick={() => handleOpenReplyForLog(log)}
                              className="p-1.5 bg-amber-300 hover:bg-amber-400 text-black rounded-lg border border-black transition-colors text-xs font-black inline-flex items-center gap-1 active:scale-95 shadow-neo-xs"
                              title="生成精美回信"
                            >
                              <Sparkles size={12} className="text-black" />
                              <span className="text-[10px]">回信</span>
                            </button>
                          )}
                          <button
                            onClick={() => copyToClipboard(JSON.stringify(docJson, null, 2), `mob-${index}`)}
                            className="p-1.5 bg-zinc-100 hover:bg-black hover:text-white rounded-lg border border-black/20 text-zinc-700 transition-colors text-xs font-mono inline-flex items-center gap-1 active:scale-95 shadow-neo-xs"
                            title="複製 JSON 格式"
                          >
                            {copiedId === `mob-${index}` ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                            <span className="text-[10px] font-black">JSON</span>
                          </button>
                          <button
                            onClick={() => toggleRowExpansion(index)}
                            className="p-1.5 bg-zinc-100 hover:bg-zinc-200 rounded-lg border border-black/20 text-zinc-700 transition-colors text-xs inline-flex items-center active:scale-95 shadow-neo-xs"
                            title="展開詳細資訊"
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </div>
                      </div>

                      {/* Middle: User & Location */}
                      <div className="flex items-center justify-between text-xs text-zinc-700 mb-2 gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <User size={12} className="text-blue-600" />
                          <span
                            onClick={() => setSelectedUser(selectedUser === userName ? 'ALL' : userName)}
                            className="font-black text-black cursor-pointer hover:underline"
                          >
                            {userName}
                          </span>
                          {userId && (
                            <span className="font-mono text-[9px] px-1 py-0.5 rounded border bg-zinc-100 text-zinc-600 font-bold">
                              {userId === 'Maintainer' ? 'ADMIN' : (userId.startsWith('U') ? `#${userId.slice(-6)}` : (isGistId(userId) ? 'Web' : userId))}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono">
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${
                            source?.includes('Web') ? 'bg-sky-50 text-sky-800 border-sky-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          }`}>
                            {source?.includes('Web') ? '🌐 Web' : '🟢 LINE'}
                          </span>
                          {location && location !== '-' && (
                            <span className="flex items-center gap-0.5 text-zinc-700 font-bold truncate max-w-[130px]">
                              <MapPin size={10} className="text-rose-500 shrink-0" />
                              {location}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Message / Payload Preview */}
                      <div
                        onClick={() => toggleRowExpansion(index)}
                        className="bg-zinc-50 border border-black/15 p-2.5 rounded-xl font-mono text-xs text-zinc-800 cursor-pointer hover:border-black transition-colors"
                      >
                        {isAlert ? (
                          <span className="text-rose-700 font-bold">
                            {output || aiResult || input || '⚠️ 系統異常通報'}
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            {input && (
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <strong className="text-black font-sans">{input}</strong>
                                {log.photoMessageId && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenPhotoPreview(log.photoMessageId, log);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-300 hover:bg-amber-400 text-black border border-black font-black text-[10px] shadow-neo-xs active:scale-95 transition-all cursor-pointer shrink-0"
                                    title={isEn ? "View uploaded meal photo on-demand" : "點擊即時調閱用戶上傳的餐點原始照片"}
                                  >
                                    <span>📸</span>
                                    <span>{isEn ? 'View Photo' : '查看照片'}</span>
                                  </button>
                                )}
                              </div>
                            )}
                            {aiResult && <div className="text-purple-700 text-[11px]">➔ {aiResult}</div>}
                            {output && <div className="text-emerald-700 text-[11px]">💬 {output}</div>}
                            {!input && !aiResult && !output && <div className="text-zinc-400 italic">—</div>}
                          </div>
                        )}
                      </div>

                      {/* Expanded Document Inspector inside Mobile Card */}
                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t-2 border-dashed border-zinc-200">
                          <div className="bg-white border-2 border-black rounded-2xl shadow-neo-sm overflow-hidden space-y-3">
                            <div className="bg-zinc-100 border-b-2 border-black px-3 py-2 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1 bg-zinc-200 border border-black rounded-xl p-0.5 text-xs">
                                <button
                                  onClick={() => setRowTab(index, 'table')}
                                  className={`px-2 py-0.5 rounded-lg font-black text-[10px] transition-all ${
                                    currentTab === 'table' ? 'bg-black text-white' : 'text-zinc-600 hover:text-black'
                                  }`}
                                >
                                  Table
                                </button>
                                <button
                                  onClick={() => setRowTab(index, 'json')}
                                  className={`px-2 py-0.5 rounded-lg font-black text-[10px] transition-all ${
                                    currentTab === 'json' ? 'bg-black text-white' : 'text-zinc-600 hover:text-black'
                                  }`}
                                >
                                  JSON
                                </button>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {log.photoMessageId && (
                                  <button
                                    onClick={() => handleOpenPhotoPreview(log.photoMessageId, log)}
                                    className="bg-amber-300 hover:bg-amber-400 text-black text-[9px] font-black px-2 py-0.5 rounded-md flex items-center gap-1 border border-black shadow-neo-xs transition-all"
                                  >
                                    <span>📸</span>
                                    <span>{isEn ? 'Photo' : '照片'}</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => copyToClipboard(JSON.stringify(docJson, null, 2), `doc-${index}`)}
                                  className="bg-black text-white text-[9px] font-black px-2 py-0.5 rounded-md flex items-center gap-1 shadow-neo-xs"
                                >
                                  {copiedId === `doc-${index}` ? <Check size={10} /> : <Copy size={10} />}
                                  {copiedId === `doc-${index}` ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            </div>
                            <div className="p-3">
                              {currentTab === 'table' ? (
                                <div className="divide-y divide-zinc-100 font-mono text-[11px]">
                                  {[
                                    { key: '@timestamp', val: time },
                                    { key: 'event.action', val: type },
                                    { key: 'user.name', val: userName },
                                    { key: 'user.id', val: userId },
                                    { key: 'client.ip', val: ip || '—' },
                                    { key: 'client.geo.location', val: location || '—' },
                                    { key: 'client.device', val: device || '—' },
                                    { key: 'message.input', val: input || '—' },
                                    { key: 'message.analysis', val: aiResult || '—' },
                                    { key: 'message.output', val: output || '—' },
                                    { key: 'source', val: source || 'LINE Bot' }
                                  ].map((field) => (
                                    <div key={field.key} className="py-1.5 flex items-start justify-between gap-2">
                                      <span className="font-bold text-zinc-500 shrink-0 text-[10px]">{field.key}:</span>
                                      <span className="font-medium text-black break-all text-right">{field.val}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="bg-zinc-950 text-emerald-400 p-3 rounded-xl font-mono text-[10px] overflow-x-auto border border-black max-h-60 custom-scrollbar">
                                  <pre>{JSON.stringify(docJson, null, 2)}</pre>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 💻 1.2 Desktop Responsive Table View (Fits 100% width, Sticky Actions Never Obscured) */}
              <div className="hidden md:block overflow-x-auto custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto">
                  <thead>
                    <tr className="bg-zinc-900 text-white font-mono text-[11px] font-black uppercase tracking-wider select-none">
                      <th className="py-3 px-3 w-10 text-center">#</th>
                      <th className="py-3 px-3 w-36">
                        <span className="flex items-center gap-1">
                          <Clock size={12} className="text-accent" />
                          {isEn ? 'Time (@timestamp)' : '時間 (@timestamp)'}
                        </span>
                      </th>
                      <th className="py-3 px-3 w-32">
                        <span>{isEn ? 'Action (Type)' : '操作類型 (Action)'}</span>
                      </th>
                      <th className="py-3 px-3 w-36">
                        <span className="flex items-center gap-1">
                          <User size={12} className="text-accent" />
                          {isEn ? 'Caller / User' : '調用者 / 用戶'}
                        </span>
                      </th>
                      <th className="py-3 px-3 w-40">
                        <span className="flex items-center gap-1">
                          <MapPin size={12} className="text-rose-400" />
                          {isEn ? 'Location / Source' : '來源 / IP 位置'}
                        </span>
                      </th>
                      <th className="py-3 px-4 min-w-0">
                        <span>{isEn ? 'Payload / Result Preview' : '訊息與執行結果預覽'}</span>
                      </th>
                      <th className="py-3 px-3 w-16 text-center sticky right-0 bg-zinc-900 z-20 border-l border-zinc-800 shadow-[-4px_0_8px_rgba(0,0,0,0.2)]">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 font-sans text-xs">
                    {filteredLogs.map((log, index) => {
                      const { time, userName, userId, type, input, aiResult, output, source, ip, location, device } = log;
                      const isExpanded = expandedRowIds.has(index);
                      const currentTab = rowInspectorTab[index] || 'table';

                      const isLogin = type.includes('登入') || type.includes('Login') || userId === 'Maintainer';
                      const isFallback = type.includes('降級') || type.includes('容錯') || type.includes('切換');
                      const isAlert = (type.includes('異常') || output.includes('失敗') || type.includes('報警') || output.includes('錯誤')) && !isFallback;
                      const isPhoto = type.includes('照片') || type.includes('Photo');
                      const isText = type.includes('文字') || type.includes('Text');
                      const isWater = type.includes('水') || type.includes('Water') || input.includes('水');
                      const isPortion = type.includes('倍') || type.includes('半') || type.includes('份量');
                      const isGoal = type.includes('目標');
                      const isSync = type.includes('Web') || type.includes('同步');

                      let badgeClass = 'bg-zinc-100 text-zinc-800 border-zinc-300';
                      if (isLogin) badgeClass = 'bg-purple-100 text-purple-900 border-purple-400 font-black';
                      else if (isFallback) badgeClass = 'bg-amber-100 text-amber-900 border-amber-400 font-black';
                      else if (isAlert) badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 font-black';
                      else if (isPhoto) badgeClass = 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 font-black';
                      else if (isText) badgeClass = 'bg-blue-100 text-blue-800 border-blue-300 font-black';
                      else if (isWater) badgeClass = 'bg-cyan-100 text-cyan-800 border-cyan-300 font-black';
                      else if (isPortion) badgeClass = 'bg-amber-100 text-amber-900 border-amber-300 font-black';
                      else if (isGoal) badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-300 font-black';
                      else if (isSync) badgeClass = 'bg-teal-100 text-teal-800 border-teal-300 font-black';

                      let rowBg = 'hover:bg-amber-50/40 group';
                      let stickyActionBg = 'bg-white group-hover:bg-[#fffdf5]';
                      if (isLogin) {
                        rowBg = 'bg-purple-50/40 hover:bg-purple-100/50 group';
                        stickyActionBg = 'bg-[#fbf7fe] group-hover:bg-[#f3e8ff]';
                      } else if (isAlert) {
                        rowBg = 'bg-rose-50/40 hover:bg-rose-100/50 group';
                        stickyActionBg = 'bg-[#fff5f5] group-hover:bg-[#fee2e2]';
                      } else if (isExpanded) {
                        rowBg = 'bg-zinc-100/80 font-medium group';
                        stickyActionBg = 'bg-[#f4f4f5]';
                      }

                      const docJson = {
                        "@timestamp": time,
                        "event": { "action": type, "source": source },
                        "user": { "name": userName, "id": userId },
                        "client": { "ip": ip || null, "geo": { "location": location || null }, "device": device || null },
                        "message": { "input": input || null, "analysis": aiResult || null, "output": output || null }
                      };

                      return (
                        <React.Fragment key={index}>
                          <tr 
                            onClick={() => toggleRowExpansion(index)}
                            className={`cursor-pointer transition-colors ${rowBg}`}
                          >
                            {/* Expand Toggle */}
                            <td className="py-3 px-3 text-center text-zinc-400">
                              {isExpanded ? (
                                <ChevronDown size={16} className="text-black font-black mx-auto" />
                              ) : (
                                <ChevronRight size={16} className="text-zinc-400 mx-auto" />
                              )}
                            </td>

                            {/* Time */}
                            <td className="py-3 px-3 font-mono text-[11px] font-bold text-zinc-700 whitespace-nowrap">
                              {time}
                            </td>

                            {/* Action Badge */}
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (type) handleSelectActionType(type);
                                }}
                                title={isEn ? `Filter action: "${type}"` : `點擊直接篩選操作類型：「${type}」`}
                                className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border cursor-pointer hover:ring-2 hover:ring-black transition-all ${badgeClass}`}
                              >
                                {isLogin && '🛡️'}
                                {isFallback && '🔄'}
                                {isAlert && '🚨'}
                                {isPhoto && '📸'}
                                {isText && '💬'}
                                {isWater && '🚰'}
                                {isPortion && '⚖️'}
                                {isSync && '⚡'}
                                {type || '系統操作'}
                              </span>
                            </td>

                            {/* User Name / Caller */}
                            <td className="py-3 px-3 font-bold text-black whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {isLogin && <ShieldAlert size={14} className="text-purple-600 shrink-0" />}
                                <span className="truncate max-w-[110px]" title={userName}>
                                  {userName || '—'}
                                </span>
                                {checkIsFounder(userId, userName) && (
                                  <span 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenFounderModal({ userId, name: userName });
                                    }}
                                    className="text-[10px] bg-gradient-to-r from-amber-400 to-yellow-300 text-amber-950 font-black px-1.5 py-0.2 rounded-md border border-amber-500 shadow-xs shrink-0 cursor-pointer hover:scale-105 transition-transform" 
                                    title="🎖️ 創始支持者（點擊查看詳情）"
                                  >
                                    🎖️
                                  </span>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedUser(selectedUser === userName ? 'ALL' : userName);
                                  }}
                                  title={selectedUser === userName ? (isEn ? 'Clear filter' : '取消篩選') : (isEn ? `Filter by: ${userName}` : `篩選用戶：${userName}`)}
                                  className={`shrink-0 text-sm leading-none transition-colors cursor-pointer ${
                                    selectedUser === userName
                                      ? 'opacity-100'
                                      : 'opacity-30 hover:opacity-100'
                                  }`}
                                >
                                  {selectedUser === userName ? '✕' : '🔍'}
                                </button>
                              </div>
                            </td>

                            {/* Location / Device / Source */}
                            <td className="py-3 px-3 text-zinc-600 whitespace-nowrap">
                              <div className="flex flex-col text-[11px] leading-tight">
                                <span className="font-bold text-zinc-800 flex items-center gap-1 truncate max-w-[140px]">
                                  {location ? (
                                    <>
                                      <span>📍</span>
                                      <span title={location}>{location}</span>
                                    </>
                                  ) : (
                                    <span className="text-zinc-400 font-mono text-[10px]">{ip || '—'}</span>
                                  )}
                                </span>
                                <span className="text-[10px] text-zinc-400 truncate max-w-[140px] flex items-center gap-1">
                                  {device && <span>📱 {device}</span>}
                                  {!device && <span>🌐 {source || 'LINE'}</span>}
                                </span>
                              </div>
                            </td>

                            {/* Message / Payload Preview */}
                            <td className="py-3 px-4 max-w-xs md:max-w-md xl:max-w-xl text-zinc-600 font-mono text-[11px]">
                              <div className="flex items-center gap-2 flex-wrap">
                                {input ? (
                                  <span className="text-zinc-900 font-sans font-medium">🗣️ {input}</span>
                                ) : null}
                                {log.photoMessageId && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenPhotoPreview(log.photoMessageId, log);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-300 hover:bg-amber-400 text-black border border-black font-black text-[10px] shadow-neo-xs hover:translate-x-[1px] hover:translate-y-[1px] transition-all cursor-pointer shrink-0"
                                    title={isEn ? "View uploaded meal photo on-demand" : "點擊即時調閱用戶上傳的餐點原始照片"}
                                  >
                                    <span>📸</span>
                                    <span>{isEn ? "View Photo" : "查看照片"}</span>
                                  </button>
                                )}
                                {aiResult ? (
                                  <span className="text-blue-700 ml-1">🤖 {aiResult}</span>
                                ) : null}
                                {output ? (
                                  <span className="text-emerald-700 ml-1">💬 {output}</span>
                                ) : null}
                                {!input && !aiResult && !output && (
                                  <span className="text-zinc-400 italic">—</span>
                                )}
                              </div>
                            </td>

                            {/* Actions */}
                            <td className={`py-3 px-3 text-center whitespace-nowrap sticky right-0 z-10 border-l border-zinc-200/80 shadow-[-4px_0_8px_rgba(0,0,0,0.06)] ${stickyActionBg}`} onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1.5">
                                {(type.includes('反饋') || type.includes('意見') || input.includes('@') || userName.includes('@')) && (
                                  <button
                                    onClick={() => handleOpenReplyForLog(log)}
                                    className="px-2 py-1 bg-amber-300 hover:bg-amber-400 text-black rounded-lg border border-black transition-colors text-[10px] font-black inline-flex items-center gap-1 shadow-sm active:scale-95"
                                    title="生成精美回信"
                                  >
                                    <Sparkles size={11} className="text-black" />
                                    <span>回信</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => copyToClipboard(JSON.stringify(docJson, null, 2), `row-${index}`)}
                                  className="p-1.5 hover:bg-black hover:text-white rounded-lg border border-black/20 text-zinc-600 transition-colors text-xs font-mono inline-flex items-center bg-white shadow-sm"
                                  title="複製 JSON 格式"
                                >
                                  {copiedId === `row-${index}` ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* 📑 Kibana Expanded Document Inspector */}
                          {isExpanded && (
                            <tr className="bg-zinc-50/90 border-b-2 border-black">
                              <td colSpan={7} className="p-4 sm:p-6">
                                <div className="bg-white border-2 border-black rounded-2xl shadow-neo-sm overflow-hidden space-y-3">
                                  {/* Inspector Header Tabs */}
                                  <div className="bg-zinc-100 border-b-2 border-black px-4 py-2 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-black text-xs uppercase tracking-wider text-black flex items-center gap-1">
                                        <Terminal size={14} className="text-accent" />
                                        Document Inspector
                                      </span>
                                      <div className="flex items-center bg-zinc-200 border border-black rounded-xl p-0.5 text-xs">
                                        <button
                                          onClick={() => setRowTab(index, 'table')}
                                          className={`px-2.5 py-1 rounded-lg font-black text-[11px] transition-all ${
                                            currentTab === 'table'
                                              ? 'bg-black text-white'
                                              : 'text-zinc-600 hover:text-black'
                                          }`}
                                        >
                                          Table (欄位)
                                        </button>
                                        <button
                                          onClick={() => setRowTab(index, 'json')}
                                          className={`px-2.5 py-1 rounded-lg font-black text-[11px] transition-all ${
                                            currentTab === 'json'
                                              ? 'bg-black text-white'
                                              : 'text-zinc-600 hover:text-black'
                                          }`}
                                        >
                                          JSON (原始)
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      {log.photoMessageId && (
                                        <button
                                          onClick={() => handleOpenPhotoPreview(log.photoMessageId, log)}
                                          className="bg-amber-300 hover:bg-amber-400 text-black text-[10px] font-black px-2.5 py-1 rounded-lg flex items-center gap-1.5 border border-black shadow-neo-xs transition-all"
                                        >
                                          <span>📸</span>
                                          <span>{isEn ? 'View Meal Photo' : '調閱餐點照片'}</span>
                                        </button>
                                      )}
                                      <button
                                        onClick={() => copyToClipboard(JSON.stringify(docJson, null, 2), `doc-${index}`)}
                                        className="bg-black text-white text-[10px] font-black px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-neo-xs hover:bg-accent hover:text-black transition-all"
                                      >
                                        {copiedId === `doc-${index}` ? <Check size={12} /> : <Copy size={12} />}
                                        {copiedId === `doc-${index}` ? 'Copied' : 'Copy JSON'}
                                      </button>
                                    </div>
                                  </div>

                                  {/* Inspector Content */}
                                  <div className="p-4">
                                    {currentTab === 'table' ? (
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-left font-mono text-xs border border-zinc-200 rounded-xl overflow-hidden">
                                          <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 text-[10px] uppercase">
                                            <tr>
                                              <th className="py-1.5 px-3 w-48">Field</th>
                                              <th className="py-1.5 px-3">Value</th>
                                              <th className="py-1.5 px-3 w-16 text-right">Action</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-zinc-100">
                                            {[
                                              { key: '@timestamp', val: time },
                                              { key: 'event.action', val: type },
                                              { key: 'user.name', val: userName },
                                              { key: 'user.id', val: userId },
                                              { key: 'client.ip', val: ip || '—' },
                                              { key: 'client.geo.location', val: location || '—' },
                                              { key: 'client.device', val: device || '—' },
                                              { key: 'message.input', val: input || '—' },
                                              { key: 'message.analysis', val: aiResult || '—' },
                                              { key: 'message.output', val: output || '—' },
                                              { key: 'source', val: source || 'LINE Bot' }
                                            ].map((field) => (
                                            <tr key={field.key} className="hover:bg-zinc-50">
                                              <td className="py-2 px-3 font-bold text-zinc-500 whitespace-nowrap">{field.key}</td>
                                              <td className="py-2 px-3 font-medium text-black break-words max-w-xl xl:max-w-4xl">{field.val}</td>
                                              <td className="py-2 px-3 text-right">
                                                {field.val && field.val !== '—' && (
                                                  <button
                                                    onClick={() => copyToClipboard(field.val, `${index}-${field.key}`)}
                                                    className="p-1 text-zinc-400 hover:text-black transition-colors"
                                                    title="複製此欄位"
                                                  >
                                                    {copiedId === `${index}-${field.key}` ? (
                                                      <Check size={12} className="text-emerald-500" />
                                                    ) : (
                                                      <Copy size={12} />
                                                    )}
                                                  </button>
                                                )}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <div className="bg-zinc-950 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto border-2 border-black max-h-80 custom-scrollbar">
                                      <pre>{JSON.stringify(docJson, null, 2)}</pre>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==========================================
          🗂️ 2. CARDS STREAM VIEW (Alternative View)
          ========================================== */}
      {viewMode === 'cards' && (
        <div className="space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="bg-white border-4 border-black rounded-[2.5rem] p-12 text-center shadow-neo space-y-3">
              <div className="text-5xl mb-2">🔍</div>
              <h3 className="text-lg font-black italic">{isEn ? 'No Matching Logs Found' : '查無符合條件的運作日誌'}</h3>
              <p className="text-xs font-bold text-zinc-400 max-w-sm mx-auto">
                {isEn ? 'Try adjusting your search keywords or switching category filters.' : '請嘗試更換搜尋關鍵字或點選「全部日誌」分類。'}
              </p>
            </div>
          ) : (
            filteredLogs.map((item, index) => {
              const { time, userName, userId, type, input, aiResult, output, source, ip, location } = item;
              const isLogin = type.includes('登入') || type.includes('Login') || userId === 'Maintainer';
              const isAlert = type.includes('異常') || output.includes('失敗') || type.includes('報警');
              const isPhoto = type.includes('照片') || type.includes('Photo');
              const isText = type.includes('文字') || type.includes('Text') || type.includes('對話');
              const isWater = type.includes('水') || type.includes('Water') || input.includes('水');
              const isPortion = type.includes('倍') || type.includes('半') || type.includes('份量');
              const isGoal = type.includes('目標');
              const isSync = type.includes('Web') || type.includes('同步');

              // Distinct Operation Badge Color
              let badgeBg = 'bg-zinc-100 text-zinc-800 border-zinc-300';
              if (isLogin) badgeBg = 'bg-purple-100 text-purple-900 border-purple-400 font-black';
              else if (isAlert) badgeBg = 'bg-rose-100 text-rose-800 border-rose-300 font-black';
              else if (isPhoto) badgeBg = 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 font-black';
              else if (isText) badgeBg = 'bg-blue-100 text-blue-800 border-blue-300 font-black';
              else if (isWater) badgeBg = 'bg-cyan-100 text-cyan-800 border-cyan-300 font-black';
              else if (isPortion) badgeBg = 'bg-amber-100 text-amber-900 border-amber-300 font-black';
              else if (isGoal) badgeBg = 'bg-emerald-100 text-emerald-800 border-emerald-300 font-black';
              else if (isSync) badgeBg = 'bg-teal-100 text-teal-800 border-teal-300 font-black';

              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`bg-white border-4 border-black rounded-[2rem] p-4 sm:p-5 shadow-neo hover:shadow-neo-lg transition-all space-y-3 ${isAlert ? 'border-l-8 border-l-rose-500' : ''} ${isLogin ? 'border-l-8 border-l-purple-600' : ''}`}
                >
                  {/* Header Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-zinc-100 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono font-black text-zinc-600 flex items-center gap-1 bg-zinc-100 px-2 py-0.5 rounded-lg border border-black/10">
                        <Clock size={12} />
                        {time}
                      </span>
                      <span 
                        onClick={() => {
                          if (type) handleSelectActionType(type);
                        }}
                        title={isEn ? `Filter action: "${type}"` : `點擊直接篩選操作類型：「${type}」`}
                        className={`text-[10px] uppercase px-2.5 py-0.5 rounded-full border cursor-pointer hover:ring-2 hover:ring-black transition-all ${badgeBg}`}
                      >
                        {isLogin && '🛡️ '}
                        {type || '系統操作'}
                      </span>
                      {source && (
                        <span className={`text-[9px] font-black px-2 py-0.5 rounded-md border ${
                          source.includes('Web')
                            ? 'bg-sky-50 text-sky-800 border-sky-300'
                            : source.includes('LINE')
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-zinc-900 text-white border-black'
                        }`}>
                          {source}
                        </span>
                      )}
                    </div>

                    {/* User Identifier + Location */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span 
                        onClick={() => setSelectedUser(selectedUser === userName ? 'ALL' : userName)}
                        className={`text-xs font-black px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer border transition-all ${
                          selectedUser === userName 
                            ? 'bg-blue-600 text-white border-black ring-2 ring-black shadow-neo-xs' 
                            : 'text-black bg-accent/30 border-black/20 hover:ring-2 hover:ring-black'
                        }`}
                        title={isEn ? `Click to filter logs by ${userName}` : `點擊僅篩選【${userName}】的日誌`}
                      >
                        <User size={12} />
                        {userName}
                      </span>
                      {checkIsFounder(userId, userName) && (
                        <span 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenFounderModal({ userId, name: userName });
                          }}
                          className="text-[10px] font-black text-amber-900 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 border border-amber-600 px-1.5 py-0.5 rounded-md shadow-xs flex items-center gap-0.5 cursor-pointer hover:scale-105 transition-transform"
                          title="🎖️ 創始支持者 (點擊管理)"
                        >
                          🎖️ 創始
                        </span>
                      )}
                      {location && (
                        <span className="text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded flex items-center gap-1">
                          <MapPin size={10} /> {location}
                        </span>
                      )}
                      {ip && (
                        <span className="text-[10px] font-mono text-purple-800 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded">
                          🌐 {ip}
                        </span>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const cardDocJson = {
                            "@timestamp": time,
                            "event": { "action": type, "source": source },
                            "user": { "name": userName, "id": userId },
                            "client": { "ip": ip || null, "geo": { "location": location || null } },
                            "message": { "input": input || null, "analysis": aiResult || null, "output": output || null }
                          };
                          copyToClipboard(JSON.stringify(cardDocJson, null, 2), `card-${index}`);
                        }}
                        className="p-1 bg-zinc-100 hover:bg-black hover:text-white rounded-lg border border-black/20 text-zinc-700 transition-colors text-xs font-mono inline-flex items-center gap-1 active:scale-95 shadow-neo-xs ml-auto"
                        title="複製 JSON 格式"
                      >
                        {copiedId === `card-${index}` ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                        <span className="text-[9px] font-black">JSON</span>
                      </button>
                    </div>
                  </div>

                  {/* Body Content Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <span className="text-[9px] font-black uppercase tracking-wider text-zinc-400 block">
                        {isEn ? 'User Input / Trigger' : '用戶輸入 / 觸發事件'}
                      </span>
                      <div className="bg-zinc-50 border-2 border-black/10 rounded-xl p-3 font-mono text-xs font-bold text-zinc-800 break-words leading-relaxed space-y-2">
                        <div>{input || '—'}</div>
                        {item.photoMessageId && (
                          <div className="pt-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenPhotoPreview(item.photoMessageId, item);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-300 hover:bg-amber-400 text-black border-2 border-black font-black text-xs shadow-neo-xs hover:translate-x-[1px] hover:translate-y-[1px] transition-all cursor-pointer"
                            >
                              <span>📸</span>
                              <span>{isEn ? "View Meal Photo" : "調閱用戶照片"}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[9px] font-black uppercase tracking-wider text-zinc-400 block">
                        {isEn ? 'AI Analysis / Output' : 'AI 辨識結果 / 處理輸出'}
                      </span>
                      <div className="bg-accent/10 border-2 border-black/10 rounded-xl p-3 text-xs font-bold text-zinc-900 break-words leading-relaxed">
                        {aiResult && (
                          <div className="font-mono font-black text-xs text-black mb-1">
                            {aiResult}
                          </div>
                        )}
                        {output ? (
                          <div className="text-zinc-700 italic">
                            {output}
                          </div>
                        ) : (
                          !aiResult && <span className="text-zinc-400 italic font-normal">—</span>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      )}

      {/* 📢 LINE 官方廣播與推播控制台 Modal (加密憑證認證) */}
      <AnimatePresence>
        {showLineBroadcastModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white border-4 border-black rounded-[2.5rem] p-6 shadow-neo-lg max-w-xl w-full my-8 space-y-5 relative max-h-[90vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b-2 border-zinc-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#06C755] border-2 border-black flex items-center justify-center shadow-neo-xs">
                    <Megaphone size={20} className="text-white" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-black tracking-tight">
                      {isEn ? 'LINE Official Broadcast Hub' : 'LINE 官方推播與廣播控制台'}
                    </h2>
                    <p className="text-[11px] font-bold text-zinc-400">
                      {isEn ? 'Encrypted admin broadcast terminal' : '維護者專用 · 具備 HMAC-SHA256 加密認證'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowLineBroadcastModal(false)}
                  className="w-8 h-8 rounded-full border-2 border-black bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-black font-black transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {/* 🛡️ Encrypted Token Security Indicator */}
              <div className="bg-emerald-50 border-2 border-emerald-500 rounded-2xl p-3 flex items-center gap-2.5">
                <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
                <div className="flex-1 text-xs">
                  <span className="font-black text-emerald-900">
                    {isEn ? 'Encrypted Auth Active:' : '🔒 憑證加密保護中：'}
                  </span>{' '}
                  <span className="font-mono text-[11px] text-emerald-800">
                    {permanentToken ? `HMAC-SHA256 (${permanentToken.slice(0, 8)}...${permanentToken.slice(-6)})` : '已通過 2FA 驗證通行'}
                  </span>
                </div>
              </div>

              {/* 📊 LINE Quota Card */}
              <div className="bg-zinc-50 border-2 border-black rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-zinc-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Radio size={14} className="text-[#06C755]" />
                    {isEn ? 'Monthly Message Quota' : 'LINE 官方帳號本月發送額度'}
                  </span>
                  <button
                    onClick={fetchLineQuota}
                    disabled={isLoadingQuota}
                    className="text-[11px] font-bold text-zinc-600 hover:text-black flex items-center gap-1 hover:underline"
                  >
                    <RefreshCw size={12} className={isLoadingQuota ? 'animate-spin' : ''} />
                    {isEn ? 'Check Quota' : '重新查詢額度'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="bg-white border-2 border-zinc-200 rounded-xl p-2">
                    <div className="text-[10px] font-bold text-zinc-400">{isEn ? 'Total Quota' : '總配額'}</div>
                    <div className="text-sm font-black font-mono text-zinc-900">
                      {lineQuota?.totalQuota !== undefined ? lineQuota.totalQuota : (isLoadingQuota ? '...' : '未讀取')}
                    </div>
                  </div>
                  <div className="bg-white border-2 border-zinc-200 rounded-xl p-2">
                    <div className="text-[10px] font-bold text-zinc-400">{isEn ? 'Used Messages' : '已發送'}</div>
                    <div className="text-sm font-black font-mono text-amber-600">
                      {lineQuota?.usedMessages !== undefined ? `${lineQuota.usedMessages} 則` : (isLoadingQuota ? '...' : '—')}
                    </div>
                  </div>
                  <div className="bg-white border-2 border-zinc-200 rounded-xl p-2">
                    <div className="text-[10px] font-bold text-zinc-400">{isEn ? 'Remaining' : '剩餘可用'}</div>
                    <div className="text-sm font-black font-mono text-emerald-600">
                      {lineQuota?.remainingMessages !== undefined ? `${lineQuota.remainingMessages} 則` : (isLoadingQuota ? '...' : '—')}
                    </div>
                  </div>
                </div>
              </div>

              {/* 🎯 Target Mode Selection */}
              <div className="space-y-2">
                <label className="text-xs font-black text-zinc-800 block">
                  {isEn ? '1. Select Target Audience' : '1. 選擇推播發送目標'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setBroadcastTarget('TEST'); setBroadcastConfirmArmed(false); }}
                    className={`p-3 rounded-2xl border-2 border-black text-left font-bold text-xs transition-all shadow-neo-xs flex items-center gap-2 ${
                      broadcastTarget === 'TEST' 
                        ? 'bg-emerald-100 text-emerald-950 font-black ring-2 ring-emerald-500' 
                        : 'bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="text-base">🧪</span>
                    <div>
                      <div className="font-black">{isEn ? 'Test Push (Safe)' : '測試推播 (推薦)'}</div>
                      <div className="text-[10px] opacity-70">{isEn ? 'Push to specific User ID only' : '僅發送給指定管理者 ID'}</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setBroadcastTarget('ALL'); setBroadcastConfirmArmed(false); }}
                    className={`p-3 rounded-2xl border-2 border-black text-left font-bold text-xs transition-all shadow-neo-xs flex items-center gap-2 ${
                      broadcastTarget === 'ALL' 
                        ? 'bg-rose-100 text-rose-950 font-black ring-2 ring-rose-500' 
                        : 'bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="text-base">📣</span>
                    <div>
                      <div className="font-black text-rose-900">{isEn ? 'Broadcast to ALL' : '全體好友廣播'}</div>
                      <div className="text-[10px] text-rose-700">{isEn ? 'Sends to all LINE friends' : '群發所有好友 · 消耗配額'}</div>
                    </div>
                  </button>
                </div>

                {/* Target User ID Input (When TEST is selected) */}
                {broadcastTarget === 'TEST' ? (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500">
                      <span>{isEn ? 'Target LINE User ID:' : '目標 LINE 用戶識別碼 (User ID)：'}</span>
                      <button
                        type="button"
                        onClick={() => setTestTargetUserId('')}
                        className="text-[10px] text-emerald-600 hover:underline"
                      >
                        {isEn ? 'Clear' : '清除'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={testTargetUserId}
                      onChange={(e) => { setTestTargetUserId(e.target.value.trim()); setBroadcastConfirmArmed(false); }}
                      placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                      className="w-full px-3 py-2 text-xs font-mono font-bold bg-zinc-50 border-2 border-black rounded-xl focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                ) : (
                  <div className="p-3 bg-rose-50 border-2 border-rose-300 rounded-2xl text-[11px] font-bold text-rose-800 space-y-1">
                    <div className="flex items-center gap-1 text-rose-900 font-black">
                      <AlertTriangle size={14} />
                      {isEn ? 'Broadcast Warning' : '高風險廣播提醒'}
                    </div>
                    <p>
                      {isEn 
                        ? 'This action will instantly send the message to every friend of the LINE Official Account. Please ensure you have tested with a test user first!'
                        : '此操作將即時向所有加入 LINE 官方帳號的好友群發推播，並計入每月訊息總額度！建議發送前先透過「測試推播」預覽效果。'}
                    </p>
                  </div>
                )}
              </div>

              {/* 🎛️ Message Type Selection */}
              <div className="space-y-2">
                <label className="text-xs font-black text-zinc-800 block">
                  {isEn ? '2. Select Message Type' : '2. 選擇推播訊息類型'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { setBroadcastType('FLEX'); setBroadcastConfirmArmed(false); }}
                    className={`p-2.5 rounded-2xl border-2 border-black text-center text-xs font-black transition-all ${
                      broadcastType === 'FLEX' 
                        ? 'bg-zinc-900 text-white shadow-neo-xs' 
                        : 'bg-white text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    🚀 {isEn ? 'Feature Update (Flex)' : '最新版本升級公告 (Flex)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setBroadcastType('TEXT'); setBroadcastConfirmArmed(false); }}
                    className={`p-2.5 rounded-2xl border-2 border-black text-center text-xs font-black transition-all ${
                      broadcastType === 'TEXT' 
                        ? 'bg-zinc-900 text-white shadow-neo-xs' 
                        : 'bg-white text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    💬 {isEn ? 'Custom Text Message' : '自訂文字訊息 (Text)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setBroadcastType('APOLOGY'); setBroadcastConfirmArmed(false); }}
                    className={`p-2.5 rounded-2xl border-2 border-black text-center text-xs font-black transition-all ${
                      broadcastType === 'APOLOGY'
                        ? 'bg-zinc-900 text-white shadow-neo-xs'
                        : 'bg-white text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    🐼 {isEn ? 'Apology Card (Flex)' : '道歉卡 (Flex)'}
                  </button>
                </div>

                {/* Content preview or input */}
                {broadcastType === 'FLEX' ? (
                  <div className="p-3 bg-amber-50 border-2 border-amber-300 rounded-2xl text-[11px] font-bold text-amber-900">
                    💡 {isEn
                      ? 'Will send the refined Official Feature Announcement Flex Message with rich card formatting and quick navigation buttons.'
                      : '將自動發送精美排版之「最新服務修復與功能升級公告」Flex 官方互動卡片，不包含舊版歷史雜訊。'}
                  </div>
                ) : broadcastType === 'APOLOGY' ? (
                  <div className="p-3 bg-rose-50 border-2 border-rose-300 rounded-2xl text-[11px] font-bold text-rose-900 leading-relaxed">
                    🐼 {isEn
                      ? 'Will send the apology Flex card: apologizes for the morning mis-sent old announcement, notes it is fixed, and adds Monday lunch recommendations (buttons: Record Lunch / What to eat next).'
                      : '將發送道歉卡：「🐼 午安，熊貓教練先跟大家說聲抱歉」——為今天早上誤發舊公告致歉、說明已修好，並附禮拜一午餐推薦（按鈕：🍽️ 記錄午餐／接下來吃什麼）。'}
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500">
                      <span>{isEn ? 'Message Content (max 5000 chars):' : '自訂訊息內容（上限 5000 字）：'}</span>
                      <span className="font-mono">{customBroadcastText.length}/5000</span>
                    </div>
                    <textarea
                      rows={3}
                      value={customBroadcastText}
                      onChange={(e) => { setCustomBroadcastText(e.target.value); setBroadcastConfirmArmed(false); }}
                      placeholder={isEn ? 'Enter custom broadcast message...' : '輸入要推播給好友的即時通知文字...'}
                      className="w-full p-3 text-xs font-bold bg-zinc-50 border-2 border-black rounded-xl focus:outline-none focus:ring-2 focus:ring-black leading-relaxed"
                    />
                    {/* Quick Template Chips */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <span className="text-[10px] font-bold text-zinc-400 self-center">
                        {isEn ? 'Templates:' : '常用範本：'}
                      </span>
                      {[
                        '📢 【Daily-Diet 服務修復公告】全系統功能已全面升級並穩定運作，感謝各位支持！',
                        '🎉 【新功能上線】後台已支援 2FA 動態驗證與多項健康數據分析，快來體驗吧！',
                        '🐼 【熊貓教練健康提醒】今天記得攝取足夠水分與蛋白質喔！'
                      ].map((tpl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCustomBroadcastText(tpl)}
                          className="px-2 py-0.5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 rounded-lg text-[10px] font-bold text-zinc-700"
                        >
                          {tpl.slice(0, 14)}...
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ⚡ Execution Result Banner */}
              {broadcastResult && (
                <div className={`p-3.5 border-2 border-black rounded-2xl text-xs font-bold ${
                  broadcastResult.status === 'ok' 
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-500' 
                    : 'bg-rose-50 text-rose-900 border-rose-500'
                }`}>
                  <div className="flex items-center gap-2 font-black mb-1">
                    {broadcastResult.status === 'ok' ? '✅' : '❌'}
                    <span>{broadcastResult.status === 'ok' ? (isEn ? 'Dispatch Succeeded!' : '推播已成功送達！') : (isEn ? 'Dispatch Failed' : '推播失敗')}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {broadcastResult.message || JSON.stringify(broadcastResult.details || broadcastResult)}
                  </p>
                </div>
              )}

              {/* ⚠️ 頁面內兩段式確認警告（取代 window.confirm） */}
              {broadcastConfirmArmed && !isSendingBroadcast && (
                <div className="p-3.5 bg-rose-600 border-2 border-black rounded-2xl text-xs font-bold text-white space-y-1">
                  <div className="font-black">
                    {broadcastTarget === 'ALL'
                      ? (isEn ? '⚠️ Confirm broadcast to ALL LINE friends?' : '⚠️ 確定要廣播給全體 LINE 好友嗎？')
                      : (isEn ? '⚠️ Confirm sending the test push?' : '⚠️ 確定要送出測試推播嗎？')}
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-95">
                    {broadcastTarget === 'ALL'
                      ? (isEn
                          ? 'This sends immediately to every friend and consumes message quota. Click the red button once more to send, or Cancel to abort.'
                          : '送出後會即時群發給所有好友並消耗訊息配額。再點一次紅色按鈕確認送出，或按「取消確認」放棄。')
                      : (isEn
                          ? 'Click the button once more to send the test push, or Cancel to abort.'
                          : '再點一次按鈕確認送出測試推播，或按「取消確認」放棄。')}
                  </p>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t-2 border-zinc-100">
                <NeoButton
                  type="button"
                  variant="zinc"
                  onClick={() => { setShowLineBroadcastModal(false); setBroadcastConfirmArmed(false); }}
                  className="text-xs h-10 px-4"
                >
                  {isEn ? 'Close' : '關閉'}
                </NeoButton>
                {broadcastConfirmArmed && !isSendingBroadcast && (
                  <NeoButton
                    type="button"
                    variant="zinc"
                    onClick={() => setBroadcastConfirmArmed(false)}
                    className="text-xs h-10 px-4"
                  >
                    {isEn ? 'Cancel Confirm' : '取消確認'}
                  </NeoButton>
                )}
                <button
                  type="button"
                  onClick={handleSendLineBroadcast}
                  disabled={isSendingBroadcast}
                  className={`h-10 px-5 rounded-2xl border-2 border-black text-xs font-black text-white shadow-neo-xs hover:shadow-neo active:translate-x-0.5 active:translate-y-0.5 transition-all flex items-center gap-2 disabled:opacity-50 ${
                    broadcastTarget === 'ALL' 
                      ? 'bg-rose-600 hover:bg-rose-700' 
                      : 'bg-[#06C755] hover:bg-[#05b34c]'
                  }`}
                >
                  <Send size={14} className={isSendingBroadcast ? 'animate-spin' : ''} />
                  <span>
                    {isSendingBroadcast
                      ? (isEn ? 'Sending with Encrypted Auth...' : '加密驗證送出中...')
                      : broadcastConfirmArmed
                        ? (broadcastTarget === 'ALL'
                            ? (isEn ? '⚠️ Click again to SEND broadcast' : '⚠️ 再點一次確認送出廣播')
                            : (isEn ? '⚠️ Click again to SEND test push' : '⚠️ 再點一次確認送出測試推播'))
                        : (broadcastTarget === 'ALL'
                            ? (isEn ? 'Confirm Broadcast to ALL' : '📣 確認全體廣播 (加密認證)')
                            : (isEn ? 'Send Test Push' : '🚀 送出測試推播 (加密認證)')
                          )
                    }
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* 🔑 Gemini AI Key Manager Modal */}
        {showApiKeyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white border-4 border-black rounded-[2.5rem] p-6 shadow-neo-lg max-w-xl w-full my-8 space-y-5 relative max-h-[90vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b-2 border-zinc-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 border-2 border-black flex items-center justify-center shadow-neo-xs">
                    <KeyRound size={20} className="text-white" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-black tracking-tight">
                      {isEn ? 'Gemini AI Key Manager' : '🔑 Gemini AI Key 智能管理與熱更新'}
                    </h2>
                    <p className="text-[11px] font-bold text-zinc-400">
                      {isEn ? 'Centralized API Key pool & live diagnostics' : '雲端金鑰池熱插拔與即時連線診斷 · 支援多備援容錯'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowApiKeyModal(false)}
                  className="w-8 h-8 rounded-full border-2 border-black flex items-center justify-center hover:bg-zinc-100 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {/* 📊 Live Status Card */}
              <div className="bg-zinc-50 border-2 border-black rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-zinc-700">
                    {isEn ? 'Current Key Status' : '當前雲端金鑰狀態'}
                  </span>
                  <button
                    onClick={fetchGeminiStatus}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                  >
                    <RefreshCw size={11} />
                    <span>{isEn ? 'Refresh' : '重新整理'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white border border-zinc-200 rounded-xl p-2.5">
                    <div className="text-[10px] font-bold text-zinc-400">{isEn ? 'Active Key' : '啟用中金鑰'}</div>
                    <div className="font-mono font-black text-zinc-800 truncate">
                      {geminiStatus ? geminiStatus.maskedKey : '查詢中...'}
                    </div>
                  </div>
                  <div className="bg-white border border-zinc-200 rounded-xl p-2.5">
                    <div className="text-[10px] font-bold text-zinc-400">{isEn ? 'Key Pool Count' : '備援池容量'}</div>
                    <div className="font-mono font-black text-zinc-800">
                      {geminiStatus ? `${geminiStatus.keyCount} 把金鑰` : '—'}
                    </div>
                  </div>
                </div>

                {geminiStatus?.connection && (
                  <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                    geminiStatus.connection.success 
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}>
                    {geminiStatus.connection.success ? (
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <div className="font-black">
                        {geminiStatus.connection.success 
                          ? (isEn ? 'API Connection Healthy' : 'Gemini API 連線正常！') 
                          : (isEn ? 'API Key Connection Failed' : 'Gemini API 金鑰失效或異常！')}
                      </div>
                      <div className="text-[11px] mt-0.5 opacity-90 font-mono">
                        {geminiStatus.connection.message}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 💡 Troubleshooting Info Box */}
              <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3 text-xs text-amber-900 space-y-1">
                <div className="font-black flex items-center gap-1.5 text-amber-800">
                  <AlertTriangle size={14} className="text-amber-600" />
                  <span>{isEn ? 'How to fix "service account deleted or disabled" error?' : '如何修復「服務帳號已遭刪除/停用」錯誤？'}</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isEn 
                    ? 'When a Google Cloud project or service account linked to an API key is shut down, calls fail with HTTP 401. Simply create a fresh API key at Google AI Studio, paste it below, and click "Save & Apply"!' 
                    : '當 API Key 所綁定的 Google Cloud 專案或服務帳號遭關閉或刪除時，Google 會回傳 401 錯誤。只要至 Google AI Studio 產生全新免費 API Key，貼在下方點擊「儲存並套用金鑰」即可瞬間修復！'}
                </p>
                <div className="pt-1">
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-black text-indigo-700 hover:text-indigo-900 underline text-[11px]"
                  >
                    <span>👉 {isEn ? 'Get free API Key at Google AI Studio' : '前往 Google AI Studio 建立新金鑰 (免費)'}</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>

              {/* ✍️ Key Input Form */}
              <div className="space-y-2">
                <label className="text-xs font-black text-zinc-800 block">
                  {isEn ? 'New Gemini API Key(s)' : '輸入新 Gemini API Key (支援逗號分隔多把備援金鑰)'}
                </label>
                <textarea
                  rows={2}
                  value={newGeminiKeyInput}
                  onChange={(e) => setNewGeminiKeyInput(e.target.value)}
                  placeholder={isEn ? "AIzaSy... (or paste multiple keys separated by commas)" : "AIzaSy... (若有多組金鑰可用逗號或換行分隔，系統將自動輪詢與故障轉移)"}
                  className="w-full p-3 bg-zinc-50 border-2 border-black rounded-2xl text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Action Feedback Banner */}
              {geminiActionFeedback && (
                <div className={`p-3 rounded-2xl border-2 text-xs font-bold flex items-center gap-2 ${
                  geminiActionFeedback.type === 'success' 
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'bg-rose-50 border-rose-500 text-rose-800'
                }`}>
                  {geminiActionFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                  <span>{geminiActionFeedback.message}</span>
                </div>
              )}

              {/* Modal Footer Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t-2 border-zinc-100">
                <button
                  type="button"
                  onClick={() => setShowApiKeyModal(false)}
                  className="px-4 py-2 border-2 border-black rounded-xl text-xs font-black hover:bg-zinc-100"
                >
                  {isEn ? 'Close' : '關閉'}
                </button>
                <button
                  type="button"
                  disabled={isTestingGeminiKey || (!newGeminiKeyInput.trim() && !geminiStatus?.isConfigured)}
                  onClick={() => handleTestGeminiKey()}
                  className="px-4 py-2 bg-amber-400 hover:bg-amber-300 border-2 border-black rounded-xl text-xs font-black flex items-center gap-1.5 shadow-neo-xs hover:shadow-neo active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={isTestingGeminiKey ? 'animate-spin' : ''} />
                  <span>{isTestingGeminiKey ? (isEn ? 'Testing...' : '測試連線中...') : (isEn ? 'Test Connection' : '測試連線')}</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingGeminiKey || !newGeminiKeyInput.trim()}
                  onClick={handleSaveGeminiKey}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white border-2 border-black rounded-xl text-xs font-black flex items-center gap-1.5 shadow-neo-xs hover:shadow-neo active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
                >
                  <Check size={13} className={isSavingGeminiKey ? 'animate-spin' : ''} />
                  <span>{isSavingGeminiKey ? (isEn ? 'Saving...' : '儲存中...') : (isEn ? 'Save & Apply Key' : '儲存並套用金鑰')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* 📸 Option 1: On-Demand LINE Meal Photo Preview Modal */}
        {photoModalState.isOpen && (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={handleClosePhotoModal}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border-4 border-black rounded-[2.5rem] shadow-neo-lg max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header & Content */}
              {(() => {
                const isWebPhoto = String(photoModalState.messageId || '').startsWith('wp_') || String(photoModalState.messageId || '').startsWith('web_');
                return (
                  <>
                    <div className="bg-amber-300 border-b-4 border-black px-6 py-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-black text-amber-300 flex items-center justify-center font-black shrink-0">
                          <Camera size={18} />
                        </div>
                        <div>
                          <h3 className="font-black text-sm tracking-tight text-black flex items-center gap-2">
                            <span>
                              {isEn 
                                ? (isWebPhoto ? 'Web User Meal Photo' : 'LINE User Meal Photo') 
                                : (isWebPhoto ? 'Web 用戶餐點照片調閱' : 'LINE 用戶餐點照片調閱')}
                            </span>
                            <span className="text-[10px] font-mono bg-black text-white px-2 py-0.5 rounded-full font-black">
                              {isEn 
                                ? (isWebPhoto ? 'Web Photo Store' : 'On-Demand Proxy') 
                                : (isWebPhoto ? '私有照片庫' : '方案一：按需調閱')}
                            </span>
                          </h3>
                          <p className="text-[11px] font-bold text-zinc-800">
                            {photoModalState.userName ? `${photoModalState.userName} · ` : ''}{photoModalState.time || ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleClosePhotoModal}
                        className="p-1.5 rounded-xl border-2 border-black bg-white hover:bg-black hover:text-white transition-colors cursor-pointer shadow-neo-xs active:scale-95"
                        title={isEn ? "Close (Esc)" : "關閉 (Esc)"}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    {/* Modal Body */}
                    <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center min-h-[280px]">
                      {photoModalState.loading && (
                        <div className="text-center space-y-4 py-8">
                          <div className="w-12 h-12 border-4 border-black border-t-amber-400 rounded-full animate-spin mx-auto shadow-neo-xs" />
                          <div className="space-y-1">
                            <p className="font-black text-sm text-black">
                              {isEn 
                                ? (isWebPhoto ? 'Fetching photo securely from private database...' : 'Fetching photo securely from LINE CDN...') 
                                : (isWebPhoto ? '正在向私有雲端照片庫安全調閱照片...' : '正在向 LINE 官方伺服器安全調閱照片...')}
                            </p>
                            <p className="text-xs font-bold text-zinc-500 font-mono">
                              Photo ID: {photoModalState.messageId}
                            </p>
                          </div>
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 border border-black/20 text-[11px] font-bold text-zinc-600">
                            <span>🔒 端到端私有調閱 · 不經第三方匿名圖床</span>
                          </div>
                          <div className="text-[11px] font-bold text-zinc-600 bg-amber-50/90 border border-amber-300/80 rounded-xl px-3 py-2 max-w-xs mx-auto leading-relaxed shadow-neo-xs">
                            💡 {isEn ? 'Tip: Google Cloud Sheets requires 10~20s to wake up and retrieve data.' : '提示：Google 試算表雲端喚醒與檢索約需 10~20 秒，請稍候...'}
                          </div>
                        </div>
                      )}

                      {!photoModalState.loading && photoModalState.error && (
                        <div className="text-center space-y-4 py-6 max-w-sm">
                          <div className="w-14 h-14 rounded-2xl bg-rose-100 border-2 border-black text-rose-600 flex items-center justify-center mx-auto shadow-neo-sm">
                            <AlertTriangle size={28} />
                          </div>
                          <div className="space-y-1.5">
                            <h4 className="font-black text-base text-black">
                              {photoModalState.errorCode === 'EXPIRED' 
                                ? (isEn 
                                    ? (isWebPhoto ? 'Web Photo Pruned or Expired' : 'LINE Photo Temporary Cache Expired') 
                                    : (isWebPhoto ? '⏳ Web 照片已過期清理' : '⏳ LINE 官方暫存期已過'))
                                : (isEn ? 'Failed to Load Photo' : '無法調閱照片')}
                            </h4>
                            <p className="text-xs font-bold text-zinc-600 leading-relaxed">
                              {photoModalState.error}
                            </p>
                          </div>
                          {photoModalState.errorCode === 'EXPIRED' && (
                            <div className="p-3 bg-amber-50 border-2 border-black/20 rounded-2xl text-left text-xs font-bold text-amber-900 space-y-1">
                              <p>
                                💡 <strong>說明：</strong>
                                {isWebPhoto 
                                  ? 'Web 私有照片庫依據自動輪替機制保留最新 1000 筆餐點照片。此照片可能已超過輪替範圍或已被清理。' 
                                  : 'LINE 官方伺服器針對聊天室圖片僅提供數週之暫存保留期。此訊息已過期被 LINE 官方清理，因此無法再取得原始影像。'}
                              </p>
                              <p className="text-zinc-500 font-mono text-[10px]">Photo ID: {photoModalState.messageId}</p>
                            </div>
                          )}
                          <div className="flex items-center justify-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => handleOpenPhotoPreview(photoModalState.messageId, { userName: photoModalState.userName, time: photoModalState.time })}
                              className="px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 border-2 border-black text-xs font-black shadow-neo-xs flex items-center gap-1.5"
                            >
                              <RefreshCw size={13} />
                              <span>{isEn ? 'Retry' : '重新調閱'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleClosePhotoModal}
                              className="px-4 py-2 rounded-xl bg-black text-white hover:bg-zinc-800 border-2 border-black text-xs font-black shadow-neo-xs"
                            >
                              {isEn ? 'Close' : '關閉視窗'}
                            </button>
                          </div>
                        </div>
                      )}

                      {!photoModalState.loading && photoModalState.dataUrl && (
                        <div className="w-full space-y-3">
                          <div className="relative rounded-2xl border-2 border-black overflow-hidden bg-zinc-950 flex items-center justify-center shadow-neo-sm max-h-[50vh]">
                            <img
                              src={photoModalState.dataUrl}
                              alt={isWebPhoto ? "Web user meal photo" : "LINE user meal photo"}
                              className="w-full h-auto max-h-[50vh] object-contain select-none"
                            />
                          </div>

                          {/* Photo Metadata & Actions */}
                          <div className="bg-zinc-50 border-2 border-black rounded-2xl p-3 flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 text-xs font-mono font-bold text-zinc-700">
                              <span className="bg-zinc-200 px-2 py-0.5 rounded border border-black/20 text-[10px]">
                                ID: {photoModalState.messageId}
                              </span>
                              {photoModalState.sizeKb && (
                                <span className="text-zinc-500 text-[11px]">
                                  {photoModalState.sizeKb} KB
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <a
                                href={photoModalState.dataUrl}
                                download={isWebPhoto ? `web-photo-${photoModalState.messageId}.jpg` : `line-photo-${photoModalState.messageId}.jpg`}
                                className="px-3 py-1.5 rounded-xl bg-amber-300 hover:bg-amber-400 text-black border-2 border-black font-black text-xs shadow-neo-xs flex items-center gap-1.5 transition-all"
                              >
                                <Download size={13} />
                                <span>{isEn ? 'Download' : '下載照片'}</span>
                              </a>
                              <button
                                type="button"
                                onClick={handleClosePhotoModal}
                                className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-black border-2 border-black font-black text-xs shadow-neo-xs transition-all"
                              >
                                {isEn ? 'Done' : '完成'}
                              </button>
                            </div>
                          </div>

                          {/* Privacy note */}
                          <div className="text-[11px] font-bold text-zinc-500 flex items-center justify-between px-1">
                            <span>
                              {isWebPhoto 
                                ? '🔒 透過 Google Apps Script 私有雲端照片庫直連調閱' 
                                : '🔒 透過 LINE 官方 Messaging API 安全直連調閱'}
                            </span>
                            <span className="text-emerald-700 font-mono">成本: $0 元</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 💌 VIP Reply Assistant Modal */}
      <ReplyHelperModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        initialEmail={replyModalData.email}
        initialName={replyModalData.name}
        initialType={replyModalData.type}
        initialFeedback={replyModalData.feedback}
      />

      {/* 🎖️ Founder Supporter Management Modal */}
      <AnimatePresence>
        {isFounderModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white border-4 border-black rounded-[2.5rem] shadow-neo-lg w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 p-4 border-b-4 border-black flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 bg-black text-white rounded-xl text-base shadow-neo-xs">
                    🎖️
                  </span>
                  <div>
                    <h3 className="font-black text-base text-black italic">
                      {editingFounder.isFounder 
                        ? (isEn ? 'Edit Founder Supporter' : '管理創始支持者特權') 
                        : (isEn ? 'Register Founder Supporter' : '登記為創始支持者')}
                    </h3>
                    <p className="text-[10px] font-bold text-amber-950">
                      {isEn ? 'Exclusive perks & founder gold badge management' : '核定金色勳章、特權名冊與專屬贊助記錄'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFounderModalOpen(false)}
                  className="p-1.5 bg-white hover:bg-black hover:text-white border-2 border-black rounded-xl text-black transition-all cursor-pointer shadow-neo-xs"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs font-bold">
                {/* Introduction Banner */}
                <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3 text-amber-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-black text-amber-900">
                    <Sparkles size={14} className="text-amber-600" />
                    <span>創始支持者專屬特權說明</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-800">
                    標記後將在後台用戶畫像與日誌列醒目掛上金色【🎖️ 創始支持者】勳章。後端即時同步持久化，後續可用於內測優先權、特別功能授權與專屬致謝！
                  </p>
                </div>

                {/* Form Fields */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? 'Supporter Name / Nickname' : '用戶稱呼 / 姓名 *'}
                    </label>
                    <input
                      type="text"
                      value={editingFounder.name}
                      onChange={(e) => setEditingFounder({ ...editingFounder, name: e.target.value })}
                      placeholder={isEn ? 'e.g. Winnie Lin, Yi-Xian' : '例如：Winnie Lin、Yi-Xian'}
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? 'User ID / LINE UID / Web Identifier' : '用戶識別碼 / LINE UID / Web 標識 *'}
                    </label>
                    <input
                      type="text"
                      value={editingFounder.id}
                      onChange={(e) => setEditingFounder({ ...editingFounder, id: e.target.value })}
                      placeholder={isEn ? 'e.g. U1234567890abcdef... or User Name' : '例如：LINE 用戶 UID (U497c66...) 或用戶名'}
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-mono font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <span className="text-[10px] text-zinc-400 font-normal mt-0.5 block">
                      識別碼為系統自動對應創始身分的關鍵字（可填 LINE UID 或姓名）。
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? 'Email (Optional, for auto-matching feedback)' : '電子信箱 (選填，自動與意見反饋聯動)'}
                    </label>
                    <input
                      type="email"
                      value={editingFounder.email}
                      onChange={(e) => setEditingFounder({ ...editingFounder, email: e.target.value })}
                      placeholder="e.g. user@example.com"
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-mono font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? '📝 Internal Note / Reconciliation (Admin Only, 100% Private)' : '📝 內部對帳備忘 (僅後台可見，安全不外露)'}
                    </label>
                    <input
                      type="text"
                      value={editingFounder.internalNote}
                      onChange={(e) => setEditingFounder({ ...editingFounder, internalNote: e.target.value })}
                      placeholder={isEn ? 'e.g. Last 5 digits 12345 / $150 sponsored / LINE replied' : '例如：轉帳末 5 碼 12345 / 贊助 $150 / LINE 已回信確認'}
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <span className="text-[10px] text-zinc-400 font-normal mt-0.5 block">
                      {isEn ? 'Saved for your internal records. Never displayed on user cards.' : '供管理員內部記帳核實，絕不會出現在用戶端的創始者金卡上。'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? "💌 Supporter's Greeting / Pass Note (Visible on User Card)" : '💌 給支持者的專屬寄語 (前台金卡證書公開顯示)'}
                    </label>
                    <input
                      type="text"
                      value={editingFounder.greeting}
                      onChange={(e) => setEditingFounder({ ...editingFounder, greeting: e.target.value })}
                      placeholder={isEn ? 'e.g. Thank you for believing in Daily Diet from day one!' : '例如：感謝相挺！有想要的新功能隨時告訴我～🎋✨'}
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <span className="text-[10px] text-zinc-400 font-normal mt-0.5 block">
                      {isEn ? 'Leave empty to display default sincere official thank-you note.' : '將展示於用戶的創始通行證金卡中。若留空將自動顯示系統預設溫馨致謝詞。'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-zinc-700 mb-1">
                      {isEn ? '👑 Founder Number (Optional)' : '👑 創始紀念序號 (選填)'}
                    </label>
                    <input
                      type="text"
                      value={editingFounder.number}
                      onChange={(e) => setEditingFounder({ ...editingFounder, number: e.target.value })}
                      placeholder={isEn ? "e.g. NO. 168, NO. 888, NO. 520" : "例如：NO. 168、NO. 888、NO. 520"}
                      className="w-full px-3 py-2 bg-zinc-50 border-2 border-black rounded-xl font-mono font-bold text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <span className="text-[10px] text-zinc-400 font-normal mt-0.5 block">
                      {isEn ? 'Leave empty to automatically draw an available lucky rare number (e.g. NO. 168, NO. 888, NO. 520).' : '留空將自動由吉利稀有號碼池抽籤派發（如 NO. 168、NO. 888、NO. 520 等，不重複且不洩露總人數）。'}
                    </span>
                  </div>

                  {/* ⭐ 本機瀏覽器特權即時開通勾選 */}
                  <div className="p-3 bg-amber-50 border-2 border-black rounded-xl flex items-center justify-between gap-3">
                    <div>
                      <div className="font-black text-xs text-black">
                        {isEn ? '⭐ Apply Founder Perks to this Browser' : '⭐ 同步開通目前瀏覽器的創始支持者特權'}
                      </div>
                      <div className="text-[10px] text-zinc-600 font-bold mt-0.5">
                        {isEn ? 'Immediately unlocks the golden aura bar, crown, and founder certificate on this device' : '儲存後立即在此瀏覽器前台啟用金色流光、皇冠徽章與創始通行證'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={applyToCurrentBrowser}
                      onChange={(e) => setApplyToCurrentBrowser(e.target.checked)}
                      className="w-5 h-5 accent-amber-500 rounded cursor-pointer"
                    />
                  </div>
                </div>

                {/* Feedback Message */}
                {founderActionSuccess && (
                  <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-2.5 text-emerald-900 font-black text-xs text-center">
                    {founderActionSuccess}
                  </div>
                )}
              </div>

              {/* Modal Footer Actions */}
              <div className="p-4 bg-zinc-50 border-t-2 border-black flex flex-wrap items-center justify-between gap-2">
                <div>
                  {editingFounder.isFounder && (
                    <button
                      type="button"
                      disabled={isSavingFounder}
                      onClick={() => {
                        if (window.confirm(isEn ? 'Are you sure you want to revoke Founder Supporter status for this user?' : '確定要取消此用戶的創始支持者標記嗎？')) {
                          handleSaveFounder(false);
                        }
                      }}
                      className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border-2 border-rose-300 hover:border-rose-600 rounded-xl text-xs font-black flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>{isEn ? 'Revoke Status' : '取消創始支持者標記'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFounderModalOpen(false)}
                    className="px-3 py-2 bg-white hover:bg-zinc-100 border-2 border-black rounded-xl text-xs font-black cursor-pointer shadow-neo-xs"
                  >
                    {isEn ? 'Cancel' : '取消'}
                  </button>
                  <button
                    type="button"
                    disabled={isSavingFounder}
                    onClick={() => handleSaveFounder(true)}
                    className="px-4 py-2 bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-500 hover:to-yellow-400 text-black border-2 border-black rounded-xl text-xs font-black flex items-center gap-1.5 shadow-neo active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingFounder ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        <span>{isEn ? 'Saving...' : '儲存中...'}</span>
                      </>
                    ) : (
                      <>
                        <span>🎖️</span>
                        <span>{editingFounder.isFounder ? (isEn ? 'Update Perks' : '更新支持者特權') : (isEn ? 'Confirm & Mark Supporter' : '登記並標記支持者')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer Spacer */}
      <div className="h-12" />
    </div>
  );
}
