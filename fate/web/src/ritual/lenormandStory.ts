import type { Narrative, Passage } from "../codex/narrative";
import { validateRitual, type LenormandNative, type RitualSnapshot } from "./contracts";
import {
  LENORMAND_EDITION, LENORMAND_PROFILE, lenormandLayouts, lenormandProcedure,
  lenormandCard as card, lenormandRule, lenormandSource, ringDirection, starClouds,
} from "./lenormandEdition";

// Short editorial labels for the archived paraphrases, indexed by printed number.
// Conditional and alternative entries keep both sides or use a neutral subject.
const motifs: ReadonlyArray<readonly [string, string]> = [
  ["delayed news", "messages"], ["news under changing circumstances", "messages"],
  ["trade across distance", "trade"], ["prosperity amid discomfort", "trade"],
  ["health and wishes", "circumstance"], ["a change in circumstances", "circumstance"],
  ["deceit and sorrow", "caution"], ["loss and danger", "caution"],
  ["happiness", "affection"], ["danger", "caution"], ["domestic discord", "caution"],
  ["brief hardship or a pleasant journey", "circumstance"], ["kindness in company", "company"],
  ["a question of trust", "caution"], ["fortune or envious company", "circumstance"],
  ["the fortunes of an enterprise", "trade"], ["a change of home", "circumstance"],
  ["loyalty and trust", "company"], ["the prospect of a happy old age", "circumstance"],
  ["the character of company", "company"], ["opposition or support", "company"],
  ["ways around adversity", "caution"], ["loss and possible recovery", "caution"],
  ["joy and union", "affection"], ["the terms of a bond", "affection"],
  ["knowledge kept out of sight", "messages"], ["news from a distance", "messages"],
  ["the question of whose perspective applies", "reference"], ["the question of whose perspective applies", "reference"],
  ["the fortunes of a household", "circumstance"], ["pleasure or sorrow", "circumstance"],
  ["honor or grief", "circumstance"], ["the outcome of a plan", "trade"],
  ["maritime enterprise", "trade"], ["trade and fidelity", "trade"], ["adversity", "caution"],
];

function adjacentCondition(left: number, right: number) {
  if ((left === 16 && right === 6) || (left === 6 && right === 16)) return starClouds;
  if ((left === 25 && [28, 29].includes(right)) || (right === 25 && [28, 29].includes(left))) return ringDirection;
  return undefined;
}

