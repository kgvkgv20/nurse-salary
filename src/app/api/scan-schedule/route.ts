import { connection, NextRequest, NextResponse } from "next/server";
import { ScannedDayEntry, ScanScheduleResponse } from "@/types";

const GEMINI_MODEL = "gemini-2.5-flash";
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGES = 2;
const MAX_BASE64_LENGTH = 5_500_000; // ~4MB binary per image

/**
 * Realistic sample matching a real Thai nurse MYDUTY screenshot (Jan 2570 / Jan 2027)
 * so users and E2E tests can try the full upload -> review -> mapping -> sync flow
 * even before setting GEMINI_API_KEY on Vercel.
 */
function buildDemoScanResponse(): ScanScheduleResponse {
  const days: ScannedDayEntry[] = [
    // Faded prev-month overflow row (Dec 27 - 31, 2026)
    { date: "2026-12-27", rawLabel: "Eve 🌞", colorHint: "green", isFaded: true, confidence: "high" },
    { date: "2026-12-28", rawLabel: "Day ☁️", colorHint: "yellow", isFaded: true, confidence: "high" },
    { date: "2026-12-29", rawLabel: "Off", colorHint: "red", isFaded: true, confidence: "high" },
    { date: "2026-12-30", rawLabel: "Off", colorHint: "red", isFaded: true, confidence: "high" },
    { date: "2026-12-31", rawLabel: "Off", colorHint: "red", isFaded: true, confidence: "high" },
    // Jan 1 - 31, 2027 (Jan 2570)
    { date: "2027-01-01", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-02", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-03", rawLabel: "D/N ✨", colorHint: "sky-blue", isFaded: false, confidence: "high" },
    { date: "2027-01-04", rawLabel: "Night 🌙", colorHint: "teal", isFaded: false, confidence: "high" },
    { date: "2027-01-05", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-06", rawLabel: "Day ☁️", colorHint: "yellow", isFaded: false, confidence: "high" },
    { date: "2027-01-07", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-08", rawLabel: "Day ☁️", colorHint: "yellow", isFaded: false, confidence: "high" },
    { date: "2027-01-09", rawLabel: "D/N ✨", colorHint: "sky-blue", isFaded: false, confidence: "high" },
    { date: "2027-01-10", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-11", rawLabel: "Day (P LT)", colorHint: "deep-blue", isFaded: false, confidence: "high" },
    { date: "2027-01-12", rawLabel: "D/N ✨", colorHint: "sky-blue", isFaded: false, confidence: "high" },
    { date: "2027-01-13", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-14", rawLabel: "บ/Night 🌕", colorHint: "coral-red", isFaded: false, confidence: "high" },
    { date: "2027-01-15", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-16", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-17", rawLabel: "Night 🌙", colorHint: "teal", isFaded: false, confidence: "high" },
    { date: "2027-01-18", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-19", rawLabel: "ภารกิจ ✍️", colorHint: "purple", isFaded: false, confidence: "high" },
    { date: "2027-01-20", rawLabel: "Day ☁️", colorHint: "yellow", isFaded: false, confidence: "high" },
    { date: "2027-01-21", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-22", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-23", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-24", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-25", rawLabel: "Night 🌙", colorHint: "teal", isFaded: false, confidence: "high" },
    { date: "2027-01-26", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
    { date: "2027-01-27", rawLabel: "Day ☁️", colorHint: "yellow", isFaded: false, confidence: "high" },
    { date: "2027-01-28", rawLabel: "Off", colorHint: "red", isFaded: false, confidence: "high" },
    { date: "2027-01-29", rawLabel: "บ/Night 🌕", colorHint: "coral-red", isFaded: false, confidence: "high" },
    { date: "2027-01-30", rawLabel: "Night 🌙", colorHint: "teal", isFaded: false, confidence: "high" },
    { date: "2027-01-31", rawLabel: "Eve 🌞", colorHint: "green", isFaded: false, confidence: "high" },
  ];

  return {
    isDemo: true,
    sourceApp: "MYDUTY",
    detectedMonths: ["2027-01"],
    days,
    legendSummary: [
      { rawLabel: "Night 🌙", count: 4 },
      { rawLabel: "Eve 🌞", count: 8 },
      { rawLabel: "ภารกิจ ✍️", count: 1 },
      { rawLabel: "Off", count: 8 },
      { rawLabel: "D/N ✨", count: 3 },
      { rawLabel: "Day ☁️", count: 4 },
      { rawLabel: "บ/Night 🌕", count: 2 },
      { rawLabel: "Day (P LT)", count: 1 },
    ],
    warnings: [],
  };
}

const GEMINI_SYSTEM_PROMPT = `You are a precision optical reader for Thai nurse shift schedule calendars (especially the MYDUTY mobile app, as well as hospital roster tables).

Your task: Extract EVERY visible calendar day cell from the uploaded schedule screenshot(s) into structured JSON.

CRITICAL RULES:
1. Buddhist Era Conversion (พ.ศ. -> ค.ศ.):
   - Thai calendars often show Buddhist Era years such as "Jan, 2570" or "ม.ค. 2569".
   - Convert Buddhist Era year to Gregorian by subtracting 543 (e.g., 2570 -> 2027, 2569 -> 2026).
   - Every date MUST be formatted as Gregorian "YYYY-MM-DD".
2. Faded Overflow Cells:
   - Calendar grids show dimmed/faded cells from the previous or next month (e.g., Dec 27-31 faded at the top of January).
   - Mark those dimmed cells with "isFaded": true and give their accurate previous/next month date (e.g., "2026-12-27").
   - Mark all cells belonging to the active main month with "isFaded": false.
3. Exact Badge Text & Color Preservation:
   - Preserve the exact badge text as shown on each pill (Thai and/or English), e.g. "Day ☁️", "Eve 🌞", "Night 🌙", "D/N ✨", "Day (P LT)", "ภารกิจ ✍️", "Off".
   - If a pill label is visually clipped on the left/right edge (for example a coral-red pill reading ".../Night 🌕" or "ก/Night" or "บ/Night"), transcribe what is visible consistently across all pills of that same style and provide a descriptive "colorHint" (choose from: "yellow", "green", "teal", "sky-blue", "deep-blue", "coral-red", "red", "purple", "orange", "gray").
   - Use the exact same "rawLabel" string for visually identical pills on different dates.
4. Legend Cross-Check:
   - If the top legend bar shows counts (e.g., "Night 4", "Eve 8", "Off 8", "D/N 3"), include them in "legendSummary" AND verify that your extracted non-faded days match those counts.
5. Do NOT miss any day in the active month (1 through 28/29/30/31). Return strictly valid JSON matching the schema.`;

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    sourceApp: { type: "STRING" },
    detectedMonths: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    days: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING" },
          rawLabel: { type: "STRING" },
          colorHint: { type: "STRING" },
          isFaded: { type: "BOOLEAN" },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
        },
        required: ["date", "rawLabel", "colorHint", "isFaded", "confidence"],
      },
    },
    legendSummary: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          rawLabel: { type: "STRING" },
          count: { type: "INTEGER" },
        },
        required: ["rawLabel", "count"],
      },
    },
    warnings: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["sourceApp", "detectedMonths", "days", "legendSummary", "warnings"],
};

