"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Check,
  Sparkles,
  AlertTriangle,
  CalendarDays,
  HeartPulse,
  BookmarkCheck,
  Info,
  ChevronDown,
  ChevronUp,
  EyeOff,
} from "lucide-react";
import {
  DayScheduleItem,
  MappedShiftTarget,
  PayPeriod,
  ScanScheduleResponse,
  ShiftCounts,
  ShiftLabelMappingRule,
  ShiftRates,
} from "@/types";
import {
  aggregateScannedDays,
  mergeSavedLabelRules,
} from "@/lib/shiftScanner";
import { formatBaht, formatThaiDate } from "@/lib/calculations";

const TARGET_CHIPS: { key: MappedShiftTarget; label: string; activeClass: string }[] = [
  { key: "m", label: "เช้า", activeClass: "bg-amber-500 text-white border-amber-500" },
  { key: "a", label: "บ่าย", activeClass: "bg-sky-600 text-white border-sky-600" },
  { key: "n", label: "ดึก", activeClass: "bg-indigo-600 text-white border-indigo-600" },
  { key: "ot_m", label: "OT เช้า", activeClass: "bg-emerald-600 text-white border-emerald-600" },
  { key: "ot_a", label: "OT บ่าย", activeClass: "bg-cyan-600 text-white border-cyan-600" },
  { key: "ot_n", label: "OT ดึก", activeClass: "bg-purple-600 text-white border-purple-600" },
];

function getColorDotClass(colorHint: string): string {
  const c = (colorHint || "").toLowerCase();
  if (c.includes("green")) return "bg-lime-500";
  if (c.includes("teal")) return "bg-teal-600";
  if (c.includes("sky")) return "bg-sky-500";
  if (c.includes("deep-blue") || c.includes("blue")) return "bg-blue-700";
  if (c.includes("coral")) return "bg-rose-400";
  if (c.includes("red")) return "bg-rose-600";
  if (c.includes("yellow") || c.includes("gold")) return "bg-amber-400";
  if (c.includes("purple")) return "bg-purple-500";
  if (c.includes("orange")) return "bg-orange-500";
  return "bg-slate-400";
}

export interface ScanConfirmPayload {
  counts: ShiftCounts;
  applyMode: "replace" | "add";
  updatedRules?: ShiftLabelMappingRule[];
  calendarDays?: DayScheduleItem[];
  quickTurnaroundCount?: number;
  doubleShiftCount?: number;
}

interface ScanReviewSheetProps {
  isOpen: boolean;
  onClose: () => void;
  scanResult: ScanScheduleResponse | null;
  imagePreviews: string[];
  period: PayPeriod;
  rates: ShiftRates;
  savedRules: ShiftLabelMappingRule[];
  onConfirm: (payload: ScanConfirmPayload) => Promise<void>;
}

