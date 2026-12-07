import { shuffle } from './goldfish'
import { makeRng, type Rng } from './rng'
import type { Card, PoolCard } from './types'

/**
 * A single-player playtest table: the zones of a game of Magic and the
 * moves you make in them. Pure functions over plain data so every move
 * can be undone and tested.
 */
export type ZoneId = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile'
export const ZONES: ZoneId[] = ['library', 'hand', 'battlefield', 'graveyard', 'exile']

export interface PlayCard {
  id: string
  card: Card
  tapped: boolean
  faceDown: boolean
  /** +1/+1 counters (negative for -1/-1). */
  counters: number
  /** Battlefield position in percent of the battlefield's size. */
  x: number
  y: number
  /** Tokens stop existing when they leave the battlefield. */
  token?: boolean
}

export interface Table {
  /** Library index 0 is the top card; graveyard and exile put the newest card last. */
  zones: Record<ZoneId, PlayCard[]>
  life: number
  turn: number
  mulligans: number
  /** London mulligan: cards still to put on the bottom. */
  toBottom: number
  nextTokenId: number
}

export type Action =
  | { type: 'draw'; n?: number }
  | { type: 'move'; id: string; to: ZoneId; position?: 'top' | 'bottom'; x?: number; y?: number }
  | { type: 'tap'; id: string }
  | { type: 'untapAll' }
  | { type: 'nextTurn' }
  | { type: 'shuffle' }
  | { type: 'mill'; n?: number }
  | { type: 'life'; delta: number }
  | { type: 'counter'; id: string; delta: number }
  | { type: 'flip'; id: string }
  | { type: 'token'; id: string }
  | { type: 'mulligan' }

export const STARTING_LIFE = 20
export const HAND_SIZE = 7

const isLandCard = (c: Card) => /\bLand\b/.test(c.card_faces?.[0]?.type_line ?? c.type_line)

function toPlayCard(p: PoolCard): PlayCard {
  return { id: p.uid, card: p.card, tapped: false, faceDown: false, counters: 0, x: 0, y: 0 }
}

/** Shuffle the deck and draw an opening hand. */
export function newTable(library: PoolCard[], rng: Rng = makeRng()): Table {
  const cards = shuffle(library.map(toPlayCard), rng)
  return {
    zones: {
      library: cards.slice(HAND_SIZE),
      hand: cards.slice(0, HAND_SIZE),
      battlefield: [],
      graveyard: [],
      exile: [],
    },
    life: STARTING_LIFE,
    turn: 1,
    mulligans: 0,
    toBottom: 0,
    nextTokenId: 1,
  }
}

export function findCard(t: Table, id: string): { zone: ZoneId; card: PlayCard } | undefined {
  for (const zone of ZONES) {
    const card = t.zones[zone].find((c) => c.id === id)
    if (card) return { zone, card }
  }
  return undefined
}

/** How auto-placed cards are spaced, in percent of the battlefield: depends on screen and card size. */
export interface Layout {
  perRow: number
  step: number
}
export const DEFAULT_LAYOUT: Layout = { perRow: 10, step: 9.8 }

/** Where a card lands if you play it without dragging: lands along the bottom, spells along the top. */
export function autoPosition(t: Table, card: Card, layout: Layout = DEFAULT_LAYOUT): { x: number; y: number } {
  const land = isLandCard(card)
  const lane = t.zones.battlefield.filter((c) => isLandCard(c.card) === land && !c.token)
  const n = lane.length
  const { perRow, step } = layout
  return { x: 1 + (n % perRow) * step, y: land ? 62 - Math.floor(n / perRow) * 8 : 4 + Math.floor(n / perRow) * 8 }
}

const updateCard = (t: Table, id: string, fn: (c: PlayCard) => PlayCard): Table => {
  const found = findCard(t, id)
  if (!found) return t
  return { ...t, zones: { ...t.zones, [found.zone]: t.zones[found.zone].map((c) => (c.id === id ? fn(c) : c)) } }
}

function drawCards(t: Table, n: number): Table {
  const drawn = t.zones.library.slice(0, n)
  return {
    ...t,
    zones: { ...t.zones, library: t.zones.library.slice(n), hand: [...t.zones.hand, ...drawn] },
  }
}

