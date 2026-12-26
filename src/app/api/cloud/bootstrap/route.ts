import { NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import {
  getSupabaseAdmin,
  mapDbGoalToApp,
  mapDbSavingPlanToApp,
  mapDbSavingTxToApp,
  mapDbSettingsToApp,
} from "@/lib/server/supabaseAdmin";
import { CloudBootstrapPayload, DayScheduleItem, ExtraLog, ExtraPreset, PayPeriod } from "@/types";
import { DEFAULT_USER_SETTINGS } from "@/lib/constants";

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });
  }

  const userId = session.lineUserId;

  const [
    settingsRes,
    periodsRes,
    logsRes,
    presetsRes,
    savingPlanRes,
    goalsRes,
    savingTxRes,
    schedulesRes,
  ] = await Promise.all([
    supabase.from("user_settings").select("*").eq("line_user_id", userId).maybeSingle(),
    supabase
      .from("pay_periods")
      .select("*")
      .eq("line_user_id", userId)
      .order("period_key", { ascending: true }),
    supabase
      .from("extra_logs")
      .select("*")
      .eq("line_user_id", userId)
      .order("work_date", { ascending: false }),
    supabase
      .from("extra_presets")
      .select("*")
      .eq("line_user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: true }),
    supabase.from("saving_plans").select("*").eq("line_user_id", userId).maybeSingle(),
    supabase
      .from("nurse_goals")
      .select("*")
      .eq("line_user_id", userId)
      .eq("is_archived", false)
      .order("priority", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("saving_transactions")
      .select("*")
      .eq("line_user_id", userId)
      .order("tx_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("daily_schedules").select("period_key, days_json").eq("line_user_id", userId),
  ]);

  const settings = settingsRes.data
    ? mapDbSettingsToApp(settingsRes.data as Record<string, unknown>, userId)
    : {
        ...DEFAULT_USER_SETTINGS,
        line_user_id: userId,
        display_name: session.displayName,
        picture_url: session.pictureUrl,
      };

  const schedules: Record<string, DayScheduleItem[]> = {};
  for (const row of schedulesRes.data || []) {
    if (row.period_key && Array.isArray(row.days_json)) {
      schedules[row.period_key] = row.days_json as DayScheduleItem[];
    }
  }

  const payload: CloudBootstrapPayload = {
    settings,
    periods: ((periodsRes.data || []) as PayPeriod[]).map((p) => ({
      ...p,
      actual_slip_amount:
        p.actual_slip_amount !== null && p.actual_slip_amount !== undefined
          ? Number(p.actual_slip_amount)
          : null,
    })),
    extraLogs: ((logsRes.data || []) as ExtraLog[]).map((l) => ({
      ...l,
      amount: Number(l.amount) || 0,
    })),
    presets: ((presetsRes.data || []) as ExtraPreset[]).map((pr) => ({
      ...pr,
      default_amount: Number(pr.default_amount) || 0,
    })),
    savingPlan: mapDbSavingPlanToApp(
      (savingPlanRes.data as Record<string, unknown> | null) || null,
      userId
    ),
    goals: (goalsRes.data || []).map((g) => mapDbGoalToApp(g as Record<string, unknown>)),
    savingTransactions: (savingTxRes.data || []).map((t) =>
      mapDbSavingTxToApp(t as Record<string, unknown>)
    ),
    schedules,
  };

  return NextResponse.json(payload);
}
