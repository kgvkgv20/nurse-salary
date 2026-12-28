import { ScanScheduleResponse, ScannedDayEntry } from "@/types";
import { normalizeLabelKey } from "./shiftScanner";

const DAY_MS = 24 * 60 * 60 * 1000;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // Thailand is permanently UTC+7 (no DST)

const BYDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

interface ParsedDateToken {
  dateStr: string;      // YYYY-MM-DD
  startTime?: string;   // HH:mm
  isAllDay: boolean;
}

interface RawVEvent {
  summary: string;
  start: ParsedDateToken;
  end?: ParsedDateToken;
  rrule?: string;
  exdates: Set<string>;
  colorHint?: string;
  status?: string;
}

export interface ParseIcsOptions {
  periodStartDate?: string;
  periodEndDate?: string;
  sourceApp?: string;
  isDemo?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseIsoDateToUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map((v) => parseInt(v, 10));
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function utcMsToDateStr(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function addDays(dateStr: string, days: number): string {
  return utcMsToDateStr(parseIsoDateToUtcMs(dateStr) + days * DAY_MS);
}

function getMonthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split("-").map((v) => parseInt(v, 10));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${y}-${pad2(m)}-01`,
    end: `${y}-${pad2(m)}-${pad2(lastDay)}`,
  };
}

function formatThaiMonthShort(ym: string): string {
  const months = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
  ];
  const [y, m] = ym.split("-").map((v) => parseInt(v, 10));
  if (!y || !m) return ym;
  return `${months[(m - 1) % 12]} ${y + 543}`;
}

/**
 * Unescape RFC 5545 text fields (\, \; \\ \n).
 */
function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n|\\N/g, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse DTSTART / DTEND / EXDATE value into Asia/Bangkok YYYY-MM-DD (+ optional HH:mm).
 */
function parseIcsDateToken(rawValue: string, paramsUpper: string): ParsedDateToken | null {
  const v = rawValue.trim();
  if (!v) return null;

  // 1. All-day date: YYYYMMDD
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateOnly || paramsUpper.includes("VALUE=DATE")) {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(v);
    if (!m) return null;
    return {
      dateStr: `${m[1]}-${m[2]}-${m[3]}`,
      isAllDay: true,
    };
  }

  // 2. Date-time: YYYYMMDDTHHMMSS(Z?)
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(v);
  if (!dtMatch) return null;

  const year = parseInt(dtMatch[1], 10);
  const month = parseInt(dtMatch[2], 10);
  const day = parseInt(dtMatch[3], 10);
  const hour = parseInt(dtMatch[4], 10);
  const minute = parseInt(dtMatch[5], 10);
  const second = parseInt(dtMatch[6], 10);
  const isUtc = Boolean(dtMatch[7]);

  if (isUtc) {
    // Convert UTC timestamp cleanly into Thailand UTC+7 so midnight shifts don't slip 1 day backward
    const utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    const bkk = new Date(utcMs + BANGKOK_OFFSET_MS);
    return {
      dateStr: `${bkk.getUTCFullYear()}-${pad2(bkk.getUTCMonth() + 1)}-${pad2(bkk.getUTCDate())}`,
      startTime: `${pad2(bkk.getUTCHours())}:${pad2(bkk.getUTCMinutes())}`,
      isAllDay: false,
    };
  }

  return {
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    startTime: `${pad2(hour)}:${pad2(minute)}`,
    isAllDay: false,
  };
}

/**
 * Infer a clean UI dot color hint from an .ics summary or optional COLOR field.
 */
function inferIcsColorHint(summary: string, explicitColor?: string): string {
  const c = (explicitColor || "").trim().toLowerCase();
  if (c && !c.startsWith("#")) return c;

  const norm = normalizeLabelKey(summary);
  if (!norm) return "slate";
  if (norm === "off" || norm.startsWith("หยุด") || norm.startsWith("ลา")) return "red";
  if (norm === "d/n" || norm === "ช/ด" || norm === "ช-ด" || norm === "ช+ด") return "sky-blue";
  if (norm.includes("/night") || norm === "e/n" || norm === "บ/ด" || norm === "บ-ด") return "coral-red";
  if (norm.includes("p lt") || norm.includes("plt") || norm.startsWith("ot")) return "deep-blue";
  if (norm.includes("ภารกิจ") || norm.includes("ประชุม") || norm.includes("อบรม")) return "purple";
  if (norm === "eve" || norm === "บ" || norm === "บ่าย") return "green";
  if (norm === "night" || norm === "ด" || norm === "ดึก") return "teal";
  if (norm === "day" || norm === "ช" || norm === "เช้า") return "yellow";
  return "slate";
}

/**
 * Expand a single VEVENT into concrete dates (handling multi-day all-day spans & basic RRULE).
 */
function expandVEventDates(
  ev: RawVEvent,
  windowStart: string,
  windowEnd: string
): string[] {
  const results: string[] = [];

  // Calculate all-day span (RFC 5545 DTEND for VALUE=DATE is exclusive)
  let allDaySpanDays = 1;
  if (ev.start.isAllDay && ev.end?.isAllDay) {
    const diff = Math.round(
      (parseIsoDateToUtcMs(ev.end.dateStr) - parseIsoDateToUtcMs(ev.start.dateStr)) / DAY_MS
    );
    if (diff > 1) {
      allDaySpanDays = Math.min(diff, 31);
    }
  }

  const pushOccurrence = (occStart: string) => {
    if (ev.exdates.has(occStart)) return;
    for (let offset = 0; offset < allDaySpanDays; offset++) {
      const d = offset === 0 ? occStart : addDays(occStart, offset);
      if (d >= windowStart && d <= windowEnd) {
        results.push(d);
      }
    }
  };

  if (!ev.rrule) {
    pushOccurrence(ev.start.dateStr);
    return results;
  }

  // Parse basic RRULE parameters
  const parts: Record<string, string> = {};
  for (const seg of ev.rrule.split(";")) {
    const [k, v] = seg.split("=");
    if (k && v) parts[k.toUpperCase().trim()] = v.trim();
  }

  const freq = parts.FREQ;
  const interval = Math.max(1, parseInt(parts.INTERVAL || "1", 10) || 1);
  const maxCount = parts.COUNT ? Math.max(1, parseInt(parts.COUNT, 10) || 1) : null;
  let untilDate: string | null = null;
  if (parts.UNTIL) {
    const parsedUntil = parseIcsDateToken(parts.UNTIL, "");
    if (parsedUntil) untilDate = parsedUntil.dateStr;
  }

  const effectiveEnd = untilDate && untilDate < windowEnd ? untilDate : windowEnd;
  if (ev.start.dateStr > effectiveEnd) return results;

  const byDays = parts.BYDAY
    ? parts.BYDAY.split(",")
        .map((code) => BYDAY_MAP[code.replace(/^[+-]?\d+/, "").toUpperCase()])
        .filter((d) => d !== undefined)
    : [];

  if (freq === "DAILY") {
    let cursor = ev.start.dateStr;
    let emitted = 0;

    // Fast-forward when COUNT is not set so decade-old daily rules execute in O(1)
    if (!maxCount && cursor < windowStart) {
      const gapDays = Math.floor(
        (parseIsoDateToUtcMs(windowStart) - parseIsoDateToUtcMs(cursor)) / DAY_MS
      );
      const jumpSteps = Math.max(0, Math.floor(gapDays / interval) - 1);
      if (jumpSteps > 0) {
        cursor = addDays(cursor, jumpSteps * interval);
      }
    }

    for (let iter = 0; iter < 400 && cursor <= effectiveEnd; iter++) {
      if (maxCount && emitted >= maxCount) break;
      pushOccurrence(cursor);
      emitted += 1;
      cursor = addDays(cursor, interval);
    }
    return results;
  }

  if (freq === "WEEKLY") {
    const startMs = parseIsoDateToUtcMs(ev.start.dateStr);
    const startDow = new Date(startMs).getUTCDay();
    const targetDows = byDays.length > 0 ? byDays : [startDow];

    // Week anchor (Sunday of start week)
    let weekAnchorMs = startMs - startDow * DAY_MS;
    let emitted = 0;

    if (!maxCount && utcMsToDateStr(weekAnchorMs + 6 * DAY_MS) < windowStart) {
      const gapWeeks = Math.floor(
        (parseIsoDateToUtcMs(windowStart) - weekAnchorMs) / (7 * DAY_MS)
      );
      const jumpWeeks = Math.max(0, Math.floor(gapWeeks / interval) - 1);
      if (jumpWeeks > 0) {
        weekAnchorMs += jumpWeeks * interval * 7 * DAY_MS;
      }
    }

    for (let weekIter = 0; weekIter < 200; weekIter++) {
      const weekStartStr = utcMsToDateStr(weekAnchorMs);
      if (weekStartStr > effectiveEnd) break;
      const sortedDows = [...targetDows].sort((a, b) => a - b);
      for (const dow of sortedDows) {
        const occStr = utcMsToDateStr(weekAnchorMs + dow * DAY_MS);
        if (occStr < ev.start.dateStr) continue;
        if (occStr > effectiveEnd) break;
        if (maxCount && emitted >= maxCount) return results;
        pushOccurrence(occStr);
        emitted += 1;
      }
      weekAnchorMs += interval * 7 * DAY_MS;
    }
    return results;
  }

  if (freq === "MONTHLY") {
    const [startY, startM, startD] = ev.start.dateStr.split("-").map((v) => parseInt(v, 10));
    let monthOffset = 0;
    let emitted = 0;

    for (let iter = 0; iter < 180; iter++) {
      const totalMonths = (startY * 12 + (startM - 1)) + monthOffset;
      const y = Math.floor(totalMonths / 12);
      const m = (totalMonths % 12) + 1;
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const d = Math.min(startD, lastDay);
      const occStr = `${y}-${pad2(m)}-${pad2(d)}`;
      if (occStr > effectiveEnd) break;
      if (maxCount && emitted >= maxCount) break;
      pushOccurrence(occStr);
      emitted += 1;
      monthOffset += interval;
    }
    return results;
  }

  // Fallback for unsupported FREQ: emit start occurrence only
  pushOccurrence(ev.start.dateStr);
  return results;
}

/**
 * Parse raw RFC 5545 .ics calendar text into NursePay's standard ScanScheduleResponse.
 * Works identically on both client-side file upload and server-side URL fetch.
 */
export function parseIcsToScanResponse(
  icsText: string,
  options: ParseIcsOptions = {}
): ScanScheduleResponse {
  const cleanText = (icsText || "").replace(/^\uFEFF/, "");
  if (!cleanText.includes("BEGIN:VCALENDAR")) {
    throw new Error("ไฟล์หรือลิงก์นี้ไม่ใช่ปฏิทินรูปแบบ .ics (ไม่พบ BEGIN:VCALENDAR)");
  }

  // RFC 5545 §3.1: unfold CRLF/LF followed by single space or tab
  const unfolded = cleanText.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  const rawEvents: RawVEvent[] = [];
  let inEvent = false;
  let inAlarm = false;
  let current: Partial<RawVEvent> & { exdates: Set<string> } = { exdates: new Set() };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      inEvent = true;
      inAlarm = false;
      current = { exdates: new Set() };
      continue;
    }
    if (upper === "END:VEVENT") {
      if (
        inEvent &&
        current.summary &&
        current.start &&
        current.status?.toUpperCase() !== "CANCELLED"
      ) {
        rawEvents.push({
          summary: current.summary,
          start: current.start,
          end: current.end,
          rrule: current.rrule,
          exdates: current.exdates,
          colorHint: current.colorHint,
          status: current.status,
        });
      }
      inEvent = false;
      inAlarm = false;
      continue;
    }
    if (!inEvent) continue;

    if (upper === "BEGIN:VALARM") {
      inAlarm = true;
      continue;
    }
    if (upper === "END:VALARM") {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const propHeader = line.slice(0, colonIdx);
    const propValue = line.slice(colonIdx + 1);
    const semiIdx = propHeader.indexOf(";");
    const propName = (semiIdx >= 0 ? propHeader.slice(0, semiIdx) : propHeader).toUpperCase();
    const propParams = (semiIdx >= 0 ? propHeader.slice(semiIdx + 1) : "").toUpperCase();

    switch (propName) {
      case "SUMMARY":
        current.summary = unescapeIcsText(propValue);
        break;
      case "DTSTART": {
        const parsed = parseIcsDateToken(propValue, propParams);
        if (parsed) current.start = parsed;
        break;
      }
      case "DTEND": {
        const parsed = parseIcsDateToken(propValue, propParams);
        if (parsed) current.end = parsed;
        break;
      }
      case "RRULE":
        current.rrule = propValue.trim();
        break;
      case "EXDATE":
        for (const tok of propValue.split(",")) {
          const parsed = parseIcsDateToken(tok, propParams);
          if (parsed) current.exdates.add(parsed.dateStr);
        }
        break;
      case "STATUS":
        current.status = propValue.trim();
        break;
      case "COLOR":
      case "X-APPLE-CALENDAR-COLOR":
        current.colorHint = propValue.trim();
        break;
      default:
        break;
    }
  }

  if (rawEvents.length === 0) {
    throw new Error("ไม่พบรายการเวร (VEVENT) ในไฟล์ปฏิทินนี้");
  }

  const warnings: string[] = [];

  // Compute target slice window from active period if provided
  let windowStart = "1900-01-01";
  let windowEnd = "2100-12-31";
  let targetMonthYm: string | null = null;

  if (
    options.periodStartDate &&
    options.periodEndDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.periodStartDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.periodEndDate)
  ) {
    targetMonthYm = options.periodEndDate.slice(0, 7);
    const targetBounds = getMonthBounds(targetMonthYm);
    windowStart =
      options.periodStartDate < targetBounds.start ? options.periodStartDate : targetBounds.start;
    windowEnd =
      options.periodEndDate > targetBounds.end ? options.periodEndDate : targetBounds.end;
  }

  // Expand occurrences inside the requested window first
  const buildEntriesInWindow = (start: string, end: string): ScannedDayEntry[] => {
    const out: ScannedDayEntry[] = [];
    for (const ev of rawEvents) {
      const dates = expandVEventDates(ev, start, end);
      for (const date of dates) {
        out.push({
          date,
          rawLabel: ev.summary,
          colorHint: inferIcsColorHint(ev.summary, ev.colorHint),
          isFaded: false,
          confidence: "high",
          startTime: ev.start.startTime,
        });
      }
    }
    return out;
  };

  let entries = buildEntriesInWindow(windowStart, windowEnd);

  // Fallback: if uploaded .ics has NO events in the currently selected period,
  // auto-pick the most recent month present in the file so user can immediately preview it.
  if (entries.length === 0) {
    const allStartDates = rawEvents
      .map((e) => e.start.dateStr)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const latestDate = allStartDates[allStartDates.length - 1];
    if (latestDate) {
      const latestYm = latestDate.slice(0, 7);
      const bounds = getMonthBounds(latestYm);
      entries = buildEntriesInWindow(bounds.start, bounds.end);
      targetMonthYm = latestYm;
      if (options.periodStartDate && options.periodEndDate) {
        warnings.push(
          `ไม่พบอีเวนต์ในช่วงรอบวิกปัจจุบัน จึงแสดงข้อมูลเดือนล่าสุดในปฏิทินแทน (${formatThaiMonthShort(latestYm)})`
        );
      }
    }
  }

  // Determine the primary full calendar month (for "ทั้งเดือนในปฏิทิน" vs "ตามรอบวิก")
  const monthCounts = new Map<string, number>();
  for (const e of entries) {
    const ym = e.date.slice(0, 7);
    monthCounts.set(ym, (monthCounts.get(ym) || 0) + 1);
  }
  const detectedMonths = Array.from(monthCounts.keys()).sort();

  // If the feed spans > 1 month, mark dates outside the primary month as isFaded
  // so "ทั้งเดือนในปฏิทิน" doesn't double-count spillover days, while "ตามรอบวิก" still includes them!
  if (detectedMonths.length > 1) {
    let primaryMonth = targetMonthYm && monthCounts.has(targetMonthYm) ? targetMonthYm : detectedMonths[0];
    let maxCount = monthCounts.get(primaryMonth) || 0;
    for (const [ym, c] of monthCounts.entries()) {
      if (c > maxCount) {
        maxCount = c;
        primaryMonth = ym;
      }
    }
    entries = entries.map((e) => ({
      ...e,
      isFaded: e.date.slice(0, 7) !== primaryMonth,
    }));
  }

  // Sort chronologically
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.rawLabel.localeCompare(b.rawLabel));

  // Build legend summary
  const legendMap = new Map<string, number>();
  for (const e of entries) {
    if (e.isFaded) continue;
    legendMap.set(e.rawLabel, (legendMap.get(e.rawLabel) || 0) + 1);
  }
  const legendSummary = Array.from(legendMap.entries())
    .map(([rawLabel, count]) => ({ rawLabel, count }))
    .sort((a, b) => b.count - a.count);

  return {
    isDemo: Boolean(options.isDemo),
    sourceApp: options.sourceApp || "Calendar (.ics)",
    sourceType: "ics",
    detectedMonths,
    days: entries,
    legendSummary,
    warnings,
  };
}

/**
 * Extract a privacy-safe display label (hostname only, never exposing secret iCal tokens).
 */
export function formatCalendarDomainHint(rawUrl: string): string {
  try {
    const normalized = rawUrl
      .trim()
      .replace(/^webcals:\/\//i, "https://")
      .replace(/^webcal:\/\//i, "https://");
    const parsed = new URL(normalized);
    if (parsed.hostname.includes("google.com")) return "Google Calendar (.ics)";
    if (parsed.hostname.includes("icloud.com")) return "Apple iCloud Calendar";
    if (parsed.hostname.includes("outlook") || parsed.hostname.includes("office365")) {
      return "Outlook Calendar (.ics)";
    }
    return parsed.hostname;
  } catch {
    return "ลิงก์ปฏิทิน (.ics)";
  }
}

/**
 * Generate a realistic RFC 5545 sample .ics schedule anchored to the requested period
 * (includes MYDUTY shifts, UTC-timezone night shift, 2 shifts on same day, and personal events).
 */
export function buildSampleIcsForPeriod(periodStartDate?: string): string {
  const baseDate =
    periodStartDate && /^\d{4}-\d{2}-\d{2}$/.test(periodStartDate)
      ? periodStartDate
      : "2027-01-01";

  const makeDateCompact = (offsetDays: number) => addDays(baseDate, offsetDays).replace(/-/g, "");
  const makeNextDateCompact = (offsetDays: number) => addDays(baseDate, offsetDays + 1).replace(/-/g, "");

  // Sample realistic 20-day slice inside the active pay period:
  // - 5 Eve, 3 Night (1 encoded in UTC Z to verify Bangkok UTC+7 conversion),
  // - 2 D/N, 1 บ/Night, 1 Day + 1 OT-ด on the SAME day (2 separate VEVENTs),
  // - 1 Day (P LT), 1 ภารกิจ, 2 Day, 4 Off
  // - Plus 2 non-shift personal events ("นัดทำฟัน 🦷" on same day as Eve, "วันเกิดคุณแม่ 🎂" on Off day)
  const allDayEvents: { offset: number; summary: string }[] = [
    { offset: 0, summary: "Off" },
    { offset: 1, summary: "Eve 🌞" },
    { offset: 2, summary: "D/N ✨" },
    { offset: 3, summary: "Night 🌙" },
    { offset: 4, summary: "Eve 🌞" },
    { offset: 5, summary: "Day ☁️" },
    { offset: 6, summary: "Off" },
    { offset: 7, summary: "Day ☁️" },
    { offset: 8, summary: "D/N ✨" },
    { offset: 9, summary: "Eve 🌞" },
    { offset: 10, summary: "Day (P LT)" },
    { offset: 11, summary: "Eve 🌞" },
    { offset: 12, summary: "บ/Night 🌕" },
    { offset: 13, summary: "Off" },
    { offset: 15, summary: "Night 🌙" },
    { offset: 16, summary: "Eve 🌞" },
    { offset: 17, summary: "ภารกิจ ✍️" },
    { offset: 18, summary: "Off" },
  ];

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NursePay Check//Sample MYDUTY ICS//TH",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:ตารางเวร MYDUTY ตัวอย่าง",
    "X-WR-TIMEZONE:Asia/Bangkok",
  ];

  allDayEvents.forEach((ev, i) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:sample-allday-${i}@nursepay.local`,
      `DTSTART;VALUE=DATE:${makeDateCompact(ev.offset)}`,
      `DTEND;VALUE=DATE:${makeNextDateCompact(ev.offset)}`,
      `SUMMARY:${ev.summary}`,
      "END:VEVENT"
    );
  });

  // Same-day 2 separate shift VEVENTs (offset 14): Day (08:00-16:00) + OT-ด (00:00-08:00)
  const multiDayCompact = makeDateCompact(14);
  lines.push(
    "BEGIN:VEVENT",
    "UID:sample-multi-1@nursepay.local",
    `DTSTART;TZID=Asia/Bangkok:${multiDayCompact}T080000`,
    `DTEND;TZID=Asia/Bangkok:${multiDayCompact}T160000`,
    "SUMMARY:Day ☁️",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:sample-multi-2@nursepay.local",
    `DTSTART;TZID=Asia/Bangkok:${multiDayCompact}T000000`,
    `DTEND;TZID=Asia/Bangkok:${multiDayCompact}T080000`,
    "SUMMARY:OT-ด",
    "END:VEVENT"
  );

  // Night shift stored in UTC (17:00Z of offset 18 = 00:00+07:00 of offset 19!)
  const utcPrevDayCompact = makeDateCompact(18);
  lines.push(
    "BEGIN:VEVENT",
    "UID:sample-utc-night@nursepay.local",
    `DTSTART:${utcPrevDayCompact}T170000Z`,
    `DTEND:${makeDateCompact(19)}T010000Z`,
    "SUMMARY:Night 🌙",
    "END:VEVENT"
  );

  // Personal non-shift events mixed into calendar (should be smart-filtered & collapsed!)
  lines.push(
    "BEGIN:VEVENT",
    "UID:sample-personal-dentist@nursepay.local",
    `DTSTART;TZID=Asia/Bangkok:${makeDateCompact(4)}T100000`,
    `DTEND;TZID=Asia/Bangkok:${makeDateCompact(4)}T113000`,
    "SUMMARY:นัดทำฟัน 🦷",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:sample-personal-bday@nursepay.local",
    `DTSTART;VALUE=DATE:${makeDateCompact(6)}`,
    `DTEND;VALUE=DATE:${makeNextDateCompact(6)}`,
    "SUMMARY:วันเกิดคุณแม่ 🎂",
    "END:VEVENT"
  );

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