function move(t: Table, a: Extract<Action, { type: 'move' }>, layout: Layout): Table {
  const found = findCard(t, a.id)
  if (!found) return t
  const { zone: from, card } = found
  const without = { ...t.zones, [from]: t.zones[from].filter((c) => c.id !== a.id) }

  // Tokens cease to exist anywhere but the battlefield.
  if (card.token && a.to !== 'battlefield') return { ...t, zones: without }

  const leavingBattlefield = from === 'battlefield' && a.to !== 'battlefield'
  const moved: PlayCard = leavingBattlefield ? { ...card, tapped: false, counters: 0, faceDown: false } : { ...card }

  let toBottom = t.toBottom
  if (a.to === 'battlefield') {
    const pos = a.x !== undefined && a.y !== undefined ? { x: a.x, y: a.y } : autoPosition({ ...t, zones: without }, card.card, layout)
    moved.x = pos.x
    moved.y = pos.y
  }

  let dest: PlayCard[]
  if (a.to === 'library') {
    dest = a.position === 'bottom' ? [...without.library, moved] : [moved, ...without.library]
    if (from === 'hand' && a.position === 'bottom' && toBottom > 0) toBottom--
  } else {
    // Appending also brings a repositioned battlefield card to the front.
    dest = [...without[a.to], moved]
  }

  return { ...t, toBottom, zones: { ...without, [a.to]: dest } }
}

export function reduce(t: Table, a: Action, rng: Rng = makeRng(), layout: Layout = DEFAULT_LAYOUT): Table {
  switch (a.type) {
    case 'draw':
      return t.toBottom > 0 ? t : drawCards(t, a.n ?? 1)
    case 'move':
      return move(t, a, layout)
    case 'tap':
      return updateCard(t, a.id, (c) => ({ ...c, tapped: !c.tapped }))
    case 'untapAll':
      return { ...t, zones: { ...t.zones, battlefield: t.zones.battlefield.map((c) => ({ ...c, tapped: false })) } }
    case 'nextTurn': {
      if (t.toBottom > 0) return t
      const untapped = reduce(t, { type: 'untapAll' })
      return drawCards({ ...untapped, turn: t.turn + 1 }, 1)
    }
    case 'shuffle':
      return { ...t, zones: { ...t.zones, library: shuffle(t.zones.library, rng) } }
    case 'mill': {
      const n = a.n ?? 1
      const milled = t.zones.library.slice(0, n)
      return { ...t, zones: { ...t.zones, library: t.zones.library.slice(n), graveyard: [...t.zones.graveyard, ...milled] } }
    }
    case 'life':
      return { ...t, life: t.life + a.delta }
    case 'counter':
      return updateCard(t, a.id, (c) => ({ ...c, counters: c.counters + a.delta }))
    case 'flip':
      return updateCard(t, a.id, (c) => ({ ...c, faceDown: !c.faceDown }))
    case 'token': {
      const found = findCard(t, a.id)
      if (!found || found.zone !== 'battlefield') return t
      const src = found.card
      const token: PlayCard = {
        ...src,
        id: `token-${t.nextTokenId}`,
        token: true,
        tapped: false,
        counters: 0,
        x: Math.min(src.x + 3, 90),
        y: Math.min(src.y + 4, 80),
      }
      return {
        ...t,
        nextTokenId: t.nextTokenId + 1,
        zones: { ...t.zones, battlefield: [...t.zones.battlefield, token] },
      }
    }
    case 'mulligan': {
      // London mulligan: only before you've started playing.
      if (t.turn !== 1 || t.zones.battlefield.length || t.zones.graveyard.length || t.zones.exile.length) return t
      if (t.mulligans >= HAND_SIZE - 1) return t
      const all = shuffle([...t.zones.hand, ...t.zones.library], rng)
      const mulligans = t.mulligans + 1
      return {
        ...t,
        mulligans,
        toBottom: mulligans,
        zones: { ...t.zones, hand: all.slice(0, HAND_SIZE), library: all.slice(HAND_SIZE) },
      }
    }
  }
}

export const cardCount = (t: Table) => ZONES.reduce((n, z) => n + t.zones[z].filter((c) => !c.token).length, 0)
