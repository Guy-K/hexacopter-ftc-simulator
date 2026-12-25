import { defineConfig, devices } from "@playwright/test";

const APP = "http://127.0.0.1:4173";

// Uses a browser that is already on the machine, when this names one.
const executablePath = process.env["CHROMIUM_PATH"];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // Every page draws a 3D scene in software, so a runner with few cores is slow.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: APP,
    trace: "retain-on-failure",
    launchOptions: {
      // Software WebGL, so the scene draws on a machine without a graphics card.
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
      ...(executablePath === undefined ? {} : { executablePath }),
    },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
    // The narrowest screen that pages are expected to work on (WCAG 2.2, 1.4.10).
    { name: "narrow phone", use: { ...devices["Pixel 7"], viewport: { width: 320, height: 640 } } },
  ],
  webServer: {
    command: "node scripts/preview.mjs",
    url: APP,
    reuseExistingServer: !process.env["CI"],
  },
});
