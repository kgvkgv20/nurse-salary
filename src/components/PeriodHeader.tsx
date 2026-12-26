"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  User,
  Sun,
  Moon,
  X,
  Stethoscope,
  Settings,
  Cloud,
  LogIn,
} from "lucide-react";
import { AuthMode, PeriodInfo } from "@/types";
import { THAI_MONTH_SHORT } from "@/lib/constants";

interface PeriodHeaderProps {
  periodInfo: PeriodInfo;
  onPrevPeriod: () => void;
  onNextPeriod: () => void;
  onSelectPeriodKey?: (newKey: string) => void;
  displayName: string;
  pictureUrl?: string;
  isMock: boolean;
  authMode?: AuthMode;
  lineConfigured?: boolean;
  isLoggedIn?: boolean;
  onLoginWithLine?: () => void;
  hidePeriodSelector?: boolean;
  onOpenSettings: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  selectedFont?: string;
  onChangeFont?: (newFont: string) => void;
}

export const PeriodHeader: React.FC<PeriodHeaderProps> = ({
  periodInfo,
  onPrevPeriod,
  onNextPeriod,
  onSelectPeriodKey,
  displayName,
  pictureUrl,
  isMock,
  authMode = "local",
  lineConfigured = false,
  isLoggedIn = false,
  onLoginWithLine,
  hidePeriodSelector = false,
  onOpenSettings,
  theme,
  onToggleTheme,
}) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [currentYear, currentMonthStr] = periodInfo.periodKey.split("-");
  const [pickerYear, setPickerYear] = useState<number>(parseInt(currentYear, 10));
  const currentMonthNum = parseInt(currentMonthStr, 10);

  useEffect(() => {
    setPickerYear(parseInt(currentYear, 10));
  }, [currentYear]);

  const handleSelectMonth = (monthIndex: number) => {
    const monthFormatted = String(monthIndex + 1).padStart(2, "0");
    const newKey = `${pickerYear}-${monthFormatted}`;
    if (onSelectPeriodKey) {
      onSelectPeriodKey(newKey);
    }
    setIsPickerOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-md border-b border-sky-100/80 dark:border-sky-950/80 px-4 pt-3 pb-3 transition-colors">
      {/* Top Bar: Brand, User & Theme Toggle */}
      <div className={`flex items-center justify-between ${hidePeriodSelector ? "" : "mb-2.5"}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/80 border border-sky-100 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400 shadow-2xs">
            <Stethoscope className="w-4 h-4" strokeWidth={1.8} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                NursePay
              </span>
              {authMode === "cloud" ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 px-1.5 py-0.5 rounded border border-emerald-200/70 dark:border-emerald-800/60">
                  <Cloud className="w-2.5 h-2.5" />
                  Cloud
                </span>
              ) : (
                <span className="text-[10px] font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/70 px-1.5 py-0.5 rounded border border-sky-100 dark:border-sky-800/60">
                  v2.0
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              คำนวณค่าเวร & แพลนออมเงิน
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick LINE Login Pill when configured but not signed in */}
          {lineConfigured && !isLoggedIn && onLoginWithLine && (
            <button
              onClick={onLoginWithLine}
              className="h-9 px-2.5 rounded-xl bg-[#06C755] hover:bg-[#05b34c] active:scale-[0.96] text-white text-[11px] font-semibold flex items-center gap-1 transition-all shadow-2xs"
              title="เข้าสู่ระบบด้วย LINE เพื่อซิงก์ Cloud"
            >
              <LogIn className="w-3.5 h-3.5" strokeWidth={2} />
              <span>เข้า LINE</span>
            </button>
          )}

          {/* Theme Switcher */}
          <button
            onClick={onToggleTheme}
            aria-label="สลับโหมดแสงสว่างหรือเวรดึก"
            className="w-9 h-9 rounded-xl bg-sky-50/80 dark:bg-slate-800/80 hover:bg-sky-100 dark:hover:bg-slate-700 active:scale-[0.96] transition-all flex items-center justify-center text-slate-600 dark:text-slate-300 border border-sky-100/80 dark:border-slate-700/60"
            title={theme === "dark" ? "เปลี่ยนเป็นโหมดสว่าง ฟ้าขาว" : "เปลี่ยนเป็นโหมดเวรดึก (Dark mode)"}
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" strokeWidth={1.8} />
            ) : (
              <Moon className="w-4 h-4 text-sky-700" strokeWidth={1.8} />
            )}
          </button>

          {/* User Profile & Settings */}
          <button
            onClick={onOpenSettings}
            data-testid="header-settings-btn"
            className="h-9 flex items-center gap-1.5 bg-sky-50/80 dark:bg-slate-800/80 hover:bg-sky-100 dark:hover:bg-slate-700 active:scale-[0.96] transition-all text-xs font-semibold px-2.5 rounded-xl border border-sky-100/90 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 group"
            title="ตั้งค่ารอบเวร เรตค่าเวร และบัญชี LINE"
          >
            {pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={pictureUrl}
                alt={displayName}
                className="w-5 h-5 rounded-full object-cover border border-sky-200 dark:border-slate-600"
              />
            ) : (
              <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={2} />
            )}
            <span className="max-w-[68px] sm:max-w-[96px] truncate font-medium">{displayName}</span>
            <Settings className="w-3 h-3 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors" />
            <span
              className={`w-1.5 h-1.5 rounded-full ${authMode === "cloud" ? "bg-emerald-500" : isMock ? "bg-amber-500" : "bg-sky-500"}`}
              title={authMode === "cloud" ? "เชื่อมต่อ Supabase Cloud" : "โหมดข้อมูลในเครื่อง (Local)"}
            />
          </button>
        </div>
      </div>

      {/* Period Selector Bar (hidden on multi-year Analytics & Settings) */}
      {!hidePeriodSelector && (
        <div className="bg-[#f0f6fc] dark:bg-[#131d2e] rounded-xl p-1.5 border border-sky-100 dark:border-sky-900/60 flex items-center justify-between">
          <button
            onClick={onPrevPeriod}
            aria-label="รอบเดือนก่อนหน้า"
            className="w-10 h-9 rounded-lg hover:bg-white dark:hover:bg-slate-800 active:scale-[0.96] flex items-center justify-center text-slate-600 dark:text-slate-300 border border-transparent hover:border-sky-100 dark:hover:border-slate-700 transition-all"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={2} />
          </button>

          <button
            onClick={() => setIsPickerOpen(true)}
            className="flex-1 py-1 px-2 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800/70 transition-all text-center"
          >
            <div className="flex items-center justify-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.8} />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {periodInfo.payoutMonthNameTh}
              </span>
              <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/80 px-2 py-0.5 rounded-full border border-sky-200/60 dark:border-sky-800">
                รอบเงินออก
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
              รอบเวร: {periodInfo.shiftRangeLabelTh}
            </p>
          </button>

          <button
            onClick={onNextPeriod}
            aria-label="รอบเดือนถัดไป"
            className="w-10 h-9 rounded-lg hover:bg-white dark:hover:bg-slate-800 active:scale-[0.96] flex items-center justify-center text-slate-600 dark:text-slate-300 border border-transparent hover:border-sky-100 dark:hover:border-slate-700 transition-all"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Month Picker Mobile Bottom Sheet */}
      {mounted && isPickerOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150 p-0 sm:p-4 overflow-y-auto">
          <div className="fixed inset-0" onClick={() => setIsPickerOpen(false)} />

          <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[80dvh] my-auto overflow-hidden animate-in slide-in-from-bottom duration-200 z-10">
            <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-1 sm:hidden" />

            <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-900/80 flex items-center justify-center text-sky-600 dark:text-sky-400">
                  <Calendar className="w-4 h-4" strokeWidth={1.8} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    เลือกรอบเดือนที่ต้องการดู
                  </h3>
                  <p className="text-[10px] text-slate-500">สลับรอบเงินออกและย้อนดูข้อมูลได้ทุกปี</p>
                </div>
              </div>
              <button
                onClick={() => setIsPickerOpen(false)}
                className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3 space-y-3">
              <div className="flex items-center justify-between px-2 py-1.5 bg-sky-50/60 dark:bg-slate-800/60 rounded-xl border border-sky-100 dark:border-slate-700">
                <button
                  onClick={() => setPickerYear((y) => y - 1)}
                  className="w-9 h-9 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-center">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    พ.ศ. {pickerYear + 543}
                  </span>
                  <span className="text-[11px] text-slate-500 ml-1 tabular-nums">({pickerYear})</span>
                </div>
                <button
                  onClick={() => setPickerYear((y) => y + 1)}
                  className="w-9 h-9 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors active:scale-95"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {THAI_MONTH_SHORT.map((mName, idx) => {
                  const isSelected =
                    pickerYear === parseInt(currentYear, 10) && idx + 1 === currentMonthNum;
                  return (
                    <button
                      key={mName}
                      onClick={() => handleSelectMonth(idx)}
                      className={`py-3 px-1 rounded-xl text-xs font-medium transition-all active:scale-[0.96] ${
                        isSelected
                          ? "bg-sky-600 text-white font-semibold shadow-xs"
                          : "bg-sky-50/40 dark:bg-slate-800/40 hover:bg-sky-100/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-sky-100/60 dark:border-slate-700/60"
                      }`}
                    >
                      <div>{mName}</div>
                      <div
                        className={`text-[9px] mt-0.5 tabular-nums ${
                          isSelected ? "text-sky-100" : "text-slate-400"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="shrink-0 px-5 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-sky-100 dark:border-sky-900 bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-xs flex items-center justify-between text-xs">
              <button
                onClick={() => {
                  const now = new Date();
                  const y = now.getFullYear();
                  const m = String(now.getMonth() + 1).padStart(2, "0");
                  if (onSelectPeriodKey) onSelectPeriodKey(`${y}-${m}`);
                  setIsPickerOpen(false);
                }}
                className="text-sky-600 dark:text-sky-400 hover:underline font-semibold min-h-[36px] flex items-center"
              >
                กลับสู่เดือนปัจจุบัน
              </button>
              <button
                onClick={() => setIsPickerOpen(false)}
                className="px-4 py-2 rounded-xl bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold transition-colors"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};
