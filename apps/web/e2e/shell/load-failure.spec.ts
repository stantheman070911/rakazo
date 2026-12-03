import { expect, test } from "@playwright/test";
import { captureScreenshot, completeOnboarding, signup } from "../helpers/helpers";

test("a failed integrations load offers Retry instead of an empty catalog", async ({
  page,
}, testInfo) => {
  await signup(page, `catalog-load-${Date.now()}@stewie.test`, "password12", "Catalog Load");
  await completeOnboarding(page);

  // A 502 is what the proxy answers while the API restarts.
  let failCatalog = true;
  await page.route("**/rpc/capabilities/list", async (route) => {
    if (failCatalog) {
      await route.fulfill({ status: 502 });
      return;
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Connect apps", exact: true }).click();

  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText("Could not reach the server", { exact: true })).toBeVisible();
  await captureScreenshot(page, testInfo, "integrations-load-failed");

  failCatalog = false;
  await retry.click();
  await expect(page.getByRole("button", { name: "Add custom", exact: true })).toBeVisible();
  await expect(page.getByText("Could not reach the server", { exact: true })).toHaveCount(0);
  await expect(retry).toHaveCount(0);
});

for (const result of ["empty", "plugin", "unavailable"] as const) {
  test(`integrations waits for plugins before showing an empty search (${result})`, async ({
    page,
  }, testInfo) => {
    await signup(
      page,
      `catalog-pending-${result}-${Date.now()}@stewie.test`,
      "password12",
      "Catalog Load",
    );
    await completeOnboarding(page);
    let finishLoading!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishLoading = resolve;
    });
    await page.route("**/rpc/marketplace/catalog", async (route) => {
      await pending;
      await route.fulfill({
        json: {
          json: {
            entries:
              result === "plugin"
                ? [
                    {
                      id: "demo",
                      name: "demo",
                      displayName: "Demo app",
                      description: "Demo integration",
                      keywords: [],
                      category: "productivity",
                      logo: null,
                      homepage: null,
                      domains: [],
                      registry: "demo",
                      source: "demo",
                      installedSource: "demo",
                      hasConnector: true,
                      skillCount: 0,
                    },
                  ]
                : [],
            unavailableRegistries: result === "unavailable" ? ["demo"] : [],
            skippedEntries: 0,
          },
        },
      });
    });
    await page.getByRole("button", { name: "Connect apps", exact: true }).click();
    const loading = page.getByLabel("Loading plugins…", { exact: true });
    try {
      await expect(loading).toBeVisible();
      await page.getByPlaceholder("Search apps", { exact: true }).fill("missing");
      await expect(
        page.getByText("No matches in your current catalogs.", { exact: true }),
      ).toHaveCount(0);
      await page.getByPlaceholder("Search apps", { exact: true }).clear();
      if (result === "empty")
        await captureScreenshot(page, testInfo, "integrations-plugins-loading");
    } finally {
      finishLoading();
    }
    await expect(loading).toHaveCount(0);
    if (result === "plugin") {
      await expect(page.getByText("Demo app", { exact: true })).toBeVisible();
    } else if (result === "unavailable") {
      await expect(page.getByRole("alert")).toContainText("Some plugins could not be loaded.");
      await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
    } else {
      await captureScreenshot(page, testInfo, "integrations-catalog-empty");
    }
  });
}
