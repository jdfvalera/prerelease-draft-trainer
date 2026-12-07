/** Small seedable PRNG (mulberry32) so packs and drafts are reproducible in tests. */
export type Rng = () => number

export function makeRng(seed = Date.now()): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pickOne<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)]
}

/** Pick `n` distinct items (or as many as exist). */
export function sample<T>(items: readonly T[], n: number, rng: Rng): T[] {
  const copy = [...items]
  const out: T[] = []
  while (out.length < n && copy.length) {
    out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0])
  }
  return out
}

export function weighted<T extends string>(weights: Record<T, number>, rng: Rng): T {
  const entries = Object.entries(weights) as [T, number][]
  const total = entries.reduce((s, [, w]) => s + w, 0)
  let roll = rng() * total
  for (const [k, w] of entries) {
    roll -= w
    if (roll <= 0) return k
  }
  return entries[entries.length - 1][0]
}
