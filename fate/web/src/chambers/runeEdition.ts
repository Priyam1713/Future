import { runes, source, encoding_source, poem_source, historical_variants } from "../../../../knowledge/runes_elder24_v1.json";

export const RUNE_EDITION = "fate-elder24-situation-v1";
export const RUNE_PROFILE = "elder24-page-facts-snapshot-v1";
export const runeSections = ["overview", "focus", "situation", "challenge", "reflection", "connection", "closing"] as const;
export const runePositions = ["Situation", "Challenge", "Reflection"] as const;
export const runeSources = [source, encoding_source, poem_source];
export const runeVariants = historical_variants;
export const orderRule = "runes.fate.alphabet-order";
type Rune = (typeof runes)[keyof typeof runes];
const catalog: Record<string, Rune> = runes;
export const runestone = (id: string) => catalog[id];
export const editorialRule = (id: string) => `runes.fate.${id}.editorial`;
export const glyphRule = (id: string) => `runes.fate.${id}.encoding`;
export const poemRule = (id: string, i: number) => `runes.fate.${id}.later-poem-${i + 1}`;

const rules = new Map<string, { text: string; locator: string; url: string; edition: string; exceptions: string[] }>();
const register = (id: string, text: string, locator: string, ref: (typeof runeSources)[number], exceptions: string[] = []) =>
  rules.set(id, { text, locator, url: ref.url, edition: ref.edition, exceptions });

for (const rune of Object.values(runes)) {
  const history = rune.historical_reference;
  register(history.rule_id, `Elder Futhark alphabet reference · position ${rune.position} · transliteration ${rune.transliteration}.`,
    history.locator, source);
  register(glyphRule(rune.id), `${rune.codepoint} · ${rune.unicode_name}. Text label ${rune.text_fallback}.`,
    "Unicode 17.0 · Runic character record", encoding_source, [rune.glyph_policy]);
  const classification: Record<string, string> = {
    reconstructed: "Reconstructed name",
    reconstructed_disputed: "Disputed reconstruction",
    editorial_label_for_divergent_names: "Conventional label for divergent names",
  };
  const sound = rune.phonetic_status === "uncertain" ? "Early sound uncertain."
    : `Approximate phonetic reference · ${rune.phonetic_value}.`;
  const lexical = rune.association.lexical_association === null ? "Literal name association unresolved."
    : `Qualified association · ${rune.association.lexical_association}.`;
  const notes = [`${classification[rune.name_classification]} · ${rune.name}.`, lexical, sound,
    ...rune.conflicts.map((note) => note.replace(/([.;])(?=\S)/g, "$1 "))];
  register(rune.association.rule_id, notes.join(" "), rune.association.locator, source,
    ["The displayed name is a modern reconstruction or conventional label. Comparative associations retain their qualifications."]);
  for (const [i, poem] of rune.later_poem_accounts.entries()) {
    register(poemRule(rune.id, i), poem.context, poem.locator, poem_source,
      ["Later Old English Futhorc witness, scoped separately from Elder Futhark."]);
  }
  rules.set(editorialRule(rune.id), { text: rune.composition.reflection,
    locator: "FATE’s original editorial theme and reflection", url: "", edition: RUNE_EDITION, exceptions: [] });
}
register(orderRule, "The computational order follows the pinned 24-character reference. " +
  runeVariants.kylver.replace(/;(?=\S)/g, "; ") + " " + runeVariants.vadstena, runeVariants.locator, source);
export const runeRule = (id: string) => rules.get(id);
