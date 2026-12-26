"use client";

import React from "react";
import {
  Wallet,
  BarChart3,
  Plus,
  PiggyBank,
  CalendarDays,
} from "lucide-react";

export type NavTab =
  | "dashboard"
  | "analytics"
  | "savings"
  | "schedule"
  | "tally"
  | "wellness"
  | "settings";

interface BottomNavProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickAdd: () => void;
  pendingCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentTab,
  onSelectTab,
  onOpenQuickAdd,
  pendingCount = 0,
}) => {
  const isScheduleActive = currentTab === "schedule" || currentTab === "wellness";

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-md border-t border-sky-100/90 dark:border-sky-950/90 shadow-[0_-2px_16px_rgba(2,132,199,0.06)] pb-[max(0.5rem,env(safe-area-inset-bottom))] transition-colors">
      <div className="max-w-md mx-auto px-1.5 h-16 grid grid-cols-5 items-center relative">
        {/* Tab 1: เดือนนี้ */}
        <button
          onClick={() => onSelectTab("dashboard")}
          data-testid="nav-dashboard"
          aria-label="หน้าสรุปเดือนนี้และตรวจสลิป"
          className={`flex flex-col items-center justify-center h-full py-1 transition-all active:scale-[0.92] ${
            currentTab === "dashboard"
              ? "text-sky-600 dark:text-sky-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 font-medium"
          }`}
        >
          <div className="relative flex items-center justify-center">
            <Wallet
              className="w-5 h-5 transition-transform"
              strokeWidth={currentTab === "dashboard" ? 2.3 : 1.8}
            />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                {pendingCount}
              </span>
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight truncate max-w-full">
            เดือนนี้
          </span>
          {currentTab === "dashboard" && (
            <span className="w-1 h-1 rounded-full bg-sky-600 dark:bg-sky-400 mt-0.5" />
          )}
        </button>

        {/* Tab 2: สถิติรวม */}
        <button
          onClick={() => onSelectTab("analytics")}
          data-testid="nav-analytics"
          aria-label="หน้า Dashboard สถิติรายได้รวมหลายปี"
          className={`flex flex-col items-center justify-center h-full py-1 transition-all active:scale-[0.92] ${
            currentTab === "analytics"
              ? "text-sky-600 dark:text-sky-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 font-medium"
          }`}
        >
          <BarChart3
            className="w-5 h-5 transition-transform"
            strokeWidth={currentTab === "analytics" ? 2.3 : 1.8}
          />
          <span className="text-[10px] mt-1 tracking-tight truncate max-w-full">
            สถิติรวม
          </span>
          {currentTab === "analytics" && (
            <span className="w-1 h-1 rounded-full bg-sky-600 dark:bg-sky-400 mt-0.5" />
          )}
        </button>

        {/* Center FAB: จดด่วน */}
        <div className="flex flex-col items-center justify-center h-full">
          <button
            onClick={onOpenQuickAdd}
            data-testid="nav-quick-add"
            aria-label="จดงานงอกหรือออมเงินด่วน"
            className="w-12 h-12 -mt-5 rounded-full bg-sky-600 hover:bg-sky-700 active:scale-[0.90] text-white flex items-center justify-center transition-all border-4 border-[#f1f6fb] dark:border-[#080d16] shadow-md group"
            title="จดงานงอก เวรนอก หรือออมเงินด่วน"
          >
            <Plus
              className="w-6 h-6 group-hover:rotate-90 transition-transform duration-200"
              strokeWidth={2.4}
            />
          </button>
          <span className="text-[9px] mt-0.5 font-semibold text-sky-700 dark:text-sky-400">
            จดด่วน
          </span>
        </div>

        {/* Tab 4: แพลนออม */}
        <button
          onClick={() => onSelectTab("savings")}
          data-testid="nav-savings"
          aria-label="หน้าแพลนการเก็บเงินและกระปุกเป้าหมาย"
          className={`flex flex-col items-center justify-center h-full py-1 transition-all active:scale-[0.92] ${
            currentTab === "savings"
              ? "text-sky-600 dark:text-sky-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 font-medium"
          }`}
        >
          <PiggyBank
            className="w-5 h-5 transition-transform"
            strokeWidth={currentTab === "savings" ? 2.3 : 1.8}
          />
          <span className="text-[10px] mt-1 tracking-tight truncate max-w-full">
            แพลนออม
          </span>
          {currentTab === "savings" && (
            <span className="w-1 h-1 rounded-full bg-sky-600 dark:bg-sky-400 mt-0.5" />
          )}
        </button>

        {/* Tab 5: ตาราง/สุขภาพ */}
        <button
          onClick={() => onSelectTab("schedule")}
          data-testid="nav-schedule"
          aria-label="หน้าตารางเวรและสุขภาพ"
          className={`flex flex-col items-center justify-center h-full py-1 transition-all active:scale-[0.92] ${
            isScheduleActive
              ? "text-sky-600 dark:text-sky-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 font-medium"
          }`}
        >
          <CalendarDays
            className="w-5 h-5 transition-transform"
            strokeWidth={isScheduleActive ? 2.3 : 1.8}
          />
          <span className="text-[10px] mt-1 tracking-tight truncate max-w-full">
            ตาราง/สุขภาพ
          </span>
          {isScheduleActive && (
            <span className="w-1 h-1 rounded-full bg-sky-600 dark:bg-sky-400 mt-0.5" />
          )}
        </button>
      </div>
    </nav>
  );
};
