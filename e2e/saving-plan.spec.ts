import { test, expect } from "@playwright/test";

test.describe("Saving Plan Hub & Cash Flow", () => {
  test("manages fixed expenses, strategies, multi-goal buckets, deposits, persistence, and deletion", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Navigate to Saving Plan tab
    await page.locator('[data-testid="nav-savings"]').click();
    await expect(page.locator("text=เงินออมสะสมทุกกระปุก")).toBeVisible();

    const freeBefore = await page.locator('[data-testid="cashflow-free"]').innerText();

    // 1. Add a fixed expense and verify free cash flow decreases
    await page.locator('[data-testid="open-expenses-btn"]').click();
    await page.locator('[data-testid="expense-label-input"]').fill("ค่าผ่อนคอนโดทดสอบ");
    await page.locator('[data-testid="expense-amount-input"]').fill("3000");
    await page.locator('[data-testid="expense-add-submit"]').click();
    await page.locator('button:has-text("เสร็จสิ้น")').click();

    const freeAfter = await page.locator('[data-testid="cashflow-free"]').innerText();
    expect(freeAfter).not.toBe(freeBefore);

    // 2. Switch strategy to fixed_amount and verify recommendation updates
    await page.locator('[data-testid="strategy-fixed_amount"]').click();
    await expect(page.locator('[data-testid="suggested-saving-amount"]')).toContainText("6,000");

    // Switch back to ot_boost
    await page.locator('[data-testid="strategy-ot_boost"]').click();

    // 3. Create a new goal with target date
    await page.locator('[data-testid="create-goal-btn"]').click();
    await page.locator('[data-testid="goal-title-input"]').fill("ทริปเกาหลีทดสอบ");
    await page.locator('[data-testid="goal-target-input"]').fill("30000");
    await page.locator('[data-testid="goal-date-input"]').fill("2027-12-31");
    await page.locator('[data-testid="goal-save-submit"]').click();

    await expect(page.getByRole("heading", { name: "ทริปเกาหลีทดสอบ" })).toBeVisible();

    // 4. Record Payday Deposit and verify total savings increases & persists across reload
    const totalBefore = await page.locator('[data-testid="savings-total-balance"]').innerText();
    await page.locator('[data-testid="payday-deposit-btn"]').click();
    await page.locator('[data-testid="payday-amount-input"]').fill("2000");
    await page.locator('[data-testid="payday-confirm-btn"]').click();

    await page.waitForTimeout(300);
    const totalAfter = await page.locator('[data-testid="savings-total-balance"]').innerText();
    expect(totalAfter).not.toBe(totalBefore);

    // Reload and verify persistence
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.locator('[data-testid="nav-savings"]').click();

    await expect(page.getByRole("heading", { name: "ทริปเกาหลีทดสอบ" })).toBeVisible();
    await expect(page.locator('[data-testid="savings-total-balance"]')).toHaveText(totalAfter);

    // 5. Delete latest saving transaction and verify total rolls back
    const txDeleteBtn = page.locator('[data-testid^="saving-tx-"] button[aria-label="ลบรายการออม"]').first();
    await txDeleteBtn.click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid="savings-total-balance"]')).not.toHaveText(totalAfter);
  });
});
