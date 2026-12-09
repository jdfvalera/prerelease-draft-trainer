import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { MIN_GAMES, tallyGames, toRatings } from './fetch-ratings.mjs'

const csv = (lines) => Readable.from([gzipSync(lines.join('\n'))])

describe('fetch-ratings', () => {
  it('counts games in hand, including names with commas', async () => {
    const tally = await tallyGames(
      csv([
        'won,"opening_hand_Kogla, the Titan Ape","drawn_Kogla, the Titan Ape",opening_hand_Shock,drawn_Shock',
        'True,1,0,0,0',
        'False,0,1,0,1',
        'True,0,0,0,0',
      ]),
    )
    expect(tally.total).toBe(3)
    expect(tally.cards).toEqual([
      expect.objectContaining({ name: 'Kogla, the Titan Ape', games: 2, wins: 1 }),
      expect.objectContaining({ name: 'Shock', games: 1, wins: 0 }),
    ])
  })

  it('centres the set average at 2.5 and drops thin samples', () => {
    const card = (name, games, wr) => ({ name, games, wins: Math.round(games * wr) })
    const { cards } = toRatings({
      total: 10000,
      cards: [card('Good', 1000, 0.6), card('Bad', 1000, 0.5), card('Rare sight', MIN_GAMES - 1, 0.9)],
    })
    expect(cards.Good[0]).toBeGreaterThan(2.5)
    expect(cards.Bad[0]).toBeLessThan(2.5)
    expect(cards.Good[0] + cards.Bad[0]).toBeCloseTo(5)
    expect(cards['Rare sight']).toBeUndefined()
  })
})
