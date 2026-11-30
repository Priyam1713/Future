import type { Narrative, Passage } from "../codex/narrative";
import { validChamber, type RuneSnapshot } from "./contracts";
import { editorialRule, glyphRule, poemRule, RUNE_EDITION, RUNE_PROFILE, runePositions,
  runeRule, runeSources, runestone, runeVariants } from "./runeEdition";

type Rune = ReturnType<typeof runestone>;
const families: Record<string, readonly number[]> = {
  reciprocity: [1, 7, 19, 23],
  movement: [5, 17, 19, 21],
  restraint: [2, 3, 10, 11, 15],
  visibility: [6, 16, 24],
  continuity: [12, 13, 18, 22],
};
const concerns = [
  "what can be shared", "how much strength to use", "where force meets careful contact",
  "what speech carries from the past", "preparing to move", "what can be made clearer",
  "how to give and receive", "what is enough", "how to respond to exposure",
  "what a constraint makes essential", "where to pause", "what takes steady work",
  "what can endure through uncertainty", "how to share play amid uncertainty",
  "setting a careful boundary amid uncertainty", "what can be brought into view", "where to commit",
  "what needs care to grow", "moving in concert", "what people can manage together",
  "adjusting to changing conditions", "what an inherited story carries forward",
  "how to care for what belongs to a place", "what becomes visible in an ordinary day",
];

function connection(a: Rune, b: Rune) {
  const shares = Object.entries(families).find(([, positions]) => positions.includes(a.position) && positions.includes(b.position));
  if (shares) return `There is a thread of ${shares[0]} between ${a.name} and ${b.name}. The first puts the emphasis on ${concerns[a.position - 1]}. The second asks about ${concerns[b.position - 1]}.`;
  const opposing = families.movement.includes(a.position) && families.restraint.includes(b.position) ||
    families.restraint.includes(a.position) && families.movement.includes(b.position);
  if (opposing) return `The tension is between movement and restraint. Where ${a.name} starts with ${concerns[a.position - 1]}, ${b.name} brings a different concern into view: ${concerns[b.position - 1]}.`;
  return undefined;
}

function passage(id: string, title: string, coverage: Passage["coverage"]): Passage {
  return { title, text: runeRule(id)!.text, coverage, rules: [id] };
}

export function runeStory(snapshot: RuneSnapshot): Narrative {
  const stones = snapshot.runes.map(runestone);
  const [situation, challenge, reflection] = stones;
  const positions = reflection ? runePositions : ["Focus"];
  const threads = stones.map((rune) => concerns[rune.position - 1]);
  const rules = stones.map((rune) => editorialRule(rune.id));
  const compose = (title: string, text: string, basis = rules): Passage =>
    ({ title, text, coverage: "compositional", rules: basis });
  const roles = reflection ? [
    `${situation.name} places the emphasis on ${threads[0]}. Take that as the starting concern.`,
    `${challenge.name} brings ${threads[1]} into the picture and tests the starting point.`,
    `${reflection.name} turns the response toward ${threads[2]}.`,
  ] : [situation.composition.reflection];
  const readings = stones.map((rune, i) => ({
    id: positions[i].toLowerCase(), title: positions[i],
    passages: [
      compose(rune.name, roles[i], [rules[i]]),
      passage(rune.historical_reference.rule_id, "Alphabet evidence", "direct"),
      passage(glyphRule(rune.id), "Unicode display", "direct"),
      passage(rune.association.rule_id, rune.association.lexical_association === null ? "Unresolved association" : "Comparative reconstruction", "conditional"),
      ...rune.later_poem_accounts.map((_, n) => passage(poemRule(rune.id, n), "Later Old English poem", "conditional")),
    ],
  }));
  if (!reflection) return { technique: 19, edition: RUNE_EDITION, sections: readings };

  const links = [[0, 1], [0, 2], [1, 2]].flatMap(([a, b]) => {
    const text = connection(stones[a], stones[b]);
    return text ? [compose(`${positions[a]} and ${positions[b]}`, text, [rules[a], rules[b]])] : [];
  });
  return { technique: 19, edition: RUNE_EDITION, sections: [
    { id: "overview", title: "Reading the three stones", passages: [compose("The sequence",
      `${situation.name} starts with ${threads[0]}. Take ${challenge.name} as a test of that starting point, with its concern for ${threads[1]}. ${reflection.name} gives the response a different emphasis: ${threads[2]}.`)] },
    ...readings,
    { id: "connection", title: "Between the stones", passages: links.length ? links : [{
      title: "Distinct concerns", coverage: "unsupported", rules,
      text: `${situation.name}, ${challenge.name} and ${reflection.name} keep distinct concerns in this vocabulary. Read each in its own position.`,
    }] },
    { id: "closing", title: "The reflection", passages: [compose("Considered response",
      `Read ${reflection.name} with ${situation.name} and ${challenge.name} still in view. ${reflection.composition.reflection}`)] },
  ] };
}

function matchesFields(actual: unknown, expected: unknown): boolean {
  if (!expected || typeof expected !== "object") return actual === expected;
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length &&
    expected.every((item, i) => matchesFields(actual[i], item));
  if (!actual || typeof actual !== "object") return false;
  const row = actual as Record<string, unknown>;
  return Object.entries(expected).every(([key, value]) => matchesFields(row[key], value));
}

export function matchesRunes(snapshot: RuneSnapshot, result: unknown) {
  if (!validChamber(snapshot)) return false;
  const positions = snapshot.runes.length === 1 ? ["Focus"] : runePositions;
  const readings = snapshot.runes.map((id, i) => {
    const rune = runestone(id);
    return {
      rune, position: { order: i + 1, label: positions[i], coverage: "editorial_layout" }, orientation: "upright",
      direct: rune.historical_reference, comparative: rune.association, later_poem_accounts: rune.later_poem_accounts,
      compositional: { coverage: "modern_editorial", theme: rune.composition.theme },
      unresolved_meaning: rune.association.lexical_association === null, conflicts: rune.conflicts,
    };
  });
  return matchesFields(result, {
    technique_id: 19, profile: RUNE_PROFILE, spread: snapshot.runes.length === 1 ? "one" : "three",
    readings, historical_order_variants: runeVariants, sources: runeSources,
    combinations: { coverage: "unsupported", universal_rule: null },
    replay: { orientation_policy: "upright_only", replacement: false, draw_count: readings.length,
      selected: snapshot.runes.map((rune_id) => ({ rune_id, orientation: "upright" })) },
  });
}
