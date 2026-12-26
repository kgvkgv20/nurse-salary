import {
  ExtraLog,
  FatigueSafetyStats,
  GoalProgressInfo,
  MonthlyAnalyticsRecord,
  MultiYearAnalyticsSummary,
  NurseGoal,
  PayPeriod,
  PeriodInfo,
  PeriodSummary,
  ReconcileStatus,
  SavingCashFlowSummary,
  SavingGoalRoadmap,
  SavingPlanConfig,
  SavingTransaction,
  ShiftCounts,
  ShiftRates,
  UserSettings,
  YearlyAnalyticsPoint,
} from "@/types";
import { DEFAULT_SHIFT_COUNTS, THAI_MONTH_FULL, THAI_MONTH_SHORT } from "./constants";

/**
 * Format date to YYYY-MM-DD
 */
export function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Format currency to Thai Baht with comma
 */
export function formatBaht(amount: number | null | undefined, showDecimals: boolean = false): string {
  if (amount === null || amount === undefined || isNaN(amount)) return "0";
  return new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format Date to Thai short string: '21 ต.ค. 69'
 */
export function formatThaiDate(dateStr: string, includeYear: boolean = true): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;

  const day = d.getDate();
  const monthShort = THAI_MONTH_SHORT[d.getMonth()];
  const thaiYearShort = String((d.getFullYear() + 543) % 100).padStart(2, "0");

  return includeYear ? `${day} ${monthShort} ${thaiYearShort}` : `${day} ${monthShort}`;
}

/**
 * Helper to safely clamp days without date rollover bug (e.g. Feb 30 -> Feb 28/29)
 */
function getSafeDate(year: number, monthIndex: number, day: number): Date {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), daysInMonth);
  return new Date(year, monthIndex, safeDay);
}

/**
 * Calculate Period Information (Dates and Thai Labels) - Bug-free across all months & leap years
 * @param periodKey 'YYYY-MM' (Payout month e.g. '2026-11')
 * @param cutoffStartDay e.g. 21
 * @param payoutMonthOffset 0 = paid same month, 1 = paid next month
 */
export function computePeriodInfo(
  periodKey: string,
  cutoffStartDay: number = 21,
  payoutMonthOffset: number = 1
): PeriodInfo {
  const [yStr, mStr] = periodKey.split("-");
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10); // 1 - 12 (Payout month)

  // Determine cycle end date:
  // If offset === 0: work shifts close in the payout month itself (e.g. 21 Oct - 20 Nov, paid late Nov)
  // If offset === 1: work shifts close in the month before payout (e.g. 21 Sep - 20 Oct, paid late Nov)
  const shiftEndMonthIndex = month - 1 - payoutMonthOffset;
  const shiftEndRefDate = new Date(year, shiftEndMonthIndex, 1);
  const shiftEndYear = shiftEndRefDate.getFullYear();
  const shiftEndMonth = shiftEndRefDate.getMonth(); // 0-based

  let endDateObj: Date;
  let startDateObj: Date;

  if (cutoffStartDay === 1) {
    // If cutoff is 1st of month: runs from 1st to last day of that month
    const daysInMonth = new Date(shiftEndYear, shiftEndMonth + 1, 0).getDate();
    startDateObj = new Date(shiftEndYear, shiftEndMonth, 1);
    endDateObj = new Date(shiftEndYear, shiftEndMonth, daysInMonth);
  } else {
    // Cutoff day - 1 of shiftEndMonth
    const endDayTarget = cutoffStartDay - 1;
    endDateObj = getSafeDate(shiftEndYear, shiftEndMonth, endDayTarget);

    // Start date is cutoffStartDay of previous month (shiftEndMonth - 1)
    const prevMonthRef = new Date(shiftEndYear, shiftEndMonth - 1, 1);
    startDateObj = getSafeDate(prevMonthRef.getFullYear(), prevMonthRef.getMonth(), cutoffStartDay);
  }

  const startDate = formatDate(startDateObj);
  const endDate = formatDate(endDateObj);

  // Thai labels
  const payoutThaiYearShort = String((year + 543) % 100).padStart(2, "0");
  const payoutThaiYearFull = year + 543;
  const payoutMonthName = `${THAI_MONTH_SHORT[month - 1]} ${payoutThaiYearShort}`;
  const payoutMonthNameFull = `${THAI_MONTH_FULL[month - 1]} ${payoutThaiYearFull}`;

  const startThai = formatThaiDate(startDate, false);
  const endThai = formatThaiDate(endDate, true);
  const shiftRangeLabelTh = `${startThai} - ${endThai}`;
  const fullLabelTh = `รอบเงินออก ${payoutMonthName} (เวร ${startThai} - ${formatThaiDate(endDate, false)})`;

  return {
    periodKey,
    payoutMonthNameTh: payoutMonthNameFull,
    startDate,
    endDate,
    shiftRangeLabelTh,
    fullLabelTh,
  };
}

/**
 * Given a periodKey 'YYYY-MM', get previous or next month key bug-free
 */
