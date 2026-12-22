import { test, expect } from "@playwright/test";
import { openCatalog } from "./catalog-helper";

test("closing the catalog does not steal focus from the next keyboard action", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openCatalog(page);
  const dialog = page.getByRole("dialog", { name: "作品目录", exact: true });
  await dialog.evaluate((panel) => {
    const observer = new MutationObserver(() => {
      if (panel.hasAttribute("open")) return;
      observer.disconnect();
      document.querySelector<HTMLElement>(".disc-stage")!.focus();
    });
    observer.observe(panel, { attributes: true, attributeFilter: ["open"] });
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(page.locator(".disc-stage")).toBeFocused({ timeout: 1000 });
});
