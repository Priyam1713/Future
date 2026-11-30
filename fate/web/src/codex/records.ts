import {
  edition as FUTURE_EDITION,
  isFutureBookmark,
  validateFutureBookmark,
  type FutureBookmark,
} from "../futures/contracts";
import {
  EDITION,
  isBookmark,
  validateBookmark,
  type Bookmark,
} from "../manuscript/contracts";
import {
  SIGN_REFERENCE,
  isSign,
  validateSign,
  type SignSnapshot,
} from "../signs/contracts";
import type { Result } from "../types";
import type { NumberResult } from "../experiences/contracts";
import { DECK } from "../artwork/registry";
import {
  CHAMBER_REFERENCE,
  isChamberSnapshot,
  validChamber,
  type ChamberSnapshot,
  type VedicGeometry,
} from "../chambers/contracts";
import { validNarrative, type Narrative } from "./narrative";
import type { TarotSnapshot } from "../experiences/tarotEdition";
import { tarotStory } from "../experiences/tarotStory";
import { lenormandStory } from "../ritual/lenormandStory";
import { ichingStory } from "../chambers/ichingStory";
import { runeStory } from "../chambers/runeStory";
import { TRANSIT_REFERENCE, type TransitSnapshot } from "../turning/contracts";
import { validTransit } from "../turning/validation";
import {
  RITUAL_REFERENCE,
  isRitualSnapshot,
  validateRitual,
  type RitualSnapshot,
} from "../ritual/contracts";
import {
  BODY_NAMES,
  WESTERN_REFERENCE,
  type WesternSnapshot,
} from "../astrology/contracts";

export const STORAGE_KEY = "fate.codex.v1";
export const REFERENCE = "fate-codex-reference-v1";
export const MAX_CHAPTERS = 50;
const MAX_LENGTH = 65536;
export const JYOTISH_GEOMETRY_REFERENCE = "fate-jyotish-geometry-v1";
export type Snapshot =
  | FutureBookmark
  | Bookmark
  | SignSnapshot
  | RitualSnapshot
  | ChamberSnapshot
  | VedicGeometry
  | TransitSnapshot
  | WesternSnapshot
  | TarotSnapshot
  | {
      oracle: 4;
      profile: "decoz-component-reduction";
      expression: number;
      personalYear: number;
      lifePath: number;
    };
