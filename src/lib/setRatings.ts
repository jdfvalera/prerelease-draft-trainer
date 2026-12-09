import type { Card, MtgSet, SetPool } from './types'

/**
 * Ratings built from 17Lands' public game data by scripts/fetch-ratings.mjs
 * and shipped as static files in public/ratings/.
 */
export interface SetRatings {
  set: string
  source: string
  updated: string
  /** Games in the dataset. */
  games: number
  meanWinRate: number
  /** Card name → [rating 0–5, games-in-hand win rate, games in hand]. */
  cards: Record<string, [number, number, number]>
}

export async function fetchSetRatings(code: string): Promise<SetRatings | undefined> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}ratings/${code.toLowerCase()}.json`)
    // The dev server answers unknown paths with index.html, so check it's really JSON.
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return undefined
    return (await res.json()) as SetRatings
  } catch {
    return undefined // no data for this set (yet): the heuristic takes over
  }
}

function lookup(card: Card, ratings: SetRatings) {
  // 17Lands names double-faced cards by their front face; Scryfall uses "Front // Back".
  return ratings.cards[card.name] ?? ratings.cards[card.card_faces?.[0]?.name ?? card.name.split(' // ')[0]]
}

export function applyRatings(card: Card, ratings: SetRatings): Card {
  const hit = lookup(card, ratings)
  return hit ? { ...card, rating: hit[0], gihWr: hit[1] } : card
}

/** Attach real ratings to every card in a set's pool and note it on the set. */
export function withRatings(pool: SetPool, ratings: SetRatings | undefined): SetPool {
  if (!ratings) return pool
  const byRarity = Object.fromEntries(
    Object.entries(pool.byRarity).map(([r, cards]) => [r, cards.map((c) => applyRatings(c, ratings))]),
  ) as SetPool['byRarity']
  // Older sets share one array for rares and mythics, so count distinct names.
  const rated = new Set(Object.values(byRarity).flat().filter((c) => c.rating !== undefined).map((c) => c.name)).size
  return { ...pool, byRarity, set: { ...pool.set, ratings: { games: ratings.games, updated: ratings.updated, rated } } }
}

/** One line on where the hints come from, for the draft and pick review screens. */
export function ratingsNote(set: MtgSet): string {
  if (!set.ratings) return 'Hints come from a rules-text heuristic: 17Lands has no data for this set yet.'
  const games = set.ratings.games.toLocaleString('en-US')
  return (
    `Hints come from 17Lands win rates (games in hand, ${games} Premier Draft games, updated ${set.ratings.updated}). ` +
    `The number on each card is its rating out of 5 and its win rate when drawn; ` +
    `cards without enough games fall back to a heuristic.`
  )
}

/** Badge text for a card during a draft: rating, plus its real win rate when there is one. */
export function ratingBadge(card: Card, rating: number): string {
  return card.gihWr === undefined ? rating.toFixed(1) : `${rating.toFixed(1)} · ${(card.gihWr * 100).toFixed(1)}%`
}
