import { useMemo, useState } from 'react'
import { bestPick, colorCommitment, makePick, type DraftState } from '../lib/draft'
import { rateCard } from '../lib/ratings'
import type { Rng } from '../lib/rng'
import { COLORS, type PoolCard } from '../lib/types'
import { CardView } from './CardView'
import { ColorPips } from './ColorPips'

interface Props {
  state: DraftState
  rng: Rng
  onChange: (s: DraftState) => void
  onRestart: () => void
}

export function DraftView({ state, rng, onChange, onRestart }: Props) {
  const [showHints, setShowHints] = useState(false)
  const [lastFeedback, setLastFeedback] = useState<{ chosen: PoolCard; suggested: PoolCard }>()

  const pack = state.packs[0]
  const mine = state.picks[0]
  const suggested = useMemo(() => bestPick(pack, mine), [pack, mine])
  const pickNo = state.log.filter((l) => l.round === state.round).length + 1
  const commitment = colorCommitment(mine)
  const maxCommit = Math.max(1, ...COLORS.map((c) => commitment[c]))

  const pick = (card: PoolCard) => {
    setLastFeedback(card.uid === suggested.uid ? undefined : { chosen: card, suggested })
    onChange(makePick(state, card.uid, rng))
  }

  return (
    <main className="draft">
      <header className="toolbar">
        <h2>
          Pack {state.round + 1} · Pick {pickNo}
          <span className="muted"> · passing {state.round % 2 === 0 ? 'left' : 'right'}</span>
        </h2>
        <div className="actions">
          <label className="toggle">
            <input type="checkbox" checked={showHints} onChange={(e) => setShowHints(e.target.checked)} />
            Show hints
          </label>
          <button onClick={onRestart}>New session</button>
        </div>
      </header>

      {lastFeedback && (
        <p className="feedback">
          You took <strong>{lastFeedback.chosen.card.name}</strong>. The suggested pick was{' '}
          <strong>{lastFeedback.suggested.card.name}</strong>.
        </p>
      )}

      <section className="card-grid">
        {pack.map((c) => (
          <CardView
            key={c.uid}
            item={c}
            onClick={() => pick(c)}
            highlight={showHints && c.uid === suggested.uid}
            badge={showHints ? rateCard(c.card).toFixed(1) : undefined}
          />
        ))}
      </section>

      <aside className="picks">
        <h3>Your picks ({mine.length})</h3>
        <div className="commitment">
          {COLORS.map((c) => (
            <div key={c} className="commit-row">
              <ColorPips colors={[c]} />
              <div className="bar">
                <div className={`fill c-${c}`} style={{ width: `${(commitment[c] / maxCommit) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        <ul className="pick-list">
          {[...mine].reverse().map((p) => (
            <li key={p.uid}>
              <ColorPips colors={p.card.colors ?? []} />
              {p.card.name}
            </li>
          ))}
        </ul>
      </aside>
    </main>
  )
}
