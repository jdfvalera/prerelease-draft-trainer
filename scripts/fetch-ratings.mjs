// Builds per-set card ratings from 17Lands' public game data (Premier Draft).
//
// For every card it works out the "games in hand" win rate (GIH WR: games
// where the card was in the opening hand or drawn), then turns that into the
// app's 0–5 rating scale relative to the rest of the set. Output goes to
// public/ratings/<set>.json, which the app loads alongside Scryfall data.
//
// The datasets are big (tens of MB gzipped per set), so a manifest records
// each file's Last-Modified and unchanged sets are skipped.
//
// Usage:
//   node scripts/fetch-ratings.mjs            # every set 17Lands has data for
//   node scripts/fetch-ratings.mjs blb dsk    # just these sets
//   node scripts/fetch-ratings.mjs --file blb path/to/game_data.csv.gz
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'

const OUT_DIR = new URL('../public/ratings/', import.meta.url)
const MANIFEST = new URL('manifest.json', OUT_DIR)
const DATA_HOST = 'https://data.17landscapes.com/analysis_data/game_data'
const EXPANSIONS_URL = 'https://www.17lands.com/data/expansions'
const headers = { 'User-Agent': 'prerelease-draft-trainer (github.com/jdfvalera/prerelease-draft-trainer)' }

/** Below this many games in hand a card's win rate is mostly noise; the app falls back to its heuristic. */
export const MIN_GAMES = 200

/** 17Lands lists Alchemy (Y24…), cubes and other Arena-only events too. Keep real paper set codes. */
const isPaperSetCode = (code) => /^[A-Z0-9]{3}$/.test(code) && !/^Y\d\d/.test(code) && !['DBL', 'OM1', 'PIO'].includes(code)

/** Parse one CSV line, honouring quotes (card names like "Kogla, the Titan Ape" contain commas). */
function parseCsvLine(line) {
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted && ch === '"' && line[i + 1] === '"') {
      cur += '"'
      i++
    } else if (ch === '"') {
      quoted = !quoted
    } else if (ch === ',' && !quoted) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}

/** Stream a game_data CSV and count games in hand and wins for every card. */
export async function tallyGames(stream) {
  const lines = createInterface({ input: stream.pipe(createGunzip()), crlfDelay: Infinity })
  let cols
  let wonCol
  const cards = [] // { name, hand, drawn, games, wins }
  let total = 0
  for await (const line of lines) {
    if (!cols) {
      cols = parseCsvLine(line)
      wonCol = cols.indexOf('won')
      const index = new Map(cols.map((c, i) => [c, i]))
      for (const c of cols) {
        if (!c.startsWith('opening_hand_')) continue
        const name = c.slice('opening_hand_'.length)
        cards.push({ name, hand: index.get(c), drawn: index.get(`drawn_${name}`), games: 0, wins: 0 })
      }
      continue
    }
    // Data rows have no quoted fields, so a plain split is safe (and much faster).
    const row = line.split(',')
    if (row.length !== cols.length) continue
    total++
    const won = row[wonCol] === 'True' || row[wonCol] === '1'
    for (const c of cards) {
      if (row[c.hand] !== '0' || (c.drawn !== undefined && row[c.drawn] !== '0')) {
        c.games++
        if (won) c.wins++
      }
    }
  }
  return { total, cards }
}

/**
 * Map GIH win rates onto the app's 0–5 scale: the set's average card lands
 * at 2.5 and each standard deviation is worth 0.75 points, so only true
 * outliers hit the ends of the scale. That keeps ratings
 * comparable across sets with different overall win rates.
 */
export function toRatings(tally) {
  const rated = tally.cards.filter((c) => c.games >= MIN_GAMES).map((c) => ({ ...c, wr: c.wins / c.games }))
  // Weight by games so a few barely-played cards don't drag the mean around.
  const weight = rated.reduce((s, c) => s + c.games, 0)
  const mean = rated.reduce((s, c) => s + c.wr * c.games, 0) / weight
  const sd = Math.sqrt(rated.reduce((s, c) => s + (c.wr - mean) ** 2 * c.games, 0) / weight) || 1
  const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d
  const cards = {}
  for (const c of rated.sort((a, b) => b.wr - a.wr)) {
    const rating = Math.max(0, Math.min(5, 2.5 + (0.75 * (c.wr - mean)) / sd))
    cards[c.name] = [round(rating, 2), round(c.wr, 4), c.games]
  }
  return { games: tally.total, meanWinRate: round(mean, 4), cards }
}

async function fetchSet(code, manifest) {
  const url = `${DATA_HOST}/game_data_public.${code}.PremierDraft.csv.gz`
  const head = await fetch(url, { method: 'HEAD', headers })
  if (!head.ok) return console.log(`${code}: no public data (${head.status})`)
  const lastModified = head.headers.get('last-modified') ?? ''
  const outFile = new URL(`${code.toLowerCase()}.json`, OUT_DIR)
  if (manifest[code] === lastModified && existsSync(outFile)) return console.log(`${code}: unchanged`)

  const res = await fetch(url, { headers })
  if (!res.ok || !res.body) return console.log(`${code}: download failed (${res.status})`)
  const started = Date.now()
  const tally = await tallyGames(Readable.fromWeb(res.body))
  writeSet(code, tally)
  manifest[code] = lastModified
  console.log(`${code}: ${tally.total} games in ${Math.round((Date.now() - started) / 1000)}s`)
}

function writeSet(code, tally) {
  const ratings = toRatings(tally)
  if (!Object.keys(ratings.cards).length) return console.log(`${code}: no cards with ${MIN_GAMES}+ games`)
  const out = {
    set: code.toLowerCase(),
    source: '17Lands public dataset, Premier Draft, games-in-hand win rate',
    updated: new Date().toISOString().slice(0, 10),
    ...ratings,
  }
  writeFileSync(new URL(`${code.toLowerCase()}.json`, OUT_DIR), JSON.stringify(out) + '\n')
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const args = process.argv.slice(2)
  if (args[0] === '--file') {
    const [, code, path] = args
    const tally = await tallyGames(createReadStream(path))
    writeSet(code.toUpperCase(), tally)
    return console.log(`${code}: ${tally.total} games`)
  }

  const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {}
  const codes = args.length
    ? args.map((a) => a.toUpperCase())
    : (await (await fetch(EXPANSIONS_URL, { headers })).json()).filter(isPaperSetCode)
  for (const code of codes) {
    try {
      await fetchSet(code, manifest)
    } catch (e) {
      console.log(`${code}: ${e.message}`)
    }
    writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
