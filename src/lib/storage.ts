import {
  AuthMode,
  CloudBootstrapPayload,
  DayScheduleItem,
  ExtraLog,
  ExtraPreset,
  LocalMigrationSnapshot,
  NurseGoal,
  PayPeriod,
  SavingPlanConfig,
  SavingTransaction,
  ShiftCounts,
  UserSettings,
} from "@/types";
import { computePeriodInfo, estimateThaiTax, formatDate, getCurrentPeriodKey, shiftPeriodKey, TaxEstimate } from "./calculations";
import {
  DEFAULT_SAVING_PLAN_CONFIG,
  DEFAULT_SHIFT_COUNTS,
  DEFAULT_USER_SETTINGS,
  generateUUID,
} from "./constants";

const STORAGE_KEYS = {
  USER_SETTINGS: "nursepay_user_settings",
  PRESETS: "nursepay_presets",
  PAY_PERIODS: "nursepay_pay_periods",
  EXTRA_LOGS: "nursepay_extra_logs",
  GOALS: "nursepay_goals",
  SAVING_PLAN: "nursepay_saving_plan",
  SAVING_TX: "nursepay_saving_transactions",
  SCHEDULE_PREFIX: "nursepay_schedule_",
  LOCAL_DIRTY: "nursepay_local_dirty",
};

// Default seed presets
const SEED_PRESETS: ExtraPreset[] = [
  {
    id: "preset-1",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "คลินิกหมอสมชาย (17:00-20:00)",
    default_amount: 900,
    payout_channel: "DIRECT",
    is_active: true,
  },
  {
    id: "preset-2",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "รพ.เอกชน B (กะดึก)",
    default_amount: 2000,
    payout_channel: "DIRECT",
    is_active: true,
  },
  {
    id: "preset-3",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "OT อยู่ต่อ 2 ชม. (วอร์ด 5)",
    default_amount: 240,
    payout_channel: "HOSPITAL",
    is_active: true,
  },
];

// Default seed saving plan (with realistic Thai nurse fixed expenses)
export const SEED_SAVING_PLAN: SavingPlanConfig = {
  ...DEFAULT_SAVING_PLAN_CONFIG,
  strategy: "ot_boost",
  income_percent: 10,
  ot_percent: 50,
  fixed_monthly_saving: 6000,
  include_base_salary: true,
  fixed_expenses: [
    { id: "exp-housing", label: "ค่าหอพัก + น้ำไฟ", amount: 5500, category: "housing" },
    { id: "exp-family", label: "ให้ที่บ้านประจำเดือน", amount: 4000, category: "family" },
    { id: "exp-utility", label: "เน็ตมือถือ + ค่าเดินทาง", amount: 1500, category: "utility" },
  ],
};

// Default seed goals for Saving Plan Hub
export const SEED_GOALS: NurseGoal[] = [
  {
    id: "goal-emergency",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "เงินสำรองฉุกเฉิน 6 เดือน",
    targetAmount: 60000,
    currentAmount: 24000,
    category: "emergency",
    emoji: "🛡️",
    targetDate: "2027-06-30",
    allocationPercent: 50,
    priority: 1,
    isActive: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "goal-japan",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "ทริปเที่ยวญี่ปุ่น",
    targetAmount: 45000,
    currentAmount: 18500,
    category: "travel",
    emoji: "✈️",
    targetDate: "2027-11-30",
    allocationPercent: 30,
    priority: 2,
    isActive: false,
    created_at: new Date().toISOString(),
  },
  {
    id: "goal-ipad",
    line_user_id: DEFAULT_USER_SETTINGS.line_user_id,
    title: "ซื้อ iPad ให้คุณแม่",
    targetAmount: 25000,
    currentAmount: 12000,
    category: "family",
    emoji: "🎁",
    targetDate: "2027-08-12",
    allocationPercent: 20,
    priority: 3,
    isActive: false,
    created_at: new Date().toISOString(),
  },
];

