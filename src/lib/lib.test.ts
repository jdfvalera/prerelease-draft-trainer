import { describe, expect, it } from 'vitest'
import fixture from './__fixtures__/blb.json'
import { autoBuild, deckStats, exportDeck, noBasics, suggestBasics } from './deck'
import { bestPick, makePick, pickSeconds, startDraft, topColors } from './draft'
import {
  canFillPack,
  collationFor,
  DRAFT_BOOSTER,
  isPromoPack,
  MASTERS_DRAFT_BOOSTER,
  openPack,
  openPacks,
  openPrereleaseKit,
  packSize,
  PLAY_BOOSTER,
  prereleasePromo,
} from './packs'
import { heuristicRating, isRemoval, rateCard, rulesText } from './ratings'
import blbRatings from '../../public/ratings/blb.json'
import { applyRatings, ratingBadge, withRatings, type SetRatings } from './setRatings'
import { makeRng } from './rng'
import { daysUntil, isListable, isUpcoming, revealStatus } from './upcoming'
import { pickWrapperArt } from './wrapper'
import type { Card, PoolCard, Rarity, SetPool } from './types'

function loadPool(): SetPool {
  const cards = fixture.cards as Card[]
  const byRarity: Record<Rarity, Card[]> = { common: [], uncommon: [], rare: [], mythic: [] }
  for (const c of cards) byRarity[c.rarity].push(c)
  return { set: fixture.set, byRarity, basics: fixture.basics as Card[] }
}

const pool = loadPool()
const byName = (name: string) => (fixture.cards as Card[]).find((c) => c.name === name)!

describe('packs', () => {
  it('builds a 14-card play booster', () => {
    const pack = openPack(pool, makeRng(1))
    expect(pack).toHaveLength(14)
    expect(pack.filter((p) => p.foil)).toHaveLength(1)
    expect(pack[pack.length - 1].card.type_line).toMatch(/Land/)
    expect(['rare', 'mythic']).toContain(pack[0].card.rarity)
  })

  it('picks the pack type from the release date', () => {
    expect(collationFor({ released_at: '2024-08-02', set_type: 'expansion' })).toBe(PLAY_BOOSTER)
    expect(collationFor({ released_at: '2025-01-24', set_type: 'masters' })).toBe(PLAY_BOOSTER)
    expect(collationFor({ released_at: '2018-07-13', set_type: 'core' })).toBe(DRAFT_BOOSTER)
    expect(collationFor({ released_at: '2021-02-19', set_type: 'masters' })).toBe(MASTERS_DRAFT_BOOSTER)
    expect(packSize(PLAY_BOOSTER)).toBe(14)
    expect(packSize(DRAFT_BOOSTER)).toBe(15)
    expect(packSize(MASTERS_DRAFT_BOOSTER)).toBe(15)
  })

  it('builds 15-card draft boosters for older sets', () => {
    let foils = 0
    for (let seed = 0; seed < 300; seed++) {
      const pack = openPack(pool, makeRng(seed), DRAFT_BOOSTER)
      expect(pack).toHaveLength(15)
      expect(pack.filter((p) => p.card.rarity === 'uncommon' && !p.foil).length).toBeGreaterThanOrEqual(3)
      foils += pack.filter((p) => p.foil).length
    }
    // A foil shows up in roughly 1 pack in 3.
    expect(foils / 300).toBeGreaterThan(0.25)
    expect(foils / 300).toBeLessThan(0.42)
  })

  it('hits mythics at about the right rate', () => {
    const rng = makeRng(77)
    let mythics = 0
    const n = 4000
    for (let i = 0; i < n; i++) if (openPack(pool, rng)[0].card.rarity === 'mythic') mythics++
    expect(mythics / n).toBeGreaterThan(1 / 7 - 0.02)
    expect(mythics / n).toBeLessThan(1 / 7 + 0.02)
  })

  it('has no duplicate commons within a pack', () => {
    for (let seed = 0; seed < 50; seed++) {
      const commons = openPack(pool, makeRng(seed)).slice(4, 11).map((p) => p.card.name)
      expect(new Set(commons).size).toBe(commons.length)
    }
  })

  it('opens a prerelease worth of packs with unique uids', () => {
    const cards = openPacks(pool, 6, makeRng(2)).flat()
    expect(cards).toHaveLength(84)
    expect(new Set(cards.map((c) => c.uid)).size).toBe(84)
  })

  it('is reproducible with a seed', () => {
    const a = openPack(pool, makeRng(42)).map((p) => p.card.name)
    const b = openPack(pool, makeRng(42)).map((p) => p.card.name)
    expect(a).toEqual(b)
  })
})

