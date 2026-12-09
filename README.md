# Prerelease & Draft Trainer

Practice Magic: The Gathering Limited in your browser. Crack a prerelease's worth of packs from any set, or draft against seven bots, then build a 40-card deck.

**▶ Try it: https://jdfvalera.github.io/prerelease-draft-trainer/**

## Features

- **Prerelease (Sealed) mode:** open a prerelease kit, with 6 boosters (84 cards for modern Play Boosters, 90 for older 15-card Draft Boosters) plus the foil promo rare or mythic, and build a deck.
- **Rip packs open:** each set's wrappers feature real art from its marquee mythics (with artist credit), rotating between designs pack by pack. Tear the wrapper and the cards flip face-up one by one, commons first, with the rare saved for last (and glowing). Respects reduced-motion settings.
- **Draft mode:** 8 seats and 3 packs, with passing that alternates left, right, left. Seven bots draft for real. They grab the strongest cards early, then settle into two colors and fight over them.
- **Pick timer (optional):** 5 seconds per card left in the pack, MTGO-style. When time runs out you get auto-picked the suggested card.
- **Training hints backed by real data:** toggle hints during a draft to see the suggested pick, every card's rating and its [17Lands](https://www.17lands.com) games-in-hand win rate. After each pick you're told when you went against the suggestion. Sets without 17Lands data (upcoming or older ones) fall back to a rules-text heuristic.
- **Pick review:** after a draft, see every pick where you and the suggestion disagreed.
- **Deck builder:**
  - your deck is laid out in piles by mana value
  - live stats: card count, lands, creatures and the mana curve
  - one-click basic land suggestions based on your colored pips
  - **compare with a suggested build** to check your deck against an auto-built one
- **Playtest table:** goldfish your deck on a real table: library, hand, battlefield, graveyard and exile. Drag cards anywhere (including off the top of your library, graveyard or exile, or out of the zone viewer), click to tap, and right-click for +1/+1 counters, token copies, face-down and moving to the top or bottom of your library. On phones and tablets, drag with your finger and long-press a card for the menu or to zoom in. Next turn (untap + draw), mill, shuffle, search your library or look at the top 3, a life counter, London mulligans, unlimited undo and keyboard shortcuts. Underneath, hand odds from 10,000 simulated games.
- **Sessions are saved:** refresh or close the tab and you pick up where you left off, mid-draft or mid-build.
- **Copy for Arena:** exports your deck and sideboard as text.
- **Every set, even before release:** card data and images come live from [Scryfall](https://scryfall.com). Upcoming sets show up during previews and become playable as soon as enough cards are revealed to fill a pack, with a caveat that the list is incomplete, so you can practise for a prerelease before it happens.

## How it works

| Piece | File | Notes |
| --- | --- | --- |
| Pack collation | [`src/lib/packs.ts`](src/lib/packs.ts) | Prerelease kits add a foil promo rare or mythic (mythic at the pack rate). Chosen by release date. **Play Booster** (Feb 2024 on, 14 cards): 7C / 3U / 1 R-or-M (mythic ~1 in 7) / wildcard / foil wildcard / land slot (sometimes a common dual). **Draft Booster** (older sets, 15 cards): 10C / 3U / 1 R-or-M (mythic 1 in 8) / basic, with a foil replacing a common in ~1 in 3 packs. The rates are approximations; real collation varies by set. |
| Card ratings | [`scripts/fetch-ratings.mjs`](scripts/fetch-ratings.mjs), [`src/lib/setRatings.ts`](src/lib/setRatings.ts), [`src/lib/ratings.ts`](src/lib/ratings.ts) | Built from 17Lands' public Premier Draft game data: each card's games-in-hand win rate, scaled so the set's average card is 2.5/5 and one standard deviation is 0.75. Shipped as static files in `public/ratings/` and refreshed weekly by a GitHub Action. Cards with under 200 games, and sets with no data, use a heuristic based on the Limited fundamentals (bombs, removal, evasion). |
| Draft bots | [`src/lib/draft.ts`](src/lib/draft.ts) | Rating + color commitment that grows over the draft + a little noise so bots behave differently. |
| Auto-build | [`src/lib/deck.ts`](src/lib/deck.ts) | Tries every 2-color pair, takes the best 23 spells, then splits 17 lands by pips. |
| Playtest | [`src/lib/playtest.ts`](src/lib/playtest.ts), [`src/lib/goldfish.ts`](src/lib/goldfish.ts) | The table is a pure reducer over zones (so undo is just a history stack). Hand odds come from a simulation that the tests check against the exact probability math. |
| Scryfall client | [`src/lib/scryfall.ts`](src/lib/scryfall.ts) | Uses `is:booster` when Scryfall has it and falls back to "main set, no variants" for brand-new sets. |

Pack generation takes a seedable RNG, so drafts are reproducible in tests.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # vitest (runs offline against a saved Bloomburrow fixture)
npm run lint
```

To refresh the test fixture: `node scripts/fetch-fixture.mjs blb`

To rebuild card ratings: `node scripts/fetch-ratings.mjs` (every set; unchanged datasets are skipped) or `node scripts/fetch-ratings.mjs blb dsk`. The weekly [ratings workflow](.github/workflows/ratings.yml) does this automatically.

## Roadmap

- [x] Real card ratings from 17Lands win rates in place of the heuristic
- [x] Prerelease promo in sealed pools
- [x] Save sessions to localStorage so a refresh doesn't lose your draft
- [x] Pick timer for draft pod realism
- [x] Goldfish mode: draw opening hands from your built deck
- [ ] Set-specific collation (special guests, land slot duals)

## Credits

Card data and images © Wizards of the Coast, provided by [Scryfall](https://scryfall.com). Card ratings are derived from [17Lands](https://www.17lands.com) public datasets; this project is not affiliated with 17Lands. Prerelease & Draft Trainer is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. It is not approved or endorsed by Wizards, and portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC.

MIT licensed.
