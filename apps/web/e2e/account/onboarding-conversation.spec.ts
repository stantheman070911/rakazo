import { expect, test } from "@playwright/test";
import { captureScreenshot, completeOnboarding, signup } from "../helpers/helpers";

test("focus choice preserves the bot name and asks what to work on first", async ({
  page,
}, testInfo) => {
  const stamp = Date.now();
  await signup(page, `onboarding-${stamp}@stewie.test`, "password12", "Robin");
  await completeOnboarding(page);

  await expect(page.getByText("What do you want me on first?", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Day-to-day work/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Research & writing/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /A bit of everything/ })).toBeVisible();
  await page.mouse.move(1, 1);
  await captureScreenshot(page, testInfo, "01-focus-choice");
  await captureScreenshot(page, testInfo, "choice-card-onboarding");

  await page.getByRole("button", { name: /Day-to-day work/ }).click();
  // The focus step must not rename the bot: the name the user chose during
  // creation ("Chief") is preserved.
  await expect(page.locator("main").getByText("Chief", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("Message Chief")).toBeVisible();
  await expect(
    page.getByTestId("transcript").getByText("What would you like to work on first?"),
  ).toBeVisible();
  await page.mouse.move(1, 1);
  await captureScreenshot(page, testInfo, "02-focus-selected");

  await page.reload();
  await expect(
    page.getByTestId("transcript").getByText("What would you like to work on first?"),
  ).toBeVisible();
});

test("choice refresh failures leave options available for retry", { tag: "@nightly" }, async ({
  page,
}) => {
  await signup(page, `choice-refresh-${Date.now()}@stewie.test`, "password12", "Choice Retry");
  await completeOnboarding(page);
  const choice = page.getByRole("button", { name: /Day-to-day work/ });
  await expect(choice).toBeEnabled();
  // Keep the existing choice rendered while its save succeeds and navigation refresh fails.
  await page.route("**/rpc/onboarding/choose", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ json: { ok: true } }),
    }),
  );
  await page.route("**/rpc/spaces/list", (route) => route.abort());
  await Promise.all([page.waitForRequest("**/rpc/spaces/list"), choice.click()]);
  await expect(choice).toBeEnabled();
});
