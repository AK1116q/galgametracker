import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("the deck shows the chosen disc and leaves room for its routes", async ({
  page,
  isMobile,
}) => {
  await page.goto("/?view=game&game=atri");
  const disc = page.locator(".turntable__platter > .disc-face");
  await expect(disc).toHaveAttribute("data-game-id", "atri");
  await expect
    .poll(() =>
      disc.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(page.locator(".chapter-picker")).toHaveCount(0);
  await expect(page.locator(".target-picker button")).toHaveCount(3);

  const deck = (await page.locator(".turntable__deck").boundingBox())!;
  const title = (await page.locator(".page-heading h1").boundingBox())!;
  if (isMobile) {
    expect(deck.y + deck.height).toBeLessThan(title.y);
  } else {
    expect(deck.x + deck.width).toBeLessThan(title.x);
  }
});

test("choosing and revisiting a track keeps the guide and its route selector reachable", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/?view=game&game=white-album-2");
  const coda = page.getByRole("button", { name: /Coda · 最终章/ });
  await coda.click();
  await expect(page.locator(".target-picker")).toHaveAccessibleDescription(
    "完成 CC 雪菜结局后进入 Coda。",
  );
  await expect(page.locator(".target-picker button small")).toHaveCount(0);
  if (isMobile) {
    await coda.click();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  }
  const route = page.getByRole("button", { name: /^冬马和纱 · True Ending/ });
  await route.click();
  await expect(page.locator(".guide-title h2")).toBeInViewport();
  const actions = page.getByRole("group", {
    name: /冬马和纱 · True Ending 攻略操作/,
  });
  await expect(actions).toBeFocused();
  await expect(route).toHaveAttribute("aria-pressed", "true");
  if (!isMobile) {
    await expect(page.locator(".turntable__caption")).toContainText(
      "冬马和纱 · True Ending",
    );
    await page.locator(".tree-step").nth(8).scrollIntoViewIfNeeded();
    await expect(page.locator(".turntable__deck")).toBeInViewport({
      ratio: 0.95,
    });
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "切换路线" }).click();
  await expect(route).toBeFocused();
  await expect(route).toBeInViewport();
  await route.click();
  await expect(page.locator(".guide-title h2")).toBeInViewport();
  await expect(actions).toBeFocused();
});
