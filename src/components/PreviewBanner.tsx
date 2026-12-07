import { FULL_SET_SIZE } from '../lib/upcoming'
import type { MtgSet } from '../lib/types'

/** Caveat shown everywhere a session uses a set that's still being previewed. */
export function PreviewBanner({ set }: { set: MtgSet }) {
  const r = set.preview
  if (!r) return null
  return (
    <p className="preview-banner" role="note">
      <strong>Preview list:</strong> {set.name} isn't fully revealed yet. These packs only use the cards on Scryfall so
      far ({r.common}/{FULL_SET_SIZE.common} commons, {r.uncommon}/{FULL_SET_SIZE.uncommon} uncommons,{' '}
      {r.rare + r.mythic}/{FULL_SET_SIZE.rare + FULL_SET_SIZE.mythic} rares and mythics), so expect more duplicates and
      gaps than the real thing.
    </p>
  )
}
