import { useMemo, useState } from 'react'
import type { Basics } from '../lib/deck'
import { buildLibrary, draw, mulligan, newGame, putOnBottom, simulateHands } from '../lib/goldfish'
import type { Card, PoolCard } from '../lib/types'
import { CardView } from './CardView'

interface Props {
  deck: PoolCard[]
  basics: Basics
  basicCards: Card[]
}

const pct = (n: number) => `${Math.round(n * 100)}%`

export function PlaytestView({ deck, basics, basicCards }: Props) {
  const library = useMemo(() => buildLibrary(deck, basics, basicCards), [deck, basics, basicCards])
  const [game, setGame] = useState(() => newGame(library))
  const stats = useMemo(() => simulateHands(library), [library])

  if (library.length < 7) {
    return <p className="muted">Add at least 7 cards (including lands) to your deck to playtest it.</p>
  }

  const mustBottom = game.toBottom > 0
  const handSize = 7 - game.mulligans

  return (
    <section className="playtest">
      <div className="playtest-bar">
        <button onClick={() => setGame(newGame(library))}>New hand</button>
        <button onClick={() => setGame(mulligan(game))} disabled={mustBottom || game.mulligans >= 6 || game.drawn > 0}>
          Mulligan
        </button>
        <button onClick={() => setGame(draw(game))} disabled={mustBottom || !game.library.length}>
          Draw
        </button>
        <span className="muted">
          {game.mulligans > 0 && `Mulligan to ${handSize} · `}
          Turn {game.drawn + 1} (on the play) · {game.library.length} cards in library
        </span>
      </div>

      {mustBottom && (
        <p className="feedback">
          London mulligan: click {game.toBottom} card{game.toBottom > 1 ? 's' : ''} to put on the bottom.
        </p>
      )}

      <div className="card-grid hand">
        {game.hand.map((p) => (
          <CardView key={p.uid} item={p} onClick={mustBottom ? () => setGame(putOnBottom(game, p.uid)) : undefined} />
        ))}
      </div>

      <h3>
        Hand odds <span className="muted">({stats.trials.toLocaleString()} simulated games on the play)</span>
      </h3>
      <div className="stats">
        <div className="stat">
          <strong>{stats.averageLands.toFixed(1)}</strong>
          <span>avg. lands in opening 7</span>
        </div>
        <div className="stat">
          <strong>{pct(stats.keepable)}</strong>
          <span>openers with 2–5 lands</span>
        </div>
        {stats.landDrops.map((d) => (
          <div key={d.turn} className="stat">
            <strong>{pct(d.chance)}</strong>
            <span>hit land drop T{d.turn}</span>
          </div>
        ))}
        <div className="stat">
          <strong>{pct(stats.twoDropOnCurve)}</strong>
          <span>2-drop castable T2</span>
        </div>
      </div>
    </section>
  )
}
