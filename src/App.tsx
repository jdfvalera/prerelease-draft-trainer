import { useState } from 'react'
import { BuildView } from './components/BuildView'
import { DraftView } from './components/DraftView'
import { Home, type Mode } from './components/Home'
import { startDraft, type DraftState, type PickRecord } from './lib/draft'
import { isBasicLand, openPacks } from './lib/packs'
import { makeRng } from './lib/rng'
import { fetchSetPool } from './lib/scryfall'
import type { MtgSet, PoolCard } from './lib/types'

type Screen =
  | { kind: 'home'; error?: string }
  | { kind: 'loading'; set: MtgSet }
  | { kind: 'draft'; set: MtgSet; state: DraftState }
  | { kind: 'build'; set: MtgSet; mode: Mode; pool: PoolCard[]; log?: PickRecord[] }

const PRERELEASE_PACKS = 6

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' })
  const [rng] = useState(() => makeRng())

  const start = async (set: MtgSet, mode: Mode) => {
    setScreen({ kind: 'loading', set })
    try {
      const setPool = await fetchSetPool(set)
      if (setPool.byRarity.common.length < 20) throw new Error(`${set.name} doesn't have enough cards to open packs.`)
      if (mode === 'sealed') {
        const pool = openPacks(setPool, PRERELEASE_PACKS, rng)
          .flat()
          .filter((p) => !isBasicLand(p.card))
        setScreen({ kind: 'build', set, mode, pool })
      } else {
        setScreen({ kind: 'draft', set, state: startDraft(setPool, rng) })
      }
    } catch (e) {
      setScreen({ kind: 'home', error: (e as Error).message })
    }
  }

  const home = () => setScreen({ kind: 'home' })

  switch (screen.kind) {
    case 'home':
      return <Home onStart={start} error={screen.error} />
    case 'loading':
      return (
        <main className="loading">
          <img src={screen.set.icon_svg_uri} alt="" className="set-icon spin" />
          <p>Shuffling {screen.set.name}…</p>
        </main>
      )
    case 'draft':
      return (
        <DraftView
          state={screen.state}
          rng={rng}
          onChange={(state) =>
            state.done
              ? setScreen({
                  kind: 'build',
                  set: screen.set,
                  mode: 'draft',
                  pool: state.picks[0].filter((p) => !isBasicLand(p.card)),
                  log: state.log,
                })
              : setScreen({ ...screen, state })
          }
        />
      )
    case 'build':
      return (
        <BuildView
          key={screen.pool[0]?.uid}
          pool={screen.pool}
          log={screen.log}
          title={`${screen.set.name} · ${screen.mode === 'sealed' ? 'Prerelease pool' : 'Draft pool'}`}
          onRestart={home}
        />
      )
  }
}
