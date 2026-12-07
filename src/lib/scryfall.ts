import type { Card, CardImages, MtgSet, Rarity, SetPool } from './types'
import { isListable } from './upcoming'

const API = 'https://api.scryfall.com'
const LIMITED_SET_TYPES = new Set(['expansion', 'core', 'draft_innovation', 'masters'])

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (res.status === 404) return { object: 'list', data: [], has_more: false } as T
  if (!res.ok) throw new Error(`Scryfall ${res.status}: ${res.statusText}`)
  return res.json() as Promise<T>
}

interface ListResponse<T> {
  data: T[]
  has_more: boolean
  next_page?: string
}

/** Walk every page of a Scryfall search, pausing between requests as Scryfall asks. */
async function searchAll(query: string): Promise<Card[]> {
  const out: Card[] = []
  let url: string | undefined =
    `${API}/cards/search?` + new URLSearchParams({ q: query, unique: 'cards', order: 'set' })
  while (url) {
    const page: ListResponse<Card> = await getJson(url)
    out.push(...page.data)
    url = page.has_more ? page.next_page : undefined
    if (url) await sleep(100)
  }
  return out
}

/** Sets you could plausibly draft, newest first, including upcoming sets still in previews. */
export async function fetchDraftableSets(): Promise<MtgSet[]> {
  const { data } = await getJson<ListResponse<MtgSet & { digital: boolean; card_count: number }>>(`${API}/sets`)
  return data
    .filter((s) => LIMITED_SET_TYPES.has(s.set_type) && !s.digital && isListable(s))
    .map(({ code, name, released_at, set_type, icon_svg_uri, card_count }) => ({
      code,
      name,
      released_at,
      set_type,
      icon_svg_uri,
      card_count,
    }))
}

/**
 * Load every card that can show up in a set's boosters.
 *
 * Scryfall's `is:booster` tag is the most accurate source, but it isn't
 * populated for the newest sets yet, so we fall back to "main set, no
 * variants or extras".
 */
export async function fetchSetPool(set: MtgSet): Promise<SetPool> {
  let cards = await searchAll(`set:${set.code} is:booster -t:basic`)
  if (cards.length < 100) {
    await sleep(100)
    cards = await searchAll(`set:${set.code} game:paper -t:basic not:extra -is:variation`)
  }
  await sleep(100)
  let basics = await searchAll(`set:${set.code} t:basic t:land`)
  if (!basics.length) {
    await sleep(100)
    basics = await searchAll(`set:fdn t:basic t:land`)
  }

  const byRarity: Record<Rarity, Card[]> = { common: [], uncommon: [], rare: [], mythic: [] }
  for (const c of cards) if (c.rarity in byRarity) byRarity[c.rarity].push(slimCard(c))
  // Some sets lack mythics (older core sets) — fold rares in so packs still work.
  if (!byRarity.mythic.length) byRarity.mythic = byRarity.rare

  return { set, byRarity, basics: dedupeBasics(basics).map(slimCard) }
}

/**
 * Keep only the fields the app uses. Full Scryfall objects are several KB
 * each; a draft holds 336 cards and gets saved to localStorage.
 */
export function slimCard(c: Card): Card {
  const images = (i?: CardImages) => (i ? { small: i.small, normal: i.normal, art_crop: i.art_crop } : undefined)
  return {
    id: c.id,
    name: c.name,
    set: c.set,
    rarity: c.rarity,
    mana_cost: c.mana_cost,
    cmc: c.cmc,
    type_line: c.type_line,
    oracle_text: c.oracle_text,
    colors: c.colors,
    color_identity: c.color_identity,
    power: c.power,
    toughness: c.toughness,
    artist: c.artist,
    image_uris: images(c.image_uris),
    card_faces: c.card_faces?.map((f) => ({
      name: f.name,
      mana_cost: f.mana_cost,
      type_line: f.type_line,
      oracle_text: f.oracle_text,
      colors: f.colors,
      image_uris: images(f.image_uris),
    })),
  }
}

function dedupeBasics(basics: Card[]): Card[] {
  const seen = new Map<string, Card>()
  for (const b of basics) if (!seen.has(b.name)) seen.set(b.name, b)
  return [...seen.values()]
}

export function cardImage(card: Card, size: 'small' | 'normal' = 'normal'): string | undefined {
  return card.image_uris?.[size] ?? card.card_faces?.[0]?.image_uris?.[size]
}
