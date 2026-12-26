import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin, mapDbGoalToApp } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { NurseGoal } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<NurseGoal>;
  const id = body.id && isValidUUID(body.id) ? body.id : generateUUID();

  const { data, error } = await supabase
    .from("nurse_goals")
    .insert({
      id,
      line_user_id: session.lineUserId,
      title: (body.title || "เป้าหมายใหม่").trim().slice(0, 120),
      target_amount: Math.max(0, Number(body.targetAmount) || 0),
      current_amount: Math.max(0, Number(body.currentAmount) || 0),
      category: body.category || "savings",
      emoji: (body.emoji || "🎯").slice(0, 8),
      target_date: body.targetDate || null,
      allocation_percent: Math.min(100, Math.max(0, Number(body.allocationPercent) || 0)),
      priority: Number(body.priority) || 0,
      is_active: Boolean(body.isActive),
      is_archived: false,
    })
    .select("*")
    .single();

  if (error) {
    console.error("POST /api/cloud/goals error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(mapDbGoalToApp(data as Record<string, unknown>));
}

export async function PUT(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<NurseGoal> & { setActiveOnly?: boolean };
  if (!body.id) return NextResponse.json({ error: "Missing goal id" }, { status: 400 });

  if (body.setActiveOnly) {
    await supabase
      .from("nurse_goals")
      .update({ is_active: false })
      .eq("line_user_id", session.lineUserId);
    const { data, error } = await supabase
      .from("nurse_goals")
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .eq("id", body.id)
      .eq("line_user_id", session.lineUserId)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(mapDbGoalToApp(data as Record<string, unknown>));
  }

  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (body.title !== undefined) updateData.title = body.title.trim().slice(0, 120);
  if (body.targetAmount !== undefined) updateData.target_amount = Math.max(0, Number(body.targetAmount) || 0);
  if (body.currentAmount !== undefined) updateData.current_amount = Math.max(0, Number(body.currentAmount) || 0);
  if (body.category !== undefined) updateData.category = body.category;
  if (body.emoji !== undefined) updateData.emoji = body.emoji.slice(0, 8);
  if (body.targetDate !== undefined) updateData.target_date = body.targetDate || null;
  if (body.allocationPercent !== undefined) {
    updateData.allocation_percent = Math.min(100, Math.max(0, Number(body.allocationPercent) || 0));
  }
  if (body.priority !== undefined) updateData.priority = Number(body.priority) || 0;
  if (body.isActive !== undefined) updateData.is_active = Boolean(body.isActive);
  if (body.isArchived !== undefined) updateData.is_archived = Boolean(body.isArchived);

  const { data, error } = await supabase
    .from("nurse_goals")
    .update(updateData)
    .eq("id", body.id)
    .eq("line_user_id", session.lineUserId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(mapDbGoalToApp(data as Record<string, unknown>));
}

export async function DELETE(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing goal id" }, { status: 400 });

  const { error } = await supabase
    .from("nurse_goals")
    .delete()
    .eq("id", id)
    .eq("line_user_id", session.lineUserId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
