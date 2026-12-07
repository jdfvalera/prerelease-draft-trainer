import { useEffect, useState } from 'react'
import { fetchDraftableSets } from '../lib/scryfall'
import type { MtgSet } from '../lib/types'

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
        setCode(s[0]?.code ?? '')
      })
      .catch((e: Error) => setLoadError(e.message))
  }, [])

  const set = sets.find((s) => s.code === code)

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
                {s.name} ({s.code.toUpperCase()}) · {s.released_at.slice(0, 4)}
              </option>
            ))}
          </select>
        </div>
      </label>

      <div className="modes">
        <button className="mode" disabled={!set} onClick={() => set && onStart(set, 'sealed')}>
          <strong>Prerelease</strong>
          <span>Sealed: open 6 packs and build a 40-card deck.</span>
        </button>
        <button className="mode" disabled={!set} onClick={() => set && onStart(set, 'draft')}>
          <strong>Draft</strong>
          <span>8 seats, 3 packs, 7 bots that fight over colors.</span>
        </button>
      </div>

      {(error || loadError) && <p className="error">{error || loadError}</p>}

      <footer>
        Card data and images from <a href="https://scryfall.com">Scryfall</a>. Not affiliated with Wizards of the
        Coast.
      </footer>
    </main>
  )
}
