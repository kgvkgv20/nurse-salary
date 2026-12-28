import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_SAVING_PLAN_CONFIG,
  DEFAULT_SHIFT_TIMES,
  DEFAULT_USER_SETTINGS,
} from "@/lib/constants";
import {
  NurseGoal,
  SavingPlanConfig,
  SavingTransaction,
  UserSettings,
} from "@/types";

export function isServerCloudConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.SESSION_SECRET &&
      process.env.SESSION_SECRET.length >= 16
  );
}

export function isLineAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_LIFF_ID &&
      process.env.LINE_CHANNEL_ID &&
      isServerCloudConfigured()
  );
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }
  return cachedClient;
}

export function mapDbSettingsToApp(row: Record<string, unknown>, fallbackUserId: string): UserSettings {
  return {
    line_user_id: String(row.line_user_id || fallbackUserId),
    display_name: String(row.display_name || "พยาบาล"),
    picture_url: row.picture_url ? String(row.picture_url) : undefined,
    cutoff_start_day: Number(row.cutoff_start_day) || 21,
    payout_month_offset: row.payout_month_offset === 0 ? 0 : 1,
    include_base_salary: Boolean(row.include_base_salary),
    base_salary: Number(row.base_salary) || 0,
    enable_direct_wallet: row.enable_direct_wallet !== false,
    default_rates: (row.default_rates as UserSettings["default_rates"]) || DEFAULT_USER_SETTINGS.default_rates,
    shift_times: (row.shift_times as UserSettings["shift_times"]) || DEFAULT_SHIFT_TIMES,
    selected_font: (row.selected_font as UserSettings["selected_font"]) || "noto",
    scan_label_mappings: Array.isArray(row.scan_label_mappings)
      ? (row.scan_label_mappings as UserSettings["scan_label_mappings"])
      : undefined,
    calendar_ics_url: row.calendar_ics_url ? String(row.calendar_ics_url) : undefined,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapDbGoalToApp(row: Record<string, unknown>): NurseGoal {
  return {
    id: String(row.id),
    line_user_id: String(row.line_user_id),
    title: String(row.title || "เป้าหมายของฉัน"),
    targetAmount: Number(row.target_amount) || 0,
    currentAmount: Number(row.current_amount) || 0,
    category: (row.category as NurseGoal["category"]) || "savings",
    emoji: String(row.emoji || "🎯"),
    targetDate: row.target_date ? String(row.target_date) : undefined,
    allocationPercent: Number(row.allocation_percent) || 0,
    priority: Number(row.priority) || 0,
    isActive: Boolean(row.is_active),
    isArchived: Boolean(row.is_archived),
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapDbSavingPlanToApp(
  row: Record<string, unknown> | null,
  lineUserId: string
): SavingPlanConfig {
  if (!row) {
    return {
      ...DEFAULT_SAVING_PLAN_CONFIG,
      line_user_id: lineUserId,
    };
  }
  return {
    line_user_id: lineUserId,
    strategy: (row.strategy as SavingPlanConfig["strategy"]) || "ot_boost",
    income_percent: Number(row.income_percent ?? 10),
    ot_percent: Number(row.ot_percent ?? 50),
    fixed_monthly_saving: Number(row.fixed_monthly_saving ?? 6000),
    include_base_salary: row.include_base_salary !== false,
    fixed_expenses: Array.isArray(row.fixed_expenses)
      ? (row.fixed_expenses as SavingPlanConfig["fixed_expenses"])
      : [],
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapDbSavingTxToApp(row: Record<string, unknown>): SavingTransaction {
  return {
    id: String(row.id),
    line_user_id: String(row.line_user_id),
    goal_id: String(row.goal_id),
    period_key: String(row.period_key),
    tx_type: row.tx_type === "WITHDRAW" ? "WITHDRAW" : "DEPOSIT",
    amount: Number(row.amount) || 0,
    note: String(row.note || ""),
    tx_date: String(row.tx_date),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}
