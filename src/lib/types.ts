export type Color = 'W' | 'U' | 'B' | 'R' | 'G'
export const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G']
export const COLOR_NAMES: Record<Color, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
}

export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic'

/** The subset of a Scryfall card object we use. */
export interface Card {
  id: string
  name: string
  set: string
  rarity: Rarity
  mana_cost?: string
  cmc: number
  type_line: string
  oracle_text?: string
  colors?: Color[]
  color_identity: Color[]
  power?: string
  toughness?: string
  artist?: string
  /** 0–5 rating from 17Lands data, when the set has it (see setRatings.ts). */
  rating?: number
  /** 17Lands games-in-hand win rate, 0–1. */
  gihWr?: number
  image_uris?: CardImages
  card_faces?: {
    name: string
    mana_cost?: string
    type_line?: string
    oracle_text?: string
    colors?: Color[]
    image_uris?: CardImages
  }[]
}

export interface CardImages {
  small: string
  normal: string
  art_crop?: string
}

export interface MtgSet {
  code: string
  name: string
  released_at: string
  set_type: string
  icon_svg_uri: string
  /** Cards on Scryfall so far. For an upcoming set this grows as previews go up. */
  card_count?: number
  /** Set when a session was started before the full card list was out: what was revealed at the time. */
  preview?: { common: number; uncommon: number; rare: number; mythic: number }
  /** Set when 17Lands data was found: how many games it covers and how many cards it rated. */
  ratings?: { games: number; updated: string; rated: number }
}

/** A card instance in a pack/pool. `uid` is unique even for duplicate printings. */
export interface PoolCard {
  uid: string
  card: Card
  foil: boolean
  /** The prerelease kit's date-stamped foil promo. */
  promo?: boolean
}

export interface SetPool {
  set: MtgSet
  byRarity: Record<Rarity, Card[]>
  basics: Card[]
}