// Deterministic seed covering 24 months ending on current dynamic periodKey (2 full years comparison)
function getSeedPeriods(
  userId: string,
  settings: UserSettings
): { periods: PayPeriod[]; logs: ExtraLog[]; savingTxs: SavingTransaction[] } {
  const currentKey = getCurrentPeriodKey(new Date(), settings.cutoff_start_day, settings.payout_month_offset);
  const pattern = [
    { a: 9, n: 8, ot_m: 2, ot_a: 3, ot_n: 2, h: 2 },
    { a: 8, n: 7, ot_m: 2, ot_a: 2, ot_n: 2, h: 1 },
    { a: 10, n: 9, ot_m: 3, ot_a: 3, ot_n: 2, h: 0 },
    { a: 8, n: 8, ot_m: 4, ot_a: 4, ot_n: 3, h: 3 },
    { a: 11, n: 8, ot_m: 1, ot_a: 2, ot_n: 2, h: 2 },
    { a: 9, n: 8, ot_m: 2, ot_a: 2, ot_n: 2, h: 2 },
    { a: 10, n: 8, ot_m: 2, ot_a: 3, ot_n: 2, h: 1 },
    { a: 11, n: 9, ot_m: 1, ot_a: 2, ot_n: 1, h: 0 },
    { a: 9, n: 7, ot_m: 3, ot_a: 3, ot_n: 3, h: 2 },
    { a: 8, n: 8, ot_m: 2, ot_a: 2, ot_n: 2, h: 1 },
    { a: 10, n: 8, ot_m: 2, ot_a: 4, ot_n: 3, h: 2 },
    { a: 10, n: 9, ot_m: 2, ot_a: 3, ot_n: 2, h: 2 },
  ];

  const periods: PayPeriod[] = [];
  const logs: ExtraLog[] = [];
  const savingTxs: SavingTransaction[] = [];

  for (let offset = -23; offset <= 0; offset++) {
    const key = shiftPeriodKey(currentKey, offset);
    const [yStr, mStr] = key.split("-");
    const mIdx = (parseInt(mStr, 10) - 1) % 12;
    const base = pattern[mIdx];
    const isOlderYear = offset < -12;
    const pInfo = computePeriodInfo(key, settings.cutoff_start_day, settings.payout_month_offset);
    const rates = { ...settings.default_rates };

    // Slightly vary older year so YoY % comparison looks natural and informative
    const counts: ShiftCounts = {
      m: 0,
      a: base.a,
      n: base.n,
      ot_m: Math.max(1, base.ot_m - (isOlderYear ? 1 : 0)),
      ot_a: base.ot_a,
      ot_n: base.ot_n,
      holiday: base.h,
    };

    const expectedShift =
      counts.a * rates.a +
      counts.n * rates.n +
      counts.ot_m * rates.ot_m +
      counts.ot_a * rates.ot_a +
      counts.ot_n * rates.ot_n +
      counts.holiday * rates.holiday;

    const isCurrent = offset === 0;
    const isPrev = offset === -1;
    const periodId = `period-${key}`;

    // Add realistic extra logs for recent months and quarterly clinics
    if (isCurrent) {
      logs.push(
        {
          id: `log-cur-1`,
          period_id: periodId,
          line_user_id: userId,
          work_date: `${yStr}-${mStr}-04`,
          log_type: "COVER_PEER",
          title_note: "รับดึกแทนฟ้า",
          amount: 800,
          payout_channel: "DIRECT",
          is_paid: false,
        },
        {
          id: `log-cur-2`,
          period_id: periodId,
          line_user_id: userId,
          work_date: `${yStr}-${mStr}-08`,
          log_type: "OT_HOURLY",
          title_note: "อยู่ต่อเคส CPR ฉุกเฉิน 2 ชม.",
          amount: 240,
          payout_channel: "HOSPITAL",
          is_paid: true,
        },
        {
          id: `log-cur-3`,
          period_id: periodId,
          line_user_id: userId,
          work_date: `${yStr}-${mStr}-12`,
          log_type: "EXTERNAL_CLINIC",
          title_note: "คลินิกหมอสมชาย",
          amount: 900,
          payout_channel: "DIRECT",
          is_paid: true,
        },
        {
          id: `log-cur-4`,
          period_id: periodId,
          line_user_id: userId,
          work_date: `${yStr}-${mStr}-15`,
          log_type: "COVER_PEER",
          title_note: "รับบ่ายแทนเนย",
          amount: 700,
          payout_channel: "DIRECT",
          is_paid: false,
        }
      );
    } else if (mIdx % 2 === 0) {
      logs.push({
        id: `log-${key}-1`,
        period_id: periodId,
        line_user_id: userId,
        work_date: `${yStr}-${mStr}-10`,
        log_type: "EXTERNAL_CLINIC",
        title_note: mIdx % 4 === 0 ? "คลินิกหมอสมชาย" : "รพ.เอกชน B",
        amount: mIdx % 4 === 0 ? 1800 : 2000,
        payout_channel: "DIRECT",
        is_paid: true,
      });
    }

    const extraHosp = isCurrent ? 240 : 0;
    const expectedSlip = expectedShift + extraHosp;
    let actualSlip: number | null = expectedSlip;
    let status: PayPeriod["reconcile_status"] = "MATCHED";
    let note = "";

    if (isCurrent) {
      actualSlip = expectedSlip - 750;
      status = "DISCREPANCY";
      note = "ขาด OT บ่าย 1 เวร แจ้งพี่ธุรการแล้ว";
    } else if (isPrev) {
      actualSlip = expectedSlip;
      status = "MATCHED";
    }

    periods.push({
      id: periodId,
      line_user_id: userId,
      period_key: key,
      start_date: pInfo.startDate,
      end_date: pInfo.endDate,
      rates_snapshot: rates,
      shift_counts: counts,
      actual_slip_amount: actualSlip,
      reconcile_status: status,
      reconcile_note: note,
      quick_turnaround_count: isCurrent ? 2 : isPrev ? 1 : 0,
      double_shift_count: 0,
    });

    // Seed saving transactions for last 3 closed months
    if (offset >= -3 && offset <= -1) {
      savingTxs.push({
        id: `tx-seed-${key}-1`,
        line_user_id: userId,
        goal_id: "goal-emergency",
        period_key: key,
        tx_type: "DEPOSIT",
        amount: 3500,
        note: `ออมวันเงินออกรอบ ${key}`,
        tx_date: `${yStr}-${mStr}-28`,
      });
      savingTxs.push({
        id: `tx-seed-${key}-2`,
        line_user_id: userId,
        goal_id: "goal-japan",
        period_key: key,
        tx_type: "DEPOSIT",
        amount: 2000,
        note: `แบ่งค่า OT ทริปญี่ปุ่น`,
        tx_date: `${yStr}-${mStr}-28`,
      });
    }
  }

  return { periods, logs, savingTxs };
}

