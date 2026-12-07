import { makeRng, pickOne, sample, weighted, type Rng } from './rng'
import type { Card, PoolCard, Rarity, SetPool } from './types'

/**
 * Approximation of a Play Booster (the pack used at prereleases and drafts
 * since Murders at Karlov Manor):
 *
 *   7 commons · 3 uncommons · 1 rare/mythic · 1 wildcard · 1 foil wildcard · 1 basic land
 *
 * The real collation has more nuance (special guests, land-slot duals, etc.),
 * but this is close enough to practice evaluating packs.
 */
export const PACK_LAYOUT = { commons: 7, uncommons: 3 }
const MYTHIC_CHANCE = 1 / 8
const WILDCARD_WEIGHTS: Record<Rarity, number> = { common: 40, uncommon: 40, rare: 17, mythic: 3 }
const FOIL_WEIGHTS: Record<Rarity, number> = { common: 65, uncommon: 25, rare: 8.5, mythic: 1.5 }

let uidCounter = 0
const toPoolCard = (card: Card, foil = false): PoolCard => ({ uid: `${card.id}-${uidCounter++}`, card, foil })

function rareSlot(pool: SetPool, rng: Rng): Card {
  const rarity: Rarity = rng() < MYTHIC_CHANCE ? 'mythic' : 'rare'
  return pickOne(pool.byRarity[rarity].length ? pool.byRarity[rarity] : pool.byRarity.rare, rng)
}

function anyRarity(pool: SetPool, weights: Record<Rarity, number>, rng: Rng): Card {
  const available = Object.fromEntries(
    (Object.keys(weights) as Rarity[]).map((r) => [r, pool.byRarity[r].length ? weights[r] : 0]),
  ) as Record<Rarity, number>
  return pickOne(pool.byRarity[weighted(available, rng)], rng)
}

export function openPack(pool: SetPool, rng: Rng = makeRng()): PoolCard[] {
  const commons = sample(pool.byRarity.common, PACK_LAYOUT.commons, rng)
  const uncommons = sample(pool.byRarity.uncommon, PACK_LAYOUT.uncommons, rng)
  const pack = [
    rareSlot(pool, rng),
    ...uncommons,
    ...commons,
    anyRarity(pool, WILDCARD_WEIGHTS, rng),
  ].map((c) => toPoolCard(c))
  pack.push(toPoolCard(anyRarity(pool, FOIL_WEIGHTS, rng), true))
  if (pool.basics.length) pack.push(toPoolCard(pickOne(pool.basics, rng)))
  return pack
}

export function openPacks(pool: SetPool, count: number, rng: Rng = makeRng()): PoolCard[][] {
  return Array.from({ length: count }, () => openPack(pool, rng))
}

export const isBasicLand = (card: Card) => /\bBasic\b.*\bLand\b/.test(card.type_line)
