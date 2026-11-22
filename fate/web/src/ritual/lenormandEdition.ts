import { cards, source } from "../../../../knowledge/oracle_lenormand_v1.json";

export const LENORMAND_EDITION = "fate-evening-world-sequence-v1";
export const LENORMAND_PROFILE = "lenormand-evening-world-1903-text-v1";
export const lenormandSections = [
  "overview", "card-1", "pair-1", "card-2", "pair-2", "card-3", "pair-3",
  "card-4", "pair-4", "card-5", "scope",
] as const;
export const lenormandLayouts = { 1: "one", 3: "three", 5: "five" } as const;
export const lenormandProcedure = "oracle.ew1903.sequence-context";
export const starClouds = "oracle.ew1903.star-clouds";
export const ringDirection = "oracle.ew1903.ring-direction";
export const lenormandSource = source;
const deck: Record<string, (typeof cards)[keyof typeof cards]> = cards;
export const lenormandCard = (id: string) => deck[id];

const rules = new Map(Object.values(cards).map(({ meaning }) => [
  meaning.rule_id,
  { text: meaning.text, locator: meaning.locator, exceptions: [meaning.context] },
]));
rules.set(lenormandProcedure, {
  text: "How to Deal and Read the Cards describes a full pack laid out around a selected person card.",
  locator: "How to Deal and Read the Cards · printed procedure and diagram",
  exceptions: ["Four rows of eight and a centered row of four. The small lines are FATE’s editorial layouts."],
});
rules.set(starClouds, {
  text: "The Star’s enterprise motif changes to adverse incidents when the Star is near Clouds.",
  locator: "Signification of the Cards · No. 16",
  exceptions: ["The witness gives no measure of nearness. Consecutive cards establish sequence only."],
});
rules.set(ringDirection, {
  text: "The Ring’s favorable marriage account requires the right of the designated person. The separation account requires both left and distant.",
  locator: "Signification of the Cards · Nos. 25, 28 and 29 · worked example",
  exceptions: ["No person card is designated in these lines. The diagram and its right/left wording use different viewpoints. The source gives no distance threshold."],
});

export function lenormandRule(id: string) {
  const rule = rules.get(id);
  return rule && { ...rule, url: lenormandSource.url, edition: lenormandSource.edition };
}
