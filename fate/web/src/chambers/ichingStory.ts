import type { Narrative, Passage, ReadingSection } from "../codex/narrative";
import { validChamber, type CoinSnapshot } from "./contracts";
import {
  alternate64, figureTrigrams, ICHING_EDITION, ICHING_POLICY, ICHING_PROFILE,
  ichingFigure, ichingSource, isMoving, line3Dispute, type IChingText, type IChingVariant,
} from "./ichingEdition";

// Editorial précis of the pinned judgments in King Wen order.
const themes = [
  "originating strength held firm", "steadiness that follows a lead", "difficult beginnings and measured advance",
  "sincere inquiry and instruction", "steadiness before a crossing", "contention checked by caution",
  "experienced leadership and discipline", "the terms of a durable alliance", "clouds gathering before rain",
  "a careful step beside danger", "the little departing as the great arrives", "understanding breaking down",
  "fellowship beyond familiar ground", "conditions for great progress", "humility in an undertaking",
  "setting a collective effort in motion", "following with steadiness", "repair around a turning point",
  "progress with a later warning", "sincerity before an offering", "progress through constraint",
  "free course within a modest role", "holding back from movement", "a return to the proper course",
  "correct action before advance", "steadiness and service beyond the household", "the choice of what to nourish",
  "a weakened beam and a need for movement", "sincerity put into action", "firmness tempered by docility",
  "a bond subject to conditions", "continuity through steady movement", "progress with a narrow margin",
  "strength held to a firm course", "recognition for securing tranquility", "steadiness in a difficult position",
  "order within the household", "success confined to small matters", "obstruction and seeking assistance",
  "returning or acting promptly as circumstances require", "sincerity in a modest offering",
  "room to move and cross", "an open declaration with restraint", "a bold encounter with a warning about union",
  "gathering in the ancestral temple", "advancing to meet assistance", "steadiness when words carry little weight",
  "drawing from a shared well", "change recognized after the fact", "conditions for development",
  "keeping hold through a shock", "repose in the midst of activity", "a union requiring steadiness",
  "a warning against action", "fullness figured as the noonday sun", "a traveler’s modest progress",
  "small gains and room to advance", "progress with steady conduct", "a crossing and a return to the temple",
  "the limits of severe regulations", "sincerity and readiness to cross", "small affairs and a descending bird",
  "a sound beginning with possible disorder", "a crossing still unfinished",
];
const lineVocabulary = [
  ["crossing and water", /\b(cross(?:ing|ed)?|stream|river|water|ford|well)\b/i],
  ["restraint and pause", /\b(wait(?:ing|s|ed)?|rest(?:ing|s|ed)?|withdraw(?:al|s|n)?|restrain(?:t|ed|s)?|stop(?:s|ped)?|retire(?:d|s)?)\b/i],
  ["movement or return", /\b(journey|return(?:s|ed|ing)?|advance(?:s|d)?|advanc(?:ing|ement)|going|travel(?:ler|ing)?)\b/i],
  ["hazard and difficulty", /\b(danger(?:ous)?|peril|difficulty|difficulties|evil|misfortune|distress)\b/i],
  ["kinship and fellowship", /\b(friend(?:s|ship)?|family|brother(?:s)?|wife|husband|marriage|union)\b/i],
  ["ritual and offering", /\b(offering(?:s)?|temple|sacrifice(?:s)?|worship(?:per)?)\b/i],
  ["speech and dispute", /\b(words|speech|contention|dispute|speak(?:s|ing)?)\b/i],
  ["food and provision", /\b(food|grain|nourish(?:ing|ment)?|eat(?:s|ing)?|wine)\b/i],
] as const;

function direct(title: string, passage: IChingText): Passage {
  return { title, text: passage.text, coverage: "direct", rules: [passage.rule_id] };
}

