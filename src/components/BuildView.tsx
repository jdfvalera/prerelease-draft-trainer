import { useEffect, useMemo, useState } from 'react'
import {
  autoBuild,
  BASIC_NAMES,
  deckStats,
  DECK_SIZE,
  exportDeck,
  isLand,
  LAND_TARGET,
  noBasics,
  suggestBasics,
  type Basics,
} from '../lib/deck'
import type { PickRecord } from '../lib/draft'
import { cardColors } from '../lib/ratings'
import { ratingsNote } from '../lib/setRatings'
import { COLOR_NAMES, COLORS, type Card, type Color, type MtgSet, type PoolCard } from '../lib/types'
import { CardView } from './CardView'
import { ColorPips } from './ColorPips'
import { PlaytestView } from './PlaytestView'
import { PreviewBanner } from './PreviewBanner'

export interface SavedDeck {
  deckIds: string[]
  basics: Basics
}

interface Props {
  pool: PoolCard[]
  log?: PickRecord[]
  basicCards?: Card[]
  /** Only used to show the preview-list caveat. */
  set?: MtgSet
  title: string
  initialDeck?: SavedDeck
  onDeckChange?: (deck: SavedDeck) => void
  onRestart: () => void
}

type Group = Color | 'M' | 'C'
const GROUPS: { key: Group; label: string }[] = [
  ...COLORS.map((c) => ({ key: c as Group, label: COLOR_NAMES[c] })),
  { key: 'M', label: 'Multicolor' },
  { key: 'C', label: 'Colorless & lands' },
]

function groupOf(p: PoolCard): Group {
  const colors = cardColors(p.card)
  if (isLand(p) || !colors.length) return 'C'
  return colors.length > 1 ? 'M' : colors[0]
}

const byCmc = (a: PoolCard, b: PoolCard) => a.card.cmc - b.card.cmc || a.card.name.localeCompare(b.card.name)

