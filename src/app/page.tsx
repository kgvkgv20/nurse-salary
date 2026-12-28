"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useLiff } from "@/lib/liff";
import {
  computePeriodInfo,
  calculatePeriodSummary,
  computeSavingCashFlow,
  getCurrentPeriodKey,
  shiftPeriodKey,
} from "@/lib/calculations";
import {
  addExtraLog,
  addExtraPreset,
  addSavingTransaction,
  clearLocalDirtyFlag,
  deleteExtraLog,
  deleteExtraPreset,
  deleteNurseGoal,
  deleteSavingTransaction,
  fetchCloudBootstrap,
  getAllLocalPeriodsAndLogs,
  getExtraPresets,
  getLocalDailySchedule,
  getLocalMigrationSnapshot,
  getLocalSavingPlan,
  getLocalSavingTransactions,
  getNurseGoals,
  getPayPeriod,
  getUserSettings,
  initSeedDataIfEmpty,
  isLocalDirty,
  migrateLocalDataToCloud,
  resetStorageData,
  saveDailySchedule,
  saveFatigueCounts,
  saveNurseGoal,
  saveSavingPlan,
  saveShiftCounts,
  saveSlipReconcile,
  saveUserSettings,
  toggleExtraLogPaid,
} from "@/lib/storage";
import {
  DayScheduleItem,
  ExtraLog,
  ExtraPreset,
  LocalMigrationSnapshot,
  NurseGoal,
  PayPeriod,
  PeriodSummary,
  SavingPlanConfig,
  SavingTransaction,
  ShiftCounts,
  ShiftLabelMappingRule,
  ShiftRates,
  UserSettings,
} from "@/types";
import { Camera, Wallet } from "lucide-react";
import { PeriodHeader } from "@/components/PeriodHeader";
import { BottomNav, NavTab } from "@/components/BottomNav";
import { DashboardScreen } from "@/components/DashboardScreen";
import { AnalyticsScreen } from "@/components/AnalyticsScreen";
import { SavingPlanScreen } from "@/components/SavingPlanScreen";
import { ScheduleWellnessHub } from "@/components/ScheduleWellnessHub";
import { ShiftTallyScreen } from "@/components/ShiftTallyScreen";
import { ScanConfirmPayload } from "@/components/ScanReviewSheet";
import { QuickAddSheet } from "@/components/QuickAddSheet";
import { SettingsScreen } from "@/components/SettingsScreen";
import { CloudMigrationModal } from "@/components/CloudMigrationModal";
import { DEFAULT_SAVING_PLAN_CONFIG, DEFAULT_USER_SETTINGS } from "@/lib/constants";

