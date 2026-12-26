"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthMode } from "@/types";

export interface LiffUserProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  statusMessage?: string;
}

export interface LiffState {
  isReady: boolean;
  isLoggedIn: boolean;
  isInClient: boolean;
  authMode: AuthMode;
  cloudConfigured: boolean;
  lineConfigured: boolean;
  isNewCloudUser: boolean;
  profile: LiffUserProfile | null;
  error: string | null;
  isMock: boolean;
  loginWithLine: () => Promise<void>;
  logout: () => Promise<void>;
  clearNewUserFlag: () => void;
}

const DEFAULT_MOCK_PROFILE: LiffUserProfile = {
  userId: "U_MOCK_NURSE_001",
  displayName: "พยาบาลเมย์",
  statusMessage: "อยู่เวรบ่าย-ดึก",
};

interface SessionApiResponse {
  authenticated: boolean;
  cloudConfigured: boolean;
  lineConfigured: boolean;
  user: {
    lineUserId: string;
    displayName: string;
    pictureUrl?: string;
    authMode: AuthMode;
    cloudConfigured: boolean;
    lineConfigured: boolean;
  } | null;
}

export function useLiff(): LiffState {
  const [state, setState] = useState({
    isReady: false,
    isLoggedIn: false,
    isInClient: false,
    authMode: "local" as AuthMode,
    cloudConfigured: false,
    lineConfigured: false,
    isNewCloudUser: false,
    profile: DEFAULT_MOCK_PROFILE as LiffUserProfile | null,
    error: null as string | null,
    isMock: true,
  });

  useEffect(() => {
    let isMounted = true;
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

    async function exchangeIdToken(idToken: string, isInClient: boolean): Promise<boolean> {
      const res = await fetch("/api/auth/line/liff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.user && isMounted) {
        setState({
          isReady: true,
          isLoggedIn: true,
          isInClient,
          authMode: "cloud",
          cloudConfigured: true,
          lineConfigured: true,
          isNewCloudUser: Boolean(data.isNewUser),
          profile: {
            userId: data.user.lineUserId,
            displayName: data.user.displayName,
            pictureUrl: data.user.pictureUrl,
          },
          error: null,
          isMock: false,
        });
      }
      return true;
    }

    async function init() {
      let sessionData: SessionApiResponse = {
        authenticated: false,
        cloudConfigured: false,
        lineConfigured: false,
        user: null,
      };

      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        if (res.ok) {
          sessionData = (await res.json()) as SessionApiResponse;
        }
      } catch {
        // Offline or dev error -> fall back safely to local mode
      }

      // Already has verified HttpOnly cookie session
      if (sessionData.authenticated && sessionData.user) {
        if (isMounted) {
          setState({
            isReady: true,
            isLoggedIn: true,
            isInClient: false,
            authMode: sessionData.user.authMode,
            cloudConfigured: sessionData.cloudConfigured,
            lineConfigured: sessionData.lineConfigured,
            isNewCloudUser: false,
            profile: {
              userId: sessionData.user.lineUserId,
              displayName: sessionData.user.displayName,
              pictureUrl: sessionData.user.pictureUrl,
            },
            error: null,
            isMock: false,
          });
        }
        return;
      }

      // Env keys not configured -> instant Local / Demo mode
      if (!liffId || !sessionData.lineConfigured) {
        if (isMounted) {
          setState({
            isReady: true,
            isLoggedIn: false,
            isInClient: false,
            authMode: "local",
            cloudConfigured: sessionData.cloudConfigured,
            lineConfigured: sessionData.lineConfigured,
            isNewCloudUser: false,
            profile: DEFAULT_MOCK_PROFILE,
            error: null,
            isMock: true,
          });
        }
        return;
      }

      // LIFF + Cloud configured: initialize LIFF SDK
      try {
        const liffModule = (await import("@line/liff")).default;
        await liffModule.init({ liffId });
        const inClient = liffModule.isInClient();

        if (liffModule.isLoggedIn()) {
          const idToken = liffModule.getIDToken();
          if (idToken) {
            const ok = await exchangeIdToken(idToken, inClient);
            if (ok) return;
          }
          // Fallback profile display if token expired
          if (inClient) {
            liffModule.login({ redirectUri: window.location.href });
            return;
          }
        } else if (inClient) {
          // Inside LINE app -> auto trigger login seamlessly
          liffModule.login({ redirectUri: window.location.href });
          return;
        }

        // External browser and not logged in -> stay usable in local mode with login button
        if (isMounted) {
          setState({
            isReady: true,
            isLoggedIn: false,
            isInClient: inClient,
            authMode: "local",
            cloudConfigured: sessionData.cloudConfigured,
            lineConfigured: sessionData.lineConfigured,
            isNewCloudUser: false,
            profile: DEFAULT_MOCK_PROFILE,
            error: null,
            isMock: true,
          });
        }
      } catch (err: unknown) {
        console.warn("LIFF init error, falling back to local mode:", err);
        if (isMounted) {
          setState({
            isReady: true,
            isLoggedIn: false,
            isInClient: false,
            authMode: "local",
            cloudConfigured: sessionData.cloudConfigured,
            lineConfigured: sessionData.lineConfigured,
            isNewCloudUser: false,
            profile: DEFAULT_MOCK_PROFILE,
            error: err instanceof Error ? err.message : "Failed to initialize LIFF",
            isMock: true,
          });
        }
      }
    }

    init();

    return () => {
      isMounted = false;
    };
  }, []);

  const loginWithLine = useCallback(async () => {
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
    if (!liffId) {
      alert("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_LIFF_ID และคีย์ Supabase บนระบบ (ดูคู่มือใน SETUP_LINE_SUPABASE.md)");
      return;
    }
    try {
      const liffModule = (await import("@line/liff")).default;
      await liffModule.init({ liffId });
      if (!liffModule.isLoggedIn()) {
        liffModule.login({ redirectUri: window.location.href });
        return;
      }
      const idToken = liffModule.getIDToken();
      if (!idToken) {
        liffModule.login({ redirectUri: window.location.href });
        return;
      }
      const res = await fetch("/api/auth/line/liff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) {
        throw new Error("ยืนยันตัวตนกับ LINE ไม่สำเร็จ");
      }
      const data = await res.json();
      setState({
        isReady: true,
        isLoggedIn: true,
        isInClient: liffModule.isInClient(),
        authMode: "cloud",
        cloudConfigured: true,
        lineConfigured: true,
        isNewCloudUser: Boolean(data.isNewUser),
        profile: {
          userId: data.user.lineUserId,
          displayName: data.user.displayName,
          pictureUrl: data.user.pictureUrl,
        },
        error: null,
        isMock: false,
      });
    } catch (err) {
      console.error("LINE Login failed:", err);
      alert("ไม่สามารถเข้าสู่ระบบด้วย LINE ได้ กรุณาลองใหม่อีกครั้ง");
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
    } catch {
      // ignore network error
    }
    try {
      const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
      if (liffId) {
        const liffModule = (await import("@line/liff")).default;
        if (liffModule.isLoggedIn()) {
          liffModule.logout();
        }
      }
    } catch {
      // ignore
    }
    setState((prev) => ({
      ...prev,
      isLoggedIn: false,
      authMode: "local",
      isNewCloudUser: false,
      profile: DEFAULT_MOCK_PROFILE,
      isMock: true,
    }));
  }, []);

  const clearNewUserFlag = useCallback(() => {
    setState((prev) => ({ ...prev, isNewCloudUser: false }));
  }, []);

  return {
    ...state,
    loginWithLine,
    logout,
    clearNewUserFlag,
  };
}

/**
 * Safely open a URL in external browser (Safari / Chrome) when inside LINE
 */
export async function openExternalUrl(url: string): Promise<void> {
  try {
    const liffModule = (await import("@line/liff")).default;
    if (liffModule && liffModule.isInClient()) {
      liffModule.openWindow({ url, external: true });
      return;
    }
  } catch {
    // ignore
  }

  window.open(url, "_blank");
}
