import { useEffect, useState } from 'react'
import { fetchDraftableSets } from '../lib/scryfall'
import type { MtgSet } from '../lib/types'
import { MIN_SET_CARDS, daysUntil, formatDate, isUpcoming } from '../lib/upcoming'

export type Mode = 'sealed' | 'draft'

interface Props {
  onStart: (set: MtgSet, mode: Mode) => void
  error?: string
}

export function Home({ onStart, error }: Props) {
  const [sets, setSets] = useState<MtgSet[]>([])
  const [code, setCode] = useState('')
  const [loadError, setLoadError] = useState<string>()

  useEffect(() => {
    fetchDraftableSets()
      .then((s) => {
        setSets(s)
        // Default to the newest set you can open: an upcoming set only once enough of it is revealed.
        setCode((s.find((x) => !isUpcoming(x) || (x.card_count ?? 0) >= MIN_SET_CARDS) ?? s[0])?.code ?? '')
      })
      .catch((e: Error) => setLoadError(e.message))
  }, [])

  const set = sets.find((s) => s.code === code)
  const upcoming = set && isUpcoming(set)
  const canStart = !!set

  return (
    <main className="home">
      <h1>Prerelease &amp; Draft Trainer</h1>
      <p className="lede">
        Crack packs from any set and practice building Limited decks before you sit down at the store.
      </p>

      <label className="set-picker">
        <span>Set</span>
        <div className="set-select">
          {set && <img src={set.icon_svg_uri} alt="" className="set-icon" />}
          <select value={code} onChange={(e) => setCode(e.target.value)} disabled={!sets.length}>
            {!sets.length && <option>{loadError ? 'Could not reach Scryfall' : 'Loading sets…'}</option>}
            {sets.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code.toUpperCase()}) ·{' '}
                {isUpcoming(s) ? `Upcoming, ${formatDate(s.released_at)}` : s.released_at.slice(0, 4)}
              </option>
            ))}
          </select>
        </div>
      </label>

      {upcoming && (
        <p className="upcoming-note">
          <strong>Upcoming set:</strong> releases {formatDate(set.released_at)} (in {daysUntil(set.released_at)} days).{' '}
          {(set.card_count ?? 0) < MIN_SET_CARDS
            ? `Previews are still going (${set.card_count ?? 0} cards on Scryfall so far), so packs only use what's been revealed. Once there are enough cards to fill a pack, you can play around with it; the full list usually lands about a week before prerelease.`
            : `${set.card_count} cards are on Scryfall. If previews are still going, packs only use what's been revealed and you'll see a caveat.`}
        </p>
      )}

      <div className="modes">
        <button className="mode" disabled={!canStart} onClick={() => set && onStart(set, 'sealed')}>
          <strong>Prerelease</strong>
          <span>Sealed: open 6 packs and build a 40-card deck.</span>
        </button>
        <button className="mode" disabled={!canStart} onClick={() => set && onStart(set, 'draft')}>
          <strong>Draft</strong>
          <span>8 seats, 3 packs, 7 bots that fight over colors.</span>
        </button>
      </div>

      {(error || loadError) && <p className="error">{error || loadError}</p>}

      <footer>
        Card data and images from <a href="https://scryfall.com">Scryfall</a>. Card ratings from{' '}
        <a href="https://www.17lands.com/public_datasets">17Lands</a> public data. Not affiliated with Wizards of the
        Coast or 17Lands.
      </footer>
    </main>
  )
}