describe('prerelease kit', () => {
  it('has six boosters and a foil promo rare or mythic', () => {
    const kit = openPrereleaseKit(pool, makeRng(3))
    expect(kit).toHaveLength(7)
    expect(kit.slice(0, 6).every((p) => p.length === 14 && !isPromoPack(p))).toBe(true)
    const [promo] = kit[6]
    expect(isPromoPack(kit[6])).toBe(true)
    expect(promo.foil).toBe(true)
    expect(['rare', 'mythic']).toContain(promo.card.rarity)
  })

  it('makes the promo a mythic about as often as a pack does', () => {
    const rng = makeRng(11)
    const promos = Array.from({ length: 2000 }, () => prereleasePromo(pool, rng))
    const mythics = promos.filter((p) => p.card.rarity === 'mythic').length / promos.length
    expect(mythics).toBeGreaterThan(0.1)
    expect(mythics).toBeLessThan(0.19)
  })
})

describe('ratings', () => {
  it('recognizes removal', () => {
    expect(isRemoval(rulesText(byName('Polliwallop')))).toBe(true)
    expect(isRemoval(rulesText(byName('Sonar Strike')))).toBe(true)
  })

  it('rates removal above vanilla filler at the same rarity', () => {
    expect(rateCard(byName('Sonar Strike'))).toBeGreaterThan(rateCard(byName('Treetop Sentries')))
  })

  it('rates basics at zero', () => {
    expect(rateCard(pool.basics[0])).toBe(0)
  })
})

describe('17Lands ratings', () => {
  const ratings = blbRatings as unknown as SetRatings

  it('matches nearly every booster card in the set', () => {
    const cards = fixture.cards as Card[]
    const matched = cards.filter((c) => applyRatings(c, ratings).rating !== undefined)
    expect(matched.length / cards.length).toBeGreaterThan(0.95)
  })

  it('prefers the data over the heuristic', () => {
    const card = applyRatings(byName('Sonar Strike'), ratings)
    expect(card.rating).toBe(ratings.cards['Sonar Strike'][0])
    expect(rateCard(card)).toBe(card.rating)
    expect(heuristicRating(card)).not.toBe(card.rating)
  })

  it('looks double-faced cards up by their front face', () => {
    const [name, [rating]] = Object.entries(ratings.cards)[0]
    const dfc = { ...byName(name), name: `${name} // Back Face`, card_faces: [{ name }, { name: 'Back Face' }] }
    expect(applyRatings(dfc, ratings).rating).toBe(rating)
  })

  it('notes the data on the set and leaves sets without data alone', () => {
    const rated = withRatings(pool, ratings)
    expect(rated.set.ratings?.games).toBe(ratings.games)
    expect(rated.set.ratings?.rated).toBeGreaterThan(200)
    expect(withRatings(pool, undefined)).toBe(pool)
  })

  it('shows the win rate on the badge only when there is one', () => {
    expect(ratingBadge(applyRatings(byName('Sonar Strike'), ratings), 3.21)).toMatch(/^3\.2 · \d+\.\d%$/)
    expect(ratingBadge(byName('Sonar Strike'), 3.21)).toBe('3.2')
  })

  it('auto-builds with real ratings', () => {
    const rated = withRatings(pool, ratings)
    const build = autoBuild(openPrereleaseKit(rated, makeRng(5)).flat())
    expect(build.deck.length).toBeGreaterThanOrEqual(23)
  })
})

