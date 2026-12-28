import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns/promises";
import net from "node:net";
import {
  buildSampleIcsForPeriod,
  formatCalendarDomainHint,
  parseIcsToScanResponse,
} from "@/lib/icsParser";

const MAX_ICS_BYTES = 5 * 1024 * 1024; // 5 MB max response cap
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;                          // 0.0.0.0/8
  if (a === 10) return true;                         // 10.0.0.0/8
  if (a === 127) return true;                        // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true;           // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
  if (a === 192 && b === 168) return true;           // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true;                         // Multicast / reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  if (net.isIPv4(cleaned)) return isPrivateIpv4(cleaned);
  if (net.isIPv6(cleaned)) {
    if (cleaned === "::1" || cleaned === "::") return true;
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true; // ULA fc00::/7
    if (
      cleaned.startsWith("fe8") ||
      cleaned.startsWith("fe9") ||
      cleaned.startsWith("fea") ||
      cleaned.startsWith("feb")
    ) {
      return true; // Link-local fe80::/10
    }
    // IPv4-mapped IPv6 ::ffff:a.b.c.d
    const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(cleaned);
    if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
    return false;
  }
  return true;
}

/**
 * Validate and normalize an external calendar URL against SSRF vectors.
 */
async function validateSafeCalendarUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error("กรุณากรอกลิงก์ปฏิทิน .ics ให้ถูกต้อง");
  }

  const normalized = trimmed
    .replace(/^webcals:\/\//i, "https://")
    .replace(/^webcal:\/\//i, "https://");

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("รูปแบบลิงก์ปฏิทินไม่ถูกต้อง (ต้องขึ้นต้นด้วย https:// หรือ webcal://)");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("รองรับเฉพาะลิงก์แบบ https:// หรือ webcal:// เท่านั้นเพื่อความปลอดภัย");
  }

  if (parsed.username || parsed.password) {
    throw new Error("ไม่อนุญาตให้ใส่ชื่อผู้ใช้หรือรหัสผ่านในลิงก์ปฏิทิน");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("ไม่อนุญาตให้เชื่อมต่อที่อยู่เครือข่ายภายใน");
  }

  // Reject direct IP literals that are private
  const bareHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (net.isIP(bareHost)) {
    if (isPrivateIp(bareHost)) {
      throw new Error("ไม่อนุญาตให้เชื่อมต่อ IP ภายในหรือ Private Network");
    }
    return parsed;
  }

  // Resolve DNS and confirm EVERY returned record is a public IP
  let records: { address: string }[];
  try {
    records = await dns.lookup(bareHost, { all: true });
  } catch {
    throw new Error("ไม่พบโดเมนของลิงก์ปฏิทินนี้ กรุณาตรวจสอบลิงก์อีกครั้ง");
  }

  if (!records || records.length === 0) {
    throw new Error("ไม่สามารถค้นหาที่อยู่เซิร์ฟเวอร์ของลิงก์ปฏิทินได้");
  }

  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error("ไม่อนุญาตให้เชื่อมต่อเซิร์ฟเวอร์เครือข่ายภายใน");
    }
  }

  return parsed;
}

async function fetchIcsSafely(rawUrl: string): Promise<{ text: string; finalUrl: string }> {
  let currentUrl = await validateSafeCalendarUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5",
        "User-Agent": "NursePayCheck/2.2 CalendarSync",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new Error("ลิงก์ปฏิทินมีการ Redirect ที่ไม่สมบูรณ์");
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error("ลิงก์ปฏิทิน Redirect หลายทอดเกินไป");
      }
      const nextResolved = new URL(location, currentUrl).toString();
      currentUrl = await validateSafeCalendarUrl(nextResolved);
      continue;
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        throw new Error(
          `ไม่สามารถเปิดปฏิทินได้ (HTTP ${res.status}) — กรุณาใช้ลิงก์ "Secret address in iCal format" หรือเปิดแชร์ปฏิทินแบบ Public`
        );
      }
      throw new Error(`ดึงข้อมูลปฏิทินไม่สำเร็จ (HTTP ${res.status})`);
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > MAX_ICS_BYTES) {
      throw new Error("ไฟล์ปฏิทินมีขนาดใหญ่เกิน 5 MB");
    }

    // Stream-read with hard byte cap
    const reader = res.body?.getReader();
    if (!reader) {
      const text = await res.text();
      if (Buffer.byteLength(text, "utf8") > MAX_ICS_BYTES) {
        throw new Error("ไฟล์ปฏิทินมีขนาดใหญ่เกิน 5 MB");
      }
      return { text, finalUrl: currentUrl.toString() };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_ICS_BYTES) {
          await reader.cancel();
          throw new Error("ไฟล์ปฏิทินมีขนาดใหญ่เกิน 5 MB");
        }
        chunks.push(value);
      }
    }

    const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return {
      text: combined.toString("utf8"),
      finalUrl: currentUrl.toString(),
    };
  }

  throw new Error("ไม่สามารถดึงข้อมูลปฏิทินได้");
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      url?: string;
      demoMode?: boolean;
      periodStartDate?: string;
      periodEndDate?: string;
    };

    if (body.demoMode) {
      const sampleText = buildSampleIcsForPeriod(body.periodStartDate);
      const parsed = parseIcsToScanResponse(sampleText, {
        periodStartDate: body.periodStartDate,
        periodEndDate: body.periodEndDate,
        sourceApp: "Demo ปฏิทิน .ics",
        isDemo: true,
      });
      parsed.warnings.unshift(
        "กำลังแสดงข้อมูลตัวอย่างไฟล์ปฏิทิน .ics (รวมตัวอย่างเวร 2 กะในวันเดียวกัน, เวรดึก UTC, และนัดส่วนตัวที่ถูกกรองข้ามอัตโนมัติ)"
      );
      return NextResponse.json(parsed);
    }

    if (!body.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "กรุณาวางลิงก์ปฏิทิน (.ics หรือ webcal://)" },
        { status: 400 }
      );
    }

    const { text, finalUrl } = await fetchIcsSafely(body.url);

    if (!text.includes("BEGIN:VCALENDAR")) {
      return NextResponse.json(
        {
          error:
            "ลิงก์นี้ไม่ได้ส่งกลับไฟล์ปฏิทิน .ics (อาจเป็นลิงก์หน้าเว็บปกติ) — ใน Google Calendar ให้คัดลอกช่อง 'Secret address in iCal format (.ics)'",
        },
        { status: 400 }
      );
    }

    const parsed = parseIcsToScanResponse(text, {
      periodStartDate: body.periodStartDate,
      periodEndDate: body.periodEndDate,
      sourceApp: formatCalendarDomainHint(finalUrl),
      isDemo: false,
    });

    return NextResponse.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : "ไม่สามารถนำเข้าลิงก์ปฏิทินได้";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
