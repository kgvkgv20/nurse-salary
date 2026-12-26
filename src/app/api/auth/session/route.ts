import { NextResponse } from "next/server";
import { clearSessionCookie, getVerifiedSession } from "@/lib/server/session";
import {
  isLineAuthConfigured,
  isServerCloudConfigured,
} from "@/lib/server/supabaseAdmin";

export async function GET() {
  const cloudConfigured = isServerCloudConfigured();
  const lineConfigured = isLineAuthConfigured();
  const session = await getVerifiedSession();

  if (!session) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      cloudConfigured,
      lineConfigured,
    });
  }

  return NextResponse.json({
    authenticated: true,
    cloudConfigured,
    lineConfigured,
    user: {
      lineUserId: session.lineUserId,
      displayName: session.displayName,
      pictureUrl: session.pictureUrl,
      authMode: cloudConfigured ? "cloud" : "local",
      cloudConfigured,
      lineConfigured,
    },
  });
}

export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
