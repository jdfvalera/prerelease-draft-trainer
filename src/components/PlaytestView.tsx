import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import type { Basics } from '../lib/deck'
import { buildLibrary, simulateHands } from '../lib/goldfish'
import { findCard, newTable, reduce, type Action, type Layout, type PlayCard, type Table, type ZoneId } from '../lib/playtest'
import { cardImage } from '../lib/scryfall'
import type { Card, PoolCard } from '../lib/types'

interface Props {
  deck: PoolCard[]
  basics: Basics
  basicCards: Card[]
}

const pct = (n: number) => `${Math.round(n * 100)}%`
const ZONE_LABELS: Record<ZoneId, string> = {
  library: 'Library',
  hand: 'Hand',
  battlefield: 'Battlefield',
  graveyard: 'Graveyard',
  exile: 'Exile',
}
const MAX_UNDO = 100
const CARD_RATIO = 680 / 488
/** Battlefield card width in px; must match .bf-card in index.css. */
const bfCardWidth = () => (window.matchMedia('(max-width: 800px)').matches ? 56 : 84)
/** Mouse and trackpad get native drag and drop; touch screens get pointer-based dragging. */
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches
const LONG_PRESS_MS = 450
const DRAG_THRESHOLD_PX = 8

/** Which zone is under a point on screen (zones carry a data-zone attribute). */
const zoneAt = (x: number, y: number) =>
  (document.elementFromPoint(x, y)?.closest('[data-zone]')?.getAttribute('data-zone') ?? undefined) as ZoneId | undefined

interface Grab {
  id: string
  offX: number
  offY: number
}

/** A finger on a card: maybe a tap, maybe a long press, maybe a drag. */
interface TouchGesture extends Grab {
  zone: ZoneId
  pointerId: number
  startX: number
  startY: number
  dragging: boolean
  timer: number
}

interface Menu {
  id: string
  zone: ZoneId
  x: number
  y: number
}

interface Viewer {
  zone: 'library' | 'graveyard' | 'exile'
  /** Looking at the top of the library: the cards that were on top when you looked. */
  ids?: string[]
}

