import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.FATE_CAPTURE_URL ?? "http://127.0.0.1:8010";
const key = "fate.codex.v1";
const seed = "clearing-23-13";
const profile = mkdtempSync(join(tmpdir(), "fate-runes-"));
const clips = mkdtempSync(join(tmpdir(), "fate-rune-clips-"));
const launch = () => chromium.launchPersistentContext(profile, {
  channel: "chrome", headless: true, viewport: null, reducedMotion: "reduce",
  args: ["--window-size=1440,1000"],
});
const legacy = {
  id: "10000000-0000-4000-8000-000000000004", savedAt: "2026-11-19T02:00:00.000Z",
  reference: "fate-four-chambers-v1",
  snapshot: { oracle: 19, profile: "elder24-page-facts-snapshot-v1", runes: ["rune-01"] },
};
const media = [], layouts = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const reading = (page) => page.locator(".connected-runes");
function record(file) {
  media.push({ path: file.replace("../", "fate/"), sha256: createHash("sha256").update(readFileSync(file)).digest("hex") });
}
async function capture(page, label, anchor) {
  await anchor.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => document.fonts.ready);
  const file = `../screenshots/23-runestone-clearing-${label}.png`;
  await page.screenshot({ path: file, scale: "css", animations: "disabled" });
  record(file);
}
async function layout(page, label) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), []);
  const viewport = await page.evaluate(() => ({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth, dpr: devicePixelRatio,
  }));
  assert(viewport.scrollWidth <= viewport.width);
  await reading(page).locator(".rune-bed").evaluate((board) => {
    if (board.scrollWidth > board.clientWidth + 1) throw new Error("Runestones exceed the board");
  });
  layouts.push({ label, ...viewport, violations: axe.violations.length });
}
async function draw(page) {
  await page.goto(`${base}/#runes`);
  await page.route("**/api/chambers", (route) =>
    route.continue({ postData: JSON.stringify({ oracle: 19, spread: "three", seed }) }));
  const pending = page.waitForResponse("**/api/chambers");
  await button(page, "Draw the runestones").press("Enter");
  const native = await (await pending).json();
  await reading(page).waitFor();
  return native;
}
async function turn(page, delay = 0) {
  for (const [i, role] of ["Situation", "Challenge", "Reflection"].entries()) {
    await button(page, `Reveal stone ${i + 1}, ${role}`).press("Enter");
    if (delay) await page.waitForTimeout(delay);
  }
}
async function verify(page, chapter) {
  const view = reading(page), sections = chapter.narrative.sections;
  assert.equal(await view.locator(".rune-overview > p").textContent(), sections[0].passages[0].text);
  assert.deepEqual(await view.locator(".rune-stone").evaluateAll((nodes) => nodes.map(({ dataset }) => dataset.rune)),
    chapter.snapshot.runes);
  const selected = view.locator(".rune-active");
  for (const [i, section] of sections.slice(1, 4).entries()) {
    await view.locator(".rune-stone").nth(i).press("Enter");
    assert.equal(await selected.locator(".rune-position-copy").textContent(), section.passages[0].text);
    await selected.locator("summary").press("Enter");
    assert.deepEqual(await selected.locator(".rune-evidence > p:first-of-type").allTextContents(), section.passages.slice(1).map(({ text }) => text));
    assert.deepEqual(await selected.locator(".rune-evidence small").allTextContents(), section.passages.slice(1).map(({ rules }) => rules[0]));
    await selected.locator("summary").press("Enter");
  }
  assert.deepEqual(await view.locator(".rune-links > p").allTextContents(), sections[4].passages.map(({ title, text }) => title + text));
  assert.equal(await view.locator(".rune-close > p").textContent(), sections[5].passages[0].text);
}
async function reopen(page, chapter) {
  await page.goto(`${base}/#my-fate`);
  await button(page, "Open your Codex").press("Enter");
  await page.locator(".codex-current .rune-reading").getByRole("heading", { name: "Fehu", exact: true }).waitFor();
  assert.equal(await reading(page).count(), 0);
  await button(page, "Next chapter").press("Enter");
  await reading(page).waitFor();
  await verify(page, chapter);
}

let context = await launch();
try {
  let page = context.pages()[0];
  await page.goto(`${base}/#my-fate`);
  await page.evaluate(({ key, legacy }) => localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, chapters: [legacy] })), { key, legacy });
  const native = await draw(page);
  await turn(page);
  await layout(page, "desktop connected reading");
  await capture(page, "desktop", reading(page));
  await button(page, "Save chamber chapter to this device").press("Enter");
  await button(page, "Saved to this device").waitFor();
  const raw = await page.evaluate((k) => localStorage.getItem(k), key);
  const document = JSON.parse(raw);
  assert.equal(document.schemaVersion, 2);
  assert.deepEqual(document.chapters[0], legacy);
  assert(!raw.includes(seed));
  assert.doesNotMatch(raw, /"(seed|raw|question|replay|casting|receipt|commentary|token)"/);
  const chapter = document.chapters[1];
  assert.deepEqual(chapter.snapshot, native.snapshot);
  await verify(page, chapter);
  await context.close();
  context = await launch();
  page = context.pages()[0];
  const requests = [];
  const trace = (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  };
  context.on("request", trace);
  await reopen(page, chapter);
  assert.deepEqual(requests, []);
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), raw);
  await layout(page, "desktop reopened");
  await page.locator(".codex-current").evaluate((node) => { node.scrollTop = 25; });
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
  context.off("request", trace);
  await draw(zoomed);
  await turn(zoomed);
  await layout(zoomed, "live at 200% browser zoom");
  const browser = await chromium.launch();
  try {
    const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const phone = await phoneContext.newPage();
    await draw(phone);
    await turn(phone);
    await layout(phone, "mobile connected reading");
    await capture(phone, "mobile", reading(phone));
    await button(phone, "Use text labels").press("Enter");
    assert.deepEqual(await reading(phone).locator(".rune-incision").allTextContents(), ["[r]", "[m]", "[z]"]);
    await layout(phone, "mobile fallback");
    await phoneContext.close();
    const motion = await browser.newContext({ viewport: { width: 390, height: 680 },
      isMobile: true, hasTouch: true, reducedMotion: "no-preference",
      recordVideo: { dir: clips, size: { width: 390, height: 680 } } });
    const recording = await motion.newPage();
    await draw(recording);
    await turn(recording, 400);
    await reading(recording).locator(".rune-stone").first().press("Enter");
    await recording.waitForTimeout(500);
    await motion.close();
    const clip = "../screenshots/23-runestone-clearing-motion.webm";
    copyFileSync(await recording.video().path(), clip);
    record(clip);
  } finally {
    await browser.close();
  }
  writeFileSync("../evidence/block23-runes-media.json", JSON.stringify({
    synthetic: true, persistentChromeRestart: true, privateInputExclusion: true,
    reopenApiRequests: requests.length, savedCharacters: JSON.stringify(chapter).length, layouts, media,
  }, null, 2) + "\n");
} finally {
  await context.close();
  for (const path of [profile, clips]) rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
