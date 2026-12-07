import { useEffect, useState } from 'react'

interface Props {
  seconds: number
  onExpire: () => void
}

/**
 * Countdown for a single pick. Mount it with a `key` per pick so each pick
 * gets a fresh clock.
 */
export function PickTimer({ seconds, onExpire }: Props) {
  const [deadline] = useState(() => Date.now() + seconds * 1000)
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000))

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (remaining === 0) onExpire()
  }, [remaining, onExpire])

  const urgent = remaining <= 5
  return (
    <div className={`timer ${urgent ? 'urgent' : ''}`} role="timer" aria-live={urgent ? 'assertive' : 'off'}>
      <div className="timer-fill" style={{ width: `${(remaining / seconds) * 100}%` }} />
      <span>{remaining}s</span>
    </div>
  )
}
