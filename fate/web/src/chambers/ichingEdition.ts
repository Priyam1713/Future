import { hexagrams, source, trigrams } from "../../../../knowledge/iching_legge1882_v1.json";

export const ICHING_EDITION = "fate-legge-changes-v1";
export const ICHING_PROFILE = "legge-1882-scan-text-v1";
export const ICHING_POLICY = "all_moving_lines_v1";
export const ichingSections = ["overview", "initial", "line-1", "line-2", "line-3",
  "line-4", "line-5", "line-6", "special", "relating", "alternative"] as const;
export const ichingSource = source;
export const alternate64 = "iching.legge1882.64.line3.dispute";
const figures: Record<string, (typeof hexagrams)[keyof typeof hexagrams]> = hexagrams;
export const ichingFigure = (id: number) => figures[String(id)];
export const isMoving = (value: number) => value === 6 || value === 9;
export function figureTrigrams(pattern: number[]) {
  const lookup = (bits: number[]) => trigrams[bits.join("") as keyof typeof trigrams];
  return [lookup(pattern.slice(0, 3)), lookup(pattern.slice(3))] as const;
}

export type IChingText = (typeof hexagrams)["1"]["judgment"];
export type IChingVariant = (typeof hexagrams)["64"]["variants"][number];
export const line3Dispute = hexagrams["64"].variants[0];
const scan = (page: number) => `${source.download_url}#page=${page}`;
const rules = new Map<string, { text: string; locator: string; url: string; exceptions: string[] }>();
for (const figure of Object.values(figures)) {
  const { judgment, lines, special_all_changing } = figure;
  for (const passage of [judgment, ...lines, ...(special_all_changing ? [special_all_changing] : [])]) {
    rules.set(passage.rule_id, {
      text: passage.text, locator: passage.locator, url: scan(passage.pdf_pages[0]),
      exceptions: figure.number === 64 && passage === lines[2]
        ? ["The commentary on p. 209 reports a possible missing negative. The printed line and the dispute are kept separately."]
        : [],
    });
  }
}
rules.set(alternate64, {
  text: line3Dispute.text, locator: line3Dispute.locator, url: scan(245),
  exceptions: ["The missing negative is a reported conjecture. The printed line is retained."],
});

export function ichingRule(id: string) {
  const rule = rules.get(id);
  return rule && { ...rule, edition: source.edition };
}
