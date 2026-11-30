// Run from the repository root against a running Palm Lab.
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "../web/node_modules/playwright/index.mjs";

const local = "http://localhost:8014";
const fixture = "workbench/tests/assets/palm-cc0.png";
const output = "tmp/palm-lab/browser";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const posts = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (request.method() === "POST") posts.push(request.url());
    });
    await page.route("**/*", (route) => route.request().url().startsWith(local) ? route.continue() : route.abort());
    await page.goto(local + "/annotate");
    assert(await page.evaluate(() => isSecureContext));
    assert(await page.locator("#file").isDisabled());
    await page.locator("#consent").check();
    await page.locator("#file").setInputFiles(fixture);
    await page.locator("#review").waitFor();
    assert.equal(await page.locator("#view").inputValue(), "normalized");
    await page.locator("#joints").check();
    await page.locator("#mask").check();
    assert.equal(await page.locator(".joint").count(), 21);
    assert(await page.locator("#mask-image").isVisible());
    await page.locator("#feature").selectOption("life");
    assert(await page.locator(".estimate.selected").isVisible());
    await page.getByRole("button", { name: "Reject candidate" }).click();
    assert.equal(await page.locator(".estimate.selected").count(), 0);
    await page.getByRole("button", { name: "Restore candidate" }).click();
    await page.locator("#draw").check();
    await page.locator("#overlay").press("Enter");
    await page.locator("#overlay").press("Shift+ArrowDown");
    await page.locator("#overlay").press("Enter");
    assert.match(await page.locator("#feature-note").innerText(), /2 human points/);
    await page.locator("#zoom").selectOption("2");
    assert(await page.locator("#viewport").evaluate((el) => el.scrollWidth > el.clientWidth));
    await page.locator("#zoom").selectOption("1");
    await page.locator("#view").selectOption("original");
    assert.equal(await page.locator(".manual.selected").count(), 1);
    assert.equal(await page.locator("#mask-image").isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.screenshot({ path: `${output}/inspect-${width}.png`, fullPage: true });
    await page.locator("#surface").selectOption("palm");
    await page.getByRole("button", { name: "Analyze again" }).click();
    await page.locator("#review").waitFor();
    assert.match(await page.locator("#feature-note").innerText(), /2 human points/);
    await page.locator("#id").fill("photo-a");
    await page.locator("#subject").fill("subject-a");
    const result = page.waitForEvent("download");
    await page.locator("#export").click();
    const exploratory = JSON.parse(await readFile(await (await result).path(), "utf8"));
    assert.equal(exploratory.label_origin, "exploratory-human");
    assert.equal(exploratory.photos[0].features.life.points.length, 2);
    await page.locator("#mode").selectOption("decode");
    await page.locator("#file").setInputFiles(fixture);
    await page.locator("#review").waitFor();
    assert.equal(await page.locator(".estimate, .joint").count(), 0);
    assert(await page.locator("#view").isDisabled());
    await page.locator("#id").fill("photo-a");
    await page.locator("#subject").fill("subject-a");
    await page.locator("#reviewer").fill("blind-reviewer");
    await page.locator("#license").fill("CC0");
    await page.locator("#conditions").fill("diffuse");
    const labelResult = page.waitForEvent("download");
    await page.locator("#export").click();
    const labels = JSON.parse(await readFile(await (await labelResult).path(), "utf8"));
    assert.equal(labels.label_origin, "independent-human");
    assert.equal(labels.photos[0].image_sha256, exploratory.photos[0].image_sha256);
    assert.equal(labels.photos[0].features.life.label, null);
    await page.getByRole("button", { name: "Clear session" }).click();
    assert.equal(await page.locator("#review").isVisible(), false);
    await page.locator("#mode").selectOption("inspect");
    await page.getByRole("button", { name: "Open camera" }).click();
    await page.waitForFunction(() => document.querySelector("video").videoWidth > 0);
    const camera = await page.locator("video").evaluateHandle((el) => el.srcObject);
    await page.getByRole("button", { name: "Take photo" }).click();
    await page.locator("#review").waitFor();
    assert(await camera.evaluate((stream) => stream.getTracks().every((track) => track.readyState === "ended")));
    assert.deepEqual(posts, [local + "/inspect", local + "/inspect", local + "/decode", local + "/inspect"]);
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Palm Lab browser journey passed at ${width}px (synthetic camera).`);
  }
  const rejected = await fetch(local + "/inspect", { method: "POST", body: Buffer.from("test") });
  assert.equal(rejected.status, 403);
  const expected = await fetch(local + "/inspect", {
    method: "POST", body: await readFile(fixture),
    headers: { Origin: local, "X-Palm-Lab": "1", "X-Palm-View": "reading" },
  });
  assert.equal(expected.status, 200);
  const image = await expected.json();
  assert.equal(image.normalized, undefined);
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 },
      reducedMotion: width === 390 ? "reduce" : "no-preference" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(local);
    await page.locator("#upload").setInputFiles(fixture);
    const trace = page.locator('#ink [data-key="life"] polyline');
    await trace.waitFor({ state: "attached" });
    const [w, h] = image.metadata.working_size;
    assert.equal(await trace.getAttribute("points"),
      image.candidates.life.points.map(([x, y]) => [x * w, y * h]).join(" "));
    assert(await page.locator("#ink .ring").count() > 0);
    assert.equal(await trace.evaluate((line) => getComputedStyle(line).animationName), width === 390 ? "none" : "trace");
    const toggle = page.getByRole("button", { name: "Life line", exact: true });
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    await toggle.click();
    await page.getByRole("button", { name: "Replay tracing" }).click();
    await page.screenshot({ path: `${output}/reading-${width}.png`, fullPage: true, animations: "disabled" });
    await page.getByRole("button", { name: "Get my reading" }).click();
    const dialog = page.getByRole("dialog");
    assert(await dialog.isVisible());
    await dialog.getByRole("button", { name: "Open reading" }).click();
    assert.match(await page.locator("#confirm-error").innerText(), /at least one/);
    await dialog.locator('[name="head"]').selectOption("very_sloping");
    const reading = page.waitForResponse((response) => response.url() === local + "/reading");
    await dialog.getByRole("button", { name: "Open reading" }).click();
    const report = await reading;
    assert.deepEqual(report.request().postDataJSON(), { confirmed: true,
      hand: { side: "left", lines: { head: { presence: "present", curvature: "very_sloping" } } } });
    assert.equal(report.status(), 200);
    await page.getByRole("heading", { name: "Patterns in the hand" }).waitFor();
    await page.getByText("Sources and matched details").click();
    assert.match(await page.locator("#sources").innerText(), /pp88-89/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.getByRole("button", { name: "New photo" }).click();
    assert.equal(await page.locator("#reading").isVisible(), false);
    assert.equal(await page.locator("#photo").getAttribute("src"), null);
    if (width === 390) {
      await page.getByRole("button", { name: "Take a photo" }).click();
      await page.waitForFunction(() => !document.querySelector("#take").disabled);
      const camera = await page.locator("video").evaluateHandle((el) => el.srcObject);
      await page.getByRole("button", { name: "Capture palm" }).click();
      await page.waitForFunction(() => !!document.querySelector("#quality").textContent);
      assert(await camera.evaluate((stream) => stream.getTracks().every((track) => track.readyState === "ended")));
    }
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Photo-to-reading journey passed at ${width}px.`);
  }
} finally {
  await browser.close();
}
