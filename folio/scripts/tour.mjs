/**
 * Screenshots of Folio's states for a visual check (reports/tour-*.png).
 *
 *   STELLARR_SDK=… PLAYWRIGHT=… node scripts/tour.mjs [light|dark] [width]
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "@playwright/test");
const root = resolve(import.meta.dirname, "..");
const reports = join(root, "reports");
mkdirSync(reports, { recursive: true });
const cli = resolve(process.env.STELLARR_SDK ?? join(root, "../node_modules/@stellarr/sdk"), "cli.js");
const theme = process.argv[2] ?? "light";
const width = Number(process.argv[3] ?? 1360);
const tag = theme + "-" + width;
const errors = [];

const child = spawn(process.execPath, [cli, "dev", "--dir", root, "--port", "0", "--mode", "voice"], { cwd: root });
const origin = await new Promise((done, fail) => {
  let output = "";
  const read = (chunk) => {
    output += chunk;
    const match = output.match(/(http:\/\/[^\s/]+)\//);
    if (match) done(match[1]);
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  setTimeout(() => fail(new Error(output)), 15_000);
});
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: theme });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/status of 409/.test(message.text())) errors.push(message.text());
  });
  await page.goto(origin + "/");
  const app = page.frameLocator("#activity");
  await app.locator(".topbar").waitFor({ timeout: 20_000 });
  const frame = page.frames()[1];
  if (theme === "dark") await frame.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  const shot = (name) => page.locator("#activity").screenshot({ path: join(reports, "tour-" + tag + "-" + name + ".png") });
  await shot("1-home");
  // A page from a template, then content of every kind.
  await app.locator(".template").nth(2).click();
  await app.locator(".page-title").waitFor();
  const type = async (text) => page.keyboard.type(text, { delay: 2 });
  await app.locator(".blocks .block:not([hidden])").last().locator(".text").click();
  await page.keyboard.press("End");
  for (let index = 0; index < 3; index += 1) await page.keyboard.press("Enter");
  await type("## Szczegóły");
  await page.keyboard.press("Enter");
  await type("Zwykły akapit z **ważnym** słowem i linkiem.");
  await page.keyboard.press("Enter");
  await type("- pierwszy punkt");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await type("wcięty punkt");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await type("> Cytat, który ktoś kiedyś powiedział.");
  await page.keyboard.press("Enter");
  await type("! Wyróżnienie z ważną informacją.");
  await page.keyboard.press("Enter");
  await type("```");
  await type("const folio = true;");
  await page.keyboard.press("Meta+Enter");
  await type("1. pierwszy");
  await page.keyboard.press("Enter");
  await type("drugi");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await type("/");
  await page.waitForTimeout(200);
  await shot("2-slash");
  await type("nagl");
  await page.waitForTimeout(150);
  await shot("3-slash-filtered");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  // Select a word to show the toolbar.
  const paragraph = app.locator(".block[data-type=p] .text", { hasText: "Zwykły akapit" });
  await paragraph.dblclick({ position: { x: 20, y: 10 } });
  await page.waitForTimeout(300);
  await shot("4-toolbar");
  await page.keyboard.press("Meta+b");
  await page.waitForTimeout(100);
  // Block menu from the grip.
  const quote = app.locator(".block[data-type=quote]");
  if (width < 760) await quote.locator(".text").click();
  else await quote.hover();
  await app.locator(".handles .grip").click();
  await page.waitForTimeout(200);
  await shot("5-block-menu");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await app.locator(".page-icon-button").click();
  await page.waitForTimeout(150);
  await shot("6-icon-picker");
  await app.locator(".glyph").nth(4).click();
  await page.keyboard.press("Meta+k");
  await page.waitForTimeout(200);
  await page.keyboard.type("plan");
  await page.waitForTimeout(200);
  await shot("7-search");
  await page.keyboard.press("Escape");
  // From inside text, Mod+P and Mod+Shift+K search; Mod+K stays the link editor.
  for (const keys of ["Meta+p", "Meta+Shift+k"]) {
    await app.locator(".blocks .block[data-type=p]:not([hidden]) .text").first().click();
    await page.keyboard.press(keys);
    await app.locator(".search-field").waitFor({ timeout: 2000 });
    await page.keyboard.press("Escape");
    await app.locator(".search-field").waitFor({ state: "detached", timeout: 2000 });
  }
  // On narrow screens the grip leaves with the caret, even after a re-render.
  if (width < 760) {
    await app.locator(".blocks .block[data-type=p]:not([hidden]) .text").first().click();
    if (await app.locator(".handles").isHidden()) throw new Error("no grip beside the focused block");
    await app.locator(".page-title").click();
    await page.waitForTimeout(50); // focusout settles on a timer
    await frame.evaluate(() => window.__folio.app.editor.render());
    if (await app.locator(".handles").isVisible()) throw new Error("the grip stayed after the caret left the blocks");
  }
  if (width < 760) {
    await app.locator(".topbar .only-narrow").first().click();
    await page.waitForTimeout(250);
  }
  await app.locator(".tree-row").first().hover();
  await app.locator(".tree-row .tree-actions .icon-button").nth(1).click();
  await page.waitForTimeout(150);
  await shot("8-page-menu");
  await page.keyboard.press("Escape");
  if (width < 760) await page.keyboard.press("Escape");
  await page.mouse.click(width < 760 ? width - 10 : 5, width < 760 ? 400 : 5);
  await page.waitForTimeout(300);
  await shot("9-page");
  await frame.evaluate(() => window.__folio.app.showTrash());
  await page.waitForTimeout(300);
  await shot("10-trash");
} catch (error) {
  errors.push(error.message);
} finally {
  await browser.close();
  child.kill();
}
if (errors.length) console.error(errors.join("\n"));
console.log(errors.length ? "✖ tour had errors" : "✔ tour " + tag);