// -------------------------------------------------------------
// LOCAL STORAGE HELPERS
// -------------------------------------------------------------
function getLocalItem<T>(key: string, defaultValue: T): T {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultValue;
  } catch {
    return defaultValue;
  }
}

function setLocalItem<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("Error saving to localStorage", err);
  }
}

export function isLocalDirty(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(STORAGE_KEYS.LOCAL_DIRTY) === "true";
}

export function markLocalDirty(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.LOCAL_DIRTY, "true");
}

export function clearLocalDirtyFlag(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.LOCAL_DIRTY);
}

// Initialize seed data safely without overwriting existing user data
export function initSeedDataIfEmpty(userId: string = DEFAULT_USER_SETTINGS.line_user_id): void {
  if (typeof window === "undefined") return;
  const currentSettings = localStorage.getItem(STORAGE_KEYS.USER_SETTINGS);
  if (!currentSettings) {
    const settings: UserSettings = { ...DEFAULT_USER_SETTINGS, line_user_id: userId };
    setLocalItem(STORAGE_KEYS.USER_SETTINGS, settings);
    setLocalItem(STORAGE_KEYS.PRESETS, SEED_PRESETS);

    const { periods, logs, savingTxs } = getSeedPeriods(userId, settings);
    setLocalItem(STORAGE_KEYS.PAY_PERIODS, periods);
    setLocalItem(STORAGE_KEYS.EXTRA_LOGS, logs);
    setLocalItem(STORAGE_KEYS.GOALS, SEED_GOALS);
    setLocalItem(STORAGE_KEYS.SAVING_PLAN, { ...SEED_SAVING_PLAN, line_user_id: userId });
    setLocalItem(STORAGE_KEYS.SAVING_TX, savingTxs);
    return;
  }

  // Upgrade older local storage softly without wiping periods/logs
  if (!localStorage.getItem(STORAGE_KEYS.GOALS)) {
    setLocalItem(STORAGE_KEYS.GOALS, SEED_GOALS);
  }
  if (!localStorage.getItem(STORAGE_KEYS.SAVING_PLAN)) {
    setLocalItem(STORAGE_KEYS.SAVING_PLAN, { ...SEED_SAVING_PLAN, line_user_id: userId });
  }
  if (!localStorage.getItem(STORAGE_KEYS.SAVING_TX)) {
    setLocalItem(STORAGE_KEYS.SAVING_TX, []);
  }
}

