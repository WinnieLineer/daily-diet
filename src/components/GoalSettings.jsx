import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import NeoCard from './NeoCard';
import NeoButton from './NeoButton';
import { db, calculateStreak } from '../db';
import { Settings, Sparkles, X, Target, Check, Database, Download, Upload, Globe, Calculator, User, Zap, Info, RotateCcw, LayoutGrid, MapPin, AlertCircle, ChevronRight, ChevronDown, History, Loader2, Clock, MessageSquare, Copy, Eye, EyeOff, Heart, BarChart3, MessageCircle, Trash2, ShieldCheck, Lock, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { t, getLanguage, setLanguage } from '../lib/translations';
import { APP_VERSION, GAS_API_URL } from '../lib/constants';
import { uploadToGist, downloadFromGist, getBackupInfo, getCurrentGistId, setGistId, destroyCloudGist, isVaultEncryptionEnabled, setVaultEncryptionEnabled } from '../lib/gistService';
import { PandaSticker } from './PandaStickers';
import { liffService } from '../lib/liffService';
import { syncPersonaToCloud, syncLanguageToCloud, syncGoalsToCloud, getOrCreateClientId } from '../lib/syncService';
import { isFounderUser, getFounderData, checkFounderStatusFromCloud } from '../lib/founderService';


const getVersionHistory = (isEn) => {
  const lang = isEn ? 'en' : 'zh';
  return [
  {
    version: '3.3.158',
    date: '2026-10-18',
    features: isEn ? [
      '🐼 Dynamic English localization for Feedback Form & Coach bug reports',
      '🛡️ Full English Privacy Policy & Terms of Service with instant language toggle',
      '🌐 Reactive bilingual UI: Daily Goals, AI Recommendations & Version History',
      '⚡ Settings responsive layout enhancements'
    ] : [
      '🐼 意見回饋與抓野生 Bug 表單全面支援即時雙語切換',
      '🛡️ 隱私政策與服務條款支援完整英文版及即時雙語切換',
      '🌐 全面支援即時雙語切換（每日目標設定、AI 智能推薦、版本歷史）',
      '⚡ 設定選單響應式架構優化'
    ]
  },
  { 
    version: '3.3.80', 
    date: '2026-09-21', 
    features: isEn ? [
      '📌 Fixed Sticky Header for effortless access anytime',
      '🔄 Dynamic 2-way cloud sync status pill & live indicator',
      '📍 Smart location tagging: filtered unknowns & dual geocoding',
      '🛡️ Neo-brutalist friendly error shield with 1-tap cache reset',
      '✨ Portal-based settings modal architecture eliminating scroll issues'
    ] : [
      '📌 頂部設定列改為固定置頂（Fixed Header），隨滑隨用', 
      '🔄 新增雲端雙向即時同步動態提示膠囊與微型狀態燈號',
      '📍 智慧地點標記優化：過濾未知地點並升級雙重地理反查',
      '🛡️ 全新新野獸派友善異常防護介面與一鍵快取重新整理',
      '✨ 設定彈窗全新 Portal 架構，徹底解決滑動跑版'
    ] 
  },
  { 
    version: '3.3.42', 
    date: '2026-09-15', 
    features: isEn ? [
      '🚨 Emergency Fix: Guest device isolation & shared cache purge',
      '🧹 Auto Self-Healing: Unbind faulty links & clean foreign meal logs on boot',
      '🔗 Data Management: Added manual "Unbind Cloud" reset button'
    ] : [
      '🚨 緊急修復：訪客裝置身分全面獨立隔離與共用快取淨空', 
      '🧹 自動自癒：開機自動解除誤綁並清理混入之他人餐點',
      '🔗 資料管理：新增「解除雲端綁定」手動重設按鈕'
    ] 
  },
  { 
    version: '3.3.26', 
    date: '2026-09-14', 
    features: isEn ? [
      '🍱 Dish name corrections & lightning-fast AI re-estimation',
      '🔄 Web ↔ LINE 2-way instant sync for carbs and fats',
      '⚡ Favorite meals pagination stability & delivery optimization'
    ] : [
      '🍱 食物修正品名與 AI 極速重新拆解估算', 
      '🔄 碳水與脂肪 Web ↔ LINE 雙向即時同步',
      '⚡ 常用餐點管理分頁防爆與傳送最佳化'
    ] 
  },
  { 
    version: '3.3.0', 
    date: '2026-09-10', 
    features: isEn ? [
      '⚖️ Weight tracking, trend charts & delta calculations',
      '💩 Poop logging & gut health cycle statistics',
      '📈 Native chart rendering inside LINE chat'
    ] : [
      '⚖️ 體重追蹤、折線走勢圖與差額計算', 
      '💩 便便打卡與腸道健康週期統計',
      '📈 LINE 聊天室原生圖表繪製'
    ] 
  },
  { 
    version: '3.2.0', 
    date: '2026-09-08', 
    features: isEn ? [
      '🎙️ Voice meal logging support in LINE Official Account',
      '⚡ Task model routing & ultra-fast AI recognition'
    ] : [
      '🎙️ LINE 官方帳號支援語音記餐', 
      '⚡ 任務模型分流與極速 AI 辨識'
    ] 
  },
  { 
    version: '3.1.0', 
    date: '2026-08-31', 
    features: isEn ? [
      'Seamless LINE Official Account integration 🐼',
      '2-way Gist cloud sync & binding ☁️',
      'Gemini 8-tier AI fault-tolerant engine ⚡',
      'Hero welcome card & real-time activity logs 📊'
    ] : [
      'LINE 官方帳號無縫連動 🐼',
      '雙向 Gist 雲端同步與綁定 ☁️',
      'Gemini 8階梯 AI 容錯引擎 ⚡',
      '主視覺歡迎卡片與實時日誌 📊'
    ] 
  },
  { version: '3.0.0', date: '2026-08-30', features: [t('whatsnew_v300_line_title', lang), t('whatsnew_v300_water_title', lang)] },
  { version: '2.5.0', date: '2026-06-05', features: [t('v250_vip_title', lang), t('v250_timers_title', lang)] },
  { version: '2.4.5', date: '2026-06-05', features: [t('v242_f1', lang), t('v242_f2', lang), t('v245_f1', lang)] },
  { version: '2.2.0', date: '2026-05-26', features: [t('v220_f1', lang), t('v220_f2', lang), t('v220_f3', lang)] },
  { version: '2.1.2', date: '2026-05-19', features: [t('v212_f1', lang)] },
  { version: '2.1.1', date: '2026-05-18', features: [t('v211_f1', lang)] },
  { version: '2.1.0', date: '2026-05-17', features: [t('v210_f1', lang), t('v210_f2', lang), t('v210_f3', lang)] },
  { version: '2.0.1', date: '2026-05-07', features: [t('v201_f1', lang), t('v201_f2', lang), t('v201_f3', lang)] },
  { version: '2.0.0', date: '2026-05-06', features: [t('v200_f1', lang), t('v200_f2', lang), t('v200_f3', lang), t('v200_f4', lang)] },
  { version: '1.9.0', date: '2026-05-05', features: [t('v190_f1', lang), t('v190_f2', lang), t('v190_f3', lang), t('v190_f4', lang)] },
  { version: '1.8.4', date: '2026-05-04', features: [t('v184_f1', lang), t('v184_f2', lang), t('v184_f3', lang)] },
  { 
    version: '1.8.2', 
    date: '2026-04-29', 
    features: isEn ? [
      'PWA installation guide system 📱',
      'iOS & Android dedicated installation tutorials',
      'Customizable prompt frequency'
    ] : [
      'PWA 安裝引導系統 📱',
      'iOS/Android 專屬安裝教學',
      '可自訂提示出現頻率'
    ] 
  },
  { 
    version: '1.8.1', 
    date: '2026-04-29', 
    features: isEn ? [
      'Data management local storage warning ⚠️',
      'UI color scheme & contrast enhancements',
      'Portion sizing input improvements',
      'AI roast banter section full expansion'
    ] : [
      '資料管理本地儲存警告 ⚠️',
      'UI 配色與對比優化',
      '份量輸入體驗改進',
      '嘴砲區塊全面展開'
    ] 
  },
  { 
    version: '1.8.0', 
    date: '2026-04-29', 
    features: isEn ? [
      'Personalized nickname system 🐼',
      'Comprehensive settings area overhaul',
      'AI roast coach banter section',
      'Notification removal for peak performance',
      'All-new water cup icons'
    ] : [
      '個人化名稱系統 🐼',
      '設定區全面進化',
      'AI 嘴砲區塊',
      '移除通知優化效能',
      '全新水杯圖示'
    ] 
  },
  { 
    version: '1.7.19', 
    date: '2026-04-20', 
    features: isEn ? [
      'AI recognition stability optimizations',
      'Historical trend chart improvements',
      'Multi-language support refinements'
    ] : [
      'AI 辨識穩定性優化',
      '歷史趨勢圖表改進',
      '多語系支援優化'
    ] 
  },
  { 
    version: '1.7.0', 
    date: '2026-04-10', 
    features: isEn ? [
      'Quick favorite meal logging',
      'Automatic location tagging',
      'Smart goal suggestion calculator'
    ] : [
      '常用紀錄功能',
      '自動地點標記',
      '智慧建議計算機'
    ] 
  },
  { 
    version: '1.6.5', 
    date: '2026-03-25', 
    features: isEn ? [
      'Weight tracking system',
      'Diet analysis daily logs',
      'Dark mode visual optimizations'
    ] : [
      '體重追蹤系統',
      '飲食分析日誌',
      '深色模式優化'
    ] 
  },
  { 
    version: '1.5.0', 
    date: '2026-03-10', 
    features: isEn ? [
      'All-new Neo-brutalism UI design',
      'Debut of Panda Nutritionist'
    ] : [
      '全新 Neo-brutalism UI',
      '熊貓營養師登場'
    ]
  }
  ];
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

const GoalSettings = ({ 
  currentLang: propLang,
  onGoalsUpdated, 
  onWatchTutorial, 
  onLanguageChanged, 
  userName, 
  onSetUserName, 
  onToggleLayoutEdit, 
  isEditingLayout, 
  pwaPrompt, 
  onPwaPromptUsed, 
  initialTab = 'profile' 
}) => {
  // 誠實商店銀行帳戶設定 (在此修改您的收款帳戶資訊即可！)
  const BANK_INFO = {
    bankName: "台新銀行",
    bankCode: "812",
    accountNumber: "910-10-123456-700", // 顯示格式 (帶分節號)
    rawAccount: "91010123456700",      // 複製格式 (純數字)
    accountHolder: "林XX"
  };

  const [goals, setGoals] = useState({ calories: 2000, protein: 100, water: 2500, fasting_enabled: false, fasting_start: '12:00', fasting_end: '20:00', show_carbs_fat: false, carbs: 200, fat: 60, water_reminder_interval: 0 });
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [contactForm, setContactForm] = useState(() => {
    const initIsEn = (propLang || safeGetStorage('daily_diet_lang') || getLanguage()) === 'en';
    return {
      subject: initIsEn ? "[Daily Diet 🐼] Coach! I captured a wild bug!" : "[Daily Diet 🐼] 報告教練！我抓到一隻野生的 Bug 了！",
      message: '',
      contact: ''
    };
  });
  const [newName, setNewName] = useState(userName || '');
  const [locationStatus, setLocationStatus] = useState('unknown');
  const [apiKey, setApiKey] = useState('');
  const [githubPat, setGithubPat] = useState(safeGetStorage('github_pat') || '');
  const [copiedGistId, setCopiedGistId] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calcResult, setCalcResult] = useState(null);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [calc, setCalc] = useState(() => {
    const defaults = { height: 170, weight: 70, age: 25, gender: 'male', activity: 1.375, goal: 'maintain' };
    try {
      const saved = safeGetStorage('daily_diet_bmr_profile');
      if (saved) return { ...defaults, ...JSON.parse(saved) };
    } catch (e) {}
    return defaults;
  });

  useEffect(() => {
    try {
      safeSetStorage('daily_diet_bmr_profile', JSON.stringify(calc));
    } catch (e) {}
  }, [calc]);

  const liveBmrPreview = useMemo(() => {
    const h = Number(calc.height);
    const w = Number(calc.weight);
    const a = Number(calc.age);
    if (!(h > 0 && w > 0 && a > 0)) return null;
    const bmr = Math.round((10 * w) + (6.25 * h) - (5 * a) + (calc.gender === 'male' ? 5 : -161));
    const tdee = Math.round(bmr * Number(calc.activity || 1.375));
    let suggestedCals = tdee;
    if (calc.goal === 'lose') suggestedCals -= 500;
    if (calc.goal === 'recomp') suggestedCals -= 200;
    if (calc.goal === 'gain') suggestedCals += 300;
    const suggestedPro = Math.round(w * (calc.goal === 'recomp' ? 2.2 : calc.goal === 'lose' ? 2.0 : 1.8));
    const suggestedWater = Math.round(w * 35);
    return { bmr, tdee, calories: Math.round(suggestedCals), protein: suggestedPro, water: suggestedWater };
  }, [calc]);
  const [stats, setStats] = useState({ localSize: 0, cloudSize: 0, cloudTime: null, loading: false });
  const [gistIdInput, setGistIdInput] = useState(getCurrentGistId() || '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubPat, setShowGithubPat] = useState(false);
  const [showAdvancedGist, setShowAdvancedGist] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(null);

  const handleCopyCmd = (cmd) => {
    try {
      navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 2000);
    } catch (e) {}
  };

  // 誠實支持商店擴展狀態
  const [hasCrown, setHasCrown] = useState(safeGetStorage('panda_sponsor_crown') === 'true');
  const [hasStickers, setHasStickers] = useState(safeGetStorage('panda_stickers_unlocked') === 'true');
  const [activeSticker, setActiveSticker] = useState(() => safeGetStorage('panda_active_sticker') || '');
  const [selectedQr, setSelectedQr] = useState(null);
  const [showSponsorInfo, setShowSponsorInfo] = useState(false);

  // 🛡️ 資安與隱私偏好狀態
  const [vaultEnabled, setVaultEnabled] = useState(() => isVaultEncryptionEnabled());
  const [bindCode, setBindCode] = useState('');
  const [bindCodeBusy, setBindCodeBusy] = useState(false);
  const [bindCodeError, setBindCodeError] = useState('');
  const [bindCopied, setBindCopied] = useState('');
  const handleCopyBindCode = async (text, which) => {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      // Fallback：暫時 textarea + execCommand（舊瀏覽器 / 非安全上下文）
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
    }
    setBindCopied(ok ? which : 'fail');
    setTimeout(() => setBindCopied(''), 2500);
  };
  const handleGenerateBindCode = async () => {
    setBindCodeBusy(true); setBindCodeError(''); setBindCode(''); setBindCopied('');
    try {
      const uid = safeGetStorage('line_user_id') || (typeof getOrCreateClientId === 'function' ? getOrCreateClientId() : '');
      const res = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'generateBindCode', userId: uid, idToken: liffService.getIDToken() || undefined })
      });
      const data = await res.json();
      if (data && data.status === 'ok' && data.code) setBindCode(data.code);
      else if (data?.code === 'UNAUTHORIZED' || data?.code === 'FORBIDDEN') { setBindCodeError('登入已過期，正在重新登入 LINE…'); try { liffService.login(); } catch (e) {} }
      else setBindCodeError(data?.message || '產生失敗，請稍後再試');
    } catch (e) {
      setBindCodeError('產生失敗，請稍後再試');
    } finally { setBindCodeBusy(false); }
  };
  const [telemetryDisabled, setTelemetryDisabled] = useState(() => safeGetStorage('daily_diet_disable_telemetry') === 'true');

  // 📝 審計追蹤：記錄前端贊助與支持行為 (無感背景日誌)
  const trackSponsorAudit = (actionType, input, output) => {
    try {
      const lineUserId = safeGetStorage('line_user_id');
      const effectiveUserId = (lineUserId && lineUserId.startsWith('U')) ? lineUserId : (typeof getOrCreateClientId === 'function' ? getOrCreateClientId() : (safeGetStorage('client_device_id') || 'web_user'));
      const effectiveUserName = safeGetStorage('line_user_name') || safeGetStorage('user_name') || userName || 'Web 訪客';
      
      const payload = {
        action: 'trackAuditLog',
        type: actionType,
        userId: effectiveUserId,
        userName: effectiveUserName,
        input: input || actionType,
        output: output || '',
        device: (navigator.userAgent || '').slice(0, 120)
      };

      fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        mode: 'no-cors'
      }).catch(() => {});
    } catch (err) {
      console.debug('Failed to send audit log beacon:', err);
    }
  };

  const [currentStreak, setCurrentStreak] = useState(0);
  const [activeTitle, setActiveTitle] = useState(() => safeGetStorage('panda_active_title') || '');
  const [hasPersonas, setHasPersonas] = useState(safeGetStorage('panda_persona_unlocked') === 'true');
  const [activePersona, setActivePersona] = useState(() => safeGetStorage('panda_active_persona') || 'tsundere');

  // 🎖️ 創始支持者身分狀態
  const [isFounder, setIsFounder] = useState(() => isFounderUser());
  const [founderData, setFounderData] = useState(() => getFounderData());

  useEffect(() => {
    const handleFounderStatus = (e) => {
      setIsFounder(e.detail?.isFounder ?? isFounderUser());
      setFounderData(e.detail?.data ?? getFounderData());
    };
    window.addEventListener('founder-status-updated', handleFounderStatus);
    return () => window.removeEventListener('founder-status-updated', handleFounderStatus);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && syncStatus !== 'idle') {
      const statusMap = { syncing: 'syncing', success: 'synced', error: 'error' };
      window.dispatchEvent(new CustomEvent('app-sync-status', { detail: { status: statusMap[syncStatus] || syncStatus } }));
    }
  }, [syncStatus]);
  const [lineProfile, setLineProfile] = useState(null);
  const [currentGistId, setCurrentGistId] = useState(() => safeGetStorage('gist_backup_id') || getCurrentGistId() || '');
  const [copiedGist, setCopiedGist] = useState(false);
  const [isEditingGist, setIsEditingGist] = useState(false);
  const [manualGistInput, setManualGistInput] = useState('');

  // 🕵️ 維護者隱藏彩蛋：連續快速點擊版本號 5 次無聲進入監控儀表板 (一般用戶完全看不出入口)
  const secretTapCount = useRef(0);
  const secretTapTimeout = useRef(null);
  const handleSecretVersionTap = () => {
    secretTapCount.current += 1;
    if (secretTapTimeout.current) clearTimeout(secretTapTimeout.current);
    secretTapTimeout.current = setTimeout(() => {
      secretTapCount.current = 0;
    }, 2000);

    if (secretTapCount.current >= 5) {
      secretTapCount.current = 0;
      setIsOpen(false);
      window.location.hash = '#/admin';
      window.dispatchEvent(new CustomEvent('open-admin-logs'));
    }
  };

  const handleSelectTitle = (title) => {
    if (activeTitle === title) {
      safeRemoveStorage('panda_active_title');
      setActiveTitle('');
      window.dispatchEvent(new CustomEvent('panda-title-updated'));
    } else {
      safeSetStorage('panda_active_title', title);
      setActiveTitle(title);
      window.dispatchEvent(new CustomEvent('panda-title-updated'));
    }
  };

  const SHOW_FUEL_STORE = false; // 暫時隱藏良心燃料商店區塊

  const [activeLang, setActiveLang] = useState(() => propLang || getLanguage());

  useEffect(() => {
    if (propLang) setActiveLang(propLang);
  }, [propLang]);

  useEffect(() => {
    const handleLangChanged = (e) => {
      const nextLang = e?.detail?.lang || getLanguage();
      setActiveLang(nextLang);
    };
    window.addEventListener('language-changed', handleLangChanged);
    return () => window.removeEventListener('language-changed', handleLangChanged);
  }, []);

  const isEn = (propLang || activeLang || getLanguage()) === 'en';

  useEffect(() => {
    const zhDefault = "[Daily Diet 🐼] 報告教練！我抓到一隻野生的 Bug 了！";
    const enDefault = "[Daily Diet 🐼] Coach! I captured a wild bug!";
    setContactForm(prev => {
      if (!prev.subject || prev.subject === zhDefault || prev.subject === enDefault) {
        return {
          ...prev,
          subject: isEn ? enDefault : zhDefault
        };
      }
      return prev;
    });
  }, [isEn]);

  const shopText = {
    title: isEn ? "Conscience Fuel Store" : "良心燃料商店",
    subtitle: isEn ? "SUPPORT SERVER & API COSTS" : "資助伺服器與 AI 額度開銷",
    desc1: isEn
      ? "Daily Diet is built with a no-login, no-ad, 100% free ethos. However, high-speed AI image recognition & data backup incur ongoing server and API token costs."
      : "Daily Diet 是一款堅持無登入、無強制廣告、無付費牆的獨立 App。然而，高精度的 AI 影像辨識與雲端同步會產生真實的伺服器與 API 燃料開銷。",
    desc2: isEn
      ? "We are incredibly grateful for your companionship and support. If this app helps you on your health and diet journey, feel free to support its daily operations based on your usage to refuel our servers and feed Coach Panda some delicious bamboo! 🐼🎋"
      : "我們非常感謝有您的陪伴與支持。若這款 App 確實為您的健康飲控帶來了幫助，歡迎依照您的用量支持它的日常運作，為熊貓教練補充一些美味竹子與伺服器燃料！🐼🎋",

    // Pricing Cards
    card1Title: isEn ? "AI Recognition Support" : "AI 辨識燃料罐",
    card1Desc: isEn ? "Sponsor 200 high-speed AI recognitions" : "贊助 200 次 AI 辨識燃料",
    card1Unit: isEn ? "NTD" : "元",
    card2Title: isEn ? "Panda Lover" : "溫馨補給包",
    card2Desc: isEn ? "Cover server costs for 1 month" : "資助教練一個月伺服器開銷",
    card2Unit: isEn ? "NTD" : "元",
    card3Title: isEn ? "Lifetime Hero" : "尊榮大罐頭",
    card3Desc: isEn ? "Keep Daily Diet alive & growing!" : "超值支持！為教練補滿一年燃料",
    card3Unit: isEn ? "NTD" : "元",
    popular: isEn ? "HOT" : "熱門 🌟",

    // Payment Section Title
    channels: isEn ? "💳 HONEST SUPPORT CHANNELS (TAP QR TO ZOOM)" : "💳 誠實支持管道 (點擊圖片可放大掃碼)",
    linebank: isEn ? "LINE Bank" : "LINE Bank (連線商業銀行)",
    linebankCode: isEn ? "Code: 824 · Project Account" : "代碼: 824 · 專案支持帳戶",
    ctbc: isEn ? "CTBC Bank" : "中國信託 (CTBC BANK)",
    ctbcCode: isEn ? "Code: 822 · Account: 174533815287" : "中信代碼: 822 · 帳號: 174-53381528-7",
    ctbcPay: isEn ? "CTBC Pay" : "中信付款 (CTBC Pay)",
    ctbcPayDesc: isEn ? "Tap to Copy & Open APP 📱" : "點選複製並啟動網銀 APP 📱",
    verified: isEn ? "Verified 🐼" : "已驗證 🐼",
    copyAccount: isEn ? "📋 Copy Account" : "📋 複製帳號",
    openLine: isEn ? "💬 Open LINE" : "💬 開啟 LINE",
    copiedAlert: isEn
      ? "📋 Account copied to clipboard! Panda Coach thanks you for your support 🐼✨"
      : "📋 帳號已複製！熊貓教練非常感謝您的溫馨支持 🐼✨",

    // Crown section
    crownTitle: isEn ? "Coach Panda's Honor Crown" : "熊貓教練的榮譽皇冠",
    crownSubtitle: isEn ? "Exclusive Unlock for Supporters" : "贊助支持者專屬解鎖區",
    crownDesc: isEn
      ? "Supporters who sponsor coach's fuel can wear a shiny golden Honor Crown! Operating on a self-serve system, if you supported us, click to wear it proudly!"
      : "支持教練特製補給罐頭或咖啡的贊助者，可以在這裡戴上象徵榮譽的黃金皇冠！我們採用自助解鎖設計，如果您已完成支持，請光榮地解鎖它！",
    crownActive: isEn ? "👑 Crown Active! (Click to hide)" : "👑 已戴上皇冠 (點擊收起)",
    crownInactive: isEn ? "✨ 自助解鎖榮譽皇冠 👑" : "✨ 自助解鎖榮譽皇冠 👑",
    crownToastRemove: isEn ? "Honor crown packed away. Coach is always here! 🎋" : "已收起榮譽皇冠，熊貓教練隨時歡迎您的支持 🎋",
    crownOath: isEn
      ? "🎋 A Warm Message from Coach Panda\n\n\"Thank you so much for your support! Your kind contribution keeps this ad-free, login-free home alive and kicking!\"\n\nReady to put on the Golden Honor Crown?"
      : "🎋 熊貓教練的溫馨小卡\n\n「非常感謝您的支持！您的溫馨補給是我們持續運作的最大動力，讓我們能繼續為您的健康把關！」\n\n準備好戴上榮譽黃金皇冠了嗎？",
    crownToastUnlock: isEn
      ? "🎉 Congratulations! The Golden Crown is now shining on Coach Panda's head! Go to the home screen to check it out! 👑🐼✨"
      : "🎉 恭喜！榮譽黃金皇冠已成功戴在熊貓教練頭上！\n快回主畫面看看戴著皇冠的可愛教練吧 👑🐼✨",

    // Sticker section
    stickerTitle: isEn ? "Exclusive Panda Sticker Book" : "限定熊貓紀念貼紙簿",
    stickerSubtitle: isEn ? "Interactive Mascot Stickers" : "贊助支持者專屬超萌貼紙",
    stickerDesc: isEn
      ? "For conscience fuel store supporters! Unlock 5 adorable 3D-style stickers. Tap any sticker to paste it directly onto Coach Panda on the main screen (tap again to remove)! Self-serve unlock 🎋"
      : "支持良心燃料商店的贊助者專屬！解鎖 5 款超萌的立體限量紀念貼紙，點選任何一張貼紙，即可直接貼在主畫面的熊貓教練身上（再次點選即可拿掉），讓教練戴著貼紙陪您一起做飮控日記！採用自助解鎖設計 🎋",
    sticker1Label: isEn ? "Crown Master" : "皇冠霸主",
    sticker1Text: isEn ? "👑🐼✨ [Panda: Today, I am the ultimate calories controller!]" : "👑🐼✨ [熊貓教練：今天也是自律的熱量掌控者！]",
    sticker2Label: isEn ? "Happy Eating" : "幸福爆吃",
    sticker2Text: isEn ? "🐼🎋❤️ [Panda: Eat well to have energy for healthy fat loss!]" : "🐼🎋❤️ [熊貓教練：吃飽飽才有力氣健康減脂！]",
    sticker3Label: isEn ? "Elegant Sir" : "優雅紳士",
    sticker3Text: isEn ? "🐼☕🧐 [Panda: Had my coffee. Now my reviews are even sharper!]" : "🐼☕🧐 [熊貓教練：喝了咖啡，毒舌銳評更犀利！]",
    sticker4Label: isEn ? "Get Buffed" : "熱血爆肌",
    sticker4Text: isEn ? "🐼💪🔥 [Panda: No excuses! Get moving and burn those calories!]" : "🐼💪🔥 [熊貓教練：不要藉口！動起來燃燒熱量！]",
    sticker5Label: isEn ? "Cheat Meal" : "放縱偷吃",
    sticker5Text: isEn ? "🐼🍕🤫 [Panda: Shh! This cheat meal is fully approved by coach!]" : "🐼🍕🤫 [熊貓教練：嘘！這餐是教練特許的放縱餐！]",

    stickerActive: isEn ? "🎁 Sticker Book Unlocked (Click to hide)" : "🎁 已收起貼紙簿 (點擊封存)",
    stickerInactive: isEn ? "✨ 自助解鎖限定貼紙簿 🎁" : "✨ 自助解鎖限定貼紙簿 🎁",
    stickerLockTip: isEn ? "🔒 This sticker is locked! Tap \"Unlock Custom Sticker Book\" below to access 🎋" : "🔒 此紀念貼紙尚未解鎖！請點選下方「自助解鎖限定貼紙簿」解鎖 🎋",
    stickerCopied: isEn ? "🎉 Sticker applied to Coach Panda!" : "🎉 紀念貼紙已成功貼在熊貓教練身上囉！",
    stickerToastUnlock: isEn ? "🎉 Success! The 5 custom 3D Panda stickers are unlocked! Tap any sticker to paste it directly onto Coach Panda! 🐼✨" : "🎉 恭喜！5 款超萌的「限定熊貓表情包 / 紀念貼紙」已成功解鎖！\n點選任何一張貼紙，即可直接貼在主畫面的熊貓教練身上囉 🐼✨",
    stickerToastRemove: isEn ? "Sticker book packed away. Come back anytime! 🎋" : "已封存限定貼紙簿，隨時歡迎您的溫馨支持 🎋",

    // Lightbox
    bankHolderName: isEn ? "Shih-Ting Lin" : "林詩婷",
    verifiedAccountBadge: isEn ? "Verified Supporter Account 🐼" : "【已驗證專案支持帳戶】",
    conscienceStoreTitleBadge: isEn ? "Daily Diet Conscience Store 🎋" : "【每日飲食良心商店】",
    closeWindow: isEn ? "Close 🐼" : "關閉視窗 🐼"
  };

  const isLocal =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.endsWith('.local') ||
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.') ||
    window.location.hostname.startsWith('172.') ||
    import.meta.env.DEV;

  useEffect(() => {
    fetchGoals();
    checkLocationPermission();
    refreshStats();
    calculateStreak().then(s => setCurrentStreak(s)).catch(() => {});

    const checkLine = async () => {
      try {
        const profile = await liffService.getProfile();
        if (profile) {
          setLineProfile(profile);
        }
      } catch (e) {
        console.warn("LIFF profile fetch error in settings mount:", e);
      }
    };
    checkLine();
  }, []);

  useEffect(() => {
    const handleTitleChange = () => {
      setActiveTitle(safeGetStorage('panda_active_title') || '');
    };
    window.addEventListener('panda-title-updated', handleTitleChange);
    return () => window.removeEventListener('panda-title-updated', handleTitleChange);
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const validTabs = ['profile', 'line', 'goals', 'fasting', 'data', 'feedback', 'appinfo'];
    const handleOpenSettings = (e) => {
      setIsOpen(true);
      if (e.detail && e.detail.tab && validTabs.includes(e.detail.tab)) {
        setActiveTab(e.detail.tab);
      } else if (!validTabs.includes(activeTab)) {
        setActiveTab('profile');
      }
      if (e.detail && e.detail.openCalculator) {
        setShowCalculator(true);
      }
    };
    window.addEventListener('open-settings', handleOpenSettings);
    return () => window.removeEventListener('open-settings', handleOpenSettings);
  }, [activeTab]);

  const refreshStats = async () => {
    setStats(prev => ({ ...prev, loading: true }));
    try {
      // Local Size
      const dietLogs = (await db.dietLogs.toArray()).map(({ image, ...rest }) => rest);
      const weightLogs = await db.weightLogs.toArray();
      const settings = await db.settings.toArray();
      const favorites = await db.favorites.toArray();
      const localBlob = new Blob([JSON.stringify({ dietLogs, weightLogs, settings, favorites })]);
      const localSize = localBlob.size;

      // Cloud Size (Always check Gist if ID exists)
      let cloudSize = 0;
      let cloudTime = null;
      const info = await getBackupInfo();
      if (info) {
        cloudSize = parseInt(info.size || '0');
        cloudTime = info.modifiedTime;
      }
      setStats({ localSize, cloudSize, cloudTime, loading: false });
    } catch (err) {
      console.error("Stats failed", err);
      setStats(prev => ({ ...prev, loading: false }));
    }
  };


  const checkLocationPermission = () => {
    if ("geolocation" in navigator) {
      if (safeGetStorage('location_granted') === 'true') setLocationStatus('granted');
      else setLocationStatus('denied');
    }
  };

  const requestLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => { safeSetStorage('location_granted', 'true'); setLocationStatus('granted'); },
        () => { safeSetStorage('location_granted', 'false'); setLocationStatus('denied'); }
      );
    }
  };

  const fetchGoals = async () => {
    const cal = await db.settings.get('calorie_goal');
    const pro = await db.settings.get('protein_goal');
    const wat = await db.settings.get('water_goal');
    const fEn = await db.settings.get('fasting_enabled');
    const fSt = await db.settings.get('fasting_start');
    const fEnTime = await db.settings.get('fasting_end');
    const showCarbs = await db.settings.get('show_carbs_fat');
    const carbsGoal = await db.settings.get('carbs_goal');
    const fatGoal = await db.settings.get('fat_goal');
    const watRem = await db.settings.get('water_reminder_interval');

    setGoals({
      calories: cal ? cal.value : 2000,
      protein: pro ? pro.value : 100,
      water: wat ? wat.value : 2500,
      fasting_enabled: fEn ? fEn.value : false,
      fasting_start: fSt ? fSt.value : '12:00',
      fasting_end: fEnTime ? fEnTime.value : '20:00',
      show_carbs_fat: showCarbs ? showCarbs.value : false,
      carbs: carbsGoal ? carbsGoal.value : 200,
      fat: fatGoal ? fatGoal.value : 60,
      water_reminder_interval: watRem ? watRem.value : 0
    });
    const ak = await db.settings.get('user_api_key');
    if (ak) setApiKey(ak.value);
  };

  const saveGoals = async () => {
    try {
      const parsedCal = Number(goals.calories);
      const parsedPro = Number(goals.protein);
      const parsedWat = Number(goals.water);
      const parsedCarb = Number(goals.carbs);
      const parsedFat = Number(goals.fat);
      const parsedWatRem = Number(goals.water_reminder_interval) || 0;

      await db.settings.put({ key: 'calorie_goal', value: isNaN(parsedCal) ? 2000 : parsedCal });
      await db.settings.put({ key: 'protein_goal', value: isNaN(parsedPro) ? 100 : parsedPro });
      await db.settings.put({ key: 'water_goal', value: isNaN(parsedWat) ? 2500 : parsedWat });
      await db.settings.put({ key: 'fasting_enabled', value: !!goals.fasting_enabled });
      await db.settings.put({ key: 'fasting_start', value: goals.fasting_start || '12:00' });
      await db.settings.put({ key: 'fasting_end', value: goals.fasting_end || '20:00' });
      await db.settings.put({ key: 'show_carbs_fat', value: !!goals.show_carbs_fat });
      await db.settings.put({ key: 'carbs_goal', value: isNaN(parsedCarb) ? 200 : parsedCarb });
      await db.settings.put({ key: 'fat_goal', value: isNaN(parsedFat) ? 60 : parsedFat });
      await db.settings.put({ key: 'water_reminder_interval', value: parsedWatRem });

      if (parsedWatRem > 0 && typeof Notification !== 'undefined') {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      }
      
      if (isLocal) {
        const cleanedKey = (apiKey || '').trim().replace(/^bearer\s+/i, '').trim();
        setApiKey(cleanedKey);
        await db.settings.put({ key: 'user_api_key', value: cleanedKey });
      }

      // ☁️ 雙向同步至雲端 Gist 與 LINE 後端
      const effectiveUserId = safeGetStorage('line_user_id');
      const currentGist = getCurrentGistId();
      if (effectiveUserId || currentGist) {
        syncGoalsToCloud({
          calories: parsedCal,
          protein: parsedPro,
          water: parsedWat,
          carbs: parsedCarb,
          fat: parsedFat,
          show_carbs_fat: !!goals.show_carbs_fat,
          fasting_enabled: !!goals.fasting_enabled,
          fasting_start: goals.fasting_start || '12:00',
          fasting_end: goals.fasting_end || '20:00'
        }, true);

        if (currentGist) {
          db.settings.toArray().then((allSettings) => {
            return uploadToGist({
              dietLogs: [],
              weightLogs: [],
              settings: allSettings,
              favorites: []
            }, currentGist);
          }).catch(err => {
            console.error("Failed to auto-backup settings to Gist:", err);
          });
        }
      }

      onGoalsUpdated();
      setIsOpen(false);
      alert(t('save_success') || "Settings saved successfully!");
    } catch (error) {
      console.error("Failed to save goals:", error);
      alert(isEn ? ("Error saving goals, please try again!\nDetails: " + error.message) : ("儲存目標時發生錯誤，請重試！\n錯誤原因: " + error.message));
    }
  };

  const calculateSuggestion = () => {
    const weightNum = Number(calc.weight) || 70;
    const heightNum = Number(calc.height) || 170;
    const ageNum = Number(calc.age) || 25;
    const bmr = Math.round((10 * weightNum) + (6.25 * heightNum) - (5 * ageNum) + (calc.gender === 'male' ? 5 : -161));
    const tdee = Math.round(bmr * Number(calc.activity || 1.375));
    let suggestedCals = tdee;
    if (calc.goal === 'lose') suggestedCals -= 500;
    if (calc.goal === 'recomp') suggestedCals -= 200;
    if (calc.goal === 'gain') suggestedCals += 300;
    let suggestedPro = Math.round(weightNum * (calc.goal === 'recomp' ? 2.2 : calc.goal === 'lose' ? 2.0 : 1.8));

    // Suggest Carbs and Fat values symmetrically
    const suggestedFat = Math.round((suggestedCals * 0.25) / 9);
    const suggestedCarb = Math.round((suggestedCals - (suggestedPro * 4) - (suggestedFat * 9)) / 4);
    const suggestedWater = Math.round(weightNum * 35);

    setGoals({
      ...goals,
      calories: Math.round(suggestedCals),
      protein: suggestedPro,
      water: suggestedWater,
      carbs: suggestedCarb,
      fat: suggestedFat
    });

    const goalNames = {
      lose: isEn ? 'Fat Loss (-500 kcal)' : '減脂雕塑 (-500 kcal)',
      recomp: isEn ? 'Body Recomp (-200 kcal)' : '減脂增肌 (-200 kcal)',
      maintain: isEn ? 'Maintain TDEE' : '維持體態 (TDEE)',
      gain: isEn ? 'Muscle Gain (+300 kcal)' : '增肌增重 (+300 kcal)'
    };

    setCalcResult({
      bmr,
      tdee,
      calories: Math.round(suggestedCals),
      protein: suggestedPro,
      water: suggestedWater,
      carbs: suggestedCarb,
      fat: suggestedFat,
      height: heightNum,
      weight: weightNum,
      goalName: goalNames[calc.goal] || (isEn ? 'Custom Goal' : '客製目標')
    });
    setShowCalculator(false);
  };

  const handleLanguageChange = async (lang) => {
    setLanguage(lang);
    setActiveLang(lang);
    try {
      await db.settings.put({ key: 'app_language', value: lang });
    } catch (e) {}
    if (onLanguageChanged) onLanguageChanged();
    onGoalsUpdated();

    syncLanguageToCloud(lang);
  };

  const handleCloudBackup = async () => {
    if (getCurrentGistId() && !confirm(t('backup_confirm'))) return;
    setSyncStatus('syncing');
    try {
      let existingCloudLineName = null;
      try {
        const currentCloud = await downloadFromGist(getCurrentGistId());
        existingCloudLineName = currentCloud?.localStorage?.line_user_name;
      } catch (e) {}

      const currentLineName = lineProfile?.displayName || safeGetStorage('line_user_name') || existingCloudLineName;
      const finalUserName = currentLineName || safeGetStorage('user_name') || userName || '';
      if (currentLineName) {
        safeSetStorage('user_name', currentLineName);
        safeSetStorage('line_user_name', currentLineName);
        if (onSetUserName) onSetUserName(currentLineName);
      }

      const data = {
        dietLogs: (await db.dietLogs.toArray()).map(({ image, ...rest }) => ({ ...rest, image: null })),
        weightLogs: await db.weightLogs.toArray(),
        settings: await db.settings.toArray(),
        favorites: await db.favorites.toArray(),
        localStorage: {
          user_name: finalUserName,
          line_user_name: currentLineName || null,
          app_layout: safeGetStorage('app_layout'),
          onboarding_seen: safeGetStorage('onboarding_seen'),
          last_seen_version: safeGetStorage('last_seen_version'),
          location_granted: safeGetStorage('location_granted')
        }
      };
      await uploadToGist(data);
      if (typeof syncGoalsToCloud === 'function') {
        syncGoalsToCloud(goals, true);
      }
      setGistIdInput(getCurrentGistId() || '');
      setSyncStatus('success');
      refreshStats();
      alert("🎉 雲端備份同步完成！您的飲食、目標與常用餐點已安全保存至 Gist 雲端。");
      setTimeout(() => setSyncStatus('idle'), 3000);
    } catch (err) {
      alert("同步失敗：" + (err.message || '請確認網路連線或稍後再試'));
      setSyncStatus('error');
      setTimeout(() => setSyncStatus('idle'), 3000);
    }
  };

  const handleCloudRestore = async () => {
    if (!getCurrentGistId()) {
      alert(t('no_gist_backup') || "No Gist ID found. Please set it in Data tab.");
      return;
    }
    if (!confirm(t('restore_confirm'))) return;
    setSyncStatus('syncing');
    try {
      const data = await downloadFromGist();
      if (!data) { alert(t('no_cloud_backup')); setSyncStatus('error'); return; }
      await db.transaction('rw', db.dietLogs, db.weightLogs, db.settings, db.favorites, async () => {
        await db.dietLogs.clear(); await db.weightLogs.clear(); await db.settings.clear(); await db.favorites.clear();
        if (data.dietLogs) await db.dietLogs.bulkAdd(data.dietLogs.map(({ id, ...r }) => r));
        if (data.weightLogs) await db.weightLogs.bulkAdd(data.weightLogs.map(({ id, ...r }) => r));
        if (data.settings) await db.settings.bulkAdd(data.settings);
        if (data.favorites) await db.favorites.bulkAdd(data.favorites.map(({ id, ...r }) => r));
      });
      if (data.localStorage) {
        Object.entries(data.localStorage).forEach(([key, value]) => {
          if (key === 'last_seen_version') {
            // 🛡️ 防倒退：避免還原歷史雲端備份時把已看版本倒退回舊版，導致重複彈出過期公告卡片
            const current = safeGetStorage('last_seen_version');
            if (!current) {
              safeSetStorage(key, value || APP_VERSION);
            }
            return;
          }
          if (value !== null) safeSetStorage(key, value);
        });

        // 👤 使用者名稱統一規則：若有 LINE 名稱則優先以 LINE 名稱為準；若無，則採用 Gist 備份中最早設定的名稱
        const currentLineName = lineProfile?.displayName || safeGetStorage('line_user_name');
        if (currentLineName) {
          safeSetStorage('user_name', currentLineName);
          safeSetStorage('line_user_name', currentLineName);
        } else if (data.localStorage.user_name) {
          safeSetStorage('user_name', data.localStorage.user_name);
        }
      }
      setSyncStatus('success');
      setTimeout(() => window.location.reload(), 1000);
    } catch (err) {
      alert(err.message);
      setSyncStatus('error');
      setTimeout(() => setSyncStatus('idle'), 3000);
    }
  };

  const handleManualGistIdSave = async () => {
    const rawId = gistIdInput.trim();
    if (rawId) {
      setGistId(rawId);
      refreshStats();
      try {
        const cloudData = await downloadFromGist(rawId);
        if (cloudData) {
          const cloudName = cloudData.localStorage?.line_user_name || cloudData.localStorage?.user_name;
          if (cloudName) {
            safeSetStorage('user_name', cloudName);
            safeSetStorage('line_user_name', cloudData.localStorage?.line_user_name || cloudName);
            if (onSetUserName) onSetUserName(cloudName);
          }
        }
      } catch (e) {
        console.warn("手動儲存 Gist ID 後同步名稱失敗:", e);
      }
      alert(t('gist_id_saved') || "Gist ID saved!");
    }
  };

  const handleUnlinkGist = async () => {
    if (!confirm(t('confirm_unlink_gist') || "確定要解除此 Gist 雲端綁定嗎？\n\n解除後：\n1. 本機將停止與此 Gist 進行任何雲端同步。\n2. 您可選擇一併清除由雲端混入的非本機餐點紀錄。\n3. 您在本手機記錄的飲食紀錄不會遺失。")) {
      return;
    }
    safeRemoveStorage('gist_backup_id');
    localStorage.removeItem('gist_backup_id');
    setGistId('');
    setCurrentGistId('');

    const shouldClean = confirm(t('confirm_clean_cloud_logs') || "是否同時清除從雲端同步進來的餐點紀錄（標記為 LINE 雲端來源的紀錄）？\n\n若您的紀錄曾與他人串聯，建議點擊「確定」進行清理；若為本人的紀錄請點擊「取消」保留。");
    if (shouldClean) {
      try {
        const lineLogs = await db.dietLogs.where('source').equals('LINE_BOT').toArray();
        if (lineLogs.length > 0) {
          for (const l of lineLogs) {
            await db.dietLogs.delete(l.id);
          }
          alert(`🎉 已成功解除雲端綁定，並清除 ${lineLogs.length} 筆混入紀錄！`);
        } else {
          alert("🎉 已成功解除雲端綁定！");
        }
      } catch (err) {
        alert("🎉 已解除雲端綁定！");
      }
    } else {
      alert("🎉 已成功解除雲端綁定！");
    }
    refreshStats();
  };

  // 📥 一鍵匯出所有個人飲食與體重資料 (符合隱私權資料可攜性要求)
  const handleExportJson = async () => {
    try {
      const dietLogs = await db.dietLogs.toArray();
      const weightLogs = await db.weightLogs.toArray();
      const settings = await db.settings.toArray();
      const favorites = await db.favorites.toArray();
      const exportObject = {
        app: 'Daily Diet',
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        totalDietLogs: dietLogs.length,
        totalWeightLogs: weightLogs.length,
        dietLogs,
        weightLogs,
        settings,
        favorites,
        localStorage: {
          user_name: safeGetStorage('user_name'),
          line_user_name: safeGetStorage('line_user_name'),
          calorie_goal: safeGetStorage('calorie_goal'),
          protein_goal: safeGetStorage('protein_goal'),
          water_goal: safeGetStorage('water_goal'),
          gist_backup_id: safeGetStorage('gist_backup_id')
        }
      };

      const blob = new Blob([JSON.stringify(exportObject, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daily-diet-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert("匯出備份失敗：" + (e.message || String(e)));
    }
  };

  // 🗑️ 徹底抹除本機所有紀錄（符合被遺忘權原則）
  const handleWipeAllLocalData = async () => {
    const confirm1 = confirm("⚠️【高風險操作：抹除本機所有資料】\n\n這將永久清空：\n1. 本機所有飲食日記紀錄\n2. 歷史體重紀錄與目標\n3. 常用餐點與個人偏好\n4. 本機儲存之登入名稱與雲端綁定\n\n此操作無法復原，是否確定要抹除本機資料？");
    if (!confirm1) return;

    const confirm2 = prompt("請輸入「DELETE」以確認徹底清空本機資料：");
    if (confirm2 !== 'DELETE') {
      alert("輸入不符，已取消抹除操作。");
      return;
    }

    try {
      await db.transaction('rw', db.dietLogs, db.weightLogs, db.settings, db.favorites, async () => {
        await db.dietLogs.clear();
        await db.weightLogs.clear();
        await db.settings.clear();
        await db.favorites.clear();
      });

      const keysToClear = [
        'user_name', 'line_user_name', 'line_user_id', 'gist_backup_id',
        'calorie_goal', 'protein_goal', 'water_goal', 'daily_diet_is_founder',
        'daily_diet_founder_data', 'onboarding_seen', 'location_granted'
      ];
      keysToClear.forEach(k => {
        try { localStorage.removeItem(k); } catch (e) {}
      });

      alert("🧹 本機資料已徹底抹除！應用程式即將重新載入。");
      window.location.reload();
    } catch (err) {
      alert("抹除失敗：" + (err.message || String(err)));
    }
  };

  // 🔥 物理銷毀雲端 Gist 備份 (調用 GitHub API DELETE 徹底抹除 Gist 及其所有 Git 版本歷程)
  const handleDestroyCloudGist = async () => {
    if (!currentGistId) {
      alert("目前無雲端 Gist 備份。");
      return;
    }
    const confirm1 = confirm("⚠️【高危險操作：物理銷毀 GitHub 雲端 Gist】\n\n這將向 GitHub API 發送 DELETE 請求，徹底刪除您的 Gist 以及其在 GitHub 伺服器上的所有歷史 Git 提交版本！\n\n刪除後此 Gist 網址將永遠回傳 404 Not Found，此操作由 GitHub 物理永久抹除，絕無任何還原可能。\n\n是否確定物理銷毀？");
    if (!confirm1) return;

    const confirm2 = prompt("請輸入「DESTROY」以確認物理抹除 GitHub 雲端 Gist：");
    if (confirm2 !== 'DESTROY') {
      alert("輸入不符，已取消銷毀操作。");
      return;
    }

    try {
      setSyncStatus('syncing');
      const res = await destroyCloudGist();
      setGistId('');
      setCurrentGistId('');
      safeRemoveStorage('gist_backup_id');
      alert(res?.message || "🎉 已成功從 GitHub 物理銷毀 Gist 及其所有版本！");
      refreshStats();
    } catch (err) {
      alert("銷毀失敗：" + (err.message || String(err)));
    } finally {
      setSyncStatus('idle');
    }
  };

  const tabsContainerRef = useRef(null);

  useEffect(() => {
    if (activeTab === 'data') {
      refreshStats();
    }
  }, [activeTab]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (tabsContainerRef.current) {
        const activeEl = tabsContainerRef.current.querySelector('[data-active="true"]');
        if (activeEl) {
          setTimeout(() => {
            activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          }, 60);
        }
      }
      return () => {
        document.body.style.overflow = '';
      };
    }
  }, [isOpen, activeTab]);

  return (
    <div className="relative">
      <button
        type="button"
        data-settings-btn
        onClick={() => setIsOpen(!isOpen)}
        className="w-7 sm:w-8 h-7 sm:h-8 p-0 flex items-center justify-center rounded-lg sm:rounded-xl bg-white text-black border-2 border-black/80 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 hover:bg-zinc-50 transition-all cursor-pointer shrink-0"
        title={t('settings')}
      >
        <Settings size={15} className="transition-transform group-hover:rotate-45" />
      </button>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
          <motion.div
            className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="absolute inset-0" onClick={() => setIsOpen(false)} />
            <motion.div
              className="relative bg-white border-4 border-black rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-neo flex flex-col max-h-[90vh] pointer-events-auto"
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
            >
              {/* Modal Header */}
              <div className="p-4 border-b-4 border-black flex items-center justify-between bg-zinc-50 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="bg-black text-white p-2 rounded-xl">
                    <Settings size={20} />
                  </div>
                  <h3 className="font-black italic text-lg leading-none uppercase tracking-tighter">{t('settings')}</h3>
                </div>
                <button onClick={() => setIsOpen(false)} className="p-2 hover:bg-black/5 rounded-full transition-colors">
                  <X size={24} />
                </button>
              </div>

              {/* Tabs */}
              <div 
                ref={tabsContainerRef}
                className="flex items-stretch p-2 gap-1.5 bg-zinc-100 overflow-x-auto no-scrollbar border-b-4 border-black shrink-0 scroll-smooth touch-pan-x"
              >
                {[
                  { id: 'profile', icon: User, label: t('settings_profile') },
                  { id: 'line', icon: MessageCircle, label: t('settings_line') || 'LINE 管家' },
                  { id: 'goals', icon: Target, label: t('settings_goals') },
                  { id: 'fasting', icon: Clock, label: t('settings_fasting') || t('fasting_mode') },
                  { id: 'data', icon: Database, label: t('settings_backup_tab') || t('settings_data') },
                  { id: 'feedback', icon: MessageSquare, label: t('settings_feedback') || t('settings_contact') },
                  { id: 'appinfo', icon: Info, label: t('settings_about') }
                ].map(tab => {
                  const isActive = activeTab === tab.id;
                  const isLine = tab.id === 'line';
                  return (
                    <button 
                      key={tab.id} 
                      data-tab-id={tab.id}
                      data-active={isActive ? "true" : "false"}
                      onClick={() => setActiveTab(tab.id)} 
                      className={`flex flex-col items-center justify-center min-w-[62px] min-w-fit flex-1 shrink-0 py-2 px-2.5 sm:px-3 rounded-xl border-2 transition-all relative ${
                        isActive 
                          ? (isLine ? 'bg-[#06C755] text-white border-black shadow-neo-sm font-black' : 'bg-black text-white border-black shadow-neo-sm font-black') 
                          : 'bg-transparent text-zinc-500 border-transparent hover:text-black hover:bg-zinc-200/60'
                      }`}
                    >
                      <tab.icon size={18} className="shrink-0" />
                      <span className="text-[10px] font-black mt-1 uppercase tracking-tight whitespace-nowrap text-center leading-none">
                        {tab.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Content Area */}
              <div className="overflow-y-auto p-4 sm:p-6 flex-1 custom-scrollbar">
                {activeTab === 'profile' && (
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 ml-1">{t('your_name')}</label>
                      <div className="flex gap-2">
                        <input type="text" value={newName} onChange={e => setNewName(e.target.value)} className="flex-1 bg-white border-4 border-black p-3 rounded-2xl font-black italic shadow-neo-xs outline-none" />
                        <button onClick={() => onSetUserName(newName)} className="bg-black text-white px-6 rounded-2xl font-black italic active:scale-95">{t('save')}</button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 ml-1">{t('settings_language')}</label>
                      <div className="grid grid-cols-2 gap-3">
                        {[{ id: 'zh', name: '繁體中文' }, { id: 'en', name: 'English' }].map(lang => {
                          const isSelected = getLanguage() === lang.id;
                          return (
                            <button
                              key={lang.id}
                              type="button"
                              onClick={() => handleLanguageChange(lang.id)}
                              className={`p-3 rounded-2xl border-3 sm:border-4 font-black italic text-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                                isSelected 
                                  ? 'bg-black text-white border-black shadow-neo-sm' 
                                  : 'bg-white text-black border-black hover:bg-yellow-50 shadow-neo-xs'
                              }`}
                            >
                              <span>{lang.name}</span>
                              {isSelected && <span className="w-2 h-2 rounded-full bg-accent inline-block" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 💬 LINE 官方帳號版探索橫幅 (Neo-Brutalism 風格) */}
                    <div className="p-4 sm:p-5 border-4 border-black rounded-[2.2rem] bg-white shadow-neo relative overflow-hidden text-left animate-fade-in space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-2xl bg-[#06C755] border-2 border-black shadow-neo-xs flex items-center justify-center text-white shrink-0">
                            <MessageCircle size={22} />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="font-black italic text-sm text-black">
                                {isEn ? 'Did you know there’s a LINE Bot?!' : '原來還有 LINE 飲食管家？！'}
                              </h4>
                              <span className="text-[9px] font-black bg-[#FFE600] text-black px-2 py-0.5 rounded-full border border-black shadow-neo-xs -rotate-1">
                                {isEn ? 'Snap & Log' : '隨身拍照記餐'}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono font-bold text-zinc-500 mt-0.5 block">
                              LINE ID: <strong className="text-[#06C755]">@618iipof</strong>
                            </span>
                          </div>
                        </div>
                      </div>
                      
                      <div className="p-3 bg-yellow-50/80 border-2 border-black rounded-xl text-xs font-bold text-amber-950 flex items-start gap-2">
                        <span className="text-xl shrink-0 -mt-0.5">🐼</span>
                        <p className="leading-relaxed">
                          {isEn 
                            ? "Too busy to open the browser? Snap food photos or send a voice note on LINE! Gemini AI estimates calories and macros with 100% two-way real-time sync!"
                            : "出門聚餐懶得開網頁？在 LINE 拍張食物照或傳送語音，Gemini AI 就會幫你估算熱量，並與本網頁 100% 雙向即時同步！"}
                        </p>
                      </div>

                      <div className="flex gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setActiveTab('line')}
                          className="flex-1 bg-black text-white py-2.5 px-3 rounded-xl border-2 border-black font-black text-xs shadow-neo-xs hover:bg-zinc-800 active:scale-95 transition-all text-center flex items-center justify-center gap-1.5"
                        >
                          <span>{isEn ? '📖 View LINE Guide' : '📖 查看 LINE 用法專頁'}</span>
                          <ChevronRight size={14} />
                        </button>
                        <a
                          href="https://line.me/R/ti/p/@618iipof"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-[#06C755] text-white py-2.5 px-4 rounded-xl border-2 border-black font-black text-xs shadow-neo-xs hover:bg-[#05b34c] active:scale-95 transition-all text-center flex items-center justify-center gap-1 shrink-0"
                        >
                          <MessageCircle size={14} />
                          <span>{isEn ? 'Add Friend' : '加好友'}</span>
                        </a>
                      </div>
                    </div>

                    {/* 🎭 熊貓多重性格切換 */}
                    <div className="p-5 border-4 border-black rounded-[2.2rem] bg-white shadow-neo relative overflow-hidden text-left animate-fade-in">
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">🎭</span>
                          <div>
                            <h4 className="font-black italic text-sm text-black">
                              {isEn ? 'Coach Persona & Tone' : '熊貓教練語氣與性格切換'}
                            </h4>
                            <span className="text-[8px] font-black tracking-widest text-indigo-600 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full inline-block mt-0.5 uppercase">
                              COACH PERSONA
                            </span>
                          </div>
                        </div>

                        <p className="text-[10px] text-zinc-600 font-bold leading-relaxed">
                          {isEn ? 'Tap an avatar to switch the coach’s personality and tone in chat & analysis:' : '可直接點選下方頭像切換教練在聊天室與分析時的語氣與性格：'}
                        </p>

                        {/* Personas Grid */}
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'tsundere', emoji: '🐼😤', label: isEn ? 'Tsundere' : '傲嬌教練', desc: isEn ? 'Sharp-tongued & sarcastic, but deeply caring' : '口嫌體正直、毒舌但關心你' },
                            { id: 'gentle', emoji: '🐼🥰', label: isEn ? 'Healing Angel' : '治癒天使', desc: isEn ? 'Warm, gentle encouragement & positive vibes' : '溫柔鼓勵、滿滿正能量' },
                            { id: 'hardcore', emoji: '🐼🔥', label: isEn ? 'Drill Sergeant' : '魔鬼士官長', desc: isEn ? 'Hardcore, fiery Spartan gym discipline' : '熱血嚴格、斯巴達式紀律' }
                          ].map((persona) => {
                            const isActive = activePersona === persona.id;
                            return (
                              <button
                                key={persona.id}
                                type="button"
                                onClick={() => {
                                  safeSetStorage('panda_active_persona', persona.id);
                                  setActivePersona(persona.id);
                                  syncPersonaToCloud(persona.id);
                                  window.dispatchEvent(new CustomEvent('panda-persona-updated'));
                                  alert(isEn 
                                    ? `🎉 Successfully switched to [${persona.label}]! Go chat with Coach Panda now 🐼✨` 
                                    : `🎉 已成功切換為【${persona.label}】！快去跟教練對話看看吧 🐼✨`);
                                }}
                                className={`relative p-3 rounded-2xl border-2 border-black flex flex-col items-center justify-between text-center transition-all ${
                                  isActive
                                    ? 'bg-indigo-100 ring-2 ring-indigo-400 scale-105 shadow-neo-sm rotate-1 cursor-pointer'
                                    : 'bg-white hover:-translate-y-1 shadow-neo-xs cursor-pointer active:scale-95'
                                }`}
                              >
                                <span className="text-3xl mb-1">{persona.emoji}</span>
                                <span className="text-[9px] font-black text-black">{persona.label}</span>
                                <span className="text-[7px] font-bold text-zinc-400 leading-tight mt-1">{persona.desc}</span>

                                {/* Active Star Sparkle */}
                                {isActive && (
                                  <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-indigo-400 border border-black rounded-full flex items-center justify-center text-[7px] font-black shadow-neo-xs animate-bounce z-10">
                                    ✨
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    {/* LINE Integration Status */}
                    <div className="space-y-3 border-4 border-black p-4 rounded-[2rem] bg-accent/10 shadow-neo-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">💬</span>
                        <h4 className="font-black italic text-sm">{isEn ? 'LINE Bot Integration' : 'LINE 官方帳號串接'}</h4>
                      </div>
                      <p className="text-[10px] font-bold text-zinc-500 leading-tight">
                        {isEn 
                          ? 'Seamless LINE LIFF integration supported. Snap food photos or send text in LINE chat for instant two-way logging!' 
                          : '已支援 LINE LIFF 官方帳號無縫整合，在 LINE 聊天室中傳照片或打字即可即時雙向記錄！'}
                      </p>

                      <div className="space-y-2 mt-2 pt-2 border-t-2 border-dashed border-black/10">
                        {/* LINE Integration */}
                        <div className="flex flex-col gap-1.5 p-2 bg-white rounded-xl border-2 border-black">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-xs flex items-center gap-1.5">
                              💬 {isEn ? 'LINE Status' : 'LINE 連動狀態'}
                            </span>
                            {liffService.isInClient() ? (
                              <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[8px] font-black uppercase">
                                {isEn ? 'Inside LINE App 🟢' : 'LINE 內建開啟 🟢'}
                              </span>
                            ) : lineProfile ? (
                              <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[8px] font-black uppercase">
                                {isEn ? 'LINE Linked 🟢' : 'LINE 已連動 🟢'}
                              </span>
                            ) : (
                              <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[8px] font-black uppercase">
                                {isEn ? 'No-Login Mode 🟢 (PWA)' : '免登入即用 🟢 (PWA 模式)'}
                              </span>
                            )}
                          </div>
                          
                          {lineProfile ? (
                            <div className="flex items-center justify-between text-[10px] font-bold mt-1">
                              <div className="flex items-center gap-2">
                                {lineProfile.pictureUrl && (
                                  <img src={lineProfile.pictureUrl} className="w-5 h-5 rounded-full border border-black" alt="avatar" />
                                )}
                                <span>{isEn ? 'LINE Name: ' : 'LINE 暱稱: '}<span className="font-black">{lineProfile.displayName}</span></span>
                              </div>
                              {!liffService.isInClient() && (
                                <button
                                  type="button"
                                  onClick={() => liffService.logout()}
                                  className="px-2 py-1 rounded bg-rose-500 text-white font-black text-[9px] active:scale-95"
                                >
                                  {isEn ? 'Disconnect' : '解除連動'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 mt-1">
                              <p className="text-[9px] text-zinc-500 font-bold leading-relaxed">
                                {isEn
                                  ? '💡 Standalone PWA mode fully enables AI photo logging, history charts, and weight tracking without logging in! To sync with LINE, simply use the Gist Sync ID below.'
                                  : '💡 PWA 獨立模式下所有功能（AI 視覺辨識、歷史圖表、體重管理）皆已完整啟用，無需登入！若想在 LINE 聊天室同步飲食紀錄，請直接使用下方的 Gist 專屬綁定碼。'}
                              </p>
                              {!liffService.isInClient() && (
                                <button
                                  type="button"
                                  onClick={() => liffService.login()}
                                  className="w-full bg-zinc-100 text-zinc-700 font-bold py-1.5 rounded-xl border border-black/20 text-[10px] hover:bg-zinc-200 active:scale-95 transition-all text-center"
                                >
                                  {isEn ? '🔗 Authorize LINE Avatar & Name (Optional)' : '🔗 透過 LINE 網頁授權頭像與名稱（選填）'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* ☁️ 雲端 Gist 專屬同步 ID 卡片 */}
                        <div className="flex flex-col gap-2 p-3 bg-amber-50 rounded-xl border-2 border-black">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-xs flex items-center gap-1.5 text-amber-950">
                              ☁️ {isEn ? 'Cloud Gist Sync ID' : '雲端 Gist 同步 ID'}
                            </span>
                            {currentGistId ? (
                              <span className="bg-amber-200 text-amber-900 border border-black/20 px-2 py-0.5 rounded-full text-[8px] font-black">
                                {isEn ? 'Dedicated ID Ready 🟢' : '專屬 ID 已就緒 🟢'}
                              </span>
                            ) : (
                              <span className="bg-zinc-200 text-zinc-600 px-2 py-0.5 rounded-full text-[8px] font-black">
                                {isEn ? 'Not Created Yet ⚪' : '尚未建立 ⚪'}
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] text-amber-900 font-bold leading-relaxed">
                            {isEn ? (
                              <>Send &quot;<span className="text-black font-black">Bind {currentGistId ? currentGistId.slice(0, 8) + '...' : 'YOUR_ID'}</span>&quot; in our LINE Official Bot (@618iipof) to enable 2-way sync across devices!<br /><span className="text-[8px] opacity-80 mt-0.5 inline-block">💡 Once linked, your username syncs with your LINE nickname.</span></>
                            ) : (
                              <>在 LINE 官方帳號（@618iipof）聊天室傳送「<span className="text-black font-black">綁定 {currentGistId ? currentGistId.slice(0, 8) + '...' : '您的ID'}</span>」，即可在 LINE 隨時雙向同步您的飲食紀錄與目標！<br /><span className="text-[8px] opacity-80 mt-0.5 inline-block">💡 連動後使用者名稱將自動與您的 LINE 暱稱保持一致；若未連動 LINE 則沿用您最早自訂的設定名稱。</span></>
                            )}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 bg-white border-2 border-black p-2 rounded-lg font-mono text-[10px] font-black text-zinc-800 break-all select-all">
                              {currentGistId || (isEn ? 'Not created yet (Backup via Data tab)' : '尚未產生 (點擊資料管理進行備份)')}
                            </div>
                            {currentGistId && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(currentGistId);
                                  setCopiedGist(true);
                                  setTimeout(() => setCopiedGist(false), 2000);
                                }}
                                className="bg-black text-white px-2.5 py-2 rounded-lg font-black text-[10px] active:scale-95 transition-transform flex items-center gap-1 shrink-0"
                              >
                                {copiedGist ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                                <span>{copiedGist ? (isEn ? 'Copied' : '已複製') : (isEn ? 'Copy' : '複製')}</span>
                              </button>
                            )}
                          </div>
                          {currentGistId && (
                            <a
                              href={`https://line.me/R/oaMessage/@618iipof/?%E7%B6%81%E5%AE%9A%20${currentGistId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full bg-[#06C755] text-white py-1.5 rounded-lg border-2 border-black font-black text-[10px] flex items-center justify-center gap-1 hover:bg-[#05b34c] active:scale-95 transition-all text-center"
                            >
                              <MessageSquare size={12} />
                              {isEn ? '💬 1-Tap Send "Bind" in LINE' : '💬 在 LINE 一鍵送出「綁定」指令'}
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 飲控里程碑貼紙 */}
                    <div className="space-y-3 border-4 border-black p-4 rounded-[2rem] bg-zinc-50 shadow-neo-sm">
                      <div className="flex items-center justify-between">
                        <h4 className="font-black italic text-sm">{isEn ? '🏆 Milestone & Title Badges' : '🏆 飲控里程碑與頭銜貼紙'}</h4>
                        <span className="bg-orange-50 text-orange-600 px-2.5 py-0.5 rounded-full border border-orange-200 text-[10px] font-black italic">
                          {isEn ? `${currentStreak}-Day Streak 🔥` : `連續記錄 ${currentStreak} 天 🔥`}
                        </span>
                      </div>
                      <p className="text-[10px] font-bold text-zinc-400 leading-tight">
                        {isEn
                          ? 'Hit streak milestones to unlock badges displayed next to your Panda Coach name tag!'
                          : '達標即可解鎖專屬頭銜貼紙，佩戴於熊貓教練名牌旁，快去打卡吧！'}
                      </p>
                      <div className="space-y-2.5 mt-2">
                        {[
                          ...(isFounder ? [{ days: 0, title: isEn ? "🎖️ Founder Supporter" : "🎖️ 創始支持者", desc: isEn ? "Daily Diet Founder Supporter VIP" : "Daily Diet 創始支持會員尊榮特權", isFounderExclusive: true }] : []),
                          { days: 3, title: isEn ? "Diet Novice 🥗" : "自律小萌新 🥗", desc: isEn ? "3-day streak" : "連續打卡 3 天" },
                          { days: 7, title: isEn ? "Calorie Slayer ⚔️" : "爆卡剋星 ⚔️", desc: isEn ? "7-day streak" : "連續打卡 7 天" },
                          { days: 30, title: isEn ? "Diet Master 👑" : "飲控得道仙人 👑", desc: isEn ? "30-day streak" : "連續打卡 30 天" }
                        ].map(item => {
                          const isUnlocked = item.isFounderExclusive ? true : currentStreak >= item.days;
                          const isWorn = activeTitle === item.title;
                          return (
                            <div 
                              key={item.title} 
                              className={`flex items-center justify-between p-3 border-2 border-black rounded-2xl transition-all ${
                                isWorn 
                                  ? 'bg-accent/20 border-2 border-black shadow-neo-xs' 
                                  : item.isFounderExclusive
                                    ? 'bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-400'
                                    : isUnlocked ? 'bg-white' : 'bg-zinc-100/50 opacity-60'
                              }`}
                            >
                              <div className="flex flex-col text-left">
                                <span className={`font-black text-xs ${isUnlocked ? 'text-black' : 'text-zinc-400'}`}>
                                  {item.title}
                                </span>
                                <span className="text-[9px] font-bold text-zinc-400 mt-0.5">
                                  {item.isFounderExclusive 
                                    ? (isEn ? '🌟 Founder VIP Badge' : '🌟 創始會員尊榮佩戴')
                                    : `${item.desc} ${isUnlocked ? (isEn ? '🔓 Unlocked' : '🔓 已解鎖') : (isEn ? `🔒 ${item.days - currentStreak} days left` : `🔒 差 ${item.days - currentStreak} 天`)}`}
                                </span>
                              </div>
                              {isUnlocked ? (
                                <button
                                  type="button"
                                  onClick={() => handleSelectTitle(item.title)}
                                  className={`px-3 py-1.5 rounded-xl border-2 border-black font-black text-[9px] italic transition-all active:scale-95 shadow-neo-sm-flat ${
                                    isWorn 
                                      ? 'bg-black text-accent shadow-none border-black' 
                                      : 'bg-white text-black hover:bg-zinc-50'
                                  }`}
                                >
                                  {isWorn ? (isEn ? 'Unequip' : '卸下頭銜') : (isEn ? 'Equip' : '佩戴頭銜')}
                                </button>
                              ) : (
                                <span className="text-[9px] font-black text-zinc-400 italic">{isEn ? 'Locked' : '未解鎖'}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <button onClick={() => { onToggleLayoutEdit(); setIsOpen(false); }} className={`w-full flex items-center gap-4 p-4 border-4 border-black rounded-2xl shadow-neo-sm transition-all ${isEditingLayout ? 'bg-black text-white' : 'bg-white'}`}>
                      <LayoutGrid size={20} />
                      <span className="font-black italic text-sm">{t('edit_layout')}</span>
                    </button>
                    <button
                      onClick={() => {
                        safeSetStorage('panda_position', JSON.stringify({ x: 0, y: 0 }));
                        window.dispatchEvent(new CustomEvent('reset-panda-position'));
                        setIsOpen(false);
                      }}
                      className="w-full flex items-center gap-4 p-4 border-4 border-black rounded-2xl shadow-neo-sm transition-all bg-white hover:bg-rose-50 active:scale-95"
                    >
                      <RotateCcw size={20} className="text-rose-500" />
                      <span className="font-black italic text-sm">{t('reset_panda')}</span>
                    </button>
                  </div>
                )}

                {activeTab === 'line' && (
                  <div className="space-y-6 animate-fade-in text-left">
                    {/* 💚 LINE 官方帳號 Hero 旗艦卡片 (極致新野獸派 · 統一又吸睛) */}
                    <div className="border-4 border-black rounded-[2.2rem] bg-white shadow-neo relative overflow-hidden text-left animate-fade-in">
                      {/* 頂部主視覺綠色品牌 Banner */}
                      <div className="bg-[#06C755] border-b-4 border-black p-5 sm:p-6 text-white relative overflow-hidden">
                        {/* 背景幾何與裝飾浮水印 */}
                        <div className="absolute -right-6 -bottom-6 text-black/10 select-none pointer-events-none font-black text-8xl italic">
                          LINE
                        </div>

                        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black text-[#FFE600] text-[11px] font-black border-2 border-black shadow-neo-xs uppercase tracking-wider">
                                <MessageCircle size={13} className="text-[#06C755]" />
                                <span>{getLanguage() === 'en' ? 'Official LINE Bot' : 'LINE 官方帳號'}</span>
                              </span>
                              <span className="inline-block bg-[#FFE600] text-black text-[10px] font-black px-2.5 py-0.5 rounded-full border border-black shadow-neo-xs -rotate-2">
                                ⚡ 隨手拍 · 語音講 · 秒速記
                              </span>
                            </div>

                            <h3 className="font-black italic text-xl sm:text-2xl text-white tracking-tight drop-shadow-[2px_2px_0px_rgba(0,0,0,1)]">
                              {getLanguage() === 'en' ? 'Panda Diet Butler' : 'LINE 飲食管家 · 隨身拍照助手'}
                            </h3>

                            <div className="inline-flex items-center gap-2 bg-white text-black px-3 py-1 rounded-xl border-2 border-black shadow-neo-xs text-xs font-mono font-black">
                              <span className="text-zinc-500">LINE ID:</span>
                              <span className="text-[#06C755]">@618iipof</span>
                              <button
                                type="button"
                                onClick={() => handleCopyCmd('@618iipof')}
                                className="ml-1 text-zinc-400 hover:text-black active:scale-90 transition-transform"
                                title="複製 LINE ID"
                              >
                                {copiedCmd === '@618iipof' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                              </button>
                            </div>
                          </div>

                          {/* 桌面端立體拍立得 QR Code */}
                          <div className="hidden sm:flex flex-col items-center bg-white p-2.5 rounded-2xl border-3 border-black shadow-neo-sm shrink-0 rotate-1 hover:rotate-0 transition-transform">
                            <img 
                              src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=https%3A%2F%2Fline.me%2FR%2Fti%2Fp%2F%40618iipof&color=000000&bgcolor=ffffff" 
                              alt="LINE QR Code" 
                              className="w-20 h-20 rounded-lg border border-black/10"
                            />
                            <span className="text-[9px] font-black text-black mt-1.5 flex items-center gap-1">
                              <span>📱</span> {isEn ? 'Scan QR to Add' : '掃碼一秒加好友'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 卡片主體內容 */}
                      <div className="p-4 sm:p-5 space-y-4 bg-zinc-50/60">
                        {/* 🐼 熊貓對話框 */}
                        <div className="flex items-start gap-3 p-3.5 bg-yellow-50 border-2 border-black rounded-2xl shadow-neo-xs">
                          <span className="text-3xl shrink-0 -mt-1">🐼</span>
                          <div className="space-y-0.5 text-left">
                            <div className="font-black text-xs text-amber-950 flex items-center gap-1.5">
                              <span>{isEn ? 'Panda Coach on LINE:' : '熊貓教練隨身盯盤：'}</span>
                              <span className="bg-amber-200 text-amber-900 text-[9px] px-1.5 py-0.2 rounded border border-amber-400 font-bold">
                                {isEn ? 'No Browser Needed' : '免開瀏覽器'}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-amber-900/90 leading-relaxed">
                              {isEn
                                ? 'Too busy to open a web browser? In LINE, simply snap food photos or send voice messages to log meals. Gemini AI calculates calories & macros with 100% two-way web sync!'
                                : '出門吃飯懶得開網頁？在 LINE 聊天室隨手拍張食物照或傳送語音，Gemini AI 就會幫你估算熱量、蛋白質與水分，並與本網頁 100% 雙向即時同步！'}
                            </p>
                          </div>
                        </div>

                        {/* 3 顆醒目特色標籤 */}
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="p-2.5 bg-white border-2 border-black rounded-xl shadow-neo-xs space-y-0.5">
                            <span className="text-lg">📸</span>
                            <div className="font-black text-[11px] text-black">{isEn ? '5-Sec Photo AI' : '照片 5 秒辨識'}</div>
                            <div className="text-[9px] font-bold text-zinc-400">{isEn ? 'Snap food on the go' : '外食餐盤隨手拍'}</div>
                          </div>
                          <div className="p-2.5 bg-white border-2 border-black rounded-xl shadow-neo-xs space-y-0.5">
                            <span className="text-lg">🎙️</span>
                            <div className="font-black text-[11px] text-black">{isEn ? 'Hands-Free Voice' : '語音免打字'}</div>
                            <div className="text-[9px] font-bold text-zinc-400">{isEn ? 'Hold to speak & log' : '長按說話即記錄'}</div>
                          </div>
                          <div className="p-2.5 bg-white border-2 border-black rounded-xl shadow-neo-xs space-y-0.5">
                            <span className="text-lg">🔄</span>
                            <div className="font-black text-[11px] text-black">{isEn ? 'Two-Way Sync' : '雙向實時同步'}</div>
                            <div className="text-[9px] font-bold text-zinc-400">{isEn ? 'Cross-device cloud DB' : '跨裝置雲端資料庫'}</div>
                          </div>
                        </div>

                        {/* 雙按鈕動作區 */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          <a
                            href="https://line.me/R/ti/p/@618iipof"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-[#06C755] text-white py-3.5 px-3 rounded-2xl border-3 border-black font-black text-xs flex items-center justify-center gap-2 hover:bg-[#05b34c] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all shadow-neo-sm text-center"
                          >
                            <MessageCircle size={17} />
                            <span>{getLanguage() === 'en' ? '💚 Add LINE Bot (Free)' : '💚 加 LINE 好友 (免費)'}</span>
                          </a>

                          {currentGistId ? (
                            <a
                              href={`https://line.me/R/oaMessage/@618iipof/?%E7%B6%81%E5%AE%9A%20${currentGistId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-black text-yellow-300 py-3.5 px-3 rounded-2xl border-3 border-black font-black text-xs flex items-center justify-center gap-2 hover:bg-zinc-900 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all shadow-neo-sm text-center"
                            >
                              <Zap size={15} className="text-yellow-400" />
                              <span>{getLanguage() === 'en' ? '💬 Send Sync in LINE' : '💬 在 LINE 發送「綁定」'}</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActiveTab('data')}
                              className="bg-amber-200 text-amber-950 py-3.5 px-4 rounded-2xl border-3 border-black font-black text-xs flex items-center justify-center gap-2 hover:bg-amber-300 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all shadow-neo-sm text-center"
                            >
                              <Database size={15} />
                              <span>{getLanguage() === 'en' ? 'Generate Sync ID in Data Tab' : '前往「資料管理」生成同步 ID'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 🚀 3 步驟極速連動教學 */}
                    <div className="space-y-3 border-4 border-black p-4 sm:p-5 rounded-[2rem] bg-white shadow-neo-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">⚡</span>
                        <h4 className="font-black italic text-sm text-black">
                          {getLanguage() === 'en' ? '3 Simple Steps to Start with LINE' : '超簡單 3 步驟！開始使用 LINE 記餐'}
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 pt-1">
                        <div className="p-3 bg-zinc-50 border-2 border-black rounded-xl space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-black text-white text-[10px] font-black flex items-center justify-center">1</span>
                            <span className="font-black text-xs text-black">
                              {getLanguage() === 'en' ? 'Add Bot as Friend' : '加為 LINE 好友'}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-zinc-600 pl-7 leading-relaxed">
                            {getLanguage() === 'en'
                              ? 'Click "Add LINE Bot" above or search LINE ID @618iipof to add our official coach.'
                              : '點擊上方「一鍵加好友」或在 LINE 搜尋官方 ID `@618iipof` 加入。'}
                          </p>
                        </div>

                        <div className="p-3 bg-amber-50 border-2 border-black rounded-xl space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-black text-white text-[10px] font-black flex items-center justify-center">2</span>
                              <span className="font-black text-xs text-amber-950">
                                {getLanguage() === 'en' ? 'Send Sync Binding ID' : '傳送綁定碼（讓網頁與 LINE 雙向互通）'}
                              </span>
                            </div>
                            {currentGistId && (
                              <button
                                type="button"
                                onClick={() => handleCopyCmd(`綁定 ${currentGistId}`)}
                                className="px-2 py-1 bg-white border border-black rounded-lg text-[10px] font-black text-black hover:bg-zinc-100 flex items-center gap-1 active:scale-95"
                              >
                                {copiedCmd === `綁定 ${currentGistId}` ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                                <span>{copiedCmd === `綁定 ${currentGistId}` ? (getLanguage() === 'en' ? 'Copied' : '已複製指令') : (getLanguage() === 'en' ? 'Copy Command' : '複製指令')}</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] font-bold text-amber-900 pl-7 leading-relaxed">
                            在聊天室傳送「<code className="bg-white px-1.5 py-0.5 rounded border border-amber-300 font-mono text-black font-black">綁定 {currentGistId ? currentGistId.slice(0, 10) + '...' : '您的同步碼'}</code>」即完成綁定！在 LINE 記錄的每一餐都會秒速同步到此網頁。
                          </p>
                        </div>

                        <div className="p-3 bg-emerald-50 border-2 border-black rounded-xl space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center">3</span>
                            <span className="font-black text-xs text-emerald-950">
                              {getLanguage() === 'en' ? 'Start Snapping or Texting Meals!' : '隨時拍照、語音或打字記餐！'}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-emerald-900 pl-7 leading-relaxed">
                            {getLanguage() === 'en'
                              ? 'Take a photo of your meal and send it in chat. Gemini AI analyzes calories and macros within 5 seconds!'
                              : '開動前拍一張照片丟進聊天室，熊貓教練 5 秒內幫你拆解熱量與營養素，還會貼心提醒你今天還能吃多少！'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 🚀 熊貓教練 4 大進階隱藏神技 */}
                    <div className="space-y-3.5 border-4 border-black p-4 sm:p-5 rounded-[2rem] bg-zinc-50 shadow-neo-sm">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">✨</span>
                          <h4 className="font-black italic text-sm text-black">
                            {getLanguage() === 'en' ? 'Panda Coach 4 Hidden Superpowers' : '熊貓教練 4 大隱藏神技'}
                          </h4>
                        </div>
                        <span className="text-[10px] font-black bg-yellow-300 text-black px-2.5 py-0.5 rounded-full border border-black shadow-neo-xs shrink-0">
                          {getLanguage() === 'en' ? 'Pro Tips' : '選單外超能力'}
                        </span>
                      </div>

                      <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                        {getLanguage() === 'en'
                          ? 'LINE Rich Menu has all basic buttons. But these conversational AI superpowers take your experience to the next level!'
                          : 'LINE 圖文選單已有日常打卡按鈕，但這些「非選單」的對話式 AI 隱藏功能，才是真正讓記餐快 10 倍的神器！'}
                      </p>

                      <div className="space-y-3">
                        {/* 神技 1: 對話式自然語言改單 */}
                        <div className="p-3.5 rounded-2xl bg-white border-2 border-black shadow-neo-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-base">💬</span>
                              <span className="font-black text-xs text-black">
                                {getLanguage() === 'en' ? 'Natural Language Tweaks' : '說人話直接微調改單'}
                              </span>
                            </div>
                            <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-300">
                              {isEn ? 'No Need to Delete' : '免刪除重打'}
                            </span>
                          </div>
                          <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200 space-y-1.5 text-xs">
                            <div className="text-zinc-600 font-bold flex items-center gap-1.5 flex-wrap">
                              <span>{isEn ? '🗣️ You say: ' : '🗣️ 您說：'}</span>
                              <span className="bg-white px-2 py-0.5 rounded border border-zinc-300 text-black font-black">{isEn ? '“Ate only half”' : '「這份只吃一半」'}</span>
                              <span className="bg-white px-2 py-0.5 rounded border border-zinc-300 text-black font-black">{isEn ? '“Swapped rice for yam”' : '「飯換成地瓜」'}</span>
                            </div>
                            <div className="text-emerald-700 font-bold text-[11px]">
                              {isEn ? '🐼 Panda: Maintains context and recalculates calories & protein proportionally!' : '🐼 熊貓：即時延續上下文記憶，等比例重算卡路里與蛋白質！'}
                            </div>
                          </div>
                          <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                            {isEn
                              ? 'Leftovers or dish swaps? No need to delete. Just message naturally like chatting with a friend.'
                              : '外食吃不完或臨時替換菜色，不用刪掉紀錄，像跟朋友傳訊息一樣講一句就修正完成。'}
                          </p>
                        </div>

                        {/* 神技 2: 3 種教練性格自由切換 */}
                        <div className="p-3.5 rounded-2xl bg-white border-2 border-black shadow-neo-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-base">🎭</span>
                              <span className="font-black text-xs text-black">
                                {isEn ? 'Switch Coach Persona' : '3 種教練性格自由切換'}
                              </span>
                            </div>
                            <span className="text-[10px] font-black bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full border border-purple-300">
                              {isEn ? 'Type "Switch Persona"' : '輸入「切換性格」'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-center text-xs font-black">
                            <div className="bg-red-50 text-red-800 py-1.5 px-1 rounded-xl border border-red-200">
                              {isEn ? '🐼 Tsundere' : '🐼 傲嬌毒舌'}
                            </div>
                            <div className="bg-pink-50 text-pink-800 py-1.5 px-1 rounded-xl border border-pink-200">
                              {isEn ? '🐼 Gentle Angel' : '🐼 治癒天使'}
                            </div>
                            <div className="bg-amber-50 text-amber-800 py-1.5 px-1 rounded-xl border border-amber-200">
                              {isEn ? '🐼 Drill Sergeant' : '🐼 魔鬼士官'}
                            </div>
                          </div>
                          <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                            {isEn
                              ? 'Type "Switch Persona" in LINE anytime! Choose between sharp roasts, warm encouragement, or hardcore discipline.'
                              : '在聊天室傳送「切換性格」隨時召喚專屬性格！想被毒舌吐槽還是被溫柔鼓勵，自由選擇。'}
                          </p>
                        </div>

                        {/* 神技 3: 外食量身推薦顧問 */}
                        <div className="p-3.5 rounded-2xl bg-white border-2 border-black shadow-neo-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-base">🥗</span>
                              <span className="font-black text-xs text-black">
                                {isEn ? 'AI Meal Advisor' : '隨身外食挑選顧問'}
                              </span>
                            </div>
                            <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-300">
                              {isEn ? 'Ask Directly' : '直接提問'}
                            </span>
                          </div>
                          <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200 space-y-1.5 text-xs">
                            <div className="text-zinc-600 font-bold flex items-center gap-1.5 flex-wrap">
                              <span>{isEn ? '🗣️ You ask: ' : '🗣️ 您問：'}</span>
                              <span className="bg-white px-2 py-0.5 rounded border border-zinc-300 text-black font-black">{isEn ? '“Need 25g more protein, what to buy at the store?”' : '「蛋白質還差 25g，超商買啥？」'}</span>
                            </div>
                            <div className="text-amber-800 font-bold text-[11px]">
                              {isEn ? '🐼 Panda: Checks remaining allowance and suggests precise items to hit your goals!' : '🐼 熊貓：調閱今日已攝取額度，精準推薦熱量與蛋白質達標組合！'}
                            </div>
                          </div>
                          <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                            {isEn
                              ? 'Not sure what to eat next? Ask Panda Coach to get recommendations based on your remaining daily budget.'
                              : '不知道下一餐吃什麼？直接問熊貓，它會調出你的今日剩餘預算給出具體採買建議。'}
                          </p>
                        </div>

                        {/* 神技 4: 卡片一鍵份量縮放 */}
                        <div className="p-3.5 rounded-2xl bg-white border-2 border-black shadow-neo-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-base">🔢</span>
                              <span className="font-black text-xs text-black">
                                {isEn ? 'Portion Multiplier' : 'Flex 卡片一秒縮放份量'}
                              </span>
                            </div>
                            <span className="text-[10px] font-black bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-300">
                              {isEn ? '1-Tap Change' : '點按鈕即改'}
                            </span>
                          </div>
                          <div className="flex items-center justify-center gap-2.5 py-1 text-xs font-mono font-black">
                            <span className="px-3 py-1 bg-zinc-100 rounded-xl border border-black shadow-neo-xs">0.5x</span>
                            <span className="px-3 py-1 bg-yellow-300 text-black rounded-xl border border-black shadow-neo-xs">{isEn ? '1.0x (Default)' : '1.0x (預設)'}</span>
                            <span className="px-3 py-1 bg-zinc-100 rounded-xl border border-black shadow-neo-xs">1.5x</span>
                            <span className="px-3 py-1 bg-zinc-100 rounded-xl border border-black shadow-neo-xs">2.0x</span>
                          </div>
                          <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                            {isEn
                              ? 'Every meal card has portion multiplier buttons. Tap once to scale all nutrients immediately.'
                              : '每筆餐點分析卡片底部都有倍數按鈕，聚餐分食或大胃王加量，點一下立即更新所有數據。'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 🔄「手機 LINE ✕ 電腦 Web」雙效極致工作流 */}
                    <div className="space-y-3.5 border-4 border-black p-4 sm:p-5 rounded-[2rem] bg-white shadow-neo-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">🔄</span>
                        <h4 className="font-black italic text-sm text-black">
                          {isEn ? 'LINE + Web: The Ultimate Workflow' : '「手機 LINE ✕ 電腦 Web」雙效工作流'}
                        </h4>
                      </div>

                      <p className="text-[11px] font-bold text-zinc-500 leading-relaxed">
                        {isEn
                          ? 'Sync once, use everywhere! How to combine LINE and Web for the best diet tracking experience:'
                          : '綁定一次即可雙向同步！推薦這樣搭配使用，打造最輕鬆零負擔的飲食自律習慣：'}
                      </p>

                      <div className="space-y-3">
                        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-950/30 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base">📱</span>
                            <strong className="font-black text-xs text-emerald-950">
                              {isEn ? 'Mobile LINE: Fast Ingest' : '出門在外用 LINE（秒速輸入神器）'}
                            </strong>
                          </div>
                          <ul className="text-[11px] font-bold text-emerald-900/90 space-y-1.5 pl-1">
                            <li className="flex items-start gap-2">
                              <span>📸</span>
                              <span>{isEn ? <><strong>Snap before eating</strong>: 5s calorie breakdown without meal delays.</> : <><strong>外食開動前隨手拍</strong>：5 秒完成熱量拆解，不耽誤用餐。</>}</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <span>🎙️</span>
                              <span>{isEn ? <><strong>Voice input on the go</strong>: Hold to speak, effortless hands-free logging.</> : <><strong>通勤手忙用語音</strong>：長按說一句，免打字輕鬆登記。</>}</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <span>⚡</span>
                              <span>{isEn ? <><strong>1-Tap Rich Menu</strong>: Water +500, weight, and favorite meals in one tap.</> : <><strong>圖文選單單手打卡</strong>：喝水 500、體重、常用餐點一鍵完成。</>}</span>
                            </li>
                          </ul>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-amber-50/70 border-2 border-amber-950/30 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base">💻</span>
                            <strong className="font-black text-xs text-amber-950">
                              {isEn ? 'Desktop Web: Deep Insights' : '晚上覆盤用 Web（深度分析中心）'}
                            </strong>
                          </div>
                          <ul className="text-[11px] font-bold text-amber-900/90 space-y-1.5 pl-1">
                            <li className="flex items-start gap-2">
                              <span>📊</span>
                              <span>{isEn ? <><strong>Full-screen charts</strong>: View weekly calorie deficit trends and macros.</> : <><strong>大螢幕全方位圖表</strong>：查看全週熱量赤字走勢與三大營養素。</>}</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <span>🎯</span>
                              <span>{isEn ? <><strong>AI Smart Goals</strong>: Dynamic BMR/TDEE adjustments based on body changes.</> : <><strong>AI 自動目標推算</strong>：依據體態變化動態調整 BMR/TDEE。</>}</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <span>📂</span>
                              <span>{isEn ? <><strong>Private backup & export</strong>: Zero ads, zero backdoors, full data ownership.</> : <><strong>資料私有備份匯出</strong>：無廣告、無後門，資料永久完整掌控。</>}</span>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>

                    {/* 💡 常見疑問 FAQ */}
                    <div className="p-4 sm:p-5 border-4 border-black rounded-[2rem] bg-white shadow-neo-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">💡</span>
                        <h4 className="font-black italic text-sm text-black">
                          {getLanguage() === 'en' ? 'Frequently Asked Questions' : '常見問題解答'}
                        </h4>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div className="p-3 bg-zinc-50 border-2 border-black/20 rounded-xl space-y-1">
                          <strong className="text-black font-black block">
                            {isEn ? 'Q: Do meals logged in LINE sync with this web app?' : 'Q: 在 LINE 記餐，這個網頁會同步更新嗎？'}
                          </strong>
                          <p className="text-zinc-600 font-bold leading-relaxed">
                            {isEn 
                              ? 'Yes! Once you bind your Gist ID, the web app and LINE official bot share the same cloud database. Food photos and meals logged in LINE appear immediately on this web app.'
                              : '會的！只要輸入過一次「綁定」，網頁與 LINE 官方帳號就共用同一個雲端資料庫。在 LINE 拍的照片與記錄，回到這個網頁就會立刻看到。'}
                          </p>
                        </div>

                        <div className="p-3 bg-zinc-50 border-2 border-black/20 rounded-xl space-y-1">
                          <strong className="text-black font-black block">
                            {isEn ? 'Q: Is the LINE Official Account free?' : 'Q: LINE 官方帳號需要收費嗎？'}
                          </strong>
                          <p className="text-zinc-600 font-bold leading-relaxed">
                            {isEn 
                              ? '100% free with zero ads! All Gemini AI vision, text, and voice computation costs are absorbed by the developer. Please feel free to use it anytime.'
                              : '完全免費，也沒有任何廣告干擾！Gemini AI 的圖像與語音運算成本全由開發者隨喜吸收，請放心盡情使用。'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'goals' && (
                  <div className="space-y-6">
                    {/* 🪄 AI 智能推薦目標 Banner */}
                    <div className="bg-[#FEF9C3] border-4 border-black p-4 rounded-2xl shadow-neo-sm text-left">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xl">🪄</span>
                            <h4 className="font-black italic text-sm text-black">{t('smart_goal')}</h4>
                          </div>
                          <p className="text-[11px] font-bold text-amber-950 leading-relaxed">
                            {t('formula_tdee')}
                          </p>
                        </div>
                        <button 
                          type="button"
                          onClick={() => setShowCalculator(!showCalculator)} 
                          className={`px-3 py-2 rounded-xl shadow-neo-xs border-2 border-black font-black text-xs shrink-0 transition-all flex items-center gap-1.5 ${
                            showCalculator ? 'bg-black text-white' : 'bg-accent text-black hover:bg-yellow-300 active:scale-95'
                          }`}
                        >
                          <Calculator size={16} />
                          <span>{showCalculator ? (isEn ? 'Hide Calculator' : '收合計算器') : (isEn ? 'BMR Calculator' : 'BMR 計算器')}</span>
                        </button>
                      </div>
                    </div>

                    {/* ✅ 套用 AI 推薦結果回饋卡片 */}
                    {calcResult && (
                      <div className="bg-[#DCFCE7] border-4 border-black p-4 rounded-2xl shadow-neo-sm space-y-2 text-left animate-fade-in">
                        <div className="flex items-center justify-between flex-wrap gap-1">
                          <span className="font-black text-xs text-green-900 flex items-center gap-1">
                            <span>✅</span> {isEn ? 'Personalized recommendation calculated & applied!' : '已自動計算並套用個人化推薦！'}
                          </span>
                          <span className="text-[10px] bg-white border-2 border-black font-black px-2 py-0.5 rounded-full shadow-neo-xs text-black">
                            {calcResult.goalName}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-green-800">
                          {isEn ? `Calculated based on ${calcResult.height} cm / ${calcResult.weight} kg:` : `依身高 ${calcResult.height} cm / 體重 ${calcResult.weight} kg 計算：`}
                          <span className="block mt-0.5 font-mono font-black text-xs text-green-900">
                            ⚡ BMR: {calcResult.bmr} kcal ｜ TDEE: {calcResult.tdee} kcal
                          </span>
                        </div>
                        <div className="text-[11px] font-black text-black pt-1.5 border-t-2 border-green-300 flex items-center justify-between flex-wrap gap-2">
                          <span>🎯 {isEn ? 'Suggested Calories: ' : '建議熱量：'}<strong>{calcResult.calories}</strong> kcal</span>
                          <span>🥚 {isEn ? 'Protein: ' : '蛋白質：'}<strong>{calcResult.protein}</strong> g</span>
                          <span>💧 {isEn ? 'Water: ' : '水分：'}<strong>{calcResult.water}</strong> ml</span>
                        </div>
                      </div>
                    )}

                    {showCalculator && (
                      <div className="p-4 border-4 border-black rounded-[2rem] bg-white space-y-4 shadow-neo-sm text-left">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('height')} (cm)</label>
                            <input
                              type="number"
                              placeholder="170"
                              value={calc.height}
                              onChange={e => setCalc({ ...calc, height: e.target.value })}
                              className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 text-left outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('weight')} (kg)</label>
                            <input
                              type="number"
                              placeholder="70"
                              value={calc.weight}
                              onChange={e => setCalc({ ...calc, weight: e.target.value })}
                              className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 text-left outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('age')}</label>
                            <input
                              type="number"
                              placeholder="25"
                              value={calc.age}
                              onChange={e => setCalc({ ...calc, age: e.target.value })}
                              className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 text-left outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('gender')}</label>
                            <select
                              value={calc.gender}
                              onChange={e => setCalc({ ...calc, gender: e.target.value })}
                              className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 outline-none text-sm appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%209l3%203%203-3%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem] bg-[right_0.5rem_center] bg-no-repeat pr-8"
                            >
                              <option value="male">{t('male')}</option>
                              <option value="female">{t('female')}</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('activity_level')}</label>
                          <select
                            value={calc.activity}
                            onChange={e => setCalc({ ...calc, activity: Number(e.target.value) })}
                            className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 outline-none text-sm appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%209l3%203%203-3%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem] bg-[right_0.5rem_center] bg-no-repeat pr-8"
                          >
                            <option value={1.2}>{t('activity_sedentary')}</option>
                            <option value={1.375}>{t('activity_light')}</option>
                            <option value={1.55}>{t('activity_moderate')}</option>
                            <option value={1.725}>{t('activity_active')}</option>
                            <option value={1.9}>{t('activity_athlete')}</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('fitness_goal')}</label>
                          <select
                            value={calc.goal}
                            onChange={e => setCalc({ ...calc, goal: e.target.value })}
                            className="w-full border-2 border-black p-2.5 rounded-xl font-bold bg-zinc-50 outline-none text-sm appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%209l3%203%203-3%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem] bg-[right_0.5rem_center] bg-no-repeat pr-8"
                          >
                            <option value="maintain">{t('goal_maintain')}</option>
                            <option value="lose">{t('goal_lose')}</option>
                            <option value="recomp">{t('goal_recomp')}</option>
                            <option value="gain">{t('goal_gain')}</option>
                          </select>
                        </div>

                        {liveBmrPreview ? (
                          <div className="bg-[#FEF9C3] border-2 border-black rounded-2xl p-3.5 space-y-2 shadow-neo-xs">
                            <div className="flex items-center justify-between flex-wrap gap-1">
                              <span className="text-[11px] font-black text-amber-950 uppercase tracking-wide">
                                ⚡ {isEn ? 'Live Calculation (Mifflin-St Jeor)' : '即時試算結果 (Mifflin-St Jeor 公式)'}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="bg-white border-2 border-black rounded-xl p-2.5 text-center">
                                <div className="text-[10px] font-black text-zinc-500">
                                  {isEn ? 'BMR (Basal Metabolic)' : '基礎代謝率 (BMR)'}
                                </div>
                                <div className="text-lg font-black font-mono text-black mt-0.5">
                                  {liveBmrPreview.bmr} <span className="text-[11px] font-bold">kcal</span>
                                </div>
                              </div>
                              <div className="bg-white border-2 border-black rounded-xl p-2.5 text-center">
                                <div className="text-[10px] font-black text-zinc-500">
                                  {isEn ? 'TDEE (Daily Burn)' : '每日總消耗 (TDEE)'}
                                </div>
                                <div className="text-lg font-black font-mono text-black mt-0.5">
                                  {liveBmrPreview.tdee} <span className="text-[11px] font-bold">kcal</span>
                                </div>
                              </div>
                            </div>
                            <div className="text-[11px] font-bold text-amber-950 flex items-center justify-between flex-wrap gap-1.5 pt-1 border-t border-black/15">
                              <span>🎯 {isEn ? 'Suggested:' : '依目標建議：'}<strong>{liveBmrPreview.calories}</strong> kcal</span>
                              <span>🥚 {isEn ? 'Protein:' : '蛋白質：'}<strong>{liveBmrPreview.protein}</strong> g</span>
                              <span>💧 {isEn ? 'Water:' : '飲水：'}<strong>{liveBmrPreview.water}</strong> ml</span>
                            </div>
                          </div>
                        ) : (
                          <div className="bg-zinc-100 border-2 border-dashed border-zinc-400 rounded-xl p-2.5 text-[11px] font-bold text-zinc-500 text-center">
                            {isEn ? 'Enter valid height, weight & age to preview BMR & TDEE' : '請輸入有效的身高、體重與年齡以即時顯示 BMR 與 TDEE'}
                          </div>
                        )}

                        <button onClick={calculateSuggestion} className="w-full bg-black text-white py-3 rounded-xl font-black italic shadow-neo-xs active:scale-[0.98] transition-transform">{t('apply_suggestion')}</button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-black text-black">🎯 {isEn ? 'Daily Goals Setup' : '每日目標設定'}</span>
                      <span className="text-[10px] font-bold text-zinc-400">{isEn ? 'Fine-tune anytime' : '可隨時在此微調'}</span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1">{t('calories')} (kcal)</label>
                        <input type="number" value={goals.calories} onChange={e => setGoals({ ...goals, calories: e.target.value })} className="w-full border-2 border-black p-3 rounded-xl font-black text-xl" />
                      </div>
                      <div>
                        <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1">{t('protein')} (g)</label>
                        <input type="number" value={goals.protein} onChange={e => setGoals({ ...goals, protein: e.target.value })} className="w-full border-2 border-black p-3 rounded-xl font-black text-xl" />
                      </div>
                      <div>
                        <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1">{t('water_goal')} (ml)</label>
                        <input type="number" value={goals.water} onChange={e => setGoals({ ...goals, water: e.target.value })} className="w-full border-2 border-black p-3 rounded-xl font-black text-xl" />
                      </div>
                      <div>
                        <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1">{t('hydration_reminder')}</label>
                        <select
                          value={goals.water_reminder_interval}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setGoals({ ...goals, water_reminder_interval: val });
                            if (val > 0 && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                              Notification.requestPermission();
                            }
                          }}
                          className="w-full border-2 border-black p-3 rounded-xl font-black text-sm bg-white appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%209l3%203%203-3%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem] bg-[right_0.5rem_center] bg-no-repeat pr-8"
                        >
                          <option value="0">{t('reminder_off')}</option>
                          <option value="1">{t('reminder_1h')}</option>
                          <option value="2">{t('reminder_2h')}</option>
                          <option value="3">{t('reminder_3h')}</option>
                          <option value="4">{t('reminder_4h')}</option>
                        </select>
                      </div>

                      {/* Carb & Fat Toggle Switch */}
                      <div className="flex items-center justify-between p-4 bg-zinc-50 border-4 border-black rounded-2xl shadow-neo-sm mt-2">
                        <div className="flex items-center gap-3">
                          <span className="text-xl">🥑</span>
                          <div className="text-left">
                            <span className="font-black italic text-sm">{t('settings_show_carbs_fat')}</span>
                            <div className="text-[9px] font-bold text-zinc-400 mt-0.5">{t('show_carbs_fat_hint')}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const newVal = !goals.show_carbs_fat;
                            const newGoals = { ...goals, show_carbs_fat: newVal };
                            setGoals(newGoals);
                            db.settings.put({ key: 'show_carbs_fat', value: newVal });
                            const _uid = safeGetStorage('line_user_id');
                            const _gid = getCurrentGistId();
                            if (_uid || _gid) syncGoalsToCloud({ ...newGoals, show_carbs_fat: newVal }, true);
                          }}
                          className={`w-12 h-6 rounded-full border-2 border-black relative transition-colors shrink-0 ${goals.show_carbs_fat ? 'bg-black' : 'bg-zinc-200'}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white border-2 border-black absolute top-0.5 transition-all ${goals.show_carbs_fat ? 'left-6' : 'left-0.5'}`} />
                        </button>
                      </div>

                      {/* Carb & Fat Goal Inputs */}
                      {goals.show_carbs_fat && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          className="grid grid-cols-2 gap-4 mt-2 overflow-hidden"
                        >
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('carbs_goal')} (g)</label>
                            <input
                              type="number"
                              value={goals.carbs}
                              onChange={e => setGoals({ ...goals, carbs: e.target.value })}
                              className="w-full border-2 border-black p-3 rounded-xl font-black text-xl bg-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1 text-left">{t('fat_goal')} (g)</label>
                            <input
                              type="number"
                              value={goals.fat}
                              onChange={e => setGoals({ ...goals, fat: e.target.value })}
                              className="w-full border-2 border-black p-3 rounded-xl font-black text-xl bg-white"
                            />
                          </div>
                        </motion.div>
                      )}

                      {isLocal && (
                        <div className="pt-2">
                          <label className="text-[10px] font-black uppercase text-zinc-400 block mb-1 ml-1">{t('settings_api_key')}</label>
                          <div className="relative">
                            <input
                              type="text"
                              value={apiKey}
                              onChange={e => setApiKey(e.target.value)}
                              style={{ WebkitTextSecurity: showApiKey ? 'none' : 'disc' }}
                              className="w-full border-2 border-black p-3 pr-12 rounded-xl font-bold text-sm bg-zinc-50 focus:bg-white transition-all"
                              placeholder="gsk_..."
                              autoComplete="off"
                            />
                            <button
                              type="button"
                              onClick={() => setShowApiKey(!showApiKey)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-black transition-colors"
                            >
                              {showApiKey ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                          <div className="mt-1 flex items-start gap-1 ml-1">
                            <Info size={10} className="text-zinc-400 mt-0.5" />
                            <span className="text-[8px] font-bold text-zinc-400 leading-tight">{t('api_key_hint')}</span>
                          </div>
                        </div>
                      )}
                      <NeoButton variant="black" className="w-full h-16 rounded-2xl shadow-neo" onClick={saveGoals}>{t('save')}</NeoButton>
                    </div>
                  </div>
                )}

                {activeTab === 'fasting' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between p-4 bg-zinc-50 border-4 border-black rounded-2xl shadow-neo-sm">
                      <div className="flex items-center gap-3">
                        <Clock className="text-black" size={24} />
                        <span className="font-black italic">{t('fasting_mode')}</span>
                      </div>
                      <button onClick={() => setGoals({ ...goals, fasting_enabled: !goals.fasting_enabled })} className={`w-12 h-6 rounded-full border-2 border-black relative transition-colors ${goals.fasting_enabled ? 'bg-black' : 'bg-zinc-200'}`}>
                        <div className={`w-4 h-4 rounded-full bg-white border-2 border-black absolute top-0.5 transition-all ${goals.fasting_enabled ? 'left-6' : 'left-0.5'}`} />
                      </button>
                    </div>
                    {goals.fasting_enabled && (
                      <div className="flex items-center justify-center gap-3 bg-white border-2 border-dashed border-black/10 p-4 rounded-2xl">
                        <div className="flex-1 max-w-[120px] space-y-1">
                          <label className="text-[9px] font-black uppercase text-zinc-400 block text-center">{t('fasting_start')}</label>
                          <input type="time" value={goals.fasting_start} onChange={e => setGoals({ ...goals, fasting_start: e.target.value })} className="w-full border-2 border-black p-1.5 rounded-xl font-bold text-xs bg-zinc-50 text-center" />
                        </div>
                        <div className="text-black font-black mt-4">~</div>
                        <div className="flex-1 max-w-[120px] space-y-1">
                          <label className="text-[9px] font-black uppercase text-zinc-400 block text-center">{t('fasting_end')}</label>
                          <input type="time" value={goals.fasting_end} onChange={e => setGoals({ ...goals, fasting_end: e.target.value })} className="w-full border-2 border-black p-1.5 rounded-xl font-bold text-xs bg-zinc-50 text-center" />
                        </div>
                      </div>
                    )}
                    <NeoButton variant="black" className="w-full h-16 rounded-2xl shadow-neo" onClick={saveGoals}>{t('save')}</NeoButton>
                  </div>
                )}

                {activeTab === 'data' && (
                  <div className="space-y-6">
                    {/* Data Stats Card */}
                    <div className="bg-zinc-50 border-4 border-black rounded-3xl p-5 shadow-neo-sm">
                      <div className="flex items-center gap-2 mb-4">
                        <Database size={18} className="text-black" />
                        <h4 className="font-black italic text-sm uppercase tracking-tighter">{t('data_stats_header')}</h4>
                      </div>

                      <div className="grid grid-cols-2 gap-4 mb-4">
                        <div className="bg-white border-2 border-black p-3 rounded-2xl">
                          <div className="text-[8px] font-black text-zinc-400 uppercase mb-1">{t('data_usage_local')}</div>
                          <div className="text-lg font-black italic">{(stats.localSize / 1024 / 1024).toFixed(2)} <span className="text-[10px]">MB</span></div>
                        </div>
                        <div className="bg-white border-2 border-black p-3 rounded-2xl">
                          <div className="text-[8px] font-black text-zinc-400 uppercase mb-1">{t('data_usage_cloud')}</div>
                          <div className="text-lg font-black italic">{(stats.cloudSize / 1024 / 1024).toFixed(2)} <span className="text-[10px]">MB</span></div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-bold text-zinc-500 bg-white/50 p-3 rounded-xl border-2 border-dashed border-black/10">
                        <div className="flex items-center gap-1.5">
                          <Clock size={12} />
                          <span>{t('est_sync_time')
                            .replace('{min}', Math.max(2, Math.ceil(stats.localSize / 1024 / 1024 * 0.5)))
                            .replace('{max}', Math.max(5, Math.ceil(stats.localSize / 1024 / 1024 * 1.5)))}</span>
                        </div>
                        <button onClick={refreshStats} disabled={stats.loading} className="text-black hover:rotate-180 transition-transform">
                          <RotateCcw size={14} className={stats.loading ? 'animate-spin' : ''} />
                        </button>
                      </div>
                    </div>

                    {/* ☁️ 雲端 Gist 專屬同步 ID 卡片 (資料管理頁) */}
                    <div className="bg-amber-50 border-4 border-black rounded-3xl p-5 shadow-neo-sm space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">☁️</span>
                          <h4 className="font-black italic text-sm uppercase tracking-tight text-amber-950">
                            {isEn ? 'Cloud Gist Sync ID' : '雲端 Gist 專屬同步 ID'}
                          </h4>
                        </div>
                        {currentGistId ? (
                          <span className="bg-amber-200 text-amber-900 border border-black/20 px-2.5 py-0.5 rounded-full text-[10px] font-black">
                            {isEn ? 'Ready 🟢' : '已就緒 🟢'}
                          </span>
                        ) : (
                          <span className="bg-zinc-200 text-zinc-600 px-2.5 py-0.5 rounded-full text-[10px] font-black">
                            {isEn ? 'Not Created ⚪' : '尚未產生 ⚪'}
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-bold text-amber-900 leading-relaxed">
                        {isEn 
                          ? <>This ID is your private GitHub Gist database key. Send &quot;<span className="font-black text-black">Bind {currentGistId ? currentGistId.slice(0, 8) + '...' : 'YOUR_ID'}</span>&quot; in the LINE Bot (@618iipof) to enable 100% two-way sync for diet logs, favorites, and goals!</>
                          : <>此 ID 為您在 GitHub Gist 的私有資料庫識別碼。在 LINE 官方帳號（@618iipof）聊天室輸入「<span className="font-black text-black">綁定 {currentGistId ? currentGistId.slice(0, 8) + '...' : '您的ID'}</span>」，即可將 Web 端的飲食日誌、常用餐點與熱量目標 100% 雙向同步！</>}
                      </p>

                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-white border-2 border-black p-2.5 rounded-xl font-mono text-xs font-black text-zinc-800 break-all select-all shadow-neo-xs">
                          {currentGistId || (isEn ? 'Not created yet (Tap "Manual Sync" below to create)' : '尚未產生 (點擊下方「手動同步」即可自動建立)')}
                        </div>
                        {currentGistId && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(currentGistId);
                              setCopiedGist(true);
                              setTimeout(() => setCopiedGist(false), 2000);
                            }}
                            className="bg-black text-white px-3 py-2.5 rounded-xl font-black text-xs active:scale-95 transition-transform flex items-center gap-1.5 shrink-0 shadow-neo-xs"
                          >
                            {copiedGist ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                            <span>{copiedGist ? (isEn ? 'Copied' : '已複製') : (isEn ? 'Copy ID' : '複製 ID')}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        {currentGistId && (
                          <a
                            href={`https://line.me/R/oaMessage/@618iipof/?%E7%B6%81%E5%AE%9A%20${currentGistId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 bg-[#06C755] text-white py-2 px-3 rounded-xl border-2 border-black font-black text-xs flex items-center justify-center gap-1.5 hover:bg-[#05b34c] active:scale-95 transition-all shadow-neo-xs text-center"
                          >
                            <MessageSquare size={14} />
                            {isEn ? '💬 1-Tap Bind in LINE' : '💬 在 LINE 一鍵送出綁定'}
                          </a>
                        )}
                        {currentGistId && (
                          <button
                            type="button"
                            onClick={handleUnlinkGist}
                            className="bg-rose-50 text-rose-700 py-2 px-3 rounded-xl border-2 border-black font-black text-xs active:scale-95 hover:bg-rose-100 transition-all text-center shadow-neo-xs flex items-center justify-center gap-1.5"
                          >
                            <X size={14} />
                            {isEn ? 'Unlink Cloud' : '解除雲端綁定'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsEditingGist(!isEditingGist)}
                          className="bg-white text-zinc-700 py-2 px-3 rounded-xl border-2 border-black font-black text-xs active:scale-95 hover:bg-zinc-100 transition-all text-center shadow-neo-xs"
                        >
                          {isEditingGist ? (isEn ? 'Collapse' : '收起') : (isEn ? '✏️ Enter Existing Gist ID' : '✏️ 手動填入既有 Gist ID')}
                        </button>
                      </div>

                      {isEditingGist && (
                        <div className="p-3 bg-white border-2 border-black rounded-2xl space-y-2 mt-2">
                          <label className="text-[10px] font-black text-zinc-600 block">
                            {isEn ? 'Manually enter existing Gist ID from another device:' : '手動填入其他裝置或既有的 GitHub Gist ID：'}
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={manualGistInput}
                              onChange={(e) => setManualGistInput(e.target.value.trim())}
                              placeholder="e.g. 7c9a28b184f..."
                              className="flex-1 bg-zinc-50 border-2 border-black p-2 rounded-xl text-xs font-mono font-bold outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!manualGistInput) {
                                  alert(isEn ? "Please enter a valid Gist ID!" : "請輸入有效的 Gist ID！");
                                  return;
                                }
                                safeSetStorage('gist_backup_id', manualGistInput);
                                setGistId(manualGistInput);
                                setCurrentGistId(manualGistInput);
                                setIsEditingGist(false);
                                alert(isEn ? "🎉 Gist ID saved! Click 'Manual Sync' anytime to backup/restore!" : "🎉 已成功儲存 Gist ID！現在可以點擊「手動同步」還原或同步您的飲食資料！");
                              }}
                              className="bg-black text-white px-3 rounded-xl font-black text-xs active:scale-95"
                            >
                              {isEn ? 'Save' : '儲存'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Cloud Status Banner */}
                    <div className="bg-emerald-50 border-4 border-black rounded-3xl p-5 shadow-neo-sm">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                        <h4 className="font-black italic text-sm uppercase tracking-tighter text-emerald-950">
                          {isEn ? 'Live Cloud Sync Active' : '雲端即時同步已啟用'}
                        </h4>
                      </div>
                      <p className="text-xs font-bold text-emerald-800 leading-relaxed">
                        {isEn 
                          ? 'Your meal logs, weight trends, and diet targets are synchronized bidirectionally via cloud. Whether logged in LINE or the Web App, all data is safely backed up.'
                          : '您的飲食紀錄、體重趨勢與熱量目標已透過雲端即時雙向同步。無論在 LINE 還是 Web App 記錄，資料皆會自動安全備份。'}
                      </p>
                      <div className="mt-4 pt-3 border-t-2 border-dashed border-emerald-300 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase text-emerald-700">
                          {isEn ? 'Status: Live Connected ⚡' : '狀態：即時連線中 ⚡'}
                        </span>
                        <div className="flex items-center gap-2">
                          {currentGistId && (
                            <button
                              type="button"
                              onClick={handleCloudRestore}
                              disabled={syncStatus === 'syncing'}
                              className="px-2.5 py-1.5 rounded-xl text-xs font-black italic border-2 border-black bg-white hover:bg-zinc-100 active:scale-95 flex items-center gap-1 shadow-neo-xs transition-colors"
                              title={isEn ? "Fetch & restore latest cloud backup from Gist" : "從 Gist 雲端拉取並還原最新備份"}
                            >
                              <Upload size={12} />
                              <span>{isEn ? 'Restore' : '雲端還原'}</span>
                            </button>
                          )}
                          <button
                            onClick={handleCloudBackup}
                            disabled={syncStatus === 'syncing'}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black italic border-2 border-black active:scale-95 flex items-center gap-1.5 shadow-neo-xs transition-colors ${
                              syncStatus === 'success'
                                ? 'bg-emerald-500 text-white'
                                : syncStatus === 'error'
                                ? 'bg-red-500 text-white'
                                : 'bg-black text-white hover:bg-zinc-800'
                            }`}
                          >
                            <RotateCcw size={12} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                            {syncStatus === 'syncing' 
                              ? (isEn ? 'Syncing...' : '同步中...') 
                              : syncStatus === 'success' 
                              ? (isEn ? '✅ Synced' : '✅ 已同步') 
                              : (isEn ? 'Manual Sync' : '手動同步')}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 🛡️ 資料自主權與被遺忘權 (Data Portability & Erasure) */}
                    <div className="bg-white border-4 border-black rounded-3xl p-5 shadow-neo-sm space-y-4">
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={20} className="text-black" />
                        <h4 className="font-black italic text-sm uppercase tracking-tight text-black">
                          {isEn ? 'Data Privacy & Self-Control' : '資料自主與隱私控制權'}
                        </h4>
                      </div>

                      <p className="text-xs font-bold text-zinc-600 leading-relaxed">
                        {isEn 
                          ? 'All your food logs are stored locally in your browser (IndexedDB) first. You always retain full export, telemetry toggle, and physical purge rights.'
                          : '您的所有飲食日記優先存放於本機瀏覽器（IndexedDB）。您隨時擁有資料的完整導出權、隱私遙測開關與物理銷毀權。'}
                      </p>

                      {/* 隱私與安全控制面板 */}
                      <div className="space-y-2 pt-1">
                        <div className="p-3 bg-zinc-50 border-2 border-black rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-black flex items-center gap-1.5 text-zinc-900">
                              <Lock size={14} className="text-amber-500" />
                              <span>{isEn ? 'End-to-End Vault Encryption (AES-256-GCM)' : '端對端金庫加密 (AES-256-GCM)'}</span>
                            </div>
                            <div className="text-[10px] font-bold text-zinc-500 mt-0.5">
                              {isEn 
                                ? 'Data is encrypted via browser Web Crypto API before upload; GitHub stores only ciphertext.'
                                : '備份上傳前經由瀏覽器 Web Crypto API 加密為密文，GitHub 僅儲存亂碼'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !vaultEnabled;
                              setVaultEnabled(next);
                              setVaultEncryptionEnabled(next);
                              alert(next 
                                ? (isEn ? "🔐 End-to-end AES-256-GCM encryption enabled! Future backups will be encrypted on Gist." : "🔐 已啟用端對端 AES-256-GCM 加密！下次備份將以密文儲存至 Gist。") 
                                : (isEn ? "ℹ️ Switched back to standard sync mode." : "ℹ️ 已切換為標準雙向同步模式。"));
                            }}
                            className={`w-11 h-6 rounded-full border-2 border-black relative transition-colors shrink-0 ${vaultEnabled ? 'bg-amber-400' : 'bg-zinc-200'}`}
                          >
                            <div className={`w-4 h-4 rounded-full bg-white border-2 border-black absolute top-0.5 transition-all ${vaultEnabled ? 'left-5' : 'left-0.5'}`} />
                          </button>
                        </div>

                        <div className="p-3 bg-zinc-50 border-2 border-black rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-black flex items-center gap-1.5 text-zinc-900">
                              <Shield size={14} className="text-blue-500" />
                              <span>{isEn ? 'Experience Telemetry (Microsoft Clarity)' : '體驗遙測與分析 (Microsoft Clarity)'}</span>
                            </div>
                            <div className="text-[10px] font-bold text-zinc-500 mt-0.5">
                              {isEn 
                                ? 'Strict text masking active globally. Disabling or enabling Do-Not-Track will prevent the script from loading entirely.'
                                : '已全域啟動星號文字遮蔽；關閉或啟用 Do-Not-Track 則完全不載入腳本'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !telemetryDisabled;
                              setTelemetryDisabled(next);
                              if (next) {
                                safeSetStorage('daily_diet_disable_telemetry', 'true');
                                alert(isEn ? "🛡️ Microsoft Clarity telemetry disabled! Takes effect after page reload." : "🛡️ 已停用 Microsoft Clarity 體驗遙測！重新載入頁面後生效。");
                              } else {
                                safeRemoveStorage('daily_diet_disable_telemetry');
                                alert(isEn ? "ℹ️ Experience telemetry enabled (all text remains masked with asterisks)." : "ℹ️ 已啟用體驗遙測（所有文字仍維持嚴格星號遮蔽）。");
                              }
                            }}
                            className={`w-11 h-6 rounded-full border-2 border-black relative transition-colors shrink-0 ${!telemetryDisabled ? 'bg-emerald-400' : 'bg-zinc-200'}`}
                          >
                            <div className={`w-4 h-4 rounded-full bg-white border-2 border-black absolute top-0.5 transition-all ${!telemetryDisabled ? 'left-5' : 'left-0.5'}`} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={handleExportJson}
                          className="bg-zinc-100 hover:bg-zinc-200 text-black py-2.5 px-3 rounded-xl border-2 border-black font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-2 shadow-neo-xs"
                        >
                          <Download size={14} />
                          <span>{isEn ? 'Export JSON Backup' : '📥 匯出完整 JSON 備份'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleWipeAllLocalData}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 py-2.5 px-3 rounded-xl border-2 border-rose-900 font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-2 shadow-neo-xs"
                        >
                          <Trash2 size={14} className="text-rose-600" />
                          <span>{isEn ? 'Wipe All Local Data' : '🗑️ 抹除本機所有資料'}</span>
                        </button>
                      </div>

                      {currentGistId && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={handleDestroyCloudGist}
                            className="w-full bg-red-600 hover:bg-red-700 text-white py-2.5 px-3 rounded-xl border-2 border-black font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-2 shadow-neo-xs"
                          >
                            <Trash2 size={14} className="text-white" />
                            <span>{isEn ? '🔥 Permanently Purge GitHub Cloud Gist' : '🔥 物理銷毀 GitHub 雲端 Gist (含所有歷史 Git 版本)'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* ⚙️ 進階開發者選項：自訂個人 GitHub PAT (選填) */}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedGist(prev => !prev)}
                        className="text-[11px] font-black text-zinc-500 hover:text-black flex items-center gap-1.5 transition-colors select-none cursor-pointer"
                      >
                        <span>⚙️</span>
                        <span>{isEn ? 'Advanced: Custom GitHub PAT (Optional)' : '進階設定：自訂個人 GitHub PAT（選填）'}</span>
                        <ChevronDown size={14} className={`transform transition-transform ${showAdvancedGist ? 'rotate-180' : ''}`} />
                      </button>

                      <AnimatePresence>
                        {showAdvancedGist && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-3 space-y-3 overflow-hidden text-left"
                          >
                            <div className="p-3.5 bg-zinc-50 border-2 border-black rounded-2xl space-y-2 shadow-neo-xs">
                              <p className="text-[10px] font-bold text-zinc-600 leading-relaxed">
                                {isEn ? (
                                  <>
                                    💡 <b>Cloud Backup Modes</b>:<br />
                                    • <b>Default Mode (No PAT required)</b>: Built-in cloud agent auto-syncs when tapping &quot;Manual Sync&quot; above. <b>General users do not need this</b>.<br />
                                    • <b>Direct Mode (Personal Token)</b>: If you prefer 100% direct connection to your personal GitHub account, enter a Personal Access Token (PAT) with <code className="bg-zinc-200 px-1 rounded font-mono text-[9px]">gist</code> scope here. The default backup file is <code className="bg-zinc-200 px-1 rounded font-mono text-[9px]">daily-diet-backup.json</code>.
                                  </>
                                ) : (
                                  <>
                                    💡 <b>雲端備份模式說明</b>：<br />
                                    • <b>預設模式（免 PAT）</b>：系統已內建雲端智慧代理，直接點選上方「手動同步」即可自動備份與還原，<b>一般用戶無需填寫此項</b>。<br />
                                    • <b>直連模式（個人 Token）</b>：若您無法使用 LINE、或希望資料 100% 直連您的個人 GitHub 帳號，可在此填寫具備 <code className="bg-zinc-200 px-1 rounded font-mono text-[9px]">gist</code> 權限之 Personal Access Token (PAT)。系統預設備份檔案名稱為 <code className="bg-zinc-200 px-1 rounded font-mono text-[9px]">daily-diet-backup.json</code>。
                                  </>
                                )}
                              </p>

                              <div className="flex gap-2 w-full pt-1">
                                <div className="flex-1 relative">
                                  <input
                                    type={showGithubPat ? "text" : "password"}
                                    value={githubPat}
                                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                                    onChange={e => setGithubPat(e.target.value)}
                                    style={{ WebkitTextSecurity: showGithubPat ? 'none' : 'disc' }}
                                    className="w-full bg-white border-2 border-black p-2.5 pr-9 rounded-xl font-mono font-bold text-[11px] shadow-sm outline-none"
                                    autoComplete="off"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowGithubPat(!showGithubPat)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-black transition-colors"
                                  >
                                    {showGithubPat ? <EyeOff size={14} /> : <Eye size={14} />}
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cleaned = (githubPat || '').trim();
                                    safeSetStorage('github_pat', cleaned);
                                    alert(cleaned ? '✅ 已成功儲存個人 GitHub PAT！現在資料將直接備份至您的 GitHub 帳號。' : 'ℹ️ 已清除個人 GitHub PAT，系統已改回預設雲端智慧同步。');
                                  }}
                                  className="bg-black text-white px-3.5 rounded-xl font-black text-xs active:scale-95 shadow-sm shrink-0"
                                >
                                  {t('save')}
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {isLocal && (
                      <>
                        <div className="space-y-2 pt-4 border-t-4 border-black border-dotted">
                          <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 ml-1">
                            Grok API Key (Local)
                          </label>
                          <div className="flex gap-2 w-full">
                            <div className="flex-1 relative">
                              <input
                                type={showApiKey ? "text" : "password"}
                                value={apiKey}
                                onChange={e => setApiKey(e.target.value)}
                                style={{ WebkitTextSecurity: showApiKey ? 'none' : 'disc' }}
                                className="w-full bg-white border-4 border-black p-3 pr-10 rounded-xl font-bold text-xs shadow-neo-xs outline-none"
                                autoComplete="off"
                              />
                              <button
                                type="button"
                                onClick={() => setShowApiKey(!showApiKey)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-black transition-colors"
                              >
                                {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                            <button
                              onClick={async () => {
                                const cleanedKey = (apiKey || '').trim().replace(/^bearer\s+/i, '').trim();
                                setApiKey(cleanedKey);
                                await db.settings.put({ key: 'user_api_key', value: cleanedKey });
                                alert('API Key Saved');
                              }}
                              className="bg-black text-white px-4 rounded-xl font-black italic text-xs active:scale-95"
                            >
                              {t('save')}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2 pt-4 border-t-4 border-black border-dotted">
                          <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 ml-1">
                            GitHub PAT (Local Backup)
                          </label>
                          <div className="flex gap-2 w-full">
                            <div className="flex-1 relative">
                              <input
                                type={showGithubPat ? "text" : "password"}
                                value={githubPat}
                                onChange={e => setGithubPat(e.target.value)}
                                style={{ WebkitTextSecurity: showGithubPat ? 'none' : 'disc' }}
                                className="w-full bg-white border-4 border-black p-3 pr-10 rounded-xl font-bold text-xs shadow-neo-xs outline-none"
                                autoComplete="off"
                              />
                              <button
                                type="button"
                                onClick={() => setShowGithubPat(!showGithubPat)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-black transition-colors"
                              >
                                {showGithubPat ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                            <button
                              onClick={() => {
                                safeSetStorage('github_pat', githubPat);
                                alert('GitHub PAT Saved');
                              }}
                              className="bg-black text-white px-4 rounded-xl font-black italic text-xs active:scale-95"
                            >
                              {t('save')}
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {activeTab === 'feedback' && (
                  <div className="space-y-6">
                    <div className="p-6 bg-amber-50 border-4 border-black rounded-[2.5rem] shadow-neo-sm relative overflow-hidden">
                      <div className="relative z-10 space-y-4">
                        <div className="bg-black text-white w-12 h-12 rounded-2xl flex items-center justify-center shadow-neo-xs">
                          <Zap size={24} className="text-amber-400" />
                        </div>
                        <h4 className="font-black italic text-xl tracking-tighter uppercase leading-none">
                          {isEn ? 'Report to Coach! 🐼' : t('v201_feedback_title')}
                        </h4>

                        <div className="space-y-3">
                          <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-zinc-400 ml-1">{isEn ? 'Subject' : t('contact_subject')}</label>
                            <input
                              type="text"
                              value={contactForm.subject}
                              placeholder={isEn ? '[Daily Diet 🐼] Coach! I captured a wild bug!' : '[Daily Diet 🐼] 報告教練！我抓到一隻野生的 Bug 了！'}
                              onChange={e => setContactForm({ ...contactForm, subject: e.target.value })}
                              className="w-full bg-white border-4 border-black p-3 rounded-xl font-black italic text-sm shadow-neo-xs outline-none focus:bg-amber-100 transition-colors"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-zinc-400 ml-1">
                              {isEn ? 'Your Contact (Email / LINE ID - Optional)' : '聯絡方式 (Email 或 LINE ID - 選填，方便回覆)'}
                            </label>
                            <input
                              type="text"
                              placeholder={isEn ? 'your.email@example.com' : '您的信箱或 LINE ID'}
                              value={contactForm.contact || ''}
                              onChange={e => setContactForm({ ...contactForm, contact: e.target.value })}
                              className="w-full bg-white border-4 border-black p-3 rounded-xl font-black italic text-sm shadow-neo-xs outline-none focus:bg-amber-100 transition-colors"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-zinc-400 ml-1">{isEn ? 'Message' : t('contact_message')}</label>
                            <textarea
                              rows={4}
                              value={contactForm.message}
                              onChange={e => setContactForm({ ...contactForm, message: e.target.value })}
                              className="w-full bg-white border-4 border-black p-3 rounded-xl font-black italic text-sm shadow-neo-xs outline-none focus:bg-amber-100 transition-colors resize-none"
                              placeholder={isEn ? 'Describe what happened or suggestions...' : '請描述您遇到的問題或建議...'}
                            />
                          </div>
                        </div>

                        <button
                          onClick={async () => {
                            if (!contactForm.message.trim()) return;

                            try {
                              setSyncStatus('syncing');

                              // 識別使用者資訊
                              const lineUserId = safeGetStorage('line_user_id');
                              const userId = (lineUserId && lineUserId.startsWith('U')) ? lineUserId : getOrCreateClientId();
                              const userName = safeGetStorage('line_user_name') || safeGetStorage('user_name') || 'Web 訪客';
                              const userGistId = safeGetStorage('gist_backup_id') || safeGetStorage('github_gist_id') || safeGetStorage('gist_id') || getCurrentGistId() || '';

                              let isSuccess = false;

                              // 🚀 1. 一律向 GAS 後端送出 sendFeedback：觸發 recordSystemLog 寫入 Google Sheet 系統日誌並由 MailApp 直送通知
                              try {
                                const gasPayload = {
                                  action: 'sendFeedback',
                                  subject: `[Daily-Diet Web v${APP_VERSION}] ${contactForm.subject || t('feedback_subject')}`,
                                  message: contactForm.message.trim(),
                                  contact: contactForm.contact ? contactForm.contact.trim() : '',
                                  device: navigator.userAgent,
                                  userName: userName,
                                  userId: userId,
                                  userGistId: userGistId,
                                  client: 'daily-diet-web',
                                  source: 'Web'
                                };

                                const gasRes = await fetch(GAS_API_URL, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                                  body: JSON.stringify(gasPayload)
                                });
                                const gasData = await gasRes.json();
                                if (gasData && (gasData.status === 'ok' || gasData.success)) {
                                  isSuccess = true;
                                }
                              } catch (gasErr) {
                                console.warn("GAS sendFeedback failed, attempting Web3Forms failover:", gasErr);
                              }

                              // 🚀 2. 若 GAS 失敗或被擋，切換至 Web3Forms 備援發送（附帶完整用戶標識）
                              if (!isSuccess) {
                                try {
                                  const response = await fetch('https://api.web3forms.com/submit', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      access_key: '72d7f10c-b6c8-42f2-9c40-fc5fac45cad0',
                                      subject: `[Daily-Diet Web Failover v${APP_VERSION}] ${contactForm.subject}`,
                                      message: `【用戶身分】：${userName} (${userId})\n【雲端備份 Gist】：${userGistId || '未設定'}\n【聯絡方式】：${contactForm.contact || '未提供'}\n\n【用戶意見反饋】：\n${contactForm.message}`,
                                      from_name: `Daily Diet (${userName})`,
                                      device: navigator.userAgent
                                    })
                                  });
                                  const data = await response.json();
                                  if (data && data.success) {
                                    isSuccess = true;
                                  }
                                } catch (web3Err) {
                                  console.error("Web3Forms failover also failed:", web3Err);
                                }
                              }

                              if (isSuccess) {
                                alert(isEn ? 'Feedback Sent! Thank you 🐼' : t('contact_success'));
                                setContactForm({ subject: isEn ? '[Daily Diet 🐼] Coach! I captured a wild bug!' : '[Daily Diet 🐼] 報告教練！我抓到一隻野生的 Bug 了！', message: '', contact: '' });
                              } else {
                                throw new Error('Submission failed on all channels');
                              }
                            } catch (err) {
                              console.error("Feedback failed", err);
                              alert(isEn ? 'Submission failed. Please try again.' : t('contact_error'));
                            } finally {
                              setSyncStatus('idle');
                            }
                          }}
                          disabled={syncStatus === 'syncing'}
                          className="flex items-center justify-center gap-3 w-full bg-black text-white p-4 rounded-2xl font-black italic hover:bg-zinc-800 transition-all active:scale-95 shadow-neo-xs disabled:opacity-50"
                        >
                          {syncStatus === 'syncing' ? (
                            <Loader2 size={20} className="animate-spin" />
                          ) : (
                            <Check size={20} className="text-emerald-400" />
                          )}
                          {syncStatus === 'syncing' ? (isEn ? 'Sending...' : t('contact_sending')) : (isEn ? 'Send Feedback' : t('contact_send'))}
                        </button>

                        {/* ☕ 低調展開支持資訊 (不主動顯示，想支持的人點開查看) */}
                        <div className="pt-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              const next = !showSponsorInfo;
                              setShowSponsorInfo(next);
                              if (next) {
                                trackSponsorAudit('Web查看贊助', '展開贊助框', '用戶在設定頁面點開查看支持與贊助資訊');
                              }
                            }}
                            className="text-[11px] font-bold text-zinc-400 hover:text-zinc-700 transition-colors inline-flex items-center gap-1 cursor-pointer select-none py-1"
                          >
                            <span>☕</span>
                            <span className="underline decoration-dashed underline-offset-4">
                              {showSponsorInfo ? (isEn ? 'Collapse Support Details' : '收起支持與贊助資訊') : (isEn ? 'Want to support this project & fuel the AI? Click here' : '想為這隻熊貓與獨立開發者補給燃料？點此查看')}
                            </span>
                          </button>

                          <AnimatePresence>
                            {showSponsorInfo && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden mt-3 text-left"
                              >
                                <div className="p-4 border-2 border-black rounded-2xl bg-amber-50/90 space-y-3 shadow-neo-xs">
                                  {isFounder && (
                                    <div className="p-3 bg-gradient-to-r from-amber-200 via-yellow-200 to-amber-300 border-2 border-black rounded-2xl shadow-neo-xs flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <span className="text-xl">🎖️</span>
                                        <div className="text-left">
                                          <div className="font-black text-xs text-black">{isEn ? 'You are a Daily Diet [Founder Supporter]' : '您已是 Daily Diet 最高榮譽【創始支持者】'}</div>
                                          <div className="text-[9px] font-bold text-amber-950 mt-0.5">{isEn ? 'Thank you for your support! Lifetime perks and badges unlocked 🎋' : '感謝您的核心贊助！全套特權與專屬徽章已為您終身開通 🎋'}</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          window.dispatchEvent(new CustomEvent('open-founder-pass'));
                                        }}
                                        className="px-2.5 py-1 bg-black text-amber-300 rounded-lg text-[9px] font-black shrink-0 active:scale-95 shadow-neo-xs-black cursor-pointer"
                                      >
                                        {isEn ? 'View Certificate' : '查看證書'}
                                      </button>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-2">
                                    <span className="text-xl">🎋</span>
                                    <div>
                                      <h5 className="font-black italic text-xs text-black">
                                        {isEn ? 'Thank you for supporting Daily Diet!' : '感謝您對 Daily Diet 的溫暖鼓勵！'}
                                      </h5>
                                      <span className="text-[8px] font-black tracking-wider text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded-full inline-block mt-0.5 uppercase">
                                        EARLY SUPPORTER
                                      </span>
                                    </div>
                                  </div>
                                  <p className="text-[10px] text-zinc-600 font-bold leading-relaxed">
                                    {isEn
                                      ? 'Daily Diet is independently crafted with love, zero ads, and no tracking paywalls. If this companion brings ease to your healthy journey and you wish to fuel the servers, every little drop of kindness means the world to us! ❤️'
                                      : 'Daily Diet 是由獨立開發者自掏腰包打造的無廣告健康生活工具。若這個小熊貓確實陪伴到了您的減脂增肌日常，哪怕只是一杯超商咖啡的微薄心意，都是支撐真實 AI 運算燃料的最大動力！❤️'}
                                  </p>
                                  {/* CTBC QR Code & Details Card */}
                                  <div className="bg-white border-2 border-black p-3.5 rounded-2xl space-y-3 shadow-sm text-center">
                                    <div className="flex justify-between items-center text-[11px] font-black border-b border-zinc-100 pb-2">
                                      <span className="text-zinc-600 flex items-center gap-1">🏦 {isEn ? 'CTBC Bank (822)' : '中國信託 CTBC (822)'}</span>
                                      <span className="font-mono text-teal-800 text-xs font-black select-all bg-teal-50 px-2 py-0.5 rounded border border-teal-200">174533815287</span>
                                    </div>

                                    {/* QR Code with Tap to Enlarge */}
                                    <div 
                                      onClick={() => {
                                        setSelectedQr({ title: isEn ? 'CTBC Bank Support Account' : '中國信託 CTBC 贊助帳號', src: import.meta.env.BASE_URL + 'ctbc_qr.png' });
                                        trackSponsorAudit('Web點開贊助QR', '點擊放大CTBC QR', '開啟中信 QR Code 彈窗放大檢視');
                                      }}
                                      className="inline-block p-2 bg-zinc-50 border-2 border-black rounded-2xl cursor-pointer hover:scale-105 active:scale-95 transition-transform shadow-neo-xs-black"
                                      title={isEn ? "Tap to zoom QR Code" : "點擊放大 QR Code 掃描"}
                                    >
                                      <img
                                        src={import.meta.env.BASE_URL + 'ctbc_qr.png'}
                                        alt="CTBC QR Code"
                                        className="w-28 h-28 object-contain filter contrast-125 mx-auto"
                                      />
                                      <div className="text-[9px] font-black text-zinc-500 mt-1 flex items-center justify-center gap-1">
                                        <span>🔍</span>
                                        <span>{isEn ? 'Tap to zoom' : '點擊放大掃描'}</span>
                                      </div>
                                    </div>

                                    <div className="text-[10px] font-bold text-zinc-400">
                                      {isEn ? (
                                        <>
                                          Account Name: Daily Diet Project Support (Last name: Lin)<br />
                                          📲 Supports TWQR Scan (Any TWQR-enabled banking app)
                                        </>
                                      ) : (
                                        <>
                                          戶名：Daily Diet 專案支持帳戶（核對姓氏：林）<br />
                                          📲 支援 TWQR 掃碼（所有支援 TWQR APP 皆可）
                                        </>
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText('174533815287');
                                        alert(isEn ? '📋 CTBC Account 174533815287 copied to clipboard!' : '📋 中信帳號 174533815287 已成功複製到剪貼簿！');
                                        trackSponsorAudit('Web複製贊助帳號', '一鍵複製中信帳號', '已成功複製中信帳號 174533815287');
                                      }}
                                      className="w-full bg-[#008687] hover:bg-[#006e6f] text-white font-black text-[11px] py-2.5 rounded-xl border-2 border-black flex items-center justify-center gap-1 active:scale-95 transition-all shadow-neo-xs-black cursor-pointer"
                                    >
                                      {isEn ? '📋 Copy CTBC Account' : '📋 一鍵複製中信帳號'}
                                    </button>

                                    {/* Sincere Anchor Suggestions */}
                                    <div className="pt-2 border-t border-dashed border-zinc-200 grid grid-cols-3 gap-1.5 text-center">
                                      <div className="p-1.5 bg-yellow-50 rounded-lg border border-amber-200">
                                        <div className="text-[10px] font-black text-amber-900">{isEn ? '☕ Coffee' : '☕ 隨喜咖啡'}</div>
                                        <div className="text-[9px] font-bold text-amber-700">$50</div>
                                      </div>
                                      <div className="p-1.5 bg-teal-50 rounded-lg border border-teal-200">
                                        <div className="text-[10px] font-black text-teal-900">{isEn ? '🍱 AI Fuel' : '🍱 算力補給'}</div>
                                        <div className="text-[9px] font-bold text-teal-700">$100</div>
                                      </div>
                                      <div className="p-1.5 bg-rose-50 rounded-lg border border-rose-200">
                                        <div className="text-[10px] font-black text-rose-900">{isEn ? '🎋 Core Hero' : '🎋 核心支持'}</div>
                                        <div className="text-[9px] font-bold text-rose-700">$150</div>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="p-3.5 bg-gradient-to-r from-amber-100 to-yellow-100 border-2 border-amber-400 rounded-2xl text-[10.5px] font-bold text-amber-950 leading-relaxed text-left shadow-sm">
                                    🎁 <b>{isEn ? 'Exclusive [Founder Supporter] Perks 🎋✨' : '老朋友專屬【創始支持者】禮遇 🎋✨'}</b><br />
                                    {isEn
                                      ? 'After transferring, please share the last 5 digits and your email in the feedback form above. We will register you as a Founder Supporter—lifetime golden badge, VIP testing access, and heartfelt gratitude! ❤️'
                                      : '轉帳後歡迎在上方表單留個「轉帳末 5 碼與 Email」，我們直接為您登記為【創始支持者】——永久享有專屬金色創始者徽章，未來若推出全新 AI 增強功能，享有第一優先免費內測權與老友專屬禮遇！感謝您在草創期成為我們的堅實後盾！❤️'}
                                  </div>

                                  {!isFounder && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const checkName = userName || safeGetStorage('user_name') || safeGetStorage('line_user_name') || '';
                                        const checkId = safeGetStorage('line_user_id') || safeGetStorage('client_id') || '';
                                        const emailPrompt = prompt(isEn ? 'Please enter your registered supporter Email or Name to verify:' : '請輸入您登記的贊助者 Email 或稱呼以進行驗證：', checkName);
                                        if (!emailPrompt) return;
                                        try {
                                          const isF = await checkFounderStatusFromCloud(checkId, checkName, emailPrompt.trim(), true);
                                          if (isF) {
                                            setIsFounder(true);
                                            alert(isEn ? '🎉 Congratulations! Supporter status verified! Gold Crown & Aura unlocked!' : '🎉 恭喜！已成功驗證【創始支持者】特權身分！金色流光與專屬證書已開通！');
                                          } else {
                                            alert(isEn ? 'No matching supporter record found yet. Please allow a little time for manual verification.' : '目前在名冊中尚未比對到此紀錄。若您剛完成轉帳，請稍候管理員核對，或於反饋表單留言！');
                                          }
                                        } catch (e) {
                                          alert(isEn ? 'Verification connection failed, please try again later.' : '驗證連線失敗，請稍後再試');
                                        }
                                      }}
                                      className="w-full mt-2.5 py-2 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black rounded-xl text-xs font-black shadow-neo-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                                    >
                                      <span>🔍</span>
                                      <span>{isEn ? 'Check My Founder Supporter Status' : '查詢 / 驗證我的創始支持者身分'}</span>
                                    </button>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                      <div className="absolute -bottom-6 -right-6 opacity-10 rotate-12 pointer-events-none">
                        <MessageSquare size={120} className="text-black" />
                      </div>
                    </div>

                    {/* ☕ 贊助支持 / 良心燃料小舖 (Sponsor & Support Developer) - 暫時隱藏 */}
                    {SHOW_FUEL_STORE && (
                      <div className="space-y-6 text-left animate-fade-in pt-2">
                        {/* Header Intro Card - Elegant Warm Sunset Clay Style */}
                        <div className="p-6 border-4 border-black rounded-[2.5rem] bg-gradient-to-br from-yellow-50 via-amber-50 to-orange-100 shadow-neo relative overflow-hidden group">
                          {/* 3D coin background decoration */}
                          <div className="absolute -top-6 -right-6 w-20 h-20 bg-amber-300/20 border-4 border-dashed border-amber-500/30 rounded-full flex items-center justify-center font-black text-2xl text-amber-500/40 select-none transform rotate-12 transition-transform duration-700 group-hover:rotate-45" />

                          <div className="flex items-center gap-4 mb-4 relative z-10">
                            <div className="w-14 h-14 bg-black border-4 border-black rounded-2xl flex items-center justify-center shadow-neo-sm transform -rotate-3 hover:rotate-3 transition-transform duration-300">
                              <span className="text-3xl animate-bounce">🪙</span>
                            </div>
                            <div>
                              <h3 className="font-black italic text-2xl tracking-tight leading-none uppercase text-black">{shopText.title}</h3>
                              <span className="text-[9px] font-black tracking-widest uppercase text-amber-800 bg-amber-200/60 px-2 py-0.5 rounded-full border border-amber-300 mt-1 inline-block">{shopText.subtitle}</span>
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm font-bold text-zinc-700 leading-relaxed relative z-10">
                            {shopText.desc1}
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-zinc-700 leading-relaxed mt-2.5 relative z-10">
                            {shopText.desc2}
                          </p>
                        </div>

                        {/* Pricing Cards Grid - 3D Punched Ticket Style */}
                        <div className="grid grid-cols-3 gap-3">
                          {[
                            { title: shopText.card1Title, price: '30', unit: shopText.card1Unit, desc: shopText.card1Desc, color: 'from-emerald-50 to-teal-100/50', accent: 'bg-emerald-400' },
                            { title: shopText.card2Title, price: '50', unit: shopText.card2Unit, desc: shopText.card2Desc, color: 'from-rose-50 to-pink-100/50', accent: 'bg-rose-400' },
                            { title: shopText.card3Title, price: '150', unit: shopText.card3Unit, desc: shopText.card3Desc, color: 'from-amber-50 to-yellow-100/50', accent: 'bg-amber-400', popular: true }
                          ].map((item, idx) => (
                            <div
                              key={idx}
                              className={`relative p-3.5 border-4 border-black rounded-[1.8rem] bg-gradient-to-br ${item.color} shadow-neo flex flex-col justify-between text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] overflow-hidden group`}
                            >
                              {item.popular && (
                                <div className="absolute top-0 right-0 bg-black text-white text-[7px] font-black uppercase tracking-widest px-2.5 py-1 rounded-bl-xl border-l-2 border-b-2 border-black z-10 flex items-center gap-0.5">
                                  {shopText.popular}
                                </div>
                              )}
                              <div className="space-y-1 relative z-10">
                                <div className="absolute -left-6 top-1/2 -translate-y-1/2 w-4 h-4 bg-white border-2 border-black rounded-full" />
                                <div className="absolute -right-6 top-1/2 -translate-y-1/2 w-4 h-4 bg-white border-2 border-black rounded-full" />

                                <div className="font-black text-[9px] uppercase tracking-widest text-zinc-500">{item.title}</div>
                                <div className="flex items-baseline justify-center gap-0.5">
                                  <span className="font-black text-3xl italic tracking-tight text-black">{item.price}</span>
                                  <span className="text-[10px] font-black text-black/60">{item.unit}</span>
                                </div>
                              </div>
                              <div className="text-[8px] font-extrabold text-zinc-500 mt-4 leading-tight border-t-2 border-black/10 pt-2.5">
                                {item.desc}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Payment Sections */}
                        <div className="space-y-4">
                          <div className="text-[10px] font-black text-zinc-400 uppercase tracking-widest pl-1">
                            {shopText.channels}
                          </div>

                          {/* Bank Transfer Box */}
                          <div className="p-1 border-4 border-black rounded-[2rem] bg-black shadow-neo relative overflow-hidden group">
                            <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/5 to-white/0 pointer-events-none transition-transform duration-1000 group-hover:translate-x-full" />

                            <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 rounded-[1.8rem] space-y-4 relative z-10">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="w-8 h-8 rounded-lg bg-zinc-800 border-2 border-zinc-700 flex items-center justify-center shadow-inner">
                                    <span className="text-sm">💳</span>
                                  </div>
                                  <div className="text-left">
                                    <div className="text-[10px] font-black uppercase text-amber-400 tracking-wider">{shopText.linebank}</div>
                                    <div className="text-[8px] font-bold text-zinc-500">{shopText.linebankCode}</div>
                                  </div>
                                </div>
                                <div className="w-9 h-7 rounded-md bg-gradient-to-br from-zinc-300 via-zinc-400 to-zinc-500 border border-zinc-600 relative overflow-hidden shadow-inner flex flex-col justify-around p-1 opacity-80">
                                  <div className="h-[1px] bg-zinc-800/40 w-full" />
                                  <div className="h-[1px] bg-zinc-800/40 w-full" />
                                  <div className="h-[1px] bg-zinc-800/40 w-full" />
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 py-3 border-y border-zinc-800/60">
                                <div className="space-y-1 text-left">
                                  <div className="text-xs font-black text-zinc-300 tracking-wider flex items-center gap-1.5">
                                    LINE Bank
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-bold border border-zinc-700">824</span>
                                  </div>
                                  <div className="text-xl font-black italic tracking-widest text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)] font-mono selection:bg-amber-400 selection:text-black">
                                    111000977323
                                  </div>
                                </div>

                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText("111000977323");
                                    alert(shopText.copiedAlert);
                                  }}
                                  className="w-full sm:w-auto bg-amber-400 hover:bg-amber-300 text-black font-black text-xs uppercase px-4 py-3 rounded-2xl flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] border-2 border-black shrink-0 mt-1 sm:mt-0"
                                >
                                  <Copy size={12} strokeWidth={3} /> {isEn ? "Copy" : "複製帳號"}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* CTBC Pay Card */}
                          <div className="flex justify-center w-full">
                            <div
                              onClick={() => setSelectedQr({ title: shopText.ctbcPay, src: import.meta.env.BASE_URL + 'ctbc_qr.png' })}
                              className="p-4 border-4 border-black rounded-3xl bg-white shadow-neo flex flex-col items-center text-center transform -rotate-1 hover:rotate-0 hover:-translate-y-1 transition-all duration-300 relative group/line cursor-pointer w-full max-w-[200px]"
                            >
                              <div className="absolute top-2 left-2 w-1.5 h-1.5 rounded-full bg-zinc-200 border border-zinc-400" />
                              <div className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-zinc-200 border border-zinc-400" />

                              <div className="flex items-center gap-1.5 mb-3 bg-teal-50 px-3 py-1 rounded-full border-2 border-black shadow-neo-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#008687] animate-pulse" />
                                <h4 className="font-black text-[9px] text-[#008687] tracking-wider">{shopText.ctbcPay}</h4>
                              </div>

                              <div className="w-28 h-28 bg-zinc-50 border-4 border-black rounded-2xl p-2 flex items-center justify-center relative overflow-hidden shadow-inner group-hover/line:scale-[1.03] transition-transform">
                                <img
                                  src={import.meta.env.BASE_URL + 'ctbc_qr.png'}
                                  onError={(e) => {
                                    e.target.style.display = 'none';
                                    e.target.nextSibling.style.display = 'flex';
                                  }}
                                  className="w-full h-full object-contain filter contrast-125"
                                  alt="CTBC Pay QR"
                                />
                                <div className="hidden absolute inset-0 flex flex-col items-center justify-center p-2 text-zinc-400 text-center">
                                  <span className="text-xl mb-1">📲</span>
                                  <span className="text-[7px] font-black leading-tight text-zinc-500">CTBC QR</span>
                                </div>
                              </div>
                              <p className="text-[8px] font-black text-zinc-500 mt-3 leading-relaxed">
                                {shopText.ctbcPayDesc}
                              </p>
                            </div>
                          </div>

                          {/* Sponsor Crown Honesty Unlock Panel */}
                          <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 border-4 border-black rounded-2xl shadow-neo-xs space-y-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-amber-400 rounded-xl border-2 border-black flex items-center justify-center text-xl shadow-neo-xs-black">
                                👑
                              </div>
                              <div className="flex-1 text-left">
                                <div className="font-black text-xs">{shopText.crownTitle}</div>
                                <div className="text-[9px] font-bold text-amber-700">{shopText.crownSubtitle}</div>
                              </div>
                            </div>

                            <p className="text-[10px] text-zinc-600 font-bold leading-relaxed text-left">
                              {shopText.crownDesc}
                            </p>

                            <div className="flex gap-2">
                              {hasCrown ? (
                                <button
                                  onClick={() => {
                                    safeRemoveStorage('panda_sponsor_crown');
                                    setHasCrown(false);
                                    window.dispatchEvent(new CustomEvent('panda-crown-updated'));
                                    alert(shopText.crownToastRemove);
                                  }}
                                  className="w-full bg-zinc-200 text-zinc-600 border-2 border-zinc-400 py-2 rounded-xl text-xs font-black italic active:scale-95 transition-transform animate-fade-in"
                                >
                                  {shopText.crownActive}
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    const confirmUnlock = window.confirm(shopText.crownOath);
                                    if (confirmUnlock) {
                                      safeSetStorage('panda_sponsor_crown', 'true');
                                      setHasCrown(true);
                                      window.dispatchEvent(new CustomEvent('panda-crown-updated'));
                                      alert(shopText.crownToastUnlock);
                                    }
                                  }}
                                  className="w-full bg-amber-400 text-black border-2 border-black py-2 rounded-xl text-xs font-black italic active:scale-95 shadow-neo-xs-black transition-transform flex items-center justify-center gap-1.5"
                                >
                                  {shopText.crownInactive}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Limited Edition stickers */}
                          <div className="p-4 bg-gradient-to-r from-teal-50 to-emerald-50 border-4 border-black rounded-2xl shadow-neo-xs space-y-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-emerald-400 rounded-xl border-2 border-black flex items-center justify-center text-xl shadow-neo-xs-black">
                                🎁
                              </div>
                              <div className="flex-1 text-left">
                                <div className="font-black text-xs">{shopText.stickerTitle}</div>
                                <div className="text-[9px] font-bold text-emerald-700">{shopText.stickerSubtitle}</div>
                              </div>
                            </div>

                            <p className="text-[10px] text-zinc-600 font-bold leading-relaxed text-left">
                              {shopText.stickerDesc}
                            </p>

                            {/* Stickers Grid */}
                            <div className="grid grid-cols-5 gap-1.5 py-1">
                              {[
                                { id: 'crown', emoji: '🐼👑', label: shopText.sticker1Label, text: shopText.sticker1Text },
                                { id: 'bamboo', emoji: '🐼🎋', label: shopText.sticker2Label, text: shopText.sticker2Text },
                                { id: 'coffee', emoji: '🐼☕', label: shopText.sticker3Label, text: shopText.sticker3Text },
                                { id: 'muscles', emoji: '🐼💪', label: shopText.sticker4Label, text: shopText.sticker4Text },
                                { id: 'pizza', emoji: '🐼🍕', label: shopText.sticker5Label, text: shopText.sticker5Text }
                              ].map((sticker, idx) => {
                                const isActive = activeSticker === sticker.emoji;
                                return (
                                  <button
                                    key={idx}
                                    onClick={() => {
                                      if (!hasStickers) {
                                        alert(shopText.stickerLockTip);
                                        return;
                                      }
                                      const currentActive = safeGetStorage('panda_active_sticker');
                                      if (currentActive === sticker.emoji) {
                                        safeRemoveStorage('panda_active_sticker');
                                        setActiveSticker('');
                                        alert(isEn ? "Sticker removed 🎋" : "已將貼紙收起囉 🎋");
                                      } else {
                                        safeSetStorage('panda_active_sticker', sticker.emoji);
                                        setActiveSticker(sticker.emoji);
                                        alert(isEn 
                                          ? "🎉 Sticker pasted onto Coach Panda! Go back to the main screen to check it out! 🐼✨"
                                          : "🎉 已將紀念貼紙貼在熊貓教練身上囉！快回到主畫面看看吧 🐼✨"
                                        );
                                      }
                                      window.dispatchEvent(new CustomEvent('panda-stickers-updated'));
                                    }}
                                    className={`relative p-2.5 rounded-2xl border-2 border-black flex flex-col items-center justify-center transition-all duration-300 ${
                                      hasStickers
                                        ? isActive
                                          ? 'bg-amber-100 ring-2 ring-amber-400 scale-105 shadow-neo-sm rotate-3 cursor-pointer'
                                          : 'bg-white hover:-translate-y-1 hover:rotate-2 shadow-neo-xs cursor-pointer active:scale-95'
                                        : 'bg-zinc-100 filter grayscale opacity-60 border-dashed cursor-not-allowed'
                                    }`}
                                  >
                                    <div className="w-10 h-10 mb-1 select-none flex items-center justify-center">
                                      {hasStickers ? (
                                        <PandaSticker id={sticker.id} className="w-full h-full" />
                                      ) : (
                                        <span className="text-2xl filter grayscale opacity-45">{sticker.emoji}</span>
                                      )}
                                    </div>
                                    <span className="text-[7px] font-black text-zinc-500 whitespace-nowrap">{sticker.label}</span>
                                    
                                    {/* Lock Overlay */}
                                    {!hasStickers && (
                                      <div className="absolute inset-0 bg-black/5 rounded-xl flex items-center justify-center text-[10px]">
                                        🔒
                                      </div>
                                    )}

                                    {/* Bouncing Active Star Sparkle */}
                                    {hasStickers && isActive && (
                                      <div className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 bg-emerald-400 border border-black rounded-full flex items-center justify-center text-[8px] font-black shadow-neo-xs-black animate-bounce z-10">
                                        ✨
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex gap-2">
                              {hasStickers ? (
                                <button
                                  onClick={() => {
                                    safeRemoveStorage('panda_stickers_unlocked');
                                    safeRemoveStorage('panda_active_sticker');
                                    setHasStickers(false);
                                    setActiveSticker('');
                                    window.dispatchEvent(new CustomEvent('panda-stickers-updated'));
                                    alert(shopText.stickerToastRemove);
                                  }}
                                  className="w-full bg-zinc-200 text-zinc-600 border-2 border-zinc-400 py-2 rounded-xl text-xs font-black italic active:scale-95 transition-transform"
                                >
                                  {shopText.stickerActive}
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    const confirmUnlock = window.confirm(shopText.stickerDesc);
                                    if (confirmUnlock) {
                                      safeSetStorage('panda_stickers_unlocked', 'true');
                                      setHasStickers(true);
                                      window.dispatchEvent(new CustomEvent('panda-stickers-updated'));
                                      alert(shopText.stickerToastUnlock);
                                    }
                                  }}
                                  className="w-full bg-emerald-400 text-black border-2 border-black py-2 rounded-xl text-xs font-black italic active:scale-95 shadow-neo-xs-black transition-transform flex items-center justify-center gap-1.5"
                                >
                                  {shopText.stickerInactive}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Thank You Note */}
                        <div className="text-center font-black italic text-xs text-zinc-500 pt-2 pb-4">
                          {isEn ? '“Your support is the greatest fuel keeping this Panda Coach serving you! 🎋❤️”' : '「您的支持，是讓這隻熊貓教練繼續為您服務的最大動力！🎋❤️」'}
                        </div>
                      </div>
                    )}


                  </div>
                )}

                {activeTab === 'appinfo' && (
                  <div className="space-y-6">
                    <div className="p-4 bg-zinc-50 border-4 border-black rounded-2xl shadow-neo-sm text-center">
                      <h4 
                        onClick={handleSecretVersionTap}
                        className="font-black italic mb-1 select-none active:scale-95 transition-transform"
                        title=""
                      >
                        Daily Diet v{APP_VERSION}
                      </h4>
                      <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">© 2026 Winnie Lin Space</p>
                    </div>
                    <div className="p-4 bg-yellow-50 border-4 border-black rounded-2xl shadow-neo-sm text-center space-y-2">
                      <h4 className="font-black">🔗 帳號綁定碼</h4>
                      <p className="text-xs font-bold text-zinc-500">這組碼是把其他平台綁到「這個 Web 帳號」，之後用這個帳號的紀錄。在 LINE / WhatsApp / Messenger / Telegram 傳「綁定 &lt;碼&gt;」即可。10 分鐘內有效、只能用一次。</p>
                      {bindCode ? (
                        <div className="space-y-2">
                          <p className="text-3xl font-black tracking-[0.3em] select-all">{bindCode}</p>
                          <div className="flex flex-wrap justify-center gap-2">
                            <button type="button" onClick={() => handleCopyBindCode('綁定 ' + bindCode, 'command')}
                              className="px-4 py-2 bg-green-400 border-2 border-black rounded-xl font-black active:scale-95 transition-transform">
                              {bindCopied === 'command' ? '✅ 已複製！貼到其他平台送出' : '📋 一鍵複製綁定指令'}
                            </button>
                            <button type="button" onClick={() => handleCopyBindCode(bindCode, 'code')}
                              className="px-4 py-2 bg-white border-2 border-black rounded-xl font-black active:scale-95 transition-transform">
                              {bindCopied === 'code' ? '✅ 已複製綁定碼' : '📋 複製純綁定碼'}
                            </button>
                            <a href={'https://wa.me/886906182355?text=' + encodeURIComponent('綁定 ' + bindCode)} target="_blank" rel="noreferrer"
                              className="px-4 py-2 bg-white border-2 border-black rounded-xl font-black active:scale-95 transition-transform">
                              💬 開啟 WhatsApp 直接綁定
                            </a>
                          </div>
                          {bindCopied === 'fail' && <p className="text-xs font-bold text-rose-600">複製失敗，請長按上方綁定碼手動複製</p>}
                        </div>
                      ) : (
                        <button type="button" disabled={bindCodeBusy} onClick={handleGenerateBindCode}
                          className="px-4 py-2 bg-yellow-300 border-2 border-black rounded-xl font-black active:scale-95 transition-transform disabled:opacity-50">
                          {bindCodeBusy ? '產生中…' : '產生綁定碼'}
                        </button>
                      )}
                      {bindCodeError && <p className="text-xs font-bold text-rose-600">{bindCodeError}</p>}
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2 text-zinc-500">
                          <History size={16} className="text-zinc-400" />
                          <span className="text-xs font-black tracking-wider uppercase">{t('settings_version_history')}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsOpen(false);
                            window.dispatchEvent(new CustomEvent('open-whatsnew'));
                          }}
                          className="group relative inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-200 hover:from-amber-400 hover:to-yellow-300 text-black font-black text-xs rounded-full border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all cursor-pointer select-none"
                          title={isEn ? "View latest release highlights" : "查看最新版本功能特色介紹"}
                        >
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500"></span>
                          </span>
                          <Sparkles size={13} strokeWidth={2.5} className="group-hover:rotate-12 transition-transform duration-300 text-amber-950" />
                          <span className="tracking-tight text-amber-950">What's New</span>
                          <ChevronRight size={13} strokeWidth={3} className="text-amber-950/60 group-hover:text-amber-950 group-hover:translate-x-0.5 transition-all" />
                        </button>
                      </div>
                      <div className="space-y-2">
                        {getVersionHistory(isEn).map(v => (
                          <div key={v.version} className="p-3 border-2 border-black rounded-xl bg-white">
                            <div className="flex justify-between items-center mb-1"><span className="font-black text-xs italic">v{v.version}</span><span className="text-[8px] font-bold text-zinc-300">{v.date}</span></div>
                            <p className="text-[10px] font-bold text-zinc-500 leading-tight">{v.features.join(' · ')}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="pt-2 border-t-2 border-black/10 space-y-3">
                      <div className="flex gap-2">
                        <a
                          href={isEn ? './privacy.html?lang=en' : './privacy.html?lang=zh'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 flex items-center justify-center gap-1.5 p-2.5 bg-yellow-50 hover:bg-yellow-100 border-2 border-black rounded-xl text-black font-black text-[11px] shadow-neo-sm-flat active:scale-95 transition-all"
                        >
                          🛡️ {isEn ? 'Privacy & Disclaimer' : '隱私政策與免責聲明'}
                        </a>
                        <a
                          href={isEn ? './terms.html?lang=en' : './terms.html?lang=zh'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 flex items-center justify-center gap-1.5 p-2.5 bg-zinc-50 hover:bg-zinc-100 border-2 border-black rounded-xl text-black font-black text-[11px] shadow-neo-sm-flat active:scale-95 transition-all"
                        >
                          📜 {isEn ? 'Terms of Service' : '服務條款'}
                        </a>
                      </div>

                      {/* 💡 醫療與健康管理免責聲明 */}
                      <div className="p-3 bg-amber-50/90 border-2 border-amber-300 rounded-xl text-left">
                        <div className="flex items-center gap-1.5 mb-1 text-amber-900 font-black text-[11px]">
                          <span>💡</span>
                          <span>{isEn ? 'Medical Disclaimer' : '免責聲明'}</span>
                        </div>
                        <p className="text-[10px] font-bold text-amber-900/90 leading-relaxed">
                          {isEn
                            ? '“Nutrient estimation, calorie tracking, intermittent fasting reminders, and dietary suggestions provided by Daily Diet and Panda Coach are for personal lifestyle and health management reference only, and do not constitute medical diagnosis, treatment, or clinical nutrition prescriptions. AI cannot detect hidden food allergens. If you have medical conditions, allergies, or are pregnant, please consult a physician or registered dietitian before making dietary or fasting changes.”'
                            : '「Daily Diet 與熊貓教練所提供之營養素、卡路里估算、間歇斷食提醒及飲食建議僅供個人日常健康管理參考，不具任何醫療診斷、治療或專業營養處方效益。AI 辨識無法確認隱藏食材過敏原，若您有特殊疾病、過敏體質、孕期或特殊需求，進行任何飲食或斷食調整前請務必諮詢合格醫師或註冊營養師。」'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}

      {/* QR Code Lightbox Modal */}
      {typeof document !== 'undefined' && selectedQr && createPortal(
        <div
          className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md cursor-zoom-out animate-fade-in"
          onClick={() => setSelectedQr(null)}
        >
          <div
            className="relative bg-white border-4 border-black p-5 rounded-[2.5rem] max-w-sm w-full shadow-neo text-center flex flex-col items-center pointer-events-auto"
            onClick={e => e.stopPropagation()}
          >
            <h4 className="font-black italic text-base mb-3 uppercase tracking-tight text-black">{selectedQr.title}</h4>
            <div className="relative w-full border-4 border-black rounded-[1.5rem] mb-3 bg-white shadow-neo-xs overflow-hidden">
              <img src={selectedQr.src} alt={selectedQr.title} className="w-full h-auto" />

              {/* LINE Pay: Censor Name "林詩婷" at bottom white card */}
              {selectedQr.src.includes('linepay') && (
                <div
                  className="absolute left-[20%] right-[20%] bottom-[31.5%] bg-white border-2 border-black rounded-xl py-1 px-2 font-black text-[10px] text-black shadow-sm select-none leading-none pointer-events-none"
                >
                  {shopText.verifiedAccountBadge}
                </div>
              )}
            </div>

            {/* Lightbox placeholder padding if needed */}

            {/* CTBC Bank Direct App Redirection Button */}
            {selectedQr.src.includes('ctbc') && (
              <div className="w-full space-y-2 mb-4">
                <div className="text-[10px] font-bold text-zinc-500 text-left bg-zinc-100 p-2.5 rounded-xl border border-zinc-200 leading-normal">
                  {isEn ? (
                    <>
                      💡 CTBC Account: <span className="font-mono font-black text-teal-700 select-all">174533815287</span> (Bank: 822)<br />
                      Name: Daily Diet Project Support (Last name: Lin)<br />
                      📲 Supports TWQR scan
                    </>
                  ) : (
                    <>
                      💡 中信帳號：<span className="font-mono font-black text-teal-700 select-all">174533815287</span> (銀行代碼: 822)<br />
                      戶名：Daily Diet 專案支持帳戶（核對姓氏：林）<br />
                      📲 支援 TWQR 掃碼（所有支援 TWQR APP 皆可）
                    </>
                  )}
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText("174533815287");
                    alert(isEn ? "📋 CTBC Account 174533815287 copied to clipboard!" : "📋 中信帳號 174533815287 已成功複製到剪貼簿！");
                  }}
                  className="w-full bg-[#008687] hover:bg-[#006e6f] text-white font-black text-xs py-3 rounded-2xl border-2 border-black flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-neo-xs-black cursor-pointer"
                >
                  📋 {isEn ? 'Copy CTBC Account' : '複製中信帳號'}
                </button>
              </div>
            )}

            <button
              onClick={() => setSelectedQr(null)}
              className="bg-black text-white px-6 py-2.5 rounded-2xl font-black italic text-xs active:scale-95 shadow-neo-xs transition-transform"
            >
              {shopText.closeWindow}
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default GoalSettings;

