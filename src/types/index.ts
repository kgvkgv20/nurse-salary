export type PayoutChannel = 'HOSPITAL' | 'DIRECT';

export type LogType = 'OT_HOURLY' | 'COVER_PEER' | 'EXTERNAL_CLINIC' | 'SELL_SHIFT';

export type ReconcileStatus = 'PENDING' | 'MATCHED' | 'DISCREPANCY' | 'OVERPAID' | 'RESOLVED';

export type AuthMode = 'cloud' | 'local';

export interface AuthSessionUser {
  lineUserId: string;
  displayName: string;
  pictureUrl?: string;
  authMode: AuthMode;
  isNewUser?: boolean;
  cloudConfigured: boolean;
  lineConfigured: boolean;
}

export interface ShiftRates {
  m: number;       // เวรเช้า (Morning)
  a: number;       // เวรบ่าย (Afternoon)
  n: number;       // เวรดึก (Night)
  ot_m: number;    // OT เช้า
  ot_a: number;    // OT บ่าย
  ot_n: number;    // OT ดึก
  holiday: number; // เพิ่มวันหยุดนักขัตฤกษ์ / เวรควง
  ot_hr: number;   // OT รายชั่วโมง
}

export interface ShiftCounts {
  m: number;
  a: number;
  n: number;
  ot_m: number;
  ot_a: number;
  ot_n: number;
  holiday: number;
}

export interface ShiftTimeConfig {
  timeRange: string;  // เช่น "08:00 - 16:00" หรือ "07:00 - 19:00"
  hours: number;      // จำนวนชั่วโมงต่อกะ เช่น 8 หรือ 12
}

export type ShiftTimesMap = { [key in keyof ShiftCounts]?: ShiftTimeConfig };

export interface UserSettings {
  line_user_id: string;
  display_name: string;
  picture_url?: string;
  cutoff_start_day: number;      // 1 - 31 (default 21)
  payout_month_offset: number;   // 0 = same month, 1 = next month
  include_base_salary: boolean;
  base_salary: number;
  enable_direct_wallet?: boolean; // เปิด/ปิด การใช้งานกระเป๋า 2 (เวรนอก & เวรแทนเพื่อน)
  default_rates: ShiftRates;
  shift_times?: ShiftTimesMap;   // ปรับแต่งเวลาและจำนวนชั่วโมงของแต่ละเวร
  selected_font?: "noto" | "kanit" | "anuphan" | "prompt";
  scan_label_mappings?: ShiftLabelMappingRule[]; // กฎจับคู่ป้ายเวรจาก MYDUTY ส่วนตัว
  calendar_ics_url?: string;                     // ลิงก์ปฏิทิน (.ics / webcal://) ที่บันทึกไว้ซิงก์
  created_at?: string;
  updated_at?: string;
}

export interface ExtraPreset {
  id: string;
  line_user_id: string;
  title: string;
  default_amount: number;
  payout_channel: PayoutChannel;
  is_active: boolean;
  created_at?: string;
}

export interface PayPeriod {
  id: string;
  line_user_id: string;
  period_key: string;            // 'YYYY-MM'
  start_date: string;            // 'YYYY-MM-DD'
  end_date: string;              // 'YYYY-MM-DD'
  rates_snapshot: ShiftRates;
  shift_counts: ShiftCounts;
  actual_slip_amount: number | null;
  reconcile_status: ReconcileStatus;
  reconcile_note: string;
  quick_turnaround_count?: number; // เวรบ่ายต่อเช้า (นอน ~4-5 ชม.)
  double_shift_count?: number;     // เวรควง 16 ชม. ติด
  created_at?: string;
  updated_at?: string;
}

export type GoalCategory = 'emergency' | 'travel' | 'debt' | 'family' | 'savings' | 'gadget' | 'other';

