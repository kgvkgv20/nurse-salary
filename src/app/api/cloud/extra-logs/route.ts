import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { ExtraLog } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<ExtraLog>;
  if (!body.period_id || !body.work_date || !body.log_type) {
    return NextResponse.json({ error: "Missing required log fields" }, { status: 400 });
  }

  // Ensure the referenced period belongs to the authenticated user
  const { data: period } = await supabase
    .from("pay_periods")
    .select("id")
    .eq("id", body.period_id)
    .eq("line_user_id", session.lineUserId)
    .maybeSingle();

  if (!period) {
    return NextResponse.json({ error: "Period not found" }, { status: 404 });
  }

  const id = body.id && isValidUUID(body.id) ? body.id : generateUUID();
  const { data, error } = await supabase
    .from("extra_logs")
    .insert({
      id,
      period_id: body.period_id,
      line_user_id: session.lineUserId,
      work_date: body.work_date,
      log_type: body.log_type,
      title_note: (body.title_note || "งานเสริม").slice(0, 200),
      amount: Math.max(0, Number(body.amount) || 0),
      payout_channel: body.payout_channel === "HOSPITAL" ? "HOSPITAL" : "DIRECT",
      is_paid: Boolean(body.is_paid),
    })
    .select("*")
    .single();

  if (error) {
    console.error("POST /api/cloud/extra-logs error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ...data, amount: Number(data.amount) || 0 });
}

export async function PATCH(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as { id?: string; is_paid?: boolean };
  if (!body.id) return NextResponse.json({ error: "Missing log id" }, { status: 400 });

  const { data, error } = await supabase
    .from("extra_logs")
    .update({ is_paid: Boolean(body.is_paid) })
    .eq("id", body.id)
    .eq("line_user_id", session.lineUserId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing log id" }, { status: 400 });

  const { error } = await supabase
    .from("extra_logs")
    .delete()
    .eq("id", id)
    .eq("line_user_id", session.lineUserId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
