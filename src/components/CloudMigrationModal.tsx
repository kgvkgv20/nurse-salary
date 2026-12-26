"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CloudUpload, Sparkles, X } from "lucide-react";
import { LocalMigrationSnapshot } from "@/types";

interface CloudMigrationModalProps {
  isOpen: boolean;
  snapshot: LocalMigrationSnapshot;
  displayName: string;
  onMigrate: () => Promise<void>;
  onStartFresh: () => void;
}

export const CloudMigrationModal: React.FC<CloudMigrationModalProps> = ({
  isOpen,
  snapshot,
  displayName,
  onMigrate,
  onStartFresh,
}) => {
  const [mounted, setMounted] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !mounted) return null;

  const handleMigrateClick = async () => {
    try {
      setIsMigrating(true);
      await onMigrate();
    } finally {
      setIsMigrating(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-white dark:bg-[#0e1726] rounded-3xl border border-sky-100 dark:border-sky-900 shadow-2xl overflow-hidden">
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ยินดีต้อนรับสู่ Cloud, {displayName}
                </h2>
                <p className="text-[11px] text-slate-500">
                  พบข้อมูลที่เคยบันทึกไว้ในเครื่องนี้
                </p>
              </div>
            </div>
            <button
              onClick={onStartFresh}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400"
              aria-label="ปิด"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 rounded-2xl bg-[#f0f6fc] dark:bg-slate-900 border border-sky-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-center text-xs">
            <div>
              <span className="text-[10px] text-slate-500 block">รอบเดือน</span>
              <strong className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {snapshot.periodsCount}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">งานเสริม / OT</span>
              <strong className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {snapshot.extraLogsCount}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">กระปุกเป้าหมาย</span>
              <strong className="text-base font-extrabold text-sky-700 dark:text-sky-300 tabular-nums">
                {snapshot.goalsCount}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">รายการออมเงิน</span>
              <strong className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {snapshot.savingTransactionsCount}
              </strong>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            คุณต้องการย้ายข้อมูลที่เคยกรอกในเครื่องนี้ขึ้นบัญชี LINE บน Cloud หรืออยากเริ่มใหม่แบบสะอาดๆ (ไม่มีข้อมูลตัวอย่างปน)?
          </p>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={isMigrating}
              onClick={handleMigrateClick}
              className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4" />
              <span>{isMigrating ? "กำลังย้ายข้อมูลขึ้น Cloud..." : "ย้ายข้อมูลจากเครื่องขึ้น Cloud"}</span>
            </button>

            <button
              type="button"
              disabled={isMigrating}
              onClick={onStartFresh}
              className="w-full h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>เริ่มใหม่สะอาดๆ (ไม่นำข้อมูลเครื่องขึ้นไป)</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
