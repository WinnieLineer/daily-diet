import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import PandaCoachCard from './components/PandaCoachCard';
import Dashboard from './components/Dashboard';
import FoodDetective from './components/FoodDetective';
import WeightTracker from './components/WeightTracker';
import FastingTimer from './components/FastingTimer';
import NeoCard from './components/NeoCard';
import NeoButton from './components/NeoButton';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import { db, getDailySummary, calculateStreak } from './db';
import { getCurrentGistId, uploadToGist, downloadFromGist } from './lib/gistService';
import { syncMealToCloud, syncDeleteMealToCloud, syncLanguageToCloud, syncAddFavorite, getOrCreateClientId } from './lib/syncService';
import { getPandaAdvice, analyzeFoodText } from './lib/groq';
import { Trash2, History, ChevronDown, ChevronUp, ChevronRight, Pencil, Check, X, Clock, MapPin, Share2, BarChart2, Star, LayoutGrid, GripHorizontal, Info, Zap, MessageSquareQuote, Heart, Sparkles, Loader2, RefreshCw, AlertCircle, Home, Camera, Droplets, Settings } from 'lucide-react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { twMerge } from 'tailwind-merge';
import { t, getLanguage, setLanguage } from './lib/translations';
import { APP_VERSION, ENABLE_520_THEME, isValidLocation, CURRENT_WHATSNEW_ID } from './lib/constants';
import { liffService } from './lib/liffService';
import LanguageToggle from './components/LanguageToggle';
import { 
  isFounderUser, 
  getFounderData, 
  setFounderStatus, 
  isFounderGlowEnabled, 
  checkFounderStatusFromCloud 
} from './lib/founderService';
import { updateAppFavicon } from './lib/faviconService';

// 🛡️ Safe Lazy Loader with Automatic Cache Busting on Deployment Update
function lazyWithRetry(componentImport) {
  return lazy(async () => {
    try {
      return await componentImport();
    } catch (error) {
      const errMsg = error?.message || error?.toString() || '';
      if (
        errMsg.includes('dynamically imported module') ||
        errMsg.includes('Importing a module script failed') ||
        errMsg.includes('error loading dynamically imported module') ||
        errMsg.includes('Failed to fetch')
      ) {
        let reloadCount = 0;
        try {
          reloadCount = Number(sessionStorage.getItem('chunk_reload_count') || 0);
          if (reloadCount < 2) {
            sessionStorage.setItem('chunk_reload_count', String(reloadCount + 1));
            console.warn('🔄 Dynamic chunk outdated after new deployment, auto-reloading page...');
            window.location.reload();
            return new Promise(() => {}); // Wait for reload without throwing
          }
        } catch (e) {}
      }
      throw error;
    }
  });
}

// 📞 即時語音通話模組開關 (依需求設為 false 隱藏，避免耗費過量 API)
const ENABLE_LIVE_CALL = false;

import PandaLiveCallBanner from './components/PandaLiveCallBanner';

// 🚀 Dynamic Lazy-Loaded Modals & Components (Code Splitting with Auto-Retry)
const HistoryTrends = lazyWithRetry(() => import('./components/HistoryTrends'));
const GoalSettings = lazyWithRetry(() => import('./components/GoalSettings'));
const WhatsNew = lazyWithRetry(() => import('./components/WhatsNew'));
const Onboarding = lazyWithRetry(() => import('./components/Onboarding'));
const WeeklyReportCard = lazyWithRetry(() => import('./components/WeeklyReportCard'));
const Theme520 = lazyWithRetry(() => import('./components/Theme520'));
const LogMonitorDashboard = lazyWithRetry(() => import('./components/LogMonitorDashboard'));
const PandaLiveCallModal = lazyWithRetry(() => import('./components/PandaLiveCallModal'));
const FounderPassModal = lazyWithRetry(() => import('./components/FounderPassModal'));
const NextMealRecommendationModal = lazyWithRetry(() => import('./components/NextMealRecommendationModal'));

export const isNewer = (newVer, oldVer) => {
  if (!oldVer) return true;
  if (newVer === oldVer) return false;
  const n = String(newVer).split('.').map(Number);
  const o = String(oldVer).split('.').map(Number);
  for (let i = 0; i < Math.max(n.length, o.length); i++) {
    const nVal = n[i] || 0;
    const oVal = o[i] || 0;
    if (nVal > oVal) return true;
    if (nVal < oVal) return false;
  }
  return false;
};

// 📢 Latest version with release notes configured in WhatsNew modal (only bump when major/feature notes are added)
export const LATEST_WHATSNEW_VERSION = '3.3.77';

const getLocalDateString = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function getAppQueryParams() {
  const searchParams = new URLSearchParams(window.location.search);
  const hash = window.location.hash || '';
  const hashParams = new URLSearchParams(hash.includes('?') ? hash.split('?')[1] : '');

  // Extract from liff.state if LINE LIFF encoded it
  let liffStateParams = new URLSearchParams();
  const liffState = searchParams.get('liff.state') || hashParams.get('liff.state');
  if (liffState) {
    try {
      const decodedState = decodeURIComponent(liffState);
      const queryString = decodedState.startsWith('?') ? decodedState.slice(1) : decodedState;
      liffStateParams = new URLSearchParams(queryString);
    } catch (e) {
      console.warn("Failed to parse liff.state:", e);
    }
  }

  const getParam = (key) => {
    return searchParams.get(key) || hashParams.get(key) || liffStateParams.get(key);
  };

  return {
    action: getParam('action'),
    name: getParam('name'),
    cal: getParam('cal'),
    pro: getParam('pro'),
    wat: getParam('wat') || getParam('water'),
    carbs: getParam('carbs'),
    fat: getParam('fat'),
    cmt: getParam('cmt') || getParam('comment'),
    gistId: getParam('gistId'),
    user: getParam('user') || getParam('userName'),
    tab: getParam('tab'),
    view: getParam('view'),
    page: getParam('page'),
    founder: getParam('founder'),
  };
}