describe('draft', () => {
  it('runs a full 8-seat, 3-round draft', () => {
    const rng = makeRng(7)
    let state = startDraft(pool, rng)
    let guard = 0
    while (!state.done && guard++ < 100) {
      state = makePick(state, bestPick(state.packs[0], state.picks[0]).uid, rng)
    }
    expect(state.done).toBe(true)
    for (const picks of state.picks) expect(picks).toHaveLength(42)
    expect(state.log).toHaveLength(42)
    // Every pick followed the suggestion, so the log should agree.
    expect(state.log.every((l) => l.chosen.uid === l.suggested.uid)).toBe(true)
    expect(state.log[14]).toMatchObject({ round: 1, pick: 1 })
  })

  it('bots settle into a lane', () => {
    const rng = makeRng(11)
    let state = startDraft(pool, rng)
    while (!state.done) state = makePick(state, state.packs[0][0].uid, rng)
    for (const picks of state.picks.slice(1)) {
      const lane = topColors(picks)
      const colored = picks.filter((p) => p.card.colors?.length)
      const inLane = colored.filter((p) => p.card.colors!.every((c) => lane.includes(c)))
      // Late picks in each pack are forced leftovers, so allow some slack.
      expect(inLane.length / colored.length).toBeGreaterThan(0.65)
    }
  })

  it('survives a save/restore round trip mid-draft', () => {
    const rng = makeRng(9)
    let state = startDraft(pool, rng)
    for (let i = 0; i < 20; i++) state = makePick(state, state.packs[0][0].uid, rng)
    const restored = JSON.parse(JSON.stringify(state)) as typeof state
    expect(restored).toEqual(state)
    const next = makePick(restored, restored.packs[0][0].uid, rng)
    expect(next.picks[0]).toHaveLength(21)
    expect(JSON.stringify(state).length).toBeLessThan(2_000_000) // fits comfortably in localStorage
  })

  it('gives less time as the pack shrinks', () => {
    expect(pickSeconds(14)).toBe(70)
    expect(pickSeconds(2)).toBe(10)
    expect(pickSeconds(1)).toBe(5)
    expect(pickSeconds(0)).toBe(5)
  })

  it('rejects a card that is not in your pack', () => {
    const state = startDraft(pool, makeRng(3))
    expect(() => makePick(state, 'nope')).toThrow()
  })
})

describe('deck building', () => {
  const sealed: PoolCard[] = openPacks(pool, 6, makeRng(5)).flat()

  it('auto-builds a legal 40-card two-color deck', () => {
    const build = autoBuild(sealed)
    const stats = deckStats(build.deck, build.basics)
    expect(build.colors).toHaveLength(2)
    expect(stats.total).toBe(40)
    expect(stats.lands).toBe(17)
    for (const p of build.deck) {
      expect(p.card.colors?.every((c) => build.colors.includes(c)) ?? true).toBe(true)
    }
  })

  it('splits basics by pips', () => {
    const deck = [byName('Sonar Strike'), byName('Treetop Sentries')].map((card, i) => ({ uid: String(i), card, foil: false }))
    const basics = suggestBasics(deck)
    expect(basics.W + basics.G).toBe(17)
    expect(basics.U + basics.B + basics.R).toBe(0)
  })

  it('exports Arena-style text', () => {
    const deck = [{ uid: '1', card: byName('Sonar Strike'), foil: false }]
    const text = exportDeck(deck, { ...noBasics(), W: 16 }, [])
    expect(text).toBe('Deck\n1 Sonar Strike\n16 Plains\n\nSideboard')
  })
})