export default function Home() {
  const liff = useLiff();
  const userId = liff.profile?.userId || DEFAULT_USER_SETTINGS.line_user_id;
  const userDisplayName = liff.profile?.displayName || "พยาบาลเมย์";
  const authMode = liff.authMode;

  // App UI State
  const [currentTab, setCurrentTab] = useState<NavTab>("dashboard");
  const [monthSubTab, setMonthSubTab] = useState<"tally" | "summary">("tally");
  const [isQuickAddOpen, setIsQuickAddOpen] = useState<boolean>(false);
  const [periodKey, setPeriodKey] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [selectedFont, setSelectedFont] = useState<string>("noto");

  // Full App Data States
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [allPeriods, setAllPeriods] = useState<PayPeriod[]>([]);
  const [allExtraLogs, setAllExtraLogs] = useState<ExtraLog[]>([]);
  const [currentPeriod, setCurrentPeriod] = useState<PayPeriod | null>(null);
  const [presets, setPresets] = useState<ExtraPreset[]>([]);
  const [goals, setGoals] = useState<NurseGoal[]>([]);
  const [savingPlan, setSavingPlan] = useState<SavingPlanConfig>(DEFAULT_SAVING_PLAN_CONFIG);
  const [savingTransactions, setSavingTransactions] = useState<SavingTransaction[]>([]);
  const [schedulesMap, setSchedulesMap] = useState<Record<string, DayScheduleItem[]>>({});

  // Migration Modal State
  const [migrationSnapshot, setMigrationSnapshot] = useState<LocalMigrationSnapshot | null>(null);

  // Set dynamic current periodKey on client mount (avoids prerender new Date() error in Next.js 16)
  useEffect(() => {
    setPeriodKey(getCurrentPeriodKey(new Date()));
  }, []);

  // Load and apply theme & font
  useEffect(() => {
    const savedTheme = (localStorage.getItem("nursepay_theme") as "light" | "dark") || "light";
    setTheme(savedTheme);
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    const savedFont = localStorage.getItem("nursepay_font") || "noto";
    setSelectedFont(savedFont);
    document.documentElement.setAttribute("data-font", savedFont);
  }, []);

  const handleToggleTheme = () => {
    const newTheme = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    localStorage.setItem("nursepay_theme", newTheme);
    if (newTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const handleChangeFont = (newFont: string) => {
    setSelectedFont(newFont);
    localStorage.setItem("nursepay_font", newFont);
    document.documentElement.setAttribute("data-font", newFont);
    if (authMode === "cloud") {
      void saveUserSettings({ ...settings, selected_font: newFont as UserSettings["selected_font"] }, "cloud");
    }
  };

  // Load full dataset (Cloud bootstrap OR Local repository)
  const loadData = useCallback(async () => {
    if (!liff.isReady || !periodKey) return;
    try {
      setLoading(true);

      if (authMode === "cloud") {
        const data = await fetchCloudBootstrap();
        setSettings(data.settings);
        setAllPeriods(data.periods);
        setAllExtraLogs(data.extraLogs);
        setPresets(data.presets);
        setGoals(data.goals);
        setSavingPlan(data.savingPlan);
        setSavingTransactions(data.savingTransactions);
        setSchedulesMap(data.schedules);

        let period = data.periods.find((p) => p.period_key === periodKey);
        if (!period) {
          period = await getPayPeriod(userId, periodKey, data.settings, "cloud");
          setAllPeriods((prev) => [...prev, period!]);
        }
        setCurrentPeriod(period);

        // First-time login migration prompt if local device has real edited data
        if (liff.isNewCloudUser && isLocalDirty()) {
          setMigrationSnapshot(getLocalMigrationSnapshot(DEFAULT_USER_SETTINGS.line_user_id));
        }
      } else {
        initSeedDataIfEmpty(userId);
        const userSettings = await getUserSettings(userId, "local");
        setSettings(userSettings);

        const period = await getPayPeriod(userId, periodKey, userSettings, "local");
        setCurrentPeriod(period);

        const { periods, extraLogs } = getAllLocalPeriodsAndLogs(userId);
        setAllPeriods(periods);
        setAllExtraLogs(extraLogs);

        const userPresets = await getExtraPresets(userId);
        setPresets(userPresets);

        const userGoals = await getNurseGoals(userId);
        setGoals(userGoals);

        setSavingPlan(getLocalSavingPlan(userId));
        setSavingTransactions(getLocalSavingTransactions());

        const sched = getLocalDailySchedule(periodKey);
        if (sched) {
          setSchedulesMap((prev) => ({ ...prev, [periodKey]: sched }));
        }
      }
    } catch (err) {
      console.error("Error loading data:", err);
    } finally {
      setLoading(false);
    }
  }, [liff.isReady, liff.isNewCloudUser, authMode, userId, periodKey]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Derived data for active period
  const extraLogs = useMemo(
    () =>
      currentPeriod
        ? allExtraLogs
            .filter((l) => l.period_id === currentPeriod.id)
            .sort((a, b) => b.work_date.localeCompare(a.work_date))
        : [],
    [allExtraLogs, currentPeriod]
  );

  const periodInfo = computePeriodInfo(
    periodKey || "2026-12",
    settings.cutoff_start_day,
    settings.payout_month_offset
  );

  const summary: PeriodSummary | null = currentPeriod
    ? calculatePeriodSummary(currentPeriod, settings, extraLogs)
    : null;

  const savingCashFlow = useMemo(() => {
    if (!summary) return null;
    const pTxs = savingTransactions.filter((t) => t.period_key === periodKey);
    return computeSavingCashFlow(summary, savingPlan, pTxs);
  }, [summary, savingPlan, savingTransactions, periodKey]);

  // Period Navigation
  const handlePrevPeriod = () => setPeriodKey((prev) => shiftPeriodKey(prev, -1));
  const handleNextPeriod = () => setPeriodKey((prev) => shiftPeriodKey(prev, 1));

  const handleJumpToPeriod = (targetKey: string) => {
    setPeriodKey(targetKey);
    setCurrentTab("dashboard");
    setMonthSubTab("summary");
  };

  // Actions (all respect authMode)
  const handleSaveShiftCounts = async (counts: ShiftCounts, ratesSnapshot: ShiftRates) => {
    if (!currentPeriod) return;
    await saveShiftCounts(currentPeriod.id, counts, ratesSnapshot, authMode);
    await loadData();
  };

  const handleSaveLabelRules = async (rules: ShiftLabelMappingRule[]) => {
    const nextSettings: UserSettings = { ...settings, scan_label_mappings: rules };
    await saveUserSettings(nextSettings, authMode);
    setSettings(nextSettings);
  };

  const handleSaveCalendarUrl = async (url: string) => {
    const cleaned = url.trim();
    const nextSettings: UserSettings = {
      ...settings,
      calendar_ics_url: cleaned || undefined,
    };
    await saveUserSettings(nextSettings, authMode);
    setSettings(nextSettings);
  };

  const handleApplyScannedSchedule = async (payload: ScanConfirmPayload) => {
    if (!currentPeriod) return;

    // 1. Merge or replace shift counts
    const baseCounts = currentPeriod.shift_counts;
    const nextCounts: ShiftCounts =
      payload.applyMode === "add"
        ? {
            m: (baseCounts.m || 0) + (payload.counts.m || 0),
            a: (baseCounts.a || 0) + (payload.counts.a || 0),
            n: (baseCounts.n || 0) + (payload.counts.n || 0),
            ot_m: (baseCounts.ot_m || 0) + (payload.counts.ot_m || 0),
            ot_a: (baseCounts.ot_a || 0) + (payload.counts.ot_a || 0),
            ot_n: (baseCounts.ot_n || 0) + (payload.counts.ot_n || 0),
            holiday: (baseCounts.holiday || 0) + (payload.counts.holiday || 0),
          }
        : payload.counts;

    await saveShiftCounts(currentPeriod.id, nextCounts, currentPeriod.rates_snapshot, authMode);

    // 2. Persist custom label rules if edited & remembered
    if (payload.updatedRules) {
      const nextSettings: UserSettings = {
        ...settings,
        scan_label_mappings: payload.updatedRules,
      };
      await saveUserSettings(nextSettings, authMode);
      setSettings(nextSettings);
    }

    // 3. Auto-sync Off-Day Calendar
    if (payload.calendarDays && payload.calendarDays.length > 0) {
      setSchedulesMap((prev) => ({ ...prev, [periodKey]: payload.calendarDays! }));
      await saveDailySchedule(periodKey, payload.calendarDays, authMode);
    }

    // 4. Auto-update Fatigue Safety Radar
    if (
      payload.quickTurnaroundCount !== undefined ||
      payload.doubleShiftCount !== undefined
    ) {
      await saveFatigueCounts(
        currentPeriod.id,
        payload.quickTurnaroundCount ?? currentPeriod.quick_turnaround_count ?? 0,
        payload.doubleShiftCount ?? currentPeriod.double_shift_count ?? 0,
        authMode
      );
    }

    await loadData();
  };

  const handleSyncCountsFromCalendar = async (partialCounts: Partial<ShiftCounts>) => {
    if (!currentPeriod) return;
    const merged: ShiftCounts = { ...currentPeriod.shift_counts, ...partialCounts };
    await saveShiftCounts(currentPeriod.id, merged, currentPeriod.rates_snapshot, authMode);
    await loadData();
  };

  const handleSaveReconcile = async (actualSlip: number | null, note: string) => {
    if (!currentPeriod || !summary) return;
    let newStatus = currentPeriod.reconcile_status;
    if (actualSlip === null) {
      newStatus = "PENDING";
    } else {
      const delta = actualSlip - summary.expectedHospitalSlip;
      if (Math.abs(delta) < 0.01) newStatus = "MATCHED";
      else if (delta < 0) newStatus = "DISCREPANCY";
      else newStatus = "OVERPAID";
    }
    await saveSlipReconcile(currentPeriod.id, actualSlip, note, newStatus, authMode);
    await loadData();
  };

  const handleToggleLogPaid = async (logId: string, isPaid: boolean) => {
    await toggleExtraLogPaid(logId, isPaid, authMode);
    await loadData();
  };

  const handleDeleteLog = async (logId: string) => {
    await deleteExtraLog(logId, authMode);
    await loadData();
  };

  const handleAddLog = async (log: Omit<ExtraLog, "id" | "created_at">) => {
    await addExtraLog(log, authMode);
    await loadData();
  };

  const handleSaveSettings = async (newSettings: UserSettings) => {
    await saveUserSettings(newSettings, authMode);
    setSettings(newSettings);
    await loadData();
  };

  const handleAddPreset = async (preset: Omit<ExtraPreset, "id" | "created_at">) => {
    await addExtraPreset(preset, authMode);
    await loadData();
  };

  const handleDeletePreset = async (presetId: string) => {
    await deleteExtraPreset(presetId, authMode);
    await loadData();
  };

  const handleSaveSavingPlan = async (plan: SavingPlanConfig) => {
    const saved = await saveSavingPlan(plan, authMode);
    setSavingPlan(saved);
  };

  const handleSaveGoal = async (goal: NurseGoal) => {
    await saveNurseGoal(goal, authMode);
    await loadData();
  };

  const handleDeleteGoal = async (goalId: string) => {
    await deleteNurseGoal(goalId, authMode);
    await loadData();
  };

  const handleAddSavingTransaction = async (tx: Omit<SavingTransaction, "id" | "created_at">) => {
    await addSavingTransaction(tx, authMode);
    await loadData();
  };

  const handleDeleteSavingTransaction = async (txId: string) => {
    await deleteSavingTransaction(txId, authMode);
    await loadData();
  };

  const handleSaveScheduleDays = async (pKey: string, days: DayScheduleItem[]) => {
    setSchedulesMap((prev) => ({ ...prev, [pKey]: days }));
    await saveDailySchedule(pKey, days, authMode);
  };

  const handleSaveFatigueCounts = async (quickTurnaround: number, doubleShift: number) => {
    if (!currentPeriod) return;
    await saveFatigueCounts(currentPeriod.id, quickTurnaround, doubleShift, authMode);
    await loadData();
  };

  const handleResetData = () => {
    resetStorageData();
    loadData();
  };

  const handleConfirmMigration = async () => {
    if (!migrationSnapshot) return;
    await migrateLocalDataToCloud(migrationSnapshot);
    setMigrationSnapshot(null);
    liff.clearNewUserFlag();
    await loadData();
  };

  const handleStartFresh = () => {
    clearLocalDirtyFlag();
    setMigrationSnapshot(null);
    liff.clearNewUserFlag();
  };

  const pendingCount = 0;

  const hidePeriodSelector = currentTab === "analytics" || currentTab === "settings";

  return (
    <div
      className={`min-h-screen ${
        theme === "dark" ? "dark" : ""
      } bg-[#e8f1f8] dark:bg-[#05080e] flex justify-center text-slate-900 dark:text-slate-100 selection:bg-sky-500 selection:text-white transition-colors duration-150`}
    >
      <main className="w-full max-w-md min-h-screen bg-[#f1f6fb] dark:bg-[#080d16] flex flex-col relative border-x border-sky-100/90 dark:border-sky-950 shadow-sm transition-colors duration-150">
        <PeriodHeader
          periodInfo={periodInfo}
          onPrevPeriod={handlePrevPeriod}
          onNextPeriod={handleNextPeriod}
          onSelectPeriodKey={(key) => setPeriodKey(key)}
          displayName={settings.display_name || userDisplayName}
          pictureUrl={liff.profile?.pictureUrl || settings.picture_url}
          isMock={liff.isMock}
          authMode={authMode}
          lineConfigured={liff.lineConfigured}
          isLoggedIn={liff.isLoggedIn}
          onLoginWithLine={liff.loginWithLine}
          hidePeriodSelector={hidePeriodSelector}
          onOpenSettings={() => setCurrentTab("settings")}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          selectedFont={selectedFont}
          onChangeFont={handleChangeFont}
        />

        <div className="flex-1 pb-24">
          {loading || !summary ? (
            <div className="flex flex-col items-center justify-center py-24 gap-2.5 text-slate-400">
              <div className="w-6 h-6 border-2 border-slate-300 dark:border-slate-700 border-t-sky-600 rounded-full animate-spin" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                กำลังคำนวณยอดเวร...
              </p>
            </div>
          ) : (
            <>
              {currentTab === "dashboard" && currentPeriod && (
                <>
                  {/* Top Sub-Tab Switcher on เดือนนี้: สแกน & นับเวร (Default) | สรุปยอด & ตรวจสลิป */}
                  <div className="px-4 pt-2.5 pb-0.5">
                    <div className="grid grid-cols-2 gap-1.5 bg-[#e6f1fb] dark:bg-[#111c2e] p-1 rounded-xl border border-sky-100 dark:border-sky-900/70">
                      <button
                        type="button"
                        data-testid="month-subtab-tally"
                        onClick={() => setMonthSubTab("tally")}
                        className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                          monthSubTab === "tally"
                            ? "bg-white dark:bg-[#1b2b45] text-sky-700 dark:text-sky-300 shadow-2xs"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>สแกน & นับเวร</span>
                      </button>
                      <button
                        type="button"
                        data-testid="month-subtab-summary"
                        onClick={() => setMonthSubTab("summary")}
                        className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                          monthSubTab === "summary"
                            ? "bg-white dark:bg-[#1b2b45] text-sky-700 dark:text-sky-300 shadow-2xs"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>สรุปยอด & ตรวจสลิป</span>
                      </button>
                    </div>
                  </div>

                  {monthSubTab === "tally" ? (
                    <ShiftTallyScreen
                      key={`tally-${currentPeriod.id}`}
                      period={currentPeriod}
                      settings={settings}
                      onSaveShiftCounts={handleSaveShiftCounts}
                      onApplyScannedSchedule={handleApplyScannedSchedule}
                      onSaveLabelRules={handleSaveLabelRules}
                      onSaveCalendarUrl={handleSaveCalendarUrl}
                      onSwitchToSummary={() => setMonthSubTab("summary")}
                    />
                  ) : (
                    <DashboardScreen
                      key={`dash-${currentPeriod.id}`}
                      userId={userId}
                      periodKey={periodKey}
                      summary={summary}
                      onOpenTally={() => setMonthSubTab("tally")}
                      onOpenQuickAdd={() => setIsQuickAddOpen(true)}
                      onNavigateToWellness={() => setCurrentTab("wellness")}
                      onNavigateToSavings={() => setCurrentTab("savings")}
                      savedThisPeriod={savingCashFlow?.netSavedThisPeriod || 0}
                      suggestedSavingThisPeriod={savingCashFlow?.suggestedSavingAmount || 0}
                      onSaveReconcile={handleSaveReconcile}
                      onToggleLogPaid={handleToggleLogPaid}
                      onDeleteLog={handleDeleteLog}
                      onSelectPeriodKey={(key) => setPeriodKey(key)}
                      userName={settings.display_name}
                    />
                  )}
                </>
              )}

              {currentTab === "analytics" && (
                <AnalyticsScreen
                  periods={allPeriods}
                  allLogs={allExtraLogs}
                  settings={settings}
                  authMode={authMode}
                  isInClient={liff.isInClient}
                  onJumpToPeriod={handleJumpToPeriod}
                />
              )}

              {currentTab === "savings" && (
                <SavingPlanScreen
                  summary={summary}
                  savingPlan={savingPlan}
                  goals={goals}
                  savingTransactions={savingTransactions}
                  onSaveSavingPlan={handleSaveSavingPlan}
                  onSaveGoal={handleSaveGoal}
                  onDeleteGoal={handleDeleteGoal}
                  onAddTransaction={handleAddSavingTransaction}
                  onDeleteTransaction={handleDeleteSavingTransaction}
                />
              )}

              {(currentTab === "schedule" || currentTab === "wellness") && currentPeriod && (
                <ScheduleWellnessHub
                  key={currentTab}
                  initialSubTab={currentTab === "wellness" ? "wellness" : "calendar"}
                  period={currentPeriod}
                  summary={summary}
                  goals={goals}
                  savedScheduleDays={schedulesMap[periodKey] || null}
                  onSaveScheduleDays={handleSaveScheduleDays}
                  onSyncCountsFromCalendar={handleSyncCountsFromCalendar}
                  onSaveFatigueCounts={handleSaveFatigueCounts}
                  onNavigateToSavings={() => setCurrentTab("savings")}
                  onBackToDashboard={() => setCurrentTab("dashboard")}
                />
              )}

              {currentTab === "tally" && currentPeriod && (
                <ShiftTallyScreen
                  key={currentPeriod.id}
                  period={currentPeriod}
                  settings={settings}
                  onSaveShiftCounts={handleSaveShiftCounts}
                  onApplyScannedSchedule={handleApplyScannedSchedule}
                  onSaveLabelRules={handleSaveLabelRules}
                  onSaveCalendarUrl={handleSaveCalendarUrl}
                  onSwitchToSummary={() => {
                    setCurrentTab("dashboard");
                    setMonthSubTab("summary");
                  }}
                />
              )}

              {currentTab === "settings" && (
                <SettingsScreen
                  settings={settings}
                  presets={presets}
                  onSaveSettings={handleSaveSettings}
                  onAddPreset={handleAddPreset}
                  onDeletePreset={handleDeletePreset}
                  onResetData={handleResetData}
                  isMock={liff.isMock}
                  authMode={authMode}
                  cloudConfigured={liff.cloudConfigured}
                  lineConfigured={liff.lineConfigured}
                  isLoggedIn={liff.isLoggedIn}
                  pictureUrl={liff.profile?.pictureUrl || settings.picture_url}
                  onLoginWithLine={liff.loginWithLine}
                  onLogout={liff.logout}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  selectedFont={selectedFont}
                  onChangeFont={handleChangeFont}
                  onBackToDashboard={() => {
                    setCurrentTab("dashboard");
                    setMonthSubTab("summary");
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* Quick Add Sheet (2 modes: Work / Saving) */}
        {currentPeriod && (
          <QuickAddSheet
            isOpen={isQuickAddOpen}
            onClose={() => setIsQuickAddOpen(false)}
            periodId={currentPeriod.id}
            periodKey={periodKey}
            lineUserId={userId}
            presets={presets}
            goals={goals}
            enableDirectWallet={false}
            hourlyRate={
              (currentPeriod.rates_snapshot && currentPeriod.rates_snapshot.ot_hr) ||
              settings.default_rates.ot_hr ||
              120
            }
            onAddLog={handleAddLog}
            onAddSavingTransaction={handleAddSavingTransaction}
          />
        )}

        {/* First-time LINE Login Migration Modal */}
        {migrationSnapshot && (
          <CloudMigrationModal
            isOpen={Boolean(migrationSnapshot)}
            snapshot={migrationSnapshot}
            displayName={userDisplayName}
            onMigrate={handleConfirmMigration}
            onStartFresh={handleStartFresh}
          />
        )}

        {/* Fixed 5-Tab Finance-First Bottom Navigation */}
        <BottomNav
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          onOpenQuickAdd={() => setIsQuickAddOpen(true)}
          pendingCount={pendingCount}
        />
      </main>
    </div>
  );
}