export interface NurseGoal {
  id: string;
  line_user_id?: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  category: GoalCategory;
  emoji: string;
  targetDate?: string;
  allocationPercent?: number;
  priority?: number;
  isActive: boolean;
  isArchived?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface GoalProgressInfo {
  goal: NurseGoal;
  remainingAmount: number;
  progressPercent: number;
  ratePerShift: number;
  totalShiftsNeeded: number;
  shiftsCompleted: number;
  shiftsRemaining: number;
  encouragingMessage: string;
}

export interface SavingGoalRoadmap extends GoalProgressInfo {
  monthsRemaining: number | null;
  requiredMonthlySaving: number;
  requiredOtShiftsPerMonth: number;
  estimatedCompletionLabel: string | null;
  isOnTrack: boolean | null;
}

export type FixedExpenseCategory = 'housing' | 'vehicle' | 'family' | 'utility' | 'debt' | 'other';

export interface FixedExpenseItem {
  id: string;
  label: string;
  amount: number;
  category: FixedExpenseCategory;
}

export type SavingStrategy = 'ot_boost' | 'percent_total' | 'fixed_amount';

export interface SavingPlanConfig {
  line_user_id: string;
  strategy: SavingStrategy;
  income_percent: number;        // เช่น 10 หรือ 20 (%)
  ot_percent: number;            // เช่น 50 (% ของค่า OT สำหรับสูตร ot_boost)
  fixed_monthly_saving: number;  // เช่น 5000 (บาท/เดือน สำหรับสูตร fixed_amount)
  include_base_salary: boolean;  // แยกอิสระจากหน้าตรวจสลิป
  fixed_expenses: FixedExpenseItem[];
  updated_at?: string;
}

export interface SavingTransaction {
  id: string;
  line_user_id: string;
  goal_id: string;
  period_key: string;
  tx_type: 'DEPOSIT' | 'WITHDRAW';
  amount: number;
  note: string;
  tx_date: string; // 'YYYY-MM-DD'
  created_at?: string;
}

export interface SavingCashFlowSummary {
  totalIncomeForPlan: number;
  normalIncomeForPlan: number;
  otIncomeForPlan: number;
  directIncomeForPlan: number;
  baseSalaryForPlan: number;
  fixedExpensesTotal: number;
  freeCashFlow: number;
  suggestedSavingAmount: number;
  savedThisPeriod: number;
  withdrawnThisPeriod: number;
  netSavedThisPeriod: number;
  remainingToPlan: number;
  isPlanCompleted: boolean;
}

export type ShiftTypeTag = 'OFF' | 'M' | 'A' | 'N' | 'DOUBLE' | 'QUICK' | 'SPLIT';

export interface DayScheduleItem {
  dateStr: string;
  dayNum: number;
  monthNum: number;
  yearNum: number;
  dayOfWeekThai: string;
  isWeekend: boolean;
  shiftType: ShiftTypeTag;
  label: string;
  note?: string;
}

export interface MonthlyAnalyticsRecord {
  periodKey: string;
  year: string;
  month: number;
  labelShort: string;     // e.g. 'พ.ย.'
  labelTh: string;        // e.g. 'พ.ย. 69'
  normalShiftPay: number; // เวรปกติ (ช/บ/ด)
  otPay: number;          // OT เต็มกะ + วันหยุด + OT ราย ชม. (ในสลิป)
  deductPay: number;      // หักขายเวร (ในสลิป)
  directIncome: number;   // กระเป๋า 2 (นอกสลิป)
  baseSalary: number;     // ฐานเงินเดือน (ถ้ารวม)
  hospitalSlip: number;
  totalIncome: number;
  actualSlipAmount: number | null;
  deltaSlip: number;
  slipStatus: ReconcileStatus;
  shiftCounts: ShiftCounts;
  totalHours: number;
  effectiveHourlyRate: number;
  isMatched: boolean;
}

export interface YearlyAnalyticsPoint {
  key: string;          // 'YYYY-MM' or 'YYYY'
  label: string;        // 'พ.ย.' or '2569'
  subLabel: string;     // 'พ.ย. 69' or '12 รอบ'
  normalShiftPay: number;
  otPay: number;
  directIncome: number;
  baseSalary: number;
  totalIncome: number;
  totalHours: number;
  effectiveHourlyRate: number;
  periodCount: number;
}

export interface MultiYearAnalyticsSummary {
  availableYears: string[];
  selectedYear: string; // 'YYYY' or 'all'
  points: YearlyAnalyticsPoint[];
  monthlyRecords: MonthlyAnalyticsRecord[];
  totalIncome: number;
  totalHospitalSlip: number;
  totalNormalShiftPay: number;
  totalOtPay: number;
  totalDirectIncome: number;
  totalBaseSalary: number;
  avgMonthlyIncome: number;
  peakPoint: YearlyAnalyticsPoint | null;
  yoyChangePercent: number | null;
  totalHours: number;
  effectiveHourlyRate: number;
  shiftTotals: ShiftCounts;
  totalOtShifts: number;
  matchedCount: number;
  reconciledCount: number;
  monthsCount: number;
}

export interface FatigueSafetyStats {
  quickTurnaroundCount: number; // เวรบ่ายต่อเช้า (นอน ~4-5 ชม.)
  doubleShiftCount: number;     // เวรควง 16 ชม. ติด
  nightShiftCount: number;      // เวรดึกสะสม
  sleepDebtHours: number;       // หนี้การนอนสะสม (ชม.)
  safetyScore: number;          // 0 - 100
  fatigueLevel: 'good' | 'moderate' | 'high' | 'critical';
  levelLabel: string;
  levelBadge: string;
  levelColor: string;
  warnings: string[];
  powerNapAdvice: string;
  clinicalSafetyTip: string;
}

export interface ExtraLog {
  id: string;
  period_id: string;
  line_user_id: string;
  work_date: string;             // 'YYYY-MM-DD'
  log_type: LogType;
  title_note: string;
  amount: number;
  payout_channel: PayoutChannel;
  is_paid: boolean;
  created_at?: string;
}

export interface PeriodSummary {
  period: PayPeriod;
  settings: UserSettings;
  extraLogs: ExtraLog[];

