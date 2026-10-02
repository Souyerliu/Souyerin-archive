import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(new URL("./generate-ai-summaries.mjs", import.meta.url));
const markdown = "---\ntitle: 测试文章\n---\n测试正文。\n";
const sourceHash = createHash("sha256").update(markdown).digest("hex");

async function fixture(t, files, seeds = [], failRequest = false) {
  const root = await mkdtemp(join(tmpdir(), "ai-summary-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src", "posts"), { recursive: true });
  for (const file of files) {
    // oxlint-disable-next-line no-await-in-loop -- 测试文件按顺序创建。
    await writeFile(join(root, "src", "posts", file), markdown);
  }
  const dbPath = join(root, "test.db");
  const db = new DatabaseSync(dbPath);
  db.exec(`CREATE TABLE Post (
    id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, draft BOOLEAN NOT NULL DEFAULT 0,
    categories JSONB NOT NULL, hash TEXT NOT NULL,
    createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME NOT NULL, lastModified DATETIME NOT NULL,
    summary TEXT, summaryError TEXT, summaryModel TEXT,
    summarySourceHash TEXT, summaryUpdatedAt DATETIME
  )`);
  for (const seed of seeds) {
    db.prepare(`INSERT INTO Post
      (path, title, slug, draft, categories, hash, updatedAt, lastModified,
       summary, summaryModel, summarySourceHash, summaryUpdatedAt)
      VALUES (?, '原文章', ?, 1, '["原分类"]', ?, 'old', 'old', ?, 'mock', ?, 'old')`).run(
      `@/src/posts/${seed.file}`,
      seed.slug,
      sourceHash,
      seed.summary ?? null,
      seed.summary ? sourceHash : null,
    );
  }
  db.close();
  let requests = 0;
  const server = createServer((request, response) => {
    requests += 1;
    request.resume();
    response.writeHead(failRequest ? 500 : 200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify(
        failRequest
          ? { error: { message: "模拟 API 失败" } }
          : { choices: [{ message: { content: "模拟摘要" } }] },
      ),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const run = () =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [scriptPath], {
        cwd: root,
        env: {
          ...process.env,
          AI_SUMMARY_DB_PATH: dbPath,
          AI_SUMMARY_API_BASE_URL: `http://127.0.0.1:${server.address().port}`,
          AI_SUMMARY_API_KEY: "test-key",
          AI_SUMMARY_MODEL: "mock",
        },
      });
      let output = "";
      child.stdout.on("data", (data) => {
        output += data;
      });
      child.stderr.on("data", (data) => {
        output += data;
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, output }));
    });
  const rows = () => {
    const database = new DatabaseSync(dbPath, { readOnly: true });
    try {
      return database.prepare("SELECT * FROM Post ORDER BY path").all();
    } finally {
      database.close();
    }
  };
  return { run, rows, requests: () => requests };
}

void test("扩展名从 md 改为 mdx 时保留原记录、元数据和摘要缓存", async (t) => {
  const f = await fixture(
    t,
    ["chapter.mdx"],
    [{ file: "chapter.md", slug: "chapter", summary: "原摘要" }],
  );
  const result = await f.run();
  assert.equal(result.code, 0, result.output);
  const [row] = f.rows();
  assert.equal(f.rows().length, 1);
  assert.equal(row.id, 1);
  assert.equal(row.path, "@/src/posts/chapter.mdx");
  assert.equal(row.slug, "chapter");
  assert.equal(row.summary, "原摘要");
  assert.equal(row.draft, 1);
  assert.equal(row.categories, '["原分类"]');
  assert.equal(f.requests(), 0);
});

void test("同名 md 和 mdx 均存在时分开入库，重复执行复用缓存", async (t) => {
  const f = await fixture(t, ["chapter.md", "chapter.mdx"]);
  const first = await f.run();
  assert.equal(first.code, 0, first.output);
  const rows = f.rows();
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map((row) => row.slug)).size, 2);
  assert.ok(rows.every((row) => row.summary === "模拟摘要"));
  const second = await f.run();
  assert.equal(second.code, 0, second.output);
  assert.deepEqual(f.rows(), rows);
  assert.equal(f.requests(), 2);
});

void test("已存在文章的自定义 slug 与新文章冲突时保留原 slug", async (t) => {
  const f = await fixture(t, ["chapter.md", "other.md"], [{ file: "other.md", slug: "chapter" }]);
  const result = await f.run();
  assert.equal(result.code, 0, result.output);
  const rows = f.rows();
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.path.endsWith("other.md")).slug, "chapter");
  assert.notEqual(rows.find((row) => row.path.endsWith("chapter.md")).slug, "chapter");
});

void test("slug 冲突且 API 失败时记录错误并继续处理后续文章", async (t) => {
  const f = await fixture(t, ["a b.md", "a-b.md"], [], true);
  const result = await f.run();
  assert.equal(result.code, 1, result.output);
  const rows = f.rows();
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map((row) => row.slug)).size, 2);
  assert.ok(rows.every((row) => row.summaryError === "HTTP 500: 模拟 API 失败"));
  assert.equal(f.requests(), 2);
  assert.doesNotMatch(result.output, /UNIQUE constraint failed/);
});