export function lenormandStory(snapshot: RitualSnapshot): Narrative {
  const entries = snapshot.values.map((id) => {
    const c = card(id);
    const [motif, family] = motifs[c.number - 1];
    return { ...c, motif, family };
  });
  const edges = entries.slice(0, -1).map((left, index) => {
    const right = entries[index + 1];
    const condition = adjacentCondition(left.number, right.number);
    const rules = [left.meaning.rule_id, right.meaning.rule_id];
    let text: string;
    if (condition === starClouds) {
      text = left.number === 16
        ? "The Star opens on an enterprise. With Clouds next, changing circumstances sit beside that prospect, leaving its outcome open."
        : "Clouds sets changing circumstances first. The Star shifts the emphasis to an enterprise whose prospects remain open.";
    } else if (condition === ringDirection) {
      text = left.number === 25
        ? `The Ring brings a bond into view before the ${right.name} raises the question of whose perspective could frame it.`
        : `The ${left.name} raises a question of perspective first. The Ring then makes the bond itself the subject.`;
    } else if (left.family === right.family && left.family !== "reference") {
      text = `${left.name} begins this link with ${left.motif}. ${right.name} keeps the subject close and shifts the emphasis to ${right.motif}.`;
    } else if (right.family === "caution") {
      text = `${left.name} sets out ${left.motif}. The next note is caution, with ${right.name} placing ${right.motif} beside it.`;
    } else {
      text = `${left.name} puts ${left.motif} in view. The line turns toward ${right.motif} with ${right.name}.`;
    }
    const passages: Passage[] = [{ title: `${left.name} → ${right.name}`, text, rules, coverage: "compositional" }];
    if (condition) {
      const rule = lenormandRule(condition)!;
      const side = right.number === 25 ? "The Ring sits on page-right in this line." : "The Ring sits on page-left in this line.";
      passages.push({ title: "Historical condition unresolved", coverage: "conditional", rules: [condition],
        text: `${rule.text} ${condition === ringDirection ? side + " " : ""}${rule.exceptions.join(" ")}` });
    }
    return { id: `pair-${index + 1}`, title: `${left.name} → ${right.name}`, passages };
  });

  const focus = entries[0];
  const cardSections = entries.flatMap((entry, index) => {
    const rules = [entry.meaning.rule_id];
    const text = entry.meaning.text;
    const passages: Passage[] = [{ title: entry.name, text, coverage: "direct", rules }];
    if (entry.meaning.context !== "No further condition stated.") {
      passages.push({ title: "Qualifications in the 1903 account", text: entry.meaning.context,
        coverage: "conditional", rules });
    }
    const section = { id: `card-${index + 1}`, title: entry.name, passages };
    return edges[index] ? [section, edges[index]] : [section];
  });
  if (!edges.length) return { technique: 17, edition: LENORMAND_EDITION, sections: cardSections };

  const middle = entries[(entries.length - 1) / 2];
  const last = entries[entries.length - 1];
  const before = entries[(entries.length - 3) / 2];
  const after = entries[(entries.length + 1) / 2];
  const shared = before.family === after.family && before.family !== "reference";
  const centralCondition = adjacentCondition(before.number, middle.number) ?? adjacentCondition(middle.number, after.number);
  const bridge = centralCondition === starClouds
    ? "Where the Star meets Clouds, the enterprise motif is open to changing circumstances."
    : centralCondition === ringDirection
      ? "At the Ring’s link with a person card, the bond comes into view while its point of reference stays open."
      : shared
        ? `${middle.name} interrupts a shared theme of ${before.family} with ${middle.motif}.`
        : `${middle.name} brings ${middle.motif} into the transition from ${before.name} to ${after.name}.`;
  const ending = last.family === "reference"
    ? `${after.name} leaves ${after.motif} in view. The ${last.name} closes on whose perspective might frame the line.`
    : `The final link moves from ${after.motif} toward ${last.motif}.`;
  const text = edges.length === 2
    ? `${focus.name} opens on ${focus.motif}. ${bridge} ${last.name} closes on ${last.motif}.`
    : `${focus.name} opens with ${focus.motif}. ${bridge} ${ending}`;
  return { technique: 17, edition: LENORMAND_EDITION, sections: [
    { id: "overview", title: "The line in order", passages: [
      { title: `${focus.name} → ${last.name}`, text, coverage: "compositional",
        rules: entries.map((entry) => entry.meaning.rule_id) },
    ] },
    ...cardSections,
    { id: "scope", title: "How the line is read", passages: [{
      title: "Scope of the links", coverage: "unsupported", rules: [lenormandProcedure],
      text: "The 1903 witness uses a full-deck layout around a designated person. The small lines compare consecutive cards in draw order. Exact pair doctrines, historical distance and card facing remain undecided here.",
    }] },
  ] };
}

export function matchesLenormand(snapshot: RitualSnapshot, native: LenormandNative | undefined): boolean {
  if (!native || snapshot.oracle !== 17 || !validateRitual(snapshot) ||
      native.technique_id !== 17 || native.profile !== LENORMAND_PROFILE ||
      native.spread !== lenormandLayouts[snapshot.values.length as keyof typeof lenormandLayouts] ||
      native.layout?.order !== "left_to_right" || native.sources?.[0]?.id !== lenormandSource.id ||
      native.sources?.[0]?.edition !== lenormandSource.edition ||
      native.readings?.length !== snapshot.values.length ||
      native.combinations?.length !== snapshot.values.length - 1) return false;
  return snapshot.values.every((id, index) => {
    const pinned = card(id);
    const row = native.readings[index];
    const { meaning } = pinned;
    if (row?.card?.id !== id || row.card.number !== pinned.number || row.card.name !== pinned.name ||
        row.position !== index + 1 || row.orientation !== "upright" ||
        row.card.meaning?.rule_id !== meaning.rule_id || row.card.meaning.text !== meaning.text ||
        row.card.meaning.context !== meaning.context || row.card.meaning.source_id !== meaning.source_id ||
        row.card.meaning.locator !== meaning.locator) return false;
    if (index === snapshot.values.length - 1) return true;
    const next = snapshot.values[index + 1];
    const pair = native.combinations[index];
    const condition = adjacentCondition(pinned.number, card(next).number);
    return pair?.coverage === "compositional" && pair.convention === "editorial_ordered_juxtaposition_v1" &&
      pair.card_ids?.length === 2 && pair.card_ids[0] === id && pair.card_ids[1] === next &&
      pair.direct_pair?.coverage === "unsupported" && pair.direct_conditions?.length === Number(!!condition) &&
      (!condition || (pair.direct_conditions[0]?.rule_id === condition &&
        pair.direct_conditions[0].condition_verified === false));
  });
}
