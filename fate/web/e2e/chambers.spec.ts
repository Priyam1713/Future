import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync } from "node:fs";
import type { JyotishReading } from "../src/chambers/JyotishReading";

type Env = {
  snapshot: any;
  result: any;
  jyotish_reading?: JyotishReading;
};
async function loadRoom(page: Page, room: string) {
  await page.goto("/#" + room);
  await expect(page.locator(".chamber-" + room + " h1")).toBeVisible();
}
async function calculate(page: Page, button: string): Promise<Env> {
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/chambers") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  const native = await response;
  expect(native.ok()).toBeTruthy();
  return native.json();
}
async function birth(page: Page, room: "vedic" | "bazi", date = "1990-07-15", time = "14:30:00") {
  await loadRoom(page, room);
  await page.getByLabel("Date of birth", { exact: true }).fill(date);
  await page.getByLabel("Recorded birth time").fill(time);
  await page.getByLabel("Birth city", { exact: true }).fill("London GB");
  await page.getByRole("button", { name: "Find city", exact: true }).click();
  await page
    .getByRole("button", { name: /^London · GB/ })
    .first()
    .click();
  await page
    .getByLabel("I’ve checked the coordinates and timezone for my birthplace.")
    .check();
  if (room === "vedic")
    await page.getByLabel("Explore periods on this UTC day").fill("2026-11-20");
  return calculate(
    page,
    room === "vedic" ? "Open my sidereal charts" : "Open my Four Pillars",
  );
}
async function save(page: Page, native: Env) {
  expect(
    await page.evaluate(() => localStorage.getItem("fate.codex.v1")),
  ).toBeNull();
  await page
    .getByRole("button", {
      name: "Save chamber chapter to this device",
      exact: true,
    })
    .click();
  const raw = await page.evaluate(() => localStorage.getItem("fate.codex.v1"));
  if (!raw) throw new Error("No explicit chapter saved");
  const document = JSON.parse(raw);
  const { oracle } = native.snapshot;
  const saved = document.chapters[0];
  if (oracle === 2) {
    const { main, sub, year, active, ...geometry } = native.snapshot;
    expect(saved.snapshot).toEqual(geometry);
    expect(saved.reference).toBe("fate-jyotish-geometry-v1");
    expect(saved.narrative.sections.map((section: any) => section.id)).toEqual([
      "lagna", "lunar", "Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Rahu", "Ketu", "periods",
    ]);
    expect(saved.narrative.sections[0].passages[0].text).toBe(native.jyotish_reading!.chapters[0].text);
    expect(saved.narrative.sections.at(-1).passages[0].text).toBe(native.jyotish_reading!.chapters[2].text);
    expect(raw).not.toMatch(/"(main|sub|year|active|start_inclusive_utc|end_exclusive_utc)"/);
    expect(raw).not.toContain(native.jyotish_reading!.timing.target);
  } else {
    expect(saved.snapshot).toEqual(native.snapshot);
    expect(saved.reference).toBe("fate-four-chambers-v1");
  }
  if (oracle === 3) {
    expect(saved.narrative.sections.map((section: any) => section.id)).toEqual(["day-master", "year", "month", "day", "hour"]);
    expect(saved.narrative.sections[0].passages[0].text).toBe(native.result.reading.summary);
    expect(raw).not.toContain(native.result.solar_month.start_inclusive.utc);
    expect(raw).not.toContain(native.result.solar_month.end_exclusive.utc);
  }
  expect(document.schemaVersion).toBe([2, 3, 18, 19].includes(oracle) ? 2 : 1);
  expect(raw).not.toMatch(
    /"(birth|local|zone|latitude|longitude|target|seed|replay|receipt|commentary|casting|question)"/,
  );
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") posts.push(req.url());
  });
  await page
    .getByRole("button", { name: "Open in My Fate", exact: false })
    .click();
  await expect(page.locator(".chamber-folio")).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Open your Codex", exact: true })
    .click();
  await expect(page.locator(".chamber-folio")).toBeVisible();
  const event = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export this chapter", exact: true })
    .click();
  const dl = await event,
    path = await dl.path();
  const { readFile } = await import("node:fs/promises");
  const exported = JSON.parse(await readFile(path!, "utf8"));
  expect(exported.chapters[0].snapshot).toEqual(saved.snapshot);
  expect(exported.chapters[0].narrative).toEqual(saved.narrative);
  expect(exported.chapters[0].source_readings.length).toBeGreaterThan(0);
  if (oracle === 18) {
    const folio = page.locator(".changes-folio");
    expect(saved.narrative.edition).toBe("fate-legge-changes-v1");
    await expect(folio.locator(".change-overview > p").first()).toHaveText(saved.narrative.sections[0].passages[0].text);
    await expect(folio.locator(".chamber-quote")).toHaveText(saved.narrative.sections[1].passages[0].text);
  } else if (oracle === 19) {
    const folio = page.locator(".runes-folio");
    expect(saved.narrative.edition).toBe("fate-elder24-situation-v1");
    await expect(folio.locator(".rune-overview > p")).toHaveText(saved.narrative.sections[0].passages[0].text);
    await expect(folio.locator(".rune-position-copy")).toHaveText(saved.narrative.sections[1].passages[0].text);
  } else if (saved.narrative) {
    const folio = page.locator(".narrative-folio");
    for (const [i, section] of saved.narrative.sections.entries()) {
      await folio.getByRole("combobox", { name: "Reading section", exact: true }).selectOption(String(i));
      await expect(folio.locator(".narrative-passage > p")).toHaveText(
        section.passages.map((passage: any) => passage.text),
      );
    }
    await folio.getByRole("combobox", { name: "Reading section", exact: true }).selectOption("0");
    await folio.getByText("Sources and scope", { exact: true }).click();
    await expect(folio).toContainText(saved.narrative.sections[0].passages[0].rules[0]);
  }
  expect(posts).toEqual([]);
  if (!saved.narrative) writeFileSync(
    `../evidence/block06-privacy-${native.snapshot.oracle}.json`,
    JSON.stringify(
      {
        oracle: native.snapshot.oracle,
        storageBeforeSave: null,
        stored: document,
        exported,
        reopenPostRequests: posts,
      },
      null,
      2,
    ) + "\n",
  );
}
test("Vedic D1 and D9 geometry, birth star and dasha controls round-trip through Codex", async ({
  page,
}) => {
  const native = await birth(page, "vedic");
  const longitudes = () =>
    page
      .locator("[data-graha]")
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((n) => [
            n.getAttribute("data-graha"),
            Number(n.getAttribute("data-longitude")),
          ]),
        ),
      );
  expect(await longitudes()).toEqual(
    Object.fromEntries(
      Object.entries(native.result.planets).map(
        ([name, row]: [string, any]) => [name, row.longitude],
      ),
    ),
  );
  await page.getByRole("button", { name: "D9 · Navamsa", exact: true }).click();
  expect(await longitudes()).toEqual(
    Object.fromEntries(
      Object.entries(native.result.d9.planets).map(
        ([name, row]: [string, any]) => [name, row.longitude_symbolic],
      ),
    ),
  );
  await page
    .getByRole("button", { name: "Reveal my birth star", exact: true })
    .click();
  await expect(page.locator(".moon-mansion")).toContainText(
    native.result.moon_nakshatra.name,
  );
  const sub = native.snapshot.sub.at(-1);
  await page.getByRole("button", { name: sub[0], exact: true }).last().click();
  await expect(page.locator(".dasha-rail .chamber-measure")).toContainText(
    sub[1],
  );
  await save(page, native);
  await page.getByText("Chart illustration", { exact: true }).click();
  await page.getByRole("button", { name: "D9 · Navamsa", exact: true }).click();
  await expect(
    page.locator(".chamber-folio [data-graha=Moon]"),
  ).toHaveAttribute(
    "data-longitude",
    String(native.result.d9.planets.Moon.longitude_symbolic),
  );
});
test("Jade Hall shows native pillar characters, selected stem relationships and sourced Day Master", async ({
  page,
}) => {
  const native = await birth(page, "bazi");
  for (const [name, pillar] of Object.entries(native.result.pillars) as [
    string,
    any,
  ][]) {
    await expect(page.locator('[data-pillar="' + name + '"]')).toHaveAttribute(
      "data-pair",
      String(pillar.sexagenary_index),
    );
    await expect(page.locator('[data-pillar="' + name + '"]')).toContainText(
      pillar.branch.character,
    );
  }
  await expect(page.locator(".jade-reading")).toContainText(
    native.result.reading.day_master.text,
  );
  await page.getByRole("button", { name: /^month pillar/ }).click();
  await expect(page.locator(".jade-reading h3")).toHaveText(
    native.result.pillars.month.ten_god.name,
  );
  const context = page.getByRole("region", { name: "Solar month & pillar relationships" });
  const { start_inclusive: start, end_exclusive: end } = native.result.solar_month;
  await expect(context.locator("time").first()).toHaveAttribute("datetime", start.utc);
  await expect(context.locator("time").last()).toHaveAttribute("datetime", end.utc);
  await expect(context.getByRole("heading", { name: "Visible stems toward the month pillar" })).toBeVisible();
  await expect(context.getByRole("listitem")).toHaveCount(3);
  const dayToMonth = native.result.reading.element_interactions.find(
    (row: any) => row.from_pillar === "day" && row.to_pillar === "month",
  );
  await expect(context.getByRole("listitem").filter({ hasText: /^day/ }))
    .toContainText(dayToMonth.from_element + " → " + dayToMonth.to_element);
  await expect(context.getByRole("link", { name: /Solar term definitions/ })).toBeVisible();
  await expect(context.getByRole("link", { name: /Generating and controlling cycles/ })).toBeVisible();
  await expect(context.getByText(/within two minutes/)).toHaveCount(0);
  await page.getByText("Pillar sources & hidden stems", { exact: true }).click();
  for (const { stem, ten_god } of native.result.pillars.month.hidden_stems) {
    await expect(page.locator(".jade-reading")).toContainText(stem.name + " · " + stem.element + " · " + ten_god.name);
  }
  await save(page, native);
  await expect(page.locator(".narrative-folio .narrative-passage h4")).toContainText(
    native.result.day_master.name,
  );
  await expect(page.locator(".chamber-folio .jade-context")).toHaveCount(0);
});
test("Jade Hall surfaces native sensitivity near the published Li Chun time", async ({ page }) => {
  const native = await birth(page, "bazi", "2026-02-03", "20:02:00");
  expect(native.result.boundary_sensitivity.within_120_seconds_of_jie).toBe(true);
  const context = page.getByRole("region", { name: "Solar month & pillar relationships" });
  await expect(context.getByText(/within two minutes/)).toBeVisible();
  await page.getByRole("button", { name: /^year pillar/ }).click();
  await expect(context.getByRole("heading", { name: "Visible stems toward the year pillar" })).toBeVisible();
  await expect(context.getByRole("listitem")).toHaveCount(3);
  await expect(page.locator(".jade-context")).toBeVisible();
  expect(await context.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});
test("six native coin strokes reveal bottom-up, preserve values, and reopen the relating figure", async ({
  page,
}) => {
  await loadRoom(page, "iching");
  const request = { oracle: 18, seed: "book-of-changes-389" };
  let browserDraws = 0;
  await page.route("**/api/chambers", (route) => {
    browserDraws++;
    return route.continue({ postData: JSON.stringify(request) });
  });
  const native = await calculate(page, "Begin the six-line cast");
  const { calculation, replay } = native.result;
  expect(await page.locator(".change-stroke").evaluateAll((nodes) => nodes.map((el) => el.dataset.line)))
    .toEqual(["6", "5", "4", "3", "2", "1"]);
  for (let i = 0; i < 6; i++) {
    await page
      .getByRole("button", { name: "Reveal line " + (i + 1), exact: true })
      .click();
    await expect(page.locator('[data-line="' + (i + 1) + '"]')).toHaveAttribute(
      "data-value",
      String(calculation.values[i]),
    );
    if (i < 5) await expect(page.locator(".three-coins")).toHaveAttribute(
      "aria-label",
      replay.casting.raw[i]
        .map((bit: number) => (bit ? "Heads" : "Tails"))
        .join(", "),
    );
  }
  await expect(page.locator(".chamber-quote")).toHaveText(
    calculation.initial.judgment.text,
  );
  expect(browserDraws).toBe(1);
  expect(calculation.initial.number).toBe(64);
  const upperChange = page.locator('button[data-line="3"]');
  await expect(upperChange).toHaveAccessibleName(/changing from yin to yang/);
  await upperChange.press("Enter");
  await expect(upperChange).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".chamber-quote")).toHaveText(native.result.changing_line_texts[1].text);
  await page.getByText("Hexagram 64 · line 3 · disputed wording", { exact: true }).press("Enter");
  await expect(page.locator(".change-extra")).toContainText("missing negative");
  await upperChange.press("ArrowDown");
  await expect(page.locator('button[data-line="1"]')).toBeFocused();
  if (calculation.moving_lines.length) {
    await page
      .getByRole("button", { name: "Relating figure", exact: true })
      .click();
    for (const i of calculation.moving_lines) {
      await expect(page.locator('[data-line="' + i + '"]')).toHaveAttribute(
        "data-state",
        calculation.trace[i - 1].resulting_yang ? "yang" : "yin",
      );
    }
    await expect(page.locator(".chamber-quote")).toHaveText(
      calculation.resulting.judgment.text,
    );
  }
  const repeated = await page.request.post("/api/chambers", { data: request });
  expect((await repeated.json()).result).toEqual(native.result);
  await page.getByText("Calculation, conventions & export", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export full native reading", exact: true }).click();
  const { readFile } = await import("node:fs/promises");
  expect(JSON.parse(await readFile((await (await download).path())!, "utf8"))).toEqual(native.result);
  await save(page, native);
  await expect(page.locator(".chamber-folio .change-figure-title")).toContainText(
    calculation.initial.name,
  );
});

