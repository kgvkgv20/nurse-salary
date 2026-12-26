"use client";

import React, { useState } from "react";
import { CalendarDays, HeartPulse } from "lucide-react";
import { DayScheduleItem, NurseGoal, PayPeriod, PeriodSummary, ShiftCounts } from "@/types";
import { ScheduleScreen } from "./ScheduleScreen";
import { WellnessScreen } from "./WellnessScreen";

interface ScheduleWellnessHubProps {
  initialSubTab?: "calendar" | "wellness";
  period: PayPeriod;
  summary: PeriodSummary;
  goals: NurseGoal[];
  savedScheduleDays?: DayScheduleItem[] | null;
  onSaveScheduleDays: (periodKey: string, days: DayScheduleItem[]) => Promise<void>;
  onSyncCountsFromCalendar: (counts: Partial<ShiftCounts>) => Promise<void>;
  onSaveFatigueCounts: (quickTurnaround: number, doubleShift: number) => Promise<void>;
  onNavigateToSavings: () => void;
  onBackToDashboard: () => void;
}

export const ScheduleWellnessHub: React.FC<ScheduleWellnessHubProps> = ({
  initialSubTab = "calendar",
  period,
  summary,
  goals,
  savedScheduleDays,
  onSaveScheduleDays,
  onSyncCountsFromCalendar,
  onSaveFatigueCounts,
  onNavigateToSavings,
  onBackToDashboard,
}) => {
  const [subTab, setSubTab] = useState<"calendar" | "wellness">(initialSubTab);

  return (
    <div className="space-y-1">
      {/* Sticky Segmented Switcher */}
      <div className="px-4 pt-2.5 pb-0.5">
        <div className="grid grid-cols-2 gap-1.5 bg-[#e6f1fb] dark:bg-[#111c2e] p-1 rounded-xl border border-sky-100 dark:border-sky-900/70">
          <button
            type="button"
            data-testid="hub-tab-calendar"
            onClick={() => setSubTab("calendar")}
            className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
              subTab === "calendar"
                ? "bg-white dark:bg-[#1b2b45] text-sky-700 dark:text-sky-300 shadow-2xs"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>ปฏิทินวันหยุด</span>
          </button>
          <button
            type="button"
            data-testid="hub-tab-wellness"
            onClick={() => setSubTab("wellness")}
            className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
              subTab === "wellness"
                ? "bg-white dark:bg-[#1b2b45] text-emerald-700 dark:text-emerald-300 shadow-2xs"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <HeartPulse className="w-3.5 h-3.5" />
            <span>พลังชีวิต & สูตรนอน</span>
          </button>
        </div>
      </div>

      {subTab === "calendar" ? (
        <ScheduleScreen
          period={period}
          summary={summary}
          savedScheduleDays={savedScheduleDays}
          onSaveScheduleDays={onSaveScheduleDays}
          onSyncCountsFromCalendar={onSyncCountsFromCalendar}
          onBackToDashboard={onBackToDashboard}
        />
      ) : (
        <WellnessScreen
          summary={summary}
          goals={goals}
          onSaveFatigueCounts={onSaveFatigueCounts}
          onNavigateToSavings={onNavigateToSavings}
          onBackToDashboard={onBackToDashboard}
        />
      )}
    </div>
  );
};
