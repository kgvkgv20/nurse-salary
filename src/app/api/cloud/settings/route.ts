import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin, mapDbSettingsToApp } from "@/lib/server/supabaseAdmin";
import { UserSettings } from "@/types";

export async function PUT(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<UserSettings>;
  const userId = session.lineUserId;

  const { data, error } = await supabase
    .from("user_settings")
    .upsert({
      line_user_id: userId,
      display_name: (body.display_name || session.displayName).slice(0, 120),
      picture_url: body.picture_url || session.pictureUrl || null,
      cutoff_start_day: Math.min(31, Math.max(1, Number(body.cutoff_start_day) || 21)),
      payout_month_offset: body.payout_month_offset === 0 ? 0 : 1,
      include_base_salary: Boolean(body.include_base_salary),
      base_salary: Math.max(0, Number(body.base_salary) || 0),
      enable_direct_wallet: body.enable_direct_wallet !== false,
      default_rates: body.default_rates,
      shift_times: body.shift_times || null,
      selected_font: body.selected_font || "noto",
      scan_label_mappings: Array.isArray(body.scan_label_mappings) ? body.scan_label_mappings : null,
      calendar_ics_url:
        typeof body.calendar_ics_url === "string" && body.calendar_ics_url.trim()
          ? body.calendar_ics_url.trim().slice(0, 2048)
          : null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error) {
    console.error("PUT /api/cloud/settings error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(mapDbSettingsToApp(data as Record<string, unknown>, userId));
}
