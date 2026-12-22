import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { emptyLibrary, STORAGE_KEY } from "../core/backup.mjs";

const atri = "/guides/atri/atri-pc/1/good/";
const favorite = {
  packKey: "wa2-pc-coda-kazusa@1",
  routeId: "kazusa-true",
  at: "2026-10-14T00:00:00.000Z",
};
const saved = JSON.stringify({ ...emptyLibrary(), favorites: [favorite] });
const chunk = /\/([^/]+)\.route-[^/]+\.js$/;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("one guide needs only its own pack and a saved favorite, then exports all packs", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => {
    const match = request.url().match(chunk);
    if (match) requested.push(match[1]);
  });
  await page.addInitScript(
    ({ key, saved }) => localStorage.setItem(key, saved),
    { key: STORAGE_KEY, saved },
  );
  await page.goto(atri);
  await expect(page.locator(".tree-step").first()).toBeVisible();
  expect(requested.sort()).toEqual(["atri", "kazusa-coda"]);
  await page.getByRole("button", { name: "收藏攻略", exact: true }).click();
  await page.getByRole("button", { name: "数据与设置", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出全部记录" }).click();
  const file = await pending;
  const data = JSON.parse(await readFile(await file.path(), "utf8"));
  const { packs } = JSON.parse(
    await readFile("src/catalog-index.json", "utf8"),
  );
  expect(data.packs.map((p: { id: string }) => p.id)).toEqual(
    packs.map((p: { id: string }) => p.id),
  );
  expect(data.favorites).toContainEqual(favorite);
  expect(data.favorites).toContainEqual(
    expect.objectContaining({ packKey: "atri-pc@1", routeId: "good" }),
  );
  expect(requested).toHaveLength(packs.length);
});

test("a failed game does not prevent reading another game", async ({
  page,
}) => {
  await page.route("**/assets/atri.route-*.js", (route) => route.abort());
  await page.goto(atri);
  await expect(page.locator(".notice")).toContainText("攻略数据加载失败");
  await page.getByRole("button", { name: "返回游戏库", exact: true }).click();
  await page.getByRole("button", { name: "作品目录", exact: true }).click();
  await page.getByRole("button", { name: "选择作品：白色相簿2" }).click();
  await page.getByRole("button", { name: "Coda · 最终章" }).click();
  await expect(page.locator(".target-picker button")).toHaveCount(4);
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("clearing storage supersedes a pending favorite restore in another tab", async ({
  page,
  context,
}) => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/assets/kazusa-coda.route-*.js", async (route) => {
    await blocked;
    await route.continue();
  });
  await page.goto(atri);
  await expect(page.locator(".tree-step").first()).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  const started = page.waitForRequest("**/assets/kazusa-coda.route-*.js");
  try {
    await other.evaluate(({ key, saved }) => localStorage.setItem(key, saved), {
      key: STORAGE_KEY,
      saved,
    });
    await started;
    await other.evaluate(() => localStorage.clear());
  } finally {
    release();
  }
  await other.close();
  await page.bringToFront();
  await page.getByRole("button", { name: "收藏攻略", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "已收藏 · 点击取消" }),
  ).toBeVisible();
  const data = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    STORAGE_KEY,
  );
  expect(data.favorites).toEqual([
    expect.objectContaining({ packKey: "atri-pc@1" }),
  ]);
});

test("a missing favorite pack protects local data while the current guide stays readable", async ({
  page,
}) => {
  await page.addInitScript(
    ({ key, saved }) => localStorage.setItem(key, saved),
    { key: STORAGE_KEY, saved },
  );
  await page.route("**/assets/kazusa-coda.route-*.js", (route) =>
    route.abort(),
  );
  await page.goto(atri);
  await expect(page.locator(".notice").first()).toContainText(
    "攻略数据加载失败",
  );
  await expect(page.locator(".tree-step").first()).toBeVisible();
  await page.getByRole("button", { name: "收藏攻略", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("读取问题");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
  ).toBe(saved);
});

test("a saved work cannot override a built-in revision before its guide is opened", async ({
  page,
}) => {
  const local = JSON.parse(
    await readFile("data/catalog/atri.route.json", "utf8"),
  );
  local.game.title = "私人版本";
  const raw = JSON.stringify({ ...emptyLibrary(), packs: [local] });
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: STORAGE_KEY,
    raw,
  });
  await page.goto("/");
  await expect(page.locator(".notice").first()).toContainText("原数据已保留");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
  ).toBe(raw);
});