export function shiftPeriodKey(periodKey: string, deltaMonths: number): string {
  const [yStr, mStr] = periodKey.split("-");
  const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + deltaMonths, 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Dynamically determine the current payout periodKey ('YYYY-MM') based on today's date
 * and the user's cutoff_start_day / payout_month_offset settings.
 */
export function getCurrentPeriodKey(
  now: Date = new Date(),
  cutoffStartDay: number = 21,
  payoutMonthOffset: number = 1
): string {
  let refYear = now.getFullYear();
  let refMonth = now.getMonth(); // 0-based

  // If today is on/after cutoff day, shifts belong to the next cutoff cycle
  if (cutoffStartDay > 1 && now.getDate() >= cutoffStartDay) {
    refMonth += 1;
  }

  // Payout month adds payoutMonthOffset
  const payoutDate = new Date(refYear, refMonth + payoutMonthOffset, 1);
  const y = payoutDate.getFullYear();
  const m = String(payoutDate.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Calculate Summary for a Period
 */
export function calculatePeriodSummary(
  period: PayPeriod,
  settings: UserSettings,
  extraLogs: ExtraLog[]
): PeriodSummary {
  const rates = period.rates_snapshot || settings.default_rates;
  const counts = period.shift_counts || DEFAULT_SHIFT_COUNTS;

  const shiftTotals = {
    m: { count: counts.m || 0, rate: rates.m || 0, total: (counts.m || 0) * (rates.m || 0) },
    a: { count: counts.a || 0, rate: rates.a || 0, total: (counts.a || 0) * (rates.a || 0) },
    n: { count: counts.n || 0, rate: rates.n || 0, total: (counts.n || 0) * (rates.n || 0) },
    ot_m: { count: counts.ot_m || 0, rate: rates.ot_m || 0, total: (counts.ot_m || 0) * (rates.ot_m || 0) },
    ot_a: { count: counts.ot_a || 0, rate: rates.ot_a || 0, total: (counts.ot_a || 0) * (rates.ot_a || 0) },
    ot_n: { count: counts.ot_n || 0, rate: rates.ot_n || 0, total: (counts.ot_n || 0) * (rates.ot_n || 0) },
    holiday: { count: counts.holiday || 0, rate: rates.holiday || 0, total: (counts.holiday || 0) * (rates.holiday || 0) },
  };

  const shiftSum = Object.values(shiftTotals).reduce((sum, item) => sum + item.total, 0);

  // Extra logs
  let extraHospitalSum = 0;
  let deductHospitalSum = 0;
  let directPaidSum = 0;
  let directPendingSum = 0;

  for (const log of extraLogs) {
    if (log.payout_channel === "HOSPITAL") {
      if (log.log_type === "SELL_SHIFT") {
        deductHospitalSum += Number(log.amount) || 0;
      } else {
        extraHospitalSum += Number(log.amount) || 0;
      }
    } else {
      // DIRECT
      if (log.is_paid) {
        directPaidSum += Number(log.amount) || 0;
      } else {
        directPendingSum += Number(log.amount) || 0;
      }
    }
  }

  const directTotalSum = directPaidSum + directPendingSum;

  const baseSalaryAmount = settings.include_base_salary ? Number(settings.base_salary) || 0 : 0;
  const expectedHospitalSlip = shiftSum + extraHospitalSum - deductHospitalSum + baseSalaryAmount;

  const actualSlipAmount = period.actual_slip_amount !== null && period.actual_slip_amount !== undefined
    ? Number(period.actual_slip_amount)
    : null;

  let deltaSlip = 0;
  let slipStatus: ReconcileStatus = "PENDING";

  if (actualSlipAmount !== null) {
    deltaSlip = actualSlipAmount - expectedHospitalSlip;
    if (Math.abs(deltaSlip) < 0.01) {
      slipStatus = "MATCHED";
    } else if (deltaSlip < 0) {
      slipStatus = "DISCREPANCY";
    } else {
      slipStatus = "OVERPAID";
    }
  }

  const grandTotal = expectedHospitalSlip + directTotalSum;

  return {
    period,
    settings,
    extraLogs,
    shiftTotals,
    shiftSum,
    extraHospitalSum,
    deductHospitalSum,
    baseSalaryAmount,
    expectedHospitalSlip,
    actualSlipAmount,
    deltaSlip,
    slipStatus,
    directPaidSum,
    directPendingSum,
    directTotalSum,
    grandTotal,
  };
}

// ==============================================================================
// 1. TAX ESTIMATOR (ภ.ง.ด. 91 / สรรพากรไทย)
// ==============================================================================
export interface TaxEstimate {
  annualGrossIncome: number;
  deductExpense: number;        // 50% สูงสุด 100,000 บ.
  deductPersonal: number;       // ค่าลดหย่อนส่วนตัว 60,000 บ.
  deductSocialSecurity: number; // ประกันสังคม ~9,000 บ./ปี
  netTaxableIncome: number;
  estimatedTax: number;
  currentBracketRate: number;   // 0, 0.05, 0.10, 0.15, 0.20
  nextBracketThreshold: number | null;
  amountToNextBracket: number | null;
  bracketLabel: string;
}

export function estimateThaiTax(annualGrossIncome: number): TaxEstimate {
  const deductExpense = Math.min(annualGrossIncome * 0.5, 100000);
  const deductPersonal = 60000;
  const deductSocialSecurity = 9000;
  const netTaxableIncome = Math.max(0, annualGrossIncome - deductExpense - deductPersonal - deductSocialSecurity);

  let estimatedTax = 0;
  let currentBracketRate = 0;
  let nextBracketThreshold: number | null = 150000;
  let bracketLabel = "ยกเว้นภาษี (0%)";

  if (netTaxableIncome <= 150000) {
    estimatedTax = 0;
    currentBracketRate = 0;
    nextBracketThreshold = 150000;
    bracketLabel = "ยกเว้นภาษี (0%)";
  } else if (netTaxableIncome <= 300000) {
    estimatedTax = (netTaxableIncome - 150000) * 0.05;
    currentBracketRate = 0.05;
    nextBracketThreshold = 300000;
    bracketLabel = "ฐาน 5%";
  } else if (netTaxableIncome <= 500000) {
    estimatedTax = 7500 + (netTaxableIncome - 300000) * 0.10;
    currentBracketRate = 0.10;
    nextBracketThreshold = 500000;
    bracketLabel = "ฐาน 10%";
  } else if (netTaxableIncome <= 750000) {
    estimatedTax = 27500 + (netTaxableIncome - 500000) * 0.15;
    currentBracketRate = 0.15;
    nextBracketThreshold = 750000;
    bracketLabel = "ฐาน 15%";
  } else {
    estimatedTax = 65000 + (netTaxableIncome - 750000) * 0.20;
    currentBracketRate = 0.20;
    nextBracketThreshold = null;
    bracketLabel = "ฐาน 20%";
  }

  const amountToNextBracket = nextBracketThreshold ? Math.max(0, nextBracketThreshold - netTaxableIncome) : null;

  return {
    annualGrossIncome,
    deductExpense,
    deductPersonal,
    deductSocialSecurity,
    netTaxableIncome,
    estimatedTax,
    currentBracketRate,
    nextBracketThreshold,
    amountToNextBracket,
    bracketLabel,
  };
}

// ==============================================================================
// 2. NURSE WORK HOURS & HEALING ENERGY
// ==============================================================================
export interface NurseEnergyStats {
  totalHours: number;
  normalHours: number;
  otHours: number;
  nightShifts: number;
  afternoonShifts: number;
  morningShifts: number;
  totalShiftCount: number;

  // Detailed shift hours breakdown
  hoursBreakdown: {
    morningHours: number;
    afternoonHours: number;
    nightHours: number;
    otShiftHours: number;
    extraLogHours: number;
  };

  // Standard vs Nurse Work Hours Comparison
  standardWorkdays: number;       // e.g. 21 วัน (จันทร์-ศุกร์ ในรอบเดือนนั้น)
  standardWorkHours: number;      // e.g. 168 ชม. (21 วัน x 8 ชม.)
  diffHours: number;              // totalHours - standardWorkHours (เช่น +48 หรือ -8)
  overworkPercent: number;        // เช่น +28.6%
  extraDaysEquivalent: number;    // diffHours / 8 เช่น 6.0 วันทำงาน
  workloadStatus: {
    level: "normal" | "moderate" | "heavy" | "extreme";
    title: string;
    badge: string;
    advice: string;
    color: string;
  };

  healingMessage: {
    title: string;
    quote: string;
    emoji: string;
    badge: string;
  };
}

/**
 * Count the number of standard workdays (Monday through Friday) in a date range [startDate, endDate]
 */
export function countStandardWorkdays(startDateStr: string, endDateStr: string): number {
  if (!startDateStr || !endDateStr) return 21; // fallback standard 21 days
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 21;

  let count = 0;
  // Use noon to prevent DST/local timezone shifts
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12, 0, 0);
  const stop = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 12, 0, 0);

  while (cur <= stop) {
    const dayOfWeek = cur.getDay(); // 0 is Sun, 6 is Sat
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count++;
    }
    cur.setDate(cur.getDate() + 1);
  }

  return Math.max(1, count);
}

