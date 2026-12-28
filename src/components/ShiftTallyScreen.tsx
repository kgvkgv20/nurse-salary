"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Minus,
  Plus,
  Save,
  Eye,
  EyeOff,
  Check,
  Wand2,
  RotateCcw,
  Camera,
  Sparkles,
  Tags,
  ChevronRight,
  Upload,
  Loader2,
  AlertCircle,
} from "lucide-react";
import {
  PayPeriod,
  ScanScheduleResponse,
  ShiftCounts,
  ShiftLabelMappingRule,
  ShiftRates,
  UserSettings,
} from "@/types";
import { formatBaht } from "@/lib/calculations";
import { DEFAULT_SHIFT_COUNTS, SHIFT_CONFIG } from "@/lib/constants";
import { compressImageToBase64 } from "@/lib/shiftScanner";
import { ScanConfirmPayload, ScanReviewSheet } from "./ScanReviewSheet";
import { LabelMappingModal } from "./LabelMappingModal";

interface ShiftTallyScreenProps {
  period: PayPeriod;
  settings: UserSettings;
  onSaveShiftCounts: (counts: ShiftCounts, ratesSnapshot: ShiftRates) => Promise<void>;
  onApplyScannedSchedule: (payload: ScanConfirmPayload) => Promise<void>;
  onSaveLabelRules: (rules: ShiftLabelMappingRule[]) => Promise<void>;
  onSwitchToSummary: () => void;
}

