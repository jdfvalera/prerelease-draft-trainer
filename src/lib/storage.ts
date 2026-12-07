/**
 * Tiny versioned wrapper around localStorage. Every access is guarded:
 * storage can be missing, full, or blocked (private mode), and the app has
 * to keep working without it.
 */
// Kept from the original name so existing saved sessions still load.
const PREFIX = 'prerelease-trainer:'
const VERSION = 1

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ v: VERSION, value }))
  } catch {
    /* storage unavailable or full: not fatal */
  }
}

export function load<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as { v: number; value: T }
    return parsed.v === VERSION ? parsed.value : undefined
  } catch {
    return undefined
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}
