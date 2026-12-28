import {
  AggregatedScanResult,
  DayScheduleItem,
  MappedShiftTarget,
  ScannedBadgeGroup,
  ScannedDayEntry,
  ShiftCounts,
  ShiftLabelMappingRule,
  ShiftRates,
  ShiftTypeTag,
} from "@/types";
import { DEFAULT_SHIFT_COUNTS, generateUUID } from "./constants";

const THAI_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

/**
 * Built-in Thai MYDUTY default mapping rules.
 * Tailored specifically for real Thai nurse MYDUTY badges (including Day, Eve, Night,
 * D/N, Day (P LT), coral .../Night, ภารกิจ, Off, and Thai shorthand ช/บ/ด/OT).
 */
export const DEFAULT_MYDUTY_LABEL_RULES: ShiftLabelMappingRule[] = [
  {
    id: "default-off",
    matchText: "off",
    displayLabel: "Off / หยุด / ลา",
    targets: [],
    calendarTag: "OFF",
  },
  {
    id: "default-day",
    matchText: "day",
    displayLabel: "Day (เวรเช้า)",
    targets: ["m"],
    calendarTag: "M",
  },
  {
    id: "default-mission",
    matchText: "ภารกิจ",
    displayLabel: "ภารกิจ (เหมือนเวรเช้า)",
    targets: ["m"],
    calendarTag: "M",
  },
  {
    id: "default-eve",
    matchText: "eve",
    displayLabel: "Eve (เวรบ่าย)",
    targets: ["a"],
    calendarTag: "A",
  },
  {
    id: "default-night",
    matchText: "night",
    displayLabel: "Night (เวรดึก)",
    targets: ["n"],
    calendarTag: "N",
  },
  {
    id: "default-dn",
    matchText: "d/n",
    displayLabel: "D/N (เช้า + OT ดึก)",
    targets: ["m", "ot_n"],
    calendarTag: "SPLIT",
  },
  {
    id: "default-day-plt",
    matchText: "day (p lt)",
    displayLabel: "Day (P LT) (OT เช้า)",
    targets: ["ot_m"],
    calendarTag: "M",
  },
  {
    id: "default-eve-night",
    matchText: "บ/night",
    displayLabel: "บ/Night (บ่าย + OT ดึก)",
    colorHint: "coral-red",
    targets: ["a", "ot_n"],
    calendarTag: "DOUBLE",
  },
  {
    id: "default-ot-m",
    matchText: "ot-ช",
    displayLabel: "OT เช้า",
    targets: ["ot_m"],
    calendarTag: "M",
  },
  {
    id: "default-ot-a",
    matchText: "ot-บ",
    displayLabel: "OT บ่าย",
    targets: ["ot_a"],
    calendarTag: "DOUBLE",
  },
  {
    id: "default-ot-n",
    matchText: "ot-ด",
    displayLabel: "OT ดึก",
    targets: ["ot_n"],
    calendarTag: "N",
  },
];

/**
 * Strip emojis, variation selectors, and normalize whitespace/case for reliable badge matching.
 */
