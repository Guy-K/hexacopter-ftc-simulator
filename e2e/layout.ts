import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Checks what every page must keep to, in whatever state it is in now. */
export async function expectUsablePage(page: Page) {
  await expectNoSidewaysScroll(page);
  await expectFingerSizedControls(page);
  // The page has one colour scheme, so the visitor's own setting must not change it.
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations, `accessibility, ${colorScheme}`).toEqual([]);
  }
}

async function expectNoSidewaysScroll(page: Page) {
  const [content, screen] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(content, "content width").toBeLessThanOrEqual(screen ?? 0);
}

/** 44 px each way. A slider counts with the label around it. */
async function expectFingerSizedControls(page: Page) {
  const small = await page.locator("a, button, input, select").evaluateAll((controls) =>
    controls
      .map((control) => {
        const target = control.closest("label") ?? control;
        const { width, height } = target.getBoundingClientRect();
        return { control: control.outerHTML.slice(0, 80), width, height };
      })
      .filter(({ width, height }) => width > 0 && (width < 44 || height < 44)),
  );
  expect(small, "controls too small to tap").toEqual([]);
}
