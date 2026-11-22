import { Fragment, useId, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { coverageLabel, narrativeRule, type Narrative } from "../codex/narrative";
import type { RitualSnapshot } from "./contracts";
import { lenormandCard, lenormandProcedure, lenormandRule } from "./lenormandEdition";

export function LivingSequence({ snapshot, narrative, live = false, complete, cue }: {
  snapshot: RitualSnapshot; narrative: Narrative; live?: boolean;
  complete?: () => void; cue?: () => void;
}) {
  const cards = snapshot.values.map(lenormandCard);
  const [revealed, setRevealed] = useState<number[]>(live ? [] : cards.map((_, index) => index));
  const [selected, setSelected] = useState(revealed.length ? "card-1" : "");
  const rail = useRef<HTMLDivElement>(null);
  const detailId = useId();
  const headingId = useId();
  const finished = revealed.length === cards.length;
  const overview = narrative.sections.find(({ id }) => id === "overview");
  const active = narrative.sections.find(({ id }) => id === selected);
  const scope = narrative.sections.find(({ id }) => id === "scope");

  function show(id: string, focus = false) {
    setSelected(id);
    const track = rail.current;
    const item = track?.querySelector<HTMLButtonElement>(`[data-section="${id}"]`);
    if (!track || !item) return;
    if (focus) item.focus({ preventScroll: true });
    const bounds = track.getBoundingClientRect();
    const left = id.startsWith("pair-") ? item.previousElementSibling ?? item : item;
    const right = id.startsWith("pair-") ? item.nextElementSibling ?? item : item;
    const start = left.getBoundingClientRect().left;
    const end = right.getBoundingClientRect().right;
    if (start < bounds.left + 4 || end > bounds.right - 4)
      track.scrollLeft += (start + end - bounds.left - bounds.right) / 2;
  }

  function turn(index: number) {
    show(`card-${index + 1}`);
    if (revealed.includes(index)) return;
    const next = [...revealed, index];
    setRevealed(next);
    cue?.();
    if (next.length === cards.length) complete?.();
  }

  function revealAll() {
    setRevealed(cards.map((_, index) => index));
    show("card-1", true);
    cue?.();
    complete?.();
  }

  return (
    <div className="oracle-reading living-sequence">
      <div className="sequence-frame">
        <div className="sequence-rail" ref={rail} role="group" aria-label="Lenormand cards and adjacent links"
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
            const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.key === "ArrowRight" ? 1 : -1)];
            if (!next) return;
            event.preventDefault();
            if (finished) show(next.dataset.section!, true);
            else next.focus();
          }}>
          {cards.map((card, index) => {
            const open = revealed.includes(index);
            const id = `card-${index + 1}`;
            const pairId = `pair-${index + 1}`;
            const next = cards[index + 1];
            const center = cards.length > 1 && index === (cards.length - 1) / 2;
            return <Fragment key={card.id}>
              <button className="oracle-card sequence-card" type="button" data-section={id}
                data-card={open ? card.id : undefined} data-center={center || undefined}
                aria-controls={detailId} aria-pressed={open && selected === id}
                aria-label={open ? `Read ${card.name}, ${center ? "center, " : ""}card ${index + 1}` : `Reveal card ${index + 1}`}
                onClick={() => turn(index)}>
                <span className="sequence-card-image">
                  {open ? <img src={`/art/ritual-deck/${card.id}.webp`} alt="" width="384" height="500" draggable={false} />
                    : <span className="sequence-card-back" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>}
                </span>
                <span className="sequence-card-name">{open ? card.name : `Card ${index + 1}`}</span>
                {center && <small>Center</small>}
              </button>
              {next && <button className="sequence-link" type="button" data-section={pairId}
                disabled={!finished} aria-controls={detailId} aria-pressed={selected === pairId}
                aria-label={finished ? `Read link ${card.name} to ${next.name}` : `Link ${index + 1}`}
                onClick={() => show(pairId)}><ArrowRight size={16} aria-hidden="true" /></button>}
            </Fragment>;
          })}
        </div>
        {!finished && <button className="text-button sequence-reveal" type="button" onClick={revealAll}>
          Reveal the full line <ArrowRight size={15} aria-hidden="true" />
        </button>}
      </div>
      <div className="sequence-copy">
        {overview && finished && <section className="sequence-overview">
          <h2>{overview.title}</h2>
          <p>{overview.passages[0].text}</p>
        </section>}
        <section id={detailId} className="sequence-inspector" aria-labelledby={headingId}>
          <h2 id={headingId} aria-live="polite">{active?.title ?? "Turn a card"}</h2>
          {active && <>
            <p className="sequence-passage">{active.passages[0].text}</p>
            <span className="sequence-coverage">{coverageLabel[active.passages[0].coverage]}</span>
            {active.passages.length > 1 && <p className="sequence-qualification">
              {active.id.startsWith("pair-") ? "The historical condition stays open." : "The source qualifies this account."}
            </p>}
            <details className="ritual-depth sequence-source" key={active.id}>
              <summary>Source and qualifications</summary>
              {active.passages.filter(({ coverage }) => coverage === "conditional").map(({ text }) =>
                <p key={text} className="sequence-note">{text.replace(/([,;])(?=\S)/g, "$1 ")}</p>)}
              {[...new Set(active.passages.flatMap(({ rules }) => rules))].map((id) => {
                const source = narrativeRule(narrative.edition, id)!;
                return <p key={id}><a href={source.url} target="_blank" rel="noreferrer">{source.locator}</a>
                  <small className="sequence-rule">{id}</small></p>;
              })}
            </details>
          </>}
        </section>
      </div>
      {finished && <details className="ritual-depth sequence-source">
        <summary>About the 1903 edition</summary>
        <p>{scope?.passages[0].text ?? "The Evening World published 36 upright card entries. This reading uses a single symbol from that edition."}</p>
        <p><a href={lenormandRule(lenormandProcedure)!.url} target="_blank" rel="noreferrer">The Evening World · 19 October 1903</a></p>
        <p>Interpretation edition · {narrative.edition}</p>
      </details>}
    </div>
  );
}