export function computeNurseEnergy(summary: PeriodSummary): NurseEnergyStats {
  const counts = summary.period.shift_counts || DEFAULT_SHIFT_COUNTS;
  const shiftTimes = summary.settings.shift_times;

  // Normal shift hours based on customized shift hours
  const mHours = (counts.m || 0) * (shiftTimes?.m?.hours ?? 8);
  const aHours = (counts.a || 0) * (shiftTimes?.a?.hours ?? 8);
  const nHours = (counts.n || 0) * (shiftTimes?.n?.hours ?? 8);
  const normalHours = mHours + aHours + nHours;

  // Full OT shift hours based on customized shift hours
  const otMHours = (counts.ot_m || 0) * (shiftTimes?.ot_m?.hours ?? 8);
  const otAHours = (counts.ot_a || 0) * (shiftTimes?.ot_a?.hours ?? 8);
  const otNHours = (counts.ot_n || 0) * (shiftTimes?.ot_n?.hours ?? 8);
  const otShiftHours = otMHours + otAHours + otNHours;
  let extraLogHours = 0;
  
  // Extra logs hours
  for (const log of summary.extraLogs) {
    if (log.log_type === "OT_HOURLY") {
      const match = log.title_note.match(/(\d+)\s*(?:ชม|ชั่วโมง)/);
      if (match) {
        extraLogHours += parseInt(match[1], 10);
      } else {
        const hrRate = summary.period.rates_snapshot?.ot_hr || summary.settings.default_rates.ot_hr || 120;
        extraLogHours += Math.max(1, Math.round(log.amount / hrRate));
      }
    } else if (log.log_type === "COVER_PEER" || log.log_type === "EXTERNAL_CLINIC") {
      extraLogHours += 8;
    }
  }

  const otHours = otShiftHours + extraLogHours;
  const totalHours = normalHours + otHours;
  const morningShifts = (counts.m || 0) + (counts.ot_m || 0);
  const afternoonShifts = (counts.a || 0) + (counts.ot_a || 0);
  const nightShifts = (counts.n || 0) + (counts.ot_n || 0);
  const totalShiftCount = Object.values(counts).reduce((a, b) => a + b, 0);

  // Standard benchmark calculation (เกณฑ์คนทำงานทั่วไป 8 ชม./วัน จันทร์-ศุกร์ ในรอบเดือนนั้น)
  const standardWorkdays = countStandardWorkdays(summary.period.start_date, summary.period.end_date);
  const standardWorkHours = standardWorkdays * 8;
  const diffHours = totalHours - standardWorkHours;
  const overworkPercent = standardWorkHours > 0 ? ((totalHours - standardWorkHours) / standardWorkHours) * 100 : 0;
  const extraDaysEquivalent = Math.round((Math.abs(diffHours) / 8) * 10) / 10;

  let workloadStatus: NurseEnergyStats["workloadStatus"];
  if (diffHours > 48) {
    workloadStatus = {
      level: "extreme",
      title: "ทำงานเกินเกณฑ์หนักมาก (Extreme Load)",
      badge: `เกินคนทั่วไป +${diffHours} ชม. (+${extraDaysEquivalent} วัน)`,
      advice: `ขึ้นเวรสูงถึง ${totalHours} ชม. ในรอบนี้ ซึ่งเกินเวลาทำงานมาตรฐานคนทั่วไปไปถึง ${diffHours} ชม. (เทียบเท่าคนทั่วไปทำงานเพิ่มอีก ${extraDaysEquivalent} วันเต็ม!) โปรดระวังความล้าสะสมและหาเวลาพักผ่อนฟื้นฟูร่างกายด่วนน้า 🤍`,
      color: "rose",
    };
  } else if (diffHours > 16) {
    workloadStatus = {
      level: "heavy",
      title: "ทำงานหนักกว่าคนทั่วไป (High Load)",
      badge: `เกินคนทั่วไป +${diffHours} ชม. (+${extraDaysEquivalent} วัน)`,
      advice: `ขึ้นเวร ${totalHours} ชม. ในรอบนี้ เกินกว่าคนทั่วไปทำกันไป ${diffHours} ชม. (เทียบเท่าเพิ่มอีก ${extraDaysEquivalent} วันทำงาน) เป็นกำลังใจให้คนเก่งของวอร์ดนะ 🌸`,
      color: "amber",
    };
  } else if (diffHours > 0) {
    workloadStatus = {
      level: "moderate",
      title: "มีเวรพิเศษเกินเวลาปกติเล็กน้อย",
      badge: `เกินคนทั่วไป +${diffHours} ชม.`,
      advice: `ทำงานรวม ${totalHours} ชม. เกินเกณฑ์มาตรฐานทั่วไป ${diffHours} ชม. มี OT กำลังดีและรักษาสมดุลชีวิตได้เยี่ยม ✨`,
      color: "sky",
    };
  } else {
    workloadStatus = {
      level: "normal",
      title: "ชั่วโมงงานสมดุลตามเกณฑ์มาตรฐาน",
      badge: `อยู่ในเกณฑ์ปกติ (${totalHours}/${standardWorkHours} ชม.)`,
      advice: `ชั่วโมงทำงานรอบนี้ (${totalHours} ชม.) อยู่ในเกณฑ์มาตรฐานของคนทำงานทั่วไป สุขภาพกายและจิตใจสมดุลดีเยี่ยม 🌿`,
      color: "emerald",
    };
  }

  let healingMessage = {
    title: "คนเก่งของวอร์ด 🌸",
    quote: "รักษาสุขภาพนะคนเก่ง เหนื่อยก็พัก เติมพลังด้วยของหวานแก้วโปรดน้า",
    emoji: "🧋",
    badge: "พักผ่อนเยอะๆ น้า",
  };

  if (diffHours > 48) {
    healingMessage = {
      title: "ฮีโร่ผู้ทุ่มเทเกินร้อย 🤍",
      quote: `รอบนี้ขึ้นเวรไปถึง ${totalHours} ชม. เกินคนทั่วไปถึง +${diffHours} ชม. (${extraDaysEquivalent} วันทำงาน) เก่งที่สุดแล้ว อย่าลืมดูแลตัวเองด้วยนะ`,
      emoji: "🦸‍♀️",
      badge: `เกินคนทั่วไป +${diffHours} ชม.`,
    };
  } else if (nightShifts >= 7) {
    healingMessage = {
      title: "นักสู้กะดึก 🌙",
      quote: `รอบนี้ขึ้นเวรดึกถึง ${nightShifts} กะ! ดื่มน้ำอุ่นเยอะๆ นอนในห้องมืดสนิทนะคนเก่ง`,
      emoji: "😴",
      badge: `เวรดึกสะสม ${nightShifts} กะ`,
    };
  } else if (totalHours >= 190) {
    healingMessage = {
      title: "ฮีโร่เสื้อขาว 🤍",
      quote: `ทำงานหนักมากถึง ${totalHours} ชม.! เก่งที่สุดแล้ว ให้รางวัลตัวเองสักชิ้นนะ`,
      emoji: "✨",
      badge: `ทำงาน ${totalHours} ชม. สุดยอด!`,
    };
  } else if (summary.slipStatus === "MATCHED") {
    healingMessage = {
      title: "ยอดสลิปเป๊ะปัง 🎉",
      quote: "ค่าเวรโรงพยาบาลเข้าตรงครบทุกบาท สบายใจหายเหนื่อยเลยน้า ยินดีด้วยจ้า!",
      emoji: "🥳",
      badge: "ยอดตรงเป๊ะ 100%",
    };
  }

  return {
    totalHours,
    normalHours,
    otHours,
    nightShifts,
    afternoonShifts,
    morningShifts,
    totalShiftCount,
    hoursBreakdown: {
      morningHours: mHours,
      afternoonHours: aHours,
      nightHours: nHours,
      otShiftHours,
      extraLogHours,
    },
    standardWorkdays,
    standardWorkHours,
    diffHours,
    overworkPercent,
    extraDaysEquivalent,
    workloadStatus,
    healingMessage,
  };
}

