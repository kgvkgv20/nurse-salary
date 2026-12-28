"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, RotateCcw, Tags } from "lucide-react";
import { MappedShiftTarget, ShiftLabelMappingRule } from "@/types";
import {
  DEFAULT_MYDUTY_LABEL_RULES,
  inferCalendarTag,
  normalizeLabelKey,
} from "@/lib/shiftScanner";
import { generateUUID } from "@/lib/constants";

const TARGET_LABELS: { key: MappedShiftTarget; label: string }[] = [
  { key: "m", label: "เช้า" },
  { key: "a", label: "บ่าย" },
  { key: "n", label: "ดึก" },
  { key: "ot_m", label: "OT เช้า" },
  { key: "ot_a", label: "OT บ่าย" },
  { key: "ot_n", label: "OT ดึก" },
];

interface LabelMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedRules: ShiftLabelMappingRule[];
  onSaveRules: (rules: ShiftLabelMappingRule[]) => Promise<void>;
}

export const LabelMappingModal: React.FC<LabelMappingModalProps> = ({
  isOpen,
  onClose,
  savedRules,
  onSaveRules,
}) => {
  const [mounted, setMounted] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newTargets, setNewTargets] = useState<MappedShiftTarget[]>(["ot_n"]);
  const [newIsIgnored, setNewIsIgnored] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !mounted) return null;

  const toggleNewTarget = (t: MappedShiftTarget) => {
    setNewIsIgnored(false);
    setNewTargets((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeLabelKey(newLabel);
    if (!norm) return;
    setIsSaving(true);
    try {
      const rule: ShiftLabelMappingRule = {
        id: generateUUID(),
        matchText: norm,
        displayLabel: newLabel.trim(),
        targets: newIsIgnored ? [] : [...newTargets],
        calendarTag: newIsIgnored ? "OFF" : inferCalendarTag(newTargets),
        isCustom: true,
        isIgnored: newIsIgnored,
      };
      const filtered = savedRules.filter((r) => normalizeLabelKey(r.matchText) !== norm);
      await onSaveRules([rule, ...filtered]);
      setNewLabel("");
      setNewTargets(["ot_n"]);
      setNewIsIgnored(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    await onSaveRules(savedRules.filter((r) => r.id !== id));
  };

  const handleResetDefaults = async () => {
    if (!window.confirm("ต้องการล้างกฎส่วนตัวทั้งหมดและกลับไปใช้ค่าเริ่มต้นของ MYDUTY หรือไม่?")) return;
    await onSaveRules([]);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md bg-white dark:bg-[#0e1726] rounded-t-3xl sm:rounded-2xl border-t sm:border border-sky-100 dark:border-sky-900 shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden z-10">
        <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-1 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-3 border-b border-sky-100 dark:border-sky-900">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Tags className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                กฎจับคู่ป้ายเวร MYDUTY ส่วนตัว
              </h3>
              <p className="text-[10px] text-slate-500">
                1 ป้ายแปลงเป็นได้หลายเวร • จำไว้ใช้สแกนอัตโนมัติทุกเดือน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-400 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4">
          {/* Add Custom Rule Form */}
          <form onSubmit={handleAddRule} className="p-3 rounded-xl bg-[#f0f6fc] dark:bg-slate-900 border border-sky-100 dark:border-slate-800 space-y-2.5">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
              + เพิ่มกฎป้ายเวรส่วนตัว
            </span>
            <input
              type="text"
              placeholder="ชื่อป้ายใน MYDUTY เช่น D/N, Day (P LT), บ/Night"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              required
              className="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNewTargets([]);
                  setNewIsIgnored(false);
                }}
                className={`h-7 px-2 rounded-lg text-[10px] font-semibold border ${
                  newTargets.length === 0 && !newIsIgnored
                    ? "bg-slate-700 text-white border-slate-700"
                    : "bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700"
                }`}
              >
                Off / ไม่คิดเงิน
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewTargets([]);
                  setNewIsIgnored(true);
                }}
                className={`h-7 px-2 rounded-lg text-[10px] font-semibold border ${
                  newIsIgnored
                    ? "bg-slate-600 text-white border-slate-600"
                    : "bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700"
                }`}
              >
                ข้ามถาวร (ปฏิทิน)
              </button>
              {TARGET_LABELS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => toggleNewTarget(t.key)}
                  className={`h-7 px-2 rounded-lg text-[10px] font-semibold border ${
                    newTargets.includes(t.key)
                      ? "bg-sky-600 text-white border-sky-600"
                      : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-sky-100 dark:border-slate-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full h-9 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>บันทึกกฎนี้</span>
            </button>
          </form>

          {/* Saved Custom Rules */}
          {savedRules.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                  กฎส่วนตัวที่บันทึกไว้ ({savedRules.length})
                </span>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="text-[10px] text-rose-600 hover:underline flex items-center gap-0.5"
                >
                  <RotateCcw className="w-3 h-3" /> ล้างกฎส่วนตัว
                </button>
              </div>
              {savedRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-2.5 rounded-xl bg-white dark:bg-[#121c2c] border border-sky-200/80 dark:border-sky-800/60 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900 dark:text-slate-100 block truncate">
                      {rule.displayLabel}
                    </span>
                    <span
                      className={`text-[10px] ${
                        rule.isIgnored ? "text-slate-500" : "text-sky-700 dark:text-sky-300"
                      }`}
                    >
                      {rule.isIgnored
                        ? "ข้ามถาวร (ไม่ใช่เวรในปฏิทิน)"
                        : rule.targets.length === 0
                        ? "Off / ไม่คิดเงิน"
                        : rule.targets
                            .map((t) => TARGET_LABELS.find((x) => x.key === t)?.label || t)
                            .join(" + ")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-500 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Built-in MYDUTY Default Rules */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500">
              กฎมาตรฐาน MYDUTY ในระบบ ({DEFAULT_MYDUTY_LABEL_RULES.length})
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              {DEFAULT_MYDUTY_LABEL_RULES.map((rule) => (
                <div
                  key={rule.id}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {rule.displayLabel}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {rule.targets.length === 0
                      ? "Off"
                      : rule.targets
                          .map((t) => TARGET_LABELS.find((x) => x.key === t)?.label || t)
                          .join(" + ")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-sky-100 dark:border-sky-900">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
