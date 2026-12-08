/**
 * End-to-end check in the `stellarr dev` simulator with two people in one
 * voice channel. Needs an SDK with storage.mine and records.watch (0.6.2+):
 *
 *   STELLARR_SDK=~/…/Stellarr-newest/sdk PLAYWRIGHT=…/@playwright/test/index.mjs node scripts/e2e.mjs
 *
 * Screenshots go to reports/. Exits non-zero on the first failed step or
 * console error.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "@playwright/test");
const root = resolve(import.meta.dirname, "..");
const reports = join(root, "reports");
mkdirSync(reports, { recursive: true });
const cli = resolve(process.env.STELLARR_SDK ?? join(root, "../node_modules/@stellarr/sdk"), "cli.js");
const size = { width: Number(process.env.W ?? 1360), height: Number(process.env.H ?? 860) };
const only = process.env.ONLY ?? "";
const log = (text) => console.log("· " + text);
const errors = [];

async function startSimulator() {
  const child = spawn(process.execPath, [cli, "dev", "--dir", root, "--port", "0", "--mode", "voice"], { cwd: root });
  const origin = await new Promise((resolveOrigin, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("stellarr dev did not start:\n" + output)), 15_000);
    const read = (chunk) => {
      output += chunk;
      const match = output.match(/(http:\/\/[^\s/]+)\//);
      if (match) {
        clearTimeout(timer);
        resolveOrigin(match[1]);
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", () => reject(new Error("stellarr dev exited:\n" + output)));
  });
  return { origin, stop: () => child.kill() };
}

async function person(browser, origin, name) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  page.on("console", (message) => {
    // A 409 is a compare-and-set that lost a race: the editor merges and writes again.
    if (message.type() === "error" && !/status of 409/.test(message.text())) errors.push(name + ": " + message.text());
  });
  page.on("pageerror", (error) => errors.push(name + ": " + error.message));
  await page.goto(origin + "/");
  const app = page.frameLocator("#activity");
  await app.locator(".sidebar").waitFor({ timeout: 20_000 });
  return { name, page, app, frame: () => page.frames().find((frame) => frame.url().includes("index.html") || frame.name() === "activity") ?? page.frames()[1] };
}

const shot = (who, file) => who.page.locator("#activity").screenshot({ path: join(reports, file) });
const evaluate = (who, fn, arg) => who.frame().evaluate(fn, arg);
const until = async (who, fn, arg, what, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    if (await evaluate(who, fn, arg)) return;
    if (Date.now() > end) throw new Error(who.name + ": timed out waiting for " + what);
    await new Promise((done) => setTimeout(done, 100));
  }
};
const blockTexts = (who) => evaluate(who, () => [...document.querySelectorAll(".blocks .block .text")].map((el) => el.textContent));

const { origin, stop } = await startSimulator();
const browser = await chromium.launch();
let failed = false;
try {
  log("simulator at " + origin);
  const alice = await person(browser, origin, "alice");
  const bob = await person(browser, origin, "bob");
  const caps = await evaluate(alice, () => window.__folio?.session.capabilities);
  log("capabilities: " + caps.join(", "));
  await shot(alice, "01-home.png");

  // Alice starts a channel page.
  await alice.app.locator(".tree-section[data-scope=channel] .tree-head .icon-button").click();
  await alice.app.locator(".page-title").waitFor();
  await alice.app.locator(".page-title").type("Plan wyjazdu");
  await alice.page.keyboard.press("Enter");
  await alice.page.keyboard.type("Ustalamy trasę na sobotę.");
  await alice.page.keyboard.press("Enter");
  await alice.page.keyboard.type("[] Rezerwacja noclegu");
  await alice.page.keyboard.press("Enter");
  await alice.page.keyboard.type("Lista zakupów");
  await until(alice, () => document.querySelector(".status")?.textContent === "Zapisano" || document.querySelector(".status")?.textContent === "Saved", null, "save");
  log("alice: " + JSON.stringify(await blockTexts(alice)));
  await shot(alice, "02-alice-page.png");

  // Bob sees it appear and opens it.
  await until(bob, () => [...document.querySelectorAll(".tree-title")].some((el) => el.textContent === "Plan wyjazdu"), null, "page in sidebar");
  await bob.app.locator(".tree-title", { hasText: "Plan wyjazdu" }).click();
  await until(bob, () => document.querySelectorAll(".blocks .block").length >= 3, null, "blocks");
  log("bob: " + JSON.stringify(await blockTexts(bob)));
  const types = await evaluate(bob, () => [...document.querySelectorAll(".blocks .block")].map((el) => el.dataset.type));
  if (types[1] !== "todo") throw new Error("the [] shortcut did not make a to-do: " + types.join(","));

  // Both type into the first paragraph at once.
  await alice.app.locator(".blocks .block").first().locator(".text").click();
  await alice.page.keyboard.press("End");
  await bob.app.locator(".blocks .block").first().locator(".text").click();
  await bob.page.keyboard.press("Home");
  await Promise.all([alice.page.keyboard.type(" Wyjazd o 8."), bob.page.keyboard.type("Uwaga: ")]);
  const expected = "Uwaga: Ustalamy trasę na sobotę. Wyjazd o 8.";
  await until(alice, (text) => document.querySelector(".blocks .block .text")?.textContent === text, expected, "merged text (alice)", 10_000);
  await until(bob, (text) => document.querySelector(".blocks .block .text")?.textContent === text, expected, "merged text (bob)", 10_000);
  log("both see: " + expected);
  await shot(bob, "03-bob-merged.png");

  // Presence: Bob sees Alice's avatar on the page.
  await until(bob, () => document.querySelectorAll(".people-bar .avatar").length > 0, null, "alice's avatar");

  // Bob's private page stays his.
  await bob.app.locator(".tree-section[data-scope=mine] .tree-head .icon-button").click();
  // The page opens once the server has it: type only when the new title holds the focus.
  await until(bob, () => window.__folio.app.view.scope === "mine" && document.activeElement?.classList.contains("page-title"), null, "private page open");
  await bob.page.keyboard.type("Tylko dla Boba");
  await bob.page.keyboard.press("Enter");
  await bob.page.keyboard.type("Sekret");
  await until(bob, () => document.querySelector(".status")?.textContent === "Zapisano" || document.querySelector(".status")?.textContent === "Saved", null, "save private");
  await new Promise((done) => setTimeout(done, 1500));
  const leaked = await evaluate(alice, () => /Boba|Sekret/.test(document.querySelector(".app")?.textContent ?? ""));
  if (leaked) throw new Error("Bob's private page shows up for Alice");
  log("private page stays private");

  // An image upload renders for both.
  const png = join(tmpdir(), "folio-e2e.png");
  writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAAOUlEQVR4nO3PMQ0AIAwAMPybRwIScMFDdtAQbN+8rqmo7wQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ8tQ+oCw0BJ0kMhAAAAABJRU5ErkJggg==", "base64"));
  await alice.app.locator(".blocks .block").last().locator(".text").click();
  await alice.page.keyboard.press("End");
  await alice.page.keyboard.press("Enter");
  await alice.page.keyboard.type("/obraz");
  await alice.app.locator(".slash-menu .menu-item").first().waitFor();
  if (process.env.DEBUG) log("slash: " + JSON.stringify(await evaluate(alice, () => ({ query: window.__folio.app.editor.slash?.query, items: [...document.querySelectorAll(".slash-menu .menu-item")].map((el) => el.textContent), text: document.activeElement?.textContent, type: document.activeElement?.closest(".block")?.dataset.type }))));
  const chooser = alice.page.waitForEvent("filechooser");
  await alice.page.keyboard.press("Enter");
  await (await chooser).setFiles(png);
  await until(alice, () => document.querySelector(".blocks .image img")?.naturalWidth > 0, null, "image (alice)", 10_000);
  await bob.app.locator(".tree-title", { hasText: "Plan wyjazdu" }).click();
  await until(bob, () => document.querySelector(".blocks .image img")?.naturalWidth > 0, null, "image (bob)", 10_000);
  log("image renders for both");
  await shot(alice, "04-image.png");

  // Slash menu, then a reload keeps everything.
  await alice.page.reload();
  await alice.app.locator(".sidebar").waitFor();
  await until(alice, () => document.querySelector(".page-title")?.textContent === "Plan wyjazdu", null, "reopened last page");
  log("reload reopens the last page");
  await shot(alice, "05-reload.png");
} catch (error) {
  failed = true;
  console.error("✖ " + error.message);
  for (const [index, page] of browser.contexts().map((context) => context.pages()[0]).entries()) {
    await page?.locator("#activity").screenshot({ path: join(reports, "fail-" + index + ".png") }).catch(() => undefined);
    const status = await page?.frames()[1]?.evaluate(() => document.querySelector(".status")?.textContent).catch(() => null);
    console.error("  status " + index + ": " + status);
    const records = await page?.frames()[1]?.evaluate(() => Object.values(window.__folio.scopes).flatMap((scope) =>
      [...scope.metas.values(), ...scope.bodies.values()].map((record) => [scope.name, record.key, record.revision, record.dirty, record.saving, record.error]))).catch((error) => error.message);
    console.error("  records " + index + ": " + JSON.stringify(records));
  }
} finally {
  await browser.close();
  stop();
}
if (errors.length) {
  console.error("Console errors:\n" + errors.join("\n"));
  failed = true;
}
console.log(failed ? "✖ e2e failed" : "✔ e2e passed");
process.exitCode = failed ? 1 : 0;
