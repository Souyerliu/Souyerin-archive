import { expect, test } from "@playwright/test";

test("@regression 随机过程题集折叠答案中的行间公式正常显示", async ({ page }) => {
  const response = await page.goto("/posts/mathematics/随机过程-思考题集/");
  expect(response?.ok()).toBeTruthy();

  const article = page.locator(".md .post-content");
  await expect(article.locator("code.language-math")).toHaveCount(0);
  await expect(article.locator(".katex-error")).toHaveCount(0);
  await expect(article).not.toContainText("$$");

  // 第三个题目的证明使用 math 围栏；前两个答案使用缩进的 $$。
  const answer = article.locator("details").filter({ hasText: "这里我们直接证明一个一般的不等式" });
  await answer.locator("summary").click();
  expect(await answer.locator(".katex-display").count()).toBeGreaterThanOrEqual(4);
  await expect(answer.locator(".katex-display").first()).toBeVisible();
  await expect(answer.locator(".katex-html").first()).toBeVisible();

  const firstAnswer = article.locator("details").first();
  await firstAnswer.locator("summary").click();
  await expect(firstAnswer.locator(".katex-display")).toBeVisible();
});

test("@regression 概率论 Cheat Sheet 数学公式正常显示", async ({ page }) => {
  const response = await page.goto("/posts/mathematics/概率论-cheat-sheet/");
  expect(response?.ok()).toBeTruthy();

  const article = page.locator(".md .post-content");
  expect(await article.locator(".katex").count()).toBeGreaterThan(1000);
  expect(await article.locator(".katex-display").count()).toBeGreaterThan(140);
  // 本文没有代码示例，公式和列表正文都不应被解析成 PlainText 代码块。
  await expect(article.locator("pre, code-block")).toHaveCount(0);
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
