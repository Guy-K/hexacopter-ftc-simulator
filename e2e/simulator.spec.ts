import { expect, test } from "@playwright/test";
import { expectUsablePage } from "./layout";

const APP_HOST = "127.0.0.1";

test.beforeEach(async ({ page }) => {
  // The page must work when nothing but its own server can be reached.
  await page.route(
    (url) => url.hostname !== APP_HOST,
    (route) => route.abort(),
  );
  await page.goto("/");
  await expect(page.locator("canvas").first()).toBeVisible();
});

test("starts in a steady hover, with the paper it is based on", async ({ page }) => {
  await expect(page).toHaveTitle("Hexacopter Fault-Tolerant Control");
  await expect(page.getByText("Nominal", { exact: true })).toBeVisible();
  await expect(page.getByText("1.15 m")).toBeVisible();
  await expect(page.getByRole("link", { name: /DOI/ })).toHaveAttribute(
    "href",
    "https://doi.org/10.17979/ja-cea.2026.47.13880",
  );
  await expectUsablePage(page);
});

test("draws the vehicle, not an empty scene", async ({ page }) => {
  const scene = page.locator("canvas").first();
  // An empty scene has a handful of flat colours, so it makes a far smaller picture.
  await expect
    .poll(async () => (await scene.screenshot()).byteLength, { intervals: [500] })
    .toBeGreaterThan(20_000);
});

test("a failed rotor is isolated and the vehicle stays up", async ({ page }) => {
  await page.getByRole("button", { name: "Single Rotor Failure" }).click();

  await expect(page.getByText("Fault Isolated: Rotor M1 — Allocation Reconfigured")).toBeVisible();
  await expect(page.getByText("Temporal latch ON · anti-reduction barrier")).toBeVisible();
  await expect(page.getByLabel(/^M1/)).toHaveValue("0");
  await expectUsablePage(page);

  await page.getByRole("button", { name: "Reset All" }).click();
  await expect(page.getByText("Nominal", { exact: true })).toBeVisible();
});

test("without fault-tolerant control the same failure is not survived", async ({ page }) => {
  await page.getByRole("button", { name: "FTC ON" }).click();
  await expect(page.getByRole("button", { name: "FTC OFF" })).toBeVisible();
  await page.getByLabel(/^M5/).fill("0");

  await expect(page.getByText("Crash — press Reset All to recover the hover")).toBeVisible();
  await expect(page.getByText("Hexacopter crashed")).toBeVisible();
  await expect(page.getByText("Press Reset All to recover the hover.")).toBeVisible();
  // The notice fades in, and until it has, its text is too faint for the contrast check.
  await expect(page.locator("[data-sonner-toast]")).toHaveCSS("opacity", "1");
  await expectUsablePage(page);

  await page.getByRole("button", { name: "Reset All" }).click();
  await expect(page.getByText("Hexacopter crashed")).toBeHidden();
  await expect(page.getByText("Nominal", { exact: true })).toBeVisible();
});

test("the crash notice can be closed, and its button covers nothing", async ({ page }) => {
  await page.getByRole("button", { name: "FTC ON" }).click();
  await page.getByLabel(/^M5/).fill("0");
  const notice = page.locator("[data-sonner-toast]");
  const close = page.getByRole("button", { name: "Close toast" });
  await expect(close).toBeVisible();

  const button = (await close.boundingBox())!;
  for (const part of [notice.locator("[data-icon]"), notice.locator("[data-content]")]) {
    const box = (await part.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(button.x);
  }

  await close.click();
  await expect(notice).toBeHidden();
  // The vehicle is still down, and that must not bring the notice back.
  await page.waitForTimeout(1_000);
  await expect(notice).toBeHidden();
  await expect(page.getByText("Crash — press Reset All to recover the hover")).toBeVisible();
});

test("highlights the active scenario preset until reset", async ({ page }) => {
  const hover = page.getByRole("button", { name: "Normal Hover" });
  const failure = page.getByRole("button", { name: "Single Rotor Failure" });

  await expect(hover).toHaveAttribute("aria-pressed", "false");
  await failure.click();
  await expect(failure).toHaveAttribute("aria-pressed", "true");
  await expect(hover).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "2. Failure, no wind" }).click();
  await expect(failure).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "2. Failure, no wind" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Reset All" }).click();
  await expect(page.getByRole("button", { name: "2. Failure, no wind" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expectUsablePage(page);
});

test("a case from the paper runs on its own", async ({ page }) => {
  await page.getByRole("button", { name: "2. Failure, no wind" }).click();

  await expect(page.getByText(/M1 stops at 3 s/)).toBeVisible();
  await expect(page.getByLabel(/^M1/)).toHaveValue("0");
  await expect(page.getByText("Fault Isolated: Rotor M1 — Allocation Reconfigured")).toBeVisible();
  await expectUsablePage(page);
});

test("a gust is called wind, not a fault", async ({ page }) => {
  await page.getByRole("button", { name: "East gust" }).click();

  await expect(page.getByText("External Wind Disturbance — No False Trigger")).toBeVisible();
  await expect(page.getByText("Nominal", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Fault Isolated/)).toBeHidden();
});
