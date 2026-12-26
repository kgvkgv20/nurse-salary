import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { PayPeriod } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<PayPeriod>;
  if (!body.period_key || !body.start_date || !body.end_date) {
    return NextResponse.json({ error: "Missing required period fields" }, { status: 400 });
  }

  const userId = session.lineUserId;
  const { data: existing } = await supabase
    .from("pay_periods")
    .select("*")
    .eq("line_user_id", userId)
    .eq("period_key", body.period_key)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({
      ...existing,
      actual_slip_amount:
        existing.actual_slip_amount !== null ? Number(existing.actual_slip_amount) : null,
    });
  }

  const id = body.id && isValidUUID(body.id) ? body.id : generateUUID();
  const { data, error } = await supabase
    .from("pay_periods")
    .insert({
      id,
      line_user_id: userId,
      period_key: body.period_key,
      start_date: body.start_date,
      end_date: body.end_date,
      rates_snapshot: body.rates_snapshot,
      shift_counts: body.shift_counts,
      actual_slip_amount: body.actual_slip_amount ?? null,
      reconcile_status: body.reconcile_status || "PENDING",
      reconcile_note: body.reconcile_note || "",
      quick_turnaround_count: Number(body.quick_turnaround_count) || 0,
      double_shift_count: Number(body.double_shift_count) || 0,
    })
    .select("*")
    .single();

  if (error) {
    console.error("POST /api/cloud/periods error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function PUT(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<PayPeriod> & { period_id?: string };
  const targetId = body.id || body.period_id;
  if (!targetId) {
    return NextResponse.json({ error: "Missing period id" }, { status: 400 });
  }

  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body.shift_counts !== undefined) updateData.shift_counts = body.shift_counts;
  if (body.rates_snapshot !== undefined) updateData.rates_snapshot = body.rates_snapshot;
  if (body.actual_slip_amount !== undefined) updateData.actual_slip_amount = body.actual_slip_amount;
  if (body.reconcile_status !== undefined) updateData.reconcile_status = body.reconcile_status;
  if (body.reconcile_note !== undefined) updateData.reconcile_note = body.reconcile_note;
  if (body.quick_turnaround_count !== undefined) {
    updateData.quick_turnaround_count = Number(body.quick_turnaround_count) || 0;
  }
  if (body.double_shift_count !== undefined) {
    updateData.double_shift_count = Number(body.double_shift_count) || 0;
  }

  const { data, error } = await supabase
    .from("pay_periods")
    .update(updateData)
    .eq("id", targetId)
    .eq("line_user_id", session.lineUserId)
    .select("*")
    .single();

  if (error) {
    console.error("PUT /api/cloud/periods error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}