export function normalizeLabelKey(raw: string): string {
  return (raw || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Infer a clean Off-Day Calendar tag from chosen shift targets.
 */
export function inferCalendarTag(targets: MappedShiftTarget[]): ShiftTypeTag {
  if (targets.length === 0) return "OFF";
  const hasM = targets.includes("m") || targets.includes("ot_m");
  const hasA = targets.includes("a") || targets.includes("ot_a");
  const hasN = targets.includes("n") || targets.includes("ot_n");

  if (hasM && hasN) return "SPLIT";
  if ((hasM && hasA) || (hasA && hasN)) return "DOUBLE";
  if (targets.length >= 2 && (targets.includes("ot_a") || targets.includes("ot_n"))) return "DOUBLE";
  if (hasN) return "N";
  if (hasA) return "A";
  if (hasM) return "M";
  return "M";
}

/**
 * Match a scanned MYDUTY badge label to either a user-saved custom rule or built-in heuristics.
 */
export function matchLabelRule(
  rawLabel: string,
  colorHint: string,
  savedRules: ShiftLabelMappingRule[] = []
): ShiftLabelMappingRule | null {
  const norm = normalizeLabelKey(rawLabel);
  const normColor = (colorHint || "").trim().toLowerCase();

  if (!norm) return null;

  // 1. User's saved custom rules take highest priority (exact label + color first, then exact label)
  const customExactWithColor = savedRules.find(
    (r) => normalizeLabelKey(r.matchText) === norm && r.colorHint && r.colorHint.toLowerCase() === normColor
  );
  if (customExactWithColor) return customExactWithColor;

  const customExact = savedRules.find((r) => normalizeLabelKey(r.matchText) === norm);
  if (customExact) return customExact;

  // 2. Built-in default rules exact match
  const defaultExact = DEFAULT_MYDUTY_LABEL_RULES.find(
    (r) => normalizeLabelKey(r.matchText) === norm
  );
  if (defaultExact) return defaultExact;

  // 3. Smart Thai & English MYDUTY heuristics
  // Off / Leave / Vacation
  if (
    norm === "off" ||
    norm === "o" ||
    norm === "r.v." ||
    norm === "rv" ||
    norm === "vac" ||
    norm.startsWith("หยุด") ||
    norm.startsWith("ลา") ||
    norm.includes("พักร้อน")
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-off")!;
  }

  // Morning + Night split shift (D/N, ช/ด, ช-ด, ช+ด)
  if (
    norm === "d/n" ||
    norm === "ช/ด" ||
    norm === "ช-ด" ||
    norm === "ช+ด" ||
    norm === "เช้า/ดึก" ||
    norm === "เช้าดึก"
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-dn")!;
  }

  // Clipped coral-red .../Night pill (e.g. "บ/Night", "ก/Night", "ด/Night", "a/Night", "e/n", "บ/ด")
  if (
    norm === "e/n" ||
    norm === "บ/ด" ||
    norm === "บ-ด" ||
    norm === "บ+ด" ||
    (norm.includes("/night") && !norm.startsWith("d/")) ||
    (norm.endsWith("night") && norm.includes("/") && !norm.startsWith("d/"))
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-eve-night")!;
  }

  // Day (P LT) or OT Morning
  if (
    norm.includes("p lt") ||
    norm.includes("plt") ||
    norm === "ot เช้า" ||
    norm === "ot-ช" ||
    norm === "ot m" ||
    norm === "ot day" ||
    norm === "otช"
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-day-plt")!;
  }

  // OT Afternoon / Morning+Afternoon double
  if (
    norm === "ot บ่าย" ||
    norm === "ot-บ" ||
    norm === "ot eve" ||
    norm === "ot a" ||
    norm === "otบ"
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-ot-a")!;
  }
  if (norm === "d/e" || norm === "ช/บ" || norm === "ช-บ" || norm === "ช+บ") {
    return {
      id: "heuristic-de",
      matchText: norm,
      displayLabel: `${rawLabel} (เช้า + OT บ่าย)`,
      targets: ["m", "ot_a"],
      calendarTag: "DOUBLE",
    };
  }

  // OT Night
  if (
    norm === "ot ดึก" ||
    norm === "ot-ด" ||
    norm === "ot night" ||
    norm === "ot n" ||
    norm === "otด"
  ) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-ot-n")!;
  }

  // Mission / Training -> same as Day shift per user rule
  if (norm.includes("ภารกิจ") || norm.includes("ประชุม") || norm.includes("อบรม")) {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-mission")!;
  }

  // Standard single shifts
  if (norm === "day" || norm === "d" || norm === "ช" || norm === "ช." || norm === "เช้า" || norm === "m") {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-day")!;
  }
  if (norm === "eve" || norm === "evening" || norm === "e" || norm === "บ" || norm === "บ." || norm === "บ่าย" || norm === "a") {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-eve")!;
  }
  if (norm === "night" || norm === "n" || norm === "ด" || norm === "ด." || norm === "ดึก") {
    return DEFAULT_MYDUTY_LABEL_RULES.find((r) => r.id === "default-night")!;
  }

  return null;
}

/**
 * Compute unique badge group key (incorporating color when label looks clipped with '/').
 */
export function getBadgeGroupKey(rawLabel: string, colorHint: string): string {
  const norm = normalizeLabelKey(rawLabel);
  if (norm.startsWith("/") || norm.includes("/night")) {
    return `${norm}::${(colorHint || "").toLowerCase()}`;
  }
  return norm || `unknown::${(colorHint || "").toLowerCase()}`;
}

/**
 * Filter scanned days, apply mapping rules + inline overrides, calculate ShiftCounts, Baht total,
 * Off-Day calendar items, and auto-detect fatigue risk (Quick Turnaround & Double Shifts).
 *
 * Supports both MYDUTY screenshot scans ("image") and Calendar .ics feeds ("ics"):
 * - "ics" preserves multiple distinct shift events on the same date (e.g. Day + OT Night)
 * - "ics" smart-filters unrecognized / personal events into collapsed ignoredPersonal groups
 * - "ics" in cutoff mode auto-fills blank dates inside [periodStartDate, periodEndDate] as OFF
 */
export function aggregateScannedDays(
  days: ScannedDayEntry[],
  savedRules: ShiftLabelMappingRule[],
  inlineOverrides: Record<string, MappedShiftTarget[]>,
  rates: ShiftRates,
  dateFilter: "cutoff" | "all",
  periodStartDate: string,
  periodEndDate: string,
  sourceType: "image" | "ics" = "image"
): AggregatedScanResult {
  // Deduplicate:
  // - image: 1 cell per date (prefer non-faded cell over faded overflow cell)
  // - ics: allow multiple distinct events on the same date; dedupe identical (date, normalizedLabel)
  const deduped = new Map<string, ScannedDayEntry>();
  for (const d of days) {
    if (!d.date || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
    const dedupeKey =
      sourceType === "ics"
        ? `${d.date}::${normalizeLabelKey(d.rawLabel)}`
        : d.date;
    const prev = deduped.get(dedupeKey);
    if (!prev || (prev.isFaded && !d.isFaded)) {
      deduped.set(dedupeKey, d);
    }
  }

  let filteredDays = Array.from(deduped.values()).sort(
    (a, b) => a.date.localeCompare(b.date) || a.rawLabel.localeCompare(b.rawLabel)
  );

  if (dateFilter === "cutoff" && periodStartDate && periodEndDate) {
    filteredDays = filteredDays.filter(
      (d) => d.date >= periodStartDate && d.date <= periodEndDate
    );
  } else {
    // In "all" mode, exclude faded prev/next-month overflow cells to prevent double counting
    const nonFaded = filteredDays.filter((d) => !d.isFaded);
    if (nonFaded.length > 0) {
      filteredDays = nonFaded;
    }
  }

  // Group badges and accumulate per-date shift events (ignoring skipped personal events)
  const groupMap = new Map<string, ScannedBadgeGroup>();
  const resolvedPerDate = new Map<
    string,
    { targets: MappedShiftTarget[]; labels: string[]; explicitOff: boolean }
  >();

  for (const day of filteredDays) {
    const key = getBadgeGroupKey(day.rawLabel, day.colorHint);
    let group = groupMap.get(key);
    if (!group) {
      const matched = matchLabelRule(day.rawLabel, day.colorHint, savedRules);
      const hasOverride = Object.prototype.hasOwnProperty.call(inlineOverrides, key);
      const targets = hasOverride
        ? inlineOverrides[key]
        : matched && !matched.isIgnored
        ? [...matched.targets]
        : [];

      // For .ics calendars, unrecognized or explicitly ignored events default to collapsed personal-event skip
      const isIgnoredPersonal =
        sourceType === "ics" &&
        !hasOverride &&
        (!matched || Boolean(matched.isIgnored));

      const isUnmapped = sourceType !== "ics" && !hasOverride && !matched;
      const calendarTag = hasOverride
        ? inferCalendarTag(targets)
        : matched && !matched.isIgnored
        ? matched.calendarTag
        : "OFF";

      group = {
        key,
        rawLabel: day.rawLabel,
        colorHint: day.colorHint,
        count: 0,
        dates: [],
        matchedRule: matched,
        targets,
        calendarTag,
        isUnmapped,
        isIgnoredPersonal,
      };
      groupMap.set(key, group);
    }
    group.count += 1;
    group.dates.push(day.date);

    // Accumulate date-level shift targets (skip personal/ignored events so they never overwrite a real shift!)
    if (!group.isIgnoredPersonal) {
      const existing = resolvedPerDate.get(day.date) || {
        targets: [],
        labels: [],
        explicitOff: false,
      };
      if (group.targets.length > 0) {
        existing.targets.push(...group.targets);
        existing.labels.push(day.rawLabel);
      } else {
        existing.explicitOff = true;
        if (existing.labels.length === 0) {
          existing.labels.push(day.rawLabel);
        }
      }
      resolvedPerDate.set(day.date, existing);
    }
  }

  const badgeGroups = Array.from(groupMap.values()).sort((a, b) => {
    if (Boolean(a.isIgnoredPersonal) !== Boolean(b.isIgnoredPersonal)) {
      return a.isIgnoredPersonal ? 1 : -1;
    }
    if (a.isUnmapped !== b.isUnmapped) return a.isUnmapped ? -1 : 1;
    return b.count - a.count;
  });

  // Aggregate shift counts
  const shiftCounts: ShiftCounts = { ...DEFAULT_SHIFT_COUNTS };
  for (const group of badgeGroups) {
    if (group.isIgnoredPersonal) continue;
    for (const t of group.targets) {
      shiftCounts[t] = (shiftCounts[t] || 0) + group.count;
    }
  }

  const estimatedTotal = (Object.keys(shiftCounts) as (keyof ShiftCounts)[]).reduce(
    (sum, k) => sum + (shiftCounts[k] || 0) * (rates[k] || 0),
    0
  );

  // Build ordered date list for Off-Day Calendar & Fatigue Radar
  const calendarDateSet = new Set<string>();
  for (const dateKey of resolvedPerDate.keys()) {
    calendarDateSet.add(dateKey);
  }

  // For .ics in cutoff mode, fill blank days inside [periodStartDate, periodEndDate] as OFF
  // because many calendar users only add working shifts and leave days off empty.
  if (
    sourceType === "ics" &&
    dateFilter === "cutoff" &&
    periodStartDate &&
    periodEndDate &&
    periodStartDate <= periodEndDate
  ) {
    const [sy, sm, sd] = periodStartDate.split("-").map((v) => parseInt(v, 10));
    const [ey, em, ed] = periodEndDate.split("-").map((v) => parseInt(v, 10));
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);
    const spanDays = Math.min(45, Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1);
    for (let i = 0; i < spanDays; i++) {
      const dt = new Date(startUtc + i * 24 * 60 * 60 * 1000);
      const ds = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
        dt.getUTCDate()
      ).padStart(2, "0")}`;
      calendarDateSet.add(ds);
    }
  }

  const sortedCalendarDates = Array.from(calendarDateSet).sort((a, b) => a.localeCompare(b));

  // Build DayScheduleItem[] and detect consecutive quick-turnaround (Eve -> Day/Split) + double shifts
  let quickTurnaroundCount = 0;
  let doubleShiftCount = 0;
  let offDaysCount = 0;

  const calendarDays: DayScheduleItem[] = [];
  for (let i = 0; i < sortedCalendarDates.length; i++) {
    const dateStr = sortedCalendarDates[i];
    const resolved = resolvedPerDate.get(dateStr);
    const targets = resolved?.targets || [];
    const labelText =
      resolved && resolved.labels.length > 0 ? resolved.labels.join(" + ") : "Off";
    const [y, m, d] = dateStr.split("-").map((v) => parseInt(v, 10));
    const dateObj = new Date(y, m - 1, d);
    const dow = dateObj.getDay();

    let shiftTag: ShiftTypeTag = inferCalendarTag(targets);

    // Check previous calendar day (exact +1 day apart) for Evening -> Morning quick turnaround
    if (i > 0) {
      const prevDateStr = sortedCalendarDates[i - 1];
      const prevResolved = resolvedPerDate.get(prevDateStr);
      const prevTargets = prevResolved?.targets || [];
      const prevTag = inferCalendarTag(prevTargets);
      const [py, pm, pd] = prevDateStr.split("-").map((v) => parseInt(v, 10));
      const prevDateObj = new Date(py, pm - 1, pd);
      const diffDays = Math.round((dateObj.getTime() - prevDateObj.getTime()) / (1000 * 60 * 60 * 24));

      if (
        diffDays === 1 &&
        (prevTag === "A" || prevTargets.includes("a") || prevTargets.includes("ot_a")) &&
        !prevTargets.includes("n") &&
        !prevTargets.includes("ot_n") &&
        (shiftTag === "M" || shiftTag === "SPLIT" || targets.includes("m") || targets.includes("ot_m"))
      ) {
        quickTurnaroundCount += 1;
        if (shiftTag === "M") {
          shiftTag = "QUICK";
        }
      }
    }

    if (shiftTag === "DOUBLE" || shiftTag === "SPLIT") {
      doubleShiftCount += 1;
    }
    if (shiftTag === "OFF") {
      offDaysCount += 1;
    }

    calendarDays.push({
      dateStr,
      dayNum: d,
      monthNum: m,
      yearNum: y,
      dayOfWeekThai: THAI_DAYS[dow],
      isWeekend: dow === 0 || dow === 6,
      shiftType: shiftTag,
      label: labelText,
      note:
        sourceType === "ics"
          ? `นำเข้าปฏิทิน .ics: ${labelText}`
          : `สแกน MYDUTY: ${labelText}`,
    });
  }

  return {
    filteredDays,
    badgeGroups,
    unmappedCount: badgeGroups.filter((g) => g.isUnmapped).length,
    ignoredPersonalCount: badgeGroups.filter((g) => g.isIgnoredPersonal).length,
    shiftCounts,
    estimatedTotal,
    calendarDays,
    offDaysCount,
    quickTurnaroundCount,
    doubleShiftCount,
  };
}

/**
 * Merge edited badge mappings (and optional permanent-ignore calendar rules) into the user's saved rules cleanly.
 */
export function mergeSavedLabelRules(
  existingRules: ShiftLabelMappingRule[] = [],
  groups: ScannedBadgeGroup[],
  inlineOverrides: Record<string, MappedShiftTarget[]>,
  permanentIgnores: Record<string, boolean> = {}
): ShiftLabelMappingRule[] {
  const result = [...existingRules];
  for (const g of groups) {
    const hasOverride = Object.prototype.hasOwnProperty.call(inlineOverrides, g.key);
    const hasIgnoreFlag = Boolean(permanentIgnores[g.key]);
    if (!hasOverride && !hasIgnoreFlag) continue;

    const norm = normalizeLabelKey(g.rawLabel);
    if (!norm) continue;

    const targets = hasOverride ? inlineOverrides[g.key] : [];
    const isIgnored = hasIgnoreFlag && targets.length === 0;

    const existingIdx = result.findIndex((r) => normalizeLabelKey(r.matchText) === norm);
    const updatedRule: ShiftLabelMappingRule = {
      id: existingIdx >= 0 ? result[existingIdx].id : generateUUID(),
      matchText: norm,
      displayLabel: g.rawLabel,
      colorHint: g.colorHint || undefined,
      targets: [...targets],
      calendarTag: inferCalendarTag(targets),
      isCustom: true,
      isIgnored,
    };

    if (existingIdx >= 0) {
      result[existingIdx] = updatedRule;
    } else {
      result.unshift(updatedRule);
    }
  }
  return result;
}

/**
 * Compress an uploaded image File client-side using HTML5 Canvas to keep payload fast & < 1MB.
 */
export async function compressImageToBase64(
  file: File,
  maxDimension: number = 1600,
  quality: number = 0.85
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => {
        // Fallback: return raw base64 if image decoding fails in headless environment
        const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
        resolve({ base64, mimeType: file.type || "image/jpeg", previewUrl: dataUrl });
      };
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          resolve({ base64, mimeType: file.type || "image/jpeg", previewUrl: dataUrl });
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = compressedUrl.split(",")[1] || "";
        resolve({ base64, mimeType: "image/jpeg", previewUrl: compressedUrl });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
