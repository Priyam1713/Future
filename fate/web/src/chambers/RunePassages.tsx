import { narrativeRule, type Narrative, type ReadingSection } from "../codex/narrative";
import { orderRule, RUNE_EDITION, runeRule, runestone } from "./runeEdition";

export function RunePassages({ narrative, section, active, finished, panelId }: {
  narrative: Narrative; section: ReadingSection; active: ReturnType<typeof runestone>;
  finished: boolean; panelId: string;
}) {
  const overview = narrative.sections.find(({ id }) => id === "overview");
  const connection = narrative.sections.find(({ id }) => id === "connection");
  const closing = narrative.sections.find(({ id }) => id === "closing");
  const order = runeRule(orderRule)!;
  return <div className="rune-reading rune-passages">
    <div className="rune-primary" id={panelId}>
    {finished && overview && <section className="rune-overview">
      <h2>{overview.title}</h2>
      <p>{overview.passages[0].text}</p>
    </section>}
    <section className="rune-active" aria-label="Selected rune">
      <p className="rune-role">{section.title} · Modern editorial</p>
      <h3 aria-live="polite">{active.name}</h3>
      <p className="runic-theme">{active.composition.theme}</p>
      <p className="rune-position-copy">{section.passages[0].text}</p>
      <p className="rune-association">{active.association.lexical_association === null
        ? "Literal name association unresolved."
        : `Qualified association · ${active.association.lexical_association}`}</p>
      <details className="chamber-depth rune-source" key={active.id}>
        <summary>Historical and linguistic evidence</summary>
        {section.passages.slice(1).map((passage) => {
          const rule = narrativeRule(narrative.edition, passage.rules[0])!;
          return <div className="rune-evidence" key={passage.rules[0]}>
            <h4>{passage.title}</h4>
            <p>{passage.text}</p>
            {passage.title === "Later Old English poem" && <p>Later Futhorc context.</p>}
            <a href={rule.url} target="_blank" rel="noreferrer">{rule.locator}</a>
            <small>{passage.rules[0]}</small>
          </div>;
        })}
      </details>
    </section>
    </div>
    <div className="rune-synthesis">
    {finished && connection && closing && <>
      <section className="rune-links">
        <h3>{connection.title}</h3>
        {connection.passages.map((p) => <p key={p.title}><strong>{p.title}</strong>{p.text}</p>)}
      </section>
      <section className="rune-close"><h3>{closing.title}</h3><p>{closing.passages[0].text}</p></section>
    </>}
    {finished && <details className="chamber-depth rune-source">
      <summary>Alphabet order and reading method</summary>
      <p>{order.text}</p>
      <p><a href={order.url} target="_blank" rel="noreferrer">{order.locator}</a></p>
      <p>The positions and links are FATE’s editorial reading. The digital layout keeps the selected stones upright.</p>
      <p>Interpretation edition · {RUNE_EDITION}</p>
    </details>}
    </div>
  </div>;
}