  // Shift breakdown
  shiftTotals: { [key in keyof ShiftCounts]: { count: number; rate: number; total: number } };
  shiftSum: number;

  // Extra breakdowns
  extraHospitalSum: number;      // Extra into hospital slip
  deductHospitalSum: number;     // Deductions from slip (e.g. sell shift)

  // Hospital slip wallet
  baseSalaryAmount: number;
  expectedHospitalSlip: number;  // E_hosp
  actualSlipAmount: number | null;
  deltaSlip: number;             // Actual - Expected
  slipStatus: ReconcileStatus;

  // Direct wallet
  directPaidSum: number;         // E_paid
  directPendingSum: number;      // E_pending
  directTotalSum: number;        // E_direct

  // Net total of all wallets combined
  grandTotal: number;
}

export interface PeriodInfo {
  periodKey: string;             // 'YYYY-MM' (Payout month or period ref)
  payoutMonthNameTh: string;     // e.g. 'พ.ย. 2569'
  startDate: string;             // 'YYYY-MM-DD'
  endDate: string;               // 'YYYY-MM-DD'
  shiftRangeLabelTh: string;     // e.g. '21 ต.ค. - 20 พ.ย. 2569'
  fullLabelTh: string;           // e.g. 'รอบเงินออก พ.ย. 69 (เวร 21 ต.ค. - 20 พ.ย.)'
}

export interface CloudBootstrapPayload {
  settings: UserSettings;
  periods: PayPeriod[];
  extraLogs: ExtraLog[];
  presets: ExtraPreset[];
  savingPlan: SavingPlanConfig;
  goals: NurseGoal[];
  savingTransactions: SavingTransaction[];
  schedules: Record<string, DayScheduleItem[]>;
}

export interface LocalMigrationSnapshot {
  isDirty: boolean;
  periodsCount: number;
  extraLogsCount: number;
  goalsCount: number;
  savingTransactionsCount: number;
  settings: UserSettings;
  presets: ExtraPreset[];
  periods: PayPeriod[];
  extraLogs: ExtraLog[];
  savingPlan: SavingPlanConfig;
  goals: NurseGoal[];
  savingTransactions: SavingTransaction[];
  schedules: Record<string, DayScheduleItem[]>;
}

// ==============================================================================
// MYDUTY AI SCHEDULE SCANNER & CUSTOM LABEL MAPPING
// ==============================================================================
export type MappedShiftTarget = keyof ShiftCounts;

export interface ShiftLabelMappingRule {
  id: string;
  matchText: string;            // normalized key e.g. "d/n", "eve", "day (p lt)", "ภารกิจ"
  displayLabel: string;         // friendly display e.g. "D/N ✨"
  colorHint?: string;           // optional color discriminator e.g. "coral-red"
  targets: MappedShiftTarget[]; // 0 = OFF/unpaid, 1 = single shift, 2+ = double/split shift
  calendarTag: ShiftTypeTag;
  isCustom?: boolean;
  isIgnored?: boolean;          // ข้ามถาวรสำหรับอีเวนต์ส่วนตัวในปฏิทิน .ics
}

export interface ScannedDayEntry {
  date: string;                 // 'YYYY-MM-DD'
  rawLabel: string;             // text read from badge e.g. "Eve 🌞", "D/N ✨", "บ/Night 🌕"
  colorHint: string;            // e.g. "green", "sky-blue", "coral-red", "yellow", "teal", "purple", "red"
  isFaded: boolean;             // faded prev/next-month overflow cell in calendar grid
  confidence: "high" | "medium" | "low";
  startTime?: string;           // optional HH:mm from .ics VEVENT
}

export interface ScanScheduleResponse {
  isDemo: boolean;
  sourceApp: string;
  sourceType?: "image" | "ics";
  detectedMonths: string[];     // e.g. ["2027-01"]
  days: ScannedDayEntry[];
  legendSummary: { rawLabel: string; count: number }[];
  warnings: string[];
}

export interface ScannedBadgeGroup {
  key: string;                  // unique group key (normalized label + optional color)
  rawLabel: string;
  colorHint: string;
  count: number;
  dates: string[];
  matchedRule: ShiftLabelMappingRule | null;
  targets: MappedShiftTarget[];
  calendarTag: ShiftTypeTag;
  isUnmapped: boolean;
  isIgnoredPersonal?: boolean;  // นัดส่วนตัว/อีเวนต์ไม่ใช่เวรจากปฏิทิน .ics (ข้ามอัตโนมัติ)
}

export interface AggregatedScanResult {
  filteredDays: ScannedDayEntry[];
  badgeGroups: ScannedBadgeGroup[];
  unmappedCount: number;
  ignoredPersonalCount: number;
  shiftCounts: ShiftCounts;
  estimatedTotal: number;
  calendarDays: DayScheduleItem[];
  offDaysCount: number;
  quickTurnaroundCount: number;
  doubleShiftCount: number;
}
