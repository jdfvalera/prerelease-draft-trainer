import { BASIC_NAMES, isLand, type Basics } from './deck'
import { makeRng, type Rng } from './rng'
import { COLORS, type Card, type PoolCard } from './types'

/** Turn a deck (spells + nonbasic lands) and basic counts into a 40-card library. */
export function buildLibrary(deck: PoolCard[], basics: Basics, basicCards: Card[] = []): PoolCard[] {
  const lib = [...deck]
  for (const c of COLORS) {
    const name = BASIC_NAMES[c]
    const card: Card = basicCards.find((b) => b.name === name) ?? {
      id: `basic-${c}`,
      name,
      set: '',
      rarity: 'common',
      cmc: 0,
      type_line: `Basic Land — ${name}`,
      color_identity: [c],
    }
    for (let i = 0; i < basics[c]; i++) lib.push({ uid: `basic-${c}-${i}`, card, foil: false })
  }
  return lib
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export interface HandStats {
  trials: number
  averageLands: number
  /** Share of opening 7s with 2–5 lands, the usual keep range. */
  keepable: number
  /** On the play: chance of having hit every land drop by turn N. */
  landDrops: { turn: number; chance: number }[]
  /** Chance of having a spell with mana value ≤ 2 and two lands by turn 2. */
  twoDropOnCurve: number
}

/** Monte Carlo the deck's opening hands and early land drops (on the play, no mulligans). */
export function simulateHands(cards: PoolCard[], trials = 10_000, rng: Rng = makeRng()): HandStats {
  const turns = [2, 3, 4, 5]
  const hits = turns.map(() => 0)
  let lands7 = 0
  let keepable = 0
  let twoDrop = 0

  for (let t = 0; t < trials; t++) {
    const lib = shuffle(cards, rng)
    const opening = lib.slice(0, 7)
    const l7 = opening.filter(isLand).length
    lands7 += l7
    if (l7 >= 2 && l7 <= 5) keepable++

    // On the play you draw on turn 2 onward: by turn N you've seen 7 + (N - 1) cards.
    turns.forEach((turn, i) => {
      if (lib.slice(0, 6 + turn).filter(isLand).length >= turn) hits[i]++
    })

    const seenT2 = lib.slice(0, 8)
    if (seenT2.filter(isLand).length >= 2 && seenT2.some((p) => !isLand(p) && p.card.cmc <= 2)) twoDrop++
  }

  return {
    trials,
    averageLands: lands7 / trials,
    keepable: keepable / trials,
    landDrops: turns.map((turn, i) => ({ turn, chance: hits[i] / trials })),
    twoDropOnCurve: twoDrop / trials,
  }
}
