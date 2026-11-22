import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.FATE_CAPTURE_URL ?? "http://127.0.0.1:8010";
const seed = "book-of-changes-389";
const key = "fate.codex.v1";
const profile = mkdtempSync(join(tmpdir(), "fate-book-of-changes-"));
const clips = mkdtempSync(join(tmpdir(), "fate-changes-clips-"));
const launch = () => chromium.launchPersistentContext(profile, {
  channel: "chrome", headless: true, viewport: null, reducedMotion: "reduce",
  args: ["--window-size=1440,1000"],
});
const legacy = {
  id: "10000000-0000-4000-8000-000000000003", savedAt: "2026-11-19T02:00:00.000Z",
  reference: "fate-four-chambers-v1",
  snapshot: { oracle: 18, profile: "legge-1882-scan-text-v1",
    values: [7, 8, 7, 7, 7, 8], figures: [49, 49] },
};
const media = [];
const layouts = [];
const book = (page) => page.locator(".book-changes");
const button = (page, name) => page.getByRole("button", { name, exact: true });
const line = (page, position) => book(page).locator(`button[data-line="${position}"]`);
function record(file) {
  media.push({ path: file.replace("../", "fate/"), sha256: createHash("sha256").update(readFileSync(file)).digest("hex") });
}

async function capture(page, label, anchor) {
  await anchor.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => document.fonts.ready);
  const file = `../screenshots/22-book-of-changes-${label}.png`;
  await page.screenshot({ path: file, scale: "css", animations: "disabled" });
  record(file);
}

async function layout(page, label) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), []);
  const dimensions = await page.evaluate(() => ({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth, dpr: devicePixelRatio,
  }));
  assert(dimensions.scrollWidth <= dimensions.width);
  const order = await book(page).locator(".change-stroke").evaluateAll((rows) => rows.map((row) => row.dataset.line));
  assert.deepEqual(order, ["6", "5", "4", "3", "2", "1"]);
  layouts.push({ label, ...dimensions, violations: axe.violations.length });
}

async function staged(page) {
  await page.goto(`${base}/#iching`);
  await page.route("**/api/chambers", (route) => route.continue({
    postData: JSON.stringify({ oracle: 18, seed }),
  }));
  const pending = page.waitForResponse("**/api/chambers");
  await button(page, "Begin the six-line cast").press("Enter");
  const envelope = await (await pending).json();
  await button(page, "Reveal line 1").waitFor();
  return envelope;
}
async function reading(page) {
  const native = await staged(page);
  for (let position = 1; position <= 6; position++)
    await button(page, `Reveal line ${position}`).press("Enter");
  await line(page, 3).press("Enter");
  return native;
}

async function verify(page, chapter) {
  const [overview, ...sections] = chapter.narrative.sections;
  assert.equal(await book(page).locator(".change-overview > p").first().textContent(), overview.passages[0].text);
  const rows = await book(page).locator(".change-stroke").evaluateAll((nodes) => nodes.map(({ dataset }) => Number(dataset.value)));
  assert.deepEqual(rows, [...chapter.snapshot.values].reverse());
  for (const section of sections) {
    if (section.id.startsWith("line-"))
      await line(page, Number(section.id.slice(5))).press("Enter");
    else if (section.id === "initial" || section.id === "relating")
      await button(page, section.id === "initial" ? "Initial figure" : "Relating figure").press("Enter");
    else if (section.id === "alternative") {
      const item = book(page).locator(".change-extra");
      await item.locator("summary").press("Enter");
      assert.equal(await item.locator("p").first().textContent(), section.passages[0].text.replace(/\.(?=[A-Z])/g, ". "));
      assert.equal(await item.locator(".change-rule").textContent(), section.passages[0].rules[0]);
      await item.locator("summary").press("Enter");
      continue;
    }
    const active = book(page).locator(".change-passage");
    assert.equal(await active.locator(".chamber-quote").textContent(), section.passages[0].text);
    if (section.passages[1])
      assert.equal(await active.locator(".change-connection").textContent(), section.passages[1].text);
    await active.locator("summary").press("Enter");
    assert.equal(await active.locator(".change-rule").textContent(), section.passages[0].rules[0]);
    await active.locator("summary").press("Enter");
  }
  await button(page, "Initial figure").press("Enter");
  await line(page, 3).press("Enter");
}

