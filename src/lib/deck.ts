import { isBasicLand } from './packs'
import { cardColors, rateCard, typeLine } from './ratings'
import { COLORS, type Color, type PoolCard } from './types'

export const BASIC_NAMES: Record<Color, string> = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
}

export type Basics = Record<Color, number>
export const noBasics = (): Basics => ({ W: 0, U: 0, B: 0, R: 0, G: 0 })

export const DECK_SIZE = 40
export const LAND_TARGET = 17
export const SPELL_TARGET = DECK_SIZE - LAND_TARGET

export const isLand = (p: PoolCard) => /\bland\b/.test(typeLine(p.card))
export const isCreature = (p: PoolCard) => /\bcreature\b/.test(typeLine(p.card))

export function countPips(manaCost: string | undefined): Basics {
  const out = noBasics()
  for (const [, sym] of (manaCost ?? '').matchAll(/\{([^}]+)\}/g)) {
    for (const c of COLORS) if (sym.split('/').includes(c)) out[c]++
  }
  return out
}

export interface DeckStats {
  total: number
  lands: number
  creatures: number
  noncreatureSpells: number
  curve: number[] // index = mana value, 6 = 6+
  pips: Basics
  averageCmc: number
}

export function deckStats(deck: PoolCard[], basics: Basics): DeckStats {
  const basicCount = COLORS.reduce((s, c) => s + basics[c], 0)
  const spells = deck.filter((p) => !isLand(p))
  const curve = Array<number>(7).fill(0)
  const pips = noBasics()
  for (const p of spells) {
    curve[Math.min(6, Math.floor(p.card.cmc))]++
    const cost = p.card.mana_cost || p.card.card_faces?.[0]?.mana_cost
    const cp = countPips(cost)
    for (const c of COLORS) pips[c] += cp[c]
  }
  return {
    total: deck.length + basicCount,
    lands: deck.length - spells.length + basicCount,
    creatures: spells.filter(isCreature).length,
    noncreatureSpells: spells.filter((p) => !isCreature(p)).length,
    curve,
    pips,
    averageCmc: spells.length ? spells.reduce((s, p) => s + p.card.cmc, 0) / spells.length : 0,
  }
}

/** Split basics proportionally to colored pips (largest-remainder rounding). */
export function suggestBasics(deck: PoolCard[], landTarget = LAND_TARGET): Basics {
  const nonbasicLands = deck.filter(isLand).length
  const needed = Math.max(0, landTarget - nonbasicLands)
  const { pips } = deckStats(deck, noBasics())
  const totalPips = COLORS.reduce((s, c) => s + pips[c], 0)
  const out = noBasics()
  if (!totalPips || !needed) return out

  const exact = COLORS.map((c) => ({ c, v: (pips[c] / totalPips) * needed }))
  for (const { c, v } of exact) out[c] = Math.floor(v)
  let left = needed - COLORS.reduce((s, c) => s + out[c], 0)
  for (const { c } of [...exact].sort((a, b) => (b.v % 1) - (a.v % 1))) {
    if (left-- <= 0) break
    out[c]++
  }
  return out
}

export interface AutoBuild {
  colors: Color[]
  deck: PoolCard[]
  basics: Basics
}

/**
 * Build a reasonable two-color deck from a pool: try every color pair, take
 * the 23 best castable spells, keep the pair with the highest total rating.
 */
export function autoBuild(pool: PoolCard[]): AutoBuild {
  const candidates = pool.filter((p) => !isBasicLand(p.card))
  let best: AutoBuild & { score: number } = { colors: [], deck: [], basics: noBasics(), score: -1 }

  for (let i = 0; i < COLORS.length; i++) {
    for (let j = i + 1; j < COLORS.length; j++) {
      const pair = [COLORS[i], COLORS[j]]
      const playable = candidates
        .filter((p) => !isLand(p) && cardColors(p.card).every((c) => pair.includes(c)))
        .sort((a, b) => rateCard(b.card) - rateCard(a.card))
        .slice(0, SPELL_TARGET)
      const score = playable.reduce((s, p) => s + rateCard(p.card), 0)
      if (score > best.score) {
        const lands = candidates.filter(
          (p) => isLand(p) && cardColors(p.card).length > 0 && cardColors(p.card).every((c) => pair.includes(c)),
        )
        const deck = [...playable, ...lands.slice(0, 2)]
        best = { colors: pair, deck, basics: suggestBasics(deck), score }
      }
    }
  }
  const { score: _score, ...build } = best
  return build
}

export function exportDeck(deck: PoolCard[], basics: Basics, sideboard: PoolCard[]): string {
  const counts = (cards: PoolCard[]) => {
    const m = new Map<string, number>()
    for (const p of cards) m.set(p.card.name, (m.get(p.card.name) ?? 0) + 1)
    return [...m].map(([name, n]) => `${n} ${name}`)
  }
  const basicLines = COLORS.filter((c) => basics[c] > 0).map((c) => `${basics[c]} ${BASIC_NAMES[c]}`)
  const side = counts(sideboard.filter((p) => !isBasicLand(p.card)))
  return ['Deck', ...counts(deck), ...basicLines, '', 'Sideboard', ...side].join('\n')
}