export interface Chapter {
  id: string;
  savedAt: string;
  reference:
    | typeof FUTURE_EDITION
    | typeof EDITION
    | typeof REFERENCE
    | typeof WESTERN_REFERENCE
    | typeof CHAMBER_REFERENCE
    | typeof JYOTISH_GEOMETRY_REFERENCE
    | typeof SIGN_REFERENCE
    | typeof RITUAL_REFERENCE
    | typeof TRANSIT_REFERENCE;
  snapshot: Snapshot;
  narrative?: Narrative;
}
export interface CodexDocument {
  schemaVersion: 1 | 2;
  chapters: Chapter[];
}
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, expected: string[]) {
  return (
    Object.keys(value).length === expected.length &&
    expected.every((k) => Object.hasOwn(value, k))
  );
}
function core(value: unknown) {
  return (
    Number.isInteger(value) &&
    ([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33] as unknown[]).includes(value)
  );
}
export function validSnapshot(s: unknown): s is Snapshot {
  if (!object(s)) return false;
  if (typeof s.oracle === "number" && isFutureBookmark({ oracle: s.oracle }))
    return validateFutureBookmark(s);
  if (typeof s.oracle === "number" && isBookmark({ oracle: s.oracle }))
    return validateBookmark(s);
  if (typeof s.oracle === "number" && isSign({ oracle: s.oracle }))
    return validateSign(s);
  if (typeof s.oracle === "number" && isRitualSnapshot({ oracle: s.oracle }))
    return validateRitual(s);
  if (s.oracle === 2 || s.oracle === 3 || s.oracle === 18 || s.oracle === 19)
    return validChamber(s);
  if (s.oracle === 1 && s.profile === "turning-sky-v1") return validTransit(s);
  if (s.oracle === 1) {
    const longitude = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 360;
    if (
      !keys(s, [
        "oracle",
        "profile",
        "houses",
        "planets",
        "angles",
        "cusps",
        "aspects",
      ]) ||
      s.profile !== "modern-tropical-v1" ||
      ![
        "whole-sign",
        "equal",
        "porphyry",
        "placidus",
        "regiomontanus",
        "campanus",
      ].includes(String(s.houses))
    )
      return false;
    if (
      !Array.isArray(s.planets) ||
      s.planets.length !== 10 ||
      !s.planets.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          longitude(p[0]) &&
          typeof p[1] === "boolean" &&
          Number.isInteger(p[2]) &&
          p[2] >= 1 &&
          p[2] <= 12,
      )
    )
      return false;
    if (
      !Array.isArray(s.angles) ||
      s.angles.length !== 2 ||
      !s.angles.every(longitude) ||
      !Array.isArray(s.cusps) ||
      s.cusps.length !== 12 ||
      !s.cusps.every(longitude)
    )
      return false;
    return (
      Array.isArray(s.aspects) &&
      s.aspects.length <= 45 &&
      s.aspects.every(
        (a) =>
          object(a) &&
          keys(a, ["bodies", "angle", "separation", "orb"]) &&
          Array.isArray(a.bodies) &&
          a.bodies.length === 2 &&
          a.bodies.every(
            (n) =>
              typeof n === "string" &&
              (BODY_NAMES as readonly string[]).includes(n),
          ) &&
          a.bodies[0] !== a.bodies[1] &&
          [0, 60, 90, 120, 180].includes(Number(a.angle)) &&
          typeof a.angle === "number" &&
          typeof a.separation === "number" &&
          Number.isFinite(a.separation) &&
          a.separation >= 0 &&
          a.separation <= 180 &&
          typeof a.orb === "number" &&
          Number.isFinite(a.orb) &&
          a.orb >= 0 &&
          a.orb <= 8,
      )
    );
  }
  if (s.oracle === 16) {
    if (
      !keys(s, ["oracle", "profile", "spread", "cards"]) ||
      s.profile !== "waite-1922-text-v1" ||
      !Array.isArray(s.cards) ||
      !["one", "three"].includes(String(s.spread)) ||
      s.cards.length !== (s.spread === "one" ? 1 : 3)
    )
      return false;
    return (
      new Set(s.cards.map((c) => (object(c) ? c.id : null))).size ===
        s.cards.length &&
      s.cards.every(
        (c) =>
          object(c) &&
          keys(c, ["id", "orientation"]) &&
          typeof c.id === "string" &&
          Object.hasOwn(DECK.cards, c.id) &&
          ["upright", "reversed"].includes(String(c.orientation)),
      )
    );
  }
  return (
    s.oracle === 4 &&
    keys(s, ["oracle", "profile", "expression", "personalYear", "lifePath"]) &&
    s.profile === "decoz-component-reduction" &&
    core(s.expression) &&
    core(s.lifePath) &&
    Number.isInteger(s.personalYear) &&
    Number(s.personalYear) >= 1 &&
    Number(s.personalYear) <= 9
  );
}
function editionFor(snapshot: Snapshot): Chapter["reference"] {
  if (isFutureBookmark(snapshot)) return FUTURE_EDITION;
  if (isBookmark(snapshot)) return EDITION;
  if (isSign(snapshot)) return SIGN_REFERENCE;
  if (isRitualSnapshot(snapshot)) return RITUAL_REFERENCE;
  if (snapshot.profile === "turning-sky-v1") return TRANSIT_REFERENCE;
  if (snapshot.oracle === 1) return WESTERN_REFERENCE;
  if (snapshot.oracle === 2 && !("sub" in snapshot)) return JYOTISH_GEOMETRY_REFERENCE;
  return isChamberSnapshot(snapshot) ? CHAMBER_REFERENCE : REFERENCE;
}
function narrativeMatches(value: unknown, snapshot: Snapshot): boolean {
  if (snapshot.profile === "turning-sky-v1" || !validNarrative(value, snapshot.oracle)) return false;
  if (snapshot.oracle === 16 || snapshot.oracle === 17 || snapshot.oracle === 18 || snapshot.oracle === 19) {
    const content = (story: Narrative) => story.sections.map(({ id, title, passages }) =>
      [id, title, passages.map((p) => [p.title, p.text, p.coverage, p.rules])]);
    const expected = snapshot.oracle === 16 ? tarotStory(snapshot)
      : snapshot.oracle === 17 ? lenormandStory(snapshot)
        : "figures" in snapshot ? ichingStory(snapshot)
          : "runes" in snapshot ? runeStory(snapshot) : undefined;
    return !!expected && JSON.stringify(content(value)) === JSON.stringify(content(expected));
  }
  if (snapshot.oracle !== 4) return true;
  const [life, expression, , , , cycles] = value.sections;
  return life.passages[0].rules[0] === `decoz.life-path.${snapshot.lifePath}` &&
    cycles.passages[0].rules[0] === `decoz.year.${snapshot.personalYear}` &&
    (expression.passages[0].coverage === "unsupported" ||
      expression.passages[0].rules[0] === `decoz.expression.${snapshot.expression}`);
}
export function validChapter(c: unknown): c is Chapter {
  if (!object(c)) return false;
  const hasNarrative = Object.hasOwn(c, "narrative");
  const snapshot = c.snapshot;
  if (!(object(snapshot) && (hasNarrative && snapshot.oracle === 2
    ? validChamber(snapshot, true)
    : validSnapshot(snapshot)))) return false;
  return (
    keys(c, ["id", "savedAt", "reference", "snapshot", ...(hasNarrative ? ["narrative"] : [])]) &&
    typeof c.id === "string" &&
    /^[a-f0-9-]{36}$/.test(c.id) &&
    typeof c.savedAt === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(c.savedAt) &&
    Number.isFinite(Date.parse(c.savedAt)) &&
    c.reference === editionFor(snapshot as Snapshot) &&
    (!hasNarrative || narrativeMatches(c.narrative, snapshot as Snapshot))
  );
}
export function parseDocument(raw: string | null): CodexDocument {
  if (raw === null) return { schemaVersion: 1, chapters: [] };
  if (raw.length > MAX_LENGTH)
    throw new Error(
      "This Codex exceeds this edition’s safe reading limit. The stored record has been left untouched.",
    );
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error(
      "This device’s Codex could not be read. Its stored record has been left untouched.",
    );
  }
  if (!object(value) || (value.schemaVersion !== 1 && value.schemaVersion !== 2))
    throw new Error(
      "This Codex uses an unavailable version. Its stored record has been left untouched.",
    );
  if (
    !keys(value, ["schemaVersion", "chapters"]) ||
    !Array.isArray(value.chapters) ||
    value.chapters.length > MAX_CHAPTERS ||
    !value.chapters.every(validChapter) ||
    (value.schemaVersion === 1 && value.chapters.some((c) => c.narrative)) ||
    new Set(value.chapters.map((c) => c.id)).size !== value.chapters.length
  )
    throw new Error(
      "This Codex contains an unrecognized chapter or source edition. Its stored record has been left untouched.",
    );
  return value as unknown as CodexDocument;
}
export function readDocument(storage: StoragePort) {
  return parseDocument(storage.getItem(STORAGE_KEY));
}
export function saveChapter(
  storage: StoragePort,
  chapter: Chapter,
): CodexDocument {
  if (!validChapter(chapter))
    throw new Error(
      "This reading cannot be saved in the current Codex edition.",
    );
  const document = readDocument(storage);
  const existing = document.chapters.find((c) => c.id === chapter.id);
  if (existing) {
    const payload = (c: Chapter) => JSON.stringify([c.reference, c.snapshot, c.narrative]);
    if (payload(existing) === payload(chapter)) return document;
    throw new Error("This Codex already contains a different chapter with that identifier.");
  }
  if (document.chapters.length >= MAX_CHAPTERS)
    throw new Error(
      "This edition holds 50 chapters. Export your Codex, then delete a chapter to make room.",
    );
  const next: CodexDocument = {
    schemaVersion: chapter.narrative ? 2 : document.schemaVersion,
    chapters: [...document.chapters, chapter],
  };
  const encoded = JSON.stringify(next);
  if (encoded.length > MAX_LENGTH)
    throw new Error("This Codex is full. Export it before making room.");
  const verified = parseDocument(encoded);
  storage.setItem(STORAGE_KEY, encoded);
  return verified;
}
export function deleteChapter(storage: StoragePort, id: string): CodexDocument {
  const current = readDocument(storage);
  const next: CodexDocument = {
    schemaVersion: current.schemaVersion,
    chapters: current.chapters.filter((c) => c.id !== id),
  };
  if (next.chapters.length) storage.setItem(STORAGE_KEY, JSON.stringify(next));
  else storage.removeItem(STORAGE_KEY);
  return next;
}
export function tarotSnapshot(result: Result): TarotSnapshot {
  return {
    oracle: 16,
    profile: result.profile as "waite-1922-text-v1",
    spread: result.spread as "one" | "three",
    cards: result.readings.map((r) => ({
      id: r.card.id,
      orientation: r.orientation,
    })),
  };
}
export function numberSnapshot(result: NumberResult): Snapshot {
  return {
    oracle: 4,
    profile: result.profile as "decoz-component-reduction",
    expression: result.expression.result!,
    personalYear: result.cycles.year.result!,
    lifePath: result.life_path.result!,
  };
}
const identities = new WeakMap<object, string>();
export function chapterFor(native: object, snapshot: Snapshot, narrative?: Narrative): Chapter {
  let id = identities.get(native);
  if (!id) {
    id = crypto.randomUUID();
    identities.set(native, id);
  }
  return {
    id,
    savedAt: new Date().toISOString(),
    reference: editionFor(snapshot),
    snapshot,
    ...(narrative ? { narrative } : {}),
  };
}
