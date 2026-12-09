import { useEffect, useState, type CSSProperties } from 'react'
import { collationFor, isPromoPack } from '../lib/packs'
import type { MtgSet, PoolCard } from '../lib/types'
import { wrapperGradient, type WrapperArt } from '../lib/wrapper'
import { CardView } from './CardView'
import { PreviewBanner } from './PreviewBanner'

interface Props {
  set: MtgSet
  packs: PoolCard[][]
  /** Label for the button shown after the last pack, e.g. "Build your deck". */
  doneLabel: string
  onDone: () => void
  /** Featured art for the wrapper; rotates pack by pack. */
  wrapperArt?: WrapperArt[]
  /** Which wrapper design to start on (e.g. the draft round). */
  variant?: number
}

type Phase = 'sealed' | 'tearing' | 'revealed'

const TEAR_MS = 700
const FLIP_STAGGER_MS = 90

/** Reveal order like a real pack: commons first, the rare saved for last. */
function revealOrder(pack: PoolCard[]): PoolCard[] {
  return [...pack].reverse()
}

const isHit = (p: PoolCard) => p.card.rarity === 'rare' || p.card.rarity === 'mythic'

export function PackOpening({ set, packs, doneLabel, onDone, wrapperArt = [], variant = 0 }: Props) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('sealed')
  const pack = revealOrder(packs[index])
  const last = index === packs.length - 1
  const promo = isPromoPack(packs[index])
  const boosterCount = packs.filter((p) => !isPromoPack(p)).length
  // The promo comes in a plain gold sleeve, not a booster wrapper.
  const art = wrapperArt.length && !promo ? wrapperArt[(variant + index) % wrapperArt.length] : undefined
  const wrapperStyle = art
    ? ({ '--wrapper': wrapperGradient(art.colors), '--wrapper-art': `url("${art.url}")` } as CSSProperties)
    : undefined

  useEffect(() => {
    if (phase !== 'tearing') return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const id = setTimeout(() => setPhase('revealed'), reduced ? 0 : TEAR_MS)
    return () => clearTimeout(id)
  }, [phase])

  const next = () => {
    if (last) return onDone()
    setIndex((i) => i + 1)
    setPhase('sealed')
  }

  return (
    <main className="pack-opening">
      <header className="toolbar">
        <h2>
          {set.name}{' '}
          <span className="muted">· {promo ? 'prerelease promo' : `pack ${index + 1} of ${boosterCount}`}</span>
        </h2>
        <button onClick={onDone}>Skip to {doneLabel.toLowerCase()}</button>
      </header>
      <PreviewBanner set={set} />

      {phase !== 'revealed' ? (
        <div className="pack-stage">
          <button
            type="button"
            className={`booster ${phase} ${art ? 'has-art' : ''} ${promo ? 'promo' : ''}`}
            style={wrapperStyle}
            onClick={() => setPhase('tearing')}
            disabled={phase === 'tearing'}
            aria-label={promo ? 'Open the prerelease promo' : 'Tear open the pack'}
          >
            <span className="booster-top" aria-hidden="true">
              <span className="crimp" />
            </span>
            <span className="booster-body" aria-hidden="true">
              <span className="booster-label">
                <img src={set.icon_svg_uri} alt="" className="booster-icon" />
                <span className="booster-name">{set.name}</span>
                <span className="booster-kind">
                  {promo ? 'Prerelease promo · foil rare or mythic' : `${collationFor(set).name} · ${packs[index].length} cards`}
                </span>
              </span>
              {art && <span className="booster-credit">{art.cardName} · Art by {art.artist ?? 'unknown'}</span>}
              <span className="crimp bottom" />
            </span>
          </button>
          <p className="muted">
            {phase !== 'sealed' ? ' ' : promo ? 'Last one: your kit’s date-stamped promo' : 'Click the pack to rip it open'}
          </p>
        </div>
      ) : (
        <>
          <div className="reveal-actions">
            <button className="active" onClick={next}>
              {last ? doneLabel : isPromoPack(packs[index + 1]) ? 'Open your promo' : 'Open next pack'}
            </button>
          </div>
          <section className="card-grid reveal">
            {pack.map((p, i) => (
              <div
                key={p.uid}
                className={`flip ${isHit(p) ? `hit ${p.card.rarity}` : ''}`}
                style={{ '--delay': `${i * FLIP_STAGGER_MS}ms` } as CSSProperties}
              >
                <div className="flip-inner">
                  <div className="flip-back" aria-hidden="true" />
                  <div className="flip-front">
                    <CardView item={p} />
                  </div>
                </div>
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  )
}
