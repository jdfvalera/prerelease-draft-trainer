import { openPack } from './packs'
import { cardColors, rateCard } from './ratings'
import { makeRng, type Rng } from './rng'
import { COLORS, type Color, type PoolCard, type SetPool } from './types'

export interface PickRecord {
  round: number
  pick: number
  chosen: PoolCard
  suggested: PoolCard
  pack: PoolCard[]
}

export interface DraftState {
  seats: number
  rounds: number
  round: number
  /** Pack currently in front of each seat. Seat 0 is you. */
  packs: PoolCard[][]
  /** Picks made by each seat. */
  picks: PoolCard[][]
  /** Unopened packs per seat for later rounds. */
  unopened: PoolCard[][][]
  log: PickRecord[]
  done: boolean
}

export function startDraft(pool: SetPool, rng: Rng = makeRng(), seats = 8, rounds = 3): DraftState {
  const unopened = Array.from({ length: seats }, () =>
    Array.from({ length: rounds }, () => openPack(pool, rng)),
  )
  return {
    seats,
    rounds,
    round: 0,
    packs: unopened.map((p) => p[0]),
    picks: Array.from({ length: seats }, () => []),
    unopened: unopened.map((p) => p.slice(1)),
    log: [],
    done: false,
  }
}

/**
 * Seconds allowed for a pick, MTGO-style: 5 seconds per card left in the
 * pack, so the first pick of a 14-card pack gets 70s and the last gets 5s.
 */
export function pickSeconds(cardsInPack: number): number {
  return Math.max(5, cardsInPack * 5)
}

/** How much each color has been invested in, weighted by card quality. */
export function colorCommitment(picks: PoolCard[]): Record<Color, number> {
  const w: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  for (const p of picks) {
    const colors = cardColors(p.card)
    for (const c of colors) w[c] += rateCard(p.card) / colors.length
  }
  return w
}

export function topColors(picks: PoolCard[], n = 2): Color[] {
  const w = colorCommitment(picks)
  return [...COLORS].sort((a, b) => w[b] - w[a]).slice(0, n).filter((c) => w[c] > 0)
}

/**
 * How attractive a card is to a drafter who already holds `picks`.
 * Early on it's raw power; as the draft goes on, staying in your two
 * colors matters more and more.
 */
export function pickScore(card: PoolCard, picks: PoolCard[]): number {
  const base = rateCard(card.card)
  if (picks.length < 3) return base
  const lane = topColors(picks)
  const colors = cardColors(card.card)
  const commitment = Math.min(1, picks.length / 15)
  if (!colors.length) return base + 0.1
  const offColor = colors.filter((c) => !lane.includes(c)).length
  return offColor === 0 ? base + 0.6 * commitment : base - offColor * 1.4 * commitment
}

export function bestPick(pack: PoolCard[], picks: PoolCard[], rng?: Rng, noise = 0): PoolCard {
  let best = pack[0]
  let bestScore = -Infinity
  for (const card of pack) {
    const s = pickScore(card, picks) + (rng && noise ? (rng() - 0.5) * noise : 0)
    if (s > bestScore) {
      best = card
      bestScore = s
    }
  }
  return best
}

/** You take `uid`; every bot picks; packs get passed (left, right, left). */
export function makePick(state: DraftState, uid: string, rng: Rng = makeRng()): DraftState {
  if (state.done) return state
  const mine = state.packs[0]
  const chosen = mine.find((c) => c.uid === uid)
  if (!chosen) throw new Error(`Card ${uid} is not in your pack`)

  const picks = state.picks.map((p) => [...p])
  const packs = state.packs.map((p) => [...p])
  const log = [
    ...state.log,
    {
      round: state.round,
      pick: state.log.filter((l) => l.round === state.round).length + 1,
      chosen,
      suggested: bestPick(mine, picks[0]),
      pack: mine,
    },
  ]

  for (let seat = 0; seat < state.seats; seat++) {
    const card = seat === 0 ? chosen : bestPick(packs[seat], picks[seat], rng, 0.8)
    picks[seat].push(card)
    packs[seat] = packs[seat].filter((c) => c.uid !== card.uid)
  }

  // Pass: rounds 1 & 3 go left (to seat+1), round 2 goes right.
  const dir = state.round % 2 === 0 ? 1 : -1
  let passed = packs.map((_, seat) => packs[(seat - dir + state.seats) % state.seats])

  let round = state.round
  let unopened = state.unopened
  let done = false
  if (passed[0].length === 0) {
    round += 1
    if (round >= state.rounds) {
      done = true
    } else {
      passed = unopened.map((u) => u[0])
      unopened = unopened.map((u) => u.slice(1))
    }
  }

  return { ...state, round, packs: passed, picks, unopened, log, done }
}
