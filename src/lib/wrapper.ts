import type { Card, Color, SetPool } from './types'

/** Art shown on a booster wrapper, taken from one of the set's own cards. */
export interface WrapperArt {
  url: string
  cardName: string
  artist?: string
  colors: Color[]
}

/** Stable string hash so a set always gets the same wrapper art. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function artOf(card: Card): string | undefined {
  return card.image_uris?.art_crop ?? card.card_faces?.[0]?.image_uris?.art_crop
}

/**
 * Pick a few headline cards to put on the set's wrappers, the way real
 * packs feature the set's marquee characters. Prefers legendary mythics,
 * then mythics, then rares. Real sets ship several wrapper designs, so we
 * return up to `count` and rotate through them pack by pack.
 */
export function pickWrapperArt(pool: SetPool, count = 3): WrapperArt[] {
  const tiers = [
    pool.byRarity.mythic.filter((c) => /\bLegendary\b/.test(c.type_line)),
    pool.byRarity.mythic,
    pool.byRarity.rare,
  ]
  const seen = new Set<string>()
  const out: WrapperArt[] = []
  for (const tier of tiers) {
    const ranked = tier.filter((c) => artOf(c)).sort((a, b) => hash(pool.set.code + a.name) - hash(pool.set.code + b.name))
    for (const card of ranked) {
      if (out.length >= count) return out
      if (seen.has(card.name)) continue
      seen.add(card.name)
      out.push({ url: artOf(card)!, cardName: card.name, artist: card.artist, colors: card.colors ?? card.card_faces?.[0]?.colors ?? [] })
    }
  }
  return out
}

const PALETTE: Record<Color | 'C', [string, string]> = {
  W: ['#e9dfb8', '#8a7a45'],
  U: ['#2f6fb3', '#132c4d'],
  B: ['#4b3f57', '#16121b'],
  R: ['#c2452d', '#4d160c'],
  G: ['#2f7f4c', '#10301c'],
  C: ['#8d8a83', '#2b2a27'],
}

/** Wrapper colors derived from the featured card's colors. */
export function wrapperGradient(colors: Color[]): string {
  const [a, b] = colors.length ? colors : (['C'] as const)
  const top = PALETTE[a][0]
  const bottom = PALETTE[b ?? a][1]
  return `linear-gradient(160deg, ${top} 0%, ${bottom} 100%)`
}
