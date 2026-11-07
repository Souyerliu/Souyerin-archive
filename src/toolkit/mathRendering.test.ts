// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { markdownToHtml, mdxToJs } from "satteri";
import { describe, expect, it } from "vitest";

import katex from "../satteri-plugins/katex";
import { normalizeIndentedDisplayMath } from "./normalizeIndentedDisplayMath";
import { normalizeRenderedMath } from "./normalizeRenderedMath";

describe("数学公式渲染", () => {
  it("列表公式保留同级条目、后续正文和行内公式，不产生纯文本代码块", async () => {
    const source =
      "- 外层\n  - 第一项\n    $$\n    x^2\n    $$\n    后续正文 $X$\n  - 第二项\n    $$\n    y^2\n    $$\n    说明 $Y$\n\n```text\n保留代码\n```";
    const { html } = await markdownToHtml(normalizeIndentedDisplayMath(source), {
      features: { math: true },
      mdastPlugins: [katex({ throwOnError: true })],
    });
    const document = new DOMParser().parseFromString(html, "text/html");
    const items = document.querySelectorAll("body > ul > li > ul > li");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("后续正文");
    expect(items[1].textContent).toContain("说明");
    expect(document.querySelectorAll("li .katex-display")).toHaveLength(2);
    expect(document.querySelectorAll("li .katex")).toHaveLength(4);
    expect(document.querySelectorAll("pre")).toHaveLength(1);
    expect(document.querySelector("pre code.language-text")?.textContent).toContain("保留代码");
  });

  it("math 代码围栏在 Markdown 中渲染为公式，普通代码保持原样", async () => {
    const source =
      "```math\n\\begin{aligned}x&=1\\\\y&=2\\end{aligned}\n```\n\n```js\nconst x = 1;\n```";
    const { html } = await markdownToHtml(source, {
      features: { math: true },
      mdastPlugins: [katex({ throwOnError: true })],
    });
    const document = new DOMParser().parseFromString(html, "text/html");
    expect(document.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(document.querySelector("code.language-math")).toBeNull();
    expect(document.querySelector("code.language-js")?.textContent).toContain("const x = 1;");
  });

  it("折叠块和 Tabs 内的 math 代码围栏使用 MDX Katex 组件", async () => {
    const source =
      '<Tabs>\n<Tab label="答案">\n<details class="mdx-collapse primary">\n<summary>点击查看答案</summary>\n<div class="mdx-collapse__content">\n\n```math\nx^2\n```\n\n</div>\n</details>\n</Tab>\n</Tabs>';
    const { code } = await mdxToJs(source, {
      features: { math: true },
      mdastPlugins: [katex()],
    });
    expect(code).toContain("Katex");
    expect(code).toContain("displayMode");
    expect(code).not.toContain("language-math");
    expect(code).not.toContain("katex-html");
  });

  it("Markdown 的行内、独立和表格公式输出真实 KaTeX 节点", async () => {
    const source = "$P(A)$\n\n$$\nx^2\n$$\n\n| 分布 | 期望 |\n| --- | --- |\n| $X$ | $np$ |";
    const { html } = await markdownToHtml(source, {
      features: { math: true, gfm: true },
      mdastPlugins: [katex()],
    });
    const document = new DOMParser().parseFromString(normalizeRenderedMath(html), "text/html");
    expect(document.querySelectorAll(".katex")).toHaveLength(4);
    expect(document.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(document.querySelectorAll("td .katex")).toHaveLength(2);
    expect(document.querySelector("p .katex")?.textContent).toContain("P(A)");
    expect(document.querySelector(".katex-error")).toBeNull();
    document.querySelectorAll(".katex").forEach((formula) => formula.remove());
    expect(document.body.textContent).not.toContain("$");
  });

  it("MDX 继续使用 Katex 组件，避免 HTML 被转义", async () => {
    const { code } = await mdxToJs("$P(A)$\n\n$$\nx^2\n$$", {
      features: { math: true },
      mdastPlugins: [katex()],
    });
    expect(code).toContain("Katex");
    expect(code).toContain("displayMode");
    expect(code).not.toContain("katex-html");
  });

  it("概率论 Cheat Sheet 全文没有丢失公式、错误节点或残留分隔符", async () => {
    const source = readFileSync(resolve("src/posts/mathematics/概率论 Cheat Sheet.mdx"), "utf8");
    const { html } = await markdownToHtml(normalizeIndentedDisplayMath(source), {
      features: { math: true, gfm: true },
      mdastPlugins: [katex({ throwOnError: true })],
    });
    const document = new DOMParser().parseFromString(normalizeRenderedMath(html), "text/html");
    expect(document.querySelectorAll(".katex").length).toBeGreaterThan(1000);
    expect(document.querySelectorAll(".katex-display").length).toBeGreaterThan(140);
    expect(document.querySelectorAll("table .katex").length).toBeGreaterThan(50);
    expect(document.querySelector(".katex-error")).toBeNull();
    expect(document.body.textContent).not.toContain("$$");
    expect(document.querySelector("pre")).toBeNull();
    expect(document.querySelectorAll("h2")[0]?.textContent).toBe("概率的性质");
    expect(document.body.textContent).toContain("Delta定理");
  }, 15_000);
});
