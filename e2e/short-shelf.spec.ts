import { test, expect } from "@playwright/test";
import { openCatalog } from "./catalog-helper";

test("two-line titles leave the footer usable on short phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openCatalog(page);
  const title = "樱之诗 −于樱之森上飞舞−";
  await page.getByRole("button", { name: `选择作品：${title}` }).focus();
  await expect(page.locator(".disc-info h2")).toHaveText(title);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const clearance = await page.evaluate(() => {
    const bottom = document
      .querySelector(".disc-info")!
      .getBoundingClientRect().bottom;
    const buttons = document.querySelectorAll(
      ".disc-catalog, .disc-pagination button",
    );
    return (
      Math.min(...Array.from(buttons, (el) => el.getBoundingClientRect().top)) -
      bottom
    );
  });
  expect(clearance).toBeGreaterThanOrEqual(8);
});
