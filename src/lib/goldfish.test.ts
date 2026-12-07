import { describe, expect, it } from 'vitest'
import { noBasics } from './deck'
import { buildLibrary, simulateHands } from './goldfish'
import { makeRng } from './rng'
import type { Card, PoolCard } from './types'

const spell = (i: number, cmc = 2): PoolCard => ({
  uid: `s${i}`,
  foil: false,
  card: { id: `s${i}`, name: `Spell ${i}`, set: 'tst', rarity: 'common', cmc, type_line: 'Creature — Bear', color_identity: ['G'] },
})
const spells = Array.from({ length: 23 }, (_, i) => spell(i, (i % 5) + 1))
const library = buildLibrary(spells, { ...noBasics(), G: 17 })

describe('goldfish', () => {
  it('builds a 40-card library with basics', () => {
    expect(library).toHaveLength(40)
    expect(library.filter((p) => p.card.name === 'Forest')).toHaveLength(17)
    expect(new Set(library.map((p) => p.uid)).size).toBe(40)
  })

  it('uses real basic land cards when provided', () => {
    const forest = { id: 'real', name: 'Forest', type_line: 'Basic Land — Forest' } as Card
    const lib = buildLibrary([], { ...noBasics(), G: 2 }, [forest])
    expect(lib.every((p) => p.card.id === 'real')).toBe(true)
  })

  it('matches the hypergeometric average for lands in hand', () => {
    const stats = simulateHands(library, 20_000, makeRng(5))
    // Expected lands in 7 from 17/40 = 7 * 17 / 40 = 2.975
    expect(stats.averageLands).toBeGreaterThan(2.9)
    expect(stats.averageLands).toBeLessThan(3.05)
    // P(2–5 lands in 7 from 17/40) ≈ 0.86
    expect(stats.keepable).toBeGreaterThan(0.83)
    expect(stats.keepable).toBeLessThan(0.89)
    // Land drop odds only get harder each turn.
    const chances = stats.landDrops.map((d) => d.chance)
    expect([...chances].sort((a, b) => b - a)).toEqual(chances)
  })
})
