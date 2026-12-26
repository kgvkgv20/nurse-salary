"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import confetti from "canvas-confetti";
import {
  PiggyBank,
  Plus,
  Minus,
  Trash2,
  Edit3,
  X,
  Check,
  Sparkles,
  Receipt,
  Calendar,
  TrendingUp,
  History,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  FixedExpenseCategory,
  FixedExpenseItem,
  GoalCategory,
  NurseGoal,
  PeriodSummary,
  SavingPlanConfig,
  SavingStrategy,
  SavingTransaction,
} from "@/types";
import {
  computeGoalRoadmap,
  computeSavingCashFlow,
  formatBaht,
  formatDate,
  formatThaiDate,
} from "@/lib/calculations";
import { EXPENSE_CATEGORIES, GOAL_CATEGORIES, generateUUID } from "@/lib/constants";

interface SavingPlanScreenProps {
  summary: PeriodSummary;
  savingPlan: SavingPlanConfig;
  goals: NurseGoal[];
  savingTransactions: SavingTransaction[];
  onSaveSavingPlan: (plan: SavingPlanConfig) => Promise<void>;
  onSaveGoal: (goal: NurseGoal) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onAddTransaction: (tx: Omit<SavingTransaction, "id" | "created_at">) => Promise<void>;
  onDeleteTransaction: (txId: string) => Promise<void>;
}

const PRESET_GOALS: { title: string; targetAmount: number; category: GoalCategory; emoji: string }[] = [
  { title: "เงินสำรองฉุกเฉิน 6 เดือน", targetAmount: 60000, category: "emergency", emoji: "🛡️" },
  { title: "ทริปเที่ยวญี่ปุ่น", targetAmount: 45000, category: "travel", emoji: "✈️" },
  { title: "ปลดหนี้ กยศ.", targetAmount: 60000, category: "debt", emoji: "🎓" },
  { title: "ซื้อ iPad ให้คุณแม่", targetAmount: 25000, category: "family", emoji: "🎁" },
  { title: "เงินดาวน์รถคันแรก", targetAmount: 70000, category: "savings", emoji: "🚗" },
  { title: "รางวัลชีวิตชิ้นใหญ่", targetAmount: 35000, category: "gadget", emoji: "💎" },
];

