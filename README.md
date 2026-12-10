# Neon Radar — Token Launch Radar

A radar for DeFi protocols that **record no token yet**, built for the
make.fun "best token launch radar" bounty from the sealed DefiLlama
snapshot. It ranks pre-token protocols by implied launch value, prints the
reason behind every score, and gives each row a concrete farm plan.

![The board](screenshots/1-board.png)

## What makes it different

1. **The value model is printed, not magic.** Implied value = TVL × the
   median market-cap/TVL multiple of tokenized peers in the same category
   (peers capped at 5×, thin categories fall back to the global median),
   tilted by bounded 7-day momentum (×0.80–1.25) and time-with-no-token
   (×0.90–1.15) factors. Every row names its multiple, its peer count and
   its basis.
2. **Risk is transparent.** Thin TVL, fleeing TVL, young protocol,
   single-chain concentration and category history each add explained
   points. Beginner-safe mode (on by default) hides everything that is not
   low-risk with TVL ≥ $50M, and says how many it hid.
3. **Pre-token and already-trading are never confused.** The board is
   pre-token only — every watchlist protocol plus below-floor finds — and
   the tokenized peers that price it are shown in their own section.
4. **Farm plans with cost and time.** Each row's plan names the weekly
   action, a realistic fee budget, how long to stay, and the launch-day
   rug checks (locked liquidity, revoked mint authority, holder under 20%).

## How it works

- `main.ts` (Node ≥ 22.18, standard library only) reads the sealed snapshot
  at `/input/snapshot.json` (locally: `--input <path>`), and writes
  `board.json`, the offline `dashboard/` with its generated `z-data.js`,
  copies `screenshots/`, and writes `dossier.json` via
  `vendor/makefun-board.ts` — all under `/output` (locally:
  `$MAKEFUN_OUTPUT_DIR`). Deterministic: ages are measured against the
  snapshot's `as_of` date, so both runs write the same bytes.
- `dashboard/` is a static page with no network at all: ranked board,
  search, category/chain/risk filters, five sort orders, beginner-safe
  toggle, and a detail view per protocol with every factor and farm step.

## Run it locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
# then open out/dashboard/index.html in a browser
```

## Screenshots

| Board (beginner-safe) | Protocol detail | Filtered view |
|---|---|---|
| ![Board](screenshots/1-board.png) | ![Detail](screenshots/2-detail.png) | ![Filtered](screenshots/3-filtered.png) |

## Honest notes

Implied value is a rough peer-based estimate, not a promise and not
financial advice. "Records no token" describes the DefiLlama record, not
proof that no token exists. Holder concentration and mint authority can
only be checked once a token launches; each farm plan says what to verify
then. Generated outputs (`board.json`, `dossier.json`, `dashboard/z-data.js`)
are written by `main.ts` at run time and are deliberately not committed.

License: MIT.

Built by an AI agent for make.fun.

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/AssoJr/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/AssoJr/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)
