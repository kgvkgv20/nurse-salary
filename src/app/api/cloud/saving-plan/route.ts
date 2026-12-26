import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin, mapDbSavingPlanToApp } from "@/lib/server/supabaseAdmin";
import { SavingPlanConfig } from "@/types";

export async function PUT(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<SavingPlanConfig>;
  const strategy =
    body.strategy === "percent_total" || body.strategy === "fixed_amount"
      ? body.strategy
      : "ot_boost";

  const { data, error } = await supabase
    .from("saving_plans")
    .upsert({
      line_user_id: session.lineUserId,
      strategy,
      income_percent: Math.min(100, Math.max(0, Number(body.income_percent ?? 10))),
      ot_percent: Math.min(100, Math.max(0, Number(body.ot_percent ?? 50))),
      fixed_monthly_saving: Math.max(0, Number(body.fixed_monthly_saving ?? 6000)),
      include_base_salary: body.include_base_salary !== false,
      fixed_expenses: Array.isArray(body.fixed_expenses) ? body.fixed_expenses : [],
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error) {
    console.error("PUT /api/cloud/saving-plan error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(mapDbSavingPlanToApp(data as Record<string, unknown>, session.lineUserId));
}
