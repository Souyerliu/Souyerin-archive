import { expect, test } from "@playwright/test";

test("@regression 概率论 Cheat Sheet 数学公式正常显示", async ({ page }) => {
  const response = await page.goto("/posts/mathematics/概率论-cheat-sheet/");
  expect(response?.ok()).toBeTruthy();

  const article = page.locator(".md .post-content");
  expect(await article.locator(".katex").count()).toBeGreaterThan(1000);
  expect(await article.locator(".katex-display").count()).toBeGreaterThan(140);
  await expect(article.locator(".katex-error")).toHaveCount(0);
  await expect(article).not.toContainText("$$");
  await expect(article.locator(".katex-html").first()).toBeVisible();
  await expect(article.locator(".katex-display").first()).toBeVisible();
  await expect(article.locator("table .katex-html").first()).toBeVisible();
  await expect(article.getByRole("heading", { name: "特征函数", exact: true })).toBeVisible();

  // 确认 KaTeX 样式和字体加载完成，避免只有 HTML 而公式布局仍然损坏。
  await page.evaluate(() => document.fonts.ready);
  await expect(article.locator(".katex").first()).toHaveCSS("font-family", /KaTeX_Main/);
});
