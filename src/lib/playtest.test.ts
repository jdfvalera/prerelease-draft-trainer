import { describe, expect, it } from 'vitest'
import { noBasics } from './deck'
import { buildLibrary } from './goldfish'
import { cardCount, findCard, newTable, reduce, type Action, type Table } from './playtest'
import { makeRng } from './rng'
import type { PoolCard } from './types'

const bear = (i: number): PoolCard => ({
  uid: `s${i}`,
  foil: false,
  card: { id: `s${i}`, name: `Bear ${i}`, set: 'tst', rarity: 'common', cmc: 2, type_line: 'Creature — Bear', color_identity: ['G'] },
})
const library = buildLibrary(Array.from({ length: 23 }, (_, i) => bear(i)), { ...noBasics(), G: 17 })
const start = () => newTable(library, makeRng(1))
const run = (t: Table, ...actions: Action[]) => actions.reduce((s, a) => reduce(s, a, makeRng(2)), t)

describe('playtest table', () => {
  it('starts with 7 in hand, 33 in library, 20 life, turn 1', () => {
    const t = start()
    expect(t.zones.hand).toHaveLength(7)
    expect(t.zones.library).toHaveLength(33)
    expect(t).toMatchObject({ life: 20, turn: 1 })
  })

  it('next turn untaps everything and draws a card', () => {
    let t = start()
    const id = t.zones.hand[0].id
    t = run(t, { type: 'move', id, to: 'battlefield' }, { type: 'tap', id })
    expect(findCard(t, id)!.card.tapped).toBe(true)
    t = run(t, { type: 'nextTurn' })
    expect(findCard(t, id)!.card.tapped).toBe(false)
    expect(t.turn).toBe(2)
    expect(t.zones.hand).toHaveLength(7)
  })

  it('moves cards between every zone and never loses one', () => {
    let t = start()
    const [a, b, c] = t.zones.hand.map((p) => p.id)
    t = run(
      t,
      { type: 'move', id: a, to: 'battlefield', x: 40, y: 30 },
      { type: 'move', id: b, to: 'graveyard' },
      { type: 'move', id: c, to: 'exile' },
      { type: 'mill', n: 2 },
    )
    expect(findCard(t, a)).toMatchObject({ zone: 'battlefield', card: { x: 40, y: 30 } })
    expect(t.zones.graveyard).toHaveLength(3)
    expect(t.zones.exile).toHaveLength(1)
    expect(cardCount(t)).toBe(40)
  })

  it('puts cards on top or bottom of the library', () => {
    let t = start()
    const [a, b] = t.zones.hand.map((p) => p.id)
    t = run(t, { type: 'move', id: a, to: 'library', position: 'top' }, { type: 'move', id: b, to: 'library', position: 'bottom' })
    expect(t.zones.library[0].id).toBe(a)
    expect(t.zones.library.at(-1)!.id).toBe(b)
  })

  it('resets tapped state and counters when a permanent leaves the battlefield', () => {
    let t = start()
    const id = t.zones.hand[0].id
    t = run(t, { type: 'move', id, to: 'battlefield' }, { type: 'tap', id }, { type: 'counter', id, delta: 2 })
    expect(findCard(t, id)!.card).toMatchObject({ tapped: true, counters: 2 })
    t = run(t, { type: 'move', id, to: 'hand' })
    expect(findCard(t, id)!.card).toMatchObject({ tapped: false, counters: 0 })
  })

  it('makes token copies that vanish when they leave the battlefield', () => {
    let t = start()
    const id = t.zones.hand[0].id
    t = run(t, { type: 'move', id, to: 'battlefield' }, { type: 'token', id })
    const token = t.zones.battlefield.find((c) => c.token)!
    expect(token.card.name).toBe(findCard(t, id)!.card.card.name)
    t = run(t, { type: 'move', id: token.id, to: 'graveyard' })
    expect(findCard(t, token.id)).toBeUndefined()
    expect(t.zones.graveyard).toHaveLength(0)
    expect(cardCount(t)).toBe(40)
  })

  it('London mulligans: draw 7, bottom one per mulligan, no drawing until done', () => {
    let t = run(start(), { type: 'mulligan' }, { type: 'mulligan' })
    expect(t.zones.hand).toHaveLength(7)
    expect(t.toBottom).toBe(2)
    expect(run(t, { type: 'draw' })).toBe(t)
    expect(run(t, { type: 'nextTurn' })).toBe(t)
    for (const id of t.zones.hand.slice(0, 2).map((p) => p.id)) t = run(t, { type: 'move', id, to: 'library', position: 'bottom' })
    expect(t.zones.hand).toHaveLength(5)
    expect(t.toBottom).toBe(0)
    expect(cardCount(t)).toBe(40)
  })

  it("can't mulligan once you've started playing", () => {
    let t = start()
    t = run(t, { type: 'move', id: t.zones.hand[0].id, to: 'battlefield' })
    expect(run(t, { type: 'mulligan' })).toBe(t)
  })

  it('auto-places lands along the bottom and spells along the top', () => {
    const forest = library.find((p) => p.card.name === 'Forest')!
    const t = run(newTable([forest, ...library.filter((p) => p !== forest).slice(0, 10)], makeRng(3)))
    const placed = run(
      { ...t, zones: { ...t.zones, hand: [...t.zones.hand, ...t.zones.library] } },
      ...[...t.zones.hand, ...t.zones.library].map((c): Action => ({ type: 'move', id: c.id, to: 'battlefield' })),
    )
    const land = placed.zones.battlefield.find((c) => c.card.name === 'Forest')!
    const spell = placed.zones.battlefield.find((c) => c.card.name !== 'Forest')!
    expect(land.y).toBeGreaterThan(spell.y)
  })
})
