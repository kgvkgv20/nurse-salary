import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/server/session";
import {
  getSupabaseAdmin,
  isLineAuthConfigured,
  isServerCloudConfigured,
} from "@/lib/server/supabaseAdmin";
import { DEFAULT_SAVING_PLAN_CONFIG, DEFAULT_SHIFT_TIMES, DEFAULT_USER_SETTINGS } from "@/lib/constants";

interface LineVerifyResponse {
  iss?: string;
  sub?: string;
  aud?: string;
  exp?: number;
  name?: string;
  picture?: string;
  error?: string;
  error_description?: string;
}

export async function POST(req: NextRequest) {
  if (!isServerCloudConfigured() || !isLineAuthConfigured()) {
    return NextResponse.json(
      { error: "LINE Login or Supabase Cloud is not configured on the server." },
      { status: 503 }
    );
  }

  let body: { idToken?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const idToken = body.idToken?.trim();
  if (!idToken) {
    return NextResponse.json({ error: "Missing LINE idToken" }, { status: 400 });
  }

  const channelId = process.env.LINE_CHANNEL_ID as string;

  // Verify LINE ID Token directly with LINE OAuth2 verify endpoint
  const verifyParams = new URLSearchParams({
    id_token: idToken,
    client_id: channelId,
  });

  const verifyRes = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: verifyParams.toString(),
    cache: "no-store",
  });

  const verifyData = (await verifyRes.json().catch(() => ({}))) as LineVerifyResponse;
  if (!verifyRes.ok || !verifyData.sub) {
    return NextResponse.json(
      {
        error: "LINE token verification failed",
        detail: verifyData.error_description || verifyData.error || "Invalid token",
      },
      { status: 401 }
    );
  }

  const lineUserId = verifyData.sub;
  const displayName = verifyData.name || "พยาบาล";
  const pictureUrl = verifyData.picture;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  // Check if user already exists in Supabase
  const { data: existing, error: fetchErr } = await supabase
    .from("user_settings")
    .select("line_user_id, display_name, picture_url")
    .eq("line_user_id", lineUserId)
    .maybeSingle();

  if (fetchErr) {
    console.error("Error checking user_settings:", fetchErr);
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  const isNewUser = !existing;

  if (isNewUser) {
    await supabase.from("user_settings").insert({
      line_user_id: lineUserId,
      display_name: displayName,
      picture_url: pictureUrl || null,
      cutoff_start_day: DEFAULT_USER_SETTINGS.cutoff_start_day,
      payout_month_offset: DEFAULT_USER_SETTINGS.payout_month_offset,
      include_base_salary: DEFAULT_USER_SETTINGS.include_base_salary,
      base_salary: DEFAULT_USER_SETTINGS.base_salary,
      enable_direct_wallet: true,
      default_rates: DEFAULT_USER_SETTINGS.default_rates,
      shift_times: DEFAULT_SHIFT_TIMES,
      selected_font: "noto",
    });

    await supabase.from("saving_plans").upsert({
      line_user_id: lineUserId,
      strategy: DEFAULT_SAVING_PLAN_CONFIG.strategy,
      income_percent: DEFAULT_SAVING_PLAN_CONFIG.income_percent,
      ot_percent: DEFAULT_SAVING_PLAN_CONFIG.ot_percent,
      fixed_monthly_saving: DEFAULT_SAVING_PLAN_CONFIG.fixed_monthly_saving,
      include_base_salary: DEFAULT_SAVING_PLAN_CONFIG.include_base_salary,
      fixed_expenses: [],
    });
  } else {
    // Keep picture_url refreshed without overwriting custom display_name if edited
    await supabase
      .from("user_settings")
      .update({
        picture_url: pictureUrl || existing.picture_url || null,
        updated_at: new Date().toISOString(),
      })
      .eq("line_user_id", lineUserId);
  }

  await setSessionCookie({
    lineUserId,
    displayName: existing?.display_name || displayName,
    pictureUrl: pictureUrl || existing?.picture_url || undefined,
  });

  return NextResponse.json({
    authenticated: true,
    isNewUser,
    user: {
      lineUserId,
      displayName: existing?.display_name || displayName,
      pictureUrl: pictureUrl || existing?.picture_url || undefined,
      authMode: "cloud",
      isNewUser,
      cloudConfigured: true,
      lineConfigured: true,
    },
  });
}