export const ScanReviewSheet: React.FC<ScanReviewSheetProps> = ({
  isOpen,
  onClose,
  scanResult,
  imagePreviews,
  period,
  rates,
  savedRules,
  onConfirm,
}) => {
  const [mounted, setMounted] = useState(false);
  const [inlineOverrides, setInlineOverrides] = useState<Record<string, MappedShiftTarget[]>>({});
  const [permanentIgnores, setPermanentIgnores] = useState<Record<string, boolean>>({});
  const [isIgnoredExpanded, setIsIgnoredExpanded] = useState<boolean>(false);
  const [dateFilter, setDateFilter] = useState<"cutoff" | "all">("all");
  const [applyMode, setApplyMode] = useState<"replace" | "add">("replace");
  const [rememberRules, setRememberRules] = useState<boolean>(true);
  const [syncCalendar, setSyncCalendar] = useState<boolean>(true);
  const [syncFatigue, setSyncFatigue] = useState<boolean>(true);
  const [isApplying, setIsApplying] = useState<boolean>(false);

  const isIcsSource = scanResult?.sourceType === "ics";

  useEffect(() => {
    setMounted(true);
  }, []);

  // Choose smart default date scope whenever a new scan arrives
  useEffect(() => {
    if (!scanResult) return;
    setInlineOverrides({});
    setPermanentIgnores({});
    setIsIgnoredExpanded(false);
    const inCutoff = scanResult.days.filter(
      (d) => d.date >= period.start_date && d.date <= period.end_date
    );
    if (scanResult.sourceType === "ics") {
      setDateFilter(inCutoff.length > 0 ? "cutoff" : "all");
    } else {
      const hasTwoImages = imagePreviews.length >= 2 || scanResult.detectedMonths.length >= 2;
      setDateFilter(hasTwoImages || inCutoff.length >= 26 ? "cutoff" : "all");
    }
  }, [scanResult, period.start_date, period.end_date, imagePreviews.length]);

  const cutoffDayCount = useMemo(() => {
    if (!scanResult) return 0;
    const set = new Set(
      scanResult.days
        .filter((d) => d.date >= period.start_date && d.date <= period.end_date)
        .map((d) => d.date)
    );
    return set.size;
  }, [scanResult, period.start_date, period.end_date]);

  const allActiveDayCount = useMemo(() => {
    if (!scanResult) return 0;
    const nonFaded = scanResult.days.filter((d) => !d.isFaded);
    return new Set((nonFaded.length > 0 ? nonFaded : scanResult.days).map((d) => d.date)).size;
  }, [scanResult]);

  const aggregated = useMemo(() => {
    if (!scanResult) return null;
    return aggregateScannedDays(
      scanResult.days,
      savedRules,
      inlineOverrides,
      rates,
      dateFilter,
      period.start_date,
      period.end_date,
      scanResult.sourceType || "image"
    );
  }, [scanResult, savedRules, inlineOverrides, rates, dateFilter, period.start_date, period.end_date]);

  if (!isOpen || !mounted || !scanResult || !aggregated) return null;

  const toggleTargetForBadge = (groupKey: string, currentTargets: MappedShiftTarget[], target: MappedShiftTarget) => {
    const exists = currentTargets.includes(target);
    const next = exists
      ? currentTargets.filter((t) => t !== target)
      : [...currentTargets, target];
    setInlineOverrides((prev) => ({ ...prev, [groupKey]: next }));
    if (next.length > 0) {
      setPermanentIgnores((prev) => {
        if (!prev[groupKey]) return prev;
        const copy = { ...prev };
        delete copy[groupKey];
        return copy;
      });
    }
  };

  const setBadgeOff = (groupKey: string) => {
    setInlineOverrides((prev) => ({ ...prev, [groupKey]: [] }));
  };

  const togglePermanentIgnore = (groupKey: string) => {
    setPermanentIgnores((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
    setInlineOverrides((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, groupKey)) return prev;
      const copy = { ...prev };
      delete copy[groupKey];
      return copy;
    });
  };

  const handleConfirmClick = async () => {
    try {
      setIsApplying(true);
      const updatedRules = rememberRules
        ? mergeSavedLabelRules(savedRules, aggregated.badgeGroups, inlineOverrides, permanentIgnores)
        : undefined;

      await onConfirm({
        counts: aggregated.shiftCounts,
        applyMode,
        updatedRules,
        calendarDays: syncCalendar ? aggregated.calendarDays : undefined,
        quickTurnaroundCount: syncFatigue ? aggregated.quickTurnaroundCount : undefined,
        doubleShiftCount: syncFatigue ? aggregated.doubleShiftCount : undefined,
      });
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const totalShiftItems = Object.values(aggregated.shiftCounts).reduce((a, b) => a + b, 0);
  const shiftGroups = aggregated.badgeGroups.filter((g) => !g.isIgnoredPersonal);
  const ignoredGroups = aggregated.badgeGroups.filter((g) => g.isIgnoredPersonal);
  const ignoredEventTotal = ignoredGroups.reduce((sum, g) => sum + g.count, 0);

  return createPortal(
    <div
      data-testid="scan-review-sheet"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150 p-0 sm:p-4"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden animate-in slide-in-from-bottom duration-200 z-10">
        {/* Grab handle */}
        <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-1 sm:hidden" />

        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {isIcsSource ? "ตรวจทานเวรจากปฏิทิน .ics" : "ตรวจทานผลสแกนตารางเวร"}
                </h2>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${
                    scanResult.isDemo
                      ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800"
                      : isIcsSource
                      ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-800"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800"
                  }`}
                >
                  {isIcsSource
                    ? scanResult.isDemo
                      ? "Demo .ics"
                      : "ปฏิทิน .ics"
                    : scanResult.isDemo
                    ? "Demo MYDUTY"
                    : "Gemini AI"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {isIcsSource
                  ? `พบเวร ${shiftGroups.length} แบบ${
                      ignoredGroups.length > 0 ? ` • ข้ามนัดส่วนตัว ${ignoredEventTotal} รายการ` : ""
                    }`
                  : `พบ ${aggregated.filteredDays.length} วัน • แตะเปลี่ยนกฎจับคู่ป้ายได้ทันที`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าตรวจทาน"
            className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3.5 space-y-3.5">
          {/* Warnings (e.g., demo fallback notice) */}
          {scanResult.warnings.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                {scanResult.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Uploaded Thumbnails Preview */}
          {imagePreviews.length > 0 && (
            <div className="flex gap-2">
              {imagePreviews.map((url, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={idx}
                  src={url}
                  alt={`ตารางเวรที่อัปโหลด ${idx + 1}`}
                  className="h-16 w-16 object-cover rounded-xl border border-sky-200 dark:border-slate-700 shadow-2xs"
                />
              ))}
            </div>
          )}

          {/* Date Range Scope & Apply Mode */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5 bg-[#f0f6fc] dark:bg-slate-800/80 p-1 rounded-xl border border-sky-100 dark:border-slate-700">
              <button
                type="button"
                data-testid="scan-scope-all"
                onClick={() => setDateFilter("all")}
                className={`h-8 rounded-lg text-[11px] font-semibold transition-all ${
                  dateFilter === "all"
                    ? "bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {isIcsSource ? `ทั้งเดือนในปฏิทิน (${allActiveDayCount} วัน)` : `ทั้งเดือนในรูป (${allActiveDayCount} วัน)`}
              </button>
              <button
                type="button"
                data-testid="scan-scope-cutoff"
                onClick={() => setDateFilter("cutoff")}
                className={`h-8 rounded-lg text-[11px] font-semibold transition-all ${
                  dateFilter === "cutoff"
                    ? "bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                ตามรอบวิก ({cutoffDayCount} วัน)
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
              <span>
                รอบวิก: {formatThaiDate(period.start_date, false)} - {formatThaiDate(period.end_date, true)}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setApplyMode("replace")}
                  className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                    applyMode === "replace"
                      ? "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200"
                      : "text-slate-400"
                  }`}
                >
                  แทนที่ยอดเดิม
                </button>
                <button
                  type="button"
                  onClick={() => setApplyMode("add")}
                  className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                    applyMode === "add"
                      ? "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200"
                      : "text-slate-400"
                  }`}
                >
                  บวกเพิ่ม
                </button>
              </div>
            </div>
          </div>

          {/* Unmapped warning */}
          {aggregated.unmappedCount > 0 && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>พบ {aggregated.unmappedCount} ป้ายที่ยังไม่เคยจับคู่ กรุณาแตะเลือกประเภทเวรด้านล่าง</span>
            </div>
          )}

          {/* Detected Badges + Interactive Mapping */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
              {isIcsSource
                ? `รายการเวรที่จับคู่พบ (${shiftGroups.length} แบบ)`
                : `ป้ายเวรที่สแกนพบ (${shiftGroups.length} แบบ)`}
            </span>

            {shiftGroups.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-center text-xs text-slate-500">
                {ignoredGroups.length > 0
                  ? "ยังไม่มีอีเวนต์ที่ตรงกฎเวร — กดขยายรายการด้านล่างเพื่อแตะเลือกประเภทเวรได้ทันที"
                  : isIcsSource
                  ? "ไม่พบอีเวนต์ในช่วงรอบวิกนี้ ลองสลับเป็น \"ทั้งเดือนในปฏิทิน\" ด้านบน"
                  : "ไม่พบวันที่ตรงกับช่วงรอบวิกนี้ ลองสลับเป็น \"ทั้งเดือนในรูป\" ด้านบน"}
              </div>
            ) : (
              shiftGroups.map((group) => {
                const badgePayPerDay = group.targets.reduce((s, t) => s + (rates[t] || 0), 0);
                const badgeSubtotal = badgePayPerDay * group.count;

                return (
                  <div
                    key={group.key}
                    data-testid={`scan-badge-${group.key}`}
                    className={`p-3 rounded-xl border space-y-2 transition-colors ${
                      group.isUnmapped
                        ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700"
                        : "bg-[#f7fbfe] dark:bg-[#121c2c] border-sky-100 dark:border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-3 h-3 rounded-full shrink-0 ${getColorDotClass(group.colorHint)}`} />
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {group.rawLabel}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-sky-700 dark:text-sky-300 tabular-nums shrink-0">
                          × {group.count} วัน
                        </span>
                      </div>

                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        ฿{formatBaht(badgeSubtotal)}
                      </span>
                    </div>

                    {/* Multi-select Shift Target Chips (1 badge -> 0, 1, or N shifts!) */}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBadgeOff(group.key)}
                        className={`h-7 px-2 rounded-lg text-[10px] font-semibold border transition-all active:scale-95 ${
                          group.targets.length === 0 && !group.isUnmapped
                            ? "bg-slate-700 text-white border-slate-700 dark:bg-slate-200 dark:text-slate-900"
                            : "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        Off / ไม่คิดเงิน
                      </button>

                      {TARGET_CHIPS.map((chip) => {
                        const isSelected = group.targets.includes(chip.key);
                        return (
                          <button
                            key={chip.key}
                            type="button"
                            onClick={() => toggleTargetForBadge(group.key, group.targets, chip.key)}
                            className={`h-7 px-2 rounded-lg text-[10px] font-semibold border transition-all active:scale-95 ${
                              isSelected
                                ? chip.activeClass
                                : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-sky-100 dark:border-slate-700 hover:bg-sky-50"
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Smart-Filtered Personal / Non-Shift Events (Collapsed Accordion for .ics) */}
          {ignoredGroups.length > 0 && (
            <div
              data-testid="scan-ignored-personal-section"
              className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 overflow-hidden"
            >
              <button
                type="button"
                data-testid="toggle-ignored-personal-btn"
                onClick={() => setIsIgnoredExpanded((v) => !v)}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block truncate">
                      รายการอื่นที่ไม่ใช่เวร / ข้ามอัตโนมัติ ({ignoredGroups.length} แบบ)
                    </span>
                    <span className="text-[10px] text-slate-500 block truncate">
                      ข้าม {ignoredEventTotal} รายการ (ไม่นับเข้ายอดเงิน) • แตะเพื่อดูหรือเปลี่ยนเป็นเวร
                    </span>
                  </div>
                </div>
                {isIgnoredExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {isIgnoredExpanded && (
                <div className="px-3 pb-3 pt-1 space-y-2 border-t border-slate-200/70 dark:border-slate-800">
                  {ignoredGroups.map((group) => {
                    const isSavedIgnore = Boolean(group.matchedRule?.isIgnored);
                    const willRememberIgnore = Boolean(permanentIgnores[group.key]);

                    return (
                      <div
                        key={group.key}
                        data-testid={`scan-ignored-${group.key}`}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#121c2c] border border-slate-200/80 dark:border-slate-800 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" />
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                              {group.rawLabel}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              × {group.count}
                            </span>
                          </div>

                          {isSavedIgnore ? (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                              จำว่าข้ามถาวรแล้ว
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => togglePermanentIgnore(group.key)}
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border transition-colors shrink-0 ${
                                willRememberIgnore
                                  ? "bg-slate-700 text-white border-slate-700 dark:bg-slate-200 dark:text-slate-900"
                                  : "bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              {willRememberIgnore ? "✓ จะจำว่าข้ามถาวร" : "จำว่าข้ามถาวร"}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {TARGET_CHIPS.map((chip) => (
                            <button
                              key={chip.key}
                              type="button"
                              onClick={() => toggleTargetForBadge(group.key, [], chip.key)}
                              className="h-6 px-2 rounded-md text-[10px] font-medium bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-sky-50 hover:text-sky-700 hover:border-sky-200 transition-colors active:scale-95"
                            >
                              + {chip.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Summary & Auto-Sync Options */}
          <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/60 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                สรุปยอดค่าเวรที่จะเติม ({totalShiftItems} กะ)
              </span>
              <strong
                data-testid="scan-review-total"
                className="text-lg font-extrabold text-sky-700 dark:text-sky-300 tabular-nums"
              >
                ฿{formatBaht(aggregated.estimatedTotal)}
              </strong>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] tabular-nums">
              {(
                [
                  { k: "m", l: "เช้า" },
                  { k: "a", l: "บ่าย" },
                  { k: "n", l: "ดึก" },
                  { k: "ot_m", l: "OT เช้า" },
                  { k: "ot_a", l: "OT บ่าย" },
                  { k: "ot_n", l: "OT ดึก" },
                ] as { k: keyof ShiftCounts; l: string }[]
              )
                .filter((item) => aggregated.shiftCounts[item.k] > 0)
                .map((item) => (
                  <span
                    key={item.k}
                    className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {item.l}: {aggregated.shiftCounts[item.k]}
                  </span>
                ))}
            </div>

            {/* Auto-sync toggles */}
            <div className="pt-2 border-t border-sky-200/60 dark:border-sky-800/60 space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <BookmarkCheck className="w-3.5 h-3.5 text-sky-600" />
                  จำกฎจับคู่ป้ายเวรไว้ใช้เดือนถัดไป
                </span>
                <input
                  type="checkbox"
                  checked={rememberRules}
                  onChange={(e) => setRememberRules(e.target.checked)}
                  className="w-4 h-4 rounded text-sky-600"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-emerald-600" />
                  ซิงก์ลงปฏิทินวันหยุด (พบ {aggregated.offDaysCount} วัน Off)
                </span>
                <input
                  type="checkbox"
                  checked={syncCalendar}
                  onChange={(e) => setSyncCalendar(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                  อัปเดตเรดาร์สุขภาพ (บ่ายต่อเช้า {aggregated.quickTurnaroundCount} • ควง {aggregated.doubleShiftCount})
                </span>
                <input
                  type="checkbox"
                  checked={syncFatigue}
                  onChange={(e) => setSyncFatigue(e.target.checked)}
                  className="w-4 h-4 rounded text-rose-500"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Sticky Footer CTA */}
        <div className="shrink-0 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-sky-100 dark:border-sky-900 bg-white/95 dark:bg-[#0e1726]/95 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 px-4 rounded-xl bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold active:scale-95 transition-all"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={isApplying || aggregated.filteredDays.length === 0}
            data-testid="scan-confirm-apply-btn"
            onClick={handleConfirmClick}
            className="flex-1 h-12 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all"
          >
            <Check className="w-4 h-4" strokeWidth={2.4} />
            <span>
              {isApplying
                ? "กำลังบันทึก..."
                : `ยืนยันและคำนวณยอด (฿${formatBaht(aggregated.estimatedTotal)})`}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