export function getLocalMigrationSnapshot(userId: string): LocalMigrationSnapshot {
  initSeedDataIfEmpty(userId);
  const settings = getLocalItem<UserSettings>(STORAGE_KEYS.USER_SETTINGS, {
    ...DEFAULT_USER_SETTINGS,
    line_user_id: userId,
  });
  const presets = getLocalItem<ExtraPreset[]>(STORAGE_KEYS.PRESETS, []);
  const periods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  const extraLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  const savingPlan = getLocalItem<SavingPlanConfig>(STORAGE_KEYS.SAVING_PLAN, {
    ...DEFAULT_SAVING_PLAN_CONFIG,
    line_user_id: userId,
  });
  const goals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, []);
  const savingTransactions = getLocalItem<SavingTransaction[]>(STORAGE_KEYS.SAVING_TX, []);

  const schedules: Record<string, DayScheduleItem[]> = {};
  if (typeof window !== "undefined") {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.SCHEDULE_PREFIX)) {
        const periodKey = k.replace(STORAGE_KEYS.SCHEDULE_PREFIX, "");
        try {
          const parsed = JSON.parse(localStorage.getItem(k) || "[]");
          if (Array.isArray(parsed) && parsed.length > 0) {
            schedules[periodKey] = parsed;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  return {
    isDirty: isLocalDirty(),
    periodsCount: periods.length,
    extraLogsCount: extraLogs.length,
    goalsCount: goals.length,
    savingTransactionsCount: savingTransactions.length,
    settings,
    presets,
    periods,
    extraLogs,
    savingPlan,
    goals,
    savingTransactions,
    schedules,
  };
}

// -------------------------------------------------------------
// CLOUD API HELPERS
// -------------------------------------------------------------
export async function fetchCloudBootstrap(): Promise<CloudBootstrapPayload> {
  const res = await fetch("/api/cloud/bootstrap", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Cloud bootstrap failed: ${res.status}`);
  }
  return (await res.json()) as CloudBootstrapPayload;
}

export async function migrateLocalDataToCloud(snapshot: LocalMigrationSnapshot): Promise<void> {
  const res = await fetch("/api/cloud/migrate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(snapshot),
  });
  if (!res.ok) {
    throw new Error("ไม่สามารถย้ายข้อมูลขึ้น Cloud ได้");
  }
  clearLocalDirtyFlag();
}

// -------------------------------------------------------------
// USER SETTINGS
// -------------------------------------------------------------
export async function getUserSettings(
  lineUserId: string,
  authMode: AuthMode = "local"
): Promise<UserSettings> {
  if (authMode === "cloud") {
    const data = await fetchCloudBootstrap();
    return data.settings;
  }

  initSeedDataIfEmpty(lineUserId);
  return getLocalItem<UserSettings>(STORAGE_KEYS.USER_SETTINGS, {
    ...DEFAULT_USER_SETTINGS,
    line_user_id: lineUserId,
  });
}

export async function saveUserSettings(
  settings: UserSettings,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error("Failed to save settings to cloud");
    return;
  }

  setLocalItem(STORAGE_KEYS.USER_SETTINGS, settings);
  markLocalDirty();
}

// -------------------------------------------------------------
// PAY PERIODS & SNAPSHOTS
// -------------------------------------------------------------
export async function getPayPeriod(
  lineUserId: string,
  periodKey: string,
  settings: UserSettings,
  authMode: AuthMode = "local"
): Promise<PayPeriod> {
  const pInfo = computePeriodInfo(periodKey, settings.cutoff_start_day, settings.payout_month_offset);

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        period_key: periodKey,
        start_date: pInfo.startDate,
        end_date: pInfo.endDate,
        rates_snapshot: { ...settings.default_rates },
        shift_counts: { ...DEFAULT_SHIFT_COUNTS },
        actual_slip_amount: null,
        reconcile_status: "PENDING",
        reconcile_note: "",
      }),
    });
    if (!res.ok) throw new Error("Failed to load period from cloud");
    return (await res.json()) as PayPeriod;
  }

  initSeedDataIfEmpty(lineUserId);
  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  let found = allPeriods.find((p) => p.period_key === periodKey && p.line_user_id === lineUserId);

  if (!found) {
    found = {
      id: `period-${periodKey}-${generateUUID().slice(0, 8)}`,
      line_user_id: lineUserId,
      period_key: periodKey,
      start_date: pInfo.startDate,
      end_date: pInfo.endDate,
      rates_snapshot: { ...settings.default_rates },
      shift_counts: { ...DEFAULT_SHIFT_COUNTS },
      actual_slip_amount: null,
      reconcile_status: "PENDING",
      reconcile_note: "",
    };

    allPeriods.push(found);
    setLocalItem(STORAGE_KEYS.PAY_PERIODS, allPeriods);
  }

  return found;
}

export function getAllLocalPeriodsAndLogs(lineUserId: string): {
  periods: PayPeriod[];
  extraLogs: ExtraLog[];
} {
  initSeedDataIfEmpty(lineUserId);
  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []).filter(
    (p) => p.line_user_id === lineUserId
  );
  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []).filter(
    (l) => l.line_user_id === lineUserId
  );
  return { periods: allPeriods, extraLogs: allLogs };
}

export async function saveShiftCounts(
  periodId: string,
  shiftCounts: ShiftCounts,
  ratesSnapshot?: PayPeriod["rates_snapshot"],
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/periods", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: periodId, shift_counts: shiftCounts, rates_snapshot: ratesSnapshot }),
    });
    if (!res.ok) throw new Error("Failed to save shift counts");
    return;
  }

  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  const index = allPeriods.findIndex((p) => p.id === periodId);
  if (index >= 0) {
    allPeriods[index] = {
      ...allPeriods[index],
      shift_counts: shiftCounts,
      rates_snapshot: ratesSnapshot || allPeriods[index].rates_snapshot,
    };
    setLocalItem(STORAGE_KEYS.PAY_PERIODS, allPeriods);
    markLocalDirty();
  }
}

export async function saveSlipReconcile(
  periodId: string,
  actualSlipAmount: number | null,
  reconcileNote: string,
  reconcileStatus: PayPeriod["reconcile_status"],
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/periods", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: periodId,
        actual_slip_amount: actualSlipAmount,
        reconcile_note: reconcileNote,
        reconcile_status: reconcileStatus,
      }),
    });
    if (!res.ok) throw new Error("Failed to save slip reconciliation");
    return;
  }

  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  const index = allPeriods.findIndex((p) => p.id === periodId);
  if (index >= 0) {
    allPeriods[index] = {
      ...allPeriods[index],
      actual_slip_amount: actualSlipAmount,
      reconcile_note: reconcileNote,
      reconcile_status: reconcileStatus,
    };
    setLocalItem(STORAGE_KEYS.PAY_PERIODS, allPeriods);
    markLocalDirty();
  }
}

// -------------------------------------------------------------
// EXTRA LOGS
// -------------------------------------------------------------
export async function getExtraLogs(periodId: string): Promise<ExtraLog[]> {
  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  return allLogs
    .filter((log) => log.period_id === periodId)
    .sort((a, b) => b.work_date.localeCompare(a.work_date));
}

export async function addExtraLog(
  log: Omit<ExtraLog, "id" | "created_at">,
  authMode: AuthMode = "local"
): Promise<ExtraLog> {
  const newLog: ExtraLog = {
    ...log,
    id: generateUUID(),
    created_at: new Date().toISOString(),
  };

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/extra-logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newLog),
    });
    if (!res.ok) throw new Error("Failed to add extra log");
    return (await res.json()) as ExtraLog;
  }

  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  allLogs.unshift(newLog);
  setLocalItem(STORAGE_KEYS.EXTRA_LOGS, allLogs);
  markLocalDirty();
  return newLog;
}

export async function deleteExtraLog(id: string, authMode: AuthMode = "local"): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch(`/api/cloud/extra-logs?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete extra log");
    return;
  }

  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  setLocalItem(STORAGE_KEYS.EXTRA_LOGS, allLogs.filter((l) => l.id !== id));
  markLocalDirty();
}

export async function toggleExtraLogPaid(
  id: string,
  isPaid: boolean,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/extra-logs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, is_paid: isPaid }),
    });
    if (!res.ok) throw new Error("Failed to update log paid state");
    return;
  }

  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  const index = allLogs.findIndex((l) => l.id === id);
  if (index >= 0) {
    allLogs[index].is_paid = isPaid;
    setLocalItem(STORAGE_KEYS.EXTRA_LOGS, allLogs);
    markLocalDirty();
  }
}

