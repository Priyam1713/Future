// Run from the repository root against a running Palm Lab.
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "../web/node_modules/playwright/index.mjs";

const local = "http://localhost:8014";
const fixture = "workbench/tests/assets/palm-cc0.png";
// A local, visibly three-crease photo can verify the positive path without adding it to Git.
const filmFixture = process.env.FATE_PALM_QA_THREE_LINES;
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
    method: "POST", body: await readFile(filmFixture ?? fixture),
    headers: { Origin: local, "X-Palm-Lab": "1", "X-Palm-View": "reading" },
  });
  assert.equal(expected.status, 200);
  const image = await expected.json();
  assert.equal(image.normalized, undefined);
  assert.deepEqual(Object.keys(image.candidates), filmFixture ? ["heart", "head", "life"] : []);
  if (filmFixture) {
    for (let i = 0; i < 3; i++) {
      const again = await fetch(local + "/inspect", {
        method: "POST", body: await readFile(filmFixture),
        headers: { Origin: local, "X-Palm-Lab": "1", "X-Palm-View": "reading" },
      });
      assert.equal(again.status, 200);
      assert.deepEqual((await again.json()).candidates, image.candidates);
    }
  }
  const extension = (filmFixture ?? fixture).split(".").at(-1).toLowerCase();
  const media = extension === "jpg" ? "jpeg" : extension;
  const cameraPhoto = `data:image/${media};base64,` + (await readFile(filmFixture ?? fixture)).toString("base64");
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 },
      reducedMotion: width === 390 ? "reduce" : "no-preference" });
    const errors = [];
    const posts = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => { if (request.method() === "POST") posts.push(request.url()); });
    await page.addInitScript((url) => {
      navigator.mediaDevices.getUserMedia = async () => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d");
        const feed = canvas.captureStream(30);
        const draw = () => {
          if (feed.getVideoTracks()[0].readyState === "ended") return;
          context.drawImage(image, 0, 0);
          requestAnimationFrame(draw);
        };
        draw();
        return feed;
      };
    }, cameraPhoto);
    await page.goto(local);
    await page.locator("#upload").setInputFiles(filmFixture ?? fixture);
    if (!filmFixture) {
      await page.getByRole("heading", { name: "Reading unavailable" }).waitFor();
      assert.equal(await page.locator("#ink .trace-shape").count(), 0);
      assert.equal(await page.locator("#playback").isVisible(), false);
      assert.deepEqual(posts, [local + "/inspect"]);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`Photo view abstention passed at ${width}px.`);
      continue;
    }
    const trace = page.locator('#ink [data-key="heart"] polyline');
    await trace.waitFor({ state: "attached" });
    const [w, h] = image.metadata.working_size;
    assert.equal(await trace.getAttribute("points"),
      image.candidates.heart.points.map(([x, y]) => [x * w, y * h]).join(" "));
    for (const name of ["head", "life"]) {
      assert.equal(await page.locator(`#ink [data-key="${name}"] polyline`).getAttribute("points"),
        image.candidates[name].points.map(([x, y]) => [x * w, y * h]).join(" "));
    }
    assert.equal(await page.locator("#ink .trace-endpoint").count(), 6);
    assert.equal(await page.locator("#ink .trace-label").count(), 3);
    assert.deepEqual(await page.locator("#ink .trace-label text").allTextContents(),
      ["Heart line", "Head line", "Life line"]);
    if (width === 1280) {
      await page.waitForFunction(() => {
        const line = document.querySelector('#ink [data-key="heart"] polyline');
        const offset = Number(line.style.strokeDashoffset);
        return offset > 0 && offset < 1;
      });
      assert.equal(await page.locator('#ink .trace-label[data-state="active"] text').textContent(), "Heart line");
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      const position = await page.locator("#timeline").inputValue();
      await page.waitForTimeout(100);
      assert.equal(await page.locator("#timeline").inputValue(), position);
      await page.getByRole("button", { name: "Play", exact: true }).click();
    }
    await page.getByRole("heading", { name: "Reading from your photo" }).waitFor({ timeout: 15000 });
    assert(await page.locator("#ink").evaluate((ink) => {
      const boxes = [...ink.querySelectorAll(".trace-label rect")].map((rect) => rect.getBBox());
      return [...ink.querySelectorAll(".trace-shape")].every((path) => {
        const length = path.getTotalLength();
        for (let i = 0; i <= 100; i++) {
          const { x, y } = path.getPointAtLength(length * i / 100);
          if (boxes.some((r) => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height)) return false;
        }
        return true;
      });
    }));
    assert.equal(await page.locator("form, dialog").count(), 0);
    assert.equal(await page.locator("#passages section").count(), image.reading.passages.length);
    await page.getByText("Source notes", { exact: true }).click();
    assert.match(await page.locator("#sources").innerText(), /p81/);
    await page.getByRole("button", { name: "See life line on photo" }).click();
    await page.waitForFunction(() => document.querySelector("#shot-title").textContent === "Life line");
    await page.getByRole("button", { name: "Replay", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#shot-title").textContent === "Trace complete");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.getByText("Palm regions", { exact: true }).click();
    await page.getByRole("button", { name: "Venus", exact: true }).click();
    assert.equal(await page.locator("#ink .region-marker").count(), 1);
    await page.locator("#side-upload").setInputFiles(filmFixture);
    await page.getByRole("button", { name: "Side view", exact: true }).waitFor();
    await page.getByText(/still facing the camera/).waitFor();
    assert.equal(await page.locator('#ink [data-key="edge"]').count(), 0);
    await page.getByRole("button", { name: "Front view", exact: true }).click();
    assert.equal(await page.locator('#ink [data-key="head"]').count(), 1);
    await page.getByRole("button", { name: "New photo" }).click();
    assert.equal(await page.locator("#reading").isVisible(), false);
    assert.equal(await page.locator("#photo").getAttribute("src"), null);
    if (width === 390) {
      await page.getByRole("button", { name: "Take a photo" }).click();
      await page.waitForFunction(() => !document.querySelector("#take").disabled);
      const camera = await page.locator("video").evaluateHandle((el) => el.srcObject);
      await page.getByRole("button", { name: "Capture palm" }).click();
      await page.getByRole("heading", { name: "Reading from your photo" }).waitFor();
      assert.equal(await page.locator("#ink .trace-shape").count(), 3);
      assert(await camera.evaluate((stream) => stream.getTracks().every((track) => track.readyState === "ended")));
    }
    assert.deepEqual(posts, Array(width === 390 ? 3 : 2).fill(local + "/inspect"));
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Photo-to-reading journey passed at ${width}px.`);
  }
} finally {
  await browser.close();
}