describe('wrapper art', () => {
  const withArt = (name: string, rarity: Rarity, type_line: string): Card => ({
    id: name,
    name,
    set: 'tst',
    rarity,
    cmc: 3,
    type_line,
    color_identity: ['G'],
    colors: ['G'],
    artist: 'Someone',
    image_uris: { small: 's', normal: 'n', art_crop: `art/${name}` },
  })
  const artPool: SetPool = {
    set: { code: 'tst', name: 'Test', released_at: '2025-01-01', set_type: 'expansion', icon_svg_uri: '' },
    byRarity: {
      common: [],
      uncommon: [],
      rare: [withArt('Rare A', 'rare', 'Creature'), withArt('Rare B', 'rare', 'Creature')],
      mythic: [withArt('Mythic Legend', 'mythic', 'Legendary Creature — Elk'), withArt('Mythic Spell', 'mythic', 'Sorcery')],
    },
    basics: [],
  }

  it('prefers legendary mythics, then mythics, then rares', () => {
    const art = pickWrapperArt(artPool, 3)
    expect(art.map((a) => a.cardName).slice(0, 2)).toEqual(['Mythic Legend', 'Mythic Spell'])
    expect(art[2].cardName).toMatch(/^Rare/)
    expect(art[0]).toMatchObject({ url: 'art/Mythic Legend', artist: 'Someone', colors: ['G'] })
  })

  it('is stable for a set and skips cards without art', () => {
    expect(pickWrapperArt(artPool)).toEqual(pickWrapperArt(artPool))
    expect(pickWrapperArt(pool)).toEqual([]) // the offline fixture has no images
  })
})

describe('upcoming sets', () => {
  const now = '2026-12-07'

  it('lists released sets with enough cards and upcoming sets within the window', () => {
    expect(isListable({ released_at: '2026-11-13', card_count: 587 }, now)).toBe(true)
    expect(isListable({ released_at: '2026-10-19', card_count: 80 }, now)).toBe(false)
    // Nauctis mid-preview: listed so you can see it coming, even with only a few cards.
    expect(isListable({ released_at: '2027-02-05', card_count: 24 }, now)).toBe(true)
    // Too far out, and announced-only sets with no cards yet.
    expect(isListable({ released_at: '2027-04-09', card_count: 12 }, now)).toBe(false)
    expect(isListable({ released_at: '2027-01-15', card_count: 0 }, now)).toBe(false)
  })

  it('knows which sets are upcoming and how far away they are', () => {
    expect(isUpcoming({ released_at: '2027-02-05' }, now)).toBe(true)
    expect(isUpcoming({ released_at: now }, now)).toBe(false)
    expect(daysUntil('2027-02-05', now)).toBe(60)
  })

  it('treats a fully revealed set as complete and a partial one as not', () => {
    expect(revealStatus(pool).complete).toBe(true)
    const partial: SetPool = {
      ...pool,
      byRarity: { ...pool.byRarity, common: pool.byRarity.common.slice(0, 25) },
    }
    const status = revealStatus(partial)
    expect(status.complete).toBe(false)
    expect(status.counts.common).toBe(25)
  })

  it('opens packs from a partly revealed set once every slot can be filled', () => {
    const partial = (common: number, uncommon: number, rare: number, mythic: number): SetPool => ({
      ...pool,
      byRarity: {
        common: pool.byRarity.common.filter((c) => !/Land/.test(c.type_line)).slice(0, common),
        uncommon: pool.byRarity.uncommon.slice(0, uncommon),
        rare: pool.byRarity.rare.slice(0, rare),
        mythic: pool.byRarity.mythic.slice(0, mythic),
      },
    })
    // Nauctis today: no commons or uncommons yet.
    expect(canFillPack(partial(0, 0, 2, 5))).toBe(false)
    expect(canFillPack(partial(6, 3, 1, 0))).toBe(false)
    // Mythics revealed but no rares: the rare slot uses a mythic instead of breaking.
    const early = partial(7, 3, 0, 2)
    expect(canFillPack(early)).toBe(true)
    const rng = makeRng(3)
    for (let i = 0; i < 50; i++) {
      const pack = openPack(early, rng)
      expect(pack).toHaveLength(14)
      expect(pack.every((p) => p.card)).toBe(true)
    }
  })
})
