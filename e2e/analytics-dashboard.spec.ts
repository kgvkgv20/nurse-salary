import { test, expect } from "@playwright/test";

test.describe("Multi-Year Analytics Dashboard", () => {
  test("switches years, shows shift mix & hourly rate, inspects bars, and jumps to selected period", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Navigate to Analytics tab
    await page.locator('[data-testid="nav-analytics"]').click();

    await expect(page.locator("text=Dashboard สถิติรายได้")).toBeVisible();
    await expect(page.locator('[data-testid="analytics-total-income"]')).toBeVisible();
    await expect(page.locator('[data-testid="analytics-hourly-rate"]')).toBeVisible();
    await expect(page.locator("text=สัดส่วนเวรและค่าแรงจริง (Shift Mix)")).toBeVisible();

    // Switch to "ทั้งหมด" (all years stacked view)
    await page.locator('[data-testid="year-pill-all"]').click();
    await expect(page.locator("text=เปรียบเทียบรายได้รายปี")).toBeVisible();
    await expect(page.locator("text=รายได้รวมสะสมทั้งหมดทุกปี")).toBeVisible();

    // Drill down into first year bar available
    const yearPills = page.locator('[data-testid^="year-pill-20"]');
    const yearCount = await yearPills.count();
    expect(yearCount).toBeGreaterThanOrEqual(2);

    // Click latest year pill
    await yearPills.first().click();
    await expect(page.locator("text=เปรียบเทียบรายได้รายเดือน")).toBeVisible();

    // Tap first bar and verify inspector updates + jump button navigates to dashboard
    const bars = page.locator('[data-testid^="analytics-bar-"]');
    const barCount = await bars.count();
    expect(barCount).toBeGreaterThan(0);

    await bars.first().click();
    await expect(page.locator('[data-testid="analytics-inspector"]')).toBeVisible();

    await page.locator('[data-testid="analytics-jump-btn"]').click();
    await expect(page.locator("text=ยอดรอเข้าสลิปเงินเดือน")).toBeVisible();
  });
});
