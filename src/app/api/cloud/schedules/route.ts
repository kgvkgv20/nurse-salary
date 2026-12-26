import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { DayScheduleItem } from "@/types";

export async function PUT(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as { period_key?: string; days?: DayScheduleItem[] };
  if (!body.period_key || !Array.isArray(body.days)) {
    return NextResponse.json({ error: "Missing period_key or days array" }, { status: 400 });
  }

  const { error } = await supabase.from("daily_schedules").upsert(
    {
      line_user_id: session.lineUserId,
      period_key: body.period_key,
      days_json: body.days,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "line_user_id,period_key" }
  );

  if (error) {
    console.error("PUT /api/cloud/schedules error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