/**
 * ----------------------------------------------------------------------
 * 🎯 ฟีเจอร์: เหนื่อยเพื่อเป้าหมาย — แปลงความฝันเป็น "จำนวนเวร" (Shift-to-Dream)
 * ----------------------------------------------------------------------
 */
export function computeGoalProgress(
  goal: NurseGoal,
  avgRate: number = 750
): GoalProgressInfo {
  const ratePerShift = avgRate > 0 ? avgRate : 750;
  const target = Math.max(0, goal.targetAmount);
  const current = Math.max(0, goal.currentAmount);
  const remainingAmount = Math.max(0, target - current);

  const totalShiftsNeeded = target > 0 ? Math.ceil(target / ratePerShift) : 0;
  const shiftsCompleted = totalShiftsNeeded > 0 ? Math.min(totalShiftsNeeded, Math.floor(current / ratePerShift)) : 0;
  const shiftsRemaining = Math.max(0, Math.ceil(remainingAmount / ratePerShift));

  const progressPercent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 100;

  let encouragingMessage = "";
  if (shiftsRemaining === 0) {
    encouragingMessage = `ยินดีด้วยนะคนเก่ง! 🎉 บรรลุเป้าหมายแล้ว ได้เวลาให้รางวัลชีวิตตัวเองเต็มที่!`;
  } else if (shiftsRemaining <= 3) {
    encouragingMessage = `อีกแค่ ${shiftsRemaining} เวรเท่านั้น! เส้นชัยอยู่ตรงหน้าแล้ว สู้ๆ นะคนเก่ง 🚀`;
  } else if (progressPercent >= 75) {
    encouragingMessage = `ทำไปแล้ว ${shiftsCompleted} เวร เหลืออีกแค่ ${shiftsRemaining} เวร โค้งสุดท้ายแล้ว ความฝันเป็นจริงแน่นอน! ✨`;
  } else if (progressPercent >= 50) {
    encouragingMessage = `เกินครึ่งทางแล้ว! ทำไปแล้ว ${shiftsCompleted} เวร เหลืออีก ${shiftsRemaining} เวร ทุกหยาดเหงื่อมีความหมายนะ 💪`;
  } else if (shiftsCompleted > 0) {
    encouragingMessage = `ก้าวหน้าไปแล้ว ${shiftsCompleted} เวร เหลืออีก ${shiftsRemaining} เวร ค่อยๆ ก้าวเข้าใกล้อนาคตทีละกะ สู้ๆ น้า 🌸`;
  } else {
    encouragingMessage = `เป้าหมายนี้ต้องขึ้นเวรประมาณ ${totalShiftsNeeded} เวร เริ่มก้าวแรกวันนี้กันนะคนเก่ง! 🤍`;
  }

  return {
    goal,
    remainingAmount,
    progressPercent,
    ratePerShift,
    totalShiftsNeeded,
    shiftsCompleted,
    shiftsRemaining,
    encouragingMessage,
  };
}

