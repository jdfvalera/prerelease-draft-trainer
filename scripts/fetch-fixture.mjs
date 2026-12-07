// Saves a slimmed-down copy of a set's booster cards for offline tests.
// Usage: node scripts/fetch-fixture.mjs blb
import { writeFileSync } from 'node:fs'

const code = process.argv[2] ?? 'blb'
const headers = { Accept: 'application/json', 'User-Agent': 'prerelease-draft-trainer/0.1' }
const KEEP = ['id', 'name', 'set', 'rarity', 'mana_cost', 'cmc', 'type_line', 'oracle_text', 'colors', 'color_identity', 'power', 'toughness']

async function searchAll(q) {
  const out = []
  let url = 'https://api.scryfall.com/cards/search?' + new URLSearchParams({ q, unique: 'cards', order: 'set' })
  while (url) {
    const page = await (await fetch(url, { headers })).json()
    out.push(...(page.data ?? []))
    url = page.has_more ? page.next_page : null
    await new Promise((r) => setTimeout(r, 120))
  }
  return out
}

const slim = (c) => {
  const s = Object.fromEntries(KEEP.filter((k) => k in c).map((k) => [k, c[k]]))
  if (c.card_faces) s.card_faces = c.card_faces.map(({ name, mana_cost, type_line, oracle_text, colors }) => ({ name, mana_cost, type_line, oracle_text, colors }))
  return s
}

const set = await (await fetch(`https://api.scryfall.com/sets/${code}`, { headers })).json()
const cards = await searchAll(`set:${code} is:booster -t:basic`)
const basics = await searchAll(`set:${code} t:basic t:land`)
const fixture = {
  set: { code: set.code, name: set.name, released_at: set.released_at, set_type: set.set_type, icon_svg_uri: set.icon_svg_uri },
  cards: cards.map(slim),
  basics: basics.map(slim),
}
writeFileSync(new URL(`../src/lib/__fixtures__/${code}.json`, import.meta.url), JSON.stringify(fixture))
console.log(`${code}: ${cards.length} cards, ${basics.length} basics`)
