import { useCallback, useMemo, useState } from 'react'
import { bestPick, colorCommitment, makePick, pickSeconds, type DraftState } from '../lib/draft'
import { rateCard } from '../lib/ratings'
import { ratingBadge, ratingsNote } from '../lib/setRatings'
import type { Rng } from '../lib/rng'
import * as storage from '../lib/storage'
import { COLORS, type MtgSet, type PoolCard } from '../lib/types'
import { CardView } from './CardView'
import { ColorPips } from './ColorPips'
import { PackOpening } from './PackOpening'
import type { WrapperArt } from '../lib/wrapper'
import { PickTimer } from './PickTimer'
import { PreviewBanner } from './PreviewBanner'

interface Props {
  set: MtgSet
  wrapperArt?: WrapperArt[]
  state: DraftState
  rng: Rng
  onChange: (s: DraftState) => void
  onRestart: () => void
}

export function DraftView({ set, wrapperArt, state, rng, onChange, onRestart }: Props) {
  const [showHints, setShowHints] = useState(false)
  // Rip open your own pack at the start of each round.
  const [openedRound, setOpenedRound] = useState(() => (state.log.some((l) => l.round === state.round) ? state.round : -1))
  const [timerOn, setTimerOn] = useState(() => storage.load<boolean>('timer') ?? false)
  const [lastFeedback, setLastFeedback] = useState<{ chosen: PoolCard; suggested: PoolCard; timedOut?: boolean }>()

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

  // When the clock runs out you get the suggested card, like an auto-pick.
  const autoPick = useCallback(() => {
    setLastFeedback({ chosen: suggested, suggested, timedOut: true })
    onChange(makePick(state, suggested.uid, rng))
  }, [state, suggested, rng, onChange])

  const toggleTimer = (on: boolean) => {
    setTimerOn(on)
    storage.save('timer', on)
  }

  if (openedRound !== state.round && pickNo === 1) {
    return (
      <PackOpening
        key={state.round}
        set={set}
        packs={[pack]}
        wrapperArt={wrapperArt}
        variant={state.round}
        doneLabel="Start picking"
        onDone={() => setOpenedRound(state.round)}
      />
    )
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
          <label className="toggle">
            <input type="checkbox" checked={timerOn} onChange={(e) => toggleTimer(e.target.checked)} />
            Pick timer
          </label>
          <button onClick={onRestart}>New session</button>
        </div>
      </header>
      <PreviewBanner set={set} />

      {showHints && <p className="muted hint-source">{ratingsNote(set)}</p>}

      {timerOn && <PickTimer key={state.log.length} seconds={pickSeconds(pack.length)} onExpire={autoPick} />}

      {lastFeedback?.timedOut ? (
        <p className="feedback">
          Time's up! You were auto-picked <strong>{lastFeedback.chosen.card.name}</strong>.
        </p>
      ) : (
        lastFeedback && (
          <p className="feedback">
            You took <strong>{lastFeedback.chosen.card.name}</strong>. The suggested pick was{' '}
            <strong>{lastFeedback.suggested.card.name}</strong>.
          </p>
        )
      )}

      <section className="card-grid">
        {pack.map((c) => (
          <CardView
            key={c.uid}
            item={c}
            onClick={() => pick(c)}
            highlight={showHints && c.uid === suggested.uid}
            badge={showHints ? ratingBadge(c.card, rateCard(c.card)) : undefined}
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