/**
 * ----------------------------------------------------------------------
 * ⚠️ ฟีเจอร์: เรดาร์ตรวจจับเวรควงอันตราย & คำนวณชั่วโมงนอนจริง (Fatigue & Shift Safety Guard)
 * ----------------------------------------------------------------------
 */
export function computeFatigueSafety(
  summary: PeriodSummary,
  quickTurnaroundOverride?: number,
  doubleShiftOverride?: number
): FatigueSafetyStats {
  const counts = summary.period.shift_counts || DEFAULT_SHIFT_COUNTS;

  // Use override if provided, otherwise period data, otherwise fallback
  const quickTurnaroundCount =
    quickTurnaroundOverride !== undefined
      ? quickTurnaroundOverride
      : summary.period.quick_turnaround_count ?? 2;

  const doubleShiftCount =
    doubleShiftOverride !== undefined
      ? doubleShiftOverride
      : summary.period.double_shift_count ?? 0;

  // Count night shifts
  const nightShiftCount = (counts.n || 0) + (counts.ot_n || 0);

  // Sleep Debt Calculation (ชั่วโมงนอนที่สูญเสียไปเทียบกับเกณฑ์พักผ่อนปกติ 8 ชม.)
  // - Quick Turnaround (บ่ายเลิก 24:00 ต่อ เช้า 08:00): เสียเวลานอน ~3.5 ชม. ต่อครั้ง (นอนได้จริงแค่ 4.5 ชม.)
  // - Double Shift (ควง 16 ชม. ติด): สูญเสียเวลานอนพักฟื้น ~4.0 ชม. ต่อครั้ง
  // - กะดึกสะสมเกิน 5 เวร: นาฬิกาชีวภาพเพี้ยน สูญเสียคุณภาพการนอนลึก ~1.5 ชม. ต่องวดส่วนเกิน
  const sleepDebtHours = Math.round(
    (quickTurnaroundCount * 3.5 +
      doubleShiftCount * 4.0 +
      Math.max(0, nightShiftCount - 5) * 1.5) * 10
  ) / 10;

  // Safety Score (0 - 100): Clinical Alert Score
  let score = 100;
  score -= quickTurnaroundCount * 16;
  score -= doubleShiftCount * 22;
  if (nightShiftCount >= 8) {
    score -= 18;
  } else if (nightShiftCount >= 5) {
    score -= 10;
  }

  // Penalty for excessive overall shift count
  const totalShifts = Object.values(counts).reduce((a, b) => a + b, 0);
  if (totalShifts > 28) {
    score -= 12;
  } else if (totalShifts > 24) {
    score -= 6;
  }

  const safetyScore = Math.max(15, Math.min(100, Math.round(score)));

  let fatigueLevel: FatigueSafetyStats["fatigueLevel"];
  let levelLabel: string;
  let levelBadge: string;
  let levelColor: string;

  if (safetyScore >= 80) {
    fatigueLevel = "good";
    levelLabel = "ความปลอดภัยระดับดี (Green Zone)";
    levelBadge = "ร่างกายสมดุล 🌿";
    levelColor = "emerald";
  } else if (safetyScore >= 60) {
    fatigueLevel = "moderate";
    levelLabel = "เริ่มมีความล้าสะสม (Yellow Zone)";
    levelBadge = "ควรพักผ่อนเพิ่ม ⚠️";
    levelColor = "sky";
  } else if (safetyScore >= 40) {
    fatigueLevel = "high";
    levelLabel = "ล้าสูง เสี่ยงหลับใน (Orange Zone)";
    levelBadge = "เสี่ยงล้าสะสม 🚨";
    levelColor = "amber";
  } else {
    fatigueLevel = "critical";
    levelLabel = "วิกฤตล้าสะสมรุนแรง (Red Zone)";
    levelBadge = "อันตราย พักด่วน! 🛑";
    levelColor = "rose";
  }

  // Warnings list
  const warnings: string[] = [];
  if (quickTurnaroundCount > 0) {
    warnings.push(
      `มีเวรบ่ายต่อเช้า ${quickTurnaroundCount} ครั้ง (บ่ายเลิกเที่ยงคืน ต่อเช้า 8 โมง มีเวลานอนจริงเพียง 4-5 ชม.)`
    );
  }
  if (doubleShiftCount > 0) {
    warnings.push(
      `มีเวรควง 16 ชม. ติดกัน ${doubleShiftCount} ครั้ง สมองและกล้ามเนื้อล้าสะสมอย่างรวดเร็วหลังชั่วโมงที่ 12`
    );
  }
  if (nightShiftCount >= 7) {
    warnings.push(
      `ขึ้นเวรดึกสะสมถึง ${nightShiftCount} กะ ส่งผลต่อฮอร์โมน Melatonin และ Circadian Rhythm`
    );
  }

  // Evidence-based Power Nap Advice
  const powerNapAdvice =
    quickTurnaroundCount > 0 || doubleShiftCount > 0
      ? "แนะนำวางแผนงีบสั้น (Power Nap) 20 นาที ก่อนเวลา 15:00 น. หรือช่วงพักกะ เพื่อรีเซ็ตสมองโดยไม่เข้าสู่ Deep Sleep Inertia (อาการงัวเงียตื่นยาก)"
      : "รักษาเวลานอนให้ตรงเวลา และนอนในห้องที่มืดสนิท อุณหภูมิเย็นสบาย เพื่อฟื้นฟูร่างกายเต็มที่";

  // Clinical Safety Tip to prevent Medication Error
  const clinicalSafetyTip =
    safetyScore < 60
      ? "⚠️ เมื่อร่างกายสะสมความล้าสูง (โดยเฉพาะช่วง 03:00 - 05:00 น.) ความเสี่ยงจ่ายยาผิดพลาด (Medication Error) เพิ่มขึ้นถึง 3 เท่า! ขอแนะนำให้ทำ Double-check กลุ่มยา High Alert Drugs (HAD) และคำนวณ IV Drip ร่วมกับเพื่อนร่วมเวรเสมอ และระวังหลับในขณะขับรถกลับบ้าน"
      : "เพื่อความปลอดภัยของผู้ป่วยและตัวคุณเอง ควรดื่มน้ำเปล่าให้เพียงพอระหว่างเวร และ Double-check คำสั่งแพทย์ยากลุ่ม High Alert Drugs เสมอ";

  return {
    quickTurnaroundCount,
    doubleShiftCount,
    nightShiftCount,
    sleepDebtHours,
    safetyScore,
    fatigueLevel,
    levelLabel,
    levelBadge,
    levelColor,
    warnings,
    powerNapAdvice,
    clinicalSafetyTip,
  };
}

