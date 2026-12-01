import React from 'react';
import NeoCard from './NeoCard';
import { t, getLanguage } from '../lib/translations';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

const ProgressRing = ({ value, max, label }) => {
  const safeValue = Number(value) || 0;
  const safeMax = Number(max) || 0;
  const percentage = safeMax > 0 ? Math.round((safeValue / safeMax) * 100) : 0;
  const displayPercentage = Math.min(percentage, 100);
  
  let ringColor = "#000000";
  
  if (label.includes('🔥')) {
    if (percentage > 110) ringColor = "#f43f5e";
    else if (percentage >= 100) ringColor = "#000000";
    else ringColor = "#FDE047";
  } else if (label.includes('🍖') || label.includes('🍞') || label.includes('🥑')) {
    if (percentage >= 100) ringColor = "#000000";
    else ringColor = "rgba(0,0,0,0.1)";
    if (percentage > 0 && percentage < 100) ringColor = "#FDE047"; 
  } else if (label.includes('🚰')) {
    if (percentage >= 100) ringColor = "#000000";
    else ringColor = "#FDE047";
  }

  const isGram = label.includes('🍖') || label.includes('🍞') || label.includes('🥑');
  const unit = label.includes('🔥') ? 'kcal' : isGram ? 'g' : 'ml';

  return (
    <div className="flex flex-col items-center">
      <div className="w-20 h-20 sm:w-24 sm:h-24 relative flex items-center justify-center">
        <div className="absolute inset-0 rounded-full border-4 sm:border-8 border-gray-100"></div>
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle 
            cx="50" cy="50" r="40"
            fill="none" 
            stroke={ringColor} 
            strokeWidth="8" 
            strokeDasharray="251.33"
            style={{ 
              strokeDashoffset: 251.33 - (251.33 * displayPercentage) / 100,
            }}
            strokeLinecap="round"
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute flex flex-col items-center">
          <span className={`text-sm sm:text-lg font-black ${percentage > 100 && label.includes('🔥') ? 'text-rose-500 animate-pulse' : ''}`}>{percentage}%</span>
        </div>
      </div>
      <span className="mt-2 font-black text-[10px] sm:text-xs uppercase tracking-tight text-zinc-600">{label}</span>
      <span className="text-[9px] sm:text-[10px] text-zinc-500 font-mono font-black mt-0.5">
        {value}/{max}{unit}
      </span>
    </div>
  );
};