// -------------------------------------------------------------
// EXTRA PRESETS
// -------------------------------------------------------------
export async function getExtraPresets(lineUserId: string): Promise<ExtraPreset[]> {
  const presets = getLocalItem<ExtraPreset[]>(STORAGE_KEYS.PRESETS, SEED_PRESETS);
  return presets.filter((p) => p.line_user_id === lineUserId && p.is_active);
}

export async function addExtraPreset(
  preset: Omit<ExtraPreset, "id" | "created_at">,
  authMode: AuthMode = "local"
): Promise<ExtraPreset> {
  const newPreset: ExtraPreset = {
    ...preset,
    id: generateUUID(),
    created_at: new Date().toISOString(),
  };

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPreset),
    });
    if (!res.ok) throw new Error("Failed to add preset");
    return (await res.json()) as ExtraPreset;
  }

  const all = getLocalItem<ExtraPreset[]>(STORAGE_KEYS.PRESETS, SEED_PRESETS);
  all.push(newPreset);
  setLocalItem(STORAGE_KEYS.PRESETS, all);
  markLocalDirty();
  return newPreset;
}

export async function deleteExtraPreset(id: string, authMode: AuthMode = "local"): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch(`/api/cloud/presets?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete preset");
    return;
  }

  const all = getLocalItem<ExtraPreset[]>(STORAGE_KEYS.PRESETS, SEED_PRESETS);
  setLocalItem(STORAGE_KEYS.PRESETS, all.filter((p) => p.id !== id));
  markLocalDirty();
}

// -------------------------------------------------------------
// HISTORY SUMMARY & ANNUAL SUMMARY
// -------------------------------------------------------------
export async function getHistorySummary(
  lineUserId: string,
  limit: number = 120
): Promise<{
  periodKey: string;
  labelTh: string;
  hospitalSlip: number;
  directIncome: number;
  totalIncome: number;
  isMatched: boolean;
}[]> {
  initSeedDataIfEmpty(lineUserId);
  const settings = getLocalItem<UserSettings>(STORAGE_KEYS.USER_SETTINGS, {
    ...DEFAULT_USER_SETTINGS,
    line_user_id: lineUserId,
  });
  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  const allLogs = getLocalItem<ExtraLog[]>(STORAGE_KEYS.EXTRA_LOGS, []);
  const userPeriods = allPeriods
    .filter((p) => p.line_user_id === lineUserId)
    .sort((a, b) => b.period_key.localeCompare(a.period_key))
    .slice(0, limit)
    .reverse();

  return userPeriods.map((p) => {
    const logs = allLogs.filter((l) => l.period_id === p.id);
    const rates = p.rates_snapshot || settings.default_rates;
    const counts = p.shift_counts || DEFAULT_SHIFT_COUNTS;

    const shiftSum =
      (counts.m || 0) * (rates.m || 0) +
      (counts.a || 0) * (rates.a || 0) +
      (counts.n || 0) * (rates.n || 0) +
      (counts.ot_m || 0) * (rates.ot_m || 0) +
      (counts.ot_a || 0) * (rates.ot_a || 0) +
      (counts.ot_n || 0) * (rates.ot_n || 0) +
      (counts.holiday || 0) * (rates.holiday || 0);

    let extraHosp = 0;
    let deductHosp = 0;
    let direct = 0;

    for (const l of logs) {
      if (l.payout_channel === "HOSPITAL") {
        if (l.log_type === "SELL_SHIFT") deductHosp += Number(l.amount) || 0;
        else extraHosp += Number(l.amount) || 0;
      } else {
        direct += Number(l.amount) || 0;
      }
    }

    const hospitalSlip =
      shiftSum + extraHosp - deductHosp + (settings.include_base_salary ? settings.base_salary : 0);
    const pInfo = computePeriodInfo(p.period_key, settings.cutoff_start_day, settings.payout_month_offset);
    const [yr] = p.period_key.split("-");
    const thaiYrFull = String(parseInt(yr, 10) + 543);
    const thaiYrShort = thaiYrFull.slice(-2);

    return {
      periodKey: p.period_key,
      labelTh: pInfo.payoutMonthNameTh.replace(` ${thaiYrFull}`, ` ${thaiYrShort}`),
      hospitalSlip,
      directIncome: direct,
      totalIncome: hospitalSlip + direct,
      isMatched: p.reconcile_status === "MATCHED",
    };
  });
}

export async function getAnnualSummary(
  lineUserId: string,
  yearStr: string = String(new Date().getFullYear())
): Promise<{
  year: string;
  totalAnnualGross: number;
  totalHospitalSlip: number;
  totalDirectIncome: number;
  monthsCount: number;
  taxEstimate: TaxEstimate;
}> {
  const allHistory = await getHistorySummary(lineUserId, 120);
  const yearPeriods = allHistory.filter((h) => h.periodKey.startsWith(yearStr));
  const totalHospitalSlip = yearPeriods.reduce((s, p) => s + p.hospitalSlip, 0);
  const totalDirectIncome = yearPeriods.reduce((s, p) => s + p.directIncome, 0);
  const totalAnnualGross = totalHospitalSlip + totalDirectIncome;

  return {
    year: yearStr,
    totalAnnualGross,
    totalHospitalSlip,
    totalDirectIncome,
    monthsCount: yearPeriods.length,
    taxEstimate: estimateThaiTax(totalAnnualGross),
  };
}

// -------------------------------------------------------------
// GOALS (MULTI-GOAL SAVING BUCKETS)
// -------------------------------------------------------------
export async function getNurseGoals(lineUserId: string): Promise<NurseGoal[]> {
  initSeedDataIfEmpty(lineUserId);
  return getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
}

export async function saveNurseGoal(
  goal: NurseGoal,
  authMode: AuthMode = "local"
): Promise<NurseGoal> {
  const isNew = !goal.id || goal.id.startsWith("new-");
  const normalized: NurseGoal = {
    ...goal,
    id: isNew ? generateUUID() : goal.id,
    updated_at: new Date().toISOString(),
  };

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/goals", {
      method: isNew ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalized),
    });
    if (!res.ok) throw new Error("Failed to save goal to cloud");
    return (await res.json()) as NurseGoal;
  }

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  const index = allGoals.findIndex((g) => g.id === normalized.id);
  if (index >= 0) {
    allGoals[index] = normalized;
  } else {
    allGoals.push(normalized);
  }
  setLocalItem(STORAGE_KEYS.GOALS, allGoals);
  markLocalDirty();
  return normalized;
}

export async function deleteNurseGoal(
  goalId: string,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch(`/api/cloud/goals?id=${encodeURIComponent(goalId)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete goal");
    return;
  }

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  setLocalItem(STORAGE_KEYS.GOALS, allGoals.filter((g) => g.id !== goalId));

  const allTxs = getLocalItem<SavingTransaction[]>(STORAGE_KEYS.SAVING_TX, []);
  setLocalItem(STORAGE_KEYS.SAVING_TX, allTxs.filter((t) => t.goal_id !== goalId));
  markLocalDirty();
}

