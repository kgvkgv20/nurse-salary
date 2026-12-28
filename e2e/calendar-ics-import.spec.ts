import { test, expect } from "@playwright/test";

const SAMPLE_TEST_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//NursePay E2E//Calendar Import Test//TH",
  "BEGIN:VEVENT",
  "UID:e2e-eve@nursepay.local",
  "DTSTART;VALUE=DATE:20270102",
  "DTEND;VALUE=DATE:20270103",
  "SUMMARY:Eve 🌞",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:e2e-dn@nursepay.local",
  "DTSTART;VALUE=DATE:20270103",
  "DTEND;VALUE=DATE:20270104",
  "SUMMARY:D/N ✨",
  "END:VEVENT",
  // UTC timestamp 2027-01-03T17:00:00Z = 2027-01-04 00:00 Asia/Bangkok
  "BEGIN:VEVENT",
  "UID:e2e-night-utc@nursepay.local",
  "DTSTART:20270103T170000Z",
  "DTEND:20270104T010000Z",
  "SUMMARY:Night 🌙",
  "END:VEVENT",
  // Two distinct shift VEVENTs on the same day (2027-01-05): Day + OT-ด
  "BEGIN:VEVENT",
  "UID:e2e-multi-day@nursepay.local",
  "DTSTART;TZID=Asia/Bangkok:20270105T080000",
  "DTEND;TZID=Asia/Bangkok:20270105T160000",
  "SUMMARY:Day ☁️",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:e2e-multi-otn@nursepay.local",
  "DTSTART;TZID=Asia/Bangkok:20270105T000000",
  "DTEND;TZID=Asia/Bangkok:20270105T080000",
  "SUMMARY:OT-ด",
  "END:VEVENT",
  // Weekly recurring OT-ช (2 occurrences: Jan 6 & Jan 13)
  "BEGIN:VEVENT",
  "UID:e2e-rrule-otm@nursepay.local",
  "DTSTART;VALUE=DATE:20270106",
  "DTEND;VALUE=DATE:20270107",
  "RRULE:FREQ=WEEKLY;COUNT=2",
  "SUMMARY:OT-ช",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:e2e-off@nursepay.local",
  "DTSTART;VALUE=DATE:20270107",
  "DTEND;VALUE=DATE:20270108",
  "SUMMARY:Off",
  "END:VEVENT",
  // Personal non-shift events mixed into calendar (must be smart-filtered & collapsed)
  "BEGIN:VEVENT",
  "UID:e2e-personal-dentist@nursepay.local",
  "DTSTART;TZID=Asia/Bangkok:20270102T100000",
  "DTEND;TZID=Asia/Bangkok:20270102T110000",
  "SUMMARY:นัดทำฟัน 🦷",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:e2e-personal-mom@nursepay.local",
  "DTSTART;VALUE=DATE:20270107",
  "DTEND;VALUE=DATE:20270108",
  "SUMMARY:วันเกิดคุณแม่ 🎂",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test.describe("Calendar .ics File & Live URL Import", () => {
  test("uploads a real .ics file, smart-filters personal events, handles same-day multi-events + RRULE + UTC night shift, and persists rules", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // 1. Switch Hero Card to .ics / Calendar tab
    await page.locator('[data-testid="import-tab-ics"]').click();
    await expect(page.locator('[data-testid="ics-import-panel"]')).toBeVisible();

    // 2. Upload real .ics file buffer (client-side instant parse)
    await page.locator('[data-testid="ics-file-input"]').setInputFiles({
      name: "myduty-jan-2570.ics",
      mimeType: "text/calendar",
      buffer: Buffer.from(SAMPLE_TEST_ICS, "utf8"),
    });

    // 3. Review Sheet opens in ICS mode with smart personal filtering
    const sheet = page.locator('[data-testid="scan-review-sheet"]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("ปฏิทิน .ics");

    // Expected initial total (default rates):
    // Eve (1*300) + Night UTC (1*360) + D/N (1*800) + same-day OT-ด (1*800) + RRULE OT-ช (2*750) = 3,760
    await expect(page.locator('[data-testid="scan-review-total"]')).toContainText("3,760");

    // Personal events are collapsed by default in their own section (not mixed into shift total)
    const ignoredSection = page.locator('[data-testid="scan-ignored-personal-section"]');
    await expect(ignoredSection).toBeVisible();
    await expect(ignoredSection).toContainText("ข้ามอัตโนมัติ (2 แบบ)");

    // 4. Expand collapsed personal events section
    await page.locator('[data-testid="toggle-ignored-personal-btn"]').click();
    await expect(ignoredSection).toContainText("นัดทำฟัน");
    await expect(ignoredSection).toContainText("วันเกิดคุณแม่");

    // Promote "นัดทำฟัน" to OT บ่าย (+750 -> 4,510) and mark "วันเกิดคุณแม่" as permanent ignore
    const dentistCard = page.locator('[data-testid="scan-ignored-นัดทำฟัน"]');
    await dentistCard.locator('button:has-text("+ OT บ่าย")').click();
    await expect(page.locator('[data-testid="scan-review-total"]')).toContainText("4,510");

    const momCard = page.locator('[data-testid="scan-ignored-วันเกิดคุณแม่"]');
    await momCard.locator('button:has-text("จำว่าข้ามถาวร")').click();

    // 5. Confirm & apply
    await page.locator('[data-testid="scan-confirm-apply-btn"]').click();
    await expect(sheet).not.toBeVisible();

    // Verify tally totals & individual inputs updated accurately
    await expect(page.locator('[data-testid="tally-live-total"]')).toContainText("4,510");
    await expect(page.locator('[data-testid="tally-input-a"]')).toHaveValue("1");
    await expect(page.locator('[data-testid="tally-input-n"]')).toHaveValue("1");
    await expect(page.locator('[data-testid="tally-input-ot_m"]')).toHaveValue("2");
    await expect(page.locator('[data-testid="tally-input-ot_a"]')).toHaveValue("1");
    await expect(page.locator('[data-testid="tally-input-ot_n"]')).toHaveValue("2"); // 1 D/N + 1 same-day OT-ด

    // 6. Reload and verify counts + both custom rules (promoted + permanent ignore) persisted
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-testid="tally-live-total"]')).toContainText("4,510");
    await expect(page.locator('[data-testid="open-label-rules-btn"]')).toContainText("(2)");
  });

  test("saves calendar URL with privacy masking, persists across reload, and runs Demo .ics import", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.locator('[data-testid="import-tab-ics"]').click();

    // 1. Save a Google Calendar secret iCal link (verifying secret token is NEVER rendered on screen)
    const secretToken = "private-supersecret999888";
    const secretUrl = `https://calendar.google.com/calendar/ical/nurse%40example.com/${secretToken}/basic.ics`;
    await page.locator('[data-testid="ics-url-input"]').fill(secretUrl);
    await page.locator('[data-testid="ics-save-only-btn"]').click();

    const savedCard = page.locator('[data-testid="ics-saved-url-card"]');
    await expect(savedCard).toBeVisible();
    await expect(savedCard).toContainText("Google Calendar (.ics)");
    await expect(savedCard).not.toContainText(secretToken);
    await expect(page.locator('[data-testid="ics-sync-saved-url-btn"]')).toBeVisible();

    // 2. Reload and confirm saved URL card persists with 1-tap sync ready
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.locator('[data-testid="import-tab-ics"]').click();
    await expect(page.locator('[data-testid="ics-saved-url-card"]')).toBeVisible();
    await expect(page.locator('[data-testid="ics-saved-url-card"]')).toContainText(
      "Google Calendar (.ics)"
    );

    // 3. Test Demo .ics button end-to-end
    await page.locator('[data-testid="demo-ics-btn"]').click();
    const sheet = page.locator('[data-testid="scan-review-sheet"]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("Demo .ics");
    await expect(page.locator('[data-testid="scan-ignored-personal-section"]')).toBeVisible();
  });

  test("enforces strict SSRF protection and valid demo contract on POST /api/import-ics", async ({
    request,
  }) => {
    // 1. SSRF attacks must all be rejected with HTTP 400
    const blockedUrls = [
      "http://127.0.0.1/cal.ics",
      "https://127.0.0.1/cal.ics",
      "https://169.254.169.254/latest/meta-data/",
      "https://localhost/calendar.ics",
      "https://192.168.1.10/shifts.ics",
      "file:///etc/passwd",
      "https://user:pass@calendar.google.com/cal.ics",
    ];

    for (const badUrl of blockedUrls) {
      const res = await request.post("/api/import-ics", { data: { url: badUrl } });
      expect(res.status(), `Expected 400 for blocked URL: ${badUrl}`).toBe(400);
    }

    // 2. Demo mode contract succeeds with HTTP 200 and sourceType="ics"
    const demoRes = await request.post("/api/import-ics", {
      data: {
        demoMode: true,
        periodStartDate: "2027-01-01",
        periodEndDate: "2027-01-31",
      },
    });
    expect(demoRes.status()).toBe(200);
    const json = await demoRes.json();
    expect(json.isDemo).toBe(true);
    expect(json.sourceType).toBe("ics");
    expect(Array.isArray(json.days)).toBe(true);
    expect(json.days.length).toBeGreaterThanOrEqual(20);
  });
});
