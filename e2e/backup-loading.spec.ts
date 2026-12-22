import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { emptyLibrary, STORAGE_KEY } from "../core/backup.mjs";

const favorite = {
  packKey: "wa2-pc-coda-kazusa@1",
  routeId: "kazusa-true",
  at: "2026-10-14T00:00:00.000Z",
};
const raw = JSON.stringify({ ...emptyLibrary(), favorites: [favorite] });
const routeChunk = "**/assets/atri.route-*.js";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: STORAGE_KEY,
    raw,
  });
});

test("export waits for the saved library before offering a full backup", async ({
  page,
}) => {
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(routeChunk, async (route) => {
    await delay;
    await route.continue();
  });
  const button = page.getByRole("button", { name: "导出全部记录" });
  try {
    await page.goto("/?view=settings", { waitUntil: "domcontentloaded" });
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();
  } finally {
    release();
  }
  await expect(button).toBeEnabled();
  const pending = page.waitForEvent("download");
  await button.click();
  const file = await pending;
  const backup = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(backup.favorites).toEqual([favorite]);
  expect(backup.packs).toContainEqual(
    expect.objectContaining({ id: "wa2-pc-coda-kazusa" }),
  );
});

test("a failed route download keeps local records recoverable and reports import failure", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(routeChunk, (route) => route.abort());
  await page.goto("/?view=settings");
  await expect(page.locator(".notice")).toContainText("攻略数据加载失败");
  await page.getByLabel("导入数据文件").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(emptyLibrary())),
  });
  await expect(page.locator(".toast")).toContainText("攻略数据加载失败");
  expect(errors).toEqual([]);
  await expect(
    page.getByRole("button", { name: "导出全部记录" }),
  ).toBeDisabled();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载原始数据" }).click();
  const file = await pending;
  expect(JSON.parse(await readFile((await file.path())!, "utf8")).raw).toBe(
    raw,
  );
});