export async function setActiveNurseGoal(
  goalId: string,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/goals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: goalId, setActiveOnly: true }),
    });
    if (!res.ok) throw new Error("Failed to set active goal");
    return;
  }

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  setLocalItem(
    STORAGE_KEYS.GOALS,
    allGoals.map((g) => ({ ...g, isActive: g.id === goalId }))
  );
  markLocalDirty();
}

export async function updateGoalCurrentAmount(
  goalId: string,
  addedOrNewAmount: number,
  isAbsolute: boolean = false,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/goals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: goalId, currentAmount: Math.max(0, addedOrNewAmount) }),
    });
    if (!res.ok) throw new Error("Failed to update goal balance");
    return;
  }

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  const index = allGoals.findIndex((g) => g.id === goalId);
  if (index >= 0) {
    const current = allGoals[index].currentAmount || 0;
    allGoals[index].currentAmount = isAbsolute
      ? Math.max(0, addedOrNewAmount)
      : Math.max(0, current + addedOrNewAmount);
    setLocalItem(STORAGE_KEYS.GOALS, allGoals);
    markLocalDirty();
  }
}

// -------------------------------------------------------------
// SAVING PLAN CONFIG & TRANSACTIONS
// -------------------------------------------------------------
export function getLocalSavingPlan(lineUserId: string): SavingPlanConfig {
  initSeedDataIfEmpty(lineUserId);
  return getLocalItem<SavingPlanConfig>(STORAGE_KEYS.SAVING_PLAN, {
    ...SEED_SAVING_PLAN,
    line_user_id: lineUserId,
  });
}