export function PlaytestView({ deck, basics, basicCards }: Props) {
  const library = useMemo(() => buildLibrary(deck, basics, basicCards), [deck, basics, basicCards])
  const stats = useMemo(() => simulateHands(library), [library])
  const [history, setHistory] = useState<Table[]>(() => [newTable(library)])
  const [menu, setMenu] = useState<Menu>()
  const [viewer, setViewer] = useState<Viewer>()
  const [preview, setPreview] = useState<Card>()
  const [dropTarget, setDropTarget] = useState<ZoneId>()
  /** True while a card is being dragged out of the zone viewer, so the modal gets out of the way. */
  const [draggingFromViewer, setDraggingFromViewer] = useState(false)
  const [zoom, setZoom] = useState<Card>()
  /** The card following your finger during a touch drag. */
  const [ghost, setGhost] = useState<{ card: PlayCard; faceDown: boolean; x: number; y: number }>()
  const [mouse] = useState(finePointer)
  const drag = useRef<Grab>(undefined)
  const touch = useRef<TouchGesture>(undefined)
  /** Swallows the click a browser may send after a long press or a touch drag. */
  const suppressClick = useRef(false)
  const battlefieldRef = useRef<HTMLDivElement>(null)

  const table = history[history.length - 1]

  const dispatch = useCallback((...actions: Action[]) => {
    // Space auto-placed cards to fit this screen.
    const fieldW = battlefieldRef.current?.clientWidth || 900
    const step = ((bfCardWidth() + 6) / fieldW) * 100
    const layout: Layout = { step, perRow: Math.max(1, Math.floor(98 / step)) }
    setHistory((h) => {
      const next = actions.reduce((t, a) => reduce(t, a, undefined, layout), h[h.length - 1])
      return next === h[h.length - 1] ? h : [...h.slice(-MAX_UNDO), next]
    })
    setMenu(undefined)
  }, [])

  const undo = useCallback(() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)), [])
  const restart = () => {
    setHistory([newTable(library)])
    setViewer(undefined)
  }

  // Keyboard shortcuts: D draw, N next turn, U untap all, Ctrl/Cmd+Z undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      } else if (e.metaKey || e.ctrlKey || e.altKey) {
        return
      } else if (e.key === 'd') dispatch({ type: 'draw' })
      else if (e.key === 'n') dispatch({ type: 'nextTurn' })
      else if (e.key === 'u') dispatch({ type: 'untapAll' })
      else if (e.key === 'Escape') {
        setMenu(undefined)
        setViewer(undefined)
        setZoom(undefined)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, undo])

  if (library.length < 7) {
    return <p className="muted">Add at least 7 cards (including lands) to your deck to playtest it.</p>
  }

  // ---- Drag and drop ----
  /** Where on the card you grabbed it, scaled to battlefield card size so it lands under your cursor or finger. */
  const grabOffset = (el: HTMLElement, x: number, y: number) => {
    const rect = el.getBoundingClientRect()
    const scale = bfCardWidth() / rect.width
    return { offX: (x - rect.left) * scale, offY: (y - rect.top) * scale }
  }

  const dropAt = (zone: ZoneId, grab: Grab, clientX: number, clientY: number, position?: 'top' | 'bottom') => {
    const { id } = grab
    // Dropping a card back on its own hand, graveyard or exile changes nothing; don't add an undo step.
    const from = findCard(table, id)?.zone
    if (from === zone && zone !== 'battlefield' && zone !== 'library') return
    if (zone === 'battlefield' && battlefieldRef.current) {
      const r = battlefieldRef.current.getBoundingClientRect()
      const w = bfCardWidth()
      const x = ((clientX - r.left - grab.offX) / r.width) * 100
      const y = ((clientY - r.top - grab.offY) / r.height) * 100
      const maxX = 100 - (w / r.width) * 100
      const maxY = 100 - ((w * CARD_RATIO) / r.height) * 100
      dispatch({ type: 'move', id, to: 'battlefield', x: clamp(x, 0, maxX), y: clamp(y, 0, maxY) })
    } else {
      dispatch({ type: 'move', id, to: zone, position: position ?? (zone === 'library' ? 'top' : undefined) })
    }
  }

  const startDrag = (e: DragEvent, id: string) => {
    e.stopPropagation()
    drag.current = { id, ...grabOffset(e.currentTarget as HTMLElement, e.clientX, e.clientY) }
    e.dataTransfer.setData('text/plain', id)
    e.dataTransfer.effectAllowed = 'move'
    setMenu(undefined)
  }

  const endDrag = () => {
    drag.current = undefined
    setDropTarget(undefined)
    setDraggingFromViewer(false)
  }

  const startViewerDrag = (e: DragEvent, id: string) => {
    startDrag(e, id)
    // Hide the modal after the browser has grabbed the drag image, not before.
    setTimeout(() => setDraggingFromViewer(true), 0)
  }

  const zoneDropProps = (zone: ZoneId, position?: 'top' | 'bottom') => ({
    'data-zone': zone,
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      if (dropTarget !== zone) setDropTarget(zone)
    },
    onDragLeave: () => setDropTarget(undefined),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDropTarget(undefined)
      const grab = drag.current
      drag.current = undefined
      const id = grab?.id ?? e.dataTransfer.getData('text/plain')
      if (!id) return
      const w = bfCardWidth()
      dropAt(zone, grab ?? { id, offX: w / 2, offY: (w * CARD_RATIO) / 2 }, e.clientX, e.clientY, position)
    },
  })

  // ---- Touch: tap, long press for the menu, drag with your finger ----
  const consumeClick = () => {
    const s = suppressClick.current
    suppressClick.current = false
    return s
  }

  const endTouch = () => {
    if (touch.current) clearTimeout(touch.current.timer)
    touch.current = undefined
    setGhost(undefined)
    setDropTarget(undefined)
  }

  const touchProps = (c: PlayCard, zone: ZoneId, faceDown = c.faceDown) => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      suppressClick.current = false
      const { clientX, clientY } = e
      const timer = window.setTimeout(() => {
        if (!touch.current || touch.current.dragging) return
        suppressClick.current = true
        showMenu(c.id, zone, clientX, clientY)
        endTouch()
        navigator.vibrate?.(10)
      }, LONG_PRESS_MS)
      touch.current = {
        id: c.id,
        zone,
        pointerId: e.pointerId,
        startX: clientX,
        startY: clientY,
        dragging: false,
        timer,
        ...grabOffset(e.currentTarget as HTMLElement, clientX, clientY),
      }
    },
    onPointerMove: (e: PointerEvent) => {
      const t = touch.current
      if (!t || t.pointerId !== e.pointerId) return
      if (!t.dragging) {
        if (Math.hypot(e.clientX - t.startX, e.clientY - t.startY) < DRAG_THRESHOLD_PX) return
        clearTimeout(t.timer)
        t.dragging = true
        // Touch is captured to the card already; this covers pens.
        try {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        } catch {
          /* pointer already released */
        }
        setMenu(undefined)
      }
      setGhost({ card: c, faceDown, x: e.clientX - t.offX, y: e.clientY - t.offY })
      const over = zoneAt(e.clientX, e.clientY)
      if (over !== dropTarget) setDropTarget(over)
    },
    onPointerUp: (e: PointerEvent) => {
      const t = touch.current
      if (!t || t.pointerId !== e.pointerId) return
      if (t.dragging) {
        suppressClick.current = true
        const zone = zoneAt(e.clientX, e.clientY)
        if (zone) dropAt(zone, t, e.clientX, e.clientY)
      }
      endTouch()
    },
    onPointerCancel: endTouch,
  })

  function showMenu(id: string, zone: ZoneId, x: number, y: number) {
    setMenu({ id, zone, x: clamp(x, 8, window.innerWidth - 218), y: clamp(y, 8, window.innerHeight - 380) })
  }

  const openMenu = (e: MouseEvent, id: string, zone: ZoneId) => {
    e.preventDefault()
    // A long press already opened the menu on touch screens; Android also fires contextmenu for it.
    if (touch.current === undefined && suppressClick.current) return
    showMenu(id, zone, e.clientX, e.clientY)
  }

  const clickHandCard = (id: string) =>
    dispatch(table.toBottom > 0 ? { type: 'move', id, to: 'library', position: 'bottom' } : { type: 'move', id, to: 'battlefield' })

  const menuCard = menu && findCard(table, menu.id)?.card
  const canMulligan = table.turn === 1 && !table.zones.battlefield.length && table.mulligans < 6 && table.toBottom === 0
  const topOf = (zone: 'graveyard' | 'exile') => table.zones[zone].at(-1)

  return (
    <section className="playtest" onClick={() => setMenu(undefined)}>
      <div className="playtest-bar">
        <div className="life">
          <button onClick={() => dispatch({ type: 'life', delta: -1 })} aria-label="Lose 1 life">
            −
          </button>
          <strong title="Life">♥ {table.life}</strong>
          <button onClick={() => dispatch({ type: 'life', delta: 1 })} aria-label="Gain 1 life">
            +
          </button>
        </div>
        <span className="turn">Turn {table.turn}</span>
        <button className="active" onClick={() => dispatch({ type: 'nextTurn' })} title="Untap, then draw (N)">
          Next turn
        </button>
        <button onClick={() => dispatch({ type: 'draw' })} title="Draw a card (D)">
          Draw
        </button>
        <button onClick={() => dispatch({ type: 'untapAll' })} title="Untap all (U)">
          Untap all
        </button>
        <button onClick={() => dispatch({ type: 'shuffle' })}>Shuffle</button>
        <button onClick={() => dispatch({ type: 'mill', n: 1 })}>Mill 1</button>
        <button onClick={() => dispatch({ type: 'mulligan' })} disabled={!canMulligan}>
          Mulligan
        </button>
        <button onClick={undo} disabled={history.length < 2} title="Undo (Ctrl/Cmd+Z)">
          Undo
        </button>
        <button onClick={restart}>Restart</button>
      </div>

      {table.toBottom > 0 && (
        <p className="feedback">
          Mulligan to {7 - table.mulligans}: click {table.toBottom} card{table.toBottom > 1 ? 's' : ''} in your hand to
          put on the bottom of your library.
        </p>
      )}

      <div className="table">
        <div
          ref={battlefieldRef}
          className={`battlefield ${dropTarget === 'battlefield' ? 'drop' : ''}`}
          {...zoneDropProps('battlefield')}
        >
          <span className="lane-label">Battlefield</span>
          {table.zones.battlefield.map((c) => (
            <div
              key={c.id}
              className={`bf-card ${c.tapped ? 'tapped' : ''}`}
              draggable={mouse}
              onDragStart={(e) => startDrag(e, c.id)}
              onDragEnd={endDrag}
              {...touchProps(c, 'battlefield')}
              onClick={(e) => {
                e.stopPropagation()
                if (!consumeClick()) dispatch({ type: 'tap', id: c.id })
              }}
              onContextMenu={(e) => openMenu(e, c.id, 'battlefield')}
              onMouseEnter={() => !c.faceDown && setPreview(c.card)}
              title={c.faceDown ? 'Face-down card' : `${c.card.name}: click to tap, right-click for more`}
              style={{ left: `${c.x}%`, top: `${c.y}%`, opacity: ghost?.card.id === c.id ? 0.35 : undefined }}
            >
              <CardFace card={c} />
            </div>
          ))}
        </div>

        <aside className="side">
          <div className="preview">
            {preview ? (
              <img src={cardImage(preview)} alt={preview.name} />
            ) : (
              <p className="muted">Hover a card to see it here.</p>
            )}
          </div>

          <Pile
            label="Library"
            count={table.zones.library.length}
            faceDown
            highlight={dropTarget === 'library'}
            dropProps={zoneDropProps('library', 'top')}
            dragId={table.toBottom > 0 ? undefined : table.zones.library[0]?.id}
            mouse={mouse}
            onDragStart={startDrag}
            onDragEnd={endDrag}
            touch={table.toBottom > 0 || !table.zones.library[0] ? undefined : touchProps(table.zones.library[0], 'library', true)}
            onClick={() => !consumeClick() && dispatch({ type: 'draw' })}
            actions={
              <>
                <button onClick={() => setViewer({ zone: 'library', ids: table.zones.library.slice(0, 3).map((c) => c.id) })}>
                  Top 3
                </button>
                <button onClick={() => setViewer({ zone: 'library' })}>Search</button>
              </>
            }
          />
          <Pile
            label="Graveyard"
            count={table.zones.graveyard.length}
            top={topOf('graveyard')}
            highlight={dropTarget === 'graveyard'}
            dropProps={zoneDropProps('graveyard')}
            dragId={topOf('graveyard')?.id}
            mouse={mouse}
            onDragStart={startDrag}
            onDragEnd={endDrag}
            touch={topOf('graveyard') && touchProps(topOf('graveyard')!, 'graveyard')}
            onClick={() => !consumeClick() && setViewer({ zone: 'graveyard' })}
          />
          <Pile
            label="Exile"
            count={table.zones.exile.length}
            top={topOf('exile')}
            highlight={dropTarget === 'exile'}
            dropProps={zoneDropProps('exile')}
            dragId={topOf('exile')?.id}
            mouse={mouse}
            onDragStart={startDrag}
            onDragEnd={endDrag}
            touch={topOf('exile') && touchProps(topOf('exile')!, 'exile')}
            onClick={() => !consumeClick() && setViewer({ zone: 'exile' })}
          />
        </aside>
      </div>

      <div className={`hand-zone ${dropTarget === 'hand' ? 'drop' : ''}`} {...zoneDropProps('hand')}>
        <span className="lane-label">Hand · {table.zones.hand.length}</span>
        {table.zones.hand.map((c) => (
          <div
            key={c.id}
            className="hand-card"
            draggable={mouse}
            onDragStart={(e) => startDrag(e, c.id)}
            onDragEnd={endDrag}
            {...touchProps(c, 'hand')}
            style={{ opacity: ghost?.card.id === c.id ? 0.35 : undefined }}
            onClick={(e) => {
              e.stopPropagation()
              if (!consumeClick()) clickHandCard(c.id)
            }}
            onContextMenu={(e) => openMenu(e, c.id, 'hand')}
            onMouseEnter={() => setPreview(c.card)}
            title={`${c.card.name}: click to play, drag anywhere, right-click for more`}
          >
            <CardFace card={c} />
          </div>
        ))}
      </div>

      {mouse ? (
        <p className="muted hint">
          Drag cards between zones, including the top of your library, graveyard and exile, or straight out of the
          zone viewer. Click a hand card to play it; click a permanent to tap it; right-click for counters, tokens
          and more. Shortcuts: <kbd>D</kbd> draw · <kbd>N</kbd> next turn · <kbd>U</kbd> untap all ·{' '}
          <kbd>⌘/Ctrl Z</kbd> undo.
        </p>
      ) : (
        <p className="muted hint">
          Drag cards with your finger, including off the top of your library, graveyard and exile. Tap a hand card to
          play it and a permanent to tap it. Long-press any card to zoom in or for counters, tokens and more.
        </p>
      )}

      {ghost && (
        <div
          className="bf-card drag-ghost"
          style={{ left: ghost.x, top: ghost.y }}
          aria-hidden="true"
        >
          <CardFace card={{ ...ghost.card, faceDown: ghost.faceDown, tapped: false }} />
        </div>
      )}

      {zoom && (
        <div className="modal-backdrop zoom" onClick={() => setZoom(undefined)}>
          <img src={cardImage(zoom)} alt={zoom.name} className="zoom-card" />
        </div>
      )}

      {menu && menuCard && (
        <div className="context-menu" style={{ left: menu.x, top: menu.y }} onClick={(e) => e.stopPropagation()}>
          <strong>{menuCard.faceDown ? 'Face-down card' : menuCard.card.name}</strong>
          {!menuCard.faceDown && (
            <button
              onClick={() => {
                setZoom(menuCard.card)
                setMenu(undefined)
              }}
            >
              View card
            </button>
          )}
          {menu.zone === 'battlefield' && (
            <>
              <button onClick={() => dispatch({ type: 'tap', id: menu.id })}>{menuCard.tapped ? 'Untap' : 'Tap'}</button>
              <button onClick={() => dispatch({ type: 'counter', id: menu.id, delta: 1 })}>Add +1/+1 counter</button>
              <button onClick={() => dispatch({ type: 'counter', id: menu.id, delta: -1 })}>Add −1/−1 counter</button>
              <button onClick={() => dispatch({ type: 'flip', id: menu.id })}>
                {menuCard.faceDown ? 'Turn face up' : 'Turn face down'}
              </button>
              <button onClick={() => dispatch({ type: 'token', id: menu.id })}>Create a token copy</button>
              <hr />
            </>
          )}
          {menu.zone === 'hand' && (
            <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'battlefield' })}>Play to battlefield</button>
          )}
          {menu.zone !== 'hand' && <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'hand' })}>To hand</button>}
          <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'graveyard' })}>To graveyard</button>
          <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'exile' })}>To exile</button>
          <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'library', position: 'top' })}>
            To top of library
          </button>
          <button onClick={() => dispatch({ type: 'move', id: menu.id, to: 'library', position: 'bottom' })}>
            To bottom of library
          </button>
        </div>
      )}

      {viewer && (
        <ZoneViewer
          table={table}
          viewer={viewer}
          onAction={dispatch}
          onClose={() => setViewer(undefined)}
          onHover={setPreview}
          hidden={draggingFromViewer}
          mouse={mouse}
          onZoom={setZoom}
          onDragStart={startViewerDrag}
          onDragEnd={endDrag}
        />
      )}

      <h3>
        Hand odds <span className="muted">({stats.trials.toLocaleString()} simulated games on the play)</span>
      </h3>
      <div className="stats">
        <div className="stat">
          <strong>{stats.averageLands.toFixed(1)}</strong>
          <span>avg. lands in opening 7</span>
        </div>
        <div className="stat">
          <strong>{pct(stats.keepable)}</strong>
          <span>openers with 2–5 lands</span>
        </div>
        {stats.landDrops.map((d) => (
          <div key={d.turn} className="stat">
            <strong>{pct(d.chance)}</strong>
            <span>hit land drop T{d.turn}</span>
          </div>
        ))}
        <div className="stat">
          <strong>{pct(stats.twoDropOnCurve)}</strong>
          <span>2-drop castable T2</span>
        </div>
      </div>
    </section>
  )
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