test("I Ching opens a complete single-figure reading when all lines are steady", async ({ page }) => {
  await loadRoom(page, "iching");
  await page.route("**/api/chambers", (route) => route.continue({
    postData: JSON.stringify({ oracle: 18, seed: "book-of-changes-22" }),
  }));
  const native = await calculate(page, "Begin the six-line cast");
  expect(native.result.calculation.moving_lines).toEqual([]);
  for (let i = 1; i <= 6; i++) await page.getByRole("button", { name: `Reveal line ${i}`, exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Reading the figure" })).toBeFocused();
  await expect(page.locator(".chamber-quote")).toHaveText(native.result.calculation.initial.judgment.text);
  await expect(page.getByRole("button", { name: "Relating figure" })).toHaveCount(0);
  await expect(page.locator(".change-stroke[aria-pressed]")).toHaveCount(0);
});
test("Elder Futhark stones reveal actual IDs, with history separate from modern prompts", async ({
  page,
}) => {
  await loadRoom(page, "runes");
  await page.getByRole("button", { name: "One rune", exact: true }).click();
  const one = await calculate(page, "Draw the runestones");
  await page.getByRole("button", { name: /Reveal stone 1/ }).click();
  expect(one.snapshot.runes).toHaveLength(1);
  await expect(page.locator(".rune-stone")).toHaveCount(1);
  await expect(page.locator(".rune-position-copy")).toHaveText(one.result.readings[0].rune.composition.reflection);
  await page.getByRole("button", { name: /Start a fresh draw/ }).click();
  await page.getByRole("button", { name: "Three runes", exact: true }).click();
  const request = { oracle: 19, seed: "clearing-23-13", spread: "three" };
  let requests = 0;
  await page.route("**/api/chambers", (route) => {
    requests++;
    return route.continue({ postData: JSON.stringify(request) });
  });
  const three = await calculate(page, "Draw the runestones");
  for (let i = 0; i < 3; i++) {
    await page
      .getByRole("button", { name: new RegExp("Reveal stone " + (i + 1)) })
      .click();
    const r = three.result.readings[i];
    await expect(page.locator(".rune-stone").nth(i)).toHaveAttribute(
      "data-rune",
      r.rune.id,
    );
    await expect(page.locator(".rune-active h3")).toHaveText(r.rune.name);
    await expect(page.locator(".rune-role")).toContainText(r.position.label);
    await expect(page.locator(".rune-stone").nth(i)).toHaveAttribute("data-codepoint", r.rune.codepoint);
    await expect(page.locator(".rune-incision").nth(i)).toHaveText(r.rune.glyph);
  }
  expect(requests).toBe(1);
  await expect(page.locator(".rune-links")).toContainText("movement and restraint");
  await expect(page.locator(".rune-association")).toHaveText("Literal name association unresolved.");
  await page.getByRole("button", { name: "Use text labels", exact: true }).press("Enter");
  await expect(page.locator(".rune-incision").last()).toHaveText("[z]");
  await expect(page.getByRole("button", { name: /Explore Algiz, Reflection, transliteration z/ })).toHaveAttribute("aria-pressed", "true");
  await page
    .getByText("Historical and linguistic evidence", { exact: true })
    .click();
  await expect(page.locator(".rune-reading details a").first()).toBeVisible();
  await expect(page.locator(".rune-evidence").last()).toContainText("Later Futhorc context.");
  const replay = await page.request.post("/api/chambers", { data: request });
  expect((await replay.json()).result).toEqual(three.result);
  await page.getByText("Calculation, conventions & export", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export full native reading", exact: true }).click();
  const { readFile } = await import("node:fs/promises");
  expect(JSON.parse(await readFile((await (await download).path())!, "utf8"))).toEqual(three.result);
  await save(page, three);
  await expect(page.locator(".chamber-folio [data-rune]")).toHaveCount(3);
});
test("chambers fit small screens, support reduced motion and declare accessible reading controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 740 });
  for (const room of ["vedic", "bazi", "iching", "runes"] as const) {
    if (room === "vedic" || room === "bazi") await birth(page, room);
    else {
      await loadRoom(page, room);
      await calculate(
        page,
        room === "iching" ? "Begin the six-line cast" : "Draw the runestones",
      );
    }
    const section = page.locator(".chamber-result");
    await expect(section).toBeVisible();
    expect(
      await page.locator(".chamber-room").getAttribute("data-motion"),
    ).toBe("still");
    expect(
      await section.evaluate(
        (e) => e.scrollWidth <= Math.ceil(e.getBoundingClientRect().width),
      ),
    ).toBeTruthy();
    const audit = await new AxeBuilder({ page })
      .include(".chamber-room")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      audit.violations.map((x) => [x.id, x.nodes.map((n) => n.target)]),
    ).toEqual([]);
  }
});

test("Jyotish compares the selected graha and exposes the exact native boundaries and source rules", async ({page}) => {
  const data = await birth(page, "vedic");
  const reader = page.getByRole("region", {name: "Jyotish reading"});
  if (!data.jyotish_reading) throw new Error("Missing the Jyotish reading");
  await expect(reader).toContainText(data.jyotish_reading.lagna_lord);
  await reader.getByText("Sources and scope", {exact: true}).click();
  await expect(reader).toContainText("fate.jyotish.v1.lagna-lord");
  await page.getByRole("group", {name: "Explore the nine grahas"}).getByRole("button", {name: "Saturn"}).press("Enter");
  await page.getByRole("button", {name: "D9 · Navamsa"}).press("Enter");
  await expect(page.locator("[data-graha=Saturn]")).toHaveAttribute("data-selected", "true");
  await expect(page.locator(".jyotish-pair")).toContainText(data.result.d9.planets.Saturn.sign);
  const timeline = page.getByRole("region", {name: "Vimshottari timeline"});
  const period = data.result.vimshottari.current.antardasha;
  await expect(timeline.locator(".chamber-measure time").first()).toHaveAttribute("datetime", period.start_inclusive_utc);
  await expect(timeline.locator(".chamber-measure time").last()).toHaveAttribute("datetime", period.end_exclusive_utc);
  await timeline.getByText("Upcoming main periods and subdivisions", {exact: true}).click();
  await timeline.getByLabel("Choose an upcoming period").selectOption("sub:0");
  await expect(timeline.locator("details[open] time").last()).toHaveAttribute("datetime", data.result.vimshottari.upcoming.antardashas[0].end_exclusive_utc);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({width, height: 900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});
