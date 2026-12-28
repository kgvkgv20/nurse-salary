import { test, expect } from "@playwright/test";

test.describe("MYDUTY AI Schedule Scanner & Shift Tally Redesign", () => {
  test("lands on Scan & Tally by default, keeps sticky footer above BottomNav, and runs full scan -> remap -> confirm -> sync flow", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // 1. Lands directly on Scan & Tally sub-tab with Hero MYDUTY Upload Card
    await expect(page.locator("text=สแกนภาพตารางเวร MYDUTY")).toBeVisible();
    await expect(page.locator('[data-testid="schedule-upload-dropzone"]')).toBeVisible();

    // 2. Verify Sticky Save Footer is completely clear ABOVE the BottomNav (fixes clipping bug)
    const footerBox = await page.locator('[data-testid="tally-sticky-footer"]').boundingBox();
    const navBox = await page.locator("nav").boundingBox();
    expect(footerBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(navBox!.y + 1);

    // 3. Trigger Demo MYDUTY Scan (Jan 2570 real nurse sample)
    await page.locator('[data-testid="demo-scan-btn"]').click();
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toBeVisible();

    // Verify all major MYDUTY badges from Jan 2570 are detected
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toContainText("Eve");
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toContainText("Night");
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toContainText("D/N");
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toContainText("Day (P LT)");
    await expect(page.locator('[data-testid="scan-review-sheet"]')).toContainText("ภารกิจ");

    // 4. Verify live total calculation & test inline custom badge remapping
    // Default Jan 2570 total: Eve(8*300=2400) + Night(4*360=1440) + D/N(3*800=2400) + บ/Night(2*(300+800)=2200) + Day(P LT)(1*750=750) = 9,190
    const initialReviewTotal = await page.locator('[data-testid="scan-review-total"]').innerText();
    expect(initialReviewTotal).toContain("9,190");

    // Inline remap: add "OT บ่าย" (+750) to "Day (P LT)" (1 day -> +750 = 9,940)
    // Also verify legacy "วันหยุด" chip is completely removed from Review Sheet
    const dayPltCard = page.locator('[data-testid="scan-badge-day (p lt)"]');
    await expect(dayPltCard.locator('button:has-text("วันหยุด")')).toHaveCount(0);
    await dayPltCard.locator('button:has-text("OT บ่าย")').click();
    await expect(page.locator('[data-testid="scan-review-total"]')).toContainText("9,940");

    // 5. Confirm & apply (replaces tally counts, saves custom rule, syncs calendar & fatigue)
    await page.locator('[data-testid="scan-confirm-apply-btn"]').click();
    await expect(page.locator('[data-testid="scan-review-sheet"]')).not.toBeVisible();

    // Verify tally live total & individual stepper inputs updated immediately
    await expect(page.locator('[data-testid="tally-live-total"]')).toContainText("9,940");
    await expect(page.locator('[data-testid="tally-input-a"]')).toHaveValue("10"); // 8 Eve + 2 บ/Night
    await expect(page.locator('[data-testid="tally-input-n"]')).toHaveValue("4");
    await expect(page.locator('[data-testid="tally-input-ot_m"]')).toHaveValue("1");
    await expect(page.locator('[data-testid="tally-input-ot_a"]')).toHaveValue("1");
    await expect(page.locator('[data-testid="tally-input-ot_n"]')).toHaveValue("5"); // 3 D/N + 2 บ/Night
    await expect(page.locator('[data-testid="tally-input-holiday"]')).toHaveCount(0);

    // 6. Switch to Summary & Slip sub-tab and verify numbers match
    await page.locator('[data-testid="month-subtab-summary"]').click();
    await expect(page.locator("text=บ่าย (10)")).toBeVisible();
    await expect(page.locator("text=ดึก (4)")).toBeVisible();

    // 7. Reload page and verify custom label rule + counts persisted
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-testid="tally-live-total"]')).toContainText("9,940");
    await expect(page.locator('[data-testid="open-label-rules-btn"]')).toContainText("(1)");
  });

  test("verifies /api/scan-schedule GET status and POST demo scan contract", async ({
    request,
  }) => {
    const statusRes = await request.get("/api/scan-schedule");
    expect(statusRes.status()).toBe(200);
    const statusJson = await statusRes.json();
    expect(statusJson).toHaveProperty("configured");
    expect(statusJson).toHaveProperty("model", "gemini-2.5-flash");

    const scanRes = await request.post("/api/scan-schedule", {
      data: { demoMode: true, periodKey: "2027-02" },
    });
    expect(scanRes.status()).toBe(200);
    const scanJson = await scanRes.json();
    expect(scanJson.isDemo).toBe(true);
    expect(scanJson.days.filter((d: { isFaded: boolean }) => !d.isFaded).length).toBe(31);
  });
});
