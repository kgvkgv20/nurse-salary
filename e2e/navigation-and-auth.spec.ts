import { test, expect } from "@playwright/test";

test.describe("5-Tab Navigation & Server Auth Guard", () => {
  test("verifies all 5 tabs, hub sub-tabs, quick-add modes, and no horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Check no horizontal overflow on mobile viewport (390px)
    const overflowDashboard = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowDashboard).toBe(false);

    // Tab 5: Schedule/Wellness Hub + sub-tabs
    await page.locator('[data-testid="nav-schedule"]').click();
    await expect(page.locator('[data-testid="hub-tab-calendar"]')).toBeVisible();
    await expect(page.locator("text=ปฏิทินตรวจนับวันหยุด")).toBeVisible();

    await page.locator('[data-testid="hub-tab-wellness"]').click();
    await expect(page.locator("text=พลังชีวิต & คุณภาพชีวิตพยาบาล")).toBeVisible();

    // Quick Add 2-mode toggle
    await page.locator('[data-testid="nav-quick-add"]').click();
    await expect(page.locator('[data-testid="quickadd-mode-work"]')).toBeVisible();
    await expect(page.locator('[data-testid="quickadd-mode-saving"]')).toBeVisible();
    await page.locator('[data-testid="quickadd-mode-saving"]').click();
    await expect(page.locator("text=ออมเงินเข้ากระปุกด่วน")).toBeVisible();
    await page.locator('button:has(svg.lucide-x)').first().click();

    // Settings LINE Cloud Card
    await page.locator('[data-testid="header-settings-btn"]').click();
    await expect(page.locator("text=บัญชี LINE & การซิงก์ Cloud")).toBeVisible();
  });

  test("enforces 401 Unauthorized on protected cloud APIs when unauthenticated", async ({
    request,
  }) => {
    // Session endpoint returns safe JSON with configured flags
    const sessionRes = await request.get("/api/auth/session");
    expect(sessionRes.status()).toBe(200);
    const sessionJson = await sessionRes.json();
    expect(sessionJson).toHaveProperty("authenticated", false);
    expect(sessionJson).toHaveProperty("cloudConfigured");
    expect(sessionJson).toHaveProperty("lineConfigured");

    // Protected cloud endpoints MUST reject unauthenticated requests with 401
    const bootstrapRes = await request.get("/api/cloud/bootstrap");
    expect(bootstrapRes.status()).toBe(401);

    const exportGetRes = await request.get("/api/export-excel?exportAll=true");
    expect(exportGetRes.status()).toBe(401);

    const settingsPutRes = await request.put("/api/cloud/settings", {
      data: { display_name: "hacker" },
    });
    expect(settingsPutRes.status()).toBe(401);
  });
});
