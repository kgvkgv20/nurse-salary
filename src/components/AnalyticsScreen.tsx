"use client";

import React, { useMemo, useState } from "react";
import {
  BarChart3,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  FileSpreadsheet,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
} from "lucide-react";
import { AuthMode, ExtraLog, PayPeriod, UserSettings } from "@/types";
import { computeMultiYearAnalytics, formatBaht, formatThaiDate } from "@/lib/calculations";
import { LOG_TYPE_CONFIG } from "@/lib/constants";
import { openExternalUrl } from "@/lib/liff";

interface AnalyticsScreenProps {
  periods: PayPeriod[];
  allLogs: ExtraLog[];
  settings: UserSettings;
  authMode: AuthMode;
  isInClient?: boolean;
  onJumpToPeriod: (periodKey: string) => void;
}

export const AnalyticsScreen: React.FC<AnalyticsScreenProps> = ({
  periods,
  allLogs,
  settings,
  authMode,
  isInClient = false,
  onJumpToPeriod,
}) => {
  const availableYearsInit = useMemo(() => {
    const years = Array.from(new Set(periods.map((p) => p.period_key.split("-")[0]))).sort((a, b) =>
      b.localeCompare(a)
    );
    return years;
  }, [periods]);

  const [selectedYear, setSelectedYear] = useState<string>(
    availableYearsInit[0] || "all"
  );
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const analytics = useMemo(
    () => computeMultiYearAnalytics(periods, allLogs, settings, selectedYear),
    [periods, allLogs, settings, selectedYear]
  );

  const maxPointValue = useMemo(() => {
    const max = Math.max(...analytics.points.map((p) => p.totalIncome), 1);
    return max * 1.12;
  }, [analytics.points]);

  const activePoint = useMemo(() => {
    if (selectedBarKey) {
      const found = analytics.points.find((p) => p.key === selectedBarKey);
      if (found) return found;
    }
    return analytics.points[analytics.points.length - 1] || null;
  }, [analytics.points, selectedBarKey]);

  const avgLinePercent =
    selectedYear !== "all" && maxPointValue > 0
      ? Math.min(95, Math.round((analytics.avgMonthlyIncome / maxPointValue) * 100))
      : 0;

  // Proportion percentages for income breakdown bar
  const grandSum = Math.max(1, analytics.totalIncome);
  const pctNormal = Math.round((analytics.totalNormalShiftPay / grandSum) * 100);
  const pctOt = Math.round((analytics.totalOtPay / grandSum) * 100);
  const pctDirect = Math.round((analytics.totalDirectIncome / grandSum) * 100);
  const pctBase = Math.max(0, 100 - pctNormal - pctOt - pctDirect);

  const handleExportExcel = async (exportAllYears: boolean) => {
    try {
      setIsExporting(true);
      if (authMode === "cloud" && isInClient) {
        const yearParam = exportAllYears ? "all" : selectedYear;
        await openExternalUrl(
          `${window.location.origin}/api/export-excel?exportAll=true&year=${encodeURIComponent(yearParam)}`
        );
        return;
      }

      const targetRecords = exportAllYears
        ? computeMultiYearAnalytics(periods, allLogs, settings, "all").monthlyRecords
        : analytics.monthlyRecords;

      const sortedAsc = [...targetRecords].sort((a, b) => a.periodKey.localeCompare(b.periodKey));
      const periodIds = new Set(
        periods
          .filter((p) => exportAllYears || selectedYear === "all" || p.period_key.startsWith(selectedYear))
          .map((p) => p.id)
      );
      const periodKeyById = new Map<string, string>();
      periods.forEach((p) => periodKeyById.set(p.id, p.period_key));

      const res = await fetch("/api/export-excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName: settings.display_name || "พยาบาล",
          periodKey: exportAllYears ? "ทั้งหมด" : selectedYear,
          periods: sortedAsc.map((r) => {
            const pObj = periods.find((p) => p.period_key === r.periodKey);
            return {
              period_key: r.periodKey,
              periodLabel: `รอบ ${r.labelTh}`,
              shiftRange: pObj
                ? `${formatThaiDate(pObj.start_date, false)} - ${formatThaiDate(pObj.end_date, true)}`
                : "-",
              counts: r.shiftCounts,
              expectedHospitalSlip: r.hospitalSlip,
              actualSlipAmount: r.actualSlipAmount,
              deltaSlip: r.deltaSlip,
              slipStatusLabel:
                r.slipStatus === "MATCHED"
                  ? "ยอดตรงครบถ้วน"
                  : r.slipStatus === "DISCREPANCY"
                  ? `ขาด ${formatBaht(Math.abs(r.deltaSlip))} บ.`
                  : r.slipStatus === "OVERPAID"
                  ? `เกิน +${formatBaht(r.deltaSlip)} บ.`
                  : "รอตรวจสลิป",
              directIncome: r.directIncome,
              grandTotal: r.totalIncome,
              reconcile_note: pObj?.reconcile_note || "",
            };
          }),
          logs: allLogs
            .filter((l) => periodIds.has(l.period_id))
            .map((l) => ({
              work_date: l.work_date,
              period_label: periodKeyById.get(l.period_id) || "-",
              type_label: LOG_TYPE_CONFIG[l.log_type]?.label || l.log_type,
              title_note: l.title_note,
              amount: l.amount,
              payout_channel: l.payout_channel,
              is_paid: l.is_paid,
            })),
        }),
      });

      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `สรุปค่าเวร_${settings.display_name}_${exportAllYears ? "ทั้งหมด" : selectedYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert("ไม่สามารถส่งออกไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-3 px-4 py-3 animate-in fade-in duration-200">
      {/* Header + Year Switcher */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/80 border border-sky-100 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <BarChart3 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Dashboard สถิติรายได้
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                เก็บย้อนหลังไม่จำกัดปี • แตะแท่งกราฟเพื่อดูรายละเอียด
              </p>
            </div>
          </div>

          <span className="text-[10px] font-semibold bg-sky-50 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 px-2.5 py-0.5 rounded-full border border-sky-200/70 dark:border-sky-800 tabular-nums whitespace-nowrap shrink-0">
            {analytics.monthsCount} รอบเดือน
          </span>
        </div>

        {/* Year Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {analytics.availableYears.map((yr) => {
            const isActive = selectedYear === yr;
            return (
              <button
                key={yr}
                type="button"
                data-testid={`year-pill-${yr}`}
                onClick={() => {
                  setSelectedYear(yr);
                  setSelectedBarKey(null);
                }}
                className={`h-8 px-3 rounded-xl text-xs font-semibold shrink-0 transition-all active:scale-95 ${
                  isActive
                    ? "bg-sky-600 text-white shadow-2xs"
                    : "bg-[#f0f6fc] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-sky-100 dark:border-slate-700"
                }`}
              >
                ปี {parseInt(yr, 10) + 543}
              </button>
            );
          })}
          <button
            type="button"
            data-testid="year-pill-all"
            onClick={() => {
              setSelectedYear("all");
              setSelectedBarKey(null);
            }}
            className={`h-8 px-3 rounded-xl text-xs font-semibold shrink-0 transition-all active:scale-95 ${
              selectedYear === "all"
                ? "bg-sky-600 text-white shadow-2xs"
                : "bg-[#f0f6fc] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-sky-100 dark:border-slate-700"
            }`}
          >
            ทั้งหมด
          </button>
        </div>
      </div>

      {/* Hero Yearly Summary Card */}
      <div className="bg-gradient-to-br from-white via-sky-50/50 to-white dark:from-[#0e1726] dark:via-[#112137] dark:to-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/80 shadow-2xs">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
            {selectedYear === "all"
              ? "รายได้รวมสะสมทั้งหมดทุกปี"
              : `รายได้รวมปี พ.ศ. ${parseInt(selectedYear, 10) + 543}`}
          </span>

          {analytics.yoyChangePercent !== null && (
            <span
              className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums ${
                analytics.yoyChangePercent >= 0
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
              }`}
            >
              {analytics.yoyChangePercent >= 0 ? (
                <ArrowUpRight className="w-3 h-3" />
              ) : (
                <ArrowDownRight className="w-3 h-3" />
              )}
              {analytics.yoyChangePercent >= 0 ? "+" : ""}
              {analytics.yoyChangePercent}% เทียบปีก่อน
            </span>
          )}
        </div>

        <div className="flex items-baseline gap-1.5 mb-3">
          <span
            data-testid="analytics-total-income"
            className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight tabular-nums"
          >
            ฿{formatBaht(analytics.totalIncome)}
          </span>
          <span className="text-xs text-slate-500 font-medium">บาท</span>
        </div>

        {/* 3-Column Mobile Banking Stat Grid */}
        <div className="bg-[#f0f6fc]/85 dark:bg-[#131d2e]/90 rounded-2xl p-3 border border-sky-100/90 dark:border-sky-900/50">
          <div className="grid grid-cols-3 divide-x divide-sky-200/70 dark:divide-slate-800 text-center">
            <div className="px-1.5 first:pl-0">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 block mb-0.5">
                เฉลี่ย / เดือน
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                ฿{formatBaht(analytics.avgMonthlyIncome)}
              </span>
            </div>

            <div className="px-1.5">
              <span className="text-[10px] font-medium text-sky-700 dark:text-sky-300 block mb-0.5">
                สูงสุด ({analytics.peakPoint?.label || "-"})
              </span>
              <span className="text-xs sm:text-sm font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                ฿{formatBaht(analytics.peakPoint?.totalIncome || 0)}
              </span>
            </div>

            <div className="px-1.5 last:pr-0">
              <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300 block mb-0.5">
                ค่าแรงจริง
              </span>
              <span
                data-testid="analytics-hourly-rate"
                className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums"
              >
                ฿{formatBaht(analytics.effectiveHourlyRate)}/ชม.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Stacked Bar Chart */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {selectedYear === "all" ? "เปรียบเทียบรายได้รายปี" : "เปรียบเทียบรายได้รายเดือน"}
            </h3>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-sky-500" /> ปกติ
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-emerald-500" /> OT
            </span>
            {analytics.totalDirectIncome > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-amber-400" /> นอก
              </span>
            )}
          </div>
        </div>

        {/* Selected Bar Inspector */}
        {activePoint && (
          <div
            data-testid="analytics-inspector"
            className="p-3 rounded-xl bg-[#f0f6fc]/80 dark:bg-[#131d2e] border border-sky-100 dark:border-sky-900/60 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {selectedYear === "all" ? `ปี พ.ศ. ${activePoint.label}` : `รอบ ${activePoint.subLabel}`}
                </span>
                <span className="text-[10px] text-slate-500 tabular-nums">
                  {activePoint.totalHours} ชม. (฿{activePoint.effectiveHourlyRate}/ชม.)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] tabular-nums">
                <span className="text-slate-600 dark:text-slate-300">
                  ปกติ: <strong>฿{formatBaht(activePoint.normalShiftPay)}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-300">
                  OT: <strong>฿{formatBaht(activePoint.otPay)}</strong>
                </span>
                {activePoint.directIncome > 0 && (
                  <span className="text-amber-700 dark:text-amber-400">
                    เวรนอก: <strong>฿{formatBaht(activePoint.directIncome)}</strong>
                  </span>
                )}
                {activePoint.baseSalary > 0 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    ฐาน: <strong>฿{formatBaht(activePoint.baseSalary)}</strong>
                  </span>
                )}
              </div>
            </div>

            {selectedYear !== "all" ? (
              <button
                type="button"
                data-testid="analytics-jump-btn"
                onClick={() => onJumpToPeriod(activePoint.key)}
                className="h-9 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold shrink-0 flex items-center gap-0.5 active:scale-95 transition-all"
              >
                <span>ดูรอบนี้</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelectedYear(activePoint.key);
                  setSelectedBarKey(null);
                }}
                className="h-9 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold shrink-0 flex items-center gap-0.5 active:scale-95 transition-all"
              >
                <span>เจาะรายเดือน</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Stacked Bars */}
        {analytics.points.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            ยังไม่มีข้อมูลในกลุ่มปีนี้
          </div>
        ) : (
          <div className="relative pt-4 pb-1">
            {/* Average dashed line for single-year monthly chart */}
            {selectedYear !== "all" && analytics.avgMonthlyIncome > 0 && (
              <div
                className="absolute left-0 right-0 border-t border-dashed border-sky-400/70 dark:border-sky-600/60 pointer-events-none z-0"
                style={{ bottom: `calc(24px + ${avgLinePercent * 1.4}px)` }}
              >
                <span className="absolute -top-4 right-0 text-[9px] font-semibold text-sky-700 dark:text-sky-300 bg-white/90 dark:bg-[#0e1726]/90 px-1 rounded tabular-nums">
                  เฉลี่ย ฿{formatBaht(analytics.avgMonthlyIncome)}
                </span>
              </div>
            )}

            <div className={`flex items-end ${analytics.points.length <= 4 ? "justify-around" : "justify-between"} gap-1.5 h-[170px] overflow-x-auto pb-0.5 px-1`}>
              {analytics.points.map((pt) => {
                const isSelected = activePoint?.key === pt.key;
                const hNormal = (pt.normalShiftPay / maxPointValue) * 140;
                const hOt = (pt.otPay / maxPointValue) * 140;
                const hDirect = (pt.directIncome / maxPointValue) * 140;
                const hBase = (pt.baseSalary / maxPointValue) * 140;

                return (
                  <button
                    key={pt.key}
                    type="button"
                    data-testid={`analytics-bar-${pt.key}`}
                    onClick={() => setSelectedBarKey(pt.key)}
                    className="flex-1 min-w-[22px] max-w-[60px] flex flex-col items-center justify-end h-full group focus:outline-none relative z-10"
                    aria-label={`${pt.subLabel} รวม ${formatBaht(pt.totalIncome)} บาท`}
                  >
                    <div
                      className={`w-full rounded-t-lg overflow-hidden flex flex-col-reverse transition-all duration-300 ${
                        isSelected
                          ? "ring-2 ring-sky-600 dark:ring-sky-400 ring-offset-1 dark:ring-offset-[#0e1726]"
                          : "opacity-85 group-hover:opacity-100"
                      }`}
                    >
                      {hBase > 0 && (
                        <div className="w-full bg-slate-300 dark:bg-slate-600" style={{ height: `${Math.max(2, hBase)}px` }} />
                      )}
                      {hNormal > 0 && (
                        <div className="w-full bg-sky-500" style={{ height: `${Math.max(3, hNormal)}px` }} />
                      )}
                      {hOt > 0 && (
                        <div className="w-full bg-emerald-500" style={{ height: `${Math.max(3, hOt)}px` }} />
                      )}
                      {hDirect > 0 && (
                        <div className="w-full bg-amber-400" style={{ height: `${Math.max(2, hDirect)}px` }} />
                      )}
                      {pt.totalIncome === 0 && (
                        <div className="w-full bg-slate-200 dark:bg-slate-800 h-1 rounded-full" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] mt-1.5 leading-none tabular-nums ${
                        isSelected
                          ? "font-bold text-sky-700 dark:text-sky-300"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {pt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Shift Proportion & Real Hourly Rate Card */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-3">
        <div className="flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            สัดส่วนเวรและค่าแรงจริง (Shift Mix)
          </h3>
        </div>

        {/* Stacked horizontal proportion bar */}
        <div className="space-y-1.5">
          <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
            {pctNormal > 0 && <div className="h-full bg-sky-500" style={{ width: `${pctNormal}%` }} />}
            {pctOt > 0 && <div className="h-full bg-emerald-500" style={{ width: `${pctOt}%` }} />}
            {pctDirect > 0 && <div className="h-full bg-amber-400" style={{ width: `${pctDirect}%` }} />}
            {pctBase > 0 && analytics.totalBaseSalary > 0 && (
              <div className="h-full bg-slate-400" style={{ width: `${pctBase}%` }} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              กะปกติ {pctNormal}%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              OT รวม {pctOt}%
            </span>
            {analytics.totalDirectIncome > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                เวรนอก {pctDirect}%
              </span>
            )}
            {analytics.totalBaseSalary > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-slate-400" />
                ฐานเงินเดือน {pctBase}%
              </span>
            )}
          </div>
        </div>

        {/* 4 Shift Count Tiles */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-3 rounded-xl bg-[#f0f6fc]/70 dark:bg-[#131d2e] border border-sky-100/80 dark:border-slate-800">
            <span className="text-[10px] font-medium text-sky-700 dark:text-sky-300 block">กะบ่ายสะสม</span>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
              <strong className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {analytics.shiftTotals.a}
              </strong>
              <span className="text-[11px] text-slate-500">เวร</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50">
            <span className="text-[10px] font-medium text-indigo-700 dark:text-indigo-300 block">กะดึกสะสม</span>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
              <strong className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {analytics.shiftTotals.n}
              </strong>
              <span className="text-[11px] text-slate-500">เวร</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
            <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300 block">OT + วันหยุดรวม</span>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
              <strong className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {analytics.totalOtShifts}
              </strong>
              <span className="text-[11px] text-slate-500">เวร</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Clock className="w-3 h-3" /> ชั่วโมงทำงานรวม
            </span>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
              <strong className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {formatBaht(analytics.totalHours)}
              </strong>
              <span className="text-[11px] text-slate-500">ชม.</span>
            </div>
          </div>
        </div>

        {/* Highlight Banner: Real Effective Hourly Rate */}
        <div className="p-3 rounded-xl bg-gradient-to-r from-sky-50 to-emerald-50/70 dark:from-sky-950/50 dark:to-emerald-950/40 border border-sky-200/60 dark:border-sky-800/60 flex items-center justify-between text-xs">
          <div>
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 block">
              ค่าแรงเฉลี่ยจริงต่อชั่วโมง
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              คำนวณจากรายได้รวม ÷ ชั่วโมงขึ้นเวรทั้งหมด
            </span>
          </div>
          <span className="text-xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums">
            ฿{formatBaht(analytics.effectiveHourlyRate)}
            <span className="text-xs font-medium text-slate-500 ml-0.5">/ชม.</span>
          </span>
        </div>
      </div>

      {/* Monthly Archive List + Export Excel */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-4 border border-sky-100 dark:border-sky-900/70 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              ประวัติรายได้รายเดือน ({analytics.monthlyRecords.length})
            </h3>
            <p className="text-[10px] text-slate-500">แตะเพื่อข้ามไปตรวจสลิปหรือแก้ไขรอบนั้น</p>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportExcel(false)}
              className="h-8 px-2.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 text-sky-800 dark:text-sky-300 text-[11px] font-semibold border border-sky-200/80 dark:border-slate-700 flex items-center gap-1 active:scale-95 transition-all"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>ปีนี้</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportExcel(true)}
              className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold flex items-center gap-1 active:scale-95 transition-all shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>ทั้งหมด</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
          {analytics.monthlyRecords.map((rec) => (
            <button
              key={rec.periodKey}
              type="button"
              onClick={() => onJumpToPeriod(rec.periodKey)}
              className="w-full p-2.5 rounded-xl bg-[#f7fbfe] dark:bg-[#121c2c] hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-100/80 dark:border-slate-800 flex items-center justify-between text-left transition-all active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-9 rounded-lg bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] font-bold text-slate-900 dark:text-slate-100 leading-none">
                    {rec.labelShort}
                  </span>
                  <span className="text-[9px] text-slate-400 tabular-nums mt-0.5">
                    {rec.labelTh.split(" ")[1]}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      ฿{formatBaht(rec.totalIncome)}
                    </span>
                    {rec.slipStatus === "MATCHED" && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                    {rec.slipStatus === "DISCREPANCY" && (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 block truncate tabular-nums">
                    {rec.totalHours} ชม. • OT ฿{formatBaht(rec.otPay)}
                    {rec.directIncome > 0 ? ` • นอก ฿${formatBaht(rec.directIncome)}` : ""}
                  </span>
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
