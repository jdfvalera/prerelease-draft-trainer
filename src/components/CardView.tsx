import { cardImage } from '../lib/scryfall'
import type { PoolCard } from '../lib/types'

interface Props {
  item: PoolCard
  onClick?: () => void
  highlight?: boolean
  badge?: string
  size?: 'normal' | 'small'
}

export function CardView({ item, onClick, highlight, badge, size = 'normal' }: Props) {
  const src = cardImage(item.card, 'normal')
  const classes = ['card', size, item.foil && 'foil', highlight && 'highlight', onClick && 'clickable']
    .filter(Boolean)
    .join(' ')
  return (
    <button type="button" className={classes} onClick={onClick} title={item.card.name} disabled={!onClick}>
      {src ? (
        <img src={src} alt={item.card.name} loading="lazy" draggable={false} />
      ) : (
        <div className="card-fallback">
          <strong>{item.card.name}</strong>
          <span>{item.card.mana_cost}</span>
          <span>{item.card.type_line}</span>
        </div>
      )}
      {badge && <span className="card-badge">{badge}</span>}
    </button>
  )
}
