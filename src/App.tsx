import { useCallback, useEffect, useState } from 'react'
import { BuildView, type SavedDeck } from './components/BuildView'
import { DraftView } from './components/DraftView'
import { Home, type Mode } from './components/Home'
import { PackOpening } from './components/PackOpening'
import { startDraft, type DraftState, type PickRecord } from './lib/draft'
import { isBasicLand, openPrereleaseKit } from './lib/packs'
import { makeRng } from './lib/rng'
import { fetchSetPool } from './lib/scryfall'
import { fetchSetRatings, withRatings } from './lib/setRatings'
import { formatDate, isUpcoming, revealStatus } from './lib/upcoming'
import { canFillPack } from './lib/packs'
import * as storage from './lib/storage'
import { pickWrapperArt, type WrapperArt } from './lib/wrapper'
import type { Card, MtgSet, PoolCard } from './lib/types'

type Screen =
  | { kind: 'home'; error?: string }
  | { kind: 'loading'; set: MtgSet }
  | { kind: 'opening'; set: MtgSet; packs: PoolCard[][]; basicCards?: Card[]; wrapperArt?: WrapperArt[] }
  | { kind: 'draft'; set: MtgSet; state: DraftState; basicCards?: Card[]; wrapperArt?: WrapperArt[] }
  | { kind: 'build'; set: MtgSet; mode: Mode; pool: PoolCard[]; log?: PickRecord[]; basicCards?: Card[] }

const PRERELEASE_PACKS = 6

type SavedScreen = Extract<Screen, { kind: 'opening' | 'draft' | 'build' }>
type StoredDeck = SavedDeck & { poolKey: string }
const poolKey = (pool: PoolCard[]) => pool.map((p) => p.uid).join(',')

export default function App() {
  // Pick up where you left off: a draft in progress or a pool being built.
  const [screen, setScreen] = useState<Screen>(() => storage.load<SavedScreen>('session') ?? { kind: 'home' })
  const [rng] = useState(() => makeRng())

  useEffect(() => {
    if (screen.kind === 'opening' || screen.kind === 'draft' || screen.kind === 'build') storage.save('session', screen)
    else if (screen.kind === 'home') storage.remove('session')
  }, [screen])

  const pool = screen.kind === 'build' ? screen.pool : undefined
  const saveDeck = useCallback(
    (deck: SavedDeck) => pool && storage.save('deck', { ...deck, poolKey: poolKey(pool) } satisfies StoredDeck),
    [pool],
  )
  const savedDeck = storage.load<StoredDeck>('deck')
  const initialDeck = pool && savedDeck?.poolKey === poolKey(pool) ? savedDeck : undefined

  const start = async (set: MtgSet, mode: Mode) => {
    storage.remove('deck')
    setScreen({ kind: 'loading', set })
    try {
      const [cards, ratings] = await Promise.all([fetchSetPool(set), fetchSetRatings(set.code)])
      const setPool = withRatings(cards, ratings)
      set = setPool.set
      if (isUpcoming(set)) {
        const { complete, counts } = revealStatus(setPool)
        if (!canFillPack(setPool)) {
          throw new Error(
            `Not enough of ${set.name} is revealed to fill a pack yet: ${counts.common} commons, ` +
              `${counts.uncommon} uncommons and ${counts.rare + counts.mythic} rares/mythics are on Scryfall so far. ` +
              `Check back as previews go up (release ${formatDate(set.released_at)}).`,
          )
        }
        // Playable but partial: carry the counts along so every screen can show the caveat.
        if (!complete) {
          set = { ...set, preview: counts }
          setPool.set = set
        }
      } else if (setPool.byRarity.common.length < 20) throw new Error(`${set.name} doesn't have enough cards to open packs.`)
      if (mode === 'sealed') {
        const packs = openPrereleaseKit(setPool, rng, PRERELEASE_PACKS)
        setScreen({ kind: 'opening', set, packs, basicCards: setPool.basics, wrapperArt: pickWrapperArt(setPool) })
      } else {
        setScreen({
          kind: 'draft',
          set,
          state: startDraft(setPool, rng),
          basicCards: setPool.basics,
          wrapperArt: pickWrapperArt(setPool),
        })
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
    case 'opening':
      return (
        <PackOpening
          set={screen.set}
          packs={screen.packs}
          wrapperArt={screen.wrapperArt}
          doneLabel="Build your deck"
          onDone={() =>
            setScreen({
              kind: 'build',
              set: screen.set,
              mode: 'sealed',
              pool: screen.packs.flat().filter((p) => !isBasicLand(p.card)),
              basicCards: screen.basicCards,
            })
          }
        />
      )
    case 'draft':
      return (
        <DraftView
          set={screen.set}
          wrapperArt={screen.wrapperArt}
          state={screen.state}
          rng={rng}
          onRestart={home}
          onChange={(state) =>
            state.done
              ? setScreen({
                  kind: 'build',
                  set: screen.set,
                  mode: 'draft',
                  pool: state.picks[0].filter((p) => !isBasicLand(p.card)),
                  log: state.log,
                  basicCards: screen.basicCards,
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
          basicCards={screen.basicCards}
          set={screen.set}
          initialDeck={initialDeck}
          onDeckChange={saveDeck}
          title={`${screen.set.name} · ${screen.mode === 'sealed' ? 'Prerelease pool' : 'Draft pool'}`}
          onRestart={home}
        />
      )
  }
}