// ==============================================================================
// 3. MULTI-YEAR ANALYTICS ENGINE (สถิติรวมหลายปี & ค่าแรงจริง ฿/ชม.)
// ==============================================================================
export function computePeriodWorkHours(
  period: PayPeriod,
  settings: UserSettings,
  periodLogs: ExtraLog[]
): number {
  const counts = period.shift_counts || DEFAULT_SHIFT_COUNTS;
  const shiftTimes = settings.shift_times;
  const rates = period.rates_snapshot || settings.default_rates;

  const shiftHours =
    (counts.m || 0) * (shiftTimes?.m?.hours ?? 8) +
    (counts.a || 0) * (shiftTimes?.a?.hours ?? 8) +
    (counts.n || 0) * (shiftTimes?.n?.hours ?? 8) +
    (counts.ot_m || 0) * (shiftTimes?.ot_m?.hours ?? 8) +
    (counts.ot_a || 0) * (shiftTimes?.ot_a?.hours ?? 8) +
    (counts.ot_n || 0) * (shiftTimes?.ot_n?.hours ?? 8);

  let extraHours = 0;
  for (const log of periodLogs) {
    if (log.log_type === "OT_HOURLY") {
      const match = (log.title_note || "").match(/(\d+)\s*(?:ชม|ชั่วโมง)/);
      if (match) {
        extraHours += parseInt(match[1], 10);
      } else {
        const hrRate = rates.ot_hr || 120;
        extraHours += Math.max(1, Math.round((Number(log.amount) || 0) / hrRate));
      }
    } else if (log.log_type === "COVER_PEER" || log.log_type === "EXTERNAL_CLINIC") {
      extraHours += 8;
    }
  }

  return shiftHours + extraHours;
}

export function buildMonthlyAnalyticsRecord(
  period: PayPeriod,
  settings: UserSettings,
  periodLogs: ExtraLog[]
): MonthlyAnalyticsRecord {
  const rates = period.rates_snapshot || settings.default_rates;
  const counts = period.shift_counts || DEFAULT_SHIFT_COUNTS;
  const [year = "2026", monthStr = "01"] = period.period_key.split("-");
  const month = Math.max(1, Math.min(12, parseInt(monthStr, 10) || 1));
  const thaiYearShort = String((parseInt(year, 10) + 543) % 100).padStart(2, "0");

  const normalShiftPay =
    (counts.m || 0) * (rates.m || 0) +
    (counts.a || 0) * (rates.a || 0) +
    (counts.n || 0) * (rates.n || 0);

  const otShiftPay =
    (counts.ot_m || 0) * (rates.ot_m || 0) +
    (counts.ot_a || 0) * (rates.ot_a || 0) +
    (counts.ot_n || 0) * (rates.ot_n || 0) +
    (counts.holiday || 0) * (rates.holiday || 0);

  let extraHosp = 0;
  let deductPay = 0;
  let directIncome = 0;

  for (const log of periodLogs) {
    const amt = Number(log.amount) || 0;
    if (log.payout_channel === "HOSPITAL") {
      if (log.log_type === "SELL_SHIFT") deductPay += amt;
      else extraHosp += amt;
    } else if (settings.enable_direct_wallet !== false) {
      directIncome += amt;
    }
  }

  const otPay = otShiftPay + extraHosp;
  const baseSalary = settings.include_base_salary ? Number(settings.base_salary) || 0 : 0;
  const hospitalSlip = normalShiftPay + otPay - deductPay + baseSalary;
  const totalIncome = hospitalSlip + directIncome;

  const actualSlipAmount =
    period.actual_slip_amount !== null && period.actual_slip_amount !== undefined
      ? Number(period.actual_slip_amount)
      : null;

  let deltaSlip = 0;
  let slipStatus: ReconcileStatus = "PENDING";
  if (actualSlipAmount !== null) {
    deltaSlip = actualSlipAmount - hospitalSlip;
    if (Math.abs(deltaSlip) < 0.01) slipStatus = "MATCHED";
    else if (deltaSlip < 0) slipStatus = "DISCREPANCY";
    else slipStatus = "OVERPAID";
  }

  const totalHours = computePeriodWorkHours(period, settings, periodLogs);
  const effectiveHourlyRate = totalHours > 0 ? Math.round(totalIncome / totalHours) : 0;

  return {
    periodKey: period.period_key,
    year,
    month,
    labelShort: THAI_MONTH_SHORT[month - 1],
    labelTh: `${THAI_MONTH_SHORT[month - 1]} ${thaiYearShort}`,
    normalShiftPay,
    otPay,
    deductPay,
    directIncome,
    baseSalary,
    hospitalSlip,
    totalIncome,
    actualSlipAmount,
    deltaSlip,
    slipStatus,
    shiftCounts: { ...DEFAULT_SHIFT_COUNTS, ...counts },
    totalHours,
    effectiveHourlyRate,
    isMatched: slipStatus === "MATCHED",
  };
}