const Dashboard = ({ summary, goals, onOpenRecommendation }) => {
  const CALORIE_GOAL = goals.calories || 2000;
  const PROTEIN_GOAL = goals.protein || 100;
  const WATER_GOAL   = goals.water   || 2500;
  const CARBS_GOAL   = goals.carbs   || 200;
  const FAT_GOAL     = goals.fat     || 60;

  // Calculate Macronutrient Calories
  const carbKcal = (summary.carbs || 0) * 4;
  const proteinKcal = (summary.protein || 0) * 4;
  const fatKcal = (summary.fat || 0) * 9;
  const totalMacroKcal = carbKcal + proteinKcal + fatKcal;

  const data = [
    { name: t('dashboard_carbs') || 'Carbs', value: carbKcal, color: '#FDE047', rawGrams: summary.carbs || 0 },
    { name: t('dashboard_protein') || 'Protein', value: proteinKcal, color: '#000000', rawGrams: summary.protein || 0 },
    { name: t('dashboard_fat') || 'Fat', value: fatKcal, color: '#e11d48', rawGrams: summary.fat || 0 },
  ];

  const hasMacroData = totalMacroKcal > 0;
  const chartData = hasMacroData 
    ? data 
    : [
        { name: t('no_logs_today'), value: 1, color: '#e4e4e7', rawGrams: 0 }
      ];

  return (
    <NeoCard className="bg-white">
      <div className="flex items-center justify-between gap-2 mb-6">
        <h2 className="text-xl font-black italic">📅 {t('dashboard_title')}</h2>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('open-settings', { detail: { tab: 'goals', openCalculator: true } }))}
          className="px-2.5 py-1 rounded-xl border-2 border-black bg-[#FEF9C3] hover:bg-accent text-[11px] font-black shadow-neo-xs flex items-center gap-1 active:scale-95 transition-all cursor-pointer shrink-0"
          title={getLanguage() === 'en' ? 'Open BMR & TDEE Calculator' : '開啟基礎代謝率 (BMR) 計算器'}
        >
          <span>⚡</span>
          <span>{getLanguage() === 'en' ? 'BMR / Goals' : 'BMR / 目標'}</span>
        </button>
      </div>

      {goals.show_carbs_fat ? (
        <div className="space-y-6">
          {/* Row 1: Calorie and Water (Symmetric 2-column layout) */}
          <div className="grid grid-cols-2 items-center w-full max-w-[80%] mx-auto">
            <ProgressRing value={summary.calories} max={CALORIE_GOAL} label={`🔥${t('dashboard_calories')}`} />
            <ProgressRing value={summary.water} max={WATER_GOAL} label={`🚰${t('dashboard_water')}`} />
          </div>
          {/* Row 2: Protein, Carbs, and Fat (Symmetric 3-column layout) */}
          <div className="grid grid-cols-3 items-center w-full pt-2 border-t-2 border-dashed border-black/5">
            <ProgressRing value={summary.protein} max={PROTEIN_GOAL} label={`🍖${t('dashboard_protein')}`} />
            <ProgressRing value={summary.carbs || 0} max={CARBS_GOAL} label={`🍞${t('dashboard_carbs')}`} />
            <ProgressRing value={summary.fat || 0} max={FAT_GOAL} label={`🥑${t('dashboard_fat')}`} />
          </div>
          
          {/* Row 3: Macronutrient Calorie Distribution Donut Chart */}
          <div className="pt-4 border-t-2 border-dashed border-black/5 flex items-center justify-between gap-4">
            <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 relative flex items-center justify-center bg-zinc-50 border-2 border-black rounded-full shadow-neo-sm-flat min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <PieChart>
                  <Pie
                    data={chartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={22}
                    outerRadius={38}
                    paddingAngle={hasMacroData ? 4 : 0}
                    dataKey="value"
                    stroke="#000000"
                    strokeWidth={2}
                  >
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute flex flex-col items-center">
                <span className="text-[10px] font-black italic">{hasMacroData ? Math.round(totalMacroKcal) : 0}</span>
                <span className="text-[8px] font-bold opacity-45 uppercase">kcal</span>
              </div>
            </div>

            <div className="flex-1 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mb-1">
                ⚖️ {t('composition') || 'Macro Ratio'} (kcal %)
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-[10px]">
                {data.map(item => {
                  const pct = totalMacroKcal > 0 ? Math.round((item.value / totalMacroKcal) * 100) : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between font-bold">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded border border-black shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="font-black">{item.name}</span>
                        <span className="text-zinc-400 font-normal">({item.rawGrams}g)</span>
                      </div>
                      <span className="font-mono font-black">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 items-center w-full">
          <ProgressRing value={summary.calories} max={CALORIE_GOAL} label={`🔥${t('dashboard_calories')}`} />
          <ProgressRing value={summary.protein} max={PROTEIN_GOAL} label={`🍖${t('dashboard_protein')}`} />
          <ProgressRing value={summary.water} max={WATER_GOAL} label={`🚰${t('dashboard_water')}`} />
        </div>
      )}
      {/* 🍽️ 下一餐吃什麼？AI 智能推薦按鈕 */}
      {onOpenRecommendation && (
        <div className="mt-5 pt-4 border-t-2 border-dashed border-black/10">
          <button
            type="button"
            onClick={onOpenRecommendation}
            className="w-full py-2.5 px-4 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-500 hover:to-yellow-400 text-black border-2 border-black rounded-2xl shadow-neo-sm active:translate-x-0.5 active:translate-y-0.5 font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <span className="text-base sm:text-lg">🍽️</span>
            <span>{t('what_to_eat_next') || '接下來吃什麼？AI 智能推薦'}</span>
            <span className="text-[10px] bg-black text-amber-300 px-2 py-0.5 rounded-full font-bold ml-1 uppercase">
              AI Coach
            </span>
          </button>
        </div>
      )}
    </NeoCard>
  );
};

export default Dashboard;