export async function saveSavingPlan(
  plan: SavingPlanConfig,
  authMode: AuthMode = "local"
): Promise<SavingPlanConfig> {
  const updated: SavingPlanConfig = {
    ...plan,
    updated_at: new Date().toISOString(),
  };

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/saving-plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    if (!res.ok) throw new Error("Failed to save saving plan");
    return (await res.json()) as SavingPlanConfig;
  }

  setLocalItem(STORAGE_KEYS.SAVING_PLAN, updated);
  markLocalDirty();
  return updated;
}

export function getLocalSavingTransactions(): SavingTransaction[] {
  return getLocalItem<SavingTransaction[]>(STORAGE_KEYS.SAVING_TX, []).sort((a, b) =>
    (b.tx_date || "").localeCompare(a.tx_date || "") ||
    (b.created_at || "").localeCompare(a.created_at || "")
  );
}

export async function addSavingTransaction(
  tx: Omit<SavingTransaction, "id" | "created_at">,
  authMode: AuthMode = "local"
): Promise<{ transaction: SavingTransaction; goalCurrentAmount?: number }> {
  const normalized: SavingTransaction = {
    ...tx,
    id: generateUUID(),
    tx_date: tx.tx_date || formatDate(new Date()),
    created_at: new Date().toISOString(),
  };

  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/saving-transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalized),
    });
    if (!res.ok) throw new Error("Failed to save saving transaction");
    return (await res.json()) as { transaction: SavingTransaction; goalCurrentAmount?: number };
  }

  const allTxs = getLocalItem<SavingTransaction[]>(STORAGE_KEYS.SAVING_TX, []);
  allTxs.unshift(normalized);
  setLocalItem(STORAGE_KEYS.SAVING_TX, allTxs);

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  const idx = allGoals.findIndex((g) => g.id === normalized.goal_id);
  let nextAmt: number | undefined;
  if (idx >= 0) {
    const cur = Number(allGoals[idx].currentAmount) || 0;
    nextAmt =
      normalized.tx_type === "DEPOSIT"
        ? cur + normalized.amount
        : Math.max(0, cur - normalized.amount);
    allGoals[idx].currentAmount = nextAmt;
    setLocalItem(STORAGE_KEYS.GOALS, allGoals);
  }
  markLocalDirty();
  return { transaction: normalized, goalCurrentAmount: nextAmt };
}

