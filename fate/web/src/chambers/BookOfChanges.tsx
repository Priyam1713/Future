import { useId, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { narrativeRule, type Narrative, type Passage } from "../codex/narrative";
import type { CoinSnapshot } from "./contracts";
import { figureTrigrams, ICHING_POLICY, ichingFigure, isMoving } from "./ichingEdition";

const topDown = [6, 5, 4, 3, 2, 1] as const;
function Source({ narrative, passage }: { narrative: Narrative; passage: Passage }) {
  const rule = narrativeRule(narrative.edition, passage.rules[0])!;
  return <p><a href={rule.url} target="_blank" rel="noreferrer">{rule.locator}</a>
    <small className="change-rule">{passage.rules[0]}</small></p>;
}

export function BookOfChanges({ snapshot, narrative, cast, cue, complete }: {
  snapshot: CoinSnapshot; narrative: Narrative; cast?: number[][];
  cue?: () => void; complete?: () => void;
}) {
  const [visible, setVisible] = useState(cast ? 0 : 6);
  const [phase, setPhase] = useState<"initial" | "relating">("initial");
  const [selection, setSelection] = useState("initial");
  const boardTitle = useId();
  const passageTitle = useId();
  const passagePanel = useId();
  const initialButton = useRef<HTMLButtonElement>(null);
  const readingHeading = useRef<HTMLHeadingElement>(null);
  const [initial, relating] = snapshot.figures.map(ichingFigure);
  const finished = visible === 6;
  const moving = initial.number !== relating.number;
  const figure = phase === "initial" ? initial : relating;
  const trigrams = figureTrigrams(figure.pattern_bottom_to_top);
  const overview = narrative.sections[0];
  const active = narrative.sections.find(({ id }) => id === selection)!;
  const special = narrative.sections.find(({ id }) => id === "special");
  const alternative = narrative.sections.find(({ id }) => id === "alternative");
  const last = cast?.[visible - 1];
  const direct = active.passages[0];
  const connection = active.passages[1];
  const selectedValue = selection.startsWith("line-") ? snapshot.values[Number(selection.slice(5)) - 1] : undefined;

  function reveal() {
    const next = visible + 1;
    cue?.();
    setVisible(next);
    if (next !== 6) return;
    complete?.();
    requestAnimationFrame(() => (moving ? initialButton.current : readingHeading.current)?.focus({ preventScroll: true }));
  }

  function show(next: "initial" | "relating") {
    if (phase !== next) cue?.();
    setPhase(next);
    setSelection(next);
  }

  return <div className="book-changes" data-book-phase={phase}>
    <div className="change-layout">
      <section className="change-instrument" aria-labelledby={boardTitle}>
        <h2 className="change-figure-title" id={boardTitle}>
          {finished ? <><small>{phase === "initial" ? "Initial figure" : "Relating figure"} · King Wen {figure.number}</small>{figure.name}</>
            : <><small>Digital three-coin cast</small>{visible} of six lines</>}
        </h2>
        <div className="change-diagram" role="group" aria-label="Hexagram displayed from line 6 to line 1"
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            const controls = Array.from(event.currentTarget.querySelectorAll("button"));
            const focused = controls.indexOf(document.activeElement as HTMLButtonElement);
            const next = controls[focused + (event.key === "ArrowUp" ? -1 : 1)];
            if (focused < 0 || !next) return;
            event.preventDefault();
            next.focus();
            next.click();
          }}>
          {topDown.map((position) => {
            const value = snapshot.values[position - 1];
            const open = position <= visible;
            const before = initial.pattern_bottom_to_top[position - 1] ? "yang" : "yin";
            const after = relating.pattern_bottom_to_top[position - 1] ? "yang" : "yin";
            const state = phase === "initial" ? before : after;
            const changes = isMoving(value);
            const id = `line-${position}`;
            const label = open ? `Line ${position}, ${state}, value ${value}${changes ? `, changing from ${before} to ${after}` : ", steady"}`
              : `Line ${position}, unrevealed`;
            const row = {
              className: "change-stroke", "data-line": position,
              "data-state": open ? state : "hidden", "data-value": open ? value : undefined,
              "data-moving": open && changes, "aria-label": label,
            };
            const bars = <span className="change-bars" aria-hidden="true"><i /><i /></span>;
            const contents = <><span className="change-number" aria-hidden="true">{position}</span>{bars}
              <span className="change-tick" aria-hidden="true">{open && changes ? "↔" : ""}</span></>;
            return finished && changes
              ? <button key={position} type="button" {...row} aria-controls={passagePanel}
                  aria-pressed={selection === id} onClick={() => setSelection(id)}>{contents}</button>
              : <div key={position} role="img" {...row}>{contents}</div>;
          })}
        </div>
        {finished && <>
          <p className="change-trigrams">Upper · {trigrams[1].symbol} <span>Lower · {trigrams[0].symbol}</span></p>
          {moving && <div className="change-toggle" role="group" aria-label="Show figure">
            <button ref={initialButton} type="button" aria-pressed={phase === "initial"} onClick={() => show("initial")}>Initial figure</button>
            <button type="button" aria-pressed={phase === "relating"} onClick={() => show("relating")}>Relating figure <ArrowRight size={14} aria-hidden="true" /></button>
          </div>}
        </>}
      </section>
      {finished ? <div className="change-reading">
        <section className="change-overview">
          <h2 tabIndex={-1} ref={readingHeading}>{overview.title}</h2>
          <p>{overview.passages[0].text}</p>
          {moving && <p className="change-hint">Select a marked line to read its passage.</p>}
        </section>
        <section className="change-passage" id={passagePanel} aria-labelledby={passageTitle}>
          <p className="change-credit">Legge · 1882</p>
          <h3 id={passageTitle} aria-live="polite">{active.title}</h3>
          {selectedValue && <p className="change-polarity">{selectedValue === 6 ? "Yin → yang" : "Yang → yin"} · Value {selectedValue}</p>}
          <blockquote className="chamber-quote">{direct.text}</blockquote>
          {connection && <p className="change-connection">{connection.text}</p>}
          {selection === "line-3" && initial.number === 64 && <p className="change-hint">The commentary records a disputed negative for this line.</p>}
          <details key={selection} className="change-depth">
            <summary>Source and wording</summary>
            <Source narrative={narrative} passage={direct} />
            {connection && <p>FATE’s editorial comparison draws on this passage and both judgments.</p>}
          </details>
        </section>
        {special && <details className="change-depth change-extra">
          <summary>{special.title} · additional passage</summary>
          <blockquote>{special.passages[0].text}</blockquote>
          <Source narrative={narrative} passage={special.passages[0]} />
        </details>}
        {alternative && <details className="change-depth change-extra">
          <summary>{alternative.title} · disputed wording</summary>
          <p>{alternative.passages[0].text.replace(/\.(?=[A-Z])/g, ". ")}</p>
          <Source narrative={narrative} passage={alternative.passages[0]} />
        </details>}
      </div> : <section className="change-reveal">
        <h2>Reveal from the bottom</h2>
        <p>The cast is ready. Reveal each of its six lines in order.</p>
        <div className="three-coins" role="img" aria-label={last
          ? last.map((bit) => bit ? "Heads" : "Tails").join(", ") : "Three coins ready"}>
          {[0, 1, 2].map((i) => <span className="coin" key={i}><span>{last ? (last[i] ? "H" : "T") : "◇"}</span></span>)}
        </div>
        <p className="change-progress" role="status">{visible === 0 ? "Start with line 1." : `Line ${visible} revealed · ${snapshot.values[visible - 1]}`}</p>
        <button type="button" className="primary" onClick={reveal}>Reveal line {visible + 1}</button>
      </section>}
    </div>
    {finished && <details className="change-depth change-method">
      <summary>Reading method and line values</summary>
      <p>Values from the bottom up · {snapshot.values.join(" · ")}. Six is changing yin, seven is steady yang, eight is steady yin, and nine is changing yang.</p>
      <p>FATE presents every changing passage under <code>{ICHING_POLICY}</code>. Line position gives each passage its place in the figure. The editorial comparison leaves all of them in view and treats the relating figure as symbolic context.</p>
      <p>Legge’s historical wording reflects its period. Interpretation edition · {narrative.edition}</p>
    </details>}
  </div>;
}