export function computeMultiYearAnalytics(
  periods: PayPeriod[],
  allLogs: ExtraLog[],
  settings: UserSettings,
  selectedYear: string = "all"
): MultiYearAnalyticsSummary {
  const logsByPeriod = new Map<string, ExtraLog[]>();
  for (const log of allLogs) {
    const arr = logsByPeriod.get(log.period_id) || [];
    arr.push(log);
    logsByPeriod.set(log.period_id, arr);
  }

  const allRecords = periods
    .map((p) => buildMonthlyAnalyticsRecord(p, settings, logsByPeriod.get(p.id) || []))
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey));

  const yearSet = new Set<string>();
  for (const r of allRecords) {
    yearSet.add(r.year);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));

  const activeRecords =
    selectedYear === "all"
      ? allRecords
      : allRecords.filter((r) => r.year === selectedYear);

  let points: YearlyAnalyticsPoint[] = [];
  if (selectedYear === "all") {
    const yearMap = new Map<string, MonthlyAnalyticsRecord[]>();
    for (const r of allRecords) {
      const list = yearMap.get(r.year) || [];
      list.push(r);
      yearMap.set(r.year, list);
    }
    points = Array.from(yearMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([yr, recs]) => {
        const normalShiftPay = recs.reduce((s, r) => s + r.normalShiftPay, 0);
        const otPay = recs.reduce((s, r) => s + r.otPay, 0);
        const directIncome = recs.reduce((s, r) => s + r.directIncome, 0);
        const baseSalary = recs.reduce((s, r) => s + r.baseSalary, 0);
        const totalIncome = recs.reduce((s, r) => s + r.totalIncome, 0);
        const totalHours = recs.reduce((s, r) => s + r.totalHours, 0);
        return {
          key: yr,
          label: String(parseInt(yr, 10) + 543),
          subLabel: `${recs.length} รอบ`,
          normalShiftPay,
          otPay,
          directIncome,
          baseSalary,
          totalIncome,
          totalHours,
          effectiveHourlyRate: totalHours > 0 ? Math.round(totalIncome / totalHours) : 0,
          periodCount: recs.length,
        };
      });
  } else {
    points = activeRecords.map((r) => ({
      key: r.periodKey,
      label: r.labelShort,
      subLabel: r.labelTh,
      normalShiftPay: r.normalShiftPay,
      otPay: r.otPay,
      directIncome: r.directIncome,
      baseSalary: r.baseSalary,
      totalIncome: r.totalIncome,
      totalHours: r.totalHours,
      effectiveHourlyRate: r.effectiveHourlyRate,
      periodCount: 1,
    }));
  }

  const totalNormalShiftPay = activeRecords.reduce((s, r) => s + r.normalShiftPay, 0);
  const totalOtPay = activeRecords.reduce((s, r) => s + r.otPay, 0);
  const totalDirectIncome = activeRecords.reduce((s, r) => s + r.directIncome, 0);
  const totalBaseSalary = activeRecords.reduce((s, r) => s + r.baseSalary, 0);
  const totalHospitalSlip = activeRecords.reduce((s, r) => s + r.hospitalSlip, 0);
  const totalIncome = activeRecords.reduce((s, r) => s + r.totalIncome, 0);
  const totalHours = activeRecords.reduce((s, r) => s + r.totalHours, 0);
  const monthsCount = activeRecords.length;
  const avgMonthlyIncome = monthsCount > 0 ? Math.round(totalIncome / monthsCount) : 0;
  const effectiveHourlyRate = totalHours > 0 ? Math.round(totalIncome / totalHours) : 0;

  let peakPoint: YearlyAnalyticsPoint | null = null;
  for (const pt of points) {
    if (!peakPoint || pt.totalIncome > peakPoint.totalIncome) {
      peakPoint = pt;
    }
  }

  // Year-over-Year change comparing avg monthly income against previous year
  let yoyChangePercent: number | null = null;
  if (selectedYear !== "all") {
    const prevYear = String(parseInt(selectedYear, 10) - 1);
    const prevRecords = allRecords.filter((r) => r.year === prevYear);
    if (prevRecords.length > 0 && monthsCount > 0) {
      const prevAvg = prevRecords.reduce((s, r) => s + r.totalIncome, 0) / prevRecords.length;
      if (prevAvg > 0) {
        yoyChangePercent = Math.round(((avgMonthlyIncome - prevAvg) / prevAvg) * 1000) / 10;
      }
    }
  }

  const shiftTotals: ShiftCounts = { ...DEFAULT_SHIFT_COUNTS };
  let matchedCount = 0;
  let reconciledCount = 0;
  for (const r of activeRecords) {
    shiftTotals.m += r.shiftCounts.m || 0;
    shiftTotals.a += r.shiftCounts.a || 0;
    shiftTotals.n += r.shiftCounts.n || 0;
    shiftTotals.ot_m += r.shiftCounts.ot_m || 0;
    shiftTotals.ot_a += r.shiftCounts.ot_a || 0;
    shiftTotals.ot_n += r.shiftCounts.ot_n || 0;
    shiftTotals.holiday += r.shiftCounts.holiday || 0;
    if (r.actualSlipAmount !== null) {
      reconciledCount++;
      if (r.isMatched) matchedCount++;
    }
  }

  const totalOtShifts = shiftTotals.ot_m + shiftTotals.ot_a + shiftTotals.ot_n + shiftTotals.holiday;

  return {
    availableYears,
    selectedYear,
    points,
    monthlyRecords: [...activeRecords].sort((a, b) => b.periodKey.localeCompare(a.periodKey)),
    totalIncome,
    totalHospitalSlip,
    totalNormalShiftPay,
    totalOtPay,
    totalDirectIncome,
    totalBaseSalary,
    avgMonthlyIncome,
    peakPoint,
    yoyChangePercent,
    totalHours,
    effectiveHourlyRate,
    shiftTotals,
    totalOtShifts,
    matchedCount,
    reconciledCount,
    monthsCount,
  };
}

