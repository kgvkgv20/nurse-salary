import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin, mapDbSavingTxToApp } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { SavingTransaction } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<SavingTransaction>;
  const amount = Number(body.amount);
  if (!body.goal_id || !body.period_key || isNaN(amount) || amount <= 0) {
    return NextResponse.json({ error: "Invalid saving transaction payload" }, { status: 400 });
  }

  // Verify goal ownership & read current balance
  const { data: goal, error: goalErr } = await supabase
    .from("nurse_goals")
    .select("id, current_amount")
    .eq("id", body.goal_id)
    .eq("line_user_id", session.lineUserId)
    .maybeSingle();

  if (goalErr || !goal) {
    return NextResponse.json({ error: "Goal not found" }, { status: 404 });
  }

  const txType = body.tx_type === "WITHDRAW" ? "WITHDRAW" : "DEPOSIT";
  const id = body.id && isValidUUID(body.id) ? body.id : generateUUID();

  const { data: txData, error: txErr } = await supabase
    .from("saving_transactions")
    .insert({
      id,
      line_user_id: session.lineUserId,
      goal_id: body.goal_id,
      period_key: body.period_key,
      tx_type: txType,
      amount,
      note: (body.note || "").slice(0, 200),
      tx_date: body.tx_date || new Date().toISOString().split("T")[0],
    })
    .select("*")
    .single();

  if (txErr) {
    console.error("POST /api/cloud/saving-transactions error:", txErr);
    return NextResponse.json({ error: txErr.message }, { status: 500 });
  }

  const currentAmt = Number(goal.current_amount) || 0;
  const nextAmt = txType === "DEPOSIT" ? currentAmt + amount : Math.max(0, currentAmt - amount);

  await supabase
    .from("nurse_goals")
    .update({ current_amount: nextAmt, updated_at: new Date().toISOString() })
    .eq("id", body.goal_id)
    .eq("line_user_id", session.lineUserId);

  return NextResponse.json({
    transaction: mapDbSavingTxToApp(txData as Record<string, unknown>),
    goalCurrentAmount: nextAmt,
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing transaction id" }, { status: 400 });

  const { data: tx, error: fetchErr } = await supabase
    .from("saving_transactions")
    .select("*")
    .eq("id", id)
    .eq("line_user_id", session.lineUserId)
    .maybeSingle();

  if (fetchErr || !tx) {
    return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
  }

  const { error: delErr } = await supabase
    .from("saving_transactions")
    .delete()
    .eq("id", id)
    .eq("line_user_id", session.lineUserId);

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  // Revert goal balance cleanly
  const { data: goal } = await supabase
    .from("nurse_goals")
    .select("current_amount")
    .eq("id", tx.goal_id)
    .eq("line_user_id", session.lineUserId)
    .maybeSingle();

  if (goal) {
    const cur = Number(goal.current_amount) || 0;
    const txAmt = Number(tx.amount) || 0;
    const reverted = tx.tx_type === "DEPOSIT" ? Math.max(0, cur - txAmt) : cur + txAmt;
    await supabase
      .from("nurse_goals")
      .update({ current_amount: reverted, updated_at: new Date().toISOString() })
      .eq("id", tx.goal_id)
      .eq("line_user_id", session.lineUserId);
  }

  return NextResponse.json({ ok: true });
}