export function ichingStory(snapshot: CoinSnapshot): Narrative {
  const [initial, relating] = snapshot.figures.map(ichingFigure);
  const from = themes[initial.number - 1], to = themes[relating.number - 1];
  const lines = snapshot.values.flatMap((value, index) => {
    if (!isMoving(value)) return [];
    const source = initial.lines[index];
    return [{ source, position: index + 1, value,
      topics: lineVocabulary.filter(([, expression]) => expression.test(source.text)).map(([topic]) => topic) }];
  });
  const sections: ReadingSection[] = [
    { id: "initial", title: `${initial.number} · ${initial.name}`, passages: [direct("Legge’s initial judgment", initial.judgment)] },
  ];
  const sourceRules = [initial.judgment.rule_id];
  let overview = `${initial.name} holds the cast in ${from}. All six strokes retain their form, so its judgment stands as a single reading.`;
  if (lines.length) {
    sourceRules.push(...lines.map(({ source }) => source.rule_id), relating.judgment.rule_id);
    const [lower, upper] = [lines.filter(({ position }) => position <= 3), lines.filter(({ position }) => position > 3)];
    const numbers = lines.map(({ position }) => position);
    const positions = numbers.length === 1 ? String(numbers[0])
      : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
    const setting = lower.length && upper.length ? "across both trigrams" : lower.length ? "in the lower trigram" : "in the upper trigram";
    const topics = lineVocabulary.map(([topic]) => ({ topic, occurrences: lines.filter((line) => line.topics.includes(topic)).length }))
      .filter(({ occurrences }) => occurrences > 0);
    const recurring = topics.filter(({ occurrences }) => occurrences >= 2).map(({ topic }) => topic);
    const emphasis = recurring.length
      ? `The language of ${recurring.slice(0, 2).join(" alongside ")} recurs in the moving passages.`
      : topics.length ? `The moving passages bring in ${topics.slice(0, 2).map(({ topic }) => topic).join(" alongside ")}.` : "";
    const pivot = lines.length === 1
      ? `Line ${positions} makes the single turn ${setting}.`
      : lines.length === 6 ? "Every stroke changes across both trigrams."
        : `The turns at lines ${positions} fall ${setting}.`;
    overview = `${initial.name} begins with ${from}. ${pivot}${emphasis ? " " + emphasis : ""} Set those passages alongside ${to} in ${relating.name}.`;
    for (const { source, position, value, topics } of lines) {
      const title = `Changing line ${position}`;
      const polarity = value === 6 ? "yin to yang" : "yang to yin";
      const connection = topics.length
        ? `This passage puts ${topics.slice(0, 2).join(" alongside ")} into the foreground. The relating judgment turns the emphasis toward ${to}.`
        : `The turn from ${polarity} at line ${position} places this passage between ${from} in the initial figure and ${to} in the relating figure.`;
      sections.push({ id: `line-${position}`, title, passages: [
        direct("Legge’s line passage", source),
        { title: "Reading the connection", text: connection, coverage: "compositional",
          rules: [source.rule_id, initial.judgment.rule_id, relating.judgment.rule_id] },
      ] });
    }
    if (lines.length === 6 && initial.special_all_changing) {
      const passage = initial.special_all_changing;
      sections.push({ id: "special", title: "All six lines change", passages: [direct("Legge’s additional passage", passage)] });
    }
    sections.push({ id: "relating", title: `${relating.number} · ${relating.name}`, passages: [direct("Legge’s relating judgment", relating.judgment)] });
  }
  if (initial.number === 64 || relating.number === 64) {
    sections.push({ id: "alternative", title: "Hexagram 64 · line 3", passages: [
      { title: "Unresolved textual alternative", text: line3Dispute.text, coverage: "conditional", rules: [alternate64] },
    ] });
  }
  return { technique: 18, edition: ICHING_EDITION, sections: [
    { id: "overview", title: lines.length ? "Reading the change" : "Reading the figure",
      passages: [{ title: "Editorial composition", text: overview, coverage: "compositional", rules: sourceRules }] },
    ...sections,
  ] };
}

type NativeFigure = { id: string; number: number; name: string; pattern_bottom_to_top: number[];
  judgment: IChingText; trigrams: { id: string; role: string; pattern_bottom_to_top: number[] }[] };
export type IChingNative = {
  technique_id: 18; profile: string; reading_policy: { id: string }; source: { id: string; edition: string };
  calculation: {
    values: number[]; line_order: string; moving_lines: number[]; initial: NativeFigure; resulting: NativeFigure;
    trace: { position: number; value: number; moving: boolean; initial_yang: boolean; resulting_yang: boolean }[];
  };
  changing_line_texts: (IChingText & { position: number })[];
  special_all_changing: IChingText | null;
  variants: IChingVariant[];
};

const sameText = (row: IChingText | null | undefined, pinned: IChingText | null) =>
  pinned === null ? row === null : row?.rule_id === pinned.rule_id && row.source_id === pinned.source_id &&
    row.locator === pinned.locator && row.text === pinned.text && row.version === pinned.version;
const sameArray = (row: unknown, pinned: readonly number[]) =>
  Array.isArray(row) && row.length === pinned.length && pinned.every((value, i) => row[i] === value);

export function matchesIChing(snapshot: CoinSnapshot, report: IChingNative | undefined) {
  if (!report || !validChamber(snapshot) || report.technique_id !== 18 || report.profile !== ICHING_PROFILE ||
      report.reading_policy?.id !== ICHING_POLICY || report.source?.id !== ichingSource.id ||
      report.source.edition !== ichingSource.edition) return false;
  const c = report.calculation;
  const [initial, relating] = snapshot.figures.map(ichingFigure);
  const positions = snapshot.values.flatMap((value, i) => isMoving(value) ? [i + 1] : []);
  const variants = initial.number === 64 || relating.number === 64 ? [line3Dispute] : [];
  return c?.line_order === "bottom_to_top" && sameArray(c.values, snapshot.values) && sameArray(c.moving_lines, positions) &&
    [c.initial, c.resulting].every((row, i) => {
      const pinned = i === 0 ? initial : relating;
      const pattern = pinned.pattern_bottom_to_top;
      return row?.number === pinned.number && row.id === pinned.id && row.name === pinned.name &&
        sameArray(row.pattern_bottom_to_top, pattern) && sameText(row.judgment, pinned.judgment) &&
        row.trigrams?.length === 2 && figureTrigrams(pattern).every((trigram, j) =>
          row.trigrams[j]?.role === (j === 0 ? "lower" : "upper") && row.trigrams[j].id === trigram.id &&
          sameArray(row.trigrams[j].pattern_bottom_to_top, pattern.slice(j * 3, j * 3 + 3)));
    }) &&
    c.trace?.length === 6 && c.trace.every((row, i) => row?.position === i + 1 && row.value === snapshot.values[i] &&
      row.moving === isMoving(row.value) && row.initial_yang === !!initial.pattern_bottom_to_top[i] &&
      row.resulting_yang === !!relating.pattern_bottom_to_top[i]) &&
    report.changing_line_texts?.length === positions.length && positions.every((position, i) =>
      report.changing_line_texts[i]?.position === position && sameText(report.changing_line_texts[i], initial.lines[position - 1])) &&
    sameText(report.special_all_changing, positions.length === 6 ? initial.special_all_changing : null) &&
    report.variants?.length === variants.length && variants.every((variant, i) => {
      const item = report.variants[i];
      return item?.text === variant.text && item.locator === variant.locator && item.source_id === variant.source_id &&
        item.kind === variant.kind && item.automatic_reconciliation === false;
    });
}