function CardFace({ card }: { card: PlayCard }) {
  if (card.faceDown) return <div className="card-back" aria-label="Face-down card" />
  const src = cardImage(card.card)
  return (
    <>
      {src ? (
        <img src={src} alt={card.card.name} draggable={false} />
      ) : (
        <div className="card-fallback">
          <strong>{card.card.name}</strong>
          <span>{card.card.type_line}</span>
        </div>
      )}
      {card.counters !== 0 && (
        <span className="counter-badge">
          {card.counters > 0 ? '+' : ''}
          {card.counters}/{card.counters > 0 ? '+' : ''}
          {card.counters}
        </span>
      )}
      {card.token && <span className="token-badge">Token</span>}
    </>
  )
}

interface PileProps {
  label: string
  count: number
  top?: PlayCard
  faceDown?: boolean
  highlight?: boolean
  dropProps: Record<string, unknown>
  /** The card you pick up when you drag the pile: the top card. */
  dragId?: string
  /** Native drag and drop for mouse users; touch gets `touch` handlers instead. */
  mouse: boolean
  onDragStart: (e: DragEvent, id: string) => void
  onDragEnd: () => void
  touch?: Record<string, unknown>
  onClick: () => void
  actions?: ReactNode
}

function Pile({
  label,
  count,
  top,
  faceDown,
  highlight,
  dropProps,
  dragId,
  mouse,
  onDragStart,
  onDragEnd,
  touch,
  onClick,
  actions,
}: PileProps) {
  return (
    <div className={`pile ${highlight ? 'drop' : ''}`} {...dropProps}>
      <button
        className="pile-card"
        onClick={onClick}
        {...touch}
        draggable={mouse && !!dragId}
        onDragStart={(e) => dragId && onDragStart(e, dragId)}
        onDragEnd={onDragEnd}
        title={
          faceDown
            ? 'Click to draw, or drag the top card anywhere'
            : `Click to view ${label.toLowerCase()}, or drag the top card anywhere`
        }
        aria-label={faceDown ? `${label}: draw a card` : `View ${label.toLowerCase()}`}
      >
        {count === 0 ? (
          <span className="pile-empty">Empty</span>
        ) : faceDown ? (
          <div className="card-back" />
        ) : (
          top && <CardFace card={top} />
        )}
      </button>
      <div className="pile-info">
        <strong>{label}</strong>
        <span className="muted">{count}</span>
        {actions && <div className="pile-actions">{actions}</div>}
      </div>
    </div>
  )
}

