import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { LocalMigrationSnapshot } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<LocalMigrationSnapshot>;
  const userId = session.lineUserId;

  try {
    // 1. User settings
    if (body.settings) {
      await supabase.from("user_settings").upsert({
        line_user_id: userId,
        display_name: body.settings.display_name || session.displayName,
        picture_url: session.pictureUrl || body.settings.picture_url || null,
        cutoff_start_day: Math.min(31, Math.max(1, Number(body.settings.cutoff_start_day) || 21)),
        payout_month_offset: body.settings.payout_month_offset === 0 ? 0 : 1,
        include_base_salary: Boolean(body.settings.include_base_salary),
        base_salary: Math.max(0, Number(body.settings.base_salary) || 0),
        enable_direct_wallet: body.settings.enable_direct_wallet !== false,
        default_rates: body.settings.default_rates,
        shift_times: body.settings.shift_times || null,
        selected_font: body.settings.selected_font || "noto",
        scan_label_mappings: Array.isArray(body.settings.scan_label_mappings)
          ? body.settings.scan_label_mappings
          : null,
        calendar_ics_url:
          typeof body.settings.calendar_ics_url === "string" && body.settings.calendar_ics_url.trim()
            ? body.settings.calendar_ics_url.trim().slice(0, 2048)
            : null,
        updated_at: new Date().toISOString(),
      });
    }

    // 2. Presets (remap legacy non-UUID IDs)
    if (Array.isArray(body.presets) && body.presets.length > 0) {
      const presetRows = body.presets.map((pr) => ({
        id: isValidUUID(pr.id) ? pr.id : generateUUID(),
        line_user_id: userId,
        title: (pr.title || "งานประจำ").slice(0, 120),
        default_amount: Math.max(0, Number(pr.default_amount) || 0),
        payout_channel: pr.payout_channel === "HOSPITAL" ? "HOSPITAL" : "DIRECT",
        is_active: pr.is_active !== false,
      }));
      await supabase.from("extra_presets").upsert(presetRows);
    }

    // 3. Pay periods (keep periodId map for extra_logs FK)
    const periodIdMap = new Map<string, string>();
    if (Array.isArray(body.periods) && body.periods.length > 0) {
      for (const p of body.periods) {
        const mappedId = isValidUUID(p.id) ? p.id : generateUUID();
        const { data: upserted } = await supabase
          .from("pay_periods")
          .upsert(
            {
              id: mappedId,
              line_user_id: userId,
              period_key: p.period_key,
              start_date: p.start_date,
              end_date: p.end_date,
              rates_snapshot: p.rates_snapshot,
              shift_counts: p.shift_counts,
              actual_slip_amount: p.actual_slip_amount ?? null,
              reconcile_status: p.reconcile_status || "PENDING",
              reconcile_note: p.reconcile_note || "",
              quick_turnaround_count: Number(p.quick_turnaround_count) || 0,
              double_shift_count: Number(p.double_shift_count) || 0,
            },
            { onConflict: "line_user_id,period_key" }
          )
          .select("id")
          .single();

        if (upserted?.id) {
          periodIdMap.set(p.id, upserted.id);
        }
      }
    }

    // 4. Extra logs
    if (Array.isArray(body.extraLogs) && body.extraLogs.length > 0) {
      const logRows = body.extraLogs
        .map((l) => {
          const targetPeriodId = periodIdMap.get(l.period_id);
          if (!targetPeriodId) return null;
          return {
            id: isValidUUID(l.id) ? l.id : generateUUID(),
            period_id: targetPeriodId,
            line_user_id: userId,
            work_date: l.work_date,
            log_type: l.log_type,
            title_note: (l.title_note || "งานเสริม").slice(0, 200),
            amount: Math.max(0, Number(l.amount) || 0),
            payout_channel: l.payout_channel === "HOSPITAL" ? "HOSPITAL" : "DIRECT",
            is_paid: Boolean(l.is_paid),
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (logRows.length > 0) {
        await supabase.from("extra_logs").upsert(logRows);
      }
    }

    // 5. Saving plan
    if (body.savingPlan) {
      await supabase.from("saving_plans").upsert({
        line_user_id: userId,
        strategy: body.savingPlan.strategy || "ot_boost",
        income_percent: Number(body.savingPlan.income_percent ?? 10),
        ot_percent: Number(body.savingPlan.ot_percent ?? 50),
        fixed_monthly_saving: Number(body.savingPlan.fixed_monthly_saving ?? 6000),
        include_base_salary: body.savingPlan.include_base_salary !== false,
        fixed_expenses: Array.isArray(body.savingPlan.fixed_expenses)
          ? body.savingPlan.fixed_expenses
          : [],
        updated_at: new Date().toISOString(),
      });
    }

    // 6. Goals (keep goalId map for saving_transactions FK)
    const goalIdMap = new Map<string, string>();
    if (Array.isArray(body.goals) && body.goals.length > 0) {
      const goalRows = body.goals.map((g, idx) => {
        const mappedId = isValidUUID(g.id) ? g.id : generateUUID();
        goalIdMap.set(g.id, mappedId);
        return {
          id: mappedId,
          line_user_id: userId,
          title: (g.title || "เป้าหมาย").slice(0, 120),
          target_amount: Math.max(0, Number(g.targetAmount) || 0),
          current_amount: Math.max(0, Number(g.currentAmount) || 0),
          category: g.category || "savings",
          emoji: (g.emoji || "🎯").slice(0, 8),
          target_date: g.targetDate || null,
          allocation_percent: Math.min(100, Math.max(0, Number(g.allocationPercent) || 0)),
          priority: g.priority ?? idx,
          is_active: Boolean(g.isActive),
          is_archived: Boolean(g.isArchived),
        };
      });
      await supabase.from("nurse_goals").upsert(goalRows);
    }

    // 7. Saving transactions
    if (Array.isArray(body.savingTransactions) && body.savingTransactions.length > 0) {
      const txRows = body.savingTransactions
        .map((t) => {
          const targetGoalId = goalIdMap.get(t.goal_id);
          if (!targetGoalId) return null;
          return {
            id: isValidUUID(t.id) ? t.id : generateUUID(),
            line_user_id: userId,
            goal_id: targetGoalId,
            period_key: t.period_key,
            tx_type: t.tx_type === "WITHDRAW" ? "WITHDRAW" : "DEPOSIT",
            amount: Math.max(0.01, Number(t.amount) || 0),
            note: (t.note || "").slice(0, 200),
            tx_date: t.tx_date || new Date().toISOString().split("T")[0],
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (txRows.length > 0) {
        await supabase.from("saving_transactions").upsert(txRows);
      }
    }

    // 8. Daily schedules
    if (body.schedules && typeof body.schedules === "object") {
      const schedRows = Object.entries(body.schedules)
        .filter(([, days]) => Array.isArray(days) && days.length > 0)
        .map(([periodKey, days]) => ({
          line_user_id: userId,
          period_key: periodKey,
          days_json: days,
          updated_at: new Date().toISOString(),
        }));
      if (schedRows.length > 0) {
        await supabase
          .from("daily_schedules")
          .upsert(schedRows, { onConflict: "line_user_id,period_key" });
      }
    }

    return NextResponse.json({
      ok: true,
      migratedPeriods: periodIdMap.size,
      migratedGoals: goalIdMap.size,
    });
  } catch (err) {
    console.error("POST /api/cloud/migrate error:", err);
    return NextResponse.json({ error: "Migration failed" }, { status: 500 });
  }
}
