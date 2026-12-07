import type { MtgSet, SetPool } from './types'

/**
 * Upcoming sets: ones Wizards is still previewing. Prereleases happen a week
 * before release, so the trainer has to offer a set before it's out, as soon
 * as the full card list is on Scryfall.
 */

/** How far ahead to list upcoming sets. Previews start roughly a month out. */
export const UPCOMING_WINDOW_DAYS = 90
/** Below this many cards on Scryfall, an upcoming set clearly isn't fully revealed yet. */
export const MIN_SET_CARDS = 150

/**
 * A fully revealed Play Booster set has about 80 commons, 100 uncommons and 60
 * rares (Bloomburrow: 81 / 100 / 60). Commons are revealed last, so a set
 * that clears these bars is complete or very close to it.
 */
export const FULL_SET_MINIMUMS = { common: 60, uncommon: 50, rare: 30 } as const
/** A typical fully revealed Play Booster set, for "N of about M revealed" messages. */
export const FULL_SET_SIZE = { common: 81, uncommon: 100, rare: 60, mythic: 20 } as const

export const today = () => new Date().toISOString().slice(0, 10)

export function isUpcoming(set: Pick<MtgSet, 'released_at'>, now = today()): boolean {
  return set.released_at > now
}

/** Whole days from `now` until the set releases (0 or less once it's out). */
export function daysUntil(date: string, now = today()): number {
  return Math.round((Date.parse(date) - Date.parse(now)) / 86_400_000)
}

/** Released sets, plus sets releasing within the window (they may still be mid-preview). */
export function isListable(
  set: Pick<MtgSet, 'released_at'> & { card_count: number },
  now = today(),
): boolean {
  if (!isUpcoming(set, now)) return set.card_count >= MIN_SET_CARDS
  return set.card_count > 0 && daysUntil(set.released_at, now) <= UPCOMING_WINDOW_DAYS
}

export interface RevealStatus {
  complete: boolean
  counts: { common: number; uncommon: number; rare: number; mythic: number }
}

export function revealStatus(pool: SetPool): RevealStatus {
  const { common, uncommon, rare, mythic } = pool.byRarity
  // fetchSetPool aliases mythics to rares when a set has none; don't count them twice.
  const counts = { common: common.length, uncommon: uncommon.length, rare: rare.length, mythic: mythic === rare ? 0 : mythic.length }
  const complete =
    counts.common >= FULL_SET_MINIMUMS.common &&
    counts.uncommon >= FULL_SET_MINIMUMS.uncommon &&
    counts.rare >= FULL_SET_MINIMUMS.rare
  return { complete, counts }
}

export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
