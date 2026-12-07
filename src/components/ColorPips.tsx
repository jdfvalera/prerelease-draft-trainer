import type { Color } from '../lib/types'

export function ColorPips({ colors }: { colors: Color[] }) {
  if (!colors.length) return <span className="pip c-C" title="Colorless" />
  return (
    <span className="pips">
      {colors.map((c) => (
        <span key={c} className={`pip c-${c}`} title={c} />
      ))}
    </span>
  )
}