async function reopen(page, chapter) {
  await page.goto(`${base}/#my-fate`);
  await button(page, "Open your Codex").press("Enter");
  await page.locator(".codex-current .ink-caption").getByText("Ko", { exact: true }).waitFor();
  assert.equal(await book(page).count(), 0);
  await button(page, "Next chapter").press("Enter");
  await page.locator(".codex-current .book-changes").waitFor();
  await verify(page, chapter);
}

let context = await launch();
try {
  let page = context.pages()[0];
  await page.goto(`${base}/#my-fate`);
  await page.evaluate(({ key, legacy }) => localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, chapters: [legacy] })), { key, legacy });
  const native = await reading(page);
  await layout(page, "desktop initial figure and active line");
  await capture(page, "desktop", book(page));
  await button(page, "Save chamber chapter to this device").press("Enter");
  await button(page, "Saved to this device").waitFor();
  const raw = await page.evaluate((k) => localStorage.getItem(k), key);
  const stored = JSON.parse(raw);
  assert.equal(stored.schemaVersion, 2);
  assert.deepEqual(stored.chapters[0], legacy);
  assert(!raw.includes(seed));
  assert.doesNotMatch(raw, /"(seed|raw|question|replay|casting|receipt|commentary|token)"/);
  const chapter = stored.chapters[1];
  assert.deepEqual(chapter.snapshot, native.snapshot);
  await verify(page, chapter);
  await context.close();
  context = await launch();
  page = context.pages()[0];
  const requests = [];
  const trackApi = (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  };
  context.on("request", trackApi);
  await reopen(page, chapter);
  assert.deepEqual(requests, []);
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), raw);
  await layout(page, "desktop reopened");
  await page.locator(".codex-current").evaluate((node) => { node.scrollTop = 10; });
  await capture(page, "saved", page.locator(".codex-spread"));
  const settings = await context.newPage();
  await settings.goto("chrome://settings/appearance");
  await settings.locator("#zoomLevel").selectOption({ label: "200%" });
  await settings.close();
  const zoomed = await context.newPage();
  await reopen(zoomed, chapter);
  await layout(zoomed, "reopened at 200% browser zoom");
  assert.equal(layouts.at(-1).dpr, 2 * layouts[0].dpr);
  assert.deepEqual(requests, []);
  context.off("request", trackApi);
  await reading(zoomed);
  await layout(zoomed, "live reading at 200% browser zoom");
  const browser = await chromium.launch();
  try {
    const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const phone = await phoneContext.newPage();
    await reading(phone);
    await button(phone, "Relating figure").press("Enter");
    await layout(phone, "mobile relating figure");
    await capture(phone, "mobile", book(phone));
    await phoneContext.close();

    const motion = await browser.newContext({ viewport: { width: 390, height: 680 },
      isMobile: true, hasTouch: true, reducedMotion: "no-preference",
      recordVideo: { dir: clips, size: { width: 390, height: 680 } } });
    const recording = await motion.newPage();
    await reading(recording);
    await book(recording).evaluate((node) => node.scrollIntoView({ block: "start" }));
    await recording.waitForTimeout(500);
    await button(recording, "Relating figure").press("Enter");
    await recording.waitForTimeout(650);
    await button(recording, "Initial figure").press("Enter");
    await recording.waitForTimeout(650);
    await motion.close();
    const clip = "../screenshots/22-book-of-changes-motion.webm";
    copyFileSync(await recording.video().path(), clip);
    record(clip);
  } finally {
    await browser.close();
  }
  writeFileSync("../evidence/block22-iching-media.json", JSON.stringify({
    synthetic: true, persistentChromeRestart: true, privateInputExclusion: true,
    reopenApiRequests: requests.length, savedCharacters: JSON.stringify(chapter).length, layouts, media,
  }, null, 2) + "\n");
} finally {
  await context.close();
  for (const path of [profile, clips]) rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