export const SavingPlanScreen: React.FC<SavingPlanScreenProps> = ({
  summary,
  savingPlan,
  goals,
  savingTransactions,
  onSaveSavingPlan,
  onSaveGoal,
  onDeleteGoal,
  onAddTransaction,
  onDeleteTransaction,
}) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const periodKey = summary.period.period_key;
  const avgOtRate =
    summary.period.rates_snapshot?.ot_m || summary.settings.default_rates.ot_m || 750;

  const periodTransactions = useMemo(
    () => savingTransactions.filter((t) => t.period_key === periodKey),
    [savingTransactions, periodKey]
  );

  const cashFlow = useMemo(
    () => computeSavingCashFlow(summary, savingPlan, periodTransactions),
    [summary, savingPlan, periodTransactions]
  );

  const totalSavedAllGoals = useMemo(
    () => goals.reduce((s, g) => s + (Number(g.currentAmount) || 0), 0),
    [goals]
  );
  const totalTargetAllGoals = useMemo(
    () => goals.reduce((s, g) => s + (Number(g.targetAmount) || 0), 0),
    [goals]
  );
  const overallProgressPct =
    totalTargetAllGoals > 0
      ? Math.min(100, Math.round((totalSavedAllGoals / totalTargetAllGoals) * 100))
      : 0;

  // Modals state
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isPaydayModalOpen, setIsPaydayModalOpen] = useState(false);
  const [quickTxModal, setQuickTxModal] = useState<{
    goal: NurseGoal;
    type: "DEPOSIT" | "WITHDRAW";
  } | null>(null);

  // Local plan draft feedback
  const [planSavedToast, setPlanSavedToast] = useState(false);
  const updatePlan = async (patch: Partial<SavingPlanConfig>) => {
    await onSaveSavingPlan({ ...savingPlan, ...patch });
    setPlanSavedToast(true);
    setTimeout(() => setPlanSavedToast(false), 1600);
  };

  // Fixed expense form state
  const [newExpLabel, setNewExpLabel] = useState("");
  const [newExpAmount, setNewExpAmount] = useState("");
  const [newExpCategory, setNewExpCategory] = useState<FixedExpenseCategory>("housing");

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(newExpAmount);
    if (!newExpLabel.trim() || isNaN(amt) || amt <= 0) return;
    const item: FixedExpenseItem = {
      id: generateUUID(),
      label: newExpLabel.trim(),
      amount: amt,
      category: newExpCategory,
    };
    await updatePlan({ fixed_expenses: [...savingPlan.fixed_expenses, item] });
    setNewExpLabel("");
    setNewExpAmount("");
  };

  const handleRemoveExpense = async (expId: string) => {
    await updatePlan({
      fixed_expenses: savingPlan.fixed_expenses.filter((x) => x.id !== expId),
    });
  };

  // Goal create/edit form state
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [gTitle, setGTitle] = useState("");
  const [gEmoji, setGEmoji] = useState("🎯");
  const [gCategory, setGCategory] = useState<GoalCategory>("savings");
  const [gTarget, setGTarget] = useState("");
  const [gCurrent, setGCurrent] = useState("0");
  const [gTargetDate, setGTargetDate] = useState("");
  const [gAllocPct, setGAllocPct] = useState("0");

  const openCreateGoal = () => {
    setEditingGoalId(null);
    setGTitle("");
    setGEmoji("🎯");
    setGCategory("savings");
    setGTarget("");
    setGCurrent("0");
    setGTargetDate("");
    setGAllocPct(goals.length === 0 ? "100" : "20");
    setIsGoalModalOpen(true);
  };

  const openEditGoal = (g: NurseGoal) => {
    setEditingGoalId(g.id);
    setGTitle(g.title);
    setGEmoji(g.emoji || "🎯");
    setGCategory(g.category || "savings");
    setGTarget(String(g.targetAmount));
    setGCurrent(String(g.currentAmount));
    setGTargetDate(g.targetDate || "");
    setGAllocPct(String(g.allocationPercent || 0));
    setIsGoalModalOpen(true);
  };

  const handleSaveGoalForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = parseFloat(gTarget);
    const currentNum = parseFloat(gCurrent) || 0;
    const allocNum = Math.min(100, Math.max(0, parseFloat(gAllocPct) || 0));
    if (!gTitle.trim() || isNaN(targetNum) || targetNum <= 0) {
      alert("กรุณากรอกชื่อเป้าหมายและยอดเงินเป้าหมายให้ถูกต้อง");
      return;
    }

    const goal: NurseGoal = {
      id: editingGoalId || `new-${generateUUID()}`,
      line_user_id: summary.settings.line_user_id,
      title: gTitle.trim(),
      emoji: gEmoji || "🎯",
      category: gCategory,
      targetAmount: targetNum,
      currentAmount: Math.max(0, currentNum),
      targetDate: gTargetDate || undefined,
      allocationPercent: allocNum,
      priority: editingGoalId
        ? goals.find((g) => g.id === editingGoalId)?.priority ?? 0
        : goals.length + 1,
      isActive: editingGoalId
        ? Boolean(goals.find((g) => g.id === editingGoalId)?.isActive)
        : goals.length === 0,
    };

    await onSaveGoal(goal);
    setIsGoalModalOpen(false);
  };

  // Quick deposit / withdraw modal state
  const [quickTxAmount, setQuickTxAmount] = useState("");
  const [quickTxNote, setQuickTxNote] = useState("");

  const openQuickTx = (goal: NurseGoal, type: "DEPOSIT" | "WITHDRAW") => {
    setQuickTxModal({ goal, type });
    setQuickTxAmount(type === "DEPOSIT" ? String(avgOtRate) : "");
    setQuickTxNote(type === "DEPOSIT" ? `ออมเข้า${goal.title}` : `ถอนจาก${goal.title}`);
  };

  const handleQuickTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTxModal) return;
    const amt = parseFloat(quickTxAmount);
    if (isNaN(amt) || amt <= 0) {
      alert("กรุณาระบุจำนวนเงินที่ถูกต้อง");
      return;
    }
    await onAddTransaction({
      line_user_id: summary.settings.line_user_id,
      goal_id: quickTxModal.goal.id,
      period_key: periodKey,
      tx_type: quickTxModal.type,
      amount: amt,
      note: quickTxNote.trim() || (quickTxModal.type === "DEPOSIT" ? "ออมเพิ่ม" : "ถอนเงิน"),
      tx_date: formatDate(new Date()),
    });
    if (quickTxModal.type === "DEPOSIT") {
      confetti({
        particleCount: 40,
        spread: 55,
        origin: { y: 0.65 },
        colors: ["#0284c7", "#10b981", "#f59e0b"],
      });
    }
    setQuickTxModal(null);
  };

  // Payday split deposit state
  const [paydayAmountStr, setPaydayAmountStr] = useState(
    String(cashFlow.remainingToPlan > 0 ? cashFlow.remainingToPlan : cashFlow.suggestedSavingAmount)
  );
  const [paydayMode, setPaydayMode] = useState<"auto" | "single">("auto");
  const [paydaySingleGoalId, setPaydaySingleGoalId] = useState<string>(goals[0]?.id || "");
  const [isSubmittingPayday, setIsSubmittingPayday] = useState(false);

  const openPaydayModal = () => {
    const suggested =
      cashFlow.remainingToPlan > 0 ? cashFlow.remainingToPlan : cashFlow.suggestedSavingAmount;
    setPaydayAmountStr(String(suggested > 0 ? suggested : 1000));
    setPaydaySingleGoalId(goals[0]?.id || "");
    setPaydayMode(goals.length > 1 ? "auto" : "single");
    setIsPaydayModalOpen(true);
  };

  const handleConfirmPaydayDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = parseFloat(paydayAmountStr);
    if (isNaN(total) || total <= 0 || goals.length === 0) return;

    setIsSubmittingPayday(true);
    try {
      const today = formatDate(new Date());
      if (paydayMode === "single") {
        const gId = paydaySingleGoalId || goals[0].id;
        await onAddTransaction({
          line_user_id: summary.settings.line_user_id,
          goal_id: gId,
          period_key: periodKey,
          tx_type: "DEPOSIT",
          amount: total,
          note: `ออมวันเงินออกรอบ ${periodKey}`,
          tx_date: today,
        });
      } else {
        // Auto-split by allocationPercent (fallback to equal split if sum === 0)
        const totalAlloc = goals.reduce((s, g) => s + (Number(g.allocationPercent) || 0), 0);
        let allocatedSoFar = 0;
        for (let i = 0; i < goals.length; i++) {
          const g = goals[i];
          const shareRatio =
            totalAlloc > 0
              ? (Number(g.allocationPercent) || 0) / totalAlloc
              : 1 / goals.length;
          if (shareRatio <= 0) continue;
          const isLast = i === goals.length - 1;
          const partAmount = isLast
            ? Math.max(0, Math.round(total - allocatedSoFar))
            : Math.round(total * shareRatio);
          if (partAmount <= 0) continue;
          allocatedSoFar += partAmount;

          await onAddTransaction({
            line_user_id: summary.settings.line_user_id,
            goal_id: g.id,
            period_key: periodKey,
            tx_type: "DEPOSIT",
            amount: partAmount,
            note: `แบ่งออมอัตโนมัติรอบ ${periodKey}`,
            tx_date: today,
          });
        }
      }

      confetti({
        particleCount: 60,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#0284c7", "#38bdf8", "#10b981"],
      });
      setIsPaydayModalOpen(false);
    } finally {
      setIsSubmittingPayday(false);
    }
  };

  // Helper to get allocated monthly amount per goal for Roadmap
  const totalAllocPct = goals.reduce((s, g) => s + (Number(g.allocationPercent) || 0), 0);
  const getSuggestedForGoal = (g: NurseGoal) => {
    if (cashFlow.suggestedSavingAmount <= 0 || goals.length === 0) return 0;
    const ratio =
      totalAllocPct > 0
        ? (Number(g.allocationPercent) || 0) / totalAllocPct
        : 1 / goals.length;
    return Math.round(cashFlow.suggestedSavingAmount * ratio);
  };

  const goalMap = useMemo(() => {
    const map = new Map<string, NurseGoal>();
    goals.forEach((g) => map.set(g.id, g));
    return map;
  }, [goals]);

  return (
    <div className="space-y-3 px-4 py-3 animate-in fade-in duration-200">
      {/* 1. HERO: Total Savings + Cash Flow Card */}
      <div className="bg-gradient-to-br from-white via-emerald-50/40 to-white dark:from-[#0e1726] dark:via-[#0f2422] dark:to-[#0e1726] rounded-2xl p-4 border border-emerald-100 dark:border-emerald-900/60 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <PiggyBank className="w-4 h-4" strokeWidth={2} />
            </div>
            <div>
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase">
                แพลนการเก็บเงิน
              </span>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                เงินออมสะสมทุกกระปุก
              </h2>
            </div>
          </div>

          <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 px-2.5 py-0.5 rounded-full border border-emerald-200/70 dark:border-emerald-800 tabular-nums">
            {overallProgressPct}%
          </span>
        </div>

        <div>
          <div className="flex items-baseline gap-1.5">
            <span
              data-testid="savings-total-balance"
              className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight tabular-nums"
            >
              ฿{formatBaht(totalSavedAllGoals)}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              / ฿{formatBaht(totalTargetAllGoals)}
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-sky-500 rounded-full transition-all duration-500"
              style={{ width: `${overallProgressPct}%` }}
            />
          </div>
        </div>

        {/* Monthly Cash Flow Equation */}
        <div className="bg-white/90 dark:bg-[#131d2e] rounded-xl p-3 border border-sky-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5 text-sky-600" />
              เงินเหลือเก็บจริงรอบนี้
            </span>

            <button
              type="button"
              data-testid="open-expenses-btn"
              onClick={() => setIsExpenseModalOpen(true)}
              className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
            >
              จัดการรายจ่าย ({savingPlan.fixed_expenses.length})
            </button>
          </div>

          <div className="grid grid-cols-3 divide-x divide-sky-100 dark:divide-slate-800 text-center">
            <div className="px-1">
              <span className="text-[10px] text-slate-500 block">รายรับรวม</span>
              <strong
                data-testid="cashflow-income"
                className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              >
                ฿{formatBaht(cashFlow.totalIncomeForPlan)}
              </strong>
            </div>
            <div className="px-1">
              <span className="text-[10px] text-rose-600 dark:text-rose-400 block">รายจ่ายประจำ</span>
              <strong
                data-testid="cashflow-expenses"
                className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums"
              >
                -฿{formatBaht(cashFlow.fixedExpensesTotal)}
              </strong>
            </div>
            <div className="px-1">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-300 block">เหลือเก็บจริง</span>
              <strong
                data-testid="cashflow-free"
                className={`text-xs font-extrabold tabular-nums ${
                  cashFlow.freeCashFlow >= 0
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                ฿{formatBaht(cashFlow.freeCashFlow)}
              </strong>
            </div>
          </div>

          <label className="flex items-center justify-between pt-1.5 border-t border-dashed border-sky-100 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 cursor-pointer">
            <span>รวมฐานเงินเดือน (฿{formatBaht(summary.settings.base_salary)}) ในการวางแผนออม</span>
            <input
              type="checkbox"
              checked={savingPlan.include_base_salary}
              onChange={(e) => updatePlan({ include_base_salary: e.target.checked })}
              className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500"
            />
          </label>
        </div>
      </div>

      {/* 2. PAYDAY AUTO-SPLIT FORMULA CARD */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              สูตรแบ่งออมวันเงินออก
            </h3>
          </div>
          {planSavedToast && (
            <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
              <Check className="w-3 h-3" /> บันทึกแล้ว
            </span>
          )}
        </div>

        {/* Strategy Segmented Buttons */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#f0f6fc] dark:bg-slate-800/80 p-1 rounded-xl border border-sky-100 dark:border-slate-700">
          {(
            [
              { key: "ot_boost", label: "OT Boost" },
              { key: "percent_total", label: "สัดส่วน %" },
              { key: "fixed_amount", label: "ยอดคงที่" },
            ] as { key: SavingStrategy; label: string }[]
          ).map((s) => (
            <button
              key={s.key}
              type="button"
              data-testid={`strategy-${s.key}`}
              onClick={() => updatePlan({ strategy: s.key })}
              className={`h-8 rounded-lg text-[11px] font-semibold transition-all active:scale-95 ${
                savingPlan.strategy === s.key
                  ? "bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Strategy Parameters */}
        {savingPlan.strategy === "ot_boost" && (
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-100 dark:border-slate-800">
              <label className="text-[10px] text-slate-500 block mb-1">ออมรายได้ปกติ (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={savingPlan.income_percent}
                onChange={(e) =>
                  updatePlan({ income_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                }
                className="w-full h-9 px-2.5 bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-emerald-100 dark:border-slate-800">
              <label className="text-[10px] text-emerald-700 dark:text-emerald-400 block mb-1">
                ออมค่า OT / เวรนอก (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={savingPlan.ot_percent}
                onChange={(e) =>
                  updatePlan({ ot_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                }
                className="w-full h-9 px-2.5 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>
        )}

        {savingPlan.strategy === "percent_total" && (
          <div className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-600 dark:text-slate-300">ออมจากรายได้รวมทั้งหมด</span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                max="100"
                value={savingPlan.income_percent}
                onChange={(e) =>
                  updatePlan({ income_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                }
                className="w-20 h-9 px-2.5 text-center bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
              <span className="text-xs font-semibold text-slate-500">%</span>
            </div>
          </div>
        )}

        {savingPlan.strategy === "fixed_amount" && (
          <div className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-600 dark:text-slate-300">ตั้งเป้าออมคงที่ต่อเดือน</span>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">฿</span>
              <input
                type="number"
                min="0"
                step="100"
                value={savingPlan.fixed_monthly_saving}
                onChange={(e) =>
                  updatePlan({ fixed_monthly_saving: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-28 h-9 px-2.5 text-right bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>
        )}

        {/* Recommendation Summary & Action */}
        <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/60 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <div>
              <span className="text-[11px] text-slate-600 dark:text-slate-300 block">
                แนะนำให้ออมรอบนี้
              </span>
              <strong
                data-testid="suggested-saving-amount"
                className="text-xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums"
              >
                ฿{formatBaht(cashFlow.suggestedSavingAmount)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-500 block">ออมแล้วรอบนี้</span>
              <span
                className={`text-sm font-bold tabular-nums inline-flex items-center gap-1 ${
                  cashFlow.isPlanCompleted
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-800 dark:text-slate-200"
                }`}
              >
                {cashFlow.isPlanCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                ฿{formatBaht(cashFlow.netSavedThisPeriod)}
              </span>
            </div>
          </div>

          {cashFlow.freeCashFlow < cashFlow.suggestedSavingAmount && (
            <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg border border-amber-200/70 dark:border-amber-900/50 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>ยอดแนะนำสูงกว่าเงินเหลือเก็บจริงรอบนี้ (฿{formatBaht(Math.max(0, cashFlow.freeCashFlow))}) ปรับสัดส่วนได้ตามสบาย</span>
            </div>
          )}

          <button
            type="button"
            data-testid="payday-deposit-btn"
            disabled={goals.length === 0}
            onClick={openPaydayModal}
            className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {cashFlow.isPlanCompleted
                ? "ออมเพิ่มเข้ากระปุกรอบนี้"
                : `บันทึกออมรอบเดือนนี้ (฿${formatBaht(cashFlow.remainingToPlan)})`}
            </span>
          </button>
        </div>
      </div>

      {/* 3. MULTI-GOAL SAVING BUCKETS */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
            กระปุกเป้าหมาย ({goals.length})
          </h3>
          <button
            type="button"
            data-testid="create-goal-btn"
            onClick={openCreateGoal}
            className="h-8 px-3 rounded-xl bg-white dark:bg-[#0e1726] border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center gap-1 active:scale-95 transition-all shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>สร้างกระปุกใหม่</span>
          </button>
        </div>

        {goals.length === 0 ? (
          <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-6 border border-dashed border-sky-200 dark:border-sky-900 text-center space-y-2">
            <p className="text-xs text-slate-500">ยังไม่มีกระปุกเป้าหมาย เริ่มสร้างใบแรกได้เลย</p>
            <button
              type="button"
              onClick={openCreateGoal}
              className="h-9 px-4 rounded-xl bg-sky-600 text-white text-xs font-semibold"
            >
              + สร้างกระปุกเป้าหมาย
            </button>
          </div>
        ) : (
          goals.map((goal) => {
            const suggestedForGoal = getSuggestedForGoal(goal);
            const roadmap = computeGoalRoadmap(goal, avgOtRate, suggestedForGoal);
            return (
              <div
                key={goal.id}
                data-testid={`goal-card-${goal.id}`}
                className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-slate-800 border border-sky-100 dark:border-slate-700 flex items-center justify-center text-xl shrink-0">
                      {goal.emoji || "🎯"}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {goal.title}
                        </h4>
                        {(goal.allocationPercent || 0) > 0 && (
                          <span className="text-[9px] font-bold bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 px-1.5 py-0.5 rounded border border-sky-100 dark:border-sky-800 shrink-0 tabular-nums">
                            {goal.allocationPercent}%
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        ฿{formatBaht(goal.currentAmount)} / ฿{formatBaht(goal.targetAmount)} ({roadmap.progressPercent}%)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditGoal(goal)}
                      className="w-8 h-8 rounded-lg hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-400 hover:text-sky-600 flex items-center justify-center transition-colors"
                      aria-label={`แก้ไข ${goal.title}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (window.confirm(`ต้องการลบกระปุก "${goal.title}" ใช่หรือไม่?`)) {
                          await onDeleteGoal(goal.id);
                        }
                      }}
                      className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-500 flex items-center justify-center transition-colors"
                      aria-label={`ลบ ${goal.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      roadmap.progressPercent >= 100
                        ? "bg-emerald-500"
                        : "bg-gradient-to-r from-sky-500 to-emerald-500"
                    }`}
                    style={{ width: `${roadmap.progressPercent}%` }}
                  />
                </div>

                {/* Roadmap Calculator Box */}
                <div className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-[#121c2c] border border-sky-100/80 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    {roadmap.remainingAmount <= 0 ? (
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        ถึงเป้าหมายเรียบร้อยแล้ว!
                      </span>
                    ) : goal.targetDate ? (
                      <span className="text-slate-700 dark:text-slate-300 tabular-nums">
                        ต้องเก็บ <strong className="text-sky-700 dark:text-sky-300">฿{formatBaht(roadmap.requiredMonthlySaving)}/ด.</strong>{" "}
                        <span className="text-slate-500">(~{roadmap.requiredOtShiftsPerMonth} เวร OT/ด.)</span>
                      </span>
                    ) : (
                      <span className="text-slate-700 dark:text-slate-300 tabular-nums">
                        เหลืออีก <strong>฿{formatBaht(roadmap.remainingAmount)}</strong> (~{roadmap.shiftsRemaining} เวร OT)
                      </span>
                    )}
                  </div>

                  {roadmap.estimatedCompletionLabel && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-sky-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                      <Calendar className="w-2.5 h-2.5 text-sky-600" />
                      {roadmap.estimatedCompletionLabel}
                    </span>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openQuickTx(goal, "DEPOSIT")}
                    className="h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-xs font-semibold border border-sky-200/80 dark:border-sky-800 flex items-center justify-center gap-1 active:scale-95 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ออมเพิ่ม</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickTx(goal, "WITHDRAW")}
                    className="h-9 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 text-slate-600 dark:text-slate-300 text-xs font-semibold border border-slate-200/80 dark:border-slate-700 flex items-center justify-center gap-1 active:scale-95 transition-all"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>ถอนเงิน</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 4. SAVING HISTORY LEDGER */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-500" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              ประวัติการออมล่าสุด ({savingTransactions.length})
            </h3>
          </div>
        </div>

        {savingTransactions.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">ยังไม่มีรายการฝาก/ถอนเงินออม</p>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {savingTransactions.slice(0, 20).map((tx) => {
              const g = goalMap.get(tx.goal_id);
              const isDep = tx.tx_type === "DEPOSIT";
              return (
                <div
                  key={tx.id}
                  data-testid={`saving-tx-${tx.id}`}
                  className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-[#121c2c] border border-sky-100/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">{g?.emoji || "💰"}</span>
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block truncate">
                        {tx.note || g?.title || "รายการออม"}
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        {formatThaiDate(tx.tx_date, true)} • {g?.title || "-"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`font-bold tabular-nums ${
                        isDep
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {isDep ? "+" : "-"}฿{formatBaht(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(tx.id)}
                      className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-500 flex items-center justify-center transition-colors"
                      aria-label="ลบรายการออม"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: Fixed Expenses Manager */}
      {mounted && isExpenseModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="fixed inset-0" onClick={() => setIsExpenseModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden z-10">
            <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-1 sm:hidden" />
            <div className="flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  รายจ่ายประจำรายเดือน
                </h3>
                <p className="text-[10px] text-slate-500">
                  รวมทั้งหมด ฿{formatBaht(cashFlow.fixedExpensesTotal)} / เดือน
                </p>
              </div>
              <button
                onClick={() => setIsExpenseModalOpen(false)}
                className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
              <div className="space-y-1.5">
                {savingPlan.fixed_expenses.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-3">ยังไม่มีรายจ่ายประจำ</p>
                ) : (
                  savingPlan.fixed_expenses.map((exp) => {
                    const cat = EXPENSE_CATEGORIES.find((c) => c.key === exp.category);
                    return (
                      <div
                        key={exp.id}
                        className="p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span>{cat?.emoji || "📦"}</span>
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {exp.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <strong className="tabular-nums text-rose-600 dark:text-rose-400">
                            ฿{formatBaht(exp.amount)}
                          </strong>
                          <button
                            type="button"
                            onClick={() => handleRemoveExpense(exp.id)}
                            className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-500 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleAddExpense} className="pt-3 border-t border-sky-100 dark:border-slate-800 space-y-2">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  เพิ่มรายจ่ายประจำใหม่
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="เช่น ค่าผ่อนรถ"
                    value={newExpLabel}
                    onChange={(e) => setNewExpLabel(e.target.value)}
                    data-testid="expense-label-input"
                    className="h-10 px-3 bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                    required
                  />
                  <input
                    type="number"
                    placeholder="บาท/เดือน"
                    value={newExpAmount}
                    onChange={(e) => setNewExpAmount(e.target.value)}
                    data-testid="expense-amount-input"
                    className="h-10 px-3 bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={newExpCategory}
                    onChange={(e) => setNewExpCategory(e.target.value as FixedExpenseCategory)}
                    className="flex-1 h-10 px-3 bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    data-testid="expense-add-submit"
                    className="h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                  >
                    เพิ่ม
                  </button>
                </div>
              </form>
            </div>

            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-sky-100 dark:border-sky-900">
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(false)}
                className="w-full h-11 rounded-xl bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                เสร็จสิ้น
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Create / Edit Goal */}
      {mounted && isGoalModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="fixed inset-0" onClick={() => setIsGoalModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden z-10">
            <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-1 sm:hidden" />
            <div className="flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingGoalId ? "แก้ไขกระปุกเป้าหมาย" : "สร้างกระปุกเป้าหมายใหม่"}
              </h3>
              <button
                onClick={() => setIsGoalModalOpen(false)}
                className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGoalForm} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
                {!editingGoalId && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESET_GOALS.map((p) => (
                      <button
                        key={p.title}
                        type="button"
                        onClick={() => {
                          setGTitle(p.title);
                          setGEmoji(p.emoji);
                          setGCategory(p.category);
                          setGTarget(String(p.targetAmount));
                        }}
                        className="p-2 rounded-xl border border-sky-100 dark:border-slate-800 bg-[#f7fbfe] dark:bg-slate-900 text-left flex items-center gap-2 text-xs hover:bg-sky-50"
                      >
                        <span>{p.emoji}</span>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {p.title}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gEmoji}
                    onChange={(e) => setGEmoji(e.target.value)}
                    maxLength={4}
                    className="w-12 h-11 text-center text-lg rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700"
                  />
                  <input
                    type="text"
                    placeholder="ชื่อเป้าหมาย เช่น กองทุนแต่งงาน"
                    value={gTitle}
                    onChange={(e) => setGTitle(e.target.value)}
                    data-testid="goal-title-input"
                    required
                    className="flex-1 h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">เป้าหมาย (บาท)</label>
                    <input
                      type="number"
                      step="any"
                      value={gTarget}
                      onChange={(e) => setGTarget(e.target.value)}
                      data-testid="goal-target-input"
                      required
                      className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">เก็บแล้วปัจจุบัน</label>
                    <input
                      type="number"
                      step="any"
                      value={gCurrent}
                      onChange={(e) => setGCurrent(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">วันที่อยากได้ (ไม่บังคับ)</label>
                    <input
                      type="date"
                      value={gTargetDate}
                      onChange={(e) => setGTargetDate(e.target.value)}
                      data-testid="goal-date-input"
                      className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">สัดส่วนแบ่งออม (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={gAllocPct}
                      onChange={(e) => setGAllocPct(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">หมวดหมู่</label>
                  <select
                    value={gCategory}
                    onChange={(e) => setGCategory(e.target.value as GoalCategory)}
                    className="w-full h-10 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {GOAL_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-sky-100 dark:border-sky-900 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(false)}
                  className="flex-1 h-11 rounded-xl bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="goal-save-submit"
                  className="flex-1 h-11 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                >
                  บันทึกกระปุก
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Payday Deposit */}
      {mounted && isPaydayModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="fixed inset-0" onClick={() => setIsPaydayModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl overflow-hidden z-10">
            <div className="flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                บันทึกออมวันเงินออก ({periodKey})
              </h3>
              <button
                onClick={() => setIsPaydayModalOpen(false)}
                className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPaydayDeposit} className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  จำนวนเงินที่จะออมรอบนี้ (บาท)
                </label>
                <input
                  type="number"
                  step="any"
                  value={paydayAmountStr}
                  onChange={(e) => setPaydayAmountStr(e.target.value)}
                  data-testid="payday-amount-input"
                  required
                  className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-base font-bold tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaydayMode("auto")}
                  className={`h-10 rounded-xl border text-xs font-semibold ${
                    paydayMode === "auto"
                      ? "bg-sky-50 border-sky-500 text-sky-900 dark:bg-sky-950/70 dark:text-sky-100"
                      : "border-sky-100 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  กระจายทุกกระปุก (%)
                </button>
                <button
                  type="button"
                  onClick={() => setPaydayMode("single")}
                  className={`h-10 rounded-xl border text-xs font-semibold ${
                    paydayMode === "single"
                      ? "bg-sky-50 border-sky-500 text-sky-900 dark:bg-sky-950/70 dark:text-sky-100"
                      : "border-sky-100 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  เข้ากระปุกเดียว
                </button>
              </div>

              {paydayMode === "single" && (
                <select
                  value={paydaySingleGoalId}
                  onChange={(e) => setPaydaySingleGoalId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.emoji} {g.title}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="submit"
                disabled={isSubmittingPayday}
                data-testid="payday-confirm-btn"
                className="w-full h-12 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-xs disabled:opacity-50"
              >
                {isSubmittingPayday ? "กำลังบันทึก..." : "ยืนยันบันทึกออมเงิน"}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Quick Single Goal Deposit / Withdraw */}
      {mounted && quickTxModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="fixed inset-0" onClick={() => setQuickTxModal(null)} />
          <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl overflow-hidden z-10">
            <div className="flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {quickTxModal.type === "DEPOSIT" ? "ออมเงินเพิ่ม" : "ถอนเงิน"} • {quickTxModal.goal.emoji} {quickTxModal.goal.title}
              </h3>
              <button
                onClick={() => setQuickTxModal(null)}
                className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickTxSubmit} className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3">
              {quickTxModal.type === "DEPOSIT" && (
                <div className="flex gap-1.5">
                  {[avgOtRate, avgOtRate * 2, 3000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setQuickTxAmount(String(amt))}
                      className="flex-1 h-8 rounded-lg bg-[#f0f6fc] dark:bg-slate-800 border border-sky-100 dark:border-slate-700 text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums"
                    >
                      +{formatBaht(amt)}
                    </button>
                  ))}
                </div>
              )}

              <input
                type="number"
                step="any"
                placeholder="จำนวนเงิน (บาท)"
                value={quickTxAmount}
                onChange={(e) => setQuickTxAmount(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-base font-bold tabular-nums text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                placeholder="บันทึกช่วยจำ (ไม่บังคับ)"
                value={quickTxNote}
                onChange={(e) => setQuickTxNote(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className={`w-full h-11 rounded-xl text-white text-xs font-semibold ${
                  quickTxModal.type === "DEPOSIT"
                    ? "bg-sky-600 hover:bg-sky-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {quickTxModal.type === "DEPOSIT" ? "บันทึกออมเพิ่ม" : "ยืนยันการถอน"}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
