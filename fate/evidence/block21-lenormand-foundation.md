# Block 21 · The Living Sequence

The Cabinet of Signs uses `fate-evening-world-sequence-v1` for one-, three- and five-card lines over the frozen `lenormand-evening-world-1903-text-v1` profile. The 36 illustrated FATE cards retain their existing version and rights record. [Card art provenance](../design/block07-artwork.json)

## Native and consumer audit

The native engine accepts seeded and manual, upright-only, without-replacement draws. It returns ordered card rows with numbered source paraphrases, aliases, context, locators and rule IDs. It supplies consecutive pair records with editorial order, published conditions, explicit unverified applications and unavailable exact-pair readings. Its full replay contains the validated request, seed when applicable, canonical order, hashes and permutation. The browser adapter already returns the full native result plus the small public snapshot. The previous consumer paid attention to one archived card at a time and gave the same concluding instruction for every line. It did not present the native layout, pair order, condition records or unsupported pair coverage. The new client checks those fields against the pinned edition before showing and saving a connected line. The full native result remains available as its own export. [Native engine](../../future/oracle.py) · [Core record](../../knowledge/oracle_core_v1.json) · [Source registry](../../knowledge/oracle_sources.json)

## The October 19, 1903 witness

The newspaper prints the 36 numbered symbols around its article. Under *How to Deal and Read the Cards*, it describes four rows of eight, dealt left to right, and the remaining four centered beneath. The example takes No. 29 as the person reference. No. 31 is directly above and No. 33 directly below it. The prose calls Nos. 28 and 16 to the person’s right and No. 13 to her left. Those directions are reversed on the printed page. The example also treats the bottom four cards as distant, without specifying a general distance rule. [Original newspaper facsimile hosted by Mary K. Greer](https://marygreer.files.wordpress.com/2015/03/evening-worlds-magazine-tell-fortunes-1903-version-21.jpg)

| Locator in the witness | Verified historical statement | Consumer treatment |
| --- | --- | --- |
| Signification No. 16 | The Star changes its enterprise account near Clouds. | Shows the conditional reading on either ordered adjacent link. Historical nearness remains unresolved. |
| Signification Nos. 25, 28 and 29 | The Ring’s favorable account uses the right of the person. The alternative requires both left and distant. The pack refers to a chosen No. 28 or No. 29. | Shows the Ring’s observed page side with either neighboring person card. The line establishes neither the required viewpoint nor a designated person. Both accounts remain open. |
| Signification Nos. 1, 2, 6 and 10 | Other entries appeal to favorable or unfavorable surroundings, surrounding Clouds, and Clouds’ clear or dark side facing the person. | Preserves the individual qualifications. The illustrated faces supply no verified mapping for clear or dark side. The witness gives no general rule to classify a neighborhood. |
| Signification Nos. 12, 15 and 21 | Bird, Bear and Mountains preserve distinct alternatives tied to circumstance or distance. | Keeps the original contexts beside the card meanings and uses neutral editorial motifs when context is unavailable. |
| *How to Deal and Read the Cards* | The example establishes printed geometry and illustrates a person-centered reading. | The 36-card reading remains a research task. A verified person-reference workflow, viewpoint convention, distance thresholds and facing evidence are still needed. |

The source edition refers to the historical newspaper witness and the pinned native paraphrases. The consumer artwork has its own provenance. Modern keyword dictionaries and other editions are outside this profile. [Pinned 36-card text edition](../../knowledge/oracle_lenormand_v1.json)

## Coverage and persistence

| Status | Coverage |
| --- | --- |
| Supported · source direct | All 36 upright card meanings with locators, rule IDs and source qualifications. |
| Supported · editorial | One historical focus, two ordered links for three cards and four ordered links for five cards. The overview connects the actual neighboring motifs and identifies the visible center of the line as an editorial position. |
| Conditional · unresolved | The Star/Clouds and Ring/person notices preserve the required context and both directional orders. The consumer grants no direct historical application in these layouts. |
| Experimental in the native report | Adjacency-as-near and page-right adaptations are retained as unresolved source context in the consumer view. |
| Unsupported | Exact pair doctrines, measured nearness, inferred person reference, automatic card-facing judgment and predictive scores. |
| Deferred | Full-deck procedure and any additional conditions requiring verified historical geometry and meaning rules. |

Schema 2 keeps the existing ordered ID snapshot and the exact edition, coverage, passages and ordered rules. The 1/3/5 layout is determined by that validated ID count. Competing meanings and unresolved conditions are saved with the reading. Schema-1 chapters keep their earlier presentation. Validation checks the precise edition-pinned passages for the snapshot. New text or rule changes require a new narrative edition. The existing 50-chapter and 65,536-character limits apply. Replay seeds, questions, session data, provider commentary and the full native response remain outside My Fate.

## Verification

The acceptance record covers all 36 meanings, native one/three/five and manual records, changed adjacency, historical abstentions and exact native replay. The captured persistent Chrome profile verifies both chapter formats, exact offline reopening, keyboard selection, reduced motion, phone and desktop layouts, and live/saved views at 200% browser zoom. Run `node scripts/capture-living-sequence.mjs` from `fate/web` against a production server on port 8010, or set `FATE_CAPTURE_URL` for another local port. [Acceptance](block21-acceptance.json) · [Browser and screenshot evidence](block21-lenormand-media.json)
