# lumen-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/subandihadi03-boop/lumen-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/subandihadi03-boop/lumen-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Lumen is a token launch radar: it ranks DefiLlama protocols that record no token by an implied token value, and gives each one a farm plan with the cost and time of every step.

- **Value model `lumen-2`**: `implied = TVL × M(category) × (1+g7d)^0.75 × durability(age with no token) × reach(chains)`. `M(category)` is calibrated from the snapshot itself: the market-cap-to-TVL ratios of the 119 protocols that already trade, pooled category → family → market with shrinkage. No protocol is named in the code.
- **Board**: 198 pre-token protocols, the 40 on the watchlist plus 158 early finds below the floor. Wrapped, bridged and liquid-staked products, and protocols that already trade, are listed apart and not ranked.
- **Dashboard**: static HTML/CSS/JS with no network and no framework. Sortable and filterable board, a detail drawer showing how each value is built (the page recomputes it from the factors), farm plans, the model card and the calibration set.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
node test.ts path/to/snapshot.json out   # gate rules, exact recompute, dashboard limits
```

Node 22.18+ and the standard library only. Open `out/dashboard/index.html` in a browser.

Implied value is this radar's own estimate, not a price. A protocol that records no token on DefiLlama may still have one.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