interface ViewerProps {
  table: Table
  viewer: Viewer
  onAction: (...a: Action[]) => void
  onClose: () => void
  onHover: (c: Card) => void
  /** Fade out while a card is dragged out of it, so the table underneath takes the drop. */
  hidden: boolean
  mouse: boolean
  onZoom: (c: Card) => void
  onDragStart: (e: DragEvent, id: string) => void
  onDragEnd: () => void
}

function ZoneViewer({ table, viewer, onAction, onClose, onHover, hidden, mouse, onZoom, onDragStart, onDragEnd }: ViewerProps) {
  const all = table.zones[viewer.zone]
  // Graveyard and exile: newest first. Library: top first.
  const cards = viewer.ids ? all.filter((c) => viewer.ids!.includes(c.id)) : viewer.zone === 'library' ? all : [...all].reverse()
  const title =
    viewer.zone === 'library' ? (viewer.ids ? `Top of your library` : 'Search your library') : ZONE_LABELS[viewer.zone]
  const destinations: { to: ZoneId; label: string; position?: 'top' | 'bottom' }[] = [
    { to: 'hand', label: 'Hand' },
    { to: 'battlefield', label: 'Battlefield' },
    { to: 'graveyard', label: 'Graveyard' },
    { to: 'exile', label: 'Exile' },
    { to: 'library', label: 'Top', position: 'top' },
    { to: 'library', label: 'Bottom', position: 'bottom' },
  ]

  return (
    <div className={`modal-backdrop ${hidden ? 'dragging' : ''}`} onClick={onClose}>
      <div className="modal" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="toolbar">
          <h3>
            {title} <span className="muted">({cards.length})</span>
          </h3>
          <div className="actions">
            {viewer.zone === 'library' && !viewer.ids && (
              <button
                onClick={() => {
                  onAction({ type: 'shuffle' })
                  onClose()
                }}
              >
                Shuffle &amp; close
              </button>
            )}
            <button onClick={onClose}>Close</button>
          </div>
        </header>
        {cards.length === 0 ? (
          <p className="muted">Nothing here.</p>
        ) : (
          <div className="viewer-grid">
            {cards.map((c) => (
              <div
                key={c.id}
                className="viewer-card"
                draggable={mouse}
                onDragStart={(e) => onDragStart(e, c.id)}
                onDragEnd={onDragEnd}
                onMouseEnter={() => onHover(c.card)}
                onClick={() => !mouse && onZoom(c.card)}
                title={
                  mouse ? `${c.card.name}: drag it onto the table, or use the buttons` : `${c.card.name}: tap to zoom`
                }
              >
                <CardFace card={c} />
                <div className="viewer-actions" onClick={(e) => e.stopPropagation()}>
                  {destinations
                    .filter((d) => d.to !== viewer.zone || (viewer.zone === 'library' && d.position))
                    .map((d) => (
                      <button key={d.label} onClick={() => onAction({ type: 'move', id: c.id, to: d.to, position: d.position })}>
                        {d.label}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
