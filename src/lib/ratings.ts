import { COLORS, type Card, type Color } from './types'

/**
 * A card's Limited rating on a rough 0–5 scale: real 17Lands data when the
 * set has it, otherwise the heuristic below.
 */
export function rateCard(card: Card): number {
  return card.rating ?? heuristicRating(card)
}

/**
 * A heuristic Limited card rating on a rough 0–5 scale, for sets (and cards)
 * 17Lands has no data on: upcoming sets, older sets and rarely played cards.
 * It leans on the classic Limited fundamentals (BREAD: Bombs, Removal,
 * Evasion, Aggro/Average, Duds): rarity as a proxy for power, a big bump
 * for removal, and smaller bumps for evasion, card advantage and efficient
 * bodies.
 */
export function heuristicRating(card: Card): number {
  const type = typeLine(card)
  const text = rulesText(card)
  if (/\bbasic\b/.test(type) && /\bland\b/.test(type)) return 0

  let score = { common: 1.6, uncommon: 2.1, rare: 2.8, mythic: 3.1 }[card.rarity] ?? 1.5

  if (isRemoval(text)) score += 1.1
  if (/\b(flying|menace|trample|can't be blocked)\b/.test(text)) score += 0.3
  if (/\bdraws? (?:a|two|three) cards?\b/.test(text)) score += 0.25
  if (/\bcreate\b[^.]*\btoken/.test(text)) score += 0.2
  if (/\b(deathtouch|lifelink|first strike|double strike|vigilance|ward)\b/.test(text)) score += 0.15

  if (/\bcreature\b/.test(type)) {
    const stats = (parseFloat(card.power ?? '') || 0) + (parseFloat(card.toughness ?? '') || 0)
    if (card.cmc > 0 && stats / card.cmc >= 2.5) score += 0.25
    score += 0.15 // creatures are the backbone of Limited decks
  }

  if (/\bland\b/.test(type) && !/\bcreature\b/.test(type)) score -= 0.6
  if (card.cmc >= 6) score -= 0.25
  if (cardColors(card).length >= 2) score -= 0.2 // harder to cast
  if (/\bcounter target spell\b/.test(text)) score -= 0.3 // weak in Limited

  return Math.max(0, Math.min(5, score))
}

export function isRemoval(text: string): boolean {
  return [
    /\b(?:destroy|exile) target (?:creature|nonland permanent|permanent|artifact or creature|attacking|blocking|tapped creature)/,
    /\bdeals? (?:\d+|x) damage to (?:any target|target (?:[\w ,]+ )?creature|each creature)/,
    /\btarget creature (?:an opponent controls )?gets -\d+\/-\d+/,
    /\b(?:fights?|deals damage equal to (?:twice )?(?:its|their) power to) (?:target|up to one target|another target) creature/,
    /\b(?:destroy|exile) all creatures/,
    /\benchanted creature can't (?:attack|block)/,
    /\btarget (?:player|opponent) sacrifices a creature/,
  ].some((re) => re.test(text))
}

export function typeLine(card: Card): string {
  return (card.card_faces?.[0]?.type_line ?? card.type_line).toLowerCase()
}

export function rulesText(card: Card): string {
  const text = card.card_faces?.length
    ? card.card_faces.map((f) => f.oracle_text ?? '').join('\n')
    : (card.oracle_text ?? '')
  return text.toLowerCase()
}

/** Colors needed to cast the card (front face). Lands report the colors they help with. */
export function cardColors(card: Card): Color[] {
  const colors = card.colors ?? card.card_faces?.[0]?.colors ?? []
  if (colors.length || !/\bland\b/.test(typeLine(card))) return colors
  return COLORS.filter((c) => card.color_identity.includes(c))
}