export async function deleteSavingTransaction(
  txId: string,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch(`/api/cloud/saving-transactions?id=${encodeURIComponent(txId)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete saving transaction");
    return;
  }

  const allTxs = getLocalItem<SavingTransaction[]>(STORAGE_KEYS.SAVING_TX, []);
  const target = allTxs.find((t) => t.id === txId);
  if (!target) return;

  setLocalItem(STORAGE_KEYS.SAVING_TX, allTxs.filter((t) => t.id !== txId));

  const allGoals = getLocalItem<NurseGoal[]>(STORAGE_KEYS.GOALS, SEED_GOALS);
  const idx = allGoals.findIndex((g) => g.id === target.goal_id);
  if (idx >= 0) {
    const cur = Number(allGoals[idx].currentAmount) || 0;
    allGoals[idx].currentAmount =
      target.tx_type === "DEPOSIT"
        ? Math.max(0, cur - target.amount)
        : cur + target.amount;
    setLocalItem(STORAGE_KEYS.GOALS, allGoals);
  }
  markLocalDirty();
}

// -------------------------------------------------------------
// DAILY SCHEDULES (OFF-DAY PLANNER)
// -------------------------------------------------------------
export function getLocalDailySchedule(periodKey: string): DayScheduleItem[] | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(`${STORAGE_KEYS.SCHEDULE_PREFIX}${periodKey}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveDailySchedule(
  periodKey: string,
  days: DayScheduleItem[],
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/schedules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ period_key: periodKey, days }),
    });
    if (!res.ok) throw new Error("Failed to save daily schedule");
    return;
  }

  setLocalItem(`${STORAGE_KEYS.SCHEDULE_PREFIX}${periodKey}`, days);
  markLocalDirty();
}

// -------------------------------------------------------------
// FATIGUE & SHIFT SAFETY COUNTS
// -------------------------------------------------------------
export async function saveFatigueCounts(
  periodId: string,
  quickTurnaround: number,
  doubleShift: number,
  authMode: AuthMode = "local"
): Promise<void> {
  if (authMode === "cloud") {
    const res = await fetch("/api/cloud/periods", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: periodId,
        quick_turnaround_count: quickTurnaround,
        double_shift_count: doubleShift,
      }),
    });
    if (!res.ok) throw new Error("Failed to save fatigue counts");
    return;
  }

  const allPeriods = getLocalItem<PayPeriod[]>(STORAGE_KEYS.PAY_PERIODS, []);
  const index = allPeriods.findIndex((p) => p.id === periodId);
  if (index >= 0) {
    allPeriods[index] = {
      ...allPeriods[index],
      quick_turnaround_count: quickTurnaround,
      double_shift_count: doubleShift,
    };
    setLocalItem(STORAGE_KEYS.PAY_PERIODS, allPeriods);
    markLocalDirty();
  }
}

// Reset local demo data to default seed
export function resetStorageData(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.USER_SETTINGS);
  localStorage.removeItem(STORAGE_KEYS.PRESETS);
  localStorage.removeItem(STORAGE_KEYS.PAY_PERIODS);
  localStorage.removeItem(STORAGE_KEYS.EXTRA_LOGS);
  localStorage.removeItem(STORAGE_KEYS.GOALS);
  localStorage.removeItem(STORAGE_KEYS.SAVING_PLAN);
  localStorage.removeItem(STORAGE_KEYS.SAVING_TX);
  clearLocalDirtyFlag();
  initSeedDataIfEmpty();
}
