import type { Page } from "@playwright/test";

// Catalog tools are available from the home shelf.
export async function openCatalog(page: Page) {
  if (
    await page
      .getByRole("dialog", { name: "作品目录", exact: true })
      .isVisible()
  )
    return;
  // Wait for the shelf even if a return transition is still running.
  await page.getByRole("button", { name: "作品目录", exact: true }).click();
}
