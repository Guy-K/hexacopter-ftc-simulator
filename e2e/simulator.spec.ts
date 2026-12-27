import { expect, test, type Page } from "@playwright/test";
import { expectUsablePage } from "./layout";

const APP_HOST = "127.0.0.1";

/** A phone shows the controls or the state. A wide screen shows both, without the switch. */
async function showGroup(page: Page, name: string) {
  const group = page.getByRole("button", { name, exact: true });
  if (await group.isVisible()) await group.click();
}
const showState = (page: Page) => showGroup(page, "Current state");
const showControls = (page: Page) => showGroup(page, "Controls");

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
  await showState(page);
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
  await expect(page.getByLabel(/^M1/)).toHaveValue("0");
  await expectUsablePage(page);
  await showState(page);
  await expect(page.getByText("Latch ON")).toBeVisible();
  await expect(page.getByText("M1 isolated")).toBeVisible();
  await expectUsablePage(page);

  await showControls(page);
  await page.getByRole("button", { name: "Reset All" }).click();
  await expect(page.getByText("Nominal", { exact: true })).toBeVisible();
});

test("without fault-tolerant control the same failure is not survived", async ({ page }) => {
  const ftc = page.getByRole("switch", { name: "Fault-tolerant control" });
  await ftc.click();
  await expect(ftc).not.toBeChecked();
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
  await page.getByRole("switch", { name: "Fault-tolerant control" }).click();
  await page.getByLabel(/^M5/).fill("0");
  const notice = page.locator("[data-sonner-toast]");
  const close = page.getByRole("button", { name: "Close toast" });
  await expect(close).toBeVisible();

  const button = (await close.boundingBox())!;
  for (const part of [notice.locator("[data-icon]"), notice.locator("[data-content]")]) {
    const box = (await part.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(button.x);
  }

  // Nor may the notice cover the diagnosis, which has to stay readable.
  const diagnosis = (await page
    .getByText("Crash — press Reset All to recover the hover")
    .boundingBox())!;
  await expect
    .poll(async () => (await notice.boundingBox())!.y)
    .toBeGreaterThan(diagnosis.y + diagnosis.height);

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

  await expect(page.getByRole("img", { name: /M1 stops at 3 s/ })).toBeVisible();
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

test("everything fits a 14-inch laptop without scrolling", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop", "a laptop layout");
  // From a 1920 x 1080 panel at 150% scaling to one at 125%, less the browser's own bars.
  for (const viewport of [
    { width: 1280, height: 585 },
    { width: 1290, height: 690 },
    { width: 1366, height: 633 },
    { width: 1536, height: 730 },
  ]) {
    await page.setViewportSize(viewport);
    for (const name of ["Normal Hover", "4. Wind, then failure"]) {
      await page.getByRole("button", { name }).click();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(height, `${name} at ${viewport.width} x ${viewport.height}`).toBe(viewport.height);
    }
    await expect(page.getByRole("slider", { name: "Wind intensity" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("heading", { name: "Thrust allocation" })).toBeInViewport();
  }
});

test("an explanation opens from its (i) button, and closes again", async ({ page }) => {
  await showState(page);
  const about = page.getByRole("button", { name: "About the directional residual vector" });
  await about.click();
  await expect(page.getByText(/The white arrow is the live residual/)).toBeVisible();
  await expectUsablePage(page);

  await page.keyboard.press("Escape");
  await expect(page.getByText(/The white arrow is the live residual/)).toBeHidden();
});

test("on a phone the vehicle stays in sight down to the last control", async ({ page }, {
  project,
}) => {
  test.skip(project.name === "desktop", "a phone layout");
  await page.getByRole("slider", { name: "Wind intensity" }).scrollIntoViewIfNeeded();
  await expect(page.locator("canvas").first()).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByText("Nominal", { exact: true })).toBeInViewport();
});

test("a paused case stands still, and goes on where it was", async ({ page }) => {
  await page.getByRole("button", { name: "4. Wind, then failure" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  const clock = page.getByText(/^\d+\.\d s$/);
  const stopped = await clock.textContent();
  await page.waitForTimeout(1_000);
  await expect(clock).toHaveText(stopped!);
  await expectUsablePage(page);

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(clock).not.toHaveText(stopped!);
});