const IncomingMealModal = ({ initialData, goals, onSave, onClose }) => {
  const isEn = getLanguage() === 'en';
  const [formData, setFormData] = useState({
    dish_name: initialData.dish_name || (isEn ? 'Meal' : '餐點'),
    calories: initialData.calories || 0,
    protein: initialData.protein || 0,
    carbs: initialData.carbs || 0,
    fat: initialData.fat || 0,
    water: initialData.water || 0,
    comment: initialData.comment || '',
    time: (() => {
      const now = new Date();
      const tzoffset = now.getTimezoneOffset() * 60000;
      return new Date(now - tzoffset).toISOString().slice(0, 16);
    })()
  });

  const [isRecalculating, setIsRecalculating] = useState(false);

  const handleRecalculateMeal = async () => {
    const name = (formData.dish_name || '').trim();
    if (!name) return;
    setIsRecalculating(true);
    try {
      const res = await analyzeFoodText(name, {
        calories: goals?.calories || 2000,
        protein: goals?.protein || 100
      }, getLanguage());
      if (res && res.calories !== undefined) {
        setFormData(prev => ({
          ...prev,
          calories: Number(res.calories) || prev.calories,
          protein: Number(res.protein) || prev.protein,
          carbs: Number(res.carbs) || prev.carbs,
          fat: Number(res.fat) || prev.fat,
          water: Number(res.water) || prev.water,
          comment: res.panda_comment || prev.comment
        }));
      }
    } catch (err) {
      console.error("Failed to recalculate meal:", err);
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    onSave(formData);
  };

  return createPortal(
    <div className="fixed inset-0 z-[600]">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/80 backdrop-blur-md" 
        onClick={onClose} 
      />
      <div className="fixed inset-0 flex items-center justify-center p-4 pointer-events-none">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative bg-white border-4 border-black rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-neo flex flex-col max-h-[90vh] pointer-events-auto"
        >
          {/* Header */}
          <div className="p-4 border-b-4 border-black flex items-center justify-between bg-accent/20">
            <div className="flex items-center gap-3">
              <div className="bg-black text-white p-2 rounded-xl text-xl">
                🍱
              </div>
              <div>
                <h3 className="font-black italic text-lg leading-none">{isEn ? 'Adjust LINE Meal' : 'LINE 辨識餐點微調'}</h3>
                <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mt-1">
                  {isEn ? 'Please review & adjust macros before saving' : '請確認並調整營養數值後儲存'}
                </p>
              </div>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full transition-colors">
              <X size={24} />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleFormSubmit} className="flex-1 flex flex-col overflow-hidden">
            <div className="overflow-y-auto p-5 space-y-4 flex-1 custom-scrollbar">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    {t('food_name')}
                  </label>
                  <button
                    type="button"
                    disabled={isRecalculating || !formData.dish_name.trim()}
                    onClick={handleRecalculateMeal}
                    className="text-[10px] font-black bg-white border-2 border-black px-2 py-0.5 rounded-lg shadow-neo-sm hover:bg-yellow-100 flex items-center gap-1 active:scale-95 disabled:opacity-50"
                    title={isEn ? "AI recalculates nutrition based on edited name" : "依修改後的品名由 AI 重新估算熱量與營養"}
                  >
                    {isRecalculating ? <Loader2 size={11} className="animate-spin text-black" /> : <Sparkles size={11} className="text-amber-500" />}
                    <span>{t('ai_recalculate_btn')}</span>
                  </button>
                </div>
                <input 
                  type="text" 
                  value={formData.dish_name}
                  onChange={(e) => setFormData({ ...formData, dish_name: e.target.value })}
                  className="w-full border-4 border-black p-3 rounded-2xl font-bold bg-zinc-50 focus:bg-white outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-rose-50/50 border-4 border-black p-2.5 rounded-2xl">
                  <label className="text-[10px] font-black uppercase tracking-widest text-rose-500 block mb-1">
                    🔥 {t('calories')}
                  </label>
                  <input 
                    type="number" 
                    value={formData.calories}
                    onChange={(e) => setFormData({ ...formData, calories: Number(e.target.value) || 0 })}
                    className="w-full border-2 border-black p-1.5 rounded-xl font-mono font-bold bg-white outline-none text-base"
                  />
                </div>
                <div className="bg-blue-50/50 border-4 border-black p-2.5 rounded-2xl">
                  <label className="text-[10px] font-black uppercase tracking-widest text-blue-500 block mb-1">
                    🥩 {t('protein')}
                  </label>
                  <input 
                    type="number" 
                    step="0.1"
                    value={formData.protein}
                    onChange={(e) => setFormData({ ...formData, protein: Number(e.target.value) || 0 })}
                    className="w-full border-2 border-black p-1.5 rounded-xl font-mono font-bold bg-white outline-none text-base"
                  />
                </div>
                <div className="bg-cyan-50/50 border-4 border-black p-2.5 rounded-2xl">
                  <label className="text-[10px] font-black uppercase tracking-widest text-cyan-600 block mb-1">
                    💧 {isEn ? 'Water' : '水分'} (ml)
                  </label>
                  <input 
                    type="number" 
                    value={formData.water}
                    onChange={(e) => setFormData({ ...formData, water: Number(e.target.value) || 0 })}
                    className="w-full border-2 border-black p-1.5 rounded-xl font-mono font-bold bg-white outline-none text-base"
                  />
                </div>
              </div>

              {goals?.show_carbs_fat && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-amber-50/50 border-4 border-black p-3 rounded-2xl">
                    <label className="text-[10px] font-black uppercase tracking-widest text-amber-600 block mb-1">
                      🍞 {t('carbs')} (g)
                    </label>
                    <input 
                      type="number" 
                      step="0.1"
                      value={formData.carbs}
                      onChange={(e) => setFormData({ ...formData, carbs: Number(e.target.value) || 0 })}
                      className="w-full border-2 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none text-lg"
                    />
                  </div>
                  <div className="bg-emerald-50/50 border-4 border-black p-3 rounded-2xl">
                    <label className="text-[10px] font-black uppercase tracking-widest text-emerald-600 block mb-1">
                      🥑 {t('fat')} (g)
                    </label>
                    <input 
                      type="number" 
                      step="0.1"
                      value={formData.fat}
                      onChange={(e) => setFormData({ ...formData, fat: Number(e.target.value) || 0 })}
                      className="w-full border-2 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none text-lg"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 block mb-1">
                  🕒 {isEn ? 'Meal Time' : '用餐時間'}
                </label>
                <input 
                  type="datetime-local" 
                  value={formData.time}
                  onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                  className="w-full border-4 border-black p-3 rounded-2xl font-bold bg-zinc-50 focus:bg-white outline-none"
                />
              </div>

              {formData.comment && (
                <div className="bg-accent border-4 border-black p-4 rounded-2xl relative overflow-hidden">
                  <div className="flex items-center gap-2 mb-1">
                    <Zap size={14} className="text-black" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-black/70">🐼 {isEn ? 'Panda Coach Comment' : '熊貓評語'}</span>
                  </div>
                  <p className="font-bold text-xs text-black/90 leading-relaxed">
                    {formData.comment}
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t-4 border-black flex gap-3 bg-zinc-50">
              <NeoButton 
                type="button" 
                variant="white" 
                className="flex-1 h-12 text-sm font-bold"
                onClick={onClose}
              >
                {t('cancel') || '取消'}
              </NeoButton>
              <NeoButton 
                type="submit" 
                variant="black" 
                className="flex-1 h-12 text-sm font-black italic"
              >
                💾 {isEn ? 'Save Meal' : '儲存餐點'}
              </NeoButton>
            </div>
          </form>
        </motion.div>
      </div>
    </div>,
    document.body
  );
};

const NamePromptModal = ({ onSave, isUpdate = false }) => {
  const [name, setName] = useState('');
  return createPortal(
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <motion.div 
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        className="bg-white border-4 border-black w-full max-w-sm rounded-[2.5rem] shadow-neo p-8 space-y-6"
      >
        <div className="text-center space-y-2">
          <div className="w-20 h-20 bg-accent border-4 border-black rounded-3xl mx-auto flex items-center justify-center text-4xl mb-4">🐼</div>
          <h2 className="text-2xl font-black italic tracking-tighter uppercase leading-tight">
            {t('name_prompt_title')}
          </h2>
          <p className="text-zinc-500 font-bold leading-relaxed text-sm">
            {isUpdate ? t('name_prompt_update_desc') : t('name_prompt_desc')}
          </p>
        </div>
        
        <input 
          type="text" 
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('name_placeholder')}
          className="w-full border-4 border-black p-4 rounded-2xl font-bold text-center bg-zinc-50 focus:bg-white transition-all outline-none"
          autoFocus
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && onSave(name.trim())}
        />

        <NeoButton 
          variant="black" 
          className="w-full h-16 text-lg"
          onClick={() => name.trim() && onSave(name.trim())}
          disabled={!name.trim()}
        >
          {t('name_confirm')}
        </NeoButton>
      </motion.div>
    </div>,
    document.body
  );
};

const LogDetailModal = ({ log, goals, onClose }) => {
  if (!log) return null;
  return createPortal(
    <div className="fixed inset-0 z-[600]">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/80 backdrop-blur-md" 
        onClick={onClose} 
      />
      <div className="fixed inset-0 flex items-center justify-center p-4 pointer-events-none">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative bg-white border-4 border-black rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-neo flex flex-col max-h-[90vh] pointer-events-auto"
        >
        {/* Header */}
        <div className="p-4 border-b-4 border-black flex items-center justify-between bg-accent/10">
          <div className="flex items-center gap-3">
            <div className="bg-black text-white p-2 rounded-xl">
              <Zap size={20} />
            </div>
            <div>
              <h3 className="font-black italic text-lg leading-none">{log.dish_name}</h3>
              <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mt-1">
                {new Date(log.timestamp).toLocaleString()}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full transition-colors">
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto p-4 space-y-6 flex-1 custom-scrollbar">
          {/* Image */}
          {log.image && (
            <div className="relative aspect-video rounded-3xl overflow-hidden border-4 border-black shadow-neo-sm">
              <img src={log.image} className="w-full h-full object-cover" alt={log.dish_name} />
            </div>
          )}

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-zinc-50 border-4 border-black p-4 rounded-3xl shadow-neo-sm">
              <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">{t('calories')}</div>
              <div className="text-2xl font-black italic">{log.calories} <span className="text-xs">kcal</span></div>
            </div>
            <div className="bg-zinc-50 border-4 border-black p-4 rounded-3xl shadow-neo-sm">
              <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">{t('protein')}</div>
              <div className="text-2xl font-black italic">{log.protein} <span className="text-xs">g</span></div>
            </div>
            {goals?.show_carbs_fat && (
              <>
                <div className="bg-zinc-50 border-4 border-black p-4 rounded-3xl shadow-neo-sm">
                  <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">{t('carbs')}</div>
                  <div className="text-2xl font-black italic">{log.carbs ?? 0} <span className="text-xs">g</span></div>
                </div>
                <div className="bg-zinc-50 border-4 border-black p-4 rounded-3xl shadow-neo-sm">
                  <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">{t('fat')}</div>
                  <div className="text-2xl font-black italic">{log.fat ?? 0} <span className="text-xs">g</span></div>
                </div>
              </>
            )}
          </div>

          {/* Advice Section */}
          <div className="bg-accent border-4 border-black p-5 rounded-[2.5rem] shadow-neo-sm relative overflow-hidden">
            <div className="relative z-10">
               <div className="flex items-center gap-2 mb-3">
                 <div className="bg-black text-white p-1 rounded-lg">
                   <Zap size={14} />
                 </div>
                 <span className="text-xs font-black uppercase tracking-widest">{t('panda_coach')} {t('advice')}</span>
               </div>
               <p className="font-black italic text-sm leading-relaxed text-black/80">
                 {log.advice || log.description || t('no_advice')}
               </p>
            </div>
            <div className="absolute -bottom-4 -right-4 opacity-10 pointer-events-none">
              <Zap size={120} className="text-black" />
            </div>
          </div>
        </div>
        
        {/* Footer */}
        <div className="p-4 border-t-4 border-black flex gap-3">
          <NeoButton 
            variant="black" 
            className="w-full h-14 text-lg font-black italic"
            onClick={onClose}
          >
            {t('close')}
          </NeoButton>
        </div>
      </motion.div>
    </div>
  </div>,
  document.body
);
};


const LogItem = ({ log, goals, isRecent, editingId, editValues, setEditValues, cancelEditing, saveEdit, startEditing, deleteLog, onAddToFavorite, onShowDetail }) => {
  const isEditing = editingId === log.id;
  const [showActions, setShowActions] = React.useState(false);
  const [isRecalculating, setIsRecalculating] = React.useState(false);
  const longPressTimer = React.useRef(null);
  const didLongPress = React.useRef(false);

  const handleRecalculateLog = async () => {
    const name = (editValues?.dish_name || '').trim();
    if (!name) return;
    setIsRecalculating(true);
    try {
      const res = await analyzeFoodText(name, {
        calories: goals?.calories || 2000,
        protein: goals?.protein || 100
      }, getLanguage());
      if (res && res.calories !== undefined) {
        setEditValues(prev => ({
          ...prev,
          calories: Number(res.calories) || prev.calories,
          protein: Number(res.protein) || prev.protein,
          carbs: Number(res.carbs) || prev.carbs,
          fat: Number(res.fat) || prev.fat,
          water: Number(res.water) || prev.water
        }));
      }
    } catch (err) {
      console.error("Failed to recalculate log nutrition:", err);
    } finally {
      setIsRecalculating(false);
    }
  };

  if (isEditing) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="p-4 border-4 border-black rounded-2xl bg-accent/10 space-y-3"
      >
        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">{t('food_name')}</label>
            <button
              type="button"
              disabled={isRecalculating || !editValues.dish_name.trim()}
              onClick={handleRecalculateLog}
              className="text-[10px] font-black bg-white border-2 border-black px-2 py-0.5 rounded-lg shadow-neo-sm hover:bg-yellow-100 flex items-center gap-1 active:scale-95 disabled:opacity-50"
              title={getLanguage() === 'en' ? "AI recalculates nutrition based on edited name" : "依修改後的品名由 AI 重新估算熱量與營養"}
            >
              {isRecalculating ? <Loader2 size={11} className="animate-spin text-black" /> : <Sparkles size={11} className="text-amber-500" />}
              <span>{t('ai_recalculate_btn')}</span>
            </button>
          </div>
          <input 
            type="text" 
            value={editValues.dish_name}
            onChange={(e) => setEditValues({ ...editValues, dish_name: e.target.value })}
            onFocus={(e) => e.target.select()}
            className="w-full border-4 border-black p-2 rounded-xl font-bold bg-white outline-none"
          />
        </div>

        {!goals?.show_carbs_fat ? (
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('calories')} (kcal)</label>
              <input 
                type="number" 
                value={editValues.calories}
                onChange={(e) => setEditValues({ ...editValues, calories: e.target.value })}
                onFocus={(e) => e.target.select()}
                className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
              />
            </div>
            <div className="flex-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('protein')} (g)</label>
              <input 
                type="number" 
                value={editValues.protein}
                onChange={(e) => setEditValues({ ...editValues, protein: e.target.value })}
                onFocus={(e) => e.target.select()}
                className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
              />
            </div>
            <div className="flex-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('water_unit')} (ml)</label>
              <input 
                type="number" 
                value={editValues.water}
                onChange={(e) => setEditValues({ ...editValues, water: e.target.value })}
                onFocus={(e) => e.target.select()}
                className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('calories')} (kcal)</label>
                <input 
                  type="number" 
                  value={editValues.calories}
                  onChange={(e) => setEditValues({ ...editValues, calories: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('water_unit')} (ml)</label>
                <input 
                  type="number" 
                  value={editValues.water}
                  onChange={(e) => setEditValues({ ...editValues, water: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('protein')} (g)</label>
                <input 
                  type="number" 
                  value={editValues.protein}
                  onChange={(e) => setEditValues({ ...editValues, protein: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('carbs')} (g)</label>
                <input 
                  type="number" 
                  value={editValues.carbs}
                  onChange={(e) => setEditValues({ ...editValues, carbs: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('fat')} (g)</label>
                <input 
                  type="number" 
                  value={editValues.fat}
                  onChange={(e) => setEditValues({ ...editValues, fat: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  className="w-full border-4 border-black p-2 rounded-xl font-mono font-bold bg-white outline-none"
                />
              </div>
            </div>
          </div>
        )}
      
      <div>
        <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">{t('category')}</label>
        <div className="flex bg-white border-4 border-black p-1 rounded-xl">
          {['breakfast', 'lunch', 'dinner', 'snack'].map(cat => (
            <button
              key={cat}
              onClick={() => setEditValues({ ...editValues, category: cat })}
              className={`flex-1 py-1 text-[10px] font-black uppercase tracking-tighter rounded-lg transition-all ${
                editValues.category === cat ? "bg-black text-white" : "text-zinc-400 hover:text-zinc-600"
              }`}
            >
              {t(cat)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button 
          onClick={cancelEditing}
          className="flex-1 bg-white border-4 border-black font-black py-2 rounded-xl hover:bg-gray-100 flex items-center justify-center gap-1"
        >
          <X size={16} /> {t('cancel')}
        </button>
        <button 
          onClick={() => saveEdit(log.id)}
          className="flex-1 bg-black text-white border-4 border-black font-black py-2 rounded-xl hover:bg-black/90 flex items-center justify-center gap-1"
        >
          <Check size={16} /> {t('save')}
        </button>
      </div>
    </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 10 }}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
      onClick={() => {
        if (didLongPress.current) { didLongPress.current = false; return; }
        setShowActions(!showActions);
      }}
      onTouchStart={() => {
        didLongPress.current = false;
        longPressTimer.current = setTimeout(() => {
          didLongPress.current = true;
          if (onAddToFavorite) onAddToFavorite(log);
        }, 600);
      }}
      onTouchEnd={() => { clearTimeout(longPressTimer.current); }}
      onTouchMove={() => { clearTimeout(longPressTimer.current); }}
      onContextMenu={(e) => { e.preventDefault(); }}
      className={`relative overflow-hidden flex flex-col p-2.5 border-4 border-black rounded-2xl bg-white hover:bg-zinc-50 transition-colors group cursor-pointer ${!isRecent ? 'opacity-80 grayscale-[0.5] hover:opacity-100 hover:grayscale-0' : ''}`}
    >
      <div className={`flex flex-col gap-1 w-full transition-all duration-300 ${showActions ? 'pr-[145px] opacity-40 blur-[1px]' : ''}`}>
        {/* Top Row: Time + Dish Name */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-black font-mono text-zinc-400 shrink-0">
            {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
          </span>
          <div className="font-black text-sm leading-tight truncate flex-1">{log.dish_name}</div>
        </div>

        {/* Bottom Row: Nutrients and Badges (Flex-wrap prevents cramping) */}
        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
          {log.calories > 0 && (
            <span className="text-[10px] font-black bg-accent px-1.5 py-0.5 rounded border border-black/10 shadow-neo-sm whitespace-nowrap">🔥{log.calories} kcal</span>
          )}
          {log.protein > 0 && (
            <span className="text-[10px] font-black text-white bg-black px-1.5 py-0.5 rounded shadow-neo-sm whitespace-nowrap">🍖{log.protein}g</span>
          )}
          {goals?.show_carbs_fat && log.carbs > 0 && (
            <span className="text-[10px] font-black bg-white text-[#d97706] border-2 border-black px-1.5 py-0.5 rounded shadow-neo-sm whitespace-nowrap">🍞{log.carbs}g</span>
          )}
          {goals?.show_carbs_fat && log.fat > 0 && (
            <span className="text-[10px] font-black bg-white text-[#e11d48] border-2 border-black px-1.5 py-0.5 rounded shadow-neo-sm whitespace-nowrap">🥑{log.fat}g</span>
          )}
          {log.water > 0 && (
            <span className="text-[10px] font-black text-black border-2 border-black px-1.5 py-0.5 rounded shadow-neo-sm whitespace-nowrap">🚰{log.water}ml</span>
          )}

          {log.category && log.dish_name && !log.dish_name.startsWith(t(log.category)) && (
            <span className="text-[8px] font-black uppercase tracking-tighter px-1.5 py-0.5 rounded-md bg-black text-white italic border border-black shrink-0">
              {t(log.category)}
            </span>
          )}

          {isValidLocation(log.location) && (
            <span className="text-[9px] font-bold text-zinc-400 flex items-center gap-0.5 truncate bg-zinc-50 px-1.5 py-0.5 rounded-lg border border-black/5">
              <MapPin size={8} />
              {(() => {
                try {
                  const cleanLoc = log.location.trim();
                  const parts = cleanLoc.split(' ');
                  if (!parts || parts.length === 0) return cleanLoc;
                  const citySub = parts[0]; 
                  return citySub && citySub.length > 3 ? citySub.substring(3) : (citySub || cleanLoc);
                } catch (e) {
                  return log.location;
                }
              })()}
            </span>
          )}
        </div>
      </div>

      <AnimatePresence>
        {showActions && (
          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="absolute inset-y-0 right-0 flex items-center gap-1.5 bg-accent border-l-4 border-black px-2 z-10"
          >
            <button 
              onClick={(e) => { e.stopPropagation(); startEditing(log); }}
              className="p-1.5 bg-white text-black hover:bg-black hover:text-white transition-all rounded-xl border-2 border-black shadow-neo-xs active:scale-90"
              title={t('edit')}
            >
              <Pencil size={15} />
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); deleteLog(log.id); }}
              className="p-1.5 bg-white text-black hover:bg-rose-500 hover:text-white hover:border-black transition-all rounded-xl border-2 border-black shadow-neo-xs active:scale-90"
              title={t('delete')}
            >
              <Trash2 size={15} />
            </button>
            {log.image && (
              <button 
                onClick={(e) => { e.stopPropagation(); onShowDetail(log); setShowActions(false); }}
                className="p-1.5 bg-white text-black hover:bg-black hover:text-white transition-all rounded-xl border-2 border-black shadow-neo-xs active:scale-90"
                title={t('details')}
              >
                <Info size={15} />
              </button>
            )}
            <button 
              onClick={(e) => { e.stopPropagation(); if (onAddToFavorite) onAddToFavorite(log); setShowActions(false); }}
              className="p-1.5 bg-white text-black hover:bg-black hover:text-white transition-all rounded-xl border-2 border-black shadow-neo-xs active:scale-90"
              title={t('added_to_favorites')}
            >
              <Star size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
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

const HeaderClock = React.memo(function HeaderClock({ lastLocation }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const dateStr = now.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/-/g, '/');
  const timeStr = now.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });

  return (
    <div className="bg-white border-2 border-black/80 px-1.5 sm:px-2 py-0.5 rounded-lg sm:rounded-xl font-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] flex flex-col items-end justify-center shrink-0 h-7 sm:h-8">
      <div className="text-[9.5px] sm:text-[11px] text-black whitespace-nowrap notranslate font-mono leading-tight" translate="no">
        <span className="hidden sm:inline">{dateStr} </span>
        <span>{timeStr}</span>
      </div>
      {isValidLocation(lastLocation) && (
        <div className="hidden sm:block text-[7.5px] text-zinc-500 font-bold truncate max-w-[95px] whitespace-nowrap leading-none mt-0.5">
          📍 {lastLocation}
        </div>
      )}
    </div>
  );
});

function App() {
  const isLineEntry = () => {
    const query = getAppQueryParams();
    return Boolean(query.userId || query.user || query.gistId || navigator.userAgent.includes('Line'));
  };

  const [summary, setSummary] = useState({ calories: 0, protein: 0, water: 0 });
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (isLineEntry()) return false;
    return !safeGetStorage('onboarding_seen');
  });
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [lastSeenVersionState, setLastSeenVersionState] = useState(() => safeGetStorage('last_seen_version'));
  const [goals, setGoals] = useState({ calories: 2000, protein: 100, water: 2500, fasting_enabled: false, fasting_start: '12:00', fasting_end: '20:00' });

  useEffect(() => {
    const handleOpenWhatsNew = () => setShowWhatsNew(true);
    window.addEventListener('open-whatsnew', handleOpenWhatsNew);

    // 📢 只要用戶尚未看過此版本的更新公告，且非首次新手導覽，便自動彈出一次！
    try {
      const seenId = safeGetStorage('seen_whatsnew_id');
      const isOnboarding = !safeGetStorage('onboarding_seen') && !isLineEntry();
      if (seenId !== CURRENT_WHATSNEW_ID && !isOnboarding) {
        console.log('[WhatsNew] Unread update card detected, displaying:', CURRENT_WHATSNEW_ID);
        setShowWhatsNew(true);
      }
    } catch (e) {}

    return () => window.removeEventListener('open-whatsnew', handleOpenWhatsNew);
  }, []);

  const [userName, setUserName] = useState(() => {
    const raw = safeGetStorage('line_user_name') || safeGetStorage('user_name') || '';
    const trimmed = String(raw).trim();
    return (trimmed === '?' || trimmed === 'undefined' || trimmed === 'null') ? '' : trimmed;
  });
  const [newVersionAvailable, setNewVersionAvailable] = useState(false);
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(88);

  // 🎖️ 創始支持者特權身分狀態
  const [isFounder, setIsFounder] = useState(() => {
    try {
      const q = getAppQueryParams();
      if (q.founder === 'true' || q.founder === '1') return true;
    } catch (e) {}
    return isFounderUser();
  });
  const [founderData, setFounderData] = useState(() => getFounderData());
  const [founderGlow, setFounderGlow] = useState(() => isFounderGlowEnabled());
  const [showFounderPassModal, setShowFounderPassModal] = useState(false);
  const [showMealRecommendationModal, setShowMealRecommendationModal] = useState(false);
  const [quickWaterToast, setQuickWaterToast] = useState(false);

  const handleQuickWater = async () => {
    try {
      const now = new Date();
      const timestamp = now.getTime();
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const twoMinutesAgo = timestamp - (2 * 60 * 1000);
      const lastWaterLog = await db.dietLogs.where('timestamp').above(twoMinutesAgo).filter(log => log.dish_name.includes(t('water'))).last();
      if (lastWaterLog) {
        const updatedWater = (Number(lastWaterLog.water) || 0) + 250;
        await db.dietLogs.update(lastWaterLog.id, { water: updatedWater, timestamp: timestamp });
        syncMealToCloud({ ...lastWaterLog, water: updatedWater, timestamp });
      } else {
        const waterLog = { dish_name: `🚰 ${t('water')}`, calories: 0, protein: 0, water: 250, date: localDate, timestamp: timestamp, location: null };
        await db.dietLogs.add(waterLog);
        syncMealToCloud(waterLog);
      }
      refreshData('fetch');
      setQuickWaterToast(true);
      setTimeout(() => setQuickWaterToast(false), 2000);
    } catch (err) {
      console.warn("Quick water log failed:", err);
    }
  };

  useEffect(() => {
    const handleFounderStatus = (e) => {
      setIsFounder(isFounderUser() || Boolean(e.detail?.isFounder));
      setFounderData(e.detail?.data ?? getFounderData());
    };
    const handleFounderGlow = (e) => {
      setFounderGlow(e.detail?.enabled ?? isFounderGlowEnabled());
    };
    const handleOpenFounderPass = () => setShowFounderPassModal(true);

    window.addEventListener('founder-status-updated', handleFounderStatus);
    window.addEventListener('founder-glow-updated', handleFounderGlow);
    window.addEventListener('open-founder-pass', handleOpenFounderPass);
    return () => {
      window.removeEventListener('founder-status-updated', handleFounderStatus);
      window.removeEventListener('founder-glow-updated', handleFounderGlow);
      window.removeEventListener('open-founder-pass', handleOpenFounderPass);
    };
  }, []);

  useEffect(() => {
    if (!headerRef.current) return;
    const updateHeight = () => {
      if (headerRef.current) {
        const rect = headerRef.current.getBoundingClientRect();
        setHeaderHeight(Math.max(rect.height, headerRef.current.offsetHeight));
      }
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(headerRef.current);
      return () => observer.disconnect();
    }
  }, [syncState, newVersionAvailable, isFounder, founderGlow]);

  useEffect(() => {
    const handleSyncStatus = (e) => {
      const status = e?.detail?.status;
      if (status) {
        setSyncState(status);
        if (status === 'synced' || status === 'error') {
          setTimeout(() => setSyncState('idle'), 2500);
        }
      }
    };
    const handleSyncComplete = () => {
      setSyncState('synced');
      setTimeout(() => setSyncState('idle'), 2500);
    };
    window.addEventListener('app-sync-status', handleSyncStatus);
    window.addEventListener('diet-sync-complete', handleSyncComplete);
    return () => {
      window.removeEventListener('app-sync-status', handleSyncStatus);
      window.removeEventListener('diet-sync-complete', handleSyncComplete);
    };
  }, []);

  const triggerManualSync = async () => {
    if (syncState === 'syncing') return;
    setSyncState('syncing');
    try {
      await refreshData('none');
      setSyncState('synced');
      setTimeout(() => setSyncState('idle'), 2200);
    } catch (e) {
      setSyncState('error');
      setTimeout(() => setSyncState('idle'), 2500);
    }
  };

  useEffect(() => {
    const handleNewVersion = () => setNewVersionAvailable(true);
    window.addEventListener('dd:new-version-available', handleNewVersion);
    return () => window.removeEventListener('dd:new-version-available', handleNewVersion);
  }, []);
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [favoriteUpdateTrigger, setFavoriteUpdateTrigger] = useState(0);
  const [incomingMeal, setIncomingMeal] = useState(null);
  const [currentLang, setCurrentLang] = useState(() => getLanguage());

  const checkIsLogRoute = () => {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const pathname = window.location.pathname || '';
    const query = getAppQueryParams();
    return (
      query.view === 'admin' || query.view === 'logs' || query.page === 'admin' || query.page === 'logs' ||
      hash === '#/admin' || hash === '#/logs' || hash.startsWith('#/admin') || hash.startsWith('#/logs') ||
      search.includes('view=admin') || search.includes('view=logs') || search.includes('page=admin') || search.includes('page=logs') ||
      pathname.endsWith('/admin') || pathname.endsWith('/logs')
    );
  };

  const [currentView, setCurrentView] = useState(() => checkIsLogRoute() ? 'logs' : 'main');

  useEffect(() => {
    try {
      sessionStorage.removeItem('chunk_reload_count');
    } catch (e) {}
    const handleRouteChange = () => {
      setCurrentView(checkIsLogRoute() ? 'logs' : 'main');
    };
    const handleOpenAdminLogs = () => setCurrentView('logs');
    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('open-admin-logs', handleOpenAdminLogs);
    return () => {
      window.removeEventListener('hashchange', handleRouteChange);
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('open-admin-logs', handleOpenAdminLogs);
    };
  }, []);

  // 🐼 動態切換 Admin 與一般介面 Favicon
  useEffect(() => {
    updateAppFavicon(currentView === 'logs');
  }, [currentView]);

  const toggleLanguage = async () => {
    const nextLang = currentLang === 'en' ? 'zh' : 'en';
    setLanguage(nextLang);
    setCurrentLang(nextLang);
    try {
      await db.settings.put({ key: 'app_language', value: nextLang });
    } catch (e) {}
    setAdvice('');
    await refreshData('none');

    syncLanguageToCloud(nextLang);
  };

  useEffect(() => {
    const initLiffAndQueryParams = async () => {
      try {
        const query = getAppQueryParams() || {};

        // 🎖️ Handle query founder param (for testing and direct VIP link)
        if (query.founder === '1' || query.founder === 'true') {
          setFounderStatus(true);
          setIsFounder(true);
        } else if (query.founder === '0' || query.founder === 'false') {
          setFounderStatus(false);
          setIsFounder(false);
        }

        // 🎖️ 即時校驗雲端創始支持者特權身分 (防止本地快取遺失或跨裝置未同步)
        const curUser = safeGetStorage('user_name') || safeGetStorage('line_user_name') || query.name || query.user || '';
        const curId = safeGetStorage('line_user_id') || safeGetStorage('client_id') || '';
        if (curUser || curId) {
          checkFounderStatusFromCloud(curId, curUser).catch(() => {});
        }

      // 1. Handle incoming meal edit from LINE Bot
      if (query.action === 'editMeal' || query.cal || query.pro || query.wat) {
        setIncomingMeal({
          dish_name: query.name || '餐點',
          calories: Number(query.cal) || 0,
          protein: Number(query.pro) || 0,
          water: Number(query.wat) || 0,
          carbs: Number(query.carbs) || 0,
          fat: Number(query.fat) || 0,
          comment: query.cmt || ''
        });
      } else if (query.name && !query.user) {
        // If not editing a meal, treat query.name as username login only if line_user_name is not already set
        if (!safeGetStorage('line_user_name')) {
          safeSetStorage('user_name', query.name);
          setUserName(query.name);
          console.log(`📥 Set username from URL query: ${query.name}`);
        }
      }

      if (query.user && !query.user.startsWith('U') && !/^[0-9a-fA-F]{20,40}$/.test(query.user)) {
        if (!safeGetStorage('line_user_name')) {
          safeSetStorage('user_name', query.user);
          setUserName(query.user);
        }
      }

      // 1.5 Handle direct tab navigation from LINE LIFF URL (e.g. ?tab=feedback or ?tab=goals)
      const validSettingsTabs = ['profile', 'goals', 'fasting', 'data', 'feedback', 'appinfo'];
      if (query.tab && validSettingsTabs.includes(query.tab)) {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('open-settings', { detail: { tab: query.tab } }));
        }, 300);
      }

      // 1.6 深度連結極速滑動 (如點擊體重趨勢或排便卡片，DOM 就緒第一時間立即平滑滑動，不延遲等待後續 Gist/LIFF 網路請求)
      if (query.tab === 'weight' || query.tab === 'poop') {
        let attempts = 0;
        const tryScroll = () => {
          const el = document.getElementById('weight-tracker');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } else if (attempts < 20) {
            attempts++;
            setTimeout(tryScroll, 50);
          }
        };
        setTimeout(tryScroll, 50);
      }

      // Check stored language preference from local db
      try {
        const storedLang = await db.settings.get('app_language');
        if (storedLang && storedLang.value) {
          setLanguage(storedLang.value);
          setCurrentLang(storedLang.value);
        }
      } catch (e) {}

      // 2. Initialize LINE LIFF
      let profile = null;
      try {
        profile = await liffService.init();
        if (profile) {
          if (profile.displayName) {
            safeSetStorage('line_user_name', profile.displayName);
            safeSetStorage('user_name', profile.displayName);
            setUserName(profile.displayName);
          }
          safeSetStorage('onboarding_seen', 'true');
          setShowOnboarding(false);
          setShowNamePrompt(false);

          if (profile.userId) {
            safeSetStorage('line_user_id', profile.userId);
          }
        }
      } catch (err) {
        console.error("Failed to initialize LIFF in App startup:", err);
      }

      // 🛡️ [自癒修復：防止歷史共用 Gist 污染]
      const isRealLineUser = Boolean(
        (profile?.userId && profile.userId.startsWith('U')) ||
        (safeGetStorage('line_user_id') && safeGetStorage('line_user_id').startsWith('U'))
      );
      let localGist = safeGetStorage('gist_backup_id') || query.gistId || '';
      const isContaminatedGist = localGist === '125fcc2939ed2c79237d928d5d92e046';

      if (!isRealLineUser && isContaminatedGist) {
        const localCalVal = (await db.settings.get('calorie_goal'))?.value;
        // 若訪客熱量並非 1500（例如自訂了 1111）或無自備 GitHub 授權，代表是被先前漏洞誤綁共用 Gist
        if (Number(localCalVal) !== 1500 || !safeGetStorage('github_pat')) {
          console.warn("🚨 [自癒修復] 偵測到訪客裝置誤綁共用 Gist ID，立即自動解綁並清理混入之雲端紀錄...");
          safeRemoveStorage('gist_backup_id');
          localStorage.removeItem('gist_backup_id');
          localGist = '';
          try {
            const contaminatedLogs = await db.dietLogs.where('source').equals('LINE_BOT').toArray();
            if (contaminatedLogs.length > 0) {
              for (const cl of contaminatedLogs) {
                await db.dietLogs.delete(cl.id);
              }
              console.log(`🧹 [自癒修復] 已為訪客自動清理 ${contaminatedLogs.length} 筆混入之他人紀錄！`);
            }
          } catch (cleanErr) {
            console.warn("自癒清除紀錄時發生非致命錯誤:", cleanErr);
          }
        }
      }

      // 3. Realtime Synchronize with Google Apps Script Backend (LINE Bot sync)
      const rawParamUser = query.userId || query.user || '';
      const verifiedParamUser = (rawParamUser && rawParamUser.startsWith('U'))
        ? (isRealLineUser ? rawParamUser : '') // 🛡️ 拒絕未經 LINE 授權之外部訪客冒用 U 開頭之原生 LINE 帳號 ID
        : rawParamUser;

      const effectiveUserId = profile?.userId || safeGetStorage('line_user_id') || verifiedParamUser || getOrCreateClientId();
      const GAS_URL = 'https://script.google.com/macros/s/AKfycbxmQC8f0NxOKRAIuLTSTVC-Vinf9lmU0cnb1akR5oKUEYD-3h7XjFV8Zm_LPkv_kdQo/exec';

      if (effectiveUserId) {
        setSyncState('syncing');
        try {
          const localCal = (await db.settings.get('calorie_goal'))?.value;
          const localPro = (await db.settings.get('protein_goal'))?.value;
          const localWat = (await db.settings.get('water_goal'))?.value;

          const currentUserName = userName || safeGetStorage('user_name') || safeGetStorage('line_user_name') || '';
          const queryParams = new URLSearchParams({
            action: 'getLogs',
            userId: effectiveUserId
          });
          if (currentUserName) {
            queryParams.append('userName', currentUserName);
            queryParams.append('caller', currentUserName);
          }
          if (localGist) queryParams.append('gistId', localGist);
          if (localCal) queryParams.append('cal', localCal);
          if (localPro) queryParams.append('pro', localPro);
          if (localWat) queryParams.append('wat', localWat);
          if (isRealLineUser && liffService.getIDToken()) {
            queryParams.append('idToken', liffService.getIDToken());
          }

          const res = await fetch(`${GAS_URL}?${queryParams.toString()}`);
          if (res.ok) {
            const gasData = await res.json();
            if (gasData.gistId) {
              // 🛡️ 防串資料防護：只有 LINE 驗證用戶或本地已具備該 Gist ID 時才允許繼承
              if (isRealLineUser || (localGist && localGist === gasData.gistId)) {
                safeSetStorage('gist_backup_id', gasData.gistId);
              } else {
                console.warn("🛡️ [安全防護] 拒絕非 LINE 驗證訪客自動繼承後端 Gist ID:", gasData.gistId);
              }
            }
            if (gasData.lineUserName || gasData.userName) {
              if (isRealLineUser) {
                const unifiedName = gasData.lineUserName || gasData.userName;
                safeSetStorage('user_name', unifiedName);
                if (gasData.lineUserName) safeSetStorage('line_user_name', gasData.lineUserName);
                setUserName(unifiedName);
                console.log(`👤 [GAS Sync] 從 LINE 後端同步統一使用者名稱: ${unifiedName}`);
              }
            }
            if (gasData.goals) {
              const hasLocalCal = !!localCal;
              if (isRealLineUser || !hasLocalCal) {
                const cal = Number(gasData.goals.calories) || 2000;
                const pro = Number(gasData.goals.protein) || 100;
                const wat = Number(gasData.goals.water) || 2500;

                await db.settings.put({ key: 'calorie_goal', value: cal });
                await db.settings.put({ key: 'protein_goal', value: pro });
                await db.settings.put({ key: 'water_goal', value: wat });

                setGoals(prev => ({
                  ...prev,
                  calories: cal,
                  protein: pro,
                  water: wat
                }));
                console.log(`📥 [Goals Sync] 成功從 LINE/雲端同步體態目標: ${cal}卡 / ${pro}g蛋 / ${wat}ml水`);
              }
            }

            // ⭐ 常用餐點雲端雙向對齊同步 (支援跨裝置刪除、新增與數值同步)
            if (gasData.favorites && Array.isArray(gasData.favorites)) {
              const localFavs = await db.favorites.toArray();
              const remoteFavMap = new Map();
              gasData.favorites.forEach((f, idx) => {
                if (f && f.dish_name) {
                  remoteFavMap.set(f.dish_name.trim(), { ...f, order: idx });
                }
              });

              let hasFavChanges = false;

              // 🗑️ 刪除同步：若遠端已刪除某常用餐點，本機亦自動同步刪除 (徹底解決已刪除常用跨裝置無法同步的問題)
              if (gasData.favorites.length > 0 || safeGetStorage('has_cloud_favorites_synced')) {
                for (const lFav of localFavs) {
                  const lName = (lFav.dish_name || '').trim();
                  if (lName && !remoteFavMap.has(lName)) {
                    await db.favorites.delete(lFav.id);
                    hasFavChanges = true;
                    console.log(`🗑️ [Favorites Sync] 偵測到遠端已刪除常用，本機同步移除: ${lName}`);
                  }
                }
              }

              // 📥 新增與更新同步：將遠端最新項目與數值寫入本機
              const updatedLocalFavs = await db.favorites.toArray();
              const localFavMap = new Map();
              updatedLocalFavs.forEach(f => {
                if (f && f.dish_name) localFavMap.set(f.dish_name.trim(), f);
              });

              for (const [rName, rFav] of remoteFavMap.entries()) {
                const existing = localFavMap.get(rName);
                if (!existing) {
                  await db.favorites.add({
                    dish_name: rFav.dish_name,
                    calories: Number(rFav.calories) || 0,
                    protein: Number(rFav.protein) || 0,
                    water: Number(rFav.water) || 0,
                    carbs: Number(rFav.carbs) || 0,
                    fat: Number(rFav.fat) || 0,
                    description: rFav.description || ''
                  });
                  hasFavChanges = true;
                } else {
                  // 比對數值是否在其他裝置被修改
                  if (
                    existing.calories !== Number(rFav.calories || 0) ||
                    existing.protein !== Number(rFav.protein || 0) ||
                    existing.water !== Number(rFav.water || 0) ||
                    existing.carbs !== Number(rFav.carbs || 0) ||
                    existing.fat !== Number(rFav.fat || 0)
                  ) {
                    await db.favorites.update(existing.id, {
                      calories: Number(rFav.calories) || 0,
                      protein: Number(rFav.protein) || 0,
                      water: Number(rFav.water) || 0,
                      carbs: Number(rFav.carbs) || 0,
                      fat: Number(rFav.fat) || 0
                    });
                    hasFavChanges = true;
                  }
                }
              }

              // 初次連線時：若遠端為空且本機有既有常用餐點，才進行初次上傳備份
              if (gasData.favorites.length === 0 && localFavs.length > 0 && !safeGetStorage('has_cloud_favorites_synced')) {
                for (const mFav of localFavs) {
                  try {
                    syncAddFavorite(mFav);
                  } catch (e) {}
                }
              }

              safeSetStorage('has_cloud_favorites_synced', 'true');

              if (hasFavChanges) {
                setFavoriteUpdateTrigger(prev => prev + 1);
              }
              console.log(`⭐ [Favorites Sync] 常用餐點同步完成（遠端共 ${gasData.favorites.length} 筆，已對齊刪除與更新）`);
            }

            if (gasData.status === 'ok' && Array.isArray(gasData.todayLogs)) {
              const lineTodayLogs = gasData.todayLogs;
              const todayStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Taipei' }).replace(/\//g, '-');
              const localLogs = await db.dietLogs.toArray();
              const localTodayLogs = localLogs.filter(l => l.date === todayStr);
              let hasChanges = false;

              // 🗑️ 刪除同步：如果今天某筆 LINE 紀錄在遠端被刪除，本機也自動移除
              for (const localLog of localTodayLogs) {
                if (localLog.source === 'LINE_BOT') {
                  const existsInRemote = lineTodayLogs.some(rl => 
                    rl.dish_name === localLog.dish_name && (Number(rl.calories) === Number(localLog.calories) || rl.time === localLog.time)
                  );
                  if (!existsInRemote) {
                    await db.dietLogs.delete(localLog.id);
                    hasChanges = true;
                    console.log(`🗑️ [Sync Delete] 移除已在 LINE 刪除的餐點: ${localLog.dish_name}`);
                  }
                }
              }

              // 📥 新增/更新同步：將 LINE 端的最新紀錄寫入本機
              for (const lineLog of lineTodayLogs) {
                const isLineWater = lineLog.dish_name && (lineLog.dish_name.includes('水') || lineLog.dish_name.includes('water'));
                const existing = localTodayLogs.find(l => {
                  if (l.date !== lineLog.date) return false;
                  if (lineLog.id && l.id && String(l.id) === String(lineLog.id)) return true;
                  if (isLineWater && l.dish_name && (l.dish_name.includes('水') || l.dish_name.includes('water'))) {
                    if (l.time && lineLog.time && l.time === lineLog.time) return true;
                    if (l.timestamp && lineLog.timestamp && Math.abs(l.timestamp - lineLog.timestamp) < 5 * 60 * 1000) return true;
                    return true;
                  }
                  return (l.dish_name === lineLog.dish_name || (l.time && lineLog.time && l.time === lineLog.time));
                });

                if (existing) {
                  if (existing.calories !== lineLog.calories || existing.protein !== lineLog.protein || existing.water !== lineLog.water || existing.carbs !== lineLog.carbs || existing.fat !== lineLog.fat) {
                    await db.dietLogs.update(existing.id, {
                      dish_name: lineLog.dish_name,
                      calories: Number(lineLog.calories) || 0,
                      protein: Number(lineLog.protein) || 0,
                      carbs: Number(lineLog.carbs) || 0,
                      fat: Number(lineLog.fat) || 0,
                      water: Number(lineLog.water) || 0,
                      comment: lineLog.comment || existing.comment
                    });
                    hasChanges = true;
                  }
                } else {
                  await db.dietLogs.add({
                    date: lineLog.date,
                    time: lineLog.time || new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' }),
                    dish_name: lineLog.dish_name,
                    calories: Number(lineLog.calories) || 0,
                    protein: Number(lineLog.protein) || 0,
                    carbs: Number(lineLog.carbs) || 0,
                    fat: Number(lineLog.fat) || 0,
                    water: Number(lineLog.water) || 0,
                    comment: lineLog.comment || '',
                    timestamp: lineLog.id || Date.now(),
                    source: 'LINE_BOT'
                  });
                  hasChanges = true;
                }
              }

              if (hasChanges) {
                console.log("📥 [GAS Sync] 雙向同步最新紀錄（包含增刪改）完成。");
                await refreshData('none');
              }
            }

            // ⚖️ 體重紀錄同步 (GAS ➔ Web)
            if (Array.isArray(gasData.weightLogs) && gasData.weightLogs.length > 0) {
              try {
                const localWeights = await db.weightLogs.toArray();
                const localWeightDates = new Set(localWeights.map(w => w.date));
                let weightAdded = false;
                for (const rw of gasData.weightLogs) {
                  if (rw.date && !localWeightDates.has(rw.date)) {
                    await db.weightLogs.add({
                      weight: Number(rw.weight),
                      date: rw.date,
                      timestamp: Number(rw.timestamp) || new Date(rw.date).getTime()
                    });
                    localWeightDates.add(rw.date);
                    weightAdded = true;
                  }
                }
                if (weightAdded) {
                  console.log("⚖️ [GAS Sync] 體重紀錄同步完成");
                }
              } catch (wErr) {
                console.warn("[Weight Sync] 同步體重失敗:", wErr);
              }
            }

            // 💩 排便打卡紀錄同步 (GAS ➔ Web)
            if (Array.isArray(gasData.poopLogs) && gasData.poopLogs.length > 0) {
              try {
                let localPoops = [];
                try {
                  localPoops = await db.poopLogs.toArray();
                } catch (pe) {}
                const localPoopTimes = new Set(localPoops.map(p => p.timestamp));
                let poopAdded = false;
                for (const rp of gasData.poopLogs) {
                  const pTime = Number(rp.timestamp);
                  if (pTime && !localPoopTimes.has(pTime)) {
                    try {
                      await db.poopLogs.add({
                        timestamp: pTime
                      });
                      localPoopTimes.add(pTime);
                      poopAdded = true;
                    } catch (pe) {}
                  }
                }
                if (poopAdded) {
                  console.log("💩 [GAS Sync] 排便紀錄同步完成");
                }
              } catch (pErr) {
                console.warn("[Poop Sync] 同步排便失敗:", pErr);
              }
            }

            // 🎖️ 創始支持者特權身分同步 (GAS ➔ Web)
            if (typeof gasData.isFounder !== 'undefined') {
              setFounderStatus(Boolean(gasData.isFounder), gasData.founderData || null);
            }

            window.dispatchEvent(new CustomEvent('diet-sync-complete'));
            setSyncState('synced');
            setTimeout(() => setSyncState('idle'), 2500);
          } else {
            setSyncState('idle');
          }
        } catch (gasErr) {
          console.log("[GAS Sync] Skipped:", gasErr.message);
          setSyncState('idle');
        }
      }

      // 4. Historical Gist Sync (if Gist ID is available)
      const storedGist = safeGetStorage('gist_backup_id');
      // 🛡️ 僅在真實 LINE 原生用戶環境下才自動採用 URL 傳入的 gistId，避免匿名訪客因惡意連結 (?gistId=...) 遭覆寫本地資料 (Session Fixation 防護)
      const effectiveGistId = (query.gistId && isRealLineUser) ? query.gistId : storedGist;
      if (effectiveGistId) {
        if (query.gistId && isRealLineUser) {
          safeSetStorage('gist_backup_id', query.gistId);
        }
        try {
          const cloudData = await downloadFromGist(effectiveGistId);
          if (cloudData) {
            // 👤 雲端 Gist 使用者名稱統一邏輯：
            // 優先統一為 LINE 名稱（LIFF profile > Gist 記錄的 line_user_name > Gist 記錄的 user_name）
            const isGist = (s) => s && (/^[0-9a-fA-F]{20,40}$/.test(String(s).trim()) || /^gist[-_]/i.test(String(s).trim()));
            const rawAuthoritativeName = profile?.displayName || cloudData.localStorage?.line_user_name || cloudData.localStorage?.user_name;
            const authoritativeName = (rawAuthoritativeName && !isGist(rawAuthoritativeName)) ? rawAuthoritativeName : '';
            if (authoritativeName) {
              safeSetStorage('user_name', authoritativeName);
              safeSetStorage('line_user_name', cloudData.localStorage?.line_user_name || profile?.displayName || authoritativeName);
              setUserName(authoritativeName);
              console.log(`👤 [Gist 同步] 使用者名稱強制統一為 LINE/雲端名稱: ${authoritativeName}`);
            } else {
              const rawFallback = safeGetStorage('line_user_name') || (!query.user?.startsWith('U') && !isGist(query.user || '') ? query.user : '') || query.name;
              const lineFallback = (rawFallback && !isGist(rawFallback)) ? rawFallback : '';
              if (lineFallback) {
                safeSetStorage('user_name', lineFallback);
                setUserName(lineFallback);
              }
            }

            // 同步雲端目標設定
            if (cloudData.settings && Array.isArray(cloudData.settings)) {
              for (const s of cloudData.settings) {
                if (s.key && s.value !== undefined) {
                  await db.settings.put(s);
                }
              }
              const cal = await db.settings.get('calorie_goal');
              const pro = await db.settings.get('protein_goal');
              const wat = await db.settings.get('water_goal');
              if (cal || pro || wat) {
                setGoals(prev => ({
                  ...prev,
                  calories: cal ? cal.value : prev.calories,
                  protein: pro ? pro.value : prev.protein,
                  water: wat ? wat.value : prev.water
                }));
              }
            }

            // 同步雲端常用庫 (完全對齊同步：保留最新排序、更新數值並刪除遠端已移除之項目)
            if (cloudData.favorites && Array.isArray(cloudData.favorites)) {
              const localFavs = await db.favorites.toArray();
              if (cloudData.favorites.length > 0) {
                await db.transaction('rw', db.favorites, async () => {
                  await db.favorites.clear();
                  await db.favorites.bulkAdd(cloudData.favorites.map(({ id, ...rest }) => ({
                    dish_name: rest.dish_name,
                    calories: Number(rest.calories) || 0,
                    protein: Number(rest.protein) || 0,
                    water: Number(rest.water) || 0,
                    carbs: Number(rest.carbs) || 0,
                    fat: Number(rest.fat) || 0,
                    description: rest.description || ''
                  })));
                });
                setFavoriteUpdateTrigger(prev => prev + 1);
              } else if (cloudData.favorites.length === 0 && localFavs.length > 0) {
                if (!cloudData.dietLogs || cloudData.dietLogs.length === 0) {
                  if (effectiveGistId) {
                    uploadToGist({
                      dietLogs: (await db.dietLogs.toArray()).map(({ image, ...rest }) => rest),
                      weightLogs: await db.weightLogs.toArray(),
                      settings: await db.settings.toArray(),
                      favorites: localFavs
                    }, effectiveGistId).catch(() => {});
                  }
                } else {
                  await db.favorites.clear();
                  setFavoriteUpdateTrigger(prev => prev + 1);
                }
              }
            }

            // 同步雲端飲食歷史
            if (cloudData.dietLogs && cloudData.dietLogs.length > 0) {
              const localLogs = await db.dietLogs.toArray();
              const localKeySet = new Set(localLogs.map(l => `${l.date}_${l.dish_name}_${l.calories}`));

              const newLogs = cloudData.dietLogs
                .filter(cl => !localKeySet.has(`${cl.date}_${cl.dish_name}_${cl.calories}`))
                .map(({ id, ...rest }) => rest);

              if (newLogs.length > 0) {
                await db.dietLogs.bulkAdd(newLogs);
              }
            }

            // 同步雲端體重歷史
            if (cloudData.weightLogs && Array.isArray(cloudData.weightLogs) && cloudData.weightLogs.length > 0) {
              try {
                const localWeights = await db.weightLogs.toArray();
                const localWeightDates = new Set(localWeights.map(w => w.date));
                const newWeights = cloudData.weightLogs.filter(w => !localWeightDates.has(w.date));
                if (newWeights.length > 0) {
                  await db.weightLogs.bulkAdd(newWeights.map(({ id, ...rest }) => rest));
                }
              } catch (we) {}
            }

            // 同步雲端排便歷史
            if (cloudData.poopLogs && Array.isArray(cloudData.poopLogs) && cloudData.poopLogs.length > 0) {
              try {
                let localPoops = [];
                try { localPoops = await db.poopLogs.toArray(); } catch(e){}
                const localPoopTimes = new Set(localPoops.map(p => p.timestamp));
                const newPoops = cloudData.poopLogs.filter(p => !localPoopTimes.has(p.timestamp));
                if (newPoops.length > 0) {
                  await db.poopLogs.bulkAdd(newPoops.map(({ id, ...rest }) => rest));
                }
              } catch(pe) {}
            }

            window.dispatchEvent(new CustomEvent('diet-sync-complete'));
            await refreshData('none');
          }
        } catch (syncErr) {
          console.log("[Gist] Auto-sync skipped:", syncErr.message);
        }
      }


      // Clean up URL parameters so they don't stay in the address bar, while preserving the active route / hash (e.g. #/admin)
      const currentHash = window.location.hash || '';
      const isLogView = checkIsLogRoute();
      if (window.location.search || (currentHash && currentHash.includes('?'))) {
        const targetHash = isLogView ? (currentHash.startsWith('#/admin') || currentHash.startsWith('#/logs') ? currentHash : '#/admin') : currentHash;
        // adminToken 不可在此清掉：後台元件 lazy 載入，兌換前清掉會跳登入頁
        const keepToken = new URLSearchParams(window.location.search).get('adminToken');
        const cleanUrl = window.location.origin + window.location.pathname +
          (keepToken ? '?view=admin&adminToken=' + encodeURIComponent(keepToken) : '') + targetHash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch (err) {
      console.warn("⚠️ [initLiffAndQueryParams] Non-fatal error during startup query parsing:", err);
    }
    };

    initLiffAndQueryParams().catch(err => {
      console.warn("⚠️ [initLiffAndQueryParams] Uncaught rejection handled:", err);
    });
  }, []);

  const handleSaveIncomingMeal = async (mealData) => {
    try {
      const logDateObj = new Date(mealData.time);
      const localDate = `${logDateObj.getFullYear()}-${String(logDateObj.getMonth() + 1).padStart(2, '0')}-${String(logDateObj.getDate()).padStart(2, '0')}`;
      const timestamp = logDateObj.getTime();

      const newLog = {
        date: localDate,
        dish_name: mealData.dish_name,
        calories: Number(mealData.calories) || 0,
        protein: Number(mealData.protein) || 0,
        water: Number(mealData.water) || 0,
        carbs: Number(mealData.carbs) || 0,
        fat: Number(mealData.fat) || 0,
        comment: mealData.comment || '',
        advice: mealData.comment || '',
        timestamp: timestamp,
        source: 'LINE_EDIT'
      };

      await db.dietLogs.add(newLog);
      
      // If Gist is available, trigger backup
      const gistId = getCurrentGistId();
      if (gistId) {
        try {
          const allDietLogs = await db.dietLogs.toArray();
          const allWeightLogs = await db.weightLogs.toArray();
          let allPoopLogs = [];
          try { allPoopLogs = await db.poopLogs.toArray(); } catch (pe) {}
          const allSettings = await db.settings.toArray();
          const allFavorites = await db.favorites.toArray();
          await uploadToGist({
            dietLogs: allDietLogs,
            weightLogs: allWeightLogs,
            poopLogs: allPoopLogs,
            settings: allSettings,
            favorites: allFavorites
          });
        } catch (e) {
          console.warn("Auto-upload to Gist on meal save skipped/failed:", e);
        }
      }

      setIncomingMeal(null);
      await refreshData('diet');

      // 📲 若在 LINE 內開啟，發送確認訊息回聊天室並自動關閉 LIFF 視窗
      if (liffService.isInClient()) {
        await liffService.sendMealMessageAndClose(newLog);
      }
    } catch (err) {
      console.error("Failed to save incoming meal:", err);
      alert((currentLang === 'en' ? 'Save failed: ' : '儲存失敗: ') + err.message);
    }
  };

  useEffect(() => {
    // If onboarding is seen but no name is set, it's an existing user who needs a name update prompt
    if (safeGetStorage('onboarding_seen') === 'true' && !userName) {
      setShowNamePrompt(true);
    }
  }, [userName]);

  const handleNameSave = (name) => {
    safeSetStorage('user_name', name);
    setUserName(name);
    setShowNamePrompt(false);
  };
  
  const handleOnboardingComplete = (enteredName) => {
    safeSetStorage('onboarding_seen', 'true');
    safeSetStorage('seen_whatsnew_id', CURRENT_WHATSNEW_ID); // 標記已看，避免新手進入後被打斷
    safeSetStorage('last_seen_version', APP_VERSION);
    const finalName = (enteredName && String(enteredName).trim()) || safeGetStorage('user_name') || '';
    if (finalName) safeSetStorage('user_name', finalName);
    setUserName(finalName);
    setShowOnboarding(false);
  };
  
  // Force reload on version change to clear cache
  useEffect(() => {
    const checkVersion = async () => {
      // 🚀 CRITICAL: Do not reload if we are in the middle of AI analysis or if user is actively typing
      const isAnalyzing = document.body.classList.contains('ai-analyzing');
      const isTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if (isAnalyzing || isTyping) {
        console.log("Activity in progress, delaying version check reload.");
        return;
      }

      try {
        // 抓取 version.json，優先嘗試相對路徑以相容開發環境
        const response = await fetch(`./version.json?t=${Date.now()}`, {
          cache: 'no-store'
        });
        const data = await response.json();
        const remoteVersion = data.version;

        if (remoteVersion && remoteVersion !== APP_VERSION) {
          console.log(`[VersionCheck] Mismatch! Remote: ${remoteVersion}, Local: ${APP_VERSION}`);

          const reloadKey = `reload_count_${remoteVersion}`;
          const currentAttempts = Number(safeGetStorage(reloadKey) || 0);

          if (currentAttempts >= 2) {
            console.log(`Already attempted reload twice for version ${remoteVersion}, skipping to avoid loop.`);
          } else {
            console.log(`Attempting reload for version ${remoteVersion} (attempt ${currentAttempts + 1}/2)...`);
            safeSetStorage(reloadKey, String(currentAttempts + 1));
            
            // 1. Clear Service Worker caches if possible
            if ('caches' in window) {
              try {
                const cacheNames = await caches.keys();
                await Promise.all(cacheNames.map(name => caches.delete(name)));
              } catch (e) {
                console.warn('Failed clearing caches in checkVersion:', e);
              }
            }

            // 2. Unregister Service Workers completely
            if ('serviceWorker' in navigator) {
              try {
                const registrations = await navigator.serviceWorker.getRegistrations();
                for (let registration of registrations) {
                  await registration.unregister();
                }
              } catch (e) {
                console.warn('Failed unregistering service workers in checkVersion:', e);
              }
            }

            // 3. Clear stale AI model fallback state
            safeRemoveStorage('ai_fallback_date');
            safeRemoveStorage('ai_fallback_model');
             
            // 4. Final Hard Reload with timestamp cache-buster and location.replace to break out of iOS bfcache/disk cache
            const isLogView = checkIsLogRoute();
            const currentHash = window.location.hash || (isLogView ? '#/admin' : '');
            const searchParams = new URLSearchParams(window.location.search);
            searchParams.set('v', remoteVersion);
            searchParams.set('_t', Date.now().toString());
            const targetUrl = `${window.location.origin}${window.location.pathname}?${searchParams.toString()}${currentHash}`;
            window.location.replace(targetUrl);
          }
        } else if (remoteVersion && remoteVersion === APP_VERSION) {
          // Version is up to date: clean up any reload attempt keys
          try {
            safeRemoveStorage(`reload_count_${remoteVersion}`);
            safeRemoveStorage('last_reload_version');
          } catch (e) {}
        }
      } catch (err) {
        console.error("Version check failed:", err);
      }
    };

    checkVersion();
    
    // Check version & founder status whenever the app is brought to the foreground or focused
    let lastFounderCheck = 0;
    const syncStatusOnForeground = () => {
      checkVersion();
      const now = Date.now();
      if (now - lastFounderCheck > 15000) {
        lastFounderCheck = now;
        const curUser = safeGetStorage('user_name') || safeGetStorage('line_user_name') || '';
        const curId = safeGetStorage('line_user_id') || safeGetStorage('client_id') || '';
        if (curUser || curId) {
          checkFounderStatusFromCloud(curId, curUser).catch(() => {});
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncStatusOnForeground();
      }
    };
    const handleFocus = () => {
      syncStatusOnForeground();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    const intervalId = setInterval(syncStatusOnForeground, 3 * 60 * 1000);
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      clearInterval(intervalId);
    };
  }, []);

  const [recentLogs, setRecentLogs] = useState([]);
  const [historyGroups, setHistoryGroups] = useState([]); // Array of { date, logs, totalCalories, totalProtein }
  const [expandedGroups, setExpandedGroups] = useState({}); // Record of date -> boolean
  const [showHistory, setShowHistory] = useState(false);
  const [showToday, setShowToday] = useState(true);
  const [advice, setAdvice] = useState('');
  const [lastLocation, setLastLocation] = useState(null);
  const [streak, setStreak] = useState(0);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);
  const [selectedLogForDetail, setSelectedLogForDetail] = useState(null);
  const [settingsTab, setSettingsTab] = useState('profile');
  const [showLiveCallModal, setShowLiveCallModal] = useState(false);
  
  const DEFAULT_LAYOUT = ['panda', 'dashboard', 'detective', 'today', 'weight', 'history'];
  const [layout, setLayout] = useState(() => {
    try {
      const saved = safeGetStorage('app_layout');
      if (saved) {
        const parsed = JSON.parse(saved);
        const combined = Array.from(new Set([...parsed, ...DEFAULT_LAYOUT]));
        return combined.filter(item => DEFAULT_LAYOUT.includes(item));
      }
    } catch(e) {}
    return DEFAULT_LAYOUT;
  });
  const [isEditingLayout, setIsEditingLayout] = useState(false);
  const [pwaPrompt, setPwaPrompt] = useState(null);

  useEffect(() => {
    // Check if index.html already caught it
    if (window.deferredPwaPrompt) {
      setPwaPrompt(window.deferredPwaPrompt);
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setPwaPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    safeSetStorage('app_layout', JSON.stringify(layout));
  }, [layout]);
  const [toast, setToast] = useState(null);

  // Hydration Reminder Local Notifications
  useEffect(() => {
    const intervalVal = Number(goals?.water_reminder_interval) || 0;
    if (intervalVal <= 0) return;

    const checkHydration = async () => {
      const today = getLocalDateString();
      const todayLogs = await db.dietLogs.where('date').equals(today).toArray();
      const waterLogs = todayLogs.filter(log => Number(log.water) > 0);
      
      let lastWaterTimestamp = 0;
      if (waterLogs.length > 0) {
        lastWaterTimestamp = Math.max(...waterLogs.map(log => log.timestamp));
      } else {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        lastWaterTimestamp = todayStart.getTime();
      }

      const nowMs = Date.now();
      const diffHrs = (nowMs - lastWaterTimestamp) / (3600 * 1000);

      if (diffHrs >= intervalVal) {
        const lastNotifiedStr = safeGetStorage('last_hydration_notified') || '0';
        const lastNotified = parseInt(lastNotifiedStr, 10);
        
        if (lastNotified < lastWaterTimestamp || (nowMs - lastNotified) >= (intervalVal * 3600 * 1000)) {
          if (typeof Notification !== 'undefined') {
            if (Notification.permission === 'granted') {
              new Notification(t('hydration_notif_title'), {
                body: t('hydration_notif_body'),
                icon: `${import.meta.env.BASE_URL || '/'}water.png`,
                tag: 'hydration-reminder'
              });
              safeSetStorage('last_hydration_notified', nowMs.toString());
            } else if (Notification.permission === 'default') {
              Notification.requestPermission();
            }
          }
        }
      }
    };

    checkHydration();
    const timer = setInterval(checkHydration, 2 * 60 * 1000); // Check every 2 minutes
    return () => clearInterval(timer);
  }, [goals?.water_reminder_interval, recentLogs]);
  
  // Editing state
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState({ dish_name: '', calories: '', protein: '', water: '' });

  const adviceUpdateLockRef = useRef(false);
  const adviceTimerRef = useRef(null);

  const refreshData = async (adviceMode = 'none') => {
    // adviceMode: 'none' (just refresh data), 'fetch' (call AI), 'skip' (already have fresh AI advice)
    const shouldFetchAdvice = adviceMode === 'fetch';
    const shouldSkipAdvice = adviceMode === 'skip';
    
    // Reset lock if we are skipping (already handled) or explicitly performing a manual fetch/refresh
    if (shouldSkipAdvice || !adviceUpdateLockRef.current) {
      adviceUpdateLockRef.current = false;
    }
    
    const today = getLocalDateString();
    const dailySummary = await getDailySummary(today);
    setSummary(dailySummary);

    // Fetch goals
    const calGoal = await db.settings.get('calorie_goal');
    const proGoal = await db.settings.get('protein_goal');
    const watGoal = await db.settings.get('water_goal');
    const fEnabled = await db.settings.get('fasting_enabled');
    const fStart = await db.settings.get('fasting_start');
    const fEnd = await db.settings.get('fasting_end');
    const showCarbs = await db.settings.get('show_carbs_fat');
    const carbsGoal = await db.settings.get('carbs_goal');
    const fatGoal = await db.settings.get('fat_goal');
    const currentGoals = {
      calories: calGoal ? calGoal.value : 2000,
      protein: proGoal ? proGoal.value : 100,
      water: watGoal ? watGoal.value : 2500,
      fasting_enabled: fEnabled ? fEnabled.value : false,
      fasting_start: fStart ? fStart.value : '12:00',
      fasting_end: fEnd ? fEnd.value : '20:00',
      show_carbs_fat: showCarbs ? showCarbs.value : false,
      carbs: carbsGoal ? carbsGoal.value : 200,
      fat: fatGoal ? fatGoal.value : 60
    };
    setGoals(currentGoals);

    // Fetch streak
    const currentStreak = await calculateStreak();
    setStreak(currentStreak);

    // Fetch all logs and categorize
    const allLogs = await db.dietLogs
      .reverse()
      .sortBy('timestamp');
    
    // Categorize logs
    const todayLogs = allLogs.filter(log => log.date === today);
    setRecentLogs(todayLogs);
    
    // Find last location (ignoring invalid or unknown placeholders)
    const lastWithLocation = allLogs.find(log => isValidLocation(log.location));
    setLastLocation(lastWithLocation ? lastWithLocation.location : null);
    
    const historyEntries = allLogs.filter(log => log.date !== today);
    const groups = historyEntries.reduce((acc, log) => {
      const date = log.date;
      if (!acc[date]) {
        acc[date] = { date, logs: [], totalCalories: 0, totalProtein: 0, totalWater: 0 };
      }
      acc[date].logs.push(log);
      acc[date].totalCalories += Number(log.calories) || 0;
      acc[date].totalProtein += Number(log.protein) || 0;
      acc[date].totalWater += Number(log.water) || 0;
      return acc;
    }, {});

    // Convert to sorted array
    const sortedGroups = Object.values(groups).sort((a, b) => b.date.localeCompare(a.date));
    setHistoryGroups(sortedGroups);

    // 🚀 Background Analysis: Trigger only when specifically requested ('fetch')
    if (shouldFetchAdvice) {
      console.log("Scheduling debounced Panda analysis (5s)...");
      clearTimeout(adviceTimerRef.current);
      
      adviceTimerRef.current = setTimeout(async () => {
        console.log("Executing debounced Panda analysis...");
        // Re-fetch the absolute latest data from DB right before calling the API
        const latestSummary = await getDailySummary(today);
        const latestLogs = await db.dietLogs.where('date').equals(today).toArray();
        
        getPandaAdvice(
          latestSummary.calories, 
          currentGoals.calories, 
          latestSummary.protein, 
          currentGoals.protein,
          latestSummary.water,
          currentGoals.water,
          latestLogs, 
          getLanguage(),
          userName
        ).then(currentAdvice => {
          if (currentAdvice) setAdvice(currentAdvice);
        }).catch(err => {
          console.error("Background advice error:", err);
          setAdvice("ERROR_RETRY");
        });
      }, 5000);
    } else if (shouldSkipAdvice) {
      console.log("Using existing merged advice (skipping background fetch)");
    }
  };

  useEffect(() => {
    const initFacts = async () => {
      try {
        const count = await db.nutritionFacts.count();
        if (count === 0) {
          const { initialNutritionFacts } = await import('./lib/nutritionData');
          await db.nutritionFacts.bulkAdd(initialNutritionFacts);
        }
      } catch (err) {
        console.warn("DB init facts error (likely storage restricted):", err);
      }
    };
    
    initFacts();

    refreshData().catch(err => {
      console.error("Initial refreshData error:", err);
    });
  }, []);

  const deleteLog = async (id) => {
    const target = await db.dietLogs.get(id);
    await db.dietLogs.delete(id);
    refreshData();

    if (target) {
      syncDeleteMealToCloud(target);
    }
  };

  const startEditing = (log) => {
    setEditingId(log.id);
    setEditValues({
      dish_name: log.dish_name,
      calories: log.calories,
      protein: log.protein,
      water: log.water || 0,
      carbs: log.carbs || 0,
      fat: log.fat || 0,
      category: log.category || 'snack'
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
  };

  const saveEdit = async (id) => {
    const updatedFields = {
      dish_name: editValues.dish_name,
      calories: Number(editValues.calories) || 0,
      protein: Number(editValues.protein) || 0,
      water: Number(editValues.water) || 0,
      carbs: Number(editValues.carbs) || 0,
      fat: Number(editValues.fat) || 0,
      category: editValues.category
    };
    await db.dietLogs.update(id, updatedFields);
    const updatedFull = await db.dietLogs.get(id);
    if (updatedFull) {
      syncMealToCloud(updatedFull);
    }
    setEditingId(null);
    refreshData();
  };

  const toggleGroup = (date) => {
    setExpandedGroups(prev => ({
      ...prev,
      [date]: !prev[date]
    }));
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  };

  const addToFavorite = async (log) => {
    // Check if already in favorites
    const existing = await db.favorites.where('dish_name').equals(log.dish_name).first();
    if (existing) {
      showToast(t('already_in_favorites'));
      return;
    }
    await db.favorites.add({
      dish_name: log.dish_name,
      calories: log.calories || 0,
      protein: log.protein || 0,
      water: log.water || 0,
      carbs: log.carbs || 0,
      fat: log.fat || 0,
      description: log.description || ''
    });
    setFavoriteUpdateTrigger(prev => prev + 1);
    showToast(t('added_to_favorites'));

    // ☁️ 雙向同步常用餐點至 GAS 與 Gist
    syncAddFavorite(log);
    const currentGist = getCurrentGistId();

      if (currentGist) {
        (async () => {
          let allPoopLogs = [];
          try { allPoopLogs = await db.poopLogs.toArray(); } catch (pe) {}
          uploadToGist({
            dietLogs: (await db.dietLogs.toArray()).map(({ image, ...rest }) => rest),
            weightLogs: await db.weightLogs.toArray(),
            poopLogs: allPoopLogs,
            settings: await db.settings.toArray(),
            favorites: await db.favorites.toArray()
          }, currentGist).catch((e) => {
            console.warn("[Gist] Background favorite sync skipped:", e?.message);
          });
        })();
      }
  };

  const getFastingStatus = () => {
    if (!goals.fasting_enabled) return null;
    const now = new Date();
    const hourMin = now.getHours() * 60 + now.getMinutes();
    const [sH, sM] = goals.fasting_start.split(':').map(Number);
    const startMins = sH * 60 + sM;
    const [eH, eM] = goals.fasting_end.split(':').map(Number);
    const endMins = eH * 60 + eM;
    
    let isEating = false;
    if (startMins <= endMins) {
      isEating = hourMin >= startMins && hourMin <= endMins;
    } else {
      isEating = hourMin >= startMins || hourMin <= endMins;
    }
    
    return { 
      isEating, 
      start: isEating ? goals.fasting_start : goals.fasting_end, 
      end: isEating ? goals.fasting_end : goals.fasting_start 
    };
  };

  if (currentView === 'logs') {
    return (
      <Suspense fallback={<div className="min-h-screen min-h-[100dvh] bg-[#FFFDF5] flex items-center justify-center font-black">{currentLang === 'en' ? '🐼 Loading monitor dashboard...' : '🐼 載入監控儀表板中...'}</div>}>
        <LogMonitorDashboard 
          lang={currentLang} 
          onBack={() => {
            if (window.location.hash.startsWith('#/admin') || window.location.hash.startsWith('#/logs')) {
              window.location.hash = '';
            }
            if (window.location.search.includes('view=') || window.location.search.includes('page=')) {
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('view');
                url.searchParams.delete('page');
                window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
              } catch (e) {}
            }
            setCurrentView('main');
          }} 
        />
      </Suspense>
    );
  }

  const fasting = getFastingStatus();
  return (
    <div className="min-h-screen min-h-[100dvh] pb-28 max-w-lg mx-auto relative flex flex-col">
      <Suspense fallback={null}>
        {ENABLE_520_THEME && <Theme520 />}
        <AnimatePresence>
          {showOnboarding && <Onboarding key="onboarding" onComplete={handleOnboardingComplete} />}
          {showWhatsNew && (
            <WhatsNew 
              version={APP_VERSION}
              lastSeenVersion={lastSeenVersionState}
              onClose={() => {
                setShowWhatsNew(false);
                safeSetStorage('seen_whatsnew_id', CURRENT_WHATSNEW_ID);
                safeSetStorage('last_seen_version', APP_VERSION);
              }}
            />
          )}
          {showNamePrompt && <NamePromptModal key="name-prompt-modal" onSave={handleNameSave} isUpdate={true} />}
        </AnimatePresence>
      </Suspense>
      <PWAInstallPrompt 
        active={!showOnboarding && !showWhatsNew && !showNamePrompt} 
        deferredPrompt={pwaPrompt}
        onPromptUsed={() => setPwaPrompt(null)}
      />
      {/* Toast notification */}
      <AnimatePresence>
        {toast && (
            <motion.div
              key="toast-notification"
              initial={{ opacity: 0, y: -30, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className="fixed top-20 left-1/2 -translate-x-1/2 z-[200] bg-white text-black px-5 py-3 rounded-2xl font-black text-sm shadow-neo border-4 border-black flex items-center gap-3 w-max max-w-[90vw] justify-center whitespace-nowrap"
            >
              <div className="bg-emerald-500 p-1 rounded-full border-2 border-black">
                <Check size={14} strokeWidth={4} className="text-white" />
              </div>
              {toast}
            </motion.div>
        )}
      </AnimatePresence>

      {/* 🚀 真正永遠懸浮在最上方的固定列 Header */}
      <header 
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-50 bg-[#F8FAFC]/95 backdrop-blur-md border-b-2 border-black/80 shadow-[0_2px_4px_rgba(0,0,0,0.03)] transition-all duration-200"
      >
        {/* PWA New Version Floating Banner */}
        <AnimatePresence>
          {newVersionAvailable && (
            <motion.div
              key="pwa-version-banner"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-yellow-300 text-black border-b-2 border-black flex items-center justify-between px-4 py-1.5 shadow-sm"
            >
              <div className="flex items-center gap-2 text-xs font-black">
                <span className="text-base">🎉</span>
                <span>{currentLang === 'en' ? 'New version available!' : '熊貓教練有最新版本囉！'}</span>
              </div>
              <button
                onClick={() => {
                  try { sessionStorage.removeItem('chunk_reload_count'); } catch (e) {}
                  window.location.reload();
                }}
                className="bg-black text-white px-2.5 py-0.5 rounded-lg border border-black text-xs font-black active:translate-y-0.5 cursor-pointer hover:bg-neutral-800 transition-colors shrink-0"
              >
                {currentLang === 'en' ? 'Update Now' : '立即更新'}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 🎖️ 創始支持者尊榮金色流光飾條 (Gold Aura Bar) */}
        {isFounder && founderGlow && (
          <div 
            onClick={() => setShowFounderPassModal(true)}
            className="h-1 sm:h-1.5 w-full bg-gradient-to-r from-amber-400 via-yellow-200 to-amber-500 shadow-[0_0_10px_rgba(251,191,36,0.8)] cursor-pointer animate-pulse" 
            title={currentLang === 'en' ? "Founder Golden Aura (Click to view certificate)" : "創始支持者尊榮流光光環（點擊檢視專屬證書）"}
          />
        )}

        <div className="max-w-lg mx-auto px-3 sm:px-4 py-2 sm:py-2.5">
          <div className="flex justify-between items-center gap-2">
            {/* 左側：品牌、用戶與版本 */}
            <div className="flex flex-col shrink min-w-0 justify-center">
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <span 
                  onClick={() => {
                    if (isFounder) setShowFounderPassModal(true);
                  }}
                  className={twMerge(
                    "bg-accent text-black px-2 sm:px-2.5 py-0.5 rounded-md sm:rounded-lg border-2 border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] font-black text-xs sm:text-[13px] tracking-tight inline-flex items-center gap-1 max-w-[calc(100vw-170px)] sm:max-w-none whitespace-nowrap overflow-hidden select-none",
                    isFounder && "cursor-pointer hover:scale-[1.02] active:scale-95 transition-transform"
                  )}
                  title={isFounder ? (currentLang === 'en' ? '👑 Founder Supporter (Click to view certificate)' : '👑 創始支持者尊榮身分（點擊檢視專屬證書）') : undefined}
                >
                  {isFounder && (
                    <span 
                      className="text-[11px] sm:text-xs select-none shrink-0" 
                    >
                      👑
                    </span>
                  )}
                  {userName && userName.trim() && userName.trim() !== '?' && userName.trim() !== 'undefined' && (
                    <span className="font-bold text-black/90 shrink-0 notranslate" translate="no">
                      <span>{userName}</span>
                      <span>{t('title_possessive')}</span>
                    </span>
                  )}
                  <span className="truncate">{t('app_title')}</span>
                </span>
                {ENABLE_520_THEME && (
                  <span className="text-[8px] font-black italic bg-black text-accent px-1.5 py-0.5 rounded-md border border-black shadow-xs shrink-0">
                    520
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1 sm:mt-1.5 flex-nowrap min-w-0">
                <span className="text-[9px] sm:text-[10px] font-bold text-zinc-400 notranslate font-mono leading-none tracking-wide shrink-0" translate="no">v{APP_VERSION}</span>
                <span className="text-zinc-300 text-[8px] leading-none select-none shrink-0">•</span>
                {/* 雲端 / LINE 同步狀態短字提示 */}
                <div 
                  className="flex items-center gap-1 cursor-pointer group leading-none shrink-0"
                  onClick={triggerManualSync}
                  title={
                    syncState === 'syncing' 
                      ? (currentLang === 'en' ? 'Syncing data with LINE & Cloud...' : '資料正在與 LINE 及雲端即時同步中...')
                      : syncState === 'synced'
                        ? (currentLang === 'en' ? 'Synced with LINE! Click to refresh' : '已成功與 LINE 同步！點擊可手動同步')
                        : syncState === 'error'
                          ? (currentLang === 'en' ? 'Sync error, saved locally' : '連線異常，已轉為本機離線保存')
                          : (currentLang === 'en' ? 'Click to sync with LINE' : '點擊手動同步 LINE')
                  }
                >
                  <span className={twMerge(
                    "w-1.5 h-1.5 rounded-full border border-black transition-all shrink-0",
                    syncState === 'syncing' ? "bg-accent animate-ping" : 
                    syncState === 'synced' ? "bg-emerald-400" :
                    syncState === 'error' ? "bg-rose-500" : "bg-accent group-hover:scale-125"
                  )} />
                  <span className={twMerge(
                    "text-[9px] sm:text-[10px] font-bold transition-colors leading-none tracking-tight",
                    syncState === 'syncing' ? "text-black font-black" :
                    syncState === 'synced' ? "text-emerald-700 font-bold" :
                    syncState === 'error' ? "text-rose-600 font-bold" : "text-zinc-500 group-hover:text-black"
                  )}>
                    {syncState === 'syncing' ? (currentLang === 'en' ? 'syncing...' : '同步中...') :
                     syncState === 'synced' ? (currentLang === 'en' ? 'synced' : '已同步') :
                     syncState === 'error' ? (currentLang === 'en' ? 'offline' : '離線保存') :
                     (currentLang === 'en' ? 'cloud' : '雲端同步')}
                  </span>
                </div>
                {/* 🎖️ 創始支持者尊榮身分膠囊（置於第二列極度寬鬆空間，完全防遮蓋防衝突） */}
                {isFounder && (
                  <>
                    <span className="text-zinc-300 text-[8px] leading-none select-none shrink-0">•</span>
                    <button
                      type="button"
                      onClick={() => setShowFounderPassModal(true)}
                      className="bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-black px-1.5 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] text-[8.5px] sm:text-[9px] font-black tracking-tight shrink-0 inline-flex items-center gap-0.5 hover:scale-105 active:scale-95 transition-transform cursor-pointer leading-none"
                      title={currentLang === 'en' ? "Founder Supporter VIP Status (Click to view pass)" : "創始支持者尊榮身份（點擊檢視特權通行證）"}
                    >
                      <span>🎖️</span>
                      <span>{currentLang === 'en' ? 'Founder' : '創始者'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 右側：時鐘與快捷操作列 */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <HeaderClock lastLocation={lastLocation} />
              
              {/* 雙語滑動開關（新野獸派風格） */}
              <LanguageToggle 
                currentLang={currentLang} 
                onToggle={toggleLanguage} 
              />

              {/* 週結算報告 */}
              <button 
                type="button"
                className={twMerge(
                  "w-7 sm:w-8 h-7 sm:h-8 p-0 flex items-center justify-center relative shrink-0 rounded-lg sm:rounded-xl border-2 border-black/80 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 cursor-pointer transition-all",
                  new Date().getDay() === 0 ? "bg-accent text-black animate-pulse" : "bg-black text-white hover:bg-zinc-800"
                )}
                onClick={() => setShowWeeklyReport(true)}
                title={getLanguage() === 'en' ? "Weekly Report" : "週結算報告"}
              >
                <BarChart2 className={`w-3.5 h-3.5 ${new Date().getDay() === 0 ? 'text-black font-black' : 'text-white'}`} />
                {new Date().getDay() === 0 && (
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5 sm:h-3 sm:w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 sm:h-3 sm:w-3 bg-accent border border-black flex items-center justify-center text-[5.5px] sm:text-[6px] font-black text-black">
                      {getLanguage() === 'en' ? 'W' : '週'}
                    </span>
                  </span>
                )}
              </button>


              {/* 目標與設定 */}
              <Suspense fallback={<div className="w-7 sm:w-8 h-7 sm:h-8 bg-zinc-100 rounded-lg sm:rounded-xl border-2 border-black/80 animate-pulse" />}>
                <GoalSettings 
                  currentLang={currentLang}
                  initialTab={settingsTab} 
                  onGoalsUpdated={refreshData} 
                  onWatchTutorial={() => setShowOnboarding(true)}
                  onLanguageChanged={() => {
                    setAdvice('');
                    setCurrentLang(getLanguage());
                  }}
                  userName={userName}
                  onSetUserName={handleNameSave}
                  onToggleLayoutEdit={() => setIsEditingLayout(!isEditingLayout)}
                  isEditingLayout={isEditingLayout}
                  pwaPrompt={pwaPrompt}
                  onPwaPromptUsed={() => setPwaPrompt(null)}
                />
              </Suspense>
            </div>
          </div>
        </div>
      </header>

      {/* 配合懸浮 Header 實際高度的動態佔位 Spacer，確保吸頂懸浮時內容不被遮蔽 */}
      <div style={{ height: headerHeight }} className="shrink-0 transition-all duration-200" aria-hidden="true" />

      {/* 🚀 主要可滾動區域 */}
      <main className="p-4 pt-3 space-y-6 flex-1">
        {fasting && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className={`p-4 border-4 border-black rounded-3xl shadow-neo-sm mb-2 flex items-center justify-between ${fasting.isEating ? 'bg-emerald-50' : 'bg-rose-50'}`}
          >
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-xl border-2 border-black ${fasting.isEating ? 'bg-emerald-400' : 'bg-rose-400'}`}>
                <Clock size={18} />
              </div>
              <div>
                <div className="text-sm font-black italic">
                  {fasting.isEating ? '🔥 ' + t('eating_now') : '🌙 ' + t('fasting_now')} ({fasting.start} - {fasting.end})
                </div>
              </div>
            </div>
            <div className={`px-3 py-1 rounded-full border-2 border-black text-[10px] font-black uppercase ${fasting.isEating ? 'bg-emerald-400' : 'bg-rose-400'}`}>
              {fasting.isEating ? 'Enjoy!' : 'Keep Going!'}
            </div>
          </motion.div>
        )}

      <Reorder.Group axis="y" values={layout} onReorder={setLayout} className="space-y-6">
        {layout.map(item => {
          let blockContent = null;
          if (item === 'panda') {
            blockContent = (
              <PandaCoachCard 
                advice={advice} 
                streak={streak} 
                onRetryAdvice={() => refreshData('fetch')}
                userName={userName}
              />
            );
          } else if (item === 'dashboard') {
            blockContent = (
              <div className="space-y-6">
                <Dashboard 
                  summary={summary} 
                  goals={goals} 
                  onOpenRecommendation={() => setShowMealRecommendationModal(true)}
                />
                {goals.fasting_enabled && <FastingTimer goals={goals} />}
              </div>
            );
          } else if (item === 'detective') {
            blockContent = (
              <div id="food-detective-section">
                <FoodDetective 
                  onLogAdded={(type) => refreshData(type)} 
                  recentLogs={recentLogs}
                  summary={summary}
                  goals={goals}
                  setAdvice={setAdvice}
                  adviceUpdateLockRef={adviceUpdateLockRef}
                  favoriteUpdateTrigger={favoriteUpdateTrigger}
                  userName={userName}
                />
              </div>
            );
          } else if (item === 'today') {
            blockContent = (
              <NeoCard className="bg-white">
                <button 
                  onClick={() => {
                    if (!isEditingLayout) setShowToday(!showToday);
                  }}
                  className={`w-full flex items-center justify-between mb-0 ${isEditingLayout ? 'pointer-events-none' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-black italic">📝 {t('today_record')}</h2>
                    <span className="bg-black text-white px-2 py-0.5 rounded-xl text-[10px] font-bold">
                      {recentLogs.length} {t('items')}
                    </span>
                  </div>
                  <div className={`p-1.5 rounded-lg transition-colors ${showToday ? 'bg-black text-white' : 'bg-gray-100 text-gray-400'}`}>
                    {showToday ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </button>

                <AnimatePresence>
                  {showToday && (
                    <motion.div
                      key="today-logs-list"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className={`space-y-3 pt-4 ${isEditingLayout ? 'pointer-events-none' : ''}`}>
                        {recentLogs.length > 0 ? (
                          recentLogs.map((log) => (
                            <LogItem 
                              key={log.id} 
                              log={log} 
                              goals={goals}
                              isRecent={true}
                              editingId={editingId}
                              editValues={editValues}
                              setEditValues={setEditValues}
                              cancelEditing={cancelEditing}
                              saveEdit={saveEdit}
                              startEditing={startEditing}
                              deleteLog={deleteLog}
                              onAddToFavorite={addToFavorite}
                              onShowDetail={setSelectedLogForDetail}
                            />
                          ))
                        ) : (
                          <div className="text-center py-10 border-4 border-dashed border-gray-200 rounded-2xl">
                            <p className="text-gray-400 italic text-sm font-bold">{t('no_logs_today')}</p>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </NeoCard>
            );
          } else if (item === 'weight') {
            blockContent = <WeightTracker pointerEventsNone={isEditingLayout} />;
          } else if (item === 'history' && historyGroups.length > 0) {
            blockContent = (
              <NeoCard className="bg-zinc-100">
                <button 
                  onClick={() => {
                    if (!isEditingLayout) setShowHistory(!showHistory);
                  }}
                  className={`w-full flex items-center justify-between mb-0 ${isEditingLayout ? 'pointer-events-none' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-black italic tracking-tighter">📚 {t('history_record')}</h2>
                  </div>
                  <div className={`p-1.5 rounded-lg transition-colors ${showHistory ? 'bg-black text-white' : 'bg-gray-200 text-gray-500'}`}>
                    {showHistory ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </button>

                <AnimatePresence>
                  {showHistory && (
                    <motion.div
                      key="history-logs-list"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className={`space-y-4 pt-4 ${isEditingLayout ? 'pointer-events-none' : ''}`}>
                        <Suspense fallback={<div className="h-40 bg-zinc-50 border-4 border-dashed border-zinc-200 rounded-3xl animate-pulse" />}>
                          <HistoryTrends goals={goals} summary={summary} />
                        </Suspense>
                        
                        {historyGroups.map((group) => {
                          const isExpanded = !!expandedGroups[group.date];
                          const caloriePercent = Math.round((group.totalCalories / goals.calories) * 100);
                          const proteinPercent = Math.round((group.totalProtein / goals.protein) * 100);
                          const waterPercent   = Math.round(((group.totalWater || 0) / goals.water) * 100);

                          const getCalColor = (p) => {
                            if (p > 110) return 'bg-rose-500';
                            if (p >= 100) return 'bg-emerald-500';
                            return 'bg-accent';
                          };
                          const getProColor = (p) => {
                            if (p >= 100) return 'bg-emerald-500';
                            return 'bg-black';
                          };
                          const getWatColor = (p) => {
                            if (p >= 100) return 'bg-emerald-500';
                            return 'bg-[#3b82f6]';
                          };

                          return (
                            <div key={group.date} className="flex flex-col gap-2 p-3 bg-white rounded-2xl border-2 border-transparent hover:border-black transition-all">
                              <button 
                                onClick={() => toggleGroup(group.date)}
                                className="w-full flex items-center justify-between group/header"
                              >
                                <div className="flex flex-col items-start gap-2 w-full">
                                  <div className="flex items-center gap-3 w-full">
                                    <span className="bg-black text-white px-2 py-1 rounded-lg text-[10px] font-black italic shrink-0">
                                      {group.date}
                                    </span>
                                    
                                    <div className="flex flex-wrap gap-x-2 gap-y-1 text-[10px] font-black italic uppercase tracking-wider text-gray-400 flex-1">
                                      <span className={caloriePercent > 110 ? 'text-rose-500' : caloriePercent >= 100 ? 'text-emerald-600' : ''}>
                                        🔥 {group.totalCalories} kcal ({caloriePercent}%)
                                      </span>
                                      <span className={proteinPercent >= 100 ? 'text-emerald-600' : ''}>
                                        🍖 {group.totalProtein}g ({proteinPercent}%)
                                      </span>
                                      <span className={waterPercent >= 100 ? 'text-emerald-600' : ''}>
                                        🚰 {group.totalWater || 0}ml
                                      </span>
                                    </div>

                                    <div className={`p-1 rounded-lg transition-colors ${isExpanded ? 'bg-black text-white' : 'bg-gray-100 text-gray-400 group-hover/header:bg-gray-200'}`}>
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                    </div>
                                  </div>

                                  {/* Progress Bars - Standardized & Clean */}
                                  <div className="flex gap-1 w-full mt-0.5 pr-8">
                                    <div className="flex-1 h-1.5 bg-gray-200/50 rounded-full overflow-hidden">
                                      <div className={`h-full transition-all duration-700 ${getCalColor(caloriePercent)}`} style={{ width: `${Math.min(caloriePercent, 100)}%` }} />
                                    </div>
                                    <div className="flex-1 h-1.5 bg-gray-200/50 rounded-full overflow-hidden">
                                      <div className={`h-full transition-all duration-700 ${getProColor(proteinPercent)}`} style={{ width: `${Math.min(proteinPercent, 100)}%` }} />
                                    </div>
                                    <div className="flex-1 h-1.5 bg-gray-200/50 rounded-full overflow-hidden">
                                      <div className={`h-full transition-all duration-700 ${getWatColor(waterPercent)}`} style={{ width: `${Math.min(waterPercent, 100)}%` }} />
                                    </div>
                                  </div>
                                </div>
                              </button>

                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden space-y-2 px-1 pb-2"
                                  >
                                    {group.logs.map((log) => (
                                      <LogItem 
                                        key={log.id} 
                                        log={log} 
                                        goals={goals}
                                        isRecent={false}
                                        editingId={editingId}
                                        editValues={editValues}
                                        setEditValues={setEditValues}
                                        cancelEditing={cancelEditing}
                                        saveEdit={saveEdit}
                                        startEditing={startEditing}
                                        deleteLog={deleteLog}
                                        onAddToFavorite={addToFavorite}
                                        onShowDetail={setSelectedLogForDetail}
                                      />
                                    ))}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </NeoCard>
            );
          }

          if (!blockContent) return null;

          return (
            <Reorder.Item 
              key={item} 
              value={item}
              dragListener={isEditingLayout}
              className="relative group"
            >
              {isEditingLayout && (
                <div className="absolute -top-3 -left-3 -right-3 -bottom-3 border-4 border-dashed border-black/20 rounded-[2.5rem] pointer-events-none z-0" />
              )}
              <div className={`relative z-10 ${isEditingLayout ? 'pointer-events-none' : ''}`}>
                {blockContent}
              </div>
              {isEditingLayout && (
                <div className="absolute top-4 right-4 z-50 bg-black text-white p-2 rounded-xl shadow-neo-sm cursor-grab active:cursor-grabbing">
                  <GripHorizontal size={20} />
                </div>
              )}
            </Reorder.Item>
          );
        })}
      </Reorder.Group>


      
      {/* Layout Editing Overlay Button */}
      <AnimatePresence>
        {isEditingLayout && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[400] w-max"
          >
            <NeoButton 
              variant="black" 
              className="h-16 px-10 rounded-full shadow-2xl flex items-center gap-3 border-4 border-white active:scale-95"
              onClick={() => setIsEditingLayout(false)}
            >
              <div className="bg-accent text-black p-1 rounded-full border-2 border-black">
                <Check size={20} strokeWidth={4} />
              </div>
              <span className="font-black italic uppercase tracking-widest text-lg">{t('finish_edit')}</span>
            </NeoButton>
          </motion.div>
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        <WeeklyReportCard 
          isOpen={showWeeklyReport}
          onClose={() => setShowWeeklyReport(false)}
          goals={goals}
          streak={streak}
          userName={userName}
        />
      </Suspense>

      {/* 🎖️ 創始支持者尊榮通行證彈窗 */}
      <Suspense fallback={null}>
        <FounderPassModal 
          isOpen={showFounderPassModal}
          onClose={() => setShowFounderPassModal(false)}
          userName={userName}
        />
      </Suspense>

      {/* 🍽️ 下一餐吃什麼？AI 智能推薦彈窗 */}
      <Suspense fallback={null}>
        {showMealRecommendationModal && (
          <NextMealRecommendationModal
            isOpen={showMealRecommendationModal}
            onClose={() => setShowMealRecommendationModal(false)}
            summary={summary}
            goals={goals}
            recentLogs={recentLogs}
            onLogAdded={(type) => refreshData(type)}
            userName={userName}
          />
        )}
      </Suspense>

      {/* Detail Modal */}
      <AnimatePresence>
        {selectedLogForDetail && (
          <LogDetailModal 
            log={selectedLogForDetail} 
            goals={goals}
            onClose={() => setSelectedLogForDetail(null)} 
          />
        )}
      </AnimatePresence>

      {/* LINE Bot Incoming Meal Edit Modal */}
      <AnimatePresence>
        {incomingMeal && (
          <IncomingMealModal 
            initialData={incomingMeal} 
            goals={goals} 
            onSave={handleSaveIncomingMeal} 
            onClose={() => setIncomingMeal(null)} 
          />
        )}
      </AnimatePresence>

      {/* 📞 胖達教練即時語音熱線 (Live Audio Call) - 已依指示隱藏以節省 API 額度 */}
      {ENABLE_LIVE_CALL && (
        <>
          <PandaLiveCallBanner onStartCall={() => setShowLiveCallModal(true)} />
          <Suspense fallback={null}>
            {showLiveCallModal && (
              <PandaLiveCallModal
                isOpen={showLiveCallModal}
                onClose={() => setShowLiveCallModal(false)}
                todaySummary={summary}
                goals={goals}
              />
            )}
          </Suspense>
        </>
      )}

      {/* Feedback Banner */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-black text-white p-6 rounded-[2.5rem] border-4 border-black shadow-neo-sm mt-8 mb-4 relative overflow-hidden mx-1"
      >
        <div className="relative z-10 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="bg-accent text-black px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest border-2 border-black">
              Beta Support
            </span>
            <h3 className="font-black italic text-xl">{t('feedback_title')}</h3>
          </div>
          <p className="text-zinc-400 font-bold text-xs leading-relaxed">
            {t('feedback_desc')}
          </p>
          <button 
            onClick={() => {
              setSettingsTab('feedback');
              window.dispatchEvent(new CustomEvent('open-settings', { detail: { tab: 'feedback' } }));
            }}
            className="w-full bg-white text-black h-12 rounded-2xl flex items-center justify-center gap-2 font-black text-sm hover:bg-accent transition-all active:scale-95"
          >
            <MessageSquareQuote size={18} />
            {t('feedback_button')}
          </button>
        </div>
        <div className="absolute -bottom-6 -right-6 opacity-20 pointer-events-none">
          <Star size={120} className="text-white rotate-12" />
        </div>
      </motion.div>

      {/* Navigation Footer Spacer */}
      <div className="h-24 sm:h-20" />
      </main>

      {/* 🧭 常駐底部快速導航選單 (Neo-Brutalist Bottom Dock) */}
      {!isEditingLayout && (
        <div className="fixed bottom-3 left-0 right-0 z-40 flex justify-center px-3 pointer-events-none">
          <motion.nav
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="pointer-events-auto bg-white/95 backdrop-blur-md border-3 border-black rounded-2xl sm:rounded-full shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] px-3 py-1.5 flex items-center justify-between sm:justify-center gap-1 sm:gap-3 max-w-md w-full relative"
            style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom, 0px))' }}
            aria-label="Bottom Quick Navigation"
          >
            {/* 1. 首頁 */}
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="flex flex-col items-center justify-center py-1.5 px-3 rounded-xl text-zinc-800 hover:text-black hover:bg-zinc-100 active:scale-95 transition-all cursor-pointer min-w-[54px]"
            >
              <Home size={20} strokeWidth={2.5} />
              <span className="text-xs font-black mt-0.5 tracking-tight">{t('bottom_menu_home')}</span>
            </button>

            {/* 2. 待會吃什麼 (核心焦點按鈕) */}
            <button
              type="button"
              onClick={() => setShowMealRecommendationModal(true)}
              className="flex items-center gap-2 py-2 px-4 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-500 hover:to-yellow-400 text-black border-2 border-black rounded-full shadow-[2.5px_2.5px_0px_0px_rgba(0,0,0,1)] active:scale-95 transition-all cursor-pointer shrink-0"
              title={t('what_to_eat_next')}
            >
              <span className="text-lg">🍽️</span>
              <div className="flex flex-col items-start leading-none text-left">
                <span className="text-xs sm:text-[13px] font-black tracking-tight">{t('bottom_menu_eat')}</span>
                <span className="text-[8.5px] font-black uppercase text-amber-950/80 mt-0.5">AI Coach</span>
              </div>
            </button>

            {/* 3. 快速記餐 (拍照/手動) */}
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('food-detective-section');
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  setTimeout(() => {
                    const inp = el.querySelector('input[type="text"]');
                    if (inp) inp.focus();
                  }, 400);
                } else {
                  window.scrollTo({ top: 200, behavior: 'smooth' });
                }
              }}
              className="flex flex-col items-center justify-center py-1.5 px-3 rounded-xl text-zinc-800 hover:text-black hover:bg-zinc-100 active:scale-95 transition-all cursor-pointer min-w-[54px]"
            >
              <Camera size={20} strokeWidth={2.5} />
              <span className="text-xs font-black mt-0.5 tracking-tight">{t('bottom_menu_camera')}</span>
            </button>

            {/* 4. 一鍵補水 +250ml */}
            <button
              type="button"
              onClick={handleQuickWater}
              className="flex flex-col items-center justify-center py-1.5 px-3 rounded-xl text-zinc-800 hover:text-black hover:bg-zinc-100 active:scale-95 transition-all cursor-pointer relative min-w-[54px]"
              title="+250ml"
            >
              <Droplets size={20} strokeWidth={2.5} className="text-sky-500" />
              <span className="text-xs font-black mt-0.5 tracking-tight">{t('bottom_menu_water')}</span>
              {quickWaterToast && (
                <span className="absolute -top-7 left-1/2 -translate-x-1/2 bg-sky-500 text-white font-black text-[10px] px-2 py-0.5 rounded-full border border-black shadow-xs whitespace-nowrap animate-bounce">
                  +250ml 💧
                </span>
              )}
            </button>

            {/* 5. 目標設定 */}
            <button
              type="button"
              onClick={() => {
                setSettingsTab('goals');
                window.dispatchEvent(new CustomEvent('open-settings', { detail: { tab: 'goals' } }));
              }}
              className="flex flex-col items-center justify-center py-1.5 px-3 rounded-xl text-zinc-800 hover:text-black hover:bg-zinc-100 active:scale-95 transition-all cursor-pointer min-w-[54px]"
            >
              <Settings size={20} strokeWidth={2.5} />
              <span className="text-xs font-black mt-0.5 tracking-tight">{t('bottom_menu_goals')}</span>
            </button>
          </motion.nav>
        </div>
      )}
    </div>
  );
}

export default App;
