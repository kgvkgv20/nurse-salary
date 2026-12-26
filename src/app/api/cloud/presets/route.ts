import { NextRequest, NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/server/session";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { generateUUID, isValidUUID } from "@/lib/constants";
import { ExtraPreset } from "@/types";

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const body = (await req.json()) as Partial<ExtraPreset>;
  if (!body.title?.trim()) {
    return NextResponse.json({ error: "Missing preset title" }, { status: 400 });
  }

  const id = body.id && isValidUUID(body.id) ? body.id : generateUUID();
  const { data, error } = await supabase
    .from("extra_presets")
    .insert({
      id,
      line_user_id: session.lineUserId,
      title: body.title.trim().slice(0, 120),
      default_amount: Math.max(0, Number(body.default_amount) || 0),
      payout_channel: body.payout_channel === "HOSPITAL" ? "HOSPITAL" : "DIRECT",
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ...data, default_amount: Number(data.default_amount) || 0 });
}

export async function DELETE(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Cloud database not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing preset id" }, { status: 400 });

  const { error } = await supabase
    .from("extra_presets")
    .delete()
    .eq("id", id)
    .eq("line_user_id", session.lineUserId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
