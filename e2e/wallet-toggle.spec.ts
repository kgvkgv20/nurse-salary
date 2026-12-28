import { test, expect } from "@playwright/test";

test.describe("Clean Hospital-Only UI & Pure OT Breakdown", () => {
  test("removes Wallet 2 (เวรแทนเพื่อน/คลินิกนอก) and legacy holiday shift across Dashboard, Tally, Analytics, QuickAdd, and Settings", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // 1. Shift Tally has NO legacy holiday card
    await expect(page.locator("text=บวกเพิ่มวันหยุด / เวรควง")).toHaveCount(0);

    // 2. Summary & Slip sub-tab: NO Wallet 2 card, pure Hospital Slip only
    await page.locator('[data-testid="month-subtab-summary"]').click();
    await expect(page.locator("text=ยอดรายได้สลิปโรงพยาบาลในรอบนี้")).toBeVisible();
    await expect(page.locator("text=เวรแทนเพื่อนและคลินิกนอก")).toHaveCount(0);
    await expect(page.locator("text=กระเป๋าที่ 2")).toHaveCount(0);

    // 3. Analytics tab: shows pure "OT รวมสะสม" (NOT "OT + วันหยุดรวม")
    await page.locator('[data-testid="nav-analytics"]').click();
    await expect(page.locator("text=OT รวมสะสม")).toBeVisible();
    await expect(page.locator("text=OT + วันหยุดรวม")).toHaveCount(0);

    // 4. Quick Add Sheet: only OT อยู่ต่อ & ขายเวร (no peer cover / external clinic)
    await page.locator('[data-testid="nav-quick-add"]').click();
    await expect(page.locator("text=OT อยู่ต่อ (ราย ชม.)")).toBeVisible();
    await expect(page.locator("text=รับเวรแทนเพื่อน")).toHaveCount(0);
    await expect(page.locator("text=เวรคลินิก / รพ.นอก")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.locator('button:has(svg.lucide-x)').first().click();

    // 5. Settings: no Wallet 2 toggle card and no holiday rate input
    await page.locator('[data-testid="header-settings-btn"]').click();
    await expect(page.locator('[data-testid="toggle-wallet-2"]')).toHaveCount(0);
    await expect(page.locator("text=บวกเพิ่มวันหยุด / เวรควง")).toHaveCount(0);
    await expect(page.locator("text=รายการ OT งอกประจำ (Presets)")).toBeVisible();
  });

  test("displays mini stat grid breakdown for hospital shifts (บ่าย, ดึก, OT รวม)", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.locator('[data-testid="month-subtab-summary"]').click();

    // Check that Mini Stat Grid renders the 3 columns on Hospital Slip card
    await expect(page.locator("text=บ่าย (")).toBeVisible();
    await expect(page.locator("text=ดึก (")).toBeVisible();
    await expect(page.locator("text=OT รวม (")).toBeVisible();
  });
});
