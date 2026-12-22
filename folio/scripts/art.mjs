/**
 * Draws assets/icon.png (512×512) and assets/cover.webp (1280×720) from HTML
 * with the bundled font, through Playwright's Chromium. Needs cwebp for the cover.
 *
 *   PLAYWRIGHT=…/node_modules/@playwright/test/index.mjs node scripts/art.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "@playwright/test");
const root = resolve(import.meta.dirname, "..");
const encode = (file) => readFileSync(join(root, "assets/fonts", file)).toString("base64");
const face = ["atkinson-next-latin-ext.woff2", "atkinson-next-latin.woff2"]
  .map((file) => `@font-face { font-family: A; font-weight: 200 800; src: url(data:font/woff2;base64,${encode(file)}) format("woff2"); }`).join("\n");

const icon = `<!doctype html><style>${face}
html,body{margin:0;width:512px;height:512px;background:transparent}
.tile{position:absolute;inset:24px;border-radius:112px;background:#24211c;overflow:hidden}
.sheet{position:absolute;left:118px;top:92px;width:276px;height:328px;background:#fbfaf6;border-radius:22px;
  clip-path:polygon(0 0, calc(100% - 78px) 0, 100% 78px, 100% 100%, 0 100%)}
.fold{position:absolute;left:316px;top:92px;width:78px;height:78px;background:#6cc3a2;border-bottom-left-radius:18px;
  clip-path:polygon(0 0, 100% 100%, 0 100%)}
.f{position:absolute;left:150px;top:118px;font:800 200px/1 A;color:#24211c;letter-spacing:-6px}
.line{position:absolute;left:156px;height:16px;border-radius:8px;background:#2a6a55}
</style><div class="tile"><div class="sheet"></div><div class="fold"></div><div class="f">F</div>
<div class="line" style="top:340px;width:200px"></div><div class="line" style="top:372px;width:136px;background:#c9c3b6"></div></div>`;

const cover = `<!doctype html><style>${face}
html,body{margin:0;width:1280px;height:720px;font-family:A;background:#f2f0ea;overflow:hidden}
.side{position:absolute;left:0;top:0;bottom:0;width:300px;background:#e9e6de;padding:44px 34px;box-sizing:border-box}
.brand{display:flex;align-items:center;gap:14px;font:800 30px/1 A;color:#24211c}
.mark{width:44px;height:44px;border-radius:11px;background:#24211c;color:#fbfaf6;display:grid;place-items:center;font:800 26px/1 A;position:relative;overflow:hidden}
.mark:after{content:"";position:absolute;right:0;top:0;border-style:solid;border-width:0 14px 14px 0;border-color:transparent #6cc3a2 transparent transparent}
.label{margin:42px 0 12px;font:700 15px/1 A;color:#908a7f;letter-spacing:.04em}
.row{height:38px;display:flex;align-items:center;gap:12px;color:#5e584e;font:600 19px/1 A;border-radius:8px;padding:0 10px;margin-left:-10px}
.row.on{background:rgba(46,39,28,.1);color:#24211c}
.dot{width:16px;height:16px;border-radius:4px;border:2px solid currentColor;box-sizing:border-box}
.page{position:absolute;left:360px;top:64px;right:-40px;bottom:-40px;background:#fbfaf6;border-radius:18px 0 0 0;box-shadow:0 10px 40px rgba(30,24,14,.12);padding:70px 90px}
h1{margin:0 0 26px;font:800 56px/1.1 A;color:#24211c;letter-spacing:-.02em}
.p{font:400 25px/1.6 A;color:#3b352c;margin:0 0 10px}
.todo{display:flex;align-items:center;gap:16px;font:400 25px/1.6 A;color:#3b352c;margin:6px 0}
.box{width:24px;height:24px;border-radius:7px;border:2.5px solid rgba(36,33,28,.3);box-sizing:border-box;flex:none}
.box.on{background:#2a6a55;border-color:#2a6a55;position:relative}
.box.on:after{content:"";position:absolute;left:6px;top:2px;width:7px;height:12px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg)}
.done{color:#908a7f;text-decoration:line-through}
.caret{display:inline-block;width:3px;height:30px;background:#c2410c;vertical-align:-6px;margin-left:2px;border-radius:2px}
.who{position:absolute;width:34px;height:34px;border-radius:50%;color:#fff;display:grid;place-items:center;font:700 14px/1 A;box-shadow:0 0 0 3px #fbfaf6}
.call{background:#e2edf4;border-radius:12px;padding:18px 22px;font:400 23px/1.5 A;color:#3b352c;margin:22px 0}
mark{background:none;color:#2a6a55;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:2px}
</style>
<div class="side"><div class="brand"><span class="mark">F</span>Folio</div>
<div class="label">WSPÓLNE</div>
<div class="row on"><span class="dot"></span>Plan wyjazdu</div><div class="row"><span class="dot"></span>Notatki ze spotkania</div>
<div class="label">PRYWATNE</div><div class="row"><span class="dot"></span>Pomysły</div><div class="row"><span class="dot"></span>Lista lektur</div><div class="row"><span class="dot"></span>Szkice</div></div>
<div class="page"><h1>Plan wyjazdu</h1>
<p class="p">Ustalamy trasę na <mark>sobotę</mark>, każdy dopisuje swoje.<span class="caret"></span></p>
<div class="todo"><span class="box on"></span><span class="done">Rezerwacja noclegu</span></div>
<div class="todo"><span class="box"></span>Lista zakupów na drogę</div>
<div class="todo"><span class="box"></span>Kto prowadzi drugiego dnia?</div>
<div class="call">Zbiórka o 8:00 pod dworcem.</div></div>
<span class="who" style="left:1080px;top:236px;background:#c2410c">AK</span>
<span class="who" style="left:1080px;top:330px;background:#0f766e">MZ</span>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.setContent(icon);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(root, "assets/icon.png"), omitBackground: true });
await page.setViewportSize({ width: 1280, height: 720 });
await page.setContent(cover);
await page.evaluate(() => document.fonts.ready);
const png = join(mkdtempSync(join(tmpdir(), "folio-")), "cover.png");
await page.screenshot({ path: png });
execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", png, "-o", join(root, "assets/cover.webp")]);
await browser.close();
console.log("assets/icon.png and assets/cover.webp drawn");
