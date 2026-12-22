import { expect, test } from "@playwright/test";
import { emptyLibrary, STORAGE_KEY } from "../core/backup.mjs";

const path = "/guides/white-album-2/wa2-pc-coda-kazusa/1/kazusa-true/";
const routeChunk = /\.route-[^/]+\.js$/;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a new visitor can browse the catalog without fetching route packs", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (routeChunk.test(request.url())) requests.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "作品目录", exact: true }).click();
  const entry = page.getByRole("button", { name: "选择作品：白色相簿2" });
  await expect(entry).toBeVisible();
  expect(requests).toEqual([]);
  await entry.click();
  await page.getByRole("button", { name: "Coda · 最终章" }).click();
  await expect(page.locator(".target-picker button")).toHaveCount(4);
  expect(requests.length).toBeGreaterThan(0);
  expect(new Set(requests).size).toBe(requests.length);
});

test("a storage event can initialize a fresh shelf before the first navigation", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.locator(".disc-hit")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  const data = {
    ...emptyLibrary(),
    favorites: [
      {
        packKey: "wa2-pc-coda-kazusa@1",
        routeId: "kazusa-true",
        at: "2026-10-14T00:00:00.000Z",
      },
    ],
  };
  const requested = page.waitForRequest(routeChunk);
  await other.evaluate(
    ({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: STORAGE_KEY, data },
  );
  await requested;
  await other.close();
  await page.bringToFront();
  await page.getByRole("button", { name: "作品目录", exact: true }).click();
  await page.getByRole("button", { name: "选择作品：白色相簿2" }).click();
  await page.getByRole("button", { name: "Coda · 最终章" }).click();
  await page
    .locator(".target-picker button")
    .filter({ hasText: "冬马和纱 · True" })
    .click();
  await expect(
    page.getByRole("button", { name: "已收藏 · 点击取消" }),
  ).toBeVisible();
});

test("a narrow guide opens at the first step or its saved bookmark without changing progress", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(path);
  const first = page.locator(".tree-step").first();
  const jump = page.getByRole("button", { name: "跳到步骤" });
  await expect(jump).toBeInViewport();
  await jump.click();
  await expect(first).toBeFocused();
  await expect(first.locator(".tree-date")).toBeInViewport();
  const saved = page.locator(".tree-step").nth(9);
  await saved.getByRole("button", { name: "标记读到这里" }).click();
  await expect(saved.locator(".reading-bookmark")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto("/");
  await page.goto(path);
  const resume = page.getByRole("button", { name: "继续阅读", exact: true });
  await expect(resume).toBeInViewport();
  await resume.click();
  await expect(saved).toBeFocused();
  await expect(saved.locator(".tree-date")).toBeInViewport();
  const top = await page
    .locator(".sidebar")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  await expect
    .poll(() =>
      saved
        .locator(".tree-date")
        .evaluate((el) => el.getBoundingClientRect().top),
    )
    .toBeGreaterThanOrEqual(top);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).sessions,
      STORAGE_KEY,
    ),
  ).toEqual([]);
});

test("long mobile jumps land on the bookmarked step with motion enabled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const data = {
    ...emptyLibrary(),
    bookmarks: [
      {
        packKey: "daitoshokan-pc@1",
        routeId: "nagi",
        choiceId: "n23",
        at: "2026-10-14T00:00:00.000Z",
      },
    ],
  };
  await page.addInitScript(
    ({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: STORAGE_KEY, data },
  );
  await page.goto("/guides/daitoshokan/daitoshokan-pc/1/nagi/");
  await page.getByRole("button", { name: "继续阅读", exact: true }).click();
  const step = page.locator('.tree-step[data-choice-id="n23"]');
  await expect(step).toBeFocused();
  // Wait for layout to settle before checking the visible result, as a scroll
  // can pass through the correct step on the way to the wrong one.
  await page.waitForFunction(() => {
    const state = window as Window & { lastY?: number; stableFrames?: number };
    state.stableFrames =
      state.lastY === scrollY ? (state.stableFrames ?? 0) + 1 : 0;
    state.lastY = scrollY;
    return scrollY > 0 && state.stableFrames >= 4;
  });
  await expect(step.locator(".tree-date")).toBeInViewport();
  await expect(step.locator(".target-option")).toBeInViewport();
});

test("a failed first guide download clears the loading message and leaves a way back", async ({
  page,
}) => {
  await page.route("**/assets/atri.route-*.js", (route) => route.abort());
  await page.goto("/");
  await page.locator(".disc-stage").press("Enter");
  await expect(page.locator(".notice")).toContainText("攻略数据加载失败");
  await expect(page.getByText("正在加载攻略数据…")).toHaveCount(0);
  await page.getByRole("button", { name: "返回游戏库", exact: true }).click();
  await expect(page.locator(".disc-stage")).toBeVisible();
});