// ==============================================================================
// 4. SAVING PLAN & CASH FLOW ENGINE (แพลนการเก็บเงินผูกวันเงินออก)
// ==============================================================================
export function computeSavingCashFlow(
  summary: PeriodSummary,
  savingPlan: SavingPlanConfig,
  periodTransactions: SavingTransaction[]
): SavingCashFlowSummary {
  const normalShiftPay =
    summary.shiftTotals.m.total +
    summary.shiftTotals.a.total +
    summary.shiftTotals.n.total;

  const otIncomeForPlan =
    summary.shiftTotals.ot_m.total +
    summary.shiftTotals.ot_a.total +
    summary.shiftTotals.ot_n.total +
    summary.shiftTotals.holiday.total +
    summary.extraHospitalSum;

  const directIncomeForPlan =
    summary.settings.enable_direct_wallet === false ? 0 : summary.directTotalSum;

  const baseSalaryForPlan = savingPlan.include_base_salary
    ? Number(summary.settings.base_salary) || 0
    : 0;

  const normalIncomeForPlan = Math.max(0, normalShiftPay + baseSalaryForPlan - summary.deductHospitalSum);
  const totalIncomeForPlan = Math.max(0, normalIncomeForPlan + otIncomeForPlan + directIncomeForPlan);

  const fixedExpensesTotal = (savingPlan.fixed_expenses || []).reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0
  );

  const freeCashFlow = totalIncomeForPlan - fixedExpensesTotal;

  let rawSuggested = 0;
  if (savingPlan.strategy === "ot_boost") {
    rawSuggested =
      (normalIncomeForPlan * (Number(savingPlan.income_percent) || 0)) / 100 +
      ((otIncomeForPlan + directIncomeForPlan) * (Number(savingPlan.ot_percent) || 0)) / 100;
  } else if (savingPlan.strategy === "percent_total") {
    rawSuggested = (totalIncomeForPlan * (Number(savingPlan.income_percent) || 0)) / 100;
  } else {
    rawSuggested = Number(savingPlan.fixed_monthly_saving) || 0;
  }

  // Round to clean 100-baht feel or integer baht
  const suggestedSavingAmount = Math.max(0, Math.round(rawSuggested));

  const savedThisPeriod = periodTransactions
    .filter((t) => t.tx_type === "DEPOSIT")
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const withdrawnThisPeriod = periodTransactions
    .filter((t) => t.tx_type === "WITHDRAW")
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const netSavedThisPeriod = savedThisPeriod - withdrawnThisPeriod;
  const remainingToPlan = Math.max(0, suggestedSavingAmount - netSavedThisPeriod);
  const isPlanCompleted = suggestedSavingAmount > 0 && netSavedThisPeriod >= suggestedSavingAmount;

  return {
    totalIncomeForPlan,
    normalIncomeForPlan,
    otIncomeForPlan,
    directIncomeForPlan,
    baseSalaryForPlan,
    fixedExpensesTotal,
    freeCashFlow,
    suggestedSavingAmount,
    savedThisPeriod,
    withdrawnThisPeriod,
    netSavedThisPeriod,
    remainingToPlan,
    isPlanCompleted,
  };
}

export function computeGoalRoadmap(
  goal: NurseGoal,
  avgOtRate: number = 750,
  suggestedMonthlyForGoal: number = 0,
  now: Date = new Date()
): SavingGoalRoadmap {
  const base = computeGoalProgress(goal, avgOtRate);
  const safeRate = avgOtRate > 0 ? avgOtRate : 750;

  let monthsRemaining: number | null = null;
  let requiredMonthlySaving = 0;
  let requiredOtShiftsPerMonth = 0;
  let estimatedCompletionLabel: string | null = null;
  let isOnTrack: boolean | null = null;

  if (base.remainingAmount <= 0) {
    monthsRemaining = 0;
    requiredMonthlySaving = 0;
    requiredOtShiftsPerMonth = 0;
    estimatedCompletionLabel = "ถึงเป้าหมายแล้ว 🎉";
    isOnTrack = true;
    return {
      ...base,
      monthsRemaining,
      requiredMonthlySaving,
      requiredOtShiftsPerMonth,
      estimatedCompletionLabel,
      isOnTrack,
    };
  }

  if (goal.targetDate) {
    const target = new Date(goal.targetDate);
    if (!isNaN(target.getTime())) {
      const diffMonths =
        (target.getFullYear() - now.getFullYear()) * 12 +
        (target.getMonth() - now.getMonth());
      monthsRemaining = Math.max(1, diffMonths);
      requiredMonthlySaving = Math.ceil(base.remainingAmount / monthsRemaining);
      requiredOtShiftsPerMonth = Math.ceil(requiredMonthlySaving / safeRate);
      if (suggestedMonthlyForGoal > 0) {
        isOnTrack = suggestedMonthlyForGoal >= requiredMonthlySaving;
      }
      estimatedCompletionLabel = `${THAI_MONTH_SHORT[target.getMonth()]} ${String((target.getFullYear() + 543) % 100).padStart(2, "0")}`;
    }
  }

  if (!estimatedCompletionLabel && suggestedMonthlyForGoal > 0) {
    const estMonths = Math.ceil(base.remainingAmount / suggestedMonthlyForGoal);
    const estDate = new Date(now.getFullYear(), now.getMonth() + estMonths, 1);
    estimatedCompletionLabel = `~${estMonths} เดือน (${THAI_MONTH_SHORT[estDate.getMonth()]} ${String((estDate.getFullYear() + 543) % 100).padStart(2, "0")})`;
    requiredMonthlySaving = Math.round(suggestedMonthlyForGoal);
    requiredOtShiftsPerMonth = Math.ceil(requiredMonthlySaving / safeRate);
  }

  return {
    ...base,
    monthsRemaining,
    requiredMonthlySaving,
    requiredOtShiftsPerMonth,
    estimatedCompletionLabel,
    isOnTrack,
  };
}
