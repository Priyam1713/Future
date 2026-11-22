import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.FATE_CAPTURE_URL ?? "http://127.0.0.1:8010";
const seed = "living-sequence-35";
const key = "fate.codex.v1";
const profile = mkdtempSync(join(tmpdir(), "fate-living-sequence-"));
const launch = () => chromium.launchPersistentContext(profile, {
  channel: "chrome", headless: true, viewport: null, reducedMotion: "reduce",
  args: ["--window-size=1440,1000"],
});
const legacy = {
  id: "10000000-0000-4000-8000-000000000002", savedAt: "2026-11-19T02:00:00.000Z",
  reference: "fate-ritual-wing-v1",
  snapshot: { oracle: 17, profile: "lenormand-evening-world-1903-text-v1", values: ["lenormand-01"] },
};
const media = [];
const layouts = [];
const sequence = (page) => page.locator(".living-sequence");
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page) => button(page, "Read link Star to Clouds");

async function capture(page, label, anchor) {
  await anchor.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.evaluate(() => document.activeElement?.blur());
  await sequence(page).locator("img").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
  await page.evaluate(() => document.fonts.ready);
  const file = `../screenshots/21-living-sequence-${label}.png`;
  await page.screenshot({ path: file, scale: "css", animations: "disabled" });
  media.push({ path: file.replace("../", "fate/"),
    sha256: createHash("sha256").update(readFileSync(file)).digest("hex") });
}

async function layout(page, label) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), []);
  const dimensions = await page.evaluate(() => ({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth, dpr: devicePixelRatio,
  }));
  assert(dimensions.scrollWidth <= dimensions.width);
  const selectedInView = await link(page).evaluate((control) => {
    const rail = control.closest(".sequence-rail").getBoundingClientRect();
    const start = control.previousElementSibling.getBoundingClientRect().left;
    const end = control.nextElementSibling.getBoundingClientRect().right;
    return start >= rail.left - 1 && end <= rail.right + 1;
  });
  assert(selectedInView);
  layouts.push({ label, ...dimensions, violations: axe.violations.length });
}

async function reading(page) {
  await page.goto(`${base}/#oracle`);
  await page.route("**/api/ritual-wing", (route) => route.continue({
    postData: JSON.stringify({ oracle: 17, input: { ...route.request().postDataJSON().input, seed } }),
  }));
  await button(page, "Five").press("Enter");
  const pending = page.waitForResponse("**/api/ritual-wing");
  await button(page, "Draw the oracle cards").press("Enter");
  const native = await (await pending).json();
  await button(page, "Reveal the full line").press("Enter");
  await link(page).press("Enter");
  return native;
}

async function verify(page, chapter) {
  const [overview, ...sections] = chapter.narrative.sections;
  assert.equal(await sequence(page).locator(".sequence-overview > p").textContent(), overview.passages[0].text);
  const controls = await sequence(page).locator(".sequence-rail button").all();
  const active = sequence(page).locator(".sequence-inspector");
  assert.deepEqual(await sequence(page).locator(".sequence-card").evaluateAll((nodes) => nodes.map((node) => node.dataset.card)),
    chapter.snapshot.values);
  for (const [index, section] of sections.slice(0, -1).entries()) {
    const control = controls[index];
    assert.equal(await control.getAttribute("data-section"), section.id);
    await control.press("Enter");
    assert.equal(await control.getAttribute("aria-pressed"), "true");
    assert.equal(await active.locator(".sequence-passage").textContent(), section.passages[0].text);
    await active.getByText("Source and qualifications", { exact: true }).press("Enter");
    for (const rule of new Set(section.passages.flatMap(({ rules }) => rules)))
      assert((await active.locator(".sequence-rule").allTextContents()).includes(rule));
    if (section.passages[1]) assert.equal(await active.locator(".sequence-note").textContent(),
      section.passages[1].text.replace(/([,;])(?=\S)/g, "$1 "));
    await active.getByText("Source and qualifications", { exact: true }).press("Enter");
  }
  await link(page).press("Enter");
}

async function reopen(page, chapter) {
  await page.goto(`${base}/#my-fate`);
  await button(page, "Open your Codex").press("Enter");
  await page.locator(".codex-current").getByRole("heading", { name: "Cavalier", exact: true }).first().waitFor();
  assert.equal(await sequence(page).count(), 0);
  await button(page, "Next chapter").press("Enter");
  await page.locator(".codex-current .living-sequence").waitFor();
  await verify(page, chapter);
}

let context = await launch();
try {
  let page = context.pages()[0];
  await page.goto(`${base}/#my-fate`);
  await page.evaluate(({ key, legacy }) => localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, chapters: [legacy] })), { key, legacy });
  const native = await reading(page);
  await layout(page, "desktop reading");
  await capture(page, "desktop", sequence(page));
  await button(page, "Save ritual chapter to this device").press("Enter");
  await button(page, "Saved to this device").waitFor();
  const raw = await page.evaluate((key) => localStorage.getItem(key), key);
  const stored = JSON.parse(raw);
  assert.equal(stored.schemaVersion, 2);
  assert.deepEqual(stored.chapters[0], legacy);
  assert(!raw.includes(seed));
  assert.doesNotMatch(raw, /"(seed|replay|question|session|provider|native)"/);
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
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), raw);
  await layout(page, "desktop reopened");
  await page.locator(".codex-current").evaluate((chapter) => { chapter.scrollTop = 13; });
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
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const phone = await mobile.newPage();
    await reading(phone);
    await layout(phone, "mobile reading");
    await capture(phone, "mobile", sequence(phone));
  } finally {
    await browser.close();
  }
  writeFileSync("../evidence/block21-lenormand-media.json", JSON.stringify({
    synthetic: true, persistentChromeRestart: true, privateInputExclusion: true,
    reopenApiRequests: requests.length, savedCharacters: JSON.stringify(chapter).length, layouts, media,
  }, null, 2) + "\n");
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
