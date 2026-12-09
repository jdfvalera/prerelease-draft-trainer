import { makeRng, pickOne, sample, weighted, type Rng } from './rng'
import type { Card, MtgSet, PoolCard, Rarity, SetPool } from './types'

/**
 * How a booster is put together. Real collation varies set by set (WotC
 * publishes the details in each set's "Collecting …" article). These
 * profiles model the main pack types; the rates are approximations.
 */
export interface Collation {
  name: string
  commons: number
  uncommons: number
  /** Chance the rare slot is a mythic instead. */
  mythicChance: number
  /** Play Boosters: one extra non-foil card of any rarity. */
  wildcard: boolean
  /** 'extra': a dedicated foil slot. A number: chance a foil replaces one common. */
  foil: 'extra' | number
  /** Basic (or common dual) land slot. */
  landSlot: boolean
  /** Play Boosters: chance the land slot holds a common nonbasic land instead of a basic. */
  dualLandChance: number
}

/** Murders at Karlov Manor (Feb 2024) replaced Draft and Set Boosters with Play Boosters. */
export const PLAY_BOOSTER_START = '2024-02-09'

/** 14 cards: 7C · 3U · R/M · wildcard · foil wildcard · land. */
export const PLAY_BOOSTER: Collation = {
  name: 'Play Booster',
  commons: 7,
  uncommons: 3,
  mythicChance: 1 / 7,
  wildcard: true,
  foil: 'extra',
  landSlot: true,
  dualLandChance: 1 / 3,
}

/** 15 cards: 10C · 3U · R/M · basic land, with a foil replacing a common in about 1 in 3 packs. */
export const DRAFT_BOOSTER: Collation = {
  name: 'Draft Booster',
  commons: 10,
  uncommons: 3,
  mythicChance: 1 / 8,
  wildcard: false,
  foil: 1 / 3,
  landSlot: true,
  dualLandChance: 0,
}

/** Older Masters sets: 15 cards, no land slot, a foil in every pack. */
export const MASTERS_DRAFT_BOOSTER: Collation = {
  ...DRAFT_BOOSTER,
  name: 'Draft Booster',
  foil: 'extra',
  landSlot: false,
}

export function collationFor(set: Pick<MtgSet, 'released_at' | 'set_type'>): Collation {
  if (set.released_at >= PLAY_BOOSTER_START) return PLAY_BOOSTER
  return set.set_type === 'masters' ? MASTERS_DRAFT_BOOSTER : DRAFT_BOOSTER
}

export function packSize(c: Collation): number {
  return c.commons + c.uncommons + 1 + (c.wildcard ? 1 : 0) + (c.foil === 'extra' ? 1 : 0) + (c.landSlot ? 1 : 0)
}

const WILDCARD_WEIGHTS: Record<Rarity, number> = { common: 40, uncommon: 40, rare: 17, mythic: 3 }
const FOIL_WEIGHTS: Record<Rarity, number> = { common: 65, uncommon: 25, rare: 8.5, mythic: 1.5 }

let uidCounter = 0
const toPoolCard = (card: Card, foil = false): PoolCard => ({ uid: `${card.id}-${uidCounter++}`, card, foil })

export const isBasicLand = (card: Card) => /\bBasic\b.*\bLand\b/.test(card.type_line)
const isNonbasicLand = (card: Card) => /\bLand\b/.test(card.type_line) && !/\bCreature\b/.test(card.type_line) && !isBasicLand(card)

function pickRarity(pool: SetPool, weights: Record<Rarity, number>, rng: Rng): Card {
  const available = Object.fromEntries(
    (Object.keys(weights) as Rarity[]).map((r) => [r, pool.byRarity[r].length ? weights[r] : 0]),
  ) as Record<Rarity, number>
  return pickOne(pool.byRarity[weighted(available, rng)], rng)
}

/**
 * Open one booster. Cards come out in pack order: rare first, then
 * uncommons, commons, wildcards and the land.
 */
export function openPack(pool: SetPool, rng: Rng = makeRng(), collation = collationFor(pool.set)): PoolCard[] {
  // In Play Boosters, common duals live in the land slot instead of the common slots.
  const commonDuals = collation.dualLandChance > 0 ? pool.byRarity.common.filter(isNonbasicLand) : []
  const commonPool = commonDuals.length ? pool.byRarity.common.filter((c) => !isNonbasicLand(c)) : pool.byRarity.common

  const foilReplacesCommon = typeof collation.foil === 'number' && rng() < collation.foil
  const commonCount = collation.commons - (foilReplacesCommon ? 1 : 0)

  // Mid-preview sets can have mythics revealed but no rares (or the reverse).
  const mythicRoll = rng() < collation.mythicChance
  const rarity: Rarity =
    (mythicRoll && pool.byRarity.mythic.length) || !pool.byRarity.rare.length ? 'mythic' : 'rare'
  const pack: PoolCard[] = [
    pickOne(pool.byRarity[rarity], rng),
    ...sample(pool.byRarity.uncommon, collation.uncommons, rng),
    ...sample(commonPool, commonCount, rng),
  ].map((c) => toPoolCard(c))

  if (collation.wildcard) pack.push(toPoolCard(pickRarity(pool, WILDCARD_WEIGHTS, rng)))
  if (collation.foil === 'extra' || foilReplacesCommon) pack.push(toPoolCard(pickRarity(pool, FOIL_WEIGHTS, rng), true))
  if (collation.landSlot) {
    const land = commonDuals.length && rng() < collation.dualLandChance ? pickOne(commonDuals, rng) : pool.basics.length ? pickOne(pool.basics, rng) : undefined
    if (land) pack.push(toPoolCard(land))
  }
  return pack
}

/**
 * Whether a set has enough distinct cards to fill every slot of a pack. Only
 * matters for sets that are still being previewed.
 */
export function canFillPack(pool: SetPool, collation = collationFor(pool.set)): boolean {
  const commons = pool.byRarity.common.filter((c) => !(collation.dualLandChance > 0 && isNonbasicLand(c))).length
  return (
    commons >= collation.commons &&
    pool.byRarity.uncommon.length >= collation.uncommons &&
    pool.byRarity.rare.length + pool.byRarity.mythic.length > 0
  )
}

/**
 * Every prerelease kit comes with a date-stamped foil promo: one rare or
 * mythic from the set, on top of the six boosters.
 */
export function prereleasePromo(pool: SetPool, rng: Rng = makeRng(), collation = collationFor(pool.set)): PoolCard {
  const rarity: Rarity =
    (rng() < collation.mythicChance && pool.byRarity.mythic.length) || !pool.byRarity.rare.length ? 'mythic' : 'rare'
  return { ...toPoolCard(pickOne(pool.byRarity[rarity], rng), true), promo: true }
}

/** A prerelease kit: six boosters, then the promo as its own one-card "pack" so it gets its own reveal. */
export function openPrereleaseKit(pool: SetPool, rng: Rng = makeRng(), packs = 6): PoolCard[][] {
  return [...openPacks(pool, packs, rng), [prereleasePromo(pool, rng)]]
}

export const isPromoPack = (pack: PoolCard[]) => pack.length === 1 && !!pack[0].promo

export function openPacks(pool: SetPool, count: number, rng: Rng = makeRng()): PoolCard[][] {
  return Array.from({ length: count }, () => openPack(pool, rng))
}