export async function GET() {
  await connection();
  return NextResponse.json({
    configured: Boolean(process.env.GEMINI_API_KEY),
    model: GEMINI_MODEL,
  });
}

export async function POST(req: NextRequest) {
  let body: {
    images?: { base64?: string; mimeType?: string }[];
    periodKey?: string;
    startDate?: string;
    endDate?: string;
    demoMode?: boolean;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "รูปแบบข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  // Explicit demo scan OR fallback when GEMINI_API_KEY is not configured yet
  if (body.demoMode || !apiKey) {
    const demo = buildDemoScanResponse();
    if (!apiKey && !body.demoMode) {
      demo.warnings.push(
        "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บน Vercel — ระบบแสดงผลตัวอย่างจากภาพ MYDUTY (Jan 2570) เพื่อให้ลองใช้งาน Flow จริงก่อน"
      );
    }
    return NextResponse.json(demo);
  }

  const images = Array.isArray(body.images) ? body.images : [];
  if (images.length === 0 || images.length > MAX_IMAGES) {
    return NextResponse.json(
      { error: `กรุณาอัปโหลดรูปภาพ 1 ถึง ${MAX_IMAGES} รูป` },
      { status: 400 }
    );
  }

  const inlineParts: { inline_data: { mime_type: string; data: string } }[] = [];
  for (const img of images) {
    const mimeType = img.mimeType || "image/jpeg";
    const base64 = (img.base64 || "").trim();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json({ error: "รองรับเฉพาะไฟล์ภาพ JPG, PNG หรือ WebP" }, { status: 400 });
    }
    if (!base64 || base64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json({ error: "ขนาดรูปภาพใหญ่เกินกำหนด (สูงสุด ~4MB ต่อรูป)" }, { status: 400 });
    }
    inlineParts.push({
      inline_data: {
        mime_type: mimeType,
        data: base64,
      },
    });
  }

  const userContext = `Context: User is currently inspecting pay period ${body.periodKey || "unknown"} (shift range ${body.startDate || "unknown"} to ${body.endDate || "unknown"}). Extract all calendar days from the ${inlineParts.length} uploaded schedule image(s).`;

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: GEMINI_SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userContext }, ...inlineParts],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: GEMINI_RESPONSE_SCHEMA,
          },
        }),
        cache: "no-store",
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => "");
      console.error("Gemini Vision API error:", geminiRes.status, errText.slice(0, 400));
      return NextResponse.json(
        { error: `AI สแกนภาพไม่สำเร็จ (HTTP ${geminiRes.status}) กรุณาลองใหม่อีกครั้ง` },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText: string =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";

    if (!rawText) {
      return NextResponse.json(
        { error: "AI ไม่สามารถอ่านตารางจากภาพนี้ได้ กรุณาลองอัปโหลดภาพที่ชัดเจนขึ้น" },
        { status: 422 }
      );
    }

    const parsed = JSON.parse(rawText) as Omit<ScanScheduleResponse, "isDemo">;

    // Deduplicate days across multiple screenshots (prefer non-faded cell over faded cell)
    const dayMap = new Map<string, ScannedDayEntry>();
    for (const d of parsed.days || []) {
      if (!d?.date || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
      const existing = dayMap.get(d.date);
      if (!existing || (existing.isFaded && !d.isFaded)) {
        dayMap.set(d.date, {
          date: d.date,
          rawLabel: String(d.rawLabel || "Off").trim(),
          colorHint: String(d.colorHint || "gray").trim().toLowerCase(),
          isFaded: Boolean(d.isFaded),
          confidence:
            d.confidence === "medium" || d.confidence === "low" ? d.confidence : "high",
        });
      }
    }

    const mergedDays = Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    const response: ScanScheduleResponse = {
      isDemo: false,
      sourceApp: parsed.sourceApp || "MYDUTY",
      detectedMonths: Array.isArray(parsed.detectedMonths) ? parsed.detectedMonths : [],
      days: mergedDays,
      legendSummary: Array.isArray(parsed.legendSummary) ? parsed.legendSummary : [],
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    };

    return NextResponse.json(response);
  } catch (err) {
    console.error("POST /api/scan-schedule unexpected error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดระหว่างวิเคราะห์รูปภาพ กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