export function BuildView({ pool, log, basicCards = [], set, title, initialDeck, onDeckChange, onRestart }: Props) {
  const [deckIds, setDeckIds] = useState<Set<string>>(() => new Set(initialDeck?.deckIds))
  const [basics, setBasics] = useState<Basics>(() => initialDeck?.basics ?? noBasics())

  useEffect(() => {
    onDeckChange?.({ deckIds: [...deckIds], basics })
  }, [deckIds, basics, onDeckChange])
  const [tab, setTab] = useState<'build' | 'playtest' | 'review'>('build')
  const [showSuggestion, setShowSuggestion] = useState(false)
  const [copied, setCopied] = useState(false)

  const deck = useMemo(() => pool.filter((p) => deckIds.has(p.uid)), [pool, deckIds])
  const side = pool.filter((p) => !deckIds.has(p.uid))
  const stats = deckStats(deck, basics)
  const suggestion = useMemo(() => autoBuild(pool), [pool])

  const toggle = (p: PoolCard) =>
    setDeckIds((ids) => {
      const next = new Set(ids)
      if (next.has(p.uid)) next.delete(p.uid)
      else next.add(p.uid)
      return next
    })

  const adjustBasic = (c: Color, delta: number) => setBasics((b) => ({ ...b, [c]: Math.max(0, b[c] + delta) }))

  const useSuggestion = () => {
    setDeckIds(new Set(suggestion.deck.map((p) => p.uid)))
    setBasics(suggestion.basics)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportDeck(deck, basics, side))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  // Columns for mana value ≤1, 2, 3, 4, 5, 6+.
  const deckColumns = [1, 2, 3, 4, 5, 6].map((n) =>
    deck.filter((p) => !isLand(p) && Math.min(6, Math.max(1, Math.floor(p.card.cmc))) === n),
  )
  const maxCurve = Math.max(1, ...stats.curve)
  const disagreements = log?.filter((l) => l.chosen.uid !== l.suggested.uid) ?? []

  return (
    <main className="build">
      <header className="toolbar">
        <h2>{title}</h2>
        <div className="actions">
          <div className="tabs">
            <button className={tab === 'build' ? 'active' : ''} onClick={() => setTab('build')}>
              Build
            </button>
            <button className={tab === 'playtest' ? 'active' : ''} onClick={() => setTab('playtest')}>
              Playtest
            </button>
            {log && (
              <button className={tab === 'review' ? 'active' : ''} onClick={() => setTab('review')}>
                Pick review
              </button>
            )}
          </div>
          <button onClick={onRestart}>New session</button>
        </div>
      </header>
      {set && <PreviewBanner set={set} />}

      {tab === 'playtest' ? (
        <PlaytestView deck={deck} basics={basics} basicCards={basicCards} />
      ) : tab === 'review' && log ? (
        <section className="review">
          <p>
            You matched the suggested pick on <strong>{log.length - disagreements.length}</strong> of {log.length}{' '}
            picks.{' '}
            {set?.ratings
              ? 'The suggestions follow 17Lands win rates plus your colours, so a difference is worth a second look, though win rates are not the whole story.'
              : 'The suggestions come from a simple heuristic, not a pro, so treat the differences as things to think about.'}
          </p>
          {set && <p className="muted">{ratingsNote(set)}</p>}
          {disagreements.map((l) => (
            <div key={l.chosen.uid} className="review-row">
              <span className="muted">
                P{l.round + 1}p{l.pick}
              </span>
              <CardView item={l.chosen} size="small" badge="You" />
              <CardView item={l.suggested} size="small" badge="Hint" />
            </div>
          ))}
        </section>
      ) : (
        <>
          <section className="stats">
            <div className={`stat ${stats.total === DECK_SIZE ? 'good' : ''}`}>
              <strong>
                {stats.total}/{DECK_SIZE}
              </strong>
              <span>cards</span>
            </div>
            <div className={`stat ${stats.lands === LAND_TARGET ? 'good' : ''}`}>
              <strong>{stats.lands}</strong>
              <span>lands</span>
            </div>
            <div className="stat">
              <strong>{stats.creatures}</strong>
              <span>creatures</span>
            </div>
            <div className="stat">
              <strong>{stats.noncreatureSpells}</strong>
              <span>other spells</span>
            </div>
            <div className="stat">
              <strong>{stats.averageCmc.toFixed(2)}</strong>
              <span>avg. mana value</span>
            </div>
            <div className="curve" aria-label="Mana curve">
              {stats.curve.map((n, i) => (
                <div key={i} className="curve-col">
                  <div className="curve-bar" style={{ height: `${(n / maxCurve) * 100}%` }}>
                    {n > 0 && <span>{n}</span>}
                  </div>
                  <small>{i === 6 ? '6+' : i}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="basics">
            {COLORS.map((c) => (
              <div key={c} className="basic">
                <ColorPips colors={[c]} />
                <span>{BASIC_NAMES[c]}</span>
                <button onClick={() => adjustBasic(c, -1)} aria-label={`Remove ${BASIC_NAMES[c]}`}>
                  −
                </button>
                <strong>{basics[c]}</strong>
                <button onClick={() => adjustBasic(c, 1)} aria-label={`Add ${BASIC_NAMES[c]}`}>
                  +
                </button>
                {stats.pips[c] > 0 && <small className="muted">{stats.pips[c]} pips</small>}
              </div>
            ))}
            <button onClick={() => setBasics(suggestBasics(deck))} disabled={!deck.length}>
              Suggest lands
            </button>
            <button onClick={() => setShowSuggestion((s) => !s)}>
              {showSuggestion ? 'Hide' : 'Compare with'} suggested build
            </button>
            <button onClick={copy} disabled={!deck.length}>
              {copied ? 'Copied!' : 'Copy for Arena'}
            </button>
          </section>

          {showSuggestion && (
            <section className="suggestion">
              <p>
                Suggested build: <ColorPips colors={suggestion.colors} />{' '}
                {suggestion.colors.map((c) => COLOR_NAMES[c]).join('–')}, {suggestion.deck.length} cards +{' '}
                {COLORS.filter((c) => suggestion.basics[c]).map((c) => `${suggestion.basics[c]} ${BASIC_NAMES[c]}`).join(', ')}
                .{' '}
                <button onClick={useSuggestion}>Load it</button>
              </p>
              <ul className="suggestion-list">
                {[...suggestion.deck].sort(byCmc).map((p) => (
                  <li key={p.uid} className={deckIds.has(p.uid) ? 'in-deck' : ''}>
                    {p.card.name}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <h3>
            Deck <span className="muted">(click a card to move it back)</span>
          </h3>
          <section className="deck-columns">
            {deckColumns.map((col, i) => (
              <div key={i} className="stack">
                <small className="muted">{['0–1', '2', '3', '4', '5', '6+'][i]}</small>
                {col.sort(byCmc).map((p) => (
                  <CardView key={p.uid} item={p} size="small" onClick={() => toggle(p)} />
                ))}
              </div>
            ))}
            <div className="stack">
              <small className="muted">Lands</small>
              {deck.filter(isLand).map((p) => (
                <CardView key={p.uid} item={p} size="small" onClick={() => toggle(p)} />
              ))}
            </div>
          </section>

          <h3>
            Pool <span className="muted">(click to add to your deck)</span>
          </h3>
          {GROUPS.map(({ key, label }) => {
            const cards = side.filter((p) => groupOf(p) === key).sort(byCmc)
            if (!cards.length) return null
            return (
              <section key={key} className="pool-group">
                <h4>
                  {label} <span className="muted">{cards.length}</span>
                </h4>
                <div className="card-grid small">
                  {cards.map((p) => (
                    <CardView key={p.uid} item={p} size="small" onClick={() => toggle(p)} />
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </main>
  )
}