export const ShiftTallyScreen: React.FC<ShiftTallyScreenProps> = ({
  period,
  settings,
  onSaveShiftCounts,
  onApplyScannedSchedule,
  onSaveLabelRules,
  onSwitchToSummary,
}) => {
  const rates: ShiftRates = period.rates_snapshot || settings.default_rates;
  const savedRules = settings.scan_label_mappings || [];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [counts, setCounts] = useState<ShiftCounts>({ ...period.shift_counts });
  const [inputDrafts, setInputDrafts] = useState<{ [key in keyof ShiftCounts]?: string }>({});
  const [showZeroRates, setShowZeroRates] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  // Scanner state
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanScheduleResponse | null>(null);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [isReviewOpen, setIsReviewOpen] = useState<boolean>(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [scanToast, setScanToast] = useState<string | null>(null);

  useEffect(() => {
    setCounts({ ...period.shift_counts });
    setInputDrafts({});
  }, [period.id, period.period_key, period.shift_counts]);

  useEffect(() => {
    let active = true;
    fetch("/api/scan-schedule", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setAiConfigured(Boolean(d.configured));
      })
      .catch(() => {
        if (active) setAiConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleShifts = SHIFT_CONFIG.filter((shift) => {
    const rate = rates[shift.key] || 0;
    if (rate > 0) return true;
    return showZeroRates;
  });

  const zeroRateCount = SHIFT_CONFIG.filter((shift) => (rates[shift.key] || 0) === 0).length;

  const handleIncrement = (key: keyof ShiftCounts) => {
    setInputDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setCounts((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
    setSavedSuccess(false);
  };

  const handleDecrement = (key: keyof ShiftCounts) => {
    setInputDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setCounts((prev) => ({ ...prev, [key]: Math.max(0, (prev[key] || 0) - 1) }));
    setSavedSuccess(false);
  };

  const handleDirectChange = (key: keyof ShiftCounts, valStr: string) => {
    setInputDrafts((prev) => ({ ...prev, [key]: valStr }));
    if (valStr.trim() !== "") {
      const parsed = parseInt(valStr, 10);
      if (!isNaN(parsed)) {
        setCounts((prev) => ({ ...prev, [key]: Math.max(0, parsed) }));
      }
    }
    setSavedSuccess(false);
  };

  const handleInputBlur = (key: keyof ShiftCounts) => {
    const raw = inputDrafts[key];
    if (raw !== undefined) {
      const parsed = parseInt(raw, 10);
      setCounts((prev) => ({
        ...prev,
        [key]: isNaN(parsed) ? 0 : Math.max(0, parsed),
      }));
      setInputDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleApplyQuickPattern = () => {
    if (window.confirm("ต้องการใส่ข้อมูล 'เวรตัวอย่าง' หรือไม่? ยอดเวรที่กรอกไว้ในรอบนี้จะถูกแทนที่")) {
      setCounts({ m: 0, a: 10, n: 8, ot_m: 2, ot_a: 4, ot_n: 3, holiday: 2 });
      setSavedSuccess(false);
    }
  };

  const handleClearAll = () => {
    if (window.confirm("ต้องการล้างจำนวนเวรทั้งหมดในรอบนี้ให้เป็น 0 หรือไม่?")) {
      setCounts({ ...DEFAULT_SHIFT_COUNTS });
      setSavedSuccess(false);
    }
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, 2);

    if (files.length === 0) {
      setScanError("กรุณาเลือกไฟล์รูปภาพตารางเวร (JPG, PNG หรือ WebP)");
      return;
    }

    setScanError(null);
    setIsScanning(true);

    try {
      const compressed = await Promise.all(files.map((f) => compressImageToBase64(f)));
      setImagePreviews(compressed.map((c) => c.previewUrl));

      const res = await fetch("/api/scan-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: compressed.map((c) => ({ base64: c.base64, mimeType: c.mimeType })),
          periodKey: period.period_key,
          startDate: period.start_date,
          endDate: period.end_date,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "ไม่สามารถสแกนรูปภาพได้");
      }

      setScanResult(data as ScanScheduleResponse);
      setIsReviewOpen(true);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสแกนรูป");
    } finally {
      setIsScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDemoScan = async () => {
    setScanError(null);
    setIsScanning(true);
    setImagePreviews([]);
    try {
      const res = await fetch("/api/scan-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          demoMode: true,
          periodKey: period.period_key,
          startDate: period.start_date,
          endDate: period.end_date,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "ไม่สามารถโหลดตัวอย่างสแกนได้");
      setScanResult(data as ScanScheduleResponse);
      setIsReviewOpen(true);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setIsScanning(false);
    }
  };

  const handleConfirmScan = async (payload: ScanConfirmPayload) => {
    await onApplyScannedSchedule(payload);
    setScanToast("นำเข้าผลสแกนและคำนวณยอดเวรเรียบร้อยแล้ว!");
    setTimeout(() => setScanToast(null), 3500);
  };

  const liveTotal = (Object.keys(counts) as (keyof ShiftCounts)[]).reduce(
    (sum, k) => sum + (counts[k] || 0) * (rates[k] || 0),
    0
  );
  const afternoonPay = (counts.a || 0) * (rates.a || 0);
  const nightPay = (counts.n || 0) * (rates.n || 0);
  const otPay =
    (counts.ot_m || 0) * (rates.ot_m || 0) +
    (counts.ot_a || 0) * (rates.ot_a || 0) +
    (counts.ot_n || 0) * (rates.ot_n || 0) +
    (counts.holiday || 0) * (rates.holiday || 0);
  const totalShiftCount = Object.values(counts).reduce((a, b) => a + b, 0);

  const handleSave = async () => {
    try {
      setIsSaving(true);
      await onSaveShiftCounts(counts, rates);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pb-44 pt-2 px-4 space-y-3 animate-in fade-in duration-200">
      {/* ------------------------------------------------------------- */}
      {/* 1. HERO MYDUTY AI IMAGE SCANNER DROPZONE                      */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-gradient-to-br from-white via-sky-50/70 to-white dark:from-[#0e1726] dark:via-[#112238] dark:to-[#0e1726] rounded-2xl p-3.5 border border-sky-200/80 dark:border-sky-800/70 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Camera className="w-4 h-4" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                สแกนภาพตารางเวร MYDUTY
              </h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                วางรูป 1 เดือน หรือ 2 รูป (รอบคร่อมเดือน) คำนวณเงินทันที
              </p>
            </div>
          </div>

          <span
            className={`text-[9px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
              aiConfigured
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800"
                : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800"
            }`}
          >
            {aiConfigured ? "Gemini AI พร้อม" : "โหมด Demo"}
          </span>
        </div>

        {/* Hidden native file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          data-testid="schedule-file-input"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void processFiles(e.target.files);
            }
          }}
        />

        {/* Dropzone Tap Target */}
        <button
          type="button"
          disabled={isScanning}
          data-testid="schedule-upload-dropzone"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void processFiles(e.dataTransfer.files);
            }
          }}
          className={`w-full min-h-[84px] px-4 py-3 rounded-xl border-2 border-dashed transition-all flex items-center justify-center gap-3 text-left active:scale-[0.98] disabled:opacity-60 ${
            isDragOver
              ? "border-sky-500 bg-sky-100/70 dark:bg-sky-900/50"
              : "border-sky-300/90 dark:border-sky-800 bg-white/85 dark:bg-slate-900/70 hover:bg-sky-50/70 dark:hover:bg-slate-800/80"
          }`}
        >
          {isScanning ? (
            <div className="flex items-center gap-2.5 text-sky-700 dark:text-sky-300">
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              <div>
                <span className="text-xs font-bold block">AI กำลังอ่านป้ายเวรจากภาพ...</span>
                <span className="text-[10px] text-slate-500">ใช้เวลาประมาณ 2-4 วินาที</span>
              </div>
            </div>
          ) : (
            <>
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/80 border border-sky-200/80 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-sky-900 dark:text-sky-100 block">
                  แตะเพื่อเลือกรูปตารางเวร (สูงสุด 2 รูป)
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  รองรับภาพแชร์ MYDUTY • จำกฎป้าย Day / Eve / Night / D/N ให้อัตโนมัติ
                </span>
              </div>
            </>
          )}
        </button>

        {/* Secondary Scanner Controls */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isScanning}
            data-testid="demo-scan-btn"
            onClick={handleDemoScan}
            className="h-9 flex-1 px-3 rounded-xl bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-300 text-[11px] font-semibold border border-sky-200/80 dark:border-slate-700 flex items-center justify-center gap-1.5 active:scale-95 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>ลองสแกนตัวอย่าง MYDUTY</span>
          </button>

          <button
            type="button"
            data-testid="open-label-rules-btn"
            onClick={() => setIsRulesModalOpen(true)}
            className="h-9 px-3 rounded-xl bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold border border-sky-100 dark:border-slate-700 flex items-center gap-1.5 active:scale-95 transition-all shrink-0"
          >
            <Tags className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>กฎป้ายเวร{savedRules.length > 0 ? ` (${savedRules.length})` : ""}</span>
          </button>
        </div>

        {scanError && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}

        {scanToast && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{scanToast}</span>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. COMPACT LIVE MONEY SUMMARY STRIP                           */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-white dark:bg-[#0e1726] rounded-2xl p-3.5 border border-sky-100 dark:border-sky-900/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block">
            ยอดค่าเวรตารางรอบนี้ ({totalShiftCount} กะ)
          </span>
          <div className="flex items-baseline gap-1.5">
            <span
              data-testid="tally-live-total"
              className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight"
            >
              ฿{formatBaht(liveTotal)}
            </span>
            <span className="text-[10px] text-slate-500 tabular-nums truncate">
              บ่าย {formatBaht(afternoonPay)} • ดึก {formatBaht(nightPay)} • OT {formatBaht(otPay)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onSwitchToSummary}
          className="h-9 px-3 rounded-xl bg-sky-50 dark:bg-sky-950/70 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-xs font-semibold border border-sky-200/80 dark:border-sky-800 flex items-center gap-0.5 active:scale-95 transition-all whitespace-nowrap shrink-0"
        >
          <span>ตรวจสลิป</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. QUICK TOOLS HEADER (Show 0-rate / Quick Pattern / Clear)   */}
      {/* ------------------------------------------------------------- */}
      <div className="flex items-center justify-between px-0.5">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
          ปรับจำนวนเวรเอง (+ / -)
        </span>

        <div className="flex items-center gap-1.5">
          {zeroRateCount > 0 && (
            <button
              type="button"
              onClick={() => setShowZeroRates(!showZeroRates)}
              className="h-8 flex items-center gap-1 text-[10px] font-medium text-slate-600 dark:text-slate-400 bg-white dark:bg-[#0e1726] px-2.5 rounded-lg border border-sky-100 dark:border-sky-900 active:scale-95 transition-all"
            >
              {showZeroRates ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{showZeroRates ? "ซ่อน 0 บ." : `เวร 0 บ. (${zeroRateCount})`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleApplyQuickPattern}
            className="h-8 flex items-center gap-1 text-[10px] font-medium bg-sky-50 dark:bg-slate-800 text-sky-800 dark:text-sky-300 px-2 rounded-lg border border-sky-200/70 dark:border-slate-700 active:scale-95 transition-all"
            title="ใส่เวรตัวอย่าง"
          >
            <Wand2 className="w-3 h-3" />
            <span>ตัวอย่าง</span>
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-500 rounded-lg bg-white dark:bg-[#0e1726] border border-sky-100 dark:border-sky-900 transition-colors"
            title="ล้างยอดเป็น 0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. COMPACT SHIFT STEPPER LIST (44px tap targets)              */}
      {/* ------------------------------------------------------------- */}
      <div className="space-y-2">
        {visibleShifts.map((shift) => {
          const count = counts[shift.key] || 0;
          const rate = rates[shift.key] || 0;
          const rowTotal = count * rate;
          const isZeroRate = rate === 0;
          const timeConfig = settings.shift_times?.[shift.key];
          const timeLabel = timeConfig ? `${timeConfig.timeRange}` : shift.defaultTime;

          return (
            <div
              key={shift.key}
              className={`p-3 rounded-2xl border transition-all ${
                count > 0
                  ? "bg-white dark:bg-[#0e1726] border-sky-300 dark:border-sky-800 shadow-2xs"
                  : "bg-white dark:bg-[#0e1726] border-sky-100/90 dark:border-sky-950/90"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800 shrink-0">
                    {shift.badge}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {shift.label}
                    </h3>
                    <p className="text-[10px] text-slate-500 truncate tabular-nums">
                      {isZeroRate ? "รวมในฐานเงินเดือน" : `฿${formatBaht(rate)}/เวร`} • {timeLabel}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    ฿{formatBaht(rowTotal)}
                  </div>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {count} × {formatBaht(rate)}
                  </span>
                </div>
              </div>

              {(shift.key === "ot_n" || shift.key === "ot_a") && (
                <p className="text-[10px] text-sky-700/90 dark:text-sky-400 mt-1 leading-snug">
                  {shift.key === "ot_n"
                    ? "💡 นับรวม OT ดึกเดี่ยว, เช้าต่อ OT ดึก (D/N) และบ่ายต่อ OT ดึก (บ/Night)"
                    : "💡 นับรวม OT บ่ายเดี่ยว หรือ ควงเช้าต่อบ่าย 16 ชม. (ช.-บ.)"}
                </p>
              )}

              <div className="flex items-center justify-between mt-2 pt-2 border-t border-sky-100/70 dark:border-sky-950/70">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  จำนวนเวร
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDecrement(shift.key)}
                    disabled={count <= 0}
                    aria-label={`ลดจำนวน ${shift.label}`}
                    className="w-11 h-10 rounded-xl bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 active:scale-[0.93] flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-all border border-sky-100 dark:border-slate-700"
                  >
                    <Minus className="w-4 h-4" strokeWidth={2.2} />
                  </button>

                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    data-testid={`tally-input-${shift.key}`}
                    value={inputDrafts[shift.key] !== undefined ? inputDrafts[shift.key] : count}
                    onChange={(e) => handleDirectChange(shift.key, e.target.value)}
                    onBlur={() => handleInputBlur(shift.key)}
                    className="w-14 h-10 text-center font-bold text-sm bg-[#f7fbfe] dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 tabular-nums"
                  />

                  <button
                    type="button"
                    onClick={() => handleIncrement(shift.key)}
                    aria-label={`เพิ่มจำนวน ${shift.label}`}
                    className="w-11 h-10 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.93] flex items-center justify-center text-white transition-all shadow-2xs"
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.2} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. ELEVATED FLOATING SAVE BAR (ALWAYS CLEAR ABOVE BOTTOM NAV) */}
      {/* ------------------------------------------------------------- */}
      <div
        data-testid="tally-sticky-footer"
        className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 px-3 pointer-events-none"
      >
        <div className="max-w-md mx-auto bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-md border border-sky-200/90 dark:border-sky-800/80 rounded-2xl px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3 pointer-events-auto">
          <div>
            <div className="text-[10px] text-slate-500">รวม {totalShiftCount} เวรตาราง</div>
            <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 leading-tight tabular-nums">
              ฿{formatBaht(liveTotal)}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            data-testid="tally-save-btn"
            className={`h-11 px-5 rounded-xl font-semibold text-xs transition-all flex items-center gap-1.5 active:scale-[0.96] shadow-2xs ${
              savedSuccess
                ? "bg-emerald-600 text-white"
                : "bg-sky-600 hover:bg-sky-700 text-white"
            }`}
          >
            {savedSuccess ? (
              <>
                <Check className="w-4 h-4" strokeWidth={2.2} /> บันทึกแล้ว
              </>
            ) : isSaving ? (
              "กำลังบันทึก..."
            ) : (
              <>
                <Save className="w-4 h-4" strokeWidth={2} /> บันทึกยอดเวร
              </>
            )}
          </button>
        </div>
      </div>

      {/* Review & Confirm Sheet */}
      <ScanReviewSheet
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        scanResult={scanResult}
        imagePreviews={imagePreviews}
        period={period}
        rates={rates}
        savedRules={savedRules}
        onConfirm={handleConfirmScan}
      />

      {/* Saved Custom Label Rules Modal */}
      <LabelMappingModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
        savedRules={savedRules}
        onSaveRules={onSaveLabelRules}
      />
    </div>
  );
};
